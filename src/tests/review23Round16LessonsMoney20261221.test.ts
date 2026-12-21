/** Review23 round16 lessons+money. Run: TZ=Africa/Cairo npx tsx src/tests/review23Round16LessonsMoney20261221.test.ts */
import assert from 'node:assert/strict';
import {
  isHistoricalOrLockedLesson, resolveDefaultGrade, shouldRetainLessonInActiveWindow,
} from '../utils/lessonUtils';
import {
  calculateMonthlyIncomeForecast, getPaymentRecordNetRemaining,
  getReportUnpaidContributions, hasExplicitCustomStudentPlan,
  getStudentCyclePricing, hasExplicitStudentPrice, isAdvanceCreditPaymentRecord, isPaymentRecordDueBy,
} from '../utils/paymentUtils';
import {
  calculateStudentDueBannerTotals, computeStudentPaymentGains,
  financeAccountTypeCurrencyLock, getFinanceAccountDeletionImpact,
  resolveInstallmentNextDueDateAfterEdit,
} from '../services/financeService';

let n = 0; const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };

// --- Historical lock: a capitalised Scheduled future auto lesson read
// locked, so sweeps/regeneration could never replace its stale slot. ---
eq(isHistoricalOrLockedLesson({ status: ' Scheduled ', date: '2027-01-10', time: '17:00' }, '2026-12-21'), false, 'capitalised scheduled future not locked');
eq(isHistoricalOrLockedLesson({ status: 'Completed', date: '2027-01-10', time: '17:00' }, '2026-12-21'), true, 'capitalised completed still locked');

// --- Active-window retention: a capitalised Completed unpaid lesson
// was evicted (due hidden); a capitalised Exempted one retained. ---
eq(shouldRetainLessonInActiveWindow(
  { id: 'x', date: '2026-09-01', status: 'Completed', amountDue: 400, amountPaid: 0, studentId: 's1' } as any,
  '2026-10-22', '2025-12-21', [{ id: 's1', name: 'S', pricePerLesson: 400 }] as any, []),
  true, 'capitalised completed unpaid retained');
eq(shouldRetainLessonInActiveWindow(
  { id: 'y', date: '2026-09-01', status: 'completed', paymentStatus: ' Exempted ', amountDue: 400, amountPaid: 0 } as any,
  '2026-10-22', '2025-12-21', [], []),
  false, 'capitalised exempted evicted');

// --- Default grade: a capitalised Archived group's grade won over
// the teacher's live class (round13 fixed lowercase archived only). ---
eq(resolveDefaultGrade([{ grade: 'B1', status: ' Archived ' }, { grade: 'A2' }] as any), 'A2', 'capitalised archived group grade ignored');

// --- Due-by: capitalised Paid/Exempted/Not_Yet counted as due now,
// inflating the reports remaining total. ---
eq(isPaymentRecordDueBy({ status: ' Paid ', dueDate: '2026-12-01' } as any, '2026-12-21'), false, 'capitalised paid not due');
eq(isPaymentRecordDueBy({ status: 'Exempted', dueDate: '2026-12-01' } as any, '2026-12-21'), false, 'capitalised exempted not due');
eq(isPaymentRecordDueBy({ status: ' Not_Yet ', dueDate: '2026-12-01' } as any, '2026-12-21'), false, 'capitalised not_yet not due');
eq(isPaymentRecordDueBy({ status: ' Pending ', dueDate: '2026-12-01' } as any, '2026-12-21'), true, 'capitalised pending still due');

// --- Reports unpaid: capitalised Paid coverage did not prorate,
// capitalised Advance_Payment billed as debt, capitalised Archived
// student's debt resurrected. ---
const pend = { id: 'p1', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0, lessonIds: ['l1', 'l2'] } as any;
eq(getReportUnpaidContributions(
  [pend, { id: 'p2', studentId: 's1', status: 'Paid', amountDue: 200, amountPaid: 200, lessonIds: ['l1'] } as any],
  [{ id: 's1' }] as any, '2026-12-21')[0]?.amount, 200, 'capitalised paid coverage prorates reports unpaid');
eq(getReportUnpaidContributions(
  [{ ...pend, paymentType: ' Advance_Payment ' }], [{ id: 's1' }] as any, '2026-12-21').length,
  0, 'capitalised advance type not reports debt');
eq(getReportUnpaidContributions([pend], [{ id: 's1', status: ' Archived ' }] as any, '2026-12-21').length,
  0, 'capitalised archived student no reports debt');

// --- Forecast / advance credit / explicit price plan variants. ---
eq(calculateMonthlyIncomeForecast(
  [{ id: 'c1', status: ' Due ', amountDue: 400, lessonDates: ['07.11.2026 (Session 4/4)'], studentId: 's1' }] as any,
  new Date(2026, 11, 21))[0]?.totalAmount, 400, 'capitalised due cycle forecast');
eq(isAdvanceCreditPaymentRecord({ status: 'Paid', paymentType: ' Advance_Payment ' } as any), true, 'capitalised advance credit recognised');
eq(isAdvanceCreditPaymentRecord({ status: ' Paid ', bundleSize: 2, notes: 'دفع مقدم' } as any), true, 'capitalised paid advance notes recognised');
eq(hasExplicitStudentPrice({ paymentPlan: ' Custom_Bundle ', customBundlePrice: 1600 } as any), true, 'capitalised custom bundle price explicit');
eq(getStudentCyclePricing(
  { paymentPlan: ' Custom_Bundle ', customBundlePrice: 1600, bundleSize: 4 } as any,
  { sessionCount: 4, monthlyPackagePrice: 2000 } as any).amountDue, 1600, 'capitalised custom bundle override beats group price');
eq(getStudentCyclePricing(
  { paymentPlan: ' Per_Lesson ', pricePerLesson: 400 } as any).cycleLength, 1, 'capitalised per-lesson plan cycle 1');

// --- Boolean is not money/plan (round12/13 pricing parity): a boolean
// custom price invented a custom plan; boolean paid/discount shaved
// the net remaining. ---
eq(hasExplicitCustomStudentPlan({ customBundlePrice: true } as any, '4_lessons', 4), false, 'boolean custom price no custom plan');
eq(hasExplicitCustomStudentPlan({ customBundlePrice: '1600' } as any, '4_lessons', 4), true, 'string custom price still custom plan');
eq(getPaymentRecordNetRemaining({ amountDue: 400, amountPaid: true, discountAmount: true } as any), 400, 'boolean paid/discount not money');
eq(getPaymentRecordNetRemaining({ amountDue: 400, amountPaid: '100', discountAmount: '50' } as any), 250, 'string paid/discount still money');

// --- Due banner: capitalised Pending standalone invisible;
// capitalised Paid coverage did not prorate the standalone share. ---
eq(calculateStudentDueBannerTotals([], [
  { id: 'p1', studentId: 's1', status: ' Pending ', amountDue: 400, amountPaid: 0, lessonIds: ['l1'] } as any,
]).totalAmountDueFromStudents, 400, 'capitalised pending in due banner');
eq(calculateStudentDueBannerTotals([], [
  { id: 'p1', studentId: 's1', status: 'pending', amountDue: 400, amountPaid: 0, lessonIds: ['l1', 'l2'] } as any,
  { id: 'p2', studentId: 's1', status: 'Paid', amountDue: 200, amountPaid: 200, lessonIds: ['l1'] } as any,
]).totalAmountDueFromStudents, 200, 'capitalised paid coverage prorates banner');

// --- Gains: capitalised Paid cash invisible; capitalised Exemption
// counted as collected cash. ---
eq(computeStudentPaymentGains(
  [{ id: 'p', status: ' Paid ', amountPaid: 400, paidDate: '2026-12-21' }] as any, '2026-12-21').dailyTotal,
  400, 'capitalised paid gains counted');
eq(computeStudentPaymentGains(
  [{ id: 'p', status: 'paid', paymentType: ' Exemption ', amountPaid: 400, paidDate: '2026-12-21' }] as any, '2026-12-21').dailyTotal,
  0, 'capitalised exemption gains excluded');

// --- Installment edit / account lock / deletion impact: capitalised
// Completed plan re-anchored on edit and locked/counted as live;
// capitalised Archived group locked the account. ---
eq(resolveInstallmentNextDueDateAfterEdit(
  { firstDueDate: '2026-01-31', frequency: 'monthly', nextDueDate: '2026-03-31', paidInstallments: 2, status: ' Completed ' } as any,
  '2026-02-28', 'monthly'), '2026-03-31', 'capitalised completed installment keeps next due');
const lock = financeAccountTypeCurrencyLock('acc1', [], [],
  [{ status: ' Completed ', accountId: 'acc1' }] as any, 'other',
  [{ defaultFinanceAccountId: 'acc1', status: ' Archived ' }] as any);
eq(lock.installmentCount, 0, 'capitalised completed installment does not lock');
eq(lock.groupCount, 0, 'capitalised archived group does not lock');
eq(lock.locked, false, 'nothing live locks account');
eq(getFinanceAccountDeletionImpact(
  { id: 'acc1', currentBalance: 0 } as any, [], [],
  [{ status: 'Completed', accountId: 'acc1' }] as any).installmentCount,
  0, 'capitalised completed installment no deletion impact');

console.log(`review23Round16LessonsMoney: ${n} assertions passed`);
