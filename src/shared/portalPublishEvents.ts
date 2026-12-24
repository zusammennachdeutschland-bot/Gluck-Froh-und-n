/**
 * Portal snapshot republish channel.
 *
 * Teacher direction (2026-11-30, P0 fix): portal snapshots publish ONLY
 * after a lesson is saved or a lesson is cancelled — no periodic or
 * background republish at all. The ~60s interval + app-start/data-change
 * auto-publish used to republish every tokened student on every pass
 * (~19,200 Firestore writes/day), because the hash dedupe never matched.
 *
 * The publisher hook (useParentPortalSnapshotPublisher) listens for this
 * event; AppContext dispatches it at the end of saveLessonReport and
 * cancelLesson. Debounce + retry live in the hook; this module is only
 * the event name + a safe dispatch helper (same pattern as backNavigation).
 */
export const PORTAL_REPUBLISH_EVENT = 'glueck-portal-republish';

/**
 * D16 (2026-12-24): minimal dirty tracking. A save used to rebuild
 * EVERY tokened student's snapshot (~71 builds + per-student mirror
 * reads) and rely on the content hash to skip the writes. Callers that
 * know what changed now name it — the publisher hook rebuilds only
 * those students. A call with no detail (or an unresolvable one) still
 * runs the full pass, so legacy/unknown triggers keep the old
 * correctness (archived sweep, token heal) at the old cost.
 */
export interface PortalRepublishDetail {
  studentIds?: string[];
  groupIds?: string[];
  lessonIds?: string[];
}

export function hasPortalRepublishScope(detail?: PortalRepublishDetail | null): boolean {
  if (!detail || typeof detail !== 'object') return false;
  return [detail.studentIds, detail.groupIds, detail.lessonIds].some(
    (ids) => Array.isArray(ids) && ids.some((id) => typeof id === 'string' && id.trim())
  );
}

interface PortalDirtyStudentLike { id?: string; groupId?: string }
interface PortalDirtyLessonLike {
  id?: string;
  groupId?: string;
  studentId?: string;
  studentPayments?: Record<string, unknown> | null;
  report?: {
    studentPayments?: Record<string, unknown> | null;
    studentAttendance?: Record<string, unknown> | null;
  } | null;
}

/**
 * Resolve a dirty detail to the exact student ids whose snapshot can
 * have changed, or null for "full pass" (no scope, an unknown lesson,
 * or an unknown student — e.g. an archived student no longer in the
 * list, whose revoke sweep must not be skipped). A group with no
 * current members contributes nobody (a moved-out/emptied group has no
 * snapshot to rebuild); 'quick_group' likewise.
 * Lesson scope mirrors isLessonForStudent: a 1:1 lesson touches only
 * its student, a group lesson touches the group's current members;
 * per-student payment/attendance keys on the lesson are always added.
 */
export function resolvePortalDirtyStudentIds(
  detail: PortalRepublishDetail | null | undefined,
  students: PortalDirtyStudentLike[],
  lessons: PortalDirtyLessonLike[]
): Set<string> | null {
  if (!hasPortalRepublishScope(detail)) return null;
  const studentList = Array.isArray(students) ? students : [];
  const knownStudentIds = new Set(studentList.map((s) => s?.id).filter(Boolean) as string[]);
  const dirty = new Set<string>();
  for (const id of detail!.studentIds || []) {
    if (typeof id !== 'string' || !id.trim()) continue;
    if (!knownStudentIds.has(id)) return null;
    dirty.add(id);
  }
  const addGroupMembers = (groupId?: string) => {
    if (!groupId || groupId === 'quick_group') return;
    for (const s of studentList) {
      if (s?.id && s.groupId === groupId) dirty.add(s.id);
    }
  };
  for (const groupId of detail!.groupIds || []) {
    if (typeof groupId === 'string' && groupId.trim()) addGroupMembers(groupId);
  }
  const lessonById = new Map<string, PortalDirtyLessonLike>();
  for (const l of Array.isArray(lessons) ? lessons : []) {
    if (l?.id) lessonById.set(l.id, l);
  }
  for (const lessonId of detail!.lessonIds || []) {
    if (typeof lessonId !== 'string' || !lessonId.trim()) continue;
    const lesson = lessonById.get(lessonId);
    if (!lesson) return null;
    if (lesson.studentId) {
      if (knownStudentIds.has(lesson.studentId)) dirty.add(lesson.studentId);
    } else {
      addGroupMembers(lesson.groupId);
    }
    for (const key of [
      ...Object.keys(lesson.studentPayments || {}),
      ...Object.keys(lesson.report?.studentPayments || {}),
      ...Object.keys(lesson.report?.studentAttendance || {}),
    ]) {
      if (knownStudentIds.has(key)) dirty.add(key);
    }
  }
  return dirty;
}

/**
 * Ask the publisher hook to run a (debounced) publish pass, scoped to
 * the changed student(s)/group(s)/lesson(s) when the caller knows
 * them. Safe to call outside a browser (no-op when `window` is
 * missing) and never throws — publishing must never break the
 * save/cancel flow.
 */
export function requestPortalRepublish(detail?: PortalRepublishDetail): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
    return;
  }
  try {
    window.dispatchEvent(new CustomEvent(PORTAL_REPUBLISH_EVENT, { detail }));
  } catch {
    // Publishing is best-effort; the save/cancel itself already succeeded.
  }
}
