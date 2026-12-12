import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Fifth-pass fix batch W1 (2026-12-07): source-wiring pins for P13, P14
// and the P16 FinanceAccounts fix — AppContext payment functions and the
// component totals cannot be unit-tested without the React provider, so
// these assert the wiring in the source itself (same pattern as
// financeFixBatchW2.test.ts). P1 and P15 are pinned by live unit tests
// (financeSnapshot.test.ts, financeSnapshotMcp.test.ts,
// financeSnapshotRetry.test.ts); P16's calculateAccountPerformance half
// is pinned live in financeService.test.ts.
// Run with:
//   ./node_modules/.bin/tsx src/tests/fifthPassW1Finance.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const financeSrc = read('src/context/domains/finance.ts');
const financeAccounts = read('src/components/finance/FinanceAccounts.tsx');

/** Body of one finance-domain impl, from its `export function nameImpl` to the next impl. */
function fnBody(src: string, name: string, nextName: string): string {
  const start = src.indexOf(`export function ${name}Impl(`);
  assert.ok(start >= 0, `${name} must exist`);
  const end = src.indexOf(`export function ${nextName}Impl(`, start);
  assert.ok(end > start, `${nextName} must follow ${name}`);
  return src.slice(start, end);
}

// --- P13: exempt paths reverse Finance income only after the payment write resolves ---
check('P13: exemptCyclePayment stages the reversal in updateFullPaymentsStorage(...).then(...)', () => {
  const body = fnBody(financeSrc, 'exemptCyclePayment', 'exemptSingleLesson');
  assert.ok(body.includes('const paymentsPromise = ctx.updateFullPaymentsStorage'), 'exemptCyclePayment captures the payments promise');
  const thenAt = body.indexOf('paymentsPromise.then(');
  assert.ok(thenAt >= 0, 'exemptCyclePayment chains the reversal on paymentsPromise.then');
  const reversalAt = body.indexOf('ctx.reverseRecordIncomeTransactions(exemptTarget.id, collectedAmount)');
  assert.ok(reversalAt > thenAt, 'reversal runs inside the .then, not synchronously after the write starts');
  assert.ok(body.includes("paymentsPromise.then(() => {"), 'reversal staged in .then');
});

check('P13: exemptSingleLesson stages the reversal in updateFullPaymentsStorage(...).then(...)', () => {
  const body = fnBody(financeSrc, 'exemptSingleLesson', 'toggleQuickPaymentStatus');
  assert.ok(body.includes('const paymentsPromise = ctx.updateFullPaymentsStorage'), 'exemptSingleLesson captures the payments promise');
  const thenAt = body.indexOf('paymentsPromise.then(');
  assert.ok(thenAt >= 0, 'exemptSingleLesson chains the reversal on paymentsPromise.then');
  const reversalAt = body.indexOf('ctx.reverseRecordIncomeTransactions(plan.recordId, plan.share)');
  assert.ok(reversalAt > thenAt, 'reversal runs inside the .then, not synchronously after the write starts');
});

// --- P14: recordPayment writes per-student entries; markCyclePaymentPaid accumulator falls back ---
check('P14: recordPayment lesson-marking writes per-student entries (studentPayments)', () => {
  const body = fnBody(financeSrc, 'recordPayment', 'addPaymentRecord');
  assert.ok(body.includes('coveredLessonPayment'), 'recordPayment stages the covered-lesson payment totals');
  assert.ok(body.includes('splitPaymentAcrossLessons(coveredLessonPayment.amountPaid'), 'per-lesson paid shares split from the record total');
  assert.ok(body.includes("[entry.studentId]: entry"), 'lesson entries written keyed by student');
  assert.ok(body.includes('paymentStatus: \'paid\' as PaymentStatus'), 'entry stamped paid');
});

check('P14: markCyclePaymentPaid accumulator falls back to the record prior-paid share when no entry exists', () => {
  const body = fnBody(financeSrc, 'markCyclePaymentPaid', 'markCyclePaymentNotYet');
  assert.ok(body.includes('priorShareByLessonIndex'), 'prior-paid shares split per lesson');
  assert.ok(body.includes('Math.max(prevEntryPaid, priorShare)'), 'accumulator credits the larger of entry vs prior-record share, never both');
  assert.ok(body.includes('newMoneyTotal'), 'accumulator adds only the new money this call brings');
  assert.ok(
    body.includes("matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0)"),
    'H10 no-op re-mark adds zero new money (no double-count on retry)'
  );
});

// --- P16: FinanceAccounts excludes legacy self-transfers from both totals ---
check('P16: FinanceAccounts getAccountStats excludes self-transfers from income and expense totals', () => {
  assert.ok(financeAccounts.includes('isSelfTransfer'), 'self-transfer guard exists in getAccountStats');
  assert.ok(
    financeAccounts.includes("tx.type === 'transfer' && tx.toAccountId === accountId && !isSelfTransfer(tx)"),
    'income total excludes self-transfers'
  );
  assert.ok(
    financeAccounts.includes("tx.type === 'transfer' && tx.accountId === accountId && !isSelfTransfer(tx)"),
    'expense total excludes self-transfers'
  );
});

console.log('\nAll fifth-pass W1 finance wiring checks passed.');
