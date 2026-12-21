import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAbsentSafeStudentPayment } from '../components/LessonControlModal';

// Absent-payment-guard regression tests — F-P1-1 / F-P1-2
// (REVIEW-2026-12-01-ar.md). Invariant: an ABSENT student must NEVER be
// recorded or funded as paid, regardless of click order, lesson type
// (online/offline) or billing shape (per-lesson/cycle). The pure decision
// lives in resolveAbsentSafeStudentPayment (LessonControlModal.tsx); the
// source-level pins below lock the wiring around it (pre-fill, save paths,
// payment toggle) so a later edit cannot silently reintroduce the bug.
// Run with:
//   npx tsx src/tests/absentPaymentGuard.test.ts

console.log('--- Running Absent Payment Guard Unit Tests (F-P1-1 / F-P1-2) ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// ---------------------------------------------------------- pure decision
// F-P1-1: offline pre-fill writes { status: 'paid', amount: 0 } for every
// student at modal open — for an absent student that entry must resolve to
// pending/0, never paid.
check('F-P1-1: absent + prefilled paid (offline) => pending/0', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('absent', { status: 'paid', amount: 0 }, true, 200),
    { status: 'pending', amount: 0 }
  );
});

// F-P1-2, paid-then-absent: the teacher taps paid, then marks the student
// absent — the explicit 'paid' entry must lose to attendance.
check('F-P1-2: absent + explicit paid entry (offline) => pending/0', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('absent', { status: 'paid', amount: 200 }, true, 200),
    { status: 'pending', amount: 0 }
  );
});

// F-P1-2, absent-then-paid (either order): attendance wins, and the same
// holds for online lessons — absent is never paid there either.
check('F-P1-2: absent + explicit paid entry (online) => pending/0', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('absent', { status: 'paid', amount: 150 }, false, 150),
    { status: 'pending', amount: 0 }
  );
});

// Absent with no entry at all: no offline auto-paid default applies.
check('absent + no entry (offline) => pending/0, no auto-paid default', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('absent', undefined, true, 200),
    { status: 'pending', amount: 0 }
  );
});

check('absent + no entry (online) => pending/0', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('absent', undefined, false, 150),
    { status: 'pending', amount: 0 }
  );
});

// Present students keep the existing rule exactly (unchanged behaviour).
check('present offline + no entry => paid with the fee (unchanged)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', undefined, true, 200),
    { status: 'paid', amount: 200 }
  );
});

check('present offline + prefilled paid amount 0 => paid with the fee', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'paid', amount: 0 }, true, 200),
    { status: 'paid', amount: 200 }
  );
});

check('present offline + explicit pending => pending/0 (unpaid mark wins)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'pending', amount: 0 }, true, 200),
    { status: 'pending', amount: 0 }
  );
});

check('present online + no entry => pending/0 (unchanged)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', undefined, false, 150),
    { status: 'pending', amount: 0 }
  );
});

check('present online + explicit paid => paid with its amount (unchanged)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'paid', amount: 150 }, false, 150),
    { status: 'paid', amount: 150 }
  );
});

// Only 'absent' blocks payment: a late student did attend.
check("late offline + no entry => paid with the fee (only 'absent' blocks)", () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('late', undefined, true, 200),
    { status: 'paid', amount: 200 }
  );
});

// Attendance not recorded yet: fail open to the existing default — absence
// must be explicit to block payment.
check('unrecorded attendance offline + no entry => paid (unchanged default)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment(undefined, undefined, true, 200),
    { status: 'paid', amount: 200 }
  );
});

// P2-3 (re-review 2026-12-01): the offline default is fee-gated — fee 0
// ("no price") never defaults to paid.
check('P2-3: present offline + no entry + fee 0 => pending/0 (no price, no default paid)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', undefined, true, 0),
    { status: 'pending', amount: 0 }
  );
});

// P2-6 (review round 3; Abdo 2026-12-02 "حوّل القديم لـ pending"): the
// old "explicit entry still wins" rule no longer applies to a paid entry
// with no money and no fee behind it — that is "no price", not a
// payment, so it returns to pending. A truly free (exempted) lesson is
// the only exception.
check('P2-6: present offline + prefilled paid amount 0 + fee 0 => pending/0 (no price, not a payment)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'paid', amount: 0 }, true, 0),
    { status: 'pending', amount: 0 }
  );
});

check('P2-6: present offline + prefilled paid amount 0 + fee 0 + exempted => paid/0 (truly free lesson)', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'paid', amount: 0 }, true, 0, true),
    { status: 'paid', amount: 0 }
  );
});

check('P2-3: present offline + explicit pending + fee 0 => pending/0', () => {
  assert.deepEqual(
    resolveAbsentSafeStudentPayment('present', { status: 'pending', amount: 0 }, true, 0),
    { status: 'pending', amount: 0 }
  );
});

// ------------------------------------------------------------- wiring pins
const modal = readFileSync(join(root, 'src/components/LessonControlModal.tsx'), 'utf8');

check('save (group): final map goes through resolveAbsentSafeStudentPayment', () => {
  assert.ok(
    modal.includes('finalMap[st.id] = resolveAbsentSafeStudentPayment('),
    'group-map save path must call the absent-safe helper'
  );
});

check('save (group): header status/total derive from the final map, not the raw map', () => {
  assert.ok(
    // N9-L5: the derivation moved into multiStudentPaymentStatus, still
    // reading every entry from finalStudentPaymentsMap (exempted counts
    // as settled now).
    modal.includes('finalStudentPaymentsMap?.[st.id]?.status') &&
    modal.includes('multiStudentPaymentStatus'),
    'paymentStatus must be derived from finalStudentPaymentsMap'
  );
  assert.ok(
    modal.includes('Object.values(finalStudentPaymentsMap || {})'),
    'amountPaid must be derived from finalStudentPaymentsMap'
  );
});

check('save (single): absent forces singleEffectivePaid false before any entry', () => {
  assert.ok(
    modal.includes('const singleEffectivePaid = isSingleStudentAbsent'),
    'single save path must check isSingleStudentAbsent first'
  );
});

check('save (single): raw map is sanitised for the absent single student', () => {
  assert.ok(
    modal.includes('if (isSingleStudentAbsent)'),
    'single-student studentPayments branch must force the absent entry to pending/0'
  );
});

check('pre-fill: students known absent at open are never pre-filled paid', () => {
  assert.ok(
    modal.includes('knownAbsentAtOpen'),
    'buildInitialStudentPayments must consult saved attendance before pre-filling paid'
  );
});

check('P2-3: pre-fill leaves fee-less offline students pending', () => {
  assert.ok(
    modal.includes('knownAbsentAtOpen(st.id) || fee <= 0'),
    'buildInitialStudentPayments must not pre-fill paid for a fee-less student'
  );
});

check('P2-3: payment toggle refuses a 0 fee', () => {
  assert.ok(
    modal.includes('if (markPaid && fee <= 0)'),
    'handleTogglePaymentPaid (stId branch) must refuse a 0 fee'
  );
  assert.ok(
    modal.includes('if (!isGroup && singleEffectiveMarkPaid && singleAmount <= 0)'),
    'single toggle must refuse a 0 amount'
  );
});

check('toggle (per-student): paid tap on an absent student records pending', () => {
  assert.ok(
    modal.includes("const effectiveMarkPaid = markPaid && normTok22(studentAttendance[stId]) !== 'absent';"),
    'handleTogglePaymentPaid (stId branch) must refuse to fund an absent student'
  );
});

check('toggle (group/single): mark-all-paid skips absent students', () => {
  assert.ok(
    modal.includes("const stMarkPaid = markPaid && normTok22(studentAttendance[st.id]) !== 'absent' && fee > 0;"),
    'group mark-all-paid must skip absent students (P2-3: and fee-less ones)'
  );
  assert.ok(
    modal.includes('const singleEffectiveMarkPaid = markPaid && !singleTargetAbsent;'),
    'single-student toggle must refuse to fund an absent student'
  );
});

check('old scoped guard is gone: no absentBlocksAutoPaid carve-out', () => {
  assert.ok(
    !modal.includes('absentBlocksAutoPaid'),
    'the old per-lesson-only guard must be replaced by the unconditional absent-wins rule'
  );
  assert.ok(
    !modal.includes("p?.status || (selectedLesson.type === 'offline'"),
    'the group map must not fall back to the raw entry / offline default without the absent check'
  );
});

check('offline-Grain gating preserved: Grain panel renders for online lessons only', () => {
  // R1-7 (2026-12-06): the panel gate is now isEffectivelyOnline (which
  // itself requires type === 'online') — a mistyped 'online' lesson of
  // an offline group hides the panel too. Same intent, tighter gate.
  assert.ok(
    modal.includes('{isEffectivelyOnline && ('),
    'Grain panel must stay gated to online lessons (separate batch fix, untouched here)'
  );
  // N22 (third pass): the rule moved into the shared helper in
  // lessonUtils.ts — the modal calls it, the helper keeps the rule.
  assert.ok(
    modal.includes('isEffectivelyOnlineLesson(selectedLesson, targetGroup)') &&
      readFileSync(join(root, 'src/utils/lessonUtils.ts'), 'utf8').includes("normToken(lesson.type) === 'online' && !(isUntargetedGroupLesson && normToken(targetGroup?.type) === 'offline')"),
    'isEffectivelyOnline still requires an online lesson type'
  );
});

console.log('All absent payment guard tests passed.');
