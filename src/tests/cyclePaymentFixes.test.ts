import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyLessonPaymentToRecord,
  removeLessonPaymentFromRecord,
  derivePaymentRecordStatus,
  computePaymentRemainingBalance,
  planIncomeReversal,
  deriveGroupLessonPaymentStatus
} from '../context/AppContext';

// F-P1-4 / F-P1-5 — cycle payment fixes regression tests.
// F-P1-4: marking ONE lesson of a cycle paid must not flip the whole cycle
//   to 'paid' — the amount accumulates and the record is 'paid' only when
//   nothing remains due.
// F-P1-5: un-paying (and cancelling a paid lesson) must reverse the money:
//   the record amount, the record status, the group lesson's overall status
//   and the linked Finance income transaction(s).
// Run with:
//   npx tsx src/tests/cyclePaymentFixes.test.ts

console.log('--- Running Cycle Payment Fixes Unit Tests (F-P1-4 / F-P1-5) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

// Extract one function body (brace-matched) starting at the given marker.
function extractFunction(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker);
  assert.ok(start >= 0, `marker not found: ${startMarker}`);
  const brace = src.indexOf('{', start);
  assert.ok(brace >= 0, `no opening brace after: ${startMarker}`);
  let depth = 0;
  for (let i = brace; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error(`unbalanced braces after ${startMarker}`);
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// ---------------------------------------------------------------- F-P1-4
check('F-P1-4: one lesson paid in a 2400 cycle => partial, 600 paid, 1800 still due', () => {
  const paid = applyLessonPaymentToRecord(0, 0, 600);
  assert.equal(paid, 600);
  assert.equal(derivePaymentRecordStatus(paid, 2400), 'partial');
  assert.equal(computePaymentRemainingBalance(2400, paid), 1800);
});

check('F-P1-4: paying the cycle lesson by lesson accumulates to paid only at the end', () => {
  // l1..l4 at 600 each, cycle due 2400. Simulates Finance "mark single
  // lesson paid" (updateLessonPaymentStatus with lesson.amountDue) four times.
  let paid = 0;
  const seen = [600, 1200, 1800, 2400];
  const statuses = ['partial', 'partial', 'partial', 'paid'];
  const remaining = [1800, 1200, 600, 0];
  for (let i = 0; i < 4; i++) {
    paid = applyLessonPaymentToRecord(paid, 0, 600);
    assert.equal(paid, seen[i], `after lesson ${i + 1}`);
    assert.equal(derivePaymentRecordStatus(paid, 2400), statuses[i], `status after lesson ${i + 1}`);
    assert.equal(computePaymentRemainingBalance(2400, paid), remaining[i], `remaining after lesson ${i + 1}`);
  }
});

check('F-P1-4: re-saving an already-paid lesson is a no-op (no double count)', () => {
  // Lesson already contributed 600 to a fully-paid 2400 record; the modal
  // save path calls updateLessonPaymentStatus('paid', 600) again.
  assert.equal(applyLessonPaymentToRecord(2400, 600, 600), 2400);
  assert.equal(applyLessonPaymentToRecord(600, 600, 600), 600);
  assert.equal(derivePaymentRecordStatus(applyLessonPaymentToRecord(600, 600, 600), 2400), 'partial');
});

check('F-P1-4: correcting a lesson amount adjusts the total instead of adding on top', () => {
  assert.equal(applyLessonPaymentToRecord(600, 600, 500), 500);
  assert.equal(computePaymentRemainingBalance(2400, 500), 1900);
  assert.equal(derivePaymentRecordStatus(500, 2400), 'partial');
});

check('F-P1-4: a single lesson outside a cycle still goes straight to paid', () => {
  assert.equal(applyLessonPaymentToRecord(0, 0, 600), 600);
  assert.equal(derivePaymentRecordStatus(600, 600), 'paid');
  assert.equal(computePaymentRemainingBalance(600, 600), 0);
});

check('F-P1-4: status derivation honours discounts and the zero edges', () => {
  assert.equal(derivePaymentRecordStatus(1800, 2400, 600), 'paid');
  assert.equal(computePaymentRemainingBalance(2400, 1800, 600), 0);
  assert.equal(derivePaymentRecordStatus(0, 2400), 'pending');
  assert.equal(derivePaymentRecordStatus(0, 0), 'paid');
  assert.equal(derivePaymentRecordStatus(300, 600), 'partial');
});

// ---------------------------------------------------------------- F-P1-5(a)
check('F-P1-5(a): un-pay after pay takes the lesson share back out of the record', () => {
  // Cycle fully paid (2400), un-pay one 600 lesson.
  const paid = removeLessonPaymentFromRecord(2400, 600);
  assert.equal(paid, 1800);
  assert.equal(derivePaymentRecordStatus(paid, 2400), 'partial');
  assert.equal(computePaymentRemainingBalance(2400, paid), 600);
  // Un-pay the only paid lesson of a cycle.
  assert.equal(removeLessonPaymentFromRecord(600, 600), 0);
  assert.equal(derivePaymentRecordStatus(0, 2400), 'pending');
  assert.equal(computePaymentRemainingBalance(2400, 0), 2400);
  // Never below zero.
  assert.equal(removeLessonPaymentFromRecord(300, 600), 0);
});

check('F-P1-5(a): un-pay reverses the linked income transaction (delete or shrink)', () => {
  // Single-lesson income of 600 is deleted in full.
  assert.deepEqual(planIncomeReversal([{ id: 'tx1', amount: 600 }], 600), [
    { id: 'tx1', action: 'delete' }
  ]);
  // A 2400 cycle income is shrunk by the 600 of the one un-paid lesson.
  assert.deepEqual(planIncomeReversal([{ id: 'txCycle', amount: 2400 }], 600), [
    { id: 'txCycle', action: 'update', amount: 1800 }
  ]);
  // Newest first across several transactions: 900 reversed from 600 + 600.
  assert.deepEqual(
    planIncomeReversal([{ id: 'tx2', amount: 600 }, { id: 'tx1', amount: 600 }], 900),
    [
      { id: 'tx2', action: 'delete' },
      { id: 'tx1', action: 'update', amount: 300 }
    ]
  );
  // Nothing to reverse, nothing happens.
  assert.deepEqual(planIncomeReversal([{ id: 'tx1', amount: 600 }], 0), []);
  assert.deepEqual(planIncomeReversal([{ id: 'tx1', amount: 600 }], -50), []);
  // Reversing more than the linked transactions exist deletes all of them.
  assert.deepEqual(
    planIncomeReversal([{ id: 'tx2', amount: 600 }, { id: 'tx1', amount: 600 }], 1500),
    [
      { id: 'tx2', action: 'delete' },
      { id: 'tx1', action: 'delete' }
    ]
  );
});

check('F-P1-5(a): pay then un-pay returns record + income to the pre-pay state', () => {
  const paid = applyLessonPaymentToRecord(0, 0, 600);
  assert.equal(derivePaymentRecordStatus(paid, 600), 'paid');
  const txs = [{ id: 'tx1', amount: 600 }];
  const afterUnpay = removeLessonPaymentFromRecord(paid, 600);
  assert.equal(afterUnpay, 0);
  assert.equal(derivePaymentRecordStatus(afterUnpay, 600), 'pending');
  assert.deepEqual(planIncomeReversal(txs, 600), [{ id: 'tx1', action: 'delete' }]);
});

// ---------------------------------------------------------------- F-P1-5(b)
check('F-P1-5(b): group overall status is recomputed from the remaining students', () => {
  const bothPaid = {
    s1: { paymentStatus: 'paid' as const },
    s2: { paymentStatus: 'paid' as const }
  };
  assert.equal(deriveGroupLessonPaymentStatus(bothPaid, ['s1', 's2']), 'paid');
  // Un-marking one student of a fully-paid group: partial, never paid.
  const oneLeft = {
    s1: { paymentStatus: 'paid' as const },
    s2: { paymentStatus: 'pending' as const }
  };
  assert.equal(deriveGroupLessonPaymentStatus(oneLeft, ['s1', 's2']), 'partial');
  // Nobody left paid.
  const nonePaid = {
    s1: { paymentStatus: 'pending' as const },
    s2: { paymentStatus: 'pending' as const }
  };
  assert.equal(deriveGroupLessonPaymentStatus(nonePaid, ['s1', 's2']), 'pending');
  // A student with no entry counts as unpaid (report-map shape included).
  const missingEntry = {
    s1: { status: 'paid' as const }
  };
  assert.equal(deriveGroupLessonPaymentStatus(missingEntry, ['s1', 's2']), 'partial');
  assert.equal(deriveGroupLessonPaymentStatus({}, ['s1', 's2']), 'pending');
});

// ---------------------------------------------------------------- F-P1-5(c)
check('F-P1-5(c): cancelling a fully-paid cycle lesson keeps the rest settled', () => {
  // Cycle due 2400, paid 2400; cancel one paid 600 lesson: the record now
  // covers the 3 remaining lessons (due 1800, paid 1800) — still paid.
  const nextPaid = removeLessonPaymentFromRecord(2400, 600);
  const nextDue = 2400 - 600;
  assert.equal(nextPaid, 1800);
  assert.equal(nextDue, 1800);
  assert.equal(computePaymentRemainingBalance(nextDue, nextPaid), 0);
  assert.equal(derivePaymentRecordStatus(nextPaid, nextDue), 'paid');
});

check('F-P1-5(c): cancelling an unpaid lesson of a partial cycle keeps the debt honest', () => {
  // Cycle due 2400, paid 600 (lesson 1); cancel unpaid lesson 2: the record
  // covers 3 lessons (due 1800), 600 still paid, 1200 still due, partial.
  const nextPaid = removeLessonPaymentFromRecord(600, 0);
  const nextDue = 2400 - 600;
  assert.equal(nextPaid, 600);
  assert.equal(nextDue, 1800);
  assert.equal(computePaymentRemainingBalance(nextDue, nextPaid), 1200);
  assert.equal(derivePaymentRecordStatus(nextPaid, nextDue), 'partial');
});

check('F-P1-5(c): cancelling the only paid lesson of a cycle returns it to pending', () => {
  const nextPaid = removeLessonPaymentFromRecord(600, 600);
  const nextDue = 2400 - 600;
  assert.equal(nextPaid, 0);
  assert.equal(nextDue, 1800);
  assert.equal(computePaymentRemainingBalance(nextDue, nextPaid), 1800);
  assert.equal(derivePaymentRecordStatus(nextPaid, nextDue), 'pending');
});

// ---------------------------------------------------------------- wiring pins
check('wiring: updateLessonPaymentStatus accumulates + derives status + reverses income', () => {
  const appCtx = read('src/context/AppContext.tsx');
  const fn = extractFunction(appCtx, 'const updateLessonPaymentStatus = useCallback((');
  assert.ok(fn.includes('applyLessonPaymentToRecord('), 'must accumulate onto the record instead of replacing amountPaid');
  assert.ok(fn.includes('removeLessonPaymentFromRecord('), 'un-pay must subtract the lesson share from the record');
  assert.ok(fn.includes('derivePaymentRecordStatus('), 'record status must be derived from the amounts');
  assert.ok(fn.includes('status: nextStatus'), 'record must be written with the derived status, not the requested one');
  assert.ok(fn.includes('deriveGroupLessonPaymentStatus('), 'group overall status must be recomputed from remaining students');
  assert.ok(fn.includes('reverseRecordIncomeTransactions('), 'un-pay must reverse the linked income transaction');
  assert.ok(!fn.includes("(l.paymentStatus || 'pending')"), 'stale lesson-level paymentStatus must not decide the group overall status');
});

check('wiring: cancelLesson reverses payment records and their income', () => {
  const appCtx = read('src/context/AppContext.tsx');
  const fn = extractFunction(appCtx, 'const cancelLesson = useCallback((');
  assert.ok(fn.includes('cancelPaymentReversals'), 'must plan the payment reversal from the pre-cancel snapshot');
  assert.ok(fn.includes('wrapDeletion(p)'), 'a record left with no lessons must be soft-deleted');
  assert.ok(fn.includes('removeLessonPaymentFromRecord('), 'multi-lesson records must lose the cancelled lesson share');
  assert.ok(fn.includes('reverseRecordIncomeTransactions('), 'cancel must reverse the linked income transactions');
});

check('wiring: Finance single-lesson call site is unchanged (fix lives in AppContext)', () => {
  const finance = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(
    finance.includes("updateLessonPaymentStatus(lesson.id, 'paid', due, targetAccId)"),
    'Finance must still call updateLessonPaymentStatus with the single lesson amountDue'
  );
});

console.log('✅ All Cycle Payment Fixes Unit Tests Passed Successfully!');
