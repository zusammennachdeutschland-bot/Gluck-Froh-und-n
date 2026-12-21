import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { suggestTransferAccountId } from '../services/autoPaymentDetectionService';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import { scaleDiscountAfterLessonRemoval } from '../context/AppContext';
import {
  calendarDayDiff,
  canSaveFinanceTransactionForm,
  resolveInstallmentNextDueDateAfterEdit,
  resolveRecurringCategoryId,
  resolveTransactionDisplayAmount,
} from '../services/financeService';

// Review17 money/reports/portal stream: items 1-6, 17-21.
// Run: npx tsx src/tests/review17Money.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

// ------------------------------------------------------------------ #1
check('#1: Reports pay targets bill nobody for a future lesson', () => {
  const lesson: any = {
    id: 'l-future', groupId: 'g1', date: '2026-12-23', status: 'scheduled', amountDue: 400,
  };
  const students: any[] = [{ id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g1' }];
  assert.deepEqual(resolveReportGroupPayTargets(lesson, students, 400, null, '2026-12-16'), []);
  // Same lesson once its day arrives bills normally.
  assert.equal(resolveReportGroupPayTargets(lesson, students, 400, null, '2026-12-23').length, 2);
  const src = read('src/components/ReportsView.tsx');
  assert.ok(src.includes("!(normalizeDateToISO(l.date || '') > formatLocalDate())"),
    'Pay button hidden for future lessons');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('Review17 #1: a future lesson has not been taught'),
    'updateLessonPaymentStatus choke point refuses future paid');
});

check('#1: dues single-lesson list excludes future scheduled lessons', () => {
  const lessons: any[] = [
    { id: 'past', date: '2026-12-10', status: 'scheduled', paymentStatus: 'pending', amountDue: 400, studentId: 's1', title: 'Past' },
    { id: 'future', date: '2026-12-23', status: 'scheduled', paymentStatus: 'pending', amountDue: 400, studentId: 's1', title: 'Future' },
    { id: 'future-done', date: '2026-12-24', status: 'completed', paymentStatus: 'pending', amountDue: 400, studentId: 's1', title: 'FutureDone' },
  ];
  const listed = selectUnpaidSingleLessons({
    lessons, payments: [], groups: [], students: [{ id: 's1', name: 'Ali' } as any],
    todayStr: '2026-12-16',
  });
  assert.deepEqual(listed.map((l) => l.id), ['past']);
});

// ------------------------------------------------------------------ #2
check('#2: Reports bills the custom-priced student their own price', () => {
  const group: any = { id: 'g1', name: 'Gruppe', monthlyPackagePrice: 1600, sessionCount: 4 };
  const lesson: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-10', status: 'completed', amountDue: 400,
    studentPayments: {
      // Recorded share wins even over current pricing.
      recorded: { paymentStatus: 'partial', amountPaid: 100, amountDue: 300 },
    },
  };
  const students: any[] = [
    { id: 'regular', groupId: 'g1' },
    // Custom bundle 1200/4 = 300 per lesson in a 400/lesson group.
    { id: 'custom', groupId: 'g1', paymentPlan: 'custom_bundle', customBundlePrice: 1200, bundleSize: 4 },
    { id: 'recorded', groupId: 'g1' },
  ];
  const targets = resolveReportGroupPayTargets(lesson, students, 400, group, '2026-12-16');
  assert.deepEqual(targets, [
    { studentId: 'regular', amount: 400, remaining: 400 },
    { studentId: 'custom', amount: 300, remaining: 300 },
    { studentId: 'recorded', amount: 300, remaining: 200 },
  ]);
});

// ------------------------------------------------------------------ #3
check('#3: detected transfer suggests bank/wallet account, last-4 wins', () => {
  const accounts: any[] = [
    { id: 'cash', type: 'cash', name: 'Cash' },
    { id: 'bank1', type: 'bank', name: 'CIB', accountNumber: '1000 1234' },
    { id: 'bank2', type: 'bank', name: 'Other', accountNumber: '9999' },
    { id: 'wallet', type: 'wallet', name: 'VF Cash' },
    { id: 'gone', type: 'bank', name: 'Deleted', deleted: true },
  ];
  assert.equal(suggestTransferAccountId({ source: 'instapay', accountLast4: '1234' }, accounts), 'bank1');
  assert.equal(suggestTransferAccountId({ source: 'instapay' }, accounts), 'bank1');
  assert.equal(suggestTransferAccountId({ source: 'bank' }, accounts), 'bank1');
  assert.equal(suggestTransferAccountId({ source: 'vodafonecash' }, accounts), 'wallet');
  assert.equal(suggestTransferAccountId({ source: 'vodafonecash' }, [accounts[0]]), undefined);
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('accountId: accountFor(transfer) || undefined'), 'confirm passes picked account');
  assert.ok(card.includes('suggestTransferAccountId(transfer, liveAccounts)'), 'picker defaults by channel');
  const parent = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(parent.includes('financeAccounts={financeAccounts}'), 'parent supplies accounts');
});

// ------------------------------------------------------------------ #4
check('#4: confirm books on transfer date; markCyclePaymentPaid clamps future', () => {
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('paidDate: transfer.transferDateIso'), 'card passes transfer date');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('const effectivePaidDate = paidDateIso && paidDateIso <= today ? paidDateIso : today;'),
    'future/invalid paidDate clamps to today');
  assert.ok(app.includes('date: effectivePaidDate,'), 'income tx dated on transfer date');
  assert.ok(app.includes('paidDate: cappedPaid > 0 ? effectivePaidDate : undefined'),
    'new record paidDate is transfer date');
});

// ------------------------------------------------------------------ #5
check('#5: portal counts completed lessons without a report', () => {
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
    id: 's1', name: 'Ali', groupId: 'g1', grade: 'Grade 5', joinedDate: day(-60),
    parentName: 'P', parentPhone: '', studentPhone: '', documents: [], status: 'active',
  };
  const lessons: any[] = [1, 2].map((n) => ({
    id: `l${n}`, groupId: 'g1', groupName: 'Gruppe', title: 'Gruppe',
    date: day(-14 + n * 7), time: '10:00', type: 'online', status: 'completed',
    paymentStatus: 'pending', amountDue: 400, sessionNumber: n, totalSessionsInPackage: 4,
    grade: 'Grade 5',
    // NO report — the bug: portal ignored these entirely.
  }));
  const snap: any = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], []);
  assert.equal(snap.payment.amountDue, 400, 'one slice owed mid-cycle, not 0');
  assert.deepEqual(snap.cycle, { current: 2, total: 4 }, 'cycle position from newest completed lesson');
});

// ------------------------------------------------------------------ #6
check('#6: partial exemption scales the discount proportionally', () => {
  // 1600 due, 400 discount, 1 of 4 exempted -> discount 300,
  // remaining (1600-400) - 300 = 900, never 800.
  assert.equal(scaleDiscountAfterLessonRemoval(400, 4, 1), 300);
  assert.equal(scaleDiscountAfterLessonRemoval(400, 4, 2), 200);
  assert.equal(scaleDiscountAfterLessonRemoval(400, 4), 300, 'default removes one');
  assert.equal(scaleDiscountAfterLessonRemoval(0, 4, 1), 0);
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('Number(liveTarget.discountAmount || 0), targetIds.length, exemptedCount'),
    'exemptCyclePayment scales by exempted count');
  assert.ok(app.includes('PERSIST the scaled discount'),
    'exemptSingleLesson persists scaled discountAmount');
});

// ----------------------------------------------------------------- #17
check('#17: calendarDayDiff is exact at the 7-day boundary', () => {
  assert.equal(calendarDayDiff('2026-12-23', '2026-12-16'), 7);
  assert.equal(calendarDayDiff('2026-12-16', '2026-12-16'), 0);
  assert.equal(calendarDayDiff('2026-12-15', '2026-12-16'), -1);
  assert.equal(calendarDayDiff('2027-01-01', '2026-12-16'), 16);
  assert.equal(calendarDayDiff('', '2026-12-16'), null);
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(dash.includes('calendarDayDiff(dueDateStr)'), 'obligations use calendar diff (Team14 firstDue fallback)');
  assert.ok((dash.match(/calendarDayDiff\(dueDateStr\)/g) || []).length >= 2, 'recurring obligations use calendar diff');
});

// ----------------------------------------------------------------- #18
check('#18: adjustment edit can save (signed, no category)', () => {
  const base = { categoryId: '', accountId: 'a1' };
  assert.equal(canSaveFinanceTransactionForm({ ...base, type: 'adjustment', amount: '-500' }), true);
  assert.equal(canSaveFinanceTransactionForm({ ...base, type: 'adjustment', amount: '500' }), true);
  assert.equal(canSaveFinanceTransactionForm({ ...base, type: 'adjustment', amount: '0' }), false);
  assert.equal(canSaveFinanceTransactionForm({ ...base, type: 'expense', amount: '-500', categoryId: 'c1' }), false);
  assert.equal(canSaveFinanceTransactionForm({ ...base, type: 'expense', amount: '500' }), false, 'expense still needs category');
  assert.equal(canSaveFinanceTransactionForm({ ...base, type: 'expense', amount: '500', categoryId: 'c1' }), true);
  assert.equal(canSaveFinanceTransactionForm({ type: 'transfer', amount: '5', accountId: 'a1', toAccountId: 'a1' }), false);
  const modal = read('src/components/finance/modals/AddFinanceTransactionModal.tsx');
  assert.ok(modal.includes("'income' | 'expense' | 'transfer' | 'adjustment'"), 'modal accepts adjustment type');
});

// ----------------------------------------------------------------- #19
check('#19: recurring category always matches its type', () => {
  const cats: any[] = [
    { id: 'exp1', type: 'expense', name: 'Rent' },
    { id: 'inc1', type: 'income', name: 'Salary' },
    { id: 'incGone', type: 'income', name: 'Old', deleted: true },
  ];
  assert.equal(resolveRecurringCategoryId(cats, 'income', 'exp1'), 'inc1',
    'switching to income drops the expense category');
  assert.equal(resolveRecurringCategoryId(cats, 'expense', 'inc1'), 'exp1');
  assert.equal(resolveRecurringCategoryId(cats, 'income', 'inc1'), 'inc1', 'matching category kept');
  assert.equal(resolveRecurringCategoryId([cats[0]], 'income', 'exp1'), '', 'no income category -> blocked');
  const modal = read('src/components/finance/modals/AddFinanceRecurringModal.tsx');
  assert.ok(modal.includes("resolveRecurringCategoryId(financeCategories, 'income', categoryId)"),
    'type switch resets category');
});

// ----------------------------------------------------------------- #20
check('#20: editing first due/frequency moves nextDueDate', () => {
  const overdue: any = {
    firstDueDate: '2026-11-01', frequency: 'monthly', nextDueDate: '2026-11-01',
    paidInstallments: 0, status: 'active',
  };
  assert.equal(
    resolveInstallmentNextDueDateAfterEdit(overdue, '2027-01-15', 'monthly'),
    '2027-01-15', 're-anchored future first date un-overdues the plan');
  const partPaid: any = { ...overdue, paidInstallments: 2, nextDueDate: '2027-01-01' };
  assert.equal(
    resolveInstallmentNextDueDateAfterEdit(partPaid, '2026-11-01', 'weekly'),
    '2026-11-15', 'frequency change re-derives from first date + paid periods');
  assert.equal(
    resolveInstallmentNextDueDateAfterEdit(partPaid, '2026-11-01', 'monthly'),
    '2027-01-01', 'unchanged schedule keeps stored nextDueDate');
  assert.equal(
    resolveInstallmentNextDueDateAfterEdit({ ...partPaid, status: 'completed' }, '2027-02-01', 'weekly'),
    '2027-01-01', 'completed plan untouched');
  const modal = read('src/components/finance/modals/AddFinanceInstallmentModal.tsx');
  assert.ok(modal.includes('nextDueDate: resolveInstallmentNextDueDateAfterEdit('), 'modal saves moved nextDueDate');
});

// ----------------------------------------------------------------- #21
check('#21: adjustment sign reads correctly in ledgers', () => {
  const adj = (amount: number): any => ({ type: 'adjustment', amount, accountId: 'a1' });
  assert.equal(resolveTransactionDisplayAmount(adj(500)), 500);
  assert.equal(resolveTransactionDisplayAmount(adj(-500)), -500);
  assert.equal(resolveTransactionDisplayAmount(adj(500), 'a1', 'cash'), 500);
  assert.equal(resolveTransactionDisplayAmount(adj(-500), 'a1', 'cash'), -500);
  assert.equal(resolveTransactionDisplayAmount({ type: 'expense', amount: 500, accountId: 'a1' } as any), -500);
  assert.equal(resolveTransactionDisplayAmount({ type: 'income', amount: 500, accountId: 'a1' } as any), 500);
  const accounts = read('src/components/finance/FinanceAccounts.tsx');
  assert.ok(accounts.includes('resolveTransactionDisplayAmount(tx, selectedAccount.id, selectedAccount.type)'),
    'account ledger uses signed amount');
});

console.log(`\nreview17Money: ${passed} checks passed`);
