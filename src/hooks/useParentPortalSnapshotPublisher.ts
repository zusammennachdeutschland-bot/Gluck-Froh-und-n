/**
 * Snapshot publisher hook (teacher view only — mounted in MainApp
 * inside AppProvider; it never runs on the homework/portal public routes).
 *
 * Teacher direction (2026-11-30, P0 fix): snapshots publish ONLY after a
 * lesson is saved or a lesson is cancelled. There is NO periodic pass, NO
 * publish on app start, and NO publish on data changes — the old ~60s
 * interval + data-change debounce republished every tokened student on
 * every pass (~19,200 Firestore writes/day at 20 students × 8h open),
 * because the hash dedupe never matched (lastUpdatedAt was inside the
 * hashed object — fixed in hashParentPortalSnapshot).
 *
 * - Publishes ONLY for students that have a portal token (local map).
 * - Per-student content-hash dedupe: unchanged students are skipped.
 * - Trigger: the `glueck-portal-republish` event, dispatched by AppContext
 *   at the end of saveLessonReport and cancelLesson (see
 *   src/shared/portalPublishEvents.ts). A pass is debounced ~5s after the
 *   event so a save + immediate cancel collapse into one pass.
 * - Offline / timeout / quota cooldown: the dirty flag is kept (the last
 *   published hash is NOT updated) and the publish is retried once after a
 *   60s cooldown via a one-shot timer — no recurring interval.
 * - Archived students: kept (snapshot retained), never deleted here.
 *
 * Explicit one-shot publishes are NOT part of this hook and stay as they
 * are: the "حدّث البيانات الآن" buttons (StudentProfileModal,
 * ParentPortalManagementPage) and the publish right after a sibling merge
 * are teacher-pressed actions, not background triggers.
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
import { PORTAL_REPUBLISH_EVENT } from '../shared/portalPublishEvents';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

export function useParentPortalSnapshotPublisher(): void {
  const { students, groups, lessons, groupWeeklySessions, payments, getFullLessonsSnapshot } = useApp();
  const publishedHashesRef = useRef<Map<string, string>>(new Map());
  const retryAfterRef = useRef<Map<string, number>>(new Map());
  const dataRef = useRef({ students, groups, lessons, groupWeeklySessions, payments, getFullLessonsSnapshot });
  dataRef.current = { students, groups, lessons, groupWeeklySessions, payments, getFullLessonsSnapshot };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedulePass = (delayMs: number) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void runPublishPass();
      }, delayMs);
    };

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
      let anyFailed = false;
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
          // Keep dirty; retry once after a 60s cooldown (one-shot timer,
          // not an interval — the retry chain only lives while something
          // is still dirty).
          anyFailed = true;
          retryAfterRef.current.set(student.id, Date.now() + 60 * 1000);
        }
      }
      if (anyFailed && !cancelled) {
        schedulePass(60 * 1000);
      }
    };

    // Lesson saved or cancelled → debounced publish pass. Nothing else
    // triggers a pass: no mount publish, no interval, no data-change watch.
    const onRepublishRequested = () => {
      schedulePass(5000);
    };
    window.addEventListener(PORTAL_REPUBLISH_EVENT, onRepublishRequested);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener(PORTAL_REPUBLISH_EVENT, onRepublishRequested);
    };
    // Subscribe once: data is read from dataRef at pass time, so the effect
    // must NOT re-run (and re-subscribe) on data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
