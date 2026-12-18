import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allocateAdvancePaymentFifo,
  applyAdvanceCreditCoverage,
  calculateDuePaymentCycles,
  expandPaidLessonIdsToCycles,
  getDuePaymentReminders,
  getStudentAdvanceLessonCredits,
  resolveCycleBundleSize,
} from '../utils/paymentUtils';
import {
  checkOverlap,
  deduplicatePaymentsList,
  normalizeTime,
  resolveLessonCycleNumber,
} from '../utils/lessonUtils';
import { calculateStudentDueBannerTotals } from '../services/financeService';

// Tenth review (2026-12-14) stream A: money/lessons P1 + P2 findings.
// Run: npx tsx src/tests/tenthMoney20261214.test.ts

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
};

const group: any = {
  id: 'g1', name: 'Gruppe', grade: 'Grade 10', type: 'online',
  sessionCount: 4, startingSessionNumber: 1,
  paymentCycle: 'monthly', paymentModel: 'package',
  monthlyPackagePrice: 1600, scheduleDays: ['Monday'], scheduleTime: '17:00',
};
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1', status: 'active', bundleSize: 4 };
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Gruppe',
  title: 'Gruppe Lektion', type: 'online', status: 'completed',
  sessionNumber, totalSessionsInPackage: 4, paymentStatus: 'pending',
  ...over,
});
const fourLessons = () => [
  lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
  lesson('l3', '2026-11-16', 3), lesson('l4', '2026-11-23', 4),
];

// ---------------------------------------------------------------- P1-1
check('P1-1: single-lesson payment is not healed to the student bundle', () => {
  assert.equal(
    resolveCycleBundleSize({ lessonDates: ['2026-11-02'], lessonIds: ['l1'] }, student.bundleSize),
    1, 'one covered lesson = bundleSize 1, whatever the student bundle is'
  );
  assert.equal(
    resolveCycleBundleSize({ lessonDates: ['02/11/2026 (Session 3/4)'], lessonIds: ['l3'] }, 4),
    4, 'session-label denominator still wins (prorated cycle)'
  );
  assert.equal(resolveCycleBundleSize({}, 4), 4, 'fallback only with no covered lesson');
});

check('P1-1: partial exemption settles only its own lessons; paid bundle still expands', () => {
  const lessons = fourLessons();
  const exemption: any = {
    id: 'ex1', studentId: 'st_1', groupId: 'g1', status: 'exempted',
    paymentType: 'exemption', bundleSize: 4, amountDue: 0, amountPaid: 0,
    lessonIds: ['l1', 'l2'],
  };
  const settled = expandPaidLessonIdsToCycles({
    student, group, lessons, payments: [exemption], paidLessonIds: new Set(['l1', 'l2']),
  });
  assert.deepEqual([...settled].sort(), ['l1', 'l2'], 'l3/l4 stay billable');

  const paidBundle: any = {
    id: 'pay1', studentId: 'st_1', groupId: 'g1', status: 'paid',
    paymentType: 'package_bundle', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    lessonIds: ['l1'],
  };
  const expanded = expandPaidLessonIdsToCycles({
    student, group, lessons, payments: [paidBundle], paidLessonIds: new Set(['l1']),
  });
  assert.deepEqual([...expanded].sort(), ['l1', 'l2', 'l3', 'l4']);
});

// ---------------------------------------------------------------- P1-2
check('P1-2: dedupe never merges advance/exemption with ordinary billing', () => {
  const advance: any = {
    id: 'adv1', studentId: 'st_1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', bundleSize: 4, amountDue: 1600, amountPaid: 1600,
    lessonIds: ['l1'],
  };
  const paidLesson: any = {
    id: 'pay_l1', studentId: 'st_1', groupId: 'g1', status: 'paid',
    paymentType: 'lesson_fee', bundleSize: 1, amountDue: 400, amountPaid: 400,
    lessonIds: ['l1'],
  };
  const pending: any = {
    id: 'pend1', studentId: 'st_1', groupId: 'g1', status: 'pending',
    bundleSize: 1, amountDue: 400, amountPaid: 0, lessonIds: ['l1'],
  };
  const { deduplicated } = deduplicatePaymentsList([advance, paidLesson]);
  assert.deepEqual(deduplicated.map(p => p.id).sort(), ['adv1', 'pay_l1'],
    'advance credit and the lesson billing both survive');
  const withPending = deduplicatePaymentsList([advance, pending]);
  assert.ok(withPending.deduplicated.some(p => p.id === 'pend1'),
    'advance coverage does not delete a pending billing in dedupe');
});

check('P1-2: dedupe keeps tombstones and deletion wins over a live copy', () => {
  const live: any = { id: 'p1', studentId: 'st_1', status: 'pending', amountDue: 400, amountPaid: 0, lessonIds: ['l1'] };
  const tomb: any = { ...live, deleted: true };
  const { deduplicated } = deduplicatePaymentsList([live, tomb]);
  assert.equal(deduplicated.length, 1);
  assert.equal(deduplicated[0].deleted, true, 'tombstone survives for sync');
});

// ---------------------------------------------------------------- P1-4
check('P1-4: banner does not double-count duplicate pending records', () => {
  const dup = (id: string): any => ({
    id, studentId: 'st_1', groupId: 'g1', status: 'pending',
    amountDue: 1600, amountPaid: 0, lessonIds: ['l1', 'l2', 'l3', 'l4'],
  });
  const totals = calculateStudentDueBannerTotals([], [dup('a'), dup('b')]);
  assert.equal(totals.totalAmountDueFromStudents, 1600, 'same lessons counted once');
  assert.equal(totals.totalStudentsNeedingPayment, 1);

  const paid: any = {
    id: 'paid1', studentId: 'st_1', status: 'paid', amountDue: 1600, amountPaid: 1600,
    lessonIds: ['l1', 'l2', 'l3', 'l4'],
  };
  const covered = calculateStudentDueBannerTotals([], [paid, dup('c')]);
  assert.equal(covered.totalAmountDueFromStudents, 0, 'pending covered by a paid record is not due');

  const futureCredit: any = {
    id: 'rem1', studentId: 'st_1', status: 'pending', amountDue: 1600, amountPaid: 200, lessonIds: [],
  };
  assert.equal(calculateStudentDueBannerTotals([], [futureCredit]).totalAmountDueFromStudents, 0,
    'advance-remainder future-cycle credit is not a banner debt');
});

// ---------------------------------------------------------------- P1-5
check('P1-5: advance/private/old-group payment does not kill first-cycle prorating', () => {
  const grp = { ...group, startingSessionNumber: 3 };
  const lessons = [lesson('l3', '2026-12-07', 3), lesson('l4', '2026-12-14', 4)];
  const others: any[] = [
    { id: 'adv', studentId: 'st_1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment', bundleSize: 2, amountDue: 800, amountPaid: 800, paidDate: '2026-12-20', lessonIds: [] },
    { id: 'priv', studentId: 'st_1', groupId: '', status: 'paid', paymentType: 'lesson_fee', bundleSize: 1, amountDue: 400, amountPaid: 400, lessonIds: ['x1'] },
    { id: 'old', studentId: 'st_1', groupId: 'g_old', status: 'paid', paymentType: 'package_bundle', bundleSize: 4, amountDue: 1600, amountPaid: 1600, lessonIds: ['x2'] },
  ];
  for (const p of others) {
    const cycles = calculateDuePaymentCycles([student], [grp], lessons, [p]);
    assert.equal(cycles.length, 1, p.id);
    assert.equal(cycles[0].amountDue, 800, `${p.id}: half package for sessions 3/4+4/4`);
  }
});

// ------------------------------------------------------- P2 advance pool
check('P2: advance credit is per-record — date and group scoped, never pooled', () => {
  const advEarly: any = {
    id: 'adv_a', studentId: 'st_1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    bundleSize: 1, amountDue: 400, amountPaid: 400, paidDate: '2026-11-01', createdAt: '2026-11-01', lessonIds: [],
  };
  const advLate: any = {
    id: 'adv_b', studentId: 'st_1', groupId: 'g1', status: 'paid', paymentType: 'advance_payment',
    bundleSize: 3, amountDue: 1200, amountPaid: 1200, paidDate: '2026-12-10', createdAt: '2026-12-10', lessonIds: [],
  };
  const nov = [lesson('n1', '2026-11-02', 1), lesson('n2', '2026-11-09', 2), lesson('n3', '2026-11-16', 3)];
  const billable = applyAdvanceCreditCoverage('st_1', [advEarly, advLate], nov, nov);
  assert.deepEqual(billable.map(l => l.id), ['n2', 'n3'],
    'the December advance cannot waive November lessons');
  const credits = getStudentAdvanceLessonCredits('st_1', [advEarly, advLate], nov);
  assert.equal(credits.usedLessons, 1);

  const advOtherGroup: any = { ...advEarly, id: 'adv_c', groupId: 'g_other', bundleSize: 4, amountDue: 1600, amountPaid: 1600 };
  const cycles = calculateDuePaymentCycles([student], [group], fourLessons(), [advOtherGroup]);
  assert.equal(cycles.length, 1, 'old-group advance does not waive current-group cycle');
  assert.equal(cycles[0].amountDue, 1600);
});

// ---------------------------------------------------- P2 advance remainder
check('P2: advance remainder cash offsets the next cycle instead of stranding', () => {
  const res = allocateAdvancePaymentFifo(
    {
      studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe',
      numberOfLessons: 4, amount: 1000, todayStr: '2026-11-01', paymentId: 'adv_rem',
    },
    [], [student], [group], []
  );
  assert.equal(res.excessAdvanceLessons, 2);
  const advance = res.updatedPayments.find(p => p.paymentType === 'advance_payment');
  const remainder = res.updatedPayments.find(p => p.id === 'adv_rem_rem');
  assert.ok(advance && remainder, 'credit record + remainder record');
  assert.equal(advance!.amountPaid, 800);
  assert.equal(remainder!.amountPaid, 200);
  assert.equal(remainder!.status, 'pending');
  assert.equal(
    res.updatedPayments.reduce((sum, p) => sum + (p.amountPaid || 0), 0), 1000,
    'records account for the cash exactly once'
  );

  // FIX165-C settled-slot model: advance-covered l1-l2 keep their
  // cycle slots, so cycle 1 (l1-l4) completes at l4: gross for the
  // unsettled half 800 − 200 remainder = 600 due now; l5-l6 are an
  // incomplete next cycle (not pulled into this demand).
  const lessons = [
    ...fourLessons(),
    lesson('l5', '2026-11-30', 1), lesson('l6', '2026-12-07', 2),
  ];
  const cycles = calculateDuePaymentCycles([student], [group], lessons, res.updatedPayments);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 600);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
  assert.equal(cycles[0].existingPaymentRecordId, 'adv_rem_rem');
});

// ------------------------------------------------------- P2 zero / archived
check('P2: zero-price linked record surfaces once pricing is set', () => {
  const zeroRec: any = {
    id: 'zero1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe',
    status: 'pending', bundleSize: 4, amountDue: 0, amountPaid: 0,
    lessonIds: ['l1', 'l2', 'l3', 'l4'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)', '16/11/2026 (Session 3/4)', '23/11/2026 (Session 4/4)'],
  };
  const cycles = calculateDuePaymentCycles([student], [group], fourLessons(), [zeroRec]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 1600);
});

check('P2: archived student standalone record is not due, no reminder', () => {
  const archived: any = { ...student, status: 'archived' };
  const rec: any = {
    id: 'due1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe',
    status: 'due', bundleSize: 4, amountDue: 1600, amountPaid: 0, lessonIds: ['l1'],
    lessonDates: ['02/11/2026 (Session 4/4)'],
  };
  assert.equal(calculateDuePaymentCycles([archived], [group], [], [rec]).length, 0);
  assert.equal(getDuePaymentReminders([archived], [group], [], [rec]).length, 0);
  assert.equal(calculateDuePaymentCycles([student], [group], [], [rec]).length, 1,
    'same record is due while the student is active');
});

// ------------------------------------------------- P2 numbering / time
check('P2: anchored numbering — adjacent cycles get different cycleIndex', () => {
  const lessons = [
    lesson('a1', '2026-11-02', 1), lesson('a2', '2026-11-09', 2),
    lesson('a3', '2026-11-16', 3), lesson('a4', '2026-11-23', 4),
    lesson('a5', '2026-11-30', 1), lesson('a6', '2026-12-07', 1),
    lesson('a7', '2026-12-14', 2), lesson('a8', '2026-12-21', 3),
  ];
  const anchored: any = {
    ...group, cycleAnchorLessonId: 'a6', cycleAnchorDate: '2026-12-07',
    cycleAnchorTime: '17:00', cycleAnchorSessionNumber: 1,
  };
  const r5 = resolveLessonCycleNumber(lessons[4], lessons, { group: anchored, student });
  const r6 = resolveLessonCycleNumber(lessons[5], lessons, { group: anchored, student });
  assert.equal(r5.sessionNumber, 4);
  assert.equal(r6.sessionNumber, 1);
  assert.notEqual(r5.cycleIndex, r6.cycleIndex, 'cycle boundary must change cycleIndex');

  // Cancelled lesson frees its number; the next lesson takes it.
  const withCancelled = lessons.map(l => l.id === 'a2' ? { ...l, status: 'cancelled' } : l);
  const r3 = resolveLessonCycleNumber(withCancelled[2], withCancelled, { group, student });
  assert.equal(r3.sessionNumber, 2);
});

check('P2: 12h and Arabic-digit times parse for ordering/overlap', () => {
  assert.equal(normalizeTime('3:00 PM'), '15:00');
  assert.equal(normalizeTime('٣:٠٠ م'), '15:00');
  assert.equal(normalizeTime('12:30 ص'), '00:30');
  assert.equal(normalizeTime('3:00 مساءً'), '15:00');
  const l1: any = { id: 'x1', date: '2026-11-02', time: '3:00 PM', groupId: 'ga', status: 'scheduled', durationMinutes: 60 };
  const l2: any = { id: 'x2', date: '2026-11-02', time: '15:30', groupId: 'gb', status: 'scheduled', durationMinutes: 60 };
  assert.equal(checkOverlap(l1, l2), true, '15:00–16:00 overlaps 15:30');
});

// ------------------------------------------------------- AppContext wiring
check('AppContext wiring: advance guards, bounded unbilled, pre-join stamp', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('advanceOnly: true'), 'cancel unlinks advance credit only');
  assert.ok(ctx.includes("billedRec.paymentType !== 'advance_payment'"), 'report re-save never rewrites advance');
  assert.ok(ctx.includes('sortedUnbilled'), 'report save bounds unbilled to the target cycle');
  assert.ok(ctx.includes('never stamp them offline-paid'), 'pre-join offline stamp guard');
  assert.ok(ctx.includes('bundleSize: resolveCycleBundleSize({ lessonIds: data.lessonIds || [] })'),
    'exemption bundleSize is the covered count');
});

console.log(`\ntenthMoney20261214: ${passed} checks passed`);
