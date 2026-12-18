/**
 * Money UI fixes (2026-12-15 review P2-9/P2-12/P2-13/P2-18).
 *
 * UI-side corrections layered over the core derivations in
 * paymentUtils (owned elsewhere): reminders must not drop a
 * custom-priced cycle just because its GROUP has no price, the
 * finance single-lesson list must not let one advance credit or one
 * date signature hide every unpaid single, the advance badge must
 * not count pre-join / duplicate lesson IDs as consumed credit, and
 * the pending banner must not double-count partially-overlapping
 * pending records. Pure functions only — nothing here creates,
 * edits or deletes a payment record, and a 0 amount is never
 * treated as priced or paid.
 */
import type { Group, Lesson, PaymentRecord, Student } from '../types';
import {
  applyAdvanceCreditCoverage,
  getDuePaymentReminders,
  getStudentAdvanceLessonCredits,
  getStudentCyclePricing,
  hasExplicitStudentPrice,
  isAdvanceCreditPaymentRecord,
  type DuePaymentCycle,
} from './paymentUtils';
import { isLessonEffectivelyPaidForStudent } from './lessonUtils';
import { formatLocalDate, normalizeDateToISO } from './timeUtils';

export { hasExplicitStudentPrice };

/**
 * P2-9: due-payment reminders for the dispatch queue. Guards as
 * core getDuePaymentReminders (positive amount, no unresolved
 * pricing review, unpriced group excluded) EXCEPT a cycle whose
 * amount comes from the student's own recorded custom price — or
 * from an existing payment record's recorded amount — stays listed
 * even when the group itself has no price. The amount is recorded,
 * never invented, so messaging it is safe.
 */
export function getDuePaymentRemindersUi(
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] {
  // Core getDuePaymentReminders carries the same P2-9 exception now
  // (MCP imports core), so the UI helper delegates — one rule, no drift.
  return getDuePaymentReminders(students, groups, lessons, payments);
}

/**
 * P2-18: banner count/total over due cycles without double-counting
 * lessons shared by partially-overlapping pending records (same
 * student). A later cycle contributes only the share of its amount
 * for lessons not already counted; a fully-overlapping cycle
 * contributes nothing and is not counted. Cycles with no real
 * lesson IDs count in full.
 */
export function summarizeDueCyclesForBanner(
  cycles: DuePaymentCycle[]
): { count: number; total: number } {
  const seenByStudent = new Map<string, Set<string>>();
  let count = 0;
  let total = 0;
  for (const cycle of cycles || []) {
    if (!cycle) continue;
    const amount = Math.max(0, Number(cycle.amountDue) || 0);
    // Review20 money P1: a 0-amount cycle (unresolved historical
    // price) is not collectable debt — never counted in the banner.
    if (amount <= 0) continue;
    const ids = [...new Set((cycle.lessonIds || []).filter((id) => id && !String(id).startsWith('virtual_')))];
    if (ids.length === 0 || !cycle.studentId) {
      count += 1;
      total += amount;
      continue;
    }
    let seen = seenByStudent.get(cycle.studentId);
    if (!seen) {
      seen = new Set<string>();
      seenByStudent.set(cycle.studentId, seen);
    }
    const fresh = ids.filter((id) => !seen!.has(id));
    if (fresh.length === 0) continue;
    fresh.forEach((id) => seen!.add(id));
    count += 1;
    total += (amount * fresh.length) / ids.length;
  }
  return { count, total: Math.round(total * 100) / 100 };
}

/**
 * Review20 money P3: a due cycle is OVERDUE when its latest lesson
 * date is before today. The old filter (`status === 'not_yet'`)
 * matched nothing — calculateDuePaymentCycles emits 'due' on every
 * cycle — so the Overdue card read 0 forever. Unparseable dates are
 * not overdue (never guessed). Pure.
 */
export function isDueCycleOverdue(
  cycle: Pick<DuePaymentCycle, 'lessonDates' | 'completedLessonDates'>,
  todayStr: string
): boolean {
  const labels = (cycle?.completedLessonDates?.length ? cycle.completedLessonDates : cycle?.lessonDates) || [];
  let latest = '';
  for (const label of labels) {
    const match = String(label || '').match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
    if (!match) continue;
    const iso = normalizeDateToISO(match[1]);
    if (iso && iso > latest) latest = iso;
  }
  return !!latest && latest < todayStr;
}

export interface AdvanceBadgeInfo {
  totalAdvanceLessons: number;
  usedLessons: number;
  remainingAdvanceLessons: number;
}

/**
 * P2-13: advance-credit badge, corrected over core
 * getStudentAdvanceLessonCredits: a lesson ID linked more than once
 * (within or across advance records) consumes ONE credit, and a
 * group lesson from before the student joined that group consumes
 * none — neither as a linked ID nor as an unlinked completed
 * lesson. Bucket rule otherwise mirrors core: credit covers only
 * lessons on/after that advance's purchase, in that advance's
 * group (a solo lesson may consume group credit).
 */
export function getAdvanceBadgeInfo(
  student: Student | undefined | null,
  studentId: string | undefined | null,
  payments: PaymentRecord[],
  lessons: Lesson[],
  studentName?: string,
  groups?: Group[]
): AdvanceBadgeInfo {
  if (!studentId) return { totalAdvanceLessons: 0, usedLessons: 0, remainingAdvanceLessons: 0 };
  // CROSS165-X8: current recorded pricing heals a bundleSize:0 advance
  // (cash taken before any price existed) — without it the badge
  // showed 0 while Finance/portal already spent that cash. A 0 price
  // heals nothing; no price is invented.
  const pricing = student
    ? getStudentCyclePricing(student, (groups || []).find((g) => g.id === student.groupId))
    : null;
  // Core carries the same P2-13 dedupe + pre-join rule now — delegate.
  return getStudentAdvanceLessonCredits(
    studentId, payments, lessons, studentName, student,
    pricing && pricing.amountDue > 0
      ? { amountDue: pricing.amountDue, cycleLength: pricing.cycleLength }
      : null);
}

/**
 * P2-12: unpaid single (groupless) lessons for the finance list.
 * - A paid record's date signature covers ONE same-day lesson per
 *   recorded date, and only when the record carries no real lesson
 *   IDs (IDs already identify the covered lesson exactly) — a
 *   second lesson the same day stays listed.
 * - Advance credit covers only as many eligible lessons as the
 *   credit actually reaches (applyAdvanceCreditCoverage buckets),
 *   never every unpaid single because one credit remains.
 * Search/group filtering runs AFTER coverage so narrowing the list
 * cannot change which lessons the credit covers.
 */
export function selectUnpaidSingleLessons(args: {
  lessons: Lesson[];
  payments: PaymentRecord[];
  groups: Group[];
  students?: Student[];
  searchTerm?: string;
  selectedGroupId?: string;
  todayStr?: string;
}): Lesson[] {
  const { lessons, payments, groups } = args;
  const paidLessonIds = new Set<string>();
  const paidDateSignatureCounts = new Map<string, number>();

  (payments || []).forEach((p) => {
    if (!p || p.deleted) return;
    if (p.status !== 'paid' && p.status !== 'exempted' && p.paymentType !== 'exemption') return;
    const realIds = [
      ...(p.lessonIds || []),
      ...(p.lessonId ? [p.lessonId] : []),
    ].filter((id) => id && !id.startsWith('virtual_'));
    realIds.forEach((id) => paidLessonIds.add(id));
    if (realIds.length > 0 || !p.studentId) return;
    (p.lessonDates || []).forEach((dStr) => {
      if (!dStr || typeof dStr !== 'string') return;
      const match = dStr.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
      if (!match) return;
      const key = `${p.studentId}_${normalizeDateToISO(match[1])}`;
      paidDateSignatureCounts.set(key, (paidDateSignatureCounts.get(key) || 0) + 1);
    });
  });

  const eligible = (lessons || [])
    .filter((l) => {
      if (!l || l.deleted || l.groupId) return false;
      // Review 2026-12-16 (13th) P7: a cancelled lesson is never
      // payable — it frees its number and owes nothing, whatever
      // paymentStatus/amountDue it still carries.
      if (l.status === 'cancelled') return false;
      // Review17 #1: a future lesson has not been taught — creation
      // stamps it 'pending' with a price, which listed it in dues
      // with a one-tap Pay that booked income before the lesson.
      const lessonIso = normalizeDateToISO(l.date || '');
      if (lessonIso && lessonIso > (args.todayStr || formatLocalDate())) return false;
      if (paidLessonIds.has(l.id)) return false;
      if (l.paymentStatus === 'exempted') return false;
      if (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid') return false;
      const singleStudentId = l.studentId;
      if (
        singleStudentId &&
        isLessonEffectivelyPaidForStudent(l, singleStudentId, {
          group: (groups || []).find((g) => g.id === l.groupId),
          hasPrice: Number(l.amountDue) > 0,
        })
      ) {
        return false;
      }
      const isUnpaid =
        l.paymentStatus === 'pending' || l.paymentStatus === 'not_paid' || l.paymentStatus === 'partial';
      if (typeof l.amountDue !== 'number') return false;
      const hasRemaining = l.amountDue - (l.amountPaid || 0) > 0;
      return hasRemaining && (l.status === 'completed' || isUnpaid);
    })
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const resolveStudentId = (l: Lesson): string =>
    l.studentId ||
    (args.students || []).find((st) => st && l.studentName && st.name === l.studentName)?.id ||
    '';
  // One date signature hides one same-day lesson (the earliest).
  const afterDateSignatures = eligible.filter((l) => {
    const sid = resolveStudentId(l);
    if (!sid) return true;
    const key = `${sid}_${normalizeDateToISO(l.date || '') || l.date}`;
    const count = paidDateSignatureCounts.get(key) || 0;
    if (count <= 0) return true;
    paidDateSignatureCounts.set(key, count - 1);
    return false;
  });

  // Advance credit covers a bounded, dated subset per student.
  const byStudent = new Map<string, Lesson[]>();
  afterDateSignatures.forEach((l) => {
    const sid = resolveStudentId(l);
    if (!sid) return;
    if (!byStudent.has(sid)) byStudent.set(sid, []);
    byStudent.get(sid)!.push(l);
  });
  const coveredIds = new Set<string>();
  byStudent.forEach((candidates, studentId) => {
    // CROSS165-X8: heal a bundleSize:0 advance like Finance/portal do
    // (FIX165 passed pricing there; this list did not, so prepaid
    // singles stayed listed as unpaid). A group advance heals at the
    // student's recorded group pricing; a groupless advance at the
    // single lesson's own recorded price. 0 heals nothing.
    const student = (args.students || []).find((st) => st.id === studentId);
    const hasGroupAdvance = (payments || []).some((p) =>
      p && p.studentId === studentId && p.groupId
      && !(Number(p.bundleSize) > 0) && isAdvanceCreditPaymentRecord(p));
    let pricing: { amountDue: number; cycleLength: number } | undefined;
    if (hasGroupAdvance && student) {
      const gp = getStudentCyclePricing(
        student, (args.groups || []).find((g) => g.id === student.groupId));
      if (gp.amountDue > 0) pricing = { amountDue: gp.amountDue, cycleLength: gp.cycleLength };
    }
    if (!pricing) {
      const ownPrice = candidates.find((l) => Number(l.amountDue) > 0)?.amountDue;
      if (ownPrice && ownPrice > 0) pricing = { amountDue: ownPrice, cycleLength: 1 };
    }
    const billable = new Set(
      applyAdvanceCreditCoverage(studentId, payments || [], lessons || [], candidates, pricing).map((l) => l.id)
    );
    candidates.forEach((l) => {
      if (!billable.has(l.id)) coveredIds.add(l.id);
    });
  });

  const searchTerm = (args.searchTerm || '').toLowerCase();
  const selectedGroupId = args.selectedGroupId || 'all';
  return afterDateSignatures
    .filter((l) => !coveredIds.has(l.id))
    .filter((l) => {
      const matchesSearch =
        !searchTerm ||
        (l.studentName || '').toLowerCase().includes(searchTerm) ||
        (l.groupName || '').toLowerCase().includes(searchTerm) ||
        (l.title || '').toLowerCase().includes(searchTerm);
      const matchesGroup = selectedGroupId === 'all' || l.groupId === selectedGroupId;
      return matchesSearch && matchesGroup;
    })
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}
