import { useState, useEffect } from 'react';
import { lookupDailyLessonToken } from '../shared/statusTokenSynonymsD'; // bundle D: shared packed token table
import { Lesson, Group, GroupWeeklySession, Student } from '../types';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber, parseLocalDate } from './timeUtils';
import { getGroupScheduleSlots, getDayNumber, getProjectedLessonsForRange, isDateMatchingGroupRecurrence, isPhantomLesson } from './scheduleUtils';
import { isGoneEntityRow, isGoneLessonRow, isPendingStatus, normalizeTime, pickAuthoritativeLesson } from './lessonUtils';

// Review23 round18: stored status tokens arrive capitalised/padded
// from import/sync — every comparison below reads the normalised
// token, so a variant behaves exactly like the canonical value.
// R36: Arabic recorded tokens are the same state (ملغاة cancelled
// shown today + resurrecting its slot, مكتملة never pending-past,
// أسبوعي recurrence read as non-weekly).
const normTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupDailyLessonToken(t) || t;
};
// Perf 2026-12-22: cache by raw string (status/type tokens repeat per row).
const normTokenCache = new Map<string, string>();
const normToken = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const hit = normTokenCache.get(v);
  if (hit !== undefined) return hit;
  const out = normTokenRaw(v);
  if (normTokenCache.size >= 2048) normTokenCache.clear();
  normTokenCache.set(v, out);
  return out;
};
// R31: recorded-form readers (deleted:'false' live, variant
// tombstones gone, padded ids, grouped/Arabic/boolean money).
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const flagTrue = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const recordedMoney = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/**
 * React hook that keeps a canonical local YYYY-MM-DD date string updated across midnight boundaries.
 */
export function useLocalDateKey(offsetDays: number = 0, intervalMs: number = 30000): string {
  const computeDateKey = () => {
    const d = new Date();
    if (offsetDays !== 0) {
      d.setDate(d.getDate() + offsetDays);
    }
    return formatLocalDate(d);
  };

  const [dateKey, setDateKey] = useState<string>(computeDateKey);

  useEffect(() => {
    const check = () => {
      const next = computeDateKey();
      setDateKey((prev) => (prev !== next ? next : prev));
    };
    check();
    const timer = setInterval(check, intervalMs);
    return () => clearInterval(timer);
  }, [offsetDays, intervalMs]);

  return dateKey;
}

export interface GetLessonsForDateOptions {
  includeCancelled?: boolean;
  dismissedLessonIds?: string[];
  defaultZoomLink?: string;
  /**
   * Review #26 (2026-12-06): when the caller passes the students, an
   * unstarted 1:1 lesson of a deleted/archived student is dropped (an
   * archived student does not exist right now). Without it the behaviour
   * is unchanged — the lesson lists that know the students pass them.
   */
  students?: Student[];
}

export function isLessonCompatibleWithGroupSchedule(
  lesson: Partial<Lesson> | null | undefined,
  group?: Partial<Group> | null
): boolean {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  if (!trimId(lesson.groupId) || trimId(lesson.groupId) === 'quick_group') return true;
  if (!group) return false;
  if (isGoneEntityRow(group)) return false; // R31
  if (lesson.status && normToken(lesson.status) !== 'scheduled') return true;
  if (
    lesson.report &&
    (lesson.report.attendanceStatus ||
      lesson.report.teacherNotes ||
      lesson.report.homeworkTitle ||
      lesson.report.quizScore !== undefined)
  ) {
    return true;
  }
  if (recordedMoney(lesson.amountPaid) > 0 || (lesson.studentPayments && Object.keys(lesson.studentPayments).length > 0)) { // R31
    return true;
  }
  if (trimId(lesson.id).startsWith('l_auto_') && group.scheduleRecurrence && normToken(group.scheduleRecurrence) !== 'weekly' && lesson.date) {
    const isoDate = normalizeDateToISO(lesson.date);
    if (isoDate && !isDateMatchingGroupRecurrence(group.scheduleRecurrence, isoDate)) {
      return false;
    }
  }
  return true;
}

/**
 * Canonical resilient daily lesson resolver for Dashboard widgets (Today, Tomorrow, Smart Summary, Header).
 * - Uses getProjectedLessonsForRange so recurring active groups always project on their scheduled days
 *   even if future stored auto lessons were pruned or not yet generated.
 * - Compares dates strictly after normalizeDateToISO(l.date) === targetIsoDate.
 * - Deduplicates by `${groupId}_${isoDate}_${normalizeTime(time)}` using pickAuthoritativeLesson.
 * - Skips deleted lessons and (by default) cancelled lessons.
 */
function getLessonsForDateRaw(
  dateInput: string,
  allLessons: Lesson[],
  groups: Group[],
  groupWeeklySessions?: GroupWeeklySession[],
  options?: GetLessonsForDateOptions
): Lesson[] {
  const targetDateKey = normalizeDateToISO(dateInput);
  if (!targetDateKey) return [];

  const includeCancelled = flagTrue(options?.includeCancelled); // R31 'false'
  const dismissedSet = new Set((options?.dismissedLessonIds || []).map(trimId).filter(Boolean));

  const safeLessons = (Array.isArray(allLessons) ? allLessons : []).map((l) => {
    if (!l || !l.date) return l;
    const normDate = normalizeDateToISO(l.date);
    const normTime = normalizeTime(l.time) || l.time;
    if (normDate !== l.date || normTime !== l.time) {
      return { ...l, date: normDate, time: normTime };
    }
    return l;
  });

  // Track explicitly deleted or cancelled slots on targetDateKey so getProjectedLessonsForRange does not resurrect them
  const suppressedSlotKeys = new Set<string>();
  for (const l of safeLessons) {
    if (!l || normalizeDateToISO(l.date) !== targetDateKey) continue;
    const normTime = normalizeTime(l.time) || l.time || '00:00';
    if (isGoneLessonRow(l)) { // R31
      if (trimId(l.groupId) && trimId(l.groupId) !== 'quick_group') {
        suppressedSlotKeys.add(`${trimId(l.groupId)}_${targetDateKey}_${normTime}`);
      }
    } else if (normToken(l.status) === 'cancelled' && !includeCancelled) {
      if (trimId(l.groupId) && trimId(l.groupId) !== 'quick_group') {
        suppressedSlotKeys.add(`${trimId(l.groupId)}_${targetDateKey}_${normTime}`);
      }
    }
  }

  // Live explicit rows on the target date: their slot is occupied by a real
  // lesson, so a deleted/cancelled twin at the same slot must not suppress it.
  const explicitLiveSlotKeys = new Set<string>();
  for (const l of safeLessons) {
    if (!l || isGoneLessonRow(l) || normToken(l.status) === 'cancelled') continue; // R31
    if (!trimId(l.groupId) || trimId(l.groupId) === 'quick_group') continue;
    if (normalizeDateToISO(l.date) !== targetDateKey) continue;
    explicitLiveSlotKeys.add(`${trimId(l.groupId)}_${targetDateKey}_${normalizeTime(l.time) || l.time || '00:00'}`);
  }

  const projectedAndExplicit = getProjectedLessonsForRange(
    targetDateKey,
    targetDateKey,
    groups || [],
    safeLessons,
    options?.defaultZoomLink,
    groupWeeklySessions,
    safeLessons
  );

  const activeGroupsById = new Map<string, Group>();
  for (const g of groups || []) {
    if (g && trimId(g.id) && !isGoneEntityRow(g)) { // R31
      activeGroupsById.set(trimId(g.id), g);
    }
  }

  const filtered = projectedAndExplicit.filter((l) => {
    if (!l || isGoneLessonRow(l)) return false; // R31
    if (dismissedSet.has(trimId(l.id))) return false;
    const isoDate = normalizeDateToISO(l.date);
    if (isoDate !== targetDateKey) return false;
    if (!includeCancelled && normToken(l.status) === 'cancelled') return false;

    const normTime = normalizeTime(l.time) || l.time || '00:00';
    if (trimId(l.groupId) && trimId(l.groupId) !== 'quick_group') {
      const slotKey = `${trimId(l.groupId)}_${targetDateKey}_${normTime}`;
      // N6 (third pass): suppression exists so the projector does not resurrect
      // a cancelled/deleted slot — but getProjectedLessonsForRange already
      // refuses to project such slots (cancelledKeys/deletedKeys), so the only
      // scheduled lessons that can sit on a suppressed slot are EXPLICIT ones
      // (e.g. a lesson re-created at a cancelled slot). Suppress projected
      // rows only; an explicit re-created lesson must stay visible.
      // Device bug 2026-12-18: the old check filtered ANY l_auto_ row, but a
      // regenerated standing lesson carries the same deterministic l_auto_ id
      // as the tombstone it replaced — home hid today's moved lesson while
      // Schüler (group slot) showed it. A live explicit row at the slot is
      // authoritative; only a projected row with no explicit live twin is
      // suppressed (the projector already prevents that, this is belt+braces
      // for a suppression basis wider than the explicit list).
      if (suppressedSlotKeys.has(slotKey) && normToken(l.status) === 'scheduled' && trimId(l.id).startsWith('l_auto_')
        && !explicitLiveSlotKeys.has(slotKey)) {
        return false;
      }
    }

    // If it's an unstarted scheduled lesson for a group, verify it matches the group's active schedule
    if (
      trimId(l.groupId) &&
      trimId(l.groupId) !== 'quick_group' &&
      normToken(l.status) === 'scheduled' &&
      (!l.report ||
        (!l.report.attendanceStatus &&
          !l.report.teacherNotes &&
          !l.report.homeworkTitle &&
          l.report.quizScore === undefined)) &&
      (!l.studentPayments || Object.keys(l.studentPayments).length === 0) &&
      recordedMoney(l.amountPaid) === 0
    ) {
      const grp = activeGroupsById.get(trimId(l.groupId));
      if (!grp) return false;
      if (trimId(l.id).startsWith('l_auto_') && grp.scheduleRecurrence && normToken(grp.scheduleRecurrence) !== 'weekly') {
        if (!isDateMatchingGroupRecurrence(grp.scheduleRecurrence, targetDateKey)) {
          return false;
        }
      }
    }

    // Review #26 (2026-12-06): same rule for an unstarted 1:1 lesson —
    // a deleted/archived student does not exist right now, so their
    // scheduled lesson is a phantom, not a lesson to show on Today /
    // Tomorrow. A lesson with a report or a payment is history and stays
    // visible, exactly like the group rule above. An unknown student id
    // (not in the passed list) never hides a lesson.
    // CROSS165-X1: shared predicate — also covers the 1:1 lesson
    // inside its own group (studentId+groupId, no active classmate),
    // which the quick_group-only test here used to miss.
    if (options?.students && isPhantomLesson(l, options.students)) return false;

    return true;
  });

  const slotMap = new Map<string, Lesson>();
  for (const l of filtered) {
    const isoDate = normalizeDateToISO(l.date);
    const normTime = normalizeTime(l.time) || l.time || '00:00';
    const normalizedLesson: Lesson =
      l.date !== isoDate || l.time !== normTime ? { ...l, date: isoDate, time: normTime } : l;

    // Review23 round6: id-less quick lessons all keyed `undefined`
    // and collapsed into one — a second same-day quick lesson
    // vanished from Today. Id-less rows key by their own slot.
    const key =
      trimId(normalizedLesson.groupId) && trimId(normalizedLesson.groupId) !== 'quick_group'
        ? `${trimId(normalizedLesson.groupId)}_${isoDate}_${normTime}`
        : trimId(normalizedLesson.id)
          ? `id:${trimId(normalizedLesson.id)}`
          : `slot:${isoDate}_${normTime}_${trimId(normalizedLesson.studentId) || String(normalizedLesson.studentName || '').trim()}`;

    const existing = slotMap.get(key);
    if (!existing) {
      slotMap.set(key, normalizedLesson);
    } else if ((normToken(existing.status) === 'cancelled') !== (normToken(normalizedLesson.status) === 'cancelled')) {
      // Discovery 2026-12-21: with includeCancelled, pickAuthoritativeLesson
      // scores cancelled (80) over scheduled (20), so a lesson re-created at
      // a cancelled slot vanished from the day and the cancelled row showed
      // instead (either input order). A live row always beats its cancelled
      // twin at the same slot; two cancelled rows still merge below.
      slotMap.set(key, normToken(existing.status) === 'cancelled' ? normalizedLesson : existing);
    } else {
      slotMap.set(key, pickAuthoritativeLesson(existing, normalizedLesson).survivor);
    }
  }

  return Array.from(slotMap.values()).sort((a, b) => {
    const tA = normalizeTime(a.time) || a.time || '00:00';
    const tB = normalizeTime(b.time) || b.time || '00:00';
    return tA.localeCompare(tB) || String(a.id || '').localeCompare(String(b.id || ''));
  });
}


// Hang hunt 2026-12-22: several home widgets resolve the SAME day
// from the full lesson history on every data change (today x3,
// tomorrow, reminders), each re-normalizing every stored row.
// Share one result per input-array identity + options that affect
// the result; a copy is returned so callers cannot pollute it.
const lessonsForDateCache = new WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, Map<string, Lesson[]>>>>>>();
const EMPTY_DAY_INPUT: any[] = [];
export function getLessonsForDate(
  dateInput: string,
  allLessons: Lesson[],
  groups: Group[],
  groupWeeklySessions?: GroupWeeklySession[],
  options?: GetLessonsForDateOptions
): Lesson[] {
  if (!Array.isArray(allLessons) || !Array.isArray(groups)) {
    return getLessonsForDateRaw(dateInput, allLessons, groups, groupWeeklySessions, options);
  }
  const sessionsKey = Array.isArray(groupWeeklySessions) ? groupWeeklySessions : EMPTY_DAY_INPUT;
  const studentsKey = Array.isArray(options?.students) ? options.students : EMPTY_DAY_INPUT;
  const dismissedKey = Array.isArray(options?.dismissedLessonIds) ? options.dismissedLessonIds : EMPTY_DAY_INPUT;
  const key = [dateInput, flagTrue(options?.includeCancelled) ? '1' : '0',
    options?.defaultZoomLink || '', allLessons.length, groups.length,
    sessionsKey.length, studentsKey.length, dismissedKey.length].join('\u0000');
  let byGroups = lessonsForDateCache.get(allLessons);
  if (!byGroups) { byGroups = new WeakMap(); lessonsForDateCache.set(allLessons, byGroups); }
  let bySessions = byGroups.get(groups);
  if (!bySessions) { bySessions = new WeakMap(); byGroups.set(groups, bySessions); }
  let byStudents = bySessions.get(sessionsKey);
  if (!byStudents) { byStudents = new WeakMap(); bySessions.set(sessionsKey, byStudents); }
  let byDismissed = byStudents.get(studentsKey);
  if (!byDismissed) { byDismissed = new WeakMap(); byStudents.set(studentsKey, byDismissed); }
  let byKey = byDismissed.get(dismissedKey);
  if (!byKey) { byKey = new Map(); byDismissed.set(dismissedKey, byKey); }
  const hit = byKey.get(key);
  if (hit) return [...hit];
  const result = getLessonsForDateRaw(dateInput, allLessons, groups, groupWeeklySessions, options);
  if (byKey.size >= 32) byKey.clear();
  byKey.set(key, result);
  return [...result];
}

/**
 * Past lessons still awaiting a final status (Home timeline section).
 * Discovery A4 2026-12-21: the inline component filter (a) never
 * dropped phantom lessons, so an archived student's/group's unstarted
 * lesson nagged forever even though Today/Tomorrow hide it, (b) treated
 * a cancelled twin as resolving the slot, hiding a re-created live
 * lesson that still needs action, and (c) showed same-slot duplicates
 * twice. Only a completed twin resolves a slot; cancelled does not
 * swallow its live re-creation (same rule as getLessonsForDate).
 */
function getPendingPastLessonsRaw(
  lessons: Lesson[],
  todayStr: string,
  dismissedLessonIds: string[] = [],
  students?: Student[],
  groups?: Group[]
): Lesson[] {
  // Review23 round3: an unparseable todayStr compared raw against
  // ISO lesson dates and nagged about future lessons as "past".
  const todayIso = normalizeDateToISO(todayStr);
  if (!todayIso) return [];
  const dismissedSet = new Set((dismissedLessonIds || []).map(trimId).filter(Boolean)); // R31
  const slotKeyOf = (l: Lesson) =>
    trimId(l.groupId) && trimId(l.groupId) !== 'quick_group'
      ? `${trimId(l.groupId)}_${normalizeDateToISO(l.date)}_${normalizeTime(l.time) || l.time || '00:00'}`
      // Review23 round7: id-less quick lessons all keyed
      // `id:undefined` and collapsed into one pending-past row —
      // the round6 getLessonsForDate collapse in this sibling.
      // Id-less rows key by their own slot; exact duplicates merge.
      : trimId(l.id)
        ? `id:${trimId(l.id)}`
        : `slot:${normalizeDateToISO(l.date)}_${normalizeTime(l.time) || l.time || '00:00'}_${trimId(l.studentId) || String(l.studentName || '').trim()}`;

  const completedSlotKeys = new Set<string>();
  // Review23 round8: a completed QUICK lesson resolves its scheduled
  // twin at the same student/date/time, exactly as a completed group
  // lesson resolves its slot above. Quick rows keyed by id, so the
  // twin (different id, or id-less) nagged as pending-past forever
  // although the lesson was already taught. Identity is required —
  // an unnamed completed row resolves nothing.
  const quickSlotKeyOf = (l: Lesson): string => {
    const who = trimId(l.studentId) || String(l.studentName || '').trim();
    if (!who || !l.date || !l.time) return '';
    return `quick:${who}_${normalizeDateToISO(l.date)}_${normalizeTime(l.time) || l.time}`;
  };
  const completedQuickSlotKeys = new Set<string>();
  for (const l of lessons || []) {
    if (!l || isGoneLessonRow(l) || normToken(l.status) !== 'completed') continue; // R31
    if (trimId(l.groupId) && trimId(l.groupId) !== 'quick_group' && l.date && l.time) {
      completedSlotKeys.add(slotKeyOf(l));
    } else if (!trimId(l.groupId) || trimId(l.groupId) === 'quick_group') {
      const qk = quickSlotKeyOf(l);
      if (qk) completedQuickSlotKeys.add(qk);
    }
  }

  const bySlot = new Map<string, Lesson>();
  for (const l of lessons || []) {
    if (!l || isGoneLessonRow(l) || dismissedSet.has(trimId(l.id))) continue; // R31
    const isoDate = normalizeDateToISO(l.date);
    if (!isoDate || isoDate >= todayIso || !isPendingStatus(l.status)) continue;
    if (isPhantomLesson(l, students, groups)) continue;
    const key = slotKeyOf(l);
    if (completedSlotKeys.has(key)) continue;
    if ((!trimId(l.groupId) || trimId(l.groupId) === 'quick_group')
      && completedQuickSlotKeys.has(quickSlotKeyOf(l))) continue;
    const existing = bySlot.get(key);
    bySlot.set(key, existing ? pickAuthoritativeLesson(existing, l).survivor : l);
  }

  return Array.from(bySlot.values()).sort((a, b) =>
    normalizeDateToISO(b.date).localeCompare(normalizeDateToISO(a.date))
    || (normalizeTime(a.time) || a.time || '').localeCompare(normalizeTime(b.time) || b.time || ''));
}

// Hang hunt 2026-12-24 (home render): the timeline's pending-past
// scan re-ran over the full lesson history whenever its memo deps
// churned (getFullLessonsSnapshot identity, context arrays), unlike
// its sibling getLessonsForDate above. Same identity-cache shape:
// one result per input-array identity + day, lengths in the key so
// in-place push/splice cannot read stale, copy returned.
const pendingPastCache = new WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, Map<string, Lesson[]>>>>>();
export function getPendingPastLessons(
  lessons: Lesson[],
  todayStr: string,
  dismissedLessonIds: string[] = [],
  students?: Student[],
  groups?: Group[]
): Lesson[] {
  if (!Array.isArray(lessons)) {
    return getPendingPastLessonsRaw(lessons, todayStr, dismissedLessonIds, students, groups);
  }
  const dismissedKey = Array.isArray(dismissedLessonIds) ? dismissedLessonIds : EMPTY_DAY_INPUT;
  const studentsKey = Array.isArray(students) ? students : EMPTY_DAY_INPUT;
  const groupsKey = Array.isArray(groups) ? groups : EMPTY_DAY_INPUT;
  const key = [todayStr, lessons.length, dismissedKey.length,
    studentsKey.length, groupsKey.length,
    Array.isArray(students) ? '1' : '0', Array.isArray(groups) ? '1' : '0'].join('\u0000');
  let byDismissed = pendingPastCache.get(lessons);
  if (!byDismissed) { byDismissed = new WeakMap(); pendingPastCache.set(lessons, byDismissed); }
  let byStudents = byDismissed.get(dismissedKey);
  if (!byStudents) { byStudents = new WeakMap(); byDismissed.set(dismissedKey, byStudents); }
  let byGroups = byStudents.get(studentsKey);
  if (!byGroups) { byGroups = new WeakMap(); byStudents.set(studentsKey, byGroups); }
  let slot = byGroups.get(groupsKey);
  if (!slot) { slot = new Map(); byGroups.set(groupsKey, slot); }
  const hit = slot.get(key);
  if (hit) return [...hit];
  const result = getPendingPastLessonsRaw(lessons, todayStr, dismissedLessonIds, students, groups);
  if (slot.size >= 16) slot.clear();
  slot.set(key, result);
  return [...result];
}
