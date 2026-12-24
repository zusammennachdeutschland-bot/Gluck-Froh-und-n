import { Lesson, Group, Student } from '../types';
import { HomeworkAssignment, HomeworkSubmission } from '../shared/homeworkTypes';
import { parseLocalDate, formatLocalDate, parseTime } from './timeUtils';
import {
  OnlineHomeworkFollowUpSummary,
  OnlineHomeworkValidationResult,
  evaluateOnlineHomeworkFollowUp,
  isOnlineHomeworkValid,
  resolveLinkedOnlineHomeworkForLesson
} from './lessonHomeworkLinkUtils';
// Bundle team E: sanitizeDocId reproduced verbatim (tiny) so this
// entry-graph util does not pull homeworkStorageSync into entry.
const sanitizeDocId = (rawId: string): string => {
  const raw = typeof rawId === 'string' || typeof rawId === 'number' || typeof rawId === 'bigint'
    ? String(rawId)
    : '';
  const clean = raw.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim();
  return (clean || 'hw_default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
};
import { compareLessonsChronologically, normalizeName } from './lessonUtils';

export type HomeworkTrackingMode = 'normal' | 'online';

// R23 R21: synced/legacy variant tokens (' Archived ', deleted:'false',
// status:' Completed ') bypassed every strict === gate below — an
// archived group still got follow-ups, a cancelled lesson counted as
// previous homework, a completed submission read as not started.
const normToken = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');
// R23 R30: archived:'yes'/'on'/1 and isArchived/deletedAt tombstones
// still got follow-ups; numeric ids never matched their string twin;
// homeworkFollowUpSentAt:'false' suppressed a real follow-up.
const flagTrue = (v: unknown): boolean =>
  v === true || v === 1 || ['true', 'yes', 'on', '1'].includes(normToken(v));
const hasStamp = (v: unknown): boolean =>
  typeof v === 'number' ? v > 0
  : typeof v === 'string'
    ? !['', 'false', 'no', 'off', '0', 'null', 'undefined'].includes(normToken(v))
    : Boolean(v);
const isGoneEntity = (e: any): boolean =>
  Boolean(e) && (flagTrue(e.deleted) || flagTrue(e.archived)
    || flagTrue(e.isDeleted) || flagTrue(e.isArchived)
    || hasStamp(e.deletedAt) || hasStamp(e.archivedAt)
    || ['archived', 'deleted'].includes(normToken(e.status)));
const lessonStatus = (l: any): string => normToken(l?.status).replace(/[\s-]+/g, '_');
const isLessonGone = (l: any): boolean =>
  !l || isGoneEntity(l) || ['cancelled', 'canceled'].includes(lessonStatus(l));
const trimId = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const followUpSent = (l: any): boolean => hasStamp(l?.homeworkFollowUpSentAt);


export interface PendingFollowUp {
  scopeType?: 'group' | 'student';
  groupId: string;
  groupName: string;
  studentId?: string;
  assignmentId?: string;
  isStandaloneOnlineAssignment?: boolean;
  latestCompletedLesson: Lesson;
  nextLessonDateStr: string;
  nextLessonTimeStr: string;
  isToday: boolean;
  isTomorrow: boolean;
  hasOnlineHomework?: boolean;
  onlineLinkValidation?: OnlineHomeworkValidationResult | null;
  onlineFollowUpSummary?: OnlineHomeworkFollowUpSummary | null;
  needsFollowUpCount?: number;
}

export function getPendingHomeworkFollowUps(lessons: Lesson[], groups: Group[], now: Date = new Date()): PendingFollowUp[] {
  const pending: PendingFollowUp[] = [];
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  const safeLessons = Array.isArray(lessons) ? lessons : [];
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const seenGroupIds = new Set<string>();

  // Hang hunt 2026-12-24 (home render): this filtered the FULL
  // lesson history once per group (~30 groups x 1800 lessons, and
  // the whole pass ran twice per widget compute). Index live
  // lessons by group once; per-group pools keep original order, so
  // every downstream filter/sort sees exactly the old sequence.
  const lessonsByGroup = new Map<string, Lesson[]>();
  for (const l of safeLessons) {
    if (!l || isLessonGone(l)) continue;
    const gid = trimId(l.groupId);
    const pool = lessonsByGroup.get(gid);
    if (pool) pool.push(l);
    else lessonsByGroup.set(gid, [l]);
  }

  for (const group of Array.isArray(groups) ? groups : []) {
    if (!group || isGoneEntity(group)) continue;
    // R23 R9: a duplicated group row duplicated the follow-up item.
    if (trimId(group.id)) {
      if (seenGroupIds.has(trimId(group.id))) continue;
      seenGroupIds.add(trimId(group.id));
    }
    const groupLessons = lessonsByGroup.get(trimId(group.id)) || [];

    // 1. Find the latest completed lesson
    const completedLessons = groupLessons
      .filter((l) => lessonStatus(l) === 'completed')
      .sort((a, b) => compareLessonsChronologically(b, a));

    if (completedLessons.length === 0) continue;

    const latestCompleted = completedLessons[0];

    // If follow-up was already sent or marked done, skip
    if (followUpSent(latestCompleted)) continue;

    // 2. Find the next scheduled lesson
    const upcomingLessons = groupLessons
      .filter((l) => lessonStatus(l) !== 'completed' && lessonStatus(l) !== 'cancelled')
      .filter((l) => {
        const lDate = parseLocalDate(l.date);
        if (lDate < todayStart) return false;
        // F1: today's already-started lesson must not shadow the next
        // future lesson — the follow-up window is anchored to the
        // first lesson that has not started yet.
        const start = new Date(lDate);
        start.setMinutes(parseTime(l.time || '00:00'), 0, 0);
        return start > now;
      })
      .sort((a, b) => compareLessonsChronologically(a, b));

    if (upcomingLessons.length === 0) continue;

    const nextLesson = upcomingLessons[0];
    const nextLessonDate = parseLocalDate(nextLesson.date);

    // The follow-up becomes visible: 12:00 AM the day before next lesson
    const visibilityStart = new Date(nextLessonDate);
    visibilityStart.setDate(visibilityStart.getDate() - 1);
    visibilityStart.setHours(0, 0, 0, 0);

    // Stop being visible when the next lesson starts
    // R17-12: parseTime honours 12-hour/Arabic forms — "5:00 PM" used
    // to end the follow-up window at 05:00 (dawn) instead of 17:00.
    const lessonStart = new Date(nextLessonDate);
    lessonStart.setMinutes(parseTime(nextLesson.time || '00:00'), 0, 0);

    if (now >= visibilityStart && now < lessonStart) {
      const diffTime = nextLessonDate.getTime() - todayStart.getTime();
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

      pending.push({
        scopeType: 'group',
        groupId: group.id,
        groupName: group.name,
        latestCompletedLesson: latestCompleted,
        nextLessonDateStr: nextLesson.date,
        nextLessonTimeStr: nextLesson.time,
        isToday: diffDays === 0,
        isTomorrow: diffDays === 1
      });
    }
  }

  return pending;
}

/**
 * Builds unified Homework Follow-Up items combining traditional schedule reminders and
 * Online Homework status/results from the most recent eligible previous lesson per group or private student.
 */
export function buildOnlineAwareHomeworkFollowUps(params: {
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  assignments: HomeworkAssignment[];
  submissions: HomeworkSubmission[];
  currentOwnerUid?: string | null;
  deletedAssignmentIds?: Set<string>;
  revokedShortIds?: Set<string>;
  ignoreBrowserLocalFlags?: boolean;
  now?: Date;
  /** Hang hunt 2026-12-24: buildSeparatedHomeworkTrackingLists
   * already computed the traditional pass over the same inputs;
   * passing it in avoids running getPendingHomeworkFollowUps
   * (per-group history scan) a second time per home compute. */
  traditionalItems?: PendingFollowUp[];
}): PendingFollowUp[] {
  const {
    lessons,
    groups,
    students,
    assignments,
    submissions,
    currentOwnerUid,
    deletedAssignmentIds,
    revokedShortIds,
    ignoreBrowserLocalFlags = false,
    now = new Date()
  } = params;

  const todayStr = formatLocalDate(now);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const activeStudents = (students || []).filter((s) => s && !isGoneEntity(s));
  const activeGroups = (groups || []).filter((g) => g && !isGoneEntity(g));

  const resultsByKey = new Map<string, PendingFollowUp>();

  // 1. Seed with traditional schedule-window pending follow-ups for groups
  const traditionalItems = params.traditionalItems
    ?? getPendingHomeworkFollowUps(lessons, activeGroups, now);

  // Hang hunt 2026-12-24: sections 2/3 below filtered the full
  // lesson history per group / per private lesson. Index once:
  // live lessons by trimmed groupId, plus the private pool. Pools
  // keep original order and are supersets of each old filter, and
  // the original predicates still run on the pool unchanged.
  const liveByGroup = new Map<string, Lesson[]>();
  const privatePool: Lesson[] = [];
  for (const l of lessons || []) {
    if (!l || isLessonGone(l)) continue;
    const gid = trimId(l.groupId);
    const pool = liveByGroup.get(gid);
    if (pool) pool.push(l);
    else liveByGroup.set(gid, [l]);
    if (!gid || normToken(l.groupId) === 'quick_group') privatePool.push(l);
  }
  for (const item of traditionalItems) {
    const linkInfo = resolveLinkedOnlineHomeworkForLesson(item.latestCompletedLesson, assignments, {
      currentOwnerUid,
      deletedIds: deletedAssignmentIds,
      revokedShortIds,
      ignoreBrowserLocalFlags
    });

    const summary =
      linkInfo?.assignment && linkInfo.status !== 'unauthorized' && linkInfo.status !== 'deleted'
        ? evaluateOnlineHomeworkFollowUp(
            linkInfo.assignment,
            submissions,
            // F1: FULL roster — active-only hid archived snapshot
            // members from getHomeworkFollowUpRoster's gone-filter.
            students,
            item.latestCompletedLesson
          )
        : null;

    resultsByKey.set(`group::${item.groupId}`, {
      ...item,
      scopeType: 'group',
      hasOnlineHomework: Boolean(linkInfo),
      onlineLinkValidation: linkInfo,
      onlineFollowUpSummary: summary,
      needsFollowUpCount: summary?.needsFollowUpCount || 0
    });
  }

  // 2. Check all active groups whose most recent eligible previous lesson has linked Online Homework
  for (const group of activeGroups) {
    const mapKey = `group::${group.id}`;
    if (resultsByKey.has(mapKey)) continue;

    const eligiblePrev = (liveByGroup.get(trimId(group.id)) || [])
      .filter(
        (l) =>
          lessonStatus(l) === 'completed' || (Boolean(l.report) && (!l.date || l.date <= todayStr))
      )
      .sort((a, b) => compareLessonsChronologically(b, a));

    const latestPrev = eligiblePrev[0];
    if (!latestPrev || followUpSent(latestPrev)) continue;
    if (!trimId(latestPrev.report?.onlineHomeworkAssignmentId)) continue;

    const linkInfo = resolveLinkedOnlineHomeworkForLesson(latestPrev, assignments, {
      currentOwnerUid,
      deletedIds: deletedAssignmentIds,
      revokedShortIds,
      ignoreBrowserLocalFlags
    });
    if (!linkInfo) continue;

    const summary =
      linkInfo.assignment && linkInfo.status !== 'unauthorized' && linkInfo.status !== 'deleted'
        ? evaluateOnlineHomeworkFollowUp(linkInfo.assignment, submissions, students, latestPrev)
        : null;

    const upcomingLessons = (liveByGroup.get(trimId(group.id)) || [])
      .filter(
        (l) =>
          lessonStatus(l) !== 'completed' &&
          l.date >= todayStr &&
          // R23 R9: today's already-started lesson was reported as the
          // "next" lesson (section 1 already excluded it).
          (() => {
            const start = parseLocalDate(l.date);
            start.setMinutes(parseTime(l.time || '00:00'), 0, 0);
            return start > now;
          })()
      )
      .sort((a, b) => compareLessonsChronologically(a, b));

    const nextLesson = upcomingLessons[0];
    const nextDateObj = nextLesson ? parseLocalDate(nextLesson.date) : null;
    const diffDays = nextDateObj
      ? Math.round((nextDateObj.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24))
      : -1;

    resultsByKey.set(mapKey, {
      scopeType: 'group',
      groupId: group.id,
      groupName: group.name,
      latestCompletedLesson: latestPrev,
      nextLessonDateStr: nextLesson?.date || '',
      nextLessonTimeStr: nextLesson?.time || '',
      isToday: diffDays === 0,
      isTomorrow: diffDays === 1,
      hasOnlineHomework: true,
      onlineLinkValidation: linkInfo,
      onlineFollowUpSummary: summary,
      needsFollowUpCount: summary?.needsFollowUpCount || 0
    });
  }

  // 3. Check individual/private students whose most recent eligible previous lesson has linked Online Homework
  const privateLessonsWithOnlineHw = (lessons || [])
    .filter(
      (l) =>
        l &&
        !isLessonGone(l) &&
        (!trimId(l.groupId) || normToken(l.groupId) === 'quick_group') &&
        (lessonStatus(l) === 'completed' || (Boolean(l.report) && (!l.date || l.date <= todayStr)))
    )
    .sort((a, b) => compareLessonsChronologically(b, a));

  const seenPrivateKeys = new Set<string>();
  for (const lesson of privateLessonsWithOnlineHw) {
    // Team7: a lesson carrying a studentId matches by ID only. The old
    // name fallback resurrected an archived/deleted student's lesson
    // under an active namesake (archived = does not exist) and skipped
    // the explicit-deleted guard below. Name matching is only for
    // legacy lessons with no studentId at all.
    const matchedStudent = lesson.studentId
      ? activeStudents.find((s) => trimId(s.id) === trimId(lesson.studentId))
      : activeStudents.find(
          (s) => lesson.studentName && normalizeName(s.name) === normalizeName(lesson.studentName)
        );
    const scopeId = matchedStudent?.id || lesson.studentId || normalizeName(lesson.studentName) || lesson.id;
    const scopeKey = `student::${scopeId}`;
    if (seenPrivateKeys.has(scopeKey)) continue;
    seenPrivateKeys.add(scopeKey);

    if (followUpSent(lesson)) continue;
    if (!trimId(lesson.report?.onlineHomeworkAssignmentId)) continue;

    // Ensure student hasn't been deleted/archived if known
    if (lesson.studentId && !matchedStudent) {
      const explicitDeleted = (students || []).some(
        (s) => trimId(s.id) === trimId(lesson.studentId) && isGoneEntity(s)
      );
      if (explicitDeleted) continue;
    }

    const linkInfo = resolveLinkedOnlineHomeworkForLesson(lesson, assignments, {
      currentOwnerUid,
      deletedIds: deletedAssignmentIds,
      revokedShortIds,
      ignoreBrowserLocalFlags
    });
    if (!linkInfo) continue;

    const summary =
      linkInfo.assignment && linkInfo.status !== 'unauthorized' && linkInfo.status !== 'deleted'
        ? evaluateOnlineHomeworkFollowUp(linkInfo.assignment, submissions, students, lesson)
        : null;

    const upcomingPrivate = privatePool
      .filter(
        (l) =>
          lessonStatus(l) !== 'completed' &&
          l.date >= todayStr &&
          (() => {
            const start = parseLocalDate(l.date);
            start.setMinutes(parseTime(l.time || '00:00'), 0, 0);
            return start > now;
          })() &&
          ((matchedStudent?.id && l.studentId === matchedStudent.id) ||
            (lesson.studentId && l.studentId === lesson.studentId) ||
            (!lesson.studentId &&
              !l.studentId &&
              lesson.studentName &&
              normalizeName(l.studentName) === normalizeName(lesson.studentName)))
      )
      .sort((a, b) => compareLessonsChronologically(a, b));

    const nextLesson = upcomingPrivate[0];
    const nextDateObj = nextLesson ? parseLocalDate(nextLesson.date) : null;
    const diffDays = nextDateObj
      ? Math.round((nextDateObj.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24))
      : -1;

    resultsByKey.set(scopeKey, {
      scopeType: 'student',
      groupId: `student_${scopeId}`,
      groupName: matchedStudent?.name || lesson.studentName || lesson.quickStudentName || lesson.title,
      studentId: matchedStudent?.id || lesson.studentId,
      assignmentId: linkInfo.assignmentId,
      latestCompletedLesson: lesson,
      nextLessonDateStr: nextLesson?.date || '',
      nextLessonTimeStr: nextLesson?.time || '',
      isToday: diffDays === 0,
      isTomorrow: diffDays === 1,
      hasOnlineHomework: true,
      onlineLinkValidation: linkInfo,
      onlineFollowUpSummary: summary,
      needsFollowUpCount: summary?.needsFollowUpCount || 0
    });
  }

  return Array.from(resultsByKey.values()).sort((a, b) => {
    const aPriority = (a.needsFollowUpCount || 0) > 0 ? 1 : 0;
    const bPriority = (b.needsFollowUpCount || 0) > 0 ? 1 : 0;
    if (aPriority !== bPriority) return bPriority - aPriority;
    return (b.needsFollowUpCount || 0) - (a.needsFollowUpCount || 0);
  });
}

export interface SeparatedHomeworkTrackingLists {
  normalFollowUps: PendingFollowUp[];
  onlineFollowUps: PendingFollowUp[];
}

/**
 * FIX165-G (10 P2): Mark Done for a standalone online assignment has
 * no real lesson to stamp homeworkFollowUpSentAt on (the lesson is
 * synthetic), so it was a no-op and the badge never cleared. Persist
 * a device-local dismissed marker keyed by assignmentId; the lists
 * below skip dismissed assignments. Entries older than 30 days are
 * pruned (the 8-day window hides them long before).
 */
const DISMISSED_FOLLOWUP_STORAGE_KEY = 'glueck_hw_followup_dismissed_v1';

// Hang hunt 2026-12-24: isHomeworkFollowUpDismissed re-read +
// JSON.parsed this key for EVERY assignment in a build. Cache by
// raw string with a short TTL (the 30-day cutoff inside is
// time-based, so never serve a parse older than a few seconds;
// a dismissal write changes the raw string and misses at once).
let dismissedIdsCache: { raw: string | null; at: number; ids: Set<string> } | null = null;
function readDismissedFollowUpIds(): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    const raw = localStorage.getItem(DISMISSED_FOLLOWUP_STORAGE_KEY);
    if (dismissedIdsCache && dismissedIdsCache.raw === raw
      && Date.now() - dismissedIdsCache.at < 5000) {
      return dismissedIdsCache.ids;
    }
    const ids = readDismissedFollowUpIdsRaw(raw);
    dismissedIdsCache = { raw, at: Date.now(), ids };
    return ids;
  } catch {
    return new Set();
  }
}

function readDismissedFollowUpIdsRaw(raw: string | null): Set<string> {
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return new Set();
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    // CROSS165-X4: a far-future stamp (clock skew/corrupt storage)
    // never aged out and hid the follow-up forever.
    const horizon = Date.now() + 24 * 60 * 60 * 1000;
    // R30: a numeric-string stamp / padded key read as not
    // dismissed and the follow-up reappeared after dismissal.
    return new Set(
      Object.entries(parsed)
        .filter(([, at]) => {
          const ms = typeof at === 'number' ? at
            : (typeof at === 'string' && /^\d+(\.\d+)?$/.test(at.trim()) ? Number(at) : NaN);
          return Number.isFinite(ms) && ms >= cutoff && ms <= horizon;
        })
        .map(([id]) => id.trim())
    );
  } catch {
    return new Set();
  }
}

export function markHomeworkFollowUpDismissed(assignmentId: string): void {
  const id = String(assignmentId || '').trim();
  if (!id) return;
  try {
    if (typeof localStorage === 'undefined') return;
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const raw = localStorage.getItem(DISMISSED_FOLLOWUP_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const next: Record<string, number> = {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const horizon = Date.now() + 24 * 60 * 60 * 1000;
      for (const [k, at] of Object.entries(parsed)) {
        const ms = typeof at === 'number' ? at
          : (typeof at === 'string' && /^\d+(\.\d+)?$/.test(at.trim()) ? Number(at) : NaN);
        if (Number.isFinite(ms) && ms >= cutoff && ms <= horizon) next[k.trim()] = ms;
      }
    }
    next[id] = Date.now();
    next[sanitizeDocId(id)] = Date.now();
    localStorage.setItem(DISMISSED_FOLLOWUP_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full/blocked: the item reappears, never a crash.
  }
}

export function isHomeworkFollowUpDismissed(assignmentId: string): boolean {
  const id = String(assignmentId || '').trim();
  if (!id) return false;
  const dismissed = readDismissedFollowUpIds();
  return dismissed.has(id) || dismissed.has(sanitizeDocId(id));
}

/**
 * Separates Dashboard Homework Tracking items into two strictly disjoint lists:
 * - `normalFollowUps`: Only regular/offline homework follow-up items (`hasOnlineHomework: false`),
 *   preserving traditional schedule-window tracking without mixing any online homework data.
 * - `onlineFollowUps`: Only online homework assignments and their tracking information (`hasOnlineHomework: true`),
 *   including lesson-linked online assignments and standalone active online assignments owned by the teacher.
 *
 * Performs 0 Firestore reads; operates purely on in-memory / local state.
 */
export function buildSeparatedHomeworkTrackingLists(params: {
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  assignments: HomeworkAssignment[];
  submissions: HomeworkSubmission[];
  currentOwnerUid?: string | null;
  deletedAssignmentIds?: Set<string>;
  revokedShortIds?: Set<string>;
  ignoreBrowserLocalFlags?: boolean;
  now?: Date;
}): SeparatedHomeworkTrackingLists {
  const {
    lessons,
    groups,
    students,
    assignments,
    submissions,
    currentOwnerUid,
    deletedAssignmentIds,
    revokedShortIds,
    ignoreBrowserLocalFlags = false,
    now = new Date()
  } = params;

  const activeGroups = (groups || []).filter((g) => g && !isGoneEntity(g));

  // 1. Normal Homework: regular/offline homework items only (exclude lessons whose follow-up is an online homework assignment)
  const rawTraditional = getPendingHomeworkFollowUps(lessons, activeGroups, now);
  const normalFollowUps: PendingFollowUp[] = rawTraditional
    .filter((item) => !trimId(item.latestCompletedLesson?.report?.onlineHomeworkAssignmentId))
    .map((item) => ({
      ...item,
      scopeType: 'group',
      hasOnlineHomework: false,
      onlineLinkValidation: null,
      onlineFollowUpSummary: null,
      needsFollowUpCount: 0
    }));

  // 2. Online Homework: start with lesson-linked online homework items from buildOnlineAwareHomeworkFollowUps
  // (traditional pass reused — same lessons/activeGroups/now inputs)
  const allCombined = buildOnlineAwareHomeworkFollowUps({ ...params, traditionalItems: rawTraditional });
  const onlineFollowUps: PendingFollowUp[] = [];
  const seenAssignmentIds = new Set<string>();

  for (const item of allCombined) {
    if (!item.hasOnlineHomework || !item.onlineLinkValidation) continue;
    const hwId = (
      item.onlineLinkValidation.assignmentId ||
      item.latestCompletedLesson?.report?.onlineHomeworkAssignmentId ||
      ''
    ).trim();
    // Review20 army19 (widget count): the same assignment linked from
    // a group lesson AND a private lesson counted twice in the widget
    // badge while the modal listed it under both scopes.
    if (hwId && (seenAssignmentIds.has(hwId) || seenAssignmentIds.has(sanitizeDocId(hwId)))) {
      continue;
    }
    if (hwId && !ignoreBrowserLocalFlags && isHomeworkFollowUpDismissed(hwId)) continue;
    const linkedAssignment = item.onlineLinkValidation.assignment;
    // Closed assignments need no follow-up; >8-day assignments are
    // hidden from follow-up lists (Abdo 2026-12-10) — the widget
    // badge must count what the list actually shows.
    if (['closed', 'deleted', 'archived', 'revoked'].includes(normToken(linkedAssignment?.status))) continue;
    if (linkedAssignment && !isHomeworkAssignmentWithinFollowUpWindow(linkedAssignment, now.getTime())) {
      continue;
    }
    // FIX165-G (10 P3): not_found/unauthorized links have no
    // assignment, so the window check above never ran and the badge
    // counted them forever. Use the lesson date as the age proxy.
    if (
      !linkedAssignment &&
      !isHomeworkAssignmentWithinFollowUpWindow(
        { createdAt: item.latestCompletedLesson?.date },
        now.getTime()
      )
    ) {
      continue;
    }
    if (hwId) {
      seenAssignmentIds.add(hwId);
      seenAssignmentIds.add(sanitizeDocId(hwId));
    }
    onlineFollowUps.push({
      ...item,
      hasOnlineHomework: true,
      assignmentId: hwId || item.assignmentId
    });
  }

  // 3. Also include any active/owned online assignments not yet linked to a lesson follow-up item
  const cleanCurrentUid = (currentOwnerUid || '').trim();
  const todayStr = formatLocalDate(now);

  // Hang hunt 2026-12-23: the linked-lesson lookup below filtered
  // ALL lessons (with a sanitizeDocId + students.some per lesson)
  // for EVERY assignment — 600 assignments × 500 RAM lessons on
  // the home widget. Index eligible lessons once by raw and
  // sanitized assignment id, keeping the chronologically latest
  // (ties: earliest in the array, matching the old stable sort).
  const goneStudentIds = new Set<string>();
  for (const st of students || []) {
    if (st && isGoneEntity(st)) goneStudentIds.add(trimId(st.id));
  }
  type LinkedEntry = { lesson: Lesson; idx: number };
  const linkedByRawId = new Map<string, LinkedEntry>();
  const linkedBySafeId = new Map<string, LinkedEntry>();
  const offerLinked = (map: Map<string, LinkedEntry>, key: string, lesson: Lesson, idx: number) => {
    const cur = map.get(key);
    if (!cur || compareLessonsChronologically(lesson, cur.lesson) > 0) {
      map.set(key, { lesson, idx });
    }
  };
  (lessons || []).forEach((l, idx) => {
    if (!l || isLessonGone(l)) return;
    if (l.studentId && goneStudentIds.has(trimId(l.studentId))) return;
    const rawId = l.report?.onlineHomeworkAssignmentId;
    if (typeof rawId === 'string') offerLinked(linkedByRawId, rawId, l, idx);
    offerLinked(linkedBySafeId, sanitizeDocId(rawId || ''), l, idx);
  });
  const pickLinkedLesson = (hwId: string, safeId: string): Lesson | null => {
    const byRaw = linkedByRawId.get(hwId);
    const bySafe = linkedBySafeId.get(safeId);
    if (!byRaw) return bySafe?.lesson || null;
    if (!bySafe) return byRaw.lesson;
    const cmp = compareLessonsChronologically(byRaw.lesson, bySafe.lesson);
    if (cmp > 0) return byRaw.lesson;
    if (cmp < 0) return bySafe.lesson;
    return byRaw.idx <= bySafe.idx ? byRaw.lesson : bySafe.lesson;
  };

  for (const hw of assignments || []) {
    if (!hw || !trimId(hw.id) || isGoneEntity(hw) || ['closed', 'revoked'].includes(normToken(hw.status))) continue;
    // Review20 army19: >8-day assignments are hidden from follow-up
    // lists; counting them kept the widget badge alive forever.
    if (!isHomeworkAssignmentWithinFollowUpWindow(hw, now.getTime())) continue;
    // An assignment for an archived/deleted group is not a live
    // follow-up (it used to fall through as a nameless student item).
    if (
      trimId(hw.groupId) &&
      normToken(hw.groupId) !== 'all' &&
      (groups || []).some((g) => g && trimId(g.id) === trimId(hw.groupId) && isGoneEntity(g))
    ) {
      continue;
    }
    const safeId = sanitizeDocId(hw.id);
    if (seenAssignmentIds.has(hw.id) || seenAssignmentIds.has(safeId)) continue;
    // FIX165-G (10 P2): standalone Mark Done dismissal.
    if (!ignoreBrowserLocalFlags && isHomeworkFollowUpDismissed(hw.id)) continue;

    const validation = isOnlineHomeworkValid(hw, {
      currentOwnerUid: cleanCurrentUid || undefined,
      deletedIds: deletedAssignmentIds,
      revokedShortIds,
      ignoreBrowserLocalFlags
    });

    if (validation.status === 'unauthorized' || validation.status === 'deleted') {
      continue;
    }

    seenAssignmentIds.add(hw.id);
    seenAssignmentIds.add(safeId);

    const matchedGroup =
      trimId(hw.groupId) && normToken(hw.groupId) !== 'all'
        ? activeGroups.find((g) => trimId(g.id) === trimId(hw.groupId)) || null
        : null;

    // Look for any recent lesson referencing this assignment or group for attendance context
    // Team7: never borrow attendance context from an archived/deleted
    // student's lesson (archived = does not exist) — the standalone
    // assignment still lists, with a synthetic lesson instead.
    const linkedLesson = pickLinkedLesson(hw.id, safeId);

    // Skip if that linked lesson was already marked follow-up done
    if (followUpSent(linkedLesson)) {
      continue;
    }

    const summary = evaluateOnlineHomeworkFollowUp(
      hw,
      submissions,
      students,
      linkedLesson
    );

    const syntheticLesson: any =
      linkedLesson || {
        id: `online_hw_lesson_${hw.id}`,
        groupId: matchedGroup?.id || hw.groupId || 'quick_group',
        groupName: matchedGroup?.name || hw.groupName || hw.title,
        title: hw.title,
        date: (typeof hw.createdAt === 'string' ? hw.createdAt : '').slice(0, 10) || todayStr,
        time: '00:00',
        durationMinutes: 60,
        status: 'completed',
        type: 'online',
        report: {
          studentAttendance: {},
          onlineHomeworkAssignmentId: hw.id,
          onlineHomeworkShortId: hw.shortId,
          onlineHomeworkTitle: hw.title
        } as any
      };

    onlineFollowUps.push({
      scopeType: matchedGroup ? 'group' : 'student',
      groupId: matchedGroup ? matchedGroup.id : `online_hw_${hw.id}`,
      groupName: matchedGroup?.name || hw.groupName || hw.title,
      assignmentId: hw.id,
      isStandaloneOnlineAssignment: !linkedLesson,
      latestCompletedLesson: syntheticLesson,
      nextLessonDateStr: '',
      nextLessonTimeStr: '',
      isToday: false,
      isTomorrow: false,
      hasOnlineHomework: true,
      onlineLinkValidation: validation,
      onlineFollowUpSummary: summary,
      needsFollowUpCount: summary?.needsFollowUpCount || 0
    });
  }

  onlineFollowUps.sort((a, b) => {
    const aPriority = (a.needsFollowUpCount || 0) > 0 ? 1 : 0;
    const bPriority = (b.needsFollowUpCount || 0) > 0 ? 1 : 0;
    if (aPriority !== bPriority) return bPriority - aPriority;
    return (b.needsFollowUpCount || 0) - (a.needsFollowUpCount || 0);
  });

  return {
    normalFollowUps,
    onlineFollowUps
  };
}

export function getHomeworkTrackingItemsByMode(
  params: Parameters<typeof buildSeparatedHomeworkTrackingLists>[0],
  mode: HomeworkTrackingMode
): PendingFollowUp[] {
  const { normalFollowUps, onlineFollowUps } = buildSeparatedHomeworkTrackingLists(params);
  return normToken(mode) === 'online' ? onlineFollowUps : normalFollowUps;
}

// Abdo (2026-12-10): homework follow-up list hides assignments older
// than 8 days (display only — data is never deleted/deactivated).
// Exactly 8 days old stays visible; missing/invalid createdAt stays
// visible too (never hide on bad data).
export const HOMEWORK_FOLLOWUP_MAX_AGE_DAYS = 8;

export function isHomeworkAssignmentWithinFollowUpWindow(
  assignment: { createdAt?: unknown } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  // R30: epoch-ms / epoch-string / Firestore {seconds} createdAt
  // read as "no date" and the item never aged out of the list;
  // a NaN now hid every assignment. Missing/invalid stays visible.
  if (!Number.isFinite(nowMs)) nowMs = Date.now();
  const createdAt: any = assignment?.createdAt;
  let createdMs = NaN;
  if (typeof createdAt === 'number' && Number.isFinite(createdAt) && createdAt > 0) {
    createdMs = createdAt < 1e12 ? createdAt * 1000 : createdAt;
  } else if (typeof createdAt === 'string' && createdAt.trim()) {
    const t = createdAt.trim();
    createdMs = /^\d+(\.\d+)?$/.test(t)
      ? (Number(t) < 1e12 ? Number(t) * 1000 : Number(t))
      : Date.parse(t);
  } else if (createdAt && typeof createdAt === 'object') {
    const seconds = Number(createdAt.seconds ?? createdAt._seconds);
    if (Number.isFinite(seconds) && seconds > 0) createdMs = seconds * 1000;
    else if (typeof createdAt.toDate === 'function') {
      const d = createdAt.toDate();
      if (d instanceof Date) createdMs = d.getTime();
    }
  }
  if (!Number.isFinite(createdMs)) return true;
  // Review21: a far-future createdAt (clock skew / corrupt record)
  // kept the item in the follow-up list until 8 days AFTER that
  // future date — the badge never cleared. Same horizon rule as the
  // dismissed-marker store above.
  if (createdMs > nowMs + 24 * 60 * 60 * 1000) return false;
  return nowMs - createdMs <= HOMEWORK_FOLLOWUP_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
}
