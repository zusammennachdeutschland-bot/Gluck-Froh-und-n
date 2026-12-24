import { lookupAr34RecordedToken } from '../shared/recordedTokenSynonyms';
import { Group, GroupScheduleSlot, GroupWeeklySession, Lesson, ScheduleRecurrence, Student } from '../types';
import { parseLocalDate, formatLocalDate, normalizeDateToISO, parseHumanNumber } from './timeUtils';
import { resolveActiveMeetingLinkForLesson } from '../services/zoomSessionStandardizer';
import { getGroupMeetingLink, isMeetGroup } from './groupPlatformUtils';

const normalizeTime = (t?: string): string => {
  if (!t || typeof t !== 'string') return '';
  // Discovery 2026-12-21: mirror lessonUtils.normalizeTime — Arabic-Indic /
  // Eastern digits and صباح/مساء period words ("٥:٠٠ م") used to pass through
  // raw here, so slot keys, projected ids and upcoming-slot times disagreed
  // with every lessonUtils-normalized key for the same slot.
  const clean = t.trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/：/g, ':')
    .replace(/\s*(صباحاً|صباحا|صباح)\s*$/i, ' am')
    .replace(/\s*(مساءً|مساءا|مساء)\s*$/i, ' pm')
    .toUpperCase();
  // Review23 round3: hour-only forms ("5 PM" / "17") mirror
  // lessonUtils.normalizeTime instead of passing through raw.
  const match = clean.match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(A\.?M\.?|P\.?M\.?|ص|م)?$/i);
  if (!match) return ''; // Review23 round4: junk time mirror — see lessonUtils.normalizeTime
  let hours = parseInt(match[1], 10);
  const mins = parseInt(match[2] || '0', 10);
  const ampm = match[3];
  // Team09: mirror lessonUtils.normalizeTime rejection — "13:00 PM"
  // read as 13:00 and "25:00" as a slot here while every lessonUtils
  // key called them invalid, so projector/generator disagreed.
  if (mins > 59) return '';
  const period = (ampm || '').replace(/\./g, '');
  // "0:30 AM" is 00:30; "0:30 PM" is not a time (lessonUtils mirror).
  if (ampm ? (hours > 12 || (hours < 1 && period !== 'AM' && period !== 'ص')) : hours > 23) return '';
  if (period === 'PM' || period === 'م') {
    if (hours < 12) hours += 12;
  } else if (period === 'AM' || period === 'ص') {
    if (hours === 12) hours = 0;
  }
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
};

// Review23 round2: a corrupt slot time ("abc", "17:99", "25:00") is not
// midnight and not a lesson — every schedule surface below must skip it
// instead of inventing a 00:00 conflict / announcing it as the next slot /
// projecting a lesson at an impossible time (round1 fixed checkOverlap).
// Review23 round18: capitalised/padded stored tokens (import/sync)
// must read as their canonical value on the phantom/projection/
// upcoming surfaces below.
// R34: Arabic recorded tokens are the same state in the projector/
// phantom/teacher-data core too (مجدولة phantom escaped hiding,
// مدفوع prepaid looked like prunable bloat).
// Bundle team C: AR34 subset now lives in shared/recordedTokenSynonyms
// (lookupAr34RecordedToken); only this consumer's delta stays here.
const AR34_DELTA: Record<string, string> = { "مجدول": "scheduled", "مكتمل": "completed", "قيد_التنفيذ": "in_progress", "مدفوع": "paid", "معفي": "exempted", "معفى": "exempted", "جزئي": "partial", "مؤرشف": "archived", "محذوف": "deleted", "أونلاين": "online", "حضوري": "offline", "بالحصة": "per_lesson", "نشط": "active", "غير_مدفوع": "not_paid", "ملغي": "cancelled", "تمت": "completed", "نعم": "yes", "لا": "no", "ايوه": "yes", "أيوه": "yes" };
const normTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupAr34RecordedToken(t, AR34_DELTA) || t;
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
// Review23 round21: archived flag spellings ('true'/1/yes, isArchived)
// are archived exactly like boolean true (backupEngine canonical).
const boolishFlag = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase())); // R34
const isArchivedRec = (x: any): boolean =>
  !!x && (normToken(x.status) === 'archived' || boolishFlag(x.archived) || boolishFlag(x.isArchived));
// R31: ONE gone-record predicate mirroring lessonUtils.isGoneLessonRow
// (cannot import it — lessonUtils imports this file). Raw .deleted
// reads here hid live deleted:'false' lessons/groups from the
// projector and let isDeleted/deletedAt tombstones project/heal.
const goneStamp = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase())); // R34 'لا' stamp is no stamp
const isGoneRec = (x: any): boolean => !!x && (
  boolishFlag(x.deleted) || boolishFlag(x.isDeleted) || isArchivedRec(x)
  || ['deleted', 'محذوف', 'مؤرشف'].includes(normToken(x.status))
  || goneStamp(x.deletedAt) || goneStamp(x.archivedAt));
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const stampNum = (v: unknown): number => {
  let n = NaN;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && v.trim()) {
    const parsed = parseHumanNumber(v);
    n = Number.isFinite(parsed) && /^[\d\s.,+\-٠-٩۰-۹]+$/.test(v.trim()) ? parsed : Date.parse(v);
  } else if (v && typeof v === 'object') {
    const sec = (v as any).seconds ?? (v as any)._seconds;
    if (typeof sec === 'number' || typeof sec === 'string') n = parseHumanNumber(sec);
  }
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ms = n >= 1e9 && n < 1e11 ? n * 1000 : n;
  return ms > Date.now() + 86400000 ? 0 : ms; // R34 future-stamp poison
};
const moneyNum = (v: unknown): number => {
  const n = parseHumanNumber(v); // R31 grouped/Arabic/boolean money
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const countNum = (v: unknown): number => {
  if (typeof v !== 'number' && typeof v !== 'string') return 0;
  const n = Math.floor(parseHumanNumber(v)); // R31 Arabic counts
  return Number.isFinite(n) && n >= 1 ? n : 0;
};

const validSlotTimeMins = (t?: string): number | null => {
  const norm = normalizeTime(t || '');
  const m = norm.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Review23 round14: a capitalised/padded stored recurrence
// ("Biweekly_A") matched EVERY week, labelled blank, and never
// followed a group flip. One normaliser for every recurrence read;
// unknown values stay unknown (''), never silently weekly here.
export const normalizeScheduleRecurrence = (
  recurrence: unknown
): ScheduleRecurrence | '' => {
  const r = typeof recurrence === 'string' ? recurrence.trim().toLowerCase() : '';
  return r === 'weekly' || r === 'biweekly_a' || r === 'biweekly_b' ? r : '';
};

export const DAY_NAME_TO_NUM: Record<string, number> = {
  'so': 0, 'sonntag': 0, 'sun': 0, 'sunday': 0, 'الأحد': 0, 'الاحد': 0, '0': 0,
  'mo': 1, 'montag': 1, 'mon': 1, 'monday': 1, 'الإثنين': 1, 'الاثنين': 1, 'الاتنين': 1, 'الأتنين': 1, '1': 1,
  'di': 2, 'dienstag': 2, 'tue': 2, 'tues': 2, 'tuesday': 2, 'الثلاثاء': 2, '2': 2,
  'mi': 3, 'mittwoch': 3, 'wed': 3, 'wednesday': 3, 'الأربعاء': 3, 'الاربعاء': 3, '3': 3,
  'do': 4, 'donnerstag': 4, 'thu': 4, 'thur': 4, 'thurs': 4, 'thursday': 4, 'الخميس': 4, '4': 4,
  'fr': 5, 'freitag': 5, 'fri': 5, 'friday': 5, 'الجمعة': 5, 'الجمعه': 5, '5': 5,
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
  const rec = normalizeScheduleRecurrence(recurrence);
  if (!rec || rec === 'weekly') return true;
  return isDateMatchingGroupRecurrence(rec, dateInput);
}

export function isDateMatchingGroupRecurrence(
  recurrence: ScheduleRecurrence | undefined,
  dateInput: Date | string
): boolean {
  const rec = normalizeScheduleRecurrence(recurrence);
  if (!rec || rec === 'weekly') return true;
  // Team09: an unparseable date is in NEITHER alternating week —
  // NaN parity read as 'B', so biweekly_b matched garbage dates.
  const parsed = typeof dateInput === 'string' ? parseLocalDate(dateInput) : dateInput;
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  const currentWeek = getAlternatingWeek(parsed);
  if (rec === 'biweekly_a') return currentWeek === 'A';
  if (rec === 'biweekly_b') return currentWeek === 'B';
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
  const rec = normalizeScheduleRecurrence(recurrence);
  if (rec !== 'biweekly_a' && rec !== 'biweekly_b') return toWeekday - fromWeekday;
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
  const rec = normalizeScheduleRecurrence(studentRecurrence);
  if (!rec || rec === 'weekly') return true;
  const parsed = typeof dateInput === 'string' ? parseLocalDate(dateInput) : dateInput;
  if (!parsed || Number.isNaN(parsed.getTime())) return false;
  const currentWeek = getAlternatingWeek(parsed);
  if (rec === 'biweekly_a') return currentWeek === 'A';
  if (rec === 'biweekly_b') return currentWeek === 'B';
  return true;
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
  const student = normalizeScheduleRecurrence(studentRecurrence) || 'weekly';
  const oldGroup = normalizeScheduleRecurrence(oldGroupRecurrence) || 'weekly';
  const newGroup = normalizeScheduleRecurrence(newGroupRecurrence) || 'weekly';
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
  const student = normalizeScheduleRecurrence(studentRecurrence) || 'weekly';
  const group = normalizeScheduleRecurrence(groupRecurrence) || 'weekly';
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
  const groupsByIdForTombstone = new Map((groups || []).map(g => [g?.id, g]));
  const explicitSlotKeys = new Set<string>();
  for (const l of options?.explicitLessons || []) {
    if (!l || !l.groupId || !l.date || !l.time) continue;
    const lDate = normalizeDateToISO(l.date) || l.date;
    if (lDate !== isoDate) continue;
    // Discovery 2026-12-21: a stale deleted/cancelled AUTO tombstone whose
    // deletion PREDATES the group's last schedule change does not suppress
    // the projector (getProjectedLessonsForRange) — it must not suppress
    // this overlap probe either, or a new lesson double-books the standing
    // slot the calendar shows. Deliberate deletions still suppress.
    if (isReplaceableStaleAutoLesson(l, groupScheduleChangedAt(groupsByIdForTombstone.get(l.groupId)))) continue;
    explicitSlotKeys.add(`${l.groupId}_${normalizeTime(l.time) || l.time}`);
  }
  const projected: Lesson[] = [];
  const seenGroupIds = new Set<string>();
  for (const group of groups || []) {
    if (!group || isGoneRec(group)) continue; // R31
    // Review23 round3: duplicate group rows projected the same slot
    // twice into the overlap probe (missingStandingLessons dedupes).
    if (group.id) {
      if (seenGroupIds.has(String(group.id))) continue;
      seenGroupIds.add(String(group.id));
    }
    if (options?.excludeGroupId && group.id === options.excludeGroupId) continue;
    if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, date)) continue;
    const seenSlotTimes = new Set<string>();
    for (const slot of getGroupScheduleSlots(group)) {
      if (getDayNumber(slot.day) !== weekday) continue;
      const time = normalizeTime(slot.time || group.scheduleTime || '17:00') || slot.time || group.scheduleTime || '17:00';
      if (validSlotTimeMins(time) === null) continue;
      // Duplicate standing slots (same day+time listed twice) project once.
      if (seenSlotTimes.has(time)) continue;
      seenSlotTimes.add(time);
      if (explicitSlotKeys.has(`${group.id}_${time}`)) continue;
      projected.push({
        id: `l_projected_${group.id}_${isoDate}_${time.replace(':', '')}`,
        groupId: group.id,
        groupName: group.name,
        title: `${group.name} Lektion`,
        date: isoDate,
        time,
        durationMinutes: countNum(group.lessonDurationMinutes) > 0
          ? Math.min(720, countNum(group.lessonDurationMinutes)) : 60, // R31
        type: (normToken(group.type) || group.type) as Lesson['type'],
        grade: group.grade,
        sessionNumber: 1,
        totalSessionsInPackage: countNum(group.sessionCount) > 0
          ? countNum(group.sessionCount) : 4, // R31 Arabic/boolean count
        status: 'scheduled',
        scheduleRecurrence: normalizeScheduleRecurrence(group.scheduleRecurrence) || 'weekly',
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
  const rec = normalizeScheduleRecurrence(recurrence);
  // Sandbox 2026-12-22: an ABSENT recurrence is not a weekly one.
  // Defaulting undefined -> 'Weekly' labelled every single/quick
  // lesson (which carries no recurrence) as weekly. Only an
  // explicit 'weekly' earns the label; unknown/absent stays blank.
  if (!rec) return '';
  if (rec === 'weekly') {
    return lang === 'ar' ? 'أسبوعي' : lang === 'de' ? 'Wöchentlich' : 'Weekly';
  }
  if (rec === 'biweekly_a') {
    return lang === 'ar' ? 'أسبوع وأسبوع (أ)' : lang === 'de' ? 'Alle 2 Wochen (A)' : 'Bi-weekly (A)';
  }
  if (rec === 'biweekly_b') {
    return lang === 'ar' ? 'أسبوع وأسبوع (ب)' : lang === 'de' ? 'Alle 2 Wochen (B)' : 'Bi-weekly (B)';
  }
  return '';
}

/**
 * Sandbox 2026-12-22: recurrence label for ONE lesson row.
 *
 * Only a standing-schedule occurrence (auto-generated/projected,
 * `isAutoGenerated`) is weekly/biweekly — its group's schedule
 * repeats. A manually added single lesson and a quick lesson are
 * one-offs: addLesson/dataSanitizer stamp them with the group's
 * recurrence (or 'weekly'), so reading that stamp (or defaulting
 * to 'weekly' when absent) labelled one-offs as weekly. They get
 * no recurrence label. A standing occurrence with no explicit
 * recurrence is genuinely weekly (the group's scheduleDays repeat
 * every week unless the group is biweekly).
 */
export function getLessonRecurrenceLabel(
  lesson: Partial<Lesson> | null | undefined,
  group?: Partial<Group> | null,
  lang: 'ar' | 'en' | 'de' = 'ar'
): string {
  if (!lesson) return '';
  const isQuick = (lesson as any).isQuickLesson === true
    || (lesson as any).isQuickLesson === 1
    || (typeof (lesson as any).isQuickLesson === 'string'
      && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(String((lesson as any).isQuickLesson).trim().toLowerCase()))
    || String(lesson.groupId || '').trim() === 'quick_group';
  if (isQuick) return '';
  const isStanding = (lesson as any).isAutoGenerated === true
    || (lesson as any).isAutoGenerated === 1
    || (typeof (lesson as any).isAutoGenerated === 'string'
      && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(String((lesson as any).isAutoGenerated).trim().toLowerCase()))
    || String(lesson.id || '').startsWith('l_auto_')
    || String(lesson.id || '').startsWith('l_projected_');
  if (!isStanding) return '';
  const rec = normalizeScheduleRecurrence(lesson.scheduleRecurrence)
    || normalizeScheduleRecurrence(group?.scheduleRecurrence)
    || 'weekly';
  return getRecurrenceLabel(rec, lang);
}

/**
 * Returns current week alternating cycle ('A' or 'B') for today
 */
export function getCurrentAlternatingWeek(): 'A' | 'B' {
  return getAlternatingWeek(new Date());
}

export function getDayNumber(dayName: string): number {
  // Team09: corrupt sync/import rows carry numeric/null days — never throw.
  if (dayName === null || dayName === undefined || dayName === '') return -1;
  // Review23 round3: dotted abbreviations ("Mon." / "Di.") and the
  // Arabic "يوم الاثنين" form read as unknown days, so the group's
  // slot silently never projected.
  const normalized = String(dayName).trim().toLowerCase()
    .replace(/\.+$/, '')
    .replace(/^يوم\s+/, '');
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
  return String(dayName ?? '').trim();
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

  // Team09: corrupt schedule shapes (string/object schedules, null or
  // day-less entries, numeric days from sync/import) crashed EVERY
  // calendar/home/generator surface via this one function. Only real
  // arrays with a usable day survive; a numeric day 0-6 still maps.
  // R2-B 2026-12-21: an UNKNOWN day ('Funday', numeric 7/2.5/-1)
  // survived as a slot — it blocked the scheduleDays fallback, never
  // projected, and displayed raw ('Funday @ 25:00'). Only a day that
  // resolves to a weekday is usable.
  const usableSlot = (s: any) => Boolean(s && typeof s === 'object'
    && (typeof s.day === 'string' || typeof s.day === 'number')
    && getDayNumber(s.day as any) >= 0);
  const rawSchedules = (Array.isArray(group.schedules) && group.schedules.some(usableSlot))
    ? group.schedules.filter(usableSlot)
    : (Array.isArray((group as any).scheduleSlots) && (group as any).scheduleSlots.some(usableSlot))
      ? ((group as any).scheduleSlots as GroupScheduleSlot[]).filter(usableSlot)
      : null;

  // Review23 round14: the same slot listed twice in two time formats
  // ("17:00" / "5:00 PM", "Mo" / "Monday") returned two slots.
  const seenSlotKeys = new Set<string>();
  const pushSlot = (day: string, time: string) => {
    const key = `${day}_${normalizeTime(time) || time}`;
    if (seenSlotKeys.has(key)) return;
    seenSlotKeys.add(key);
    slots.push({ day, time });
  };

  if (rawSchedules && rawSchedules.length > 0) {
    rawSchedules.forEach((s) => {
      const shortKey = normalizeDayToShortKey(s.day as any);
      // R2-B: a corrupt slot time ('abc'/'25:00') overrode a valid
      // group scheduleTime, so the slot never projected although the
      // group carries a real time. Fall back to the default when it
      // is itself valid; both corrupt stays corrupt (skipped later).
      const rawTime = (typeof s.time === 'string' && s.time) || defaultTime;
      // Only an EXPLICITLY stored valid scheduleTime rescues a
      // corrupt slot time — the invented '17:00' default must not
      // materialize a lesson the group never scheduled.
      const explicitTime = group.scheduleTime && validSlotTimeMins(group.scheduleTime) !== null
        ? group.scheduleTime : null;
      pushSlot(shortKey, validSlotTimeMins(rawTime) !== null ? rawTime : (explicitTime || rawTime));
    });
    return slots;
  }

  const days = (Array.isArray(group.scheduleDays) ? group.scheduleDays : [])
    .filter((d: any) => (typeof d === 'string' || typeof d === 'number')
      && getDayNumber(d as any) >= 0);
  const dayTimes = (group.scheduleDayTimes && typeof group.scheduleDayTimes === 'object')
    ? group.scheduleDayTimes : {};
  // Review23 round14: dayTimes keyed by a full/variant day name
  // ("Monday") was missed when scheduleDays carried the short key
  // ("Mo") — the slot silently fell back to the group time.
  const dayTimeByShortKey = new Map<string, string>();
  for (const [k, v] of Object.entries(dayTimes)) {
    const short = normalizeDayToShortKey(k);
    if (getDayNumber(short) >= 0 && typeof v === 'string' && v && !dayTimeByShortKey.has(short)) {
      dayTimeByShortKey.set(short, v);
    }
  }

  days.forEach((day) => {
    const shortKey = normalizeDayToShortKey(day as any);
    const rawTime = dayTimes[shortKey] || dayTimes[day as any] || dayTimeByShortKey.get(shortKey) || defaultTime;
    const explicitTime = group.scheduleTime && validSlotTimeMins(group.scheduleTime) !== null
      ? group.scheduleTime : null;
    const time = validSlotTimeMins(rawTime) !== null ? rawTime : (explicitTime || rawTime);
    pushSlot(shortKey, time);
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
  if (!group || isGoneRec(group)) return []; // R31
  const recurrenceMeets = (a?: string, b?: string) => {
    const ra = a || 'weekly';
    const rb = b || 'weekly';
    return ra === 'weekly' || rb === 'weekly' || ra === rb;
  };
  // Team09: minute-of-week interval overlap, so a 23:30 lesson
  // spilling past midnight collides with the next day's 00:15 slot
  // (same-weekday-only comparison missed it and both series were
  // created). An occupant shifted by a whole week sits in the
  // opposite alternating week, so its parity flips for the meet test
  // (Sun 23:30 week A spills into Mon week B).
  const flipRecurrence = (r?: string) =>
    r === 'biweekly_a' ? 'biweekly_b' : r === 'biweekly_b' ? 'biweekly_a' : r;
  const slotsOverlap = (
    candWeekday: number, candStart: number, candDur: number, candRec: string | undefined,
    occWeekday: number, occStart: number, occDur: number, occRec?: string
  ) => {
    // Monday-start coordinates: parity flips at the Monday boundary
    // (getAlternatingWeek), so Sunday is the END of its week.
    const mondayOffset = (weekday: number) => (weekday + 6) % 7;
    const candAbs = mondayOffset(candWeekday) * 1440 + candStart;
    const occAbs = mondayOffset(occWeekday) * 1440 + occStart;
    for (const shift of [0, -10080, 10080]) {
      const occRecShifted = shift === 0 ? occRec : flipRecurrence(occRec);
      if (!recurrenceMeets(candRec, occRecShifted)) continue;
      const o = occAbs + shift;
      if (candAbs < o + occDur && o < candAbs + candDur) return true;
    }
    return false;
  };
  const toMins = (t?: string) => validSlotTimeMins(t);
  const durationOf = (g: Partial<Group>) => {
    const d = Number(g.lessonDurationMinutes || (g as any).duration || 60);
    // Team09: cap a corrupt duration — 100000 minutes conflicted every slot.
    return Math.min(720, Math.max(15, Number.isFinite(d) ? d : 60));
  };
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
    if (start === null) continue;
    // Pass11 core #5: the group's OWN two overlapping standing
    // slots were never deferred — Zoom/Calendar series were
    // created for both while lesson generation (same-group
    // probes) materializes only the first. Defer the later-listed
    // slot, occupant = the own earlier slot. Exact duplicate
    // slots are exempt: they are one slot (reconcile dedupes
    // them), and deferring by weekday+time key would defer both.
    const ownHit = ownSlots.slice(0, slotIdx).find((s, earlierIdx) => {
      if (deferredSlotIdx.has(earlierIdx)) return false;
      const oWeekday = getDayNumber(s.day);
      if (oWeekday < 0) return false;
      const oStart = toMins(s.time);
      if (oStart === null || (oWeekday === weekday && oStart === start)) return false;
      return slotsOverlap(weekday, start, durationOf(group), group.scheduleRecurrence,
        oWeekday, oStart, durationOf(group), group.scheduleRecurrence);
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
      if (isGoneRec(other)) continue; // R31
      const hit = getGroupScheduleSlots(other).find((s) => {
        const oWeekday = getDayNumber(s.day);
        if (oWeekday < 0) return false;
        const oStart = toMins(s.time);
        return oStart !== null && slotsOverlap(weekday, start, durationOf(group),
          group.scheduleRecurrence, oWeekday, oStart, durationOf(other), other.scheduleRecurrence);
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
  // Review23 round3: duplicate standing slots displayed twice, and
  // the same time in two stored forms ("5:00 PM" vs "17:00") read
  // as two different times. Dedupe on normalized day+time.
  const seenSlotKeys = new Set<string>();
  const slots = getGroupScheduleSlots(group)
    .map(s => ({ ...s, time: normalizeTime(s.time) || s.time }))
    // R2-B: a corrupt time displayed raw ('Monday @ abc'); a slot
    // with no real time is not a schedule to announce.
    .filter(s => validSlotTimeMins(s.time) !== null)
    .filter(s => {
      const key = `${getDayNumber(s.day)}_${s.time}`;
      if (seenSlotKeys.has(key)) return false;
      seenSlotKeys.add(key);
      return true;
    });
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
  // Archived/deleted group does not exist — never announce its next slot
  // (portal fallback / reminder fallback read this).
  if (!group || isGoneRec(group)) return null; // R31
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
      const slotMins = validSlotTimeMins(norm);
      if (slotMins === null) continue;
      if (offset === 0 && slotMins <= nowMinutes) continue;
      const dateStr = formatLocalDate(d);
      const sortKey = `${dateStr}T${norm}`;
      if (!best || sortKey < best.sortKey) {
        best = { day: slot.day, time: norm, dayDisplay: NUM_TO_ARABIC_DAY[slotDayNum], date: dateStr, sortKey };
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
  // Review23 round3: an unparseable date / NaN month shift returned
  // "NaN-NaN-NaN" into stored due dates.
  if (Number.isNaN(d.getTime()) || !Number.isFinite(months)) return '';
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
        time: (validSlotTimeMins(lesson.time) !== null ? normalizeTime(lesson.time) : undefined) || (group ? getUpcomingGroupSchedule(group, now)?.time : undefined) || '17:00',
        dayDisplay: NUM_TO_ARABIC_DAY[dayNum],
        date: normalizeDateToISO(lesson.date) || lesson.date,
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
  todayStr: string,
  now?: Date
): Lesson | null {
  // Discovery 2026-12-21: raw string compare let a past DD.MM.YYYY lesson
  // ("31.12.2019" >= "2026-12-21" lexicographically) pose as the next lesson.
  const todayIso = normalizeDateToISO(todayStr) || todayStr;
  // Review23 round7: date-only "today or later" picked today's lesson
  // hours after its slot ended (still 'scheduled' because it was
  // never completed) as the NEXT lesson — the reminder announced a
  // past time today instead of the following lesson. When the caller
  // passes now, a today lesson whose slot (start + duration) has
  // ended is past; one still inside its slot stays pickable, and a
  // corrupt time cannot prove the slot ended, so it stays.
  const nowMins = now && Number.isFinite(now.getTime())
    ? now.getHours() * 60 + now.getMinutes() : null;
  const candidates = (lessons || [])
    .filter(l => l && !isGoneRec(l) && trimId(l.groupId) === trimId(groupId) // R31
      && (normToken(l.status) === 'scheduled' || normToken(l.status) === 'in_progress')
      // Review23 round3: an unparseable date ("junk" >= ISO today
      // lexicographically) posed as upcoming; a corrupt time
      // normalized to '' and sorted before every real lesson that
      // day, so the reminder announced the phantom slot.
      && l.date && normalizeDateToISO(l.date) && normalizeDateToISO(l.date) >= todayIso
      && !(nowMins !== null && normalizeDateToISO(l.date) === todayIso
        && validSlotTimeMins(l.time) !== null
        && nowMins >= validSlotTimeMins(l.time)!
          + (Number.isFinite(Number(l.durationMinutes)) && Number(l.durationMinutes) > 0
            ? Math.min(720, Number(l.durationMinutes)) : 60)))
    .sort((a, b) => {
      const keyOf = (l: Lesson) => {
        const t = normalizeTime(l.time);
        const valid = /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
        return `${normalizeDateToISO(l.date)}T${valid ? t : '99:99'}`;
      };
      return keyOf(a).localeCompare(keyOf(b));
    });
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
  // Review23 round2: raw compare against a DD.MM.YYYY end date was true
  // for ~73 years (3811 tombstones); normalize both ends, refuse
  // invalid/reversed ranges, and cap the walk at 10 years.
  const fromIso = normalizeDateToISO(fromDateStr);
  const toIso = normalizeDateToISO(toDateStr);
  if (!fromIso || !toIso || fromIso > toIso) return [];
  const tombstones: Lesson[] = [];
  const cursor = parseLocalDate(fromIso);
  cursor.setHours(12, 0, 0, 0);
  let guardDays = 0;
  while (!Number.isNaN(cursor.getTime()) && formatLocalDate(cursor) <= toIso && guardDays++ <= 3660) {
    const dateStr = formatLocalDate(cursor);
    if (isDateMatchingGroupRecurrence(group.scheduleRecurrence, cursor)) {
      const seenTombstoneIds = new Set(tombstones.map(t => t.id));
      for (const slot of slots) {
        if (getDayNumber(slot.day) !== cursor.getDay()) continue;
        const sessionTime = normalizeTime(slot.time || group.scheduleTime || '17:00') || slot.time || group.scheduleTime || '17:00';
        if (validSlotTimeMins(sessionTime) === null) continue;
        // Duplicate standing slots tombstone once (same deterministic id).
        if (seenTombstoneIds.has(`l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`)) continue;
        seenTombstoneIds.add(`l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`);
        tombstones.push({
          id: `l_auto_${group.id}_${dateStr}_${sessionTime.replace(':', '')}`,
          groupId: group.id,
          groupName: group.name || '',
          title: `${group.name || ''} Lektion`,
          date: dateStr,
          time: sessionTime,
          durationMinutes: countNum(group.lessonDurationMinutes) > 0 ? countNum(group.lessonDurationMinutes) : 60,
          type: group.type || 'online',
          grade: group.grade,
          sessionNumber: 1,
          totalSessionsInPackage: countNum(group.sessionCount) > 0 ? countNum(group.sessionCount) : 4,
          status: 'scheduled',
          paymentStatus: 'pending',
          amountDue: 0,
          amountPaid: 0,
          scheduleRecurrence: normalizeScheduleRecurrence(group.scheduleRecurrence) || 'weekly',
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
    const status = normToken(entry.status ?? entry.paymentStatus); // R34 Arabic
    if (status && status !== 'pending' && status !== 'not_paid' && status !== 'due') return false;
    if (moneyNum(entry.amount) > 0 || moneyNum(entry.amountPaid) > 0) return false; // R34 Arabic/boolean
    return Object.keys(entry).every((k) =>
      k === 'status' || k === 'paymentStatus' || k === 'amount' || k === 'amountPaid' || k === 'amountDue');
  };
  const hasNonDefaultStudentPayments = (v: any): boolean =>
    Boolean(v && typeof v === 'object'
      && Object.values(v).some((entry) => !isDefaultStudentPaymentEntry(entry)));
  const report = lesson.report;
  if (report && typeof report === 'object') {
    if (normToken(report.paymentStatus) === 'paid' || normToken(report.paymentStatus) === 'exempted' || normToken(report.paymentStatus) === 'partial') return true;
    if (report.homeworkStatus && report.homeworkStatus !== 'assigned') return true;
    // Round12: string-recorded paid/score is teacher data too (the
    // studentPayments entries above already read via Number);
    // typeof guards let the sweep delete a paid/scored lesson.
    const recordedPositive = (v: any) => moneyNum(v) > 0; // R34 Arabic money
    if (recordedPositive(report.amountPaid)) return true;
    if (recordedPositive(report.participationScore)) return true;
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
  if (normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.paymentStatus) === 'exempted' || normToken(lesson.paymentStatus) === 'partial') return true;
  if (moneyNum(lesson.amountPaid) > 0) return true; // R34 Arabic/boolean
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
  if (!lesson || isGoneRec(lesson) || normToken(lesson.status) !== 'scheduled') return false; // R31
  const unstarted =
    (!lesson.report ||
      (!lesson.report.attendanceStatus &&
        !lesson.report.teacherNotes &&
        !lesson.report.homeworkTitle &&
        lesson.report.quizScore === undefined)) &&
    (!lesson.studentPayments || Object.keys(lesson.studentPayments).length === 0) &&
    moneyNum(lesson.amountPaid) === 0; // R31
  if (!unstarted) return false;
  if (students && trimId(lesson.studentId)) {
    const st = students.find((s) => s && trimId(s.id) === trimId(lesson.studentId));
    if (st && isGoneRec(st)) { // R31
      if (!trimId(lesson.groupId) || trimId(lesson.groupId) === 'quick_group') return true;
      // CROSS165-X1: archiveStudent clears the student's groupId but
      // the lesson keeps studentId+groupId — a 1:1 lesson inside its
      // own group escaped the quick_group test on every surface. It
      // is a phantom when no OTHER active student remains in the
      // group; a group lesson with active classmates stays real.
      const hasActiveClassmate = students.some(
        (s) => s && trimId(s.id) !== trimId(lesson.studentId) && trimId(s.groupId) === trimId(lesson.groupId) && !isGoneRec(s), // R31
      );
      if (!hasActiveClassmate) return true;
    }
  }
  if (groups && trimId(lesson.groupId) && trimId(lesson.groupId) !== 'quick_group') {
    const grp = groups.find((g) => g && trimId(g.id) === trimId(lesson.groupId));
    // Unknown group never hides a lesson (partial-list callers);
    // only a group known to be archived/deleted does.
    if (grp && isGoneRec(grp)) return true; // R31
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
  if (!lesson || !boolishFlag(lesson.isAutoGenerated)) return false; // R31 'false' auto
  if (!isGoneRec(lesson) && normToken(lesson.status) !== 'cancelled') return false; // R31
  if (lessonCarriesTeacherData(lesson)) return false;
  if (options?.explicitScheduleMove) return true;
  const deletedAtMs = stampNum(lesson.updatedAt); // R31 stamp shapes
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
  if (!lesson || isGoneRec(lesson) || !group || isGoneRec(group)) return false; // R31
  if (!trimId(lesson.groupId) || trimId(lesson.groupId) !== trimId(group.id)) return false;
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
  if (!lesson || isGoneRec(lesson) || !boolishFlag(lesson.isAutoGenerated)) return false; // R31
  if (normToken(lesson.status) !== 'scheduled' || !trimId(lesson.groupId)) return false;
  if (!group || isGoneRec(group)) return false; // R31
  const dateStr = normalizeDateToISO(lesson.date) || '';
  // Review23 round3: raw todayStr compare — a junk/variant today
  // could judge a future lesson sweepable. Unknown today: never sweep.
  const todayIso = normalizeDateToISO(todayStr) || '';
  if (!dateStr || !todayIso || dateStr < todayIso) return false;
  if (lessonCarriesTeacherData(lesson)) return false;
  // Pass11-restored: explicit restore / pull-refresh heal wins over
  // the stale non-slot sweep, same as a manual makeup.
  if (goneStamp((lesson as any).restoredAt)) return false; // R31
  if (countNum(lesson.totalSessionsInPackage) === 1) return false; // one-off single lesson: never swept R31
  const slots = getGroupScheduleSlots(group);
  if (slots.length === 0) return false;
  const dayNum = parseLocalDate(dateStr).getDay();
  const matchesSlot = slots.some(
    (s) => getDayNumber(s.day) === dayNum && normalizeTime(s.time) === normalizeTime(lesson.time)
  );
  if (matchesSlot) return false; // standing slot: parity never deletes it
  // Moved-lesson guard: deterministic id must embed THIS date/time.
  const autoPrefix = `l_auto_${trimId(lesson.groupId)}_${dateStr}_`;
  if (typeof lesson.id !== 'string' || !lesson.id.startsWith(autoPrefix)) return false;
  const hhmm = lesson.id.slice(autoPrefix.length);
  if (!/^\d{3,4}$/.test(hhmm)) return false;
  const idTime = normalizeTime(`${hhmm.slice(0, -2)}:${hhmm.slice(-2)}`);
  if (idTime !== normalizeTime(lesson.time)) return false;
  // Positive schedule-move evidence, after the row was written.
  const scheduleChangedAt = groupScheduleChangedAt(group);
  const lessonWrittenAt = stampNum(lesson.updatedAt) || stampNum(lesson.createdAt); // R31
  return Boolean(scheduleChangedAt && lessonWrittenAt && scheduleChangedAt > lessonWrittenAt);
}

/**
 * Projects recurring lessons indefinitely for active groups within any requested date range.
 * Merges with explicit stored lessons, giving full priority to explicit records (including past/completed,
 * custom edits, reschedule, attendance, notes, and deletions).
 */
function getProjectedLessonsForRangeRaw(
  startDateStr: string,
  endDateStr: string,
  groups: Group[],
  explicitLessons: Lesson[],
  defaultZoomLink?: string,
  groupWeeklySessions?: GroupWeeklySession[],
  numberingBasisLessons?: Lesson[]
): Lesson[] {
  const activeGroups = (groups || []).filter(g => g && !isGoneRec(g)); // R31
  const activeGroupIds = new Set(activeGroups.map(g => trimId(g.id)));
  const groupsById = new Map<string, Group>(activeGroups.map(g => [trimId(g.id), g]));

  // Perf 2026-12-22: callers pass the FULL lesson history for a 1-day /
  // 1-month window; explicit rows outside the requested range were
  // scanned, deduped and returned, and every caller then filtered them
  // back out. Keep only in-range explicit rows (unparseable dates keep
  // the old behaviour). Range bounds mirror the projection clamp below.
  const rangeStartIso = normalizeDateToISO(startDateStr) || '';
  let rangeEndIso = normalizeDateToISO(endDateStr) || '';
  if (rangeStartIso && rangeEndIso) {
    const startD0 = parseLocalDate(rangeStartIso);
    if (!Number.isNaN(startD0.getTime())) {
      const maxEnd0 = formatLocalDate(new Date(startD0.getFullYear(), startD0.getMonth(), startD0.getDate() + 366 * 5));
      if (rangeEndIso > maxEnd0) rangeEndIso = maxEnd0;
    }
  }
  const rangeUsable = Boolean(rangeStartIso && rangeEndIso && rangeStartIso <= rangeEndIso);
  const inRange = (date: unknown): boolean => {
    if (!rangeUsable) return true;
    const iso = normalizeDateToISO(String(date || ''));
    return !iso || (iso >= rangeStartIso && iso <= rangeEndIso);
  };

  const explicit = (explicitLessons || []).filter(l => {
    if (!l || !inRange(l.date) || isGoneRec(l)) return false; // R31
    if (trimId(l.groupId) && trimId(l.groupId) !== 'quick_group' && !activeGroupIds.has(trimId(l.groupId))) return false;

    // One-off/manual lessons are explicit teacher intent: never hide
    // them for alternating-week parity (Judy Fri 10:00 one-off).
    if (!l.isAutoGenerated) return true;
    // Filter out unstarted scheduled lessons that don't match the active group's alternating recurrence
    if (l.groupId && normToken(l.status) === 'scheduled') {
      const grp = groupsById.get(l.groupId);
      const effectiveRecurrence = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
        ? grp.scheduleRecurrence
        : (l.scheduleRecurrence || 'weekly');
      if (effectiveRecurrence !== 'weekly') {
        const hasEngagement = Boolean(
          l.report?.attendanceStatus ||
          l.report?.teacherNotes ||
          moneyNum(l.amountPaid) > 0 ||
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
  // Perf 2026-12-22: dedupe identical row objects (several callers pass
  // the same array as both explicit and basis) and skip out-of-range
  // rows — suppression keys are only ever queried for in-range slots.
  const suppressionSource = Array.isArray(numberingBasisLessons) && numberingBasisLessons.length > 0
    ? (numberingBasisLessons === explicitLessons
      ? (explicitLessons || [])
      : [...new Set([...(explicitLessons || []), ...numberingBasisLessons])])
    : (explicitLessons || []);
  suppressionSource.forEach(l => {
    if (l && trimId(l.groupId) && l.date && l.time && inRange(l.date)) {
      const normDate = normalizeDateToISO(l.date) || String(l.date).trim();
      const normTime = normalizeTime(l.time) || String(l.time).trim();
      const key = `${trimId(l.groupId)}_${normDate}_${normTime}`;
      // Device bug 2026-12-18 belt-and-braces (cross-fix P2-1: the
      // ONE shared predicate, same as the generators): a deleted/
      // cancelled AUTO row with no teacher data whose deletion
      // PREDATES the group's last SCHEDULE change is stale residue of
      // an earlier move away — projecting the current slot must not
      // be suppressed by it, so app calendar / portal / reminders
      // heal even before a live row materializes. A deliberate
      // deletion, or one followed only by a non-schedule group edit,
      // still suppresses.
      const grpForTombstone = groupsById.get(trimId(l.groupId));
      const isStaleTombstone = isReplaceableStaleAutoLesson(
        l, groupScheduleChangedAt(grpForTombstone));
      if (isStaleTombstone) {
        // fall through: no suppression, no explicit key
      } else if (isGoneRec(l)) { // R31
        deletedKeys.add(key);
      } else if (normToken(l.status) === 'cancelled') {
        cancelledKeys.add(key);
        explicitKeys.add(key);
      } else {
        const grp = groupsById.get(trimId(l.groupId));
        const effectiveRecurrence = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
          ? grp.scheduleRecurrence
          : (l.scheduleRecurrence || 'weekly');
        const hasEngagement = Boolean(
          l.report?.attendanceStatus ||
          l.report?.teacherNotes ||
          moneyNum(l.amountPaid) > 0 ||
          (l.studentPayments && Object.keys(l.studentPayments).length > 0)
        );
        if (
          effectiveRecurrence === 'weekly' ||
          normToken(l.status) !== 'scheduled' ||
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

  let normalizedEndDateStr = normalizeDateToISO(endDateStr) || endDateStr;
  const startD = parseLocalDate(startDateStr);
  // Team09: bound the projection walk (a corrupt/huge range froze the
  // calendar projecting a century of lessons). Callers ask for at
  // most a year; five years is generous headroom.
  if (!Number.isNaN(startD.getTime())) {
    const maxEnd = new Date(startD.getFullYear(), startD.getMonth(), startD.getDate() + 366 * 5);
    if (normalizedEndDateStr > formatLocalDate(maxEnd)) normalizedEndDateStr = formatLocalDate(maxEnd);
  }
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
        l => normToken(l.status) === 'completed' || normToken(l.status) === 'cancelled' || (l.report && l.report.attendanceStatus)
      );

      // If group already held / completed / cancelled its session on this date, do not project redundant unstarted sessions on the same date!
      if (matchingSlots.length > 0 && hasCompletedOnDate && onSlotLessons.length >= matchingSlots.length) {
        cursor.setDate(cursor.getDate() + 1);
        continue;
      }

      for (const slot of matchingSlots) {
        const sessionTime = normalizeTime(slot.time || group.scheduleTime || '17:00') || slot.time || group.scheduleTime || '17:00';
        if (validSlotTimeMins(sessionTime) === null) continue;
        const normSessionTime = sessionTime;
        const key = `${group.id}_${dateStr}_${normSessionTime}`;

        if (!explicitKeys.has(key) && !deletedKeys.has(key) && !cancelledKeys.has(key)) {
          const isPerLesson = normToken(group.paymentCycle) === 'per_lesson' || normToken(group.paymentModel) === 'per_session';
          const perSessionPrice = isPerLesson && moneyNum(group.pricePerSession) > 0
            ? moneyNum(group.pricePerSession)
            // Review 2026-12-15 P3-39: default bundle is 4 everywhere
            // else — dividing by 8 halved the projected price.
            // Round21: boolean price/sessionCount is no price / no
            // bundle — never a 1 EGP projected amountDue.
            : Math.round(moneyNum(group.monthlyPackagePrice) / (countNum(group.sessionCount) > 0 ? countNum(group.sessionCount) : 4));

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
            durationMinutes: countNum(group.lessonDurationMinutes) > 0 ? countNum(group.lessonDurationMinutes) : 60,
            type: (normToken(group.type) || group.type) as Lesson['type'],
            grade: group.grade,
            sessionNumber: 1,
            totalSessionsInPackage: countNum(group.sessionCount) > 0 ? countNum(group.sessionCount) : 4,
            status: 'scheduled',
            paymentStatus: normToken(group.type) === 'offline' ? undefined : 'pending',
            amountDue: perSessionPrice,
            amountPaid: 0,
            meetingLink:
              normToken(group.type) === 'online'
                ? Array.isArray(groupWeeklySessions)
                  ? resolvedSessionLink || undefined
                  : getGroupMeetingLink(group) || (isMeetGroup(group) ? undefined : defaultZoomLink)
                : undefined,
            locationAddress: normToken(group.type) === 'offline' ? (group.address || 'Cairo Center') : undefined,
            scheduleRecurrence: normalizeScheduleRecurrence(group.scheduleRecurrence) || 'weekly',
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
  const liveRank = (l: Lesson) => (isGoneRec(l) ? 0 : normToken(l.status) === 'cancelled' ? 1 : 2); // R31
  const bestById = new Map<string, Lesson>();
  explicit.forEach((l, idx) => {
    // Review23 round6: id-less rows all keyed `undefined` and
    // collapsed into one lesson across the whole range.
    const key = trimId(l.id) ? `id:${trimId(l.id)}` : `noid:${idx}`;
    const prev = bestById.get(key);
    if (!prev || liveRank(l) > liveRank(prev)
      || (liveRank(l) === liveRank(prev) && stampNum(l.updatedAt) > stampNum(prev.updatedAt))) { // R31
      bestById.set(key, l);
    }
  });
  const combined = [...bestById.values(), ...projected];
  const projectedIdSet = new Set(projected.map(p => p.id));
  const seenIds = new Set<string>();
  let uniqueLessons: Lesson[] = [];
  for (const l of combined) {
    if (!l.id || !seenIds.has(l.id)) {
      if (l.id) seenIds.add(l.id);
      const grp = groupsById.get(l.groupId || '');
      const rec = (grp?.scheduleRecurrence && grp.scheduleRecurrence !== 'weekly')
        ? grp.scheduleRecurrence
        : (l.scheduleRecurrence || 'weekly');
      let effectiveMeetingLink = l.meetingLink;
      if (
        (normToken(l.type) === 'online' || normToken(grp?.type) === 'online') &&
        normToken(l.status) !== 'completed' &&
        normToken(l.status) !== 'cancelled' &&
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
        // Discovery 2026-12-21: explicit rows keep their stored format
        // ("19.12.2026", "5:00 PM") — calendar day/week/month filters compare
        // against ISO dates, so the lesson vanished from its own day.
        // Normalize on the way out (stored record untouched).
        date: normalizeDateToISO(l.date) || l.date,
        time: normalizeTime(l.time) || l.time,
        scheduleRecurrence: rec,
        biweeklyWeek: l.biweeklyWeek || (l.date ? getAlternatingWeek(l.date) : undefined)
      };
      if (effectiveMeetingLink) {
        nextLesson.meetingLink = effectiveMeetingLink;
      } else if (
        Array.isArray(groupWeeklySessions) &&
        (normToken(l.type) === 'online' || normToken(grp?.type) === 'online') &&
        normToken(l.status) !== 'completed' &&
        normToken(l.status) !== 'cancelled'
      ) {
        delete nextLesson.meetingLink;
      }
      uniqueLessons.push(nextLesson);
    }
  }

  // Discovery A4 2026-12-21: same-slot explicit twins with DIFFERENT ids
  // (sync duplicates, or a lesson re-created at a cancelled slot) both
  // survived here, so Calendar day/week/month showed two cards for one
  // slot while Home (getLessonsForDate) and dashboard range collapsed
  // them to one. One group slot = one row, same winner rules as Home:
  // explicit live beats cancelled, a synthetic projection never
  // resurrects a cancelled slot, completed > in_progress >
  // pending_action > scheduled. Quick/group-less lessons key by id —
  // two quick lessons at the same time are two real lessons.
  {
    const statusRank = (l: Lesson) =>
      normToken(l.status) === 'completed' ? 50
        : normToken(l.status) === 'in_progress' ? 40
          : normToken(l.status) === 'pending_action' ? 30
            : normToken(l.status) === 'cancelled' ? 10 : 20;
    const richness = (l: Lesson) =>
      (l.report ? 2 : 0) + ((l.amountPaid || 0) > 0 ? 1 : 0)
      + (l.studentPayments && Object.keys(l.studentPayments).length > 0 ? 1 : 0);
    const slotWinner = (existing: Lesson, candidate: Lesson): Lesson => {
      if ((normToken(existing.status) === 'cancelled') !== (normToken(candidate.status) === 'cancelled')) {
        const live = normToken(existing.status) === 'cancelled' ? candidate : existing;
        const cancelled = live === candidate ? existing : candidate;
        return projectedIdSet.has(live.id) ? cancelled : live;
      }
      if (statusRank(candidate) !== statusRank(existing)) {
        return statusRank(candidate) > statusRank(existing) ? candidate : existing;
      }
      if (richness(candidate) !== richness(existing)) {
        return richness(candidate) > richness(existing) ? candidate : existing;
      }
      return Number(candidate.updatedAt || 0) > Number(existing.updatedAt || 0)
        ? candidate : existing;
    };
    const bySlot = new Map<string, Lesson>();
    const order: string[] = [];
    for (const l of uniqueLessons) {
      const key = l.groupId && l.groupId !== 'quick_group'
        ? `${l.groupId}_${normalizeDateToISO(l.date) || l.date}_${normalizeTime(l.time) || l.time || '00:00'}`
        : l.id
          ? `id:${l.id}`
          : `slot:${normalizeDateToISO(l.date) || l.date}_${normalizeTime(l.time) || l.time || '00:00'}_${l.studentId || l.studentName || ''}`;
      const existing = bySlot.get(key);
      if (!existing) {
        bySlot.set(key, l);
        order.push(key);
      } else {
        bySlot.set(key, slotWinner(existing, l));
      }
    }
    uniqueLessons = order.map((key) => bySlot.get(key)!);
  }

  // Assign accurate sequential session numbers to newly projected lessons using the authoritative full basis
  if (projectedIdSet.size > 0) {
    const basisRaw = Array.isArray(numberingBasisLessons) && numberingBasisLessons.length > 0
      ? numberingBasisLessons
      : explicit;
    const basisById = new Map<string, Lesson>();
    for (const l of basisRaw) {
      if (l && trimId(l.id) && !isGoneRec(l) && normToken(l.status) !== 'cancelled') { // R31
        basisById.set(trimId(l.id), l);
      }
    }
    for (const l of uniqueLessons) {
      if (l && trimId(l.id) && !isGoneRec(l) && normToken(l.status) !== 'cancelled' && !basisById.has(trimId(l.id))) {
        basisById.set(trimId(l.id), l);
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
      // Review23 round2: basis rows keep stored formats (DD.MM.YYYY /
      // 5:00 PM) — raw keys ordered projected numbering wrong.
      const kA = `${normalizeDateToISO(a.date || '') || (a.date || '').trim()}T${normalizeTime(a.time) || normalizeTimeLocal(a.time)}`;
      const kB = `${normalizeDateToISO(b.date || '') || (b.date || '').trim()}T${normalizeTime(b.time) || normalizeTimeLocal(b.time)}`;
      if (kA !== kB) return kA.localeCompare(kB);
      return String(a.id || '').localeCompare(String(b.id || ''));
    };

    const computedSessionById = new Map<string, { num: number; total: number }>();
    // Hang hunt 2026-12-22: numbering filtered the FULL basis per
    // group (and again for deleted rows) — 35 groups x full history
    // on every projection. Bucket once; bucket order = basis order,
    // so the per-group sort sees the identical input sequence.
    const basisByGroupId = new Map<string, Lesson[]>();
    const basisGrouplessByName = new Map<string, Lesson[]>();
    for (const l of allActiveBasis) {
      const gid = trimId(l.groupId);
      if (gid) {
        const a = basisByGroupId.get(gid); if (a) a.push(l); else basisByGroupId.set(gid, [l]);
      } else {
        const nm = String(l.groupName || '').trim().toLowerCase();
        if (nm) { const a = basisGrouplessByName.get(nm); if (a) a.push(l); else basisGrouplessByName.set(nm, [l]); }
      }
    }
    const deletedByGroupId = new Map<string, Lesson[]>();
    const deletedGrouplessByName = new Map<string, Lesson[]>();
    for (const l of basisRaw) {
      if (!l || !isGoneRec(l) || normToken(l.status) === 'cancelled') continue;
      const gid = trimId(l.groupId);
      if (gid) {
        const a = deletedByGroupId.get(gid); if (a) a.push(l); else deletedByGroupId.set(gid, [l]);
      } else {
        const nm = String(l.groupName || '').trim().toLowerCase();
        if (nm) { const a = deletedGrouplessByName.get(nm); if (a) a.push(l); else deletedGrouplessByName.set(nm, [l]); }
      }
    }
    // Merge two basis-ordered buckets back into basis order.
    const basisOrder = new Map<Lesson, number>();
    allActiveBasis.forEach((l, i) => { if (!basisOrder.has(l)) basisOrder.set(l, i); });
    const mergeBasisBuckets = (a: Lesson[] | undefined, b: Lesson[] | undefined): Lesson[] => {
      if (!a?.length) return b ? [...b] : [];
      if (!b?.length) return [...a];
      return [...a, ...b].sort((x, y) => (basisOrder.get(x) ?? 0) - (basisOrder.get(y) ?? 0));
    };
    activeGroups.forEach(grp => {
      const isPerLesson = Boolean(
        normToken(grp.paymentCycle).replace(/[\s-]+/g, '_') === 'per_lesson' ||
        normToken(grp.paymentModel).replace(/[\s-]+/g, '_') === 'per_session' ||
        countNum(grp.sessionCount) === 1
      ); // R31 variant cycle/count
      const total = isPerLesson ? 1 : (countNum(grp.sessionCount) > 1 ? countNum(grp.sessionCount) : 4);
      const grpNameLower = String(grp.name || '').trim().toLowerCase();
      const grpLessons = mergeBasisBuckets(
        basisByGroupId.get(trimId(grp.id)),
        grpNameLower ? basisGrouplessByName.get(grpNameLower) : undefined,
      ).sort(cmpChrono);
      if (grpLessons.length === 0) return;

      const hasValidAnchor = Boolean(
        !isPerLesson &&
        countNum(grp.cycleAnchorSessionNumber) >= 1 &&
        (grp.cycleAnchorLessonId || grp.cycleAnchorDate)
      ); // R31
      let anchorIndex = -1;
      const anchorSessionNum = hasValidAnchor
        ? Math.min(total, Math.max(1, countNum(grp.cycleAnchorSessionNumber)))
        : 1;
      if (hasValidAnchor) {
        if (grp.cycleAnchorLessonId) {
          anchorIndex = grpLessons.findIndex(l => trimId(l.id) === trimId(grp.cycleAnchorLessonId));
        }
        if (anchorIndex === -1 && grp.cycleAnchorDate) {
          const probe = { id: grp.cycleAnchorLessonId || '', date: grp.cycleAnchorDate, time: grp.cycleAnchorTime || '00:00' };
          const firstAtOrAfter = grpLessons.findIndex(l => cmpChrono(l, probe) >= 0);
          anchorIndex = firstAtOrAfter === -1 ? grpLessons.length : firstAtOrAfter;
        }
      }
      const startNum = Math.min(total, Math.max(1, countNum(grp.startingSessionNumber) || 1)); // R31

      // Review 2026-12-15 P3-39: continue from the previous lesson's
      // STORED number. Index-based numbering duplicated a number
      // after a gap (deleted lesson keeps its number, so stored
      // 1,2,4 + projected must be 1, not index-based 4).
      // Deleted (non-cancelled) group lessons still occupy their
      // stored number — they are the gap that makes anchor+index
      // duplicate. Cancelled lessons free theirs, so they don't count.
      const deletedGrpLessons = [
        ...(deletedByGroupId.get(trimId(grp.id)) || []),
        ...(grpNameLower ? (deletedGrouplessByName.get(grpNameLower) || []) : []),
      ];
      const anchorLesson = anchorIndex >= 0 && anchorIndex < grpLessons.length ? grpLessons[anchorIndex] : null;
      let prevStoredNum = 0;
      grpLessons.forEach((l, idx) => {
        const stored = countNum(l.sessionNumber); // R31 Arabic stored number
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


// Hang hunt 2026-12-22: home alone projects today/tomorrow/week/
// month + Boody 21d on every data change, each scanning the full
// lesson history. Share one result per input-array identity (same
// guard as calculateDuePaymentCycles: lengths in the key catch
// push/splice). A copy is returned so a caller pushing/sorting its
// result (aiMeetingExportService pushes) cannot pollute the cache.
type ProjectionCacheEntry = Map<string, Lesson[]>;
const projectionCache = new WeakMap<object, WeakMap<object, WeakMap<object, WeakMap<object, ProjectionCacheEntry>>>>();
const EMPTY_PROJECTION_INPUT: Lesson[] = [];
export function getProjectedLessonsForRange(
  startDateStr: string,
  endDateStr: string,
  groups: Group[],
  explicitLessons: Lesson[],
  defaultZoomLink?: string,
  groupWeeklySessions?: GroupWeeklySession[],
  numberingBasisLessons?: Lesson[]
): Lesson[] {
  if (!Array.isArray(groups) || !Array.isArray(explicitLessons)) {
    return getProjectedLessonsForRangeRaw(startDateStr, endDateStr, groups, explicitLessons, defaultZoomLink, groupWeeklySessions, numberingBasisLessons);
  }
  const sessionsKey = Array.isArray(groupWeeklySessions) ? groupWeeklySessions : EMPTY_PROJECTION_INPUT;
  const basisKey = Array.isArray(numberingBasisLessons) ? numberingBasisLessons : EMPTY_PROJECTION_INPUT;
  const key = [startDateStr, endDateStr, defaultZoomLink || '',
    groups.length, explicitLessons.length, sessionsKey.length, basisKey.length].join('\u0000');
  let byExplicit = projectionCache.get(groups);
  if (!byExplicit) { byExplicit = new WeakMap(); projectionCache.set(groups, byExplicit); }
  let bySessions = byExplicit.get(explicitLessons);
  if (!bySessions) { bySessions = new WeakMap(); byExplicit.set(explicitLessons, bySessions); }
  let byBasis = bySessions.get(sessionsKey);
  if (!byBasis) { byBasis = new WeakMap(); bySessions.set(sessionsKey, byBasis); }
  // Several ranges share the same inputs on home (today/tomorrow/
  // week/month/Boody-21d) — one entry per range, bounded.
  let byRange = byBasis.get(basisKey);
  if (!byRange) { byRange = new Map(); byBasis.set(basisKey, byRange); }
  const hit = byRange.get(key);
  if (hit) return [...hit];
  const result = getProjectedLessonsForRangeRaw(startDateStr, endDateStr, groups, explicitLessons, defaultZoomLink, groupWeeklySessions, numberingBasisLessons);
  if (byRange.size >= 32) byRange.clear();
  byRange.set(key, result);
  return [...result];
}
