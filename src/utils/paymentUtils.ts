import { Student, Group, Lesson, PaymentRecord, PaymentStatus, ScheduleRecurrence } from '../types';
import { areDuplicateLessons, compareLessonsChronologically, doesLessonMatchScope, isEffectivelyOfflineLesson, isGroupPerLesson, isLessonEffectivelyPaidForStudent, resolveLessonCycleNumber, getLessonCycleDisplay } from './lessonUtils';
import type { LessonCycleResolution } from './lessonUtils';
import { resolveStudentWhatsAppContact } from './phoneUtils';
import { normalizeDateToISO, formatLocalDate } from './timeUtils';
import { alignStudentRecurrenceForGroup, isDateMatchingGroupRecurrence, isLessonInStudentCycleWeek } from './scheduleUtils';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';

export interface CyclePricingResult {
  cycleLength: number;
  amountDue: number;
  pricePerSession: number;
  isCustomOverride: boolean;
}

export interface DuePaymentCycle {
  id: string; // unique key
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  cycleLength: number; // e.g. 4
  amountDue: number; // Net remaining amount due after any partial payment or discount
  originalAmountDue?: number;
  amountPaid?: number;
  discountAmount?: number;
  lessonDates: string[];
  lessonIds: string[];
  /** Review19 #11: date labels of the REAL completed lessons only
   * (lessonDates may carry virtual mid-package slots). Parent-facing
   * notices list these, never the virtual ones. */
  completedLessonDates?: string[];
  status: 'due' | 'not_yet';
  parentPhone?: string;
  existingPaymentRecordId?: string;
  needsPricingReview?: boolean;
  pricingReviewReason?: string;
}

export interface UnresolvedHistoricalLessonDebt {
  lessonId: string;
  lessonDate: string;
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  reason: string;
}

let lastUnresolvedHistoricalLessonDebts: UnresolvedHistoricalLessonDebt[] = [];

export const getUnresolvedHistoricalLessonDebts = (): UnresolvedHistoricalLessonDebt[] => {
  return [...lastUnresolvedHistoricalLessonDebts];
};

/**
 * CROSS165-X8: gross lesson capacity of an advance-credit record —
 * ONE formula for every surface. A bundleSize:0 advance (taken while
 * no price was recorded) heals from its cash at the CURRENT recorded
 * pricing, exactly as calculateDuePaymentCycles derived it; the
 * unpaid-singles list and the advance badge used bundleSize alone,
 * so the same cash covered group lessons in Finance/portal yet the
 * singles stayed listed as unpaid and the badge showed 0. No pricing
 * (or a 0 price) heals nothing — no price is invented.
 */
export const advanceCreditCapacity = (
  p: { bundleSize?: number | null; advanceAmount?: number | null; amountPaid?: number | null },
  pricing?: { amountDue: number; cycleLength: number } | null
): number => {
  const bundle = Number(p?.bundleSize) || 0;
  if (bundle > 0) return bundle;
  if (!pricing || !(pricing.amountDue > 0) || !(pricing.cycleLength > 0)) return 0;
  const cash = Number(p?.advanceAmount) || Number(p?.amountPaid) || 0;
  return Math.max(0, Math.floor((cash + 0.0001) / (pricing.amountDue / pricing.cycleLength)));
};

export const formatDateDisplay = (dateStr: string) => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

/**
 * Review 2026-12-14 (#1): amount due for a FIRST cycle that starts
 * mid-package (startingSessionNumber > 1, e.g. session 3 of 4). The
 * sessions before the start are virtual — the student never took them
 * in this cycle — so the cycle is prorated to the REAL lessons taken
 * (3/4 + 4/4 = half the package), never the full package price.
 * Returns null when there is no virtual offset (a normal full cycle).
 * `actualLessonCount` is capped at the real slots in the first cycle
 * (bundleSize - virtualOffset) so lessons from the NEXT cycle that
 * happen to be completed already can never inflate the first cycle.
 */
export const computeProratedFirstCycleAmountDue = (
  bundlePrice: number,
  bundleSize: number,
  virtualOffset: number,
  actualLessonCount: number
): number | null => {
  const size = Math.floor(Number(bundleSize) || 0);
  const offset = Math.floor(Number(virtualOffset) || 0);
  // No recorded package price (0 = fee not set): never re-price a
  // record to 0 — the caller keeps its existing amount.
  if (!(Number(bundlePrice) > 0) || size <= 1 || offset <= 0 || offset >= size) return null;
  const actual = Math.min(
    Math.max(0, Math.floor(Number(actualLessonCount) || 0)),
    size - offset
  );
  return Math.round(((Number(bundlePrice) || 0) / size) * actual);
};

/**
 * Review 2026-12-14 (#30): the bundle size a Finance-created cycle
 * record must carry. Records minted without bundleSize are invisible
 * to expandPaidLessonIdsToCycles (bundleSize > 1 settles the whole
 * cycle), so a paid cycle reappeared as due. Resolution order: an
 * explicit bundleSize/cycleLength, the `Session n/m` denominator in
 * the lesson-date labels (a prorated first cycle still labels 3/4,
 * 4/4 — the denominator is the package size, not the lesson count),
 * then the lessons actually covered. The caller's fallback
 * (student/group bundle) is used ONLY when the payload covers no
 * lesson at all: healing a single-lesson payment up to the student's
 * bundleSize (4) made expandPaidLessonIdsToCycles settle the whole
 * cycle for one lesson's money (tenth review P1-1). Never below 1.
 */
export const resolveCycleBundleSize = (
  input: {
    bundleSize?: number | null;
    cycleLength?: number | null;
    lessonDates?: string[] | null;
    lessonIds?: string[] | null;
  },
  fallback?: number | null
): number => {
  const explicit = Math.floor(Number(input?.bundleSize ?? input?.cycleLength) || 0);
  if (explicit >= 1) return explicit;
  let denominator = 0;
  for (const label of input?.lessonDates || []) {
    const m = typeof label === 'string' ? label.match(/Session\s+\d+\s*\/\s*(\d+)/i) : null;
    if (m) denominator = Math.max(denominator, parseInt(m[1], 10) || 0);
  }
  if (denominator >= 1) return denominator;
  const dateCount = (input?.lessonDates || []).filter(Boolean).length;
  const idCount = (input?.lessonIds || []).filter(id => id && !String(id).startsWith('virtual_')).length;
  const covered = Math.max(dateCount, idCount);
  if (covered >= 1) return covered;
  const fb = Math.floor(Number(fallback) || 0);
  return Math.max(1, fb);
};


/**
 * Review 2026-12-16 (13th) P1: startup income reconciliation must never
 * fabricate income. One cash transaction can settle several records
 * (FIFO advance over two cycles, overpay converted to advance credit),
 * and a closed duplicate record carries an amountPaid no cash backs —
 * the old per-record check ("paid record with no tx linked to ITS id")
 * minted a second income for every such record on app open. Compare
 * per student instead: total collected on live records (a record whose
 * lessons are a subset of another collected record's lessons is a
 * duplicate billing of the same lessons and counts once) against the
 * income already booked for that student; mint only the shortfall,
 * oldest unlinked collected record first. A 0 amount mints nothing.
 */
export interface StartupIncomeReconcileItem {
  payment: PaymentRecord;
  amount: number;
}

export const planStartupIncomeReconcile = (
  payments: PaymentRecord[],
  transactions: Array<{
    deleted?: boolean;
    type?: string;
    amount?: number;
    categoryId?: string;
    relatedStudentId?: string;
    relatedPaymentId?: string;
  }>
): StartupIncomeReconcileItem[] => {
  const round = (n: number) => Math.round(n * 100) / 100;
  const realIds = (p: PaymentRecord): string[] =>
    [...new Set([...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
      .filter((id) => id && !String(id).startsWith('virtual_')))];
  const live = (payments || []).filter(
    (p) => p && !p.deleted && p.status !== 'exempted' && p.paymentType !== 'exemption'
  );
  const collected = live.filter((p) => (Number(p.amountPaid) || 0) > 0);
  // Duplicate billing: same student, lesson set subset of another
  // collected record's set, collected no more than that record — its
  // amountPaid is the same lessons billed twice, not new cash. The
  // larger record (more lessons, then more collected) is the keeper.
  const isDuplicateBilling = (p: PaymentRecord): boolean => {
    const ids = realIds(p);
    if (ids.length === 0) return false;
    return collected.some((other) => {
      if (other === p || other.studentId !== p.studentId) return false;
      const otherIds = realIds(other);
      if (otherIds.length < ids.length) return false;
      if (!ids.every((id) => otherIds.includes(id))) return false;
      if ((Number(other.amountPaid) || 0) < (Number(p.amountPaid) || 0)) return false;
      // Identical sets: keep exactly one (first by id) as the keeper.
      if (otherIds.length === ids.length
        && (Number(other.amountPaid) || 0) === (Number(p.amountPaid) || 0)) {
        return other.id < p.id;
      }
      return true;
    });
  };
  const counted = collected.filter((p) => !isDuplicateBilling(p));

  const byStudent = new Map<string, PaymentRecord[]>();
  counted.forEach((p) => {
    const key = p.studentId || p.studentName || '';
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key)!.push(p);
  });
  // A tx linked to ANY of the student's records (even a deleted one —
  // the cash is still in Finance) or booked as that student's fees
  // counts toward the collected total.
  const recordStudentById = new Map<string, string>();
  (payments || []).forEach((p) => {
    if (p?.id) recordStudentById.set(p.id, p.studentId || p.studentName || '');
  });
  const bookedByStudent = new Map<string, number>();
  const linkedRecordIds = new Set<string>();
  (transactions || []).forEach((tx) => {
    if (!tx || tx.deleted || tx.type !== 'income') return;
    if (tx.relatedPaymentId) linkedRecordIds.add(tx.relatedPaymentId);
    const key = (tx.relatedPaymentId && recordStudentById.get(tx.relatedPaymentId))
      || (tx.categoryId === 'cat_student_fees' ? tx.relatedStudentId : undefined);
    if (!key) return;
    bookedByStudent.set(key, round((bookedByStudent.get(key) || 0) + (Number(tx.amount) || 0)));
  });

  const plan: StartupIncomeReconcileItem[] = [];
  byStudent.forEach((records, key) => {
    const collectedTotal = round(records.reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0));
    let shortfall = round(collectedTotal - (bookedByStudent.get(key) || 0));
    if (shortfall <= 0) return;
    const candidates = records
      .filter((p) => !linkedRecordIds.has(p.id))
      .sort((a, b) =>
        String(a.paidDate || a.createdAt || '').localeCompare(String(b.paidDate || b.createdAt || ''))
        || a.id.localeCompare(b.id));
    for (const p of candidates) {
      if (shortfall <= 0) break;
      const amount = Math.min(Number(p.amountPaid) || 0, shortfall);
      if (amount <= 0) continue;
      plan.push({ payment: p, amount: round(amount) });
      shortfall = round(shortfall - amount);
    }
  });
  return plan;
};

/**
 * Review 2026-12-16 (13th) P5: a student's plan that differs from the
 * group target is the teacher's own pricing (custom 8-lesson bundle,
 * per-lesson inside a bundle group, custom bundle price) — startup
 * auto-heal must never convert it to the group plan. Group edits sync
 * non-custom students explicitly (they know the OLD default); at
 * startup there is no old default, so any explicit differing plan or
 * bundle size is custom. Only missing plan/bundle fields heal.
 */
export const hasExplicitCustomStudentPlan = (
  student: Student,
  targetPlan: string,
  targetBundleSize: number
): boolean => {
  if (!student) return false;
  if ((Number(student.customBundlePrice) || 0) > 0) return true;
  if (student.paymentPlan === 'custom_bundle') return true;
  if (student.paymentPlan && student.paymentPlan !== targetPlan) return true;
  if (student.bundleSize && student.bundleSize !== targetBundleSize) return true;
  return false;
};

/**
 * Review 2026-12-16 (13th) P6: startup auto-heal must not inflate a
 * pending record's bundleSize to the group cycle. A single-lesson
 * 400 record reshaped to bundleSize 4 exempted the whole cycle once
 * paid (expandPaidLessonIdsToCycles), and a prorated half-cycle or a
 * custom larger bundle was likewise rewritten. Repair only a MISSING
 * bundle size backed by full-bundle evidence (covers the whole cycle
 * or carries the full recorded package price), or the per-lesson
 * label of a record that really is one lesson. A custom-plan
 * student's records are never reshaped to the group bundle.
 */
export const shouldRepairPendingRecordBundle = (
  record: PaymentRecord,
  target: {
    sessionCount: number;
    price: number;
    isPerLesson: boolean;
    studentHasCustomPlan?: boolean;
  }
): boolean => {
  if (!record || record.deleted) return false;
  if (target.studentHasCustomPlan) return false;
  const realIds = [...new Set([...(record.lessonIds || []), ...(record.lessonId ? [record.lessonId] : [])]
    .filter((id) => id && !String(id).startsWith('virtual_')))];
  if (target.isPerLesson) {
    // One-lesson record in a per-lesson group: label repair only.
    return realIds.length <= 1
      && (Number(record.amountDue) || 0) <= Math.max(0, target.price)
      && ((record.bundleSize || 0) !== 1
        || (record.lessonDates || []).some((d) => !String(d).includes('Session 1/1')));
  }
  if (record.bundleSize && record.bundleSize > 0) return false;
  return realIds.length >= target.sessionCount
    || (target.price > 0 && (Number(record.amountDue) || 0) >= target.price);
};

/**
 * Review 2026-12-16 (13th) P8: a record the quick "اتدفع" button may
 * settle. Zero-due (no price), exempted, advance-credit, deleted and
 * already-settled records are never payable — picking the first such
 * record used to block every later quick payment for the student.
 */
export const isQuickPayableRecord = (p: PaymentRecord): boolean => {
  if (!p || p.deleted) return false;
  if (p.status === 'paid' || p.status === 'exempted') return false;
  if (p.paymentType === 'exemption' || p.paymentType === 'advance_payment') return false;
  if (!((Number(p.amountDue) || 0) > 0)) return false;
  return getPaymentRecordNetRemaining(p) > 0;
};

/**
 * Review 2026-12-16 (13th) P2/P4: the scope a markCyclePaymentPaid
 * call bills on an existing record. `data.amountDue` is the NET still
 * owed for the lessons in `data.lessonIds`; the implied gross is
 * already-paid + discount + that net. When the call bills a strict
 * subset (fresh-lesson share of an overlapping record, existing-only
 * half cycle) the record shrinks to that scope so paying it closes
 * it instead of demanding the covered share again; when it bills a
 * strict superset (remaining lessons joined a half-cycle invoice) or
 * an explicit different bundle size (whole-cycle choice) the record
 * grows to the implied gross instead of treating the extra as
 * overpay-to-advance. Same-scope calls keep the record's own gross
 * (a notice paying the remaining balance passes the gross as
 * amountDue — that must not grow the record).
 */
export const resolveMarkCycleRecordScope = (
  record: PaymentRecord,
  data: { amountDue: number; lessonIds?: string[] | null; bundleSize?: number | null }
): { effectiveAmountDue: number; bundleSize?: number; scopeChanged: boolean; shrink: boolean } => {
  const recordDue = Number(record.amountDue) || 0;
  const prevPaid = record.status !== 'paid' ? (Number(record.amountPaid) || 0) : 0;
  const discount = Number(record.discountAmount) || 0;
  const impliedGross = Math.round((prevPaid + discount + (Number(data.amountDue) || 0)) * 100) / 100;
  const realIds = (ids?: string[] | null): string[] =>
    [...new Set((ids || []).filter((id) => id && !String(id).startsWith('virtual_')))];
  const recordIds = realIds([...(record.lessonIds || []), ...(record.lessonId ? [record.lessonId] : [])]);
  const dataIds = realIds(data.lessonIds);
  const explicitBundle = Math.floor(Number(data.bundleSize) || 0);
  const strictSubset = dataIds.length > 0 && dataIds.length < recordIds.length
    && dataIds.every((id) => recordIds.includes(id));
  const strictSuperset = recordIds.length > 0 && dataIds.length > recordIds.length
    && recordIds.every((id) => dataIds.includes(id));
  const explicitBundleDiffers = explicitBundle >= 1
    && explicitBundle !== (Number(record.bundleSize) || 0);
  const scopeChanged = strictSubset || strictSuperset
    || (recordIds.length === 0 && dataIds.length > 0 && impliedGross !== recordDue)
    || explicitBundleDiffers;
  if (!scopeChanged) {
    return { effectiveAmountDue: recordDue, bundleSize: undefined, scopeChanged: false, shrink: false };
  }
  const shrink = impliedGross < recordDue;
  return {
    effectiveAmountDue: impliedGross,
    bundleSize: explicitBundle >= 1
      ? explicitBundle
      : (shrink && dataIds.length > 0 ? dataIds.length : undefined),
    scopeChanged: true,
    shrink,
  };
};

/**
 * The bundle size to pass when paying a due-cycle item whose amount
 * is only the fresh-lesson share of a larger record (P4): the record
 * must shrink to the lessons actually being billed. A full-scope
 * item (net + already paid + discount reaches the original gross)
 * passes nothing and keeps the record's bundle.
 */
export const freshShareBundleSize = (item: {
  amountDue: number;
  amountPaid?: number;
  discountAmount?: number;
  originalAmountDue?: number;
  lessonIds?: string[];
  cycleLength?: number;
}): number | undefined => {
  const ids = (item.lessonIds || []).filter((id) => id && !String(id).startsWith('virtual_'));
  if (ids.length === 0) return undefined;
  const original = Number(item.originalAmountDue) || 0;
  if (original <= 0) return undefined;
  const accounted = (Number(item.amountDue) || 0)
    + (Number(item.amountPaid) || 0) + (Number(item.discountAmount) || 0);
  if (accounted < original - 0.005) return ids.length;
  // FIX165: a settled-share item (part of the cycle already
  // paid/exempted/advance-covered, only the fresh lessons listed)
  // accounts for the full original yet must still shrink the record
  // to the fresh lessons, or paying it leaves the settled share
  // demanded again. A full-scope item lists every cycle lesson; a
  // virtual-fill item has paid nothing yet.
  if ((Number(item.amountPaid) || 0) > 0
    && (Number(item.cycleLength) || 0) > ids.length) return ids.length;
  return undefined;
};

/**
 * Unique id for a newly created cycle payment record (2026-11-30 P1-4).
 * The old id `pay_paid_<studentId>_<Date.now()>` had NO random suffix, so
 * two fresh cycles for the same student created in the same millisecond
 * (the synchronous mark-all-paid loop) got the SAME id — the second record
 * was silently dropped by id-dedupe while the toast claimed all paid.
 * The random suffix makes same-millisecond collisions practically
 * impossible; existing ids are always reused when one is known.
 * A monotonic counter is appended as well (2026-12-02): the 5-char
 * random suffix alone still collides about once in ~120 runs of the
 * 1000-ids-in-one-tick test (birthday paradox over 36^5 values), so
 * the counter is what actually guarantees uniqueness.
 */
let cyclePaymentIdCounter = 0;
export function buildCyclePaymentId(studentId: string): string {
  cyclePaymentIdCounter += 1;
  return `pay_paid_${studentId}_${Date.now()}_${cyclePaymentIdCounter.toString(36)}_${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Computes realistic past calendar dates for earlier sessions in a package cycle.
 * Walks backwards from baseDate using scheduleDays if available, or 3-4 day / weekly intervals.
 */
export const calculateEstimatedPastDate = (
  baseDateStr: string,
  targetSessionNum: number,
  currentSessionNum: number,
  scheduleDays?: string[],
  scheduleRecurrence?: ScheduleRecurrence
): string => {
  if (targetSessionNum === currentSessionNum) {
    return baseDateStr;
  }
  
  const baseParts = (baseDateStr || '').split('-');
  const baseDate = baseParts.length === 3 
    ? new Date(parseInt(baseParts[0], 10), parseInt(baseParts[1], 10) - 1, parseInt(baseParts[2], 10))
    : new Date();

  const sessionsDiff = currentSessionNum - targetSessionNum;
  if (sessionsDiff <= 0) return baseDateStr;

  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const validScheduleDays = (scheduleDays || []).map(d => d.toLowerCase());

  if (validScheduleDays.length > 0) {
    let foundCount = 0;
    const cursor = new Date(baseDate.getTime());
    for (let dayOffset = 1; dayOffset <= 240; dayOffset++) {
      cursor.setDate(cursor.getDate() - 1);
      const dayName = dayNames[cursor.getDay()].toLowerCase();
      if (validScheduleDays.includes(dayName)) {
        if (scheduleRecurrence && scheduleRecurrence !== 'weekly' && !isDateMatchingGroupRecurrence(scheduleRecurrence, cursor)) {
          continue;
        }
        foundCount++;
        if (foundCount === sessionsDiff) {
          const y = cursor.getFullYear();
          const m = String(cursor.getMonth() + 1).padStart(2, '0');
          const d = String(cursor.getDate()).padStart(2, '0');
          return `${y}-${m}-${d}`;
        }
      }
    }
  }

  // Fallback: step backwards by ~3.5 days (or 7 days if biweekly)
  const isBiweekly = scheduleRecurrence && scheduleRecurrence !== 'weekly';
  const daysToSubtract = Math.max(1, Math.round(sessionsDiff * (isBiweekly ? 7 : 3.5)));
  const targetDate = new Date(baseDate.getTime() - daysToSubtract * 24 * 60 * 60 * 1000);
  const y = targetDate.getFullYear();
  const m = String(targetDate.getMonth() + 1).padStart(2, '0');
  const d = String(targetDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * R1-21 (2026-12-06): marker appended to a lesson-date label whose date is
 * ESTIMATED (walked back from the cycle's target date because no real
 * lesson exists for that session). An estimated date must never look like
 * a real lesson date in Finance.
 */
export const ESTIMATED_LESSON_DATE_MARKER = ' (تقديري)';

/** Builds a "DD/MM/YYYY (Session i/N)" label, marked estimated when the date is not a real lesson's date. */
export function formatPaymentLessonDateLabel(
  dateIso: string,
  sessionNum: number,
  bundleSize: number,
  isEstimated: boolean
): string {
  return `${formatDateDisplay(dateIso)} (Session ${sessionNum}/${bundleSize})${isEstimated ? ESTIMATED_LESSON_DATE_MARKER : ''}`;
}

/**
 * Sanitizes an array of lesson date strings so any placeholder ("Offline", "حصة سابقة")
 * is replaced with a real estimated past date.
 */
export const sanitizePaymentLessonDates = (
  lessonDates: string[] | undefined,
  baseDateStr: string,
  bundleSize: number,
  scheduleDays?: string[],
  scheduleRecurrence?: ScheduleRecurrence
): string[] => {
  if (!lessonDates || lessonDates.length === 0) return [];
  return lessonDates.map(item => {
    if (/\d{2}\/\d{2}\/\d{4}/.test(item)) {
      return item;
    }
    const match = item.match(/Session (\d+)\/(\d+)/i);
    if (match) {
      const sessNum = parseInt(match[1], 10);
      const totalSess = bundleSize || parseInt(match[2], 10) || 1;
      const pastDate = calculateEstimatedPastDate(baseDateStr, sessNum, totalSess, scheduleDays, scheduleRecurrence);
      // R1-21: this date is estimated, never a real lesson's date.
      return formatPaymentLessonDateLabel(pastDate, sessNum, totalSess, true);
    }
    return item;
  });
};

/**
 * Review19 #11: what a parent WhatsApp payment notice may claim.
 * A student who started at session 3 has VIRTUAL slots 1–2 — the
 * notice listed estimated dates for them as completed lessons and
 * described a half-cycle amount as "4 lessons". Only real completed
 * lessons are listed/counted: the cycle's completedLessonDates when
 * present, else lessonDates minus virtual/estimated placeholders.
 * Pure.
 */
export const whatsappNoticeLessonDates = (
  cycle: Pick<DuePaymentCycle, 'lessonDates' | 'completedLessonDates'>
): string[] => {
  if (cycle.completedLessonDates && cycle.completedLessonDates.length > 0) {
    return [...cycle.completedLessonDates];
  }
  return (cycle.lessonDates || []).filter(d =>
    typeof d === 'string'
    && !d.includes(ESTIMATED_LESSON_DATE_MARKER.trim())
    && !d.includes('حصة سابقة')
    && !/prior session/i.test(d)
  );
};

export const whatsappNoticeLessonCount = (
  cycle: Pick<DuePaymentCycle, 'lessonDates' | 'lessonIds' | 'completedLessonDates' | 'cycleLength'>
): number => {
  const realIds = (cycle.lessonIds || []).filter(id => id && !id.startsWith('virtual_'));
  if (cycle.completedLessonDates && cycle.completedLessonDates.length > 0) {
    return cycle.completedLessonDates.length;
  }
  if (realIds.length > 0) return realIds.length;
  const dates = whatsappNoticeLessonDates(cycle);
  if (dates.length > 0) return dates.length;
  return Math.max(1, Math.floor(Number(cycle.cycleLength) || 1));
};

export const doesLessonIncludeMovedStudent = (lesson: Lesson, student: Student): boolean => {
  if (!lesson || !student) return false;
  if (lesson.studentId && lesson.studentId === student.id) return true;
  if (!lesson.studentId && lesson.studentName && lesson.studentName === student.name) return true;
  if (lesson.studentPayments && Object.prototype.hasOwnProperty.call(lesson.studentPayments, student.id)) return true;
  if (lesson.report?.studentPayments && Object.prototype.hasOwnProperty.call(lesson.report.studentPayments, student.id)) return true;
  if (lesson.report?.studentAttendance && Object.prototype.hasOwnProperty.call(lesson.report.studentAttendance, student.id)) return true;
  if (lesson.report?.studentHomeworkDone && Object.prototype.hasOwnProperty.call(lesson.report.studentHomeworkDone, student.id)) return true;
  if (lesson.report?.studentDictationGrade && Object.prototype.hasOwnProperty.call(lesson.report.studentDictationGrade, student.id)) return true;
  if (lesson.report?.studentExamGrade && Object.prototype.hasOwnProperty.call(lesson.report.studentExamGrade, student.id)) return true;
  if (lesson.report?.studentNotes && Object.prototype.hasOwnProperty.call(lesson.report.studentNotes, student.id)) return true;
  if (lesson.report?.studentPerformance && Object.prototype.hasOwnProperty.call(lesson.report.studentPerformance, student.id)) return true;
  if (lesson.report?.studentScores && Object.prototype.hasOwnProperty.call(lesson.report.studentScores, student.id)) return true;
  if (lesson.attendance && Object.prototype.hasOwnProperty.call(lesson.attendance, student.id)) return true;

  if (lesson.groupId) {
    const lessonIso = normalizeDateToISO(lesson.date);
    // Prefer groupHistory when present so post-move lessons in the old group (after leftDate) are never billed to the moved student
    if (Array.isArray(student.groupHistory)) {
      const histEntries = student.groupHistory.filter(h => h && h.groupId === lesson.groupId);
      if (histEntries.length > 0) {
        return histEntries.some(histEntry => {
          const leftIso = histEntry.leftDate ? normalizeDateToISO(histEntry.leftDate) : '';
          const joinedIso = histEntry.joinedDate ? normalizeDateToISO(histEntry.joinedDate) : '';
          if (leftIso && lessonIso && lessonIso > leftIso) return false;
          if (joinedIso && lessonIso && lessonIso < joinedIso) return false;
          return true;
        });
      }
    }
    if (Array.isArray(student.previousGroupIds) && student.previousGroupIds.includes(lesson.groupId)) {
      return true;
    }
    if (student.archivedGroupId && student.archivedGroupId === lesson.groupId) {
      return true;
    }
  }
  return false;
};

/**
 * X-P1-5: the date (ISO) from which a student belongs to a group. Lessons in
 * that group completed BEFORE this date are not theirs — never billed, never
 * counted present. For the student's CURRENT group this is student.joinedDate
 * (set at creation, refreshed to the move date on every transfer); for an OLD
 * group only the groupHistory entry knows the join date. '' = unknown, and an
 * unknown join date must never silently drop billing (fail open).
 */
export const getStudentGroupJoinedIso = (
  student: Student,
  groupId?: string | null,
  currentGroupId?: string | null
): string => {
  if (!student || !groupId) return '';
  const resolvedCurrent = currentGroupId || student.groupId;
  if (groupId === resolvedCurrent && student.joinedDate) {
    return normalizeDateToISO(student.joinedDate);
  }
  if (Array.isArray(student.groupHistory)) {
    const hist = student.groupHistory.find(h => h && h.groupId === groupId && h.joinedDate);
    if (hist?.joinedDate) return normalizeDateToISO(hist.joinedDate);
  }
  return '';
};

/**
 * X-P1-5: true when a GROUP lesson was completed before the student joined
 * that group. Private (1-on-1) lessons name the student explicitly and are
 * never bounded by a join date; a lesson dated ON the join date counts.
 */
export const isLessonBeforeStudentJoinedGroup = (
  lesson: Pick<Lesson, 'groupId' | 'studentId' | 'date'>,
  student: Student,
  currentGroupId?: string | null
): boolean => {
  if (!lesson || !student || !lesson.groupId || lesson.studentId) return false;
  const lessonIso = normalizeDateToISO(lesson.date || '');
  if (!lessonIso) return false;
  const joinedIso = getStudentGroupJoinedIso(student, lesson.groupId, currentGroupId);
  if (!joinedIso) return false;
  return lessonIso < joinedIso;
};

/**
 * D16 #4: sessions of the student's FIRST cycle in this group that ran
 * before they joined it (joined at session 3 of 4 => offset 2). The
 * student is charged only from joining — the pre-join sessions must
 * prorate the first cycle exactly like a mid-package
 * startingSessionNumber, never virtual-fill back to a full package.
 * Evidence-based, fail-open (offset 0) otherwise: a recorded join
 * date, the first attended completed lesson carrying an explicit
 * session number k > 1, a completed group lesson from an earlier
 * session of that cycle dated BEFORE the join date, and no group
 * lesson from those earlier sessions dated on/after joining (those
 * sessions were available to the student — absent, not pre-join —
 * and stay billable under the existing virtual-fill rule).
 */
export const getMidCycleJoinVirtualOffset = (
  student: Student,
  groupId: string | null | undefined,
  lessons: Lesson[],
  cycleLength: number
): { offset: number; firstLessonId?: string } => {
  const none = { offset: 0 };
  if (!student || !groupId || !(cycleLength > 1)) return none;
  const joinedIso = getStudentGroupJoinedIso(student, groupId, groupId);
  if (!joinedIso) return none;
  const sessionInCycle = (l: Lesson): number => {
    const n = Number(l.sessionNumber) || 0;
    return n >= 1 ? ((n - 1) % cycleLength) + 1 : 0;
  };
  const inGroup = (l: Lesson): boolean =>
    Boolean(l && !l.deleted && l.groupId === groupId
      && (!l.studentId || l.studentId === student.id));
  const firstAttended = (lessons || [])
    .filter(l => inGroup(l) && l.status === 'completed' && sessionInCycle(l) >= 1
      && !isLessonBeforeStudentJoinedGroup(l, student, groupId)
      && ((l.report?.studentAttendance?.[student.id] || l.report?.attendanceStatus || 'present') !== 'absent'))
    .sort(compareLessonsChronologically)[0];
  if (!firstAttended) return none;
  const k = sessionInCycle(firstAttended);
  if (k <= 1) return none;
  const firstIso = normalizeDateToISO(firstAttended.date || '');
  if (!firstIso || joinedIso > firstIso) return none;
  let hasPreJoinEarlierSession = false;
  for (const l of lessons || []) {
    if (!inGroup(l) || l.id === firstAttended.id) continue;
    const s = sessionInCycle(l);
    if (s < 1 || s >= k) continue;
    const iso = normalizeDateToISO(l.date || '');
    if (!iso || iso >= firstIso) continue;
    // An earlier session dated on/after joining was available to
    // this student — not a pre-join session.
    if (iso >= joinedIso) return none;
    if (l.status === 'completed') hasPreJoinEarlierSession = true;
  }
  if (!hasPreJoinEarlierSession) return none;
  return { offset: Math.min(k - 1, cycleLength - 1), firstLessonId: firstAttended.id };
};

/**
 * P19: Pure helper used by both single (`moveStudent`) and bulk (`moveStudentsBulk`) moves.
 * Preserves the student's previous group ID and historical pricing snapshot in `groupHistory`
 * and `previousGroupIds` without altering payment plan fields (P18 stays untouched pending user decision).
 */
export const buildMovedStudentRecord = (
  student: Student,
  oldGroup: Group | undefined,
  newGroup: Group | undefined,
  moveDateStr?: string
): Student => {
  const newGroupId = newGroup?.id ?? '';
  const oldGroupId = (student.groupId || '').trim();
  const moveDate = normalizeDateToISO(moveDateStr || formatLocalDate()) || formatLocalDate();

  let nextGroupHistory = Array.isArray(student.groupHistory) ? [...student.groupHistory] : [];
  let nextPreviousGroupIds = Array.isArray(student.previousGroupIds) ? [...student.previousGroupIds] : [];

  if (oldGroupId && oldGroupId !== newGroupId) {
    if (!nextPreviousGroupIds.includes(oldGroupId)) {
      nextPreviousGroupIds.push(oldGroupId);
    }

    // Capture historical recorded pricing ONLY if oldGroup or explicit student pricing actually exists (never guess!)
    let pricePerSession: number | undefined;
    let bundleSize: number | undefined;
    let amountDue: number | undefined;

    const hasExplicitOldGroupPricing = Boolean(
      oldGroup && (
        (typeof oldGroup.monthlyPackagePrice === 'number' && oldGroup.monthlyPackagePrice > 0) ||
        (typeof oldGroup.pricePerSession === 'number' && oldGroup.pricePerSession > 0)
      )
    );
    const hasExplicitStudentPricing = Boolean(
      (student.paymentPlan === 'custom_bundle' && typeof student.customBundlePrice === 'number' && student.customBundlePrice > 0) ||
      (typeof student.pricePerLesson === 'number' && student.pricePerLesson > 0)
    );

    if (hasExplicitOldGroupPricing || hasExplicitStudentPricing) {
      const pricing = getStudentCyclePricing(student, oldGroup);
      bundleSize = pricing.cycleLength;
      amountDue = pricing.amountDue;
      pricePerSession = bundleSize > 0 ? (amountDue / bundleSize) : pricing.pricePerSession;
    }

    const existingIdx = nextGroupHistory.findIndex(h => h && h.groupId === oldGroupId && (!h.leftDate || h.leftDate === moveDate));
    const entry = {
      groupId: oldGroupId,
      groupName: oldGroup?.name,
      joinedDate: student.joinedDate ? normalizeDateToISO(student.joinedDate) : undefined,
      leftDate: moveDate,
      ...(typeof pricePerSession === 'number' && pricePerSession > 0 ? { pricePerSession } : {}),
      ...(typeof bundleSize === 'number' && bundleSize > 0 ? { bundleSize } : {}),
      ...(typeof amountDue === 'number' && amountDue > 0 ? { amountDue } : {})
    };
    if (existingIdx >= 0) {
      nextGroupHistory[existingIdx] = { ...nextGroupHistory[existingIdx], ...entry };
    } else {
      nextGroupHistory.push(entry);
    }
  }

  const isActualMove = Boolean(oldGroupId && oldGroupId !== newGroupId);
  // X-P1-5: joinedDate tracks the CURRENT group — a transfer resets it to
  // the move date, so later billing/attendance bounds use the new group's
  // join date. The old group's join date is preserved in groupHistory above.
  const joinedDate = isActualMove ? moveDate : student.joinedDate;

  // Review20 pass7 core #2: align the recurrence label with the target
  // group. An A student moved into a B group (or a weekly student into
  // any biweekly group) kept the stale label and was filtered out of
  // every lesson roster/report/reminder of the new group. This also
  // overrides the stale editScheduleRecurrence StudentProfileModal
  // writes just before calling moveStudent. Moving into a weekly (or
  // no) group keeps the label — alternate-week attendance there is
  // deliberate and stays visible. Callers warn via
  // alignStudentRecurrenceForGroup when `aligned` is true.
  const { recurrence: scheduleRecurrence } = newGroup
    ? alignStudentRecurrenceForGroup(student.scheduleRecurrence, newGroup.scheduleRecurrence)
    : { recurrence: student.scheduleRecurrence || 'weekly' as const };

  return {
    ...student,
    groupId: newGroupId, // S8-78: explicit move to no group must clear, not keep old group
    grade: newGroup?.grade || student.grade,
    scheduleRecurrence,
    groupHistory: nextGroupHistory,
    previousGroupIds: nextPreviousGroupIds,
    joinedDate,
    updatedAt: Date.now()
  };
};

/**
 * P2-5 (re-review 2026-12-01): the per-lesson fee a price on record actually
 * yields for this student in this lesson's group — from the student's
 * groupHistory entry for the group (recorded at move time, "never guess"),
 * the group's current price, or the student's own explicit pricing (private
 * lesson, or a custom-bundle override / per-lesson group). Null when NO
 * price on record exists at all. Only null-ness is load-bearing: a stored
 * fee is distrusted exactly when no real price exists anywhere to produce
 * it (see isInventedStored200Fee below).
 */
export const corroboratedPerLessonFee = (
  lesson: Lesson,
  student: Student | undefined,
  lessonGroup?: Group
): number | null => {
  if (student && lesson.groupId && Array.isArray(student.groupHistory)) {
    const hist = student.groupHistory.find((h: any) => h && h.groupId === lesson.groupId);
    if (hist) {
      if (typeof hist.amountDue === 'number' && hist.amountDue > 0 && typeof hist.bundleSize === 'number' && hist.bundleSize > 0) {
        return hist.amountDue / hist.bundleSize;
      }
      if (typeof hist.pricePerSession === 'number' && hist.pricePerSession > 0) {
        return hist.pricePerSession;
      }
    }
  }
  if (lessonGroup) {
    const isPerLesson = isGroupPerLesson(lessonGroup);
    if (isPerLesson && typeof lessonGroup.pricePerSession === 'number' && lessonGroup.pricePerSession > 0) {
      return lessonGroup.pricePerSession;
    }
    if (typeof lessonGroup.monthlyPackagePrice === 'number' && lessonGroup.monthlyPackagePrice > 0) {
      const count = Math.max(1, lessonGroup.sessionCount || lesson.totalSessionsInPackage || 4);
      return lessonGroup.monthlyPackagePrice / count;
    }
    if (typeof lessonGroup.pricePerSession === 'number' && lessonGroup.pricePerSession > 0) {
      return lessonGroup.pricePerSession;
    }
    // Per-lesson group: the student's own per-lesson price is the fallback
    // getStudentCyclePricing uses when the group sets no price.
    if (isPerLesson && student && typeof student.pricePerLesson === 'number' && student.pricePerLesson > 0) {
      return student.pricePerLesson;
    }
    // A custom-bundle override beats the group price (getStudentCyclePricing).
    if (student && student.paymentPlan === 'custom_bundle' && typeof student.customBundlePrice === 'number' && student.customBundlePrice > 0) {
      return student.customBundlePrice / Math.max(1, student.bundleSize || lessonGroup.sessionCount || 4);
    }
    return null;
  }
  if (student) {
    if (typeof student.pricePerLesson === 'number' && student.pricePerLesson > 0) {
      return student.pricePerLesson;
    }
    if (typeof student.customBundlePrice === 'number' && student.customBundlePrice > 0) {
      return student.customBundlePrice / Math.max(1, student.bundleSize || 4);
    }
  }
  return null;
};

/** The old `|| 200` fallback constant. Only this exact value is ambiguous:
 * a real fee can also be exactly 200 (800 EGP package / 4 lessons, or a
 * 200 EGP per-lesson price), so only the corroboration test below may
 * call a stored 200 invented — never the value alone. */
export const INVENTED_FALLBACK_FEE = 200;

/**
 * P2-5: is this stored per-lesson fee an invented 200? True only when ALL
 * hold: the stored amountDue is exactly the old fallback constant, nothing
 * was ever paid against it (amountPaid > 0 means real money was recorded,
 * whatever the fee was), and NO price on record exists that could have
 * produced it (groupHistory, group price, student pricing — see
 * corroboratedPerLessonFee). Anything else — a paid 200, a 200 with a
 * price on record, any non-200 amount — is left alone: if a 200 cannot be
 * proven invented, it stays billed.
 */
export const isInventedStored200Fee = (
  amountDue: number | undefined,
  amountPaid: number | undefined,
  lesson: Lesson,
  student: Student | undefined,
  lessonGroup?: Group
): boolean => {
  if (amountDue !== INVENTED_FALLBACK_FEE) return false;
  if (typeof amountPaid === 'number' && amountPaid > 0) return false;
  return corroboratedPerLessonFee(lesson, student, lessonGroup) === null;
};

/**
 * P2-6 (review round 3; Abdo 2026-12-02 "حوّل القديم لـ pending"): a
 * stored 'paid' entry with no money and no price behind it is "no price",
 * not a payment. Returns a copy of the map with such entries flipped to
 * 'pending' (plus the ids that were converted), or the SAME map object
 * when nothing changed — so callers can skip the write. A truly free
 * (exempted) lesson is never converted — pass isExempted for it. Handles
 * both stored shapes: canonical { paymentStatus, amountPaid, amountDue }
 * and the report map's { status, amount }. An entry is converted only
 * when its status is 'paid' AND its money (amountPaid ?? amount) is 0
 * AND its price (amountDue, when present) is 0 — a paid entry with money
 * moved, or with a price on record, is a real payment and stays paid.
 * Used by the saveLessonReport choke point, where the per-student fee is
 * not available — the normalized amountDue is the price signal there.
 */
export const convertPaidOnZeroEntriesToPending = (
  map: Record<string, any> | undefined | null,
  isExempted: boolean
): { map: Record<string, any> | undefined; convertedIds: string[] } => {
  if (!map || typeof map !== 'object' || isExempted) {
    return { map, convertedIds: [] };
  }
  const convertedIds: string[] = [];
  let next: Record<string, any> | undefined;
  for (const [stId, entry] of Object.entries(map)) {
    if (!entry || typeof entry !== 'object') continue;
    const status = (entry as any).paymentStatus ?? (entry as any).status;
    if (status !== 'paid') continue;
    const money = Number((entry as any).amountPaid ?? (entry as any).amount ?? 0);
    const price = Number((entry as any).amountDue ?? 0);
    if (money <= 0 && price <= 0) {
      if (!next) next = { ...map };
      const flipped: Record<string, any> = { ...(entry as any) };
      // Flip whichever status key the shape carries — never leave the two
      // keys disagreeing (readers check either one first).
      if ('paymentStatus' in flipped) flipped.paymentStatus = 'pending';
      else flipped.status = 'pending';
      if ('amountPaid' in flipped) flipped.amountPaid = 0;
      if ('amount' in flipped) flipped.amount = 0;
      next[stId] = flipped;
      convertedIds.push(stId);
    }
  }
  return { map: next ?? map, convertedIds };
};

export const resolveHistoricalLessonFeeForStudent = (
  lesson: Lesson,
  student: Student,
  lessonGroup?: Group
): { fee: number | null; reason?: string } => {
  const sp = lesson.studentPayments?.[student.id];
  if (sp && typeof sp.amountDue === 'number' && sp.amountDue > 0 && !isInventedStored200Fee(sp.amountDue, sp.amountPaid, lesson, student, lessonGroup)) {
    const paidOnSp = typeof sp.amountPaid === 'number' ? sp.amountPaid : 0;
    return { fee: Math.max(0, sp.amountDue - paidOnSp) };
  }
  const repSp = (lesson.report?.studentPayments?.[student.id] as any);
  if (repSp && typeof repSp.amountDue === 'number' && repSp.amountDue > 0) {
    const paidOnRep = typeof repSp.amountPaid === 'number' ? repSp.amountPaid : (typeof repSp.amount === 'number' && repSp.status === 'paid' ? repSp.amount : 0);
    if (!isInventedStored200Fee(repSp.amountDue, paidOnRep, lesson, student, lessonGroup)) {
      return { fee: Math.max(0, repSp.amountDue - paidOnRep) };
    }
  }

  // Check if student groupHistory recorded the historical package or per-session price for this old group
  if (lesson.groupId && Array.isArray(student.groupHistory)) {
    const hist = student.groupHistory.find((h: any) => h && h.groupId === lesson.groupId);
    if (hist) {
      if (typeof hist.amountDue === 'number' && hist.amountDue > 0 && typeof hist.bundleSize === 'number' && hist.bundleSize > 0) {
        return { fee: hist.amountDue / hist.bundleSize };
      }
      if (typeof hist.pricePerSession === 'number' && hist.pricePerSession > 0) {
        return { fee: hist.pricePerSession };
      }
    }
  }

  if (typeof lesson.amountDue === 'number' && lesson.amountDue > 0 && !isInventedStored200Fee(lesson.amountDue, 0, lesson, student, lessonGroup)) {
    return { fee: lesson.amountDue };
  }

  if (lessonGroup) {
    const isPerLesson = isGroupPerLesson(lessonGroup);
    if (isPerLesson && typeof lessonGroup.pricePerSession === 'number' && lessonGroup.pricePerSession > 0) {
      return { fee: lessonGroup.pricePerSession };
    }
    if (typeof lessonGroup.monthlyPackagePrice === 'number' && lessonGroup.monthlyPackagePrice > 0) {
      const count = Math.max(1, lessonGroup.sessionCount || lesson.totalSessionsInPackage || 4);
      return { fee: lessonGroup.monthlyPackagePrice / count };
    }
    if (typeof lessonGroup.pricePerSession === 'number' && lessonGroup.pricePerSession > 0) {
      return { fee: lessonGroup.pricePerSession };
    }
  }

  return {
    fee: null,
    reason: `سعر الحصة التاريخي أو نسبة الطالب غير معروفين للحصة (${lesson.id}) بتاريخ ${lesson.date || 'غير محدد'} في المجموعة (${lesson.groupName || lesson.groupId || 'غير معروفة'})`
  };
};

/**
 * P2-5 stored-data cleanup: returns a copy of the lesson with every
 * uncorroborated unpaid stored 200 zeroed — per-student entries in
 * studentPayments and report.studentPayments, plus the lesson's own
 * amountDue. Paid entries, corroborated 200s and non-200 amounts are
 * returned untouched. Returns the SAME lesson object when nothing was
 * cleaned (so callers can skip the write), plus the count of cleaned
 * entries. Idempotent: a cleaned lesson no longer matches the rule, so
 * running the cleanup again is a no-op.
 */
export const cleanInvented200FeesForLesson = (
  lesson: Lesson,
  students: Student[],
  groups: Group[]
): { lesson: Lesson; cleanedEntries: number } => {
  const lessonGroup = groups.find(
    (g) => g && (g.id === lesson.groupId || (g.name && lesson.groupId && g.name.trim().toLowerCase() === String(lesson.groupId).trim().toLowerCase()))
  );
  // P2-16 (review round 3): a lesson whose group is GONE (deleted and
  // purged, so it is not in the groups array at all) has no price on
  // record to corroborate against — but that proves nothing about the
  // fee: an original student has no groupHistory entry, so a REAL 200
  // (e.g. an 800/4 package) would read as "invented" and be zeroed
  // irreversibly. A missing group makes the fee AMBIGUOUS, not invented
  // — leave the whole lesson alone. A lesson with no groupId at all is a
  // private lesson: its price comes from the student, so the normal
  // corroboration still applies to it.
  const hasGroupId = Boolean(lesson.groupId && String(lesson.groupId).trim());
  if (hasGroupId && !lessonGroup) {
    return { lesson, cleanedEntries: 0 };
  }
  let cleanedEntries = 0;
  let nextStudentPayments = lesson.studentPayments;
  let nextReportPayments = lesson.report?.studentPayments as Record<string, any> | undefined;

  const cleanMap = (map: Record<string, any> | undefined | null): Record<string, any> | undefined => {
    if (!map || typeof map !== 'object') return undefined;
    let changed: Record<string, any> | undefined;
    for (const [stId, entry] of Object.entries(map)) {
      if (!entry || typeof entry !== 'object') continue;
      const st = students.find((s) => s.id === stId);
      // Two stored shapes: canonical { paymentStatus, amountPaid, amountDue }
      // and the report map's { status, amount } — in the report shape the
      // fee sits in `amount` while the entry is unpaid.
      const isPaidShape = (entry as any).paymentStatus === 'paid' || (entry as any).status === 'paid';
      const amountDue = typeof (entry as any).amountDue === 'number'
        ? (entry as any).amountDue
        : (!isPaidShape && typeof (entry as any).amount === 'number' ? (entry as any).amount : undefined);
      const amountPaid = typeof (entry as any).amountPaid === 'number'
        ? (entry as any).amountPaid
        : (isPaidShape && typeof (entry as any).amount === 'number' ? (entry as any).amount : 0);
      if (!isInventedStored200Fee(amountDue, amountPaid, lesson, st, lessonGroup)) continue;
      if (!changed) changed = { ...map };
      changed[stId] = typeof (entry as any).amountDue === 'number'
        ? { ...(entry as any), amountDue: 0 }
        : { ...(entry as any), amount: 0 };
      cleanedEntries += 1;
    }
    return changed;
  };

  const cleanedTop = cleanMap(lesson.studentPayments as any);
  if (cleanedTop) nextStudentPayments = cleanedTop as any;
  const cleanedReport = cleanMap(lesson.report?.studentPayments as any);
  if (cleanedReport) {
    nextReportPayments = cleanedReport;
  }

  let nextAmountDue = lesson.amountDue;
  if (lesson.amountDue === INVENTED_FALLBACK_FEE) {
    // The lesson's own fee: corroborate against its student (private) or
    // any student with an entry — a group price yielding 200 keeps it —
    // and against a PAID 200 entry: real money recorded against this fee
    // means the fee was real enough to collect, whatever stamped it.
    const lessonStudent = students.find((s) => s.id === lesson.studentId);
    const hasPaid200 = (map: Record<string, any> | undefined | null): boolean => {
      if (!map || typeof map !== 'object') return false;
      return Object.values(map).some((e: any) => {
        if (!e || typeof e !== 'object') return false;
        const paid = e.paymentStatus === 'paid' || e.status === 'paid';
        const paidAmount = typeof e.amountPaid === 'number' ? e.amountPaid : (typeof e.amount === 'number' ? e.amount : 0);
        return paid && paidAmount === INVENTED_FALLBACK_FEE;
      });
    };
    const corroborated =
      corroboratedPerLessonFee(lesson, lessonStudent, lessonGroup) !== null ||
      hasPaid200(lesson.studentPayments as any) ||
      hasPaid200(lesson.report?.studentPayments as any) ||
      (lesson.studentPayments
        ? Object.keys(lesson.studentPayments).some((stId) => {
            const st = students.find((s) => s.id === stId);
            return corroboratedPerLessonFee(lesson, st, lessonGroup) !== null;
          })
        : false);
    if (!corroborated) {
      nextAmountDue = 0;
      cleanedEntries += 1;
    }
  }

  if (cleanedEntries === 0) return { lesson, cleanedEntries: 0 };
  return {
    lesson: {
      ...lesson,
      amountDue: nextAmountDue,
      studentPayments: nextStudentPayments,
      report: nextReportPayments !== lesson.report?.studentPayments
        ? { ...(lesson.report as any), studentPayments: nextReportPayments }
        : lesson.report
    } as Lesson,
    cleanedEntries
  };
};

/**
 * R1-4 (2026-12-06): expand a student's paid lesson IDs to the whole
 * cycles they settle. A PAID/exempted bundle PaymentRecord (bundleSize > 1)
 * settles the ENTIRE cycle it belongs to — every same-cycle lesson of that
 * student counts as paid, even when the record only lists some of the
 * cycle's lessons. Without this, a mid-cycle save stamps a fabricated
 * 'pending' entry on the cycle's later lessons, those lessons look unpaid,
 * and the cycle looks due again (and the portal shows 'pending' for a
 * settled cycle). Per-lesson records (bundleSize <= 1, or a per-lesson
 * resolution) settle only their own lessons; excluded (cancelled/deleted)
 * lessons never settle anything; candidates must match the target lesson's
 * scope (same group / same 1-on-1 student), so a cycleIndex coincidence
 * in another group can never settle a foreign lesson.
 */
export function expandPaidLessonIdsToCycles(args: {
  student: Student;
  group?: Group | null;
  lessons: Lesson[];
  payments: PaymentRecord[];
  paidLessonIds: Set<string> | string[];
}): Set<string> {
  const out = new Set<string>(args.paidLessonIds);
  const lessons = args.lessons || [];
  const lessonsById = new Map(lessons.map((l) => [l.id, l]));
  // Memoized: resolveLessonCycleNumber re-sorts its scope list on every call.
  const resolutionById = new Map<string, LessonCycleResolution>();
  const resolve = (lesson: Lesson): LessonCycleResolution => {
    const cached = resolutionById.get(lesson.id);
    if (cached) return cached;
    const res = resolveLessonCycleNumber(lesson, lessons, {
      group: args.group ?? undefined,
      student: args.student
    });
    resolutionById.set(lesson.id, res);
    return res;
  };
  // Exemptions settle ONLY their own listed lessons: a partial
  // exemption (1–2 lessons of a 4-cycle) carrying the cycle's
  // bundleSize used to expand and erase the rest of the cycle's debt
  // (tenth review P1-1). A paid bundle still expands — it may prepay
  // cycle lessons not yet listed/created.
  // Review 2026-12-16 (13th) P2: only a record that billed the WHOLE
  // cycle expands. An existing-only half-cycle record (bundleSize 2,
  // 800 of a 1600 cycle) expanded to lessons 3–4 and exempted them.
  // Whole-cycle evidence: bundleSize reaches the cycle length, or the
  // record's gross reaches the recorded full-cycle price (a whole
  // cycle paid early with only some lessons listed yet).
  const fullCyclePrice = getStudentCyclePricing(args.student, args.group ?? undefined).amountDue;
  const bundleRecords = (args.payments || []).filter(
    (p) =>
      !p.deleted &&
      p.studentId === args.student.id &&
      p.status === 'paid' &&
      p.paymentType !== 'exemption' &&
      p.paymentType !== 'advance_payment' &&
      (p.bundleSize || 0) > 1
  );
  for (const record of bundleRecords) {
    const recordLessonIds = [...new Set([...(record.lessonIds || []), ...(record.lessonId ? [record.lessonId] : [])])];
    // Review 2026-12-16 (#3): expansion is capped at bundleSize lessons
    // per cycle. Cancelling a paid lesson reverses its share and
    // shrinks bundleSize (4 -> 3, record lists 3); the replacement
    // lesson taking the freed number must stay billable, not be waived
    // by whole-cycle expansion. A prepaid bundle listing fewer lessons
    // than bundleSize still expands up to bundleSize.
    const cap = Math.max(0, Math.floor(Number(record.bundleSize) || 0));
    const settledByCycle = new Map<number, Set<string>>();
    const anchors: { lesson: Lesson; cycleIndex: number }[] = [];
    for (const lessonId of recordLessonIds) {
      const lesson = lessonsById.get(lessonId);
      if (!lesson) continue;
      const res = resolve(lesson);
      if (res.isPerLesson || res.isExcluded || res.cycleIndex < 0) continue;
      const billedWholeCycle = (record.bundleSize || 0) >= res.totalCycleSessions
        || (fullCyclePrice > 0 && (Number(record.amountDue) || 0) >= fullCyclePrice);
      if (!billedWholeCycle) continue; // R13 P2 gate + R14 #3 cap below
      anchors.push({ lesson, cycleIndex: res.cycleIndex });
      if (!settledByCycle.has(res.cycleIndex)) settledByCycle.set(res.cycleIndex, new Set());
      settledByCycle.get(res.cycleIndex)!.add(lessonId);
    }
    for (const { lesson, cycleIndex } of anchors) {
      const settled = settledByCycle.get(cycleIndex)!;
      if (settled.size >= cap) continue;
      const candidates = lessons
        .filter(candidate => !candidate.deleted && candidate.status !== 'cancelled' && !settled.has(candidate.id)
          && doesLessonMatchScope(candidate, lesson, { group: args.group ?? undefined, student: args.student }))
        .sort(compareLessonsChronologically); // Fix165-L: 12h/non-padded times must not decide settled cap
      for (const candidate of candidates) {
        if (settled.size >= cap) break;
        const candRes = resolve(candidate);
        if (!candRes.isPerLesson && !candRes.isExcluded && candRes.cycleIndex === cycleIndex) {
          settled.add(candidate.id);
          out.add(candidate.id);
        }
      }
    }
  }
  return out;
}

/**
 * N9-F2: which due cycle the one-tap "اتدفع" settles for a student with no
 * payment record yet. Pure helper — unit-tested in
 * src/tests/ninthFFinance.test.ts. Only a cycle with a real (non-virtual)
 * lesson and a positive net amount counts: a cycle of estimated/virtual
 * lessons only is not billable, and with no billable cycle there is
 * nothing to pay for. The student's CURRENT group wins over historical
 * (due_hist_*) cycles, which are listed first; a 'due' cycle wins over a
 * 'not_yet' one.
 */
export const selectDueCycleForQuickPay = (
  cycles: DuePaymentCycle[],
  currentGroupId: string
): DuePaymentCycle | undefined => {
  const billable = (cycles || []).filter(c =>
    c && (Number(c.amountDue) || 0) > 0 &&
    (c.lessonIds || []).some(id => id && !String(id).startsWith('virtual_'))
  );
  if (billable.length === 0) return undefined;
  const currentGroup = currentGroupId
    ? billable.filter(c => c.groupId === currentGroupId)
    : [];
  const pool = currentGroup.length > 0 ? currentGroup : billable;
  return pool.find(c => c.status === 'due') || pool[0];
};

export const calculateDuePaymentCycles = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] => {
  const list: DuePaymentCycle[] = [];
  const unresolvedDebts: UnresolvedHistoricalLessonDebt[] = [];

  const activeStudents = students.filter(s => !s.deleted && s.status !== 'archived');
  const activeGroups = groups.filter(g => !g.deleted && g.status !== 'archived');
  const activeLessons = lessons.filter(l => !l.deleted);
  const activePayments = payments.filter(p => !p.deleted);

  // Map studentId -> Set of paid or exempted lesson IDs for fast lookup
  const studentPaidLessons = new Map<string, Set<string>>();
  // N2 (third-pass 2026-12-07): lessons whose ONLY "paid" evidence is a
  // lesson-level entry must never count as record-paid. A partial record
  // used to stamp its lessons 'paid' at the lesson level, so the
  // standalone-records loop dropped the still-open record as "covered".
  // This set holds only ids covered by a 'paid'/'exempted' payment RECORD.
  const studentPaidByRecordLessons = new Map<string, Set<string>>();
  // Map studentId -> Set of lesson IDs already attached to an existing open/partial PaymentRecord
  const studentBilledPendingLessons = new Map<string, Set<string>>();
  // D16 #3: lessons settled by advance credit (bucket consumption in
  // the per-student loop) and future-cycle remainder cash not yet
  // applied to a chunk, carried into the unpaid-record / standalone
  // paths below. Without this, a pending full-cycle record listing
  // the advance-covered lessons re-billed the whole cycle (advance
  // 600 taken, cycle completes, full price due again).
  const advanceCoveredByStudent = new Map<string, Set<string>>();
  const futureCreditRemainingByStudent = new Map<string, { amount: number; groupId: string }>();

  activePayments.forEach(p => {
    const ids: string[] = [];
    if (p.lessonIds && p.lessonIds.length > 0) {
      ids.push(...p.lessonIds);
    }
    if (p.lessonId && !ids.includes(p.lessonId)) {
      ids.push(p.lessonId);
    }

    // Only fall back to lessonDates when the payment record has no explicit lessonIds
    if (ids.length === 0 && p.lessonDates && Array.isArray(p.lessonDates)) {
      p.lessonDates.forEach(dStr => {
        if (!dStr || typeof dStr !== 'string') return;
        const match = dStr.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
        if (match) {
          const dateNormalized = normalizeDateToISO(match[1]);
          const matchedLessons = activeLessons.filter(l => 
            l.date === dateNormalized && 
            ((p.studentId && (l.studentId === p.studentId || l.studentName === p.studentName)) || (p.groupId && l.groupId === p.groupId))
          );
          matchedLessons.forEach(ml => {
            if (!ids.includes(ml.id)) ids.push(ml.id);
          });
        }
      });
    }

    if ((p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption')) {
      if (ids.length > 0) {
        const stId = p.studentId;
        if (stId) {
          if (!studentPaidLessons.has(stId)) {
            studentPaidLessons.set(stId, new Set<string>());
          }
          ids.forEach(id => studentPaidLessons.get(stId)!.add(id));
          if (!studentPaidByRecordLessons.has(stId)) {
            studentPaidByRecordLessons.set(stId, new Set<string>());
          }
          ids.forEach(id => studentPaidByRecordLessons.get(stId)!.add(id));
        }
      }
    } else if (p.studentId && ids.length > 0) {
      if (!studentBilledPendingLessons.has(p.studentId)) {
        studentBilledPendingLessons.set(p.studentId, new Set<string>());
      }
      ids.filter(id => id && !id.startsWith('virtual_')).forEach(id => {
        studentBilledPendingLessons.get(p.studentId)!.add(id);
      });
    }
  });

  // Paid-on-0 (2026-12-20): a groupless 1-on-1 lesson stamped 'paid'
  // (top-level, report, or per-student entry) with NO money behind it —
  // amountPaid 0/absent everywhere — settles nothing: 0 is never paid.
  // Money evidence is a positive top/report amountPaid or a paid entry
  // carrying a positive amount. An explicit pending/unpaid entry wins
  // over any stale paid stamp. Group lessons keep their existing rule
  // (report-card paid / offline cash may carry no per-lesson amount).
  const paidEntryAmount = (e: any): number =>
    Math.max(0, Number(e?.amountPaid ?? e?.amount ?? 0) || 0);
  const entryStatusOf = (e: any): string | undefined => e?.paymentStatus || e?.status;
  const explicitEntryFor = (l: Lesson, sid: string): any =>
    (l.studentPayments as any)?.[sid] ?? (l.report?.studentPayments as any)?.[sid];
  const isGrouplessPaidOnZero = (l: Lesson, sid: string): boolean => {
    if (l.groupId || !sid) return false;
    const entries = [(l.studentPayments as any)?.[sid], (l.report?.studentPayments as any)?.[sid]];
    if (entryStatusOf(explicitEntryFor(l, sid)) === 'exempted') return false;
    const paidClaim = l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid'
      || entries.some(e => entryStatusOf(e) === 'paid');
    if (!paidClaim) return false;
    const hasMoney = (Number(l.amountPaid) || 0) > 0
      || (Number(l.report?.amountPaid) || 0) > 0
      || entries.some(e => entryStatusOf(e) === 'paid' && paidEntryAmount(e) > 0);
    return !hasMoney;
  };
  const grouplessPaidBlocked = (l: Lesson, sid: string): boolean => {
    if (l.groupId || !sid) return false;
    const explicitStatus = entryStatusOf(explicitEntryFor(l, sid));
    // Explicit pending/unpaid entry wins over a stale paid stamp/entry.
    if (explicitStatus && explicitStatus !== 'paid' && explicitStatus !== 'exempted') return true;
    return isGrouplessPaidOnZero(l, sid);
  };

  // Also collect all lessons that are directly marked as paid or studentPayments paid
  activeLessons.forEach(l => {
    const addPaidLesson = (stId: string) => {
      if (!studentPaidLessons.has(stId)) studentPaidLessons.set(stId, new Set<string>());
      studentPaidLessons.get(stId)!.add(l.id);
    };
    // 1-on-1 private lesson with explicit studentId (strictly when NOT a group lesson)
    if (!l.groupId && (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid') && l.studentId
      && !grouplessPaidBlocked(l, l.studentId)) {
      addPaidLesson(l.studentId);
    }
    // Individual student payments on the lesson
    if (l.studentPayments && typeof l.studentPayments === 'object') {
      Object.entries(l.studentPayments).forEach(([stId, sp]: [string, any]) => {
        if ((sp?.paymentStatus === 'paid' || sp?.status === 'paid') && !grouplessPaidBlocked(l, stId)) {
          addPaidLesson(stId);
        }
      });
    }
    // Individual student payments in the lesson report
    if (l.report?.studentPayments && typeof l.report.studentPayments === 'object') {
      Object.entries(l.report.studentPayments).forEach(([stId, sp]: [string, any]) => {
        if ((sp?.paymentStatus === 'paid' || sp?.status === 'paid') && !grouplessPaidBlocked(l, stId)) {
          addPaidLesson(stId);
        }
      });
    }
  });

  // H8 (2026-12-06): a record with no usable amountDue is 0 — never
  // re-price it to the current group/cycle price. Missing prices are 0
  // (durable rule); the old fallback made a "fee not set" pending record
  // appear due for the full bundle price in Finance, the due banner and
  // the dispatch queue.
  const getNetPaymentRecordBalance = (p: PaymentRecord): number => {
    const gross = typeof p.amountDue === 'number' && p.amountDue > 0 ? p.amountDue : 0;
    const paid = Number(p.amountPaid || 0);
    const discount = Number(p.discountAmount || 0);
    return Math.max(0, Math.round((gross - paid - discount) * 100) / 100);
  };

  // Report-card paid / offline auto-paid (2026-12-09): an open record whose
  // lessons are ALL effectively paid for its student is settled, even when
  // the record itself was never flipped to 'paid' (the report save created
  // it pending while the card showed Bezahlt). N2 guard preserved: a
  // partial record whose lessons merely carry paid stamps still surfaces
  // unless the paid evidence (or the offline rule) covers the net balance.
  const isOpenRecordSettledByLessons = (p: PaymentRecord): boolean => {
    if (!p.studentId) return false;
    const ids = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
      .filter(id => id && !id.startsWith('virtual_'));
    if (ids.length === 0) return false;
    const net = getNetPaymentRecordBalance(p);
    if (net <= 0) return true;
    let paidEvidence = 0;
    for (const id of ids) {
      const l = activeLessons.find(x => x.id === id);
      if (!l || l.status !== 'completed') return false;
      const att = l.report?.studentAttendance?.[p.studentId] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') return false;
      const grpForLesson = groups.find(g => g.id === (l.groupId || p.groupId));
      // Paid-on-0: a groupless paid stamp with no money (even offline)
      // never settles the record — 0 is never paid.
      if (isGrouplessPaidOnZero(l, p.studentId)) return false;
      if (!isLessonEffectivelyPaidForStudent(l, p.studentId, {
        group: grpForLesson,
        hasPrice: Number(p.amountDue) > 0 || Number(l.amountDue) > 0,
      })) return false;
      if (isEffectivelyOfflineLesson(l, grpForLesson)) {
        // Cash collected on the spot settles this lesson's share of the
        // record: its slice of the gross, or the whole net for 1 lesson.
        paidEvidence += ids.length === 1 ? net : (Number(p.amountDue) || 0) / Math.max(1, p.bundleSize || ids.length);
      } else {
        const entry: any = l.studentPayments?.[p.studentId] || l.report?.studentPayments?.[p.studentId];
        const entryAmount = Number(entry?.amountPaid ?? entry?.amount ?? 0) || 0;
        paidEvidence += entryAmount > 0
          ? entryAmount
          : (ids.length === 1 ? Number(l.amountPaid ?? l.report?.amountPaid ?? 0) || 0 : 0);
      }
    }
    return paidEvidence + 0.005 >= net;
  };

  // P2-18 (review 2026-12-15): a pending record partially overlapping
  // lessons already counted (a derived cycle, a paid/exempted record,
  // or an earlier standalone record for the SAME student) contributes
  // only the share of its net for the lessons not already counted —
  // the old all-or-nothing drop double-counted the overlapping share.
  // Same lesson ID under a different student is not overlap (covered
  // sets are per-student). No real lesson IDs = no overlap evidence,
  // count in full. Emitted lessonIds are the fresh ones only, so
  // downstream aggregations never prorate the same share twice.
  // Review 2026-12-16 (13th) P7: a record whose every real lesson is
  // cancelled (or deleted) bills nothing — a cancelled lesson frees
  // its number and is never payable. Unknown ids (pruned history) do
  // not count as cancelled evidence.
  const allRecordLessonsCancelled = (rawIds: string[]): boolean => {
    const uniqueIds = [...new Set((rawIds || []).filter(id => id && !id.startsWith('virtual_')))];
    if (uniqueIds.length === 0) return false;
    return uniqueIds.every(id => {
      const l = activeLessons.find(x => x.id === id)
        || lessons.find(x => x.id === id);
      return Boolean(l && (l.deleted || l.status === 'cancelled'));
    });
  };

  const freshLessonShare = (
    net: number,
    rawIds: string[],
    covered: Set<string> | undefined
  ): { amount: number; freshIds: string[]; uniqueIds: string[] } => {
    const uniqueIds = [...new Set((rawIds || []).filter(id => id && !id.startsWith('virtual_')))];
    if (uniqueIds.length === 0) return { amount: net, freshIds: [], uniqueIds };
    const freshIds = covered ? uniqueIds.filter(id => !covered.has(id)) : uniqueIds;
    return {
      amount: Math.round((net * freshIds.length / uniqueIds.length) * 100) / 100,
      freshIds,
      uniqueIds
    };
  };

  // Memoized chronological cycle resolutions (the resolver re-sorts
  // its scope on every call) for deriving missing session numbers.
  const cycleResolutionCache = new Map<string, LessonCycleResolution>();

  activeStudents.forEach(st => {
    const grp = activeGroups.find(g => g.id === st.groupId || (st.groupId && g.name && g.name.trim().toLowerCase() === st.groupId.trim().toLowerCase()) || (g.name && st.groupId && st.groupId.trim().toLowerCase().includes(g.name.trim().toLowerCase())))
      || groups.find(g => g.id === st.groupId || (st.groupId && g.name && g.name.trim().toLowerCase() === st.groupId.trim().toLowerCase()));
    const { cycleLength, amountDue } = getStudentCyclePricing(st, grp);
    // R1-4: a paid bundle record settles its WHOLE cycle — expand the paid
    // set before the unpaid filter below reads it, or a settled cycle's
    // later lessons look unpaid and the cycle looks due again.
    const paidIds = expandPaidLessonIdsToCycles({
      student: st,
      group: grp,
      lessons: activeLessons,
      payments: activePayments,
      paidLessonIds: studentPaidLessons.get(st.id) || new Set<string>()
    });

    // Review 15 #1: a future-dated lesson already marked completed has
    // not happened yet — it must not complete a cycle or bill anyone
    // today (portal charged it; Finance due list did too).
    const todayIsoForBilling = formatLocalDate();
    const isFutureDatedLesson = (l: Lesson): boolean => {
      const iso = normalizeDateToISO(l.date || '');
      return Boolean(iso) && iso > todayIsoForBilling;
    };

    // FIX165 (team29 P1): settled completed lessons (paid / exempted /
    // effectively paid / advance-covered) keep their SLOT in the cycle
    // chunking below. Dropping them made a paid existing-only half
    // vanish, the virtual fill padded the chunk back to full size,
    // and the completed cycle re-billed the FULL price for the
    // unsettled half (and misaligned every later chunk).
    const settledCompletedLessons: Lesson[] = [];
    // Collect all completed attended lessons for this student in their CURRENT group (or 1-on-1) that have NOT been paid or exempted
    const rawCompletedLessons = activeLessons.filter(l => {
      if (l.status !== 'completed') return false;
      if (isFutureDatedLesson(l)) return false;
      const matchesGroup = grp ? l.groupId === grp.id : (Boolean(st.groupId) && l.groupId === st.groupId);
      const matchesStudent = !l.groupId && (l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name));
      const matchesStudentInCurrentGroup = matchesGroup || matchesStudent || (Boolean(l.studentId && l.studentId === st.id) && (!l.groupId || l.groupId === (grp?.id || st.groupId)));
      if (!matchesStudentInCurrentGroup) return false;

      // X-P1-5: a group lesson completed before the student joined the group
      // is not theirs — never billed, never counted as attended. (Old-group
      // lessons are bounded the same way via doesLessonIncludeMovedStudent.)
      if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id || st.groupId)) return false;

      // Slice C (2026-12-25): a biweekly student in a weekly group
      // attends alternate weeks only — off-week group lessons are not
      // theirs and must not fill/bill their cycle. Explicit recorded
      // attendance keeps the lesson (teacher recorded they came);
      // the named student of a private lesson is always in it.
      if (!isLessonInStudentCycleWeek(st, l)) return false;

      const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') return false;

      if (l.paymentStatus === 'exempted') {
        // Settled slot only when the effective rule agrees (an
        // explicit pending entry beats a stale top-level exempted).
        if (isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) {
          settledCompletedLessons.push(l);
        }
        return false;
      }
      if (paidIds.has(l.id)) { settledCompletedLessons.push(l); return false; }

      // Offline auto-paid + report-card paid (2026-12-09): the effective
      // per-student rule decides, not only explicit paid entries — an
      // offline lesson with no entry, or a group lesson whose report was
      // saved paid at top level, is settled and never due. An explicit
      // pending entry (Abdo marked unpaid) still counts as due.
      // Paid-on-0 exception: a groupless paid stamp with no money
      // behind it stays billable (0 is never paid).
      if (!isGrouplessPaidOnZero(l, st.id)
        && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) {
        settledCompletedLessons.push(l);
        return false;
      }

      return true;
    });

    // P19: Collect completed attended unpaid lessons from OLD groups after a student move!
    const currentGroupId = grp?.id || st.groupId || '';
    const billedPendingSet = studentBilledPendingLessons.get(st.id) || new Set<string>();
    const rawOldGroupCompletedLessons = activeLessons.filter(l => {
      if (l.status !== 'completed') return false;
      if (isFutureDatedLesson(l)) return false; // #1: not happened yet
      if (l.paymentStatus === 'exempted') return false;
      if (!l.groupId || l.groupId === currentGroupId) return false;
      if (paidIds.has(l.id) || billedPendingSet.has(l.id)) return false;

      if (!doesLessonIncludeMovedStudent(l, st)) return false;

      const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
      if (att === 'absent') return false;

      const oldGrpForLesson = groups.find(g => g.id === l.groupId);
      if (isLessonEffectivelyPaidForStudent(l, st.id, {
        group: oldGrpForLesson,
        hasPrice: Number(l.amountDue) > 0 || getStudentCyclePricing(st, oldGrpForLesson).amountDue > 0,
      })) return false;

      return true;
    });

    // Group old-group lessons by their historical groupId so each old group is priced strictly by its historical recorded price
    if (rawOldGroupCompletedLessons.length > 0) {
      const oldLessonsByGroup = new Map<string, Lesson[]>();
      const seenOldIds = new Set<string>();
      rawOldGroupCompletedLessons
        .slice()
        .sort(compareLessonsChronologically)
        .forEach(l => {
          if (!l.id || seenOldIds.has(l.id)) return;
          seenOldIds.add(l.id);
          const gKey = l.groupId;
          if (!oldLessonsByGroup.has(gKey)) oldLessonsByGroup.set(gKey, []);
          oldLessonsByGroup.get(gKey)!.push(l);
        });

      oldLessonsByGroup.forEach((oldLessons, oldGrpId) => {
        const oldGrp = groups.find(g => g.id === oldGrpId || (g.name && lGroupMatches(g.name, oldGrpId)));
        let totalHistoricalDue = 0;
        let hasUnresolvedFee = false;
        const unresolvedReasons: string[] = [];

        oldLessons.forEach(ol => {
          const resolved = resolveHistoricalLessonFeeForStudent(ol, st, oldGrp);
          if (resolved.fee === null) {
            hasUnresolvedFee = true;
            const reason = resolved.reason || `سعر الحصة التاريخي غير معروف للحصة ${ol.id}`;
            unresolvedReasons.push(reason);
            unresolvedDebts.push({
              lessonId: ol.id,
              lessonDate: ol.date,
              studentId: st.id,
              studentName: st.name,
              groupId: oldGrpId,
              groupName: oldGrp?.name || ol.groupName || oldGrpId,
              reason
            });
          } else {
            totalHistoricalDue += resolved.fee;
          }
        });

        const oldCycleLen = oldLessons.length;
        const lessonDates = oldLessons.map((ol, idx) => `${formatDateDisplay(ol.date)} (Session ${ol.sessionNumber ? getLessonCycleDisplay(ol, { group: oldGrp }).sessionNumber : (idx + 1)}/${ol.totalSessionsInPackage || oldGrp?.sessionCount || oldCycleLen})`);
        const lessonIds = oldLessons.map(ol => ol.id);

        list.push({
          id: `due_hist_${st.id}_${oldGrpId}_${oldLessons[0].id}`,
          studentId: st.id,
          studentName: st.name,
          groupId: oldGrpId,
          groupName: oldGrp?.name || oldLessons[0].groupName || 'Gruppe',
          cycleLength: oldCycleLen,
          amountDue: Math.round(totalHistoricalDue * 100) / 100,
          originalAmountDue: Math.round(totalHistoricalDue * 100) / 100,
          lessonDates,
          lessonIds,
          completedLessonDates: [...lessonDates],
          status: 'due',
          parentPhone: resolveStudentWhatsAppContact(st).contact || '',
          needsPricingReview: hasUnresolvedFee,
          pricingReviewReason: hasUnresolvedFee ? unresolvedReasons.join(' | ') : undefined
        });
      });
    }

    // P9: Key completed lessons strictly by lesson ID so two lessons on the same day with the same sessionNumber are both counted
    const stCompletedLessons: Lesson[] = [];
    const seenLessonIds = new Set<string>();
    rawCompletedLessons.forEach(l => {
      if (!l.id) return;
      if (!seenLessonIds.has(l.id)) {
        seenLessonIds.add(l.id);
        stCompletedLessons.push(l);
      }
    });

    // P10: Order completed lessons chronologically using date, normalized time, and ID tiebreakers
    stCompletedLessons.sort(compareLessonsChronologically);

    // Handle advance prepaid lessons (strictly advance credit records, NEVER settled debt records).
    // Tenth review P2: credit is per-record, never pooled — each advance
    // covers only lessons on/after ITS purchase date and in ITS group
    // (a solo lesson may consume group credit; another named group may
    // not). Pooling by the earliest purchase let a later advance waive
    // lessons completed before it was bought, and an old-group advance
    // waive current-group lessons.
    const advancePayments = activePayments.filter(p =>
      p.studentId === st.id && isAdvanceCreditPaymentRecord(p)
    );
    interface AdvanceBucket { capacity: number; startIso: string; created: string; groupId: string }
    const advanceBuckets: AdvanceBucket[] = advancePayments
      .map(p => ({
        // Review 2026-12-16 P6 (heal): an advance taken while no price
        // was recorded was minted bundleSize:0 and discounted nothing
        // forever. Once a price exists, its cash buys whole lessons at
        // that price — derive the capacity instead of stranding it.
        capacity: Math.max(0, advanceCreditCapacity(p, { amountDue, cycleLength })
          - (p.lessonIds || []).filter(id => id && !id.startsWith('virtual_')).length),
        startIso: normalizeDateToISO(p.paidDate || p.createdAt || '') || '9999-99-99',
        created: p.createdAt || p.paidDate || '',
        groupId: p.groupId || ''
      }))
      .filter(b => b.capacity > 0)
      .sort((a, b) => a.startIso.localeCompare(b.startIso) || a.created.localeCompare(b.created));
    const bucketCovers = (b: AdvanceBucket, lesson: Lesson, coveringCreated?: string): boolean => {
      if (b.capacity <= 0) return false;
      const lessonIso = normalizeDateToISO(lesson.date || '') || '';
      if (!lessonIso || lessonIso < b.startIso) return false;
      if (b.groupId && lesson.groupId && b.groupId !== lesson.groupId) return false;
      if (coveringCreated !== undefined && b.created && coveringCreated < b.created) return false;
      return true;
    };

    // N11 (third-pass 2026-12-07): credit already consumed by legacy
    // waived-then-paid lessons — lessons paid through another record after
    // the advance was bought, never linked onto the advance record. A
    // lesson does NOT consume credit when the record that paid it was
    // created before the advance (billed before the credit existed), or
    // when it was exempted.
    {
      const paidByRecord = studentPaidLessons.get(st.id) || new Set<string>();
      const advanceLinkedIds = new Set<string>();
      advancePayments.forEach(p => (p.lessonIds || []).forEach(id => { if (id && !id.startsWith('virtual_')) advanceLinkedIds.add(id); }));
      const legacyLessons = [...paidByRecord]
        .filter(id => !advanceLinkedIds.has(id))
        .map(id => activeLessons.find(l => l.id === id))
        .filter((l): l is Lesson => !!l && l.status === 'completed' && l.paymentStatus !== 'exempted')
        .sort(compareLessonsChronologically);
      for (const lesson of legacyLessons) {
        const covering = activePayments.find(p =>
          p && !p.deleted && p.studentId === st.id && p.status === 'paid' &&
          p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' &&
          ((p.lessonIds || []).includes(lesson.id) || p.lessonId === lesson.id)
        );
        if (!covering) {
          const exemptCover = activePayments.find(p =>
            p && !p.deleted && p.studentId === st.id &&
            (p.status === 'exempted' || p.paymentType === 'exemption') &&
            ((p.lessonIds || []).includes(lesson.id) || p.lessonId === lesson.id)
          );
          if (exemptCover) continue;
          const entry: any = lesson.studentPayments?.[st.id] || lesson.report?.studentPayments?.[st.id];
          if (entry?.paymentStatus === 'exempted' || entry?.status === 'exempted') continue;
        }
        const bucket = advanceBuckets.find(b => bucketCovers(b, lesson, covering ? (covering.createdAt || covering.paidDate || '') : undefined));
        if (bucket) bucket.capacity--;
      }
    }

    const billableCompletedLessons: Lesson[] = [];
    const advanceCoveredIds = new Set<string>();
    for (const l of stCompletedLessons) {
      const bucket = advanceBuckets.find(b => bucketCovers(b, l));
      // FIX165: advance-covered lessons are settled slots too.
      // D16 #3: remember WHICH settled slots the advance paid for —
      // a linked pending record listing them must deduct their share
      // (its amountPaid does not include the separate advance cash).
      if (bucket) { bucket.capacity--; settledCompletedLessons.push(l); advanceCoveredIds.add(l.id); continue; }
      billableCompletedLessons.push(l);
    }
    advanceCoveredByStudent.set(st.id, advanceCoveredIds);
    const unlinkedAdvanceLessons = advanceBuckets.reduce((sum, b) => sum + b.capacity, 0);

    // Determine if we need to apply starting session number offset
    // Offset is applied ONLY for the first cycle if startingSessionNumber > 1, cycleLength > 1, and student has no paid payments
    // Tenth review P1-5: only a paid BILLING record for THIS group
    // ends first-cycle prorating — an advance, a private-lesson or an
    // old-group payment must not zero the virtual offset and bill the
    // full package for a mid-package start.
    const prorateGroupId = grp?.id || st.groupId || '';
    const hasPaidPayments = activePayments.some(p =>
      p.studentId === st.id && p.status === 'paid' &&
      p.paymentType !== 'advance_payment' && p.paymentType !== 'exemption' &&
      (Number(p.amountPaid) || 0) > 0 &&
      (prorateGroupId ? p.groupId === prorateGroupId : !p.groupId)
    );
    const startSess = grp?.startingSessionNumber || 1;
    // D16 #4: joining the group mid-cycle prorates the first cycle
    // the same way (charged only from joining). Both offsets describe
    // the same missing early sessions, so take the larger, never sum.
    const joinOffset = !hasPaidPayments && cycleLength > 1
      ? getMidCycleJoinVirtualOffset(st, prorateGroupId, activeLessons, cycleLength).offset
      : 0;
    const virtualOffset = !hasPaidPayments && cycleLength > 1
      ? Math.max(
        startSess > 1 ? Math.min(startSess - 1, cycleLength - 1) : 0,
        joinOffset
      )
      : 0;

    interface ProcessedLesson {
      id: string;
      dateLabel: string;
      isVirtual: boolean;
      /** FIX165: a real settled lesson holding its cycle slot —
       * never billed, never listed in the due notice. */
      isSettled?: boolean;
      /** Normalized session number inside its cycle (1..cycleLength):
       * the explicit stored number, or one derived below for legacy
       * lessons that lack it. Used to segment history at real cycle
       * boundaries: settled lessons from a finished package must not
       * fill the current package's chunk and bill it mid-cycle
       * (Omar 2026-12-19). */
      sessionNum?: number;
    }

    const processedLessons: ProcessedLesson[] = [];
    const latestLessonDate = billableCompletedLessons[billableCompletedLessons.length - 1]?.date || formatLocalDate();
    const earliestBillableDate = billableCompletedLessons[0]?.date || latestLessonDate;
    const maxCompletedSessionNum = Math.max(0, ...billableCompletedLessons.map(l => l.sessionNumber || 0));
    const anchorSessionNum = maxCompletedSessionNum > 0 ? maxCompletedSessionNum : cycleLength;

    // Review 2026-12-14 (#2): a virtual slot may borrow a real lesson's
    // DATE only — never its id, and never as a billable "actual" lesson.
    // The old match had no status/date/cycle bound: a scheduled,
    // cancelled or absent lesson, or next cycle's session with the same
    // number, lent its id to this cycle, counted as actual (killing the
    // first-cycle prorate), and duplicated the real lesson in the chunk.
    // A date donor must be a completed, attended, non-exempt lesson in
    // this student's scope, not pre-join, not already billable/paid in
    // this computation, and dated inside this cycle's window
    // (on/before the latest billable lesson; first-cycle virtual slots
    // strictly before the first real lesson).
    const billableLessonIds = new Set(billableCompletedLessons.map(l => l.id));
    const findVirtualSlotDate = (sessionNum: number, beforeIso: string | null): string | null => {
      const latestIso = normalizeDateToISO(latestLessonDate) || '';
      const matched = (activeLessons || []).find(l => {
        if (!l || l.deleted || l.status !== 'completed') return false;
        if (l.sessionNumber !== sessionNum) return false;
        const inScope = grp?.id || st.groupId
          ? l.groupId === (grp?.id || st.groupId)
          : (!l.groupId && l.studentId === st.id);
        if (!inScope) return false;
        if (billableLessonIds.has(l.id) || paidIds.has(l.id)) return false;
        if (l.paymentStatus === 'exempted') return false;
        const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
        if (att === 'absent') return false;
        // X-P1-5: a pre-join lesson must not lend its date to this cycle
        if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id || st.groupId)) return false;
        const lessonIso = normalizeDateToISO(l.date || '') || '';
        if (!lessonIso || (latestIso && lessonIso > latestIso)) return false;
        if (beforeIso && lessonIso >= beforeIso) return false;
        return true;
      });
      return matched?.date || null;
    };

    // Add virtual lessons with estimated past dates
    for (let i = 1; i <= virtualOffset; i++) {
      const donorDate = findVirtualSlotDate(i, normalizeDateToISO(earliestBillableDate) || null);
      const pastDate = donorDate || calculateEstimatedPastDate(latestLessonDate, i, anchorSessionNum, grp?.scheduleDays, st.scheduleRecurrence || grp?.scheduleRecurrence);
      const dLabel = `${formatDateDisplay(pastDate)} (Session ${i}/${cycleLength})`;
      processedLessons.push({
        id: `virtual_${st.id}_sess_${i}`,
        dateLabel: dLabel,
        isVirtual: true,
        sessionNum: cycleLength > 0 ? ((i - 1) % cycleLength) + 1 : i
      });
    }

    // Add actual completed lessons, billable and settled interleaved
    // chronologically so chunks align on cycle boundaries (FIX165).
    // Per-lesson pricing needs no slots — settled lessons stay out.
    const settledIdsForSlots = new Set<string>();
    const slotLessons = cycleLength > 1
      ? [
          ...billableCompletedLessons.map(l => ({ l, settled: false })),
          ...settledCompletedLessons
            .filter(l => l.id && !settledIdsForSlots.has(l.id) && settledIdsForSlots.add(l.id))
            .map(l => ({ l, settled: true })),
        ].sort((a, b) => compareLessonsChronologically(a.l, b.l))
      : billableCompletedLessons.map(l => ({ l, settled: false }));
    slotLessons.forEach(({ l, settled }) => {
      processedLessons.push({
        id: l.id,
        dateLabel: `${formatDateDisplay(l.date)} (Session ${getLessonCycleDisplay(l, { group: grp, student: st }).sessionNumber}/${cycleLength})`,
        isVirtual: settled,
        isSettled: settled,
        sessionNum: l.sessionNumber && l.sessionNumber >= 1 && cycleLength > 0
          ? ((l.sessionNumber - 1) % cycleLength) + 1
          : undefined
      });
    });

    // Derive missing session numbers before segmentation (2026-12-20):
    // legacy lessons without a stored sessionNumber made the Omar
    // straddle return — settled lessons from the finished package
    // filled the current package's chunk (no explicit reset to 1 to
    // split on) and billed it mid-cycle under on_completion, whenever
    // EITHER side was unnumbered. Derivation, in evidence order:
    //  1. Propagate from the nearest EXPLICIT number by chronological
    //     sequence distance (resolveLessonCycleNumber's sequenceIndex
    //     over the full lesson list, as the portal resolves it — the
    //     gap counts absent/scheduled scope lessons between the two,
    //     so an absent session 1 does not shift the rest).
    //  2. With no explicit anchor at all, the resolver's own number
    //     (sequence + starting offset when its cycle length differs
    //     from the pricing bundle — bundleSize != sessionCount stays
    //     the known pricing partial, segmentation follows the bundle).
    // An existing-only half-paid cycle (settled 1-2, unpaid 3-4) keeps
    // its numbers and still bills; only a real reset splits.
    if (cycleLength > 1 && processedLessons.some(pl => pl.sessionNum === undefined)) {
      const lessonById = new Map(slotLessons.map(({ l }) => [l.id, l]));
      const resolutionOf = (pl: ProcessedLesson): LessonCycleResolution | undefined => {
        const l = lessonById.get(pl.id);
        if (!l) return undefined;
        const key = `${st.id}|${grp?.id || ''}|${l.id}`;
        let res = cycleResolutionCache.get(key);
        if (!res) {
          res = resolveLessonCycleNumber(l, activeLessons, { group: grp, student: st });
          cycleResolutionCache.set(key, res);
        }
        return res;
      };
      const resolutions = processedLessons.map(pl => resolutionOf(pl));
      // Virtual slots have no resolver sequence — place them directly
      // before the first real lesson so anchor distances share one scale.
      const firstResolvedIdx = resolutions.findIndex(r => r !== undefined);
      const seqOf = (idx: number): number => resolutions[idx]?.sequenceIndex
        ?? (firstResolvedIdx >= 0
          ? resolutions[firstResolvedIdx]!.sequenceIndex - (firstResolvedIdx - idx)
          : idx);
      const anchorIdxs = processedLessons
        .map((pl, idx) => (pl.sessionNum !== undefined ? idx : -1))
        .filter(idx => idx >= 0);
      const wrap = (n: number): number => ((n % cycleLength) + cycleLength) % cycleLength + 1;
      processedLessons.forEach((pl, idx) => {
        if (pl.sessionNum !== undefined) return;
        let derived: number;
        if (anchorIdxs.length > 0) {
          const anchorIdx = anchorIdxs.reduce((best, cand) =>
            Math.abs(seqOf(idx) - seqOf(cand)) < Math.abs(seqOf(idx) - seqOf(best)) ? cand : best);
          derived = wrap(processedLessons[anchorIdx].sessionNum! - 1 + (seqOf(idx) - seqOf(anchorIdx)));
        } else if (resolutions[idx]) {
          const res = resolutions[idx]!;
          derived = res.totalCycleSessions === cycleLength
            ? wrap(res.sessionNumber - 1)
            : wrap(startSess - 1 + res.sequenceIndex);
        } else {
          derived = wrap(virtualOffset + idx);
        }
        pl.sessionNum = derived;
        pl.dateLabel = pl.dateLabel.replace(/Session \d+\//, `Session ${derived}/`);
      });
    }

    // A billable lesson whose DERIVED number ends the cycle counts for
    // the virtual-fill below exactly like an explicit one.
    const derivedBillableMaxSessionNum = Math.max(0, ...processedLessons
      .filter(pl => !pl.isVirtual && !pl.isSettled)
      .map(pl => pl.sessionNum || 0));
    const effectiveMaxCompletedSessionNum = Math.max(maxCompletedSessionNum, derivedBillableMaxSessionNum);

    // Check if any billable completed lesson has reached the cycle limit or cycle boundary (e.g. session 8 of 8)
    const reachedCycleBySessionNum = effectiveMaxCompletedSessionNum > 0 && cycleLength > 1 && (effectiveMaxCompletedSessionNum >= cycleLength || effectiveMaxCompletedSessionNum % cycleLength === 0);

    // If reachedCycleBySessionNum is true but processedLessons.length < cycleLength (e.g. teacher completed session 8 directly)
    if (reachedCycleBySessionNum && processedLessons.length < cycleLength) {
      const existingSessionNums = new Set<number>();
      processedLessons.forEach(pl => {
        const match = pl.dateLabel.match(/Session (\d+)\//);
        if (match) existingSessionNums.add(parseInt(match[1], 10));
      });
      const cycleStart = Math.floor((effectiveMaxCompletedSessionNum - 1) / cycleLength) * cycleLength + 1;
      const cycleEnd = cycleStart + cycleLength - 1;
      for (let s = cycleStart; s <= cycleEnd; s++) {
        if (!existingSessionNums.has(s)) {
          // #2: same bounded date-only donor rule as the virtual slots
          // above — a future/cancelled/absent/next-cycle lesson with
          // this session number must not enter this cycle as actual.
          const donorDate = findVirtualSlotDate(s, null);
          const pastDate = donorDate || calculateEstimatedPastDate(latestLessonDate, s, anchorSessionNum, grp?.scheduleDays, st.scheduleRecurrence || grp?.scheduleRecurrence);
          const dLabel = `${formatDateDisplay(pastDate)} (Session ${s}/${cycleLength})`;
          processedLessons.push({
            id: `virtual_${st.id}_sess_${s}`,
            dateLabel: dLabel,
            isVirtual: true,
            sessionNum: ((s - 1) % cycleLength) + 1
          });
        }
      }
      processedLessons.sort((a, b) => {
        const na = parseInt(a.dateLabel.match(/Session (\d+)\//)?.[1] || '0', 10);
        const nb = parseInt(b.dateLabel.match(/Session (\d+)\//)?.[1] || '0', 10);
        return na - nb;
      });
    }

    // Collect ALL open/unpaid/partial payment records for this student in their current group (excluding exempted or paid or fully covered)
    const openUnpaidRecsForStudent = activePayments.filter(p => {
      if (p.studentId !== st.id) return false;
      if (p.groupId && currentGroupId && p.groupId !== currentGroupId) return false;
      if (p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption' || p.paymentType === 'advance_payment') {
        return false;
      }
      const uLessonIds = [
        ...(p.lessonIds || []),
        ...(p.lessonId ? [p.lessonId] : [])
      ].filter(id => id && !id.startsWith('virtual_'));
      if (uLessonIds.length > 0 && uLessonIds.every(id => paidIds.has(id))) {
        return false;
      }
      return true;
    });
    const matchedOpenRecIds = new Set<string>();
    // A pending record with money but no lessons is advance-remainder credit
    // for a FUTURE cycle (see allocateAdvancePaymentFifo) — it links
    // to the next full chunk below, never surfaces as due on its own.
    const isFutureCycleCredit = (p: PaymentRecord): boolean =>
      ['pending', 'not_yet'].includes(String(p.status || '')) && (Number(p.amountPaid) || 0) > 0 &&
      (p.lessonDates || []).length === 0 &&
      ![...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])].some(id => id && !id.startsWith('virtual_'));
    const unpaidRec = openUnpaidRecsForStudent.find(p => !isFutureCycleCredit(p));

    // Omar 2026-12-19: segment history at real cycle boundaries. An
    // explicit session number resetting to 1 starts a new package;
    // settled lessons from the finished package must not fill the
    // current package's chunk (2 settled + sessions 1-2 billed 300
    // of 600 at Session 2/4 under on_completion).
    const cycleSegments: ProcessedLesson[][] = [];
    for (const pl of processedLessons) {
      const seg = cycleSegments[cycleSegments.length - 1];
      const prev = seg?.[seg.length - 1];
      if (!seg || (pl.sessionNum === 1 && prev?.sessionNum !== undefined && prev.sessionNum > 1)) {
        cycleSegments.push([pl]);
      } else {
        seg.push(pl);
      }
    }
    const latestSegment = cycleSegments[cycleSegments.length - 1] || [];
    // Chunks to bill: full chunks from every segment, plus an
    // incomplete OLD segment (a newer package already started, so
    // its billable lessons are owed). The incomplete CURRENT segment
    // bills here only when the cycle actually ended by session number
    // (e.g. sessions 2-4 done, 1 absent — on_completion is satisfied)
    // or when the student pays UPFRONT and the cycle has started:
    // the whole package is due from the first lesson, record or no
    // record (2026-12-20; the portal already showed it due, Finance
    // never did when nothing was paid yet). Otherwise on_completion
    // waits for the package to end, and an explicit existing-only
    // invoice surfaces via the standalone-record path below.
    interface BillableChunk { lessons: ProcessedLesson[]; upfrontCurrent: boolean }
    const billableChunks: BillableChunk[] = [];
    cycleSegments.forEach((seg, segIdx) => {
      let rest = [...seg];
      while (rest.length >= cycleLength) {
        billableChunks.push({ lessons: rest.slice(0, cycleLength), upfrontCurrent: false });
        rest = rest.slice(cycleLength);
      }
      if (rest.length > 0 && rest.some(cl => !cl.isVirtual)) {
        const isLatestSegment = segIdx === cycleSegments.length - 1;
        const completeByNumber = rest.some(cl => (cl.sessionNum || 0) >= cycleLength);
        // Slice C (2026-12-25): no rest.length === seg.length gate —
        // a segment running past one cycle without a session-1 reset
        // (next package started at session 2, session 1 absent) left
        // the started current package unbilled for upfront students.
        const upfrontCurrent = isLatestSegment
          && resolvePaymentDueTiming(st) === 'upfront';
        if (!isLatestSegment || completeByNumber || upfrontCurrent) {
          billableChunks.push({ lessons: rest, upfrontCurrent });
        }
      }
    });

    // D16 #3: advance remainder cash available to net off this
    // student's due amounts, whichever path surfaces them.
    let futureCreditRemaining = openUnpaidRecsForStudent
      .filter(p => isFutureCycleCredit(p))
      .reduce((sum, p) => sum + (Number(p.amountPaid) || 0), 0);

    if (billableChunks.length > 0) {
      let chunkIndex = 0;
      // Review 2026-12-16 P6: future-cycle cash credit larger than one
      // cycle (e.g. taken while no price was recorded) carries its
      // over-cover into the next chunk instead of stranding.
      let futureCreditCarry = 0;
      // D16 #3: advance remainder cash (future-cycle credit records)
      // that does NOT get linked to a chunk — because a pending
      // full-cycle record linked instead — must still net off the
      // due amount. Pool it here; a remainder record that DOES link
      // is excluded below (its cash is already in that chunk's net).
      let futureCreditPool = futureCreditRemaining;

      for (const { lessons: currentChunk, upfrontCurrent } of billableChunks) {
        // FIX165: settled slots are never listed in the due notice.
        const lessonDates = currentChunk.filter(cl => !cl.isSettled).map(cl => cl.dateLabel);
        const lessonIds = currentChunk.filter(cl => !cl.isVirtual).map(cl => cl.id);

        // Match an open PaymentRecord strictly by overlapping/matching lesson IDs first; fallback to unlinked record only on chunk 0
        const chunkLessonIdSet = new Set(lessonIds);
        let linkedRec = openUnpaidRecsForStudent.find(p => {
          if (matchedOpenRecIds.has(p.id)) return false;
          const recIds = [
            ...(p.lessonIds || []),
            ...(p.lessonId ? [p.lessonId] : [])
          ].filter(id => id && !id.startsWith('virtual_'));
          return recIds.length > 0 && recIds.some(id => chunkLessonIdSet.has(id));
        });
        if (!linkedRec && chunkIndex === 0) {
          // Prefer an unlinked record already carrying money (advance
          // remainder credit) so its cash offsets this cycle instead
          // of stranding behind an empty unlinked record.
          linkedRec = openUnpaidRecsForStudent
            .filter(p => {
              if (matchedOpenRecIds.has(p.id)) return false;
              const recIds = [
                ...(p.lessonIds || []),
                ...(p.lessonId ? [p.lessonId] : [])
              ].filter(id => id && !id.startsWith('virtual_'));
              return recIds.length === 0;
            })
            .sort((a, b) => (Number(b.amountPaid) || 0) - (Number(a.amountPaid) || 0))[0];
        }
        if (linkedRec) {
          matchedOpenRecIds.add(linkedRec.id);
        }

        // Only create a cycle if there is at least one actual lesson in it, OR if we need to align with linkedRec
        const actualCount = currentChunk.filter(cl => !cl.isVirtual).length;
        // A chunk of settled/virtual slots only owes nothing — an
        // unlinked partial record for the CURRENT package must not
        // attach to a finished package's settled chunk and surface
        // mid-cycle (Omar 2026-12-19).
        if (actualCount > 0) {
          // Upfront current cycle: the WHOLE package is due from the
          // first lesson — a prorated first cycle (joined mid-package)
          // prorates to all its real slots, not only the taken ones.
          const proratedGross = chunkIndex === 0
            ? computeProratedFirstCycleAmountDue(
              amountDue, cycleLength, virtualOffset,
              upfrontCurrent ? cycleLength - virtualOffset : actualCount)
            : null;
          // FIX165 (team29 P1): price the chunk by its UNSETTLED
          // slots — settled lessons already paid/exempted/advance-
          // covered are not demanded again at the full cycle price.
          const settledInChunk = currentChunk.filter(cl => cl.isSettled);
          const settledCount = settledInChunk.length;
          const settledShare = cycleLength > 0
            ? Math.round((amountDue * settledCount / cycleLength) * 100) / 100 : 0;
          const unsettledCount = currentChunk.filter(cl => !cl.isSettled).length;
          const grossAmountDue = proratedGross !== null
            ? proratedGross
            : upfrontCurrent
              ? Math.max(0, Math.round((amountDue - settledShare) * 100) / 100)
              : Math.round((amountDue * unsettledCount / cycleLength) * 100) / 100;
          // #1: a linked record minted at the FULL package price for a
          // prorated first cycle must not re-inflate the due amount —
          // cap its net at the prorated gross (minus what was already
          // paid/discounted). A record at/below the prorated gross
          // (teacher-set custom amount) keeps its own net.
          // Tenth review P2: a linked record minted while no price was
          // set (amountDue 0) must not suppress the cycle forever —
          // once pricing exists, the cycle gross is the due amount.
          // Review 2026-12-16 (13th) P2 (pending variant): a half-cycle
          // invoice (bundleSize 2, 800 of a 1600 cycle, lessons 1–2)
          // linked to the now-complete chunk must not cap the cycle at
          // its own net — lessons 3–4 owe their share too. Scale its
          // gross to the full cycle proportionally (its own recorded
          // per-lesson price), never above the cycle gross evidence:
          // a record already carrying the full price keeps its net.
          const linkedBundle = Number(linkedRec?.bundleSize) || 0;
          const linkedRecIds = linkedRec
            ? [...new Set([...(linkedRec.lessonIds || []), ...(linkedRec.lessonId ? [linkedRec.lessonId] : [])]
              .filter(id => id && !id.startsWith('virtual_')))]
            : [];
          // Scaling applies only when the chunk holds real lessons
          // BEYOND the invoice (lessons 3–4 landed after a 1–2
          // invoice). An invoice for exactly the chunk's real lessons
          // (fresh share, earlier lessons paid elsewhere) keeps its net.
          const chunkHasLessonsBeyondInvoice = lessonIds.some(id => !linkedRecIds.includes(id));
          const isHalfCycleInvoice = Boolean(linkedRec)
            && linkedBundle > 0 && linkedBundle < cycleLength
            && (Number(linkedRec!.amountDue) || 0) > 0
            && (Number(linkedRec!.amountDue) || 0) < grossAmountDue + settledShare
            && chunkHasLessonsBeyondInvoice;
          const scaledLinkedGross = isHalfCycleInvoice
            ? Math.round(((Number(linkedRec!.amountDue) || 0) * cycleLength / linkedBundle) * 100) / 100
            : 0;
          let netAmountDue = linkedRec
            ? ((Number(linkedRec.amountDue) || 0) <= 0
              ? Math.max(0, Math.round((grossAmountDue - (Number(linkedRec.amountPaid) || 0) - (Number(linkedRec.discountAmount) || 0)) * 100) / 100)
              : proratedGross !== null && (Number(linkedRec.amountDue) || 0) > proratedGross
                ? Math.max(0, Math.round((proratedGross - (Number(linkedRec.amountPaid) || 0) - (Number(linkedRec.discountAmount) || 0)) * 100) / 100)
                : isHalfCycleInvoice
                  ? Math.max(0, Math.round((scaledLinkedGross - (Number(linkedRec.amountPaid) || 0) - (Number(linkedRec.discountAmount) || 0)) * 100) / 100)
                  : getNetPaymentRecordBalance(linkedRec))
            : grossAmountDue;
          // Review 2026-12-16 (13th) P4: lessons of the linked record
          // already paid through another record are not demanded
          // again — the chunk (virtual fillers stand in for the paid
          // lessons) owes only the fresh share. Per-lesson share of
          // the effective gross, so a half-cycle invoice with one
          // covered lesson still owes the rest of the cycle.
          if (linkedRec && linkedRecIds.length > 0) {
            const coveredSet = studentPaidByRecordLessons.get(st.id) || new Set<string>();
            const coveredCount = linkedRecIds.filter(id => coveredSet.has(id)).length;
            if (coveredCount > 0) {
              const effectiveGross = isHalfCycleInvoice
                ? scaledLinkedGross
                : ((Number(linkedRec.amountDue) || 0) > 0 ? Number(linkedRec.amountDue) : grossAmountDue);
              netAmountDue = Math.max(0, Math.round(
                (netAmountDue - coveredCount * effectiveGross / cycleLength) * 100) / 100);
            }
          }
          // FIX165: settled slots NOT on the linked record (paid
          // existing-only half, exempted, advance-covered) still sit
          // inside a full-price / scaled record net — deduct their
          // per-lesson share. Skipped when the net already derives
          // from the settled-reduced gross (no record, zero-price
          // record) or the prorated actual-only gross.
          // Only when the record net actually spans the settled
          // slots: a scaled half invoice, a full-bundle record, or a
          // record carrying the full cycle price. A fresh-share
          // invoice for exactly the unsettled lessons already nets
          // to those lessons alone — deducting again halves it.
          const linkedAmountDue = Number(linkedRec?.amountDue) || 0;
          const recordSpansSettledSlots = isHalfCycleInvoice
            || (linkedBundle >= cycleLength && linkedAmountDue > grossAmountDue)
            || linkedAmountDue >= grossAmountDue + settledShare;
          if (linkedRec && settledCount > 0 && proratedGross === null
            && linkedAmountDue > 0 && recordSpansSettledSlots) {
            const effectiveGross = isHalfCycleInvoice
              ? scaledLinkedGross
              : Number(linkedRec.amountDue) || 0;
            const settledNotInRecord = settledInChunk
              .filter(cl => !linkedRecIds.includes(cl.id)).length;
            if (settledNotInRecord > 0) {
              netAmountDue = Math.max(0, Math.round(
                (netAmountDue - settledNotInRecord * effectiveGross / cycleLength) * 100) / 100);
            }
            // D16 #3: advance-covered settled slots that ARE listed
            // on the linked record were not deducted above, and the
            // record's amountPaid does not include the separate
            // advance cash — deduct their share too (advance 600 on
            // an 800 cycle leaves 200 due, not 800 again). Slots
            // already deducted as paid-by-record above are excluded.
            const paidByRecordSet = studentPaidByRecordLessons.get(st.id) || new Set<string>();
            const advanceInRecord = settledInChunk
              .filter(cl => advanceCoveredIds.has(cl.id)
                && linkedRecIds.includes(cl.id)
                && !paidByRecordSet.has(cl.id)).length;
            if (advanceInRecord > 0) {
              netAmountDue = Math.max(0, Math.round(
                (netAmountDue - advanceInRecord * effectiveGross / cycleLength) * 100) / 100);
            }
          }
          // P6 carry: apply a previous chunk's credit over-cover, then
          // bank this chunk's own over-cover for the next chunk.
          let carryApplied = 0;
          if (futureCreditCarry > 0 && netAmountDue > 0) {
            const appliedCarry = Math.min(futureCreditCarry, netAmountDue);
            carryApplied = appliedCarry;
            netAmountDue = Math.round((netAmountDue - appliedCarry) * 100) / 100;
            futureCreditCarry = Math.round((futureCreditCarry - appliedCarry) * 100) / 100;
          }
          if (linkedRec && isFutureCycleCredit(linkedRec)) {
            // Its cash is already in this chunk's net — remove it
            // from the unlinked pool so it is never applied twice.
            futureCreditPool = Math.max(0, Math.round(
              (futureCreditPool - (Number(linkedRec.amountPaid) || 0)) * 100) / 100);
            const overCover = (Number(linkedRec.amountPaid) || 0)
              + (Number(linkedRec.discountAmount) || 0) - grossAmountDue;
            if (overCover > 0) {
              futureCreditCarry = Math.round((futureCreditCarry + overCover) * 100) / 100;
            }
          }
          // D16 #3: apply unlinked advance remainder cash to this
          // chunk (oldest first); what is left carries to later
          // chunks / standalone records via the map below.
          let futureCreditApplied = 0;
          if (futureCreditPool > 0 && netAmountDue > 0) {
            futureCreditApplied = Math.min(futureCreditPool, netAmountDue);
            netAmountDue = Math.round((netAmountDue - futureCreditApplied) * 100) / 100;
            futureCreditPool = Math.round((futureCreditPool - futureCreditApplied) * 100) / 100;
          }

          if (netAmountDue > 0) {
            list.push({
              id: linkedRec?.id ? linkedRec.id : `due_cycle_${st.id}_${currentChunk.find(cl => !cl.isVirtual)?.id || Date.now()}_chunk_${chunkIndex}`,
              studentId: st.id,
              studentName: st.name,
              groupId: st.groupId || grp?.id || '',
              groupName: grp?.name || 'Gruppe',
              cycleLength,
              amountDue: netAmountDue,
              // FIX165: with settled slots, fee = due + paid (incl.
              // the settled share) + discount, so portal fee/paid/due
              // add up instead of demanding the settled half again.
              originalAmountDue: settledCount > 0
                ? Math.round((netAmountDue + (Number(linkedRec?.amountPaid) || 0)
                    + settledShare + carryApplied + futureCreditApplied
                    + (Number(linkedRec?.discountAmount) || 0)) * 100) / 100
                : proratedGross !== null && linkedRec
                  && (Number(linkedRec.amountDue) || 0) > proratedGross
                  // D16 #4: fee line is the prorated first-cycle gross
                  // the net was capped at, not the full-package record.
                  ? proratedGross
                  : isHalfCycleInvoice
                    ? scaledLinkedGross
                    : linkedRec && (Number(linkedRec.amountDue) || 0) > 0 ? linkedRec.amountDue : grossAmountDue,
              amountPaid: Math.round(((Number(linkedRec?.amountPaid) || 0)
                + settledShare + carryApplied + futureCreditApplied) * 100) / 100,
              discountAmount: linkedRec?.discountAmount || 0,
              lessonDates,
              lessonIds,
              // Review19 #11: real lessons only, for parent notices.
              completedLessonDates: currentChunk.filter(cl => !cl.isVirtual).map(cl => cl.dateLabel),
              // Review 2026-12-14 (#11): a full chunk is a COMPLETE
              // cycle — 'due' whether or not an open record backs it.
              // The old linkedRec -> 'not_yet' made the monthly income
              // forecast (due-only) drop every complete cycle that had
              // a payment record.
              status: 'due',
              parentPhone: resolveStudentWhatsAppContact(st).contact || '',
              existingPaymentRecordId: linkedRec?.id
            });
          }
        }

        chunkIndex++;
      }
      futureCreditRemaining = Math.round((futureCreditPool + futureCreditCarry) * 100) / 100;
    } else if (unpaidRec && unlinkedAdvanceLessons === 0 && stCompletedLessons.length > 0 && !isOpenRecordSettledByLessons(unpaidRec)
      && !allRecordLessonsCancelled([...(unpaidRec.lessonIds || []), ...(unpaidRec.lessonId ? [unpaidRec.lessonId] : [])])) {
      const lessonDates = (unpaidRec.lessonDates || []).map((d, idx) => {
        if (d.includes('Session')) return d;
        return `${d} (Session ${idx + 1}/${unpaidRec.bundleSize || cycleLength})`;
      });

      const recStatusStr = String(unpaidRec.status || '');
      const latestExplicitSession = [...latestSegment].reverse()
        .find(cl => cl.sessionNum !== undefined)?.sessionNum || 0;
      const isFullCycleCompleted = cycleLength === 1
        || latestSegment.length >= cycleLength
        || latestExplicitSession >= cycleLength;
      // On-completion (default): package money is due only when cycle
      // completes (Taleen 8-lesson cycle) — an early 'due' record
      // minted at report save must not surface mid-package.
      // Upfront (2026-12-20): once the current cycle has started the
      // package is due REGARDLESS of the record's status — report
      // save mints it 'pending' when nothing was paid, and requiring
      // due|overdue|partial first meant nothing-paid upfront cycles
      // never surfaced mid-package.
      const upfrontCycleStarted = resolvePaymentDueTiming(st) === 'upfront'
        && (billableCompletedLessons.length > 0 || latestSegment.some(cl => !cl.isVirtual));
      const isExplicitlyDue = upfrontCycleStarted
        || ((recStatusStr === 'due' || recStatusStr === 'overdue' || recStatusStr === 'partial')
          && (isFullCycleCompleted || resolvePaymentDueTiming(st) === 'upfront'));

      if (isExplicitlyDue || isFullCycleCompleted) {
        // Zero-price record + pricing now set: surface at the cycle
        // gross (prorated first cycle when applicable), not 0 forever.
        const zeroPriceGross = (Number(unpaidRec.amountDue) || 0) <= 0
          ? (computeProratedFirstCycleAmountDue(amountDue, cycleLength, virtualOffset, stCompletedLessons.length) ?? amountDue)
          : 0;
        const rawNetDue = zeroPriceGross > 0
          ? Math.max(0, Math.round((zeroPriceGross - (Number(unpaidRec.amountPaid) || 0) - (Number(unpaidRec.discountAmount) || 0)) * 100) / 100)
          : getNetPaymentRecordBalance(unpaidRec);
        // P2-18: a recorded-gross record partially covered by a
        // paid/exempted record (or an already-listed cycle for this
        // student) contributes only its fresh-lesson share. The
        // zero-price gross above is already scoped to completed
        // lessons, so it is not prorated again.
        const coveredForRec = new Set<string>(studentPaidByRecordLessons.get(st.id) || []);
        // D16 #3: advance-covered lessons on this record are settled
        // by the advance cash — only the fresh share stays due.
        advanceCoveredIds.forEach(id => coveredForRec.add(id));
        list.forEach(item => {
          if (item.studentId === st.id) (item.lessonIds || []).forEach(id => coveredForRec.add(id));
        });
        const recIds = [...(unpaidRec.lessonIds || []), ...(unpaidRec.lessonId ? [unpaidRec.lessonId] : [])];
        const share = zeroPriceGross > 0 && !recIds.some(id => advanceCoveredIds.has(id))
          ? { amount: rawNetDue, freshIds: [...new Set(recIds.filter(id => id && !id.startsWith('virtual_') && !coveredForRec.has(id)))], uniqueIds: [] as string[] }
          : freshLessonShare(rawNetDue, recIds, coveredForRec);
        // D16 #3: unlinked advance remainder cash nets off too.
        const creditApplied = Math.min(futureCreditRemaining, share.amount);
        futureCreditRemaining = Math.round((futureCreditRemaining - creditApplied) * 100) / 100;
        const netDue = Math.round((share.amount - creditApplied) * 100) / 100;
        if (netDue > 0) {
          list.push({
            id: unpaidRec.id,
            studentId: st.id,
            studentName: st.name,
            groupId: st.groupId || grp?.id || '',
            groupName: grp?.name || unpaidRec.groupName || 'Gruppe',
            cycleLength: unpaidRec.bundleSize || cycleLength,
            amountDue: netDue,
            originalAmountDue: (Number(unpaidRec.amountDue) || 0) > 0 ? unpaidRec.amountDue : zeroPriceGross,
            // Covered share + remainder credit count as paid so the
            // portal fee/paid/due line adds up (D16 #3).
            amountPaid: Math.round(((Number(unpaidRec.amountPaid) || 0)
              + Math.max(0, rawNetDue - share.amount) + creditApplied) * 100) / 100,
            discountAmount: unpaidRec.discountAmount || 0,
            lessonDates: (unpaidRec.lessonDates || []).length === (unpaidRec.lessonIds || []).length && share.freshIds.length > 0
              ? lessonDates.filter((_, idx) => share.freshIds.includes((unpaidRec.lessonIds || [])[idx]))
              : lessonDates,
            lessonIds: share.freshIds.length > 0 ? share.freshIds : (unpaidRec.lessonIds || []),
            // #11: this branch only pushes an explicitly-due or
            // full-cycle-completed record — both are 'due' (forecast).
            status: 'due',
            parentPhone: resolveStudentWhatsAppContact(st).contact || '',
            existingPaymentRecordId: unpaidRec.id
          });
        }
      }
    }
    if (futureCreditRemaining > 0) {
      futureCreditRemainingByStudent.set(st.id, {
        amount: futureCreditRemaining,
        groupId: currentGroupId
      });
    }
  });

  // Also include standalone unpaid payment records from payments table (including old-group pending/partial invoices)
  const addedPaymentRecordIds = new Set(list.map(item => item.existingPaymentRecordId).filter(Boolean));
  const coveredLessonIdsByStudent = new Map<string, Set<string>>();
  list.forEach(item => {
    if (!item.studentId) return;
    if (!coveredLessonIdsByStudent.has(item.studentId)) coveredLessonIdsByStudent.set(item.studentId, new Set<string>());
    (item.lessonIds || []).forEach(id => {
      if (id && !id.startsWith('virtual_')) coveredLessonIdsByStudent.get(item.studentId)!.add(id);
    });
  });

  activePayments.forEach(p => {
    if (p.status !== 'paid' && p.status !== 'exempted' && p.paymentType !== 'exemption' && p.paymentType !== 'advance_payment' && !addedPaymentRecordIds.has(p.id)) {
      const pLessonIds = [
        ...(p.lessonIds || []),
        ...(p.lessonId ? [p.lessonId] : [])
      ].filter(id => id && !id.startsWith('virtual_'));
      // N2 (third-pass 2026-12-07): only a payment RECORD's coverage
      // counts here — a lesson-level 'paid' entry alone (e.g. stamped
      // by a partial mark-paid) must not hide the open record's
      // remaining debt. See studentPaidByRecordLessons above.
      // P2-18 (review 2026-12-15): coverage is per-lesson, not
      // all-or-nothing — lessons already counted for this student
      // (derived cycle, paid/exempted record, or an earlier
      // standalone record below) are dropped from this record's
      // share and its amount is prorated to the fresh lessons.
      // Fully covered = no fresh lessons = dropped, as before.
      const coveredForStudent = new Set<string>([
        ...((p.studentId && coveredLessonIdsByStudent.get(p.studentId)) || []),
        ...((p.studentId && studentPaidByRecordLessons.get(p.studentId)) || []),
        // D16 #3: advance-covered lessons are settled by the advance
        // cash — a pending record listing only those owes nothing,
        // and one listing them plus billable lessons owes only the
        // fresh share (never the full cycle again).
        ...((p.studentId && advanceCoveredByStudent.get(p.studentId)) || [])
      ]);
      const uniqueLessonIds = [...new Set(pLessonIds)];
      if (allRecordLessonsCancelled(uniqueLessonIds)) return;
      const freshLessonIds = uniqueLessonIds.filter(id => !coveredForStudent.has(id));
      if (uniqueLessonIds.length > 0 && freshLessonIds.length === 0) return;
      if (isOpenRecordSettledByLessons(p)) return;

      const st = students.find(s => s.id === p.studentId);
      // Tenth review P2: an archived/deleted student's standalone
      // record is not due and must not generate payment reminders.
      if (st && (st.deleted || st.status === 'archived')) return;
      // Advance-remainder credit for a future cycle: not a debt.
      if (['pending', 'not_yet'].includes(String(p.status || '')) && (Number(p.amountPaid) || 0) > 0 && pLessonIds.length === 0 && (p.lessonDates || []).length === 0) return;
      const isMovedOldGroupRecord = Boolean(st && p.groupId && st.groupId && p.groupId !== st.groupId);
      const grp = groups.find(g => g.id === (p.groupId || st?.groupId) || (g.name && p.groupId && g.name.trim().toLowerCase() === p.groupId.trim().toLowerCase()) || (p.groupName && g.name && g.name.trim().toLowerCase() === p.groupName.trim().toLowerCase()));
      const isGrpPerLesson = grp ? isGroupPerLesson(grp) : false;
      // P19: For old-group payment records after a student move, preserve the historical recorded amountDue/bundleSize on `p`
      const pricing = (!isMovedOldGroupRecord && st) ? getStudentCyclePricing(st, grp) : null;
      const effectiveCycleLength = isMovedOldGroupRecord
        ? (p.bundleSize || (grp ? (isGrpPerLesson ? 1 : (grp.sessionCount || 4)) : 1))
        : (isGrpPerLesson ? 1 : (pricing ? pricing.cycleLength : (p.bundleSize || 1)));
      // H8 (2026-12-06): the gross is the record's own amountDue; while
      // no price is recorded pricing is 0 too, so a "fee not set" record
      // still owes nothing. Tenth review P2: once a price IS recorded, a
      // zero-price record must surface at that recorded price instead of
      // suppressing its cycle forever.
      const recordedGross = typeof p.amountDue === 'number' && p.amountDue > 0 ? p.amountDue : 0;
      const grossAmountDue = recordedGross > 0
        ? recordedGross
        : (pricing && pricing.amountDue > 0
          ? ((p.bundleSize || uniqueLessonIds.length || effectiveCycleLength) >= pricing.cycleLength
            ? pricing.amountDue
            : Math.round(pricing.pricePerSession * (p.bundleSize || uniqueLessonIds.length || effectiveCycleLength) * 100) / 100)
          : 0);
      const effectiveAmountDue = recordedGross > 0
        ? getNetPaymentRecordBalance(p)
        : Math.max(0, Math.round((grossAmountDue - (Number(p.amountPaid) || 0) - (Number(p.discountAmount) || 0)) * 100) / 100);
      if (effectiveAmountDue <= 0) return;

      const lastDateStr = (p.lessonDates && p.lessonDates.length > 0) ? p.lessonDates[p.lessonDates.length - 1] : '';
      const sessionMatch = lastDateStr ? lastDateStr.match(/Session (\d+)\//) : null;
      const sessNum = sessionMatch ? parseInt(sessionMatch[1], 10) : (p.lessonDates?.length || 0);
      // N2: completion evidence must not depend on lessonDates alone —
      // a partial record (400/1600) covering 4 COMPLETED lessons with
      // legacy paid entries and empty lessonDates is a completed cycle,
      // so its 1200 remainder surfaces under on_completion. Count only
      // lessons actually completed (not future-dated, not absent for
      // this student): merely linking a full cycle of scheduled lessons
      // to an early record must not defeat the Taleen mid-cycle gate.
      const todayIsoForRecord = formatLocalDate();
      const completedRecordLessons = uniqueLessonIds
        .map(id => activeLessons.find(l => l.id === id))
        .filter((l): l is Lesson => {
          if (!l || l.status !== 'completed') return false;
          const iso = normalizeDateToISO(l.date || '');
          if (iso && iso > todayIsoForRecord) return false;
          const att = (p.studentId && l.report?.studentAttendance?.[p.studentId])
            || l.report?.attendanceStatus || 'present';
          return att !== 'absent';
        });
      const recordCycleCompleted = completedRecordLessons.length >= effectiveCycleLength
        || completedRecordLessons.some(l => {
          const n = Number(l.sessionNumber) || 0;
          return n >= 1 && ((n - 1) % Math.max(1, effectiveCycleLength)) + 1 >= effectiveCycleLength;
        });
      // Omar 2026-12-19: a partial record pre-minted for the whole
      // package carries all 4 lessonDates (sessions 3-4 still in the
      // future) — label count / last Session n/m must not prove the
      // package finished. Only lessonDates already in the past count.
      const pastLessonDates = (p.lessonDates || []).filter(d => {
        const m = String(d || '').match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/);
        const iso = m ? normalizeDateToISO(m[1]) : '';
        return Boolean(iso) && iso <= todayIsoForRecord;
      });
      const lastDateIso = (() => {
        const m = lastDateStr.match(/(\d{4}-\d{2}-\d{2}|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4})/);
        return m ? normalizeDateToISO(m[1]) : '';
      })();
      const labelCycleCompleted = pastLessonDates.length >= effectiveCycleLength
        || (sessNum >= effectiveCycleLength && Boolean(lastDateIso) && lastDateIso <= todayIsoForRecord
          && completedRecordLessons.length === 0);
      const isFullCycleCompleted = isMovedOldGroupRecord || effectiveCycleLength === 1 || recordCycleCompleted || labelCycleCompleted;
      const pStatusStr = String(p.status || '');
      // Teacher explicitly billed the existing lessons only
      // (mid-cycle choice): a sub-package invoice whose lessons are
      // all completed is due now, even under on_completion.
      const isExistingOnlyInvoice = (Number(p.bundleSize) || 0) > 1
        && (Number(p.bundleSize) || 0) < effectiveCycleLength
        && completedRecordLessons.length >= (Number(p.bundleSize) || 0);
      // Upfront (2026-12-20): a started cycle is due regardless of
      // the record's status — report save mints 'pending' when
      // nothing was paid, so requiring due|overdue|partial first hid
      // every nothing-paid upfront cycle. Started = a completed
      // attended lesson on the record, or a lesson date already past.
      const upfrontCycleStarted = Boolean(st)
        && resolvePaymentDueTiming(st) === 'upfront'
        && (completedRecordLessons.length > 0 || pastLessonDates.length > 0);
      const isExplicitlyDue = upfrontCycleStarted
        || ((pStatusStr === 'due' || pStatusStr === 'overdue' || pStatusStr === 'partial')
          && (isFullCycleCompleted || isExistingOnlyInvoice || !st || resolvePaymentDueTiming(st) === 'upfront'));

      if (!isFullCycleCompleted && !isExplicitlyDue) {
        return;
      }

      // P2-18: prorate to the fresh-lesson share; a share that
      // rounds to 0 owes nothing here.
      const share = freshLessonShare(effectiveAmountDue, uniqueLessonIds, coveredForStudent);
      if (share.amount <= 0) return;
      // D16 #3: advance remainder cash not applied to a chunk nets
      // off this record (same group only), consumed once.
      let creditApplied = 0;
      const creditEntry = p.studentId
        ? futureCreditRemainingByStudent.get(p.studentId) : undefined;
      if (creditEntry && creditEntry.amount > 0
        && (!creditEntry.groupId || !p.groupId || creditEntry.groupId === p.groupId)) {
        creditApplied = Math.min(creditEntry.amount, share.amount);
        creditEntry.amount = Math.round((creditEntry.amount - creditApplied) * 100) / 100;
      }
      const standaloneNetDue = Math.round((share.amount - creditApplied) * 100) / 100;
      if (standaloneNetDue <= 0) return;

      const sanitizedLessonDates = (p.lessonDates || []).map(d => {
        if (effectiveCycleLength === 1) {
          return d.replace(/Session (\d+)\/(\d+)/g, 'Session 1/1');
        }
        return d.replace(/Session (\d+)\/(\d+)/g, `Session $1/${effectiveCycleLength}`);
      });
      const freshLessonDates = sanitizedLessonDates.length === (p.lessonIds || []).length && share.freshIds.length > 0
        ? sanitizedLessonDates.filter((_, idx) => share.freshIds.includes((p.lessonIds || [])[idx]))
        : sanitizedLessonDates;

      // Later standalone records for this student overlap against
      // this one's fresh lessons too.
      if (p.studentId && share.freshIds.length > 0) {
        if (!coveredLessonIdsByStudent.has(p.studentId)) {
          coveredLessonIdsByStudent.set(p.studentId, new Set<string>());
        }
        share.freshIds.forEach(id => coveredLessonIdsByStudent.get(p.studentId)!.add(id));
      }

      list.push({
        id: p.id,
        studentId: p.studentId || '',
        studentName: p.studentName || st?.name || 'Schüler',
        groupId: p.groupId || grp?.id || '',
        groupName: p.groupName || grp?.name || 'Gruppe',
        cycleLength: effectiveCycleLength,
        amountDue: standaloneNetDue,
        originalAmountDue: grossAmountDue,
        // Covered share + remainder credit count as paid (D16 #3).
        amountPaid: Math.round(((Number(p.amountPaid) || 0)
          + Math.max(0, effectiveAmountDue - share.amount)
          + creditApplied) * 100) / 100,
        discountAmount: p.discountAmount || 0,
        lessonDates: freshLessonDates,
        lessonIds: share.freshIds.length > 0 ? share.freshIds : (p.lessonIds || []),
        // #11: only full-cycle / explicitly-due records reach this
        // push (guard above) — 'due', so the forecast counts them.
        status: 'due',
        parentPhone: st ? resolveStudentWhatsAppContact(st).contact : '',
        existingPaymentRecordId: p.id
      });
    }
  });

  lastUnresolvedHistoricalLessonDebts = unresolvedDebts;

  // Deduplicate list by studentId and lessonIds (or lessonDates / amount fallback)
  const uniqueList: DuePaymentCycle[] = [];
  const seenCycleSignatures = new Set<string>();

  list.forEach(cycle => {
    const idsSig = (cycle.lessonIds || []).filter(Boolean).slice().sort().join('|');
    const datesSig = (cycle.lessonDates || []).slice().sort().join('|');
    const sig = `${cycle.studentId}_${idsSig || datesSig || cycle.amountDue}_${cycle.existingPaymentRecordId || ''}`;
    if (!seenCycleSignatures.has(sig)) {
      seenCycleSignatures.add(sig);
      uniqueList.push(cycle);
    }
  });

  return uniqueList;
};

/**
 * A5 — Payment reminders in the dispatch queue.
 * The queue lists parents with a DUE payment: a cycle from
 * calculateDuePaymentCycles with a positive net remaining amount
 * (after paid amounts and discounts). Reuses the Finance page's own
 * due-cycle computation — no new payment logic here.
 *
 * LIST ONLY — this never creates, edits or deletes a payment record.
 *
 * Guarded against messaging a parent a wrong amount: cycles whose group
 * has no usable price (getStudentCyclePricing returns 0 in that case)
 * and cycles flagged needsPricingReview (an unresolved
 * historical fee means the amount may be incomplete) are left out —
 * except a cycle priced from the student's recorded custom price or
 * an existing record's recorded amount (P2-9).
 */
/** Explicit recorded student price (custom bundle or per-lesson). */
export const hasExplicitStudentPrice = (student?: Student | null): boolean => {
  if (!student) return false;
  return (
    (student.paymentPlan === 'custom_bundle' &&
      typeof student.customBundlePrice === 'number' &&
      student.customBundlePrice > 0) ||
    (typeof student.pricePerLesson === 'number' && student.pricePerLesson > 0)
  );
};

export const getDuePaymentReminders = (
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  payments: PaymentRecord[]
): DuePaymentCycle[] => {
  return calculateDuePaymentCycles(students, groups, lessons, payments).filter((cycle) => {
    if (!(cycle.amountDue > 0)) return false;
    if (cycle.needsPricingReview) return false;
    const grp = (groups || []).find((g) => g.id === cycle.groupId);
    if (grp && isGroupMissingPricing(grp)) {
      // P2-9 (review 2026-12-15): an unpriced GROUP must not drop a
      // cycle priced from the student's own recorded custom/per-lesson
      // price, or backed by an existing payment record's recorded
      // amount. The amount is recorded, never invented. A truly
      // unpriced cycle (amount 0 above, or no explicit price/record)
      // still drops. Core fix: MCP teacherCommandExecutors imports
      // this function, so the UI-only exception never reached it.
      const student = (students || []).find((st) => st.id === cycle.studentId);
      if (!hasExplicitStudentPrice(student) && !cycle.existingPaymentRecordId) return false;
    }
    return true;
  });
};

export interface MonthlyIncomeForecast {
  monthKey: string; // 'YYYY-MM'
  year: number;
  month: number; // 0-based, like Date.getMonth()
  totalAmount: number;
  cycleCount: number;
  studentCount: number;
}

/**
 * Parse one lesson date out of a DuePaymentCycle lessonDates entry.
 * Cycle labels are built by formatDateDisplay as `DD/MM/YYYY (Session n/m)`,
 * while standalone payment records may carry raw ISO dates (`YYYY-MM-DD`).
 * Returns null when no recognisable date is present.
 */
const parseCycleLessonDate = (label: string): Date | null => {
  if (!label || typeof label !== 'string') return null;
  const match = label.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
  if (!match) return null;
  const raw = match[1];
  let year: number;
  let month: number;
  let day: number;
  if (raw.includes('/')) {
    const parts = raw.split('/');
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    year = parseInt(parts[2], 10);
  } else {
    const parts = raw.split('-');
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10);
    day = parseInt(parts[2], 10);
  }
  if (!year || !month || !day || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  // Reject overflowed dates (e.g. 31/02 normalises to March).
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
};

/**
 * I5 — Monthly income forecast in Finance.
 * Sums DUE payment cycles from calculateDuePaymentCycles, grouped by the
 * month of each cycle's latest lesson date (the month the cycle completed).
 * Only cycles with status 'due' count: 'not_yet' cycles are incomplete, so
 * their money is not yet owed (calculateDuePaymentCycles marks every
 * complete cycle 'due', including ones backed by an open record — #11).
 * A cycle whose lesson dates cannot be parsed
 * falls back to the current month — the money is due now, so it is expected
 * this month.
 *
 * DISPLAY ONLY — pure aggregation over the given cycles; never creates,
 * edits or deletes any payment record or status.
 */
export const calculateMonthlyIncomeForecast = (
  dueCycles: DuePaymentCycle[],
  now: Date = new Date()
): MonthlyIncomeForecast[] => {
  const safeCycles = Array.isArray(dueCycles) ? dueCycles : [];
  const byMonth = new Map<string, { year: number; month: number; totalAmount: number; cycleCount: number; studentIds: Set<string> }>();

  safeCycles.forEach((cycle) => {
    if (!cycle || cycle.status !== 'due') return;
    // Review20 money P1: an incomplete needsPricingReview amount is
    // not expected income — its real price is still unknown.
    if (cycle.needsPricingReview) return;
    const amount = Number(cycle.amountDue) || 0;
    if (!(amount > 0)) return;

    let latest: Date | null = null;
    (cycle.lessonDates || []).forEach((label) => {
      const parsed = parseCycleLessonDate(label);
      if (parsed && (!latest || parsed.getTime() > latest.getTime())) latest = parsed;
    });

    const bucket = latest || now;
    const year = bucket.getFullYear();
    const month = bucket.getMonth();
    const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
    if (!byMonth.has(monthKey)) {
      byMonth.set(monthKey, { year, month, totalAmount: 0, cycleCount: 0, studentIds: new Set<string>() });
    }
    const entry = byMonth.get(monthKey)!;
    entry.totalAmount += amount;
    entry.cycleCount += 1;
    if (cycle.studentId) entry.studentIds.add(cycle.studentId);
  });

  return [...byMonth.entries()]
    .map(([monthKey, entry]) => ({
      monthKey,
      year: entry.year,
      month: entry.month,
      totalAmount: Math.round(entry.totalAmount * 100) / 100,
      cycleCount: entry.cycleCount,
      studentCount: entry.studentIds.size,
    }))
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));
};

function lGroupMatches(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * Single Source of Truth for Student & Group Payment Calculation.
 * 
 * Rules:
 * 1. Group Settings take precedence whenever a student belongs to a group:
 *    - Mode 1: Per Session (دفع بالحصة): group.paymentCycle === 'per_lesson'
 *      cycleLength = 1
 *      pricePerSession = group.pricePerSession || 0
 *      amountDue = pricePerSession
 * 
 *    - Mode 2: Package Cycle (دفع بالدورة كل 4 أو 8 حصص): group.paymentCycle === 'monthly' or package
 *      cycleLength = group.sessionCount || 4
 *      amountDue = group.monthlyPackagePrice || (group.pricePerSession ? group.pricePerSession * cycleLength : 0)
 *      pricePerSession = Math.round(amountDue / (cycleLength || 1))
 *
 * NOTE (2026-12-01, Abdo's decision "صفر وأنا أكتب السعر بنفسي"): when no
 * real price is recorded anywhere, the fallbacks are 0 — the program NEVER
 * invents a price (the old 300 / 2400 defaults are gone). A 0 means "price
 * missing": callers surface it via isGroupMissingPricing /
 * getRealPricePerSession instead of showing an invented number.
 * 
 * 2. Explicit Student Override (individual student or custom bundle with price):
 *    - If student has custom bundle with custom price, use student's custom settings.
 *    - If student without group has paymentPlan === 'per_lesson', cycleLength = 1.
 * 
 * 3. Fallback (Individual student without group):
 *    - Use student-level plan or defaults.
 */
/**
 * ONE package-progress counter for every display (2026-12-25, Cue:
 * finance dues and the report roster filter a biweekly student's
 * off-week lessons via isLessonInStudentCycleWeek, but the
 * enriched-student progress that feeds cards/notifications counted
 * every group lesson — 4/4 shown while finance said 2/4, and the
 * payment-due notification fired early). Counts completed,
 * attended, not-yet-paid lessons of the student's current group
 * (or named private lessons), in the student's cycle week only,
 * and folds the count into the cycle exactly as the enriched
 * display always did (count % cycleLength, full cycle = cycleLength).
 */
export const computePackageProgress = (
  student: Student,
  group: Group | undefined | null,
  lessons: Lesson[],
  paidLessonIds: ReadonlySet<string>,
  cycleLength: number
): number => {
  const safeCycle = cycleLength > 0 ? cycleLength : 1;
  const unbilledCompletedCount = (lessons || []).filter(l => {
    if (!l || l.status !== 'completed') return false;
    const matchesGroup = group ? l.groupId === group.id : false;
    const matchesStudent = l.studentId ? l.studentId === student.id : (!!l.studentName && l.studentName === student.name);
    if (!matchesGroup && !matchesStudent) return false;
    if (!isLessonInStudentCycleWeek(student, l)) return false;
    const att = l.report?.studentAttendance?.[student.id] || l.report?.attendanceStatus || 'present';
    if (att === 'absent') return false;
    if (paidLessonIds.has(l.id)) return false;
    return true;
  }).length;
  return unbilledCompletedCount === 0 ? 0 : (unbilledCompletedCount % safeCycle || safeCycle);
};

export const getStudentCyclePricing = (
  student: Student,
  group?: Group
): CyclePricingResult => {
  // 1. Group settings take precedence whenever a student belongs to a group
  // UNLESS the student has an explicit custom bundle override with a custom price
  const isGroupPerLessonFlag = group ? isGroupPerLesson(group) : false;
  const isStudentExplicitPerLesson = student.paymentPlan === 'per_lesson' || student.bundleSize === 1;

  if (group) {
    const hasExplicitStudentCustomOverride = 
      student.paymentPlan === 'custom_bundle' &&
      student.customBundlePrice !== undefined && 
      student.customBundlePrice !== null && 
      student.customBundlePrice > 0;

    if (hasExplicitStudentCustomOverride) {
      const cycleLength = student.bundleSize || group.sessionCount || 4;
      const amountDue = student.customBundlePrice!;
      const pricePerSession = Math.round(amountDue / (cycleLength || 1));
      return { cycleLength, amountDue, pricePerSession, isCustomOverride: true };
    }

    // Student package size >1 (e.g. Taleen 8) wins over per-lesson
    // heuristics unless explicitly per-lesson plan.
    if (student.paymentPlan !== 'per_lesson' && (student.bundleSize || 0) > 1) {
      const cycleLength = student.bundleSize!;
      const amountDue = group.monthlyPackagePrice || (group.pricePerSession ? group.pricePerSession * cycleLength : 0);
      return { cycleLength, amountDue, pricePerSession: Math.round(amountDue / cycleLength), isCustomOverride: false };
    }
    if (isGroupPerLessonFlag || isStudentExplicitPerLesson) {
      const cycleLength = 1;
      const pricePerSession = group.pricePerSession || (group.monthlyPackagePrice && group.sessionCount && group.sessionCount > 1 ? Math.round(group.monthlyPackagePrice / group.sessionCount) : (group.monthlyPackagePrice || student.pricePerLesson || 0));
      const amountDue = pricePerSession;
      return { cycleLength, amountDue, pricePerSession, isCustomOverride: false };
    } else {
      const cycleLength = Math.max(2, group.sessionCount || 4);
      const amountDue = group.monthlyPackagePrice || (group.pricePerSession ? group.pricePerSession * cycleLength : 0);
      const pricePerSession = Math.round(amountDue / (cycleLength || 1));
      return { cycleLength, amountDue, pricePerSession, isCustomOverride: false };
    }
  }

  // 2. Individual student without group assignment
  if (
    student.paymentPlan === 'per_lesson' || 
    student.bundleSize === 1 ||
    (student.groupId && (student.groupId.includes('بالحصة') || student.groupId.toLowerCase().includes('per_lesson'))) ||
    (student.name && (student.name.includes('بالحصة') || student.name.toLowerCase().includes('per_lesson'))) ||
    (student.notes && (student.notes.includes('بالحصة') || student.notes.toLowerCase().includes('per_lesson')))
  ) {
    const cycleLength = 1;
    const pricePerSession = student.pricePerLesson || 0;
    const amountDue = pricePerSession;
    return { cycleLength, amountDue, pricePerSession, isCustomOverride: true };
  }

  const hasExplicitCustomBundle = student.paymentPlan === 'custom_bundle' || 
                                  (student.customBundlePrice !== undefined && student.customBundlePrice !== null && student.customBundlePrice > 0);

  if (hasExplicitCustomBundle) {
    const cycleLength = student.bundleSize || 4;
    const amountDue = student.customBundlePrice || (student.pricePerLesson ? student.pricePerLesson * cycleLength : 0);
    const pricePerSession = Math.round(amountDue / (cycleLength || 1));
    return { cycleLength, amountDue, pricePerSession, isCustomOverride: true };
  }

  // Individual student fallback
  const plan = student.paymentPlan || (student.bundleSize === 8 ? '8_lessons' : student.bundleSize === 12 ? '12_lessons' : '4_lessons');
  const isPerLesson = (plan as string) === 'per_lesson';
  const cycleLength = isPerLesson ? 1 : (student.bundleSize || (
    plan === '4_lessons' ? 4 : 
    plan === '8_lessons' ? 8 : 
    plan === '12_lessons' ? 12 : 4
  ));
  const pricePerSession = student.pricePerLesson || 0;
  const amountDue = isPerLesson ? pricePerSession : (
    student.customBundlePrice !== undefined && student.customBundlePrice !== null && student.customBundlePrice > 0
      ? student.customBundlePrice
      : pricePerSession * cycleLength
  );

  return { cycleLength, amountDue, pricePerSession, isCustomOverride: false };
};

/**
 * A group has NO usable price when it sets neither a package price nor a
 * per-lesson price. getStudentCyclePricing then returns 0 (never an invented
 * number) so downstream math never crashes — but that 0 must be surfaced to
 * the teacher as "price missing", never shown as if it were a real price.
 * Callers surface these groups as "needs pricing review" (PaymentAlertsCard,
 * parent-portal management page) instead.
 */
export const isGroupMissingPricing = (
  group?: Partial<Group> | null
): boolean => {
  if (!group) return false;
  const hasPackage = typeof group.monthlyPackagePrice === 'number' && group.monthlyPackagePrice > 0;
  const hasPerLesson = typeof group.pricePerSession === 'number' && group.pricePerSession > 0;
  return !hasPackage && !hasPerLesson;
};

/**
 * X-P1-7: the per-session price from RECORDED prices only — same branches as
 * getStudentCyclePricing. Returns null when no real price exists anywhere
 * (getStudentCyclePricing returns 0 there), so callers can show a
 * "price missing" state (or prefill 0 in an editable amount field) instead
 * of inventing a number.
 */
export const getRealPricePerSession = (
  student?: Student | null,
  group?: Group | null
): number | null => {
  if (!student && !group) return null;
  // Explicit student custom-bundle override (same precedence as pricing).
  if (
    student?.paymentPlan === 'custom_bundle' &&
    typeof student.customBundlePrice === 'number' &&
    student.customBundlePrice > 0
  ) {
    const cycleLength = student.bundleSize || group?.sessionCount || 4;
    return Math.round(student.customBundlePrice / (cycleLength || 1));
  }
  if (group) {
    if (isGroupPerLesson(group)) {
      if (typeof group.pricePerSession === 'number' && group.pricePerSession > 0) {
        return group.pricePerSession;
      }
      if (typeof group.monthlyPackagePrice === 'number' && group.monthlyPackagePrice > 0) {
        if (group.sessionCount && group.sessionCount > 1) {
          return Math.round(group.monthlyPackagePrice / group.sessionCount);
        }
        return group.monthlyPackagePrice;
      }
      if (typeof student?.pricePerLesson === 'number' && student.pricePerLesson > 0) {
        return student.pricePerLesson;
      }
      return null;
    }
    // Package cycle: one session's slice of the recorded package price.
    const cycleLength = Math.max(2, group.sessionCount || 4);
    if (typeof group.monthlyPackagePrice === 'number' && group.monthlyPackagePrice > 0) {
      return Math.round(group.monthlyPackagePrice / cycleLength);
    }
    if (typeof group.pricePerSession === 'number' && group.pricePerSession > 0) {
      return group.pricePerSession;
    }
    return null;
  }
  if (typeof student?.pricePerLesson === 'number' && student.pricePerLesson > 0) {
    return student.pricePerLesson;
  }
  if (typeof student?.customBundlePrice === 'number' && student.customBundlePrice > 0) {
    return Math.round(student.customBundlePrice / (student.bundleSize || 4));
  }
  return null;
};

/**
 * S8-63 (eighth review): the NET still owed on a payment record —
 * gross minus what was already paid minus any discount, never below
 * 0. A record with no usable amountDue is 0 (missing prices are 0,
 * never re-priced). Totals must sum THIS, not the gross amountDue:
 * a partially paid / discounted record otherwise inflates the
 * unpaid total by money already collected or forgiven.
 */
export const getPaymentRecordNetRemaining = (p: PaymentRecord): number => {
  if (!p || p.deleted) return 0;
  const gross = typeof p.amountDue === 'number' && p.amountDue > 0 ? p.amountDue : 0;
  const paid = Number(p.amountPaid || 0);
  const discount = Number(p.discountAmount || 0);
  return Math.max(0, Math.round((gross - paid - discount) * 100) / 100);
};

/**
 * Review 2026-12-16 (#23): is this record's money actually due by
 * `todayStr`? 'not_yet' cycles and future-dated records are not yet
 * due and must not inflate the reports' remaining total.
 */
export const isPaymentRecordDueBy = (p: PaymentRecord, todayStr: string): boolean => {
  if (!p || p.deleted || p.status === 'paid' || p.status === 'exempted') return false;
  if (String(p.status || '') === 'not_yet') return false;
  const due = String(p.dueDate || '').substring(0, 10);
  return !due || due <= todayStr;
};

/**
 * Review20 money P2: Reports' unpaid contributions — the same debt
 * Finance counts, never a raw record sum. Excludes future-cycle
 * advance-remainder credit (pending, money paid, no lessons — credit
 * toward lessons not yet taken, not debt today), records of
 * archived/deleted/unknown students (archived = doesn't exist), and
 * prorates overlapping pending records to their fresh-lesson share
 * (paid coverage first), exactly like the banner. Each contribution
 * keeps its record so callers can bucket it by week. Pure.
 */
export const getReportUnpaidContributions = (
  payments: PaymentRecord[],
  students: Student[] = [],
  todayStr: string
): { record: PaymentRecord; amount: number }[] => {
  const liveStudentIds = new Set(
    (students || []).filter(st => st && !st.deleted && st.status !== 'archived').map(st => st.id)
  );
  const realIdsOf = (p: PaymentRecord): string[] => [...new Set([
    ...((p.lessonIds || []).filter(id => id && !id.startsWith('virtual_'))),
    ...(p.lessonId && !p.lessonId.startsWith('virtual_') ? [p.lessonId] : []),
  ])];
  const coveredByStudent = new Map<string, Set<string>>();
  const cover = (studentId: string | undefined, ids: string[]) => {
    if (!studentId || ids.length === 0) return;
    if (!coveredByStudent.has(studentId)) coveredByStudent.set(studentId, new Set());
    ids.forEach(id => coveredByStudent.get(studentId)!.add(id));
  };
  for (const p of payments || []) {
    if (!p || p.deleted) continue;
    if (p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption') {
      cover(p.studentId, realIdsOf(p));
    }
  }
  const contributions: { record: PaymentRecord; amount: number }[] = [];
  for (const p of payments || []) {
    if (!p || !isPaymentRecordDueBy(p, todayStr)) continue;
    if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption') continue;
    // Archived/deleted/ghost student: Finance and reminders exclude
    // them; Reports must not resurrect their debt. (Only judged when
    // a student list is known.)
    if (liveStudentIds.size > 0 && (!p.studentId || !liveStudentIds.has(p.studentId))) continue;
    const ids = realIdsOf(p);
    // Future-cycle advance remainder: pending cash with no lessons.
    if (['pending', 'not_yet'].includes(String(p.status || ''))
      && (Number(p.amountPaid) || 0) > 0 && ids.length === 0
      && (p.lessonDates || []).length === 0) continue;
    const net = getPaymentRecordNetRemaining(p);
    if (net <= 0) continue;
    let amount = net;
    if (ids.length > 0 && p.studentId) {
      const covered = coveredByStudent.get(p.studentId);
      const fresh = covered ? ids.filter(id => !covered.has(id)) : ids;
      if (fresh.length === 0) continue;
      amount = Math.round((net * fresh.length / ids.length) * 100) / 100;
      cover(p.studentId, fresh);
    }
    if (amount > 0) contributions.push({ record: p, amount });
  }
  return contributions;
};

export const isAdvanceCreditPaymentRecord = (p: PaymentRecord): boolean => {
  if (!p || p.deleted || p.status !== 'paid') return false;
  if (p.paymentType === 'advance_payment') return true;
  const hasRealLessonIds = Boolean(
    (p.lessonId && !p.lessonId.startsWith('virtual_')) ||
    (Array.isArray(p.lessonIds) && p.lessonIds.some(id => id && !id.startsWith('virtual_')))
  );
  if (p.paymentType || hasRealLessonIds) return false;
  return Boolean(
    p.bundleSize &&
    p.bundleSize > 0 &&
    p.notes?.includes('مقدم') &&
    !p.notes?.includes('تسوية') &&
    !p.notes?.includes('التسوية')
  );
};

/**
 * N11 (third-pass 2026-12-07): link lessons that were paid through another
 * record onto the student's advance-credit record(s), consuming the credit
 * once. Advance credit is re-derived from `bundleSize` on every computation
 * with no consumption tracking, so waived lessons paid elsewhere used to
 * re-apply the same credit to the next unpaid lessons. Only lessons dated
 * on/after the advance purchase can have been waived by it, and a lesson
 * already linked to any advance record is never linked twice. Lessons with
 * no date evidence are left unlinked rather than guessed.
 */
export const linkPaidLessonsToAdvanceCredit = (
  payments: PaymentRecord[],
  studentId: string,
  lessonIds: string[],
  lessons: Lesson[],
  wrapMutationFn: <T>(item: T) => T = (x) => x
): PaymentRecord[] => {
  const realIds = [...new Set((lessonIds || []).filter(id => id && !id.startsWith('virtual_')))];
  if (realIds.length === 0) return payments;
  const lessonById = new Map<string, Lesson>();
  (lessons || []).forEach(l => { if (l && l.id) lessonById.set(l.id, l); });
  const advanceRecs = payments
    .filter(p => p && p.studentId === studentId && isAdvanceCreditPaymentRecord(p))
    .slice()
    .sort((a, b) => String(a.paidDate || a.createdAt || '').localeCompare(String(b.paidDate || b.createdAt || '')));
  if (advanceRecs.length === 0) return payments;
  // A lesson already linked to any advance record of this student is
  // already consumed — never link it twice.
  const alreadyLinked = new Set<string>();
  advanceRecs.forEach(p => (p.lessonIds || []).forEach(id => { if (id && !id.startsWith('virtual_')) alreadyLinked.add(id); }));
  const unlinkedIds = realIds.filter(id => !alreadyLinked.has(id));
  if (unlinkedIds.length === 0) return payments;

  let remaining = [...unlinkedIds];
  const updates = new Map<string, string[]>();
  for (const adv of advanceRecs) {
    if (remaining.length === 0) break;
    const linkedCount = (adv.lessonIds || []).filter(id => id && !id.startsWith('virtual_')).length;
    const capacity = Math.max(0, (Number(adv.bundleSize) || 0) - linkedCount);
    if (capacity <= 0) continue;
    const advStart = normalizeDateToISO(adv.paidDate || adv.createdAt || '') || '';
    const take: string[] = [];
    const still: string[] = [];
    for (const id of remaining) {
      if (take.length >= capacity) { still.push(id); continue; }
      const lesson = lessonById.get(id);
      if (!lesson) { still.push(id); continue; }
      const lessonIso = normalizeDateToISO(lesson.date || '') || '';
      if (advStart && lessonIso && lessonIso < advStart) { still.push(id); continue; }
      // Group scope: another named group's lesson never consumes this
      // advance (a solo lesson may).
      if (adv.groupId && lesson.groupId && adv.groupId !== lesson.groupId) { still.push(id); continue; }
      take.push(id);
    }
    if (take.length > 0) updates.set(adv.id, [...(adv.lessonIds || []), ...take]);
    remaining = still;
  }
  if (updates.size === 0) return payments;
  return payments.map(p => updates.has(p.id)
    ? wrapMutationFn({ ...p, lessonIds: updates.get(p.id)! } as PaymentRecord)
    : p);
};

/**
 * Calculates prepaid/advance lesson credits for a student.
 */
export const getStudentAdvanceLessonCredits = (
  studentId: string,
  payments: PaymentRecord[],
  lessons: Lesson[],
  studentName?: string,
  student?: Student | null,
  // CROSS165-X8: current pricing heals bundleSize:0 advances here too
  // (advanceCreditCapacity) — the badge showed 0 remaining while the
  // due engine/portal already spent that cash on lessons.
  pricing?: { amountDue: number; cycleLength: number } | null
): { totalAdvanceLessons: number; usedLessons: number; remainingAdvanceLessons: number } => {
  const activePayments = (payments || []).filter(p =>
    p &&
    !p.deleted &&
    (p.studentId === studentId || (!!studentName && p.studentName === studentName)) &&
    p.status === 'paid'
  );
  // P2-13 (review 2026-12-15): earliest advance first, so a lesson ID
  // linked on several records is assigned to the FIRST of them.
  const advancePayments = activePayments
    .filter(isAdvanceCreditPaymentRecord)
    .slice()
    .sort((a, b) =>
      String(normalizeDateToISO(a.paidDate || a.createdAt || '') || a.paidDate || a.createdAt || '')
        .localeCompare(String(normalizeDateToISO(b.paidDate || b.createdAt || '') || b.paidDate || b.createdAt || '')) ||
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );

  const totalAdvanceLessons = advancePayments.reduce(
    (sum, p) => sum + advanceCreditCapacity(p, pricing), 0);
  if (totalAdvanceLessons <= 0) {
    return { totalAdvanceLessons: 0, usedLessons: 0, remainingAdvanceLessons: 0 };
  }

  const lessonById = new Map<string, Lesson>();
  (lessons || []).forEach(l => {
    if (l && l.id && !lessonById.has(l.id)) lessonById.set(l.id, l);
  });
  // A group lesson from before the student joined that group consumes
  // no credit (needs the student record; without it join dates are
  // unknown and the old behaviour stands for legacy callers).
  const isPreJoin = (lessonId: string): boolean => {
    const lesson = lessonById.get(lessonId);
    return Boolean(lesson && student && isLessonBeforeStudentJoinedGroup(lesson, student));
  };

  // Exclude lessons that are already paid by regular (non-advance) paid invoices or direct lesson payment
  const regularPaidLessonIds = new Set<string>();
  activePayments.forEach(p => {
    if (p.paymentType === 'advance_payment') return;
    if (p.lessonId && !p.lessonId.startsWith('virtual_')) regularPaidLessonIds.add(p.lessonId);
    (p.lessonIds || []).forEach(id => {
      if (id && !id.startsWith('virtual_')) regularPaidLessonIds.add(id);
    });
  });

  // N9-F8: group lessons carry no studentId, so they never counted as
  // used credit — the badge overstated the remaining credit. A group
  // lesson counts when it belongs to a group the advance was bought for
  // (the advance record's groupId), with the same attendance + date gates
  // calculateDuePaymentCycles applies. The advance group ids are hoisted
  // out of the per-lesson filter.
  const advanceGroupIds = new Set(
    advancePayments.map(p => p.groupId).filter((g): g is string => Boolean(g))
  );

  // N11 (third-pass 2026-12-07): lessons already linked onto an advance
  // record (paid through another record) have consumed the credit.
  // P2-13: a lesson ID linked more than once — within one record or
  // across records — consumes ONE credit, and a pre-join linked lesson
  // consumes none. Per-record buckets (tenth review P2): a lesson
  // consumes only an advance bought on/before it, in its group — never
  // pooled credit from a later purchase or another group.
  const linkedSeen = new Set<string>();
  const buckets = advancePayments.map(p => {
    let linkedHere = 0;
    (p.lessonIds || []).forEach(id => {
      if (!id || id.startsWith('virtual_') || linkedSeen.has(id)) return;
      linkedSeen.add(id);
      if (!isPreJoin(id)) linkedHere += 1;
    });
    return {
      capacity: Math.max(0, advanceCreditCapacity(p, pricing) - linkedHere),
      startIso: normalizeDateToISO(p.paidDate || p.createdAt || '') || '9999-99-99',
      groupId: p.groupId || ''
    };
  });
  const linkedAdvanceLessonCount = advancePayments.reduce(
    (sum, p, i) => sum + Math.max(0, advanceCreditCapacity(p, pricing) - buckets[i].capacity),
    0
  );

  // Count attended completed UNPAID lessons strictly for THIS student on or after the advance payment date.
  // P2-13: duplicate lesson rows count once, a linked lesson never also
  // counts as unlinked consumption, and a pre-join group lesson never
  // consumes credit.
  const seenLessonIds = new Set<string>();
  const completedLessons = (lessons || []).filter(l => {
    if (!l || !l.id || seenLessonIds.has(l.id)) return false;
    seenLessonIds.add(l.id);
    if (l.deleted) return false;
    if (l.status !== 'completed') return false;
    if (l.paymentStatus === 'exempted') return false;
    if (regularPaidLessonIds.has(l.id) || linkedSeen.has(l.id)) return false;
    if (student && isLessonBeforeStudentJoinedGroup(l, student)) return false;
    const sp = l.studentPayments?.[studentId];
    const repSp = l.report?.studentPayments?.[studentId] as any;
    if (
      sp?.paymentStatus === 'paid' ||
      (sp as any)?.status === 'paid' ||
      repSp?.paymentStatus === 'paid' ||
      repSp?.status === 'paid' ||
      (!l.groupId && (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid'))
    ) {
      return false;
    }
    const isOwnSoloLesson = l.studentId === studentId || (!!studentName && l.studentName === studentName);
    const isOwnGroupLesson = Boolean(l.groupId) && advanceGroupIds.has(l.groupId);
    if (!isOwnSoloLesson && !isOwnGroupLesson) return false;
    const att = l.report?.studentAttendance?.[studentId] || l.report?.attendanceStatus || 'present';
    if (att === 'absent') return false;
    return true;
  });

  let consumedUnlinked = 0;
  for (const l of [...completedLessons].sort(compareLessonsChronologically)) {
    const iso = normalizeDateToISO(l.date || '') || '';
    const bucket = buckets.find(b => b.capacity > 0 && iso && iso >= b.startIso &&
      !(b.groupId && l.groupId && b.groupId !== l.groupId));
    if (bucket) { bucket.capacity--; consumedUnlinked++; }
  }
  const usedLessons = Math.min(totalAdvanceLessons, linkedAdvanceLessonCount + consumedUnlinked);
  const remainingAdvanceLessons = Math.max(0, totalAdvanceLessons - usedLessons);

  return { totalAdvanceLessons, usedLessons, remainingAdvanceLessons };
};

/**
 * S8-59 (eighth review): which of a student's completed-but-unbilled
 * lessons stay BILLABLE after prepaid (advance) credit — the same
 * time-gated rule calculateDuePaymentCycles applies (H7/N11), for the
 * in-progress cycle list that used to `slice(remainingPrepaid)` off
 * the OLDEST lessons regardless of date, swallowing lessons completed
 * BEFORE the advance was bought. Credit only covers lessons dated
 * on/after the earliest unlinked advance purchase, in chronological
 * order, up to the credited count minus lessons already linked onto
 * an advance record and minus credit already consumed by post-purchase
 * lessons paid through another record (legacy waived-then-paid).
 * Candidates are returned in their given (chronological) order.
 */
export const applyAdvanceCreditCoverage = (
  studentId: string,
  payments: PaymentRecord[],
  allLessons: Lesson[],
  candidateLessons: Lesson[],
  // FIX165 (team29 P2): current pricing heals a bundleSize:0 advance
  // taken while no price was recorded — its cash buys whole lessons
  // at that price, exactly as calculateDuePaymentCycles derives it.
  pricing?: { amountDue: number; cycleLength: number }
): Lesson[] => {
  const activePayments = (payments || []).filter(p => p && !p.deleted);
  const advancePayments = activePayments.filter(p =>
    p.studentId === studentId && isAdvanceCreditPaymentRecord(p)
  );
  if (advancePayments.length === 0) return candidateLessons;
  const advanceLinkedIds = new Set<string>();
  advancePayments.forEach(p => (p.lessonIds || []).forEach(id => {
    if (id && !id.startsWith('virtual_')) advanceLinkedIds.add(id);
  }));
  // Per-record buckets (tenth review P2): credit covers only lessons
  // on/after THAT advance's purchase, in THAT advance's group — never
  // pooled by the earliest purchase across groups.
  interface Bucket { capacity: number; startIso: string; created: string; groupId: string }
  const buckets: Bucket[] = advancePayments
    .map(p => ({
      capacity: Math.max(0, advanceCreditCapacity(p, pricing)
        - (p.lessonIds || []).filter(id => id && !id.startsWith('virtual_')).length),
      startIso: normalizeDateToISO(p.paidDate || p.createdAt || '') || '9999-99-99',
      created: p.createdAt || p.paidDate || '',
      groupId: p.groupId || ''
    }))
    .filter(b => b.capacity > 0)
    .sort((a, b) => a.startIso.localeCompare(b.startIso) || a.created.localeCompare(b.created));
  if (buckets.length === 0) return candidateLessons;
  const consume = (lesson: Lesson, coveringCreated?: string): boolean => {
    const iso = normalizeDateToISO(lesson.date || '') || '';
    const bucket = buckets.find(b => b.capacity > 0 && iso && iso >= b.startIso &&
      !(b.groupId && lesson.groupId && b.groupId !== lesson.groupId) &&
      !(coveringCreated !== undefined && b.created && coveringCreated < b.created));
    if (!bucket) return false;
    bucket.capacity--;
    return true;
  };

  // Legacy consumption (mirrors the due-cycle N11 rule): a post-purchase
  // lesson already paid through another record — and therefore NOT in
  // the candidate list — consumed one credit. A covering record created
  // before the advance does not consume (billed before credit existed);
  // exempted lessons never consume.
  const candidateIds = new Set(candidateLessons.map(l => l.id));
  const lessonById = new Map<string, Lesson>();
  (allLessons || []).forEach(l => { if (l && l.id) lessonById.set(l.id, l); });
  const consumedIds = new Set<string>();
  const legacy: { lesson: Lesson; coveringCreated?: string }[] = [];
  activePayments.forEach(p => {
    if (p.studentId !== studentId || p.status !== 'paid') return;
    if (p.paymentType === 'advance_payment' || p.paymentType === 'exemption') return;
    [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
      .filter(id => id && !id.startsWith('virtual_'))
      .forEach(id => {
        if (candidateIds.has(id) || advanceLinkedIds.has(id) || consumedIds.has(id)) return;
        const lesson = lessonById.get(id);
        if (!lesson || lesson.deleted || lesson.status !== 'completed') return;
        if (lesson.paymentStatus === 'exempted') return;
        consumedIds.add(id);
        legacy.push({ lesson, coveringCreated: p.createdAt || p.paidDate || '' });
      });
  });
  // Lesson-level paid entries with no covering record (due-cycle parity).
  (allLessons || []).forEach(l => {
    if (!l || l.deleted || l.status !== 'completed' || candidateIds.has(l.id)) return;
    if (advanceLinkedIds.has(l.id) || consumedIds.has(l.id)) return;
    const entry: any = l.studentPayments?.[studentId] || l.report?.studentPayments?.[studentId];
    const entryPaid = entry?.paymentStatus === 'paid' || entry?.status === 'paid';
    const soloPaid = !l.groupId && l.studentId === studentId &&
      (l.paymentStatus === 'paid' || l.report?.paymentStatus === 'paid');
    if (!entryPaid && !soloPaid) return;
    if (entry?.paymentStatus === 'exempted' || entry?.status === 'exempted') return;
    consumedIds.add(l.id);
    legacy.push({ lesson: l });
  });
  // Allocate chronologically across legacy-paid and candidate lessons
  // together, so a later legacy lesson cannot steal an earlier
  // candidate's credit.
  const coveredCandidateIds = new Set<string>();
  [
    ...legacy.map(x => ({ ...x, candidate: false })),
    ...candidateLessons.map(lesson => ({ lesson, coveringCreated: undefined as string | undefined, candidate: true }))
  ]
    .sort((a, b) => compareLessonsChronologically(a.lesson, b.lesson))
    .forEach(({ lesson, coveringCreated, candidate }) => {
      if (consume(lesson, coveringCreated) && candidate) coveredCandidateIds.add(lesson.id);
    });
  return candidateLessons.filter(l => !coveredCandidateIds.has(l.id));
};

export interface AdvanceFifoAllocationInput {
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
  numberOfLessons: number;
  amount: number;
  accountId?: string;
  notes?: string;
  todayStr?: string;
  paymentId?: string;
}

export interface AdvanceFifoAllocationResult {
  updatedPayments: PaymentRecord[];
  fullySettledLessonIds: string[];
  allocatedToDebtAmount: number;
  excessAdvanceAmount: number;
  excessAdvanceLessons: number;
  advancePaymentRecord: PaymentRecord | null;
  primaryPaymentRecordId: string;
}

/**
 * P6: Allocates an advance payment across the student's oldest due/pending debts first (FIFO),
 * preserving any unpaid remainder on partially settled debts, and converting ONLY the excess
 * cash amount into prepaid advance lesson credit (`bundleSize` & `advanceAmount`).
 * Never deducts the same money from debt AND counts it again as advance lesson credit.
 */
export const allocateAdvancePaymentFifo = (
  input: AdvanceFifoAllocationInput,
  currentPayments: PaymentRecord[],
  students: Student[],
  groups: Group[],
  lessons: Lesson[],
  wrapMutationFn: <T>(item: T) => T = (x) => x
): AdvanceFifoAllocationResult => {
  const today = input.todayStr || formatLocalDate();
  const safeTotalAmount = Math.max(0, Math.round((Number(input.amount) || 0) * 100) / 100);
  // S8-60 (eighth review): a zero/negative "advance" is no payment at
  // all — it must not materialize due cycles into debt records, flip
  // any status, or create credit. Return the payments untouched.
  if (safeTotalAmount <= 0) {
    return {
      updatedPayments: currentPayments,
      fullySettledLessonIds: [],
      allocatedToDebtAmount: 0,
      excessAdvanceAmount: 0,
      excessAdvanceLessons: 0,
      advancePaymentRecord: null,
      primaryPaymentRecordId: input.paymentId || ''
    };
  }
  const student = students.find(s => s.id === input.studentId);
  const group = groups.find(g => g.id === (input.groupId || student?.groupId));
  // H7 (2026-12-06): advance credit is bought with MONEY at the RECORDED
  // per-lesson price — never by count. The old unit price (amount /
  // requestedLessons) let a small payment for N lessons credit all N
  // lessons, and the due computation then dropped N completed lessons from
  // billing. With no recorded price the cash buys 0 lessons now — no
  // phantom credit — but survives as future-cycle cash credit (P6
  // below) instead of stranding on a bundleSize:0 advance record.
  const effectiveAdvanceUnitPrice = student ? (getRealPricePerSession(student, group) ?? 0) : 0;

  // Materialize any due cycles that don't yet have an explicit PaymentRecord in currentPayments
  const currentDueCycles = calculateDuePaymentCycles(students, groups, lessons, currentPayments)
    .filter(c => c.studentId === input.studentId && (c.amountDue || 0) > 0);

  let workingPayments = [...currentPayments];
  const existingRecordIds = new Set(workingPayments.map(p => p.id));

  currentDueCycles.forEach((cycle, idx) => {
    if (!cycle.existingPaymentRecordId || !existingRecordIds.has(cycle.existingPaymentRecordId)) {
      // Determine earliest lesson date for deterministic FIFO sorting
      const cycleLessons = lessons
        .filter(l => cycle.lessonIds.includes(l.id))
        .sort(compareLessonsChronologically);
      const earliestDate = cycleLessons[0]?.date || today;
      const matId = cycle.existingPaymentRecordId || `pay_due_${input.studentId}_${cycleLessons[0]?.id || idx}_${Date.now()}`;
      if (!existingRecordIds.has(matId)) {
        existingRecordIds.add(matId);
        workingPayments.push(wrapMutationFn({
          id: matId,
          studentId: input.studentId,
          studentName: input.studentName || student?.name || 'Schüler',
          groupId: cycle.groupId || input.groupId,
          groupName: cycle.groupName || input.groupName,
          bundleSize: cycle.cycleLength,
          amountDue: cycle.originalAmountDue ?? cycle.amountDue,
          amountPaid: cycle.amountPaid ?? 0,
          discountAmount: cycle.discountAmount ?? 0,
          remainingBalance: cycle.amountDue,
          dueDate: earliestDate,
          status: 'pending',
          lessonDates: cycle.lessonDates,
          lessonIds: cycle.lessonIds,
          paymentType: cycle.cycleLength > 1 ? 'package_bundle' : 'lesson_fee',
          notes: 'استحقاق دورة مكتملة',
          createdAt: `${earliestDate}T00:00:00.000Z`
        } as PaymentRecord));
      }
    }
  });

  // Find all unpaid/pending/partial debt records for this student, sorted oldest-first (FIFO)
  // M41 (2026-12-06): the remaining debt is ALWAYS computed from the
  // record's own amounts (gross − paid − discount). A stored
  // remainingBalance is a cache that goes stale after a price change;
  // trusting it let FIFO over-allocate (new amountPaid above amountDue,
  // swallowing cash that should have become advance credit) or
  // under-allocate and leave debt unsettled. The allocation loop below
  // recomputes remainingBalance from the same formula on every write, so
  // the stored value is re-derived, never trusted.
  const getRecordRemainingDebt = (p: PaymentRecord): number => {
    const gross = Number(p.amountDue || 0);
    const paid = Number(p.amountPaid || 0);
    const discount = Number(p.discountAmount || 0);
    return Math.max(0, Math.round((gross - paid - discount) * 100) / 100);
  };

  const getRecordFifoSortKey = (p: PaymentRecord): string => {
    const realLessonIds = [
      ...(p.lessonIds || []),
      ...(p.lessonId ? [p.lessonId] : [])
    ].filter(id => id && !id.startsWith('virtual_'));
    if (realLessonIds.length > 0) {
      const matched = lessons
        .filter(l => realLessonIds.includes(l.id))
        .sort(compareLessonsChronologically);
      if (matched.length > 0) {
        return `${normalizeDateToISO(matched[0].date) || '9999-99-99'}_${matched[0].time || '00:00'}_${p.id}`;
      }
    }
    const isoDue = normalizeDateToISO(p.dueDate || '') || '9999-99-99';
    return `${isoDue}_${p.createdAt || ''}_${p.id}`;
  };

  const debtIndices = workingPayments
    .map((p, idx) => ({ p, idx, rem: getRecordRemainingDebt(p) }))
    .filter(({ p, rem }) => {
      if (!p || p.deleted || p.studentId !== input.studentId) return false;
      const st = String(p.status || '');
      if (st === 'paid' || st === 'exempted' || p.paymentType === 'exemption' || p.paymentType === 'advance_payment') {
        return false;
      }
      // Review 2026-12-15 P1-6: an orphan advance-remainder record
      // (pending, money already paid in, NO lessons) is future-cycle
      // credit, not a debt. Allocating FIFO cash to it flipped it
      // 'paid' with no lessons and the completed cycle then billed
      // in full again (double billing).
      const realIds = [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
        .filter(id => id && !id.startsWith('virtual_'));
      if (realIds.length === 0 && (Number(p.advanceAmount) || 0) > 0) return false;
      // All-cancelled record (2026-12-20): every real lesson cancelled
      // or deleted bills nothing — FIFO cash must not settle it (the
      // due computation already excludes it; this path paid it and
      // shrank the excess advance credit). Unknown ids (pruned
      // history) are not cancelled evidence.
      if (realIds.length > 0 && realIds.every(id => {
        const l = lessons.find(x => x.id === id);
        return Boolean(l && (l.deleted || l.status === 'cancelled'));
      })) return false;
      return rem > 0;
    })
    .sort((a, b) => getRecordFifoSortKey(a.p).localeCompare(getRecordFifoSortKey(b.p)));

  // Review21: overlapping/duplicate open records are ONE debt. Two
  // pending records billing the same lessons (or lessons already paid/
  // exempted through another record) each took FIFO cash, so one
  // advance settled the same cycle twice and the excess credit
  // shrank. Cap each record, oldest first, to its fresh-lesson share
  // (the P2-18 prorate every other surface applies); a fully covered
  // record takes nothing and is left untouched. Records with no real
  // lesson ids carry no overlap evidence and keep their full debt.
  const fifoCoveredLessonIds = new Set<string>();
  workingPayments.forEach(p => {
    if (!p || p.deleted || p.studentId !== input.studentId) return;
    if (p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption') {
      [...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
        .filter(id => id && !id.startsWith('virtual_'))
        .forEach(id => fifoCoveredLessonIds.add(id));
    }
  });
  // CrossB: a record already holding cash/discount for these lessons
  // claims them first in the cap — otherwise an older duplicate
  // pending record took the full advance while the partial record's
  // collected cash double-billed the same cycle (excess never credited).
  const capOrder = [...debtIndices].sort((a, b) =>
    ((Number(b.p.amountPaid) || 0) + (Number(b.p.discountAmount) || 0))
    - ((Number(a.p.amountPaid) || 0) + (Number(a.p.discountAmount) || 0)));
  for (const item of capOrder) {
    const realIds = [...new Set([...(item.p.lessonIds || []), ...(item.p.lessonId ? [item.p.lessonId] : [])]
      .filter(id => id && !id.startsWith('virtual_')))];
    if (realIds.length === 0) continue;
    const freshIds = realIds.filter(id => !fifoCoveredLessonIds.has(id));
    if (freshIds.length < realIds.length) {
      item.rem = Math.round((item.rem * freshIds.length / realIds.length) * 100) / 100;
    }
    freshIds.forEach(id => fifoCoveredLessonIds.add(id));
  }

  let remainingToAllocate = safeTotalAmount;
  let allocatedToDebtAmount = 0;
  const fullySettledLessonIds: string[] = [];
  let firstTouchedPaymentId = '';

  for (const item of debtIndices) {
    if (remainingToAllocate <= 0) break;
    const p = workingPayments[item.idx];
    const debtRem = item.rem;
    const applyAmount = Math.min(remainingToAllocate, debtRem);
    if (applyAmount <= 0) continue;

    remainingToAllocate = Math.max(0, Math.round((remainingToAllocate - applyAmount) * 100) / 100);
    allocatedToDebtAmount = Math.round((allocatedToDebtAmount + applyAmount) * 100) / 100;

    const prevPaid = Number(p.amountPaid || 0);
    const discount = Number(p.discountAmount || 0);
    const newPaid = Math.round((prevPaid + applyAmount) * 100) / 100;
    const newRem = Math.max(0, Math.round((Number(p.amountDue || 0) - discount - newPaid) * 100) / 100);
    const isNowFullyPaid = newRem === 0;

    if (!firstTouchedPaymentId) {
      firstTouchedPaymentId = p.id;
    }

    if (isNowFullyPaid) {
      const realIds = [
        ...(p.lessonIds || []),
        ...(p.lessonId ? [p.lessonId] : [])
      ].filter(id => id && !id.startsWith('virtual_'));
      realIds.forEach(id => {
        if (!fullySettledLessonIds.includes(id)) fullySettledLessonIds.push(id);
      });
    }

    workingPayments[item.idx] = wrapMutationFn({
      ...p,
      amountPaid: newPaid,
      remainingBalance: newRem,
      status: isNowFullyPaid ? 'paid' : 'partial',
      paidDate: isNowFullyPaid ? today : (p.paidDate || today),
      financeAccountId: input.accountId || p.financeAccountId,
      notes: isNowFullyPaid
        ? `${p.notes || ''} (تمت التسوية بنظام FIFO)`.trim()
        : `${p.notes || ''} (سداد جزئي بنظام FIFO: ${applyAmount})`.trim()
    } as PaymentRecord);
  }

  const excessAdvanceAmount = Math.max(0, Math.round((safeTotalAmount - allocatedToDebtAmount) * 100) / 100);
  // H7 (2026-12-06): the excess buys floor(excess / recorded per-lesson
  // price) lessons — nothing more. The old special case credited the full
  // requestedLessons whenever no existing debt was touched, regardless of
  // the amount paid, so a token payment waived whole lessons.
  const excessAdvanceLessons =
    excessAdvanceAmount <= 0 || effectiveAdvanceUnitPrice <= 0
      ? 0
      : Math.max(0, Math.floor((excessAdvanceAmount + 0.0001) / effectiveAdvanceUnitPrice));

  const finalPaymentId = input.paymentId || `pay_adv_${input.studentId}_${Date.now()}`;
  let advancePaymentRecord: PaymentRecord | null = null;

  // Tenth review P2: the cash remainder below one lesson's price
  // (excess 1000 at 400/lesson = 2 lessons + 200) used to strand on
  // the advance record forever — credit counts whole lessons only.
  // Split it onto a future-cycle record carrying the remainder as
  // already-paid money; calculateDuePaymentCycles links it to the
  // next full cycle and nets it off, and markCyclePaymentPaid
  // accumulates it.
  // Review 2026-12-16 P6: with NO price recorded the whole excess is
  // such cash credit — the old bundleSize:0 advance record discounted
  // no future cycle ever, so the parent was billed in full again once
  // a price was set. Carry it on the same future-cycle record
  // (amountDue 0 = price not set yet; due computation nets the cash
  // off the cycle gross once pricing exists, carrying any over-cover
  // into later cycles). No price is invented.
  const noPriceRecorded = effectiveAdvanceUnitPrice <= 0;
  const remainderCash = effectiveAdvanceUnitPrice > 0
    ? Math.max(0, Math.round((excessAdvanceAmount - excessAdvanceLessons * effectiveAdvanceUnitPrice) * 100) / 100)
    : excessAdvanceAmount;
  const pricingForRemainder = remainderCash > 0 && student ? getStudentCyclePricing(student, group) : null;
  const remainderRecord = pricingForRemainder
    && (pricingForRemainder.amountDue > remainderCash || (noPriceRecorded && pricingForRemainder.amountDue <= 0))
    ? wrapMutationFn({
        id: `${finalPaymentId}_rem`,
        studentId: input.studentId,
        studentName: input.studentName,
        groupId: input.groupId,
        groupName: input.groupName,
        amountDue: pricingForRemainder.amountDue,
        amountPaid: remainderCash,
        advanceAmount: remainderCash,
        remainingBalance: Math.max(0, Math.round((pricingForRemainder.amountDue - remainderCash) * 100) / 100),
        dueDate: today,
        paidDate: today,
        status: 'pending',
        paymentType: pricingForRemainder.cycleLength > 1 ? 'package_bundle' : 'lesson_fee',
        bundleSize: pricingForRemainder.cycleLength,
        financeAccountId: input.accountId,
        notes: noPriceRecorded
          ? `رصيد مقدم (${remainderCash}) يُخصم من الدورة القادمة عند تحديد السعر`
          : `رصيد مقدم متبقي (${remainderCash}) يُخصم من الدورة القادمة`,
        lessonDates: [],
        lessonIds: [],
        createdAt: new Date().toISOString()
      } as PaymentRecord)
    : null;
  const advanceCash = remainderRecord
    ? Math.max(0, Math.round((excessAdvanceAmount - remainderCash) * 100) / 100)
    : excessAdvanceAmount;

  // Create an advance_payment credit record ONLY if there is excess cash after FIFO debt allocation
  if (excessAdvanceAmount > 0 && advanceCash > 0) {
    advancePaymentRecord = wrapMutationFn({
      id: finalPaymentId,
      studentId: input.studentId,
      studentName: input.studentName,
      groupId: input.groupId,
      groupName: input.groupName,
      amountDue: advanceCash,
      amountPaid: advanceCash,
      advanceAmount: advanceCash,
      remainingBalance: 0,
      dueDate: today,
      paidDate: today,
      status: 'paid',
      paymentType: 'advance_payment',
      bundleSize: excessAdvanceLessons,
      financeAccountId: input.accountId,
      notes: allocatedToDebtAmount > 0
        ? `${input.notes || 'سداد حصص مقدماً'} (توزيع FIFO: ${allocatedToDebtAmount} للديون المستحقة، والرصيد المقدم المتبقي: ${excessAdvanceAmount} لعدد ${excessAdvanceLessons} حصص)`
        : (input.notes || `سداد حصص مقدماً (عدد ${excessAdvanceLessons} حصص)`),
      lessonDates: [`سداد مقدم (${excessAdvanceLessons} حصص)`],
      lessonIds: [],
      createdAt: new Date().toISOString()
    } as PaymentRecord);
    workingPayments = [advancePaymentRecord, ...workingPayments];
  }
  if (remainderRecord) {
    workingPayments = [remainderRecord, ...workingPayments];
    if (!advancePaymentRecord) advancePaymentRecord = remainderRecord;
  }

  return {
    updatedPayments: workingPayments,
    fullySettledLessonIds,
    allocatedToDebtAmount,
    excessAdvanceAmount,
    excessAdvanceLessons,
    advancePaymentRecord,
    primaryPaymentRecordId: advancePaymentRecord?.id || firstTouchedPaymentId || finalPaymentId
  };
};

/**
 * Recalculates pending/partial payment records when a group's package price changes,
 * preserving existing discounts (`discountAmount`) without dropping or double-subtracting them.
 */
/**
 * F5 (fourth-pass 2026-12-07): the overlap fallback in markCyclePaymentPaid
 * must never hijack a record whose lessons are a strict subset of the
 * target cycle when the incoming payment exceeds that record's own due —
 * e.g. a single-lesson record (400 due, paid) hijacked by a 1600
 * whole-cycle payment and re-settled at 1600/400 with all four lesson
 * ids. Pure: unit-tested in src/tests/fourthPassW3Payments.test.ts.
 */
export const shouldSkipFallbackPaymentMatch = (
  recordLessonIds: string[],
  targetLessonIds: string[],
  incomingAmount: number,
  recordAmountDue: number
): boolean => {
  const rec = new Set((recordLessonIds || []).filter(id => id && !id.startsWith('virtual_')));
  const tgt = new Set((targetLessonIds || []).filter(id => id && !id.startsWith('virtual_')));
  if (rec.size === 0 || rec.size >= tgt.size) return false;
  const isStrictSubset = [...rec].every(id => tgt.has(id));
  return isStrictSubset && (Number(incomingAmount) || 0) > (Number(recordAmountDue) || 0);
};

/**
 * F2 (fourth-pass 2026-12-07): mirror of what markCyclePaymentPaid wrote —
 * clear one student's lesson-level payment entry (top-level
 * studentPayments AND report.studentPayments) from the given lessons,
 * e.g. when a quick-toggle un-pay reopens the debt. Only entries that
 * read 'paid'/'partial' are cleared — an 'exempted' entry is never the
 * payment record's doing and is left alone. The lesson's aggregate
 * paymentStatus/amountPaid are recomputed from the remaining entries:
 * with no settled entry left the lesson is 'pending' again, so the
 * reopened lessons re-enter the unpaid pool instead of staying hidden
 * behind a stale 'paid' entry (which also wrongly consumed advance
 * credit). Lessons without the student's entry are returned by reference
 * (unchanged). Pure: unit-tested in src/tests/fourthPassW3Payments.test.ts.
 */
export const removeStudentPaymentFromLessons = (
  lessons: Lesson[],
  opts: { studentId: string; groupId?: string; lessonIds?: string[]; lessonDates?: string[] }
): Lesson[] => {
  const targetIds = new Set((opts.lessonIds || []).filter(id => id && !id.startsWith('virtual_')));
  const targetDates = new Set<string>();
  if (targetIds.size === 0) {
    (opts.lessonDates || []).forEach(dStr => {
      if (!dStr || typeof dStr !== 'string') return;
      const match = dStr.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
      if (match) targetDates.add(normalizeDateToISO(match[1]));
    });
  }
  const isSettledEntry = (sp: any): boolean =>
    sp?.paymentStatus === 'paid' || sp?.status === 'paid' ||
    sp?.paymentStatus === 'partial' || sp?.status === 'partial';
  return lessons.map(l => {
    const matchesId = targetIds.has(l.id);
    const matchesDate = targetIds.size === 0 && targetDates.size > 0 &&
      (l.studentId === opts.studentId || (Boolean(opts.groupId) && l.groupId === opts.groupId)) &&
      targetDates.has(normalizeDateToISO(l.date || ''));
    if (!matchesId && !matchesDate) return l;
    const entry: any = (l.studentPayments as any)?.[opts.studentId]
      || (l.report?.studentPayments as any)?.[opts.studentId];
    if (!isSettledEntry(entry)) return l;
    // R20-finance1: un-pay/refund IS the explicit unpaid mark. Deleting
    // the entry erased it and the offline-paid-by-rule fallback hid
    // the reopened debt everywhere. Write an explicit pending entry
    // (amountPaid 0, amountDue preserved from the settled entry —
    // never invented) in both maps.
    const pendingEntry = {
      ...(entry && typeof entry === 'object' ? entry : {}),
      studentId: opts.studentId,
      paymentStatus: 'pending',
      status: 'pending',
      amountPaid: 0,
      amount: 0,
      explicitUnpaid: true,
    };
    const strip = (entries: Record<string, any> | undefined): Record<string, any> | undefined => {
      if (!entries || !entries[opts.studentId]) return entries;
      return { ...entries, [opts.studentId]: { ...pendingEntry, ...(entries[opts.studentId]?.amountDue !== undefined ? { amountDue: entries[opts.studentId].amountDue } : {}) } };
    };
    const nextStudentPayments = strip(l.studentPayments as any);
    const nextReportStudentPayments = l.report ? strip(l.report.studentPayments as any) : undefined;
    // The report map mirrors the top-level map — count each student once.
    const sourceEntries = (nextStudentPayments ?? nextReportStudentPayments ?? {}) as Record<string, any>;
    const totalPaid = Math.round(Object.values(sourceEntries).reduce((sum: number, sp: any) => sum + (Number(sp?.amountPaid ?? sp?.amount ?? 0) || 0), 0) * 100) / 100;
    const anySettled = Object.values(sourceEntries).some((sp: any) =>
      sp?.paymentStatus === 'paid' || sp?.status === 'paid' ||
      sp?.paymentStatus === 'partial' || sp?.status === 'partial' ||
      sp?.paymentStatus === 'exempted' || sp?.status === 'exempted');
    const overallStatus: PaymentStatus = (totalPaid > 0 || anySettled) ? 'partial' : 'pending';
    return {
      ...l,
      paymentStatus: overallStatus,
      amountPaid: totalPaid,
      studentPayments: nextStudentPayments,
      report: l.report ? {
        ...l.report,
        paymentStatus: overallStatus,
        amountPaid: totalPaid,
        studentPayments: nextReportStudentPayments
      } : undefined
    } as Lesson;
  });
};

export const recalculatePendingPaymentsForGroupPriceChange = (
  payments: PaymentRecord[],
  groupId: string,
  groupStudentIds: Set<string>,
  effectivePrice: number,
  targetBundle: number,
  wrapMutationFn: <T>(item: T) => T = (x) => x
): { updatedPayments: PaymentRecord[]; changed: boolean } => {
  let changed = false;
  const updatedPayments = payments.map(p => {
    if (p.deleted || p.status === 'paid' || p.status === 'exempted' || p.paymentType === 'exemption' || p.paymentType === 'advance_payment') {
      return p;
    }
    const matchesGroup = p.groupId === groupId && (!p.studentId || groupStudentIds.has(p.studentId));
    const studentBelongsToGroup = Boolean(p.studentId && groupStudentIds.has(p.studentId) && (!p.groupId || p.groupId === groupId));
    if (!matchesGroup && !studentBelongsToGroup) return p;

    // F6 (fourth-pass 2026-12-07): only a record that covers a FULL
    // targetBundle may be repriced to the full package price. A
    // partial-bundle pending record (e.g. a prorated 2-of-4 cycle) keeps
    // its prorated amount — repricing it billed parents a full package
    // for two lessons — and its `Session n/m` labels stay as they are.
    // A record with no usable lesson ids cannot be shown to cover a full
    // bundle, so it is left untouched too.
    const recordRealIds = Array.from(new Set([
      ...(p.lessonIds || []),
      ...(p.lessonId ? [p.lessonId] : [])
    ].filter(id => id && !id.startsWith('virtual_'))));
    if (recordRealIds.length < targetBundle) {
      return p;
    }

    changed = true;
    const updatedDates = (p.lessonDates || []).map(d =>
      d.replace(/Session (\d+)\/(\d+)/g, `Session $1/${targetBundle}`)
    );
    const paid = Number(p.amountPaid || 0);
    const discount = Number(p.discountAmount || 0);
    // Review 2026-12-15 P2-10: a record covering TWO cycles (8 lessons
    // at bundle 4) reprices to two packages — the old code set it to
    // ONE package price and erased half the debt.
    const scaledPrice = Math.round(effectivePrice * (recordRealIds.length / targetBundle) * 100) / 100;
    const newRemainingBalance = Math.max(0, Math.round((scaledPrice - paid - discount) * 100) / 100);
    const nextStatus: PaymentRecord['status'] =
      newRemainingBalance === 0 && (paid > 0 || discount > 0)
        ? 'paid'
        : paid > 0
          ? 'partial'
          : p.status;

    return wrapMutationFn({
      ...p,
      bundleSize: recordRealIds.length,
      amountDue: scaledPrice,
      discountAmount: discount > 0 ? discount : p.discountAmount,
      remainingBalance: newRemainingBalance,
      status: nextStatus,
      lessonDates: updatedDates
    } as PaymentRecord);
  });

  return { updatedPayments, changed };
};

