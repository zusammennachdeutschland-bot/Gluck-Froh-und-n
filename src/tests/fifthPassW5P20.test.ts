/**
 * Fifth-pass W5: P20 — N38 residual in the second merge function.
 *
 * `pickAuthoritativeLesson` (lessonUtils.ts) still took unconditional
 * Math.max(amountPaid), so a deliberate downward payment correction
 * (1600 -> 1200) on the newer copy was reverted to 1600 whenever the
 * lesson pair was deduped against a stale copy. It now uses N38's
 * newer-wins rule (same as `newerPaymentAmountWins` /
 * `mergeLessonStudentPaymentsPreservingPaid` in lessonPersistenceEngine.ts,
 * duplicated locally because that module imports pickAuthoritativeLesson
 * from here — importing it back would be circular):
 * a strictly newer side wins, but only with a non-zero amount; max() is
 * the tie-break when neither side is strictly newer. Per-student entries
 * use their own paidAt/updatedAt, floored by each lesson's updatedAt.
 *
 * Fixture note: pickAuthoritativeLesson picks the survivor by score
 * (completed 100 + report 50 + amountPaid>0 30 + paid 80) then updatedAt,
 * so the cases below keep both sides at equal scores and let updatedAt
 * (or the per-entry timestamps) decide — except the newer-zero case,
 * where the report compensates the missing amountPaid points.
 */
import assert from 'node:assert/strict';
import { pickAuthoritativeLesson } from '../utils/lessonUtils';

console.log('--- Running Fifth-Pass W5 P20 Tests (pickAuthoritativeLesson newer-wins) ---');

function baseLesson(overrides: Record<string, any>): any {
  return {
    id: 'les_p20',
    groupId: 'g1',
    date: '2026-12-05',
    time: '21:00',
    status: 'completed',
    updatedAt: 1000,
    paymentStatus: 'paid',
    amountPaid: 0,
    report: { paymentStatus: 'paid', amountPaid: 0 },
    ...overrides
  };
}

// Equal-score pair: both completed + report + amountPaid>0 + paid (260 each).
function equalScorePair(newerAmount: number, olderAmount: number): [any, any] {
  const newer = baseLesson({
    updatedAt: 2000,
    amountPaid: newerAmount,
    report: { paymentStatus: 'paid', amountPaid: newerAmount }
  });
  const older = baseLesson({
    updatedAt: 1000,
    amountPaid: olderAmount,
    report: { paymentStatus: 'paid', amountPaid: olderAmount }
  });
  return [newer, older];
}

// ==========================================================================
// P20-A: THE REPORTED CASE — downward correction survives.
// Newer copy corrected 1600 -> 1200; stale copy still holds 1600.
// Old code: Math.max -> 1600 (correction reverted). Fixed: 1200.
// ==========================================================================
{
  const [newer, older] = equalScorePair(1200, 1600);
  const { survivor } = pickAuthoritativeLesson(newer, older);
  assert.equal(survivor.amountPaid, 1200, 'P20-A: newer 1200 must survive, not revert to stale 1600');
  assert.equal(survivor.report.amountPaid, 1200, 'P20-A: report amountPaid mirrors the surviving 1200');
  assert.equal(survivor.paymentStatus, 'paid', 'P20-A: paid status preserved');
  console.log('[PASS] P20-A: downward correction 1600 -> 1200 survives dedup');
}

// ==========================================================================
// P20-B: newer higher amount still wins (the rule is newer-wins, not min).
// ==========================================================================
{
  const [newer, older] = equalScorePair(1600, 1200);
  const { survivor } = pickAuthoritativeLesson(newer, older);
  assert.equal(survivor.amountPaid, 1600, 'P20-B: newer 1600 wins over older 1200');
  assert.equal(survivor.report.amountPaid, 1600, 'P20-B: report mirrors 1600');
  console.log('[PASS] P20-B: newer higher amount wins');
}

// ==========================================================================
// P20-C: tie on updatedAt -> max() tie-break (the old rule, preserved).
// ==========================================================================
{
  const l1 = baseLesson({
    updatedAt: 1000,
    amountPaid: 1200,
    report: { paymentStatus: 'paid', amountPaid: 1200 }
  });
  const l2 = baseLesson({
    updatedAt: 1000,
    amountPaid: 1600,
    report: { paymentStatus: 'paid', amountPaid: 1600 }
  });
  const { survivor } = pickAuthoritativeLesson(l1, l2);
  assert.equal(survivor.amountPaid, 1600, 'P20-C: equal timestamps fall back to max()');
  console.log('[PASS] P20-C: equal timestamps -> max() tie-break');
}

// ==========================================================================
// P20-D: newer copy with amount 0 must NOT zero a recorded payment.
// Newer side (report, no amount) vs older side (1600, no report):
// scores 230 vs 210, so the newer side is the survivor; merged amount
// must be the recorded 1600, and the report mirror write must fire.
// ==========================================================================
{
  const newerZero = baseLesson({
    updatedAt: 2000,
    amountPaid: 0,
    report: { paymentStatus: 'paid' }
  });
  const olderPaid = baseLesson({
    updatedAt: 1000,
    amountPaid: 1600,
    paymentStatus: 'paid',
    report: undefined
  });
  delete olderPaid.report;
  const { survivor } = pickAuthoritativeLesson(newerZero, olderPaid);
  assert.equal(survivor.amountPaid, 1600, 'P20-D: newer 0 must not zero the recorded 1600');
  assert.equal(survivor.report.amountPaid, 1600, 'P20-D: report mirror carries the surviving 1600');
  assert.equal(survivor.paymentStatus, 'paid', 'P20-D: paid status preserved');
  console.log('[PASS] P20-D: newer zero amount does not zero a recorded payment');
}

// ==========================================================================
// P20-E: per-student — newer entry's lower amount wins (not max).
// ==========================================================================
{
  const newer = baseLesson({
    updatedAt: 2000,
    amountPaid: 1200,
    report: { paymentStatus: 'paid', amountPaid: 1200 },
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1200, paidAt: 2000 } }
  });
  const older = baseLesson({
    updatedAt: 1000,
    amountPaid: 1600,
    report: { paymentStatus: 'paid', amountPaid: 1600 },
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1600, paidAt: 1000 } }
  });
  const { survivor } = pickAuthoritativeLesson(newer, older);
  assert.equal(
    survivor.studentPayments.s1.amountPaid,
    1200,
    'P20-E: per-student newer 1200 must survive, not revert to stale 1600'
  );
  assert.equal(survivor.studentPayments.s1.paymentStatus, 'paid', 'P20-E: per-student paid preserved');
  assert.equal(survivor.amountPaid, 1200, 'P20-E: top-level amount also 1200');
  console.log('[PASS] P20-E: per-student downward correction survives');
}

// ==========================================================================
// P20-F: per-student entries without their own timestamps are floored by
// their lesson's updatedAt — the newer lesson's entry wins.
// ==========================================================================
{
  const newer = baseLesson({
    updatedAt: 2000,
    amountPaid: 1200,
    report: { paymentStatus: 'paid', amountPaid: 1200 },
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1200 } }
  });
  const older = baseLesson({
    updatedAt: 1000,
    amountPaid: 1600,
    report: { paymentStatus: 'paid', amountPaid: 1600 },
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1600 } }
  });
  const { survivor } = pickAuthoritativeLesson(newer, older);
  assert.equal(
    survivor.studentPayments.s1.amountPaid,
    1200,
    'P20-F: timestamp-less entries fall back to lesson updatedAt (newer wins)'
  );
  console.log('[PASS] P20-F: timestamp-less per-student entries use lesson updatedAt');
}

// ==========================================================================
// P20-G: per-entry timestamps beat lesson timestamps — the duplicate's
// entry is strictly newer via paidAt even though its lesson is older,
// so the duplicate's amount wins per-student while the top-level amount
// (decided by lesson timestamps) stays with the survivor.
// ==========================================================================
{
  const newerLesson = baseLesson({
    updatedAt: 2000,
    amountPaid: 1200,
    report: { paymentStatus: 'paid', amountPaid: 1200 },
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1200, paidAt: 500 } }
  });
  const olderLesson = baseLesson({
    updatedAt: 1000,
    amountPaid: 1600,
    report: { paymentStatus: 'paid', amountPaid: 1600 },
    studentPayments: { s1: { paymentStatus: 'paid', amountPaid: 1600, paidAt: 3000 } }
  });
  const { survivor } = pickAuthoritativeLesson(newerLesson, olderLesson);
  assert.equal(
    survivor.studentPayments.s1.amountPaid,
    1600,
    'P20-G: entry paidAt 3000 beats entry paidAt 500 (floored by lesson ts)'
  );
  assert.equal(
    survivor.amountPaid,
    1200,
    'P20-G: top-level amount still follows lesson timestamps (newer lesson wins)'
  );
  console.log('[PASS] P20-G: per-entry paidAt beats lesson updatedAt for the entry');
}

console.log('--- ALL FIFTH-PASS W5 P20 TESTS PASSED ---');
