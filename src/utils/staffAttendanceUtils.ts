import { 
  StaffAttendanceRecord, 
  StaffAttendanceType, 
  Teacher, 
  SchoolSettings, 
  StageManager, 
  StageSecretary 
} from '../types';
import { calculatePeriodsTimings, parseTimeToMinutes } from './schoolUtils';
import { isValidTimeString, normalizeDateToISO, parseTime } from './timeUtils';
import {
  isHodRecordDeleted,
  normalizeStaffAttendanceType as hodStaffType,
  normalizeAbsenceScope,
  normalizeAbsenceStatus,
} from './hodRecordUtils';

// R2-B 2026-12-21 (Team12 partial P3/P4): a legacy record date in
// variant form ('21.12.2026') compared lexicographically against ISO
// bounds — read as future/out-of-range in discipline + metrics.
// Normalize once; an unparseable date is '' (never a real day).
const recordIsoDate = (date?: string | null): string =>
  normalizeDateToISO(String(date || '')) || '';
// A clock time is usable only as a real time: fractional components
// ('8.5:30') parsed as 8:30-ish, AM/PM forms read as 0. parseTime
// honours 12-hour/Arabic forms; isValidTimeString rejects the rest.
const clockMinutes = (time?: string | null): number | null =>
  time && isValidTimeString(time) ? parseTime(time) : null;

/**
 * CROSS165-X2: legacy records carry upper-case type/scope values
 * ('ABSENCE' / 'LESSON_BASED') and the excuse flag in
 * absenceReasonType ('UNEXCUSED') instead of absenceStatus. The
 * HodHub profile card already honoured them (FIX165-D), but metrics,
 * discipline, absent-substitute and conflict checks compared only
 * lower-case — detailed report and profile disagreed, and a legacy
 * absent teacher could be offered as substitute / double-booked.
 * Normalize centrally here.
 */
// R23R34: these were lowercase-only — every Arabic/German type
// (تأخير/حضور متأخر/انصراف مبكر/verspätet), scope (حصص/يوم كامل)
// and excuse spelling (بدون عذر/معذور) counted nothing in metrics,
// discipline and the detailed modal, while HodHub/backup read them
// through hodRecordUtils. One shared reading; unknown values keep
// their raw lowercase form for the comparisons that expect it.
export function normalizeStaffAttendanceType(type?: string | null): string {
  const t = typeof type === 'string'
    ? type.trim().toLowerCase().replace(/[-\s]+/g, '_') : '';
  // Team12 real fix 2026-12-21: hodStaffType defaults EVERY unknown
  // value to 'absence', so a 'note'/corrupt row invented an absence +
  // violation + discipline hit, defeating the unknown-is-not-a-
  // violation rule above. Known absence spellings (backupEngine's
  // alias set) still read absence; late/early keep the shared hod
  // reading; anything else keeps its raw token and counts nowhere.
  if (['absence', 'absent', 'sick', 'sick_leave', 'غياب', 'غائب',
    'غائبة', 'إجازة_مرضية', 'مريض', 'مريضة', 'إجازة', 'اجازة',
    'abwesend', 'krank', 'urlaub', 'fehlend'].includes(t)) {
    return 'absence';
  }
  if (['تأخير_عن_الحصة', 'تأخر_عن_الطابور', 'تأخير_عن_الطابور'].includes(t)) {
    return 'late_arrival';
  }
  const known = hodStaffType(type);
  return known === 'absence' ? t : known;
}
export function normalizeStaffAttendanceScope(scope?: string | null): string {
  return normalizeAbsenceScope(scope)
    ?? String(scope || '').trim().toLowerCase();
}
export function normalizeStaffAttendanceAbsenceStatus(
  record: { absenceStatus?: string | null; absenceReasonType?: string | null } | null | undefined
): string {
  return normalizeAbsenceStatus(record?.absenceStatus)
    ?? normalizeAbsenceStatus(record?.absenceReasonType)
    ?? String(record?.absenceStatus || record?.absenceReasonType || '')
      .trim().toLowerCase();
}

/**
 * Calculates delay in minutes between scheduled and actual arrival time (HH:MM).
 */
export function calculateDelayMinutes(scheduled: string, actual: string): number {
  const scheduledTotal = clockMinutes(scheduled);
  const actualTotal = clockMinutes(actual);
  if (scheduledTotal === null || actualTotal === null) return 0;
  const diff = actualTotal - scheduledTotal;
  return diff > 0 ? diff : 0;
}

/**
 * Calculates lost minutes between scheduled departure and actual early leave time (HH:MM).
 */
export function calculateLostMinutes(scheduled: string, actual: string): number {
  const scheduledTotal = clockMinutes(scheduled);
  const actualTotal = clockMinutes(actual);
  if (scheduledTotal === null || actualTotal === null) return 0;
  const diff = scheduledTotal - actualTotal;
  return diff > 0 ? diff : 0;
}

/**
 * Calculates teacher discipline score out of 100 based on infractions.
 */
export function calculateTeacherDisciplineScore(
  records: StaffAttendanceRecord[],
  // Review20 fix2 (army25 #14): optional period scope — callers that
  // show a month/week score pass their range; future-dated records
  // never count toward today's score either way.
  range?: { from?: string; to?: string }
): number {
  const todayIso = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const activeRecords = (records || []).filter(r => {
    if (!r || isHodRecordDeleted(r)) return false; // R23R34 raw flag
    const iso = recordIsoDate(r.date);
    if (r.date && !iso) return false; // unparseable date: not a real day
    const from = recordIsoDate(range?.from) || range?.from;
    const to = recordIsoDate(range?.to) || range?.to;
    return (!iso || iso <= todayIso)
      && (!from || iso >= from)
      && (!to || (iso !== '' && iso <= to) || (!iso && !range?.from));
  });
  if (activeRecords.length === 0) return 100;

  let score = 100;
  for (const r of activeRecords) {
    const type = normalizeStaffAttendanceType(r.type);
    if (type === 'absence') {
      const unexcused = normalizeStaffAttendanceAbsenceStatus(r as any) === 'unexcused';
      if (normalizeStaffAttendanceScope(r.absenceScope) === 'lesson_based') {
        score -= unexcused ? 8 : 3;
      } else {
        score -= unexcused ? 15 : 5;
      }
    } else if (type === 'late_arrival') {
      // Review20 #11: a zero-minute "late" record is not a violation.
      const delay = r.delayMinutes || 0;
      if (delay > 0) score -= Math.min(15, 3 + Math.floor(delay / 15) * 2);
    } else if (type === 'early_leave') {
      const lost = r.lostMinutes || 0;
      if (lost > 0) score -= Math.min(15, 3 + Math.floor(lost / 20) * 2);
    }
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Standard stages in the education system.
 */
export const SYSTEM_STAGES = [
  { id: 'KG', nameAr: 'رياض أطفال (KG)', nameEn: 'Kindergarten (KG)' },
  { id: 'Primary', nameAr: 'المرحلة الابتدائية', nameEn: 'Primary Stage' },
  { id: 'Prep', nameAr: 'المرحلة الإعدادية', nameEn: 'Preparatory Stage' },
  { id: 'Secondary', nameAr: 'المرحلة الثانوية', nameEn: 'Secondary Stage' }
];

/**
 * Infers or returns the stage name for a given teacher based on existing system data.
 */
export function getTeacherStageName(
  teacher: Teacher, 
  schoolSettings?: SchoolSettings, 
  matchedManager?: StageManager
): string {
  if (teacher.stage) {
    // Team12: stored casing ("primary") never matched the canonical
    // stage filter ("Primary") and the teacher vanished from reports.
    const canonical = SYSTEM_STAGES.find(
      st => st.id.toLowerCase() === String(teacher.stage).trim().toLowerCase()
    );
    return canonical ? canonical.id : teacher.stage;
  }

  // Review20 fix2 (army25 #12): normalize dash variants once — a
  // hyphen-typed band ("1-3") must resolve like the en-dash form.
  const normBand = (s: string) => s.toLowerCase().replace(/[–—]/g, '-');
  if (matchedManager?.gradeBand) {
    const band = normBand(matchedManager.gradeBand);
    if (band.includes('kg') || band.includes('kindergarten')) return 'KG';
    if (band.includes('1-3') || band.includes('4-6') || band.includes('prim')) return 'Primary';
    if (band.includes('7-9') || band.includes('prep')) return 'Prep';
    if (band.includes('10-12') || band.includes('sec')) return 'Secondary';
    return matchedManager.gradeBand;
  }

  const classes = (teacher as any).assignedClasses || [];
  for (const c of classes) {
    const str = String(c).trim().toLowerCase();
    if (str.includes('kg')) return 'KG';
    // Bare class codes ("7A"/"10B") have no word boundary after the
    // grade digit — parse the leading grade number explicitly.
    const gradeMatch = str.match(/^(?:grade\s*)?(1[0-2]|[1-9])\s*[a-z]?$/) || str.match(/\bgrade\s*(1[0-2]|[1-9])\b/);
    if (gradeMatch) {
      const grade = Number(gradeMatch[1]);
      if (grade >= 10) return 'Secondary';
      if (grade >= 7) return 'Prep';
      return 'Primary';
    }
    if (/prim|p[1-6](?![0-9])/i.test(str)) return 'Primary';
    if (/prep|m[1-3](?![0-9])/i.test(str)) return 'Prep';
    if (/sec|g1[0-2](?![0-9])/i.test(str)) return 'Secondary';
  }

  // Team35: unknown stage is '', not Primary — the invented stage
  // leaked records/teachers into Primary filters and secretary routing.
  return '';
}

/**
 * Finds the Stage Secretary linked to a teacher or stage.
 */
export function getStageSecretary(
  stageName: string, 
  schoolSettings: SchoolSettings, 
  stageManagerId?: string
): StageSecretary | null {
  const secretaries = schoolSettings.stageSecretaries || [];
  if (secretaries.length === 0) return null;

  if (stageManagerId) {
    const found = secretaries.find(s => s.stageManagerId === stageManagerId);
    if (found) return found;
  }

  const managers = schoolSettings.stageManagers || [];
  const matchedManager = managers.find(m => {
    // Review20 fix2 (army25 #12): hyphen bands resolve too.
    const band = (m.gradeBand || '').toLowerCase().replace(/[–—]/g, '-');
    if (stageName === 'KG' && band.includes('kg')) return true;
    if (stageName === 'Primary' && (band.includes('1-3') || band.includes('4-6') || band.includes('prim'))) return true;
    if (stageName === 'Prep' && (band.includes('7-9') || band.includes('prep'))) return true;
    if (stageName === 'Secondary' && (band.includes('10-12') || band.includes('sec'))) return true;
    return false;
  });

  if (matchedManager) {
    const found = secretaries.find(s => s.stageManagerId === matchedManager.id);
    if (found) return found;
  }

  // S8-154: no stage match -> null. Returning the first secretary sent
  // the notification to the wrong stage's secretary.
  return null;
}

export interface ReplacementAssignment {
  periodNumber: number;
  className: string;
  replacementTeacherId?: string;
  replacementTeacherName?: string;
  /** Review16: teacher picked/cleared this by hand — regeneration keeps it. */
  manual?: boolean;
}

/**
 * Review16: teachers absent on a given date, from the saved attendance
 * records. Full-day absence blocks every period; a lesson-based absence
 * blocks only its own period. Returns teacherId -> blocked periods
 * (null = whole day).
 */
export function absentTeachersOnDate(
  schoolSettings: SchoolSettings | undefined,
  date: string | undefined,
  excludeRecordId?: string
): Map<string, Set<number> | null> {
  const blocked = new Map<string, Set<number> | null>();
  if (!date) return blocked;
  // R23R7: legacy variant dates ('21.12.2026') never equalled the ISO
  // query date, so an absent teacher was offered as a substitute.
  const queryIso = recordIsoDate(date) || date;
  for (const r of schoolSettings?.staffAttendanceRecords || []) {
    if (isHodRecordDeleted(r) || normalizeStaffAttendanceType(r.type) !== 'absence' || recordIsoDate(r.date) !== queryIso) continue;
    if (excludeRecordId && r.id === excludeRecordId) continue;
    if (normalizeStaffAttendanceScope(r.absenceScope) === 'lesson_based' && r.periodNumber) {
      const prev = blocked.get(r.teacherId);
      if (prev === null) continue; // already whole-day
      const set = prev || new Set<number>();
      set.add(Number(r.periodNumber));
      blocked.set(r.teacherId, set);
    } else {
      blocked.set(r.teacherId, null);
    }
  }
  return blocked;
}

/**
 * Checks whether a teacher is busy with a class during a specific period on a specific dayKey.
 */
export function isTeacherBusyInPeriod(
  teacherId: string,
  dayKey: string,
  periodNumber: number,
  schoolSettings?: SchoolSettings
): { isBusy: boolean; busyClassName?: string } {
  if (!schoolSettings || !teacherId) return { isBusy: false };

  const schedules = teacherId === 'hod'
    ? schoolSettings.schedule
    : schoolSettings.teacherSchedules?.[teacherId];

  const daySchedule = schedules?.[dayKey] || [];
  const found = daySchedule.find(
    (l: any) => l && Number(l.periodNumber) === Number(periodNumber) && (l.className || l.subjectName)
  );

  if (found) {
    return {
      isBusy: true,
      busyClassName: found.className || found.subjectName || 'حصة مجدولة'
    };
  }

  // Team35: custom timed sessions occupy the teacher too — they were
  // invisible here (mirror rows are periodNumber 0), so a teacher in
  // a custom session was suggested as a substitute for that period.
  const period = calculatePeriodsTimings(schoolSettings.periodSettings as any)
    .find(p => p.periodNumber === Number(periodNumber));
  if (period) {
    const pStart = parseTimeToMinutes(period.startTime);
    const pEnd = parseTimeToMinutes(period.endTime);
    const clash = (schoolSettings.customTimedSessions || []).find(cs =>
      cs.dayKey === dayKey
      && (cs.teacherId === teacherId || (teacherId === 'hod' && (!cs.teacherId || cs.teacherId === 'hod')))
      && parseTimeToMinutes(cs.startTime) < pEnd
      && parseTimeToMinutes(cs.endTime) > pStart);
    if (clash) {
      return { isBusy: true, busyClassName: clash.className || clash.subjectName || 'حصة مخصصة' };
    }
  }

  return { isBusy: false };
}

/**
 * Automatically suggests replacement teachers for the absent teacher's periods.
 * - Respects each candidate teacher's schedule to avoid period conflicts.
 * - Distributes replacement classes fairly among available teachers (one period each where possible).
 */
export function autoSuggestReplacements(
  absentTeacherId: string,
  dayKey: string,
  periods: Array<{ periodNumber: number; className: string }>,
  teachers: Teacher[],
  schoolSettings?: SchoolSettings,
  options: {
    /** YYYY-MM-DD of the absence — teachers absent that day are excluded. */
    date?: string;
    /** Record being edited, so its own absence doesn't block anyone. */
    excludeRecordId?: string;
    /** Current assignments; manual ones survive regeneration. */
    preserveManual?: ReplacementAssignment[];
  } = {}
): ReplacementAssignment[] {
  // Review16: never suggest a teacher who is absent that same day.
  const absentThatDay = absentTeachersOnDate(schoolSettings, options.date, options.excludeRecordId);
  const manualByPeriod = new Map<number, ReplacementAssignment>();
  for (const a of options.preserveManual || []) {
    if (a.manual) manualByPeriod.set(Number(a.periodNumber), a);
  }
  const eligibleTeachers = (teachers || []).filter(
    t => t && t.id !== absentTeacherId && t.isActive !== false && !isHodRecordDeleted(t) // R23R34 raw flag
  );
  // Team12: two classes in the SAME period could both be handed to
  // one substitute — track who already covers each period.
  const coveringPeriod = new Map<number, Set<string>>();

  const assignedCounts = new Map<string, number>();
  eligibleTeachers.forEach(t => assignedCounts.set(t.id, 0));
  // Review20 fix2 (army25 #14): fairness used to balance only within
  // one absence call, so list order picked the same substitute every
  // day. Seed counts from replacement assignments in the 14 days
  // before this absence.
  if (options.date) {
    const from = new Date(`${options.date}T00:00:00`);
    from.setDate(from.getDate() - 14);
    const fromIso = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
    for (const r of schoolSettings?.staffAttendanceRecords || []) {
      const rIso = recordIsoDate(r?.date);
      if (!r || isHodRecordDeleted(r) || !rIso || rIso < fromIso || rIso >= (recordIsoDate(options.date) || options.date)) continue;
      if (options.excludeRecordId && r.id === options.excludeRecordId) continue;
      const ids = (r.replacementAssignments || []).map(a => a.replacementTeacherId).filter(Boolean) as string[];
      if (ids.length === 0 && r.replacementTeacherId) ids.push(r.replacementTeacherId);
      ids.forEach(id => {
        if (assignedCounts.has(id)) assignedCounts.set(id, (assignedCounts.get(id) || 0) + 1);
      });
    }
  }

  return (periods || []).map(p => {
    // Review16: a manual choice for this period is kept as-is.
    const manual = manualByPeriod.get(Number(p.periodNumber));
    if (manual) {
      if (manual.replacementTeacherId) {
        const set = coveringPeriod.get(Number(p.periodNumber)) || new Set<string>();
        set.add(manual.replacementTeacherId);
        coveringPeriod.set(Number(p.periodNumber), set);
        assignedCounts.set(manual.replacementTeacherId, (assignedCounts.get(manual.replacementTeacherId) || 0) + 1);
      }
      return { ...manual, periodNumber: p.periodNumber, className: p.className };
    }
    // Find teachers who do not have a conflict in this period and are
    // not absent that day (whole day, or this period for lesson-based).
    const available = eligibleTeachers.filter(t => {
      if (coveringPeriod.get(Number(p.periodNumber))?.has(t.id)) return false;
      const blocked = absentThatDay.get(t.id);
      if (blocked === null) return false;
      if (blocked && blocked.has(Number(p.periodNumber))) return false;
      const { isBusy } = isTeacherBusyInPeriod(t.id, dayKey, p.periodNumber, schoolSettings);
      return !isBusy;
    });

    if (available.length === 0) {
      return {
        periodNumber: p.periodNumber,
        className: p.className,
        replacementTeacherId: '',
        replacementTeacherName: ''
      };
    }

    // Sort by fewest replacement assignments already given today
    available.sort((a, b) => {
      const countA = assignedCounts.get(a.id) || 0;
      const countB = assignedCounts.get(b.id) || 0;
      return countA - countB || String(a.name || '').localeCompare(String(b.name || ''));
    });

    const chosen = available[0];
    assignedCounts.set(chosen.id, (assignedCounts.get(chosen.id) || 0) + 1);
    const covering = coveringPeriod.get(Number(p.periodNumber)) || new Set<string>();
    covering.add(chosen.id);
    coveringPeriod.set(Number(p.periodNumber), covering);

    return {
      periodNumber: p.periodNumber,
      className: p.className,
      replacementTeacherId: chosen.id,
      replacementTeacherName: chosen.name
    };
  });
}

/**
 * Formats the absence replacement message exactly as requested by the user:
 * 
 * صباح الخير.....
 * النهاردة في غياب [اسم المدرس]
 * الاحتياطي هيبقى
 * [الفصل و رقم الحصة و جنبها المدرس إللي هيعوض مكان إللي غايب أو لو مفيش سيبها فاضية]
 */
export function formatAbsenceReplacementMessage(
  teacherName: string,
  replacements: ReplacementAssignment[]
): string {
  let msg = `صباح الخير.....\nالنهاردة في غياب ${teacherName || ''}\nالاحتياطي هيبقى\n`;

  if (!replacements || replacements.length === 0) {
    msg += `(لا توجد حصص مسجلة اليوم)`;
    return msg;
  }

  const lines = replacements.map(r => {
    const classStr = r.className ? `فصل ${r.className}` : '';
    const periodStr = `الحصة ${r.periodNumber}`;
    const prefix = [classStr, periodStr].filter(Boolean).join(' - ');
    const substitute = (r.replacementTeacherName || '').trim();

    if (substitute) {
      return `${prefix}: ${substitute}`;
    } else {
      return `${prefix}:`;
    }
  });

  msg += lines.join('\n');
  return msg;
}

/**
 * Formats notification messages for the Stage Secretary according to requirements:
 * Example 1: تم تسجيل غياب للمدرس أحمد محمد بتاريخ 03/09/2026.
 * Example 2: تم تسجيل تأخير صباحي للمدرس أحمد محمد بمقدار 20 دقيقة.
 * Example 3: تم تسجيل انصراف مبكر للمدرس أحمد محمد بمقدار 90 دقيقة.
 */
export function formatSecretaryNotification(
  type: StaffAttendanceType, 
  teacherName: string, 
  dateStr: string, 
  minutes?: number
): string {
  // Team12: legacy upper-case type fell through to the generic note;
  // unpadded dates and negative/NaN minutes printed as-is.
  const [y, m, d] = (recordIsoDate(dateStr) || String(dateStr || '')).split('-');
  const formattedDate = d && m && y
    ? `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`
    : String(dateStr || '');
  const safeMinutes = Number.isFinite(minutes) ? Math.max(0, Math.round(minutes as number)) : 0;
  const normalizedType = normalizeStaffAttendanceType(type);

  if (normalizedType === 'absence') {
    return `تم تسجيل غياب للمدرس ${teacherName} بتاريخ ${formattedDate}.`;
  }
  if (normalizedType === 'late_arrival') {
    return `تم تسجيل تأخير صباحي للمدرس ${teacherName} بمقدار ${safeMinutes} دقيقة.`;
  }
  if (normalizedType === 'early_leave') {
    return `تم تسجيل انصراف مبكر للمدرس ${teacherName} بمقدار ${safeMinutes} دقيقة.`;
  }
  return `تم تسجيل ملاحظة انضباط للمدرس ${teacherName} بتاريخ ${formattedDate}.`;
}

/**
 * Checks if a date string (YYYY-MM-DD) falls within the current week (Mon-Sun or Sun-Sat).
 */
/** F3: parse YYYY-MM-DD as a LOCAL calendar date; `new Date(str)`
 * is UTC midnight (previous evening west of UTC) and rolls
 * impossible dates (2026-02-31 -> Mar 3) into a real week/month. */
function parseCalendarDate(dateStr: string): Date | null {
  // R2-B: variant stored dates ('21.12.2026') are the same day.
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(recordIsoDate(dateStr));
  if (!m) return null;
  const target = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return target.getFullYear() === Number(m[1])
    && target.getMonth() === Number(m[2]) - 1
    && target.getDate() === Number(m[3]) ? target : null;
}

export function isDateInCurrentWeek(dateStr: string): boolean {
  if (!dateStr) return false;
  const target = parseCalendarDate(dateStr);
  if (!target) return false;

  const now = new Date();
  const day = now.getDay();
  // Saturday/Sunday adjust: start week on Saturday or Sunday
  const startOfWeek = new Date(now);
  startOfWeek.setDate(now.getDate() - day);
  startOfWeek.setHours(0, 0, 0, 0);

  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 6);
  endOfWeek.setHours(23, 59, 59, 999);

  return target >= startOfWeek && target <= endOfWeek;
}

/**
 * Checks if a date string falls within the current month.
 */
export function isDateInCurrentMonth(dateStr: string): boolean {
  if (!dateStr) return false;
  const target = parseCalendarDate(dateStr);
  if (!target) return false;
  const now = new Date();
  return target.getFullYear() === now.getFullYear() && target.getMonth() === now.getMonth();
}

export interface TeacherAttendanceStats {
  teacherId: string;
  teacherName: string;
  stageName: string;
  absences: number;
  unexcusedAbsences: number;
  excusedAbsences: number;
  lessonAbsences: number;
  lateArrivals: number;
  earlyLeaves: number;
  delayMinutes: number;
  lostMinutes: number;
  totalViolations: number;
  disciplineScore: number;
  records: StaffAttendanceRecord[];
}

export interface StaffAttendanceMetrics {
  // Weekly Metrics (for HOD Dashboard Compact Card)
  absencesThisWeek: number;
  lateArrivalsThisWeek: number;
  earlyLeavesThisWeek: number;
  teachersWithViolationsCount: number;
  averageAttendanceRate: number; // e.g. 96.5

  // Overall / Filtered Period Metrics
  totalAbsences: number;
  totalUnexcusedAbsences: number;
  totalLateArrivals: number;
  totalEarlyLeaves: number;
  totalDelayMinutes: number;
  totalLostHours: number;

  // Rankings
  teacherStats: TeacherAttendanceStats[];
  mostAbsentTeachers: { name: string; count: number }[];
  mostLateTeachers: { name: string; minutes: number; count: number }[];
  mostEarlyLeaveTeachers: { name: string; minutes: number; count: number }[];
}

/**
 * Review16: does a record belong to the selected stage? Records saved
 * without stageName used to pass EVERY stage filter; resolve the stage
 * from the teacher roster instead.
 */
export function recordMatchesStage(
  record: StaffAttendanceRecord,
  teachers: Teacher[],
  schoolSettings: SchoolSettings,
  stageFilter: string
): boolean {
  if (!stageFilter || stageFilter === 'all') return true;
  if (record.stageName) return record.stageName === stageFilter;
  const teacher = (teachers || []).find(t => t.id === record.teacherId);
  if (!teacher) return false;
  return getTeacherStageName(teacher, schoolSettings) === stageFilter;
}

/**
 * Computes full attendance and discipline metrics for HOD Dashboard, Weekly & Monthly Reports.
 */
export function calculateStaffAttendanceMetrics(
  allRecords: StaffAttendanceRecord[],
  teachers: Teacher[],
  schoolSettings: SchoolSettings,
  filterRange: 'this_week' | 'this_month' | 'all' = 'all',
  stageFilter: string = 'all',
  // FIX165-D (28 P2): explicit teacher scope (e.g. one stage manager's
  // supervised group). Without it, records of teachers outside the
  // passed roster still fed totals/rankings via the statsMap fallback
  // below. Omitted = historical behaviour (deleted teachers included).
  options?: { teacherIds?: Iterable<string> }
): StaffAttendanceMetrics {
  const scopedTeacherIds = options?.teacherIds ? new Set(options.teacherIds) : null;
  // Review20 fix2 (army25 #14): future-dated records must not count
  // in this-month/all totals or discipline scores today.
  const todayIso = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  const activeRecords = (allRecords || []).filter(r => {
    if (!r || isHodRecordDeleted(r)) return false; // R23R34 raw flag
    const iso = recordIsoDate(r.date);
    if (r.date && !iso) return false;
    return (!iso || iso <= todayIso) && (!scopedTeacherIds || scopedTeacherIds.has(r.teacherId));
  });

  // Filter records by time period
  const filteredRecords = activeRecords.filter(r => {
    if (!recordMatchesStage(r, teachers, schoolSettings, stageFilter)) {
      return false;
    }
    if (filterRange === 'this_week') {
      return isDateInCurrentWeek(r.date);
    }
    if (filterRange === 'this_month') {
      return isDateInCurrentMonth(r.date);
    }
    return true;
  });

  // Calculate current week metrics specifically for the compact card.
  // Review16: the stage filter must reach the week card too — it used to
  // read ALL records while the rest of the report was stage-filtered.
  const thisWeekRecords = activeRecords.filter(
    r => isDateInCurrentWeek(r.date) && recordMatchesStage(r, teachers, schoolSettings, stageFilter)
  );
  const weekAbsences = thisWeekRecords.filter(r => normalizeStaffAttendanceType(r.type) === 'absence').length;
  // Team12: zero-minute late/early and unknown-type records are not
  // violations (discipline score already says so) — the week card
  // and violator count must agree with it.
  const isViolation = (r: StaffAttendanceRecord): boolean => {
    const t = normalizeStaffAttendanceType(r.type);
    if (t === 'absence') return true;
    if (t === 'late_arrival') return Number.isFinite(r.delayMinutes) && (r.delayMinutes || 0) > 0;
    if (t === 'early_leave') return Number.isFinite(r.lostMinutes) && (r.lostMinutes || 0) > 0;
    return false;
  };
  const weekLate = thisWeekRecords.filter(r => normalizeStaffAttendanceType(r.type) === 'late_arrival' && isViolation(r)).length;
  const weekEarly = thisWeekRecords.filter(r => normalizeStaffAttendanceType(r.type) === 'early_leave' && isViolation(r)).length;
  const weekViolatorsSet = new Set(thisWeekRecords.filter(isViolation).map(r => r.teacherId));
  const weekTeachersWithViolations = weekViolatorsSet.size;

  // Review20 #2: the attendance rate must describe the SELECTED period,
  // not always the current week (it sits next to monthly/all-time totals
  // on screen, in print and in the WhatsApp summary).
  // Denominator: stage-filtered active teachers x active school days
  // already elapsed in the period (per presence settings, default
  // Sun-Thu). 'all' spans from the earliest record in range to today.
  // Numerator subtracts distinct teacher+date full-day absences only.
  const stageTeachers = (teachers || []).filter(
    t => t.isActive !== false &&
      // F3: the explicit teacher scope must shrink the attendance
      // denominator too — scoped absences over the whole roster
      // inflated the rate toward 100%.
      (!scopedTeacherIds || scopedTeacherIds.has(t.id)) &&
      (stageFilter === 'all' || getTeacherStageName(t, schoolSettings) === stageFilter)
  );
  const stageTeacherIds = new Set(stageTeachers.map(t => t.id));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let periodStart = new Date(today);
  if (filterRange === 'this_week') {
    periodStart.setDate(today.getDate() - today.getDay());
  } else if (filterRange === 'this_month') {
    periodStart.setDate(1);
  } else {
    // Pass2 #10: 'all' is capped to the last 366 days and only sane
    // dates count — one record dated 1026/2000 must not make the loop
    // run for millennia or dilute a recent absence rate to ~100%.
    const capStart = new Date(today);
    capStart.setDate(capStart.getDate() - 365);
    periodStart = capStart;
    const recordDates = filteredRecords
      // R23R7: variant stored dates count for the period start too.
      .map(r => recordIsoDate(r.date))
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d || ''))
      .sort();
    for (const ds of recordDates) {
      const [y, m, d] = ds.split('-').map(Number);
      const parsed = new Date(y, m - 1, d);
      if (isNaN(parsed.getTime()) || parsed.getFullYear() !== y || parsed.getMonth() !== m - 1 || parsed.getDate() !== d) continue;
      if (parsed >= capStart && parsed < today) { periodStart = parsed; break; }
      if (parsed >= today) { periodStart = today; break; }
    }
  }
  const elapsedSchoolDays: string[] = [];
  for (let d = new Date(periodStart), guard = 0; d <= today && guard <= 400; d.setDate(d.getDate() + 1), guard++) {
    const presence = schoolSettings?.presence?.[String(d.getDay())];
    const isActiveDay = presence ? presence.active : d.getDay() <= 4;
    if (!isActiveDay) continue;
    elapsedSchoolDays.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    );
  }
  const elapsedDaySet = new Set(elapsedSchoolDays);
  const possibleDays = stageTeachers.length * elapsedSchoolDays.length;
  const absentTeacherDays = new Set(
    filteredRecords
      .filter(r =>
        normalizeStaffAttendanceType(r.type) === 'absence' &&
        normalizeStaffAttendanceScope(r.absenceScope) !== 'lesson_based' &&
        stageTeacherIds.has(r.teacherId) &&
        // R23R7: raw variant date never hit the ISO elapsed-day set,
        // so the absence vanished from the attendance-rate numerator.
        elapsedDaySet.has(recordIsoDate(r.date))
      )
      .map(r => `${r.teacherId}|${recordIsoDate(r.date)}`)
  ).size;
  const averageAttendanceRate = possibleDays === 0
    ? 100
    : Math.min(100, Math.max(0, Math.round(((possibleDays - absentTeacherDays) / possibleDays) * 1000) / 10));

  // Period stats per teacher
  const statsMap = new Map<string, TeacherAttendanceStats>();

  // Initialize for all teachers
  teachers.forEach(t => {
    // F3: out-of-scope teachers got zero rows in a scoped report.
    if (scopedTeacherIds && !scopedTeacherIds.has(t.id)) return;
    if (stageFilter !== 'all' && getTeacherStageName(t, schoolSettings) !== stageFilter) return;
    statsMap.set(t.id, {
      teacherId: t.id,
      teacherName: t.name,
      stageName: t.stage || getTeacherStageName(t, schoolSettings),
      absences: 0,
      unexcusedAbsences: 0,
      excusedAbsences: 0,
      lessonAbsences: 0,
      lateArrivals: 0,
      earlyLeaves: 0,
      delayMinutes: 0,
      lostMinutes: 0,
      totalViolations: 0,
      disciplineScore: 100,
      records: []
    });
  });

  let totalAbsences = 0;
  let totalUnexcusedAbsences = 0;
  let totalLateArrivals = 0;
  let totalEarlyLeaves = 0;
  let totalDelayMinutes = 0;
  let totalLostMinutes = 0;

  filteredRecords.forEach(r => {
    let stat = statsMap.get(r.teacherId);
    if (!stat) {
      stat = {
        teacherId: r.teacherId,
        teacherName: r.teacherName,
        stageName: r.stageName || '',
        absences: 0,
        unexcusedAbsences: 0,
        excusedAbsences: 0,
        lessonAbsences: 0,
        lateArrivals: 0,
        earlyLeaves: 0,
        delayMinutes: 0,
        lostMinutes: 0,
        totalViolations: 0,
        disciplineScore: 100,
        records: []
      };
      statsMap.set(r.teacherId, stat);
    }

    stat.records.push(r);
    const recordType = normalizeStaffAttendanceType(r.type);
    const finiteMinutes = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0;
    if (
      recordType === 'absence' ||
      (recordType === 'late_arrival' && finiteMinutes(r.delayMinutes) > 0) ||
      (recordType === 'early_leave' && finiteMinutes(r.lostMinutes) > 0)
    ) {
      stat.totalViolations += 1;
    }
    if (recordType === 'absence') {
      totalAbsences += 1;
      stat.absences += 1;
      if (normalizeStaffAttendanceScope(r.absenceScope) === 'lesson_based') {
        stat.lessonAbsences += 1;
      }
      if (normalizeStaffAttendanceAbsenceStatus(r as any) === 'unexcused') {
        stat.unexcusedAbsences += 1;
        totalUnexcusedAbsences += 1;
      } else if (normalizeStaffAttendanceAbsenceStatus(r as any) === 'excused') {
        // Team35: an absence with no excuse flag is unknown, not excused.
        stat.excusedAbsences += 1;
      }
    } else if (recordType === 'late_arrival' && finiteMinutes(r.delayMinutes) > 0) {
      totalLateArrivals += 1;
      stat.lateArrivals += 1;
      // F3: corrupt negative minutes subtracted from the totals.
      // Team12: Infinity poisoned them outright.
      const delay = finiteMinutes(r.delayMinutes);
      stat.delayMinutes += delay;
      totalDelayMinutes += delay;
    } else if (recordType === 'early_leave' && finiteMinutes(r.lostMinutes) > 0) {
      totalEarlyLeaves += 1;
      stat.earlyLeaves += 1;
      const lost = finiteMinutes(r.lostMinutes);
      stat.lostMinutes += lost;
      totalLostMinutes += lost;
    }
  });

  // Calculate discipline score for each teacher based on their records
  statsMap.forEach(stat => {
    stat.disciplineScore = calculateTeacherDisciplineScore(stat.records);
  });

  // Sort teachers by total violations descending (Requirement 6: مع ترتيب المدرسين حسب عدد المخالفات)
  const teacherStats = Array.from(statsMap.values()).sort((a, b) => {
    if (b.totalViolations !== a.totalViolations) {
      return b.totalViolations - a.totalViolations;
    }
    return a.disciplineScore - b.disciplineScore;
  });

  const totalLostHours = Math.round(((totalDelayMinutes + totalLostMinutes) / 60) * 10) / 10;

  // Monthly Rankings (Requirement 7)
  const mostAbsentTeachers = teacherStats
    .filter(t => t.absences > 0)
    .sort((a, b) => b.absences - a.absences)
    .slice(0, 5)
    .map(t => ({ name: t.teacherName, count: t.absences }));

  const mostLateTeachers = teacherStats
    .filter(t => t.lateArrivals > 0)
    .sort((a, b) => b.delayMinutes - a.delayMinutes)
    .slice(0, 5)
    .map(t => ({ name: t.teacherName, minutes: t.delayMinutes, count: t.lateArrivals }));

  const mostEarlyLeaveTeachers = teacherStats
    .filter(t => t.earlyLeaves > 0)
    .sort((a, b) => b.lostMinutes - a.lostMinutes)
    .slice(0, 5)
    .map(t => ({ name: t.teacherName, minutes: t.lostMinutes, count: t.earlyLeaves }));

  return {
    absencesThisWeek: weekAbsences,
    lateArrivalsThisWeek: weekLate,
    earlyLeavesThisWeek: weekEarly,
    teachersWithViolationsCount: weekTeachersWithViolations,
    averageAttendanceRate,
    totalAbsences,
    totalUnexcusedAbsences,
    totalLateArrivals,
    totalEarlyLeaves,
    totalDelayMinutes,
    totalLostHours,
    teacherStats,
    mostAbsentTeachers,
    mostLateTeachers,
    mostEarlyLeaveTeachers
  };
}

/**
 * FIX165-D (28 P3): duplicate/contradictory same-day guard. Returns the
 * existing record that conflicts with `candidate`, or null.
 * - full-day absence conflicts with ANY same-day record for the teacher
 * - lesson absence conflicts with a full-day absence or a lesson
 *   absence in the same period (distinct periods are fine)
 * - late/early conflict with a full-day absence or a duplicate of
 *   themselves (late + early on one day is legitimate)
 * Editing a record whose key fields are unchanged is grandfathered, so
 * a pre-existing legacy duplicate can still be edited (e.g. its date
 * moved away) instead of trapping the user.
 */
export function findStaffAttendanceConflict(
  records: StaffAttendanceRecord[] | undefined,
  candidate: {
    id?: string;
    teacherId?: string;
    date?: string;
    type?: string;
    absenceScope?: string;
    periodNumber?: number;
  }
): StaffAttendanceRecord | null {
  if (!candidate.teacherId || !candidate.date || !candidate.type) return null;
  // CROSS165-X2: legacy upper-case stored values must conflict (and
  // grandfather) exactly like their lower-case equivalents.
  const candType = normalizeStaffAttendanceType(candidate.type);
  const candScope = normalizeStaffAttendanceScope(candidate.absenceScope);
  // R23R7: same-day means same calendar day in any stored spelling.
  const candIso = recordIsoDate(candidate.date) || candidate.date;
  const sameKey = (r: StaffAttendanceRecord) =>
    r.teacherId === candidate.teacherId && recordIsoDate(r.date) === candIso &&
    normalizeStaffAttendanceType(r.type) === candType &&
    (candType !== 'absence' ||
      (normalizeStaffAttendanceScope(r.absenceScope) || 'full_day') === (candScope || 'full_day')) &&
    (candScope !== 'lesson_based' ||
      Number(r.periodNumber) === Number(candidate.periodNumber));
  const isFullDayAbsence = (type?: string, scope?: string) =>
    normalizeStaffAttendanceType(type) === 'absence' && normalizeStaffAttendanceScope(scope) !== 'lesson_based';
  // Grandfather check first, regardless of list order.
  const self = candidate.id ? (records || []).find(r => r.id === candidate.id && !isHodRecordDeleted(r)) : undefined;
  if (self && sameKey(self)) return null;
  for (const r of records || []) {
    if (isHodRecordDeleted(r) || r.teacherId !== candidate.teacherId || recordIsoDate(r.date) !== candIso) continue;
    if (candidate.id && r.id === candidate.id) continue;
    if (isFullDayAbsence(candidate.type, candidate.absenceScope)) return r;
    if (isFullDayAbsence(r.type, r.absenceScope)) return r;
    if (candType === 'absence' && normalizeStaffAttendanceType(r.type) === 'absence' &&
        Number(r.periodNumber) === Number(candidate.periodNumber)) return r;
    if (candType !== 'absence' && normalizeStaffAttendanceType(r.type) === candType) return r;
  }
  return null;
}
