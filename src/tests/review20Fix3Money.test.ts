import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canDeleteFinanceAccount,
  computeAccountBalance,
  ensureLiveDefaultFinanceAccount,
  financeAccountTypeCurrencyLock,
  invalidFinanceAccountMoneyField,
  isInvestmentPeriodDue,
  recalculateAllAccountBalances,
  resolveFinanceAccountId,
  sanitizeFinanceAccountNumbers,
} from '../services/financeService';
import { validateAndSanitizeBackupPayload } from '../utils/backupEngine';

// Review20 FIX3 money-delta: army12 #2 (default-account deletion),
// #4 (type/currency lock vs bills/installments), #5 (nextContribution
// rewind double-books totals), #6 remainder (cleared contribution
// date, negative capital), #7 (string initialBalance concatenation),
// #10 (00:00-02:00 Cairo minting). Run:
//   npx tsx src/tests/review20Fix3Money.test.ts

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
  createdAt: '2026-01-01T00:00:00.000Z', ...over,
});

// ---------------------------------------------------------------- #2
check('#2: default cash account cannot be deleted, others can', () => {
  assert.equal(canDeleteFinanceAccount('acc_main_cash'), false);
  assert.equal(canDeleteFinanceAccount('acc_bank'), true);
  assert.equal(canDeleteFinanceAccount(''), false);
  assert.equal(canDeleteFinanceAccount(undefined), false);
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('if (!canDeleteFinanceAccount(id, DEFAULT_FINANCE_ACCOUNT.id)) return;'),
    'AppContext delete guard wired');
  const accounts = read('src/components/finance/FinanceAccounts.tsx');
  assert.ok(accounts.includes('canDeleteFinanceAccount(selectedAccount.id)'),
    'delete button hidden for the default account');
});

check('#2: default gone -> oldest cash/ordinary account, never the newest investment', () => {
  // Prepend order: newest first. Default deleted, investment newest.
  const accounts = [
    acc({ id: 'inv_new', type: 'investment', createdAt: '2026-12-01T00:00:00.000Z' }),
    acc({ id: 'credit_new', type: 'credit', createdAt: '2026-11-01T00:00:00.000Z' }),
    acc({ id: 'bank_old', type: 'bank', createdAt: '2026-02-01T00:00:00.000Z' }),
    acc({ id: 'acc_main_cash', type: 'cash', deleted: true, createdAt: '2026-01-01T00:00:00.000Z' }),
  ];
  assert.equal(resolveFinanceAccountId(undefined, accounts), 'bank_old');
  assert.equal(resolveFinanceAccountId('gone', accounts), 'bank_old');
  // A live cash account beats an older bank account.
  const withCash = [acc({ id: 'cash2', type: 'cash', createdAt: '2026-06-01T00:00:00.000Z' }), ...accounts];
  assert.equal(resolveFinanceAccountId(undefined, withCash), 'cash2');
  // Only investment/credit live: oldest of them (deterministic).
  assert.equal(resolveFinanceAccountId(undefined, accounts.slice(0, 2)), 'credit_new');
  // Explicit live choice and live default still win (no regression).
  assert.equal(resolveFinanceAccountId('inv_new', accounts), 'inv_new');
  const liveDefault = accounts.map(a => a.id === 'acc_main_cash' ? { ...a, deleted: false } : a);
  assert.equal(resolveFinanceAccountId(undefined, liveDefault), 'acc_main_cash');
  // No live account at all: default id (resurrected on write below).
  assert.equal(resolveFinanceAccountId(undefined, [accounts[3]]), 'acc_main_cash');
  assert.equal(resolveFinanceAccountId(undefined, []), 'acc_main_cash');
});

check('#2: writing to a deleted/inactive/missing default resurrects or creates it visibly', () => {
  const def = acc({ id: 'acc_main_cash', type: 'cash', name: 'Cash' });
  const deleted = ensureLiveDefaultFinanceAccount([{ ...def, deleted: true, currentBalance: 700 }], def);
  assert.equal(deleted[0].deleted, false);
  assert.equal(deleted[0].isActive, true);
  assert.equal(deleted[0].currentBalance, 700, 'ledger balance kept, now visible');
  const inactive = ensureLiveDefaultFinanceAccount([{ ...def, isActive: false }], def);
  assert.equal(inactive[0].isActive, true);
  const missing = ensureLiveDefaultFinanceAccount([acc({ id: 'bank' })], def);
  assert.equal(missing.length, 2);
  assert.equal(missing[1].id, 'acc_main_cash');
  const live = [{ ...def }];
  assert.equal(ensureLiveDefaultFinanceAccount(live, def), live, 'live default: same list back');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('ensureLiveDefaultFinanceAccount(accounts, DEFAULT_FINANCE_ACCOUNT)'),
    'addFinanceTransaction auto-create guard treats deleted/inactive default as absent');
});

// ---------------------------------------------------------------- #4
check('#4: type/currency lock covers linked bills/installments and the default', () => {
  const rec = (over: any = {}): any => ({ id: 'r1', accountId: 'a1', isActive: true, ...over });
  const inst = (over: any = {}): any => ({ id: 'i1', accountId: 'a1', status: 'active', ...over });
  assert.deepEqual(
    financeAccountTypeCurrencyLock('a1', [], [rec()], []),
    { locked: true, reason: 'linked-plans', recurringCount: 1, installmentCount: 0, groupCount: 0 });
  assert.equal(financeAccountTypeCurrencyLock('a1', [], [], [inst()]).reason, 'linked-plans');
  // Inactive/deleted/completed plans do not lock.
  assert.equal(financeAccountTypeCurrencyLock('a1', [], [rec({ isActive: false })], []).locked, false);
  assert.equal(financeAccountTypeCurrencyLock('a1', [], [rec({ deleted: true })], []).locked, false);
  assert.equal(financeAccountTypeCurrencyLock('a1', [], [], [inst({ status: 'completed' })]).locked, false);
  assert.equal(financeAccountTypeCurrencyLock('a1', [], [rec({ accountId: 'other' })], []).locked, false);
  // Transactions still lock (Review16 #2, no regression).
  const tx: any = { id: 't1', accountId: 'a1', type: 'income', amount: 1 };
  assert.equal(financeAccountTypeCurrencyLock('a1', [tx], [], []).reason, 'transactions');
  assert.equal(financeAccountTypeCurrencyLock('a1', [{ ...tx, deleted: true }], [], []).locked, false);
  // Default account always locked; a clean account is free.
  assert.equal(financeAccountTypeCurrencyLock('acc_main_cash', [], [], []).reason, 'default');
  assert.equal(financeAccountTypeCurrencyLock('a1', [], [], []).locked, false);
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  assert.ok(modal.includes('financeAccountTypeCurrencyLock(existingAccount.id, financeTransactions, financeRecurring, financeInstallments, undefined, groups)'),
    'modal lock reads bills/installments');
  assert.ok(modal.includes("typeCurrencyLock?.reason === 'linked-plans'"), 'modal names the linked-plans reason');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('financeAccountTypeCurrencyLock('), 'AppContext enforces the lock on update');
});

// ---------------------------------------------------------------- #5
check('#5: totals only grow for periods minted in this pass (contributions + returns)', () => {
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(!view.includes('bookedAmount'), 'existing-period amount no longer booked into totals');
  assert.ok(!view.includes('existingTx ? (existingTx.amount || 0) : dailyProfit'),
    'existing return no longer re-added to accumulatedReturns');
  // Integrator: contribution sanitized via money21.
  const contribAdd = view.indexOf('newContributions += money21(acc.recurringContributionAmount)');
  const mintGuard = view.indexOf('if (!existingTx) {');
  assert.ok(mintGuard !== -1 && contribAdd > mintGuard, 'contribution total grows inside the mint branch');
  assert.ok(view.includes('newReturns += dailyProfit;'), 'return total grows only when minted');
});

// ---------------------------------------------------------------- #6
check('#6 remainder: cleared contribution date and negative capital blocked', () => {
  const base = { type: 'investment', recurringContributionEnabled: true, recurringContributionAmount: 500 };
  assert.equal(invalidFinanceAccountMoneyField({ ...base, nextContributionDate: '' }), 'nextContributionDate');
  assert.equal(invalidFinanceAccountMoneyField({ ...base, nextContributionDate: 'not-a-date' }), 'nextContributionDate');
  assert.equal(invalidFinanceAccountMoneyField({ ...base, nextContributionDate: '2026-02-30' }), 'nextContributionDate');
  assert.equal(invalidFinanceAccountMoneyField({ ...base, nextContributionDate: '2027-01-01' }), null);
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', initialBalance: -100 }), 'initialBalance');
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', initialBalance: 0 }), null);
  // Disabled schedule / non-investment: date and balance are not policed.
  assert.equal(invalidFinanceAccountMoneyField({ type: 'investment', recurringContributionEnabled: false, nextContributionDate: '' }), null);
  assert.equal(invalidFinanceAccountMoneyField({ type: 'bank', initialBalance: -100 }), null);
  // Prior F4 validations still hold (no regression).
  assert.equal(invalidFinanceAccountMoneyField({ ...base, recurringContributionAmount: 0, nextContributionDate: '2027-01-01' }), 'recurringContributionAmount');
  assert.equal(invalidFinanceAccountMoneyField({ type: 'credit', creditLimit: -1 }), 'creditLimit');
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  assert.ok(modal.includes("initialBalance: type === 'investment' ? balanceNum : undefined"),
    'modal passes capital to the validator');
  assert.ok(modal.includes('nextContributionDate,\n    });'), 'modal passes the contribution date');
});

// ---------------------------------------------------------------- #7
check('#7: string initialBalance adds instead of concatenating (army repro)', () => {
  const account: any = acc({ initialBalance: '1000', currentBalance: '1000' });
  const txs: any[] = [{ id: 't1', type: 'income', amount: 500, accountId: 'a1', date: '2026-12-01' }];
  assert.equal(computeAccountBalance(account, txs), 1500);
  const [recalced] = recalculateAllAccountBalances([account], txs);
  assert.equal(recalced.currentBalance, 1500);
  assert.equal(recalced.initialBalance, 1000);
  assert.equal(typeof recalced.initialBalance, 'number');
  // String tx amount too.
  assert.equal(computeAccountBalance(acc({ initialBalance: 1000 }),
    [{ ...txs[0], amount: '500' } as any]), 1500);
});

check('#7: sanitizeFinanceAccountNumbers coerces every numeric field, drops garbage', () => {
  const dirty: any = acc({
    initialBalance: '1000', openingBalance: '900', initialCapital: '5000',
    totalContributions: '5000', accumulatedReturns: '250.5', creditLimit: '20000',
    annualInterestRate: '18', recurringContributionAmount: '1000',
    currentBalance: '1500', name: 'Keep',
  });
  const clean = sanitizeFinanceAccountNumbers(dirty);
  for (const f of ['initialBalance', 'openingBalance', 'initialCapital', 'totalContributions',
    'accumulatedReturns', 'creditLimit', 'annualInterestRate', 'recurringContributionAmount', 'currentBalance']) {
    assert.equal(typeof clean[f], 'number', `${f} numeric`);
  }
  assert.equal(clean.totalContributions + 1000, 6000, 'no "50001000" concatenation');
  assert.equal(clean.name, 'Keep');
  const garbage = sanitizeFinanceAccountNumbers(acc({ initialBalance: 'abc', currentBalance: 'xyz' }));
  assert.equal(garbage.initialBalance, undefined);
  assert.equal(garbage.currentBalance, 0);
  const already = acc({ initialBalance: 5, currentBalance: 5 });
  assert.equal(sanitizeFinanceAccountNumbers(already), already, 'clean account: same object back');
});

check('#7: backup restore sanitizes account numerics and marker dates', () => {
  const result = validateAndSanitizeBackupPayload({
    version: '1.0.0',
    financeAccounts: [{
      id: 'inv1', name: 'Inv', type: 'investment', currency: 'EGP',
      initialBalance: '1000', openingBalance: '1000', currentBalance: '1000',
      initialCapital: '5000', totalContributions: '5000', accumulatedReturns: '250',
      annualInterestRate: '18', recurringContributionAmount: '1000', creditLimit: '0',
      nextContributionDate: '', lastCompoundedDate: 'garbage',
      investmentAccrualStartDate: '2026-12-01', createdAt: '2026-01-01T00:00:00.000Z',
    }],
  });
  assert.equal(result.isValid, true);
  const restored: any = (result.data as any).financeAccounts[0];
  assert.equal(restored.initialBalance, 1000);
  assert.equal(restored.initialCapital, 5000);
  assert.equal(restored.totalContributions, 5000);
  assert.equal(restored.accumulatedReturns, 250);
  assert.equal(restored.annualInterestRate, 18);
  assert.equal(restored.recurringContributionAmount, 1000);
  assert.equal(restored.nextContributionDate, undefined, 'cleared date does not restore as ""');
  assert.equal(restored.lastCompoundedDate, undefined);
  assert.equal(restored.investmentAccrualStartDate, '2026-12-01');
});

// --------------------------------------------------------------- #10
check('#10: today\'s period is due at 00:30 Cairo (calendar-date comparison)', () => {
  assert.equal(isInvestmentPeriodDue('2026-12-18', '2026-12-18'), true);
  assert.equal(isInvestmentPeriodDue('2026-12-17', '2026-12-18'), true);
  assert.equal(isInvestmentPeriodDue('2026-12-19', '2026-12-18'), false);
  assert.equal(isInvestmentPeriodDue('', '2026-12-18'), false);
  assert.equal(isInvestmentPeriodDue(undefined, '2026-12-18'), false);
  assert.equal(isInvestmentPeriodDue('garbage', '2026-12-18'), false);
  const view = read('src/components/finance/FinanceView.tsx');
  assert.ok(!view.includes('nextDate <= todayDate'), 'contribution loop no longer compares instants');
  assert.ok(!view.includes('lastDate <= todayDate'), 'return loop no longer compares instants');
  assert.ok(view.includes('while (isInvestmentPeriodDue(formatLocalDate(nextDate), todayStr)'));
  assert.ok(view.includes('while (isInvestmentPeriodDue(formatLocalDate(lastDate), todayStr)'));
  assert.ok(view.includes('parseLocalDate(acc.nextContributionDate)'),
    'period date parsed as a local calendar date, not UTC midnight');
});

// ------------------------------------------------------- modal scope
check('modal create branch: eligibilityReset is in scope (was a ReferenceError on create)', () => {
  const modal = read('src/components/finance/modals/AddFinanceAccountModal.tsx');
  const hoist = modal.indexOf('const eligibilityReset = resolveInvestmentEligibilityReset(existingAccount');
  const branch = modal.indexOf('if (existingAccount) {', hoist);
  assert.ok(hoist !== -1 && branch > hoist, 'reset computed before the edit/create branch');
  assert.equal(modal.split('const eligibilityReset').length - 1, 1, 'declared exactly once');
});

console.log(`\nreview20Fix3Money: ${passed} checks passed`);
