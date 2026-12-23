import { Group, Student } from '../types';
import { getDayNumber, getGroupScheduleSlots, isDateMatchingGroupRecurrence } from './scheduleUtils';
import { isValidTimeString, parseTime, parseHumanNumber } from './timeUtils';
import { isGoneEntityRow } from './lessonUtils'; // R34 one gone reading
import { studentBelongsToGroup } from './studentGroups';
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim() : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');

export interface GroupScheduleMatchResult {
  group: Group | null;
  reason: string;
  isExactTime: boolean;
}

const DAY_NAME_MAP: Record<string, string[]> = {
  // Review23 round15: mirror scheduleUtils DAY_NAME_TO_NUM aliases
  // (الاحد/الاثنين/الاربعاء/الجمعه, Tues/Thurs) — those stored days
  // never matched their weekday here.
  sunday: ['sunday', 'أحد', 'الأحد', 'الاحد', 'sun', 'so', 'sonntag'],
  monday: ['monday', 'إثنين', 'الإثنين', 'الاثنين', 'الاتنين', 'الأتنين', 'mon', 'mo', 'montag'],
  tuesday: ['tuesday', 'ثلاثاء', 'الثلاثاء', 'tue', 'tues', 'di', 'dienstag'],
  wednesday: ['wednesday', 'أربعاء', 'الأربعاء', 'الاربعاء', 'wed', 'mi', 'mittwoch'],
  thursday: ['thursday', 'خميس', 'الخميس', 'thu', 'thur', 'thurs', 'do', 'donnerstag'],
  friday: ['friday', 'جمعة', 'الجمعة', 'الجمعه', 'fri', 'fr', 'freitag'],
  saturday: ['saturday', 'سبت', 'السبت', 'sat', 'sa', 'samstag']
};

/**
 * R15-16: match a stored day value against a weekday by whole token, never
 * substring — the Saturday alias 'sa' used to match inside
 * Tuesday/Wednesday/Thursday (and 'do'/'di' style aliases are equally
 * unsafe), so the Saturday filter and current-lesson pick chose wrong
 * groups. Stored values are full names ('Tuesday', 'الثلاثاء',
 * 'Dienstag'), German shorts ('Sa'), or comma/space-joined lists.
 */
export function dayValueMatchesDayKey(dayValue: string | undefined, dayKey: string): boolean {
  if (!dayValue) return false;
  const aliases = DAY_NAME_MAP[dayKey] || [];
  if (aliases.length === 0) return false;
  const tokens = String(dayValue)
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  return tokens.some((token) => aliases.includes(token));
}

export function getDayKeyFromDate(date: Date = new Date()): string {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  // Review23 round6: an invalid Date returned undefined into
  // day-key comparisons; fall back to today.
  const safe = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
  return days[safe.getDay()];
}

function timeToMinutes(timeStr?: string): number {
  if (!timeStr) return -1;
  // R17-12: 12-hour / Arabic-numeral group times ("5:00 PM", "٥:٠٠ م")
  // must read as 17:00 — the raw split parse read them as 05:00 / NaN,
  // so the current-group detection missed the evening group entirely.
  // Review23 round3: corrupt digit times ("25:00"/"17:99") clamped to
  // 23:00/17:59 — the group read as "current" late at night and
  // passed the evening filter.
  if (!isValidTimeString(timeStr)) return -1;
  return parseTime(timeStr);
}

// Review21: ONE slot source — getGroupScheduleSlots precedence
// (schedules > scheduleDays+scheduleDayTimes), the same slots the
// generator/projector use. The old OR-of-every-field check kept a
// group "current"/filterable on a day removed from `schedules` when
// a stale scheduleDays/scheduleDayTimes copy still named it.
// scheduleDayTimes-only legacy groups (no canonical slots) keep the
// old fallback.
function canonicalSlots(group: Group): Array<{ day: string; time: string }> {
  // Review21 integrator + CROSS A: getGroupScheduleSlots invents a
  // 17:00 default for day-only groups — that phantom evening slot
  // made a no-time group pass the "evening" filter / current pick.
  // Keep its day normalization + precedence, but a slot time only
  // exists when the group actually stores one (slot, dayTimes, or
  // scheduleTime). A scheduleDayTimes-only legacy group (no
  // scheduleDays) must still yield its slots.
  // Team09: clean corrupt entries the same way getGroupScheduleSlots
  // does, or index mapping shifts a surviving slot onto a dead
  // entry's time (and non-array schedules crashed here).
  // R2-B: mirror getGroupScheduleSlots' known-weekday cleaning, or
  // the index mapping shifts again on an unknown-day entry.
  const usableSlot = (s: any) => Boolean(s && typeof s === 'object'
    && (typeof s.day === 'string' || typeof s.day === 'number')
    && getDayNumber(s.day as any) >= 0);
  const rawSchedules = (Array.isArray(group.schedules) && group.schedules.some(usableSlot))
    ? group.schedules.filter(usableSlot)
    : (Array.isArray((group as any).scheduleSlots) && (group as any).scheduleSlots.some(usableSlot))
      ? (group as any).scheduleSlots.filter(usableSlot)
      : null;
  if (rawSchedules) {
    const slots = getGroupScheduleSlots({ ...group, schedules: rawSchedules } as any);
    return slots.map((slot, idx) => ({
      day: slot.day,
      time: String(rawSchedules[idx]?.time || group.scheduleTime || ''),
    }));
  }
  const dayTimes = (group.scheduleDayTimes && typeof group.scheduleDayTimes === 'object')
    ? group.scheduleDayTimes : {};
  const cleanDays = (Array.isArray(group.scheduleDays) ? group.scheduleDays : [])
    .filter((d: any) => (typeof d === 'string' || typeof d === 'number')
      && getDayNumber(d as any) >= 0);
  if (cleanDays.length > 0) {
    const slots = getGroupScheduleSlots({ ...group, schedules: undefined, scheduleDays: cleanDays } as any);
    return slots.map((slot, idx) => ({
      day: slot.day,
      time: String(dayTimes[slot.day as keyof typeof dayTimes]
        || dayTimes[cleanDays[idx] as keyof typeof dayTimes]
        || group.scheduleTime || ''),
    }));
  }
  return Object.entries(dayTimes)
    .filter(([, time]) => Boolean(time))
    .map(([day, time]) => ({ day, time: String(time) }));
}

function groupHasDay(group: Group, dayKey: string): boolean {
  if (!group || isGoneEntityRow(group)) return false; // R34 gone variants, deleted:'false' live
  return canonicalSlots(group).some((s) => dayValueMatchesDayKey(s.day, dayKey));
}

/** S8-137: ALL of the group's slots that day, not just the first. */
function getGroupDayTimesMinutes(group: Group, dayKey: string): number[] {
  const times: number[] = [];
  for (const s of canonicalSlots(group)) {
    if (!dayValueMatchesDayKey(s.day, dayKey)) continue;
    const mins = timeToMinutes(s.time);
    if (mins >= 0) times.push(mins);
  }
  if (times.length === 0 && canonicalSlots(group).length === 0 && group.scheduleTime) {
    const mins = timeToMinutes(group.scheduleTime);
    if (mins >= 0) times.push(mins);
  }
  return times;
}

export function detectCurrentScheduledGroup(
  groups: Group[] = [],
  nowDate: Date = new Date()
): GroupScheduleMatchResult {
  // S8-137: deleted groups and off-week (biweekly) groups are not
  // "current" — only archived was filtered before.
  const activeGroups = (groups || []).filter(
    (g) => g && !isGoneEntityRow(g) && isDateMatchingGroupRecurrence(g.scheduleRecurrence, nowDate) // R34
  );
  if (activeGroups.length === 0) {
    return { group: null, reason: 'no_groups', isExactTime: false };
  }

  const currentDayKey = getDayKeyFromDate(nowDate);
  const currentMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

  // 1. Find exact current time match (within -20 mins to +75 mins)
  const todayGroups = activeGroups.filter((g) => groupHasDay(g, currentDayKey));

  for (const group of todayGroups) {
    // S8-137: check every slot that day (a second same-day slot counts).
    for (const timeMins of getGroupDayTimesMinutes(group, currentDayKey)) {
      // If current time is between timeMins - 20 and timeMins + 75
      const startWindow = timeMins - 20;
      // Review23 round3: a corrupt duration ("x"/negative/huge) made
      // the window NaN (never current) or days long (always current).
      const durRaw = parseHumanNumber(group.lessonDurationMinutes); // R34 Arabic/boolean duration
      const duration = Number.isFinite(durRaw) && durRaw > 0 ? Math.min(720, durRaw) : 60;
      const endWindow = timeMins + duration + 15;

      if (currentMinutes >= startWindow && currentMinutes <= endWindow) {
        return {
          group,
          reason: `الجروب النشط حالياً بحسب الجدول (${group.name})`,
          isExactTime: true
        };
      }
    }
  }

  // No group is scheduled at the current time: report the slot as free
  // instead of guessing. The old fallbacks (closest group today / first
  // group today / first active group) wrongly presented a group that is
  // not on now as the "current" group — e.g. Kinda and Judy at 08:38 on a
  // Thursday when their lesson is at another time. Both callers already
  // handle group === null by showing "no class scheduled right now" and
  // selecting nothing.
  return {
    group: null,
    reason: 'no_current_group',
    isExactTime: false
  };
}

/** Every slot time the group has on any day (minutes since midnight). */
function getAllGroupTimesMinutes(group: Group): number[] {
  const times: number[] = [];
  for (const s of canonicalSlots(group)) {
    const mins = timeToMinutes(s.time);
    if (mins >= 0) times.push(mins);
  }
  if (times.length === 0 && canonicalSlots(group).length === 0) {
    const mins = timeToMinutes(group.scheduleTime);
    if (mins >= 0) times.push(mins);
  }
  return times;
}

export function filterGroupsByDayAndTime(
  groups: Group[] = [],
  filterDayRaw: string = 'all',
  filterTimeRaw: string = 'all'
): Group[] {
  // Review23 round13: variant filter keys ("Monday" / "Mo" /
  // "الإثنين" / "Evening") matched no group at all — only the exact
  // lowercase English day key worked.
  const dayNum = getDayNumber(String(filterDayRaw || ''));
  const filterDay = String(filterDayRaw || '').trim().toLowerCase() === 'all' || dayNum < 0
    ? (String(filterDayRaw || '').trim().toLowerCase() === 'all' ? 'all' : String(filterDayRaw || ''))
    : ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][dayNum];
  const filterTime = String(filterTimeRaw || 'all').trim().toLowerCase() || 'all';
  return (groups || []).filter((g) => {
    if (!g || isGoneEntityRow(g)) return false; // R34 gone variants

    // Day filter
    if (filterDay !== 'all') {
      if (!groupHasDay(g, filterDay)) return false;
    }

    // Time filter ('morning': before 12, 'afternoon': 12-17, 'evening': 17+)
    // Review19 #33: (a) a group with NO slot in the chosen range must
    // not pass — the old code skipped the check when no time matched
    // today, so "evening" listed morning groups from other days;
    // (b) EVERY slot counts, not just the first — a group whose
    // second slot that day is in the evening belongs in "evening".
    // With no day chosen, slots on any day count.
    if (filterTime !== 'all') {
      const candidateMinutes = filterDay !== 'all'
        ? getGroupDayTimesMinutes(g, filterDay)
        : getAllGroupTimesMinutes(g);
      const inRange = candidateMinutes.some((mins) => {
        const hours = mins / 60;
        // Review21: a 07:30 lesson (Abdullah/Yemna Fridays) fell in NO bucket.
        if (filterTime === 'morning') return hours < 12;
        if (filterTime === 'afternoon') return hours >= 12 && hours < 17;
        if (filterTime === 'evening') return hours >= 17;
        return true;
      });
      if (!inRange) return false;
    }

    return true;
  });
}

export function getStudentsForGroup(students: Student[] = [], groupId?: string): Student[] {
  if (!groupId) return [];
  // Review23 round6: null rows crashed; duplicate rows listed twice.
  const seen = new Set<string>();
  return (students || []).filter((s) => {
    // Team2 2026-12-22: extra-group membership is real — a student
    // whose second group this is belongs on its roster (Lernstudio
    // board/game counts missed them; only primary was read).
    if (!s || !studentBelongsToGroup(s, groupId) || isGoneEntityRow(s)) return false; // R34 padded/gone
    const sid = trimId34(s.id);
    if (sid) {
      if (seen.has(sid)) return false; // R34 padded dup listed twice
      seen.add(sid);
    }
    return true;
  });
}
