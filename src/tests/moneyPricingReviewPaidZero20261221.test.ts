/**
 * Money discovery 2026-12-21 (unwired targeted test).
 * Run: TZ=Africa/Cairo npx tsx src/tests/moneyPricingReviewPaidZero20261221.test.ts
 *
 * Pins: a needsPricingReview cycle (amount excludes unknown-fee lessons)
 * is never settled by one-tap quick pay or advance FIFO; a groupless
 * paid-on-0 stamp / explicit unpaid entry is not hidden as settled by
 * the single-lesson list or the report aggregate; installment remainder
 * fallback respects the down payment.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  allocateAdvancePaymentFifo,
  calculateDuePaymentCycles,
  isGrouplessPaidOnZeroLesson,
  selectDueCycleForQuickPay,
} from '../utils/paymentUtils';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { resolveEffectiveLessonPaid } from '../utils/lessonUtils';
import { resolveInstallmentRemainingAmount } from '../services/financeService';

let n = 0;
const eq = (a: unknown, b: unknown, msg: string) => { assert.equal(a, b, msg); n++; };
const ok = (v: unknown, msg: string) => { assert.ok(v, msg); n++; };

// 1. Quick pay never picks a pricing-review cycle.
const pricingCycle: any = {
  id: 'hist', studentId: 's1', groupId: 'gOld', amountDue: 400,
  lessonIds: ['l1', 'l2'], lessonDates: [], status: 'due', needsPricingReview: true,
};
const normalCycle: any = {
  id: 'cur', studentId: 's1', groupId: 'g1', amountDue: 1600,
  lessonIds: ['l3'], lessonDates: [], status: 'due',
};
eq(selectDueCycleForQuickPay([pricingCycle], '')?.id, undefined,
  'quick pay refuses a pricing-review-only debt');
eq(selectDueCycleForQuickPay([pricingCycle, normalCycle], '')?.id, 'cur',
  'quick pay skips pricing-review and settles the priced cycle');

// 2. Advance FIFO never materializes/settles a pricing-review historical
// cycle at its incomplete amount; the cash stays advance credit.
const student: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const currentGroup: any = { id: 'g1', name: 'G1', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400 };
const oldGroup: any = { id: 'gOld', name: 'Old', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 0, pricePerSession: 0 };
const oldLessons: any[] = [
  { id: 'l1', date: '2026-11-01', time: '10:00', groupId: 'gOld', studentId: 's1', status: 'completed', amountDue: 400, studentPayments: { s1: { paymentStatus: 'pending' } } },
  { id: 'l2', date: '2026-11-08', time: '10:00', groupId: 'gOld', studentId: 's1', status: 'completed', amountDue: 0, studentPayments: { s1: { paymentStatus: 'pending' } } },
];
const due = calculateDuePaymentCycles([student], [currentGroup, oldGroup], oldLessons, []);
ok(due.some((c) => c.needsPricingReview && c.amountDue === 400),
  `fixture emits a pricing-review cycle: ${JSON.stringify(due)}`);
const fifo = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G1', numberOfLessons: 1, amount: 400, todayStr: '2026-12-21' },
  [], [student], [currentGroup, oldGroup], oldLessons,
);
eq(fifo.allocatedToDebtAmount, 0, 'FIFO allocates nothing to the incomplete historical amount');
eq(fifo.excessAdvanceAmount, 400, 'the cash survives as advance credit');
eq(fifo.fullySettledLessonIds.length, 0, 'no unknown-fee lesson is settled');
ok(!fifo.updatedPayments.some((p) => p.status === 'paid' && (p.lessonIds || []).includes('l2')),
  'no paid record covers the unknown-fee lesson');

// 3. Paid-on-0 / explicit-unpaid singles stay listed as unpaid.
const single = (over: any): any => ({
  id: 'x1', date: '2026-12-01', time: '10:00', status: 'completed', type: 'online',
  studentId: 's1', studentName: 'S', amountDue: 400, amountPaid: 0, ...over,
});
const listed = (l: any) => selectUnpaidSingleLessons({
  lessons: [l], payments: [], groups: [], students: [student], todayStr: '2026-12-21',
}).map((x) => x.id);
eq(isGrouplessPaidOnZeroLesson(single({ paymentStatus: 'paid' }), 's1'), true,
  'groupless paid stamp with no money is paid-on-0');
assert.deepEqual(listed(single({ paymentStatus: 'paid' })), ['x1'],
  'paid-on-0 single stays in the unpaid list'); n++;
assert.deepEqual(listed(single({
  paymentStatus: 'paid',
  studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
})), ['x1'], 'explicit unpaid beats a stale paid stamp in the single list'); n++;
assert.deepEqual(listed(single({
  paymentStatus: 'exempted',
  studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
})), ['x1'], 'explicit unpaid beats a stale exempted stamp in the single list'); n++;
assert.deepEqual(listed(single({ paymentStatus: 'paid', amountPaid: 400 })), [],
  'a paid single with money behind it stays settled'); n++;
assert.deepEqual(listed(single({
  type: 'offline', paymentStatus: 'pending',
})), [], 'offline single with a price is auto-paid unless marked unpaid'); n++;
assert.deepEqual(listed(single({
  type: 'offline', paymentStatus: 'pending',
  studentPayments: { s1: { paymentStatus: 'pending', amountPaid: 0 } },
})), ['x1'], 'offline single explicitly marked unpaid stays due'); n++;

// 4. Report aggregate: explicit unpaid / cancelled / subset-paid never
// read as paid; exempted and offline defaults still settle.
eq(resolveEffectiveLessonPaid(
  { type: 'online', status: 'completed', groupId: 'g1', paymentStatus: 'paid', studentPayments: { s1: { status: 'pending' }, s2: { status: 'paid', amount: 400 } } },
  ['s1', 's2'], true, { id: 'g1' }), false, 'explicit unpaid beats stale top-level paid');
eq(resolveEffectiveLessonPaid(
  { type: 'offline', status: 'cancelled', groupId: 'g1', paymentStatus: 'paid' },
  ['s1'], true, { id: 'g1' }), false, 'cancelled lesson is never paid');
eq(resolveEffectiveLessonPaid(
  { type: 'online', status: 'completed', groupId: 'g1', studentPayments: { s1: { status: 'paid', amount: 400 } } },
  ['s1', 's2'], true, { id: 'g1' }), false, 'one paid student does not settle the whole lesson');
eq(resolveEffectiveLessonPaid(
  { type: 'online', status: 'completed', groupId: 'g1', paymentStatus: 'exempted' },
  ['s1', 's2'], true, { id: 'g1' }), true, 'top-level exempted settles an online lesson');
eq(resolveEffectiveLessonPaid(
  { type: 'offline', status: 'completed', groupId: 'g1', paymentStatus: 'pending' },
  ['s1'], true, { id: 'g1' }), true, 'offline priced lesson defaults to paid');
eq(resolveEffectiveLessonPaid(
  { type: 'online', status: 'completed', paymentStatus: 'paid', amountPaid: 0 },
  ['s1'], true), false, 'groupless paid-on-0 stamp settles nothing in the report');
eq(resolveEffectiveLessonPaid(
  { type: 'online', status: 'completed', groupId: 'g1', paymentStatus: 'paid' },
  ['s1'], true, { id: 'g1' }), true, 'group report-card paid may carry no per-lesson amount');

// 5. Installment remainder: legacy fallback respects the down payment;
// a stored remainder is clamped/rounded, never negative or sub-cent.
eq(resolveInstallmentRemainingAmount(
  { remainingAmount: undefined, originalAmount: 1200, downPayment: 200, paidInstallments: 1, installmentAmount: 250 } as any),
  750, 'legacy remainder = original - down - paid x installment');
eq(resolveInstallmentRemainingAmount(
  { remainingAmount: -50, originalAmount: 1200, downPayment: 200, paidInstallments: 0, installmentAmount: 250 } as any),
  0, 'stored negative remainder clamps to 0');
eq(resolveInstallmentRemainingAmount(
  { remainingAmount: 0.004, originalAmount: 1200, downPayment: 200, paidInstallments: 0, installmentAmount: 250 } as any),
  0, 'sub-cent remainder rounds to settled');
const installmentsSrc = readFileSync(new URL('../components/finance/FinanceInstallments.tsx', import.meta.url), 'utf8');
ok(!installmentsSrc.includes('remainingAmount ??'), 'installment surfaces use the shared remainder helper');

console.log(`moneyPricingReviewPaidZero20261221: ${n} checks passed`);
