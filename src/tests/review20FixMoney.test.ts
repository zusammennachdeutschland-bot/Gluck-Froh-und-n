import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  accountNumberLast4,
  sanitizeFinanceAccountNumber,
  resolveFinanceTransactionAccountId,
  resolveGroupDefaultFinanceAccountId,
  investmentCapitalEvents,
  investmentPeriodReturnBase,
  resolveInvestmentEligibilityReset,
  invalidFinanceAccountMoneyField,
  investmentCapitalEventAffectsMintedReturns,
  recalculateAllAccountBalances,
} from '../services/financeService';
import {
  calculateMonthlyIncomeForecast,
  getReportUnpaidContributions,
  type DuePaymentCycle,
} from '../utils/paymentUtils';
import { isDueCycleOverdue, summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';

// Review20 money fix team: army12 (finance accounts, incl. full card
// number plaintext) + army13 (investments) + army14 (payments/debts)
// + broad army-finance, deduped. Run:
//   npx tsx src/tests/review20FixMoney.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const acc = (over: any = {}): any => ({
  id: 'a1', name: 'A', type: 'bank', currency: 'EGP', currentBalance: 0,
  initialBalance: 0, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: 1, version: 1,
  ...over,
});

// ---- army12: full card number plaintext -> last4 only ----
check('army12: accountNumberLast4 keeps only last 4 digits', () => {
  assert.equal(accountNumberLast4('1234 5678 9012 4821'), '4821');
  assert.equal(accountNumberLast4('4821'), '4821');
  assert.equal(accountNumberLast4(''), undefined);
  assert.equal(accountNumberLast4(undefined), undefined);
  assert.equal(accountNumberLast4('EG38-1234-5678'), '5678');
});

check('army12: sanitize migrates stored full number, no-op when already last4', () => {
  const full = acc({ accountNumber: '1234567890124821' });
  assert.equal(sanitizeFinanceAccountNumber(full).accountNumber, '4821');
  const clean = acc({ accountNumber: '4821' });
  assert.equal(sanitizeFinanceAccountNumber(clean), clean);
  const recalculated = recalculateAllAccountBalances([full], []);
  assert.equal(recalculated[0].accountNumber, '4821');
});

check('army12: modal input/save and AppContext load/add/update/import sanitize to last4', () => {
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  assert.ok(modal.includes('accountNumberLast4(accountNumber)'));
  assert.ok(modal.includes("replace(/\\D/g, '').slice(-4)"));
  assert.ok(modal.includes('maxLength={4}'));
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('raw.filter((acc: any) => acc && typeof acc === \'object\').map(acc => sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber(acc)))'));
  assert.ok(ctx.includes('wrapMutation(sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber(newAccount)))'));
  assert.ok(ctx.includes('mergedAcc.map(acc => sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber(acc)))'));
});

// ---- broad F1: suspended-account silent reroute ----
check('F1: balance adjustment books to the named suspended account', () => {
  const accounts = [acc({ id: 'cash', type: 'cash' }), acc({ id: 'sus', isActive: false })];
  assert.equal(resolveFinanceTransactionAccountId(
    { accountId: 'sus', type: 'adjustment', balanceAdjustment: true }, accounts, 'cash'), 'sus');
  assert.equal(resolveFinanceTransactionAccountId(
    { accountId: 'sus', type: 'adjustment', note: 'تسوية رصيد (+100 EGP)' }, accounts, 'cash'), 'sus');
  // A normal new operation still reroutes away from suspended.
  assert.equal(resolveFinanceTransactionAccountId(
    { accountId: 'sus', type: 'income' }, accounts, 'cash'), 'cash');
  // Deleted named account still resolves away.
  assert.equal(resolveFinanceTransactionAccountId(
    { accountId: 'gone', type: 'adjustment', balanceAdjustment: true }, accounts, 'cash'), 'cash');
});

check('F1: suspended group default resolves visibly to default cash', () => {
  const accounts = [acc({ id: 'acc_main_cash', type: 'cash' }), acc({ id: 'sus', isActive: false }), acc({ id: 'bank' })];
  assert.equal(resolveGroupDefaultFinanceAccountId('sus', accounts), 'acc_main_cash');
  assert.equal(resolveGroupDefaultFinanceAccountId('bank', accounts), 'bank');
  const form = read('src/components/GroupForm.tsx');
  assert.ok(!form.includes('financeAccounts.filter(a => !a.deleted).map'));
  assert.ok(read('src/components/LessonControlModal.tsx').includes('resolveGroupDefaultFinanceAccountId'));
  // Integrator: active check sanitized via isActive21.
  assert.ok(read('src/components/finance/FinanceStudentPayments.tsx').includes('isActive21(a.isActive)'));
});

// ---- broad F3: EGP hardcode ----
check('F3: dashboard account history labels the account currency', () => {
  const dash = read('src/components/finance/FinanceDashboard.tsx');
  assert.ok(!dash.includes("signed.toLocaleString('en-US')} EGP"));
  // Integrator: currency trimmed before upper-case.
  assert.ok(dash.includes("String(account?.currency || 'EGP').trim().toUpperCase()"));
});

// ---- broad F4: negative/zero recurring contribution ----
check('F4: invalid money fields block the account save', () => {
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', recurringContributionEnabled: true, recurringContributionAmount: -500 }), 'recurringContributionAmount');
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', recurringContributionEnabled: true, recurringContributionAmount: 0 }), 'recurringContributionAmount');
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', recurringContributionEnabled: true, recurringContributionAmount: 500 }), null);
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', annualInterestRate: -1 }), 'annualInterestRate');
  assert.equal(invalidFinanceAccountMoneyField({ type: 'credit', creditLimit: -1 }), 'creditLimit');
  assert.equal(invalidFinanceAccountMoneyField({ type: 'bank' }), null);
  // Legacy negative contribution never mints in the generation loop.
  assert.ok(read('src/components/finance/FinanceView.tsx')
    // Integrator: contribution sanitized via money21.
    .includes('((money21(acc.recurringContributionAmount)) > 0 && acc.nextContributionDate)'));
});

// ---- army13 I2: duplicate period-key in return base ----
check('I2: duplicate period-key contribution counts once in capital events', () => {
  const tx = (id: string): any => ({
    id, type: 'adjustment', note: 'Recurring Contribution', amount: 10000,
    accountId: 'inv', date: '2026-01-01', investmentPeriodKey: 'inv:contribution:2026-01-01',
    createdAt: '2026-01-01', updatedAt: 1, version: 1,
  });
  const events = investmentCapitalEvents([tx('t1'), tx('t2')], 'inv');
  assert.equal(events.length, 1);
  assert.equal(events[0].amount, 10000);
});

// ---- broad F2: monthly/yearly return on period-end capital ----
check('F2: monthly base is time-weighted (deposit 2 days before trigger)', () => {
  const base = investmentPeriodReturnBase({
    frequency: 'monthly', triggerDateStr: '2026-02-01', capitalBase: 0,
    events: [{ date: '2026-01-30', amount: 120000 }],
    accrualStartStr: '2025-01-01',
  });
  // 120000 present 2 of 31 days -> avg ~7741.94; x1% ~= 77, not 1200.
  assert.equal(base, 7741.94);
  assert.ok(Math.round(base * 0.01) < 100);
});

check('F2: yearly base time-weighted; withdrawal keeps earned days', () => {
  const dep = investmentPeriodReturnBase({
    frequency: 'yearly', triggerDateStr: '2027-01-01', capitalBase: 0,
    events: [{ date: '2026-12-30', amount: 120000 }], accrualStartStr: '2025-01-01',
  });
  assert.equal(dep, Math.round((120000 * 2 / 365) * 100) / 100);
  const withdrawn = investmentPeriodReturnBase({
    frequency: 'monthly', triggerDateStr: '2026-02-01', capitalBase: 120000,
    events: [{ date: '2026-01-31', amount: -120000 }], accrualStartStr: '2025-01-01',
  });
  // Present 30 of 31 days.
  assert.equal(withdrawn, Math.round((120000 * 30 / 31) * 100) / 100);
  // Full-period capital unchanged.
  assert.equal(investmentPeriodReturnBase({
    frequency: 'monthly', triggerDateStr: '2026-02-01', capitalBase: 100000,
    events: [], accrualStartStr: '2025-01-01',
  }), 100000);
  // Created mid-period: capital counts from creation only.
  assert.equal(investmentPeriodReturnBase({
    frequency: 'monthly', triggerDateStr: '2026-02-01', capitalBase: 31000,
    events: [], accrualStartStr: '2026-01-31',
  }), 1000);
});

// ---- army13 I1: retroactive minting over ineligible gap ----
check('I1: becoming eligible resets markers to today; already-eligible keeps catch-up', () => {
  const today = '2026-12-18';
  // 0% for a year -> 20%: no retroactive year.
  assert.deepEqual(resolveInvestmentEligibilityReset(
    { type: 'investment', isActive: true, annualInterestRate: 0 },
    { type: 'investment', isActive: true, annualInterestRate: 20 }, today),
    { lastCompoundedDate: today, investmentAccrualStartDate: today });
  // Suspended -> reactivated, stale contribution date -> due today once.
  assert.deepEqual(resolveInvestmentEligibilityReset(
    { type: 'investment', isActive: false, annualInterestRate: 20, recurringContributionAmount: 5000, nextContributionDate: '2026-06-01' },
    { type: 'investment', isActive: true, annualInterestRate: 20, recurringContributionAmount: 5000, nextContributionDate: '2026-06-01' }, today),
    { lastCompoundedDate: today, investmentAccrualStartDate: today, nextContributionDate: today });
  // Bank -> investment: no returns back to bank createdAt.
  assert.equal(resolveInvestmentEligibilityReset(
    { type: 'bank', isActive: true },
    { type: 'investment', isActive: true, annualInterestRate: 20 }, today).lastCompoundedDate, today);
  // Already eligible, rate change 20 -> 10: markers untouched.
  assert.deepEqual(resolveInvestmentEligibilityReset(
    { type: 'investment', isActive: true, annualInterestRate: 20, recurringContributionAmount: 5000 },
    { type: 'investment', isActive: true, annualInterestRate: 10, recurringContributionAmount: 5000, nextContributionDate: '2026-12-01' }, today),
    {});
  // FinanceView also stamps ineligible accounts seen while suspended.
  assert.ok(read('src/components/finance/FinanceView.tsx').includes('returnIneligible'));
});

// ---- army13 I4: in-mount create/edit not processed ----
check('I4: generation re-runs on account-term changes, not once-per-mount', () => {
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(!view.includes('hasProcessedInvestmentsRef'));
  assert.ok(view.includes('processedInvestmentsSignatureRef'));
});

// ---- army13 I3: backdated capital event warning ----
check('I3: capital event inside compounded period is flagged for warning', () => {
  const inv = { type: 'investment', lastCompoundedDate: '2026-12-01' };
  assert.equal(investmentCapitalEventAffectsMintedReturns(inv, '2026-11-01'), true);
  assert.equal(investmentCapitalEventAffectsMintedReturns(inv, '2026-12-02'), false);
  assert.equal(investmentCapitalEventAffectsMintedReturns({ type: 'bank', lastCompoundedDate: '2026-12-01' }, '2026-11-01'), false);
  assert.ok(read('src/components/finance/modals/AddFinanceTransactionModal.tsx')
    .includes('investmentCapitalEventAffectsMintedReturns'));
  assert.ok(read('src/components/finance/FinanceTransactions.tsx')
    .includes('investmentCapitalEventAffectsMintedReturns'));
});

// ---- army14 P1: needsPricingReview payable at incomplete amount ----
const cycle = (over: Partial<DuePaymentCycle> = {}): DuePaymentCycle => ({
  id: 'c1', studentId: 's1', studentName: 'S', groupId: 'g1', groupName: 'G',
  cycleLength: 4, amountDue: 800, lessonDates: ['01/12/2026'], lessonIds: ['l1'],
  status: 'due', ...over,
} as DuePaymentCycle);

check('P1: zero-amount flagged cycle excluded from banner count/total', () => {
  assert.deepEqual(summarizeDueCyclesForBanner([cycle({ amountDue: 0, needsPricingReview: true })]),
    { count: 0, total: 0 });
  assert.deepEqual(summarizeDueCyclesForBanner([cycle()]), { count: 1, total: 800 });
});

check('P1: flagged cycle excluded from forecast; mark-paid/bulk blocked with warning', () => {
  const forecast = calculateMonthlyIncomeForecast([
    cycle({ needsPricingReview: true, pricingReviewReason: 'unknown' }),
    cycle({ id: 'c2', studentId: 's2' }),
  ], new Date(2026, 11, 18));
  assert.equal(forecast.reduce((sum, f) => sum + f.totalAmount, 0), 800);
  const fsp = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(fsp.includes("error: 'pricing-review'"));
  assert.ok(fsp.includes('filteredDueCycles.filter(item => !item.needsPricingReview)'));
  assert.ok(fsp.includes('item.pricingReviewReason'));
  assert.ok(fsp.includes('disabled={!!item.needsPricingReview}'));
});

// ---- army14 P2: Reports unpaid diverges from Finance ----
check('P2: reports unpaid excludes future-cycle credit, archived/ghost, prorates overlaps', () => {
  const students: any[] = [
    { id: 's1', name: 'One', status: 'active' },
    { id: 's2', name: 'Two', status: 'archived' },
  ];
  const pay = (over: any): any => ({
    id: 'p', studentId: 's1', status: 'pending', amountDue: 1600, amountPaid: 0,
    dueDate: '2026-12-01', lessonIds: [], lessonDates: [], ...over,
  });
  const contributions = getReportUnpaidContributions([
    // Future-cycle advance remainder: credit, not debt.
    pay({ id: 'credit', amountDue: 1600, amountPaid: 400 }),
    // Archived student debt: excluded.
    pay({ id: 'arch', studentId: 's2', amountDue: 900, lessonIds: ['a1'], lessonDates: ['01/12/2026'] }),
    // Ghost student: excluded.
    pay({ id: 'ghost', studentId: 'nobody', amountDue: 900, lessonIds: ['a2'], lessonDates: ['01/12/2026'] }),
    // Overlapping records for same lessons: counted once (fresh share).
    pay({ id: 'o1', amountDue: 800, lessonIds: ['l1', 'l2'], lessonDates: ['01/12/2026'] }),
    pay({ id: 'o2', amountDue: 800, lessonIds: ['l1', 'l2'], lessonDates: ['01/12/2026'] }),
    // Partial overlap: half fresh.
    pay({ id: 'o3', amountDue: 800, lessonIds: ['l2', 'l3'], lessonDates: ['01/12/2026'] }),
  ], students, '2026-12-18');
  const byId = new Map(contributions.map(c => [c.record.id, c.amount]));
  assert.equal(byId.has('credit'), false);
  assert.equal(byId.has('arch'), false);
  assert.equal(byId.has('ghost'), false);
  assert.equal(byId.get('o1'), 800);
  assert.equal(byId.has('o2'), false);
  assert.equal(byId.get('o3'), 400);
  assert.ok(read('src/components/ReportsView.tsx').includes('getReportUnpaidContributions'));
});

// ---- army14 P3: overdue card always zero ----
check('P3: overdue = latest lesson date before today', () => {
  assert.equal(isDueCycleOverdue(cycle({ lessonDates: ['10/12/2026 (Session 4/4)'] }), '2026-12-18'), true);
  assert.equal(isDueCycleOverdue(cycle({ lessonDates: ['18/12/2026'] }), '2026-12-18'), false);
  assert.equal(isDueCycleOverdue(cycle({ lessonDates: ['20/12/2026'] }), '2026-12-18'), false);
  assert.equal(isDueCycleOverdue(cycle({ lessonDates: ['garbage'] }), '2026-12-18'), false);
  assert.ok(!read('src/components/finance/FinanceStudentPayments.tsx').includes("item.status === 'not_yet'"));
});

// ---- army14 P4: profile payments tab ----
check('P4: profile payments are id-matched, non-deleted, net/collected amounts', () => {
  const profile = read('src/components/StudentProfileModal.tsx');
  // Stale pin updated: selection moved to selectStudentProfilePayments
  // — id-matched via matchesProfileStudent26 (trimmed id, else
  // normalized name) and !isGone26 (deleted AND archived variants,
  // not just !p.deleted) — same rule, stronger.
  assert.ok(profile.includes('selectStudentProfilePayments(payments || [], currentStudent)'));
  assert.ok(profile.includes('p && !isGone26(p) && matchesProfileStudent26(p, student)'));
  assert.ok(profile.includes('if (sid) return sid === trimId26(student?.id);'));
  assert.ok(!profile.includes('{p.amountDue} {profile.currency}'));
  assert.ok(!profile.includes("(p.lessonDates && p.lessonDates.length > 0)"));
});

console.log(`\nreview20FixMoney: ${passed} checks passed`);
