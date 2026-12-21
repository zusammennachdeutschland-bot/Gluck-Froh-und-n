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
 *   or executed.
 * - Decided cards never reappear (2026-12-12): every approve/reject/
 *   expired decision is persisted on-device BEFORE the status write-back,
 *   and a re-delivered decided doc is filtered out (the write-back is
 *   retried so it drains once it can land). Root cause of the reappearing
 *   cards: firestore.rules hasOnly omitted the server-stamped
 *   idempotencyKey, so every write-back was PERMISSION_DENIED and docs
 *   stayed 'pending' across restarts/updates; executedIds was memory-only. Validation is the pure validateTeacherCommand() in the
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
import { collection, doc, getDocFromServer, onSnapshot, orderBy, query, runTransaction, where } from 'firebase/firestore';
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
  /**
   * Review13 #10: atomically claim a pending command (pending ->
   * claimed in one transaction) BEFORE executing it, so two devices
   * approving at once cannot both execute. Returns the claimed doc,
   * or null when it was no longer pending (the other device won).
   * Optional for old test fakes; throws on transport/rules failure —
   * approve() then falls back to the re-read guard (pre-claim-rules
   * deployments keep working, race residual until rules publish).
   */
  claimCommand?: (id: string) => Promise<TeacherCommandDoc | null>;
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

/**
 * R2-F (Team38 partial): a device that dies after claiming leaves the
 * doc 'claimed' forever — invisible to the pending card and to
 * get_pending_commands. It must never return to pending (the command
 * may have partly executed; re-showing risks double execution), but
 * once its 24h expiry passes it can safely reach a terminal state.
 */
export function isClaimedCommandExpired(
  doc: Pick<TeacherCommandDoc, 'status' | 'expiresAt'> | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!doc || doc.status !== 'claimed') return false;
  const exp = Date.parse(String(doc.expiresAt || ''));
  return Number.isFinite(exp) && exp <= now;
}

/** Real store: pending docs owned by this teacher, oldest first. */
export function createFirestoreTeacherCommandStore(uid: string): TeacherCommandStore {
  const store: TeacherCommandStore = {
    subscribe(onDocs) {
      const q = query(
        collection(db, TEACHER_COMMANDS_COLLECTION),
        where('ownerUid', '==', uid),
        where('status', '==', 'pending'),
        orderBy('createdAt', 'asc'),
      );
      const unsubPending = onSnapshot(
        q,
        (snap) => {
          const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeacherCommandDoc, 'id'>) }));
          onDocs(docs);
        },
        (err) => {
          console.warn('[teacherCommands] listener error:', err);
        },
      );
      // R2-F claimed-stuck sweep: expired claimed docs -> terminal
      // 'failed' (claimed->failed is rules-allowed; never re-pending).
      const claimedQ = query(
        collection(db, TEACHER_COMMANDS_COLLECTION),
        where('ownerUid', '==', uid),
        where('status', '==', 'claimed'),
      );
      const unsubClaimed = onSnapshot(
        claimedQ,
        (snap) => {
          for (const d of snap.docs) {
            const data = d.data() as Omit<TeacherCommandDoc, 'id'>;
            if (isClaimedCommandExpired({ status: data.status, expiresAt: data.expiresAt })) {
              void store.updateStatus(d.id, 'failed', {
                ok: false,
                message: 'expired while claimed (device interrupted) — not executed again',
              }).catch(() => { /* next snapshot retries */ });
            }
          }
        },
        (err) => {
          console.warn('[teacherCommands] claimed sweep listener error:', err);
        },
      );
      return () => { unsubPending(); unsubClaimed(); };
    },
    async updateStatus(id, status, result) {
      // Review13 #10: transactional write-back — only pending/claimed
      // docs transition; a doc another device already decided (or
      // claimed and finished) is never overwritten. Truncate the
      // message to the rules cap (see
      // TEACHER_COMMAND_RESULT_MESSAGE_MAX_CHARS above) so a long
      // executor message can never deny this write.
      const ref = doc(db, TEACHER_COMMANDS_COLLECTION, id);
      await runTransaction(db, async (t) => {
        const snap = await t.get(ref);
        if (!snap.exists()) return;
        const current = (snap.data() as TeacherCommandDoc).status;
        if (current !== 'pending' && current !== 'claimed') return;
        t.update(ref, { status, result: truncateTeacherCommandResult(result) });
      });
    },
    async claimCommand(id) {
      const ref = doc(db, TEACHER_COMMANDS_COLLECTION, id);
      return runTransaction(db, async (t) => {
        const snap = await t.get(ref);
        if (!snap.exists()) return null;
        const data = snap.data() as Omit<TeacherCommandDoc, 'id'>;
        if (data.status !== 'pending') return null;
        t.update(ref, { status: 'claimed', result: { ok: false, message: 'executing' } });
        return { id: snap.id, ...data };
      });
    },
    async getCommand(id) {
      // P2-32: server-only re-read. Default getDoc may serve the
      // persistent cache (offline/stale), showing 'pending' for a
      // command another device already applied — double execution.
      // Offline this throws, and approve() already skips execution
      // when the re-read fails instead of executing blind.
      const snap = await getDocFromServer(doc(db, TEACHER_COMMANDS_COLLECTION, id));
      if (!snap.exists()) return null;
      return { id: snap.id, ...(snap.data() as Omit<TeacherCommandDoc, 'id'>) };
    },
  };
  return store;
}

export interface DecidedCommandRecord {
  status: 'applied' | 'rejected' | 'failed';
  result: TeacherCommandResult;
  decidedAt: number;
}

/** Persisted decided-command registry — faked in unit tests. */
export interface DecidedCommandStore {
  load(): Record<string, DecidedCommandRecord>;
  save(records: Record<string, DecidedCommandRecord>): void;
}

export const DECIDED_COMMANDS_STORAGE_KEY = 'dl_teacher_commands_decided_v1';
const DECIDED_COMMANDS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const DECIDED_COMMANDS_MAX_ENTRIES = 200;

export function pruneDecidedCommands(
  records: Record<string, DecidedCommandRecord>,
  now: number = Date.now(),
): Record<string, DecidedCommandRecord> {
  const kept = Object.entries(records || {})
    .filter(([, r]) => r && typeof r.decidedAt === 'number' && now - r.decidedAt <= DECIDED_COMMANDS_MAX_AGE_MS)
    .sort((a, b) => b[1].decidedAt - a[1].decidedAt)
    .slice(0, DECIDED_COMMANDS_MAX_ENTRIES);
  return Object.fromEntries(kept);
}

const localDecidedCommandStore: DecidedCommandStore = {
  load() {
    try {
      const raw = typeof localStorage !== 'undefined'
        ? localStorage.getItem(DECIDED_COMMANDS_STORAGE_KEY)
        : null;
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? pruneDecidedCommands(parsed)
        : {};
    } catch {
      return {};
    }
  },
  save(records) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(DECIDED_COMMANDS_STORAGE_KEY, JSON.stringify(pruneDecidedCommands(records)));
      }
    } catch {
      // Best-effort: the status write-back is still attempted every time.
    }
  },
};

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

/**
 * Team38: canonical JSON (sorted keys) so the doc the teacher saw on
 * the card can be compared with the live/claimed doc about to execute.
 * If type/owner/payload changed after the card was shown, approving
 * must NOT execute the changed command — the teacher never saw it.
 */
export function teacherCommandContentMatches(
  shown: TeacherCommandDoc,
  live: TeacherCommandDoc,
): boolean {
  const canon = (v: unknown): string => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
    if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
    const keys = Object.keys(v as Record<string, unknown>)
      .filter((k) => (v as Record<string, unknown>)[k] !== undefined)
      .sort();
    return `{${keys
      .map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  };
  return (
    shown.id === live.id &&
    shown.type === live.type &&
    shown.ownerUid === live.ownerUid &&
    shown.createdBy === live.createdBy &&
    canon(shown.payload) === canon(live.payload)
  );
}

export interface TeacherCommandInboxOptions {
  store: TeacherCommandStore;
  executor?: TeacherCommandExecutor;
  decidedStore?: DecidedCommandStore;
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
  private decided: Record<string, DecidedCommandRecord>;
  private busy = false;
  private unsub: (() => void) | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private ctx: TeacherCommandContext,
    private opts: TeacherCommandInboxOptions,
  ) {
    this.decided = (opts.decidedStore ?? localDecidedCommandStore).load();
  }

  /** Persist a decision BEFORE any status write-back attempt. */
  private markDecided(
    id: string,
    status: DecidedCommandRecord['status'],
    result: TeacherCommandResult,
  ): void {
    this.decided = pruneDecidedCommands({
      ...this.decided,
      [id]: { status, result: truncateTeacherCommandResult(result), decidedAt: Date.now() },
    });
    (this.opts.decidedStore ?? localDecidedCommandStore).save(this.decided);
  }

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
      // Decided in a previous run (card approved/rejected/expired) but
      // the doc is still 'pending' — its status write-back never landed.
      // Never show it again; retry the write-back so it drains.
      const decided = this.decided[d.id];
      if (decided) {
        try {
          await this.opts.store.updateStatus(d.id, decided.status, decided.result);
        } catch {
          // Still cannot land (offline / rules) — stays hidden locally.
        }
        continue;
      }
      const v = validateTeacherCommand(d);
      if (!v.ok) {
        // Expired or invalid: mark failed so it leaves 'pending' and is
        // never shown or executed. The write is best-effort — a failure
        // here only means the doc stays pending until the next snapshot,
        // where it is rejected again (never executed).
        const message = v.reason === 'expired' ? 'expired' : `invalid command: ${v.reason}`;
        this.markDecided(d.id, 'failed', { ok: false, message });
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
    // S8-24: claim busy BEFORE any await — the old code set it after the
    // re-read, so a reject (or second approve) tapped during the re-read
    // raced the execution, and an expired command could still execute
    // from the stale in-memory copy.
    this.busy = true;
    this.executedIds.add(cmd.id);
    let decisionRecorded = false;
    let toExecute: TeacherCommandDoc = cmd;
    try {
      // G10 (push 19): re-read the doc BEFORE executing. A second device
      // may already have applied/rejected it while the card was on screen.
      if (this.opts.store.getCommand) {
        let live: TeacherCommandDoc | null;
        try {
          live = await this.opts.store.getCommand(cmd.id);
        } catch (err) {
          console.warn('[teacherCommands] could not re-read command before approve, skipping execution:', cmd.id, err);
          // Not executed: allow a later snapshot to re-deliver it.
          this.executedIds.delete(cmd.id);
          return;
        }
        if (!live || live.status !== 'pending') {
          if (live && live.status !== 'pending' && live.status !== 'claimed') {
            this.markDecided(cmd.id, live.status, live.result ?? { ok: live.status === 'applied', message: 'already decided' });
          } else if (live?.status === 'claimed') {
            this.markDecided(cmd.id, 'failed', { ok: false, message: 'already claimed by another device' });
          }
          return;
        }
        // Team38: the live doc must be the command the card showed.
        if (!teacherCommandContentMatches(cmd, live)) {
          const message = 'command changed after it was shown — not executed';
          this.markDecided(cmd.id, 'failed', { ok: false, message });
          try {
            await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
          } catch {}
          return;
        }
        // S8-24: re-validate the LIVE doc (expiry included) and execute
        // the live copy, never the stale card copy.
        const v = validateTeacherCommand(live);
        if (!v.ok) {
          const message = v.reason === 'expired' ? 'expired' : `invalid command: ${v.reason}`;
          this.markDecided(cmd.id, 'failed', { ok: false, message });
          try {
            await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
          } catch {}
          return;
        }
        toExecute = live;
      } else {
        const v = validateTeacherCommand(cmd);
        if (!v.ok) {
          const message = v.reason === 'expired' ? 'expired' : `invalid command: ${v.reason}`;
          this.markDecided(cmd.id, 'failed', { ok: false, message });
          try {
            await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
          } catch {}
          return;
        }
      }
      // Review13 #10: atomic claim before execution. Null = another
      // device claimed/decided first — do not execute. A throw (old
      // rules without 'claimed', offline) falls back to the re-read
      // guard above so approval never breaks pre-publish.
      if (this.opts.store.claimCommand) {
        try {
          const claimed = await this.opts.store.claimCommand(cmd.id);
          if (!claimed) {
            this.markDecided(cmd.id, 'failed', { ok: false, message: 'already claimed by another device' });
            return;
          }
          // Review21 team11: re-validate the CLAIMED doc, not only the
          // pre-claim re-read. The claim transaction reads fresh, so a
          // command that expired (or was otherwise invalidated) between
          // the re-read and the claim must not execute from the stale
          // validation. claimed -> failed is an allowed transition.
          // (The validator requires status 'pending'; the claim already
          // moved the stored doc to 'claimed', so validate the claimed
          // copy as the pending doc it was claimed from.)
          const claimedValidation = validateTeacherCommand({ ...claimed, status: 'pending' });
          if (!claimedValidation.ok) {
            const message = claimedValidation.reason === 'expired'
              ? 'expired'
              : `invalid command: ${claimedValidation.reason}`;
            this.markDecided(cmd.id, 'failed', { ok: false, message });
            try {
              await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
            } catch {}
            return;
          }
          // Team38: same shown-vs-claimed guard at the claim boundary.
          if (!teacherCommandContentMatches(cmd, claimed)) {
            const message = 'command changed after it was shown — not executed';
            this.markDecided(cmd.id, 'failed', { ok: false, message });
            try {
              await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
            } catch {}
            return;
          }
          toExecute = claimed;
        } catch (err: any) {
          // army22: a claim whose outcome is UNKNOWN (network) may
          // have landed server-side — executing anyway risks double
          // execution. Only a rules denial (claimed not yet allowed
          // by published rules) may fall back to the re-read guard.
          const code = String(err?.code || '');
          if (!code.includes('permission-denied') && !code.includes('PERMISSION_DENIED')) {
            console.warn('[teacherCommands] claim outcome unknown, not executing:', cmd.id, err);
            this.executedIds.delete(cmd.id);
            return;
          }
          console.warn('[teacherCommands] claim denied by rules, falling back to re-read guard:', cmd.id, err);
        }
      }
      const executor = this.opts.executor ?? (await loadExecutor());
      const result = await executor(toExecute, this.ctx);
      // M2: re-read BEFORE writing back (see git history): if another
      // device already moved it out of pending, skip the write-back.
      let stillPending = true;
      if (this.opts.store.getCommand) {
        try {
          const live = await this.opts.store.getCommand(cmd.id);
          stillPending = !!live && (live.status === 'pending' || live.status === 'claimed');
        } catch {
          stillPending = true;
        }
      }
      // Persist the decision first: if the write-back is denied/offline,
      // the card must still never reappear after a restart/update.
      this.markDecided(cmd.id, result.ok ? 'applied' : 'failed', result);
      decisionRecorded = true;
      if (stillPending) {
        await this.opts.store.updateStatus(cmd.id, result.ok ? 'applied' : 'failed', result);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'execution failed';
      // army22 double-execution flip: a denied write-back after a
      // successful execution must not flip the recorded decision to
      // 'failed' — neither locally NOR in Firestore. The old catch
      // unconditionally wrote 'failed' even when decisionRecorded,
      // so an applied command read as failed server-side (and a
      // re-queue/retry could execute it again). The decided registry
      // retries the true write-back on the next snapshot.
      if (!decisionRecorded) {
        this.markDecided(cmd.id, 'failed', { ok: false, message });
        try {
          await this.opts.store.updateStatus(cmd.id, 'failed', { ok: false, message });
        } catch {}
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
    // Review13 #10: claim first — if another device already claimed it
    // for execution, this reject must not pretend it stopped anything.
    if (this.opts.store.claimCommand) {
      try {
        const claimed = await this.opts.store.claimCommand(cmd.id);
        if (!claimed) {
          this.markDecided(cmd.id, 'failed', { ok: false, message: 'already claimed by another device' });
          this.queue = this.queue.filter((d) => d.id !== cmd.id);
          this.busy = false;
          this.emit();
          return;
        }
      } catch (err: any) {
        // Review21 team11 (mirror of approve's army22 guard): only a
        // rules denial (old rules without 'claimed') may fall through
        // to the plain write-back. An unknown-outcome claim failure
        // must NOT mark the command rejected: the claim may not have
        // landed, another device may be executing it right now, and
        // the write-back transaction would flip its 'claimed' doc to
        // 'rejected' — an applied command recorded as rejected. Leave
        // it undecided; the next snapshot re-delivers the card.
        const code = String(err?.code || '');
        if (!code.includes('permission-denied') && !code.includes('PERMISSION_DENIED')) {
          console.warn('[teacherCommands] reject claim outcome unknown, not rejecting:', cmd.id, err);
          this.executedIds.delete(cmd.id);
          this.busy = false;
          this.emit();
          return;
        }
        // Old rules: fall through to the plain write-back.
      }
    }
    this.markDecided(cmd.id, 'rejected', { ok: false, message: 'rejected by teacher' });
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
