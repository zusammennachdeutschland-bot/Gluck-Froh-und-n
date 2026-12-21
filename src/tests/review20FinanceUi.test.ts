import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findArabicReportPreviousHomework } from '../components/ArabicParentReportModal';
import { buildAllMeetingsExportForAi } from '../services/aiMeetingExportService';
import {
  computeFinanceAccountStats,
  dedupeInvestmentPeriodTransactions
} from '../components/finance/FinanceAccounts';
import { installmentSaveBlockReason } from '../components/finance/modals/AddFinanceInstallmentModal';
import {
  financeNotificationExistsForPeriod,
  isInstallmentDueOnOrBefore
} from '../components/finance/FinanceView';
import { reportCollectedEntries } from '../components/ReportsView';
import type { FinanceTransaction, Group, Lesson, PaymentRecord } from '../types';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function lesson(overrides: Partial<Lesson>): Lesson {
  return {
    id: 'l1', groupId: 'g1', date: '2026-12-10', time: '17:00',
    status: 'completed', ...overrides
  } as Lesson;
}

// ---- #4: future lesson's homework is never "previous homework" ----
{
  const current = lesson({ id: 'cur', date: '2026-12-10', time: '17:00' });
  const future = lesson({
    id: 'fut', date: '2026-12-17', time: '17:00',
    report: { arabicHomeworkRequired: 'واجب مستقبلي' } as Lesson['report']
  });
  assert.equal(
    findArabicReportPreviousHomework([future], current, 'g1', undefined, undefined),
    '',
    '#4: only a future homework exists -> empty, not the future homework'
  );

  const earlier = lesson({
    id: 'ear', date: '2026-12-03', time: '5:00 م',
    report: { arabicHomeworkRequired: 'واجب سابق' } as Lesson['report']
  });
  assert.equal(
    findArabicReportPreviousHomework([future, earlier], current, 'g1', undefined, undefined),
    'واجب سابق',
    '#4: earlier lesson (Arabic time marker) wins over the future one'
  );

  // Same date, later clock time in 12-hour form must not leak either.
  const sameDayLater = lesson({
    id: 'late', date: '2026-12-10', time: '9:00 PM',
    report: { homeworkDescription: 'later today' } as Lesson['report']
  });
  const sameDayEarlier = lesson({
    id: 'early', date: '2026-12-10', time: '3:00 PM',
    homeworkTitle: 'earlier today'
  });
  assert.equal(
    findArabicReportPreviousHomework([sameDayLater, sameDayEarlier], current, 'g1', undefined, undefined),
    'earlier today',
    '#4: 12-hour times parse; same-day later lesson excluded'
  );

  // Unparseable time: prior only when the DATE alone proves it.
  const unparseableFuture = lesson({
    id: 'uf', date: '2026-12-20', time: 'whenever',
    report: { homeworkDescription: 'nope' } as Lesson['report']
  });
  const unparseablePast = lesson({
    id: 'up', date: '2026-12-01', time: 'whenever',
    report: { homeworkDescription: 'yes' } as Lesson['report']
  });
  assert.equal(
    findArabicReportPreviousHomework([unparseableFuture], current, 'g1', undefined, undefined),
    '',
    '#4: unparseable future time is not assumed prior'
  );
  assert.equal(
    findArabicReportPreviousHomework([unparseableFuture, unparseablePast], current, 'g1', undefined, undefined),
    'yes',
    '#4: unparseable time on a strictly earlier date still counts'
  );
}

// ---- #7: AI export horizon excludes explicit lessons beyond range ----
{
  const group = {
    id: 'g1', name: 'G1', type: 'online', status: 'active',
    schedules: [{ day: 'Mo', time: '18:00' }], scheduleRecurrence: 'weekly'
  } as unknown as Group;
  const farFuture = lesson({ id: 'far', date: '2027-06-07', time: '18:00', status: 'scheduled' });
  const payload = buildAllMeetingsExportForAi({
    groups: [group],
    lessons: [farFuture],
    referenceDate: new Date(2026, 11, 17, 8, 0, 0),
    horizonDays: 30
  });
  assert.ok(payload.meetings.every(m => m.date <= payload.rangeEndDate),
    '#7: no meeting beyond rangeEndDate');
  assert.ok(!payload.meetings.some(m => m.date === '2027-06-07'),
    '#7: explicit lesson 6 months out is excluded from a 30-day export');
  assert.ok(payload.meetings.length > 0, '#7: in-range projection still exported');
}

// ---- #10 + #3: account stats count returns/adjustments, dedupe periods ----
{
  const tx = (o: Partial<FinanceTransaction>): FinanceTransaction => ({
    id: Math.random().toString(36).slice(2), accountId: 'inv1', amount: 0,
    type: 'income', date: '2026-12-01', createdAt: '2026-12-01', ...o
  } as FinanceTransaction);
  const stats = computeFinanceAccountStats([
    tx({ type: 'investment_return', amount: 500, investmentPeriodKey: 'inv1:return:2026-12-01' }),
    // same period minted on a second device — counts once (#3)
    tx({ type: 'investment_return', amount: 500, investmentPeriodKey: 'inv1:return:2026-12-01' }),
    tx({ type: 'adjustment', amount: 200 }),
    tx({ type: 'adjustment', amount: -50 }),
    tx({ type: 'income', amount: 100 }),
    tx({ type: 'expense', amount: 30 }),
    tx({ type: 'transfer', amount: 999, accountId: 'inv1', toAccountId: 'inv1' }), // self: neither
    tx({ type: 'transfer', amount: 70, accountId: 'other', toAccountId: 'inv1' }),
    tx({ type: 'investment_return', amount: 12345, accountId: 'other' }) // not this account
  ], 'inv1');
  assert.equal(stats.income, 500 + 200 + 100 + 70, '#10/#3: return once + signed adjustment + income + transfer-in');
  assert.equal(stats.expense, 50 + 30, '#10: negative adjustment is money out');

  const deduped = dedupeInvestmentPeriodTransactions([
    { investmentPeriodKey: 'k1' }, { investmentPeriodKey: 'k1' },
    {}, {}, { investmentPeriodKey: 'k2', deleted: true }
  ]);
  assert.equal(deduped.length, 3, '#3: duplicate key dropped, keyless kept, deleted dropped');
}

// ---- #11: installment save blockers ----
{
  assert.equal(installmentSaveBlockReason(1000, 1500, '2027-01-01'), 'down-exceeds-original');
  assert.equal(installmentSaveBlockReason(1000, 1000, '2027-01-01'), null, 'down == principal is fine (completed plan)');
  assert.equal(installmentSaveBlockReason(1000, 0, ''), 'missing-first-due-date');
  assert.equal(installmentSaveBlockReason(1000, 0, '  '), 'missing-first-due-date');
  assert.equal(installmentSaveBlockReason(1000, 200, '2027-01-01'), null);
  const modal = src('../components/finance/modals/AddFinanceInstallmentModal.tsx');
  assert.ok((modal.match(/installmentSaveBlockReason\(orig, down, firstDueDate\)/g) || []).length >= 2,
    '#11: guard runs in handleSave AND save-anyway doSave');
  assert.ok(modal.includes('|| !firstDueDate}'), '#11: save button disabled without first-due date');
}

// ---- #12: skipped-periods label uses the account currency ----
{
  const recurring = src('../components/finance/FinanceRecurring.tsx');
  assert.ok(!recurring.includes("skippedPeriodsTotal(rec).toLocaleString('en-US')} EGP"),
    '#12: no hardcoded EGP on skipped-periods total');
  assert.equal(
    (recurring.match(/skippedPeriodsTotal\(rec\)\.toLocaleString\('en-US'\)\} \$\{accountCurrencyOf\(rec\.accountId, financeAccounts\)\}/g) || []).length,
    3, '#12: all three languages use accountCurrencyOf');
}

// ---- #13: installment due date + per-period notification dedupe ----
{
  assert.equal(isInstallmentDueOnOrBefore('2026-12-18', '2026-12-17'), false, '#13: tomorrow is not due today');
  assert.equal(isInstallmentDueOnOrBefore('2026-12-17', '2026-12-17'), true, '#13: due today');
  assert.equal(isInstallmentDueOnOrBefore('2026-12-01', '2026-12-17'), true, '#13: overdue');
  assert.equal(isInstallmentDueOnOrBefore('', '2026-12-17'), false);
  assert.equal(isInstallmentDueOnOrBefore(undefined, '2026-12-17'), false);

  // Late-January bill notified 1 Feb (stamped with its period due date)
  // must not suppress February's own notification.
  const notifications = [{ relatedId: 'bill1', dueDate: '2027-01-31' }];
  assert.equal(financeNotificationExistsForPeriod(notifications, 'bill1', '2027-01-31'), true);
  assert.equal(financeNotificationExistsForPeriod(notifications, 'bill1', '2027-02-28'), false,
    '#13: February period still notifies');
  const view = src('../components/finance/FinanceView.tsx');
  assert.ok(!view.includes("dueDate?.startsWith(today.substring(0,7))") &&
            !view.includes("dueDate?.startsWith(today.substring(0, 7))"),
    '#13: current-month dedupe key is gone');
  assert.ok(view.includes('dueDate: instDueStr') && view.includes('dueDate: recDueStr'),
    '#13: notifications stamp the period due date');
}

// ---- #2 display side: topped-up partial splits by collection history ----
{
  const base = {
    id: 'p1', studentId: 's1', amountDue: 1600, amountPaid: 1600,
    status: 'paid', dueDate: '2026-12-01', paidDate: '2026-12-01'
  } as unknown as PaymentRecord;
  const withHistory = {
    ...base,
    paymentHistory: [
      { date: '2026-12-01', amount: 800 },
      { date: '2026-12-17', amount: 800 }
    ]
  } as unknown as PaymentRecord;
  assert.deepEqual(reportCollectedEntries(withHistory), [
    { date: '2026-12-01', amount: 800 },
    { date: '2026-12-17', amount: 800 }
  ], '#2: top-up lands on the day it arrived, not backdated');
  assert.deepEqual(reportCollectedEntries(base),
    [{ date: '2026-12-01', amount: 1600 }],
    '#2: legacy record without history keeps the single paidDate bucket');
  assert.deepEqual(
    reportCollectedEntries({ ...base, amountPaid: 0, status: 'partial' } as PaymentRecord),
    [], '#2: 0 collected = no entries (never invented)');
}

// ---- #3 dashboard wiring + below-threshold account modal seed ----
{
  const dash = src('../components/finance/FinanceDashboard.tsx');
  assert.equal((dash.match(/dedupeInvestmentPeriodTransactions\(/g) || []).length, 2,
    '#3: this-month and last-6-months income both dedupe');
  const acctModal = src('../components/finance/modals/AddFinanceAccountModal.tsx');
  assert.ok(acctModal.includes('existingAccount ? String(money21(existingAccount.currentBalance))'), // Integrator: money21 seed
    'below-threshold: edit "Current Balance" seeds currentBalance, not opening');
  assert.ok(!acctModal.includes('existingAccount?.initialBalance?.toString()'),
    'below-threshold: opening balance no longer seeds the current field');
}

console.log('review20FinanceUi: all assertions passed');
