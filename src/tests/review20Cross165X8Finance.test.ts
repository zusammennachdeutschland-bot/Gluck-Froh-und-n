import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  advanceCreditCapacity,
  calculateDuePaymentCycles,
  getStudentAdvanceLessonCredits,
} from '../utils/paymentUtils';
import { getAdvanceBadgeInfo, selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { resolveInvestmentEligibilityReset } from '../services/financeService';

// CROSS165 X8: neighbours of FIX165 team C (finance/billing/investment).
// Run: TZ=Africa/Cairo npx tsx src/tests/review20Cross165X8Finance.test.ts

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
const adv0 = (over: any = {}): any => ({
  id: 'adv0', studentId: 'st1', studentName: 'Kid', groupId: '',
  status: 'paid', paymentType: 'advance_payment', amountDue: 800,
  amountPaid: 800, advanceAmount: 800, bundleSize: 0,
  lessonIds: [], lessonDates: [], createdAt: '2026-11-01',
  paidDate: '2026-11-01', ...over,
});

// ---- X8-3: bundleSize:0 advance heals on every surface, not just due/portal ----
check('X8-3 capacity: bundle wins, cash heals at recorded pricing, 0 heals nothing', () => {
  assert.equal(advanceCreditCapacity({ bundleSize: 2, advanceAmount: 800 },
    { amountDue: 1600, cycleLength: 4 }), 2);
  assert.equal(advanceCreditCapacity({ bundleSize: 0, advanceAmount: 800 },
    { amountDue: 1600, cycleLength: 4 }), 2);
  assert.equal(advanceCreditCapacity({ bundleSize: 0, advanceAmount: 1000 },
    { amountDue: 1600, cycleLength: 4 }), 2, 'whole lessons only');
  assert.equal(advanceCreditCapacity({ bundleSize: 0, advanceAmount: 800 }, null), 0);
  assert.equal(advanceCreditCapacity({ bundleSize: 0, advanceAmount: 800 },
    { amountDue: 0, cycleLength: 4 }), 0, 'no invented price');
  assert.equal(advanceCreditCapacity({ bundleSize: 0, advanceAmount: 0 },
    { amountDue: 1600, cycleLength: 4 }), 0, '0 cash is never paid');
});

check('X8-3 unpaid singles: groupless bundleSize:0 advance covers prepaid singles', () => {
  const singles: any[] = [1, 2].map((i) => ({
    id: 's' + i, date: `2026-11-0${i + 1}`, status: 'completed',
    studentId: 'st1', studentName: 'Kid', amountDue: 400,
    paymentStatus: 'pending',
  }));
  // Pre-fix both singles stayed listed despite 800 prepaid.
  assert.deepEqual(selectUnpaidSingleLessons({
    lessons: singles, payments: [adv0()], groups: [], students: [student],
    todayStr: '2026-12-18',
  }), []);
  // Cash for ONE lesson covers one; the second stays honestly listed.
  assert.deepEqual(selectUnpaidSingleLessons({
    lessons: singles, payments: [adv0({ advanceAmount: 400, amountPaid: 400 })],
    groups: [], students: [student], todayStr: '2026-12-18',
  }).map((l) => l.id), ['s2']);
  // Group advance heals at group pricing (400/session), covering
  // 500-priced singles the due engine would also cover.
  const pricey = singles.map((l) => ({ ...l, amountDue: 500 }));
  assert.deepEqual(selectUnpaidSingleLessons({
    lessons: pricey, payments: [adv0({ groupId: 'g1' })],
    groups: [group], students: [student], todayStr: '2026-12-18',
  }), []);
});

check('X8-3 badge: bundleSize:0 advance shows remaining credit like Finance', () => {
  const lessons: any[] = [1, 2, 3].map((n) => ({
    id: 'l' + n, date: `2026-11-${String(n * 7).padStart(2, '0')}`,
    time: '17:00', groupId: 'g1', groupName: 'Group 1', title: 'L',
    status: 'completed', sessionNumber: n, totalSessionsInPackage: 4,
    report: { studentAttendance: { st1: 'present' } },
  }));
  const badge = getAdvanceBadgeInfo(student, 'st1', [adv0({ groupId: 'g1' })], lessons, undefined, [group]);
  assert.equal(badge.totalAdvanceLessons, 2);
  assert.equal(badge.usedLessons, 2);
  assert.equal(badge.remainingAdvanceLessons, 0);
  const badgeFresh = getAdvanceBadgeInfo(student, 'st1', [adv0({ groupId: 'g1' })], [], undefined, [group]);
  assert.equal(badgeFresh.remainingAdvanceLessons, 2, 'pre-fix badge showed 0');
  // No pricing known (no student/group): nothing invented.
  assert.equal(getStudentAdvanceLessonCredits('st1', [adv0({ groupId: 'g1' })], []).totalAdvanceLessons, 0);
  // Due engine unchanged by the shared helper.
  const cycles = calculateDuePaymentCycles([student], [group], lessons.concat({
    ...lessons[2], id: 'l4', date: '2026-11-28', sessionNumber: 4,
  }), [adv0({ groupId: 'g1' })]);
  assert.equal(cycles[0].amountDue, 800);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
});

// ---- X8-1: reactivating a suspended investment must not mint the gap ----
check('X8-1 modal: eligibility reset wins over the stale contribution date', () => {
  // Suspended with a stale nextContributionDate, reactivated today:
  // the resolver resets the date to today...
  const reset = resolveInvestmentEligibilityReset(
    { type: 'investment', isActive: false, annualInterestRate: 20, recurringContributionAmount: 1000 },
    { type: 'investment', isActive: true, annualInterestRate: 20, recurringContributionAmount: 1000, nextContributionDate: '2026-11-01' },
    '2026-12-18');
  assert.equal(reset.nextContributionDate, '2026-12-18');
  // ...and the modal update must not overwrite it with the seeded
  // stale date (spread order was the bug).
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  const update = modal.slice(modal.indexOf('updateFinanceAccount(existingAccount.id'));
  assert.ok(update.indexOf('...eligibilityReset') > update.indexOf('nextContributionDate:'),
    'eligibilityReset spreads after nextContributionDate in the edit update');
});

// ---- X8-2: sync accounts save recalculates against the fresh ledger ----
check('X8-2 saveMergedData: financeAccounts reads ledger from the ref', () => {
  const ctx = read('src/context/AppContext.tsx');
  const save = ctx.slice(ctx.indexOf('saveMergedData: async'));
  const accCase = save.slice(save.indexOf("case 'financeAccounts'"), save.indexOf("case 'financeCategories'"));
  assert.ok(accCase.includes('localDataRef.current?.financeTransactions'),
    'accounts recalc uses the fresh ref ledger, not the init closure');
  assert.ok(!accCase.includes('Array.isArray(financeTransactions)) ? financeTransactions'),
    'stale-closure ledger read is gone');
  const txCase = save.slice(save.indexOf("case 'financeTransactions'"), save.indexOf("case 'financeRecurring'"));
  assert.ok(txCase.includes('financeTransactions: data'),
    'transactions save publishes the merged ledger to the ref synchronously');
});

console.log('All CROSS165 X8 finance tests passed.');
