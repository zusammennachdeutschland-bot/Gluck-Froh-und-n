import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateDuePaymentCycles, freshShareBundleSize } from '../utils/paymentUtils';
import {
  calculateTodaysIncome,
  isKnownAccountTransaction,
  resolveInvestmentEligibilityReset,
} from '../services/financeService';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

// FIX165 team C: final-review teams 04 (finance accounts) + 29
// (billing cycles / investments). Run:
//   TZ=Africa/Cairo npx tsx src/tests/review20Fix165Finance.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const group: any = {
  id: 'g1', name: 'Group 1', sessionCount: 4, monthlyPackagePrice: 1600,
  pricePerSession: 400,
};
const student: any = { id: 'st1', name: 'Kid', groupId: 'g1', status: 'active' };
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Group 1',
  title: 'Lektion', status: 'completed', sessionNumber,
  totalSessionsInPackage: 4,
  report: { studentAttendance: { st1: 'present' } },
  ...over,
});
const fourLessons = () => [
  lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
  lesson('l3', '2026-11-16', 3), lesson('l4', '2026-11-23', 4),
];

// ---- 29 P1: settled half-cycle must not re-bill the full cycle ----
check('29-P1 paid existing-only half: due is the unsettled half only', () => {
  const paidHalf: any = {
    id: 'pay_half', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'paid', amountDue: 800, amountPaid: 800, bundleSize: 2,
    lessonIds: ['l1', 'l2'], lessonDates: [], createdAt: '2026-11-09',
    paidDate: '2026-11-09',
  };
  const cycles = calculateDuePaymentCycles([student], [group], fourLessons(), [paidHalf]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 800, 'settled half is not demanded again');
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
  assert.equal(cycles[0].lessonDates.length, 2, 'no fabricated dates for paid lessons');
  assert.equal(cycles[0].originalAmountDue, 1600);
  assert.equal(cycles[0].amountPaid, 800, 'settled share shows as paid toward the cycle');
});

check('29-P1 exempted half: due is the unsettled half only', () => {
  const exemptHalf: any = {
    id: 'pay_ex', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'exempted', paymentType: 'exemption', amountDue: 800,
    amountPaid: 0, bundleSize: 2, lessonIds: ['l1', 'l2'],
    lessonDates: [], createdAt: '2026-11-09',
  };
  const cycles = calculateDuePaymentCycles([student], [group], fourLessons(), [exemptHalf]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 800);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
});

check('29-P1 advance-covered half: due is the unsettled half only', () => {
  const advance: any = {
    id: 'pay_adv', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'paid', paymentType: 'advance_payment', amountDue: 800,
    amountPaid: 800, advanceAmount: 800, bundleSize: 2,
    lessonIds: [], lessonDates: [], createdAt: '2026-11-01',
    paidDate: '2026-11-01',
  };
  const cycles = calculateDuePaymentCycles([student], [group], fourLessons(), [advance]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 800);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
});

check('29-P1 alignment: settled half + next full cycle chunk on cycle boundaries', () => {
  const lessons = [
    ...fourLessons(),
    lesson('l5', '2026-11-30', 5), lesson('l6', '2026-12-03', 6),
    lesson('l7', '2026-12-07', 7), lesson('l8', '2026-12-10', 8),
  ];
  const paidHalf: any = {
    id: 'pay_half', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'paid', amountDue: 800, amountPaid: 800, bundleSize: 2,
    lessonIds: ['l1', 'l2'], lessonDates: [], createdAt: '2026-11-09',
    paidDate: '2026-11-09',
  };
  const cycles = calculateDuePaymentCycles([student], [group], lessons, [paidHalf]);
  assert.deepEqual(cycles.map(c => c.amountDue), [800, 1600]);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
  assert.deepEqual(cycles[1].lessonIds, ['l5', 'l6', 'l7', 'l8']);
});

check('29-P1 open full record with half paid elsewhere nets to the fresh half', () => {
  const openFull: any = {
    id: 'pay_open', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'pending', amountDue: 1600, amountPaid: 0, bundleSize: 4,
    lessonIds: ['l1', 'l2', 'l3', 'l4'], lessonDates: [],
    createdAt: '2026-11-02',
  };
  const paidHalf: any = {
    id: 'pay_half', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'paid', amountDue: 800, amountPaid: 800, bundleSize: 2,
    lessonIds: ['l1', 'l2'], lessonDates: [], createdAt: '2026-11-09',
    paidDate: '2026-11-09',
  };
  const cycles = calculateDuePaymentCycles([student], [group], fourLessons(), [openFull, paidHalf]);
  const total = cycles.reduce((s, c) => s + c.amountDue, 0);
  assert.equal(total, 800, 'no double demand across derived + standalone paths');
  // Paying the fresh share must shrink the overlapping record to 2.
  assert.equal(freshShareBundleSize(cycles[0]), 2);
  // Fresh-share invoice for exactly the unsettled lessons is not
  // halved by the settled deduction.
  const freshInvoice: any = {
    id: 'pay_fresh', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'pending', amountDue: 800, amountPaid: 0, bundleSize: 2,
    lessonIds: ['l3', 'l4'], lessonDates: [], createdAt: '2026-11-16',
  };
  const paidHalf2: any = { ...freshInvoice, id: 'pay_half2', status: 'paid',
    amountPaid: 800, lessonIds: ['l1', 'l2'], paidDate: '2026-11-09' };
  const dueFresh = calculateDuePaymentCycles(
    [student], [group], fourLessons(), [freshInvoice, paidHalf2]);
  assert.equal(dueFresh.find(c => c.existingPaymentRecordId === 'pay_fresh')!.amountDue, 800);
  // A virtual-fill full cycle (nothing paid) keeps its bundle.
  assert.equal(freshShareBundleSize({
    amountDue: 1600, amountPaid: 0, originalAmountDue: 1600,
    lessonIds: ['l3', 'l4'], cycleLength: 4,
  }), undefined);
});

// ---- 29 P2: portal fallback honours advance credit + remainder cash ----
const portalStudent = (over: any = {}): any => ({
  id: 'st1', name: 'Kid', groupId: 'g1', status: 'active',
  paymentDueTiming: 'upfront', ...over,
});
const advanceRecord = (over: any = {}): any => ({
  id: 'pay_adv', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
  status: 'paid', paymentType: 'advance_payment', amountDue: 800,
  amountPaid: 800, advanceAmount: 800, bundleSize: 2,
  lessonIds: [], lessonDates: [], createdAt: '2026-11-01',
  paidDate: '2026-11-01', ...over,
});

check('29-P2 portal upfront: advance-covered lessons are not demanded again', () => {
  const lessons = fourLessons().slice(0, 3);
  const snap = buildParentPortalSnapshotForStudent(
    portalStudent(), group, lessons, [group], [], [advanceRecord()]);
  assert.equal(snap.payment.amountDue, 800, '1600 cycle - 800 prepaid');
  assert.equal(snap.payment.cyclePaid, 800);
  assert.equal(snap.payment.status, 'partial');
});

check('29-P2 portal: fully advance-covered cycle shows nothing due', () => {
  const snap = buildParentPortalSnapshotForStudent(
    portalStudent(), group, fourLessons(), [group], [],
    [advanceRecord({ bundleSize: 4, amountDue: 1600, amountPaid: 1600, advanceAmount: 1600 })]);
  assert.equal(snap.payment.amountDue, 0);
  assert.equal(snap.payment.status, 'paid');
  assert.equal((snap.payment as any).cycleDue, false);
});

check('29-P2 portal on_completion: advance-covered half counts as paid share', () => {
  const lessons = fourLessons().slice(0, 3);
  const snap = buildParentPortalSnapshotForStudent(
    portalStudent({ paymentDueTiming: 'on_completion' }), group, lessons,
    [group], [], [advanceRecord()]);
  assert.equal(snap.payment.amountDue, 800);
  assert.equal(snap.payment.cyclePaid, 800);
});

check('29-P2 portal: future-cycle remainder cash nets off the fallback', () => {
  const remainder: any = {
    id: 'pay_rem', studentId: 'st1', studentName: 'Kid', groupId: 'g1',
    status: 'pending', paymentType: 'package_bundle', amountDue: 1600,
    amountPaid: 800, advanceAmount: 800, bundleSize: 4,
    lessonIds: [], lessonDates: [], createdAt: '2026-11-01',
    paidDate: '2026-11-01',
  };
  const lessons = fourLessons().slice(0, 1);
  const snap = buildParentPortalSnapshotForStudent(
    portalStudent(), group, lessons, [group], [], [remainder]);
  assert.equal(snap.payment.amountDue, 800, 'upfront cycle minus remainder cash');
  assert.equal(snap.payment.cyclePaid, 800);
});

// ---- 29 P2/P3: investments ----
check('29-P2 frequency change resets accrual markers (no double mint)', () => {
  const today = '2026-12-18';
  for (const [from, to] of [['daily', 'monthly'], ['monthly', 'yearly'], ['daily', 'yearly'], ['yearly', 'daily']] as const) {
    const reset = resolveInvestmentEligibilityReset(
      { type: 'investment', isActive: true, annualInterestRate: 20, compoundingFrequency: from },
      { type: 'investment', isActive: true, annualInterestRate: 20, compoundingFrequency: to },
      today);
    assert.equal(reset.lastCompoundedDate, today, `${from}->${to} resets lastCompoundedDate`);
    assert.equal(reset.investmentAccrualStartDate, today, `${from}->${to} resets accrual start`);
  }
  // Same frequency, rate change only: markers untouched (catch-up stands).
  assert.deepEqual(resolveInvestmentEligibilityReset(
    { type: 'investment', isActive: true, annualInterestRate: 20, compoundingFrequency: 'monthly' },
    { type: 'investment', isActive: true, annualInterestRate: 10, compoundingFrequency: 'monthly' },
    today), {});
  // Modal passes the new frequency into the resolver.
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  assert.ok(/resolveInvestmentEligibilityReset\(existingAccount, \{[^}]*compoundingFrequency/.test(modal),
    'modal forwards compoundingFrequency to the eligibility resolver');
});

check('29-P3 reinvest default: minting treats undefined as ON like the UI', () => {
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(!/acc\.reinvestReturns\s*\?/.test(view),
    'no truthy-only reinvest check left in minting');
  // Integrator: undefined=ON via isActive21 at both minting sites.
  assert.ok((view.match(/isActive21\(acc\.reinvestReturns\)/g) || []).length >= 2,
    'both minting sites use isActive21 (undefined = ON)');
});

// ---- 04 P2/P3: string amounts + orphan transactions ----
check('04-P3 string amounts add, never concatenate (today income)', () => {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const accounts: any[] = [{ id: 'a1', currency: 'EGP' }];
  const txs: any[] = [
    { id: 't1', accountId: 'a1', type: 'income', amount: '500', date: today },
    { id: 't2', accountId: 'a1', type: 'income', amount: 300, date: today },
  ];
  assert.equal(calculateTodaysIncome(txs, accounts), 800);
});

check('04-P2/P3 dashboard sums coerce amounts and exclude orphans', () => {
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(!/acc \+ tx\.amount/.test(dash), 'monthly sums coerce');
  assert.ok(!/sum \+ \(tx\.amount \|\| 0\)/.test(dash), 'chart sums coerce');
  assert.ok(!/\+ tx\.amount;/.test(dash), 'category sums coerce');
  assert.ok(dash.includes('isKnownAccountTransaction'),
    'month/chart filters exclude orphan-account transactions');
  const accounts: any[] = [{ id: 'a1', currency: 'EGP' }];
  assert.equal(isKnownAccountTransaction({ accountId: 'a1' } as any, accounts), true);
  assert.equal(isKnownAccountTransaction({ accountId: 'ghost' } as any, accounts), false);
  assert.equal(isKnownAccountTransaction({} as any, accounts), false);
});

// ---- 04 P2: backup/restore merge recalculates balances ----
check('04-P2 import + smart restore recalculate balances after merge', () => {
  const ctx = read('src/context/AppContext.tsx');
  const importFn = ctx.slice(ctx.indexOf('const importBackupFile'));
  assert.ok(importFn.includes('recalculateAllAccountBalances(importedFinanceAccounts'),
    'importBackupFile recalculates merged accounts against merged transactions');
  const smart = read('src/components/SmartBackupCenter.tsx');
  assert.ok(smart.includes('recalculateAllAccountBalances(finalFinanceAccounts, finalFinanceTransactions)'),
    'SmartBackupCenter recalculates before commit');
});

console.log('All review20 FIX165 finance tests passed.');
