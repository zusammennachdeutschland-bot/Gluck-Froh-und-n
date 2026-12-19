/**
 * Review21 team02 (money/finance/payments/SMS).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review21Money.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allocateAdvancePaymentFifo } from '../utils/paymentUtils';
import { parseInstaPaySmsBody } from '../utils/instapaySmsParser';
import { findCycleCoverage } from '../services/autoPaymentDetectionService';
import {
  calculateStudentDueBannerTotals,
  computeStudentPaymentGains,
  resolveInstallmentNextDueDateAfterEdit,
} from '../services/financeService';
import { buildFinanceSnapshot } from '../services/financeSnapshotService';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const eq = (a: unknown, b: unknown, msg: string) => { assert.equal(a, b, msg); n++; };

// 1. SMS coverage must never suggest settling a cycle whose amount is
// incomplete (needsPricingReview — some lesson fees unknown). The manual
// Finance path blocks paying it; the SMS confirm path must too.
const pricingCycle: any = {
  id: 'c1', studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G',
  cycleLength: 4, amountDue: 800, lessonDates: [], lessonIds: ['l1'],
  status: 'due', needsPricingReview: true,
};
eq(findCycleCoverage(800, [pricingCycle]).kind, 'none',
  'needsPricingReview cycle is never an exact SMS coverage match');
const card = src('../components/finance/AutoPaymentDetectionCard.tsx');
assert.ok(/needsPricingReview/.test(card), 'SMS confirm card blocks pricing-review cycles'); n++;

// 2. Advance FIFO: two pending records billing the SAME lessons are one
// debt, not two — allocating to both double-bills the advance cash.
const student: any = { id: 's1', name: 'S', groupId: 'g1', bundleSize: 4, pricePerLesson: 400 };
const group: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 1600, pricePerSession: 400 };
const lessons: any[] = [1, 2, 3, 4].map((i) => ({
  id: `l${i}`, date: `2026-11-0${i}`, time: '10:00', groupId: 'g1', status: 'completed',
  sessionNumber: i, totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: 'pending' } },
}));
const dup = (id: string): any => ({
  id, studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G',
  status: 'pending', amountDue: 1600, amountPaid: 0, bundleSize: 4,
  lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [], dueDate: '2026-11-04',
  createdAt: '2026-11-04T00:00:00.000Z',
});
const fifo = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G', numberOfLessons: 4, amount: 1600, todayStr: '2026-12-19' },
  [dup('p1'), dup('p2')], [student], [group], lessons as any,
);
eq(fifo.allocatedToDebtAmount, 1600, 'FIFO allocates the one real debt once');
eq(fifo.excessAdvanceAmount, 0, 'no phantom excess after settling the debt');
eq(fifo.updatedPayments.filter((p) => p.status === 'paid').length, 1,
  'only one of the duplicate records is settled');

// 3. Banner: a legacy 'unpaid' standalone record is open debt (AppContext
// and shouldSettlePendingCycleRecord already treat it as open).
const banner = calculateStudentDueBannerTotals([], [{
  id: 'p9', studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G',
  status: 'unpaid', amountDue: 500, amountPaid: 0, lessonIds: ['l1'], dueDate: '2026-12-01',
} as any]);
eq(banner.totalAmountDueFromStudents, 500, 'unpaid standalone record counts in banner');
eq(banner.totalStudentsNeedingPayment, 1, 'unpaid standalone student counts in banner');

// 4. Gains: cash collected on a 'due' record is a partial collection —
// it counts on its collection day like a 'partial' record.
const gains = computeStudentPaymentGains([{
  id: 'p10', studentId: 's1', status: 'due', amountDue: 1600, amountPaid: 300,
  paidDate: '2026-12-19', dueDate: '2026-12-19',
} as any], '2026-12-19');
eq(gains.dailyTotal, 300, 'partial collection on a due record counts in daily gains');

// 5. InstaPay parser: Arabic thousands/decimal separators (٬ ٫) parse,
// and an impossible message date falls back to the receive time instead
// of storing an invalid ISO string.
const arabicAmount = parseInstaPaySmsBody(
  'يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ ١٬٢٠٠٫٥٠ جم إلى حسابك المنتهي بـ ********7788 من أحمد محمد برقم مرجعي ab12cd34 بتاريخ 11-12-2026 09:59',
  Date.UTC(2026, 11, 11, 8, 0),
);
assert.ok(arabicAmount.ok, 'Arabic-separator amount parses'); n++;
if (arabicAmount.ok) eq(arabicAmount.transfer.amount, 1200.5, 'Arabic-separator amount value');
const badDate = parseInstaPaySmsBody(
  'يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم إلى حسابك المنتهي بـ ********7788 من أحمد محمد برقم مرجعي ab12cd34 بتاريخ 99-99-2026 09:59',
  new Date(2026, 11, 11, 10, 0).getTime(),
);
assert.ok(badDate.ok, 'bad-date transfer still parses'); n++;
if (badDate.ok) eq(badDate.transfer.transferDateIso, '2026-12-11T10:00:00',
  'impossible message date falls back to receive time');

// 6. Finance snapshot: string balances from a legacy restore must add,
// never concatenate ('1000' + 500), and publish as numbers.
const snap = buildFinanceSnapshot('uid1',
  [{ id: 'a1', name: 'Cash', type: 'cash', currency: 'EGP', initialBalance: '1000', openingBalance: '1000' } as any],
  [{ id: 't1', type: 'income', amount: 500, accountId: 'a1', date: '2026-12-01' } as any],
  () => 1500);
eq(snap.accounts[0].computedBalance, 1500, 'snapshot computed balance adds string baseline');
eq(snap.accounts[0].initialBalance, 1000, 'snapshot publishes numeric initialBalance');
eq(snap.accounts[0].balanceCheck, 'clean', 'snapshot check compares numbers, not strings');

// 7. Installment reactivation: editing a completed plan back into debt
// (remaining > 0) must move nextDueDate to the period after the paid
// ones, not leave the last paid due date (instantly overdue).
eq(resolveInstallmentNextDueDateAfterEdit(
  { firstDueDate: '2026-01-15', frequency: 'monthly', nextDueDate: '2026-03-15', paidInstallments: 3, status: 'completed' } as any,
  '2026-01-15', 'monthly', true,
), '2026-04-15', 'reactivated plan next due is after the paid periods');
const instModal = src('../components/finance/modals/AddFinanceInstallmentModal.tsx');
assert.ok(/remainingAfterEdit > 0 \? 'active'/.test(instModal),
  'installment edit keeps a plan with remaining debt active'); n++;

// 8. Mid-cycle prorate modal: a 0 custom amount is never markable paid.
const studentPayments = src('../components/finance/FinanceStudentPayments.tsx');
assert.ok(/customProrateAmount > 0/.test(studentPayments),
  'prorate mark-paid blocks a 0 amount'); n++;

// CrossB: duplicate pending + partial already holding cash on the SAME
// lessons — the partial claims the cap first, so one advance cannot
// collect the cycle twice (400 already in + 800 new on an 800 debt).
const crossLessons: any[] = [1, 2].map((i) => ({
  id: `cl${i}`, date: `2026-11-0${i}`, time: '10:00', groupId: 'g1', status: 'completed',
  sessionNumber: i, totalSessionsInPackage: 2, studentPayments: { s1: { paymentStatus: 'pending' } },
}));
const crossPend: any = { id: 'a_pend', studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G', status: 'pending', amountDue: 800, amountPaid: 0, bundleSize: 2, lessonIds: ['cl1', 'cl2'], lessonDates: [], dueDate: '2026-11-02', createdAt: '2026-11-02T00:00:00.000Z' };
const crossPart: any = { ...crossPend, id: 'z_part', status: 'partial', amountPaid: 400 };
const crossFifo = allocateAdvancePaymentFifo(
  { studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G', numberOfLessons: 2, amount: 800, todayStr: '2026-12-19' },
  [crossPend, crossPart], [student], [{ ...group, sessionCount: 2, monthlyPackagePrice: 800 }], crossLessons as any,
);
eq(crossFifo.allocatedToDebtAmount, 400, 'CrossB FIFO: only the partial remainder is allocated');
eq(crossFifo.excessAdvanceAmount, 400, 'CrossB FIFO: rest is excess credit, not double collection');

console.log(`review21Money: ${n} assertions passed`);
