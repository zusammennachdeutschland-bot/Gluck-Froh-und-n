import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTime, advanceDueDateByFrequency } from '../utils/timeUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import {
  getFinanceAccountDeletionImpact,
  resolveFinanceAccountId,
} from '../services/financeService';

// Review 2026-12-16 finance stream: problems 1, 6, 7, 16.
// Run: npx tsx src/tests/review16Finance.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

// ------------------------------------------------------------------ P1
check('P1: pay panels reset the chosen account on open, cancel and pay', () => {
  for (const rel of [
    'src/components/finance/FinanceRecurring.tsx',
    'src/components/finance/FinanceInstallments.tsx',
  ]) {
    const src = read(rel);
    assert.ok(
      src.includes("onClick={() => { setSelectedAccountId(''); setPayingId("),
      `${rel}: opening a pay panel clears the previous bill's account`
    );
    assert.ok(
      src.includes("onClick={() => { setPayingId(null); setSelectedAccountId(''); }}"),
      `${rel}: cancel clears the chosen account`
    );
    // handleMarkPaid success path clears it too (open+cancel+pay = 3+).
    assert.ok(
      (src.match(/setSelectedAccountId\(''\)/g) || []).length >= 3,
      `${rel}: pay success clears the chosen account`
    );
    assert.ok(
      !src.includes('value={selectedAccountId ||'),
      `${rel}: select no longer shows a stale/deleted account raw`
    );
    assert.ok(
      src.includes('value={resolveFinanceAccountId(selectedAccountId ||'),
      `${rel}: select shows the account that will actually pay`
    );
  }
});

check('P1/P6: deleted linked account resolves to the default, live choice wins', () => {
  const accounts: any[] = [
    { id: 'acc_main_cash', name: 'Cash' },
    { id: 'bank1', name: 'Bank' },
    { id: 'gone', name: 'Gone', deleted: true },
  ];
  assert.equal(resolveFinanceAccountId('gone', accounts), 'acc_main_cash');
  assert.equal(resolveFinanceAccountId('bank1', accounts), 'bank1');
  assert.equal(resolveFinanceAccountId('', accounts), 'acc_main_cash');
});

// ------------------------------------------------------------------ P6
check('P6: deletion impact counts balance, transactions and live linked bills', () => {
  const account: any = { id: 'bank1', name: 'Bank', currentBalance: 1500, currency: 'EGP' };
  const txs: any[] = [
    { id: 't1', accountId: 'bank1' },
    { id: 't2', accountId: 'acc_main_cash', toAccountId: 'bank1' },
    { id: 't3', accountId: 'bank1', deleted: true },
    { id: 't4', accountId: 'acc_main_cash' },
  ];
  const recurring: any[] = [
    { id: 'r1', accountId: 'bank1', isActive: true },
    { id: 'r2', accountId: 'bank1', isActive: false },
    { id: 'r3', accountId: 'bank1', deleted: true },
  ];
  const installments: any[] = [
    { id: 'i1', accountId: 'bank1', status: 'active' },
    { id: 'i2', accountId: 'bank1', status: 'completed' },
  ];
  const impact = getFinanceAccountDeletionImpact(account, txs, recurring, installments);
  assert.deepEqual(impact, {
    balance: 1500,
    transactionCount: 2,
    recurringCount: 1,
    installmentCount: 1,
    hasImpact: true,
  });
});

check('P6: empty unused account has no impact; balance alone triggers the guard', () => {
  const empty: any = { id: 'x', currentBalance: 0 };
  assert.equal(getFinanceAccountDeletionImpact(empty, [], [], []).hasImpact, false);
  const funded: any = { id: 'x', currentBalance: -250 };
  assert.equal(getFinanceAccountDeletionImpact(funded, [], [], []).hasImpact, true);
});

check('P6: accounts screen warns with the impact before deleting', () => {
  const src = read('src/components/finance/FinanceAccounts.tsx');
  assert.ok(src.includes('getFinanceAccountDeletionImpact('), 'impact computed');
  assert.ok(src.includes('impact.hasImpact'), 'guard branches on impact');
  assert.ok(src.includes('سيختفي من الإجماليات'), 'balance consequence named');
  assert.ok(src.includes('سيدفع بعد الحذف من الحساب الافتراضي'), 'default-account consequence named');
});

// ------------------------------------------------------------------ P7
check('P7: installment advance returns to the 31st after February', () => {
  // Jan 31 -> Feb 28 (clamp), then Feb 28 with anchor 31 -> Mar 31.
  assert.equal(advanceDueDateByFrequency('2026-01-31', 'monthly', 31), '2026-02-28');
  assert.equal(advanceDueDateByFrequency('2026-02-28', 'monthly', 31), '2026-03-31');
  assert.equal(advanceDueDateByFrequency('2026-03-31', 'monthly', 31), '2026-04-30');
  assert.equal(advanceDueDateByFrequency('2026-04-30', 'monthly', 31), '2026-05-31');
  // Leap year + yearly Feb 29 anchor.
  assert.equal(advanceDueDateByFrequency('2028-01-31', 'monthly', 31), '2028-02-29');
  assert.equal(advanceDueDateByFrequency('2029-02-28', 'yearly', 29), '2030-02-28');
  assert.equal(advanceDueDateByFrequency('2031-02-28', 'yearly', 29), '2032-02-29');
  // No anchor: unchanged legacy behaviour; Dec -> Jan rollover.
  assert.equal(advanceDueDateByFrequency('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(advanceDueDateByFrequency('2026-12-31', 'monthly', 31), '2027-01-31');
  assert.equal(advanceDueDateByFrequency('2026-01-15', 'weekly', 31), '2026-01-22');
});

check('P7: recurring catch-up anchors on the original due day across payments', () => {
  // Paying the Feb-28 (clamped) bill with anchor 31 lands on Mar 31,
  // not Mar 28 — the old base-date anchor stuck at 28 forever.
  assert.equal(
    computeRecurringCatchUp('2026-02-28', '2026-02-28', 'monthly', 100, 31).nextDueDate,
    '2026-03-31'
  );
  // Early payment of a clamped April bill returns to May 31.
  assert.equal(
    computeRecurringCatchUp('2026-04-30', '2026-04-10', 'monthly', 100, 31).nextDueDate,
    '2026-05-31'
  );
  // Overdue catch-up keeps skipped periods on the anchored day.
  const res = computeRecurringCatchUp('2026-01-31', '2026-03-15', 'monthly', 100, 31);
  assert.equal(res.nextDueDate, '2026-03-31');
  assert.deepEqual(res.skippedPeriods.map(s => s.dueDate), ['2026-01-31']);
  // Invalid anchor falls back to the base day.
  assert.equal(
    computeRecurringCatchUp('2026-02-28', '2026-02-28', 'monthly', 100, 99).nextDueDate,
    '2026-03-28'
  );
});

check('P7: anchor is persisted on pay and set by the recurring modal', () => {
  const rec = read('src/components/finance/FinanceRecurring.tsx');
  assert.ok(rec.includes('dueDayOfMonth: anchorDay'), 'pay persists the anchor');
  const modal = read('src/components/finance/modals/AddFinanceRecurringModal.tsx');
  assert.ok((modal.match(/dueDayOfMonth,/g) || []).length >= 2, 'create+edit set the anchor');
  const inst = read('src/components/finance/FinanceInstallments.tsx');
  assert.ok(inst.includes('advanceDueDateByFrequency(nextDue, freshest.frequency, anchorDay)'), // Team14: freshest record
    'installments anchor on firstDueDate');
});

// ----------------------------------------------------------------- P16
check('P16: Arabic long AM/PM forms parse correctly', () => {
  assert.equal(parseTime('3:00 مساءً'), 15 * 60);
  assert.equal(parseTime('3:00 مساءا'), 15 * 60);
  assert.equal(parseTime('3:00 مساء'), 15 * 60);
  assert.equal(parseTime('9:30 صباحاً'), 9 * 60 + 30);
  assert.equal(parseTime('9:30 صباحا'), 9 * 60 + 30);
  assert.equal(parseTime('12:00 صباحاً'), 0);
  assert.equal(parseTime('12:00 مساءً'), 12 * 60);
  assert.equal(parseTime('٣:٠٠ مساءً'), 15 * 60);
});

check('P16: existing forms unchanged (م/ص, AM/PM, 24h)', () => {
  assert.equal(parseTime('3:00 PM'), 15 * 60);
  assert.equal(parseTime('12:00 AM'), 0);
  assert.equal(parseTime('٣:٠٠ م'), 15 * 60);
  assert.equal(parseTime('٩:٣٠ ص'), 9 * 60 + 30);
  assert.equal(parseTime('15:00'), 15 * 60);
  assert.equal(parseTime('09:05'), 9 * 60 + 5);
  assert.equal(parseTime('15:00 PM'), 15 * 60, '24h hour with stray PM stays 15:00');
  assert.equal(parseTime(''), 0);
});

check('P16: invalid minutes/hours are clamped, never overflow the day', () => {
  assert.equal(parseTime('3:75'), 3 * 60 + 59);
  assert.equal(parseTime('3:75 مساءً'), 15 * 60 + 59);
  assert.equal(parseTime('25:00'), 23 * 60);
  assert.equal(parseTime('3:99'), 3 * 60 + 59);
});

console.log(`\nreview16Finance: ${passed} checks passed`);
