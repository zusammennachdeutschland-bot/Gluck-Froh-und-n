import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { partiallyRecordedRemaining } from '../components/finance/AutoPaymentDetectionCard';
import { shouldSkipNoticeAsAlreadyRecorded } from '../shared/parentPortalService';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import {
  financeCategoryDeletionBlockers,
  investmentCapitalAfterDelta,
  investmentReturnPeriodFraction,
  isBalanceAdjustmentTransaction,
  monthlyCommitmentForInstallment,
} from '../services/financeService';

// Review18 money/portal/certificates lane: items 1-4, 17-22 + the
// review15/16/17 merge-conflict resolutions in the finance files.
// Run: npx tsx src/tests/review18Money.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

// ------------------------------------------------------- merge conflicts
check('conflicts: no markers left, both batches kept in finance files', () => {
  const files = [
    'src/components/finance/FinanceTransactions.tsx',
    'src/components/finance/modals/AddFinanceInstallmentModal.tsx',
    'src/components/finance/modals/AddFinanceTransactionModal.tsx',
    'src/components/finance/FinanceDashboard.tsx',
    'src/components/finance/FinanceInstallments.tsx',
    'src/components/finance/FinanceRecurring.tsx',
    'src/components/finance/FinanceView.tsx',
    'src/services/parentPortalSnapshotPublisher.ts',
  ];
  for (const f of files) {
    const src = read(f);
    assert.ok(!/^<{7}|^={7}$|^>{7}/m.test(src), `${f} still has conflict markers`);
  }
  // Signed display amount (17) WITH the account's real currency (15).
  const txs = read(files[0]);
  assert.ok(txs.includes("displayAmount.toLocaleString('en-US')} {transactionCurrency(tx, financeAccounts)}"));
  const dash = read(files[3]);
  // Integrator: dashboard prefixes '+' for income; currency still real.
  assert.ok(dash.includes("{isIncome ? '+' : ''}{displayAmount.toLocaleString('en-US')} {transactionCurrency(tx, financeAccounts)}"));
  // Calendar-day diff (17) WITH currency-grouped entries (15).
  // Integrator: due date normalized into dueDateStr first (variant
  // stored dates diffed wrong); calendar-day diff still used.
  assert.ok(dash.includes('calendarDayDiff(dueDateStr)'));
  assert.ok(dash.includes('accountCurrencyOf(inst.accountId, financeAccounts)'));
  assert.ok(dash.includes('groupAmountsByCurrency(upcomingEntries)'));
  assert.ok(dash.includes('sortTransactionsByDateDesc'));
  // Adjustment form rules (17) WITH live-account/date validation (16).
  const modal = read(files[2]);
  assert.ok(modal.includes('canSaveFinanceTransactionForm({'));
  assert.ok(modal.includes('isValidFinanceTransactionInput({ type, accountId, toAccountId, date }'));
  assert.ok(modal.includes('{saveError && ('));
  // Installment edit: status/remaining (16) WITH next-due re-anchor (17).
  const instModal = read(files[1]);
  assert.ok(instModal.includes('resolveInstallmentStatusAfterEdit'));
  assert.ok(instModal.includes('resolveInstallmentNextDueDateAfterEdit'));
  // Publisher: eligibility (15) WITH no-report + exempted (17).
  const pub = read(files[7]);
  assert.ok(pub.includes('if (!isEligiblePastLesson(l) || !isAttended(l)) return false;'));
  // Integrator: stale top-level exempted stamp no longer settles a
  // student whose entry says otherwise; entry exempted still owes 0.
  // Stale pin updated: top-level status is token-normalized
  // (tok34: padded/capitalised/Arabic exempted spellings) — stronger.
  assert.ok(pub.includes("if (tok34(l.paymentStatus) === 'exempted' && !entryStatus) return false;"));
});

// ------------------------------------------------------------------ #1
check('#1: second same-amount cycle notice after manual record is not swallowed', () => {
  const today = '2026-12-16';
  // Cycle 1 recorded manually at 09:00; parent pays cycle 2 and the
  // notice is created at 11:00. No open record (derived debt).
  const manualFirst: any[] = [{
    studentId: 's1', status: 'paid', amountPaid: 1600, paidDate: today,
    updatedAt: Date.parse('2026-12-16T09:00:00'),
  }];
  assert.equal(
    shouldSkipNoticeAsAlreadyRecorded(manualFirst, 's1', 1600, today, false, '2026-12-16T11:00:00'),
    false, 'payment predates the notice -> genuine second cycle, must record');
  // Retry after failed dismiss: notice 09:00, its recording 09:05.
  const recordedFromNotice: any[] = [{
    studentId: 's1', status: 'paid', amountPaid: 1600, paidDate: today,
    updatedAt: Date.parse('2026-12-16T09:05:00'),
  }];
  assert.equal(
    shouldSkipNoticeAsAlreadyRecorded(recordedFromNotice, 's1', 1600, today, false, '2026-12-16T09:00:00'),
    true, 'payment recorded after the notice -> retry duplicate, skip');
  // Open record still wins outright (review16 #5).
  assert.equal(
    shouldSkipNoticeAsAlreadyRecorded(recordedFromNotice, 's1', 1600, today, true, '2026-12-16T09:00:00'),
    false);
  // Legacy record without timestamps keeps the old guard.
  const legacy: any[] = [{ studentId: 's1', status: 'paid', amountPaid: 1600, paidDate: today }];
  assert.equal(
    shouldSkipNoticeAsAlreadyRecorded(legacy, 's1', 1600, today, false, '2026-12-16T11:00:00'),
    true, 'no timestamp evidence -> retry guard stands');
  const page = read('src/pages/ParentPortalManagementPage.tsx');
  assert.ok(page.includes('notice.createdAt'), 'page passes the notice creation time');
});

// ------------------------------------------------------------------ #2
check('#2: deleting a balance adjustment reverses the capital fold', () => {
  // Capital 1000, adjustment +10000 folds to 11000; deleting folds back.
  assert.equal(investmentCapitalAfterDelta(1000, 10000), 11000);
  assert.equal(investmentCapitalAfterDelta(11000, -10000), 1000);
  assert.equal(investmentCapitalAfterDelta(1000, -5000), 0, 'capital never negative');
  assert.equal(isBalanceAdjustmentTransaction({ type: 'adjustment', note: 'تسوية رصيد (+10,000 EGP)' }), true);
  assert.equal(isBalanceAdjustmentTransaction({ type: 'adjustment', note: 'Balance Adjustment (+5 EGP)' }), true);
  assert.equal(isBalanceAdjustmentTransaction({ type: 'adjustment', balanceAdjustment: true, note: 'edited note' } as any), true);
  assert.equal(isBalanceAdjustmentTransaction({ type: 'adjustment', note: 'Recurring Contribution' }), false,
    'generated contribution never folded into capital');
  assert.equal(isBalanceAdjustmentTransaction({ type: 'adjustment', note: 'manual fix' }), false,
    'manual adjustment never folded into capital');
  assert.equal(isBalanceAdjustmentTransaction({ type: 'income', note: 'تسوية رصيد' }), false);
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('capitalReversal'), 'delete path reverses capital');
  assert.ok(app.includes('Review18 #2: editing a balance adjustment'), 'edit path moves capital by delta');
  const modal = read('src/components/finance/modals/BalanceAdjustmentModal.tsx');
  assert.ok(modal.includes('balanceAdjustment: true'), 'modal stamps the marker');
});

// ------------------------------------------------------------------ #3
check('#3: monthly/yearly return pro-rates by elapsed period', () => {
  // Created 31 Dec, yearly trigger 1 Jan: 1 day of 365.
  const yearly = investmentReturnPeriodFraction('yearly', '2027-01-01', '2026-12-31T10:00:00');
  assert.ok(Math.abs(yearly - 1 / 365) < 1e-9, `yearly fraction ${yearly}`);
  assert.ok(Math.abs(100000 * 0.12 * yearly - 32.88) < 0.01, 'one day earns ~32.88, not 12000');
  // Created 31 Jan, monthly trigger 1 Feb: 1 day of January's 31.
  const monthly = investmentReturnPeriodFraction('monthly', '2026-02-01', '2026-01-31');
  assert.ok(Math.abs(monthly - 1 / 31) < 1e-9);
  // Existed the whole period: full return.
  assert.equal(investmentReturnPeriodFraction('yearly', '2027-01-01', '2025-06-15'), 1);
  assert.equal(investmentReturnPeriodFraction('monthly', '2026-02-01', '2025-06-15'), 1);
  // Mid-period creation: created 16 Jan -> 16 of 31 days to 1 Feb.
  assert.ok(Math.abs(investmentReturnPeriodFraction('monthly', '2026-02-01', '2026-01-16') - 16 / 31) < 1e-9);
  // Daily is already per-day; unknown start keeps legacy full period.
  assert.equal(investmentReturnPeriodFraction('daily', '2026-02-01', '2026-01-31'), 1);
  assert.equal(investmentReturnPeriodFraction('yearly', '2027-01-01', undefined), 1);
  const view = read('src/components/finance/FinanceView.tsx');
  // Review20 money F2: pro-rating moved into the day-weighted
  // investmentPeriodReturnBase (capital weighted by days present).
  assert.ok(view.includes('investmentPeriodReturnBase({'), 'FinanceView pro-rates via day-weighted base');
});

// ------------------------------------------------------------------ #4
check('#4: partially recorded transfer remainder is visible, dismiss is two-step', () => {
  const partial = partiallyRecordedRemaining({
    amount: 3200,
    recordedAllocations: [{ cycleId: 'c1', studentId: 's1', amount: 1600 }],
  } as any);
  assert.deepEqual(partial, { recorded: 1600, remaining: 1600 });
  assert.deepEqual(
    partiallyRecordedRemaining({ amount: 3200, recordedAllocations: [] } as any),
    { recorded: 0, remaining: 3200 });
  assert.deepEqual(
    partiallyRecordedRemaining({
      amount: 3200,
      recordedAllocations: [
        { cycleId: 'c1', studentId: 's1', amount: 1600 },
        { cycleId: 'c2', studentId: 's1', amount: 1600 },
      ],
    } as any),
    { recorded: 3200, remaining: 0 });
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('dismissArmedRef'), 'first dismiss tap only arms');
  assert.ok(card.includes('still unrecorded'), 'card banner names the remainder');
  // Confirmation stays manual: recording still only via handleConfirm.
  assert.ok(card.includes('THE ONLY recording path'), 'no auto-mark-paid introduced');
});

// ----------------------------------------------------------------- #17
check('#17: Reports settle bills nobody when absence is only general state', () => {
  const students: any[] = [{ id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g1' }];
  const generalAbsent: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-10', status: 'completed', amountDue: 400,
    report: { attendanceStatus: 'absent' }, // no per-student map (old report)
  };
  assert.deepEqual(resolveReportGroupPayTargets(generalAbsent, students, 400, null, '2026-12-16'), [],
    'whole group absent in general state -> nobody billed');
  // Per-student entry wins over the general state.
  const mixed: any = {
    ...generalAbsent,
    report: { attendanceStatus: 'absent', studentAttendance: { s1: 'present' } },
  };
  const targets = resolveReportGroupPayTargets(mixed, students, 400, null, '2026-12-16');
  assert.deepEqual(targets.map((t) => t.studentId), ['s1']);
  // General present + no map still bills (unchanged behaviour).
  const present: any = { ...generalAbsent, report: { attendanceStatus: 'present' } };
  assert.equal(resolveReportGroupPayTargets(present, students, 400, null, '2026-12-16').length, 2);
});

// ----------------------------------------------------------------- #18
check('#18: down payment covering principal completes the plan at creation', () => {
  const modal = read('src/components/finance/modals/AddFinanceInstallmentModal.tsx');
  assert.ok(modal.includes("status: remaining <= 0 ? 'completed' : 'active'"),
    'remaining 0 (down >= principal) is born completed');
});

// ----------------------------------------------------------------- #19
check('#19: monthly commitment caps at the smaller final remainder', () => {
  // The component caps the monthly equivalent at remAmt.
  assert.equal(Math.min(monthlyCommitmentForInstallment('monthly', 1000), 100), 100);
  assert.equal(Math.min(monthlyCommitmentForInstallment('weekly', 1000), 100), 100);
  assert.equal(Math.min(monthlyCommitmentForInstallment('monthly', 1000), 5000), 1000,
    'plenty remaining -> full installment commitment');
  const inst = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(inst.includes('Math.min(monthlyCommitmentForInstallment(inst.frequency, instAmt), remAmt)'),
    'summary caps commitment at remaining');
});

// ----------------------------------------------------------------- #20
check('#20: category deletion blocked by recurring/installments/subcategories', () => {
  const refs = {
    transactions: [] as any[],
    recurring: [{ categoryId: 'cat1', deleted: false }],
    installments: [] as any[],
    categories: [
      { id: 'cat1', deleted: false },
      { id: 'sub1', parentId: 'cat1', deleted: false },
    ],
  };
  assert.deepEqual(financeCategoryDeletionBlockers('cat1', refs), ['recurring', 'subcategories']);
  assert.deepEqual(
    financeCategoryDeletionBlockers('cat1', { ...refs, recurring: [], categories: [{ id: 'cat1' }] }),
    [], 'unreferenced category deletes cleanly');
  assert.deepEqual(
    financeCategoryDeletionBlockers('cat1', {
      transactions: [{ categoryId: 'cat1', deleted: true }],
      recurring: [{ categoryId: 'cat1', deleted: true }],
      installments: [{ categoryId: 'cat1', deleted: false }],
      categories: [],
    }),
    ['installments'], 'deleted references do not block');
  const modal = read('src/components/finance/modals/FinanceCategoryManagerModal.tsx');
  assert.ok(modal.includes('financeCategoryDeletionBlockers(id'), 'manager checks all references');
  assert.ok(modal.includes('legacy\n  // orphan') || modal.includes('orphan'), 'orphan subcategories surface');
});

// ----------------------------------------------------------------- #21
check('#21: portal fee total spans both due cycles beside the two-cycle debt', () => {
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const group: any = {
    id: 'g1', name: 'Gruppe', grade: 'Grade 5', monthlyPackagePrice: 1600, sessionCount: 4,
    scheduleDays: [], type: 'online',
  };
  const student: any = {
    id: 's1', name: 'Ali', groupId: 'g1', grade: 'Grade 5', joinedDate: day(-90),
    parentName: 'P', parentPhone: '', studentPhone: '', documents: [], status: 'active',
  };
  // Two full unpaid cycles: 8 completed lessons, no payments.
  const lessons: any[] = Array.from({ length: 8 }, (_, i) => ({
    id: `l${i + 1}`, groupId: 'g1', groupName: 'Gruppe', title: 'Gruppe',
    date: day(-56 + i * 7), time: '10:00', type: 'online', status: 'completed',
    paymentStatus: 'pending', amountDue: 400,
    sessionNumber: (i % 4) + 1, totalSessionsInPackage: 4, grade: 'Grade 5',
    report: { studentAttendance: { s1: 'present' } },
  }));
  const snap: any = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], []);
  assert.equal(snap.payment.amountDue, 3200, 'two cycles due');
  assert.equal(snap.payment.cycleTotal, 3200, 'fee total covers both cycles, not one');
  assert.equal(snap.payment.cyclePaid, 0);
  assert.equal(snap.payment.cycleTotal - snap.payment.cyclePaid, snap.payment.amountDue,
    'fee - paid = due');

  // Partially paid variant (supersedes the old N9-F10 clamp): each
  // cycle 800 of 1600 paid -> fee 3200, paid 1600, due 1600.
  const payments: any[] = [0, 1].map((i) => ({
    id: `pay_c${i + 1}`, studentId: 's1', studentName: 'Ali', groupId: 'g1', groupName: 'Gruppe',
    status: 'partial', amountDue: 1600, amountPaid: 800, dueDate: day(-30 + i * 28),
    paidDate: day(-10 + i), createdAt: `${day(-10 + i)}T10:00:00.000Z`,
    lessonIds: lessons.slice(i * 4, i * 4 + 4).map((l) => l.id),
  }));
  const snap2: any = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], payments);
  assert.equal(snap2.payment.cycleTotal, 3200, 'fee spans both cycles');
  assert.equal(snap2.payment.cyclePaid, 1600, 'paid sums both cycles, unclamped by one fee');
  assert.equal(snap2.payment.amountDue, 1600);
  assert.equal(snap2.payment.cycleTotal - snap2.payment.cyclePaid, snap2.payment.amountDue);
});

// ----------------------------------------------------------------- #22
check('#22: bulk certificate summary reports the failed count and names', () => {
  const utils = read('src/utils/certificateExportUtils.ts');
  assert.ok(utils.includes('failedCount: failedNames.length'), 'batch result counts failures');
  assert.ok(utils.includes('failedNames.push(recipient)'), 'failed recipients named');
  const center = read('src/components/certificates/CertificateCenter.tsx');
  assert.ok(center.includes('res.failedCount > 0'), 'summary warns when any failed');
  assert.ok(center.includes('res.failedNames.join'), 'summary names the missing certificates');
});

console.log(`\nreview18Money: ${passed} checks passed`);
