import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import {
  accountCurrencyOf,
  cumulativeContributionsAsOf,
  groupAmountsByCurrency,
  installmentStatusForRemaining,
  investmentCapitalEvents,
  recomputeInstallmentRemainingAmount,
  resolveFinanceAccountId,
  transactionCurrency,
} from '../services/financeService';
import { validateCertificateForm } from '../utils/certificateUtils';
import { reportCollectedAmount } from '../components/ReportsView';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';

// Review 2026-12-16 (40-problem batch, fifteenth) stream A:
// items 1,2,3,4,18,19,20,21 (money / portal / reports / certificates).
// Run: ./node_modules/.bin/tsx src/tests/review15Money.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const day = (offset: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dd}`;
};

const group: any = {
  id: 'g1', name: 'Gruppe', grade: 'Grade 5', type: 'online',
  sessionCount: 4, startingSessionNumber: 1,
  paymentCycle: 'monthly', paymentModel: 'package',
  monthlyPackagePrice: 1600,
};
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Gruppe',
  title: 'Gruppe Lektion', type: 'online', status: 'completed',
  sessionNumber, totalSessionsInPackage: 4,
  report: { studentAttendance: { st_1: 'present' } },
  ...over,
});

// ------------------------------------------------------------------ #1
check('#1: portal never charges pre-join or future-completed lessons', () => {
  // Per-lesson student joined 10 days ago: 2 group lessons before
  // joining + 1 attended + 1 future-dated "completed" = 1 slice owed,
  // not 4.
  const student: any = {
    id: 'st_1', name: 'Kid', groupId: 'g1', status: 'active',
    joinedDate: day(-10), paymentPlan: 'per_lesson', bundleSize: 1, pricePerLesson: 400,
  };
  const lessons = [
    lesson('l1', day(-20), 1), lesson('l2', day(-13), 2),
    lesson('l3', day(-6), 3), lesson('l4', day(7), 4),
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], []);
  assert.equal(snap.payment.amountDue, 400, 'only the one attended post-join lesson is charged');

  // Cycle student: 3 past lessons + a future-dated 4th marked
  // completed must not complete (and bill) the whole cycle today.
  const cycleStudent: any = { id: 'st_1', name: 'Kid', groupId: 'g1', status: 'active', joinedDate: day(-60) };
  const cycleLessons = [
    lesson('c1', day(-21), 1), lesson('c2', day(-14), 2),
    lesson('c3', day(-7), 3), lesson('c4', day(7), 4),
  ];
  const cycleSnap = buildParentPortalSnapshotForStudent(cycleStudent, group, cycleLessons, [group], [], []);
  assert.equal(cycleSnap.payment.amountDue, 400, 'mid-cycle slice, not the full 1600 cycle');
  assert.equal(cycleSnap.payment.cyclePaid, 0);

  const pub = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(pub.includes('if (!isEligiblePastLesson(l) || !isAttended(l)) return false;'),
    'fallback billing uses portal eligibility (past + post-join)');
  const utils = read('src/utils/paymentUtils.ts');
  assert.ok(utils.includes('if (isFutureDatedLesson(l)) return false;'),
    'due-cycle engine excludes future-dated completed lessons');
});

// ----------------------------------------------------------------- #18
check('#18: portal cyclePaid shows the partial payment (800 of 1600)', () => {
  const student: any = { id: 'st_1', name: 'Kid', groupId: 'g1', status: 'active', joinedDate: day(-60) };
  const lessons = [
    lesson('p1', day(-7), 1, {
      studentPayments: { st_1: { paymentStatus: 'partial', amountPaid: 800 } },
    }),
    lesson('p2', day(-1), 2),
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], []);
  assert.equal(snap.payment.cycleTotal, 1600);
  assert.equal(snap.payment.amountDue, 800);
  assert.equal(snap.payment.cyclePaid, 800, 'paid-so-far is 800, not 0');
  assert.equal(snap.payment.status, 'partial');

  // One fully paid lesson slice also counts toward cyclePaid.
  const paidSlice = [
    lesson('p1', day(-7), 1, {
      studentPayments: { st_1: { paymentStatus: 'paid', amountPaid: 400 } },
    }),
    lesson('p2', day(-1), 2),
  ];
  const snap2 = buildParentPortalSnapshotForStudent(student, group, paidSlice, [group], [], []);
  assert.equal(snap2.payment.cyclePaid, 400);
  assert.equal(snap2.payment.amountDue, 1200);
});

// ------------------------------------------------------------------ #2
check('#2: dead finance switches are wired (auto-register, notifications off, inactive account)', () => {
  const accounts: any[] = [
    { id: 'acc_main_cash', currency: 'EGP', isActive: false },
    { id: 'acc_bank', currency: 'EGP', isActive: true },
    { id: 'acc_old', currency: 'EGP', isActive: false },
  ];
  // Inactive account never receives new operations: neither explicit
  // choice nor the default-cash fallback.
  assert.equal(resolveFinanceAccountId('acc_old', accounts), 'acc_bank');
  assert.equal(resolveFinanceAccountId(undefined, accounts), 'acc_bank');
  assert.equal(resolveFinanceAccountId('acc_bank', accounts), 'acc_bank');

  const view = read('src/components/finance/FinanceView.tsx');
  // Integrator: switch sanitized via boolish21.
  assert.ok(view.includes('boolish21(rec.autoGenerateTransaction) && isRecurringDue(rec, today)'),
    'auto-register reads the switch');
  assert.ok(view.includes('relatedRecurringId: rec.id'), 'auto transaction carries the system marker');
  assert.ok(view.includes('isActive21(rec.notificationsEnabled) && !boolish21(rec.autoGenerateTransaction)'),
    'recurring notifications respect the off switch');
  assert.ok(view.includes('if (!isActive21(inst.notificationsEnabled)) return false;'),
    'installment notifications respect the off switch');
  // Integrator: sanitized active/type checks.
  assert.ok(view.includes("isActive21(a.isActive) && normTok21(a.type) === 'investment'"),
    'inactive investment account mints nothing');

  for (const rel of [
    'src/components/finance/modals/AddFinanceRecurringModal.tsx',
    'src/components/finance/modals/AddFinanceInstallmentModal.tsx',
    'src/components/finance/modals/AddFinanceTransactionModal.tsx',
  ]) {
    // Integrator: sanitized active check.
    assert.ok(read(rel).includes('isActive21(a.isActive)'), `${rel}: picker excludes inactive accounts`);
    assert.ok(!read(rel).includes('5 أيام'), `${rel}: no unkept 5-day reminder promise`);
  }

  // Auto-register settles the most recent due period and advances.
  const caught = computeRecurringCatchUp('2026-10-01', '2026-12-16', 'monthly', 500, 1);
  assert.equal(caught.lastDueDate, '2026-12-01');
  assert.equal(caught.nextDueDate, '2027-01-01');
  assert.deepEqual(caught.skippedPeriods.map(s => s.dueDate), ['2026-10-01', '2026-11-01']);
});

// ------------------------------------------------------------------ #3
check('#3: editing a completed installment plan up resurfaces the debt', () => {
  // 12/12 paid on 12000, edited to 15000: remaining 3000, status active.
  const remaining = recomputeInstallmentRemainingAmount(15000, 0, 12, 1000);
  assert.equal(remaining, 3000);
  assert.equal(installmentStatusForRemaining(remaining), 'active');
  assert.equal(installmentStatusForRemaining(0), 'completed');

  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('next.status = installmentStatusForRemaining(next.remainingAmount ?? 0);'),
    'money edit derives status from the recomputed remainder');
  const inst = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(inst.includes('{remAmt > 0 && ('), 'pay button keyed on remaining debt');
  assert.ok(inst.includes('if (freshRemaining <= 0) return;'), 'pay guard keyed on remaining debt');
  assert.ok(inst.includes("const newStatus = remaining === 0 ? 'completed' : 'active';"),
    'paying never completes a plan with debt left');
});

// ------------------------------------------------------------------ #4
check('#4: non-EGP amounts never fold into EGP totals or wear an EGP label', () => {
  assert.deepEqual(
    groupAmountsByCurrency([
      { currency: 'USD', amount: 100 }, { currency: 'EGP', amount: 500 },
      { currency: 'usd', amount: 50 }, { currency: 'EUR', amount: 20 },
    ]),
    [
      { currency: 'EGP', total: 500 },
      { currency: 'EUR', total: 20 },
      { currency: 'USD', total: 150 },
    ]
  );
  const accounts: any[] = [
    { id: 'a1', currency: 'EGP' }, { id: 'a2', currency: 'USD', deleted: true },
  ];
  assert.equal(accountCurrencyOf('a2', accounts), 'USD');
  assert.equal(accountCurrencyOf('missing', accounts), 'EGP');
  assert.equal(transactionCurrency({ accountId: 'a2' }, accounts), 'USD',
    'historical row on a deleted USD account keeps its currency');

  const recurring = read('src/components/finance/FinanceRecurring.tsx');
  assert.ok(recurring.includes('groupAmountsByCurrency(monthlyEntries)'));
  assert.ok(!recurring.includes('rec.amount.toLocaleString()} EGP'), 'recurring row label is its currency');
  const installments = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(installments.includes('groupAmountsByCurrency(remainingEntries)'));
  assert.ok(!installments.includes('instAmt.toLocaleString()} EGP'), 'installment pay label is its currency');
  const txs = read('src/components/finance/FinanceTransactions.tsx');
  assert.ok(txs.includes('transactionCurrency(tx, financeAccounts)'));
  assert.ok(!txs.includes('tx.amount.toLocaleString()} EGP'), 'transaction row label is its currency');
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(dash.includes('groupAmountsByCurrency(upcomingEntries)'), 'dashboard dues grouped by currency');
  assert.ok(!dash.includes('tx.amount.toLocaleString()} EGP'), 'dashboard recent row label is its currency');
});

// ----------------------------------------------------------------- #19
check('#19: bulk certificates run the individual validation per student', () => {
  const today = day(0);
  assert.equal(validateCertificateForm({
    language: 'de', student: { status: 'active' }, recipientName: 'أحمد محمد',
    issueDate: today, today,
  }), 'arabic_name_in_latin_certificate');
  assert.equal(validateCertificateForm({
    language: 'de', student: { status: 'active' }, recipientName: 'Ahmed Mohamed',
    issueDate: day(30), today,
  }), 'issue_date_future');
  assert.equal(validateCertificateForm({
    language: 'en', student: { status: 'active' }, recipientName: 'Ahmed Mohamed',
    issueDate: '', today,
  }), 'issue_date_required');
  assert.equal(validateCertificateForm({
    language: 'de', student: { status: 'active' }, recipientName: 'Ahmed Mohamed',
    issueDate: today, today,
  }), null);

  const bulk = read('src/components/certificates/BulkCertificateModal.tsx');
  assert.ok(bulk.includes('validateCertificateForm({'), 'bulk validates with the shared helper');
  assert.ok(
    bulk.indexOf('validateCertificateForm({') < bulk.indexOf('addCertificatesBulk(payloadList)'),
    'validation runs before anything is stored'
  );
  assert.ok(
    bulk.indexOf('validateCertificateForm({') < bulk.indexOf('updateStudentCertificateNamesBulk(namesToUpdate)'),
    'validation runs before Latin names are persisted'
  );
});

// ----------------------------------------------------------------- #20
check('#20: partial collection counts in collected totals; weeks share the due rule', () => {
  assert.equal(reportCollectedAmount({ status: 'partial', amountDue: 1600, amountPaid: 800 } as any), 800);
  assert.equal(reportCollectedAmount({ status: 'pending', amountDue: 1600, amountPaid: 800 } as any), 800);
  assert.equal(reportCollectedAmount({ status: 'paid', amountDue: 1600, amountPaid: 0, discountAmount: 1600 } as any), 0,
    'fully discounted paid record collects 0, never the gross');
  assert.equal(reportCollectedAmount({ status: 'paid', amountDue: 1600, discountAmount: 200 } as any), 1400,
    'legacy paid record without amountPaid falls back to net due');
  assert.equal(reportCollectedAmount({ status: 'pending', amountDue: 1600 } as any), 0,
    'open record with no amountPaid collected nothing (never invented)');
  assert.equal(reportCollectedAmount({ status: 'exempted', amountDue: 1600, amountPaid: 800 } as any), 0);

  const reports = read('src/components/ReportsView.tsx');
  assert.ok(reports.includes('validPayments.reduce((sum, p) => sum + reportCollectedAmount(p), 0)'),
    'headline collected includes partials');
  // Review20 money P2: week unpaid and the headline both come from
  // getReportUnpaidContributions (Finance's debt rule).
  assert.ok((reports.match(/getReportUnpaidContributions\(validPayments, students, formatLocalDate\(\)\)/g) || []).length >= 2,
    'week unpaid uses the same contributions as the headline');
});

// ----------------------------------------------------------------- #21
check('#21: investment returns are computed on capital still present', () => {
  const txs: any[] = [
    { id: 't1', accountId: 'inv', type: 'adjustment', note: 'Recurring Contribution', amount: 1000, date: '2026-01-01' },
    { id: 't2', accountId: 'inv', type: 'expense', amount: 6000, date: '2026-02-01' }, // withdrawal
    { id: 't3', accountId: 'inv', type: 'transfer', toAccountId: 'cash', amount: 1000, date: '2026-03-01' },
    { id: 't4', accountId: 'inv', type: 'investment_return', amount: 500, date: '2026-02-15' },
    { id: 't5', accountId: 'inv', type: 'adjustment', note: 'Balance Adjustment', amount: -2000, date: '2026-02-20' },
    { id: 't6', accountId: 'other', type: 'expense', amount: 999, date: '2026-02-01' },
    { id: 't7', accountId: 'inv', type: 'income', amount: 2000, date: '2026-04-01' }, // deposit
  ];
  const events = investmentCapitalEvents(txs, 'inv');
  const initial = 10000;
  // Before the withdrawal: initial + contribution.
  assert.equal(initial + cumulativeContributionsAsOf(events, '2026-01-15'), 11000);
  // After withdrawing 6000: base drops (return tx + balance
  // adjustment never double-counted).
  assert.equal(initial + cumulativeContributionsAsOf(events, '2026-02-28'), 5000);
  // Transfer out drops it further; the April deposit raises it again.
  assert.equal(initial + cumulativeContributionsAsOf(events, '2026-03-31'), 4000);
  assert.equal(initial + cumulativeContributionsAsOf(events, '2026-04-30'), 6000);

  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(view.includes('investmentCapitalEvents(financeTransactions || [], acc.id)'),
    'return base reads every capital movement');
  // Review20 money F2: daily base clamped inline; monthly/yearly go
  // through investmentPeriodReturnBase, floored per segment.
  // Integrator: reinvest flag sanitized via isActive21.
  assert.ok(view.includes('? Math.max(0, isActive21(acc.reinvestReturns)'), 'daily base never negative');
  assert.ok(view.includes(': investmentPeriodReturnBase({'), 'monthly/yearly base is day-weighted');
});

console.log(`\nreview15Money: ${passed} checks passed`);
