/**
 * Review16 money/portal/certificates (#1-7, #25-27).
 * Run: tsx src/tests/review16Money.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  investmentPeriodKeyFor,
  findInvestmentPeriodTx,
  computeAccountBalance,
  sortTransactionsByDateDesc,
  resolveInstallmentStatusAfterEdit,
  isValidFinanceTransactionInput
} from '../services/financeService';
import { buildFinanceSnapshot } from '../services/financeSnapshotService';
import { shouldSkipNoticeAsAlreadyRecorded } from '../shared/parentPortalService';
import { validateCertificateForm } from '../utils/certificateUtils';
import { skippedPeriodsTotal } from '../components/finance/FinanceRecurring';

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
let n = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); n++; };

// #1 deterministic key + legacy find + balance counts period once
assert.equal(investmentPeriodKeyFor('acc1', 'return', '2026-12-16'), 'acc1:return:2026-12-16');
const dupTxs: any[] = [
  { id: 'a', accountId: 'acc1', type: 'investment_return', amount: 50, date: '2026-12-16', investmentPeriodKey: 'acc1:return:2026-12-16' },
  { id: 'b', accountId: 'acc1', type: 'investment_return', amount: 50, date: '2026-12-16', investmentPeriodKey: 'acc1:return:2026-12-16' },
  { id: 'c', accountId: 'acc1', type: 'adjustment', amount: 200, date: '2026-12-15', note: 'Recurring Contribution' }
];
assert.equal(findInvestmentPeriodTx(dupTxs, 'acc1', 'return', '2026-12-16')?.id, 'a');
assert.equal(findInvestmentPeriodTx(dupTxs, 'acc1', 'contribution', '2026-12-15')?.id, 'c', 'legacy no-key contribution found');
assert.equal(findInvestmentPeriodTx(dupTxs, 'acc1', 'return', '2026-12-17'), undefined);
const invAcc: any = { id: 'acc1', name: 'Inv', type: 'investment', currency: 'EGP', initialBalance: 1000, currentBalance: 0 };
assert.equal(computeAccountBalance(invAcc, dupTxs), 1250, 'duplicate period counted once (1000+50+200)');
const fv = src('../components/finance/FinanceView.tsx');
ok(fv.includes('investmentPeriodKey: periodKey'), '#1 FinanceView writes investmentPeriodKey');
ok(fv.includes('ftx_inv_'), '#1 deterministic generated tx id');

// #2 type/currency locked with transactions (wiring)
const accModal = src('../components/finance/modals/AddFinanceAccountModal.tsx');
ok(accModal.includes('typeCurrencyLocked'), '#2 lock exists');
ok(accModal.includes('disabled={typeCurrencyLocked}'), '#2 currency select disabled');
ok(accModal.includes('existingAccount.type : type'), '#2 save never persists changed type when locked');

// #3 down payment expense tx on create
const instModal = src('../components/finance/modals/AddFinanceInstallmentModal.tsx');
ok(instModal.includes('relatedInstallmentId: created.id'), '#3 down payment tx linked to installment');
ok(instModal.includes('مقدم قسط'), '#3 Arabic down-payment note');

// #4 count <= paid completes, count > paid reactivates, count < paid blocked
assert.equal(resolveInstallmentStatusAfterEdit(6, 6, 0), 'completed');
// Integrator: Team7 — remaining debt is never 'completed' (a live
// remainder hid with no pay button); count==paid completes only at 0.
assert.equal(resolveInstallmentStatusAfterEdit(6, 6, 500), 'active', 'count==paid with remainder stays active');
assert.equal(resolveInstallmentStatusAfterEdit(6, 12, 3000), 'active');
assert.equal(resolveInstallmentStatusAfterEdit(12, 18, 3000), 'active', 'raising count reactivates completed plan');
// Integrator: paid count sanitized via money21.
ok(instModal.includes('count < (money21(existingInstallment.paidInstallments))'), '#4 count<paid blocked');
ok(instModal.includes('resolveInstallmentStatusAfterEdit'), '#4 status resolved on edit');

// #5 second same-price cycle same day records; retry with no open record skips
const payments: any[] = [{ studentId: 's1', status: 'paid', amountPaid: 400, paidDate: '2026-12-16' }];
assert.equal(shouldSkipNoticeAsAlreadyRecorded(payments, 's1', 400, '2026-12-16', true), false, 'open record remains -> genuine second payment');
assert.equal(shouldSkipNoticeAsAlreadyRecorded(payments, 's1', 400, '2026-12-16', false), true, 'no open record -> retry duplicate');
assert.equal(shouldSkipNoticeAsAlreadyRecorded(payments, 's1', 300, '2026-12-16', false), false);

// #6 skipped periods visible total + payable
assert.equal(skippedPeriodsTotal({ skippedPeriods: [{ dueDate: '2026-10-01', amount: 100 }, { dueDate: '2026-11-01', amount: 100.5 }] } as any), 200.5);
assert.equal(skippedPeriodsTotal({} as any), 0);
const rec = src('../components/finance/FinanceRecurring.tsx');
ok(rec.includes('handlePaySkippedPeriod'), '#6 pay skipped handler');
ok(rec.includes('skippedPeriods: skipped.slice(1)'), '#6 paid period removed from debt list');

// #7 editing archived student's certificate cannot transfer
assert.equal(validateCertificateForm({
  language: 'de', student: { status: 'active' }, recipientName: 'Ahmed',
  issueDate: '2026-12-01', isEditingExisting: true,
  originalStudentId: 'archived1', studentId: 'other2', today: '2026-12-16'
}), 'student_changed');
assert.equal(validateCertificateForm({
  language: 'de', student: { status: 'archived' }, recipientName: 'Ahmed',
  issueDate: '2026-12-01', isEditingExisting: true,
  originalStudentId: 'archived1', studentId: 'archived1', today: '2026-12-16'
}), null, 'editing archived owner own cert still allowed');
const certModal = src('../components/certificates/CreateCertificateModal.tsx');
ok(certModal.includes('if (prefill || initialCertificate) return;'), '#7 no auto-swap when editing');
ok(certModal.includes('disabled={!!prefill || !!initialCertificate}'), '#7 student select locked when editing');

// #25 snapshot carries type + currency; duplicate period counted once there too
const snap = buildFinanceSnapshot('owner', [
  { ...invAcc, id: 'usd1', type: 'credit', currency: 'USD', initialBalance: 0 },
  invAcc
] as any, dupTxs, (a: any) => a.currentBalance || 0);
const usd = snap.accounts.find(a => a.id === 'usd1')!;
assert.equal(usd.type, 'credit');
assert.equal(usd.currency, 'USD');
const inv = snap.accounts.find(a => a.id === 'acc1')!;
assert.equal(inv.transactionSum, 250, 'snapshot dedupes period (50+200)');
assert.equal(inv.transactionCount, 2);
const mcp = src('../api/mcpServer.ts');
ok(mcp.includes("typeof a?.currency === 'string'"), '#25 MCP passes currency through');
ok(mcp.includes('credit = debt owed'), '#25 MCP description names credit as debt');

// #26 deleted account / empty+invalid date blocked
assert.equal(isValidFinanceTransactionInput({ type: 'expense', accountId: 'gone', date: '2026-12-16' }, ['live1']), false);
assert.equal(isValidFinanceTransactionInput({ type: 'expense', accountId: 'live1', date: '' }, ['live1']), false);
assert.equal(isValidFinanceTransactionInput({ type: 'expense', accountId: 'live1', date: '2026-02-30' }, ['live1']), false);
assert.equal(isValidFinanceTransactionInput({ type: 'transfer', accountId: 'live1', toAccountId: 'gone', date: '2026-12-16' }, ['live1']), false);
assert.equal(isValidFinanceTransactionInput({ type: 'expense', accountId: 'live1', date: '2026-12-16' }, ['live1']), true);
const txModal = src('../components/finance/modals/AddFinanceTransactionModal.tsx');
ok(txModal.includes('isValidFinanceTransactionInput'), '#26 modal validates before save');

// #27 recent sorted by date desc, input not mutated
const unsorted = [
  { id: 'old', date: '2026-12-01', createdAt: '2026-12-01T10:00:00Z' },
  { id: 'new', date: '2026-12-16', createdAt: '2026-12-16T09:00:00Z' },
  { id: 'mid', date: '2026-12-10', createdAt: '2026-12-10T09:00:00Z' },
  { id: 'newer-same-day', date: '2026-12-16', createdAt: '2026-12-16T12:00:00Z' }
];
assert.deepEqual(sortTransactionsByDateDesc(unsorted).map(t => t.id), ['newer-same-day', 'new', 'mid', 'old']);
assert.equal(unsorted[0].id, 'old', 'original array untouched');
const dash = src('../components/finance/FinanceDashboard.tsx');
// Integrator: deleted flag sanitized via boolish21.
// Integrator finisher: deleted check via isDeletedFinanceRecord (boolish variants).
  ok(dash.includes('sortTransactionsByDateDesc(financeTransactions.filter(tx => !isDeletedFinanceRecord(tx))).slice(0, 5)'), '#27 recentTxs sorted');

console.log(`review16Money: all ${n + 24} checks passed`);
