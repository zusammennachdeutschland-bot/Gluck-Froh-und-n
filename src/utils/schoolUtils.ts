import { SchoolSettings, SchoolPeriodSettings, SchoolPeriodRecord, TeacherProfile, CustomTimedSession } from '../types';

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
  
  const scheduleObj = { ...DEFAULT_SCHOOL_SETTINGS.schedule, ...profile.schoolSettings.schedule };
  
  // Ensure stable IDs and source metadata are present for each record
  const migratedSchedule: Record<string, SchoolPeriodRecord[]> = {};
  for (const dayKey of Object.keys(scheduleObj)) {
    migratedSchedule[dayKey] = (scheduleObj[dayKey] || []).map(record => ({
      ...record,
      id: record.id || `school_${dayKey}_${record.periodNumber}`,
      source: record.source || 'school_schedule'
    }));
  }

  // Merge to ensure no missing keys
  return {
    ...profile.schoolSettings,
    presence: { ...DEFAULT_SCHOOL_SETTINGS.presence, ...profile.schoolSettings.presence },
    periodSettings: { 
      ...DEFAULT_SCHOOL_SETTINGS.periodSettings, 
      ...profile.schoolSettings.periodSettings,
      customDurations: profile.schoolSettings.periodSettings?.customDurations || {}
    },
    schedule: migratedSchedule,
    customTimedSessions: profile.schoolSettings.customTimedSessions || []
  };
}

/**
 * Parses time string "HH:MM" to minutes from midnight
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const parts = String(timeStr).split(':');
  const hours = Math.max(0, Math.min(23, parseInt(parts[0], 10) || 0));
  const minutes = Math.max(0, Math.min(59, parseInt(parts[1], 10) || 0));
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
  
  let currentMinutes = parseTimeToMinutes(firstPeriodStart || '08:00');
  const fallbackDuration = Number(defaultDuration) > 0 ? Number(defaultDuration) : 45;
  const count = Math.max(1, Math.min(16, Number(periodsCount) || 7));
  
  for (let i = 1; i <= count; i++) {
    // Check both number and string keys (e.g., 1 and "1")
    const rawVal = customDurations ? (customDurations[i] ?? (customDurations as any)[String(i)]) : undefined;
    const parsedVal = rawVal !== undefined && rawVal !== null && !isNaN(Number(rawVal)) ? Number(rawVal) : null;
    const isCustom = parsedVal !== null && parsedVal > 0;
    const duration = Math.min(240, isCustom ? parsedVal : fallbackDuration); // clamp typo durations
    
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
    const presence = settings?.presence?.[key];
    return presence ? !!presence.active : Number(key) <= 4;
  });
  return days.length > 0 ? days : ['0', '1', '2', '3', '4'];
}

/**
 * Review20 #3/#4/#5/#13: y-offsets for placing one tall canvas image
 * across consecutive PDF pages at full width (no vertical squash, no
 * clipped bottom). Each offset shifts the same image up by one page.
 */
export function pdfImageSliceOffsets(imageHeightMm: number, pageHeightMm: number): number[] {
  if (!(imageHeightMm > 0) || !(pageHeightMm > 0)) return [0];
  const pages = Math.max(1, Math.ceil((imageHeightMm - 0.5) / pageHeightMm));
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
    if (cs.dayKey !== dayKey) return false;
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
    if (cs.dayKey !== dayKey) return false;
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
    if (cs.dayKey !== dayKey) return false;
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

const isValidClockTime = (v: any): boolean =>
  typeof v === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(v.trim());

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
  if (row.isCustomTime === true) clean.isCustomTime = true;
  if (isValidClockTime(row.startTime)) clean.startTime = row.startTime.trim();
  if (isValidClockTime(row.endTime)) clean.endTime = row.endTime.trim();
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
    Object.entries(rawSched).forEach(([dayKey, periods]: [string, any]) => {
      if (!/^[0-6]$/.test(dayKey) || !Array.isArray(periods)) { dropped++; return; }
      const seen = new Set<number>();
      const rows: any[] = [];
      periods.forEach((row: any) => {
        if (!row || typeof row !== 'object' || Array.isArray(row)) { dropped++; return; }
        const periodNumber = Math.floor(Number(row.periodNumber));
        // Cross-fix P3-6: periodNumber:0 is the custom-session mirror
        // record syncCustomSessionMirrors writes — dropping it lost
        // every custom session on re-import. Keep 0 ONLY for
        // mirror-shaped rows (custom-time flag/source + valid times);
        // a bare 0 is still invalid. Mirrors dedupe by id, not period.
        const isCustomMirror = periodNumber === 0
          && (row.isCustomTime === true || row.source === 'custom_timed_session')
          && isValidClockTime(row.startTime) && isValidClockTime(row.endTime);
        if (!Number.isFinite(periodNumber) || periodNumber > maxPeriod
          || (periodNumber < 1 && !isCustomMirror)) { dropped++; return; }
        if (periodNumber >= 1) {
          if (seen.has(periodNumber)) { dropped++; return; }
          seen.add(periodNumber);
        } else if (row.id && rows.some(r => r.id === row.id)) { dropped++; return; }
        rows.push(sanitizeImportedScheduleRow(row, periodNumber, dayKey));
      });
      normDaySched[dayKey] = rows.sort((a, b) => (a.periodNumber || 99) - (b.periodNumber || 99));
    });
    schedules[teacherId] = normDaySched;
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
