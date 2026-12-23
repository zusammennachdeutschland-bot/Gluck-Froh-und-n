import { SchoolSettings, SchoolPeriodSettings, SchoolPeriodRecord, TeacherProfile, CustomTimedSession } from '../types';
import { normalizeDigits } from './phoneUtils';

// R23R16: synced/imported supervision state in legacy spellings —
// Arabic/Persian-digit day keys ('١'), period numbers ('٣') and
// string booleans (active:'false') landed where no consumer looks
// (backup restore learned these in R13-R15; the sync ingress here
// never did).
const DAY_NAME_TO_KEY: Record<string, string> = {
  sun: '0', sunday: '0', so: '0', sonntag: '0', 'الأحد': '0', 'الاحد': '0',
  mon: '1', monday: '1', mo: '1', montag: '1', 'الاثنين': '1', 'الإثنين': '1', 'الأثنين': '1',
  tue: '2', tues: '2', tuesday: '2', di: '2', dienstag: '2', 'الثلاثاء': '2',
  wed: '3', wednesday: '3', mi: '3', mittwoch: '3', 'الأربعاء': '3', 'الاربعاء': '3',
  thu: '4', thur: '4', thurs: '4', thursday: '4', do: '4', donnerstag: '4', 'الخميس': '4',
  fri: '5', friday: '5', fr: '5', freitag: '5', 'الجمعة': '5', 'الجمعه': '5',
  sat: '6', saturday: '6', sa: '6', samstag: '6', 'السبت': '6',
};
const normDayKey = (v: unknown): string => {
  const s = typeof v === 'number' && Number.isInteger(v) ? String(v)
    : (typeof v === 'string' ? normalizeDigits(v.trim()) : '');
  // R23R17: legacy Sunday=7 dropped from synced presence/schedule.
  if (s === '7') return '0';
  if (/^[0-6]$/.test(s)) return s;
  // R23R19: name-keyed synced days ('Mon', 'Mon.', 'الجمعه', 'Di')
  // were dropped whole at this ingress.
  return DAY_NAME_TO_KEY[s.toLowerCase().replace(/\.$/, '')] || '';
};
const normPeriodNumber = (v: unknown): number => {
  const n = typeof v === 'number' ? v
    : (typeof v === 'string' && /[\u0660-\u0669\u06F0-\u06F9]/.test(v)
      ? Number(normalizeDigits(v.trim())) : NaN);
  return Number.isFinite(n) ? Math.max(0, Math.min(16, Math.round(n))) : 0;
};
const normBool = (v: unknown, fallback: boolean): boolean => {
  if (typeof v === 'boolean') return v;
  // R23R17: 'True' / ' FALSE ' variants.
  const t = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return t === 'true' ? true : (t === 'false' ? false : fallback);
};

export const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  presence: {
    '0': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
    '1': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
    '2': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
    '3': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
    '4': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
    '5': { active: false, arrivalTime: '07:30', departureTime: '14:30' },
    '6': { active: false, arrivalTime: '07:30', departureTime: '14:30' }
  },
  periodSettings: {
    periodsCount: 7,
    firstPeriodStart: '08:00',
    defaultDuration: 45,
    customDurations: {}
  },
  schedule: {
    '0': [],
    '1': [],
    '2': [],
    '3': [],
    '4': [],
    '5': [],
    '6': []
  }
};

/**
 * Helper to get the school settings with robust fallback support
 */
export function getSchoolSettings(profile: TeacherProfile | null | undefined): SchoolSettings {
  if (!profile || !profile.schoolSettings) {
    // Copy, never the shared constant: callers mutate settings objects.
    return {
      ...DEFAULT_SCHOOL_SETTINGS,
      presence: { ...DEFAULT_SCHOOL_SETTINGS.presence },
      periodSettings: { ...DEFAULT_SCHOOL_SETTINGS.periodSettings, customDurations: {} },
      schedule: { ...DEFAULT_SCHOOL_SETTINGS.schedule },
      customTimedSessions: []
    };
  }
  
  // Review23 R6: a synced/imported profile with a non-object
  // schedule (or non-array day rows) crashed getSchoolSettings on
  // .map — every school screen reads settings through here.
  const rawSchedule = profile.schoolSettings.schedule;
  const scheduleObj: Record<string, any> = { ...DEFAULT_SCHOOL_SETTINGS.schedule };
  if (rawSchedule && typeof rawSchedule === 'object' && !Array.isArray(rawSchedule)) {
    for (const [rawKey, rows] of Object.entries(rawSchedule)
      .sort(([a], [b]) => Number(normalizeDigits(b.trim()) === '7')
        - Number(normalizeDigits(a.trim()) === '7'))) {
      const dayKey = normDayKey(rawKey); // R23R16: Arabic-digit day keys
      if (dayKey) scheduleObj[dayKey] = rows;
    }
  }

  // Ensure stable IDs and source metadata are present for each record
  const migratedSchedule: Record<string, SchoolPeriodRecord[]> = {};
  for (const dayKey of Object.keys(scheduleObj)) {
    migratedSchedule[dayKey] = (Array.isArray(scheduleObj[dayKey])
      ? scheduleObj[dayKey] : [])
      // R23R8: a truthy non-object row ('junk') spread into
      // {0:'j',1:'u',…} with a minted duplicate id.
      .filter((record: any) => record && typeof record === 'object' && !Array.isArray(record))
      .map((record: any) => {
        // R23R16: Arabic-digit periodNumber ('٣') never matched the
        // strict-equality period lookups.
        const periodNumber = typeof record.periodNumber === 'number'
          ? record.periodNumber : normPeriodNumber(record.periodNumber);
        return {
          ...record,
          periodNumber,
          id: record.id || `school_${dayKey}_${periodNumber}`,
          source: record.source || 'school_schedule'
        };
      });
  }

  // R23R8: corrupt non-object presence/periodSettings spread into
  // index keys ({...'corrupt'}) and every school screen read garbage
  // times/counts instead of the defaults.
  const isPlainObj = (v: any) => !!v && typeof v === 'object' && !Array.isArray(v);
  const rawPresence = isPlainObj(profile.schoolSettings.presence)
    ? profile.schoolSettings.presence : {};
  const presence: Record<string, any> = { ...DEFAULT_SCHOOL_SETTINGS.presence };
  for (const [rawKey, day] of Object.entries(rawPresence)
    .sort(([a], [b]) => Number(normalizeDigits(b.trim()) === '7')
      - Number(normalizeDigits(a.trim()) === '7'))) {
    const dayKey = normDayKey(rawKey); // R23R16
    if (!dayKey || !isPlainObj(day)) continue;
    presence[dayKey] = {
      ...presence[dayKey], ...day,
      // R23R16: active:'false' is a day off, not a working day.
      active: normBool((day as any).active, presence[dayKey]?.active ?? false),
    };
  }
  const rawPeriod: Record<string, any> = isPlainObj(profile.schoolSettings.periodSettings)
    ? profile.schoolSettings.periodSettings : {};

  // R23R18: a synced raw currentTerm ('٢' / 'T2' / 'semester 2')
  // matched no term filter (backup restore canonicalizes via
  // normalizeTermValue; the sync ingress never did).
  const rawTerm = (profile.schoolSettings as any).currentTerm;
  const termText = typeof rawTerm === 'string' ? normalizeDigits(rawTerm.trim()) : '';
  const termWord = termText.match(/^(?:term|semester)\s+(one|two|three)$/i);
  const currentTerm = /^[123]$/.test(termText) ? `Term ${termText}`
    // R23R19: term-2 / term_2 / T-2 / term 02 / 02 / "Term Two".
    : (/^(?:t|semester|term)[-_\s]*0?([123])$/i.test(termText)
      ? `Term ${termText.match(/([123])$/)![1]}`
      : (/^0([123])$/.test(termText) ? `Term ${termText[1]}`
        : (termWord
          ? `Term ${({ one: 1, two: 2, three: 3 } as Record<string, number>)[termWord[1].toLowerCase()]}`
          : (/الثالث|التالت/.test(termText) ? 'Term 3'
            : (/الثاني|التاني/.test(termText) ? 'Term 2'
              : (/الأول|الاول/.test(termText) ? 'Term 1' : rawTerm))))));

  // Merge to ensure no missing keys
  return {
    ...profile.schoolSettings,
    ...(currentTerm !== undefined ? { currentTerm } : {}),
    presence,
    periodSettings: {
      ...DEFAULT_SCHOOL_SETTINGS.periodSettings,
      ...rawPeriod,
      // R23R16: Arabic-digit custom-duration keys/values.
      customDurations: isPlainObj(rawPeriod.customDurations)
        ? Object.fromEntries(Object.entries(rawPeriod.customDurations)
            .map(([k, v]: [string, any]) => [
              normalizeDigits(k.trim()),
              typeof v === 'string' && /[\u0660-\u0669\u06F0-\u06F9]/.test(v)
                ? Number(normalizeDigits(v.trim())) : v,
            ]))
        : {}
    },
    schedule: migratedSchedule,
    customTimedSessions: Array.isArray(profile.schoolSettings.customTimedSessions)
      ? profile.schoolSettings.customTimedSessions
          .filter((cs: any) => cs && typeof cs === 'object' && !Array.isArray(cs))
          // R23R16: Arabic/numeric dayKey never matched day lookups.
          .map((cs: any) => ({ ...cs, dayKey: normDayKey(cs.dayKey) || cs.dayKey }))
      : []
  };
}

/**
 * Parses time string "HH:MM" to minutes from midnight
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  // R23R11: Arabic/Persian digits and AM/PM/ص/م markers parsed as
  // midnight/morning — a synced custom session at '٢:٣٠ م' sorted and
  // matched periods as 00:30. Same variants ICS export accepts.
  const raw = String(timeStr).trim()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
  // R23R16: German dot notation ('7.30') parsed as 07:00.
  const m = raw.match(/^(\d{1,2})[:.](\d{1,2})/);
  const parts = m ? [m[1], m[2]] : raw.split(':');
  let hours = Math.max(0, Math.min(23, parseInt(parts[0], 10) || 0));
  const minutes = Math.max(0, Math.min(59, parseInt(parts[1], 10) || 0));
  // R23R17: German markers (nachmittags/abends/morgens/vormittags).
  // R23R18: ظهراً/عصراً/ليلاً/فجراً and mittags/nachts too.
  // R23R19: 'p.m' without the trailing dot, and Egyptian
  // colloquial day-parts (المغرب/العشا/الضهر/الصبح/منتصف الليل).
  const isMidnight = /منتصف الليل|نص الليل/.test(raw);
  const isPm = !isMidnight && (/\bPM\b|\bp\.m\.?/i.test(raw) || /(?:^|[\s:\d])م(?=$|[\s.])/.test(raw) || /مساء|ظهر|ضهر|عصر|ليل|مغرب|عشا/.test(raw)
    || /\b(nachmittags|abends|mittags|nachts)\b/i.test(raw));
  const isAm = isMidnight || /\bAM\b|\ba\.m\.?/i.test(raw) || /(?:^|[\s:\d])ص(?=$|[\s.])/.test(raw) || /صباح|صبح|فجر/.test(raw)
    || /\b(morgens|vormittags)\b/i.test(raw);
  if (isPm && hours < 12) hours += 12;
  if (isAm && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

/**
 * Formats minutes from midnight into "HH:MM" string format
 */
export function formatMinutesToTime(totalMinutes: number): string {
  const safe = Number.isFinite(totalMinutes) ? Math.round(totalMinutes) : 0;
  const normalized = ((safe % 1440) + 1440) % 1440; // wrap around 24h
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
}

/**
 * Calculates start and end times for all school periods
 */
export interface CalculatedPeriod {
  periodNumber: number;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
  duration: number; // minutes
  isCustom: boolean;
}

export function calculatePeriodsTimings(periodSettings: SchoolPeriodSettings): CalculatedPeriod[] {
  if (!periodSettings) return [];
  const { periodsCount = 7, firstPeriodStart = '08:00', defaultDuration = 45, customDurations = {} } = periodSettings;
  const list: CalculatedPeriod[] = [];
  
  // R23R19: a junk / out-of-range start became midnight / 23:00
  // instead of the 08:00 default.
  const startText = typeof firstPeriodStart === 'string'
    ? normalizeDigits(firstPeriodStart.trim()) : '';
  const startMatch = startText.match(/^(\d{1,2})[:.](\d{1,2})/);
  const startValid = !!startMatch && Number(startMatch[2]) <= 59
    && (/(?:\b[ap]m\b|\b[ap]\.m\.?|مساء|ظهر|ضهر|عصر|ليل|مغرب|عشا|صباح|صبح|فجر)/i.test(startText)
      ? Number(startMatch[1]) >= 1 && Number(startMatch[1]) <= 12
      : Number(startMatch[1]) <= 23);
  let currentMinutes = startValid ? parseTimeToMinutes(startText) : 8 * 60;
  // R23R11: Infinity passed >0 and clamped to 240m periods; a
  // fractional duration drifted every later period off whole minutes.
  // R23R16: Arabic/Persian-digit count/duration spellings ('٩'/'٥٠')
  // and custom-duration keys/values from a synced profile.
  const numOf = (v: unknown): number => typeof v === 'string'
    && /[\u0660-\u0669\u06F0-\u06F9]/.test(v)
    ? Number(normalizeDigits(v.trim())) : Number(v as any);
  const fallbackDuration = Number.isFinite(numOf(defaultDuration)) && numOf(defaultDuration) > 0
    ? Math.max(1, Math.round(numOf(defaultDuration))) : 45; // R23R19: 0.4 -> 0m periods
  const count = Math.max(1, Math.min(16, numOf(periodsCount) || 7));

  for (let i = 1; i <= count; i++) {
    // Check number, string and Arabic-digit keys (1, "1", "١")
    const arabicKey = String(i).replace(/\d/g, (d) => String.fromCharCode(0x660 + Number(d)));
    // R23R17: Persian-digit key ('۱') too — only Arabic was checked.
    const persianKey = String(i).replace(/\d/g, (d) => String.fromCharCode(0x6f0 + Number(d)));
    const rawVal = customDurations
      ? (customDurations[i] ?? (customDurations as any)[String(i)]
        ?? (customDurations as any)[arabicKey]
        ?? (customDurations as any)[persianKey]) : undefined;
    const parsedVal = rawVal !== undefined && rawVal !== null && !isNaN(numOf(rawVal)) ? numOf(rawVal) : null;
    const isCustom = parsedVal !== null && Number.isFinite(parsedVal) && parsedVal > 0;
    const duration = Math.max(1, Math.min(240, Math.round(isCustom && parsedVal !== null ? parsedVal : fallbackDuration))); // clamp typo durations; R23R19 min 1m
    
    const startTimeStr = formatMinutesToTime(currentMinutes);
    const endTimeStr = formatMinutesToTime(currentMinutes + duration);
    
    list.push({
      periodNumber: i,
      startTime: startTimeStr,
      endTime: endTimeStr,
      duration,
      isCustom
    });
    
    currentMinutes += duration;
  }
  
  return list;
}

/**
 * Finds which standard period number matches a custom timed session based on its start and end times.
 * If the session falls within school hours, returns the period whose time range contains startTime
 * or is closest to startTime. If session is strictly after all periods or before the first period, returns null.
 */
export function findMatchingPeriodNumber(
  sessionStartTime: string,
  sessionEndTime: string | undefined,
  periods: CalculatedPeriod[]
): number | null {
  if (!periods || periods.length === 0 || !sessionStartTime) return null;

  const sessionStartMin = parseTimeToMinutes(sessionStartTime);
  const firstPeriod = periods[0];
  const lastPeriod = periods[periods.length - 1];

  const firstStartMin = parseTimeToMinutes(firstPeriod.startTime);
  const lastEndMin = parseTimeToMinutes(lastPeriod.endTime);

  // If session is more than 30 mins after the last period ends, treat as post-school/afternoon session
  if (sessionStartMin >= lastEndMin) {
    return null;
  }

  // If session is more than 30 mins before first period starts, treat as pre-school session
  if (sessionStartMin < firstStartMin - 30) {
    return null;
  }

  // 1. Direct containment: [p.startTime, p.endTime)
  for (const p of periods) {
    const pStart = parseTimeToMinutes(p.startTime);
    const pEnd = parseTimeToMinutes(p.endTime);
    if (sessionStartMin >= pStart && sessionStartMin < pEnd) {
      return p.periodNumber;
    }
  }

  // 2. Proximity: find the period whose start time is closest to sessionStartMin
  let bestPeriod = periods[0].periodNumber;
  let minDiff = Infinity;
  for (const p of periods) {
    const pStart = parseTimeToMinutes(p.startTime);
    const diff = Math.abs(pStart - sessionStartMin);
    if (diff < minDiff) {
      minDiff = diff;
      bestPeriod = p.periodNumber;
    }
  }

  return bestPeriod;
}

export interface HodLegacyIdentity {
  /** Legacy ids the HOD's own sessions were saved with (profile.id). */
  legacyIds?: Array<string | undefined | null>;
  /** HOD display names a legacy session's teacherName may carry. */
  names?: Array<string | undefined | null>;
}

/**
 * Review20 pass2 #4: does a custom timed session belong to this teacher?
 * Legacy HOD rows were saved with teacherId = profile.id. They count as
 * 'hod' ONLY when positively identified (that exact legacy id, or the
 * HOD's name on the row) — an id merely absent from the current teacher
 * list is a deleted/unknown teacher, NOT the HOD, and must not leak
 * into the HOD column / personal export or be rewritten to 'hod'.
 */
export function customSessionBelongsToTeacher(
  cs: CustomTimedSession,
  teacherId?: string,
  knownTeacherIds?: string[],
  hodIdentity?: HodLegacyIdentity
): boolean {
  void knownTeacherIds;
  if (!teacherId || teacherId === 'all') return true;
  if (cs.teacherId === teacherId) return true;
  if (teacherId !== 'hod') return false;
  if (!cs.teacherId) return true;
  const legacyIds = (hodIdentity?.legacyIds || []).filter(Boolean) as string[];
  if (legacyIds.includes(cs.teacherId)) return true;
  const norm = (v?: string | null) => String(v || '').trim().toLowerCase();
  const names = (hodIdentity?.names || []).map(norm).filter(Boolean);
  return !!cs.teacherName && names.includes(norm(cs.teacherName));
}

/** Review20 pass2 #8: active school day keys from presence settings
 * (default Sun-Thu), shared by HOD grids and the Master export so the
 * screen and the export can never disagree about Fri/Sat. */
export function getActiveSchoolDayKeys(
  settings?: { presence?: Record<string, { active?: boolean } | undefined> } | null
): string[] {
  const days = ['0', '1', '2', '3', '4', '5', '6'].filter(key => {
    // R23R16: Arabic-digit presence keys and active:'false' strings.
    // R23R17: Persian-digit keys and legacy Sunday=7 too.
    const arabicKey = String.fromCharCode(0x660 + Number(key));
    const persianKey = String.fromCharCode(0x6f0 + Number(key));
    const nameKeys = Object.keys(DAY_NAME_TO_KEY).filter((n) => DAY_NAME_TO_KEY[n] === key);
    const presence = settings?.presence?.[key]
      ?? (settings?.presence as any)?.[arabicKey]
      ?? (settings?.presence as any)?.[persianKey]
      // R23R19: name-keyed presence ('Mon') ignored.
      ?? nameKeys.map((n) => (settings?.presence as any)?.[n]).find((v) => v !== undefined)
      ?? (key === '0'
        ? ((settings?.presence as any)?.['7']
          ?? (settings?.presence as any)?.['٧']
          ?? (settings?.presence as any)?.['۷'])
        : undefined);
    return presence ? normBool(presence.active, false) : Number(key) <= 4;
  });
  return days.length > 0 ? days : ['0', '1', '2', '3', '4'];
}

/**
 * Review20 #3/#4/#5/#13: y-offsets for placing one tall canvas image
 * across consecutive PDF pages at full width (no vertical squash, no
 * clipped bottom). Each offset shifts the same image up by one page.
 */
export function pdfImageSliceOffsets(imageHeightMm: number, pageHeightMm: number): number[] {
  // Review23 R6: Infinity height passed >0 and Array.from threw
  // RangeError; cap pages at a sane export bound.
  if (!Number.isFinite(imageHeightMm) || !Number.isFinite(pageHeightMm)
    || imageHeightMm <= 0 || pageHeightMm <= 0) return [0];
  const pages = Math.min(200, Math.max(1, Math.ceil((imageHeightMm - 0.5) / pageHeightMm)));
  return Array.from({ length: pages }, (_, i) => (i === 0 ? 0 : -i * pageHeightMm));
}

/**
 * Gets custom sessions matching a specific period number for a given day and optionally teacher.
 */
export function getCustomSessionsForPeriod(
  customSessions: CustomTimedSession[] | undefined,
  dayKey: string,
  periodNumber: number,
  periods: CalculatedPeriod[],
  teacherId?: string,
  knownTeacherIds?: string[],
  hodIdentity?: HodLegacyIdentity
): CustomTimedSession[] {
  if (!customSessions || customSessions.length === 0) return [];

  return customSessions.filter(cs => {
    if ((normDayKey(cs.dayKey) || cs.dayKey) !== (normDayKey(dayKey) || dayKey)) return false; // R23R19 name dayKey
    if (!customSessionBelongsToTeacher(cs, teacherId, knownTeacherIds, hodIdentity)) return false;
    const matchedPeriod = findMatchingPeriodNumber(cs.startTime, cs.endTime, periods);
    return matchedPeriod === periodNumber;
  });
}

/**
 * Gets custom sessions that fall outside normal school period hours (e.g. afternoon/after-school).
 */
export function getUnmatchedCustomSessions(
  customSessions: CustomTimedSession[] | undefined,
  dayKey: string,
  periods: CalculatedPeriod[],
  teacherId?: string,
  knownTeacherIds?: string[],
  hodIdentity?: HodLegacyIdentity
): CustomTimedSession[] {
  if (!customSessions || customSessions.length === 0) return [];

  return customSessions.filter(cs => {
    if ((normDayKey(cs.dayKey) || cs.dayKey) !== (normDayKey(dayKey) || dayKey)) return false; // R23R19 name dayKey
    if (!customSessionBelongsToTeacher(cs, teacherId, knownTeacherIds, hodIdentity)) return false;
    const matchedPeriod = findMatchingPeriodNumber(cs.startTime, cs.endTime, periods);
    return matchedPeriod === null;
  });
}

/**
 * Unified timeline item for daily schedule view (merging standard periods and custom timed sessions)
 */
export interface UnifiedDayTimelineItem {
  id: string;
  type: 'standard_period' | 'custom_session';
  periodNumber?: number;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  className?: string;
  subjectName?: string;
  room?: string;
  notes?: string;
  sessionType?: string;
  teacherId?: string;
  teacherName?: string;
  isCustomTime?: boolean;
  rawRecord?: SchoolPeriodRecord;
  rawCustomSession?: CustomTimedSession;
}

/**
 * Merges standard school periods with custom timed sessions for a day, sorted chronologically.
 */
export function getMergedDayScheduleItems(
  schedule: SchoolPeriodRecord[] | undefined,
  customSessions: CustomTimedSession[] | undefined,
  dayKey: string,
  periods: CalculatedPeriod[],
  teacherId?: string,
  knownTeacherIds?: string[],
  hodIdentity?: HodLegacyIdentity
): UnifiedDayTimelineItem[] {
  const items: UnifiedDayTimelineItem[] = [];

  // 1. Add standard scheduled periods with content
  const daySchedule = schedule || [];
  periods.forEach(p => {
    const record = daySchedule.find(r => r.periodNumber === p.periodNumber);
    if (record && (record.subjectName || record.className)) {
      items.push({
        id: record.id || `period_${dayKey}_${p.periodNumber}`,
        type: 'standard_period',
        periodNumber: p.periodNumber,
        startTime: p.startTime,
        endTime: p.endTime,
        durationMinutes: p.duration,
        className: record.className,
        subjectName: record.subjectName,
        room: record.room,
        notes: record.notes,
        sessionType: record.sessionType,
        isCustomTime: false,
        rawRecord: record
      });
    }
  });

  // 2. Add custom timed sessions for this day
  const filteredCustoms = (customSessions || []).filter(cs => {
    if ((normDayKey(cs.dayKey) || cs.dayKey) !== (normDayKey(dayKey) || dayKey)) return false; // R23R19
    if (!customSessionBelongsToTeacher(cs, teacherId, knownTeacherIds, hodIdentity)) return false;
    return true;
  });

  filteredCustoms.forEach(cs => {
    const startMin = parseTimeToMinutes(cs.startTime);
    const endMin = parseTimeToMinutes(cs.endTime);
    const duration = Math.max(15, endMin - startMin);
    // End at/before start (typo or overnight) must not render backwards.
    const endTime = endMin > startMin ? cs.endTime : formatMinutesToTime(startMin + duration);
    const matchedP = findMatchingPeriodNumber(cs.startTime, cs.endTime, periods);

    items.push({
      id: cs.id,
      type: 'custom_session',
      periodNumber: matchedP || undefined,
      startTime: cs.startTime,
      endTime,
      durationMinutes: duration,
      className: cs.className,
      subjectName: cs.subjectName,
      room: cs.room,
      notes: cs.notes,
      sessionType: cs.sessionType || 'حصة بتوقيت مخصص',
      teacherId: cs.teacherId,
      teacherName: cs.teacherName,
      isCustomTime: true,
      rawCustomSession: cs
    });
  });

  // 3. Sort chronologically by startTime
  items.sort((a, b) => {
    const minA = parseTimeToMinutes(a.startTime);
    const minB = parseTimeToMinutes(b.startTime);
    if (minA !== minB) return minA - minB;
    return (a.periodNumber || 0) - (b.periodNumber || 0);
  });

  return items;
}


/**
 * Review20 fix2 (army25 #6): custom sessions are mirrored into
 * teacherSchedules/schedule as periodNumber:0 records. Editing a
 * session to another teacher/day (or deleting it from the personal
 * schedule screen, which never touched mirrors) left the old mirror
 * behind as a phantom lesson. This is the one shared sync: strip the
 * session id from EVERY mirror location, then (when session is given)
 * write the fresh mirror under its current teacher/day (+ main
 * schedule for the HOD).
 */
export function syncCustomSessionMirrors(
  schedule: Record<string, SchoolPeriodRecord[]> | undefined,
  teacherSchedules: Record<string, Record<string, SchoolPeriodRecord[]>> | undefined,
  session: CustomTimedSession | null,
  sessionId: string
): { schedule: Record<string, SchoolPeriodRecord[]>; teacherSchedules: Record<string, Record<string, SchoolPeriodRecord[]>> } {
  const stripDay = (days?: Record<string, SchoolPeriodRecord[]>) => {
    const out: Record<string, SchoolPeriodRecord[]> = {};
    Object.entries(days || {}).forEach(([dayKey, rows]) => {
      out[dayKey] = (Array.isArray(rows) ? rows : []).filter(r => r?.id !== sessionId);
    });
    return out;
  };
  const nextSchedule = stripDay(schedule);
  const nextTeacherSchedules: Record<string, Record<string, SchoolPeriodRecord[]>> = {};
  Object.entries(teacherSchedules || {}).forEach(([tid, days]) => {
    nextTeacherSchedules[tid] = stripDay(days);
  });
  if (session) {
    const record: SchoolPeriodRecord = {
      id: session.id,
      periodNumber: 0,
      isCustomTime: true,
      startTime: session.startTime,
      endTime: session.endTime,
      subjectName: session.subjectName,
      className: session.className,
      notes: session.notes || '',
      room: session.room || '',
      sessionType: session.sessionType,
      teacherId: session.teacherId,
      teacherName: session.teacherName,
      dayKey: session.dayKey,
      source: 'custom_timed_session'
    } as SchoolPeriodRecord;
    const owner = session.teacherId || 'hod';
    if (!nextTeacherSchedules[owner]) nextTeacherSchedules[owner] = {};
    nextTeacherSchedules[owner][session.dayKey] = [
      ...(nextTeacherSchedules[owner][session.dayKey] || []), record
    ];
    if (owner === 'hod') {
      nextSchedule[session.dayKey] = [...(nextSchedule[session.dayKey] || []), record];
    }
  }
  return { schedule: nextSchedule, teacherSchedules: nextTeacherSchedules };
}

// R23R16: legacy import times ('7:5', '٨:٠٠', '2:30 PM', German
// '7.30') failed the strict HH:MM gate and dropped the row/mirror.
// Normalize the variants backup restore already accepts (R11/R16);
// genuinely invalid values (25:99) still fail.
const normalizeClockTime = (v: any): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = normalizeDigits(v.trim());
  // R23R18: German + ظهراً/عصراً/ليلاً/فجراً markers (this parser
  // never learned the R17 German ones either).
  const m = t.match(/^(\d{1,2})[:.](\d{1,2})(?:\s*(?:Uhr\s*)?(AM|PM|A\.M\.?|P\.M\.?|بعد الضهر|بعد الظهر|منتصف الليل|نص الليل|صباحًا|صباحاً|صباحا|الصبح|مساءً|مساءاً|مساء|ظهراً|ظهرا|الضهر|عصراً|عصرا|ليلاً|ليلا|فجراً|فجرا|المغرب|مغرباً|العشاء|العشا|ص|م|nachmittags|abends|morgens|vormittags|mittags|nachts)?)?\.?$/i); // R23R19
  if (!m) return undefined;
  let hh = Number(m[1]);
  const mm = Number(m[2]);
  if (mm > 59) return undefined;
  const marker = (m[3] || '').toLowerCase();
  const isMidnight = marker.includes('منتصف الليل') || marker.includes('نص الليل');
  const isPm = !isMidnight && (marker.startsWith('p') || marker === 'م' || marker.startsWith('مساء')
    || marker.includes('ظهر') || marker.includes('ضهر') || marker.startsWith('عصر') || marker.startsWith('ليل')
    || marker.includes('مغرب') || marker.includes('عشا')
    || marker === 'nachmittags' || marker === 'abends'
    || marker === 'mittags' || marker === 'nachts');
  const isAm = isMidnight || marker.startsWith('a') || marker === 'ص' || marker.startsWith('صباح')
    || marker.includes('صبح') || marker.startsWith('فجر')
    || marker === 'morgens' || marker === 'vormittags';
  if (isPm || isAm) {
    if (hh < 1 || hh > 12) return undefined;
    if (isPm && hh < 12) hh += 12;
    if (isAm && hh === 12) hh = 0;
  } else if (hh > 23) return undefined;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
};
const isValidClockTime = (v: any): boolean => normalizeClockTime(v) !== undefined;

/**
 * Cross-fix P3-6: whitelist + type-check imported row fields. The old
 * `{...row}` passthrough let non-string className/subjectName, bogus
 * times and arbitrary extra keys straight into persisted schedules.
 */
function sanitizeImportedScheduleRow(row: any, periodNumber: number, dayKey: string): any {
  const str = (v: any, max = 200): string | undefined =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
  const clean: any = { periodNumber, dayKey };
  const id = str(row.id, 120); if (id) clean.id = id;
  const source = str(row.source, 60); if (source) clean.source = source;
  const subjectName = str(row.subjectName); if (subjectName) clean.subjectName = subjectName;
  const className = str(row.className, 60); if (className) clean.className = className;
  const notes = str(row.notes, 500); if (notes) clean.notes = notes;
  const room = str(row.room, 60); if (room) clean.room = room;
  const sessionType = str(row.sessionType, 80); if (sessionType) clean.sessionType = sessionType;
  const teacherId = str(row.teacherId, 120); if (teacherId) clean.teacherId = teacherId;
  const teacherName = str(row.teacherName); if (teacherName) clean.teacherName = teacherName;
  if (normBool(row.isCustomTime, false)) clean.isCustomTime = true; // R23R16 'true'
  const startTime = normalizeClockTime(row.startTime);
  if (startTime) clean.startTime = startTime;
  const endTime = normalizeClockTime(row.endTime);
  if (endTime) clean.endTime = endTime;
  return clean;
}

/**
 * Review20 fix2 (army25 #13): AI timetable import validation. Coerces
 * periodNumber to an int in 1..periodsCount (a string "1" was
 * invisible to strict-equality lookups and duplicated on next save),
 * drops invalid day keys / malformed rows, and dedupes duplicate
 * periods per day (first wins — duplicates rendered first-wins but
 * counted twice in workload and last-wins in the planner).
 */
export function sanitizeImportedTeacherSchedules(
  raw: any,
  periodsCount: number
): { schedules: Record<string, Record<string, any[]>>; dropped: number } {
  const maxPeriod = Math.max(1, Math.min(16, Math.floor(Number(periodsCount) || 7)));
  const schedules: Record<string, Record<string, any[]>> = {};
  let dropped = 0;
  if (!raw || typeof raw !== 'object') return { schedules, dropped };
  Object.entries(raw).forEach(([teacherId, rawSched]: [string, any]) => {
    if (!rawSched || typeof rawSched !== 'object' || Array.isArray(rawSched)) { dropped++; return; }
    const normDaySched: Record<string, any[]> = {};
    Object.entries(rawSched).forEach(([rawDayKey, periods]: [string, any]) => {
      const dayKey = normDayKey(rawDayKey); // R23R16: Arabic-digit day keys
      if (!dayKey || !Array.isArray(periods)) { dropped++; return; }
      const seen = new Set<number>();
      const rows: any[] = [];
      periods.forEach((row: any) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) { dropped++; return; }
        // R23R16: Arabic-digit periodNumber ('٣') dropped the row.
        const periodNumber = Math.floor(typeof row.periodNumber === 'string'
          ? Number(normalizeDigits(row.periodNumber.trim())) : Number(row.periodNumber));
        // Cross-fix P3-6: periodNumber:0 is the custom-session mirror
        // record syncCustomSessionMirrors writes — dropping it lost
        // every custom session on re-import. Keep 0 ONLY for
        // mirror-shaped rows (custom-time flag/source + valid times);
        // a bare 0 is still invalid. Mirrors dedupe by id, not period.
        const isCustomMirror = periodNumber === 0
          && (normBool(row.isCustomTime, false) || row.source === 'custom_timed_session')
          && isValidClockTime(row.startTime) && isValidClockTime(row.endTime);
        if (!Number.isFinite(periodNumber) || periodNumber > maxPeriod
          || (periodNumber < 1 && !isCustomMirror)) { dropped++; return; }
        if (periodNumber >= 1) {
          if (seen.has(periodNumber)) { dropped++; return; }
          seen.add(periodNumber);
        } else if (row.id && rows.some(r => r.id === row.id)) { dropped++; return; }
        rows.push(sanitizeImportedScheduleRow(row, periodNumber, dayKey));
      });
      normDaySched[dayKey] = [...(normDaySched[dayKey] || []), ...rows]
        .sort((a, b) => (a.periodNumber || 99) - (b.periodNumber || 99));
    });
    // R23R8: schedules['__proto__'] = … sets the prototype instead
    // of an own key — that teacher's imported schedule vanished
    // (and the result object's prototype was replaced).
    Object.defineProperty(schedules, teacherId, {
      value: normDaySched, enumerable: true, writable: true, configurable: true,
    });
  });
  return { schedules, dropped };
}

/**
 * Holds school statistics and breakdowns
 */
export interface SchoolTimeMetrics {
  totalPresenceMinutes: number; // Entire attendance block
  totalPeriodsMinutes: number;   // Combined active schedules/periods minutes
  freeMinutesInsideSchool: number; // Empty minutes (school presence minus classes)
  lessonsWithSubjectCount: number; // Scheduled non-empty lessons
}

/**
 * Sandbox 2026-12-22: deleting an HOD teacher removed the teacher,
 * their teacherSchedules entry and custom sessions — but NOT their
 * rows in the shared `schedule` mirror (rename cleaned it, delete
 * did not), so the deleted teacher kept appearing in the master
 * timetable / exports. One pure planner for the whole cascade;
 * attendance/visit/complaint history intentionally stays.
 */
export function planHodTeacherDeletion(
  settings: {
    teachers?: any[];
    teacherSchedules?: Record<string, any>;
    schedule?: Record<string, any[]>;
    customTimedSessions?: CustomTimedSession[];
  } | null | undefined,
  teacherId: string,
  hodIdentity?: HodLegacyIdentity,
): {
  teachers: any[];
  teacherSchedules: Record<string, any>;
  schedule: Record<string, any[]>;
  customTimedSessions: CustomTimedSession[];
} {
  const id = String(teacherId || '').trim();
  const teachers = (settings?.teachers || []).filter((t: any) => t?.id !== id);
  const teacherSchedules = { ...(settings?.teacherSchedules || {}) };
  delete teacherSchedules[id];
  const schedule: Record<string, any[]> = {};
  for (const [dayKey, rows] of Object.entries(settings?.schedule || {})) {
    schedule[dayKey] = (Array.isArray(rows) ? rows : [])
      .filter((r: any) => String(r?.teacherId || '').trim() !== id);
  }
  const knownIds = (settings?.teachers || []).map((t: any) => t?.id).filter(Boolean);
  const customTimedSessions = (settings?.customTimedSessions || [])
    .filter((cs) => !customSessionBelongsToTeacher(cs, id, knownIds, hodIdentity));
  return { teachers, teacherSchedules, schedule, customTimedSessions };
}
