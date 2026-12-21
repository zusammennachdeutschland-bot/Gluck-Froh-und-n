import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isFinanceRecurringActive, financeRecurringType, isFinanceRecurringEnded,
  resolveRecurringCategoryId, installmentBookAmount,
  invalidFinanceAccountMoneyField, financeCategoryParentBlockReason,
  isDuplicateFinanceCategoryName, calculateTodaysIncome,
} from '../services/financeService';
import { computeRecurringCatchUp, isRecurringDue } from '../components/finance/FinanceRecurring';
import { installmentSaveBlockReason } from '../components/finance/modals/AddFinanceInstallmentModal';
import { computeFinanceAccountStats } from '../components/finance/FinanceAccounts';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const ok = (v: any, m: string) => { assert.ok(v, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 1. One active rule: undefined isActive = active everywhere.
eq(isFinanceRecurringActive({} as any), true, 'undefined isActive active');
eq(isFinanceRecurringActive({ isActive: false } as any), false, 'explicit inactive');
eq(isFinanceRecurringActive({ deleted: true } as any), false, 'deleted inactive');
eq(isRecurringDue({ nextDueDate: '2026-12-01' } as any, '2026-12-10'), true, 'legacy bill due');
eq(isRecurringDue({ isActive: false, nextDueDate: '2026-12-01' } as any, '2026-12-10'), false, 'inactive not due');

// 2. Typeless legacy bill = expense.
eq(financeRecurringType({} as any), 'expense', 'typeless expense');
eq(financeRecurringType({ type: 'income' } as any), 'income', 'income kept');

// 3. Ended bill (next period past endDate) never due.
eq(isFinanceRecurringEnded({ nextDueDate: '2027-01-01', endDate: '2026-12-31' } as any), true, 'ended');
eq(isFinanceRecurringEnded({ nextDueDate: '2026-12-31', endDate: '2026-12-31' } as any), false, 'final period not ended');
eq(isRecurringDue({ isActive: true, nextDueDate: '2026-12-01', endDate: '2026-11-30' } as any, '2026-12-10'), false, 'ended not due');

// 4. Catch-up: invalid dates never mint NaN; daily >1200 overdue not forgiven.
eq(computeRecurringCatchUp('garbage', '2026-12-10', 'monthly', 100).nextDueDate, '', 'invalid base becomes no-date (round5: junk never persists)');
const daily = computeRecurringCatchUp('2020-01-01', '2026-01-01', 'daily', 10);
eq(daily.nextDueDate, '2026-01-02', 'daily catch-up next');
eq(daily.lastDueDate, '2026-01-01', 'daily catch-up last');
ok(daily.skippedPeriods.length > 2000, 'daily skipped not truncated at 1200');

// 5. Deactivated category never auto-picked; current grandfathered.
const cats: any[] = [
  { id: 'exp_off', type: 'expense', isActive: false },
  { id: 'exp_on', type: 'expense', isActive: true },
  { id: 'inc_on', type: 'income', isActive: true },
];
eq(resolveRecurringCategoryId(cats, 'expense'), 'exp_on', 'inactive not auto-picked');
eq(resolveRecurringCategoryId(cats, 'expense', 'exp_off'), 'exp_off', 'current inactive kept');
eq(resolveRecurringCategoryId(cats, 'income', 'exp_on'), 'inc_on', 'wrong type resolves');

// 6. Zero-amount installment plan settles remainder instead of booking 0 forever.
eq(installmentBookAmount(0, 750, false), 750, 'zero per books remainder');
eq(installmentBookAmount(-5, 750, false), 750, 'negative per books remainder');
eq(installmentBookAmount(250, 750, false), 250, 'normal per unchanged');

// 7. Infinity money fields blocked by name.
eq(invalidFinanceAccountMoneyField({ type: 'credit', creditLimit: Infinity }), 'creditLimit', 'infinite limit');
eq(invalidFinanceAccountMoneyField({ type: 'investment', annualInterestRate: Infinity }), 'annualInterestRate', 'infinite rate');
eq(invalidFinanceAccountMoneyField({ type: 'investment', initialBalance: Infinity }), 'initialBalance', 'infinite capital');
eq(invalidFinanceAccountMoneyField({ type: 'investment', recurringContributionEnabled: true, recurringContributionAmount: Infinity }), 'recurringContributionAmount', 'infinite contribution');
eq(invalidFinanceAccountMoneyField({ type: 'bank' }), null, 'plain bank ok');

// 8. Category tree: no third level, no duplicates.
const tree: any[] = [
  { id: 'p1', name: 'Food', type: 'expense' },
  { id: 's1', name: 'Groceries', type: 'expense', parentId: 'p1' },
  { id: 'p2', name: 'Home', type: 'expense' },
  { id: 'i1', name: 'Salary', type: 'income' },
];
eq(financeCategoryParentBlockReason(tree, 'p1', 'p2', 'expense'), 'has-subcategories', 'parent with subs cannot nest');
eq(financeCategoryParentBlockReason(tree, null, 's1', 'expense'), 'parent-is-subcategory', 'sub cannot be parent');
eq(financeCategoryParentBlockReason(tree, 'p2', 'p2', 'expense'), 'self', 'self parent');
eq(financeCategoryParentBlockReason(tree, null, 'i1', 'expense'), 'parent-type-mismatch', 'type mismatch');
eq(financeCategoryParentBlockReason(tree, 's1', 'p2', 'expense'), null, 'sub reparent ok');
eq(isDuplicateFinanceCategoryName(tree, { name: ' groceries ', type: 'expense', parentId: 'p1' }), true, 'duplicate name');
eq(isDuplicateFinanceCategoryName(tree, { name: 'Groceries', type: 'expense', parentId: 'p2' }), false, 'same name other parent ok');
eq(isDuplicateFinanceCategoryName(tree, { name: 'Groceries', type: 'expense', parentId: 'p1', excludeId: 's1' }), false, 'self excluded');

// 9. Installment save: impossible calendar date + non-finite blocked.
eq(installmentSaveBlockReason(1000, 0, '2026-02-31'), 'missing-first-due-date', 'Feb 31 blocked');
eq(installmentSaveBlockReason(1000, 0, '2026-13-01'), 'missing-first-due-date', 'month 13 blocked, no throw');
eq(installmentSaveBlockReason(Infinity, 0, '2026-03-01'), 'down-exceeds-original', 'infinite original blocked');
eq(installmentSaveBlockReason(1000, 100, '2026-03-01'), null, 'valid plan ok');

// 10. Account stats count = deduped rows used in sums.
const stats = computeFinanceAccountStats([
  { id: 'a', type: 'investment_return', amount: 100, accountId: 'acc', date: '2026-12-01', investmentPeriodKey: 'k1' },
  { id: 'b', type: 'investment_return', amount: 100, accountId: 'acc', date: '2026-12-01', investmentPeriodKey: 'k1' },
] as any, 'acc');
eq(stats.income, 100, 'duplicate return counted once');
eq(stats.count, 1, 'count deduped');

// 11. Today's income accepts a plain today date (zoned handled by normalize).
const today = new Date();
const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
eq(calculateTodaysIncome([{ id: 'x', type: 'income', amount: 50, accountId: 'acc', date: todayStr }] as any), 50, 'today income');

// Source pins for wiring that has no pure seam.
const recurringModal = src('../components/finance/modals/AddFinanceRecurringModal.tsx');
ok(recurringModal.includes('fld-addfinancerecurringmodal-end'), 'endDate input exists');
ok(recurringModal.includes('setIsActive'), 'recurring active toggle exists');
const view = src('../components/finance/FinanceView.tsx');
ok(!view.includes('hasAutoRegisteredRef'), 'auto-register not once-per-mount');
ok(!view.includes('hasCheckedNotificationsRef'), 'notifications not once-per-mount');
const txList = src('../components/finance/FinanceTransactions.tsx');
ok(txList.includes('sortTransactionsByDateDesc'), 'tx list shared sort');
ok(txList.includes('value="adjustment"'), 'adjustment filter option');
const widget = src('../services/widgetService.ts');
ok(widget.includes('resolveInstallmentRemainingAmount(i) > 0'), 'widget debt by remainder');
const balanceModal = src('../components/finance/modals/BalanceAdjustmentModal.tsx');
ok(balanceModal.includes('savingRef'), 'balance adjustment double-save guard');

console.log(`team14FinanceTransactions20261221: ${n} checks passed`);
