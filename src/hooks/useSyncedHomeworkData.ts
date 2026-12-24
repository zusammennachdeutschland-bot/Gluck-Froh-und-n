import { useCallback, useEffect, useRef, useState } from 'react';
import { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';
// Bundle team E: homeworkStorageSync loads on demand; the hook
// starts empty, then reloads/subscribes exactly once it lands.
type HomeworkStorageSyncModule = typeof import('../shared/homeworkStorageSync');
let homeworkModule: HomeworkStorageSyncModule | null = null;
let homeworkPromise: Promise<HomeworkStorageSyncModule> | null = null;
const loadHomeworkModule = (): Promise<HomeworkStorageSyncModule> => {
  if (!homeworkPromise) {
    homeworkPromise = import('../shared/homeworkStorageSync')
      .then((m) => { homeworkModule = m; return m; })
      .catch((err) => { homeworkPromise = null; throw err; });
  }
  return homeworkPromise;
};
export const preloadSyncedHomeworkModule = (): Promise<void> =>
  loadHomeworkModule().then(() => undefined);
const getCurrentHomeworkOwnerUid = (): string | null =>
  homeworkModule ? homeworkModule.getCurrentHomeworkOwnerUid() : null;
const getHomeworkLastRefreshTimestamp = (kind: string): number =>
  homeworkModule ? homeworkModule.getHomeworkLastRefreshTimestamp(kind) : 0;
const getLocalAssignments = (uid?: string | null): HomeworkAssignment[] =>
  homeworkModule ? homeworkModule.getLocalAssignments(uid) : [];
const getLocalSubmissions = (uid?: string | null): HomeworkSubmission[] =>
  homeworkModule ? homeworkModule.getLocalSubmissions(uid) : [];
const subscribeTeacherAuth: HomeworkStorageSyncModule['subscribeTeacherAuth'] = (cb) => {
  if (homeworkModule) return homeworkModule.subscribeTeacherAuth(cb);
  let unsub: (() => void) | null = null;
  let cancelled = false;
  void loadHomeworkModule()
    .then((m) => { if (!cancelled) unsub = m.subscribeTeacherAuth(cb); })
    .catch(() => undefined);
  return () => { cancelled = true; if (unsub) unsub(); };
};
const syncAndFetchTeacherAssignments: HomeworkStorageSyncModule['syncAndFetchTeacherAssignments'] = ((...args: any[]) =>
  loadHomeworkModule().then((m) => (m.syncAndFetchTeacherAssignments as any)(...args))
) as HomeworkStorageSyncModule['syncAndFetchTeacherAssignments'];

export interface SyncedHomeworkDataState {
  assignments: HomeworkAssignment[];
  submissions: HomeworkSubmission[];
  loading: boolean;
  isAuthenticated: boolean;
  currentOwnerUid: string | null;
  refresh: () => Promise<void>;
}

/**
 * How old the cached homework data may be before a mount pulls fresh data
 * from the cloud — the same 60s rule the homework modal uses (Q18).
 */
export const HOMEWORK_CACHE_STALE_AFTER_MS = 60_000;

/**
 * Pure staleness rule for the cached homework data: stale when the last
 * successful cloud sync (the 'assignments' timestamp, stamped only on a
 * sync that fetched assignments AND submissions) is older than
 * HOMEWORK_CACHE_STALE_AFTER_MS. `lastRefreshMs = 0` (never synced) is stale.
 */
export function isHomeworkCacheStale(lastRefreshMs: number, nowMs: number = Date.now()): boolean {
  // Round16: NaN/Infinity/far-future stamps (clock skew, poisoned
  // storage) made the cache "fresh" forever and suppressed every pull.
  if (!Number.isFinite(lastRefreshMs) || !Number.isFinite(nowMs)) return true;
  if (lastRefreshMs - nowMs > HOMEWORK_CACHE_STALE_AFTER_MS) return true;
  return nowMs - lastRefreshMs > HOMEWORK_CACHE_STALE_AFTER_MS;
}

/** Poll cadence for opt-in modal surfaces (report/lesson/dispatch). */
export const HOMEWORK_MODAL_POLL_INTERVAL_MS = 30_000;
/** A poll tick only pulls when the last successful sync is this old, so
 * several polling surfaces collapse into roughly one pull per interval. */
export const HOMEWORK_MODAL_POLL_MIN_STALE_MS = 25_000;

export function shouldPollHomeworkNow(
  lastRefreshMs: number,
  nowMs: number = Date.now(),
  documentHidden = false
): boolean {
  if (documentHidden) return false;
  if (!Number.isFinite(lastRefreshMs) || !Number.isFinite(nowMs)) return true;
  if (lastRefreshMs - nowMs > HOMEWORK_CACHE_STALE_AFTER_MS) return true;
  return nowMs - lastRefreshMs >= HOMEWORK_MODAL_POLL_MIN_STALE_MS;
}

/**
 * Shared React hook providing account-isolated HomeworkAssignments and HomeworkSubmissions.
 * Quota-optimized: reads from local authoritative storage and P2P sync events by default,
 * and fetches from Homework Cloud on-demand when `refresh()` is explicitly invoked.
 */
/**
 * Hang hunt 2026-12-24 (home render / navigation / resume): three
 * home widgets (HomeworkFollowUp, SmartDailySummary, Tomorrows)
 * each mount this hook, and EACH instance re-read + JSON.parsed the
 * full assignments/submissions localStorage blobs on mount, on the
 * auth callback, on the ownerUid effect — which re-runs on every
 * return to Home because keep-alive <Activity> remounts effects —
 * and after every stale (>60 s) cloud pull. Every parse minted new
 * array identities, busting the widgets' memos and re-running the
 * follow-up list build on the navigation commit.
 *
 * One shared snapshot per owner uid instead: instances reuse the
 * parsed arrays (stable identity, memos hold) until a real
 * invalidation — a homework mutation event, an explicit refresh's
 * pull completing, or an owner change — forces one re-parse that
 * every instance then shares. Mutation events are coalesced by
 * event-object identity (all listeners receive the same Event), so
 * a later distinct mutation always re-reads.
 */
interface HomeworkSnapshot {
  uid: string | null;
  assignments: HomeworkAssignment[];
  submissions: HomeworkSubmission[];
}
let sharedHomeworkSnapshot: HomeworkSnapshot | null = null;
let lastHandledMutationEvent: object | null = null;
// Concurrent refresh() calls (three home widgets remounting their
// stale-check effect on the same tab return) share ONE cloud pull
// and ONE forced re-parse; a later refresh is a new generation and
// pulls/forces again exactly as before.
let homeworkRefreshInFlight: Promise<void> | null = null;
let homeworkRefreshGeneration = 0;
let homeworkRefreshForcedGeneration = 0;

function readHomeworkSnapshot(
  uid: string | null,
  force: boolean,
): HomeworkSnapshot {
  if (!force && sharedHomeworkSnapshot && sharedHomeworkSnapshot.uid === uid) {
    return sharedHomeworkSnapshot;
  }
  const snapshot: HomeworkSnapshot = {
    uid,
    assignments: getLocalAssignments(uid),
    submissions: getLocalSubmissions(uid),
  };
  // Bundle E merge guard: before the lazy homework chunk lands the
  // getters above return empty arrays — never cache that placeholder
  // as the shared snapshot, or a null-uid scope would keep serving
  // it after the chunk loads (the load effect reloads non-forced).
  if (homeworkModule) sharedHomeworkSnapshot = snapshot;
  return snapshot;
}

export function useSyncedHomeworkData(options?: {
  /** Modal surfaces only: while enabled, pull at most once per
   * HOMEWORK_MODAL_POLL_INTERVAL_MS (visible tab only) so a submission
   * that lands while the teacher is looking at the report/lesson/
   * dispatch queue arrives without closing and reopening it. Always-
   * mounted dashboard widgets must NOT enable this (quota). */
  pollWhileOpen?: boolean;
}): SyncedHomeworkDataState {
  const [ownerUid, setOwnerUid] = useState<string | null>(() => getCurrentHomeworkOwnerUid());
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>(() =>
    readHomeworkSnapshot(ownerUid, false).assignments
  );
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>(() =>
    readHomeworkSnapshot(ownerUid, false).submissions
  );
  const [loading, setLoading] = useState<boolean>(false);

  const reloadLocalSnapshot = useCallback((
    uidOverride?: string | null,
    force = false,
  ) => {
    const activeUid = uidOverride !== undefined ? uidOverride : getCurrentHomeworkOwnerUid();
    const snapshot = readHomeworkSnapshot(activeUid, force);
    setAssignments(snapshot.assignments);
    setSubmissions(snapshot.submissions);
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    if (!homeworkRefreshInFlight) {
      homeworkRefreshGeneration += 1;
      homeworkRefreshInFlight = (async () => {
        try {
          await syncAndFetchTeacherAssignments(undefined, { force: true });
        } catch {
          // Keep local snapshot if offline
        }
      })().finally(() => { homeworkRefreshInFlight = null; });
    }
    const generation = homeworkRefreshGeneration;
    try {
      await homeworkRefreshInFlight;
    } finally {
      // P2 (2026-12-08): re-read the uid AFTER the sync — capturing it
      // before meant an auth restore landing during the sync reloaded
      // the unauthenticated scope, so assignments stored under the
      // teacher scope stayed invisible ("linked assignment not found").
      // The pull may have rewritten local storage: one forced
      // re-parse per refresh generation, shared by every instance.
      const force = homeworkRefreshForcedGeneration < generation;
      if (force) homeworkRefreshForcedGeneration = generation;
      reloadLocalSnapshot(getCurrentHomeworkOwnerUid(), force);
      setLoading(false);
    }
  }, [reloadLocalSnapshot]);

  // Parent-report path (Q18 follow-up): render instantly from the local cache,
  // then pull once from the cloud when the cached homework data is stale — the
  // same 60s rule the homework modal uses. The parent report modal and the
  // dispatch queue only ever read LOCAL submissions, so without this a
  // submission that landed after the teacher's last sync never reaches a
  // parent report ("لم يحل الواجب بعد" for a homework the student solved).
  // One read when this hook mounts (i.e. when a report is built); no
  // listener. Modal surfaces additionally opt into bounded polling below.
  // Concurrent mounts collapse into one cloud sync via
  // the in-flight dedup inside syncAndFetchTeacherAssignments, and a
  // successful pull advances the timestamp, so later mounts skip the pull.
  useEffect(() => {
    if (isHomeworkCacheStale(getHomeworkLastRefreshTimestamp('assignments'))) {
      void refresh();
    }
  }, [refresh]);

  // Bundle E: once the homework chunk lands, populate the local
  // snapshot (initial state was empty) and run the stale pull.
  useEffect(() => {
    let cancelled = false;
    void loadHomeworkModule().then(() => {
      if (cancelled) return;
      reloadLocalSnapshot(getCurrentHomeworkOwnerUid());
      if (isHomeworkCacheStale(getHomeworkLastRefreshTimestamp('assignments'))) {
        void refresh();
      }
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [refresh, reloadLocalSnapshot]);

  const pollWhileOpen = Boolean(options?.pollWhileOpen);
  const pollInFlightRef = useRef(false);
  useEffect(() => {
    if (!pollWhileOpen) return;
    const pollId = window.setInterval(() => {
      if (pollInFlightRef.current) return;
      if (
        !shouldPollHomeworkNow(
          getHomeworkLastRefreshTimestamp('assignments'),
          Date.now(),
          typeof document !== 'undefined' && document.hidden
        )
      ) {
        return;
      }
      pollInFlightRef.current = true;
      void refresh().finally(() => {
        pollInFlightRef.current = false;
      });
    }, HOMEWORK_MODAL_POLL_INTERVAL_MS);
    return () => window.clearInterval(pollId);
  }, [pollWhileOpen, refresh]);

  useEffect(() => {
    const unsubAuth = subscribeTeacherAuth((user) => {
      const nextUid = user?.uid?.trim() || null;
      setOwnerUid(nextUid);
      // Same uid reuses the shared snapshot; a uid change misses
      // the cache key and parses that owner's scope once.
      const snapshot = readHomeworkSnapshot(nextUid, false);
      setAssignments(snapshot.assignments);
      setSubmissions(snapshot.submissions);
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    reloadLocalSnapshot(ownerUid);

    const handleLocalMutation = (event: Event) => {
      // A real mutation invalidates the shared snapshot — but all
      // hook instances receive the SAME Event object, so only the
      // first re-parses; the rest adopt the fresh shared arrays.
      const force = lastHandledMutationEvent !== event;
      if (force) lastHandledMutationEvent = event;
      reloadLocalSnapshot(getCurrentHomeworkOwnerUid(), force);
    };

    window.addEventListener('glueck-homework-sync-updated', handleLocalMutation);
    window.addEventListener('gluck-homework-deleted', handleLocalMutation);
    window.addEventListener('gluck-homework-restored', handleLocalMutation);
    window.addEventListener('storage', handleLocalMutation);

    return () => {
      window.removeEventListener('glueck-homework-sync-updated', handleLocalMutation);
      window.removeEventListener('gluck-homework-deleted', handleLocalMutation);
      window.removeEventListener('gluck-homework-restored', handleLocalMutation);
      window.removeEventListener('storage', handleLocalMutation);
    };
  }, [ownerUid, reloadLocalSnapshot]);

  return {
    assignments,
    submissions,
    loading,
    isAuthenticated: Boolean(ownerUid),
    currentOwnerUid: ownerUid,
    refresh
  };
}

