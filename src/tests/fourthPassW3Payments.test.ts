import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { derivePaymentRecordStatus } from '../context/AppContext';
import {
  shouldSkipFallbackPaymentMatch,
  removeStudentPaymentFromLessons,
  recalculatePendingPaymentsForGroupPriceChange
} from '../utils/paymentUtils';
import {
  calculateStudentDueBannerTotals,
  recomputeInstallmentRemainingAmount,
  installmentBookAmount
} from '../services/financeService';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { advanceDueDateByFrequency } from '../utils/timeUtils';
import type { Lesson, PaymentRecord } from '../types';

// Fourth-pass fix batch, worker W3 — payment-corruption cluster + finance lows:
//   F2  quick-toggle un-pay leaves stale lesson-level 'paid' entries
//   F5  markCyclePaymentPaid fallback hijacks a single-lesson paid record
//   F6  group price change reprices partial-bundle pending records
//   F10 cancelling one lesson of a 0-due record flips it to 'paid' 0/0
//   F16 installment last payment over/under-charges; edit leaves remainder stale
//   F17 investment monthly contribution skips February; yearly Feb 29 -> Mar 1
//   F18 due-banner totals miss due/overdue/pending records
// Run with:
//   npx tsx src/tests/fourthPassW3Payments.test.ts

console.log('--- Running Fourth-Pass W3 Payment Fixes Tests (F2/F5/F6/F10/F16/F17/F18) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// ---------------------------------------------------------------- F2
check('F2: clearing one student keeps the other student paid and the lesson partial', () => {
  const paidEntry = (id: string) => ({ studentId: id, paymentStatus: 'paid' as const, amountPaid: 400, amountDue: 400 });
  const lesson = {
    id: 'l1', groupId: 'g1', date: '2026-12-05', status: 'completed',
    paymentStatus: 'paid', amountPaid: 800,
    studentPayments: { stA: paidEntry('stA'), stB: paidEntry('stB') },
    report: {
      paymentStatus: 'paid', amountPaid: 800,
      studentPayments: { stA: paidEntry('stA'), stB: paidEntry('stB') }
    }
  } as unknown as Lesson;
  const other = { id: 'l2', groupId: 'g1', date: '2026-12-06', status: 'completed' } as unknown as Lesson;

  const next = removeStudentPaymentFromLessons([lesson, other], { studentId: 'stA', groupId: 'g1', lessonIds: ['l1'] });
  assert.notEqual(next[0], lesson, 'the cleared lesson must be a new object');
  assert.equal(next[1], other, 'an untouched lesson must keep its reference');
  // R20-finance1: explicit pending entry (not deletion) so offline-paid-
  // by-rule cannot hide the reopened debt.
  assert.equal(next[0].studentPayments?.['stA']?.paymentStatus, 'pending');
  assert.equal(next[0].studentPayments?.['stA']?.amountPaid, 0);
  assert.equal(next[0].studentPayments?.['stA']?.amountDue, 400);
  assert.equal((next[0].studentPayments?.['stA'] as any)?.explicitUnpaid, true);
  assert.equal((next[0].report?.studentPayments as any)?.['stA']?.paymentStatus, 'pending');
  assert.equal((next[0].report?.studentPayments as any)?.['stA']?.amountPaid, 0);
  assert.equal((next[0].studentPayments as any)?.['stB']?.paymentStatus, 'paid', 'the other student stays paid');
  assert.equal(next[0].paymentStatus, 'partial', 'lesson drops back to partial, not paid');
  assert.equal(next[0].amountPaid, 400, 'aggregate amount is the remaining student only');
  assert.equal(next[0].report?.paymentStatus, 'partial');
  assert.equal(next[0].report?.amountPaid, 400);
});

check('F2: clearing the only student reopens the lesson as pending with 0 paid', () => {
  const lesson = {
    id: 'l1', date: '2026-12-05', status: 'completed', studentId: 'stA',
    paymentStatus: 'paid', amountPaid: 400,
    studentPayments: { stA: { studentId: 'stA', paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } },
    report: {
      paymentStatus: 'paid', amountPaid: 400,
      studentPayments: { stA: { studentId: 'stA', paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } }
    }
  } as unknown as Lesson;
  const next = removeStudentPaymentFromLessons([lesson], { studentId: 'stA', lessonIds: ['l1'] });
  assert.equal(next[0].paymentStatus, 'pending');
  assert.equal(next[0].amountPaid, 0);
  assert.equal(next[0].studentPayments?.['stA']?.paymentStatus, 'pending', 'R20: explicit pending, not {}');
  assert.equal(next[0].studentPayments?.['stA']?.amountDue, 400);
  assert.equal((next[0].report?.studentPayments as any)?.['stA']?.paymentStatus, 'pending');
});

check('F2: an exempted entry is never cleared, and a lesson without the entry is untouched', () => {
  const exemptLesson = {
    id: 'l1', date: '2026-12-05', status: 'completed', studentId: 'stA',
    paymentStatus: 'exempted', amountPaid: 0,
    studentPayments: { stA: { studentId: 'stA', paymentStatus: 'exempted', amountPaid: 0, amountDue: 0 } }
  } as unknown as Lesson;
  const plainLesson = { id: 'l2', date: '2026-12-06', status: 'completed' } as unknown as Lesson;
  const next = removeStudentPaymentFromLessons([exemptLesson, plainLesson], { studentId: 'stA', lessonIds: ['l1', 'l2'] });
  assert.equal(next[0], exemptLesson, 'exempted entry must survive');
  assert.equal(next[1], plainLesson, 'lesson without the entry must survive');
});

check('F2: with no lesson ids the date fallback clears the matching lesson', () => {
  const lesson = {
    id: 'l1', date: '2026-12-05', status: 'completed', studentId: 'stA',
    paymentStatus: 'paid', amountPaid: 400,
    studentPayments: { stA: { studentId: 'stA', paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } }
  } as unknown as Lesson;
  const next = removeStudentPaymentFromLessons([lesson], { studentId: 'stA', lessonIds: [], lessonDates: ['05/12/2026 (Session 1/4)'] });
  assert.equal(next[0].paymentStatus, 'pending', 'date-matched lesson must be cleared');
  assert.equal(next[0].amountPaid, 0);
});

check('F2 wiring: toggleQuickPaymentStatus clears lesson entries on un-pay (after the write lands)', () => {
  const appCtx = read('src/context/AppContext.tsx');
  assert.ok(appCtx.includes('pendingLessonClear = {'), 'un-pay must stage the lesson clear');
  assert.ok(appCtx.includes('removeStudentPaymentFromLessons(prevLessons, clear)'), 'the clear must run through the lessons storage updater');
  assert.ok(appCtx.includes('updateFullLessonsStorage, updateFullPaymentsStorage, wrapMutation]'), 'toggle deps must include the lessons storage updater');
});

// ---------------------------------------------------------------- F5
check('F5: strict-subset record is skipped when the incoming payment exceeds its due', () => {
  assert.equal(shouldSkipFallbackPaymentMatch(['l1'], ['l1', 'l2', 'l3', 'l4'], 1600, 400), true);
  assert.equal(shouldSkipFallbackPaymentMatch(['l1'], ['l1', 'l2', 'l3', 'l4'], 400, 400), false, 'at-or-below due the fallback may still match');
  assert.equal(shouldSkipFallbackPaymentMatch(['l1'], ['l1', 'l2', 'l3', 'l4'], 300, 400), false);
  assert.equal(shouldSkipFallbackPaymentMatch(['l1', 'l2'], ['l1', 'l2'], 1600, 400), false, 'equal sets are the exact match, not the fallback');
  assert.equal(shouldSkipFallbackPaymentMatch(['l1', 'l2', 'l3', 'l4'], ['l1', 'l2'], 1600, 400), false, 'a superset is not a strict subset');
  assert.equal(shouldSkipFallbackPaymentMatch([], ['l1', 'l2'], 1600, 400), false, 'no ids, no hijack to skip');
  assert.equal(shouldSkipFallbackPaymentMatch(['virtual_1'], ['l1', 'l2'], 1600, 400), false, 'virtual ids do not count');
});

check('F5 wiring: fallback guard + paid-record cap + prorate record id', () => {
  const appCtx = read('src/context/AppContext.tsx');
  assert.ok(appCtx.includes('shouldSkipFallbackPaymentMatch(recordRealIds(p), [...targetIds], data.amountPaid, p.amountDue)'), 'fallback must consult the strict-subset guard');
  assert.ok(appCtx.includes('recordRealIds(p).some(id => targetIds.has(id))'), 'overlap fallback must still exist (P17)');
  assert.ok(appCtx.includes('const cappedByFallback = matchedViaFallback && p.status === \'paid\';'), 'paid fallback match must be capped');
  // 13th review P3: capped record still keeps its own set; non-capped
  // subset calls now union instead of wiping the other cycle lessons.
  assert.ok(appCtx.includes('? p.lessonDates'), 'capped record must keep its own lesson set');
  assert.ok(appCtx.includes('? p.lessonIds'), 'capped record must keep its own lesson ids');
  assert.ok(appCtx.includes('unionLessonIds'), 'subset calls union lesson ids');
  const pay = read('src/components/finance/FinanceStudentPayments.tsx');
  const occurrences = pay.split('existingPaymentRecordId: prorateModalItem.existingPaymentRecordId').length - 1;
  assert.ok(occurrences >= 2, `prorate modal must pass the record id to both mark-paid and mark-unpaid (found ${occurrences})`);
});

// ---------------------------------------------------------------- F6
check('F6: partial-bundle pending record keeps its prorated amount and labels on a price change', () => {
  const partial: PaymentRecord = {
    id: 'pay_part', studentId: 'st1', studentName: 'A', groupId: 'g1', groupName: 'G',
    bundleSize: 4, amountDue: 800, amountPaid: 0, remainingBalance: 800,
    dueDate: '2026-12-05', status: 'pending',
    lessonIds: ['l1', 'l2'],
    lessonDates: ['01/12/2026 (Session 1/4)', '02/12/2026 (Session 2/4)']
  } as PaymentRecord;
  const full: PaymentRecord = {
    ...partial, id: 'pay_full', amountDue: 1600, remainingBalance: 1600,
    lessonIds: ['l1', 'l2', 'l3', 'l4'],
    lessonDates: ['01/12/2026 (Session 1/4)', '02/12/2026 (Session 2/4)', '03/12/2026 (Session 3/4)', '04/12/2026 (Session 4/4)']
  } as PaymentRecord;
  const noIds: PaymentRecord = {
    ...partial, id: 'pay_noids', lessonIds: [], lessonDates: []
  } as PaymentRecord;
  const recalc = recalculatePendingPaymentsForGroupPriceChange(
    [partial, full, noIds], 'g1', new Set(['st1']), 2000, 4
  );
  assert.equal(recalc.changed, true, 'the full-bundle record still reprices');
  const kept = recalc.updatedPayments[0];
  assert.equal(kept.amountDue, 800, 'partial record must keep its prorated 800, not the full 2000');
  assert.equal(kept.bundleSize, 4);
  assert.equal(kept.remainingBalance, 800);
  assert.deepEqual(kept.lessonDates, ['01/12/2026 (Session 1/4)', '02/12/2026 (Session 2/4)'], 'Session n/m labels must not be rewritten for a partial bundle');
  const repriced = recalc.updatedPayments[1];
  assert.equal(repriced.amountDue, 2000, 'full-bundle record reprices to the new package price');
  assert.equal(repriced.remainingBalance, 2000);
  assert.equal(recalc.updatedPayments[2].amountDue, 800, 'a record with no lesson ids cannot be shown to cover a full bundle');
});

check('F6: per-lesson groups reprice a one-lesson record (bundle of 1 is full)', () => {
  const rec: PaymentRecord = {
    id: 'pay_one', studentId: 'st1', studentName: 'A', groupId: 'g1', groupName: 'G',
    bundleSize: 1, amountDue: 400, amountPaid: 0, remainingBalance: 400,
    dueDate: '2026-12-05', status: 'pending', lessonIds: ['l1'],
    lessonDates: ['01/12/2026 (Session 1/1)']
  } as PaymentRecord;
  const recalc = recalculatePendingPaymentsForGroupPriceChange([rec], 'g1', new Set(['st1']), 500, 1);
  assert.equal(recalc.updatedPayments[0].amountDue, 500);
});

// ---------------------------------------------------------------- F10
check('F10: 0 paid / 0 due / 0 discount is pending, never paid', () => {
  assert.equal(derivePaymentRecordStatus(0, 0), 'pending');
  assert.equal(derivePaymentRecordStatus(0, 0, 0), 'pending');
  assert.equal(derivePaymentRecordStatus(0, 0, 600), 'paid', 'a discount that settles the due still counts as an explicit exemption');
  assert.equal(derivePaymentRecordStatus(600, 600), 'paid');
  assert.equal(derivePaymentRecordStatus(0, 2400), 'pending');
  assert.equal(derivePaymentRecordStatus(300, 600), 'partial');
  assert.equal(derivePaymentRecordStatus(1800, 2400, 600), 'paid');
});

// ---------------------------------------------------------------- F16
check('F16: last installment settles the exact remainder; mid-plan never overbooks', () => {
  assert.equal(installmentBookAmount(333.33, 333.34, true), 333.34, 'last books the 0.01 remainder, nothing stranded');
  assert.equal(installmentBookAmount(600, 400, true), 400, 'last caps a 2x600 plan at the 1000 total');
  assert.equal(installmentBookAmount(1000, 1000, true), 1000);
  assert.equal(installmentBookAmount(600, 1000, false), 600, 'mid-plan books the full installment');
  assert.equal(installmentBookAmount(600, 400, false), 400, 'mid-plan never exceeds the remainder');
  assert.equal(installmentBookAmount(333, 334, true), 334, '3x333 on 1000 settles 334 last');
});

check('F16: editing money terms recomputes the remainder from original - down - paid x installment', () => {
  assert.equal(recomputeInstallmentRemainingAmount(12000, 0, 6, 1000), 6000);
  assert.equal(recomputeInstallmentRemainingAmount(15000, 0, 6, 1000), 9000, '12000/12 edited to 15000/15 with 6 paid owes 9000, not the stale 6000');
  assert.equal(recomputeInstallmentRemainingAmount(1000, 200, 1, 400), 400);
  assert.equal(recomputeInstallmentRemainingAmount(1000, 0, 3, 400), 0, 'never below zero');
  assert.equal(recomputeInstallmentRemainingAmount(24000, 4000, 0, 1000), 20000);
});

// Integrator finisher: dashboard pin updated to money21-sanitised installment amount.
check('F16 wiring: last-payment booking, edit recompute, save-time warning, dashboard dues', () => {
  const inst = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(inst.includes('installmentBookAmount(instAmt, remAmt, nextPaid >= totalCount && paidCount < totalCount)'), 'pay handler must book through the capped helper (review15 #3: extra payments past the count book one installment at a time)');
  assert.ok(inst.includes('if (bookAmt > 0) {'), 'a zero remainder must not mint a zero expense tx');
  const appCtx = read('src/context/AppContext.tsx');
  assert.ok(appCtx.includes('recomputeInstallmentRemainingAmount(next.originalAmount, next.downPayment, next.paidInstallments, next.installmentAmount)'), 'plan edit must recompute the remainder');
  const modal = read('src/components/finance/modals/AddFinanceInstallmentModal.tsx');
  assert.ok(modal.includes('amountWarning'), 'save must warn on installment x count mismatch');
  assert.ok(modal.includes('Adjust installment amount'), 'warning must offer adjusting the amount');
  assert.ok(modal.includes('Save anyway'), 'warning must offer saving as-is (last installment absorbs the difference)');
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(dash.includes('installmentBookAmount(money21(inst.installmentAmount), remaining,'), 'upcoming dues must show the remainder for the last installment (Team14 helper)');
});

// ---------------------------------------------------------------- F17
check('F17: monthly contribution on the 31st mints February (28th) and returns to the 31st', () => {
  const res = computeRecurringCatchUp('2026-01-31', '2026-03-02', 'monthly', 1000);
  assert.equal(res.nextDueDate, '2026-03-31', 'Jan 31 -> Feb 28 -> Mar 31, never Mar 3 and never a skipped February');
  assert.deepEqual(res.skippedPeriods.map(p => p.dueDate), ['2026-01-31']);
});

check('F17: yearly Feb 29 becomes Feb 28 in non-leap years and Feb 29 again in leap years', () => {
  const oneYear = computeRecurringCatchUp('2028-02-29', '2029-03-01', 'yearly', 500);
  assert.equal(oneYear.nextDueDate, '2030-02-28', 'Feb 29 must not drift to Mar 1');
  assert.deepEqual(oneYear.skippedPeriods.map(p => p.dueDate), ['2028-02-29']);
  const toLeap = computeRecurringCatchUp('2028-02-29', '2032-03-01', 'yearly', 500);
  assert.equal(toLeap.nextDueDate, '2033-02-28');
  assert.deepEqual(toLeap.skippedPeriods.map(p => p.dueDate), ['2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28'], '2032 is a leap year, so Feb 29 is a real due date again');
});

check('F17: monthly mid-month dates are unaffected', () => {
  const res = computeRecurringCatchUp('2026-01-15', '2026-03-02', 'monthly', 1000);
  assert.equal(res.nextDueDate, '2026-03-15');
});

check('F17: the shared date advancer clamps the same way, and FinanceView reuses the pattern', () => {
  assert.equal(advanceDueDateByFrequency('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(advanceDueDateByFrequency('2028-02-29', 'yearly'), '2029-02-28');
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(view.includes('const contributionDay = nextDate.getDate();'), 'contribution loop must anchor on the original day');
  assert.ok(view.includes('Math.min(contributionDay, lastDay)'), 'monthly step must clamp to the target month last day');
});

// ---------------------------------------------------------------- F18
check('F18: banner counts pending / due / overdue / not_yet records no cycle covers', () => {
  const mk = (id: string, status: string, amountDue: number, amountPaid = 0, discountAmount = 0): PaymentRecord =>
    ({ id, studentId: `st_${id}`, studentName: id, groupId: 'g1', groupName: 'G', amountDue, amountPaid, discountAmount, dueDate: '2026-12-01', status } as unknown as PaymentRecord);
  const totals = calculateStudentDueBannerTotals([], [
    mk('p_pending', 'pending', 1600),
    mk('p_due', 'due', 400),
    mk('p_overdue', 'overdue', 200),
    mk('p_notyet', 'not_yet', 300),
    mk('p_partial', 'partial', 1000, 200, 150)
  ]);
  assert.equal(totals.totalStudentsNeedingPayment, 5);
  assert.equal(totals.totalAmountDueFromStudents, 1600 + 400 + 200 + 300 + (1000 - 200 - 150));
});

check('F18: a 0-due pending record owes nothing and must not inflate the student count', () => {
  const zero = { id: 'p_zero', studentId: 'st_z', studentName: 'Z', groupId: 'g1', groupName: 'G', amountDue: 0, amountPaid: 0, dueDate: '2026-12-01', status: 'pending' } as unknown as PaymentRecord;
  const totals = calculateStudentDueBannerTotals([], [zero]);
  assert.equal(totals.totalStudentsNeedingPayment, 0);
  assert.equal(totals.totalAmountDueFromStudents, 0);
});

check('F18: a covered record is still counted once, through its cycle only', () => {
  const covered = { id: 'pay_1', studentId: 'st_1', studentName: 'A', groupId: 'g1', groupName: 'G', amountDue: 500, amountPaid: 0, dueDate: '2026-12-01', status: 'pending' } as unknown as PaymentRecord;
  const totals = calculateStudentDueBannerTotals(
    [{ id: 'pay_1', existingPaymentRecordId: 'pay_1', amountDue: 500 }],
    [covered]
  );
  assert.equal(totals.totalStudentsNeedingPayment, 1);
  assert.equal(totals.totalAmountDueFromStudents, 500);
});

console.log('--- All fourth-pass W3 payment tests passed ---');
