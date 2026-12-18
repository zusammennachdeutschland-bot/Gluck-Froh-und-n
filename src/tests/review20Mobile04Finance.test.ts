/**
 * Review20 Mobile UI team 4 — FINANCE (src/components/finance/**).
 * Mobile-width defects fixed:
 * - Finance tab bar inactive tabs were 28x32px icon-only targets;
 *   student-payments sub-tabs 32x32, prepaid 32 high. Now 44px,
 *   inactive tabs flex-1 min-w-0 so all 7 fit a 390px phone with
 *   no horizontal scroll, and icon-only tabs carry aria-label.
 * - Search/filter rows were 28px (student payments) / ~26px
 *   (transactions selects); quick-action and add/pay buttons
 *   ~24-32px. Now min-h-11 (44px).
 * - Icon-only edit/delete/close buttons were 22-26px. Now 44x44.
 * - Recurring/installment card bottom rows could not wrap, so
 *   date+account+skipped-period text squeezed the actions;
 *   rows wrap now. Goal-edit input could overflow its row
 *   (no min-w-0); modal grid inputs/selects likewise.
 * - Modal form inputs were ~38px; now min-h-11 min-w-0.
 * - BankCard action button 24px -> 36px (fixed aspect-ratio card;
 *   44px would risk clipping inside overflow-hidden).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, 'src/components/finance', rel), 'utf8');
const view = read('FinanceView.tsx');
const students = read('FinanceStudentPayments.tsx');
const txs = read('FinanceTransactions.tsx');
const inst = read('FinanceInstallments.tsx');
const rec = read('FinanceRecurring.tsx');
const accounts = read('FinanceAccounts.tsx');
const dash = read('FinanceDashboard.tsx');
const card = read('BankCard.tsx');

// M1: tab bars 44px, inactive flex-1, aria-label on icon-only tabs.
assert.ok(view.includes('relative h-11 flex items-center justify-center'), 'finance tabs must be 44px high');
assert.ok(view.includes("'flex-1 min-w-0 text-text-muted"), 'inactive finance tabs must share width');
assert.ok(view.includes('aria-label={tab.label}'), 'finance tabs need aria-label');
assert.ok(!view.includes("'w-7 sm:w-9"), 'old 28px finance tab remains');
assert.ok(students.includes('relative h-11 flex items-center justify-center'), 'student sub-tabs must be 44px');
assert.ok(students.includes('aria-label={tab.title}'), 'student sub-tabs need aria-label');
assert.ok(students.includes('className="h-11 px-2.5 sm:px-3 bg-primary-soft'), 'prepaid button must be 44px');

// M2: filter/search/quick-action targets.
assert.equal((students.match(/className="h-11 px-1\.5 bg-background/g) || []).length, 3,
  'student filter selects must be 44px');
assert.ok(students.includes('className="w-full h-11 pr-7 pl-6'), 'student search must be 44px');
assert.equal((txs.match(/min-h-11 py-2 px-2\.5 rounded-xl/g) || []).length, 3,
  'transaction quick actions must be 44px');
assert.equal((txs.match(/className="h-11 px-2 bg-surface-hover/g) || []).length, 2,
  'transaction filter selects must be 44px');
assert.equal((dash.match(/min-h-11 py-2 px-2\.5 bg-surface/g) || []).length, 4,
  'dashboard quick actions must be 44px');
assert.ok(inst.includes('min-h-11 px-3 py-1.5 bg-primary'), 'add-installment must be 44px');
assert.ok(rec.includes('min-h-11 px-3 py-1.5 bg-primary'), 'add-bill must be 44px');
assert.ok(accounts.includes('min-h-11 px-3 py-1.5 bg-primary'), 'add-account must be 44px');
assert.ok(students.includes('className="flex-1 h-11 px-3 bg-primary'), 'PAID button must match 44px icon row');

// M3: icon-only buttons 44x44 (edit/delete/close), no 22px p-1 remains in cards.
for (const [name, src] of [['installments', inst], ['recurring', rec]] as const) {
  assert.equal((src.match(/w-11 h-11 shrink-0 flex items-center justify-center/g) || []).length, 2,
    `${name} edit/delete must be 44x44`);
  assert.ok(!src.includes('className="p-1 text-'), `${name} still has 22px icon button`);
}
assert.equal((txs.match(/w-11 h-11 shrink-0 flex items-center justify-center/g) || []).length, 2,
  'transaction edit/delete must be 44x44');
for (const rel of ['modals/AddFinanceInstallmentModal.tsx', 'modals/AddFinanceRecurringModal.tsx',
  'modals/AddFinanceTransactionModal.tsx', 'modals/BalanceAdjustmentModal.tsx',
  'modals/FinanceCategoryManagerModal.tsx', 'modals/AddFinanceAccountModal.tsx']) {
  assert.ok(read(rel).includes('w-11 h-11'), `${rel} close must be 44x44`);
}

// M4: wrap / shrink guards.
assert.ok(rec.includes('flex flex-wrap items-center justify-between gap-1 border-t'),
  'recurring bottom row must wrap');
assert.ok(inst.includes('flex flex-wrap items-center justify-between gap-1 border-t'),
  'installment bottom row must wrap');
assert.ok(dash.includes('flex-1 min-w-0 min-h-11 px-3 py-1.5'),
  'goal input must shrink inside its row');
assert.ok(read('modals/AddFinanceTransactionModal.tsx').includes('w-full min-w-0 min-h-11 px-3 py-2'),
  'transaction modal inputs must shrink + be 44px');

// BankCard action: 36px inside the fixed aspect card.
assert.ok(card.includes('px-2.5 min-h-9 rounded-lg'), 'bank card action must be 36px');

console.log('review20Mobile04Finance: all checks passed');
