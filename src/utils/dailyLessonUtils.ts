import { useState, useEffect } from 'react';
import { Lesson, Group, GroupWeeklySession, Student } from '../types';
import { formatLocalDate, normalizeDateToISO, parseLocalDate } from './timeUtils';
import { getGroupScheduleSlots, getDayNumber, getProjectedLessonsForRange, isDateMatchingGroupRecurrence, isPhantomLesson } from './scheduleUtils';
import { normalizeTime, pickAuthoritativeLesson } from './lessonUtils';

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
  if (!lesson || lesson.deleted) return false;
  if (!lesson.groupId || lesson.groupId === 'quick_group') return true;
  if (!group) return false;
  if (group.deleted || group.status === 'archived') return false;
  if (lesson.status && lesson.status !== 'scheduled') return true;
  if (
    lesson.report &&
    (lesson.report.attendanceStatus ||
      lesson.report.teacherNotes ||
      lesson.report.homeworkTitle ||
      lesson.report.quizScore !== undefined)
  ) {
    return true;
  }
  if ((lesson.amountPaid && lesson.amountPaid > 0) || (lesson.studentPayments && Object.keys(lesson.studentPayments).length > 0)) {
    return true;
  }
  if (lesson.id?.startsWith('l_auto_') && group.scheduleRecurrence && group.scheduleRecurrence !== 'weekly' && lesson.date) {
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
export function getLessonsForDate(
  dateInput: string,
  allLessons: Lesson[],
  groups: Group[],
  groupWeeklySessions?: GroupWeeklySession[],
  options?: GetLessonsForDateOptions
): Lesson[] {
  const targetDateKey = normalizeDateToISO(dateInput);
  if (!targetDateKey) return [];

  const includeCancelled = Boolean(options?.includeCancelled);
  const dismissedSet = new Set(options?.dismissedLessonIds || []);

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
    if (l.deleted) {
      if (l.groupId && l.groupId !== 'quick_group') {
        suppressedSlotKeys.add(`${l.groupId}_${targetDateKey}_${normTime}`);
      }
    } else if (l.status === 'cancelled' && !includeCancelled) {
      if (l.groupId && l.groupId !== 'quick_group') {
        suppressedSlotKeys.add(`${l.groupId}_${targetDateKey}_${normTime}`);
      }
    }
  }

  // Live explicit rows on the target date: their slot is occupied by a real
  // lesson, so a deleted/cancelled twin at the same slot must not suppress it.
  const explicitLiveSlotKeys = new Set<string>();
  for (const l of safeLessons) {
    if (!l || l.deleted || l.status === 'cancelled') continue;
    if (!l.groupId || l.groupId === 'quick_group') continue;
    if (normalizeDateToISO(l.date) !== targetDateKey) continue;
    explicitLiveSlotKeys.add(`${l.groupId}_${targetDateKey}_${normalizeTime(l.time) || l.time || '00:00'}`);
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
    if (g && g.id && !g.deleted && g.status !== 'archived') {
      activeGroupsById.set(g.id, g);
    }
  }

  const filtered = projectedAndExplicit.filter((l) => {
    if (!l || l.deleted) return false;
    if (dismissedSet.has(l.id)) return false;
    const isoDate = normalizeDateToISO(l.date);
    if (isoDate !== targetDateKey) return false;
    if (!includeCancelled && l.status === 'cancelled') return false;

    const normTime = normalizeTime(l.time) || l.time || '00:00';
    if (l.groupId && l.groupId !== 'quick_group') {
      const slotKey = `${l.groupId}_${targetDateKey}_${normTime}`;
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
      if (suppressedSlotKeys.has(slotKey) && l.status === 'scheduled' && l.id?.startsWith('l_auto_')
        && !explicitLiveSlotKeys.has(slotKey)) {
        return false;
      }
    }

    // If it's an unstarted scheduled lesson for a group, verify it matches the group's active schedule
    if (
      l.groupId &&
      l.groupId !== 'quick_group' &&
      l.status === 'scheduled' &&
      (!l.report ||
        (!l.report.attendanceStatus &&
          !l.report.teacherNotes &&
          !l.report.homeworkTitle &&
          l.report.quizScore === undefined)) &&
      (!l.studentPayments || Object.keys(l.studentPayments).length === 0) &&
      (!l.amountPaid || l.amountPaid === 0)
    ) {
      const grp = activeGroupsById.get(l.groupId);
      if (!grp) return false;
      if (l.id.startsWith('l_auto_') && grp.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly') {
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

    const key =
      normalizedLesson.groupId && normalizedLesson.groupId !== 'quick_group'
        ? `${normalizedLesson.groupId}_${isoDate}_${normTime}`
        : normalizedLesson.id;

    const existing = slotMap.get(key);
    if (!existing) {
      slotMap.set(key, normalizedLesson);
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
