import { useCallback, useEffect, useState } from 'react';
import { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';
import {
  getCurrentHomeworkOwnerUid,
  getHomeworkLastRefreshTimestamp,
  getLocalAssignments,
  getLocalSubmissions,
  subscribeTeacherAuth,
  syncAndFetchTeacherAssignments
} from '../shared/homeworkStorageSync';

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
  return nowMs - lastRefreshMs > HOMEWORK_CACHE_STALE_AFTER_MS;
}

/**
 * Shared React hook providing account-isolated HomeworkAssignments and HomeworkSubmissions.
 * Quota-optimized: reads from local authoritative storage and P2P sync events by default,
 * and fetches from Homework Cloud on-demand when `refresh()` is explicitly invoked.
 */
export function useSyncedHomeworkData(): SyncedHomeworkDataState {
  const [ownerUid, setOwnerUid] = useState<string | null>(() => getCurrentHomeworkOwnerUid());
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>(() =>
    getLocalAssignments(ownerUid)
  );
  const [submissions, setSubmissions] = useState<HomeworkSubmission[]>(() =>
    getLocalSubmissions(ownerUid)
  );
  const [loading, setLoading] = useState<boolean>(false);

  const reloadLocalSnapshot = useCallback((uidOverride?: string | null) => {
    const activeUid = uidOverride !== undefined ? uidOverride : getCurrentHomeworkOwnerUid();
    setAssignments(getLocalAssignments(activeUid));
    setSubmissions(getLocalSubmissions(activeUid));
  }, []);

  const refresh = useCallback(async () => {
    const uid = getCurrentHomeworkOwnerUid();
    setLoading(true);
    try {
      await syncAndFetchTeacherAssignments(undefined, { force: true });
    } catch {
      // Keep local snapshot if offline
    } finally {
      reloadLocalSnapshot(uid);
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
  // listener, no polling. Concurrent mounts collapse into one cloud sync via
  // the in-flight dedup inside syncAndFetchTeacherAssignments, and a
  // successful pull advances the timestamp, so later mounts skip the pull.
  useEffect(() => {
    if (isHomeworkCacheStale(getHomeworkLastRefreshTimestamp('assignments'))) {
      void refresh();
    }
  }, [refresh]);

  useEffect(() => {
    const unsubAuth = subscribeTeacherAuth((user) => {
      const nextUid = user?.uid?.trim() || null;
      setOwnerUid(nextUid);
      setAssignments(getLocalAssignments(nextUid));
      setSubmissions(getLocalSubmissions(nextUid));
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    reloadLocalSnapshot(ownerUid);

    const handleLocalMutation = () => {
      reloadLocalSnapshot(getCurrentHomeworkOwnerUid());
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

