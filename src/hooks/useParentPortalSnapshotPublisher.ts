/**
 * Background snapshot publisher hook (teacher view only — mounted in MainApp
 * inside AppProvider; it never runs on the homework/portal public routes).
 *
 * - Publishes ONLY for students that have a portal token (local map).
 * - Per-student content-hash dedupe: unchanged students are skipped.
 * - Debounce ~5s after data changes; a 60s interval re-checks for retries.
 * - Offline / timeout / quota cooldown: the dirty flag is kept (the last
 *   published hash is NOT updated) and the publish is retried after a 60s
 *   cooldown — no tight loop.
 * - Archived students: kept (snapshot retained), never deleted here.
 */
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  auth,
  isFirestoreWriteQuotaExhaustedToday
} from '../shared/firebaseCloudSync';
import {
  getLocalParentPortalToken,
  hashParentPortalSnapshot,
  publishParentPortalSnapshot
} from '../shared/parentPortalService';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

export function useParentPortalSnapshotPublisher(): void {
  const { students, groups, lessons, groupWeeklySessions, payments, getFullLessonsSnapshot } = useApp();
  const publishedHashesRef = useRef<Map<string, string>>(new Map());
  const retryAfterRef = useRef<Map<string, number>>(new Map());
  const dataRef = useRef({ students, groups, lessons, groupWeeklySessions, payments, getFullLessonsSnapshot });
  dataRef.current = { students, groups, lessons, groupWeeklySessions, payments, getFullLessonsSnapshot };

  useEffect(() => {
    let cancelled = false;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const runPublishPass = async () => {
      if (cancelled) return;
      const uid = auth?.currentUser?.uid || '';
      if (!uid) return;
      if (isFirestoreWriteQuotaExhaustedToday()) return;
      const {
        students: s,
        groups: g,
        lessons: l,
        groupWeeklySessions: ws,
        payments: p,
        getFullLessonsSnapshot: getFull
      } = dataRef.current;
      // BUG-16/R4: attendance (and last-5 / open-homework) must be counted
      // from the FULL lessons history, not the 60-day RAM window in `lessons`
      // — otherwise the counts shrink as completed+paid lessons age out of
      // RAM. getFullLessonsSnapshot() reads fullLessonsRef (dl_lessons mirror).
      const fullLessons = getFull ? getFull() : (l || []);
      const groupsById = new Map((g || []).map((gr) => [gr.id, gr]));
      for (const student of s || []) {
        if (cancelled) return;
        if (!student?.id || student.status === 'archived') continue;
        if (!getLocalParentPortalToken(student.id)) continue; // no portal link yet
        const retryAt = retryAfterRef.current.get(student.id) || 0;
        if (Date.now() < retryAt) continue;
        const snapshot = buildParentPortalSnapshotForStudent(
          student,
          groupsById.get(student.groupId),
          fullLessons,
          g || [],
          ws || [],
          p || []
        );
        snapshot.ownerUid = uid;
        const hash = hashParentPortalSnapshot(snapshot);
        if (publishedHashesRef.current.get(student.id) === hash) continue; // unchanged
        const ok = await publishParentPortalSnapshot(snapshot);
        if (cancelled) return;
        if (ok) {
          publishedHashesRef.current.set(student.id, hash);
          retryAfterRef.current.delete(student.id);
        } else {
          // Keep dirty; retry after a 60s cooldown (no tight loop).
          retryAfterRef.current.set(student.id, Date.now() + 60 * 1000);
        }
      }
    };

    const schedule = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        void runPublishPass();
      }, 5000);
    };
    schedule();
    const interval = setInterval(() => {
      void runPublishPass();
    }, 60 * 1000);
    return () => {
      cancelled = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      clearInterval(interval);
    };
    // Re-schedule on data changes (debounced); the interval re-checks for retries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [students, groups, lessons, groupWeeklySessions, payments]);
}
