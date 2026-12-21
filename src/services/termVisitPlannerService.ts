import { 
  SchoolSettings, VisitRecord, Teacher, SchoolPeriodRecord,
  PlannedVisitRecord, TermVisitRequirement, TermVisitPlannerSettings, VisitPlannerStatus
} from '../types';
import { calculatePeriodsTimings, parseTimeToMinutes, getSchoolSettings } from '../utils/schoolUtils';
import { normalizeClassCode } from '../utils/classNormalizer';
import { formatLocalDate, normalizeDateToISO, parseLocalDate } from '../utils/timeUtils';

export interface GenerationResult {
  settings: TermVisitPlannerSettings;
  plannedVisits: PlannedVisitRecord[];
  requirements: TermVisitRequirement[];
  summary: {
    totalRequirements: number;
    completedCount: number;
    plannedCount: number;
    rescheduledCount: number;
    cancelledCount: number;
    unscheduledCount: number;
    coveragePercentage: number;
  };
  conflicts: Array<{ teacherName: string; className: string; reason: string }>;
}

const WEEKDAY_NAMES_AR: Record<string, string> = {
  '0': 'الأحد',
  '1': 'الإثنين',
  '2': 'الثلاثاء',
  '3': 'الأربعاء',
  '4': 'الخميس',
  '5': 'الجمعة',
  '6': 'السبت'
};

const WEEKDAY_NAMES_EN: Record<string, string> = {
  '0': 'Sunday',
  '1': 'Monday',
  '2': 'Tuesday',
  '3': 'Wednesday',
  '4': 'Thursday',
  '5': 'Friday',
  '6': 'Saturday'
};

/**
 * Gets default term dates if not provided
 */
export function getDefaultTermDates(currentTerm?: string, now: Date = new Date()): { startDate: string; endDate: string; term: string } {
  const year = now.getFullYear();
  const month = now.getMonth(); // 0-11
  // Review20 fix2 (army25 #4): strip years first — "Term 1 2026" contains
  // a "2" (and "2026/2027" both digits) and was read as Term 2.
  const label = String(currentTerm || '').replace(/20\d\d/g, ' ');
  const wantsTerm2 = /(^|\D)2(\D|$)|ثاني|ثان/.test(label) && !/(^|\D)1(\D|$)|اول|أول/.test(label);
  const wantsTerm1 = /(^|\D)1(\D|$)|اول|أول/.test(label) && !wantsTerm2;
  // Season containing today; Jun-Aug is summer break -> next Term 1.
  const seasonTerm2 = month >= 1 && month <= 4;
  const term2 = wantsTerm2 || (!wantsTerm1 && seasonTerm2);
  if (term2) {
    // Feb-May of the school year containing today (Sep-Dec -> next Feb).
    const y = month >= 8 ? year + 1 : year;
    return { term: currentTerm || 'الفصل الدراسي الثاني', startDate: `${y}-02-01`, endDate: `${y}-05-31` };
  }
  // Term 1: Sep 15 to Jan 25 of the FOLLOWING year. The old code used the
  // same year for both, so Sep-Dec produced endDate < startDate and an
  // empty planner. Feb-Aug asking for Term 1 means the upcoming September.
  const startYear = month === 0 ? year - 1 : year;
  return {
    term: currentTerm || 'الفصل الدراسي الأول',
    startDate: `${startYear}-09-15`,
    endDate: `${startYear + 1}-01-25`
  };
}

/** Repair a persisted/configured range: empty/invalid -> defaults;
 * inverted (incl. the old Sep->Jan same-year bug already saved on
 * devices) -> corrected instead of an forever-empty plan. */
export function normalizeTermDateRange(
  startRaw?: string, endRaw?: string, currentTerm?: string
): { startDate: string; endDate: string } {
  const defaults = getDefaultTermDates(currentTerm);
  let startDate = normalizeDateToISO(String(startRaw || '')) || '';
  let endDate = normalizeDateToISO(String(endRaw || '')) || '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) startDate = defaults.startDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate)) endDate = defaults.endDate;
  if (startDate > endDate) {
    const [sy, sm] = startDate.split('-').map(Number);
    const [ey, em, ed] = endDate.split('-').map(Number);
    if (sy === ey && sm >= 9 && em === 1) {
      endDate = `${ey + 1}-01-${String(ed).padStart(2, '0')}`;
    } else {
      [startDate, endDate] = [endDate, startDate];
    }
  }
  return { startDate, endDate };
}

/**
 * Helper to normalize class codes for matching (e.g. "5A", "Grade 5 - 5A", "Grade 5")
 */
export function isMatchingClass(classA?: string, classB?: string): boolean {
  if (!classA || !classB) return false;
  const cleanA = classA.trim().toLowerCase();
  const cleanB = classB.trim().toLowerCase();
  if (cleanA === cleanB) return true;

  const normA = normalizeClassCode(classA);
  const normB = normalizeClassCode(classB);
  if (normA && normB) {
    return normA.toLowerCase() === normB.toLowerCase();
  }

  return false;
}

/**
 * F3: does a custom timed session occupy a period? Start-only
 * matching missed sessions spanning into later periods — a teacher
 * (or the HOD) in a 08:10–09:40 session looked free/teaching-less
 * in P2. Overlap counts, with the existing 10-minute early-start
 * tolerance; an end at/before start falls back to start-only.
 */
function customSessionOverlapsPeriod(
  cs: { startTime?: string; endTime?: string },
  period: { startTime: string; endTime: string }
): boolean {
  const start = parseTimeToMinutes(cs.startTime || '');
  const end = parseTimeToMinutes(cs.endTime || '');
  const pStart = parseTimeToMinutes(period.startTime);
  const pEnd = parseTimeToMinutes(period.endTime);
  if (start >= pStart - 10 && start < pEnd) return true;
  return end > start && start < pEnd && end > pStart;
}

/**
 * Main Deterministic Term Visit Schedule Generator & Reconciler
 */
export function generateTermVisitPlan(
  schoolSettingsRaw: SchoolSettings,
  hodLessons: any[] = [],
  customPlannerSettings?: Partial<TermVisitPlannerSettings>
): GenerationResult {
  const schoolSettingsObj = (schoolSettingsRaw as any)?.schoolSettings || schoolSettingsRaw || {};
  const schoolSettings = getSchoolSettings({ schoolSettings: schoolSettingsObj } as any);
  const periodTimings = calculatePeriodsTimings(schoolSettings.periodSettings);
  const periodsCount = periodTimings.length || 7;

  // Preserve arrays and records if directly on schoolSettingsRaw
  const teachers = schoolSettingsRaw?.teachers || schoolSettings.teachers || [];
  const teacherSchedules = schoolSettingsRaw?.teacherSchedules || schoolSettings.teacherSchedules || {};
  
  // Combine all sources of visit records (visitRecords, hodVisits) to ensure zero data loss
  const rawVisits = [
    ...(schoolSettingsRaw?.visitRecords || schoolSettings.visitRecords || []),
    ...((schoolSettingsRaw as any)?.hodVisits || (schoolSettings as any)?.hodVisits || [])
  ];
  const visitMap = new Map<string, any>();
  const seenVisitSlots = new Set<string>();
  rawVisits.forEach(v => {
    if (v && typeof v === 'object') {
      // Team35: the same visit mirrored in visitRecords AND hodVisits
      // under different ids double-counted as two completed visits.
      // Same teacher+class+date+period is one observation.
      const period = String(v.periodNumber ?? '').trim();
      const slotKey = period
        ? `${v.teacherId || v.teacherName || ''}|${normalizeClassCode(String(v.className || v.gradeClass || v.class || '')).toLowerCase()}|${String(v.visitedDate || v.date || v.visitedAt || '').split('T')[0]}|${period}`
        : '';
      if (slotKey && seenVisitSlots.has(slotKey)) return;
      if (slotKey) seenVisitSlots.add(slotKey);
      const key = v.id || `${v.teacherId || v.teacherName}_${v.className || v.gradeClass}_${v.visitedDate || v.date || v.visitedAt}`;
      visitMap.set(key, v);
    }
  });
  const historicalVisits = Array.from(visitMap.values());
  const customTimedSessions = schoolSettingsRaw?.customTimedSessions || schoolSettings.customTimedSessions || [];

  // 1. Resolve Term & Dates
  const defaultDates = getDefaultTermDates(schoolSettingsRaw?.currentTerm || schoolSettings.currentTerm);
  const existingSettings = schoolSettingsRaw?.termVisitPlannerSettings || schoolSettings.termVisitPlannerSettings;

  const term = customPlannerSettings?.term || existingSettings?.term || defaultDates.term;
  const { startDate, endDate } = normalizeTermDateRange(
    customPlannerSettings?.startDate || existingSettings?.startDate,
    customPlannerSettings?.endDate || existingSettings?.endDate,
    term
  );
  const rawWorkingDays = customPlannerSettings?.workingDays || existingSettings?.workingDays || ['0', '1', '2', '3', '4'];
  const workingDays = Array.from(new Set((Array.isArray(rawWorkingDays) ? rawWorkingDays : [])
    .map(d => String(d)).filter(d => /^[0-6]$/.test(d))));
  if (workingDays.length === 0) workingDays.push('0', '1', '2', '3', '4');
  const visitsPerTeacherPerClass = Math.max(1, Math.min(5,
    Math.floor(Number(customPlannerSettings?.visitsPerTeacherPerClass || existingSettings?.visitsPerTeacherPerClass) || 1)));

  // 2. Identify All Teachers & Their Assigned Classes/Sections
  const activeTeachers = teachers.filter(t => t.isActive && !t.isHod);

  // Build requirements for each teacher + class pair
  const requirementsMap = new Map<string, TermVisitRequirement>();

  activeTeachers.forEach(teacher => {
    const tSchedule = teacherSchedules[teacher.id] || {};
    const classesSet = new Set<string>();

    // Check standard teacher schedule
    Object.keys(tSchedule).forEach(dayKey => {
      const records = tSchedule[dayKey] || [];
      records.forEach(rec => {
        if (rec.className && rec.className.trim()) {
          classesSet.add(rec.className.trim());
        }
      });
    });

    // Check custom timed sessions for teacher
    customTimedSessions.forEach(cs => {
      if (cs.teacherId === teacher.id && cs.className && cs.className.trim()) {
        classesSet.add(cs.className.trim());
      }
    });

    // Create a requirement item per teacher-class
    const seenClassKeys = new Set<string>();
    classesSet.forEach(className => {
      // '5A' and 'Grade 5 - 5A' are one requirement, not two.
      const classKey = normalizeClassCode(className).toLowerCase();
      if (seenClassKeys.has(classKey)) return;
      seenClassKeys.add(classKey);
      const reqId = `req_${teacher.id}_${className.replace(/\s+/g, '_')}`;
      requirementsMap.set(reqId, {
        id: reqId,
        teacherId: teacher.id,
        teacherName: teacher.name,
        gradeClass: className,
        requiredVisitsCount: visitsPerTeacherPerClass,
        completedVisitsCount: 0,
        plannedVisitsCount: 0,
        isSatisfied: false,
        availableSlotCount: 0
      });
    });
  });

  // 3. Reconcile Historical Visit Records (Source of Truth)
  const isSameTerm = (termA?: string, termB?: string): boolean => {
    if (!termA || !termB) return true;
    const cleanA = termA.trim().toLowerCase();
    const cleanB = termB.trim().toLowerCase();
    if (cleanA === cleanB) return true;

    // Review20 fix2 (army25 #4): ordinal from a bounded token after
    // stripping years — "الفصل الأول 2026/2027" was both term 1 AND 2,
    // so completed visits silently failed the term match.
    const ord = (s: string) => {
      const noYear = s.replace(/20\d\d/g, ' ');
      return {
        one: /(^|\D)1(\D|$)|اول|أول/.test(noYear),
        two: /(^|\D)2(\D|$)|ثاني|ثان/.test(noYear),
      };
    };
    const { one: isA1, two: isA2 } = ord(cleanA);
    const { one: isB1, two: isB2 } = ord(cleanB);

    if (isA1 && isB2) return false;
    if (isA2 && isB1) return false;

    // Check year annotations like "(Old Year)" or different year numbers
    const matchYearA = cleanA.match(/\b(20\d\d)\b/);
    const matchYearB = cleanB.match(/\b(20\d\d)\b/);
    if (matchYearA && matchYearB && matchYearA[1] !== matchYearB[1]) {
      return false;
    }
    if (cleanA.includes('old year') !== cleanB.includes('old year')) {
      return false;
    }

    return true;
  };

  const termVisits = historicalVisits.filter(v => {
    if (!v) return false;

    // Exclude cancelled visits
    const statusLower = ((v as any).status || '').toString().toLowerCase();
    if (statusLower.includes('cancel') || statusLower.includes('ملغ')) return false;

    const vDate = v.visitedDate || v.date || v.visitedAt || (v as any).createdAt;

    // Date range check
    let hasDate = false;
    let withinTermDates = true;
    if (vDate) {
      const dateStr = String(vDate).split('T')[0];
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        hasDate = true;
        withinTermDates = dateStr >= startDate && dateStr <= endDate;
      }
    }

    if (hasDate) {
      // If a specific date is recorded, it MUST fall within the term date range
      if (!withinTermDates) return false;
      // If term is also explicitly specified, it must not conflict with current term
      if (v.term && !isSameTerm(v.term, term)) return false;
      return true;
    }

    // No date recorded: rely on term matching
    return isSameTerm(v.term, term);
  });

  // Mark completed requirements
  termVisits.forEach(v => {
    const vClass = v.className || v.gradeClass || v.class;
    const vTeacherId = v.teacherId;
    const vTeacherName = (v.teacherName || '').toString().trim().toLowerCase();

    requirementsMap.forEach(req => {
      const reqTeacherName = (req.teacherName || '').toString().trim().toLowerCase();
      // Id is authoritative when present; name match must be exact —
      // substring matching credited 'Ahmed' visits to 'Ahmed Samy'.
      const teacherMatches = vTeacherId
        ? req.teacherId === vTeacherId
        : !!(vTeacherName && reqTeacherName && vTeacherName === reqTeacherName);

      if (teacherMatches && isMatchingClass(req.gradeClass, vClass)) {
        req.completedVisitsCount += 1;
        if (req.completedVisitsCount >= req.requiredVisitsCount) {
          req.isSatisfied = true;
        }
      }
    });
  });

  // 3b. Preserve user-decided visits across regeneration. Manual picks,
  // reschedules and cancellations are saved into
  // termVisitPlannerSettings.plannedVisits, but regeneration used to
  // rebuild from scratch and silently drop every one of them.
  const teacherNameById = new Map(teachers.map((t: any) => [t.id, t.name]));
  const visitSlotKey = (teacherId: string, gradeClass: string, date: string, period: number) =>
    `${teacherId}|${normalizeClassCode(gradeClass || '').toLowerCase()}|${date}|${period}`;
  const preservedVisits: PlannedVisitRecord[] = [];
  const preservedIds = new Set<string>();
  const preservedSlotKeys = new Set<string>();
  const cancelledSlotKeys = new Set<string>();
  ((existingSettings?.plannedVisits || []) as PlannedVisitRecord[]).forEach(v => {
    if (!v || typeof v !== 'object') return;
    const userDecided = v.isManualOverride || v.status === 'rescheduled' || v.status === 'cancelled'
      || String(v.id || '').startsWith('manual_');
    if (!userDecided) return;
    if (v.term && !isSameTerm(v.term, term)) return;
    const date = normalizeDateToISO(String(v.date || '')) || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !v.teacherId || !v.gradeClass) return;
    // FIX165-D (06 P2): a preserved visit outside the (possibly
    // narrowed) term range must not satisfy a requirement, block a
    // slot, or be emitted into the plan/export.
    if (date < startDate || date > endDate) return;
    const periodNumber = Math.max(1, Math.floor(Number(v.periodNumber) || 1));
    const key = visitSlotKey(v.teacherId, v.gradeClass, date, periodNumber);
    if ((v.id && preservedIds.has(v.id)) || preservedSlotKeys.has(key)) return;
    if (v.id) preservedIds.add(v.id);
    preservedSlotKeys.add(key);
    if (v.status === 'cancelled') cancelledSlotKeys.add(key);
    if (v.rescheduledFromDate && v.rescheduledFromPeriod) {
      cancelledSlotKeys.add(visitSlotKey(v.teacherId, v.gradeClass,
        normalizeDateToISO(String(v.rescheduledFromDate)) || v.rescheduledFromDate,
        Math.floor(Number(v.rescheduledFromPeriod) || 1)));
    }
    const dayObj = parseLocalDate(date);
    const dayKey = isNaN(dayObj.getTime()) ? String(v.dayKey || '0') : dayObj.getDay().toString();
    preservedVisits.push({
      ...v, date, periodNumber, dayKey,
      teacherName: v.teacherName || teacherNameById.get(v.teacherId) || '',
      weekdayNameAr: WEEKDAY_NAMES_AR[dayKey], weekdayNameEn: WEEKDAY_NAMES_EN[dayKey],
      isManualOverride: true
    });
  });
  // Preserved planned/rescheduled visits count toward their requirement,
  // so auto-scheduling does not duplicate a visit the user already set.
  preservedVisits.forEach(v => {
    if (v.status === 'cancelled') return;
    requirementsMap.forEach(req => {
      if (req.teacherId === v.teacherId && isMatchingClass(req.gradeClass, v.gradeClass)) {
        req.plannedVisitsCount += 1;
      }
    });
  });
  const remainingFor = (req: TermVisitRequirement) =>
    Math.max(0, req.requiredVisitsCount - req.completedVisitsCount - req.plannedVisitsCount);

  // 4. Build List of Term Working Dates
  const termDates: Array<{ dateStr: string; dayKey: string; weekIndex: number }> = [];
  const startIso = normalizeDateToISO(startDate) || startDate;
  const endIso = normalizeDateToISO(endDate) || endDate;
  const start = parseLocalDate(startIso);
  const end = parseLocalDate(endIso);
  start.setHours(12, 0, 0, 0);
  end.setHours(12, 0, 0, 0);

  if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && startIso <= endIso) {
    const curr = new Date(start);
    curr.setHours(12, 0, 0, 0);
    let weekCounter = 0;
    let prevWeekNum = -1;

    while (formatLocalDate(curr) <= endIso) {
      const dayKey = curr.getDay().toString();
      const dateStr = formatLocalDate(curr);

      // Track calendar week index using exact calendar days so DST transitions cannot drift week boundaries
      const jan1 = new Date(curr.getFullYear(), 0, 1);
      const dayOfYear = Math.round(
        (Date.UTC(curr.getFullYear(), curr.getMonth(), curr.getDate()) - Date.UTC(curr.getFullYear(), 0, 1)) / 86400000
      );
      const weekNum = Math.ceil((dayOfYear + jan1.getDay() + 1) / 7);
      if (prevWeekNum !== -1 && weekNum !== prevWeekNum) {
        weekCounter++;
      }
      prevWeekNum = weekNum;

      if (workingDays.includes(dayKey)) {
        termDates.push({ dateStr, dayKey, weekIndex: weekCounter });
      }

      curr.setDate(curr.getDate() + 1);
    }
  }

  // 5. Build HOD Busy Slots Set: `${dateStr}_${periodNumber}`
  const hodBusySlots = new Set<string>();
  const hodSchedule = schoolSettingsRaw?.schedule || schoolSettings.schedule || {};

  termDates.forEach(({ dateStr, dayKey }) => {
    // Master schedule HOD periods
    const dayRecords = hodSchedule[dayKey] || [];
    dayRecords.forEach(rec => {
      if (rec.subjectName || rec.className) {
        // HOD is teaching
        hodBusySlots.add(`${dateStr}_${rec.periodNumber}`);
      }
    });

    // Active App lessons for HOD on this date
    (hodLessons || []).forEach(l => {
      if (l.date === dateStr && l.time && l.status !== 'cancelled') {
        const [lHrs, lMins] = l.time.split(':').map(Number);
        if (!isNaN(lHrs) && !isNaN(lMins)) {
          const lTotalMin = lHrs * 60 + lMins;
          periodTimings.forEach(p => {
            const pStart = parseTimeToMinutes(p.startTime);
            const pEnd = parseTimeToMinutes(p.endTime);
            if (lTotalMin >= pStart - 10 && lTotalMin < pEnd) {
              hodBusySlots.add(`${dateStr}_${p.periodNumber}`);
            }
          });
        }
      }
    });

    // Custom timed sessions for HOD
    customTimedSessions.forEach(cs => {
      if (cs.dayKey === dayKey && (!cs.teacherId || cs.teacherId === 'hod')) {
        periodTimings.forEach(p => {
          if (customSessionOverlapsPeriod(cs, p)) {
            hodBusySlots.add(`${dateStr}_${p.periodNumber}`);
          }
        });
      }
    });
  });

  // Completed and user-decided visits occupy the HOD: never auto-plan
  // another visit into the same date+period.
  termVisits.forEach(v => {
    const d = normalizeDateToISO(String(v.visitedDate || v.date || v.visitedAt || '').split('T')[0]) || '';
    if (d) hodBusySlots.add(`${d}_${Math.max(1, Math.floor(Number(v.periodNumber) || 1))}`);
  });
  preservedVisits.forEach(v => {
    if (v.status !== 'cancelled') hodBusySlots.add(`${v.date}_${v.periodNumber}`);
  });

  // 6. Map Teacher Teaching Slots: `${teacherId}_${dayKey}_${periodNumber}` => `className`
  const teacherTeachingMap = new Map<string, string[]>(); // key -> classes taught that slot (duplicates kept)

  Object.keys(teacherSchedules).forEach(teacherId => {
    const tSched = teacherSchedules[teacherId] || {};
    Object.keys(tSched).forEach(dayKey => {
      const records = tSched[dayKey] || [];
      records.forEach(rec => {
        if (rec.className && rec.className.trim()) {
          const k = `${teacherId}_${dayKey}_${rec.periodNumber}`;
          teacherTeachingMap.set(k, [...(teacherTeachingMap.get(k) || []), rec.className.trim()]);
        }
      });
    });
  });

  // Add custom timed sessions for teachers
  customTimedSessions.forEach(cs => {
    if (cs.teacherId && cs.className) {
      periodTimings.forEach(p => {
        if (customSessionOverlapsPeriod(cs, p)) {
          const k = `${cs.teacherId}_${cs.dayKey}_${p.periodNumber}`;
          teacherTeachingMap.set(k, [...(teacherTeachingMap.get(k) || []), cs.className.trim()]);
        }
      });
    }
  });

  // 7. Find Candidate Slots for Each Unsatisfied Requirement
  const candidateSlotsMap = new Map<string, Array<{ dateStr: string; dayKey: string; periodNumber: number; weekIndex: number }>>();

  requirementsMap.forEach(req => {
    if (remainingFor(req) === 0) return;

    const slots: Array<{ dateStr: string; dayKey: string; periodNumber: number; weekIndex: number }> = [];

    termDates.forEach(({ dateStr, dayKey, weekIndex }) => {
      for (let pNum = 1; pNum <= periodsCount; pNum++) {
        const slotKey = `${dateStr}_${pNum}`;
        // Must NOT be HOD busy
        if (hodBusySlots.has(slotKey)) continue;

        // Teacher MUST be teaching this exact class at this dayKey & periodNumber
        const taughtClasses = teacherTeachingMap.get(`${req.teacherId}_${dayKey}_${pNum}`) || [];
        if (taughtClasses.some(c => isMatchingClass(c, req.gradeClass))
          && !cancelledSlotKeys.has(visitSlotKey(req.teacherId, req.gradeClass, dateStr, pNum))) {
          slots.push({ dateStr, dayKey, periodNumber: pNum, weekIndex });
        }
      }
    });

    // Review20 fix2 (army25 #3): never plan into the past while future
    // slots exist for this requirement (mid-term regeneration preferred
    // the emptiest — past — weeks). A term entirely in the past keeps
    // its slots so historical fixtures/terms still plan.
    const todayIso = formatLocalDate(new Date());
    const futureSlots = slots.filter(s => s.dateStr >= todayIso);
    const usableSlots = futureSlots.length > 0 ? futureSlots : slots;
    req.availableSlotCount = usableSlots.length;
    candidateSlotsMap.set(req.id, usableSlots);
  });

  // 8. Deterministic Constrained-First Scheduling
  const plannedVisits: PlannedVisitRecord[] = [];
  const conflicts: Array<{ teacherName: string; className: string; reason: string }> = [];

  // Convert unsatisfied requirements to array and sort by candidate slot count (ascending)
  const unsatisfiedReqs = Array.from(requirementsMap.values())
    .filter(req => remainingFor(req) > 0)
    .sort((a, b) => a.availableSlotCount - b.availableSlotCount);

  // Track planned visits per week to distribute evenly across term
  const visitsPerWeekCount = new Map<number, number>();

  const todayStr = formatLocalDate(new Date());
  unsatisfiedReqs.forEach(req => {
    const candidateSlots = candidateSlotsMap.get(req.id) || [];
    // Plan EVERY remaining visit (visitsPerTeacherPerClass > 1 used to
    // plan only one), preferring future dates and distinct days.
    const chosenDates = new Set(preservedVisits
      .filter(v => v.status !== 'cancelled' && v.teacherId === req.teacherId && isMatchingClass(req.gradeClass, v.gradeClass))
      .map(v => v.date));
    let plannedHere = 0;
    while (remainingFor(req) > 0) {
      const availableSlots = candidateSlots.filter(sl => !hodBusySlots.has(`${sl.dateStr}_${sl.periodNumber}`));
      if (availableSlots.length === 0) break;
      availableSlots.sort((a, b) => {
        const pastA = a.dateStr < todayStr ? 1 : 0;
        const pastB = b.dateStr < todayStr ? 1 : 0;
        if (pastA !== pastB) return pastA - pastB;
        const dupA = chosenDates.has(a.dateStr) ? 1 : 0;
        const dupB = chosenDates.has(b.dateStr) ? 1 : 0;
        if (dupA !== dupB) return dupA - dupB;
        const countA = visitsPerWeekCount.get(a.weekIndex) || 0;
        const countB = visitsPerWeekCount.get(b.weekIndex) || 0;
        if (countA !== countB) return countA - countB;
        return a.dateStr.localeCompare(b.dateStr) || a.periodNumber - b.periodNumber;
      });
      const chosenSlot = availableSlots[0];
      hodBusySlots.add(`${chosenSlot.dateStr}_${chosenSlot.periodNumber}`);
      visitsPerWeekCount.set(chosenSlot.weekIndex, (visitsPerWeekCount.get(chosenSlot.weekIndex) || 0) + 1);
      chosenDates.add(chosenSlot.dateStr);
      const pTiming = periodTimings.find(pt => pt.periodNumber === chosenSlot.periodNumber);
      plannedVisits.push({
        id: `plan_${req.teacherId}_${normalizeClassCode(req.gradeClass)}_${chosenSlot.dateStr}_${chosenSlot.periodNumber}`,
        term,
        teacherId: req.teacherId,
        teacherName: req.teacherName,
        gradeClass: req.gradeClass,
        date: chosenSlot.dateStr,
        dayKey: chosenSlot.dayKey,
        weekdayNameAr: WEEKDAY_NAMES_AR[chosenSlot.dayKey],
        weekdayNameEn: WEEKDAY_NAMES_EN[chosenSlot.dayKey],
        periodNumber: chosenSlot.periodNumber,
        startTime: pTiming?.startTime,
        endTime: pTiming?.endTime,
        status: 'planned',
        notes: `زيارة صفية مجدولة - ${req.gradeClass}`
      });
      req.plannedVisitsCount += 1;
      plannedHere += 1;
    }
    if (remainingFor(req) > 0) {
      req.conflictReason = candidateSlots.length === 0
        ? 'لا يوجد أوقات تقاطع بين جدول المعلم المتاح وجدول رئيس القسم بدون تعارض'
        : 'تم حجز جميع الفترات المتاحة لهذا المعلم لزيارات معلمين آخرين';
      conflicts.push({ teacherName: req.teacherName, className: req.gradeClass, reason: req.conflictReason });
    }
    void plannedHere;
  });

  // Add historical completed visits. Field aliases (date/gradeClass from
  // hodVisits rows) used to produce empty date/class rows that broke
  // sorting, filtering and print grouping.
  termVisits.forEach(v => {
    const date = normalizeDateToISO(String(v.visitedDate || v.date || v.visitedAt || '').split('T')[0]) || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return; // still counted above; no invented date
    const dayObj = parseLocalDate(date);
    const dayKey = !isNaN(dayObj.getTime()) ? dayObj.getDay().toString() : '0';
    const pNum = Math.max(1, Math.floor(Number(v.periodNumber) || 1));
    const pTiming = periodTimings.find(pt => pt.periodNumber === pNum);
    plannedVisits.push({
      id: `completed_${v.id || `${v.teacherId || v.teacherName}_${date}_${pNum}`}`,
      term,
      teacherId: v.teacherId || '',
      teacherName: v.teacherName || teacherNameById.get(v.teacherId) || '',
      gradeClass: v.className || v.gradeClass || v.class || '',
      date,
      dayKey,
      weekdayNameAr: WEEKDAY_NAMES_AR[dayKey],
      weekdayNameEn: WEEKDAY_NAMES_EN[dayKey],
      periodNumber: pNum,
      startTime: pTiming?.startTime,
      endTime: pTiming?.endTime,
      status: 'completed',
      actualVisitRecordId: v.id,
      notes: `زيارة مكتملة - التقييم: ${v.overallCategory || 'مكتمل'}`
    });
  });

  // User-decided visits ride along (cancelled ones stay visible/countable
  // and keep their slot from being auto-recreated for that teacher/class).
  preservedVisits.forEach(v => {
    const pTiming = periodTimings.find(pt => pt.periodNumber === v.periodNumber);
    plannedVisits.push({ ...v, startTime: v.startTime || pTiming?.startTime, endTime: v.endTime || pTiming?.endTime });
  });

  plannedVisits.sort((a, b) => {
    const byDate = String(a.date || '').localeCompare(String(b.date || ''));
    return byDate !== 0 ? byDate : a.periodNumber - b.periodNumber;
  });

  // 9. Calculate Final Summary KPIs
  const totalRequirements = Array.from(requirementsMap.values()).length;
  const completedCount = Array.from(requirementsMap.values()).filter(r => r.isSatisfied).length;
  const plannedCount = plannedVisits.filter(v => v.status === 'planned' || v.status === 'rescheduled').length;
  const unscheduledCount = Array.from(requirementsMap.values()).filter(r => remainingFor(r) > 0).length;

  const coveragePercentage = totalRequirements > 0 
    ? Math.round((completedCount / totalRequirements) * 100) 
    : 100;

  const updatedSettings: TermVisitPlannerSettings = {
    term,
    startDate,
    endDate,
    workingDays,
    visitsPerTeacherPerClass,
    plannedVisits,
    requirements: Array.from(requirementsMap.values()),
    // Team35: generation time is now, not the first-ever generation.
    lastGeneratedAt: new Date().toISOString()
  };

  return {
    settings: updatedSettings,
    plannedVisits,
    requirements: Array.from(requirementsMap.values()),
    summary: {
      totalRequirements,
      completedCount,
      plannedCount,
      rescheduledCount: plannedVisits.filter(v => v.status === 'rescheduled').length,
      cancelledCount: plannedVisits.filter(v => v.status === 'cancelled').length,
      unscheduledCount,
      coveragePercentage
    },
    conflicts
  };
}

/**
 * Team35: a rescheduled visit must land where the teacher actually
 * teaches that class and the HOD is not teaching. The reschedule
 * dialog accepted any date/period, producing visits to empty rooms
 * or double-booked against the HOD's own lesson.
 */
export function validateRescheduleSlot(
  schoolSettingsRaw: SchoolSettings,
  visit: { teacherId: string; gradeClass: string },
  date: string,
  periodNumber: number
): { ok: boolean; reason?: 'teacher_not_teaching' | 'hod_busy' } {
  const dayObj = parseLocalDate(date);
  if (isNaN(dayObj.getTime())) return { ok: false, reason: 'teacher_not_teaching' };
  const dayKey = dayObj.getDay().toString();
  const settings: any = schoolSettingsRaw || {};
  const teacherDay = settings.teacherSchedules?.[visit.teacherId]?.[dayKey] || [];
  const teaches = teacherDay.some((r: any) =>
    Number(r.periodNumber) === Number(periodNumber)
    && r.className && isMatchingClass(r.className, visit.gradeClass));
  const timings = calculatePeriodsTimings(getSchoolSettings({ schoolSettings: settings } as any).periodSettings);
  const period = timings.find(p => p.periodNumber === Number(periodNumber));
  const customTeaches = !!period && (settings.customTimedSessions || []).some((cs: any) =>
    cs.teacherId === visit.teacherId && cs.dayKey === dayKey
    && isMatchingClass(cs.className, visit.gradeClass)
    && customSessionOverlapsPeriod(cs, period));
  if (!teaches && !customTeaches) return { ok: false, reason: 'teacher_not_teaching' };
  const hodDay = settings.schedule?.[dayKey] || [];
  const hodBusy = hodDay.some((r: any) =>
    Number(r.periodNumber) === Number(periodNumber) && (r.subjectName || r.className))
    // F3: the HOD's own custom timed sessions (and their period-0
    // mirrors in the master schedule) also block the slot — a
    // reschedule could land inside the HOD's custom lesson.
    || (!!period && (settings.customTimedSessions || []).some((cs: any) =>
      cs.dayKey === dayKey && (!cs.teacherId || cs.teacherId === 'hod')
      && customSessionOverlapsPeriod(cs, period)))
    || (!!period && hodDay.some((r: any) =>
      Number(r.periodNumber) === 0 && r.startTime
      && customSessionOverlapsPeriod(r, period)));
  if (hodBusy) return { ok: false, reason: 'hod_busy' };
  return { ok: true };
}
