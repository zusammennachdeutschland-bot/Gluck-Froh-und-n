import { Group, GradeLevel, Lesson, LessonReport, PaymentRecord, Student, StudentSessionPerformance } from '../types';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from './timeUtils';
import { isDateMatchingGroupRecurrence, lessonCarriesTeacherData, normalizeScheduleRecurrence } from './scheduleUtils';
// Cross-fix P2-1: ONE stale-tombstone predicate + schedule-stamp
// helper, defined in scheduleUtils (the projector's home) so
// generation and projection can never disagree again.
export { isReplaceableStaleAutoLesson, groupScheduleChangedAt, lessonCarriesTeacherData } from './scheduleUtils';

// Round12: a session number / package total recorded as a string
// ("3", legacy import/sync — paymentUtils already reads
// Number(l.sessionNumber), sweep protection Number(total)===1) is
// the same recorded count; typeof-number guards displayed it as
// session 1, duplicated numbers, and rewrote a 1/1 makeup to x/4.
// Booleans/objects are not counts. Returns floored >=1 value or 0.
const recordedCount = (v: unknown): number => {
  if (typeof v !== 'number' && typeof v !== 'string') return 0;
  // R30: Arabic-digit counts ('٤') read as 0 through Number().
  const n = Math.floor(parseHumanNumber(v));
  return Number.isFinite(n) && n >= 1 ? n : 0;
};

// Review23 round14: stored status/type values arrive capitalised or
// padded from sync/import ("Cancelled", " Paid ", "Offline").
// isPendingStatus/stripAbsent already normalise them; the cycle,
// duplicate, effective-paid and report surfaces below compared raw,
// so a cancelled lesson kept its session number, a paid stamp
// re-billed, and an offline lesson never auto-paid.
// R33: Arabic recorded tokens are the same state (مدفوع paid,
// معفي exempted, مكتملة completed, ملغاة cancelled — a مدفوع record
// re-billed and a ملغاة lesson kept owing), and space/hyphen
// spellings equal the underscored canonical (advance payment,
// custom bundle, per-lesson, not yet).
const AR_TOKEN33: Record<string, string> = {
  'مدفوع': 'paid', 'مدفوعة': 'paid', 'تم_الدفع': 'paid',
  'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفى': 'exempted', 'معفية': 'exempted',
  'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', 'دفع_مقدم': 'advance_payment',
  'جزئي': 'partial', 'جزئيا': 'partial', 'معلق': 'pending', 'قيد_الانتظار': 'pending',
  'لم_يحن_بعد': 'not_yet', 'ليس_بعد': 'not_yet',
  'مكتملة': 'completed', 'مكتمل': 'completed', 'تمت': 'completed',
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'ملغي': 'cancelled',
  'مجدولة': 'scheduled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress',
  'حاضر': 'present', 'حاضرة': 'present', 'غائب': 'absent', 'غائبة': 'absent',
  'متأخر': 'late', 'متأخرة': 'late', 'مؤرشف': 'archived', 'محذوف': 'deleted',
  'نشط': 'active', 'نشطة': 'active',
};
const normToken = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return AR_TOKEN33[t] || t;
};

// R30: recorded-form readers for the dedupe / payment-collection /
// effective-paid / grades-nudge surfaces below — grouped/Arabic
// money read as 0 and boolean true as an invented 1 through
// Number(), deleted:'false' (truthy) made a live lesson vanish /
// never auto-pay, and padded/numeric ids duplicated rows.
const recordedMoney = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const flagTrue = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase())); // R33 نعم
const goneStamp = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase())); // R33 'no' stamp is no stamp
// R31: the ONE gone-row predicate for every lesson surface below —
// cycle numbering, overlap, scope, resequence, attendance, retain,
// slots and billable filters still read raw .deleted, so a live
// deleted:'false' lesson lost its number/conflict/attendance while
// isDeleted/deletedAt/archived-flag tombstones kept theirs.
export const isGoneLessonRow = (l: any): boolean => !!l && (
  flagTrue(l.deleted) || flagTrue(l.isDeleted)
  || flagTrue(l.archived) || flagTrue(l.isArchived)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normToken(l.status))
  || goneStamp(l.deletedAt) || goneStamp(l.archivedAt));
// Same recorded forms for groups/students/payments (archived =
// does not exist; deleted:'false' is live).
export const isGoneEntityRow = (e: any): boolean => isGoneLessonRow(e);
// Recorded timestamp: ms number, numeric/Arabic-digit string,
// seconds-epoch, Firestore {seconds}, or ISO string. Small values
// (< 1e9) stay as-is (legacy/test stamps); booleans are no stamp.
export const recordedStamp = (v: unknown): number => {
  let n = NaN;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && v.trim()) {
    const parsed = parseHumanNumber(v);
    n = Number.isFinite(parsed) && /^[\d\s.,+\-٠-٩۰-۹]+$/.test(v.trim()) ? parsed : Date.parse(v);
  } else if (v && typeof v === 'object') {
    const sec = (v as any).seconds ?? (v as any)._seconds;
    if (typeof sec === 'number' || typeof sec === 'string') n = parseHumanNumber(sec);
    if (!Number.isFinite(n)) return 0;
    n = n >= 1e9 && n < 1e11 ? n * 1000 : Math.max(0, n);
  }
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ms = n >= 1e9 && n < 1e11 ? n * 1000 : n;
  // R33: a far-future stamp (clock poison / year-2999 sync echo) won
  // every dedupe forever and propagated as survivor.updatedAt, so a
  // real correction could never land. Beyond a day of clock skew it
  // is untrusted — no stamp. Small legacy stamps stay as-is.
  return ms > Date.now() + 86400000 ? 0 : ms;
};
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const entryForStudent = (map: any, studentId: string): any => {
  if (!map || typeof map !== 'object') return undefined;
  if (map[studentId] !== undefined) return map[studentId];
  const key = Object.keys(map).find((k) => k.trim() === trimId(studentId));
  return key ? map[key] : undefined;
};

export interface GroupCycleInfo {
  sessionCount: number;
  currentSessionNumber: number;
  completedInCycle: number;
  totalCompletedAllTime: number;
  isPerLesson: boolean;
  progressPercent: number;
  cycleNumber: number;
  label: string;
}

/**
 * A lesson title may be overwritten by a Grain suggestion ONLY when it is
 * empty or the auto-generated "{Group} Lektion" — a hand-written title is
 * never overwritten. Single source of truth for the guard, used by both
 * the draft-apply path (LessonControlModal) and the picker tap
 * (GrainTitlePicker) — the tap used to bypass it (2026-11-30 P1-1).
 */
export function isAutoGeneratedLessonTitle(
  title: string | undefined | null,
  groupName: string | undefined | null
): boolean {
  const current = (title || '').trim();
  if (!current) return true;
  if (!groupName) return false;
  return current === `${groupName.trim()} Lektion`;
}

/** Fresh per-student performance defaults (2026-11-30, teacher request:
 * "خليهم أوتوماتيك على 10 و أنا اقلل" — start high, he only lowers).
 * Every skill the teacher has not rated yet — no numeric score AND no
 * legacy qualitative value — starts at the LEVEL's band (aligned with the
 * feedback score bands: 9–10 excellent, 7–8 very_good, 5–6 good, 3–4
 * developing, 0–2 needs support — F-P2-13: scoreBand used to have no
 * very_good band, so these defaults read one band low in the
 * memorization/listening sentences; the bands were fixed to match, the
 * defaults themselves already sit at the top of each band), NOT a flat 10: a flat 10 published
 * "needs support" with 8×10/10 bars and top-band praise (2026-11-30
 * P1-6). Saved numerics are never touched, legacy-only skills keep
 * rendering as legacy×2, and a skill the teacher explicitly cleared (×)
 * stays unset: this helper runs exactly once, when a level is picked for
 * the first time — never on reopen, never on draft restore. */
const LEVEL_DEFAULT_SKILL_SCORE: Record<string, number> = {
  excellent: 10,
  very_good: 8,
  good: 6,
  developing: 4,
  needs_support: 2
};

const SKILL_SCORE_PAIRS: [string, string][] = [
  ['participation', 'participationScore'],
  ['understanding', 'understandingScore'],
  ['speaking', 'speakingScore'],
  ['reading', 'readingScore'],
  ['writing', 'writingScore'],
  ['focus', 'focusScore'],
  ['memorization', 'memorizationScore'],
  ['listening', 'listeningScore']
];

export function withDefaultSkillScores(
  perf: StudentSessionPerformance
): StudentSessionPerformance {
  const filled: StudentSessionPerformance = { ...perf };
  // Review23 round13: a capitalised level missed its band (flat 10),
  // a NaN score counted as rated, and an empty legacy value blocked
  // the default — the skill stayed unrated in the parent report.
  const defaultScore = LEVEL_DEFAULT_SKILL_SCORE[String(perf.level || '').trim().toLowerCase()] ?? 10;
  for (const [key, scoreKey] of SKILL_SCORE_PAIRS) {
    const score = (filled as any)[scoreKey];
    const legacy = (filled as any)[key];
    const hasScore = typeof score === 'number' && Number.isFinite(score);
    const hasLegacy = typeof legacy === 'string' && legacy.trim() !== '';
    if (!hasScore && !hasLegacy) {
      (filled as any)[scoreKey] = defaultScore;
    }
  }
  return filled;
}

/** Level CHANGE (2026-12-15, teacher request: "لما أغير التقييم الدرجات
 * تحت تتغير مش تفضل ثابتة"): every skill slider moves to the new
 * level's band — excellent 10, very_good 8, good 6, developing 4,
 * needs_support 2 — overwriting the previous band/manual values, and
 * legacy qualitative values are dropped so feedback + portal read the
 * same numbers the sliders show. The teacher then fine-tunes sliders
 * after picking the level; re-tapping the SAME level never calls this. */
export function withLevelSkillScores(
  perf: StudentSessionPerformance
): StudentSessionPerformance {
  const filled: StudentSessionPerformance = { ...perf };
  const score = LEVEL_DEFAULT_SKILL_SCORE[String(perf.level || '').trim().toLowerCase()] ?? 10;
  for (const [key, scoreKey] of SKILL_SCORE_PAIRS) {
    (filled as any)[scoreKey] = score;
    delete (filled as any)[key];
  }
  return filled;
}

/**
 * Single source of truth for group cycle session calculations across the application.
 */
export function isGroupPerLesson(group?: Partial<Group> | null): boolean {
  if (!group) return false;
  const gName = (group.name || '').trim().toLowerCase(); // round19
  const gNotes = ((group as any).notes || '').trim().toLowerCase();
  const pCycle = String(group.paymentCycle || '').trim().toLowerCase();
  const pModel = String(group.paymentModel || '').trim().toLowerCase();
  const pType = String((group as any).paymentType || (group as any).payment_type || '').trim().toLowerCase();
  const bType = String((group as any).billingType || (group as any).billingModel || '').trim().toLowerCase();
  const pPlan = String((group as any).paymentPlan || (group as any).payment_plan || '').trim().toLowerCase();
  // paymentCycle is the primary field the group form edits; paymentModel
  // is a derived mirror that can be stale/inherited ('package' left over
  // after switching to per-lesson). An explicit per-lesson paymentCycle
  // therefore wins over a contradictory package mirror (PP-R4) — the
  // package guard below only arbitrates heuristics (sessionCount<=1/name)
  // and legacy fields when paymentCycle itself is not explicit per-lesson.
  if (
    pCycle === 'حصة' ||
    pCycle.includes('per_lesson') ||
    pCycle.includes('per_session') ||
    pCycle.includes('بالحصة')
  ) return true;
  // Explicit package cycle wins over heuristics (sessionCount<=1/name):
  // a package group must not bill per lesson before cycle completes.
  const explicitPackage = [pCycle,pModel,pType,bType,pPlan].some(v =>
    ['monthly','package','bundle','cycle','4_lessons','8_lessons','12_lessons'].includes(v) || v.includes('package') || v.includes('bundle'));
  if (explicitPackage) return false;

  return Boolean(
    pCycle === 'per_lesson' ||
    pCycle === 'per_session' ||
    pCycle === 'حصة' ||
    pCycle === 'بالحصة' ||
    pCycle.includes('per_lesson') ||
    pCycle.includes('per_session') ||
    pCycle.includes('بالحصة') ||
    pModel === 'per_session' ||
    pModel === 'per_lesson' ||
    pType === 'per_lesson' ||
    pType === 'per_session' ||
    pType.includes('per_lesson') ||
    pType.includes('per_session') ||
    pType.includes('بالحصة') ||
    bType === 'per_lesson' ||
    bType === 'per_session' ||
    pPlan === 'per_lesson' ||
    pPlan === 'per_session' ||
    (group.sessionCount !== undefined && group.sessionCount <= 1) ||
    gName.includes('بالحصة') ||
    gName.includes('حصة بحصة') ||
    gName.includes('لكل حصة') ||
    gNotes.includes('بالحصة') ||
    gNotes.includes('حصة بحصة')
  );
}

/**
 * Default grade, derived from context — never a hardcoded grade.
 * Priority: the teacher profile's own defaultGrade (when the teacher set one)
 * → the most common grade among the teacher's groups (their real classes)
 * → the first group's grade → the first option of the grade list.
 */
export function resolveDefaultGrade(
  groups: Array<{ grade?: GradeLevel | string } | null | undefined>,
  profileDefaultGrade?: GradeLevel | string | null
): GradeLevel {
  // Review23 round13: a blank profile grade and archived/deleted
  // groups (classes that no longer exist) set the default grade
  // over the teacher's live classes.
  const profileGrade = typeof profileDefaultGrade === 'string'
    ? profileDefaultGrade.trim() : profileDefaultGrade;
  if (profileGrade) return profileGrade as GradeLevel;
  const counts = new Map<string, number>();
  let firstGrade: string | null = null;
  for (const g of groups || []) {
    if (!g || isGoneEntityRow(g)) continue; // R31 variant tombstone/archived
    const grade = typeof g.grade === 'string' ? g.grade.trim() : g.grade;
    if (!grade) continue;
    if (!firstGrade) firstGrade = grade;
    counts.set(grade, (counts.get(grade) || 0) + 1);
  }
  let bestGrade: string | null = null;
  let bestCount = 0;
  counts.forEach((count, grade) => {
    if (count > bestCount) {
      bestCount = count;
      bestGrade = grade;
    }
  });
  if (bestGrade) return bestGrade as GradeLevel;
  if (firstGrade) return firstGrade as GradeLevel;
  return 'A1';
}


export interface LessonCycleResolution {
  sessionNumber: number;
  totalCycleSessions: number;
  cycleIndex: number;
  sequenceIndex: number;
  isPerLesson: boolean;
  isExcluded: boolean;
}

export interface LessonCycleOptions {
  group?: Partial<Group> | null;
  student?: { id?: string; name?: string; groupId?: string; paymentPlan?: string; bundleSize?: number } | null;
  students?: Array<{ id: string; name: string; groupId?: string; paymentPlan?: string; bundleSize?: number }>;
  forceRecalculate?: boolean;
}

/**
 * Deterministic chronological comparator for lessons:
 * 1. Date (YYYY-MM-DD) + normalized time (HH:MM, fallback '00:00')
 * 2. createdAt timestamp (if present on both records)
 * 3. Lexical lesson ID tie-breaker
 */
export const compareLessonsChronologically = (
  a: Partial<Lesson>,
  b: Partial<Lesson>
): number => {
  // Fix165-L: stored dates may be DD.MM.YYYY / zoned ISO — normalize
  // before comparing (raw string order put 02.01 after 10.12 etc.).
  const dateA = normalizeDateToISO(String(a.date || '').trim()) || String(a.date || '').trim();
  const dateB = normalizeDateToISO(String(b.date || '').trim()) || String(b.date || '').trim();
  const timeA = `${dateA}T${normalizeTime(a.time) || '00:00'}`;
  const timeB = `${dateB}T${normalizeTime(b.time) || '00:00'}`;
  if (timeA !== timeB) {
    return timeA.localeCompare(timeB);
  }

  const createdA = recordedStamp((a as any).createdAt);
  const createdB = recordedStamp((b as any).createdAt);
  if (createdA > 0 && createdB > 0 && createdA !== createdB) {
    return createdA - createdB;
  }

  return trimId(a.id).localeCompare(trimId(b.id));
};

export const doesLessonMatchScope = (
  candidate: Partial<Lesson>,
  targetLesson: Partial<Lesson>,
  options?: LessonCycleOptions
): boolean => {
  const targetGroupId = trimId(targetLesson.groupId) || trimId(options?.group?.id);
  const targetGroupName = String(options?.group?.name || targetLesson.groupName || '').trim().toLowerCase();
  const targetStudentId = trimId(targetLesson.studentId) || trimId(options?.student?.id);
  const rawTargetStudentName = targetLesson.studentName || (targetLesson as any).quickStudentName || options?.student?.name;
  const targetStudentName = rawTargetStudentName ? normalizeName(rawTargetStudentName) : '';

  if (targetGroupId) {
    if (trimId(candidate.groupId) === targetGroupId) return true;
    if (!trimId(candidate.groupId) && targetGroupName) {
      const cGroupName = String(candidate.groupName || '').trim().toLowerCase();
      if (cGroupName && cGroupName === targetGroupName) return true;
    }
    return false;
  }

  if (targetGroupName) {
    const cGroupName = String(candidate.groupName || '').trim().toLowerCase();
    if (cGroupName && cGroupName === targetGroupName) return true;
  }

  // Individual / private student scope (no group)
  if (targetStudentId) {
    if (!trimId(candidate.groupId) && trimId(candidate.studentId) === targetStudentId) {
      return true;
    }
    if (options?.students && trimId(candidate.groupId)) {
      const st = options.students.find(s => trimId(s.id) === targetStudentId);
      if (st?.groupId && trimId(st.groupId) === trimId(candidate.groupId)) {
        return true;
      }
    }
  }

  if (targetStudentName && !trimId(candidate.groupId)) {
    const cName = normalizeName(candidate.studentName || (candidate as any).quickStudentName);
    if (cName && (cName === targetStudentName || cName.includes(targetStudentName) || targetStudentName.includes(cName))) {
      return true;
    }
  }

  return false;
};

/**
 * Single authoritative source of truth for resolving a lesson's sequential cycle number.
 * Strictly excludes cancelled (status === 'cancelled') and deleted (deleted === true) lessons,
 * orders active lessons deterministically by date/time/createdAt/id, and computes:
 *   sessionNumber = ((startingSessionNumber - 1 + sequenceIndex) % totalCycleSessions) + 1
 */
export const resolveLessonCycleNumber = (
  lesson: Partial<Lesson> | null | undefined,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): LessonCycleResolution => {
  const isPerLesson = Boolean(
    isGroupPerLesson(options?.group) ||
    (!options?.group && options?.student && (normToken(options.student.paymentPlan) === 'per_lesson' /* round19 */ || recordedCount(options.student.bundleSize) === 1)) ||
    (!options?.group && !options?.student && recordedCount(lesson?.totalSessionsInPackage) === 1)
  );

  const totalCycleSessions = isPerLesson
    ? 1
    : recordedCount(options?.group?.sessionCount) > 1
      ? recordedCount(options?.group?.sessionCount)
      : recordedCount(options?.student?.bundleSize) > 1
        ? recordedCount(options?.student?.bundleSize)
        : recordedCount(lesson?.totalSessionsInPackage) > 1
          ? recordedCount(lesson?.totalSessionsInPackage)
          : 4;

  if (!lesson) {
    return {
      sessionNumber: 1,
      totalCycleSessions,
      cycleIndex: 0,
      sequenceIndex: 0,
      isPerLesson,
      isExcluded: false
    };
  }

  const isExcluded = Boolean(isGoneLessonRow(lesson) || normToken(lesson.status) === 'cancelled'); // R31

  if (isPerLesson) {
    return {
      sessionNumber: isExcluded ? 0 : 1,
      totalCycleSessions: 1,
      cycleIndex: 0,
      sequenceIndex: isExcluded ? -1 : 0,
      isPerLesson: true,
      isExcluded
    };
  }

  if (isExcluded) {
    return {
      sessionNumber: 0,
      totalCycleSessions,
      cycleIndex: -1,
      sequenceIndex: -1,
      isPerLesson: false,
      isExcluded: true
    };
  }

  const startingSessionNumber = Math.min(
    totalCycleSessions,
    Math.max(1, recordedCount(options?.group?.startingSessionNumber) || 1)
  );

  const safeAllLessons = Array.isArray(allLessons) ? allLessons : [];
  const scopeLessons = safeAllLessons.filter(l => l && doesLessonMatchScope(l, lesson, options));

  // Fallback only when no lesson collection was supplied at all (e.g. isolated preview with empty array)
  if (scopeLessons.length === 0 && safeAllLessons.length === 0) {
    const fallbackNum = recordedCount(lesson.sessionNumber) >= 1
      ? (((recordedCount(lesson.sessionNumber) - 1) % totalCycleSessions) + 1)
      : startingSessionNumber;
    return {
      sessionNumber: fallbackNum,
      totalCycleSessions,
      cycleIndex: 0,
      sequenceIndex: 0,
      isPerLesson: false,
      isExcluded: false
    };
  }

  const activeScopeLessons = scopeLessons.filter(l => !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled'); // R31

  // Ensure the target lesson is represented in the chronological list even if it's an unsaved draft/probe
  const hasTargetInList = Boolean(
    trimId(lesson.id) && activeScopeLessons.some(l => trimId(l.id) === trimId(lesson.id))
  );
  const chronologicalList: Array<Partial<Lesson>> = hasTargetInList
    ? [...activeScopeLessons]
    : [...activeScopeLessons, lesson];

  chronologicalList.sort(compareLessonsChronologically);

  let sequenceIndex = -1;
  if (trimId(lesson.id)) {
    sequenceIndex = chronologicalList.findIndex(l => trimId(l.id) === trimId(lesson.id));
  }
  if (sequenceIndex === -1) {
    sequenceIndex = chronologicalList.findIndex(l => l === lesson);
  }
  if (sequenceIndex === -1) {
    sequenceIndex = 0;
  }

  const hasValidAnchor = Boolean(
    recordedCount(options?.group?.cycleAnchorSessionNumber) >= 1 &&
    (options?.group?.cycleAnchorLessonId || options?.group?.cycleAnchorDate)
  );

  let sessionNumber: number;
  let cycleIndex: number;

  if (hasValidAnchor && options?.group) {
    const anchorSessionNum = Math.min(
      totalCycleSessions,
      Math.max(1, recordedCount(options.group.cycleAnchorSessionNumber))
    );
    let anchorIndex = -1;
    if (options.group.cycleAnchorLessonId) {
      anchorIndex = chronologicalList.findIndex(l => l.id === options.group!.cycleAnchorLessonId);
    }
    if (anchorIndex === -1 && options.group.cycleAnchorDate) {
      const anchorProbe: Partial<Lesson> = {
        id: options.group.cycleAnchorLessonId || '',
        date: options.group.cycleAnchorDate,
        time: normalizeTime(options.group.cycleAnchorTime) || options.group.cycleAnchorTime || '00:00'
      };
      const firstAtOrAfter = chronologicalList.findIndex(
        l => compareLessonsChronologically(l, anchorProbe) >= 0
      );
      anchorIndex = firstAtOrAfter === -1 ? chronologicalList.length : firstAtOrAfter;
    }
    if (anchorIndex !== -1) {
      const delta = sequenceIndex - anchorIndex;
      sessionNumber = ((((anchorSessionNum - 1 + delta) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions) + 1;
      // Tenth review P2: cycleIndex must share the anchor's origin.
      // Deriving it from startingSessionNumber put the last lesson of
      // one cycle and the first of the next in the SAME cycleIndex
      // whenever the anchor was not aligned with the start, so a paid
      // bundle expanded across the boundary. The offset keeps the
      // anchor lesson at its starting-based index when consistent.
      const anchorCycleOffset = Math.max(0, Math.floor(
        ((startingSessionNumber - 1) + anchorIndex - (anchorSessionNum - 1)) / totalCycleSessions
      ));
      cycleIndex = Math.floor((anchorSessionNum - 1 + delta) / totalCycleSessions) + anchorCycleOffset;
    } else {
      const absoluteOffset = (startingSessionNumber - 1) + sequenceIndex;
      sessionNumber = (absoluteOffset % totalCycleSessions) + 1;
      cycleIndex = Math.floor(absoluteOffset / totalCycleSessions);
    }
  } else {
    const absoluteOffset = (startingSessionNumber - 1) + sequenceIndex;
    sessionNumber = (absoluteOffset % totalCycleSessions) + 1;
    cycleIndex = Math.floor(absoluteOffset / totalCycleSessions);
  }

  return {
    sessionNumber,
    totalCycleSessions,
    cycleIndex,
    sequenceIndex,
    isPerLesson: false,
    isExcluded: false
  };
};

/**
 * Given a target lesson and a teacher-selected session number M (1..totalCycleSessions),
 * calculates the exact startingSessionNumber for the group so that the target lesson at
 * chronological sequenceIndex k resolves to M and all other lessons stay in continuous sequence.
 */
export const computeStartingSessionNumberForTargetLesson = (
  targetLesson: Partial<Lesson>,
  desiredSessionNumber: number,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): number => {
  const resolution = resolveLessonCycleNumber(targetLesson, allLessons, options);
  if (resolution.isPerLesson || resolution.totalCycleSessions <= 1) return 1;
  const S = resolution.totalCycleSessions;
  const clampedDesired = Math.min(S, Math.max(1, desiredSessionNumber));
  const k = Math.max(0, resolution.sequenceIndex);
  return ((((clampedDesired - 1 - k) % S) + S) % S) + 1;
};

/**
 * Builds the stable cycle anchor fields + synchronized startingSessionNumber for a group
 * when the teacher explicitly sets a target lesson to a specific session number (1..S).
 * Anchoring to the lesson's ID + date/time makes numbering immune to 60-day RAM window
 * pruning and historical deletions/merges before the anchor.
 */
export const buildGroupCycleAnchorFields = (
  targetLesson: Partial<Lesson>,
  desiredSessionNumber: number,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): Pick<
  Group,
  | 'startingSessionNumber'
  | 'cycleAnchorLessonId'
  | 'cycleAnchorDate'
  | 'cycleAnchorTime'
  | 'cycleAnchorSessionNumber'
> => {
  const resolution = resolveLessonCycleNumber(targetLesson, allLessons, options);
  if (resolution.isPerLesson || resolution.totalCycleSessions <= 1) {
    return {
      startingSessionNumber: 1,
      cycleAnchorLessonId: undefined,
      cycleAnchorDate: undefined,
      cycleAnchorTime: undefined,
      cycleAnchorSessionNumber: undefined
    };
  }
  const S = resolution.totalCycleSessions;
  const clampedDesired = Math.min(S, Math.max(1, Math.floor(desiredSessionNumber)));
  const startingSessionNumber = computeStartingSessionNumberForTargetLesson(
    targetLesson,
    clampedDesired,
    allLessons,
    options
  );
  return {
    startingSessionNumber,
    cycleAnchorLessonId: targetLesson.id || undefined,
    cycleAnchorDate: targetLesson.date || undefined,
    cycleAnchorTime: normalizeTime(targetLesson.time) || targetLesson.time || '00:00',
    cycleAnchorSessionNumber: clampedDesired
  };
};

/**
 * Guard for a bare `startingSessionNumber` change (one that arrives without
 * explicit cycle-anchor fields). `startingSessionNumber` is the cycle anchor
 * for the first lesson in the group's history, not the next lesson's number,
 * so accepting a bare change would silently renumber the whole group.
 *
 * When an upcoming scheduled lesson exists, anchor that lesson at the number
 * it already resolves to under the existing/prospective group settings. The
 * returned fields therefore preserve the upcoming number (and the continuous
 * sequence around it) instead of clearing the anchor. Returns null when
 * there is no upcoming lesson to preserve, leaving the caller's legacy path
 * available for deliberately setting a future group's start number.
 */
export const buildPreservedAnchorFieldsForBareStartingChange = (args: {
  group: Partial<Group>;
  lessons: Lesson[];
  todayStr: string;
  students?: LessonCycleOptions['students'];
}): ReturnType<typeof buildGroupCycleAnchorFields> | null => {
  const { group, lessons, todayStr, students } = args;
  if (!group?.id || isGroupPerLesson(group) || recordedCount(group.sessionCount) <= 1) { // round21: string count reads, boolean is no cycle
    return null;
  }

  const groupName = (group.name || '').trim().toLowerCase();
  const nearestUpcomingLesson = (lessons || [])
    .filter((lesson) => {
      if (!lesson || isGoneLessonRow(lesson) || normToken(lesson.status) !== 'scheduled') return false; // R31
      const belongsToGroup = trimId(lesson.groupId) === trimId(group.id) ||
        (!trimId(lesson.groupId) && Boolean(groupName) &&
          String(lesson.groupName || '').trim().toLowerCase() === groupName);
      if (!belongsToGroup) return false;
      const lessonDate = normalizeDateToISO(lesson.date) || lesson.date || '';
      return lessonDate >= (normalizeDateToISO(todayStr) || todayStr); // round21 variant today
    })
    .sort(compareLessonsChronologically)[0];

  if (!nearestUpcomingLesson) return null;

  const currentResolution = resolveLessonCycleNumber(
    nearestUpcomingLesson,
    lessons,
    { group, students },
  );
  if (currentResolution.isPerLesson || currentResolution.sessionNumber < 1) {
    return null;
  }

  return buildGroupCycleAnchorFields(
    nearestUpcomingLesson,
    currentResolution.sessionNumber,
    lessons,
    { group, students },
  );
};

export const getGroupCycleInfo = (
  group: Partial<Group> | null | undefined,
  lessons?: Lesson[],
  language: 'ar' | 'en' | 'de' = 'ar'
): GroupCycleInfo => {
  if (!group) {
    return {
      sessionCount: 4,
      currentSessionNumber: 1,
      completedInCycle: 0,
      totalCompletedAllTime: 0,
      isPerLesson: false,
      progressPercent: 0,
      cycleNumber: 1,
      label: language === 'ar' ? 'الحصة 1 من 4' : language === 'de' ? 'Sitzung 1 von 4' : 'Session 1 of 4'
    };
  }

  const isPerLesson = isGroupPerLesson(group);

  if (isPerLesson) {
    const label = language === 'ar' 
      ? 'محاسبة بالحصة' 
      : language === 'de' 
        ? 'Pro Sitzung' 
        : 'Per Session';
    const totalCompleted = (lessons || []).filter(l => l && trimId(l.groupId) === trimId(group.id) && !isGoneLessonRow(l) && normToken(l.status) === 'completed').length; // R31
    return {
      sessionCount: 1,
      currentSessionNumber: 1,
      completedInCycle: 0,
      totalCompletedAllTime: totalCompleted,
      isPerLesson: true,
      progressPercent: 100,
      cycleNumber: 1,
      label
    };
  }

  const sessionCount = recordedCount(group.sessionCount) > 1 ? recordedCount(group.sessionCount) : 4;
  const startingSessionNumber = Math.min(
    sessionCount,
    Math.max(1, recordedCount(group.startingSessionNumber) || 1)
  );

  const groupLessons = (lessons || [])
    .filter(l => l && (trimId(l.groupId) === trimId(group.id) || (!trimId(l.groupId) && group.name && typeof l.groupName === 'string' && l.groupName.trim().toLowerCase() === group.name.trim().toLowerCase())) && !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled') // R31
    .sort(compareLessonsChronologically);

  const completedLessons = groupLessons.filter(l => normToken(l.status) === 'completed');
  const inProgressLesson = groupLessons.find(l => normToken(l.status) === 'in_progress');
  const upcomingScheduled = groupLessons.filter(l => normToken(l.status) === 'scheduled');

  // UNIFIED numbering (2026-12-11): the header shows the STORED number of the
  // relevant lesson, not a recomputation — so it can never disagree with the
  // lesson card / report / portal for the same lesson.
  // Review 2026-12-15 P3-38: the header must follow the cycle ANCHOR.
  // With no lessons in the window the anchor's session number is the
  // current one; the cycle number comes from the anchor-aware
  // resolution of the relevant lesson, not a completed-count formula
  // that ignores a manual re-anchor.
  let currentSessionNumber = recordedCount(group.cycleAnchorSessionNumber) >= 1
    ? Math.min(sessionCount, recordedCount(group.cycleAnchorSessionNumber))
    : startingSessionNumber;
  let cycleNumber = Math.floor(((startingSessionNumber - 1) + completedLessons.length) / sessionCount) + 1;
  const relevantLesson = inProgressLesson || upcomingScheduled[0]
    || (completedLessons.length > 0 ? completedLessons[completedLessons.length - 1] : undefined);
  if (inProgressLesson) {
    currentSessionNumber = getLessonSessionNumber(inProgressLesson, groupLessons, { group });
  } else if (upcomingScheduled.length > 0) {
    currentSessionNumber = getLessonSessionNumber(upcomingScheduled[0], groupLessons, { group });
  } else if (completedLessons.length > 0) {
    const lastCompleted = completedLessons[completedLessons.length - 1];
    const lastStored = getLessonSessionNumber(lastCompleted, groupLessons, { group });
    currentSessionNumber = (lastStored % sessionCount) + 1;
  }
  if (relevantLesson) {
    const res = resolveLessonCycleNumber(relevantLesson, groupLessons, { group });
    if (res.cycleIndex >= 0) {
      const wrapsToNextCycle = !inProgressLesson && upcomingScheduled.length === 0
        && completedLessons.length > 0 && currentSessionNumber === 1;
      cycleNumber = res.cycleIndex + 1 + (wrapsToNextCycle ? 1 : 0);
    }
  }

  const completedInCycle = currentSessionNumber - 1;
  const progressPercent = Math.min(100, Math.round((completedInCycle / sessionCount) * 100));

  const label = language === 'ar'
    ? `الحصة ${currentSessionNumber} من ${sessionCount}`
    : language === 'de'
      ? `Sitzung ${currentSessionNumber} von ${sessionCount}`
      : `Session ${currentSessionNumber} of ${sessionCount}`;

  return {
    sessionCount,
    currentSessionNumber,
    completedInCycle,
    totalCompletedAllTime: completedLessons.length,
    isPerLesson: false,
    progressPercent,
    cycleNumber,
    label
  };
};

export const isPendingStatus = (status: string) => {
  // Review23 round13: "Completed" / " cancelled " (sync/import
  // variants) counted as remaining forever. A missing status stays
  // pending (legacy rows carry none).
  const normalized = String(status || '').trim().toLowerCase();
  return normalized !== 'completed' && normalized !== 'cancelled';
};

/**
 * Calculates the exact sequential session number for any lesson using the single
 * authoritative chronological numbering engine (resolveLessonCycleNumber).
 * Cancelled and deleted lessons never consume a session number.
 */
export const calculateSequentialSessionNumber = (
  lesson: Partial<Lesson> | null | undefined,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): number => {
  if (!lesson) return 1;
  const resolution = resolveLessonCycleNumber(lesson, allLessons, options);
  return resolution.sessionNumber >= 1 ? resolution.sessionNumber : 1;
};

/**
 * UNIFIED session number (2026-12-11): the STORED `lesson.sessionNumber` is the
 * single source of truth for what is shown everywhere (lesson card, report,
 * timeline, finance, portal). The chronological engine below is only a
 * fallback for lessons that genuinely have no stored number yet (new drafts,
 * projected lessons, legacy rows with sessionNumber 0/missing).
 *
 * Why stored-first: the engine recomputes from (anchor + chronological index
 * in the passed list), so the same lesson resolved to a different number
 * whenever the list changed — a cancelled/restored/rescheduled lesson before
 * it, a duplicate, a pruned history, or a list that lost the anchor lesson
 * (silent fallback to the starting-number formula). That is the drift Abdo
 * kept seeing ("1 shows as 4", "4 shows as 3", manual fix gone next week).
 * A stored number never moves on reschedule / delete / restore / sync —
 * it moves ONLY on a cancel (the tail compacts to fill the freed number,
 * Abdo 2026-12-11: "لو الحصة رقم 3 اتلغت ف إللي بعدها هتبقى 3 بردوا مش 4"),
 * on an un-cancel (the exact inverse: the tail shifts back up), or on an
 * explicit manual re-anchor.
 */
export const getLessonSessionNumber = (
  lesson: Partial<Lesson> | null | undefined,
  allLessons?: Lesson[],
  options?: LessonCycleOptions
): number => {
  if (!lesson) return 1;
  const resolution = allLessons
    ? resolveLessonCycleNumber(lesson, allLessons, options)
    : null;
  const totalCycleSessions = resolution?.totalCycleSessions
    ?? (recordedCount(options?.group?.sessionCount) > 1
      ? recordedCount(options?.group?.sessionCount)
      : (recordedCount(lesson.totalSessionsInPackage) > 1
        ? recordedCount(lesson.totalSessionsInPackage)
        : 4));
  if (resolution?.isPerLesson) return 1;
  const stored = recordedCount(lesson.sessionNumber);
  if (stored >= 1) {
    // Clamp into range (e.g. the bundle size changed after the number was stored).
    return (((stored - 1) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
  }
  if (resolution && resolution.sessionNumber >= 1) return resolution.sessionNumber;
  return 1;
};

/**
 * Assigns a session number to a lesson that has none yet (new auto-generated
 * or manually created lesson, legacy row). Rule: one more than the stored
 * number of the chronologically previous active lesson in the same scope
 * (wrapping 8 -> 1), so a new lesson always continues the sequence the
 * teacher already sees — it never renumbers anything that exists.
 *
 * Review 2026-12-14 (#12): the conflict check is scoped to the CURRENT
 * cycle window around the insertion point (the consecutive stored-number
 * chain before/after it), never to all history. The old global used-set
 * meant every number was "taken" in a mature group, so continuation was
 * always defeated and the chronological probe decided — duplicating a
 * number after a cancel-compaction or a manual re-anchor moved the
 * stored sequence away from the probe. Numbers legitimately repeat
 * every cycle; only a duplicate INSIDE the current cycle is a conflict.
 * Cancelled lessons are out of scope, so a cancelled lesson's freed
 * number is exactly what a replacement/following lesson takes
 * (Abdo 2026-12-11). Only when the candidate duplicates a number in
 * the current window (backfill between two numbered lessons) does the
 * smallest number unused in that window win; a full window means the
 * candidate starts the next cycle and is returned as-is.
 */
export const assignSessionNumberForNewLesson = (
  newLesson: Partial<Lesson>,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): number => {
  const probe = resolveLessonCycleNumber(newLesson, allLessons, options);
  if (probe.isPerLesson) return 1;
  const totalCycleSessions = probe.totalCycleSessions;
  const safeAll = Array.isArray(allLessons) ? allLessons : [];
  const scope = safeAll
    .filter(l => l && !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled' && doesLessonMatchScope(l, newLesson, options)) // R31
    .sort(compareLessonsChronologically);
  const storedNum = (l: Partial<Lesson>): number => {
    const n = recordedCount(l.sessionNumber);
    return n >= 1 ? (((n - 1) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1 : 0;
  };
  const successor = (n: number) => (n % totalCycleSessions) + 1;
  const predecessor = (n: number) => (((n - 2) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;

  // Insertion point in the chronological scope list.
  let insertIdx = scope.findIndex(
    l => trimId(l.id) !== trimId(newLesson.id) && compareLessonsChronologically(l, newLesson as Lesson) >= 0
  );
  if (insertIdx === -1) insertIdx = scope.length;

  // Chronologically previous / next active lessons with a stored number.
  let prevIdx = -1;
  for (let i = insertIdx - 1; i >= 0; i--) {
    if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
    if (storedNum(scope[i]) >= 1) { prevIdx = i; break; }
  }
  let nextIdx = -1;
  for (let i = insertIdx; i < scope.length; i++) {
    if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
    if (storedNum(scope[i]) >= 1) { nextIdx = i; break; }
  }
  const prevStored = prevIdx >= 0 ? storedNum(scope[prevIdx]) : null;

  // Current-cycle window: walk the consecutive chain backwards from the
  // previous lesson and forwards from the next lesson. The chain breaks
  // at a gap (cancelled/pruned/re-anchored boundary), so earlier cycles
  // never pollute the conflict set.
  const windowUsed = new Set<number>();
  if (prevIdx >= 0) {
    let expected = prevStored!;
    for (let i = prevIdx; i >= 0; i--) {
      if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
      const n = storedNum(scope[i]);
      if (n !== expected || windowUsed.has(n)) break;
      windowUsed.add(n);
      if (windowUsed.size >= totalCycleSessions) break;
      expected = predecessor(n);
    }
  }
  if (nextIdx >= 0) {
    let expected = storedNum(scope[nextIdx]);
    for (let i = nextIdx; i < scope.length; i++) {
      if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
      const n = storedNum(scope[i]);
      if (n !== expected || windowUsed.has(n)) break;
      windowUsed.add(n);
      if (windowUsed.size >= totalCycleSessions) break;
      expected = successor(n);
    }
  }

  if (prevStored !== null) {
    const candidate = successor(prevStored);
    // Continuation wins unless it duplicates inside the current cycle
    // window; a full window means the candidate opens the next cycle.
    if (!windowUsed.has(candidate) || windowUsed.size >= totalCycleSessions) {
      return candidate;
    }
  } else if (probe.sessionNumber >= 1 && !windowUsed.has(probe.sessionNumber)) {
    return probe.sessionNumber;
  }
  for (let n = 1; n <= totalCycleSessions; n++) {
    if (!windowUsed.has(n)) return n;
  }
  if (prevStored !== null) return successor(prevStored);
  return probe.sessionNumber >= 1 ? probe.sessionNumber : 1;
};

/**
 * Re-calculates and synchronizes sessionNumber and totalSessionsInPackage across all
 * non-deleted, non-cancelled lessons of the same group (or private student) in chronological order.
 */
export const resequenceScheduledLessonsAfterChange = (
  allLessons: Lesson[],
  changedLesson: Partial<Lesson> | null | undefined,
  options?: {
    group?: Partial<Group> | null;
    student?: { id?: string; name?: string; groupId?: string; paymentPlan?: string; bundleSize?: number } | null;
    students?: Array<{ id: string; name: string; groupId?: string; paymentPlan?: string; bundleSize?: number }>;
    wrapMutation?: <T>(item: T) => T;
    // UNIFIED numbering (2026-12-11): ONLY the explicit manual correction
    // (setLessonSessionNumberAnchor) may re-derive numbers — it rewrites the
    // anchor lesson and every lesson after it from the new anchor, so the
    // tail follows the teacher's correction. Every automatic caller omits
    // this and gets the sticky behaviour. Never pass it from a cancel,
    // delete, restore, reschedule, move, sync or auto-generation path.
    rederiveFromAnchor?: boolean;
    // CANCEL COMPACTION (2026-12-11, Abdo's correction): the inverse of a
    // cancel. updateLesson passes this when a previously-cancelled lesson
    // is re-activated (previousStatus === 'cancelled' + new status): the
    // lesson takes its old number back and the tail shifts back UP by one,
    // so the sequence returns exactly to its pre-cancel state. A plain
    // restore of a soft-deleted lesson never passes this (delete never
    // shifted anything, so there is nothing to shift back).
    uncancelShiftUp?: boolean;
    // Team10 replacement 2026-12-21: the pivot was ALREADY cancelled
    // before this update (reschedule/re-cancel/group-move of a
    // cancelled lesson, or cancel+group-move seen from the NEW
    // group) — its number was freed at the original cancel, so
    // compaction must not run again from the new slot. Caller-known
    // fact only; resequence cannot distinguish it from a fresh
    // cancel by shape alone.
    suppressCancelCompaction?: boolean;
    // Review20 pass10 core #1: a group edit must not rewrite a manual
    // makeup's package size / session number (the sync map already
    // exempts manual lessons; resequence right after it undid that
    // for totalSessionsInPackage). Pass11 core #3: explicit manual
    // lessons (isAutoGenerated === false) are now preserved by
    // DEFAULT at every caller; this flag additionally preserves
    // legacy rows whose flag is undefined (updateGroup / generator).
    preserveNonAutoTotals?: boolean;
    // Pass12 core #2 + confirm-core P3: past lessons keep the
    // package total they were taught under (a cycle 4 -> 8 change
    // must not rewrite history to "x of 8"). Preservation is the
    // DEFAULT inside this helper (like Fix11's manual rule) — only
    // the boot caller passed todayStr, so every cancel/move/delete/
    // complete/restore/sync resequence rewrote past scheduled
    // lessons to the current cycle. Callers may still pass todayStr
    // to pin "today" (boot heal / tests); omitted = local today.
    // Completed lessons preserve their total at every caller.
    todayStr?: string;
  }
): Lesson[] => {
  if (!changedLesson || !Array.isArray(allLessons) || allLessons.length === 0) return allLessons;

  const grp = options?.group;
  const st = options?.student;
  const wrap = options?.wrapMutation || (<T>(item: T) => item);

  const scopeIndices: number[] = [];

  for (let idx = 0; idx < allLessons.length; idx++) {
    const l = allLessons[idx];
    if (!l || isGoneLessonRow(l) || normToken(l.status) === 'cancelled') continue; // R31
    if (doesLessonMatchScope(l, changedLesson, { group: grp, student: st, students: options?.students })) {
      scopeIndices.push(idx);
    }
  }

  if (scopeIndices.length === 0) return allLessons;

  scopeIndices.sort((idxA, idxB) => compareLessonsChronologically(allLessons[idxA], allLessons[idxB]));

  const sampleLesson = allLessons[scopeIndices[0]] || changedLesson;
  const isPerLesson = Boolean(
    isGroupPerLesson(grp) ||
    (!grp && st && (normToken(st.paymentPlan) === 'per_lesson' /* round19 */ || recordedCount(st.bundleSize) === 1)) ||
    (!grp && !st && recordedCount(sampleLesson?.totalSessionsInPackage) === 1)
  );

  const totalCycleSessions = isPerLesson
    ? 1
    : recordedCount(grp?.sessionCount) > 1
      ? recordedCount(grp?.sessionCount)
      : recordedCount(st?.bundleSize) > 1
        ? recordedCount(st?.bundleSize)
        : recordedCount(sampleLesson?.totalSessionsInPackage) > 1
          ? recordedCount(sampleLesson?.totalSessionsInPackage)
          : 4;

  // UNIFIED numbering (2026-12-11): STICKY resequence. A lesson that already
  // has a valid stored sessionNumber keeps it — deleting, restoring or
  // rescheduling a neighbouring lesson, a partial list, or a lost anchor
  // must never move it. Only lessons with NO stored number (newly created /
  // legacy rows) get one, continuing from the previous lesson's stored
  // number. The anchor/starting formula is only the fallback inside
  // assignSessionNumberForNewLesson, never a rewrite.
  // EXCEPTION 1 — rederiveFromAnchor (explicit manual correction only): the
  // anchor lesson and every lesson after it are re-derived from the new
  // anchor, so the tail follows the teacher's correction. Lessons BEFORE
  // the anchor are never touched (history stays as it was).
  // EXCEPTION 2 — CANCEL COMPACTION (Abdo 2026-12-11: "لو الحصة رقم 3
  // اتلغت ف إللي بعدها هتبقى 3 بردوا مش 4"): cancelling a lesson FREES its
  // number. A cycle is S DELIVERED sessions, so the whole tail after the
  // cancelled lesson shifts down by one — the next lesson takes the freed
  // number, the cycle boundary moves one lesson later, and every later
  // cycle shifts with it (exactly the engine's continuous-active-count
  // rule, TEST B/C/I). This is the ONE automatic rewrite: it is detected
  // from the changed lesson itself (status 'cancelled'), so the
  // cancelLesson / updateLesson paths need no flag. It is idempotent —
  // re-running it on an already compacted tail changes nothing.
  // EXCEPTION 3 — uncancelShiftUp (explicit flag from updateLesson only):
  // the exact inverse — the re-activated lesson takes its old number back
  // and the tail is re-derived with it counted, so the sequence returns
  // exactly to its pre-cancel state.
  //
  // How the tail is re-derived: walk the predecessor chain (stored numbers
  // must be consecutive predecessors) to find where this cycle starts and
  // how many ACTIVE lessons precede the pivot inside the cycle. Then every
  // active lesson after the pivot gets advance(cycleStart, activeCount-1),
  // where activeCount counts ACTIVE lessons from the cycle start. The
  // (cycleStart, activeBefore) pair is invariant to where the chain breaks
  // (pruned history, legacy gap): starting one lesson later moves the
  // start number one step ahead AND drops activeBefore by one, and the two
  // offsets cancel exactly — so the numbers come out right even on a
  // pruned list. A lesson with no stored number is skipped here (the main
  // loop fills it via the assign helper, which continues from the shifted
  // numbers). A manual anchor does NOT stop the shift: the anchor pin goes
  // stale when a cancel happens before it (noted in the record) — stopping
  // would duplicate a number instead.
  const rederive = Boolean(options?.rederiveFromAnchor);
  const advanceNum = (n: number, steps: number) => (((n - 1 + steps) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
  const clampNum = (n: number) => (((n - 1) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
  const validStoredNum = (l: Partial<Lesson> | null | undefined): number => {
    if (!l) return 0;
    const n = recordedCount(l.sessionNumber);
    return n >= 1 ? clampNum(n) : 0;
  };

  // shiftOverrides: allLessons index -> new sessionNumber, for the tail
  // lessons rewritten by a cancel compaction or an un-cancel shift-up.
  const shiftOverrides = new Map<number, number>();
  // Review22 P2: a one-off makeup (totalSessionsInPackage === 1, e.g.
  // 3/1) or a non-auto lesson on its OWN package size (total differs
  // from the group cycle) never consumed a cycle number — cancel
  // compaction must neither renumber it nor count it as active, and
  // un-cancel is the exact inverse. Counting it made the makeup take
  // the freed number and shifted the real tail one short.
  const isOutsideCycle = (l: Partial<Lesson> | null | undefined): boolean => {
    if (!l) return false;
    const total = recordedCount(l.totalSessionsInPackage);
    if (total === 1) return true;
    return l.isAutoGenerated === false && total > 1 && total !== totalCycleSessions;
  };
  if (!rederive && !isPerLesson && !isOutsideCycle(changedLesson as Partial<Lesson>)) {
    const isCancel = !options?.suppressCancelCompaction && !isGoneLessonRow(changedLesson) && normToken(changedLesson.status) === 'cancelled'; // R31
    const isUncancel = Boolean(options?.uncancelShiftUp) && normToken(changedLesson.status) !== 'cancelled' && !isGoneLessonRow(changedLesson); // R31
    if (isCancel || isUncancel) {
      // Scope list WITH cancelled/deleted lessons (they still held
      // numbers in the cycle, so the backward chain below must see them).
      const scopeAllSorted: Lesson[] = allLessons
        .filter(l => l && doesLessonMatchScope(l, changedLesson, { group: grp, student: st, students: options?.students }))
        .sort(compareLessonsChronologically);
      const pivotId = (changedLesson as Partial<Lesson>).id;
      const storedPivotIdx = pivotId ? scopeAllSorted.findIndex(l => trimId(l.id) === trimId(pivotId)) : -1;
      // Team10 2026-12-21: cancel+move in one update — updateLesson
      // passes the pivot at its ORIGINAL slot while the stored row
      // already sits at the new date. Compaction must run from the
      // original position (the freed number is there), so a pivot
      // whose date/time differ from its stored row is positioned
      // virtually and the stored row itself is skipped everywhere.
      const storedPivot = storedPivotIdx >= 0 ? scopeAllSorted[storedPivotIdx] : undefined;
      const pivotMoved = Boolean(storedPivot && (
        (normalizeDateToISO(changedLesson.date || '') || changedLesson.date || '')
          !== (normalizeDateToISO(storedPivot.date || '') || storedPivot.date || '')
        || normalizeTime(changedLesson.time) !== normalizeTime(storedPivot.time)
      ));
      let pivotIdx = storedPivotIdx;
      if (pivotIdx === -1 || pivotMoved) {
        // Not in the list (e.g. a twin-prepended cancel) or virtual
        // original-slot pivot: it sits just BEFORE the first lesson
        // at-or-after its slot.
        const insertion = scopeAllSorted.findIndex(
          l => trimId(l.id) !== trimId(pivotId) && compareLessonsChronologically(l, changedLesson as Lesson) >= 0
        );
        pivotIdx = insertion === -1 ? scopeAllSorted.length - 1 : insertion - 1;
      }
      const predNum = (n: number) => (((n - 2) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
      const succNum = (n: number) => advanceNum(n, 1);
      // Immediate in-cycle neighbours (cancelled/outside-cycle rows
      // and the pivot's own stored row never decide the guard).
      const neighbour = (dir: -1 | 1): Lesson | undefined => {
        for (let j = pivotIdx + dir; j >= 0 && j < scopeAllSorted.length; j += dir) {
          const l = scopeAllSorted[j];
          if (!l || l.id === pivotId || normToken(l.status) === 'cancelled' || isOutsideCycle(l)) continue; // round19
          return l;
        }
        return undefined;
      };
      const prevRow = neighbour(-1);
      const nextRow = neighbour(1);
      const prevStored = validStoredNum(prevRow);
      const nextStored = validStoredNum(nextRow);
      const nextIsActiveStored = Boolean(nextRow && !isGoneLessonRow(nextRow) && nextStored >= 1); // R31
      let pivotNum = validStoredNum(changedLesson as Partial<Lesson>);
      // Team10: un-cancel+move reactivates the lesson at a NEW slot —
      // its old number belongs to the old position. When the tail has
      // not already compacted into that number (next !== pivot), the
      // pivot takes the number its new neighbours imply and the tail
      // shifts after it, instead of duplicating the old number.
      if (isUncancel && pivotNum >= 1
        && (!nextRow || (nextIsActiveStored && nextStored !== pivotNum))) {
        if (prevStored >= 1 && pivotNum !== succNum(prevStored)) pivotNum = succNum(prevStored);
        else if (!prevRow && pivotNum !== predNum(nextStored)) pivotNum = predNum(nextStored);
      }
      // Legacy pivot with no stored number: derive it from its
      // neighbours so the freed/retaken number still shifts the tail
      // (previously compaction silently skipped and left a gap).
      if (pivotNum < 1) {
        pivotNum = prevStored >= 1 ? succNum(prevStored) : nextStored >= 1 ? predNum(nextStored) : 0;
      }
      // Team10 guard: a re-cancel / restore-of-cancelled / double
      // un-cancel, or a tail the teacher manually re-anchored after
      // the original transition, must not be re-derived — the old
      // code shifted it again and wiped the manual anchor. Evidence
      // the transition already happened (or the tail was re-anchored
      // around it): the next active lesson already holds the number
      // compaction would give it (cancel) / the successor an
      // un-cancel would restore, or the consecutive tail chain
      // already contains the pivot's number under another lesson.
      // A mere gap in stored numbers (pruned history, Fix11 shape:
      // 1, [2 cancelled], 4 in an 8-cycle) contains no such evidence
      // and still compacts. Inconclusive neighbours (deleted /
      // numberless next row) keep the previous behaviour.
      let tailChainContainsPivot = false;
      if (nextIsActiveStored && pivotNum >= 1) {
        let expected = nextStored;
        for (let j = pivotIdx + 1; j < scopeAllSorted.length; j++) {
          const l = scopeAllSorted[j];
          if (!l || l.id === pivotId || normToken(l.status) === 'cancelled' || isOutsideCycle(l)) continue; // round19
          const stored = validStoredNum(l);
          if (!stored || stored !== expected) break;
          if (stored === pivotNum) { tailChainContainsPivot = true; break; }
          expected = succNum(stored);
        }
      }
      const shiftApplies = !nextIsActiveStored || (isCancel
        ? nextStored !== pivotNum && (nextStored === succNum(pivotNum) || !tailChainContainsPivot)
        : nextStored === pivotNum || (nextStored !== succNum(pivotNum) && !tailChainContainsPivot));
      if (pivotNum >= 1 && shiftApplies) {
        if (isUncancel && storedPivot && validStoredNum(storedPivot) !== pivotNum) {
          const idx = allLessons.indexOf(storedPivot);
          if (idx >= 0) shiftOverrides.set(idx, pivotNum);
        }
        let cycleStartNum = pivotNum;
        let activeBefore = 0;
        for (let j = pivotIdx - 1; j >= 0; j--) {
          // The pivot's own stored row (virtual original-slot pivot)
          // and outside-cycle makeups never break/count in the chain.
          if (trimId(scopeAllSorted[j]?.id) === trimId(pivotId) || isOutsideCycle(scopeAllSorted[j])) continue;
          const stored = validStoredNum(scopeAllSorted[j]);
          if (!stored || stored !== predNum(cycleStartNum)) break;
          cycleStartNum = stored;
          const prev = scopeAllSorted[j];
          // Review 2026-12-15 P1-7: a DELETED lesson still occupies its
          // stored number (delete never renumbered the tail), so it
          // counts here — excluding it shifted the tail by two and
          // duplicated a session number. Only cancelled frees a number.
          if (prev && normToken(prev.status) !== 'cancelled') activeBefore++; // round19
        }
        // The pivot itself counts as an active lesson only on un-cancel
        // (it is re-activated); on cancel it is excluded from the count.
        let activeSeen = activeBefore + (isUncancel ? 1 : 0);
        for (let j = pivotIdx + 1; j < scopeAllSorted.length; j++) {
          const l = scopeAllSorted[j];
          if (!l || l.id === pivotId || normToken(l.status) === 'cancelled') continue; // round19
          // Outside-cycle makeup: not counted, never renumbered.
          if (isOutsideCycle(l)) continue;
          activeSeen++;
          if (isGoneLessonRow(l)) continue; // occupies its number, never rewritten (P1-7) R31
          const stored = validStoredNum(l);
          if (!stored) continue;
          const next = advanceNum(cycleStartNum, activeSeen - 1);
          const idx = allLessons.indexOf(l);
          if (idx >= 0 && next !== stored) shiftOverrides.set(idx, next);
        }
      }
    }
  }
  let anchorPos = scopeIndices.length;
  if (rederive) {
    for (let i = 0; i < scopeIndices.length; i++) {
      if (compareLessonsChronologically(allLessons[scopeIndices[i]], changedLesson as Lesson) >= 0) {
        anchorPos = i;
        break;
      }
    }
  }
  let result: Lesson[] | null = null;
  const working: Lesson[] = [...allLessons];
  // Confirm-core P3: resolve "today" once, defaulting internally so
  // past-preservation never depends on the caller passing todayStr.
  const effectiveTodayStr = options?.todayStr || formatLocalDate();

  for (let sequenceIndex = 0; sequenceIndex < scopeIndices.length; sequenceIndex++) {
    const idx = scopeIndices[sequenceIndex];
    const l = working[idx];
    // Pass11 core #3: preservation is the default for explicit
    // manual lessons — only 2 of ~17 callers passed the opt-in
    // flag, so any unrelated cancel/move/delete/complete/restore
    // reset a makeup's package size (and per-lesson forcing reset
    // it to 1/1). Legacy undefined rows keep the old behaviour
    // unless the caller passes the flag (named partial, pass10).
    const preserveNonAuto = l.isAutoGenerated === false
      || (Boolean(options?.preserveNonAutoTotals) && !l.isAutoGenerated);
    // Pass12 core #2 + confirm-core P3: history keeps its own
    // total/number at EVERY caller — completed always, past
    // (date < today, incl. still-'scheduled' held lessons) by
    // default via effectiveTodayStr. Today/future auto lessons
    // still normalize to the current cycle below.
    const preserveHistorical = normToken(l.status) === 'completed' // round19
      || (normalizeDateToISO(l.date) || l.date || '') < effectiveTodayStr;
    const storedValid = !isPerLesson
      && recordedCount(l.sessionNumber) >= 1
      && (preserveNonAuto || preserveHistorical || recordedCount(l.sessionNumber) <= totalCycleSessions);
    const sessionNumber = isPerLesson
      ? ((preserveNonAuto || preserveHistorical) && recordedCount(l.sessionNumber) >= 1
        ? recordedCount(l.sessionNumber)
        : 1)
      : shiftOverrides.has(idx)
        ? shiftOverrides.get(idx)!
        : (rederive && sequenceIndex >= anchorPos)
          ? calculateSequentialSessionNumber(l, working, {
            group: grp,
            student: st,
            students: options?.students
          })
          : storedValid
            ? recordedCount(l.sessionNumber)
            : assignSessionNumberForNewLesson(l, working, {
              group: grp,
              student: st,
              students: options?.students
            });

    const effectiveTotal = (preserveNonAuto || preserveHistorical) && recordedCount(l.totalSessionsInPackage) >= 1
      ? recordedCount(l.totalSessionsInPackage)
      : totalCycleSessions;
    if (
      l.sessionNumber !== sessionNumber ||
      l.totalSessionsInPackage !== effectiveTotal
    ) {
      if (!result) {
        result = [...allLessons];
      }
      const written = wrap({
        ...l,
        sessionNumber,
        totalSessionsInPackage: effectiveTotal,
      });
      result[idx] = written;
      working[idx] = written;
    }
  }

  return result || allLessons;
};

export const normalizeTime = (t?: string): string => {
  if (!t || typeof t !== 'string') return '';
  // Tenth review P2: Arabic-Indic / Eastern digits and Arabic period
  // words (٣:٠٠ م, 3:00 مساءً) must parse like their Latin forms —
  // chronological ordering and overlap checks read this output.
  const clean = t.trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/：/g, ':')
    .replace(/\s*(صباحاً|صباحا|صباح)\s*$/i, ' am')
    .replace(/\s*(مساءً|مساءا|مساء)\s*$/i, ' pm');
  // Review23 round3: hour-only forms ("5 PM", "٥ م") returned raw, so
  // slot keys/sorts disagreed with the same slot written "17:00"
  // (parseTime already honoured them; normalizeTime did not).
  const ampmMatch = clean.match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(a\.?m\.?|p\.?m\.?|ص|م)$/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    // DiscoveryA: an out-of-range 12-hour time ('13:00 PM', '5:99 PM')
    // is not a time — returning it normalized let an invisible lesson
    // save at a slot no calendar can show.
    const period = ampmMatch[3].toLowerCase().replace(/\./g, '');
    // "0:30 AM" is 00:30 (imports write it); "0:30 PM" is not a time.
    if (h > 12 || (h < 1 && period !== 'am' && period !== 'ص')
      || parseInt(ampmMatch[2] || '0', 10) > 59) return '';
    const m = (ampmMatch[2] || '0').padStart(2, '0');
    if ((period === 'pm' || period === 'م') && h < 12) h += 12;
    if ((period === 'am' || period === 'ص') && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  }
  const parts = clean.split(':');
  // Review21: "17:00:00" (seconds form from imports/sync) must read
  // as 17:00 — returning it raw broke every slot-key/time equality.
  if ((parts.length === 2 || parts.length === 3)
    && /^\d{1,2}$/.test(parts[0].trim()) && /^\d{1,2}$/.test(parts[1].trim())
    && (parts.length === 2 || /^\d{1,2}$/.test(parts[2].trim()))) {
    // DiscoveryA: '25:00' / '17:99' must not normalize into a slot.
    if (parseInt(parts[0], 10) > 23 || parseInt(parts[1], 10) > 59
      || (parts.length === 3 && parseInt(parts[2], 10) > 59)) return '';
    return `${parts[0].trim().padStart(2, '0')}:${parts[1].trim().padStart(2, '0')}`;
  }
  // Review23 round3: bare hour ("17" / "9") is that hour on the hour.
  if (/^\d{1,2}$/.test(clean)) {
    const h = parseInt(clean, 10);
    return h <= 23 ? `${String(h).padStart(2, '0')}:00` : '';
  }
  // Review23 round4: unrecognised junk ("abc") passed through raw, so
  // it sorted AFTER 23:00 in chronological compares while every other
  // corrupt time ("25:00") reads ''/first. Not a time is not a time.
  return '';
};

export const normalizeName = (name?: string): string => {
  if (!name) return '';
  return name.trim().toLowerCase().replace(/[_–—\-]+/g, ' ').replace(/\s+/g, ' ');
};

/**
 * Review18 #14: a group the teacher may still pick in add-lesson /
 * homework / set-link / start-lesson lists. Archived and soft-deleted
 * (tombstoned) groups are never selectable — picking one created a
 * lesson/homework/link for a group that no longer exists on the
 * filtered screens, so the record silently vanished.
 */
export function isSelectableGroup(
  group: { status?: string; deleted?: boolean } | null | undefined
): boolean {
  // Review23 round15: capitalised "Archived" was selectable.
  return Boolean(group) && !isGoneEntityRow(group); // R31 variant flags
}

export function filterSelectableGroups<T extends { status?: string; deleted?: boolean }>(
  groups: T[] | null | undefined
): T[] {
  return (groups || []).filter((g) => isSelectableGroup(g));
}

const checkOverlapInternal = (l1: any, l2: any, includeSameGroup: boolean) => {
  if (!l1 || !l2) return false;
  // Review18 #13: a soft-deleted lesson never conflicts — it blocked
  // saving a real lesson in its old slot with a phantom conflict.
  if (isGoneLessonRow(l1) || isGoneLessonRow(l2)) return false; // R31
  // Review23 round6: two distinct id-less lessons both had
  // id === undefined and read as "the same lesson" — a real
  // double-booking passed with no conflict warning.
  if (trimId(l1.id) && trimId(l1.id) === trimId(l2.id)) return false; // R31 padded id
  // Review21: same calendar day in different stored formats
  // (19.12.2026 vs 2026-12-19, zoned ISO) is the same day — raw
  // string equality hid real double-bookings.
  const overlapDate1 = normalizeDateToISO(String(l1.date || '')) || l1.date;
  const overlapDate2 = normalizeDateToISO(String(l2.date || '')) || l2.date;
  // Team09: adjacent days can still collide past midnight
  // (23:30+60m vs next-day 00:15) — only a >1 day gap is safe.
  const dayNumOf = (iso: any) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
  };
  const day1 = dayNumOf(overlapDate1);
  const day2 = dayNumOf(overlapDate2);
  if (Number.isFinite(day1) && Number.isFinite(day2)) {
    if (Math.abs(day1 - day2) > 1) return false;
  } else if (overlapDate1 !== overlapDate2) return false;
  
  // Completed and cancelled sessions have already concluded or been voided; they must NEVER trigger active schedule conflicts
  // Review23 round15: capitalised Completed/Cancelled raised a
  // phantom double-booking conflict.
  const isDone = (l: any) => normToken(l.status) === 'completed' || normToken(l.status) === 'cancelled'
    || normToken(l.report?.attendanceStatus) === 'completed';
  const isL1Done = isDone(l1);
  const isL2Done = isDone(l2);
  if (isL1Done || isL2Done) {
    return false;
  }

  // If both lessons belong to the exact same group, it's a duplicate record of the same group session, not a schedule conflict between different groups.
  // Review20 pass8 core #1: the generation/duration guards use the
  // including-same-group variant below — a locked/makeup lesson of the
  // SAME group surviving at a different time is a real second session
  // the teacher would double-book. Only the exact same slot (same
  // date+time duplicate record) stays exempt there.
  if (trimId(l1.groupId) && trimId(l2.groupId) && trimId(l1.groupId) !== 'quick_group' && trimId(l1.groupId) === trimId(l2.groupId)) {
    if (!includeSameGroup) return false;
    if (normalizeTime(l1.time) === normalizeTime(l2.time)) return false;
  }

  // Review19 #34: no week-A/week-B exemption here. This function only
  // reaches this point when both lessons share the SAME actual date
  // (different dates returned false above), so an A-tagged and a
  // B-tagged makeup lesson at the same date+time really do collide —
  // the old exemption silenced exactly that warning.

  const getMins = (t: string): number | null => {
    if (!t) return null;
    // 12h / Arabic-digit times go through normalizeTime first —
    // splitting raw "3:00 PM" read it as 03:00.
    const parts = normalizeTime(t).split(':').map(Number);
    const h = parts[0];
    const m = parts[1];
    // Discovery 2026-12-21: an unparseable/out-of-range time used to read
    // as 00:00, inventing a midnight conflict (and hiding the real one).
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  };
  const s1 = getMins(l1.time);
  const s2 = getMins(l2.time);
  if (s1 === null || s2 === null) return false;
  // A corrupt non-positive duration must not shrink the lesson to nothing
  // and hide a real double-booking; fall back to the standard hour.
  const durationOf = (l: any) => {
    const d = parseHumanNumber(l.durationMinutes); // R31 boolean/Arabic duration
    return Number.isFinite(d) && d > 0 ? Math.min(720, d) : 60; // Team09 cap
  };
  const abs1 = (Number.isFinite(day1) ? day1 * 1440 : 0) + s1;
  const abs2 = (Number.isFinite(day2) ? day2 * 1440 : 0) + s2;
  return abs1 < abs2 + durationOf(l2) && abs2 < abs1 + durationOf(l1);
};

export const checkOverlap = (l1: any, l2: any) => checkOverlapInternal(l1, l2, false);

/** Review20 pass8 core #1: overlap probe for lesson GENERATION and
 * duration lengthening, where a same-group surviving (locked/makeup)
 * lesson at a different time is a genuine conflict. Exact same
 * date+time duplicates, deleted/completed/cancelled stay exempt. */
export const checkOverlapIncludingSameGroup = (l1: any, l2: any) =>
  checkOverlapInternal(l1, l2, true);

/**
 * Review20 pass8 core #4: ONE locked/historical lesson definition for
 * every sweep and duration probe. The three divergent copies missed
 * in-progress lessons (lengthened unprobed), quizScore-only and
 * studentAttendance-only report locks, and paymentStatus:'paid'
 * (soft-deleted by a UI schedule edit although the generator sweep
 * preserved them). A locked lesson is never swept/regenerated and
 * must be probed before its duration is lengthened.
 */
export function isHistoricalOrLockedLesson(
  lesson: any,
  todayStr: string
): boolean {
  if (!lesson) return true;
  if (isGoneLessonRow(lesson)) return true; // R31
  const date = normalizeDateToISO(lesson.date) || lesson.date || '';
  // Review23 round3: a variant todayStr ("21.12.2026") made EVERY
  // ISO date compare "before today" — future standing lessons read
  // historical/locked and sweeps/regeneration skipped them.
  const todayIso = normalizeDateToISO(String(todayStr || '')) || todayStr;
  if (date && todayIso && date < todayIso) return true;
  if (normToken(lesson.status) !== 'scheduled') return true; // round16
  // Pass11-restored: an explicitly restored / pull-refresh-healed
  // lesson is teacher intent, like a manual makeup — every sweep
  // sharing this lock (refresh purge, archiveGroup, updateGroup,
  // generateGroupScheduleLessons, biweekly finder) must keep it
  // even while it still carries isAutoGenerated from before the
  // restore. Deleted/cancelled rows already returned true above,
  // so a later deliberate deletion is unaffected.
  if ((lesson as any).restoredAt) return true;
  // Pass10 core #2 / pass11 core #2 data terms live in
  // lessonCarriesTeacherData (scheduleUtils) since cross-fix P2-1,
  // shared with the stale-tombstone predicate and the projector.
  return lessonCarriesTeacherData(lesson);
}

/**
 * Review20 pass8 core #1: does a same-group lesson SURVIVE alongside a
 * newly generated one (so generation must not overlap it)? Locked
 * lessons and manually created/moved lessons (makeups — explicit
 * edits clear isAutoGenerated) survive; a lesson matching a current
 * schedule slot survives. A stale auto-generated unlocked lesson at
 * a non-slot time is sweep fodder from the schedule edit that moved
 * the slot — probing against it would block the very regeneration
 * that replaces it.
 */
export function isSurvivingSameGroupLesson(
  lesson: any,
  todayStr: string,
  matchesCurrentSlot: boolean
): boolean {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  if (matchesCurrentSlot) return true;
  if (!lesson.isAutoGenerated) return true;
  return isHistoricalOrLockedLesson(lesson, todayStr);
}

/**
 * Device bug 2026-12-18 twin: "group already handled a lesson today"
 * suppression in the rolling generator counted ANY completed/cancelled
 * lesson that date, so a cancelled lesson at the OLD time (16:00)
 * suppressed generating the moved slot (13:00) for today. Only a handled
 * lesson ON one of today's standing slots counts — including a standing
 * lesson moved to another time, whose auto id embeds the original slot
 * time (same rule as the projector, Army09 #2).
 */
export function isHandledLessonForSlotTimes(
  lesson: any,
  slotTimes: Set<string>,
  groupId: string,
  dateStr: string
): boolean {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  // Review23 round15: capitalised Completed was not "handled", so
  // the generator could re-create the slot.
  const handled = normToken(lesson.status) === 'completed' || normToken(lesson.status) === 'cancelled'
    || normToken(lesson.status) === 'in_progress' || Boolean(lesson.report?.attendanceStatus);
  if (!handled) return false;
  if (slotTimes.has(normalizeTime(lesson.time) || lesson.time)) return true;
  // Review23 round3: deterministic ids embed the ISO date — a
  // variant dateStr argument never matched the moved-lesson prefix.
  const autoPrefix = `l_auto_${trimId(groupId)}_${normalizeDateToISO(String(dateStr || '')) || dateStr}_`;
  if (typeof lesson.id === 'string' && lesson.id.startsWith(autoPrefix)) {
    const hhmm = lesson.id.slice(autoPrefix.length);
    if (/^\d{3,4}$/.test(hhmm)) {
      const movedFrom = normalizeTime(`${hhmm.slice(0, -2)}:${hhmm.slice(-2)}`);
      return slotTimes.has(movedFrom);
    }
  }
  return false;
}

export const isSameLessonTarget = (l1: any, l2: any, students?: any[], studentsById?: Map<string, any>): boolean => {
  if (!l1 || !l2) return false;
  // If both belong to the exact same group
  if (trimId(l1.groupId) && trimId(l2.groupId) && trimId(l1.groupId) !== 'quick_group' && trimId(l1.groupId) === trimId(l2.groupId)) {
    return true;
  }
  if (trimId(l1.groupId) && trimId(l2.groupId) && trimId(l1.groupId) !== 'quick_group' && trimId(l2.groupId) !== 'quick_group' && trimId(l1.groupId) !== trimId(l2.groupId)) {
    return false;
  }
  // If both belong to the exact same student ID (never merge by student name!)
  if (trimId(l1.studentId) && trimId(l2.studentId)) {
    return trimId(l1.studentId) === trimId(l2.studentId);
  }
  // Cross check if student belongs to the group
  const stId = trimId(l1.studentId) || trimId(l2.studentId);
  const grpId = trimId(l1.groupId) || trimId(l2.groupId);
  if (stId && grpId && grpId !== 'quick_group') {
    const st = studentsById ? (studentsById.get(stId) || [...studentsById.values()].find((x: any) => trimId(x?.id) === stId))
      : (Array.isArray(students) ? students.find(s => trimId(s.id) === stId) : undefined);
    if (st && trimId(st.groupId) === grpId) {
      return true;
    }
  }
  return false;
};

/**
 * R1-7 / N22 (third pass): effective online-ness — a GROUP lesson is online
 * only when BOTH the lesson and its group are online. A lesson mistyped
 * 'online' for an offline group (e.g. created before the quick-start modal
 * learned the group's type) must never show Grain/Zoom UI. A genuinely
 * online 1-on-1 (a studentId is set, even for a student of an offline
 * group) keeps it. Single source of truth for every surface that gates
 * Zoom UI on a lesson (LessonControlModal, timeline, reminder modal,
 * dispatch queue, queue message builders, tomorrow widget).
 */
export const isEffectivelyOnlineLesson = (lesson: any, targetGroup?: any): boolean => {
  if (!lesson) return false;
  const isUntargetedGroupLesson = Boolean(lesson.groupId && !lesson.studentId);
  return normToken(lesson.type) === 'online' && !(isUntargetedGroupLesson && normToken(targetGroup?.type) === 'offline');
};

export const areDuplicateLessons = (l1: any, l2: any, students?: any[], studentsById?: Map<string, any>): boolean => {
  if (!l1 || !l2 || (trimId(l1.id) && trimId(l1.id) === trimId(l2.id))) return false; // R31
  if (isGoneLessonRow(l1) || isGoneLessonRow(l2)) return false; // R31
  // N6 (third pass): a cancelled lesson must never be the authoritative twin
  // of a live lesson. A lesson re-created at a slot occupied by a cancelled
  // lesson is a new lesson, not a duplicate of the cancelled one — otherwise
  // the creation write's own dedupe keeps the cancelled record and destroys
  // the new lesson. Two cancelled lessons at one slot still dedupe.
  if ((normToken(l1.status) === 'cancelled') !== (normToken(l2.status) === 'cancelled')) return false;
  // Review21: see checkOverlapInternal — format-variant same day.
  const dupDate1 = normalizeDateToISO(String(l1.date || '')) || l1.date;
  const dupDate2 = normalizeDateToISO(String(l2.date || '')) || l2.date;
  if (dupDate1 !== dupDate2) return false;

  if (!isSameLessonTarget(l1, l2, students, studentsById)) return false;

  const t1 = normalizeTime(l1.time);
  const t2 = normalizeTime(l2.time);

  // Distinct non-overlapping times on the same date are separate lessons (e.g. 16:00 and 19:00),
  // even when both share sessionNumber === 1 (per-lesson groups or pre-resequencing).
  if (t1 && t2 && t1 !== t2) {
    if (normToken(l1.status) === 'completed' && normToken(l2.status) === 'completed') {
      return false;
    }
    return checkOverlap(l1, l2);
  }

  // Exact same normalized start time on the same date for the same target -> true duplicate
  if (t1 && t2 && t1 === t2) {
    return true;
  }

  // Both lack a valid start time
  if (!t1 && !t2) {
    const sameSession = Boolean(l1.sessionNumber && l2.sessionNumber && l1.sessionNumber === l2.sessionNumber);
    if (normToken(l1.status) === 'completed' && normToken(l2.status) === 'completed' && !sameSession) { // round19
      return false;
    }
    return true;
  }

  // One has a start time and one does not: never merge two distinct completed/cancelled lessons
  const hasEngagement = (l: any) =>
    normToken(l.status) === 'completed' ||
    normToken(l.status) === 'cancelled' ||
    Boolean(l.report?.attendanceStatus || l.report?.teacherNotes) ||
    (Number(l.amountPaid) || 0) > 0;
  if (hasEngagement(l1) && hasEngagement(l2)) {
    return false;
  }
  return Boolean(l1.sessionNumber && l2.sessionNumber && l1.sessionNumber === l2.sessionNumber);
};

/**
 * P20 (fifth-pass): N38's newer-wins rule, duplicated here instead of
 * imported from lessonPersistenceEngine.ts — that module imports
 * pickAuthoritativeLesson from this file, so importing it back would be
 * circular. Same semantics as `newerPaymentAmountWins` there: a strictly
 * newer side wins, but only with a non-zero amount, so a newer copy that
 * simply never recorded a payment cannot zero a recorded one; max() is
 * the tie-break when neither side is strictly newer.
 */
function newerPaymentAmountWins(
  existingAmount: number,
  incomingAmount: number,
  existingTs: number,
  incomingTs: number
): number {
  if (incomingTs > existingTs && incomingAmount > 0) return incomingAmount;
  if (existingTs > incomingTs && existingAmount > 0) return existingAmount;
  return Math.max(existingAmount, incomingAmount);
}

/**
 * P20: per-entry timestamp, same rule as `paymentEntryTimestamp` in
 * lessonPersistenceEngine.ts — an entry's own paidAt / updatedAt when
 * present, floored by the lesson record's updatedAt (a correction bumps
 * the lesson, so the entry cannot be older than the record that carries
 * it). Entries with no timestamp at all read the lesson timestamp.
 */
function paymentEntryTimestamp(
  entry: Record<string, any> | undefined | null,
  lessonTs: number
): number {
  const raw = (entry as any)?.paidAt ?? (entry as any)?.updatedAt;
  return Math.max(recordedStamp(raw), lessonTs); // R31 stamp shapes
}

export const pickAuthoritativeLesson = (l1: any, l2: any): { survivor: any; duplicate: any } => {
  const statusScore = (s: string) => {
    const t = normToken(s); // round19: variant status scores like canonical
    if (t === 'completed') return 100;
    if (t === 'cancelled') return 80;
    if (t === 'in_progress') return 60;
    if (t === 'pending_action') return 40;
    if (t === 'scheduled') return 20;
    return 0;
  };

  const hasPaidSP = (l: any) => {
    if (!l.studentPayments || typeof l.studentPayments !== 'object') return false;
    return Object.values(l.studentPayments).some((sp: any) => normToken(sp?.paymentStatus) === 'paid' || normToken(sp?.status) === 'paid'); // round19
  };

  const isL1Paid = normToken(l1.paymentStatus) === 'paid' || normToken(l1.report?.paymentStatus) === 'paid' || hasPaidSP(l1); // round19
  const isL2Paid = normToken(l2.paymentStatus) === 'paid' || normToken(l2.report?.paymentStatus) === 'paid' || hasPaidSP(l2); // round19

  // R31: grouped/Arabic amountPaid scored 0, boolean invented paid
  // points; numeric-string/seconds updatedAt read as epoch 0.
  const score1 = statusScore(l1.status) + (l1.report ? 50 : 0) + (recordedMoney(l1.amountPaid) > 0 ? 30 : 0) + (isL1Paid ? 80 : 0);
  const score2 = statusScore(l2.status) + (l2.report ? 50 : 0) + (recordedMoney(l2.amountPaid) > 0 ? 30 : 0) + (isL2Paid ? 80 : 0);

  const t1 = recordedStamp(l1.updatedAt);
  const t2 = recordedStamp(l2.updatedAt);
  // 2026-12-19: a live explicitly-restored / pull-refresh-healed
  // row must never lose dedupe to a deleted twin (same id or same
  // slot) — the deleted copy's report/paid score or newer stamp
  // silently re-deleted the healed standing lesson on the next
  // storage write, with no audit entry.
  const l1RestoredLive = !isGoneLessonRow(l1) && goneStamp((l1 as any).restoredAt);
  const l2RestoredLive = !isGoneLessonRow(l2) && goneStamp((l2 as any).restoredAt);
  const l1Wins = (l1RestoredLive && isGoneLessonRow(l2)) ? true
    : (l2RestoredLive && isGoneLessonRow(l1)) ? false
    : score1 > score2 || (score1 === score2 && t1 >= t2);

  let survivor = l1Wins ? { ...l1 } : { ...l2 };
  let duplicate = l1Wins ? { ...l2 } : { ...l1 };

  // P20: lesson timestamps for the newer-wins amount merges below.
  const survivorTs = l1Wins ? t1 : t2;
  const duplicateTs = l1Wins ? t2 : t1;

  // Merge valuable report data if survivor is missing it
  if (!survivor.report && duplicate.report) {
    survivor.report = duplicate.report;
  }
  
  // Merge studentPayments safely: if ANY student is marked paid in either record, they MUST remain paid!
  const mergedStudentPayments: Record<string, any> = {};
  const allStIds = new Set([
    ...Object.keys(duplicate.studentPayments || {}),
    ...Object.keys(survivor.studentPayments || {})
  ].map((k) => trimId(k)).filter(Boolean)); // R31 padded entry keys
  allStIds.forEach(stId => {
    const spSurv = entryForStudent(survivor.studentPayments, stId);
    const spDupe = entryForStudent(duplicate.studentPayments, stId);
    if (spSurv && spDupe) {
      const isPaid = normToken(spSurv.paymentStatus) === 'paid' || normToken(spSurv.status) === 'paid' || // round19
                     normToken(spDupe.paymentStatus) === 'paid' || normToken(spDupe.status) === 'paid';
      // Review23 round3: an exempted entry lost to a stale pending
      // twin and the student was re-billed. Exempted survives unless
      // the non-exempted entry is strictly newer (deliberate un-exempt).
      const survExempt = normToken(spSurv.paymentStatus) === 'exempted' || normToken(spSurv.status) === 'exempted'; // round19
      const dupeExempt = normToken(spDupe.paymentStatus) === 'exempted' || normToken(spDupe.status) === 'exempted'; // round19
      const survTs = paymentEntryTimestamp(spSurv, survivorTs);
      const dupeTs = paymentEntryTimestamp(spDupe, duplicateTs);
      const isExempted = !isPaid && (survExempt || dupeExempt)
        && !(survExempt && !dupeExempt && dupeTs > survTs)
        && !(dupeExempt && !survExempt && survTs > dupeTs);
      const mergedStatus = isPaid ? 'paid' : isExempted ? 'exempted'
        : (spSurv.paymentStatus || spDupe.paymentStatus || 'pending');
      mergedStudentPayments[stId] = {
        ...spDupe,
        ...spSurv,
        paymentStatus: mergedStatus,
        status: isPaid || isExempted ? mergedStatus : (spSurv.status || spDupe.status || 'pending'),
        // Review23 round3: survivor amountDue 0 (no-price sentinel)
        // overwrote the duplicate's recorded due via spread.
        amountDue: newerPaymentAmountWins(
          recordedMoney(spSurv.amountDue), recordedMoney(spDupe.amountDue), survTs, dupeTs), // R31
        // P20 (fifth-pass): N38's newer-wins rule, not an unconditional
        // max — a deliberate downward correction on the newer copy must
        // not be reverted by the stale copy's larger amount. Per-entry
        // timestamps (paidAt/updatedAt, floored by each lesson's
        // updatedAt), same as mergeLessonStudentPaymentsPreservingPaid.
        amountPaid: newerPaymentAmountWins(
          recordedMoney(spSurv.amountPaid ?? spSurv.amount),
          recordedMoney(spDupe.amountPaid ?? spDupe.amount), // R31
          paymentEntryTimestamp(spSurv, survivorTs),
          paymentEntryTimestamp(spDupe, duplicateTs)
        )
      };
    } else {
      mergedStudentPayments[stId] = spSurv || spDupe;
    }
  });
  if (allStIds.size > 0) {
    survivor.studentPayments = mergedStudentPayments;
  }

  // Review23 round3: report.studentPayments were dropped whole when
  // the survivor already had a report — paid/exempted entries that
  // lived only in the duplicate's report vanished from Finance.
  const dupeReportSP = duplicate.report?.studentPayments;
  if (survivor.report && dupeReportSP && typeof dupeReportSP === 'object') {
    const survReportSP = (survivor.report.studentPayments && typeof survivor.report.studentPayments === 'object')
      ? survivor.report.studentPayments : {};
    const mergedReportSP: Record<string, any> = { ...survReportSP };
    for (const [rawStId, spDupe] of Object.entries<any>(dupeReportSP)) {
      const stId = trimId(rawStId) || rawStId; // R31 padded entry key
      const spSurv = entryForStudent(mergedReportSP, stId);
      if (!spSurv) { mergedReportSP[stId] = spDupe; continue; }
      const paid = [spSurv, spDupe].some((sp: any) => normToken(sp?.paymentStatus) === 'paid' || normToken(sp?.status) === 'paid'); // round19
      const exempt = !paid && [spSurv, spDupe].some((sp: any) => normToken(sp?.paymentStatus) === 'exempted' || normToken(sp?.status) === 'exempted'); // round19
      mergedReportSP[stId] = {
        ...spDupe, ...spSurv,
        ...(paid ? { paymentStatus: 'paid', status: 'paid' } : exempt ? { paymentStatus: 'exempted', status: 'exempted' } : {}),
        amountDue: newerPaymentAmountWins(recordedMoney(spSurv.amountDue), recordedMoney(spDupe.amountDue), survivorTs, duplicateTs),
        amountPaid: newerPaymentAmountWins(recordedMoney(spSurv.amountPaid), recordedMoney(spDupe.amountPaid), survivorTs, duplicateTs), // R31
      };
    }
    survivor.report = { ...survivor.report, studentPayments: mergedReportSP };
  }

  // Preserve paid status if either record was marked paid
  if (normToken(duplicate.paymentStatus) === 'paid' || isL1Paid || isL2Paid) { // round19
    survivor.paymentStatus = 'paid';
    if (survivor.report) {
      survivor.report = { ...survivor.report, paymentStatus: 'paid' };
    }
  } else if (normToken(duplicate.paymentStatus) === 'exempted' && normToken(survivor.paymentStatus) !== 'exempted' // round19
    && !(survivorTs > duplicateTs)) {
    // Review23 round3: top-level exempted lost to a stale pending twin.
    survivor.paymentStatus = 'exempted';
  }
  // Review23 round3: lesson amountDue 0 sentinel overwrote recorded due.
  const mergedAmountDue = newerPaymentAmountWins(
    recordedMoney(survivor.amountDue), recordedMoney(duplicate.amountDue), survivorTs, duplicateTs);
  if (mergedAmountDue !== survivor.amountDue && (mergedAmountDue > 0 || survivor.amountDue !== undefined)) { // R31 normalize recorded form
    survivor.amountDue = mergedAmountDue;
  }

  // P20 (fifth-pass): same newer-wins rule as the per-student merge above
  // — the stale copy's larger amount must not revert a downward
  // correction on the newer copy.
  const mergedAmountPaid = newerPaymentAmountWins(
    recordedMoney(survivor.amountPaid),
    recordedMoney(duplicate.amountPaid),
    survivorTs,
    duplicateTs
  );
  if (mergedAmountPaid !== survivor.amountPaid && (mergedAmountPaid > 0 || survivor.amountPaid !== undefined)) { // R31 normalize recorded form
    survivor.amountPaid = mergedAmountPaid;
    if (survivor.report) {
      survivor.report.amountPaid = mergedAmountPaid;
    }
  }
  if (normToken(duplicate.status) === 'completed' && normToken(survivor.status) !== 'completed') { // round19
    survivor.status = 'completed';
  } else if (
    (normToken(duplicate.status) === 'cancelled' || normToken(duplicate.status) === 'in_progress' || normToken(duplicate.status) === 'pending_action') &&
    (!survivor.status || normToken(survivor.status) === 'scheduled')
  ) {
    survivor.status = normToken(duplicate.status);
  }
  // R33: the survivor itself may carry the Arabic/variant spelling
  // (مكتملة/مدفوع) — canonicalise so raw-status readers downstream
  // see the same state the merge just scored.
  if (['completed', 'cancelled', 'scheduled', 'in_progress', 'pending_action'].includes(normToken(survivor.status))) {
    survivor.status = normToken(survivor.status);
  }
  if (['paid', 'exempted', 'pending', 'partial', 'not_paid'].includes(normToken(survivor.paymentStatus))) {
    survivor.paymentStatus = normToken(survivor.paymentStatus);
  }

  if (Math.max(t1, t2) > 0) {
    survivor.updatedAt = Math.max(t1, t2);
  }
  const maxVer = Math.max(recordedCount(l1.version), recordedCount(l2.version)); // R31
  if (maxVer > 0) {
    survivor.version = maxVer;
  }
  const maxRev = Math.max(recordedCount(l1.originRevision), recordedCount(l2.originRevision)); // R31
  if (maxRev > 0) {
    survivor.originRevision = maxRev;
  }

  return { survivor, duplicate };
};

/**
 * L-D2 (2026-12-08, lesson flip-back): authoritative by-id dedup.
 * Same-id repeats keep the AUTHORITATIVE copy (pickAuthoritativeLesson:
 * completed > cancelled > report > paid), NOT the last occurrence — a stale
 * scheduled copy appended after a save must not wipe the save. First-seen
 * order is preserved; items without an id are dropped, exactly like the old
 * keep-last loops this replaces (AppContext updateFullLessonsStorage,
 * [lessons]-effect merge, saveMergedData; lessonPersistenceEngine
 * dedupeStrictById).
 */
export const deduplicateLessonsById = <T extends { id?: string }>(lessons: T[]): T[] => {
  if (!Array.isArray(lessons) || lessons.length === 0) return [];
  const byId = new Map<string, T>();
  const order: string[] = [];
  for (const item of lessons) {
    // R30: padded/numeric id (' l1 ', 123 vs '123') survived as a
    // second lesson row — double report/billing for one lesson.
    const id = trimId((item as any)?.id);
    if (!item || !id) continue;
    if (byId.has(id)) {
      const { survivor } = pickAuthoritativeLesson(byId.get(id), item);
      byId.set(id, survivor);
      continue;
    }
    byId.set(id, item);
    order.push(id);
  }
  return order.map((id) => byId.get(id) as T);
};

/**
 * L-D3 (2026-12-08, lesson flip-back): post-write confirmation for a
 * saveLessonReport. Returns the list of fields that show the save did NOT
 * stick (empty = the save is intact): the lesson is missing entirely, its
 * status is not 'completed', or its report is gone. Pure so the save guard
 * in AppContext (and tests) can share the exact check.
 */
export const detectLostLessonSave = (fullLessons: any[], lessonId: string): string[] => {
  const saved = (Array.isArray(fullLessons) ? fullLessons : []).find((l) => l && trimId(l.id) === trimId(lessonId)); // R30 padded id read as lost save
  if (!saved) return ['lesson-missing'];
  const lost: string[] = [];
  if (normToken(saved.status) !== 'completed') lost.push(`status:${saved.status || 'missing'}`);
  if (!saved.report) lost.push('report-missing');
  return lost;
};

export const deduplicateLessonList = (
  lessons: any[],
  students?: any[]
): { deduplicated: any[]; removedIds: Set<string>; idMap: Map<string, string>; hasChanges: boolean } => {
  if (!Array.isArray(lessons) || lessons.length === 0) {
    return { deduplicated: [], removedIds: new Set(), idMap: new Map(), hasChanges: false };
  }

  const removedIds = new Set<string>();
  const idMap = new Map<string, string>();
  const activeList: any[] = [];
  const deletedList: any[] = [];
  // L-D1 (2026-12-08, lesson flip-back): same-id repeats must NOT poison
  // removedIds. The old code added the id to removedIds on the repeat and
  // the second pass then skipped the ORIGINAL too
  // (`if (removedIds.has(candidate.id)) continue`), so a duplicated id
  // made the lesson VANISH entirely — and the projector re-created it
  // fresh/scheduled/empty ("comes back with no data"). Same-id repeats
  // now merge into ONE authoritative copy (pickAuthoritativeLesson:
  // completed wins, then report, then paid) and stay in the list.
  const byId = new Map<string, any>();
  const idOrder: string[] = [];
  let sameIdCollapsed = false;

  for (const l of lessons) {
    const id = trimId(l?.id); // R30: padded/numeric duplicate id
    if (!l || !id) continue;
    if (byId.has(id)) {
      const { survivor } = pickAuthoritativeLesson(byId.get(id), l);
      byId.set(id, survivor);
      sameIdCollapsed = true;
      continue;
    }
    byId.set(id, l);
    idOrder.push(id);
  }
  for (const id of idOrder) {
    const l = byId.get(id);
    // R30: deleted:'false' (truthy) parked a live lesson in the
    // deleted list; isDeleted/deletedAt tombstones stayed active.
    if (isGoneLessonRow(l)) {
      deletedList.push(l);
    } else {
      activeList.push(l);
    }
  }

  const studentsById = new Map<string, any>();
  if (Array.isArray(students)) {
    for (const st of students) {
      if (st && trimId(st.id)) studentsById.set(trimId(st.id), st);
    }
  }

  const survivors: any[] = [];
  // Bucket survivor indices by lesson.date so duplicate checks are O(1) per date instead of O(N^2)
  const survivorIndicesByDate = new Map<string, number[]>();

  for (const candidate of activeList) {
    if (removedIds.has(trimId(candidate.id))) continue;

    // Discovery 2026-12-21: bucket by NORMALIZED date — areDuplicateLessons
    // treats "19.12.2026" and "2026-12-19" as the same day, but raw-date
    // buckets never compared the pair, so the duplicate survived dedupe.
    const dateKey = normalizeDateToISO(String(candidate.date || '')) || String(candidate.date || '');
    const bucket = survivorIndicesByDate.get(dateKey);
    let existingIndex = -1;

    if (bucket) {
      for (let bIdx = 0; bIdx < bucket.length; bIdx++) {
        const sIdx = bucket[bIdx];
        if (areDuplicateLessons(survivors[sIdx], candidate, students, studentsById)) {
          existingIndex = sIdx;
          break;
        }
      }
    }

    if (existingIndex >= 0) {
      const existingSurvivor = survivors[existingIndex];
      const { survivor, duplicate } = pickAuthoritativeLesson(existingSurvivor, candidate);

      survivors[existingIndex] = survivor;
      removedIds.add(trimId(duplicate.id));
      idMap.set(trimId(duplicate.id), trimId(survivor.id));
    } else {
      const newIdx = survivors.length;
      survivors.push(candidate);
      if (bucket) {
        bucket.push(newIdx);
      } else {
        survivorIndicesByDate.set(dateKey, [newIdx]);
      }
    }
  }

  // L-D1: a same-id collapse shrinks the list even though no id lands in
  // removedIds anymore (the survivor keeps its id) — it is still a change
  // the startup healing effect must persist (AppContext :1654).
  const hasChanges = removedIds.size > 0 || sameIdCollapsed;
  const deduplicated = [...survivors, ...deletedList.filter(d => !removedIds.has(trimId(d.id)))];

  return { deduplicated, removedIds, idMap, hasChanges };
};

const extractNonVirtualLessonIds = (payment: any): string[] => {
  // R31: padded/numeric lesson ids never matched the same lesson, so
  // a paid record failed to cover its pending twin (double bill).
  const ids: string[] = [];
  if (Array.isArray(payment?.lessonIds)) {
    for (const id of payment.lessonIds) {
      const t = trimId(id);
      if (t && !t.startsWith('virtual_')) ids.push(t);
    }
  }
  const single = trimId(payment?.lessonId);
  if (single && !single.startsWith('virtual_') && !ids.includes(single)) ids.push(single);
  return Array.from(new Set(ids)).sort();
};
const normPayType = (v: unknown): string => normToken(v).replace(/[\s-]+/g, '_');

const buildInvoiceDedupeKey = (payment: any): string => {
  // R31: variant type / grouped amountDue / string bundleSize made
  // the same invoice two keys — billed twice.
  const studentId = trimId(payment?.studentId);
  const realIds = extractNonVirtualLessonIds(payment);
  const lessonSetOrCycleKey = realIds.length > 0
    ? `lessons:${realIds.join(',')}`
    : `cycle:${trimId(payment?.cycleId) || trimId(payment?.id)}`;
  // paymentType is part of identity: an advance/exemption record is
  // never the same billing as an ordinary record for the same lessons.
  return `${studentId}|${normPayType(payment?.paymentType)}|${String(payment?.dueDate || '').trim()}|${recordedCount(payment?.bundleSize)}|${recordedMoney(payment?.amountDue)}|${lessonSetOrCycleKey}`;
};

export const deduplicatePaymentsList = (
  payments: any[],
  lessonIdMap?: Map<string, string>
): { deduplicated: any[]; removedIds: Set<string>; hasChanges: boolean } => {
  if (!Array.isArray(payments) || payments.length === 0) {
    return { deduplicated: [], removedIds: new Set(), hasChanges: false };
  }

  const removedIds = new Set<string>();
  let modified = false;

  // 1. Remap lesson IDs if needed
  const mappedPayments = payments.map(p => {
    if (!p || !trimId(p.id)) return p;
    if (lessonIdMap && lessonIdMap.size > 0 && Array.isArray(p.lessonIds)) {
      const nextIds = p.lessonIds.map((lid: any) => lessonIdMap.get(trimId(lid)) || trimId(lid));
      const uniqueIds = Array.from(new Set(nextIds.filter(Boolean)));
      if (uniqueIds.length !== p.lessonIds.length || nextIds.some((id: string, idx: number) => id !== p.lessonIds[idx])) {
        modified = true;
        return { ...p, lessonIds: uniqueIds };
      }
    }
    return p;
  });

  // Separate valid paid and non-paid records. Tenth review P1-2:
  // tombstones are KEPT (deduped by id, deletion wins over a live
  // copy) — dropping them on every payment write let a sync peer's
  // live copy resurrect the deleted record.
  const paidPayments: any[] = [];
  const pendingPayments: any[] = [];
  const tombstoneById = new Map<string, any>();

  for (const p of mappedPayments) {
    if (!p || !trimId(p.id)) continue;
    // R31: deleted:'false' paid record was parked as a tombstone and
    // deleted its live twin; isDeleted/deletedAt tombstones stayed
    // live and resurrected the billing.
    if (isGoneEntityRow(p)) {
      if (!tombstoneById.has(trimId(p.id))) tombstoneById.set(trimId(p.id), p);
      continue;
    }
    // Review23 round15: capitalised Paid/Exemption duplicates both
    // survived as pending and billed the cycle twice.
    if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normPayType(p.paymentType) === 'exemption') {
      paidPayments.push(p);
    } else {
      pendingPayments.push(p);
    }
  }

  // Deduplicate paid payments among themselves in O(N) using Map by ID, lesson-ID set, and full key (P1 & P4)
  const dedupedPaid: any[] = [];
  const paidIndexById = new Map<string, number>();
  const paidIndexByLessonSet = new Map<string, number>();
  const paidIndexByFullKey = new Map<string, number>();

  for (const p of paidPayments) {
    const realIds = extractNonVirtualLessonIds(p);
    const lessonSetKey = realIds.length > 0 ? `${trimId(p.studentId)}::${normPayType(p.paymentType)}::${realIds.join(',')}` : '';
    const fullKey = buildInvoiceDedupeKey(p);

    let existingIdx = paidIndexById.get(trimId(p.id)) ?? -1;
    if (existingIdx === -1 && lessonSetKey && paidIndexByLessonSet.has(lessonSetKey)) {
      existingIdx = paidIndexByLessonSet.get(lessonSetKey)!;
    }
    if (existingIdx === -1 && paidIndexByFullKey.has(fullKey)) {
      existingIdx = paidIndexByFullKey.get(fullKey)!;
    }

    if (existingIdx >= 0) {
      const existing = dedupedPaid[existingIdx];
      const winner = recordedMoney(p.amountPaid) > recordedMoney(existing.amountPaid) ? p : existing; // R31
      const loser = winner === p ? existing : p;
      dedupedPaid[existingIdx] = winner;
      if (trimId(loser.id) !== trimId(winner.id)) {
        removedIds.add(trimId(loser.id));
      }
      paidIndexById.set(trimId(winner.id), existingIdx);
      if (lessonSetKey) paidIndexByLessonSet.set(lessonSetKey, existingIdx);
      paidIndexByFullKey.set(fullKey, existingIdx);
      modified = true;
    } else {
      const newIdx = dedupedPaid.length;
      dedupedPaid.push(p);
      paidIndexById.set(trimId(p.id), newIdx);
      if (lessonSetKey) paidIndexByLessonSet.set(lessonSetKey, newIdx);
      paidIndexByFullKey.set(fullKey, newIdx);
    }
  }

  // Index paid lesson IDs strictly per student (P2: match invoices by lesson ID)
  const paidLessonIdsByStudent = new Map<string, Set<string>>();

  for (const p of dedupedPaid) {
    const stId = trimId(p.studentId);
    if (!stId) continue;
    // Advance credit is not a billing: it must not make a pending
    // record for its linked lessons vanish in dedupe.
    if (normPayType(p.paymentType) === 'advance_payment') continue; // R31 variant advance

    let stIdsSet = paidLessonIdsByStudent.get(stId);
    if (!stIdsSet) {
      stIdsSet = new Set<string>();
      paidLessonIdsByStudent.set(stId, stIdsSet);
    }
    for (const lid of extractNonVirtualLessonIds(p)) {
      stIdsSet.add(lid);
    }
  }

  // Filter and deduplicate pending payments against PAID records of the SAME STUDENT and against each other by lesson IDs (P2 & P4)
  const dedupedPending: any[] = [];
  const pendingIndexById = new Map<string, number>();
  const pendingIndexByLessonSet = new Map<string, number>();

  for (const p of pendingPayments) {
    // Review 2026-12-15 P2-21: a pending copy sharing the ID of a
    // paid record is the same record — both used to survive when it
    // carried no lesson ids for the coverage check below to catch.
    if (paidIndexById.has(trimId(p.id))) { modified = true; continue; }
    const stId = trimId(p.studentId);
    const studentPaidLessonIds = stId ? paidLessonIdsByStudent.get(stId) : undefined;
    const realLessonIds = extractNonVirtualLessonIds(p);

    // Check if this pending payment's lesson IDs are ALREADY COVERED by paid records of the same student
    const isIdsCoveredByPaid = Boolean(
      studentPaidLessonIds &&
      studentPaidLessonIds.size > 0 &&
      realLessonIds.length > 0 &&
      realLessonIds.every((id: string) => studentPaidLessonIds.has(id))
    );

    if (isIdsCoveredByPaid) {
      removedIds.add(trimId(p.id));
      modified = true;
      continue;
    }

    const lessonSetKey = realLessonIds.length > 0 ? `${stId}::${normPayType(p.paymentType)}::${realLessonIds.join(',')}` : '';
    let existingPendingIdx = pendingIndexById.get(trimId(p.id)) ?? -1;
    if (existingPendingIdx === -1 && lessonSetKey && pendingIndexByLessonSet.has(lessonSetKey)) {
      existingPendingIdx = pendingIndexByLessonSet.get(lessonSetKey)!;
    }

    if (existingPendingIdx >= 0) {
      const existing = dedupedPending[existingPendingIdx];
      const winner = recordedMoney(p.amountPaid) > recordedMoney(existing.amountPaid) ? p : existing; // R31
      const loser = winner === p ? existing : p;
      dedupedPending[existingPendingIdx] = winner;
      if (trimId(loser.id) !== trimId(winner.id)) {
        removedIds.add(trimId(loser.id));
      }
      pendingIndexById.set(trimId(winner.id), existingPendingIdx);
      if (lessonSetKey) pendingIndexByLessonSet.set(lessonSetKey, existingPendingIdx);
      modified = true;
    } else {
      const newIdx = dedupedPending.length;
      dedupedPending.push(p);
      pendingIndexById.set(trimId(p.id), newIdx);
      if (lessonSetKey) pendingIndexByLessonSet.set(lessonSetKey, newIdx);
    }
  }

  const cleaned = [...dedupedPaid, ...dedupedPending]
    .filter(p => {
      if (tombstoneById.has(trimId(p.id))) { modified = true; return false; }
      return true;
    });
  const deduplicated = [...cleaned, ...tombstoneById.values()];
  return { deduplicated, removedIds, hasChanges: modified || removedIds.size > 0 };
};

// R31: Arabic attendance words are the same recorded state.
const attendanceTokenOf = (v: unknown): string => {
  const t = normToken(v);
  if (['present', 'حاضر', 'حاضرة', 'حضور'].includes(t)) return 'present';
  if (['late', 'متأخر', 'متأخرة', 'تأخير'].includes(t)) return 'late';
  if (['absent', 'غائب', 'غائبة', 'غياب'].includes(t)) return 'absent';
  return t;
};

export const calculateOverallAttendance = (lessons: any[], students: any[]) => {
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  const bump = (status: unknown) => {
    // Review23 round15: capitalised Present/Late/Absent counted nobody.
    const s = attendanceTokenOf(status);
    if (s === 'present') presentCount++;
    else if (s === 'late') lateCount++;
    else if (s === 'absent') absentCount++;
    // Unrecorded/unknown is NOT present — never invent attendance.
  };
  const seenLessonIds = new Set<string>();
  const seenLessonSlots = new Set<string>();

  (lessons || []).forEach(l => {
    // Team12: deleted lessons and duplicate rows counted attendance;
    // archived/deleted students (archived = does not exist) counted too;
    // a 1:1 lesson carrying a groupId counted every classmate.
    if (!l || isGoneLessonRow(l) || normToken(l.status) !== 'completed' || !l.report) return; // R31
    if (trimId(l.id)) {
      if (seenLessonIds.has(trimId(l.id))) return;
      seenLessonIds.add(trimId(l.id));
    }
    // Round11: an id-less duplicate row (or id-less twin of an id row)
    // at the same group/student slot counted attendance twice — the
    // seen-set keyed by id only. Different time/student stays distinct.
    const slotDate = normalizeDateToISO(String(l.date || ''));
    if (slotDate) {
      const slotKey = `${trimId(l.groupId)}|${trimId(l.studentId)}|${String(l.studentName || '').trim()}|${slotDate}|${normalizeTime(l.time) || String(l.time || '')}`;
      if (seenLessonSlots.has(slotKey)) return;
      seenLessonSlots.add(slotKey);
    }
    const map = l.report?.studentAttendance || {};
    const hasMap = Object.keys(map).length > 0;
    if (trimId(l.studentId)) {
      // Review23 round6: an archived/deleted 1:1 student still
      // counted (the group path filtered them, this path did not).
      const owner = (students || []).find(s => s && trimId(s.id) === trimId(l.studentId));
      if (owner && isGoneEntityRow(owner)) return; // R31
      bump(entryForStudent(map, trimId(l.studentId)) ?? map['single'] ?? l.report.attendanceStatus);
      return;
    }
    if (trimId(l.groupId)) {
      // Review23 round6: duplicate student rows counted attendance twice.
      const seenStudentIds = new Set<string>();
      const groupStudents = (students || []).filter(s => {
        if (!s || isGoneEntityRow(s) || trimId(s.groupId) !== trimId(l.groupId)) return false; // R31
        if (trimId(s.id)) {
          if (seenStudentIds.has(trimId(s.id))) return false;
          seenStudentIds.add(trimId(s.id));
        }
        return true;
      });
      if (groupStudents.length === 0) {
        // Review23 round15: a roster that exists but is all
        // archived/deleted counts nobody (archived = does not
        // exist); only a group with NO roster rows at all falls
        // back to the recorded map as the only evidence left.
        const hasRosterRows = (students || []).some(s => s && trimId(s.groupId) === trimId(l.groupId));
        if (!hasRosterRows) Object.values(map).forEach(bump);
        return;
      }
      groupStudents.forEach(st => {
        // With a map, membership names who was in the lesson — a
        // student missing from it (joined later) was not present.
        // The overall status is only the old-format (no map) fallback.
        if (hasMap) {
          const v = entryForStudent(map, trimId(st.id));
          if (v !== undefined) bump(v);
        } else {
          bump(l.report?.attendanceStatus);
        }
      });
    } else {
      bump(map['single'] ?? l.report.attendanceStatus);
    }
  });

  return { presentCount, lateCount, absentCount };
};

/**
 * Determines whether a lesson should be kept in the active RAM window:
 * - Always keeps non-deleted lessons within the 60-day cutoff or in scheduled/pending status.
 * - For completed lessons older than 60 days, keeps them ONLY if:
 *   1. They are at most 365 days old (date >= maxCutoffStr),
 *   2. The lesson itself is not paid or exempted, AND
 *   3. It belongs to at least one paying student (not exempted, not zero-fee) who has not yet paid for this lesson.
 */
export const shouldRetainLessonInActiveWindow = (
  lesson: Lesson,
  cutoffStr: string,
  maxCutoffStr: string,
  students: Student[] = [],
  groups: Group[] = []
): boolean => {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  if (!lesson.date || typeof lesson.date !== 'string') return true;
  // Discovery 2026-12-21: normalized compare — a paid 2019 lesson stored as
  // "31.12.2019" sorted after every ISO cutoff and was retained forever.
  const lessonDateIso = normalizeDateToISO(lesson.date) || lesson.date;
  // Review23 round3: variant cutoffs compared raw against the ISO
  // lesson date and evicted/retained the wrong side of the window.
  const cutoffIso = normalizeDateToISO(String(cutoffStr || '')) || cutoffStr;
  const maxCutoffIso = normalizeDateToISO(String(maxCutoffStr || '')) || maxCutoffStr;
  if (lessonDateIso >= cutoffIso) return true;
  // Never evict a group's cycle anchor lesson from the active RAM window
  if (lesson.groupId && Array.isArray(groups) && groups.length > 0) {
    const anchorGrp = groups.find(g => g && !isGoneEntityRow(g) && trimId(g.id) === trimId(lesson.groupId));
    if (anchorGrp?.cycleAnchorLessonId && trimId(anchorGrp.cycleAnchorLessonId) === trimId(lesson.id)) {
      return true;
    }
  }
  if (normToken(lesson.status) === 'scheduled' || isPendingStatus(lesson.status)) return true; // round16

  if (normToken(lesson.status) !== 'completed') return false;
  if (lessonDateIso < maxCutoffIso) return false;

  const lessonPayStatus = normToken(lesson.paymentStatus); // round16
  const reportPayStatus = normToken(lesson.report?.paymentStatus);
  // Review23 round3: a groupless paid-on-0 stamp settles nothing
  // (0 is never paid) — evicting the lesson hid a real due from
  // every RAM-window surface. Group report-card paid may carry no
  // per-lesson amount and still evicts, as before.
  const paidStamp = lessonPayStatus === 'paid' || reportPayStatus === 'paid';
  const moneyBehind = recordedMoney(lesson.amountPaid) > 0
    || recordedMoney(lesson.report?.amountPaid) > 0; // R31 grouped/Arabic/boolean
  if (
    lessonPayStatus === 'exempted' ||
    reportPayStatus === 'exempted' ||
    (paidStamp && (moneyBehind || Boolean(lesson.groupId && lesson.groupId !== 'quick_group')))
  ) {
    return false;
  }

  const grp = (groups || []).find(
    g => !isGoneEntityRow(g) && trimId(g.id) === trimId(lesson.groupId) // R31
  );

  const matchedStudents = (students || []).filter(s => {
    if (!s || isGoneEntityRow(s)) return false; // R31
    if (trimId(lesson.studentId) && trimId(s.id) === trimId(lesson.studentId)) return true;
    if (!trimId(lesson.studentId) && lesson.studentName && s.name === lesson.studentName) return true;
    if (trimId(lesson.groupId) && trimId(lesson.groupId) !== 'quick_group' && trimId(s.groupId) === trimId(lesson.groupId)) return true;
    return false;
  });

  if (matchedStudents.length > 0) {
    return matchedStudents.some(st => {
      // 1. Exclude exempted students
      if (normToken(st.paymentStatus) === 'exempted' || flagTrue((st as any).isExempt)) { // R31 'false' exempt
        return false;
      }

      // 2. Exclude students/groups with zero payment obligation
      // R31: recorded zero in any form ('0'/'٠') is zero-fee; a
      // boolean/string price is not a price at all.
      const isRecordedZero = (v: unknown) =>
        (typeof v === 'number' || typeof v === 'string')
        && Number.isFinite(parseHumanNumber(v)) && parseHumanNumber(v) <= 0;
      const hasCustomZero = isRecordedZero(st.customBundlePrice);
      const hasPerLessonZero = isRecordedZero(st.pricePerLesson);
      const hasMonthlyZero = isRecordedZero(st.monthlyFee);
      if (hasCustomZero || (!grp && (hasPerLessonZero || hasMonthlyZero))) {
        return false;
      }
      if (grp) {
        const grpPkg = recordedMoney(grp.monthlyPackagePrice);
        const grpSess = recordedMoney(grp.pricePerSession);
        const stCustomPos = recordedMoney(st.customBundlePrice) > 0;
        if (grpPkg <= 0 && grpSess <= 0 && !stCustomPos) {
          return false;
        }
      }

      // 3. Exclude if student was absent in this lesson
      const att = entryForStudent(lesson.report?.studentAttendance, trimId(st.id)) || lesson.report?.attendanceStatus || 'present';
      if (attendanceTokenOf(att) === 'absent') return false; // R31

      // 4. Exclude if student already paid or was exempted for this specific lesson
      const spObj = entryForStudent(lesson.studentPayments, trimId(st.id)) as any;
      const repSpObj = entryForStudent(lesson.report?.studentPayments, trimId(st.id)) as any;
      const stLessonPayStatus = normToken( // round16
        spObj?.paymentStatus || spObj?.status || repSpObj?.paymentStatus || repSpObj?.status || ''
      );
      // Paid-on-0 per-student stamp on a groupless lesson: not settled.
      const entryMoney = Math.max(
        recordedMoney(spObj?.amountPaid ?? spObj?.amount),
        recordedMoney(repSpObj?.amountPaid ?? repSpObj?.amount)
      ); // R31
      if (stLessonPayStatus === 'exempted'
        || (stLessonPayStatus === 'paid'
          && (entryMoney > 0 || moneyBehind
            || Boolean(lesson.groupId && lesson.groupId !== 'quick_group')))) {
        return false;
      }

      return true;
    });
  }

  // Fallback when no student record is linked: require a positive unpaid lesson amountDue
  const due = recordedMoney(lesson.amountDue);
  const paid = recordedMoney(lesson.amountPaid);
  return due > 0 && paid < due; // R31
};

/**
 * O(1) slot key builder for 365-day lesson generation loops (#27)
 */
export const makeLessonSlotKey = (groupId: string, date: string, time: string): string =>
  `${trimId(groupId)}_${normalizeDateToISO(date) || date}_${normalizeTime(time) || time}`; // R31 padded group

export const buildLessonSlotSet = (lessons: Lesson[]): Set<string> => {
  const slotSet = new Set<string>();
  for (const l of lessons) {
    if (!l || isGoneLessonRow(l) || !trimId(l.groupId) || !l.date || !l.time) continue; // R31
    slotSet.add(makeLessonSlotKey(l.groupId, l.date, l.time));
  }
  return slotSet;
};

/**
 * Builds a format-normalized slot set of ALL occupied, cancelled, or deleted slots
 * across stored lessons and recently-deleted records so auto-generation never resurrects
 * a deleted or cancelled lesson even when date/time formatting differs.
 */
export const buildBlockedLessonSlotSet = (
  lessons: Lesson[],
  recentlyDeletedLessons?: Array<{ item?: Lesson } | Lesson>
): Set<string> => {
  const slotSet = new Set<string>();
  const addLesson = (l?: Lesson | null) => {
    if (!l || !l.groupId || !l.date || !l.time) return;
    slotSet.add(makeLessonSlotKey(l.groupId, l.date, l.time));
  };
  for (const l of lessons || []) {
    addLesson(l);
  }
  for (const entry of recentlyDeletedLessons || []) {
    if (!entry) continue;
    const item = (entry as any).item && typeof (entry as any).item === 'object' ? (entry as any).item : entry;
    addLesson(item as Lesson);
  }
  return slotSet;
};

/**
 * Finds future/scheduled auto-generated lessons (l_auto_*) that violate their group's
 * biweekly recurrence (biweekly_a / biweekly_b) and have NO attendance, payment, or notes (#7).
 */
export const findInvalidBiweeklyAutoLessons = (
  lessons: Lesson[],
  groups: Group[],
  fromDateStr?: string
): Lesson[] => {
  const groupsMap = new Map<string, Group>();
  for (const g of groups || []) {
    if (g && trimId(g.id)) groupsMap.set(trimId(g.id), g);
  }

  return (lessons || []).filter(l => {
    if (!l || isGoneLessonRow(l)) return false; // R31
    // Pass11-restored: never flag an explicitly restored lesson as
    // invalid biweekly bloat (also locked via isHistoricalOrLockedLesson).
    if ((l as any).restoredAt) return false;
    if (!trimId(l.id).startsWith('l_auto_')) return false;
    if (normToken(l.status) !== 'scheduled') return false;
    if (!l.date) return false;
    const lessonDateIso = normalizeDateToISO(l.date) || l.date;
    if (fromDateStr && lessonDateIso < (normalizeDateToISO(fromDateStr) || fromDateStr)) return false;

    const grp = trimId(l.groupId) ? groupsMap.get(trimId(l.groupId)) : undefined;
    // Discovery 2026-12-21: an archived/deleted group's lessons are never
    // cleanup fodder — archived means nonexistent now, and unarchiving must
    // find its lessons intact. (A wrong-week standing-slot lesson of an
    // ACTIVE group stays flaggable: that is this manual cleanup's purpose;
    // automatic sweeps protect it elsewhere.)
    if (grp && isGoneEntityRow(grp)) return false; // R31
    const grpRecurrence = normalizeScheduleRecurrence(grp?.scheduleRecurrence);
    const effectiveRecurrence =
      grpRecurrence && grpRecurrence !== 'weekly'
        ? grpRecurrence
        : normalizeScheduleRecurrence(l.scheduleRecurrence) || 'weekly';

    if (effectiveRecurrence !== 'biweekly_a' && effectiveRecurrence !== 'biweekly_b') {
      return false;
    }

    if (isDateMatchingGroupRecurrence(effectiveRecurrence, lessonDateIso)) {
      return false;
    }

    // Must NOT carry any teacher/payment/report data. Pass10 #2:
    // the shared locked definition, so this finder and every sweep
    // can never again disagree about which fields are data.
    return !isHistoricalOrLockedLesson(l, fromDateStr || '');
  });
};

/**
 * Filters lessons for ReportsView (#4): excludes soft-deleted lessons, exempted lessons,
 * and lessons belonging to exempted students.
 */
const isStudentExempt = (s?: Student | null): boolean => {
  if (!s) return false;
  return Boolean(
    normToken(s.paymentStatus) === 'exempted' ||
    flagTrue((s as any).isExempted) ||
    flagTrue((s as any).isExemptFromPayment) ||
    normToken(s.paymentPlan) === 'exempt'
  ); // R31 isExempted:'false' billed nobody
};

export const filterBillableReportLessons = (
  lessons: Lesson[],
  students: Student[] = []
): Lesson[] => {
  const exemptStudentIds = new Set<string>(
    (students || [])
      .filter(s => s && !isGoneEntityRow(s) && isStudentExempt(s))
      .map(s => trimId(s.id)).filter(Boolean)
  );

  return (lessons || []).filter(l => {
    if (!l || isGoneLessonRow(l)) return false; // R31
    if (flagTrue((l as any).isExempted) || normToken(l.paymentStatus) === 'exempted' || normToken(l.report?.paymentStatus) === 'exempted') return false;
    if (trimId(l.studentId) && exemptStudentIds.has(trimId(l.studentId))) return false;
    return true;
  });
};

/**
 * Filters payments for ReportsView (#4): excludes soft-deleted payments, exempted payments,
 * and payments belonging to exempted students.
 */
export const filterBillableReportPayments = (
  payments: PaymentRecord[],
  students: Student[] = []
): PaymentRecord[] => {
  const exemptStudentIds = new Set<string>(
    (students || [])
      .filter(s => s && !isGoneEntityRow(s) && isStudentExempt(s))
      .map(s => trimId(s.id)).filter(Boolean)
  );

  return (payments || []).filter(p => {
    if (!p || isGoneEntityRow(p)) return false; // R31
    // Review23 round13: an exemption record (status paid,
    // paymentType exemption) counted as billable report revenue.
    if (flagTrue((p as any).isExempted) || normToken(p.status) === 'exempted' || normPayType(p.paymentType) === 'exemption') return false;
    if (trimId(p.studentId) && exemptStudentIds.has(trimId(p.studentId))) return false;
    return true;
  });
};

export type StudentReportAttendanceStatus = 'present' | 'absent' | 'late' | 'unrecorded';

/**
 * Task 2.1: Resolves "what was taught today" using ONLY arabicTopicsExplained and lesson.topic.
 * Never falls back to lesson.report.teacherNotes (private internal notes).
 */
export const resolveTaughtTodayTopic = (
  lesson: Partial<Lesson> | null | undefined,
  localReport?: Partial<LessonReport> | null
): { text: string; isMissing: boolean } => {
  // Review23 round13: junk-typed stored fields (object topic from a
  // corrupt sync row) crashed the report resolver on .trim().
  const textOf = (v: unknown): string =>
    typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  const fromLocalReport = textOf(localReport?.arabicTopicsExplained);
  const fromLessonReport = textOf(lesson?.report?.arabicTopicsExplained);
  const fromLessonTopic = textOf((lesson as any)?.topic);
  const text = fromLocalReport || fromLessonReport || fromLessonTopic;
  return {
    text,
    isMissing: !text,
  };
};

/**
 * P2-13 (re-review 2026-12-01): lessons saved before the X-P1-2 fix may carry
 * a `topic` that was copied verbatim from the teacher-private `teacherNotes`.
 * resolveTaughtTodayTopic falls back to lesson.topic, so the publisher would
 * surface old private notes as "what was explained". A topic that matches the
 * stored private notes (exactly, or as a long verbatim passage) is treated as
 * leaked. Pure publish-time check — the stored lesson is NEVER rewritten.
 * Short shared words (e.g. a one-word topic like "Verben" inside longer
 * notes) are genuine topics, not a leak.
 *
 * P2-11 (review round 3): the old bounds were too narrow — a SHORT topic
 * copied verbatim from the notes (e.g. "الطالب ضعيف" inside longer notes)
 * slipped through because the whole-topic rule needed ≥ 20 chars, and a
 * notes passage copied into a longer topic slipped through because the
 * whole-notes rule needed the ENTIRE notes inside the topic. Widened:
 * the whole topic inside the notes counts at ANY length (unless it is a
 * single common curriculum word), and any ≥ 20-char SEGMENT of the notes
 * inside the topic counts. A paraphrase (same meaning, different words)
 * still passes — only verbatim copying is detectable here.
 * Single common words are exempt via the dictionary below so ordinary
 * one-word topics ("Verben", "الأفعال") never false-positive.
 */
const COMMON_SINGLE_WORD_TOPICS = new Set([
  // German curriculum words (lowercase).
  'verben', 'nomen', 'adjektive', 'artikel', 'sätze', 'zahlen', 'farben',
  'tiere', 'familie', 'schule', 'körper', 'essen', 'kleidung', 'wetter',
  'berufe', 'hobbys', 'freizeit', 'freunde', 'haus', 'stadt', 'land',
  'zeit', 'tage', 'monate', 'jahreszeiten', 'grammatik', 'lesen', 'schreiben',
  'hören', 'sprechen', 'wortschatz', 'aussprache', 'dialog', 'text', 'übung',
  'wiederholung', 'prüfung', 'hausaufgabe', 'fragen', 'antworten', 'uhrzeit',
  'verkehr', 'einkaufen', 'gesundheit', 'natur', 'musik', 'sport',
  'präpositionen', 'konjugation', 'deklination', 'plural', 'singular',
  'vergangenheit', 'gegenwart', 'zukunft', 'perfekt', 'präteritum',
  'imperativ', 'konjunktiv', 'passiv', 'modalverben', 'dativ', 'akkusativ',
  'genitiv', 'nominativ', 'komparativ', 'superlativ', 'adverbien',
  'konjunktionen', 'pronomen', 'possessiv', 'demonstrativ', 'relativ',
  'partizip', 'infinitiv', 'wortstellung', 'satzbau', 'alltag', 'ferien',
  'reise', 'urlaub', 'montag', 'dienstag', 'mittwoch', 'donnerstag',
  'freitag', 'samstag', 'sonntag', 'frühling', 'sommer', 'herbst', 'winter',
  // Arabic curriculum words.
  'الأفعال', 'الأسماء', 'الصفات', 'الأعداد', 'الألوان', 'الحيوانات',
  'العائلة', 'المدرسة', 'الجسم', 'الطعام', 'الملابس', 'الطقس', 'المهن',
  'الأيام', 'الشهور', 'الفصول', 'القواعد', 'القراءة', 'الكتابة', 'الاستماع',
  'المحادثة', 'المفردات', 'النطق', 'الحوار', 'النص', 'التدريب', 'المراجعة',
  'الامتحان', 'الواجب', 'الجمل', 'الضمائر', 'الجمع', 'المفرد', 'الماضي',
  'المضارع', 'المستقبل', 'الأمر', 'الاستفهام', 'النفي', 'الربيع', 'الصيف',
  'الخريف', 'الشتاء', 'الصباح', 'المساء', 'الليل', 'النهار', 'اليوم',
  'الأسبوع', 'الشهر', 'السنة', 'الساعة'
]);

export const isLessonTopicLeakedFromTeacherNotes = (
  lesson: Partial<Lesson> | null | undefined
): boolean => {
  const textOf = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
  const topic = textOf((lesson as any)?.topic);
  const notes = textOf((lesson as any)?.report?.teacherNotes);
  if (!topic || !notes) return false;
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const t = norm(topic);
  const n = norm(notes);
  if (t === n) return true;
  const isSingleCommonWord = (s: string): boolean => {
    const bare = s.replace(/[.,;:!?؟،؛]+$/g, '').trim();
    return !bare.includes(' ') && COMMON_SINGLE_WORD_TOPICS.has(bare.toLowerCase());
  };
  // Whole topic inside the notes, any length — unless it is a single
  // common curriculum word (a genuine one-word topic).
  if (n.includes(t) && !isSingleCommonWord(t)) return true;
  // A long verbatim segment of the notes inside the topic — the 20-char
  // rule now applies to the segment, not to the whole notes string.
  const segments = n.split(/[.!?;،؛\n]+/).map((s) => s.trim()).filter((s) => s.length >= 20);
  if (segments.some((seg) => t.includes(seg))) return true;
  // Whole notes inside the topic, any length — unless the notes are a
  // single common curriculum word.
  if (t.includes(n) && !isSingleCommonWord(n)) return true;
  return false;
};

/**
 * P2-12 (re-review 2026-12-01): the absent-student strip (delete grades /
 * performance / homework-done for absent students) lived only in
 * LessonControlModal.handleSaveReport, so saves that call saveLessonReport
 * directly (parent-report modal's onSaveReport, history view, dispatch
 * blur-saves, StartLessonNow, timeline) persisted unstripped grades.
 * Single choke point: saveLessonReport applies this strip to every report
 * it stores. Pure — returns a copy, never mutates the input. Idempotent:
 * re-stripping an already-stripped report is a no-op. Only explicit
 * 'absent' entries are stripped; a student with no attendance entry keeps
 * their grades (the form defaults missing entries to 'present').
 */
export function stripAbsentStudentGradesFromReport(report: LessonReport): LessonReport {
  if (!report) return report;
  const attendance = report.studentAttendance || {};
  // Review23 round13: "Absent" / " absent " kept the absent
  // student's grades in the saved report.
  const absentIds = new Set(
    Object.keys(attendance)
      .filter((id) => attendanceTokenOf(attendance[id]) === 'absent')
      .map((id) => trimId(id)).filter(Boolean)
  ); // R31 Arabic absent + padded keys
  if (absentIds.size === 0) return report;
  const stripMap = <T>(m?: Record<string, T>): Record<string, T> | undefined => {
    if (!m) return m;
    let changed = false;
    const copy = { ...m };
    for (const key of Object.keys(copy)) {
      if (absentIds.has(trimId(key))) {
        delete copy[key];
        changed = true;
      }
    }
    return changed ? copy : m;
  };
  return {
    ...report,
    studentHomeworkDone: stripMap(report.studentHomeworkDone),
    studentDictationGrade: stripMap(report.studentDictationGrade),
    studentExamGrade: stripMap(report.studentExamGrade),
    studentHomeworkGrade: stripMap(report.studentHomeworkGrade),
    studentPerformance: stripMap(report.studentPerformance),
    // Team12: legacy per-student scores are grades too — an absent
    // student kept them (and payment inclusion reads this map).
    studentScores: stripMap(report.studentScores),
  };
}

/**
 * Task 2.2: Single shared helper returning 'present' | 'absent' | 'late' | 'unrecorded'.
 * Used identically for both filtering and displaying absent/late students.
 */
export const resolveStudentReportAttendance = (
  studentId: string | undefined,
  lesson: Partial<Lesson> | null | undefined,
  localAttendance?: Record<string, 'present' | 'late' | 'absent'>,
  localReport?: Partial<LessonReport> | null,
  isGroupLesson?: boolean
): StudentReportAttendanceStatus => {
  const checkVal = (val: unknown): 'present' | 'absent' | 'late' | undefined => {
    const v = attendanceTokenOf(val); // R31 Arabic words
    if (v === 'present' || v === 'absent' || v === 'late') return v;
    return undefined;
  };

  if (trimId(studentId)) {
    const fromLocal = checkVal(entryForStudent(localAttendance, trimId(studentId)));
    if (fromLocal) return fromLocal;
    const fromLocalReport = checkVal(entryForStudent(localReport?.studentAttendance, trimId(studentId)));
    if (fromLocalReport) return fromLocalReport;
    const fromLessonReport = checkVal(entryForStudent(lesson?.report?.studentAttendance, trimId(studentId)));
    if (fromLessonReport) return fromLessonReport;
  }

  if (!isGroupLesson) {
    const fallbackStId = trimId(lesson?.studentId);
    if (fallbackStId) {
      const fromLessonStLocal = checkVal(entryForStudent(localAttendance, fallbackStId));
      if (fromLessonStLocal) return fromLessonStLocal;
      const fromLessonStReport = checkVal(
        entryForStudent(localReport?.studentAttendance, fallbackStId)
        ?? entryForStudent(lesson?.report?.studentAttendance, fallbackStId)
      );
      if (fromLessonStReport) return fromLessonStReport;
    }
    const fromSingle = checkVal(
      localAttendance?.['single'] ??
      localReport?.studentAttendance?.['single'] ??
      lesson?.report?.studentAttendance?.['single']
    );
    if (fromSingle) return fromSingle;
    const fromOverall = checkVal(localReport?.attendanceStatus ?? lesson?.report?.attendanceStatus);
    if (fromOverall) return fromOverall;
  }

  return 'unrecorded';
};

/**
 * Task 2.3: Resolves assigned homework text. When homework is not specified ('غير محدد' or empty),
 * does NOT print 'لا يوجد واجب' / 'Keine Hausaufgabe' / 'None assigned' unless 'no homework' was explicitly chosen.
 */
export const resolveReportHomework = (
  report: Partial<LessonReport> | null | undefined,
  localReport?: Partial<LessonReport> | null,
  lang: 'ar' | 'en' | 'de' = 'ar'
): { text: string; isExplicitNone: boolean; isMissing: boolean } => {
  // Review23 round13: junk-typed stored homework fields crashed
  // .trim(); only string/number values are homework text.
  const textOf = (v: unknown): string =>
    typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  const raw = textOf(localReport?.arabicHomeworkRequired)
    || textOf(report?.arabicHomeworkRequired)
    || textOf(localReport?.homeworkDescription)
    || textOf(report?.homeworkDescription)
    || textOf(localReport?.homeworkTitle)
    || textOf(report?.homeworkTitle);

  const hwStatus = (localReport?.homeworkStatus ?? report?.homeworkStatus) as string | undefined;
  const hwOpt = textOf(localReport?.arabicHomeworkOption) || textOf(report?.arabicHomeworkOption);

  const explicitNoneLabels = ['لا يوجد واجب', 'لا يوجد', 'none', 'none assigned', 'keine', 'keine hausaufgabe'];
  // Team12: "لا يوجد واجب." / "None." (trailing punctuation) slipped
  // past the exact-label check and printed as homework text.
  const bareLabel = (s: string) => s.trim().toLowerCase().replace(/[.!؟?،,؛;]+$/u, '').trim();
  const isExplicitNone =
    hwStatus === 'none' ||
    hwOpt === 'none' ||
    explicitNoneLabels.includes(bareLabel(raw)) ||
    explicitNoneLabels.includes(bareLabel(hwOpt));

  if (isExplicitNone) {
    const noneText = lang === 'ar' ? 'لا يوجد واجب' : lang === 'de' ? 'Keine Hausaufgabe' : 'None assigned';
    return { text: noneText, isExplicitNone: true, isMissing: false };
  }

  if (!raw || bareLabel(raw) === 'غير محدد') {
    return { text: '', isExplicitNone: false, isMissing: true };
  }

  return { text: raw, isExplicitNone: false, isMissing: false };
};

/**
 * Task 2.3: Resolves previous-homework completion status text.
 * Only returns 'لا يوجد واجب سابق' / 'Keine Hausaufgabe' / 'None assigned' when hwDone === 'none' was explicitly chosen;
 * returns '' when hwDone is undefined or 'غير محدد'.
 */
export const resolvePreviousHomeworkStatusText = (
  hwDone: 'yes' | 'no' | 'none' | string | undefined,
  lang: 'ar' | 'en' | 'de' = 'ar'
): string => {
  const hw = normToken(hwDone);
  if (hw === 'yes') {
    return lang === 'ar' ? 'تم الحل بالكامل 👍' : lang === 'de' ? 'Vollständig erledigt 👍' : 'Completed fully 👍';
  }
  if (hw === 'no') {
    return lang === 'ar' ? 'لم يتم الحل 👎' : lang === 'de' ? 'Nicht erledigt 👎' : 'Not completed 👎';
  }
  if (hw === 'none') {
    return lang === 'ar' ? 'لا يوجد واجب سابق' : lang === 'de' ? 'Keine Hausaufgabe' : 'None assigned';
  }
  return '';
};

/**
 * Payment collection UI inside LessonControlModal should only be shown when:
 * 1. The lesson is a quick/trial single lesson, OR
 * 2. The group/student is billed per individual session (per_lesson / cycleTotalSessions <= 1), OR
 * 3. The billing cycle has completed on this session (e.g., Session 4 of 4 or Session 8 of 8).
 */
export function shouldShowLessonPaymentCollection(params: {
  isQuick?: boolean;
  isPerLessonGroup?: boolean;
  currentSessionNumber?: number;
  cycleTotalSessions?: number;
}): boolean {
  // P2-N6 (documented as intentional, not removed): a quick/trial lesson
  // is a standalone paid session, never part of a billing cycle — so its
  // report always shows payment collection, even though the cycle math
  // would call it "session 1 of 4". LessonControlModal also marks quick
  // lessons per-lesson (isPerLessonGroup), so this is a second safety net
  // for any other caller. Encoded by lessonCycleNumbering TEST Q.
  // R30: isQuick/isPerLessonGroup:'false' (truthy) showed payment
  // collection mid-cycle; a boolean total read as a 1-lesson cycle;
  // Arabic-digit counts compared as strings. Cycle status belongs
  // on the LAST lesson only — variant flags/counts read canonical.
  if (flagTrue(params.isQuick)) return true;
  if (flagTrue(params.isPerLessonGroup)) return true;
  const total = recordedCount(params.cycleTotalSessions);
  const current = recordedCount(params.currentSessionNumber);
  // A missing/corrupt total with session >= 2 is mid-cycle evidence,
  // not a 1-lesson cycle; no info at all keeps the legacy show.
  if (total === 0) return current <= 1;
  return total === 1 || current >= total;
}

/**
 * Students who were PRESENT but have no dictation grade, no exam grade and
 * no performance rating — their Grades + academic-level sections would stay
 * empty in the parent portal. Pure function: the lesson-report save nudge
 * (LessonControlModal) and its tests share exactly this logic. Absent
 * students are excluded (their grades are stripped at save anyway).
 */
export interface ReportGradesGap {
  studentId: string;
  studentName: string;
}

export function findStudentsMissingGrades(
  students: { id: string; name: string }[],
  attendance: Record<string, string>,
  dictationGrades: Record<string, number | undefined>,
  examGrades: Record<string, number | undefined>,
  performance: Record<string, { level?: string } | undefined>
): ReportGradesGap[] {
  const gaps: ReportGradesGap[] = [];
  // Review23 round13: null grade maps crashed the nudge; duplicate
  // student rows listed the same gap twice.
  const safeAttendance = attendance || {};
  const safeDictation = dictationGrades || {};
  const safeExam = examGrades || {};
  const safePerformance = performance || {};
  const seenStudentIds = new Set<string>();
  for (const st of students || []) {
    const sid = trimId((st as any)?.id); // R30: padded duplicate row
    if (!st || !sid || seenStudentIds.has(sid)) continue;
    seenStudentIds.add(sid);
    const attendanceToken = String(entryForStudent(safeAttendance, sid) || '').trim().toLowerCase();
    if (attendanceToken === 'absent' || attendanceToken === 'غائب' || attendanceToken === 'غياب') continue;
    // N9-L7: -1 is the "no dictation / no exam" sentinel, not a grade —
    // counting it hid the missing-grades nudge exactly when it should fire.
    // Team12: NaN / out-of-range grades counted as recorded and hid
    // the nudge; a whitespace-only level counted as a rating.
    // R30: a recorded grade stored as a string/Arabic digits ('8',
    // '٨') read as missing and re-nudged; boolean is not a grade.
    const isGrade = (v: unknown) => {
      if (typeof v !== 'number' && typeof v !== 'string') return false;
      const n = parseHumanNumber(v);
      return Number.isFinite(n) && n >= 0 && n <= 10;
    };
    const hasDictation = isGrade(entryForStudent(safeDictation, sid));
    const hasExam = isGrade(entryForStudent(safeExam, sid));
    const hasRating = Boolean(String(entryForStudent(safePerformance, sid)?.level || '').trim());
    if (!hasDictation && !hasExam && !hasRating) {
      gaps.push({ studentId: st.id, studentName: st.name || '' });
    }
  }
  return gaps;
}

/**
 * Effective paid state of a lesson for the report modal (offline auto-paid
 * rule, user request 2026-11-29).
 *
 * Offline (in-person) lessons are paid on the spot, so they default to paid.
 * The ONLY evidence of an explicit payment decision is a studentPayments
 * entry (lesson-level or report-level, either `status` or `paymentStatus`
 * shape): the payment toggle and the save path write those; lesson creation
 * never does. A bare top-level paymentStatus of 'pending' is a system stamp
 * (creation / quick-lesson report / save fallback) and must NOT count as a
 * decision — otherwise the offline default never fires. A top-level status
 * of 'paid' (lesson or report) is always explicit: nothing in the system
 * stamps 'paid'. Cancelled lessons never default to paid.
 *
 * P2-3 (re-review 2026-12-01): the offline default is also price-aware.
 * A lesson with no price at all (0 = "no price", never a real price — a
 * genuinely free lesson is 'exempted', not 0) must NOT default to paid:
 * stamping 'paid' on 0 settles the lesson without ever asking the teacher
 * for the price, and Finance then never bills it. Pass hasPricedStudent
 * false when no student of the lesson has a fee > 0; when the caller does
 * not know (undefined), the old behaviour is kept so existing callers and
 * tests are unaffected.
 */
/**
 * Effective offline-ness for payment: a lesson typed offline, or an
 * untargeted group lesson of an offline group mistyped 'online' (R1-7).
 * A genuinely online 1-on-1 (studentId set) stays online.
 */
export function isEffectivelyOfflineLesson(lesson: any, targetGroup?: any): boolean {
  if (!lesson) return false;
  if (normToken(lesson.type) === 'offline') return true;
  return Boolean(trimId(lesson.groupId) && !trimId(lesson.studentId) && normToken(targetGroup?.type) === 'offline');
}

/**
 * Per-student effective paid state — the single rule every surface reads
 * (Finance due cycles, portal snapshot, dispatch reminders, profiles):
 * an explicit per-student entry wins (paid/exempted = settled,
 * pending/not_paid/partial = still due, so Abdo's explicit unpaid mark on
 * an offline lesson sticks); a top-level/report 'paid' is explicit; with
 * no entry at all an offline lesson is paid by rule when it has a price
 * (0 = no price, never auto-paid). Cancelled/deleted never paid.
 */
export function isLessonEffectivelyPaidForStudent(
  lesson: any,
  studentId: string,
  opts?: { group?: any; hasPrice?: boolean }
): boolean {
  // R30: deleted:'false' never auto-paid (offline lesson re-billed);
  // a padded studentPayments key hid the explicit entry.
  if (!lesson || isGoneLessonRow(lesson) || normToken(lesson.status) === 'cancelled') return false;
  const entry =
    entryForStudent(lesson.studentPayments, studentId) ??
    entryForStudent(lesson.report?.studentPayments, studentId);
  const entryStatus = entry ? normToken(entry.status) || normToken(entry.paymentStatus) : '';
  // Review23 round3: paid-on-0 parity with resolveEffectiveLessonPaid
  // — a groupless paid stamp/entry with no money behind it settles
  // nothing. This per-student rule returned true, so Finance/portal
  // hid the single lesson while the aggregate rule billed it.
  const groupless = !trimId(lesson.groupId);
  // R30: grouped amountPaid read as paid-on-0; boolean as 1 EGP.
  const moneyBehind = recordedMoney(lesson.amountPaid) > 0
    || recordedMoney(lesson.report?.amountPaid) > 0
    || recordedMoney(entry?.amountPaid ?? entry?.amount) > 0;
  const paidOnZero = groupless && !moneyBehind;
  if (entryStatus === 'exempted') return true;
  if (entryStatus === 'paid') return !paidOnZero;
  // Review 2026-12-15 P2-20: an explicit per-student pending/unpaid
  // entry beats a stale top-level 'exempted' — the old order settled
  // a student Abdo had explicitly marked unpaid.
  if (entryStatus) return false;
  if (normToken(lesson.paymentStatus) === 'exempted' || normToken(lesson.report?.paymentStatus) === 'exempted') return true;
  if (normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid') return !paidOnZero;
  const hasPrice =
    opts?.hasPrice ??
    (recordedMoney(lesson.amountDue) > 0 || recordedMoney(entry?.amountDue) > 0);
  return hasPrice && isEffectivelyOfflineLesson(lesson, opts?.group);
}

export function resolveEffectiveLessonPaid(
  lesson: {
    type?: string;
    status?: string;
    deleted?: boolean;
    groupId?: string;
    amountPaid?: number;
    paymentStatus?: string;
    studentPayments?: Record<string, any> | null;
    report?: {
      paymentStatus?: string;
      amountPaid?: number;
      studentPayments?: Record<string, any> | null;
    } | null;
  } | null | undefined,
  studentIds: string[],
  hasPricedStudent?: boolean,
  targetGroup?: any
): boolean {
  if (!lesson || isGoneLessonRow(lesson) || normToken(lesson.status) === 'cancelled') return false;
  const ids = [...new Set((studentIds || []).map(trimId).filter(Boolean))];
  const topSettled = normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid'
    || normToken(lesson.paymentStatus) === 'exempted' || normToken(lesson.report?.paymentStatus) === 'exempted';
  if (ids.length === 0) return topSettled;
  // Aggregate of the per-student rule (isLessonEffectivelyPaidForStudent):
  // EVERY listed student must be settled. The old order returned true on
  // a stale top-level 'paid' stamp even when a student carried an
  // explicit unpaid entry (Abdo's mark must stick — P2-20 parity), read
  // a top-level 'exempted' online lesson as pending, and called a lesson
  // paid when only one of its students had a paid entry.
  const groupless = !lesson.groupId && !targetGroup?.id;
  return ids.every((stId) => {
    const entries = [
      entryForStudent(lesson.studentPayments, stId),
      entryForStudent(lesson.report?.studentPayments, stId),
    ];
    const entry = entries[0] ?? entries[1];
    const s = entry ? normToken(entry.status) || normToken(entry.paymentStatus) : '';
    if (s === 'exempted') return true;
    // Paid-on-0: a groupless paid stamp/entry with no money behind it
    // settles nothing (0 is never paid); group report-card paid may
    // carry no per-lesson amount and stays settled.
    const paidOnZero = groupless
      && (normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid'
        || entries.some((e) => (normToken(e?.status) || normToken(e?.paymentStatus)) === 'paid'))
      && !(recordedMoney(lesson.amountPaid) > 0
        || recordedMoney(lesson.report?.amountPaid) > 0
        || entries.some((e) => (normToken(e?.status) || normToken(e?.paymentStatus)) === 'paid'
          && recordedMoney(e?.amountPaid ?? e?.amount) > 0));
    if (s === 'paid') return !paidOnZero;
    if (s) return false;
    if (topSettled) return !paidOnZero;
    if (hasPricedStudent === false) return false;
    return isEffectivelyOfflineLesson(lesson, targetGroup);
  });
}

