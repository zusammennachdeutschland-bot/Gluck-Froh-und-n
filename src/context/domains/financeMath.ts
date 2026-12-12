/**
 * Pure payment-record math — extracted verbatim from AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Unit-tested in
 * src/tests/cyclePaymentFixes.test.ts and friends; re-exported
 * from src/context/AppContext.tsx so existing imports keep working.
 */

import { AICertificateBackground, AccentColor, ActiveLessonSession, AppLanguage, AttendanceStatus, BackupData, BackupIntegrityReport, CertificateRecord, Complaint, FinanceAccount, FinanceCategory, FinanceInstallment, FinanceNotification, FinanceRecurring, FinanceTransaction, GrainRecordingMatch, Group, GroupWeeklySession, HodGermanStudent, HomeworkStatus, InspirationDisplayMethod, InspirationFrequency, InspirationMessage, InspirationSettings, InspirationSource, Lesson, LessonReport, LessonStatus, NotificationItem, NotificationSettings, P2pHostStartResult, PaymentPlanType, PaymentRecord, PaymentStatus, PendingOutboxSummary, PresenceRoomState, PurgedRecordTombstone, RecentlyDeletedData, ScheduledNotificationItem, SchoolNote, Student, StudentActionPlan, StudentDocument, StudentPaymentDetail, SyncCycleReport, SyncHistoryEntry, SyncStatus, TeacherProfile, TeacherSettingsRecord, TodoItem, VisitRecord, ZoomMeetingHistory, ZoomMeetingRecord } from '../../types';
// ---------------------------------------------------------------------------
// F-P1-4 / F-P1-5 — payment-record amount helpers (pure; unit-tested in
// src/tests/cyclePaymentFixes.test.ts). A payment record is 'paid' ONLY when
// nothing remains due: any positive amount paid against a positive remaining
// balance is 'partial', never 'paid'. Marking one lesson of a cycle paid
// must therefore leave the cycle partial with the rest still due.
// ---------------------------------------------------------------------------

export const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;

/** Remaining balance of a payment record, never below zero. */

export const computePaymentRemainingBalance = (amountDue: number, amountPaid: number, discountAmount?: number): number =>
  Math.max(0, round2((Number(amountDue) || 0) - (Number(amountPaid) || 0) - (Number(discountAmount) || 0)));

/** Derive a payment record's status from its amounts — never from the status a caller asked for. */

export const derivePaymentRecordStatus = (amountPaid: number, amountDue: number, discountAmount?: number): PaymentStatus => {
  const paid = round2(amountPaid);
  const remaining = computePaymentRemainingBalance(amountDue, paid, discountAmount);
  // F10 (fourth-pass 2026-12-07): a record with no money moved, no price
  // and no discount is NOT paid — it is a fee-not-set record. The old
  // `remaining <= 0` rule returned 'paid' for the 0/0/0 case, so cancelling
  // one lesson of a 0-due multi-lesson record flipped it to paid 0/0 and
  // the surviving lesson could never be billed again. A discount that
  // settles the due (discount > 0) still counts as an explicit exemption.
  if (remaining <= 0) {
    if (paid === 0 && (Number(amountDue) || 0) === 0 && (Number(discountAmount) || 0) === 0) return 'pending';
    return 'paid';
  }
  if (paid > 0) return 'partial';
  return 'pending';
};

/**
 * F-P1-4: apply one lesson's payment to a record that may already cover
 * other lessons of the same cycle. The lesson's previous contribution is
 * swapped out for the new amount instead of being added on top, so paying
 * a second lesson accumulates (600 + 600 = 1200 of 2400) while re-saving
 * an already-paid lesson is a no-op and correcting the amount adjusts the
 * total instead of double-counting it.
 */

export const applyLessonPaymentToRecord = (prevAmountPaid: number, prevLessonContribution: number, newLessonPayment: number): number =>
  Math.max(0, round2(round2(prevAmountPaid) - round2(prevLessonContribution) + round2(newLessonPayment)));

/** F-P1-5: take one lesson's contribution back out of a record's collected amount (un-pay / cancel). Never below zero. */

export const removeLessonPaymentFromRecord = (prevAmountPaid: number, lessonContribution: number): number =>
  Math.max(0, round2(round2(prevAmountPaid) - round2(lessonContribution)));

/**
 * Push 17 — one lesson = one payment record. Find ANY existing payment
 * record for a student that already contains a lesson — even if already
 * 'paid' (the report-save open-cycle lookup only sees unpaid records, so
 * a settled cycle was invisible and every re-save minted a twin record).
 * Deleted records never count: a deleted record is not a billing. The
 * caller decides what to do with the hit — an 'exempted' record must be
 * left untouched, never re-billed.
 */

export const findAlreadyBilledPaymentRecord = (
  payments: Array<PaymentRecord | undefined | null>,
  studentId: string,
  lessonId: string
): PaymentRecord | undefined =>
  payments.find((p): p is PaymentRecord =>
    !!p && !p.deleted && p.studentId === studentId &&
    ((p.lessonIds || []).includes(lessonId) || p.lessonId === lessonId)
  );

export interface IncomeReversalAction {
  id: string;
  action: 'delete' | 'update';
  /** New amount for an 'update' action (tx shrunk by the reversed remainder). */
  amount?: number;
}

/**
 * N7 (review 2026-12-07): options for importBackupFile.
 * replaceLessonsAndPayments restores lessons/payments with the simple
 * restore's REPLACE semantics (the backup's collection IS the
 * collection) instead of the default merge (newer local records win).
 * Used by the automatic-snapshot restore, which otherwise could never
 * undo a bad edit made after the snapshot.
 */

export const planIncomeReversal = (
  transactions: { id: string; amount: number }[],
  amountToReverse: number
): IncomeReversalAction[] => {
  let remaining = round2(amountToReverse);
  const actions: IncomeReversalAction[] = [];
  if (remaining <= 0) return actions;
  for (const tx of transactions) {
    if (remaining <= 0) break;
    const txAmount = round2(tx.amount);
    if (txAmount <= 0) continue;
    if (txAmount <= remaining) {
      actions.push({ id: tx.id, action: 'delete' });
      remaining = round2(remaining - txAmount);
    } else {
      actions.push({ id: tx.id, action: 'update', amount: round2(txAmount - remaining) });
      remaining = 0;
    }
  }
  return actions;
};

/**
 * P1-2 (re-review 2026-12-01): resolve the price a partial group update
 * stamps onto the stored group — NEVER invent one. A price-less group
 * stays price-less (0), so isGroupMissingPricing keeps flagging it and
 * Finance/portal never charge a number Abdo never set ("صفر وأنا أكتب
 * السعر بنفسي"). The per-lesson branch already fell back to 0; the
 * package branch fell back to 1200 via the nullish operator — the 9th
 * AppContext site the games5 patch missed because it only swept the
 * `|| 1200` forms. Any partial update (e.g. reactivating an archived
 * group, saving a WhatsApp link) used to stamp the invented 1200 into
 * stored data.
 * Pure: testable without a React/DOM harness.
 */

export const resolveGroupUpdatePrice = (
  isPerLesson: boolean,
  updates: { pricePerSession?: number; monthlyPackagePrice?: number },
  existingGroup: { pricePerSession?: number; monthlyPackagePrice?: number }
): number =>
  isPerLesson
    ? (updates.pricePerSession ?? existingGroup.pricePerSession ?? updates.monthlyPackagePrice ?? existingGroup.monthlyPackagePrice ?? 0)
    : (updates.monthlyPackagePrice ?? existingGroup.monthlyPackagePrice ?? 0);

/**
 * F-P1-5(b): derive a group lesson's overall payment status from the
 * per-student entries that remain — never from the stale lesson-level
 * paymentStatus. Un-marking one student of a fully-paid group leaves
 * 'partial' (or 'pending' when nobody remains paid), never 'paid'.
 * Students with no entry count as unpaid.
 */

export const deriveGroupLessonPaymentStatus = (
  studentPayments: Record<string, { paymentStatus?: PaymentStatus; status?: PaymentStatus } | undefined>,
  groupStudentIds: string[]
): PaymentStatus => {
  if (groupStudentIds.length === 0) return 'pending';
  const paidCount = groupStudentIds.filter(id => {
    const sp = studentPayments[id];
    // S8-99: an exempted entry is settled — it must not keep the group
    // lesson 'partial' forever.
    return sp?.paymentStatus === 'paid' || sp?.status === 'paid'
      || sp?.paymentStatus === 'exempted' || sp?.status === 'exempted';
  }).length;
  if (paidCount === groupStudentIds.length) return 'paid';
  if (paidCount > 0) return 'partial';
  return 'pending';
};

/**
 * N9-F1: exempt ONE student from ONE lesson of a cycle. Pure helper —
 * unit-tested in src/tests/ninthFFinance.test.ts. For a SHARED group
 * lesson (more than one active student in the group) only that student's
 * entries are exempted and the overall status is re-derived via
 * deriveGroupLessonPaymentStatus — the lesson-level amountDue/amountPaid
 * are NEVER zeroed, or every other student's fee is wiped with them
 * (S8-18 fixed exactly this spillover for exemptSingleLesson only).
 * A solo lesson (or a group with no other active student) is exempted
 * wholesale, as before.
 */

export const applyCycleExemptionToLesson = (
  lesson: Lesson,
  studentId: string,
  groupStudentIds: string[]
): Lesson => {
  const clearStudentEntry = (entries: Record<string, any> | undefined) => {
    if (!entries || !studentId || !entries[studentId]) return entries;
    return {
      ...entries,
      [studentId]: {
        ...entries[studentId],
        paymentStatus: 'exempted' as const,
        amountPaid: 0,
        amountDue: 0
      }
    };
  };
  const updatedStudentPayments = clearStudentEntry(lesson.studentPayments as any);
  const updatedReportStudentPayments = clearStudentEntry(lesson.report?.studentPayments as any);
  const anyReportEntryStillPaid = updatedReportStudentPayments
    ? Object.values(updatedReportStudentPayments).some((sp: any) => sp?.paymentStatus === 'paid' || sp?.status === 'paid')
    : false;
  const reportTotalPaid = updatedReportStudentPayments
    ? Object.values(updatedReportStudentPayments).reduce((sum: number, sp: any) => sum + (Number(sp?.amountPaid ?? sp?.amount ?? 0) || 0), 0)
    : 0;
  if (lesson.groupId && groupStudentIds.length > 1) {
    return {
      ...lesson,
      paymentStatus: deriveGroupLessonPaymentStatus(updatedStudentPayments as any, groupStudentIds),
      studentPayments: updatedStudentPayments,
      report: lesson.report ? {
        ...lesson.report,
        paymentStatus: deriveGroupLessonPaymentStatus((updatedReportStudentPayments || {}) as any, groupStudentIds),
        amountPaid: anyReportEntryStillPaid ? reportTotalPaid : 0,
        studentPayments: updatedReportStudentPayments
      } : undefined
    } as Lesson;
  }
  return {
    ...lesson,
    paymentStatus: 'exempted' as PaymentStatus,
    amountDue: 0,
    amountPaid: 0,
    studentPayments: updatedStudentPayments,
    report: lesson.report ? {
      ...lesson.report,
      paymentStatus: anyReportEntryStillPaid ? lesson.report.paymentStatus : 'exempted',
      amountPaid: anyReportEntryStillPaid ? reportTotalPaid : 0,
      studentPayments: updatedReportStudentPayments
    } : undefined
  } as Lesson;
};

/**
 * F-P2-8: fields stripped from a lesson report when the lesson is
 * cancelled, so the cancelled lesson contributes nothing — no grades, no
 * per-student performance, no homework, no attendance, no per-student
 * payment entries. Teacher notes survive (they carry the cancel note) and
 * are set separately by the caller.
 */