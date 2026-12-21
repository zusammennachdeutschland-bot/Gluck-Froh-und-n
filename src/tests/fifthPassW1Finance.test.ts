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

const appContext = read('src/context/AppContext.tsx');
const financeAccounts = read('src/components/finance/FinanceAccounts.tsx');

/** Body of one AppContext useCallback, from its `const name` to the next top-level `const <name> = useCallback`. */
function fnBody(src: string, name: string, nextName: string): string {
  const start = src.indexOf(`const ${name} = useCallback(`);
  assert.ok(start >= 0, `${name} must exist`);
  const end = src.indexOf(`const ${nextName} = useCallback(`, start);
  assert.ok(end > start, `${nextName} must follow ${name}`);
  return src.slice(start, end);
}

// --- P13: exempt paths reverse Finance income only after the payment write resolves ---
check('P13: exemptCyclePayment stages the reversal in updateFullPaymentsStorage(...).then(...)', () => {
  const body = fnBody(appContext, 'exemptCyclePayment', 'exemptSingleLesson');
  assert.ok(body.includes('const paymentsPromise = updateFullPaymentsStorage'), 'exemptCyclePayment captures the payments promise');
  const thenAt = body.indexOf('paymentsPromise.then(');
  assert.ok(thenAt >= 0, 'exemptCyclePayment chains the reversal on paymentsPromise.then');
  const reversalAt = body.indexOf('reverseRecordIncomeTransactions(exemptTarget.id, collectedAmount)');
  assert.ok(reversalAt > thenAt, 'reversal runs inside the .then, not synchronously after the write starts');
  assert.ok(body.includes("paymentsPromise.then(() => {"), 'reversal staged in .then');
});

check('P13: exemptSingleLesson stages the reversal in updateFullPaymentsStorage(...).then(...)', () => {
  const body = fnBody(appContext, 'exemptSingleLesson', 'toggleQuickPaymentStatus');
  assert.ok(body.includes('const paymentsPromise = updateFullPaymentsStorage'), 'exemptSingleLesson captures the payments promise');
  const thenAt = body.indexOf('paymentsPromise.then(');
  assert.ok(thenAt >= 0, 'exemptSingleLesson chains the reversal on paymentsPromise.then');
  const reversalAt = body.indexOf('reverseRecordIncomeTransactions(plan.recordId, plan.share)');
  assert.ok(reversalAt > thenAt, 'reversal runs inside the .then, not synchronously after the write starts');
});

// --- P14: recordPayment writes per-student entries; markCyclePaymentPaid accumulator falls back ---
check('P14: recordPayment lesson-marking writes per-student entries (studentPayments)', () => {
  const body = fnBody(appContext, 'recordPayment', 'addPaymentRecord');
  assert.ok(body.includes('coveredLessonPayment'), 'recordPayment stages the covered-lesson payment totals');
  assert.ok(body.includes('splitPaymentAcrossLessons(coveredLessonPayment.amountPaid'), 'per-lesson paid shares split from the record total');
  assert.ok(body.includes("[entry.studentId]: entry"), 'lesson entries written keyed by student');
  assert.ok(body.includes('paymentStatus: \'paid\' as PaymentStatus'), 'entry stamped paid');
});

check('P14: markCyclePaymentPaid accumulator falls back to the record prior-paid share when no entry exists', () => {
  const body = fnBody(appContext, 'markCyclePaymentPaid', 'markCyclePaymentNotYet');
  assert.ok(body.includes('priorShareByLessonIndex'), 'prior-paid shares split per lesson');
  assert.ok(body.includes('Math.max(prevEntryPaid, priorShare)'), 'accumulator credits the larger of entry vs prior-record share, never both');
  assert.ok(body.includes('newMoneyTotal'), 'accumulator adds only the new money this call brings');
  assert.ok(
    body.includes("matchedExistingRecord?.status === 'paid' && data.amountPaid <= (matchedExistingRecord.amountPaid || 0)"),
    'H10 no-op re-mark adds zero new money (no double-count on retry)'
  );
});

// --- P16: FinanceAccounts excludes legacy self-transfers from both totals ---
// Integrator finisher: transfer branch pins updated to normTok21/sameAccount
// (trimmed id compare); self-transfers still excluded from both totals.
check('P16: FinanceAccounts getAccountStats excludes self-transfers from income and expense totals', () => {
  assert.ok(financeAccounts.includes('isSelfTransfer'), 'self-transfer guard exists in getAccountStats');
  // Review20: single guarded transfer branch (equivalent, deduped).
  assert.ok(
    financeAccounts.includes("normTok21(tx.type) === 'transfer' && !isSelfTransfer(tx)"),
    'transfer totals exclude self-transfers'
  );
  assert.ok(financeAccounts.includes('if (sameAccount(tx.toAccountId)) income += amount;'),
    'income total counts inbound transfers');
  assert.ok(financeAccounts.includes('if (sameAccount(tx.accountId)) expense += amount;'),
    'expense total counts outbound transfers');
});

console.log('\nAll fifth-pass W1 finance wiring checks passed.');
