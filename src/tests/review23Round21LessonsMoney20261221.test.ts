/** Review23 round21 LESSONS/MONEY.
 * Rounds 1-20 normalised variant tokens / boolean money on due,
 * report, morning and auto-payment surfaces, but FinanceStudentPayments
 * internals (named lead), the finance accounts/dashboard/transactions/
 * installments/view components, financeService money helpers, the
 * cycle-anchor preservation, calendar projection/conflicts and the
 * report-history rows still compared raw stored tokens and read a
 * boolean as 1 EGP / session 1. Variant must equal canonical;
 * boolean/missing money is 0, never paid/notice; archived = absent.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round21LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeAccountBalance, cumulativeContributionsAsOf, monthlyCommitmentForInstallment,
  installmentBookAmount, resolveInstallmentRemainingAmount, recomputeInstallmentRemainingAmount,
  investmentCapitalBase, investmentCapitalAfterDelta, resolveInvestmentCapitalEdit,
  installmentStatusForRemaining, resolveInstallmentStatusAfterEdit, splitPaymentAcrossLessons,
  calculateStudentDueBannerTotals, computeStudentPaymentGains, reconcilePaymentHistoryEntries,
  appendPaymentHistory, groupAmountsByCurrency, sumAccountBalancesByCurrency,
  getFinanceAccountDeletionImpact, invalidFinanceAccountMoneyField, resolveFinanceAccountId,
  isFinanceRecurringActive, resolveRecurringCategoryId, investmentPeriodReturnBase,
  resolveInstallmentNextDueDateAfterEdit,
} from '../services/financeService';
import { computeFinanceAccountStats, dedupeInvestmentPeriodTransactions as dedupeAcct } from '../components/finance/FinanceAccounts';
import { isManualFinanceTransaction } from '../components/finance/FinanceTransactions';
import { partiallyRecordedRemaining, confirmableCyclesForDayFilter } from '../components/finance/AutoPaymentDetectionCard';
import { getDefaultThemeForType } from '../components/finance/BankCard';
import { installmentSaveBlockReason } from '../components/finance/modals/AddFinanceInstallmentModal';
import { computeRecurringCatchUp, skippedPeriodsTotal } from '../components/finance/FinanceRecurring';
import { buildPreservedAnchorFieldsForBareStartingChange } from '../utils/lessonUtils';
import { getProjectedLessonsForRange, isPhantomLesson } from '../utils/scheduleUtils';
import { resolveLessonType, resolveLessonCommunicationTargets } from '../utils/timelineCardUtils';
import { buildTutoringLessonIcsEvent } from '../components/ScheduleView';
import { resolveHistoryAttendance } from '../components/SessionHistoryView';
import { findArabicReportPreviousHomework } from '../components/ArabicParentReportModal';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };

// 1. financeService: boolean money is not 1 EGP anywhere.
eq(computeAccountBalance({ id: 'a', type: 'cash', initialBalance: true } as any, []), 0, 'balance: boolean initial is 0');
eq(computeAccountBalance({ id: 'a', type: 'cash', initialBalance: '1,000' } as any, []), 1000, 'balance: grouped string initial reads');
eq(cumulativeContributionsAsOf([{ date: '2026-12-01', amount: true } as any], '2026-12-21'), 0, 'contributions: boolean amount is 0');
eq(monthlyCommitmentForInstallment('weekly', true as any), 0, 'commitment: boolean amount is 0');
eq(installmentBookAmount(true as any, 500, false), 500, 'book: boolean per-installment settles remainder, not 1');
eq(installmentBookAmount(100, true as any, false), 0, 'book: boolean remaining is 0');
eq(resolveInstallmentRemainingAmount({ remainingAmount: true, originalAmount: 1000, downPayment: 200, paidInstallments: 1, installmentAmount: 100 } as any), 700, 'remaining: boolean stored recomputes from plan terms, not 1');
eq(recomputeInstallmentRemainingAmount(true as any, 0, 0, 100), 0, 'recompute: boolean original is 0');
eq(recomputeInstallmentRemainingAmount(1000, true as any, true as any, true as any), 1000, 'recompute: boolean down/paid/per are 0');
eq(investmentCapitalBase({ initialCapital: true } as any), 0, 'capital base: boolean capital is 0, no fallback invention');
eq(investmentCapitalAfterDelta(true as any, true as any), 0, 'capital delta: booleans are 0');
deep(resolveInvestmentCapitalEdit({ initialCapital: 100, initialBalance: 100 } as any, true as any),
  { initialCapital: 100, initialBalance: 100 }, 'capital edit: boolean entered keeps current');
eq(installmentStatusForRemaining(true as any), 'completed', 'installment status: boolean remaining is no debt');
eq(resolveInstallmentStatusAfterEdit(1, 1, true as any), 'completed', 'status after edit: boolean remaining is no debt');
deep(splitPaymentAcrossLessons(true as any, 4), [0, 0, 0, 0], 'split: boolean total is 0');
deep(splitPaymentAcrossLessons(400, true as any), [400], 'split: boolean count is one share');
eq(calculateStudentDueBannerTotals([{ id: 'c1', studentId: 's1', amountDue: true } as any], []).totalAmountDueFromStudents, 0, 'banner: boolean cycle due is 0');
eq(calculateStudentDueBannerTotals([], [{ id: 'p1', studentId: 's1', status: 'due', amountDue: 400, amountPaid: true } as any]).totalAmountDueFromStudents, 400, 'banner: boolean paid does not shave 1');
eq(computeStudentPaymentGains([{ id: 'p1', status: 'paid', amountPaid: true, paidDate: '2026-12-21' } as any], '2026-12-21').dailyTotal, 0, 'gains: boolean amountPaid is 0');
deep(reconcilePaymentHistoryEntries([{ date: '2026-12-21', amount: true }], true as any, '2026-12-21'), [], 'history: boolean total/amount is nothing');
deep(appendPaymentHistory({ paidDate: '2026-12-21' } as any, true as any, true as any, '2026-12-21'), [], 'append history: boolean prev/delta is nothing');
deep(groupAmountsByCurrency([{ currency: ' egp ', amount: true } as any]), [{ currency: 'EGP', total: 0 }], 'group amounts: boolean is 0');
deep(sumAccountBalancesByCurrency([{ id: 'a', currency: ' egp ' } as any], () => true as any), [{ currency: 'EGP', total: 0 }], 'sum balances: boolean value is 0');
eq(getFinanceAccountDeletionImpact({ id: 'a', currentBalance: true } as any).balance, 0, 'deletion impact: boolean balance is 0');
eq(investmentPeriodReturnBase({ frequency: 'daily', triggerDateStr: '2026-12-21', capitalBase: true as any, events: [{ date: '2026-12-01', amount: true } as any], reinvestedReturns: true as any }), 0, 'return base: boolean capital/event/returns are 0');

// financeService: variant type / isActive flag spellings.
eq(invalidFinanceAccountMoneyField({ type: ' Credit ', creditLimit: -5 } as any), 'creditLimit', 'invalid field: variant credit type still guarded');
eq(invalidFinanceAccountMoneyField({ type: ' Investment ', annualInterestRate: -1 } as any), 'annualInterestRate', 'invalid field: variant investment type still guarded');
const accs: any[] = [
  { id: 'acc_main_cash', type: 'cash', isActive: 'false', createdAt: '2026-01-01' },
  { id: 'bank1', type: 'bank', createdAt: '2026-01-02' },
];
eq(resolveFinanceAccountId('acc_main_cash', accs), 'bank1', 'resolve account: isActive false-string is suspended');
eq(resolveFinanceAccountId(undefined, [{ id: 'x', type: 'cash', isActive: 0, createdAt: '2026-01-01' }, { id: 'y', type: 'cash', createdAt: '2026-01-02' }] as any), 'y', 'resolve account: isActive 0 is suspended');
eq(isFinanceRecurringActive({ isActive: 'false' } as any), false, 'recurring active: false-string is inactive');
eq(isFinanceRecurringActive({ isActive: 'yes' } as any), true, 'recurring active: yes-string is active');
eq(resolveRecurringCategoryId([
  { id: 'c1', type: 'expense', isActive: 'false' }, { id: 'c2', type: 'expense' },
] as any, 'expense'), 'c2', 'recurring category: false-string category not auto-picked');
eq(resolveInstallmentNextDueDateAfterEdit(
  { firstDueDate: '2026-01-31', frequency: 'monthly', nextDueDate: '2026-03-31', paidInstallments: true, status: 'active' } as any,
  '2026-02-15', 'monthly'), '2026-02-15', 'installment edit: boolean paid count advances zero periods');

// 2. Finance components (exported helpers).
deep(computeFinanceAccountStats([
  { id: 't1', accountId: 'a', type: ' Income ', amount: 500 },
  { id: 't1', accountId: 'a', type: 'income', amount: 500 },
  { id: 't2', accountId: 'a', type: 'EXPENSE', amount: true },
  { id: 't3', accountId: 'a', toAccountId: 'a', type: ' Transfer ', amount: 200 },
] as any, 'a'), { income: 500, expense: 0, count: 3 }, 'account stats: variant types, boolean amount, duplicate id once, self-transfer neither');
eq(dedupeAcct([{ id: 'x' }, { id: 'x' }, { id: 'y' }] as any).length, 2, 'account dedupe: duplicate tx id once');
eq(isManualFinanceTransaction({ type: ' Investment_Return ' } as any), false, 'manual tx: variant investment_return is system');
eq(isManualFinanceTransaction({ type: 'adjustment', note: ' Recurring Contribution ' } as any), false, 'manual tx: padded recurring-contribution note is system');
deep(partiallyRecordedRemaining({ amount: true, recordedAllocations: [{ amount: true }] } as any),
  { recorded: 0, remaining: 0 }, 'partially recorded: boolean amounts are 0');
deep(confirmableCyclesForDayFilter([{ id: 'c1' }, { id: 'c1' }, { id: 'c2' }], [{ id: 'c1' }, { id: 'c2' }], '2026-12-21').map(c => c.id),
  ['c1', 'c2'], 'confirmable: duplicate cycle row once');
eq(getDefaultThemeForType(' Credit ' as any), 'black', 'bank card theme: variant credit type');
eq(installmentSaveBlockReason(true as any, 0, '2026-12-21'), 'down-exceeds-original', 'installment save: boolean original blocked');
eq(installmentSaveBlockReason(1000, true as any, '21.12.2026'), null, 'installment save: variant first-due date accepted, boolean down is 0');

// 3. Lesson numbering anchor: variant scheduled / today / sessionCount
// must not lose the preserved anchor (renumbering the whole group).
const grp: any = { id: 'g1', name: 'G1', sessionCount: 4, startingSessionNumber: 1, scheduleDays: ['Tuesday'], scheduleTime: '17:00', type: 'online' };
const upcoming: any = { id: 'l9', groupId: 'g1', date: '2026-12-22', time: '17:00', status: ' Scheduled ', sessionNumber: 3, totalSessionsInPackage: 4 };
const anchor = buildPreservedAnchorFieldsForBareStartingChange({ group: grp, lessons: [upcoming], todayStr: '2026-12-21' });
ok(anchor && (anchor as any).cycleAnchorLessonId === 'l9', 'anchor: variant scheduled lesson preserved');
const anchor2 = buildPreservedAnchorFieldsForBareStartingChange({ group: { ...grp, sessionCount: '4' }, lessons: [{ ...upcoming, status: 'scheduled' }], todayStr: '21.12.2026' });
ok(anchor2 && (anchor2 as any).cycleAnchorLessonId === 'l9', 'anchor: string sessionCount + variant today preserved');
eq(buildPreservedAnchorFieldsForBareStartingChange({ group: { ...grp, sessionCount: true }, lessons: [upcoming], todayStr: '2026-12-21' }), null, 'anchor: boolean sessionCount is no cycle');

// 4. Calendar projection / phantom / timeline type + archived variants.
const tueGrp: any = { id: 'g1', name: 'G1', scheduleDays: ['Tuesday'], scheduleTime: '17:00', type: ' Offline ', address: 'Center', sessionCount: 4 };
const proj = getProjectedLessonsForRange('2026-12-22', '2026-12-22', [tueGrp], [], 'https://zoom.example/x');
eq(proj.length, 1, 'projection: offline-variant group projects');
eq((proj[0] as any)?.paymentStatus, undefined, 'projection: offline-variant has no pending payment stamp');
eq((proj[0] as any)?.meetingLink, undefined, 'projection: offline-variant gets no Zoom link');
ok((proj[0] as any)?.locationAddress, 'projection: offline-variant keeps location');
const projOn = getProjectedLessonsForRange('2026-12-22', '2026-12-22', [{ ...tueGrp, type: ' Online ' }], [], 'https://zoom.example/x');
eq((projOn[0] as any)?.meetingLink, 'https://zoom.example/x', 'projection: online-variant gets Zoom link');
eq(isPhantomLesson({ id: 'l1', groupId: 'quick_group', studentId: 's1', date: '2026-12-22', status: 'scheduled' } as any,
  [{ id: 's1', archived: 'true' }] as any, []), true, 'phantom: archived true-string student is gone');
eq(resolveLessonType({ type: ' Online ' } as any, { type: 'offline' } as any), 'online', 'lesson type: variant online');
eq(resolveLessonType({ type: ' Offline ' } as any, { type: 'online' } as any), 'offline', 'lesson type: variant offline');
const targets = resolveLessonCommunicationTargets({
  lesson: { id: 'l1', groupId: 'g1', date: '2026-12-22', time: '17:00', status: 'scheduled' } as any,
  students: [{ id: 's1', name: 'S', groupId: 'g1', status: ' Archived ', parentPhone: '01000000000' }] as any,
  groups: [grp],
});
eq((targets as any).parentCall.students.length, 0, 'communication targets: archived-variant student excluded');

// 5. Schedule ICS / history rows / parent-report previous homework.
eq(buildTutoringLessonIcsEvent({ lesson: { id: 'l1', date: '2026-12-22', time: '17:00', status: ' Cancelled ' } as any, groupName: 'G', grade: '5', location: '' }), null, 'ics: cancelled-variant never exported');
const ics = buildTutoringLessonIcsEvent({ lesson: { id: 'l1', date: '2026-12-22', time: '17:00', status: 'scheduled', sessionNumber: true, totalSessionsInPackage: true, durationMinutes: true } as any, groupName: 'G', grade: '5', location: '' });
ok(ics && !ics.join('\n').includes('true'), 'ics: boolean session/total/duration never printed');
eq(resolveHistoryAttendance({ status: ' Cancelled ', report: { attendanceStatus: 'present' } } as any), 'cancelled', 'history: cancelled-variant badge');
eq(resolveHistoryAttendance({ status: ' Completed ', report: {} } as any), 'unrecorded', 'history: completed-variant without report is unrecorded');
eq(resolveHistoryAttendance({ status: 'completed', report: { attendanceStatus: ' Absent ' } } as any), 'absent', 'history: absent-variant attendance');
const prevHw = findArabicReportPreviousHomework([
  { id: 'old', groupId: 'g1', date: '2026-12-15', time: '17:00', status: ' Cancelled ', report: { arabicHomeworkRequired: 'HW-cancelled' } },
  { id: 'older', groupId: 'g1', date: '2026-12-08', time: '17:00', status: 'completed', report: { arabicHomeworkRequired: 'HW-real' } },
] as any, { id: 'cur', groupId: 'g1', date: '2026-12-22', time: '17:00' } as any, 'g1', undefined, undefined);
eq(prevHw, 'HW-real', 'previous homework: cancelled-variant lesson skipped');

eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', ' Weekly ' as any, true as any).skippedPeriods[0]?.amount, 0, 'catchup: variant weekly + boolean amount is 0');
eq(computeRecurringCatchUp('2026-01-01', '2026-01-20', ' Weekly ' as any, '1,000' as any).skippedPeriods.length, 2, 'catchup: variant weekly steps weekly');
eq(skippedPeriodsTotal({ skippedPeriods: [{ dueDate: '2026-01-01', amount: true }, { dueDate: '2026-01-08', amount: '50' }] } as any), 50, 'skipped total: boolean is 0');

// 6. Component-internal raw token compares (source parity, round20 style).
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const rawTok = /\.(status|paymentStatus|paymentType|type|attendanceStatus|scheduleRecurrence) [!=]== '(paid|partial|pending|not_paid|cancelled|completed|scheduled|archived|exempted|advance_payment|exemption|income|expense|transfer|adjustment|investment_return|credit|investment|bank|wallet|cash|online|offline|biweekly_a|biweekly_b)'/;
for (const f of [
  '../components/finance/FinanceStudentPayments.tsx',
  '../components/finance/FinanceAccounts.tsx',
  '../components/finance/FinanceDashboard.tsx',
  '../components/finance/FinanceTransactions.tsx',
  '../components/finance/FinanceView.tsx',
  '../components/finance/FinanceInstallments.tsx',
  '../components/finance/AutoPaymentDetectionCard.tsx',
  '../components/finance/BankCard.tsx',
  '../components/ScheduleView.tsx',
  '../components/SessionHistoryView.tsx',
  '../components/ArabicParentReportModal.tsx',
  '../components/ReportsView.tsx',
  '../components/finance/FinanceRecurring.tsx',
  '../components/finance/investments/FinanceInvestmentsView.tsx',
  '../components/finance/modals/AddFinanceAccountModal.tsx',
  '../components/finance/modals/AddFinanceRecurringModal.tsx',
  '../components/finance/modals/AddFinanceTransactionModal.tsx',
  '../components/finance/modals/BalanceAdjustmentModal.tsx',
  '../components/finance/modals/FinanceCategoryManagerModal.tsx',
]) {
  ok(!rawTok.test(src(f)), `${f.split('/').pop()}: no raw stored-token compares`);
}
const fsp = src('../components/finance/FinanceStudentPayments.tsx');
ok(!/att === 'absent'/.test(fsp), 'FinanceStudentPayments: no raw absent compare');
ok(!/archived !== true/.test(fsp), 'FinanceStudentPayments: archived flag variants honoured, not only boolean true');

console.log(`review23Round21LessonsMoney20261221: ${n} assertions passed`);
