import { WeeklyWorkingHours, Lesson, Group, TeacherProfile } from '../types';
import { getSchoolSettings, calculatePeriodsTimings, parseTimeToMinutes } from './schoolUtils';
import { normalizeDigits } from './phoneUtils';

/**
 * Minutes since midnight for a stored time string. Review 2026-12-14
 * (#29): 12-hour forms must be honoured — "3:00 PM" / "٣:٠٠ م" is
 * 15:00, not 03:00, and "12:00 AM" / "١٢:٠٠ ص" is 00:00. The old
 * split(':') parse ignored the AM/PM (ص/م) suffix entirely, so every
 * afternoon lesson stored in 12-hour form sorted/compared as early
 * morning. 24-hour strings ("15:00") are unchanged.
 */
export const parseTime = (time: string): number => {
  if (!time) return 0;
  const normalized = normalizeDigits(String(time).trim());
  // Review 2026-12-16 (#16): the app itself writes the long Arabic forms
  // "مساءً" / "صباحاً" (LessonReminderModal, SmartDailySummaryWidget) —
  // the old suffix list only knew ص/م, so "3:00 مساءً" fell into the
  // split(':') fallback and parsed as 03:00. Long forms must precede
  // م/ص in the alternation or م would match first and strand "ساءً".
  const match = normalized.match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(مساءً|مساءا|مساء|صباحاً|صباحا|صباح|am|pm|a\.m\.|p\.m\.|ص\.?|م\.?)?$/i);
  if (!match) {
    const parts = normalized.split(':');
    const h = Math.min(23, Math.max(0, parseInt(parts[0], 10) || 0));
    const m = Math.min(59, Math.max(0, parseInt(parts[1], 10) || 0));
    return h * 60 + m;
  }
  let h = parseInt(match[1], 10) || 0;
  // #16: invalid minutes ("3:75") used to pass through as 4:15 worth of
  // minutes. Clamp like parseTimeForSort below — every caller compares,
  // sorts or formats, none can use a 75th minute.
  const m = Math.min(59, Math.max(0, parseInt(match[2] || '0', 10) || 0));
  const period = (match[3] || '').toLowerCase();
  if (period && h <= 12) {
    const isPm = period === 'pm' || period === 'p.m.' || period.startsWith('م');
    if (isPm && h < 12) h += 12;
    if (!isPm && h === 12) h = 0;
  }
  return Math.min(23, h) * 60 + m;
};

/** R20-data7: parse a human numeric string — Arabic-Indic digits,
 * thousands separators ('1,500' / '1.500' / '1 500'), currency words
 * ('1500 EGP' / '١٥٠٠ جنيه'), Arabic decimal mark. Returns NaN when
 * there is no number at all. Shared by backup sanitize + AI import. */
export function parseHumanNumber(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val !== 'string') return NaN;
  let t = normalizeDigits(val).trim().replace(/٫/g, '.').replace(/٬/g, ',');
  t = t.replace(/(EGP|LE|جنيه|ج\.?م\.?|pounds?)/gi, '').trim();
  // R20P2-4: sign may be spaced ('- 500'), scientific notation is a
  // real number ('1e3' = 1000, not 1).
  const m = t.match(/([+-]?)\s*(\d[\d.,\s]*?)(?:[eE]([+-]?\d+))?(?![\d.,])/);
  if (!m) return NaN;
  const sign = m[1] === '-' ? -1 : 1;
  let n = m[2].replace(/\s/g, '').replace(/[.,]+$/, '');
  if (!n) return NaN;
  const hasDot = n.includes('.');
  const hasComma = n.includes(',');
  if (hasDot && hasComma) {
    // Last separator is the decimal mark: '1.500,50' and '1,500.50'
    // are both 1500.5.
    if (n.lastIndexOf(',') > n.lastIndexOf('.')) n = n.replace(/\./g, '').replace(',', '.');
    else n = n.replace(/,/g, '');
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(n)) n = n.replace(/,/g, '');
    else if (/^\d+,\d{1,2}$/.test(n)) n = n.replace(',', '.');
    else n = n.replace(/,/g, '');
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
    // else a single decimal dot stands ('1.5')
  }
  const parsed = Number(n);
  if (!Number.isFinite(parsed)) return NaN;
  const exp = m[3] ? Number(m[3]) : 0;
  return sign * parsed * Math.pow(10, exp);
}

export const formatTime = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

export const formatTimeDisplay = (time: string, language: string): string => {
  if (!time) return '';
  // #29: go through parseTime so a stored 12-hour string ("3:00 PM")
  // displays as 3 PM, not 3 AM.
  const totalMinutes = parseTime(time);
  const h24 = Math.floor(totalMinutes / 60) % 24;
  const minutes = totalMinutes % 60;
  const ampm = h24 >= 12 ? (language === 'ar' ? 'م' : 'PM') : (language === 'ar' ? 'ص' : 'AM');
  const h = h24 % 12 || 12;
  return `${h}:${String(minutes).padStart(2, '0')} ${ampm}`;
};

/**
 * Review16 #17: ICS DTSTART/DTEND pair (YYYYMMDDTHHMMSS, local wall time)
 * for a stored lesson date/time. Stored times may be 12-hour ("5:00 PM",
 * "٥:٠٠ م") — the old export stripped ':' ("500 PM00") and built the end
 * from `new Date(date + 'T' + time)`, which is Invalid Date for 12-hour
 * strings, so DTEND came out as NaNNaNNaNTNaNNaN00. parseTime honours
 * AM/PM; the end rolls over midnight via the Date constructor.
 */
export const icsDateTimeRange = (
  dateStr: string,
  timeStr: string | undefined,
  durationMinutes: number
): { startDT: string; endDT: string } => {
  const base = parseLocalDate(normalizeDateToISO(dateStr) || dateStr);
  const startMin = parseTime(timeStr || '17:00');
  const fmt = (d: Date) =>
    `${String(d.getFullYear()).padStart(4, '0')}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, startMin);
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, startMin + (durationMinutes || 60));
  return { startDT: fmt(start), endDT: fmt(end) };
};

export const getDayOfWeekIndex = (dateStr: string): number => {
  const d = parseLocalDate(dateStr);
  return d.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
};

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const isValidCalendarDate = (year: number, month: number, day: number): boolean => {
  if (!Number.isInteger(year) || year < 1 || month < 1 || month > 12 || day < 1) return false;
  let maxDay = DAYS_IN_MONTH[month];
  if (month === 2 && ((year % 4 === 0 && year % 100 !== 0) || year % 400 === 0)) {
    maxDay = 29;
  }
  return day <= maxDay;
};

/**
 * Normalizes any date string (DD/MM/YYYY, YYYY-MM-DD, ISO string) into canonical YYYY-MM-DD format.
 */
export const normalizeDateToISO = (dateStr: string): string => {
  if (!dateStr || typeof dateStr !== 'string') return '';

  // Fast path for canonical ASCII YYYY-MM-DD without allocating Date objects or running regexes
  if (
    dateStr.length === 10 &&
    dateStr.charCodeAt(4) === 45 &&
    dateStr.charCodeAt(7) === 45
  ) {
    const c0 = dateStr.charCodeAt(0) - 48;
    const c1 = dateStr.charCodeAt(1) - 48;
    const c2 = dateStr.charCodeAt(2) - 48;
    const c3 = dateStr.charCodeAt(3) - 48;
    const c5 = dateStr.charCodeAt(5) - 48;
    const c6 = dateStr.charCodeAt(6) - 48;
    const c8 = dateStr.charCodeAt(8) - 48;
    const c9 = dateStr.charCodeAt(9) - 48;
    if (
      c0 >= 0 && c0 <= 9 && c1 >= 0 && c1 <= 9 && c2 >= 0 && c2 <= 9 && c3 >= 0 && c3 <= 9 &&
      c5 >= 0 && c5 <= 9 && c6 >= 0 && c6 <= 9 && c8 >= 0 && c8 <= 9 && c9 >= 0 && c9 <= 9
    ) {
      const year = c0 * 1000 + c1 * 100 + c2 * 10 + c3;
      const month = c5 * 10 + c6;
      const day = c8 * 10 + c9;
      return isValidCalendarDate(year, month, day) ? dateStr : '';
    }
  }

  const normalized = normalizeDigits(dateStr.trim());
  if (!normalized) return '';

  // R20-data8: a full ISO timestamp WITH a zone designator is an instant,
  // not a wall date — slicing its UTC date shifted Cairo-evening lessons
  // a day back. Convert through Date so the local (Cairo) calendar day wins.
  // Zone-less datetimes keep the wall-date behaviour below.
  if (/^\d{4}-\d{1,2}-\d{1,2}[T ]\d{1,2}:\d{2}/.test(normalized) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized)) {
    const instant = new Date(normalized.replace(' ', 'T'));
    if (!Number.isNaN(instant.getTime())) return formatLocalDate(instant);
    return '';
  }

  // R20-data8: German DD.MM.YYYY and DD-MM-YYYY (booklet/manual entry)
  // used to fall through to '' and the sanitizer overwrote the real date.
  const deMatch = normalized.match(/^(\d{1,2})[.\-](\d{1,2})[.\-](\d{4})(?:$|[T\s])/);
  if (deMatch) {
    const day = Number(deMatch[1]); const month = Number(deMatch[2]); const year = Number(deMatch[3]);
    if (!isValidCalendarDate(year, month, day)) return '';
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const dmMatch = normalized.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:$|[T\s])/);
  const isoMatch = normalized.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/);
  const match = dmMatch
    ? { year: Number(dmMatch[3]), month: Number(dmMatch[2]), day: Number(dmMatch[1]) }
    : isoMatch
      ? { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) }
      : null;

  if (match) {
    const { year, month, day } = match;
    if (!isValidCalendarDate(year, month, day)) {
      return '';
    }
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // Preserve compatibility with other parseable date formats without slicing arbitrary text.
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) return formatLocalDate(parsed);
  return '';
};

/**
 * Safely parses a 'YYYY-MM-DD' or 'DD/MM/YYYY' date string into a local Date object at 00:00:00 local time.
 * Prevents UTC timezone shifting and handles Arabic/Eastern numerals.
 */
export const parseLocalDate = (dateStr: string): Date => {
  // R20-data8: unknown date must NOT read as today (dateless lessons
  // appeared in today's lists / due math). Invalid Date compares false
  // everywhere, so callers naturally exclude it.
  if (!dateStr) return new Date(NaN);
  const iso = normalizeDateToISO(dateStr);
  const parts = iso.split('-');
  if (parts.length === 3 && parts[0]) {
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10);
    const d = parseInt(parts[2], 10);
    if (y && m && d) return new Date(y, m - 1, d);
  }
  return new Date(NaN);
};

/**
 * Safely formats a Date object into 'YYYY-MM-DD' using local time components.
 * Prevents toISOString() UTC backward/forward day shifts.
 */
export const formatLocalDate = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * F9 (fourth-pass review 2026-12-07): compact local time `HHmmss` for
 * file names. Date-only backup/notice names collide when two files are
 * saved the same day (the second silently overwrites the first on disk
 * while both registry entries still point at the same path); appending
 * the time makes each name unique.
 */
export const formatLocalTimeCompact = (date: Date = new Date()): string => {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  const s = String(date.getSeconds()).padStart(2, '0');
  return `${h}${m}${s}`;
};

export const getLocalDateStr = formatLocalDate;

/**
 * R15-37: format an ISO timestamp as 'YYYY-MM-DD HH:mm' in Africa/Cairo.
 * Slicing the ISO string showed raw UTC — ~2h behind Cairo and the wrong
 * date after midnight. Returns '' for unparseable input.
 */
export const formatCairoDateTime = (iso: string | null | undefined): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const get = (type: string): string => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
};

export interface TimeSlot {
  start: string;
  end: string;
  startMin: number;
  endMin: number;
}

export const getBookedSlotsForDate = (dateStr: string, lessons: Lesson[], groups: Group[]): TimeSlot[] => {
  const slots: TimeSlot[] = [];
  
  // Army09 #3: soft-deleted lessons and lessons of archived/deleted
  // groups must not block free time. Quick/group-less lessons still do.
  const archivedGroupIds = new Set(
    (groups || []).filter(g => g.deleted || g.status === 'archived').map(g => g.id)
  );
  lessons.filter(l =>
    !l.deleted &&
    l.status !== 'cancelled' &&
    !(l.groupId && l.groupId !== 'quick_group' && archivedGroupIds.has(l.groupId)) &&
    normalizeDateToISO(l.date) === normalizeDateToISO(dateStr)
  ).forEach(l => {
    const startMin = parseTime(l.time);
    const duration = Number(l.durationMinutes || (l as any).duration || 60);
    if (!Number.isFinite(startMin) || !Number.isFinite(duration) || duration <= 0) return;
    const endMin = startMin + duration;
    slots.push({ start: l.time, end: formatTime(endMin), startMin, endMin });
  });

  // Merge overlapping slots
  slots.sort((a, b) => a.startMin - b.startMin);
  const merged: TimeSlot[] = [];
  for (const slot of slots) {
    if (merged.length === 0) {
      merged.push(slot);
    } else {
      const last = merged[merged.length - 1];
      if (slot.startMin < last.endMin) { // overlap
        last.endMin = Math.max(last.endMin, slot.endMin);
        last.end = formatTime(last.endMin);
      } else {
        merged.push(slot);
      }
    }
  }
  
  return merged;
};

/**
 * Computes the school day end time for a given day (in minutes from midnight).
 * Returns 0 if school is not active on this day.
 */
export const getEffectiveSchoolEndForDay = (
  dayIndex: number | string,
  profile?: TeacherProfile | null
): number => {
  if (!profile) return 0;
  const schoolSettings = getSchoolSettings(profile);
  const dayKey = String(dayIndex);
  const presence = schoolSettings.presence[dayKey];

  if (!presence || !presence.active) {
    return 0;
  }

  // Check presence departure time
  const departureMinutes = presence.departureTime ? parseTimeToMinutes(presence.departureTime) : 0;

  // Check last period or scheduled period end time
  const daySchedule = schoolSettings.schedule[dayKey] || [];
  const calculatedPeriods = calculatePeriodsTimings(schoolSettings.periodSettings);
  
  let lastLessonEndMinutes = 0;
  const filledPeriods = daySchedule.filter(r => (r.className || r.subjectName));
  
  if (filledPeriods.length > 0) {
    filledPeriods.forEach(r => {
      const timing = calculatedPeriods.find(p => p.periodNumber === r.periodNumber);
      if (timing) {
        lastLessonEndMinutes = Math.max(lastLessonEndMinutes, parseTimeToMinutes(timing.endTime));
      }
    });
  }

  return Math.max(departureMinutes, lastLessonEndMinutes);
};

/**
 * Calculates free continuous periods for a specific date.
 * If the user has an active school schedule on that day, the free time start automatically starts
 * right after the school day ends (effective departure/last period).
 */
export const getFreePeriodsForDate = (
  dateStr: string,
  lessons: Lesson[],
  groups: Group[],
  weeklyWorkingHours: WeeklyWorkingHours,
  profile?: TeacherProfile | null
): TimeSlot[] => {
  const dayIndex = getDayOfWeekIndex(dateStr) as keyof WeeklyWorkingHours;
  const hours = weeklyWorkingHours[dayIndex];
  if (!hours || hours.isOff) return [];
  
  let workStartMin = parseTime(hours.startTime);
  const workEndMin = parseTime(hours.endTime);

  // If school is active on this day, free time starts after school ends
  // — but never before working hours start (Army09 #3: school ending
  // 13:00 with work from 16:00 offered free time from 13:00).
  if (profile) {
    const schoolEndMin = getEffectiveSchoolEndForDay(dayIndex, profile);
    if (schoolEndMin > 0) {
      workStartMin = Math.max(workStartMin, schoolEndMin);
    }
  }
  
  if (workStartMin >= workEndMin) {
    return [];
  }
  
  const booked = getBookedSlotsForDate(dateStr, lessons, groups);
  
  const free: TimeSlot[] = [];
  let currentMin = workStartMin;
  
  for (const b of booked) {
    // S8-147: clip every free period at workEndMin — a later lesson must
    // not stretch free time past the end of working hours.
    const clippedStart = Math.min(b.startMin, workEndMin);
    if (clippedStart > currentMin && currentMin < workEndMin) {
      free.push({ start: formatTime(currentMin), end: formatTime(clippedStart), startMin: currentMin, endMin: clippedStart });
    }
    currentMin = Math.max(currentMin, b.endMin);
    if (currentMin >= workEndMin) break;
  }
  
  if (currentMin < workEndMin) {
    free.push({ start: formatTime(currentMin), end: formatTime(workEndMin), startMin: currentMin, endMin: workEndMin });
  }
  
  return free;
};

/** Army09 #6: drop/clip free periods that are already past today, so
 * "available today" never counts morning hours at 20:00. */
export const clipFreePeriodsFrom = (periods: TimeSlot[], fromMin: number): TimeSlot[] =>
  (periods || [])
    .filter(p => p && p.endMin > fromMin)
    .map(p => p.startMin >= fromMin
      ? p
      : { start: formatTime(fromMin), end: p.end, startMin: fromMin, endMin: p.endMin });

export const parseTimeForSort = (time?: string): number => {
  if (!time || typeof time !== 'string') return 0;
  // R15-38/R17-12: delegate to parseTime so PM / Arabic-numeral / ص-م
  // forms sort by real time of day, not by their raw 12-hour digits
  // ("5:00 PM" must not sort as 05:00). Non-time strings sort first.
  if (!/^\d/.test(normalizeDigits(time.trim()))) return 0;
  return parseTime(time);
};

export const advanceDueDateByFrequency = (
  baseDateStr: string,
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly' | string,
  // Review 2026-12-16 (#7): the ORIGINAL due day (e.g. 31). Without it a
  // Jan-31 bill clamps to Feb 28 and every later advance anchors on 28,
  // so March lands on the 28th forever. Callers that know the anchor
  // (installment firstDueDate, recurring dueDayOfMonth) pass it; the
  // clamp then applies only inside short months.
  anchorDay?: number
): string => {
  const baseDate = parseLocalDate(baseDateStr || formatLocalDate());
  const nextDue = new Date(baseDate.getTime());
  const dayOfMonth = anchorDay && anchorDay >= 1 && anchorDay <= 31
    ? Math.floor(anchorDay)
    : baseDate.getDate();

  if (frequency === 'daily') {
    nextDue.setDate(nextDue.getDate() + 1);
  } else if (frequency === 'weekly') {
    nextDue.setDate(nextDue.getDate() + 7);
  } else if (frequency === 'yearly') {
    const targetYear = nextDue.getFullYear() + 1;
    const lastDay = new Date(targetYear, nextDue.getMonth() + 1, 0).getDate();
    return formatLocalDate(new Date(targetYear, nextDue.getMonth(), Math.min(dayOfMonth, lastDay)));
  } else if (frequency === 'monthly') {
    const targetMonth = nextDue.getMonth() + 1;
    const targetYear = nextDue.getFullYear() + Math.floor(targetMonth / 12);
    const month = ((targetMonth % 12) + 12) % 12;
    const lastDay = new Date(targetYear, month + 1, 0).getDate();
    return formatLocalDate(new Date(targetYear, month, Math.min(dayOfMonth, lastDay)));
  }

  return formatLocalDate(nextDue);
};


export const getBookableSlots = (freePeriods: TimeSlot[], slotDurationMinutes: number): TimeSlot[] => {
  const bookable: TimeSlot[] = [];
  for (const period of freePeriods) {
    let currentMin = period.startMin;
    while (currentMin + slotDurationMinutes <= period.endMin) {
      bookable.push({
        start: formatTime(currentMin),
        end: formatTime(currentMin + slotDurationMinutes),
        startMin: currentMin,
        endMin: currentMin + slotDurationMinutes
      });
      currentMin += slotDurationMinutes;
    }
  }
  return bookable;
};

/**
 * Computes the nearest rounded hour string "HH:00" from the given date/time (default: current local time).
 * For example: 14:15 -> "14:00", 14:35 -> "15:00", 23:45 -> "00:00".
 */
export const getNearestHourTime = (date: Date = new Date()): string => {
  const d = new Date(date);
  const minutes = d.getMinutes();
  if (minutes >= 30) {
    d.setHours(d.getHours() + 1);
  }
  d.setMinutes(0, 0, 0);
  const hours = String(d.getHours()).padStart(2, '0');
  const mins = String(d.getMinutes()).padStart(2, '0');
  return `${hours}:${mins}`;
};

/**
 * Army31 #8: dates must follow the APP language, not the device locale
 * (an en-US PC rendered MM/DD/YYYY inside the Arabic RTL finance UI).
 * Language defaults to the <html lang> AppContext maintains.
 */
export const localeForLanguage = (language?: string): string => {
  const lang = language
    || (typeof document !== 'undefined' ? document.documentElement.lang : '')
    || 'ar';
  return lang === 'ar' ? 'ar-EG' : lang === 'de' ? 'de-DE' : 'en-GB';
};

export const fmtDate = (
  value: string | number | Date,
  language?: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value ?? '');
  return d.toLocaleDateString(localeForLanguage(language), options);
};

export const fmtDateTime = (
  value: string | number | Date,
  language?: string,
  options?: Intl.DateTimeFormatOptions,
): string => {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return String(value ?? '');
  return d.toLocaleString(localeForLanguage(language), options);
};
