import { SchoolSettings, TeacherProfile, SchoolPeriodRecord } from '../types';
import { getSchoolSettings, calculatePeriodsTimings, CalculatedPeriod, customSessionBelongsToTeacher } from './schoolUtils';
import { formatLocalDate } from './timeUtils';
import { escapeIcsText, foldIcsLine, ICS_TIMEZONE } from './exportUtils';

/** Review20 pass3 learning #1: this is the HOD's PERSONAL calendar export —
 * customTimedSessions is a shared all-teacher store, so only positively-HOD
 * rows ('hod', no teacher, legacy profile id, or HOD name) may be exported.
 * Colleagues' sessions must not land in his calendar with reminders. */
export function hodOwnCustomSessions(
  settings: SchoolSettings | null | undefined,
  profile?: TeacherProfile | null,
) {
  return teacherOwnCustomSessions(settings, profile, undefined);
}

/** FIX165-D (06 P2): custom sessions of the EXPORTED teacher. A
 * per-teacher export used to merge the HOD's custom sessions into the
 * colleague's file and omit the colleague's own. No teacherId = HOD
 * (legacy identity rules apply only then). */
export function teacherOwnCustomSessions(
  settings: SchoolSettings | null | undefined,
  profile?: TeacherProfile | null,
  exportTeacherId?: string,
) {
  const knownTeacherIds = (settings?.teachers || []).map((t) => t.id);
  // Review21: explicit 'hod' is still the HOD — legacy identity applies.
  const hodIdentity = exportTeacherId && exportTeacherId !== 'hod' ? undefined : {
    legacyIds: [(profile as any)?.id],
    names: [settings?.hodName, profile?.displayName, (profile as any)?.name],
  };
  return (settings?.customTimedSessions || []).filter((cs) =>
    customSessionBelongsToTeacher(cs, exportTeacherId || 'hod', knownTeacherIds, hodIdentity));
}

/** Review20 #32: normalize '7:30' / '7:30 PM' / Arabic digits to HHMMSS.
 * The old replace(':','')+'00' produced 5-digit '73000' DTSTARTs. */
export function icsTimeHhMmSs(time?: string | null): string {
  // R23R9: Persian digits (۰-۹) too — only Arabic-Indic (٠-٩) were
  // normalized, so '۷:۳۰' exported as a midnight event.
  const raw = String(time || '').trim()
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0));
  // R23R11: single-digit minutes ('7:5') exported as midnight.
  // R23R16: German dot notation ('7.30') too, and invalid clock
  // values wrapped (25:99 -> 01:39, 7:60 -> 07:00) instead of
  // taking the midnight fallback.
  const m = raw.match(/(\d{1,2})[:.](\d{1,2})/);
  if (!m) return '000000';
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (mm > 59) return '000000';
  // Pass2 #7: JS \b is ASCII-only, so \bم\b never matched '7:30 م'.
  // Arabic markers: standalone ص/م token (attached or spaced), صباحًا/مساءً.
  // R23R11: dotted 'p.m.'/'a.m.' markers were missed (\bPM\b never
  // matches), exporting an afternoon session in the morning.
  // R23R17: German markers (nachmittags/abends/morgens/vormittags).
  // R23R18: ظهراً/عصراً/ليلاً/فجراً and mittags/nachts too.
  // R23R19: 'p.m' without trailing dot + colloquial day-parts.
  const isMidnight = /منتصف الليل|نص الليل/.test(raw);
  const isPm = !isMidnight && (/\bPM\b|\bp\.m\.?/i.test(raw) || /(?:^|[\s:\d])م(?=$|[\s.])/.test(raw) || /مساء|ظهر|ضهر|عصر|ليل|مغرب|عشا/.test(raw)
    || /\b(nachmittags|abends|mittags|nachts)\b/i.test(raw));
  const isAm = isMidnight || /\bAM\b|\ba\.m\.?/i.test(raw) || /(?:^|[\s:\d])ص(?=$|[\s.])/.test(raw) || /صباح|صبح|فجر/.test(raw)
    || /\b(morgens|vormittags)\b/i.test(raw);
  if ((isPm || isAm) ? (hh < 1 || hh > 12) : hh > 23) return '000000'; // R23R16
  if (isPm && hh < 12) hh += 12;
  if (isAm && hh === 12) hh = 0;
  return `${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`;
}

/** Review20 #27: TZID without a VTIMEZONE definition is read as
 * floating time by strict clients. Egypt: UTC+2, DST UTC+3 from the
 * last Friday of April to the last Thursday of October (since 2023). */
export const AFRICA_CAIRO_VTIMEZONE_LINES: string[] = [
  'BEGIN:VTIMEZONE',
  'TZID:Africa/Cairo',
  'BEGIN:DAYLIGHT',
  'DTSTART:19700424T000000',
  'RRULE:FREQ=YEARLY;BYMONTH=4;BYDAY=-1FR',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0300',
  'TZNAME:EEST',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'DTSTART:19701029T010000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1TH',
  'TZOFFSETFROM:+0300',
  'TZOFFSETTO:+0200',
  'TZNAME:EET',
  'END:STANDARD',
  'END:VTIMEZONE'
];

/** DTEND must be after DTSTART. Review21: a plausible overnight end
 * (23:30 -> 00:15, wrapped duration <= 12h) rolls to the NEXT date —
 * the old +45m wrap stayed on the start date, still before DTSTART,
 * so strict clients dropped the event. A typo end far before the
 * start (10:00 -> 09:00) keeps the +45m same-day fallback. */
export function icsEndAfterStart(startDT: string, endDT: string): string {
  if (endDT > startDT) return endDT;
  const m = startDT.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  const e = endDT.match(/^\d{8}T(\d{2})(\d{2})(\d{2})$/);
  if (!m) return endDT;
  const startMin = Number(m[4]) * 60 + Number(m[5]);
  if (e) {
    const endMin = Number(e[1]) * 60 + Number(e[2]);
    const wrapped = endMin + 1440 - startMin;
    if (endMin < startMin && wrapped <= 720) {
      const next = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1);
      const ymd = `${next.getFullYear()}${String(next.getMonth() + 1).padStart(2, '0')}${String(next.getDate()).padStart(2, '0')}`;
      return `${ymd}T${e[1]}${e[2]}${e[3]}`;
    }
  }
  const total = (startMin + 45) % 1440;
  const rolled = startMin + 45 >= 1440;
  const base = rolled
    ? (() => { const n = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1);
        return `${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, '0')}${String(n.getDate()).padStart(2, '0')}`; })()
    : `${m[1]}${m[2]}${m[3]}`;
  return `${base}T${String(Math.floor(total / 60)).padStart(2, '0')}${String(total % 60).padStart(2, '0')}${m[6]}`;
}

/** Review21: UIDs are emitted raw — a newline/control in an imported
 * custom-session id injected extra ICS property lines. */
export function sanitizeIcsUid(uid: string): string {
  return String(uid ?? '').replace(/[\s\x00-\x1F\x7F,;\\]/g, '_') || 'event@teacherassistant';
}

export interface SchoolIcsEventItem {
  uid: string;
  summary: string;
  description: string;
  location: string;
  startDT: string;
  endDT: string;
  rrule?: string;
  type: 'period' | 'presence';
  periodNumber?: number;
  dayKey: string;
  dateStr?: string;
}

export const DAY_KEY_TO_RRULE_BYDAY: Record<string, string> = {
  '0': 'SU',
  '1': 'MO',
  '2': 'TU',
  '3': 'WE',
  '4': 'TH',
  '5': 'FR',
  '6': 'SA',
};

/**
 * Calculates the date of the nearest matching day of week for startDT in recurring events
 */
export function getUpcomingDateForDayKey(dayKey: string, baseDate = new Date()): string {
  // R23R16: Arabic/Persian-digit dayKey ('٣') resolved to today.
  const parsed = parseInt(String(dayKey ?? '')
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x6f0)), 10);
  const targetDay = Number.isFinite(parsed) ? ((parsed % 7) + 7) % 7 : baseDate.getDay();
  const currentDay = baseDate.getDay();
  let diff = targetDay - currentDay;
  if (diff < 0) diff += 7;

  const targetDate = new Date(baseDate);
  targetDate.setDate(baseDate.getDate() + diff);

  const y = targetDate.getFullYear();
  const m = String(targetDate.getMonth() + 1).padStart(2, '0');
  const d = String(targetDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Builds ICS VEVENT string from a list of SchoolIcsEventItem objects
 */
export function formatIcsEventBlock(event: SchoolIcsEventItem, reminderMinutes = 15): string[] {
  const lines: string[] = [];
  lines.push('BEGIN:VEVENT');
  lines.push(`UID:${sanitizeIcsUid(event.uid)}`);
  // calendar #10: stable UID + recomputed DTSTART needs an advancing
  // SEQUENCE or re-imports are ignored as "not newer".
  lines.push(`SEQUENCE:${Math.floor(Date.now() / 1000)}`);
  lines.push(`DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`);
  // Review16: TZID=Africa/Cairo — floating times were read in whatever
  // zone the importing calendar assumed.
  lines.push(`DTSTART;TZID=${ICS_TIMEZONE}:${event.startDT}`);
  lines.push(`DTEND;TZID=${ICS_TIMEZONE}:${icsEndAfterStart(event.startDT, event.endDT)}`);

  if (event.rrule) {
    lines.push(`RRULE:${event.rrule}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(event.summary)}`);
  lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  if (event.location) {
    lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  }
  lines.push('CATEGORIES:SCHOOL,EDUCATION');

  // Reminders / Alarms
  // R23R11: a fractional reminder produced invalid TRIGGER:-PT15.5M
  // (strict clients drop the alarm/event); Infinity produced PTInfinityM.
  const reminderMins = Number.isFinite(reminderMinutes)
    ? Math.max(0, Math.min(10080, Math.round(reminderMinutes))) : 0;
  if (reminderMins > 0) {
    lines.push('BEGIN:VALARM');
    lines.push(`TRIGGER:-PT${reminderMins}M`);
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(event.summary)} in ${reminderMins} minutes`);
    lines.push('END:VALARM');
  }

  lines.push('END:VEVENT');
  return lines.map(foldIcsLine);
}

/**
 * Generates month-expanded school schedule ICS events for a specific month & year
 */
export function generateMonthlySchoolScheduleIcsEvents(
  schoolSettingsInput: SchoolSettings | null | undefined,
  year: number,
  monthIndex: number, // 0-11
  options: {
    includePresence?: boolean;
    language?: 'ar' | 'en' | 'de';
    reminderMinutes?: number;
    /** Pass3 learning #1: identifies legacy HOD custom sessions. */
    profile?: TeacherProfile | null;
    /** FIX165-D (06 P2): export this teacher's custom sessions, not HOD's. */
    exportTeacherId?: string;
  } = {}
): {
  events: SchoolIcsEventItem[];
  icsLines: string[];
  totalPeriodsCount: number;
  activeSchoolDaysCount: number;
} {
  const settings = schoolSettingsInput ? getSchoolSettings({ schoolSettings: schoolSettingsInput } as any) : getSchoolSettings(null);
  const lang = options.language || 'ar';
  const reminderMins = options.reminderMinutes !== undefined ? options.reminderMinutes : 15;
  const includePresence = options.includePresence ?? false;

  const periodsTimings = calculatePeriodsTimings(settings.periodSettings);
  const timingMap = new Map<number, CalculatedPeriod>();
  periodsTimings.forEach(p => timingMap.set(p.periodNumber, p));

  const events: SchoolIcsEventItem[] = [];
  const safeMonth = Math.max(0, Math.min(11, Math.floor(Number(monthIndex) || 0)));
  const daysInMonth = new Date(year, safeMonth + 1, 0).getDate();

  let activeSchoolDaysCount = 0;
  let totalPeriodsCount = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(year, safeMonth, day);
    const dayOfWeek = dateObj.getDay();
    const dayKey = String(dayOfWeek);

    const presence = settings.presence[dayKey];
    const isDayActive = presence ? presence.active : (['0', '1', '2', '3', '4'].includes(dayKey));
    if (!isDayActive) continue;

    activeSchoolDaysCount++;

    const yStr = String(year);
    const mStr = String(safeMonth + 1).padStart(2, '0');
    const dStr = String(day).padStart(2, '0');
    const dateStr = `${yStr}-${mStr}-${dStr}`;
    const cleanDate = `${yStr}${mStr}${dStr}`;

    // Optional School Presence Event
    if (includePresence && presence) {
      const arrivalClean = icsTimeHhMmSs(presence.arrivalTime || '07:30');
      const departureClean = icsTimeHhMmSs(presence.departureTime || '14:30');
      const presenceStartDT = `${cleanDate}T${arrivalClean}`;
      const presenceEndDT = `${cleanDate}T${departureClean}`;

      const presenceTitle = lang === 'ar' 
        ? `🏫 دوام المدرسة الأسبوعي (${presence.arrivalTime} - ${presence.departureTime})`
        : (lang === 'de' ? `🏫 Schulzeit (${presence.arrivalTime} - ${presence.departureTime})` : `🏫 School Day Presence (${presence.arrivalTime} - ${presence.departureTime})`);

      events.push({
        uid: `school_presence_${dateStr}@teacherassistant`,
        summary: presenceTitle,
        description: `School Day Attendance: ${presence.arrivalTime} - ${presence.departureTime}`,
        location: 'School',
        startDT: presenceStartDT,
        endDT: presenceEndDT,
        type: 'presence',
        dayKey,
        dateStr
      });
    }

    // School Periods for this day
    const seenPeriods = new Set<number>();
    const daySchedule = settings.schedule[dayKey] || [];
    daySchedule.forEach((record: SchoolPeriodRecord) => {
      if (!record.subjectName && !record.className) return;
      if (seenPeriods.has(record.periodNumber)) return; // duplicate UID
      seenPeriods.add(record.periodNumber);
      const timing = timingMap.get(record.periodNumber);
      if (!timing) return;

      totalPeriodsCount++;

      const cleanStartTime = icsTimeHhMmSs(timing.startTime);
      const cleanEndTime = icsTimeHhMmSs(timing.endTime);
      const startDT = `${cleanDate}T${cleanStartTime}`;
      const endDT = `${cleanDate}T${cleanEndTime}`;

      const subject = record.subjectName || (lang === 'ar' ? 'حصة مدرسية' : (lang === 'de' ? 'Unterricht' : 'School Lesson'));
      const cls = record.className ? `(${record.className})` : '';
      const periodLabel = lang === 'ar' ? `الحصة ${record.periodNumber}` : (lang === 'de' ? `Stunde ${record.periodNumber}` : `Period ${record.periodNumber}`);

      const summary = `🏫 ${subject} ${cls}`.trim();
      const descLines = [
        `School Period: ${record.periodNumber} (${timing.startTime} - ${timing.endTime})`,
        record.className ? `Class / Grade: ${record.className}` : '',
        record.subjectName ? `Subject: ${record.subjectName}` : '',
        record.notes ? `Notes / Room: ${record.notes}` : ''
      ].filter(Boolean);

      events.push({
        uid: `school_period_${dateStr}_p${record.periodNumber}@teacherassistant`,
        summary,
        description: descLines.join('\n'),
        location: record.notes ? `School - ${record.notes}` : 'School',
        startDT,
        endDT,
        type: 'period',
        periodNumber: record.periodNumber,
        dayKey,
        dateStr
      });
    });

    // S8-151: custom-timed sessions were only in the recurring export;
    // the monthly expansion dropped them entirely.
    const customSessions = teacherOwnCustomSessions(settings, options.profile, options.exportTeacherId).filter(cs => cs.dayKey === dayKey);
    const seenCustomIds = new Map<string, number>();
    customSessions.forEach((cs) => {
      totalPeriodsCount++;
      // Review21: duplicate session ids produced duplicate UIDs —
      // calendar clients silently dropped every copy after the first.
      // CrossC: key on the SANITIZED id — "a b" and "a_b" are
      // distinct raw ids that sanitize to the same UID.
      const seenKey = sanitizeIcsUid(cs.id);
      const seenCount = (seenCustomIds.get(seenKey) || 0) + 1;
      seenCustomIds.set(seenKey, seenCount);
      const uidSuffix = seenCount > 1 ? `_${seenCount}` : '';
      const cleanStartTime = icsTimeHhMmSs(cs.startTime);
      const cleanEndTime = icsTimeHhMmSs(cs.endTime);
      const subject = cs.subjectName || (lang === 'ar' ? 'حصة بتوقيت مخصص' : 'Custom Timed Session');
      const cls = cs.className ? `(${cs.className})` : '';
      const descLines = [
        `Custom Timed Session (${cs.startTime} - ${cs.endTime})`,
        cs.className ? `Class / Group: ${cs.className}` : '',
        cs.subjectName ? `Subject / Activity: ${cs.subjectName}` : '',
        cs.sessionType ? `Type: ${cs.sessionType}` : '',
        cs.room ? `Room: ${cs.room}` : '',
        cs.notes ? `Notes: ${cs.notes}` : ''
      ].filter(Boolean);
      events.push({
        uid: `school_custom_session_${dateStr}_${cs.id}${uidSuffix}@teacherassistant`,
        summary: `⏱️ ${subject} ${cls}`.trim(),
        description: descLines.join('\n'),
        location: cs.room ? `School - ${cs.room}` : 'School',
        startDT: `${cleanDate}T${cleanStartTime}`,
        endDT: `${cleanDate}T${cleanEndTime}`,
        type: 'period',
        dayKey,
        dateStr
      });
    });
  }

  const icsLines: string[] = [];
  events.forEach(evt => {
    icsLines.push(...formatIcsEventBlock(evt, reminderMins));
  });

  return {
    events,
    icsLines,
    totalPeriodsCount,
    activeSchoolDaysCount
  };
}

/**
 * Generates recurring school schedule ICS file (weekly recurring VEVENTs with RRULE)
 */
export function generateRecurringSchoolScheduleIcs(
  settingsInput: SchoolSettings | null | undefined,
  profile: TeacherProfile | null | undefined,
  options: {
    language?: 'ar' | 'en' | 'de';
    includePresence?: boolean;
    calendarName?: string;
    /** FIX165-D (06 P2): export this teacher's custom sessions, not HOD's. */
    exportTeacherId?: string;
  } = {}
): {
  icsContent: string;
  filename: string;
  periodsCount: number;
  activeDaysCount: number;
} {
  const settings = settingsInput ? getSchoolSettings({ schoolSettings: settingsInput } as any) : getSchoolSettings(profile);
  const lang = options.language || profile?.language || 'ar';
  const includePresence = options.includePresence ?? false;

  const periodsTimings = calculatePeriodsTimings(settings.periodSettings);
  const timingMap = new Map<number, CalculatedPeriod>();
  periodsTimings.forEach(p => timingMap.set(p.periodNumber, p));

  const calName = options.calendarName || (
    lang === 'ar' 
      ? 'جدول المدرسة الأسبوعي - Glück'
      : (lang === 'de' ? 'Stundenplan - Glück' : 'Weekly School Schedule - Glück')
  );

  const icsLines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Glück//School Schedule Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    foldIcsLine(`X-WR-CALNAME:${escapeIcsText(calName)}`),
    ...AFRICA_CAIRO_VTIMEZONE_LINES
  ];

  let periodsCount = 0;
  let activeDaysCount = 0;
  const seenRecurringCustomIds = new Map<string, number>();
  const now = new Date();

  Object.entries(settings.presence).forEach(([dayKey, presence]) => {
    if (!presence.active) return;
    activeDaysCount++;

    const byDay = DAY_KEY_TO_RRULE_BYDAY[dayKey] || 'MO';
    const firstOccurDate = getUpcomingDateForDayKey(dayKey, now);
    const cleanDate = firstOccurDate.replace(/-/g, '');

    // Optional weekly presence block
    if (includePresence) {
      const arrivalClean = icsTimeHhMmSs(presence.arrivalTime || '07:30');
      const departureClean = icsTimeHhMmSs(presence.departureTime || '14:30');
      const startDT = `${cleanDate}T${arrivalClean}`;
      const endDT = `${cleanDate}T${departureClean}`;

      const presenceTitle = lang === 'ar' 
        ? `🏫 دوام المدرسة الأسبوعي`
        : (lang === 'de' ? `🏫 Wöchentliche Schulzeit` : `🏫 Weekly School Day Presence`);

      const presenceEvt: SchoolIcsEventItem = {
        uid: `school_presence_rrule_${dayKey}@teacherassistant`,
        summary: presenceTitle,
        description: `Weekly school attendance: ${presence.arrivalTime} - ${presence.departureTime}`,
        location: 'School',
        startDT,
        endDT,
        rrule: `FREQ=WEEKLY;BYDAY=${byDay}`,
        type: 'presence',
        dayKey
      };
      icsLines.push(...formatIcsEventBlock(presenceEvt, 15));
    }

    // Weekly Period Events
    const seenPeriods = new Set<number>();
    const daySchedule = settings.schedule[dayKey] || [];
    daySchedule.forEach((record: SchoolPeriodRecord) => {
      if (!record.subjectName && !record.className) return;
      if (seenPeriods.has(record.periodNumber)) return; // duplicate UID
      seenPeriods.add(record.periodNumber);
      const timing = timingMap.get(record.periodNumber);
      if (!timing) return;

      periodsCount++;

      const cleanStartTime = icsTimeHhMmSs(timing.startTime);
      const cleanEndTime = icsTimeHhMmSs(timing.endTime);
      const startDT = `${cleanDate}T${cleanStartTime}`;
      const endDT = `${cleanDate}T${cleanEndTime}`;

      const subject = record.subjectName || (lang === 'ar' ? 'حصة مدرسية' : 'School Lesson');
      const cls = record.className ? `(${record.className})` : '';

      const summary = `🏫 ${subject} ${cls}`.trim();
      const descLines = [
        `School Period: ${record.periodNumber} (${timing.startTime} - ${timing.endTime})`,
        record.className ? `Class / Grade: ${record.className}` : '',
        record.subjectName ? `Subject: ${record.subjectName}` : '',
        record.notes ? `Notes / Room: ${record.notes}` : ''
      ].filter(Boolean);

      const periodEvt: SchoolIcsEventItem = {
        uid: `school_period_rrule_d${dayKey}_p${record.periodNumber}@teacherassistant`,
        summary,
        description: descLines.join('\n'),
        location: record.notes ? `School - ${record.notes}` : 'School',
        startDT,
        endDT,
        rrule: `FREQ=WEEKLY;BYDAY=${byDay}`,
        type: 'period',
        periodNumber: record.periodNumber,
        dayKey
      };

      icsLines.push(...formatIcsEventBlock(periodEvt, 15));
    });

    // Custom Timed Sessions Events
    const customSessions = teacherOwnCustomSessions(settings, profile, options.exportTeacherId).filter(cs => cs.dayKey === dayKey);
    customSessions.forEach((cs) => {
      periodsCount++;
      // CrossC: sanitized-id key, as in the monthly generator.
      const seenKey = sanitizeIcsUid(cs.id);
      const seenCount = (seenRecurringCustomIds.get(seenKey) || 0) + 1;
      seenRecurringCustomIds.set(seenKey, seenCount);
      const uidSuffix = seenCount > 1 ? `_${seenCount}` : '';

      const cleanStartTime = icsTimeHhMmSs(cs.startTime);
      const cleanEndTime = icsTimeHhMmSs(cs.endTime);
      const startDT = `${cleanDate}T${cleanStartTime}`;
      const endDT = `${cleanDate}T${cleanEndTime}`;

      const subject = cs.subjectName || (lang === 'ar' ? 'حصة بتوقيت مخصص' : 'Custom Timed Session');
      const cls = cs.className ? `(${cs.className})` : '';

      const summary = `⏱️ ${subject} ${cls}`.trim();
      const descLines = [
        `Custom Timed Session (${cs.startTime} - ${cs.endTime})`,
        cs.className ? `Class / Group: ${cs.className}` : '',
        cs.subjectName ? `Subject / Activity: ${cs.subjectName}` : '',
        cs.sessionType ? `Type: ${cs.sessionType}` : '',
        cs.room ? `Room: ${cs.room}` : '',
        cs.notes ? `Notes: ${cs.notes}` : ''
      ].filter(Boolean);

      const customEvt: SchoolIcsEventItem = {
        uid: `school_custom_session_rrule_${cs.id}${uidSuffix}@teacherassistant`,
        summary,
        description: descLines.join('\n'),
        location: cs.room ? `School - ${cs.room}` : 'School',
        startDT,
        endDT,
        rrule: `FREQ=WEEKLY;BYDAY=${byDay}`,
        type: 'period',
        dayKey
      };

      icsLines.push(...formatIcsEventBlock(customEvt, 15));
    });
  });

  icsLines.push('END:VCALENDAR');

  const icsContent = icsLines.join('\r\n');
  const filename = `school_schedule_${formatLocalDate(now)}.ics`;

  return {
    icsContent,
    filename,
    periodsCount,
    activeDaysCount
  };
}
