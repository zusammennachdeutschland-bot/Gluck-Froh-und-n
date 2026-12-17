import { Group, Student } from '../types';
import { isDateMatchingGroupRecurrence } from './scheduleUtils';
import { parseTime } from './timeUtils';
import { normalizeDigits } from './phoneUtils';

export interface GroupScheduleMatchResult {
  group: Group | null;
  reason: string;
  isExactTime: boolean;
}

const DAY_NAME_MAP: Record<string, string[]> = {
  sunday: ['sunday', 'أحد', 'الأحد', 'sun', 'so', 'sonntag'],
  monday: ['monday', 'إثنين', 'الإثنين', 'mon', 'mo', 'montag'],
  tuesday: ['tuesday', 'ثلاثاء', 'الثلاثاء', 'tue', 'di', 'dienstag'],
  wednesday: ['wednesday', 'أربعاء', 'الأربعاء', 'wed', 'mi', 'mittwoch'],
  thursday: ['thursday', 'خميس', 'الخميس', 'thu', 'do', 'donnerstag'],
  friday: ['friday', 'جمعة', 'الجمعة', 'fri', 'fr', 'freitag'],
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
  return days[date.getDay()];
}

function timeToMinutes(timeStr?: string): number {
  if (!timeStr) return -1;
  // R17-12: 12-hour / Arabic-numeral group times ("5:00 PM", "٥:٠٠ م")
  // must read as 17:00 — the raw split parse read them as 05:00 / NaN,
  // so the current-group detection missed the evening group entirely.
  if (!/^\d/.test(normalizeDigits(timeStr.trim()))) return -1;
  return parseTime(timeStr);
}

function groupHasDay(group: Group, dayKey: string): boolean {
  if (!group || group.deleted || group.status === 'archived') return false;

  // 1. Check schedules array
  if (Array.isArray(group.schedules) && group.schedules.length > 0) {
    const hasMatch = group.schedules.some((s) => dayValueMatchesDayKey(s.day, dayKey));
    if (hasMatch) return true;
  }

  // 2. Check scheduleDays
  if (Array.isArray(group.scheduleDays) && group.scheduleDays.length > 0) {
    const hasMatch = group.scheduleDays.some((sd) => dayValueMatchesDayKey(sd, dayKey));
    if (hasMatch) return true;
  }

  // 3. Check scheduleDayTimes
  if (group.scheduleDayTimes && typeof group.scheduleDayTimes === 'object') {
    const keys = Object.keys(group.scheduleDayTimes);
    const hasMatch = keys.some((k) => dayValueMatchesDayKey(k, dayKey));
    if (hasMatch) return true;
  }

  return false;
}

/** S8-137: ALL of the group's slots that day, not just the first. */
function getGroupDayTimesMinutes(group: Group, dayKey: string): number[] {
  const times: number[] = [];
  if (group.schedules && group.schedules.length > 0) {
    for (const s of group.schedules) {
      if (s.time && dayValueMatchesDayKey(s.day, dayKey)) {
        const mins = timeToMinutes(s.time);
        if (mins >= 0) times.push(mins);
      }
    }
    if (times.length > 0) return times;
  }

  if (group.scheduleDayTimes) {
    for (const key of Object.keys(group.scheduleDayTimes)) {
      if (dayValueMatchesDayKey(key, dayKey) && group.scheduleDayTimes[key]) {
        const mins = timeToMinutes(group.scheduleDayTimes[key]);
        if (mins >= 0) times.push(mins);
      }
    }
    if (times.length > 0) return times;
  }

  if (group.scheduleTime) {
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
  const activeGroups = groups.filter(
    (g) => !g.deleted && g.status !== 'archived' && isDateMatchingGroupRecurrence(g.scheduleRecurrence, nowDate)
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
      const endWindow = timeMins + (group.lessonDurationMinutes || 60) + 15;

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
  if (group.schedules && group.schedules.length > 0) {
    for (const s of group.schedules) {
      const mins = timeToMinutes(s.time);
      if (mins >= 0) times.push(mins);
    }
    if (times.length > 0) return times;
  }
  if (group.scheduleDayTimes) {
    for (const key of Object.keys(group.scheduleDayTimes)) {
      const mins = timeToMinutes(group.scheduleDayTimes[key]);
      if (mins >= 0) times.push(mins);
    }
    if (times.length > 0) return times;
  }
  const mins = timeToMinutes(group.scheduleTime);
  if (mins >= 0) times.push(mins);
  return times;
}

export function filterGroupsByDayAndTime(
  groups: Group[] = [],
  filterDay: string = 'all',
  filterTime: string = 'all'
): Group[] {
  return groups.filter((g) => {
    if (g.deleted || g.status === 'archived') return false;

    // Day filter
    if (filterDay !== 'all') {
      if (!groupHasDay(g, filterDay)) return false;
    }

    // Time filter ('morning': 8-12, 'afternoon': 12-17, 'evening': 17+)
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
        if (filterTime === 'morning') return hours >= 8 && hours < 12;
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
  return students.filter(
    (s) => s.groupId === groupId && !s.deleted && s.status !== 'archived'
  );
}
