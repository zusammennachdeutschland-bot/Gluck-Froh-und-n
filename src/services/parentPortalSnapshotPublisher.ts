/**
 * Parent portal — snapshot builder (teacher device, browser only).
 *
 * Builds one ParentPortalSnapshotDoc per student from the teacher's LOCAL
 * data (AppContext: students / lessons / groups). The snapshot is the only
 * thing the parent ever sees, and only through the server-built DTO — the
 * parent browser never reads Firestore directly.
 *
 * Data rules (plan §7 + review corrections + 2026-11-28 redesign):
 * - Attendance counts come from Lesson.report.studentAttendance over the
 *   student's group lessons (past lessons with a report only). CANCELLED
 *   lessons are EXCLUDED from the counts and the last-list (Abdo 2026-11-28:
 *   a cancelled lesson is not an absence — the parent would read "8/11" as
 *   the child skipping lessons). They are counted separately in
 *   attendance.cancelled and shown as one quiet line on the page.
 * - Open homework rows carry the WRITTEN text (arabicHomeworkRequired /
 *   homeworkDescription) + online-homework linkage when present. Never
 *   answers or answer keys. Placeholder "no homework" texts are skipped —
 *   they are not homework.
 * - Latest feedback = newest report studentPerformance[studentId]
 *   .generatedFeedback.parent.
 * - Next lesson: PRIMARY getProjectedLessonsForRange (real + projected
 *   recurring lessons), FALLBACK getUpcomingGroupSchedule (weekly slot).
 * - amountDue: the student's CURRENT cycle amount due (same number Finance
 *   shows — calculateDuePaymentCycles: full cycle price minus partial
 *   payments/discounts). When no due cycle exists, the PP-F fallback applies
 *   (cycle-scoped, evidence-based — see the payment block): the current
 *   cycle's completed lessons decide the status, and the amount is one
 *   lesson's slice from CURRENT pricing. It must NEVER copy a payment
 *   status/amount from the newest lesson detail — a previous cycle's 'paid'
 *   detail (and a Finance split share such as 800/5 = 160 written into
 *   detail.amountDue) leaked into the current cycle's display as
 *   "Paid · 160" for a cycle with 3 lessons taken and 0 paid.
 * - Grades / level / skills / taught / recordings all come from the same
 *   local lesson reports the publisher already loads — zero extra reads.
 *   `taught` comes from resolveTaughtTodayTopic only — report.teacherNotes
 *   (teacher-private) never enters the snapshot.
 * - Recordings are PAST lesson video links only (recordingLink /
 *   recordingLink2). A live meeting / join link NEVER enters the snapshot.
 */
import {
  getDayNumber,
  getProjectedLessonsForRange,
  getUpcomingGroupSchedule
} from '../utils/scheduleUtils';
import { resolveLessonCycleNumber, resolveTaughtTodayTopic } from '../utils/lessonUtils';
import { calculateDuePaymentCycles, getStudentCyclePricing } from '../utils/paymentUtils';
import { publishParentPortalSnapshot } from '../shared/parentPortalService';
import type { Group, GroupWeeklySession, Lesson, PaymentRecord, Student } from '../types';
import type {
  ParentPortalAttendanceEntry,
  ParentPortalGradeEntry,
  ParentPortalHomeworkRow,
  ParentPortalRecordingEntry,
  ParentPortalSkillEntry,
  ParentPortalSnapshotDoc
} from '../shared/parentPortalTypes';

function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayTimeStr(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const SHORT_KEY_TO_DAY_NUM: Record<string, number> = {
  So: 0,
  Mo: 1,
  Di: 2,
  Mi: 3,
  Do: 4,
  Fr: 5,
  Sa: 6
};

/** Next calendar date (YYYY-MM-DD) for a weekly slot day, at or after today. */
function nextDateForWeekday(dayKey: string, time: string, now: Date): string {
  let num = SHORT_KEY_TO_DAY_NUM[dayKey];
  if (num === undefined) num = getDayNumber(dayKey);
  if (num === -1 || num === undefined) return toLocalDateStr(now);
  const todayNum = now.getDay();
  let diff = num - todayNum;
  if (diff < 0) diff += 7;
  if (diff === 0 && time <= todayTimeStr(now)) diff += 7;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
  return toLocalDateStr(d);
}

function lessonKey(l: Lesson): string {
  return `${l.date || ''}T${l.time || '00:00'}`;
}

/**
 * Placeholder "no homework" texts. The teacher's report flow writes these
 * when no homework was assigned — they must never appear as a homework row.
 * (Same set the report text layer knows: lessonUtils "does NOT print
 * 'لا يوجد واجب' / 'Keine Hausaufgabe' / 'None assigned'".) Compared
 * case-insensitively on the trimmed text.
 */
const NO_HOMEWORK_TEXTS = new Set([
  'لا يوجد واجب',
  'لا يوجد واجب سابق',
  'keine hausaufgabe',
  'keine hausaufgaben',
  'none assigned'
]);

const NO_HOMEWORK_TITLES = new Set(['keine hausaufgabe', 'none assigned']);

/**
 * Exported so the portal PAGE can apply the same check to a stale snapshot:
 * a snapshot written by an older client can still contain placeholder rows,
 * and the page must never render them regardless of snapshot age.
 */
export function isPlaceholderHomeworkRow(title: string, writtenText: string): boolean {
  if (NO_HOMEWORK_TEXTS.has(String(writtenText || '').trim().toLowerCase())) return true;
  if (NO_HOMEWORK_TITLES.has(String(title || '').trim().toLowerCase())) return true;
  return false;
}

/**
 * Drop placeholder "no homework" rows from any homework list (snapshot open
 * homework or a server-built DTO). The page renders only the returned rows.
 */
export function filterPortalHomeworkRows<
  T extends { title: string; writtenText: string }
>(rows: T[]): T[] {
  return (rows || []).filter((r) => !isPlaceholderHomeworkRow(r.title, r.writtenText));
}

/** Overall performance level → 1-5 (for the level trend). */
const LEVEL_TO_SCORE: Record<string, number> = {
  needs_support: 1,
  developing: 2,
  good: 3,
  very_good: 4,
  excellent: 5
};

/** Per-skill level enums → 1-5 (legacy reports only; rescaled ×2 to 0-10
 * when published so the portal has a single 0-10 scale). */
const SKILL_VALUE_MAPS: Record<string, Record<string, number>> = {
  participation: { active: 5, good: 4, quiet: 3, needs_encouragement: 2 },
  understanding: { excellent: 5, good: 4, developing: 3, needs_review: 2 },
  speaking: { confident: 5, good: 4, improving: 3, needs_practice: 2 },
  reading: { fluent: 5, good: 4, improving: 3, needs_practice: 2 },
  writing: { accurate: 5, good: 4, improving: 3, needs_practice: 2 },
  focus: { excellent: 5, good: 4, sometimes_distracted: 3, needs_more_focus: 2 }
};

const SKILL_KEYS = ['speaking', 'reading', 'writing', 'understanding', 'participation', 'focus', 'memorization', 'listening'] as const;

function validGrade(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value === -1) return null;
  if (value < 0 || value > 10) return null;
  return value;
}

export function buildParentPortalSnapshotForStudent(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[],
  payments?: PaymentRecord[]
): ParentPortalSnapshotDoc {
  const now = new Date();
  const todayStr = toLocalDateStr(now);
  const nowTime = todayTimeStr(now);

  const studentLessons = (lessons || []).filter(
    (l) => !l.deleted && (l.groupId === student.groupId || l.studentId === student.id)
  );

  // --- Attendance: past lessons with a report only (future lessons excluded).
  // Cancelled lessons are EXCLUDED from the counts and the last-list
  // (Abdo 2026-11-28 — a cancelled lesson is not an absence). They are
  // counted separately in `cancelled` and shown as one quiet line.
  let present = 0;
  let absent = 0;
  let late = 0;
  let cancelled = 0;
  const last: ParentPortalAttendanceEntry[] = [];
  const counted = studentLessons
    .filter((l) => l.report && l.date && l.date <= todayStr)
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0));
  const resolveAttendance = (l: Lesson): 'present' | 'absent' | 'late' => {
    const status =
      l.report?.studentAttendance?.[student.id] ||
      (l.studentId === student.id ? l.report?.attendanceStatus : undefined) ||
      'present';
    if (status === 'absent') return 'absent';
    if (status === 'late') return 'late';
    return 'present';
  };
  for (const l of counted) {
    if (l.status === 'cancelled') {
      cancelled += 1;
      continue;
    }
    const status = resolveAttendance(l);
    if (status === 'absent') absent += 1;
    else if (status === 'late') late += 1;
    else present += 1;
  }
  for (const l of counted.filter((x) => x.status !== 'cancelled').slice(0, 5)) {
    last.push({
      date: l.date,
      title: l.title || undefined,
      status: resolveAttendance(l)
    });
  }

  // --- Open homework: latest lessons with written homework text.
  // Placeholder "no homework" rows are skipped entirely.
  const openHomework: ParentPortalHomeworkRow[] = [];
  const withHomework = studentLessons
    .filter((l) => l.report)
    .sort((a, b) => (lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0));
  for (const l of withHomework) {
    const writtenText = String(
      l.report?.arabicHomeworkRequired || l.report?.homeworkDescription || ''
    ).trim();
    if (!writtenText) continue;
    const title = String(
      l.report?.onlineHomeworkTitle || l.report?.homeworkTitle || l.title || 'Hausaufgabe'
    );
    if (isPlaceholderHomeworkRow(title, writtenText)) continue;
    openHomework.push({
      assignmentId: l.report?.onlineHomeworkAssignmentId
        ? String(l.report.onlineHomeworkAssignmentId)
        : null,
      title,
      writtenText,
      date: l.date ? String(l.date) : null,
      deadline: null,
      shortId: l.report?.onlineHomeworkShortId
        ? String(l.report.onlineHomeworkShortId)
        : null,
      done: l.report?.studentHomeworkDone?.[student.id] === 'yes'
    });
    if (openHomework.length >= 5) break;
  }

  // --- Next lesson(s): primary projected lessons, fallback weekly schedule.
  let nextLesson: ParentPortalSnapshotDoc['nextLesson'] = null;
  let firstUpcoming: Lesson | null = null;
  let upcomingList: Lesson[] = [];
  try {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 60);
    const projected = getProjectedLessonsForRange(
      todayStr,
      toLocalDateStr(end),
      groups || [],
      lessons || [],
      undefined,
      groupWeeklySessions || []
    );
    const upcoming = (projected || [])
      .filter(
        (l) =>
          l.groupId === student.groupId &&
          l.status === 'scheduled' &&
          l.date &&
          (l.date > todayStr || (l.date === todayStr && (l.time || '00:00') >= nowTime))
      )
      .sort((a, b) => (lessonKey(a) < lessonKey(b) ? -1 : lessonKey(a) > lessonKey(b) ? 1 : 0));
    upcomingList = upcoming as Lesson[];
    firstUpcoming = (upcoming[0] as Lesson) || null;
    if (firstUpcoming) {
      nextLesson = {
        date: firstUpcoming.date,
        time: firstUpcoming.time || '',
        type: String((firstUpcoming as any).type || ''),
        title: String(firstUpcoming.title || group?.name || '')
      };
    }
  } catch (err) {
    console.warn('Parent portal: projected-lessons lookup failed:', err);
  }
  if (!nextLesson && group) {
    try {
      const slot = getUpcomingGroupSchedule(group);
      if (slot) {
        nextLesson = {
          date: nextDateForWeekday(slot.day, slot.time, now),
          time: slot.time,
          type: String((group as any).lessonType || (group as any).type || 'group'),
          title: String(group.name || '')
        };
      }
    } catch (err) {
      console.warn('Parent portal: weekly-schedule fallback failed:', err);
    }
  }
  const nextLessons: { date: string; time: string; type: string; title: string }[] =
    upcomingList.length > 0
      ? upcomingList.slice(0, 3).map((l) => ({
          date: l.date,
          time: l.time || '',
          type: String((l as any).type || ''),
          title: String(l.title || group?.name || '')
        }))
      : nextLesson
        ? [nextLesson]
        : [];

  // Anchor = newest non-cancelled reported lesson, fallback = next lesson.
  // (Used by the payment fallback below and by the cycle block.)
  const anchorLesson =
    counted.find((l) => l.status !== 'cancelled') || firstUpcoming || null;
  const safeCycleResolution = (
    l: Lesson
  ): ReturnType<typeof resolveLessonCycleNumber> | null => {
    try {
      return resolveLessonCycleNumber(l, lessons || [], { group, student } as any);
    } catch {
      return null;
    }
  };

  // --- Payment: the student's CURRENT cycle amount due (same as Finance).
  // A cycle student owes the whole cycle's net remaining amount (full
  // package price minus partial payments/discounts) — NOT one lesson's
  // slice. When no due cycle exists (e.g. mid-cycle, nothing billed yet),
  // the PP-F fallback below applies — never a stale lesson detail.
  let paymentStatus: string = student.paymentStatus || 'pending';
  let amountDue = 0;
  const byDateDesc = [...studentLessons].sort((a, b) =>
    lessonKey(b) < lessonKey(a) ? -1 : lessonKey(b) > lessonKey(a) ? 1 : 0
  );
  let cycleAmount: number | null = null;
  let cyclePricing: ReturnType<typeof getStudentCyclePricing> | null = null;
  try {
    cyclePricing = getStudentCyclePricing(student, group);
    if (cyclePricing.cycleLength > 1 && payments) {
      const dueCycles = calculateDuePaymentCycles(
        [student],
        groups || [],
        lessons || [],
        payments
      ).filter((c) => c.studentId === student.id);
      if (dueCycles.length > 0) {
        cycleAmount = dueCycles.reduce((sum, c) => sum + (c.amountDue || 0), 0);
        paymentStatus = dueCycles.some((c) => (c.amountPaid || 0) > 0)
          ? 'partial'
          : 'pending';
      }
    }
  } catch (err) {
    console.warn('Parent portal: cycle amount lookup failed:', err);
    cycleAmount = null;
  }
  if (cycleAmount !== null) {
    amountDue = cycleAmount;
  } else {
    // PP-F fallback (2026-11-28): the old fallback copied payment status +
    // amount from the NEWEST lesson with a studentPayments detail, whatever
    // cycle it belonged to. That leaked a previous cycle's 'paid' status
    // into the current cycle — and the amount it copied could be a Finance
    // split share (markCyclePaymentPaid writes amountDue = amountPaid /
    // lesson count, e.g. 800/5 = 160), not the lesson's price at all.
    // Adam showed "Paid · 160" for a cycle with 3 lessons taken and 0 paid.
    // The fallback is now cycle-scoped and evidence-based: only the CURRENT
    // cycle's completed lessons decide, and the amount always comes from
    // CURRENT pricing (pricePerSession), never from a frozen lesson field.
    const perSession = cyclePricing?.pricePerSession ?? 0;
    const anchorRes = anchorLesson ? safeCycleResolution(anchorLesson) : null;
    if (anchorRes) {
      const inCurrentCycle = (l: Lesson): boolean => {
        if (l.deleted || l.status === 'cancelled') return false;
        const res = safeCycleResolution(l);
        return !!res && !res.isExcluded && res.cycleIndex === anchorRes.cycleIndex;
      };
      const paidIds = new Set<string>();
      if (payments) {
        for (const p of payments) {
          if (!p || p.deleted || p.studentId !== student.id) continue;
          if (p.status !== 'paid' && p.status !== 'exempted' && p.paymentType !== 'exemption') continue;
          (p.lessonIds || []).forEach((id) => paidIds.add(id));
          if (p.lessonId) paidIds.add(p.lessonId);
        }
      }
      const isPaidForStudent = (l: Lesson): boolean => {
        if (paidIds.has(l.id)) return true;
        const sp: any = l.studentPayments?.[student.id];
        if (
          sp?.paymentStatus === 'paid' || sp?.status === 'paid' ||
          sp?.paymentStatus === 'exempted' || sp?.status === 'exempted'
        ) {
          return true;
        }
        const rsp: any = (l.report as any)?.studentPayments?.[student.id];
        if (
          rsp?.paymentStatus === 'paid' || rsp?.status === 'paid' ||
          rsp?.paymentStatus === 'exempted' || rsp?.status === 'exempted'
        ) {
          return true;
        }
        return false;
      };
      const isAttended = (l: Lesson): boolean => {
        const att =
          l.report?.studentAttendance?.[student.id] ||
          l.report?.attendanceStatus ||
          'present';
        return att !== 'absent';
      };
      const completed = studentLessons
        .filter(inCurrentCycle)
        .filter((l) => l.status === 'completed' && l.report && isAttended(l));
      const billable = completed.filter((l) => !isPaidForStudent(l));
      if (billable.length > 0) {
        // Current cycle has lessons taken and not paid for → pending,
        // one lesson's slice from CURRENT pricing (PP-S4 behaviour).
        paymentStatus = 'pending';
        amountDue = perSession;
      } else if (completed.length > 0) {
        // Every completed lesson of the current cycle is paid.
        paymentStatus = 'paid';
        amountDue = 0;
      } else {
        // No completed lesson in the current cycle yet — nothing owed so
        // far; keep the stored status, amount is one slice.
        amountDue = perSession;
      }
    } else {
      // No anchor lesson at all (no reported lessons): keep the stored
      // status, amount is one slice from current pricing.
      amountDue = perSession;
    }
  }
  // A paid (or exempted) student never shows an amount due.
  if (paymentStatus === 'paid' || paymentStatus === 'exempted') {
    amountDue = 0;
  }

  // --- Latest feedback text (newest report first).
  // P1-3: a lesson the student was ABSENT from never supplies feedback —
  // the parent would read praise about a lesson the child never attended.
  // (Save-time strip covers new reports; this guards reports saved before
  // the strip existed.)
  let feedback: { text: string } | null = null;
  for (const l of byDateDesc) {
    if (resolveAttendance(l) === 'absent') continue;
    const perf = l.report?.studentPerformance?.[student.id];
    const fb: any = perf?.generatedFeedback;
    const text =
      typeof fb === 'string' ? fb : typeof fb?.parent === 'string' ? fb.parent : '';
    if (text.trim()) {
      feedback = { text: text.trim() };
      break;
    }
  }

  // --- Payment cycle: which session of the cycle the student is on.
  // Anchor = newest non-cancelled reported lesson, fallback = next lesson.
  // Null for per-lesson groups (no cycle).
  let cycle: { current: number; total: number } | null = null;
  try {
    const anchor = anchorLesson;
    const resolution = resolveLessonCycleNumber(anchor, lessons || [], {
      group,
      student
    } as any);
    if (!resolution.isPerLesson && resolution.sessionNumber >= 1) {
      cycle = { current: resolution.sessionNumber, total: resolution.totalCycleSessions };
    }
  } catch (err) {
    console.warn('Parent portal: cycle resolution failed:', err);
  }

  // --- Grades, level, skills, taught: newest reported lessons first.
  const reportedDesc = byDateDesc.filter((l) => l.report);
  const dictationGrades: ParentPortalGradeEntry[] = [];
  const examGrades: ParentPortalGradeEntry[] = [];
  const homeworkGrades: ParentPortalGradeEntry[] = [];
  for (const l of reportedDesc) {
    if (dictationGrades.length < 3) {
      const g = validGrade(l.report?.studentDictationGrade?.[student.id]);
      if (g !== null) {
        dictationGrades.push({ date: l.date, title: l.title || undefined, grade: g });
      }
    }
    if (examGrades.length < 2) {
      const g = validGrade(l.report?.studentExamGrade?.[student.id]);
      if (g !== null) {
        examGrades.push({ date: l.date, title: l.title || undefined, grade: g });
      }
    }
    if (homeworkGrades.length < 3) {
      // A homework grade only counts when the homework was actually done —
      // the modal strips stale grades at save, and this guard covers any
      // report saved before that strip existed.
      if (l.report?.studentHomeworkDone?.[student.id] === 'yes') {
        const g = validGrade(l.report?.studentHomeworkGrade?.[student.id]);
        if (g !== null) {
          homeworkGrades.push({ date: l.date, title: l.title || undefined, grade: g });
        }
      }
    }
    if (dictationGrades.length >= 3 && examGrades.length >= 2 && homeworkGrades.length >= 3) break;
  }

  // Academic level: newest lesson with a performance level for this student.
  // P1-3: lessons the student was ABSENT from are excluded — their skills
  // (incl. the auto-10s) and level must never reach the parent portal.
  let level: { current: string; date: string; trend: number[] } | null = null;
  let skills: ParentPortalSkillEntry[] | null = null;
  const withLevel = reportedDesc.filter(
    (l) => l.report?.studentPerformance?.[student.id]?.level && resolveAttendance(l) !== 'absent'
  );
  if (withLevel.length > 0) {
    const newest = withLevel[0];
    const perf = newest.report!.studentPerformance![student.id]!;
    level = {
      current: String(perf.level),
      date: newest.date,
      trend: withLevel
        .slice(0, 4)
        .map((l) => LEVEL_TO_SCORE[String(l.report!.studentPerformance![student.id]!.level)] || 0)
        .filter((v) => v > 0)
        .reverse()
    };
    const mapped: ParentPortalSkillEntry[] = [];
    for (const key of SKILL_KEYS) {
      // Numeric 0-10 slider ratings win; legacy qualitative values are
      // rescaled ×2 (5→10, 4→8, 3→6, 2→4) so old reports keep rendering
      // on the same 0-10 scale.
      const numeric = (perf as any)[`${key}Score`];
      if (typeof numeric === 'number' && Number.isFinite(numeric) && numeric >= 0 && numeric <= 10) {
        mapped.push({ key, value: numeric });
        continue;
      }
      const raw = (perf as any)[key];
      const value = typeof raw === 'string' ? SKILL_VALUE_MAPS[key]?.[raw] : undefined;
      if (typeof value === 'number') mapped.push({ key, value: value * 2 });
    }
    skills = mapped.length > 0 ? mapped : null;
  }

  // What was taught in the newest reported lesson.
  // Single source of truth: resolveTaughtTodayTopic — it uses ONLY
  // arabicTopicsExplained / lesson.topic and NEVER falls back to
  // report.teacherNotes (teacher-private notes must never reach parents).
  // The hand-rolled fallback chain here used to include teacherNotes.
  let taught: string | null = null;
  for (const l of reportedDesc) {
    const { text } = resolveTaughtTodayTopic(l);
    if (text) {
      taught = text;
      break;
    }
  }

  // --- Last payment: newest lesson where this student paid.
  let lastPayment: { date: string; amount: number } | null = null;
  for (const l of byDateDesc) {
    const detail = l.report?.studentPayments?.[student.id];
    if (detail && detail.status === 'paid') {
      lastPayment = { date: l.date, amount: Number(detail.amount) || 0 };
      break;
    }
  }

  // --- Homework completion: last 10 countable reported lessons.
  let homeworkCompletion: { done: number; total: number } | null = null;
  {
    let done = 0;
    let total = 0;
    for (const l of reportedDesc) {
      const v = l.report?.studentHomeworkDone?.[student.id];
      if (v !== 'yes' && v !== 'no') continue;
      total += 1;
      if (v === 'yes') done += 1;
      if (total >= 10) break;
    }
    if (total > 0) homeworkCompletion = { done, total };
  }

  // --- Recordings: past lesson video links only (never a live join link).
  const recordings: ParentPortalRecordingEntry[] = [];
  for (const l of byDateDesc) {
    const url = String(
      l.report?.recordingLink || l.report?.recordingLink2 || (l as any).recordingLink || ''
    ).trim();
    if (!url || !/^https?:\/\//i.test(url)) continue;
    recordings.push({
      date: l.date,
      title: String(l.title || group?.name || 'Lektion'),
      url
    });
    if (recordings.length >= 5) break;
  }

  return {
    studentId: student.id,
    ownerUid: '',
    groupId: student.groupId || 'ungrouped',
    student: {
      name: student.name || '',
      groupName: group?.name || ''
    },
    openHomework,
    attendance: { present, absent, late, cancelled, last },
    nextLesson,
    payment: { status: paymentStatus, amountDue: Math.max(0, amountDue) },
    feedback,
    lastUpdatedAt: new Date().toISOString(),
    cycle,
    dictationGrades,
    examGrades,
    homeworkGrades,
    level,
    skills,
    taught,
    nextLessons,
    lastPayment,
    homeworkCompletion,
    recordings
  };
}

/**
 * Force-publish one student's snapshot right now (used by "حدّث البيانات
 * الآن" buttons). Returns false when skipped (no token / quota cooldown /
 * offline) — the caller shows that to the teacher.
 */
export async function publishParentPortalSnapshotForStudentNow(
  student: Student,
  group: Group | undefined,
  lessons: Lesson[],
  groups: Group[],
  groupWeeklySessions: GroupWeeklySession[],
  ownerUid: string,
  payments?: PaymentRecord[]
): Promise<boolean> {
  const snapshot = buildParentPortalSnapshotForStudent(
    student,
    group,
    lessons,
    groups,
    groupWeeklySessions,
    payments
  );
  snapshot.ownerUid = ownerUid;
  return publishParentPortalSnapshot(snapshot);
}
