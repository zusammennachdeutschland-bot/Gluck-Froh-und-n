/**
 * D16-16 (2026-12-24): single resume coordinator.
 *
 * Returning to the app used to fire every subsystem's own
 * visibilitychange/focus/appStateChange handler in the same frame
 * (notification rebuild, update check, worship resync, …) — the
 * resume storm behind the "cards don't tap after switching back"
 * hang. Heavy foreground work now registers here instead: ONE pair
 * of DOM listeners, burst dedupe (visibility+focus+appState fire
 * together), and tasks run sequentially, each on an idle slice, so
 * the first frame back stays responsive. Lightweight clock ticks
 * (countdowns, elapsed timers) intentionally stay direct — they
 * must update immediately and cost nothing.
 */

export type ResumeTask = () => void | Promise<void>;

export interface ResumeTaskOptions {
  /** Skip the task if it last ran less than this long ago. */
  minIntervalMs?: number;
}

interface RegisteredTask {
  id: string;
  task: ResumeTask;
  minIntervalMs: number;
  lastRunAt: number;
}

export interface ResumeCoordinatorDeps {
  /** Schedule `cb` on an idle slice (requestIdleCallback in prod). */
  scheduleIdle: (cb: () => void) => void;
  now: () => number;
  /** Notifications closer together than this are one resume. */
  burstWindowMs?: number;
}

export interface ResumeCoordinator {
  register: (id: string, task: ResumeTask, options?: ResumeTaskOptions) => () => void;
  /** Signal a foreground resume (any source). Bursts coalesce. */
  notifyResume: (source?: string) => void;
  /** Test/diagnostic: resolves when no pass is running or queued. */
  whenIdle: () => Promise<void>;
  taskIds: () => string[];
}

export function createResumeCoordinator(deps: ResumeCoordinatorDeps): ResumeCoordinator {
  const burstWindowMs = deps.burstWindowMs ?? 2000;
  const tasks = new Map<string, RegisteredTask>();
  // Cue2 (2026-12-25): lastRunAt survives unregister. React effects
  // clean up then re-register on dependency changes; deleting the
  // entry on cleanup erased the throttle, so a minInterval task
  // re-ran on the very next resume. Tombstones are keyed by task id
  // (bounded by the fixed set of subsystem ids).
  const lastRunAtById = new Map<string, number>();
  let lastAcceptedAt = -Infinity;
  let running = false;
  let queuedPass = false;
  let idleWaiters: Array<() => void> = [];

  const settleWaiters = () => {
    if (running || queuedPass) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  };

  const runPass = async (): Promise<void> => {
    running = true;
    try {
      // Snapshot: tasks registered/unregistered mid-pass apply to
      // the NEXT pass, never corrupt this one.
      for (const entry of Array.from(tasks.values())) {
        if (tasks.get(entry.id) !== entry) continue; // unregistered/replaced
        const now = deps.now();
        if (entry.minIntervalMs > 0 && now - entry.lastRunAt < entry.minIntervalMs) continue;
        entry.lastRunAt = now;
        lastRunAtById.set(entry.id, now);
        // Stagger: every task gets its own idle slice, sequentially.
        await new Promise<void>((resolve) => deps.scheduleIdle(resolve));
        if (tasks.get(entry.id) !== entry) continue;
        try {
          await entry.task();
        } catch (err) {
          // One failing subsystem never blocks the rest of resume.
          console.warn(`[resume] task "${entry.id}" failed:`, err);
        }
      }
    } finally {
      running = false;
      if (queuedPass) {
        queuedPass = false;
        void runPass();
      } else {
        settleWaiters();
      }
    }
  };

  return {
    register(id, task, options) {
      const entry: RegisteredTask = {
        id,
        task,
        minIntervalMs: Math.max(0, options?.minIntervalMs ?? 0),
        // Preserve the throttle across re-registration AND across
        // an unregister/re-register cycle (effect cleanup first).
        lastRunAt: tasks.get(id)?.lastRunAt ?? lastRunAtById.get(id) ?? -Infinity
      };
      tasks.set(id, entry);
      return () => {
        if (tasks.get(id) === entry) {
          lastRunAtById.set(id, entry.lastRunAt);
          tasks.delete(id);
        }
      };
    },
    notifyResume() {
      const now = deps.now();
      if (now - lastAcceptedAt < burstWindowMs) return; // same resume, other signal
      lastAcceptedAt = now;
      if (running) {
        queuedPass = true; // at most one extra pass, never a pile-up
        return;
      }
      void runPass();
    },
    whenIdle() {
      if (!running && !queuedPass) return Promise.resolve();
      return new Promise<void>((resolve) => idleWaiters.push(resolve));
    },
    taskIds() {
      return Array.from(tasks.keys());
    }
  };
}

function scheduleIdleSlice(cb: () => void): void {
  const ric = (globalThis as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => void)
    | undefined;
  if (typeof ric === 'function') {
    // Timeout caps the wait: resume work still lands promptly on a
    // busy main thread, just not in the first frame back.
    ric(cb, { timeout: 2000 });
  } else {
    setTimeout(cb, 50);
  }
}

/** App-wide singleton. DOM listeners are installed exactly once,
 * lazily on first registration; Capacitor appStateChange callers
 * forward into notifyResume() (native signal, same burst dedupe). */
export const resumeCoordinator: ResumeCoordinator = createResumeCoordinator({
  scheduleIdle: scheduleIdleSlice,
  now: () => Date.now()
});

let listenersInstalled = false;
function ensureResumeListeners(): void {
  if (listenersInstalled) return;
  listenersInstalled = true;
  try {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') resumeCoordinator.notifyResume('visibility');
      });
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('focus', () => resumeCoordinator.notifyResume('focus'));
    }
  } catch {
    // Non-browser runtime: notifyResume() still works when called.
  }
}

export function registerResumeTask(
  id: string,
  task: ResumeTask,
  options?: ResumeTaskOptions
): () => void {
  ensureResumeListeners();
  return resumeCoordinator.register(id, task, options);
}

export function notifyAppResume(source?: string): void {
  ensureResumeListeners();
  resumeCoordinator.notifyResume(source);
}
