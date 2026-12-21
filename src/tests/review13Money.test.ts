import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDuePaymentCycles,
  expandPaidLessonIdsToCycles,
  freshShareBundleSize,
  hasExplicitCustomStudentPlan,
  isQuickPayableRecord,
  planStartupIncomeReconcile,
  resolveMarkCycleRecordScope,
  shouldRepairPendingRecordBundle,
} from '../utils/paymentUtils';
import { selectUnpaidSingleLessons } from '../utils/moneyUi20261215';
import { resolveReportGroupPayTargets } from '../components/ReportsView';

// Review 2026-12-16 (13th) money stream: problems 1-8.
// Run: npx tsx src/tests/review13Money.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const group: any = {
  id: 'g1', name: 'Gruppe', sessionCount: 4, monthlyPackagePrice: 1600,
  pricePerSession: 400, paymentCycle: 'monthly', startingSessionNumber: 1,
};
const student: any = {
  id: 's1', name: 'Ali', groupId: 'g1', status: 'active',
  paymentPlan: '4_lessons', bundleSize: 4, monthlyFee: 1600, pricePerLesson: 400,
};
const lesson = (n: number, over: any = {}): any => ({
  id: `l${n}`, groupId: 'g1', groupName: 'Gruppe', studentId: 's1',
  date: `2026-11-${String(2 + (n - 1) * 7).padStart(2, '0')}`, time: '10:00',
  status: 'completed', sessionNumber: n, totalSessionsInPackage: 4,
  paymentStatus: 'pending', amountDue: 400, amountPaid: 0,
  studentPayments: {}, report: { studentAttendance: { s1: 'present' } },
  ...over,
});
const lessons4 = [lesson(1), lesson(2), lesson(3), lesson(4)];
const record = (over: any = {}): any => ({
  id: 'p1', studentId: 's1', studentName: 'Ali', groupId: 'g1', groupName: 'Gruppe',
  bundleSize: 4, amountDue: 1600, amountPaid: 0, remainingBalance: 1600,
  dueDate: '2026-11-02', status: 'pending', paymentType: 'package_bundle',
  lessonIds: ['l1', 'l2', 'l3', 'l4'],
  lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)', '16/11/2026 (Session 3/4)', '23/11/2026 (Session 4/4)'],
  createdAt: '2026-11-02T00:00:00.000Z',
  ...over,
});

// ------------------------------------------------------------------ P1
check('P1: one 3200 tx settling two 1600 cycles mints nothing on open', () => {
  const plan = planStartupIncomeReconcile(
    [
      record({ id: 'c1', status: 'paid', amountPaid: 1600, lessonIds: ['l1', 'l2', 'l3', 'l4'] }),
      record({ id: 'c2', status: 'paid', amountPaid: 1600, lessonIds: ['l5', 'l6', 'l7', 'l8'] }),
    ],
    [{ type: 'income', amount: 3200, relatedPaymentId: 'c1', relatedStudentId: 's1', categoryId: 'cat_student_fees' }]
  );
  assert.deepEqual(plan, []);
});

check('P1: overpay-to-advance (2400 tx, 1600 cycle + 800 advance) mints nothing', () => {
  const plan = planStartupIncomeReconcile(
    [
      record({ id: 'c1', status: 'paid', amountPaid: 1600 }),
      record({
        id: 'adv', status: 'paid', amountPaid: 800, amountDue: 800, bundleSize: 2,
        paymentType: 'advance_payment', lessonIds: [], lessonDates: [],
      }),
    ],
    [{ type: 'income', amount: 2400, relatedPaymentId: 'c1', relatedStudentId: 's1', categoryId: 'cat_student_fees' }]
  );
  assert.deepEqual(plan, []);
});

check('P1: closed duplicate (same lessons, no cash) mints nothing', () => {
  const plan = planStartupIncomeReconcile(
    [
      record({ id: 'main', status: 'paid', amountPaid: 1600 }),
      record({ id: 'dup', status: 'paid', amountPaid: 1600 }),
      record({ id: 'subdup', status: 'paid', amountPaid: 800, bundleSize: 2, lessonIds: ['l3', 'l4'] }),
    ],
    [{ type: 'income', amount: 1600, relatedPaymentId: 'main', relatedStudentId: 's1', categoryId: 'cat_student_fees' }]
  );
  assert.deepEqual(plan, []);
});

check('P1: a real shortfall still mints, only the shortfall, never 0', () => {
  // Paid record with no tx at all.
  assert.deepEqual(
    planStartupIncomeReconcile([record({ status: 'paid', amountPaid: 1600 })], [])
      .map((x) => [x.payment.id, x.amount]),
    [['p1', 1600]]
  );
  // Shared tx covers only part of two cycles: mint the rest once.
  assert.deepEqual(
    planStartupIncomeReconcile(
      [
        record({ id: 'c1', status: 'paid', amountPaid: 1600 }),
        record({ id: 'c2', status: 'paid', amountPaid: 1600, lessonIds: ['l5', 'l6', 'l7', 'l8'] }),
      ],
      [{ type: 'income', amount: 2000, relatedPaymentId: 'c1', relatedStudentId: 's1', categoryId: 'cat_student_fees' }]
    ).map((x) => [x.payment.id, x.amount]),
    [['c2', 1200]]
  );
  // 0 collected mints nothing; another student's tx covers nothing here.
  assert.deepEqual(planStartupIncomeReconcile([record({ status: 'paid', amountPaid: 0 })], []), []);
  assert.deepEqual(
    planStartupIncomeReconcile(
      [record({ status: 'paid', amountPaid: 1600 })],
      [{ type: 'income', amount: 1600, relatedPaymentId: 'other', relatedStudentId: 's2', categoryId: 'cat_student_fees' }]
    ).map((x) => x.amount),
    [1600]
  );
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('planStartupIncomeReconcile(payments, financeTransactions)'),
    'startup reconcile uses the planner');
  assert.ok(!app.includes('missingPaidPayments'), 'per-record minting is gone');
});

// ------------------------------------------------------------------ P2
check('P2: existing-only half cycle (bundle 2 / 800) does not exempt lessons 3-4', () => {
  const halfPaid = record({
    id: 'half', status: 'paid', amountDue: 800, amountPaid: 800, bundleSize: 2,
    lessonIds: ['l1', 'l2'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)'],
  });
  const expanded = expandPaidLessonIdsToCycles({
    student, group, lessons: lessons4, payments: [halfPaid], paidLessonIds: new Set(['l1', 'l2']),
  });
  assert.ok(!expanded.has('l3') && !expanded.has('l4'), 'lessons 3-4 stay billable');

  const wholePaid = record({
    id: 'whole', status: 'paid', amountDue: 1600, amountPaid: 1600, bundleSize: 4,
    lessonIds: ['l1', 'l2'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)'],
  });
  const expandedWhole = expandPaidLessonIdsToCycles({
    student, group, lessons: lessons4, payments: [wholePaid], paidLessonIds: new Set(['l1', 'l2']),
  });
  assert.ok(expandedWhole.has('l3') && expandedWhole.has('l4'), 'whole-cycle payment settles the cycle');
});

check('P2: pending half-cycle invoice scales to the full cycle when lessons 3-4 land', () => {
  const halfPending = record({
    id: 'half', status: 'pending', amountDue: 800, amountPaid: 0, bundleSize: 2,
    lessonIds: ['l1', 'l2'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)'],
  });
  const due = calculateDuePaymentCycles([student], [group], lessons4, [halfPending]);
  const item = due.find((d) => d.studentId === 's1');
  assert.ok(item, 'cycle surfaces as due');
  assert.equal(item!.amountDue, 1600, '800 invoice + 800 for lessons 3-4, not halved');
  assert.equal(item!.existingPaymentRecordId, 'half');
  // Paying that item grows the record to the whole cycle (no fake advance).
  const scope = resolveMarkCycleRecordScope(halfPending, {
    amountDue: item!.amountDue, lessonIds: item!.lessonIds, bundleSize: 4,
  });
  assert.equal(scope.effectiveAmountDue, 1600);
  assert.equal(scope.bundleSize, 4);
});

check("P2: Abdo's whole-vs-existing choice is in the billing UI and reaches the record", () => {
  const fin = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(fin.includes("useState<'existing' | 'whole'>('existing')"), 'choice state, existing-only default');
  assert.ok(fin.includes('الحصص المنتهية فقط'), 'existing-only option labelled');
  assert.ok(fin.includes('الدورة كاملة'), 'whole-cycle option labelled');
  assert.ok(fin.includes('originalAmountDue: amountDue'), 'in-progress item carries the full-cycle price');
  assert.equal(fin.split("prorateScope === 'whole'").length - 1 >= 2, true,
    'both paid and pending-invoice actions pass the chosen bundle size');
  // Scope math for both choices on an existing full-cycle record.
  const full = record({ status: 'pending' });
  const existingOnly = resolveMarkCycleRecordScope(full, {
    amountDue: 800, lessonIds: ['l1', 'l2'], bundleSize: 2,
  });
  assert.deepEqual(
    [existingOnly.effectiveAmountDue, existingOnly.bundleSize, existingOnly.shrink],
    [800, 2, true]
  );
  const half = record({ status: 'pending', amountDue: 800, bundleSize: 2, lessonIds: ['l1', 'l2'] });
  const whole = resolveMarkCycleRecordScope(half, {
    amountDue: 1600, lessonIds: ['l1', 'l2'], bundleSize: 4,
  });
  assert.deepEqual([whole.effectiveAmountDue, whole.bundleSize, whole.shrink], [1600, 4, false]);
});

// ------------------------------------------------------------------ P3
// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
check('P3: account change moves only the account, never re-runs payment math', () => {
  const modal = read('src/components/LessonControlModal.tsx');
  assert.ok(modal.includes('accountChangeOnly: Boolean(existingPaymentRecord)'),
    'modal flags the account change');
  assert.ok(modal.includes("normTok22(p.paymentType) !== 'advance_payment'"),
    'advance/exemption records are not re-billed on account change');
  const app = read('src/context/AppContext.tsx');
  const start = app.indexOf('if (data.accountChangeOnly && matchedExistingRecord)');
  assert.ok(start > 0, 'account-change branch exists');
  const branch = app.slice(start, app.indexOf('const recordScope', start));
  assert.ok(branch.includes('financeAccountId: targetAccountId'), 'record account moves');
  assert.ok(branch.includes('updateFinanceTransaction(tx.id, { accountId: targetAccountId })'),
    'linked income tx account moves');
  for (const write of ['amountPaid:', 'lessonIds:', 'status:', 'addFinanceTransaction']) {
    assert.ok(!branch.includes(write), `account change must not write ${write}`);
  }
  // Subset calls union lesson ids instead of wiping the other lessons.
  assert.ok(app.includes('const unionLessonIds = [...new Set([...(p.lessonIds || []), ...(data.lessonIds || [])])]'),
    'lesson ids union outside a shrink');
});

// ------------------------------------------------------------------ P4
check('P4: paying the fresh-lesson share closes the overlapping record', () => {
  const overlapping = record({ id: 'big', status: 'pending', amountDue: 1600, amountPaid: 0 });
  const otherPaid = record({
    id: 'other', status: 'paid', amountDue: 800, amountPaid: 800, bundleSize: 2,
    lessonIds: ['l1', 'l2'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)'],
  });
  const due = calculateDuePaymentCycles([student], [group], lessons4, [overlapping, otherPaid]);
  const item = due.find((d) => d.existingPaymentRecordId === 'big');
  assert.ok(item, 'fresh share surfaces');
  assert.equal(item!.amountDue, 800);
  assert.deepEqual([...item!.lessonIds].sort(), ['l3', 'l4']);
  assert.equal(freshShareBundleSize(item!), 2, 'Finance passes the fresh bundle size');
  const scope = resolveMarkCycleRecordScope(overlapping, {
    amountDue: item!.amountDue, lessonIds: item!.lessonIds, bundleSize: freshShareBundleSize(item!),
  });
  assert.deepEqual([scope.effectiveAmountDue, scope.bundleSize, scope.shrink], [800, 2, true],
    'record shrinks to the fresh share so 800 paid closes it');
  // After paying: shrunk record paid 800/800 + other 800 — nothing due again.
  const settled = record({
    id: 'big', status: 'paid', amountDue: 800, amountPaid: 800, bundleSize: 2,
    lessonIds: ['l3', 'l4'],
    lessonDates: ['16/11/2026 (Session 3/4)', '23/11/2026 (Session 4/4)'],
  });
  const dueAfter = calculateDuePaymentCycles([student], [group], lessons4, [settled, otherPaid]);
  assert.deepEqual(dueAfter.filter((d) => d.studentId === 's1'), [],
    'no second 800 demanded (1600 total for the cycle, not 2400)');
  // Half-cycle invoice with one lesson already paid elsewhere owes
  // the rest of the cycle: 1600 - 400 covered = 1200.
  const halfInvoice = record({
    id: 'half2', status: 'pending', amountDue: 800, bundleSize: 2, lessonIds: ['l1', 'l2'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)'],
  });
  const onePaid = record({
    id: 'one', status: 'paid', amountDue: 400, amountPaid: 400, bundleSize: 1, lessonIds: ['l1'],
    lessonDates: ['02/11/2026 (Session 1/4)'],
  });
  const dueHalf = calculateDuePaymentCycles([student], [group], lessons4, [halfInvoice, onePaid]);
  assert.equal(dueHalf.find((d) => d.existingPaymentRecordId === 'half2')!.amountDue, 1200);
  // A fresh-share invoice for exactly the remaining lessons is not scaled up.
  const freshInvoice = record({
    id: 'fresh', status: 'pending', amountDue: 800, bundleSize: 2, lessonIds: ['l3', 'l4'],
    lessonDates: ['16/11/2026 (Session 3/4)', '23/11/2026 (Session 4/4)'],
  });
  const dueFresh = calculateDuePaymentCycles([student], [group], lessons4, [freshInvoice, otherPaid]);
  assert.equal(dueFresh.find((d) => d.existingPaymentRecordId === 'fresh')!.amountDue, 800);
  // A normal partial record is NOT shrunk.
  const partial = record({ status: 'partial', amountPaid: 400 });
  const partialScope = resolveMarkCycleRecordScope(partial, {
    amountDue: 1200, lessonIds: ['l1', 'l2', 'l3', 'l4'],
  });
  assert.deepEqual([partialScope.effectiveAmountDue, partialScope.scopeChanged], [1600, false]);
});

// ------------------------------------------------------------------ P5
check('P5: custom student plan is never auto-converted to the group plan', () => {
  assert.equal(hasExplicitCustomStudentPlan(
    { ...student, paymentPlan: 'custom_bundle', bundleSize: 8, customBundlePrice: 2400 },
    '4_lessons', 4), true, 'custom 8/2400');
  assert.equal(hasExplicitCustomStudentPlan(
    { ...student, paymentPlan: 'per_lesson', bundleSize: 1 }, '4_lessons', 4), true,
    'per-lesson inside a bundle group');
  assert.equal(hasExplicitCustomStudentPlan(
    { ...student, paymentPlan: '8_lessons', bundleSize: 8, monthlyFee: 2400 },
    '4_lessons', 4), true, 'explicit 8-lesson plan');
  assert.equal(hasExplicitCustomStudentPlan(
    { ...student, paymentPlan: undefined, bundleSize: undefined }, '4_lessons', 4), false,
    'missing fields still heal');
  assert.equal(hasExplicitCustomStudentPlan(student, '4_lessons', 4), false, 'matching plan');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('!hasExplicitCustomStudentPlan(s, targetPaymentPlan, targetSessionCount)'),
    'auto-heal skips custom-plan students');
});

// ------------------------------------------------------------------ P6
check('P6: auto-repair never inflates a single-lesson / half / custom record', () => {
  const target = { sessionCount: 4, price: 1600, isPerLesson: false };
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 400, bundleSize: 1, lessonIds: ['l1'] }), target), false,
    'single-lesson 400 record keeps bundleSize 1');
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 400, bundleSize: undefined, lessonIds: ['l1'] }), target), false,
    'missing bundle with one lesson / 400 is not full-bundle evidence');
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 800, bundleSize: 2, lessonIds: ['l1', 'l2'] }), target), false,
    'half-cycle invoice keeps bundleSize 2');
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 2400, bundleSize: 8, lessonIds: ['l1', 'l2', 'l3', 'l4'] }), target), false,
    'custom larger bundle is not shrunk');
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 1600, bundleSize: undefined }), target), true,
    'missing bundle with full-cycle evidence still heals');
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 1600, bundleSize: undefined }),
    { ...target, studentHasCustomPlan: true }), false,
    "custom-plan student's record is never reshaped");
  assert.equal(shouldRepairPendingRecordBundle(
    record({ amountDue: 400, bundleSize: 4, lessonIds: ['l1'], lessonDates: ['02/11/2026 (Session 1/4)'] }),
    { sessionCount: 1, price: 400, isPerLesson: true }), true,
    'true one-lesson label repair in a per-lesson group');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('shouldRepairPendingRecordBundle(p, {'), 'auto-heal uses the guard');
});

// ------------------------------------------------------------------ P7
check('P7: cancelled individual lessons are not payable in Finance or Reports', () => {
  const single = (over: any = {}): any => ({
    id: 'x1', studentId: 's1', studentName: 'Ali', date: '2026-11-02', time: '10:00',
    status: 'completed', paymentStatus: 'pending', amountDue: 400, amountPaid: 0,
    studentPayments: {}, ...over,
  });
  const listed = selectUnpaidSingleLessons({
    lessons: [
      single({ id: 'done' }),
      single({ id: 'cancelled1', status: 'cancelled', date: '2026-11-09' }),
    ],
    payments: [], groups: [], students: [student],
  });
  assert.deepEqual(listed.map((l) => l.id), ['done'], 'cancelled single lesson not listed payable');

  const cancelledGroupLesson: any = {
    id: 'cg', groupId: 'g1', date: '2026-11-02', status: 'cancelled', amountDue: 400,
    report: { studentAttendance: {} }, studentPayments: {},
  };
  assert.deepEqual(
    resolveReportGroupPayTargets(cancelledGroupLesson, [{ id: 's1', groupId: 'g1' }], 400),
    [], 'Reports settle bills nobody for a cancelled lesson');

  // A standalone record whose lessons are all cancelled surfaces no due.
  const cancelledLessons = lessons4.map((l) => ({ ...l, status: 'cancelled' }));
  const due = calculateDuePaymentCycles(
    [student], [group], cancelledLessons,
    [record({ status: 'partial', amountPaid: 400 })]
  );
  assert.deepEqual(due.filter((d) => d.studentId === 's1'), [], 'all-cancelled record is not due');

  const reports = read('src/components/ReportsView.tsx');
  assert.ok(reports.includes("if (normTok21(lesson.status) === 'cancelled') {"),
    'Reports handler refuses cancelled lessons before any write');
  // Integrator: the button also hides for exempted and future-dated
  // lessons now; cancelled stays excluded.
  assert.ok(reports.includes("normTok21(l.paymentStatus) !== 'paid' && normTok21(l.paymentStatus) !== 'exempted' && normTok21(l.status) !== 'cancelled'"),
    'Pay button hidden for cancelled lessons');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes("if (status === 'paid' && targetLesson.status === 'cancelled') return;"),
    'updateLessonPaymentStatus root guard (pre-existing) verified');
});

// ------------------------------------------------------------------ P8
check('P8: quick paid skips zero/exempt records instead of getting stuck', () => {
  assert.equal(isQuickPayableRecord(record({ amountDue: 0, amountPaid: 0 })), false, 'zero-due');
  assert.equal(isQuickPayableRecord(record({ status: 'exempted', amountDue: 0 })), false, 'exempted');
  assert.equal(isQuickPayableRecord(record({ paymentType: 'exemption' })), false, 'exemption type');
  assert.equal(isQuickPayableRecord(record({ paymentType: 'advance_payment', status: 'paid' })), false, 'advance');
  assert.equal(isQuickPayableRecord(record({ deleted: true })), false, 'deleted');
  assert.equal(isQuickPayableRecord(record({ status: 'paid', amountPaid: 1600 })), false, 'paid');
  assert.equal(isQuickPayableRecord(record({ amountDue: 1600, discountAmount: 1600 })), false,
    'discount-settled owes nothing');
  assert.equal(isQuickPayableRecord(record({})), true, 'pending 1600 is payable');
  assert.equal(isQuickPayableRecord(record({ status: 'partial', amountPaid: 400 })), true,
    'partial remainder is payable');

  const app = read('src/context/AppContext.tsx');
  const fn = app.slice(app.indexOf('const toggleStudentPaymentStatus'));
  assert.ok(fn.includes('!isRecordPaid(p) && isQuickPayableRecord(p)'),
    'selection skips paid AND non-payable records');
  assert.ok(fn.includes('selectDueCycleForQuickPay('),
    'no payable record falls through to the due cycle');
  assert.ok(fn.includes("triggerToast('الطالب دافع خلاص')"),
    'already-paid toast kept when nothing is due');
});

console.log(`\nreview13Money: ${passed} checks passed`);
