/**
 * Teacher command inbox listener (MCP write path — client side).
 *
 * Flow (see ~/workspace/review/mcp-plan-ar.md):
 *   MCP server --Admin SDK--> Firestore `teacher_commands` (status 'pending')
 *   --onSnapshot--> this listener validates --> confirmation card
 *   --teacher taps approve--> executeTeacherCommand(cmd, ctx) --> the doc's
 *   status is written back ('applied' / 'failed'). Reject writes 'rejected'.
 *
 * Safety, enforced here and nowhere else on the client:
 * - NEVER auto-apply anything: execution happens only from approve().
 * - Single-use: a doc id is executed at most once per app run (executedIds
 *   set) AND only while its status is 'pending'; the status write-back is
 *   what moves it out of the 'pending' query, so a second device never
 *   sees it as pending again. Push 19 (G10): approve() additionally
 *   re-reads the doc right before executing and skips it when it is gone
 *   or no longer pending (a second device may have applied it meanwhile).
 * - Expired / invalid docs are marked 'failed' on receipt and never shown
 *   or executed. Validation is the pure validateTeacherCommand() in the
 *   shared contract (unit-tested, no Firestore needed).
 * - The hook never writes any other field and never deletes docs.
 *
 * Executor wiring: W3 owns src/services/teacherCommandExecutors.ts and its
 * executeTeacherCommand(cmd, ctx). It does not exist in this work clone yet,
 * so the default executor loads it with a literal dynamic import guarded by
 * // @ts-ignore (see loadExecutor): the literal specifier is what lets
 * Vite/Rollup bundle the module at merge — do NOT turn it into a variable
 * import. Tests and the hook call-site may inject an executor instead.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, orderBy, query, updateDoc, where } from 'firebase/firestore';
import { auth, db } from '../shared/firebaseCloudSync';
import {
  TEACHER_COMMANDS_COLLECTION,
  validateTeacherCommand,
  type TeacherCommandContext,
  type TeacherCommandDoc,
  type TeacherCommandResult,
} from '../shared/teacherCommands';

export type TeacherCommandExecutor = (
  cmd: TeacherCommandDoc,
  ctx: TeacherCommandContext,
) => Promise<TeacherCommandResult>;

/** Minimal Firestore surface the inbox needs — faked in unit tests. */
export interface TeacherCommandStore {
  subscribe(onDocs: (docs: TeacherCommandDoc[]) => void): () => void;
  updateStatus(
    id: string,
    status: 'applied' | 'rejected' | 'failed',
    result: TeacherCommandResult,
  ): Promise<void>;
  /**
   * Push 19 (G10): re-read one command doc by id, or null when it does
   * not exist. Optional so old test fakes keep working — when absent,
   * approve() keeps its previous behaviour (execute without re-reading).
   */
  getCommand?: (id: string) => Promise<TeacherCommandDoc | null>;
}

/**
 * firestore.rules caps `result.message` at 500 chars
 * (`isValidTeacherCommand`: `data.result.message.size() <= 500`) and no
 * executor enforces it — a longer message would make the status
 * write-back fail with PERMISSION_DENIED, breaking the single-use guard
 * for even the allowed command types (fourth-pass F3, latent trigger).
 * Truncate here, in the real store's updateStatus — the single choke
 * point for every client status write-back — instead of loosening the
 * rules cap, so the rules pin stays as a backstop. The cap counts
 * characters (Firestore `String.size()`), so slice by code units is
 * close enough for the messages executors produce (plain Arabic/Latin
 * text); the 500-char bound is kept, not approximated away.
 */
export const TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS = 500;

export function truncateTeacherCommandResult(result: TeacherCommandResult): TeacherCommandResult {
  if (result.message.length <= TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS) return result;
  return { ...result, message: result.message.slice(0, TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS) };
}

/** Real store: pending docs owned by this teacher, oldest first. */
export function createFirestoreTeacherCommandStore(uid: string): TeacherCommandStore {
  return {
    subscribe(onDocs) {
      const q = query(
        collection(db, TEACHER_COMMANDS_COLLECTION),
        where('ownerUid', '==', uid),
        where('status', '==', 'pending'),
        orderBy('createdAt', 'asc'),
      );
      return onSnapshot(
        q,
        (snap) => {
          const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeacherCommandDoc, 'id'>) }));
          onDocs(docs);
        },
        (err) => {
          console.warn('[teacherCommands] listener error:', err);
        },
      );
    },
    async updateStatus(id, status, result) {
      // Truncate the message to the rules cap (see
      // TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS above) so a long
      // executor message can never deny this write.
      await updateDoc(doc(db, TEACHER_COMMANDS_COLLECTION, id), { status, result: truncateTeacherCommandResult(result) });
    },
    async getCommand(id) {
      const snap = await getDoc(doc(db, TEACHER_COMMANDS_COLLECTION, id));
      if (!snap.exists()) return null;
      return { id: snap.id, ...(snap.data() as Omit<TeacherCommandDoc, 'id'>) };
    },
  };
}

async function loadExecutor(): Promise<TeacherCommandExecutor> {
  // W3 owns src/services/teacherCommandExecutors.ts — it does not exist in
  // this work clone yet, so the literal dynamic import below would fail tsc
  // here (TS2307). The @ts-ignore keeps this clone green; at merge the
  // module exists, Vite/Rollup bundles it (literal specifier — do NOT turn
  // it into a variable, or the bundler can no longer resolve it), and the
  // ignore becomes a harmless no-op.
  // @ts-ignore
  const mod = await import('../services/teacherCommandExecutors');
  return mod.executeTeacherCommand as TeacherCommandExecutor;
}

export interface TeacherCommandInboxOptions {
  store: TeacherCommandStore;
  executor?: TeacherCommandExecutor;
}

/**
 * Framework-free inbox state machine: owns the pending queue, validation
 * on receipt, and the approve/reject transitions. The React hook below is
 * a thin wrapper over it, so the whole machine is unit-testable with a
 * fake store + fake executor (src/tests/teacherCommands.test.ts).
 */
export class TeacherCommandInbox {
  private queue: TeacherCommandDoc[] = [];
  private executedIds = new Set<string>();
  private busy = false;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private ctx: TeacherCommandContext,
    private opts: TeacherCommandInboxOptions,
  ) {}

  /** Oldest pending command, or null when the queue is empty. */
  get pending(): TeacherCommandDoc | null {
    return this.queue[0] ?? null;
  }

  get queueCount(): number {
    return this.queue.length;
  }

  /** Refresh the context handed to the executor (the hook calls this every render). */
  setContext(ctx: TeacherCommandContext): void {
    this.ctx = ctx;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emit(): void {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // A listener throwing must never break the inbox.
      }
    });
  }

  start(): void {
    if (this.unsub) return;
    this.unsub = this.opts.store.subscribe((docs) => {
      void this.handleDocs(docs);
    });
  }

  stop(): void {
    if (this.unsub) {
      try {
        this.unsub();
      } catch {
        // Unsubscribe is best-effort on teardown.
      }
      this.unsub = null;
    }
  }

  private async handleDocs(docs: TeacherCommandDoc[]): Promise<void> {
    const sorted = [...docs].sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')));
    const valid: TeacherCommandDoc[] = [];
    for (const d of sorted) {
      if (!d || typeof d !== 'object') continue;
      // Already executed (or being executed) in this run: never again.
      if (this.executedIds.has(d.id)) continue;
      const v = validateTeacherCommand(d);
      if (!v.ok) {
        // Expired or invalid: mark failed so it leaves 'pending' and is
        // never shown or executed. The write is best-effort — a failure
        // here only means the doc stays pending until the next snapshot,
        // where it is rejected again (never executed).
        const message = v.reason === 'expired' ? 'expired' : `invalid command: ${v.reason}`;
        try {
          await this.opts.store.updateStatus(d.id, 'failed', { ok: false, message });
        } catch (err) {
          console.warn('[teacherCommands] could not mark invalid doc failed:', d.id, err);
        }
        continue;
      }
      valid.push(d);
    }
    this.queue = valid;
    this.emit();
  }

  /** Execute the pending command (teacher tapped approve). Never auto-called. */
  async approve(): Promise<void> {
    const cmd = this.queue[0];
    if (!cmd || this.busy) return;
    if (this.executedIds.has(cmd.id)) return;
    // G10 (push 19): re-read the doc BEFORE executing. A second device
    // may already have applied/rejected it while the card was on screen,
    // and the in-memory executedIds set cannot see that — the status
    // write-back is what moves a doc out of the 'pending' query, so a
    // doc applied elsewhere still arrives here as pending. If the doc is
    // gone or no longer pending, drop it from the queue WITHOUT executing
    // and without marking it executed. A re-read failure (offline) also
    // skips execution: the doc stays pending in Firestore and the next
    // snapshot re-delivers it, where it is re-validated.
    // Residual: if the status write-back itself fails while OFFLINE, the
    // doc stays pending and a later run re-validates it — the re-read
    // closes the landed-write case; the offline case is mitigated by the
    // executors' own idempotency guards (record_payment same-day guard, etc.).
    if (this.opts.store.getCommand) {
      let live: TeacherCommandDoc | null;
      try {
        live = await this.opts.store.getCommand(cmd.id);
      } catch (err) {
        console.warn('[teacherCommands] could not re-read command before approve, skipping execution:', cmd.id, err);
        this.queue = this.queue.filter((d) => d.id !== cmd.id);
        this.emit();
        return;
      }
      if (!live || live.status !== 'pending') {
        this.queue = this.queue.filter((d) => d.id !== cmd.id);
        this.emit();
        return;
      }
    }
    this.busy = true;
    this.executedIds.add(cmd.id);
    try {
      const executor = this.opts.executor ?? (await loadExecutor());
      const result = await executor(cmd, this.ctx);
      // M2: re-read BEFORE writing back. A second device may have applied
      // this same command while we were executing it; its 'applied'
      // write-back is the one that counts, and ours must not clobber it
      // with a duplicate result. (The double execution itself is made
      // harmless by the executors' idempotency guards.) If the doc is no
      // longer pending, skip the write-back entirely. A re-read failure
      // (offline) falls through to the write-back attempt — a failed
      // write keeps the doc pending and a later re-run is still guarded.
      let stillPending = true;
      if (this.opts.store.getCommand) {
        try {
          const live = await this.opts.store.getCommand(cmd.id);
          stillPending = !!live && live.status === 'pending';
        } catch {
          stillPending = true;
        }
      }
      if (stillPending) {
        await this.opts.store.updateStatus(cmd.id, result.ok ? 'applied' : 'failed', result);
      }
    } catch (err) {
      // Executor threw or the executor module failed to load: failed, never applied.
      const message = err instanceof Error ? err.message : 'execution failed';
      try {
        await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
      } catch {
        // The status write itself failed (offline) — the doc stays pending
        // in Firestore, but executedIds still guards this run against a
        // second execution; the next app run re-validates it.
      }
    } finally {
      this.queue = this.queue.filter((d) => d.id !== cmd.id);
      this.busy = false;
      this.emit();
    }
  }

  /** Teacher tapped reject: no execution, doc marked 'rejected'. */
  async reject(): Promise<void> {
    const cmd = this.queue[0];
    if (!cmd || this.busy) return;
    this.busy = true;
    this.executedIds.add(cmd.id);
    try {
      await this.opts.store.updateStatus(cmd.id, 'rejected', { ok: false, message: 'rejected by teacher' });
    } catch {
      // Same offline note as in approve(): guarded for this run by executedIds.
    } finally {
      this.queue = this.queue.filter((d) => d.id !== cmd.id);
      this.busy = false;
      this.emit();
    }
  }
}

export interface UseTeacherCommandsResult {
  pending: TeacherCommandDoc | null;
  approve: () => Promise<void>;
  reject: () => Promise<void>;
  queueCount: number;
}

/**
 * Mount in MainApp (inside AppProvider): subscribes to the teacher's
 * pending commands while signed in, unsubscribes when signed out. No uid
 * (signed out) → no subscription, no errors, no pending card.
 */
export function useTeacherCommands(
  ctx: TeacherCommandContext,
  opts?: { executor?: TeacherCommandExecutor },
): UseTeacherCommandsResult {
  const [uid, setUid] = useState<string>(() => auth?.currentUser?.uid || '');
  const [pending, setPending] = useState<TeacherCommandDoc | null>(null);
  const [queueCount, setQueueCount] = useState(0);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;
  const executorRef = useRef(opts?.executor);
  executorRef.current = opts?.executor;
  const inboxRef = useRef<TeacherCommandInbox | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setUid(user?.uid || '');
    });
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!uid) {
      setPending(null);
      setQueueCount(0);
      return;
    }
    const inbox = new TeacherCommandInbox(ctxRef.current, {
      store: createFirestoreTeacherCommandStore(uid),
      executor: executorRef.current,
    });
    inboxRef.current = inbox;
    const sync = () => {
      setPending(inbox.pending);
      setQueueCount(inbox.queueCount);
    };
    const unsub = inbox.subscribe(sync);
    inbox.start();
    sync();
    return () => {
      unsub();
      inbox.stop();
      inboxRef.current = null;
    };
  }, [uid]);

  // The AppContext value is a new object identity on data changes — hand
  // the fresh one to the inbox every render so approve() executes against
  // current students/groups/lessons, not a stale snapshot.
  useEffect(() => {
    inboxRef.current?.setContext(ctx);
  });

  const approve = useCallback(async () => {
    await inboxRef.current?.approve();
  }, []);

  const reject = useCallback(async () => {
    await inboxRef.current?.reject();
  }, []);

  return { pending, approve, reject, queueCount };
}
