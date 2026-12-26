import { Group, GroupScheduleSlot, GroupWeeklySession, Lesson, ScheduleRecurrence, Student } from '../types';
import { parseLocalDate, formatLocalDate, normalizeDateToISO } from './timeUtils';
import { resolveActiveMeetingLinkForLesson } from '../services/zoomSessionStandardizer';
import { getGroupMeetingLink, isMeetGroup } from './groupPlatformUtils';

const normalizeTime = (t?: string): string => {
  if (!t || typeof t !== 'string') return '';
  const clean = t.trim().toUpperCase();
  const match = clean.match(/^(\d{1,2}):(\d{1,2})(?::\d{1,2})?\s*(AM|PM|ص|م)?$/i);
  if (!match) return clean;
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2], 10);
  const ampm = match[3];
  if (ampm === 'PM' || ampm === 'م') {
    if (hours < 12) hours += 12;
  } else if (ampm === 'AM' || ampm === 'ص') {
    if (hours === 12) hours = 0;
  }
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};

export const DAY_NAME_TO_NUM: Record<string, number> = {
  'so': 0, 'sonntag': 0, 'sun': 0, 'sunday': 0, 'الأحد': 0, 'الاحد': 0, '0': 0,
  'mo': 1, 'montag': 1, 'mon': 1, 'monday': 1, 'الإثنين': 1, 'الاثنين': 1, '1': 1,
  'di': 2, 'dienstag': 2, 'tue': 2, 'tuesday': 2, 'الثلاثاء': 2, '2': 2,
  'mi': 3, 'mittwoch': 3, 'wed': 3, 'wednesday': 3, 'الأربعاء': 3, 'الاربعاء': 3, '3': 3,
  'do': 4, 'donnerstag': 4, 'thu': 4, 'thursday': 4, 'الخميس': 4, '4': 4,
  'fr': 5, 'freitag': 5, 'fri': 5, 'friday': 5, 'الجمعة': 5, '5': 5,
  'sa': 6, 'samstag': 6, 'sat': 6, 'saturday': 6, 'السبت': 6, '6': 6,
};

export const NUM_TO_SHORT_DAY: Record<number, string> = {
  0: 'So', 1: 'Mo', 2: 'Di', 3: 'Mi', 4: 'Do', 5: 'Fr', 6: 'Sa'
};

export const NUM_TO_ENGLISH_DAY: Record<number, string> = {
  0: 'Sunday', 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday'
};

export const NUM_TO_ARABIC_DAY: Record<number, string> = {
  0: 'الأحد', 1: 'الإثنين', 2: 'الثلاثاء', 3: 'الأربعاء', 4: 'الخميس', 5: 'الجمعة', 6: 'السبت'
};

/**
 * Reference anchor Monday: 2026-01-05 (Week 1 of 2026)
 * Calculates which alternating week cycle a date falls into ('A' or 'B').
 */
export function getAlternatingWeek(dateInput: Date | string): 'A' | 'B' {
  const d = typeof dateInput === 'string' ? parseLocalDate(dateInput) : new Date(dateInput);
  const day = d.getDay();
  // Monday of this week
  const diffToMonday = (day === 0 ? -6 : 1 - day);
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + diffToMonday);
  monday.setHours(0, 0, 0, 0);

  // Fixed reference Monday: 2026-01-05
  const refMonday = new Date(2026, 0, 5, 0, 0, 0, 0);
  const diffMs = monday.getTime() - refMonday.getTime();
  const diffWeeks = Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));
  
  // Even weeks -> 'A', odd weeks -> 'B'
  const isEven = Math.abs(diffWeeks) % 2 === 0;
  return isEven ? 'A' : 'B';
}

/**
 * Returns whether a date matches the group's schedule recurrence
 */
/**
 * Review16 #44: does a biweekly recurrence fall in the CURRENT week?
 * Week A/B parity is fixed by the reference Monday, so "biweekly_a
 * starts this week" is only true half the time — the group form must
 * ask this instead of hard-coding "this week" for A / "next week" for B.
 */
export function biweeklyStartsThisWeek(
  recurrence: ScheduleRecurrence | undefined,
  dateInput: Date | string = new Date()
): boolean {
  if (!recurrence || recurrence === 'weekly') return true;
  return isDateMatchingGroupRecurrence(recurrence, dateInput);
}

export function isDateMatchingGroupRecurrence(
  recurrence: ScheduleRecurrence | undefined,
  dateInput: Date | string
): boolean {
  if (!recurrence || recurrence === 'weekly') return true;
  const currentWeek = getAlternatingWeek(dateInput);
  if (recurrence === 'biweekly_a') return currentWeek === 'A';
  if (recurrence === 'biweekly_b') return currentWeek === 'B';
  return true;
}

/**
 * Review20 pass6 core #1: day delta for moving a group's weekday.
 * Week parity is Monday-anchored (getAlternatingWeek), so for a
 * biweekly group the plain `to - from` delta flips A/B whenever it
 * crosses a Monday boundary (Sun->Sat +6, Mon->Sun -1, Sun->Mon +1,
 * Sat->Sun -6): the moved lessons then fail the recurrence sweeps in
 * updateGroup/generateGroupScheduleLessons and are soft-deleted and
 * regenerated on the opposite weeks (paid/report lessons survive on
 * the wrong parity, Zoom anchors on the deleted weeks). The biweekly
 * delta instead lands on the target weekday of the SAME Monday-week
 * (delta adjusted by -/+7 exactly when the plain delta would cross
 * Monday), preserving parity for every weekday pair without flipping
 * the group's (or its students') recurrence label. Weekly groups keep
 * the plain delta. Callers avoiding the past must add 14 days for a
 * biweekly group (7 would flip parity again), 7 for weekly.
 */
export function weekdayMoveDeltaDays(
  fromWeekday: number,
  toWeekday: number,
  recurrence: ScheduleRecurrence | undefined
): number {
  if (recurrence !== 'biweekly_a' && recurrence !== 'biweekly_b') return toWeekday - fromWeekday;
  const mondayOffset = (weekday: number) => (weekday + 6) % 7; // Mon=0 .. Sun=6
  return mondayOffset(toWeekday) - mondayOffset(fromWeekday);
}

/**
 * Determines whether a student is scheduled to attend on a given lesson date based on alternating week schedule.
 * - 'weekly' (or undefined): attends every scheduled week
 * - 'biweekly_a': attends only on Week A (أسبوع أ)
 * - 'biweekly_b': attends only on Week B (أسبوع ب)
 */
export function isStudentMatchingLessonWeek(
  studentRecurrence: ScheduleRecurrence | undefined,
  dateInput: Date | string
): boolean {
  if (!studentRecurrence || studentRecurrence === 'weekly') return true;
  const currentWeek = getAlternatingWeek(dateInput);
  if (studentRecurrence === 'biweekly_a') return currentWeek === 'A';
  if (studentRecurrence === 'biweekly_b') return currentWeek === 'B';
  return true;
}

/**
 * ONE predicate for "is this lesson in this student's cycle week"
 * (2026-12-25, Cue: finance/report learned biweekly filtering in
 * Slice C but every progress display kept counting all group
 * lessons, so the same student showed 4/4 on the card while
 * finance said 2/4). A biweekly student in a weekly group attends
 * alternate weeks only: off-week group lessons are not theirs.
 * Explicit recorded attendance keeps the lesson (the teacher
 * recorded they came — `extraAttendance` is an incoming report's
 * attendance map not yet stored on the lesson); the named student
 * of a private lesson is always in it; a groupless lesson and a
 * dateless lesson are never filtered out. Finance dues, the
 * report roster/recipients, package-progress displays and the
 * parent-portal cycle anchor all use THIS — do not re-inline it.
 */
export function isLessonInStudentCycleWeek(
  student: { id?: string; scheduleRecurrence?: ScheduleRecurrence } | null | undefined,
  lesson: {
    groupId?: string;
    studentId?: string;
    date?: string;
    report?: { studentAttendance?: Record<string, unknown> } | null;
  } | null | undefined,
  extraAttendance?: Record<string, unknown> | null
): boolean {
  if (!student || !lesson) return true;
  if (!lesson.groupId) return true;
  if (lesson.studentId && student.id && lesson.studentId === student.id) return true;
  if (student.id && lesson.report?.studentAttendance?.[student.id] !== undefined) return true;
  if (student.id && extraAttendance && extraAttendance[student.id] !== undefined) return true;
  if (!lesson.date) return true;
  return isStudentMatchingLessonWeek(student.scheduleRecurrence, lesson.date);
}

/**
 * Review20 pass7 core #2: recurrence-label propagation.
 *
 * A student's scheduleRecurrence is normally INHERITED from their group
 * (AddStudentModal syncs it on group select). Two moves used to strand
 * students on the opposite parity, where isStudentMatchingLessonWeek
 * filters them out of attendance/reports/reminders/counts:
 *  (a) the group's recurrence flips (A->B, biweekly->weekly,
 *      weekly->biweekly) — students whose label equals the OLD group
 *      label follow to the new one; a deliberately different label is
 *      kept, and `stranded` flags when the kept label is now the
 *      opposite biweekly parity of the group (caller must warn).
 *      Recorded attendance/report visibility is preserved by the
 *      roster filters, which keep students with an explicit
 *      studentAttendance entry regardless of parity.
 *  (b) a student moves into a biweekly group — a weekly or
 *      opposite-parity label aligns to the group's parity (`aligned`
 *      flags the change so the caller can warn/note it). Moving into
 *      a weekly group keeps a biweekly label: alternate-week
 *      attendance in a weekly group is a deliberate, still-visible
 *      arrangement.
 */
export function syncStudentRecurrenceOnGroupFlip(
  studentRecurrence: ScheduleRecurrence | undefined,
  oldGroupRecurrence: ScheduleRecurrence | undefined,
  newGroupRecurrence: ScheduleRecurrence | undefined
): { recurrence: ScheduleRecurrence; followed: boolean; stranded: boolean } {
  const student = studentRecurrence || 'weekly';
  const oldGroup = oldGroupRecurrence || 'weekly';
  const newGroup = newGroupRecurrence || 'weekly';
  if (student === oldGroup && oldGroup !== newGroup) {
    return { recurrence: newGroup, followed: true, stranded: false };
  }
  const stranded =
    (newGroup === 'biweekly_a' && student === 'biweekly_b') ||
    (newGroup === 'biweekly_b' && student === 'biweekly_a');
  return { recurrence: student, followed: false, stranded };
}

export function alignStudentRecurrenceForGroup(
  studentRecurrence: ScheduleRecurrence | undefined,
  groupRecurrence: ScheduleRecurrence | undefined
): { recurrence: ScheduleRecurrence; aligned: boolean } {
  const student = studentRecurrence || 'weekly';
  const group = groupRecurrence || 'weekly';
  if ((group === 'biweekly_a' || group === 'biweekly_b') && student !== group) {
    return { recurrence: group, aligned: true };
  }
  return { recurrence: student, aligned: false };
}

/**
 * Review20 pass7 core #1/#3/#4: standing weekly/biweekly schedule
 * slots of the given groups projected onto ONE date, as lesson-shaped
 * rows for overlap probing — the same projection the UI conflict
 * checks see via getLessonsForDate/getProjectedLessonsForRange, but
 * without merging/numbering a whole range. Materialization is only a
 * 14-day rolling window (plus 4-8 weeks at create/edit), so a slot
 * beyond that horizon exists ONLY as this projection; overlap guards
 * that search materialized lessons alone double-book it.
 *
 * Suppression mirrors the projector: a slot whose materialized lesson
 * already exists (any status) is not re-projected — the caller checks
 * the materialized row itself, and a cancelled/deleted slot that date
 * is genuinely free. Archived/deleted groups project nothing.
 */
export function projectStandingGroupSlotsForDate(
  groups: Group[],
  dateStr: string,
  options?: { excludeGroupId?: string; explicitLessons?: Lesson[] }
): Lesson[] {
  const isoDate = normalizeDateToISO(dateStr) || dateStr;
  const date = parseLocalDate(isoDate);
  if (Number.isNaN(date.getTime())) return [];
  const weekday = date.getDay();
  const explicitSlotKeys = new Set<string>();
  for (const l of options?.explicitLessons || []) {
    if (!l || !l.groupId || !l.date || !l.time) continue;
    const lDate = normalizeDateToISO(l.date) || l.date;
    if (lDate !== isoDate) continue;
    explicitSlotKeys.add(`${l.groupId}_${normalizeTime(l.time) || l.time}`);
  }
  const projected: Lesson[] = [];
  for (const group of groups || []) {
    if (!group || group.deleted || group.status === 'archived') continue;
    if (options?.excludeGroupId && group.id === options.excludeGroupId) continue;
    if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, date)) continue;
    for (const slot of getGroupScheduleSlots(group)) {
      if (getDayNumber(slot.day) !== weekday) continue;
      const time = slot.time || group.scheduleTime || '17:00';
      if (explicitSlotKeys.has(`${group.id}_${normalizeTime(time) || time}`)) continue;
      projected.push({
        id: `l_projected_${group.id}_${isoDate}_${time.replace(':', '')}`,
        groupId: group.id,
        groupName: group.name,
        title: `${group.name} Lektion`,
        date: isoDate,
        time,
        durationMinutes: group.lessonDurationMinutes || 60,
        type: group.type,
        grade: group.grade,
        sessionNumber: 1,
        totalSessionsInPackage: group.sessionCount || 4,
        status: 'scheduled',
        scheduleRecurrence: group.scheduleRecurrence || 'weekly',
        biweeklyWeek: getAlternatingWeek(date),
        isAutoGenerated: true,
      } as Lesson);
    }
  }
  return projected;
}

/**
 * Returns human-readable recurrence label
 */
export function getRecurrenceLabel(
  recurrence: ScheduleRecurrence | undefined,
  lang: 'ar' | 'en' | 'de' = 'ar'
): string {
  if (!recurrence || recurrence === 'weekly') {
    return lang === 'ar' ? 'أسبوعي' : lang === 'de' ? 'Wöchentlich' : 'Weekly';
  }
  if (recurrence === 'biweekly_a') {
    return lang === 'ar' ? 'أسبوع وأسبوع (أ)' : lang === 'de' ? 'Alle 2 Wochen (A)' : 'Bi-weekly (A)';
  }
  if (recurrence === 'biweekly_b') {
    return lang === 'ar' ? 'أسبوع وأسبوع (ب)' : lang === 'de' ? 'Alle 2 Wochen (B)' : 'Bi-weekly (B)';
  }
  return '';
}

/**
 * Returns current week alternating cycle ('A' or 'B') for today
 */
export function getCurrentAlternatingWeek(): 'A' | 'B' {
  return getAlternatingWeek(new Date());
}

export function getDayNumber(dayName: string): number {
  if (!dayName) return -1;
  const normalized = dayName.trim().toLowerCase();
  return DAY_NAME_TO_NUM[normalized] !== undefined ? DAY_NAME_TO_NUM[normalized] : -1;
}

/**
 * Normalizes any day name (e.g. "Saturday", "sat", "السبت", "Samstag") to standard UI short key ("Sa", "Mi", "Mo", etc.)
 */
export function normalizeDayToShortKey(dayName: string): string {
  const num = getDayNumber(dayName);
  if (num !== -1) {
    return NUM_TO_SHORT_DAY[num];
  }
  return dayName.trim();
}

/**
 * Gets localized day display name (e.g. "Saturday" -> "السبت" in AR)
 */
export function normalizeDayToDisplay(dayName: string, lang: 'ar' | 'en' | 'de' = 'ar'): string {
  const num = getDayNumber(dayName);
  if (num === -1) return dayName;

  if (lang === 'ar') {
    return NUM_TO_ARABIC_DAY[num];
  } else if (lang === 'en') {
    return NUM_TO_ENGLISH_DAY[num];
  }
  return NUM_TO_SHORT_DAY[num];
}

/**
 * Returns normalized GroupScheduleSlot[] for any group.
 * Guarantees day short key normalization so UI buttons, filters, and auto-generated schedules stay in sync.
 */
export function getGroupScheduleSlots(group: Partial<Group>): GroupScheduleSlot[] {
  const slots: GroupScheduleSlot[] = [];
  const defaultTime = group.scheduleTime || '17:00';

  const rawSchedules = (group.schedules && group.schedules.length > 0)
    ? group.schedules
    : (Array.isArray((group as any).scheduleSlots) && (group as any).scheduleSlots.length > 0)
      ? ((group as any).scheduleSlots as GroupScheduleSlot[])
      : null;

  if (rawSchedules && rawSchedules.length > 0) {
    rawSchedules.forEach((s) => {
      const shortKey = normalizeDayToShortKey(s.day);
      slots.push({
        day: shortKey,
        time: s.time || defaultTime
      });
    });
    return slots;
  }

  const days = group.scheduleDays || [];
  const dayTimes = group.scheduleDayTimes || {};

  days.forEach((day) => {
    const shortKey = normalizeDayToShortKey(day);
    const time = dayTimes[shortKey] || dayTimes[day] || defaultTime;
    slots.push({ day: shortKey, time });
  });

  return slots;
}

export interface StandingConflictedSlot {
  day: string;
  time: string;
  weekday: number;
  occupantGroupId: string;
  occupantName: string;
  occupantTime: string;
}

/**
 * Review20 pass9 core #6: which of a group's standing slots collide
 * with ANOTHER group's standing slot — or, pass11 core #5, with the
 * group's own earlier-listed slot (same weekday, overlapping
 * time+duration, recurrence parities that actually meet — weekly
 * meets both biweekly parities, biweekly_a never meets biweekly_b)?
 * Pure slot-vs-slot, so every external-sync path (create, edit,
 * retry edit, background auto-sync) recomputes the same deferred
 * set: a conflicted slot's Zoom/Calendar series is deferred
 * per-slot while the group's free slots reconcile normally, and a
 * later non-schedule edit cannot recreate the conflicted series
 * while the collision stands. A one-off makeup lesson is not a
 * standing slot, so it never defers a series here.
 */
export function findStandingConflictedSlots(
  group: Partial<Group> & { id?: string },
  allGroups: Array<Partial<Group> & { id?: string }> | null | undefined
): StandingConflictedSlot[] {
  if (!group || group.deleted || group.status === 'archived') return [];
  const recurrenceMeets = (a?: string, b?: string) => {
    const ra = a || 'weekly';
    const rb = b || 'weekly';
    return ra === 'weekly' || rb === 'weekly' || ra === rb;
  };
  const toMins = (t?: string) => {
    const parts = normalizeTime(t || '').split(':').map(Number);
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  };
  const durationOf = (g: Partial<Group>) =>
    Math.max(15, Number(g.lessonDurationMinutes || (g as any).duration || 60));
  const conflicted: StandingConflictedSlot[] = [];
  const ownSlots = getGroupScheduleSlots(group);
  // Pass12 core #1: indices of slots already deferred in this pass
  // (own or cross-group). A deferred slot never materializes
  // lessons, so it must not act as the own-slot occupant for a
  // later slot — 17:00 + 17:30 + 18:00 deferred BOTH later slots
  // (18:00 against the never-created 17:30) while generation
  // creates the back-to-back 18:00 lessons, leaving them with no
  // Zoom/Calendar series.
  const deferredSlotIdx = new Set<number>();
  for (let slotIdx = 0; slotIdx < ownSlots.length; slotIdx++) {
    const slot = ownSlots[slotIdx];
    const weekday = getDayNumber(slot.day);
    if (weekday < 0) continue;
    const start = toMins(slot.time);
    const end = start + durationOf(group);
    // Pass11 core #5: the group's OWN two overlapping standing
    // slots were never deferred — Zoom/Calendar series were
    // created for both while lesson generation (same-group
    // probes) materializes only the first. Defer the later-listed
    // slot, occupant = the own earlier slot. Exact duplicate
    // slots are exempt: they are one slot (reconcile dedupes
    // them), and deferring by weekday+time key would defer both.
    const ownHit = ownSlots.slice(0, slotIdx).find((s, earlierIdx) => {
      if (deferredSlotIdx.has(earlierIdx)) return false;
      if (getDayNumber(s.day) !== weekday) return false;
      const oStart = toMins(s.time);
      if (oStart === start) return false;
      return start < oStart + durationOf(group) && oStart < end;
    });
    if (ownHit) {
      deferredSlotIdx.add(slotIdx);
      conflicted.push({
        day: slot.day,
        time: normalizeTime(slot.time) || slot.time,
        weekday,
        occupantGroupId: group.id || '',
        occupantName: group.name || 'حصة أخرى',
        occupantTime: normalizeTime(ownHit.time) || ownHit.time,
      });
      continue;
    }
    for (const other of allGroups || []) {
      if (!other || !other.id || other.id === group.id) continue;
      if (other.deleted || other.status === 'archived') continue;
      if (!recurrenceMeets(group.scheduleRecurrence, other.scheduleRecurrence)) continue;
      const hit = getGroupScheduleSlots(other).find((s) => {
        if (getDayNumber(s.day) !== weekday) return false;
        const oStart = toMins(s.time);
        return start < oStart + durationOf(other) && oStart < end;
      });
      if (hit) {
        deferredSlotIdx.add(slotIdx);
        conflicted.push({
          day: slot.day,
          time: normalizeTime(slot.time) || slot.time,
          weekday,
          occupantGroupId: other.id,
          occupantName: other.name || 'حصة أخرى',
          occupantTime: normalizeTime(hit.time) || hit.time,
        });
        break;
      }
    }
  }
  return conflicted;
}

/**
 * Formats group schedule slots for display in UI.
 * e.g., "السبت @ 15:00 | الأربعاء @ 19:00"
 */
export function formatGroupScheduleDisplay(group: Partial<Group>, lang: 'ar' | 'en' | 'de' = 'ar'): string {
  const slots = getGroupScheduleSlots(group);
  if (slots.length === 0) {
    return lang === 'ar' ? 'بدون مواعيد محددة' : 'No schedule set';
  }

  const recBadge = group.scheduleRecurrence && group.scheduleRecurrence !== 'weekly'
    ? ` [${getRecurrenceLabel(group.scheduleRecurrence, lang)}]`
    : '';

  const firstTime = slots[0].time;
  const allSameTime = slots.every(s => s.time === firstTime);

  if (allSameTime) {
    const daysStr = slots.map(s => normalizeDayToDisplay(s.day, lang)).join(', ');
    return `${daysStr} @ ${firstTime}${recBadge}`;
  }

  return `${slots.map(s => `${normalizeDayToDisplay(s.day, lang)} @ ${s.time}`).join(' | ')}${recBadge}`;
}

/**
 * Single source of truth for group's next upcoming schedule.
 * Calculates the exact day and time based ONLY on the group's saved settings.
 */
export function getUpcomingGroupSchedule(
  group: Partial<Group>,
  now: Date = new Date()
): { day: string; time: string; dayDisplay: string; date: string } | null {
  const slots = getGroupScheduleSlots(group);
  if (slots.length === 0) return null;

  // S7-2: recurrence-aware — a biweekly group in its off week must resolve
  // to the slot 7 days later, never announce a lesson that does not happen.
  // Scan the next 21 days (covers a biweekly slot whose time passed today).
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let best: { day: string; time: string; dayDisplay: string; date: string; sortKey: string } | null = null;
  for (let offset = 0; offset <= 21; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, d)) continue;
    for (const slot of slots) {
      const slotDayNum = getDayNumber(slot.day);
      if (slotDayNum === -1 || slotDayNum !== d.getDay()) continue;
      const norm = normalizeTime(slot.time) || slot.time;
      const [h, m] = norm.split(':').map((x) => parseInt(x || '0', 10));
      if (offset === 0 && h * 60 + m <= nowMinutes) continue;
      const dateStr = formatLocalDate(d);
      const sortKey = `${dateStr}T${norm}`;
      if (!best || sortKey < best.sortKey) {
        best = { day: slot.day, time: slot.time, dayDisplay: NUM_TO_ARABIC_DAY[slotDayNum], date: dateStr, sortKey };
      }
    }
    if (best && offset > 0) break;
  }
  if (!best) return null;
  const { sortKey: _ignored, ...result } = best;
  return result;
}

/**
 * S7-4: shift a YYYY-MM-DD date by whole months without day-overflow
 * (Jan 31 + 1 month = Feb 28/29, never Mar 3).
 */
export function addMonthsClamped(dateStr: string, months: number): string {
  const d = parseLocalDate(dateStr);
  const day = d.getDate();
  const target = new Date(d.getFullYear(), d.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(day, lastDay));
  return formatLocalDate(target);
}

/**
 * S7-2: the reminder's day/time come from the ACTUAL lesson when one is
 * known (a moved lesson announces its moved slot); the group's upcoming
 * slot is only the fallback when there is no lesson.
 */
export function resolveReminderSchedule(
  lesson: Pick<Lesson, 'date' | 'time'> | null | undefined,
  group: Partial<Group> | null | undefined,
  now: Date = new Date()
): { day: string; time: string; dayDisplay: string; date: string } | null {
  if (lesson?.date) {
    const d = parseLocalDate(lesson.date);
    if (!Number.isNaN(d.getTime())) {
      const dayNum = d.getDay();
      return {
        day: NUM_TO_SHORT_DAY[dayNum],
        time: lesson.time || (group ? getUpcomingGroupSchedule(group, now)?.time : undefined) || '17:00',
        dayDisplay: NUM_TO_ARABIC_DAY[dayNum],
        date: lesson.date,
      };
    }
  }
  return group ? getUpcomingGroupSchedule(group, now) : null;
}

/**
 * S7-2: nearest upcoming stored lesson for a group — today or later only,
 * so a stale past scheduled row is never picked as "the next lesson".
 */
export function pickUpcomingGroupLesson(
  lessons: Lesson[],
  groupId: string,
  todayStr: string
): Lesson | null {
  const candidates = (lessons || [])
    .filter(l => l && !l.deleted && l.groupId === groupId
      && (l.status === 'scheduled' || l.status === 'in_progress')
      && l.date && l.date >= todayStr)
    .sort((a, b) => `${a.date}T${normalizeTime(a.time) || a.time || ''}`.localeCompare(`${b.date}T${normalizeTime(b.time) || b.time || ''}`));
  return candidates[0] || null;
}

/**
 * S7-1: deleted tombstone rows for every projected slot of a group in
 * [fromDateStr, toDateStr], so deleting future/all sessions does not let
 * the projector resurrect them. Recurrence-aware; ids use the same
 * deterministic l_auto_ shape the projector would have created.
 */
export function buildProjectedSlotTombstones(
  group: Partial<Group> & { id: string },
  fromDateStr: string,
  toDateStr: string
): Lesson[] {
  const slots = getGroupScheduleSlots(group);
  if (slots.length === 0) return [];
  const tombstones: Lesson[] = [];
  const cursor = parseLocalDate(fromDateStr);
  cursor.setHours(12, 0, 0, 0);
  while (!Number.isNaN(cursor.getTime()) && formatLocalDate(cursor) <= toDateStr) {
    const dateStr = formatLocalDate(cursor);
    if (isDateMatchingGroupRecurrence(group.scheduleRecurrence, cursor)) {
      for (const slot of slots) {
        if (getDayNumber(slot.day) !== cursor.getDay()) continue;
        const sessionTime = slot.time || group.scheduleTime || '17:00';
        tombstones.push({
          id: `l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`,
          groupId: group.id,
          groupName: group.name || '',
          title: `${group.name || ''} Lektion`,
          date: dateStr,
          time: sessionTime,
          durationMinutes: group.lessonDurationMinutes || 60,
          type: group.type || 'online',
          grade: group.grade,
          sessionNumber: 1,
          totalSessionsInPackage: group.sessionCount || 4,
          status: 'scheduled',
          paymentStatus: 'pending',
          amountDue: 0,
          amountPaid: 0,
          scheduleRecurrence: group.scheduleRecurrence || 'weekly',
          isAutoGenerated: true,
          deleted: true,
        } as Lesson);
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return tombstones;
}


/**
 * Cross-fix P2-1: the group fields that DEFINE the standing slots.
 * Only an edit to one of these can mean "the schedule was (re)set onto
 * a slot after a row there was deleted/cancelled". A price/name/
 * student edit bumps group.updatedAt too and must never resurrect a
 * deliberately deleted/cancelled occurrence.
 */
export const GROUP_SCHEDULE_FIELDS = [
  'schedules', 'scheduleDays', 'scheduleTime', 'scheduleDayTimes',
  'scheduleRecurrence', 'biweeklyAnchorDate', 'schedule',
] as const;

/**
 * When the group's schedule fields last changed, from the per-field
 * stamps stampFieldTimestamps writes on every group edit
 * (_fieldUpdatedAt). Legacy groups with NO field stamps at all fall
 * back to updatedAt (pre-stamp behaviour — the Yomna heal); once any
 * stamp exists, a missing schedule stamp means the schedule has not
 * been touched since stamping began, so there is no schedule-move
 * evidence and undefined is returned.
 */
export function groupScheduleChangedAt(group: any): number | undefined {
  if (!group || typeof group !== 'object') return undefined;
  const stamps = group._fieldUpdatedAt;
  if (!stamps || typeof stamps !== 'object' || Object.keys(stamps).length === 0) {
    const legacy = Number(group.updatedAt || 0);
    return legacy > 0 ? legacy : undefined;
  }
  let latest = 0;
  for (const field of GROUP_SCHEDULE_FIELDS) {
    const v = Number(stamps[field] || 0);
    if (Number.isFinite(v) && v > latest) latest = v;
  }
  return latest > 0 ? latest : undefined;
}

/**
 * Cross-fix P2-1: does the lesson carry teacher data (report content,
 * notes, homework, recording links, attendance, payments)? This is
 * the data half of isHistoricalOrLockedLesson (lessonUtils), shared
 * here so the projector and the generators use ONE definition — the
 * old inlined projector copy protected far less, and a cancelled row
 * carrying homework/quiz/notes/recording was overwritten in place.
 * Default-only values do NOT count (pending payment, 'assigned'
 * homework, amountPaid 0, participationScore 0, savedAt, zoom link,
 * grainMeta, pending-only studentPayments entries), so a freshly
 * stamped report skeleton stays sweepable. Status/date/deleted terms
 * are NOT here — callers add their own.
 */
export function lessonCarriesTeacherData(lesson: any): boolean {
  if (!lesson || typeof lesson !== 'object') return true;
  const isDefaultStudentPaymentEntry = (entry: any): boolean => {
    if (!entry || typeof entry !== 'object') return !entry;
    const status = entry.status ?? entry.paymentStatus;
    if (status !== undefined && status !== 'pending' && status !== 'not_paid' && status !== 'due') return false;
    if (Number(entry.amount || 0) > 0 || Number(entry.amountPaid || 0) > 0) return false;
    return Object.keys(entry).every((k) =>
      k === 'status' || k === 'paymentStatus' || k === 'amount' || k === 'amountPaid' || k === 'amountDue');
  };
  const hasNonDefaultStudentPayments = (v: any): boolean =>
    Boolean(v && typeof v === 'object'
      && Object.values(v).some((entry) => !isDefaultStudentPaymentEntry(entry)));
  const report = lesson.report;
  if (report && typeof report === 'object') {
    if (report.paymentStatus === 'paid' || report.paymentStatus === 'exempted' || report.paymentStatus === 'partial') return true;
    if (report.homeworkStatus && report.homeworkStatus !== 'assigned') return true;
    if (typeof report.amountPaid === 'number' && report.amountPaid > 0) return true;
    if (typeof report.participationScore === 'number' && report.participationScore > 0) return true;
    const REPORT_DEFAULT_KEYS = new Set([
      'paymentStatus', 'homeworkStatus', 'amountPaid', 'participationScore',
      'savedAt', 'zoomMeetingLink', 'grainMeta',
    ]);
    const hasDataValue = (v: any): boolean => {
      if (v === undefined || v === null || v === false) return false;
      if (typeof v === 'string') return v.trim().length > 0;
      if (typeof v === 'number') return Number.isFinite(v); // 0 is a real score/grade
      if (Array.isArray(v)) return v.some(hasDataValue);
      if (typeof v === 'object') return Object.values(v).some(hasDataValue);
      return true;
    };
    for (const [key, value] of Object.entries(report)) {
      if (REPORT_DEFAULT_KEYS.has(key)) continue;
      if (key === 'studentPayments') {
        if (hasNonDefaultStudentPayments(value)) return true;
        continue;
      }
      if (hasDataValue(value)) return true;
    }
  }
  const hasText = (v: any) => typeof v === 'string' && v.trim().length > 0;
  const hasEntries = (v: any) => Boolean(v && typeof v === 'object' && Object.keys(v).length > 0);
  if (
    hasText(lesson.quickNotes) ||
    hasText(lesson.notes) ||
    hasText(lesson.whatWasTaught) ||
    hasText(lesson.topic) ||
    hasText(lesson.homeworkTitle) ||
    hasText(lesson.homeworkDescription) ||
    hasText(lesson.recordingLink) ||
    hasText(lesson.recordingLink2) ||
    hasText(lesson.homeworkFollowUpSentAt) ||
    hasEntries(lesson.attendance) ||
    hasEntries(lesson.whatsAppDispatchedStudents) ||
    hasNonDefaultStudentPayments(lesson.studentPayments)
  ) {
    return true;
  }
  if (lesson.offlinePaymentAction) return true;
  if (lesson.paymentStatus === 'paid' || lesson.paymentStatus === 'exempted' || lesson.paymentStatus === 'partial') return true;
  if (lesson.amountPaid && lesson.amountPaid > 0) return true;
  return false;
}

/**
 * CROSS165-X1 (neighbour of FIX165-A 21-P2): ONE phantom-lesson
 * predicate for every surface A did not touch. An unstarted
 * scheduled lesson is a phantom — it must not show, block a slot,
 * remind, or count — when its 1:1 student is archived/deleted
 * (review #26 rule, same unstarted test as dailyLessonUtils /
 * dashboardStatsUtils) or when its group is known archived/deleted
 * (isLessonCompatibleWithGroupSchedule's group rule). A lesson
 * with a report or a payment is history and is never a phantom.
 * Unknown student ids never hide a lesson; pass only the lists
 * the caller actually has (no students => no 1:1 rule, no groups
 * => no group rule).
 */
export function isPhantomLesson(
  lesson: Partial<Lesson> | null | undefined,
  students?: Student[] | null,
  groups?: Group[] | null,
): boolean {
  if (!lesson || lesson.deleted || lesson.status !== 'scheduled') return false;
  const unstarted =
    (!lesson.report ||
      (!lesson.report.attendanceStatus &&
        !lesson.report.teacherNotes &&
        !lesson.report.homeworkTitle &&
        lesson.report.quizScore === undefined)) &&
    (!lesson.studentPayments || Object.keys(lesson.studentPayments).length === 0) &&
    (!lesson.amountPaid || lesson.amountPaid === 0);
  if (!unstarted) return false;
  if (students && lesson.studentId) {
    const st = students.find((s) => s && s.id === lesson.studentId);
    if (st && (st.deleted || st.status === 'archived')) {
      if (!lesson.groupId || lesson.groupId === 'quick_group') return true;
      // CROSS165-X1: archiveStudent clears the student's groupId but
      // the lesson keeps studentId+groupId — a 1:1 lesson inside its
      // own group escaped the quick_group test on every surface. It
      // is a phantom when no OTHER active student remains in the
      // group; a group lesson with active classmates stays real.
      const hasActiveClassmate = students.some(
        (s) => s && s.id !== lesson.studentId && s.groupId === lesson.groupId && !s.deleted && s.status !== 'archived',
      );
      if (!hasActiveClassmate) return true;
    }
  }
  if (groups && lesson.groupId && lesson.groupId !== 'quick_group') {
    const grp = groups.find((g) => g && g.id === lesson.groupId);
    // Unknown group never hides a lesson (partial-list callers);
    // only a group known to be archived/deleted does.
    if (grp && (grp.deleted || grp.status === 'archived')) return true;
  }
  return false;
}

/**
 * Device bug 2026-12-18 (Yomna Fri 16:00 -> 13:00, today lesson
 * vanished) + cross-fix P2-1: a deleted/cancelled AUTO row on the
 * group's CURRENT slot is replaceable (the occurrence regenerates in
 * its place, same deterministic id) only when it carries NO teacher
 * data (lessonCarriesTeacherData — homework/quiz/notes/recording
 * rows are never overwritten) AND either the caller is performing an
 * explicit schedule move onto the slot right now, or the group's
 * SCHEDULE fields changed after the deletion (groupScheduleChangedAt
 * — a non-schedule group edit no longer resurrects a deliberate
 * deletion/cancellation). Manual makeups are never replaceable.
 * `scheduleChangedAt` is the schedule-field stamp, NOT group.updatedAt.
 */
export function isReplaceableStaleAutoLesson(
  lesson: any,
  scheduleChangedAt?: number,
  options?: { explicitScheduleMove?: boolean }
): boolean {
  if (!lesson || !lesson.isAutoGenerated) return false;
  if (!lesson.deleted && lesson.status !== 'cancelled') return false;
  if (lessonCarriesTeacherData(lesson)) return false;
  if (options?.explicitScheduleMove) return true;
  const deletedAtMs = Number(lesson.updatedAt || 0);
  return Boolean(scheduleChangedAt && scheduleChangedAt > deletedAtMs);
}

/**
 * 2026-12-19 (5 standing lessons restored by pull-refresh): does
 * this lesson sit exactly on one of its group's standing slots
 * (weekday + time, parity ignored — a standing lesson in the
 * "wrong" biweekly week is still the group's lesson)? Every
 * automatic cleanup must keep a future scheduled standing-slot
 * lesson: the refresh orphan purge deleted such lessons when the
 * student record was missing/recreated even though the group and
 * its slot were alive, and the generator then stayed blocked by
 * the deleted row/trash entry until pull-refresh healed it.
 */
export function isStandingSlotLesson(lesson: any, group: any): boolean {
  if (!lesson || lesson.deleted || !group || group.deleted) return false;
  if (!lesson.groupId || lesson.groupId !== group.id) return false;
  const dateStr = normalizeDateToISO(lesson.date) || '';
  if (!dateStr || !lesson.time) return false;
  const dayNum = parseLocalDate(dateStr).getDay();
  return getGroupScheduleSlots(group).some(
    (sl) => getDayNumber(sl.day) === dayNum && normalizeTime(sl.time) === normalizeTime(lesson.time)
  );
}

/**
 * Device bug 2026-12-18 evening (Judy Fri 10:00 lesson deleted):
 * the sync-arrival stale sweep deleted ANY unstarted auto lesson
 * not on the group's standing slot — including a makeup/extra
 * lesson the teacher placed on another day. Correction same
 * evening: Judy's standing time IS Fri 10:00 — a slot-matching
 * lesson must never sweep even when biweekly parity disagrees
 * (week B vs a biweekly_a label made her standing lesson look
 * non-slot). Non-slot alone is NOT
 * proof of staleness. A live auto lesson is sweepable only with
 * positive evidence of a schedule move: the group's SCHEDULE
 * fields changed AFTER the lesson row was last written, and the
 * row still sits exactly where its deterministic id says it was
 * generated (a moved lesson's id embeds its ORIGINAL date/time —
 * never sweep a lesson somebody moved). No schedule-change
 * evidence => never auto-delete a live lesson.
 */
export function isSweepableStaleAutoLesson(
  lesson: any,
  group: any,
  todayStr: string
): boolean {
  if (!lesson || lesson.deleted || !lesson.isAutoGenerated) return false;
  if (lesson.status !== 'scheduled' || !lesson.groupId) return false;
  if (!group || group.deleted || group.status === 'archived') return false;
  const dateStr = normalizeDateToISO(lesson.date) || '';
  if (!dateStr || dateStr < todayStr) return false;
  if (lessonCarriesTeacherData(lesson)) return false;
  // Pass11-restored: explicit restore / pull-refresh heal wins over
  // the stale non-slot sweep, same as a manual makeup.
  if ((lesson as any).restoredAt) return false;
  if (Number(lesson.totalSessionsInPackage) === 1) return false; // one-off single lesson: never swept
  const slots = getGroupScheduleSlots(group);
  if (slots.length === 0) return false;
  const dayNum = parseLocalDate(dateStr).getDay();
  const matchesSlot = slots.some(
    (s) => getDayNumber(s.day) === dayNum && normalizeTime(s.time) === normalizeTime(lesson.time)
  );
  if (matchesSlot) return false; // standing slot: parity never deletes it
  // Moved-lesson guard: deterministic id must embed THIS date/time.
  const autoPrefix = `l_auto_${lesson.groupId}_${dateStr}_`;
  if (typeof lesson.id !== 'string' || !lesson.id.startsWith(autoPrefix)) return false;
  const hhmm = lesson.id.slice(autoPrefix.length);
  if (!/^\d{3,4}$/.test(hhmm)) return false;
  const idTime = normalizeTime(`${hhmm.slice(0, -2)}:${hhmm.slice(-2)}`);
  if (idTime !== normalizeTime(lesson.time)) return false;
  // Positive schedule-move evidence, after the row was written.
  const scheduleChangedAt = groupScheduleChangedAt(group);
  const lessonWrittenAt = Number(lesson.updatedAt || lesson.createdAt || 0);
  return Boolean(scheduleChangedAt && lessonWrittenAt && scheduleChangedAt > lessonWrittenAt);
}

/**
 * Numbering basis hygiene (2026-12-25): generators assigned session
 * numbers while old-time auto lessons were still in the list, before
 * the stale sweep removed them — moving a group 17:00 -> 18:00
 * numbered the new lessons against the doomed 17:00 rows and
 * produced 1,3,1 (cycle 4) / 5 (cycle 8). Every numbering call
 * passes its basis through this filter first: sweepable stale autos
 * (positive schedule-move evidence, see isSweepableStaleAutoLesson)
 * never count as predecessors. Manual/makeup/locked lessons are
 * never sweepable, so they always stay in the basis. `groups` order
 * matters when the same id appears twice (updateGroup passes the
 * UPDATED group first so staleness is judged against the new slots).
 */
export function excludeSweepableStaleAutoLessons<T extends { groupId?: string }>(
  lessons: T[],
  groups: Array<{ id?: string } | null | undefined>,
  todayStr: string
): T[] {
  const byId = new Map<string, any>();
  for (const g of groups || []) {
    if (g?.id && !byId.has(g.id)) byId.set(g.id, g);
  }
  return (lessons || []).filter(
    (l) => !isSweepableStaleAutoLesson(l, l?.groupId ? byId.get(l.groupId) : undefined, todayStr)
  );
}

/**
 * Projects recurring lessons indefinitely for active groups within any requested date range.
 * Merges with explicit stored lessons, giving full priority to explicit records (including past/completed,
 * custom edits, reschedule, attendance, notes, and deletions).
 */
export function getProjectedLessonsForRange(
  startDateStr: string,
  endDateStr: string,
  groups: Group[],
  explicitLessons: Lesson[],
  defaultZoomLink?: string,
  groupWeeklySessions?: GroupWeeklySession[],
  numberingBasisLessons?: Lesson[]
): Lesson[] {
  const activeGroups = (groups || []).filter(g => !g.deleted && g.status !== 'archived');
  const activeGroupIds = new Set(activeGroups.map(g => g.id));
  const groupsById = new Map<string, Group>(activeGroups.map(g => [g.id, g]));

  const explicit = (explicitLessons || []).filter(l => {
    if (l.deleted) return false;
    if (l.groupId && l.groupId !== 'quick_group' && !activeGroupIds.has(l.groupId)) return false;

    // One-off/manual lessons are explicit teacher intent: never hide
    // them for alternating-week parity (Judy Fri 10:00 one-off).
    if (!l.isAutoGenerated) return true;
    // Filter out unstarted scheduled lessons that don't match the active group's alternating recurrence
    if (l.groupId && l.status === 'scheduled') {
      const grp = groupsById.get(l.groupId);
      const effectiveRecurrence = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
        ? grp.scheduleRecurrence
        : (l.scheduleRecurrence || 'weekly');
      if (effectiveRecurrence !== 'weekly') {
        const hasEngagement = Boolean(
          l.report?.attendanceStatus ||
          l.report?.teacherNotes ||
          (l.amountPaid && l.amountPaid > 0) ||
          (l.studentPayments && Object.keys(l.studentPayments).length > 0)
        );
        const lDateIso = normalizeDateToISO(l.date) || l.date;
        const onStandingSlot = Boolean(grp && getGroupScheduleSlots(grp).some(
          (sl) => getDayNumber(sl.day) === parseLocalDate(lDateIso).getDay()
            && normalizeTime(sl.time) === normalizeTime(l.time)));
        if (!hasEngagement && !onStandingSlot && !isDateMatchingGroupRecurrence(effectiveRecurrence, lDateIso)) {
          return false; // Wrong alternating week (standing-slot lessons always show)
        }
      }
    }

    return true;
  });
  const explicitKeys = new Set<string>();
  const deletedKeys = new Set<string>();
  const cancelledKeys = new Set<string>();

  // S7-1: deleted/cancelled slot suppression must also see the FULL
  // storage basis — deleted rows are evicted from the RAM `lessons`
  // window, so without this a deleted projected slot resurrects.
  const suppressionSource = Array.isArray(numberingBasisLessons) && numberingBasisLessons.length > 0
    ? [...(explicitLessons || []), ...numberingBasisLessons]
    : (explicitLessons || []);
  suppressionSource.forEach(l => {
    if (l.groupId && l.date && l.time) {
      const normDate = normalizeDateToISO(l.date) || l.date.trim();
      const normTime = normalizeTime(l.time) || l.time.trim();
      const key = `${l.groupId}_${normDate}_${normTime}`;
      // Device bug 2026-12-18 belt-and-braces (cross-fix P2-1: the
      // ONE shared predicate, same as the generators): a deleted/
      // cancelled AUTO row with no teacher data whose deletion
      // PREDATES the group's last SCHEDULE change is stale residue of
      // an earlier move away — projecting the current slot must not
      // be suppressed by it, so app calendar / portal / reminders
      // heal even before a live row materializes. A deliberate
      // deletion, or one followed only by a non-schedule group edit,
      // still suppresses.
      const grpForTombstone = groupsById.get(l.groupId);
      const isStaleTombstone = isReplaceableStaleAutoLesson(
        l, groupScheduleChangedAt(grpForTombstone));
      if (isStaleTombstone) {
        // fall through: no suppression, no explicit key
      } else if (l.deleted) {
        deletedKeys.add(key);
      } else if (l.status === 'cancelled') {
        cancelledKeys.add(key);
        explicitKeys.add(key);
      } else {
        const grp = groupsById.get(l.groupId);
        const effectiveRecurrence = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
          ? grp.scheduleRecurrence
          : (l.scheduleRecurrence || 'weekly');
        const hasEngagement = Boolean(
          l.report?.attendanceStatus ||
          l.report?.teacherNotes ||
          (l.amountPaid && l.amountPaid > 0) ||
          (l.studentPayments && Object.keys(l.studentPayments).length > 0)
        );
        if (
          effectiveRecurrence === 'weekly' ||
          l.status !== 'scheduled' ||
          hasEngagement ||
          isDateMatchingGroupRecurrence(effectiveRecurrence, normDate)
        ) {
          explicitKeys.add(key);
        }
      }
    }
  });
  // Map non-deleted explicit lessons by group and normalized date to prevent projecting duplicate sessions
  // when a group has already completed or cancelled its scheduled session(s) on a given date.
  const explicitGroupDateMap = new Map<string, Lesson[]>();
  explicit.forEach(l => {
    if (l.groupId && l.date) {
      const normDate = normalizeDateToISO(l.date) || l.date.trim();
      const gDateKey = `${l.groupId}_${normDate}`;
      if (!explicitGroupDateMap.has(gDateKey)) explicitGroupDateMap.set(gDateKey, []);
      explicitGroupDateMap.get(gDateKey)!.push(l);
    }
  });

  const projected: Lesson[] = [];

  const normalizedEndDateStr = normalizeDateToISO(endDateStr) || endDateStr;
  const startD = parseLocalDate(startDateStr);
  startD.setHours(12, 0, 0, 0);
  const endD = parseLocalDate(normalizedEndDateStr);
  endD.setHours(12, 0, 0, 0);

  activeGroups.forEach(group => {
    const slots = getGroupScheduleSlots(group);
    if (slots.length === 0) return;

    const cursor = new Date(startD);
    cursor.setHours(12, 0, 0, 0);
    while (!isNaN(cursor.getTime()) && !isNaN(endD.getTime()) && formatLocalDate(cursor) <= normalizedEndDateStr) {
      const dayNum = cursor.getDay();
      const dateStr = formatLocalDate(cursor);

      // Check alternating week recurrence (Week A vs Week B)
      if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, cursor)) {
        cursor.setDate(cursor.getDate() + 1);
        continue;
      }

      const matchingSlots = slots.filter(s => getDayNumber(s.day) === dayNum);
      const existingForGroupOnDate = explicitGroupDateMap.get(`${group.id}_${dateStr}`) || [];
      // Army09 #2: only explicit lessons ON a standing slot count toward
      // suppressing projection. A completed/cancelled makeup at another
      // time the same day must not hide the standing lesson. A moved
      // standing lesson still counts: its auto id embeds the original
      // slot time (l_auto_<group>_<date>_<HHMM>).
      const slotTimes = new Set(matchingSlots.map(s => normalizeTime(s.time || group.scheduleTime || '17:00')));
      const onSlotLessons = existingForGroupOnDate.filter(l => {
        if (slotTimes.has(normalizeTime(l.time))) return true;
        const autoPrefix = `l_auto_${group.id}_${dateStr}_`;
        if (typeof l.id === 'string' && l.id.startsWith(autoPrefix)) {
          const hhmm = l.id.slice(autoPrefix.length);
          const movedFrom = /^\d{3,4}$/.test(hhmm)
            ? normalizeTime(`${hhmm.slice(0, -2)}:${hhmm.slice(-2)}`)
            : '';
          return slotTimes.has(movedFrom);
        }
        return false;
      });
      const hasCompletedOnDate = onSlotLessons.some(
        l => l.status === 'completed' || l.status === 'cancelled' || (l.report && l.report.attendanceStatus)
      );

      // If group already held / completed / cancelled its session on this date, do not project redundant unstarted sessions on the same date!
      if (matchingSlots.length > 0 && hasCompletedOnDate && onSlotLessons.length >= matchingSlots.length) {
        cursor.setDate(cursor.getDate() + 1);
        continue;
      }

      for (const slot of matchingSlots) {
        const sessionTime = slot.time || group.scheduleTime || '17:00';
        const normSessionTime = normalizeTime(sessionTime) || sessionTime.trim();
        const key = `${group.id}_${dateStr}_${normSessionTime}`;

        if (!explicitKeys.has(key) && !deletedKeys.has(key) && !cancelledKeys.has(key)) {
          const isPerLesson = group.paymentCycle === 'per_lesson' || group.paymentModel === 'per_session';
          const perSessionPrice = isPerLesson && group.pricePerSession
            ? group.pricePerSession
            // Review 2026-12-15 P3-39: default bundle is 4 everywhere
            // else — dividing by 8 halved the projected price.
            : Math.round((group.monthlyPackagePrice || 0) / (group.sessionCount || 4));

          const projectedWeekday = cursor.getDay();
          const resolvedSessionLink = Array.isArray(groupWeeklySessions)
            ? resolveActiveMeetingLinkForLesson({
                group,
                groupId: group.id,
                groupWeeklySessions,
                targetDay: projectedWeekday,
                targetTime: sessionTime
              })
            : '';

          projected.push({
            id: `l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`,
            groupId: group.id,
            groupName: group.name,
            title: `${group.name} Lektion`,
            date: dateStr,
            time: sessionTime,
            durationMinutes: group.lessonDurationMinutes || 60,
            type: group.type,
            grade: group.grade,
            sessionNumber: 1,
            totalSessionsInPackage: group.sessionCount || 4,
            status: 'scheduled',
            paymentStatus: group.type === 'offline' ? undefined : 'pending',
            amountDue: perSessionPrice,
            amountPaid: 0,
            meetingLink:
              group.type === 'online'
                ? Array.isArray(groupWeeklySessions)
                  ? resolvedSessionLink || undefined
                  : getGroupMeetingLink(group) || (isMeetGroup(group) ? undefined : defaultZoomLink)
                : undefined,
            locationAddress: group.type === 'offline' ? (group.address || 'Cairo Center') : undefined,
            scheduleRecurrence: group.scheduleRecurrence || 'weekly',
            biweeklyWeek: getAlternatingWeek(cursor)
          } as Lesson);
        }
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  });

  // Device bug 2026-12-18: duplicate-id rows (a cancelled/deleted twin
  // plus the live regenerated lesson, same deterministic l_auto id) must
  // resolve to the LIVE row regardless of order — first-wins kept the
  // cancelled twin and today's moved lesson vanished from home/calendar.
  const liveRank = (l: Lesson) => (l.deleted ? 0 : l.status === 'cancelled' ? 1 : 2);
  const bestById = new Map<string, Lesson>();
  for (const l of explicit) {
    const prev = bestById.get(l.id);
    if (!prev || liveRank(l) > liveRank(prev)
      || (liveRank(l) === liveRank(prev) && Number(l.updatedAt || 0) > Number(prev.updatedAt || 0))) {
      bestById.set(l.id, l);
    }
  }
  const combined = [...bestById.values(), ...projected];
  const projectedIdSet = new Set(projected.map(p => p.id));
  const seenIds = new Set<string>();
  const uniqueLessons: Lesson[] = [];
  for (const l of combined) {
    if (!seenIds.has(l.id)) {
      seenIds.add(l.id);
      const grp = groupsById.get(l.groupId || '');
      const rec = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
        ? grp.scheduleRecurrence
        : (l.scheduleRecurrence || 'weekly');
      let effectiveMeetingLink = l.meetingLink;
      if (
        (l.type === 'online' || grp?.type === 'online') &&
        l.status !== 'completed' &&
        l.status !== 'cancelled' &&
        l.groupId
      ) {
        if (Array.isArray(groupWeeklySessions)) {
          const canonicalLink = resolveActiveMeetingLinkForLesson({
            group: grp,
            groupId: l.groupId,
            lesson: l,
            groupWeeklySessions
          });
          effectiveMeetingLink = canonicalLink || undefined;
        } else {
          const groupZoomUrl = getGroupMeetingLink(grp);
          const lessonMeetingUrl = (l.meetingLink || '').trim();
          effectiveMeetingLink = groupZoomUrl || lessonMeetingUrl || (isMeetGroup(grp) ? undefined : defaultZoomLink) || undefined;
        }
      }
      const nextLesson: Lesson = {
        ...l,
        scheduleRecurrence: rec,
        biweeklyWeek: l.biweeklyWeek || (l.date ? getAlternatingWeek(l.date) : undefined)
      };
      if (effectiveMeetingLink) {
        nextLesson.meetingLink = effectiveMeetingLink;
      } else if (
        Array.isArray(groupWeeklySessions) &&
        (l.type === 'online' || grp?.type === 'online') &&
        l.status !== 'completed' &&
        l.status !== 'cancelled'
      ) {
        delete nextLesson.meetingLink;
      }
      uniqueLessons.push(nextLesson);
    }
  }

  // Assign accurate sequential session numbers to newly projected lessons using the authoritative full basis
  if (projectedIdSet.size > 0) {
    // Stale old-time autos (awaiting the sweep) must not skew the
    // projected numbering basis either (2026-12-25, same root as
    // the generators' 1,3,1 numbering after a time move).
    const basisRaw = excludeSweepableStaleAutoLessons(
      Array.isArray(numberingBasisLessons) && numberingBasisLessons.length > 0
        ? numberingBasisLessons
        : explicit,
      activeGroups,
      formatLocalDate()
    );
    const basisById = new Map<string, Lesson>();
    for (const l of basisRaw) {
      if (l && l.id && !l.deleted && l.status !== 'cancelled') {
        basisById.set(l.id, l);
      }
    }
    for (const l of uniqueLessons) {
      if (l && l.id && !l.deleted && l.status !== 'cancelled' && !basisById.has(l.id)) {
        basisById.set(l.id, l);
      }
    }
    const allActiveBasis = Array.from(basisById.values());

    const normalizeTimeLocal = (t?: string): string => {
      if (!t) return '00:00';
      const parts = t.trim().split(':');
      if (parts.length === 2 && /^\d{1,2}$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1])) {
        return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
      }
      return t.trim();
    };
    const cmpChrono = (a: Partial<Lesson>, b: Partial<Lesson>) => {
      const kA = `${(a.date || '').trim()}T${normalizeTimeLocal(a.time)}`;
      const kB = `${(b.date || '').trim()}T${normalizeTimeLocal(b.time)}`;
      if (kA !== kB) return kA.localeCompare(kB);
      return String(a.id || '').localeCompare(String(b.id || ''));
    };

    const computedSessionById = new Map<string, { num: number; total: number }>();
    activeGroups.forEach(grp => {
      const isPerLesson = Boolean(
        grp.paymentCycle === 'per_lesson' ||
        grp.paymentModel === 'per_session' ||
        (grp.sessionCount !== undefined && grp.sessionCount <= 1)
      );
      const total = isPerLesson ? 1 : (grp.sessionCount && grp.sessionCount > 1 ? grp.sessionCount : 4);
      const grpNameLower = (grp.name || '').trim().toLowerCase();
      const grpLessons = allActiveBasis
        .filter(l => l.groupId === grp.id || (!l.groupId && grpNameLower && (l.groupName || '').trim().toLowerCase() === grpNameLower))
        .sort(cmpChrono);
      if (grpLessons.length === 0) return;

      const hasValidAnchor = Boolean(
        !isPerLesson &&
        grp.cycleAnchorSessionNumber &&
        grp.cycleAnchorSessionNumber >= 1 &&
        (grp.cycleAnchorLessonId || grp.cycleAnchorDate)
      );
      let anchorIndex = -1;
      const anchorSessionNum = hasValidAnchor
        ? Math.min(total, Math.max(1, Math.floor(grp.cycleAnchorSessionNumber!)))
        : 1;
      if (hasValidAnchor) {
        if (grp.cycleAnchorLessonId) {
          anchorIndex = grpLessons.findIndex(l => l.id === grp.cycleAnchorLessonId);
        }
        if (anchorIndex === -1 && grp.cycleAnchorDate) {
          const probe = { id: grp.cycleAnchorLessonId || '', date: grp.cycleAnchorDate, time: grp.cycleAnchorTime || '00:00' };
          const firstAtOrAfter = grpLessons.findIndex(l => cmpChrono(l, probe) >= 0);
          anchorIndex = firstAtOrAfter === -1 ? grpLessons.length : firstAtOrAfter;
        }
      }
      const startNum = Math.min(total, Math.max(1, grp.startingSessionNumber || 1));

      // Review 2026-12-15 P3-39: continue from the previous lesson's
      // STORED number. Index-based numbering duplicated a number
      // after a gap (deleted lesson keeps its number, so stored
      // 1,2,4 + projected must be 1, not index-based 4).
      // Deleted (non-cancelled) group lessons still occupy their
      // stored number — they are the gap that makes anchor+index
      // duplicate. Cancelled lessons free theirs, so they don't count.
      const deletedGrpLessons = basisRaw.filter(l => l && l.deleted && l.status !== 'cancelled'
        && (l.groupId === grp.id || (!l.groupId && grpNameLower && (l.groupName || '').trim().toLowerCase() === grpNameLower)));
      const anchorLesson = anchorIndex >= 0 && anchorIndex < grpLessons.length ? grpLessons[anchorIndex] : null;
      let prevStoredNum = 0;
      grpLessons.forEach((l, idx) => {
        const stored = typeof l.sessionNumber === 'number' && Number.isFinite(l.sessionNumber)
          ? Math.floor(l.sessionNumber) : 0;
        if (!projectedIdSet.has(l.id)) {
          if (stored >= 1) prevStoredNum = (((stored - 1) % total) + total) % total + 1;
          return;
        }
        // Review22 P2: prev-stored continuation wins whenever a
        // stored predecessor exists AND the anchor+index formula
        // would be wrong — i.e. no anchor, or a deleted lesson
        // (which keeps its number) sits between the anchor and this
        // projection, so counting ACTIVE lessons only duplicated
        // the last active lesson's number. With a valid anchor and
        // NO deleted gap, the anchor still wins over a stale stored
        // number (teacher correction, lessonCycleNumbering TEST T);
        // anchor/index is the fallback with no stored predecessor.
        const anchorNum = anchorIndex !== -1
          ? ((((anchorSessionNum - 1 + (idx - anchorIndex)) % total) + total) % total) + 1
          : null;
        const deletedGapAfterAnchor = anchorLesson !== null && deletedGrpLessons.some(d =>
          cmpChrono(d, anchorLesson) > 0 && cmpChrono(d, l) < 0);
        const usePrevStored = prevStoredNum >= 1
          && (anchorNum === null || deletedGapAfterAnchor);
        const num = isPerLesson
          ? 1
          : usePrevStored
            ? (prevStoredNum % total) + 1
            : anchorNum !== null
              ? anchorNum
              : (((startNum - 1 + idx) % total) + 1);
        prevStoredNum = num;
        computedSessionById.set(l.id, { num, total });
      });
    });

    for (let i = 0; i < uniqueLessons.length; i++) {
      const calc = computedSessionById.get(uniqueLessons[i].id);
      if (calc) {
        uniqueLessons[i] = {
          ...uniqueLessons[i],
          sessionNumber: calc.num,
          totalSessionsInPackage: calc.total
        };
      }
    }
  }

  return uniqueLessons;
}

