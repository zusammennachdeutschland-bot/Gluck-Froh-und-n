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
  deriveGroupLessonPaymentStatus,
  findAlreadyBilledPaymentRecord
} from '../context/AppContext';
import {
  ESTIMATED_LESSON_DATE_MARKER,
  formatPaymentLessonDateLabel,
  sanitizePaymentLessonDates
} from '../utils/paymentUtils';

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
  // F10 (fourth-pass 2026-12-07): 0 paid / 0 due / 0 discount is NOT paid —
  // it is a fee-not-set record. A discount that settles the due still is.
  assert.equal(derivePaymentRecordStatus(0, 0), 'pending');
  assert.equal(derivePaymentRecordStatus(0, 0, 600), 'paid');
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
  const appCtx = read('src/context/domains/finance.ts');
  const fn = extractFunction(appCtx, 'export function updateLessonPaymentStatusImpl(ctx: AppCtx,');
  assert.ok(fn.includes('applyLessonPaymentToRecord('), 'must accumulate onto the record instead of replacing amountPaid');
  assert.ok(fn.includes('removeLessonPaymentFromRecord('), 'un-pay must subtract the lesson share from the record');
  assert.ok(fn.includes('derivePaymentRecordStatus('), 'record status must be derived from the amounts');
  assert.ok(fn.includes('status: nextStatus'), 'record must be written with the derived status, not the requested one');
  assert.ok(fn.includes('deriveGroupLessonPaymentStatus('), 'group overall status must be recomputed from remaining students');
  assert.ok(fn.includes('reverseRecordIncomeTransactions('), 'un-pay must reverse the linked income transaction');
  assert.ok(!fn.includes("(l.paymentStatus || 'pending')"), 'stale lesson-level paymentStatus must not decide the group overall status');
});

check('wiring: cancelLesson reverses payment records and their income', () => {
  const appCtx = read('src/context/domains/lessons.ts');
  const fn = extractFunction(appCtx, 'export function cancelLessonImpl(ctx: AppCtx,');
  assert.ok(fn.includes('cancelPaymentReversals'), 'must plan the payment reversal from the pre-cancel snapshot');
  assert.ok(fn.includes('wrapDeletion(p)'), 'a record left with no lessons must be soft-deleted');
  assert.ok(fn.includes('removeLessonPaymentFromRecord('), 'multi-lesson records must lose the cancelled lesson share');
  assert.ok(fn.includes('reverseRecordIncomeTransactions('), 'cancel must reverse the linked income transactions');
});

check('#1 fix (review 2026-12-06): a new payment record is never stamped with the first group member', () => {
  const appCtx = read('src/context/domains/finance.ts');
  const fn = extractFunction(appCtx, 'export function updateLessonPaymentStatusImpl(ctx: AppCtx,');
  assert.ok(
    !fn.includes('ctx.students.find(s => s.groupId === targetLesson.groupId)'),
    'group create branch must not fall back to the first roster member'
  );
  assert.ok(
    fn.includes('const resolvedStudentId = effectiveStudentId'),
    'new record must be attributed to the tapped student (effectiveStudentId)'
  );
  assert.ok(
    fn.includes('relatedStudentId: resolvedStudentId'),
    'linked income transaction must carry the same student as the record'
  );
});

check('wiring: Finance single-lesson call site is unchanged (fix lives in AppContext)', () => {
  const finance = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(
    finance.includes("updateLessonPaymentStatus(lesson.id, 'paid', due, targetAccId)"),
    'Finance must still call updateLessonPaymentStatus with the single lesson amountDue'
  );
});

// ---------------------------------------------------------------- Push 17 — one lesson = one payment record
// Abdo's diagnosis: re-saving a report after its payment was already
// recorded as paid created a NEW paid record for the same lesson, because
// the report-save lookup only found OPEN (unpaid) records.
check('P17: findAlreadyBilledPaymentRecord finds a settled PAID record for the lesson', () => {
  const paid = {
    id: 'pay_1', studentId: 'st_1', status: 'paid', amountDue: 400, amountPaid: 400,
    lessonIds: ['lesson_1'], lessonDates: ['2026-11-30']
  } as any;
  const found = findAlreadyBilledPaymentRecord([paid], 'st_1', 'lesson_1');
  assert.equal(found?.id, 'pay_1');
});

check('P17: findAlreadyBilledPaymentRecord ignores an open record that does not contain the lesson', () => {
  const open = {
    id: 'pay_open', studentId: 'st_1', status: 'pending', amountDue: 1600, amountPaid: 0,
    lessonIds: ['lesson_9'], lessonDates: ['2026-11-23']
  } as any;
  assert.equal(findAlreadyBilledPaymentRecord([open], 'st_1', 'lesson_1'), undefined);
});

check('P17: findAlreadyBilledPaymentRecord ignores deleted records and other students', () => {
  const deleted = { id: 'pay_del', studentId: 'st_1', status: 'paid', deleted: true, lessonIds: ['lesson_1'] } as any;
  const other = { id: 'pay_other', studentId: 'st_2', status: 'paid', lessonIds: ['lesson_1'] } as any;
  assert.equal(findAlreadyBilledPaymentRecord([deleted], 'st_1', 'lesson_1'), undefined);
  assert.equal(findAlreadyBilledPaymentRecord([other], 'st_1', 'lesson_1'), undefined);
});

check('P17: findAlreadyBilledPaymentRecord matches the singular lessonId field too', () => {
  const single = { id: 'pay_single', studentId: 'st_1', status: 'paid', lessonId: 'lesson_1' } as any;
  assert.equal(findAlreadyBilledPaymentRecord([single], 'st_1', 'lesson_1')?.id, 'pay_single');
});

check('P17: double-save simulation — re-saving a paid lesson updates in place, still ONE record', () => {
  // First save created the settled cycle record (Session 4/4, 400 paid).
  const payments: any[] = [{
    id: 'pay_cycle', studentId: 'st_1', status: 'paid', amountDue: 400, amountPaid: 400,
    remainingBalance: 0, lessonIds: ['lesson_1'], lessonDates: ['2026-11-30'], paidDate: '2026-11-30'
  }];
  // Second save of the SAME report: the guard finds the billed record
  // (the open-cycle lookup would return -1) and applies the same
  // accumulate math — swapping the lesson's 400 for the same 400.
  const billed = findAlreadyBilledPaymentRecord(payments, 'st_1', 'lesson_1');
  assert.ok(billed, 'the guard must find the already-paid record');
  const reSavedPaid = applyLessonPaymentToRecord(billed.amountPaid, 400, 400);
  assert.equal(reSavedPaid, 400, 're-saving must be a no-op on the amount');
  assert.equal(derivePaymentRecordStatus(reSavedPaid, billed.amountDue), 'paid');
  assert.equal(
    payments.filter(p => (p.lessonIds || []).includes('lesson_1')).length,
    1,
    'exactly one record for the lesson — without the guard the else branch would unshift a second one'
  );
});

check('P17 wiring: saveLessonReport routes an already-billed lesson to the update branch, never to creation', () => {
  const appCtx = read('src/context/domains/lessons.ts');
  assert.ok(appCtx.includes('findAlreadyBilledPaymentRecord(nextPayments, st.id, targetLesson.id)'), 'guard lookup must run before creation');
  assert.ok(appCtx.includes('} else if (alreadyBilledIndex >= 0) {'), 'already-billed lessons must take the update branch');
  assert.ok(appCtx.includes("billedRec.status !== 'exempted'"), 'an exempted record must never be re-billed');
  assert.ok(appCtx.includes("paidDate: billedStatus === 'paid' ? (billedRec.paidDate || today) : billedRec.paidDate"), 're-save must keep the original paid date');
});

check('P17 wiring: markCyclePaymentPaid falls back to an overlapping record instead of creating a twin', () => {
  const appCtx = read('src/context/domains/finance.ts');
  assert.ok(appCtx.includes('recordRealIds(p).some(id => targetIds.has(id))'), 'overlap fallback must exist');
});

check('P17 wiring: MCP record_payment refuses a same-day same-amount already-paid record', () => {
  const exec = read('src/services/teacherCommandExecutors.ts');
  assert.ok(exec.includes('const alreadyRecorded = ctx.payments.find('), 'same-day guard must exist');
  assert.ok(exec.includes("p.status === 'paid'"), 'guard must only match paid records');
  assert.ok(exec.includes('p.paidDate === today'), 'guard must match on the paid date');
  assert.ok(exec.includes('الدفع مسجَّل بالفعل'), 'refusal message must be present');
});

// ---------------------------------------------------------------- Q1 (bug #1)
// Quick "اتدفع" button must never touch a paid record (Abdo 2026-12-04):
// the old fallback `|| payments.find(...)` picked a PAID record when no
// unpaid one existed and the toggle flipped it to unpaid, zeroed amountPaid
// and voided the income. One tap on a paid student cancelled their payment.
check('Q1-1: toggleStudentPaymentStatus has no fallback to ANY record', () => {
  const fn = extractFunction(read('src/context/domains/finance.ts'), 'export function toggleStudentPaymentStatusImpl(ctx: AppCtx,');
  assert.ok(!fn.includes('|| ctx.payments.find(p => p.studentId === studentId)'), 'the any-record fallback must be gone');
  assert.ok(fn.includes('!isRecordPaid(p)'), 'selection must skip paid records (same definition the toggle uses)');
  assert.ok(fn.includes("p.status === 'paid'"), 'paid means status paid');
  assert.ok(fn.includes('p.amountPaid >= p.amountDue && p.amountDue > 0'), 'paid also means amount fully paid');
});

check('Q1-2: tapping a paid student changes nothing and toasts "الطالب دافع خلاص"', () => {
  const fn = extractFunction(read('src/context/domains/finance.ts'), 'export function toggleStudentPaymentStatusImpl(ctx: AppCtx,');
  assert.ok(fn.includes("ctx.triggerToast('الطالب دافع خلاص')"), 'already-paid tap must show the message via the global toast');
  const toastAt = fn.indexOf("ctx.triggerToast('الطالب دافع خلاص')");
  const elseAt = fn.indexOf('} else {', toastAt);
  assert.ok(elseAt > toastAt, 'the toast must sit in its own branch before the create branch');
  const branch = fn.slice(toastAt, elseAt);
  for (const write of ['updateFullPaymentsStorage(', 'setStudents(', 'toggleQuickPaymentStatus(', 'addFinanceTransaction(', 'deleteFinanceTransaction(']) {
    assert.ok(!branch.includes(write), `already-paid branch must not call ${write}`);
  }
});

check('Q1-3: normal case unchanged — unpaid record is still toggled, no-record student still gets a quick booking', () => {
  const appCtx = read('src/context/domains/finance.ts');
  const fn = extractFunction(appCtx, 'export function toggleStudentPaymentStatusImpl(ctx: AppCtx,');
  assert.ok(fn.includes('ctx.toggleQuickPaymentStatus(existingPayment.id)'), 'unpaid record must still go through the toggle');
  assert.ok(fn.includes('Schnell-Buchung (1-Klick Status)'), 'no-record student must still get a quick booking');
  // The callback deps live on the thin wrapper in AppContext (copied verbatim).
  const appCtxRoot = read('src/context/AppContext.tsx');
  const after = appCtxRoot.slice(appCtxRoot.indexOf('const toggleStudentPaymentStatus'));
  assert.ok(after.includes('toggleQuickPaymentStatus,\n    triggerToast,\n    updateFullPaymentsStorage,'), 'triggerToast must be in the callback deps');
});

// R1-21 (2026-12-06): estimated lesson dates are marked as estimated —
// they must never look like real lesson dates in Finance.
{
  // The label helper marks estimated dates and leaves real ones bare.
  assert.equal(
    formatPaymentLessonDateLabel('2026-12-01', 1, 4, true),
    `01/12/2026 (Session 1/4)${ESTIMATED_LESSON_DATE_MARKER}`,
    'R1-21: an estimated label carries the (تقديري) marker'
  );
  assert.equal(
    formatPaymentLessonDateLabel('2026-12-01', 1, 4, false),
    '01/12/2026 (Session 1/4)',
    'R1-21: a real lesson date label has no marker'
  );
  // sanitizePaymentLessonDates only ever ESTIMATES (placeholder entries),
  // so every generated label is marked.
  const sanitized = sanitizePaymentLessonDates(['Session 1/4', 'Session 2/4'], '2026-12-04', 4);
  assert.equal(sanitized.length, 2, 'R1-21: both placeholder entries get a date');
  for (const label of sanitized) {
    assert.ok(label.includes(ESTIMATED_LESSON_DATE_MARKER), `R1-21: sanitized label "${label}" must be marked estimated`);
  }
  // A real date entry passes through untouched — never marked.
  assert.deepEqual(
    sanitizePaymentLessonDates(['01/12/2026 (Session 1/4)'], '2026-12-04', 4),
    ['01/12/2026 (Session 1/4)'],
    'R1-21: a real-date entry is not marked estimated'
  );
  // Wiring pin: the payment updater in the lessons domain (saveLessonReport)
  // marks the label exactly when there is NO matched real lesson for that
  // session (all 4 sites).
  const appCtxSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'context', 'domains', 'lessons.ts'), 'utf8');
  const markedSites = (appCtxSrc.match(/formatPaymentLessonDateLabel\(pastDate, i, bundleSize, !matchedLesson\)/g) || []).length;
  assert.equal(markedSites, 4, 'R1-21: all 4 virtual-date sites mark estimated labels when no lesson matched');
  assert.ok(
    !appCtxSrc.includes('`${formatSingleDate(pastDate)} (Session ${i}/${bundleSize})`'),
    'R1-21: no virtual-date site still builds an unmarked label'
  );
  // Display pin: the Finance chip marks computed estimates too, and the
  // cycle-card date keeps the marker instead of stripping it to bare digits.
  const financeSrc = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'components', 'finance', 'FinanceStudentPayments.tsx'), 'utf8');
  assert.ok(
    financeSrc.includes('(Session ${sessNum}/${totalSess})${ESTIMATED_LESSON_DATE_MARKER}'),
    'R1-21: the Finance date chip marks computed estimates'
  );
  assert.ok(
    financeSrc.includes("const estimatedSuffix = validWithDigits.includes(ESTIMATED_LESSON_DATE_MARKER)"),
    'R1-21: the cycle-card date preserves the estimated marker'
  );
}

console.log('✅ All Cycle Payment Fixes Unit Tests Passed Successfully!');
