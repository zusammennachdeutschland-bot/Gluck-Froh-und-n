import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allocateAdvancePaymentFifo,
  calculateDuePaymentCycles,
  getDuePaymentReminders,
  getStudentAdvanceLessonCredits,
  recalculatePendingPaymentsForGroupPriceChange,
} from '../utils/paymentUtils';
import { getAdvanceBadgeInfo, getDuePaymentRemindersUi, summarizeDueCyclesForBanner } from '../utils/moneyUi20261215';
import { calculateStudentDueBannerTotals } from '../services/financeService';
import {
  deduplicatePaymentsList,
  getGroupCycleInfo,
  isLessonEffectivelyPaidForStudent,
  resequenceScheduledLessonsAfterChange,
} from '../utils/lessonUtils';
import { splitAmountAcrossCycles } from '../services/autoPaymentDetectionService';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import {
  applyAbsentLessonPaymentReversal,
  findAlreadyBilledPaymentRecord,
} from '../context/AppContext';

// Review 2026-12-15 (52 items) — money/lessons CORE stream.
// Run: npx tsx src/tests/review11MoneyCore20261215.test.ts
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

const group: any = {
  id: 'g1', name: 'Gruppe', grade: 'Grade 10', type: 'online',
  sessionCount: 4, startingSessionNumber: 1, paymentCycle: 'monthly',
  paymentModel: 'package', monthlyPackagePrice: 1600,
  scheduleDays: ['Monday'], scheduleTime: '17:00',
};
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1', status: 'active', bundleSize: 4 };
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Gruppe', title: 'Gruppe Lektion',
  type: 'online', status: 'completed', sessionNumber, totalSessionsInPackage: 4,
  paymentStatus: 'pending', ...over,
});

// P1-5: overpay leftover rides on the last allocation (markCycle turns the
// excess into advance credit) instead of vanishing.
check('P1-5: splitAmountAcrossCycles keeps the overpay leftover', () => {
  const cycles: any = [
    { id: 'c1', studentId: 'st_1', amountDue: 1600 },
    { id: 'c2', studentId: 'st_1', amountDue: 1600 },
  ];
  const out = splitAmountAcrossCycles(4000, cycles);
  assert.equal(out.reduce((s, a) => s + a.amountPaid, 0), 4000);
  assert.equal(out[out.length - 1].amountPaid, 2400);
  const app = read('src/context/AppContext.tsx');
  const seg = app.slice(app.indexOf('const markCyclePaymentPaid'), app.indexOf('const markCyclePaymentNotYet'));
  assert.ok(seg.includes('allocateAdvancePaymentFifo'), 'markCycle converts excess to advance');
});

// P1-6: FIFO advance must not settle the orphan remainder record.
check('P1-6: FIFO advance skips orphan remainder record', () => {
  const remainder: any = {
    id: 'rem1', studentId: 'st_1', groupId: 'g1', status: 'pending',
    paymentType: 'package_bundle', bundleSize: 4, amountDue: 1600,
    amountPaid: 200, advanceAmount: 200, remainingBalance: 1400,
    lessonIds: [], lessonDates: [], dueDate: '2026-11-01', createdAt: '2026-11-01T00:00:00Z',
  };
  const res = allocateAdvancePaymentFifo(
    { studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe', numberOfLessons: 4, amount: 1400, todayStr: '2026-12-15' },
    [remainder], [student], [group], [],
  );
  const rem = res.updatedPayments.find(p => p.id === 'rem1')!;
  assert.equal(rem.status, 'pending', 'remainder not flipped paid with no lessons');
  assert.equal(rem.amountPaid, 200);
  assert.equal(res.allocatedToDebtAmount, 0, 'cash becomes advance, not orphan settlement');
  assert.ok(res.excessAdvanceAmount > 0);
});

// P1-7: deleted lesson in chain must not double-shift cancel compaction.
check('P1-7: cancel renumbering with deleted lesson in chain', () => {
  const lessons = [
    lesson('l1', '2026-11-02', 1),
    lesson('l2', '2026-11-09', 2, { deleted: true }),
    lesson('l3', '2026-11-16', 3, { status: 'cancelled' }),
    lesson('l4', '2026-11-23', 4, { status: 'scheduled' }),
    lesson('l5', '2026-11-30', 1, { status: 'scheduled' }),
    lesson('l6', '2026-12-07', 2, { status: 'scheduled' }),
  ];
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[2], { group, students: [student] });
  const byId = Object.fromEntries(out.map(l => [l.id, l.sessionNumber]));
  assert.equal(byId.l4, 3, 'next lesson takes the freed number 3');
  assert.equal(byId.l5, 4);
  assert.equal(byId.l6, 1);
});

// P2-8: advance/exemption first-match must not hide the real billing record.
check('P2-8: findAlreadyBilled prefers billing over advance/exemption', () => {
  const advance: any = { id: 'adv', studentId: 'st_1', status: 'paid', paymentType: 'advance_payment', lessonIds: ['l1'] };
  const billing: any = { id: 'bill', studentId: 'st_1', status: 'pending', paymentType: 'package_bundle', lessonIds: ['l1', 'l2'] };
  assert.equal(findAlreadyBilledPaymentRecord([advance, billing], 'st_1', 'l1')?.id, 'bill');
  const exemption: any = { id: 'ex', studentId: 'st_1', status: 'exempted', paymentType: 'exemption', lessonIds: ['l1'] };
  assert.equal(findAlreadyBilledPaymentRecord([exemption, billing], 'st_1', 'l1')?.id, 'bill');
});

// P2-10: price change on a 2-cycle record reprices both cycles.
check('P2-10: group price change scales multi-cycle record', () => {
  const rec: any = {
    id: 'r1', studentId: 'st_1', groupId: 'g1', status: 'pending', bundleSize: 8,
    amountDue: 3200, amountPaid: 0, lessonIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], lessonDates: [],
  };
  const { updatedPayments } = recalculatePendingPaymentsForGroupPriceChange(
    [rec], 'g1', new Set(['st_1']), 2000, 4);
  assert.equal(updatedPayments[0].amountDue, 4000, '2 cycles at new price, not 1');
  assert.equal(updatedPayments[0].remainingBalance, 4000);
});

// P2-16 + P2-19: source pins in AppContext.
check('P2-16: exempt-cycle never targets advance/exemption records', () => {
  const app = read('src/context/AppContext.tsx');
  const seg = app.slice(app.indexOf('const exemptCyclePayment'), app.indexOf('const exemptSingleLesson'));
  assert.ok(seg.includes("paymentType !== 'advance_payment'"), 'advance excluded from exempt target');
});
check('P2-19: duplicate-settle writes net of discount', () => {
  const app = read('src/context/AppContext.tsx');
  assert.ok(!app.includes("amountPaid: p.amountDue,\n            remainingBalance: 0,"),
    'duplicate settle must not write gross');
});

// P2-17: absent re-save reverses the billed lesson.
check('P2-17: absent reversal removes lesson + contribution', () => {
  const rec: any = {
    id: 'r1', studentId: 'st_1', groupId: 'g1', status: 'paid', bundleSize: 4,
    amountDue: 1600, amountPaid: 1600, remainingBalance: 0,
    lessonIds: ['l1', 'l2', 'l3', 'l4'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)', '16/11/2026 (Session 3/4)', '23/11/2026 (Session 4/4)'],
  };
  const res = applyAbsentLessonPaymentReversal([rec], {
    studentId: 'st_1', lessonId: 'l2', lessonDateIso: '2026-11-09', contribution: 400,
  });
  const out = res.payments[0] as any;
  assert.deepEqual(out.lessonIds, ['l1', 'l3', 'l4']);
  assert.equal(out.amountPaid, 1200);
  assert.equal(out.amountDue, 1200);
  assert.equal(res.reversedAmount, 400);
  // advance record: unlink only, cash untouched
  const adv: any = { id: 'adv', studentId: 'st_1', status: 'paid', paymentType: 'advance_payment', amountDue: 1600, amountPaid: 1600, lessonIds: ['l2'] };
  const res2 = applyAbsentLessonPaymentReversal([adv], { studentId: 'st_1', lessonId: 'l2', contribution: 400 });
  assert.equal((res2.payments[0] as any).amountPaid, 1600);
  assert.equal(res2.reversedAmount, 0);
});

// P2-20: explicit per-student pending beats top-level exempted.
check('P2-20: per-student pending overrides top-level exempted', () => {
  const l: any = lesson('l1', '2026-11-02', 1, {
    paymentStatus: 'exempted',
    studentPayments: { st_1: { paymentStatus: 'pending', amountPaid: 0 } },
  });
  assert.equal(isLessonEffectivelyPaidForStudent(l, 'st_1', { group, hasPrice: true }), false);
  const l2: any = lesson('l1', '2026-11-02', 1, { paymentStatus: 'exempted' });
  assert.equal(isLessonEffectivelyPaidForStudent(l2, 'st_1', { group, hasPrice: true }), true);
});

// P2-21: same-ID paid + pending copies collapse to paid.
check('P2-21: same-ID paid+pending dedupe keeps one', () => {
  const paid: any = { id: 'r1', studentId: 'st_1', status: 'paid', amountDue: 1600, amountPaid: 1600, lessonIds: [] };
  const pending: any = { id: 'r1', studentId: 'st_1', status: 'pending', amountDue: 1600, amountPaid: 0, lessonIds: [] };
  const { deduplicated } = deduplicatePaymentsList([pending, paid]);
  assert.equal(deduplicated.filter((p: any) => p.id === 'r1').length, 1);
  assert.equal(deduplicated[0].status, 'paid');
});

// P3-38: header cycle number follows the anchor.
check('P3-38: group cycle header respects anchor', () => {
  const g: any = { ...group, cycleAnchorLessonId: 'l3', cycleAnchorDate: '2026-11-16', cycleAnchorTime: '17:00', cycleAnchorSessionNumber: 1 };
  const lessons = [
    lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
    lesson('l3', '2026-11-16', 1), lesson('l4', '2026-11-23', 2),
    lesson('l5', '2026-11-30', 3, { status: 'scheduled' }),
  ];
  const info = getGroupCycleInfo(g, lessons, 'en');
  assert.equal(info.currentSessionNumber, 3);
  assert.equal(info.cycleNumber, 1, 'anchored cycle is cycle 1, not count-based 2');
});

// P3-39: projected numbering continues stored sequence after a gap; price /4 default.
check('P3-39: projected numbering after gap + price divisor', () => {
  const g: any = { ...group, sessionCount: undefined, monthlyPackagePrice: 1600, scheduleDays: ['Monday'] };
  const explicit = [
    lesson('l1', '2026-11-02', 1), lesson('l2', '2026-11-09', 2),
    lesson('l4', '2026-11-23', 4),
  ];
  const out = getProjectedLessonsForRange('2026-11-30', '2026-11-30', [g], explicit);
  const proj = out.find(l => l.id.startsWith('l_auto_'))!;
  assert.ok(proj, 'projected lesson exists');
  assert.equal(proj.sessionNumber, 1, 'continues after stored 4, not index-based 4');
  assert.equal(proj.amountDue, 400, '1600/4, not /8');
});

// Portal helpers
const portalSnap = (over: any = {}) => buildParentPortalSnapshotForStudent(
  { ...student, ...(over.student || {}) },
  over.group ?? group,
  over.lessons ?? [],
  over.groups ?? [group],
  [],
  over.payments ?? [],
);

// P2-11a: per-lesson, 3 unpaid completed lessons => 3 slices.
check('P2-11: portal per-lesson amount sums unpaid lessons', () => {
  const g: any = { ...group, paymentCycle: 'per_lesson', paymentModel: 'per_session', sessionCount: 1, pricePerSession: 400, monthlyPackagePrice: 0 };
  const lessons = [1, 2, 3].map(i => lesson(`l${i}`, `2026-11-${String(i * 7).padStart(2, '0')}`, 1,
    { totalSessionsInPackage: 1, report: { attendanceStatus: 'present', studentAttendance: { st_1: 'present' } } }));
  const snap: any = portalSnap({ group: g, groups: [g], lessons, student: { bundleSize: 1 } });
  assert.equal(snap.payment.amountDue, 1200);
});

// P2-11b: upfront mid-cycle => full cycle remaining, not one slice.
check('P2-11: portal upfront mid-cycle amount is cycle remaining', () => {
  const lessons = [lesson('l1', '2026-11-02', 1, { report: { attendanceStatus: 'present', studentAttendance: { st_1: 'present' } } })];
  const snap: any = portalSnap({ lessons, student: { paymentDueTiming: 'upfront' } });
  assert.equal(snap.payment.amountDue, 1600);
});

// P2-11c: mid-cycle partial (1 paid, 1 unpaid) => remaining cycle balance.
check('P2-11: portal mid-cycle partial amount is remaining balance', () => {
  const lessons = [
    lesson('l1', '2026-11-02', 1, { paymentStatus: 'paid', report: { attendanceStatus: 'present', studentAttendance: { st_1: 'present' }, studentPayments: { st_1: { paymentStatus: 'paid', amountPaid: 400 } } }, studentPayments: { st_1: { paymentStatus: 'paid', amountPaid: 400 } } }),
    lesson('l2', '2026-11-09', 2, { report: { attendanceStatus: 'present', studentAttendance: { st_1: 'present' } } }),
  ];
  const snap: any = portalSnap({ lessons });
  assert.equal(snap.payment.amountDue, 1200);
});

// P3-44: amountDue and cyclePaid both current-group scoped.
check('P3-44: portal amountDue excludes old-group cycles', () => {
  const lessons = [1, 2, 3, 4].map(i => lesson(`l${i}`, `2026-11-${String(2 + (i - 1) * 7).padStart(2, '0')}`, i,
    { report: { attendanceStatus: 'present', studentAttendance: { st_1: 'present' } } }));
  const oldRec: any = {
    id: 'old1', studentId: 'st_1', groupId: 'g_old', status: 'pending', bundleSize: 4,
    amountDue: 2000, amountPaid: 500, remainingBalance: 1500,
    lessonIds: ['x1', 'x2', 'x3', 'x4'], lessonDates: [], dueDate: '2026-10-01',
  };
  const snap: any = portalSnap({ lessons, payments: [oldRec] });
  assert.equal(snap.payment.amountDue, 1600, 'current cycle only, old-group 1500 not mixed in');
});

// ------------------------------------------------------------------
// Follow-up core fixes (2026-12-15): P2-9 / P2-13 / P2-18 core, P3-45.

// P2-9 core: MCP imports getDuePaymentReminders — custom-priced cycle
// in an unpriced group must survive there, not only in the UI helper.
check('P2-9 core: custom/per-lesson/record-priced cycles remind despite unpriced group', () => {
  const unpricedGroup: any = { id: 'g1', name: 'G', sessionCount: 2, paymentCycle: 'monthly' };
  const customStudent: any = {
    id: 's1', name: 'Kid', groupId: 'g1', status: 'active',
    paymentPlan: 'custom_bundle', bundleSize: 2, customBundlePrice: 500,
  };
  const twoLessons: any = [1, 2].map((i) => ({
    id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, status: 'completed',
    sessionNumber: i, report: { studentAttendance: { s1: 'present' } },
  }));
  const core = getDuePaymentReminders([customStudent], [unpricedGroup], twoLessons, []);
  assert.equal(core.length, 1);
  assert.equal(core[0].amountDue, 500);
  assert.deepEqual(getDuePaymentRemindersUi([customStudent], [unpricedGroup], twoLessons, []), core,
    'UI helper delegates to core — one rule');

  // Per-lesson recorded price, unpriced per-lesson group.
  const perLessonGroup: any = { id: 'g1', name: 'G', sessionCount: 1, paymentCycle: 'per_lesson' };
  const perLessonStudent: any = {
    id: 's1', name: 'Kid', groupId: 'g1', status: 'active',
    paymentPlan: 'per_lesson', bundleSize: 1, pricePerLesson: 300,
  };
  const perLesson = getDuePaymentReminders([perLessonStudent], [perLessonGroup], [twoLessons[0]], []);
  assert.equal(perLesson.length, 1);
  assert.equal(perLesson[0].amountDue, 300);

  // Existing payment record's recorded amount, no explicit student price.
  const group4: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly' };
  const plainStudent: any = { id: 's1', name: 'Kid', groupId: 'g1', status: 'active', bundleSize: 4 };
  const fourLessons: any = [1, 2, 3, 4].map((i) => ({
    id: 'l' + i, groupId: 'g1', date: `2026-12-0${i}`, status: 'completed',
    sessionNumber: i, report: { studentAttendance: { s1: 'present' } },
  }));
  const record: any = {
    id: 'r1', studentId: 's1', groupId: 'g1', status: 'pending', bundleSize: 4,
    amountDue: 800, amountPaid: 0, lessonIds: ['l1', 'l2', 'l3', 'l4'],
    lessonDates: ['01/12/2026', '02/12/2026', '03/12/2026', '04/12/2026'],
  };
  const byRecord = getDuePaymentReminders([plainStudent], [group4], fourLessons, [record]);
  assert.equal(byRecord.length, 1);
  assert.equal(byRecord[0].amountDue, 800);

  // Truly unpriced: still dropped, never an invented amount.
  assert.equal(getDuePaymentReminders([plainStudent], [group4], fourLessons, []).length, 0);
  // Guards stay ahead of the exception: amount<=0 / pricing review drop.
  const seg = read('src/utils/paymentUtils.ts');
  const fn = seg.slice(seg.indexOf('export const getDuePaymentReminders'), seg.indexOf('export interface MonthlyIncomeForecast'));
  assert.ok(fn.indexOf('cycle.amountDue > 0') < fn.indexOf('hasExplicitStudentPrice'));
  assert.ok(fn.indexOf('needsPricingReview') < fn.indexOf('hasExplicitStudentPrice'));
});

// P2-13 core: duplicate linked IDs count once, pre-join consumes none.
check('P2-13 core: advance credits dedupe linked IDs and exclude pre-join', () => {
  const stu: any = { id: 's1', name: 'Kid', groupId: 'g1', joinedDate: '2026-12-01' };
  const advance: any = {
    id: 'adv', studentId: 's1', groupId: 'g1', status: 'paid',
    paymentType: 'advance_payment', bundleSize: 4, amountDue: 800, amountPaid: 800,
    paidDate: '2026-12-01', lessonIds: ['pre', 'pre', 'x', 'x'],
  };
  const lessons: any = [
    { id: 'pre', groupId: 'g1', date: '2026-11-01', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
    { id: 'x', groupId: 'g1', date: '2026-12-02', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
    { id: 'pre2', groupId: 'g1', date: '2026-11-08', status: 'completed', report: { studentAttendance: { s1: 'present' } } },
  ];
  const core = getStudentAdvanceLessonCredits('s1', [advance], lessons, undefined, stu);
  assert.equal(core.usedLessons, 1);
  assert.equal(core.remainingAdvanceLessons, 3);
  assert.deepEqual(getAdvanceBadgeInfo(stu, 's1', [advance], lessons), core, 'badge delegates to core');
  // Same ID on a second advance record still counts once.
  const adv2: any = { ...advance, id: 'adv2', bundleSize: 2, lessonIds: ['x'] };
  const core2 = getStudentAdvanceLessonCredits('s1', [advance, adv2], lessons, undefined, stu);
  assert.equal(core2.totalAdvanceLessons, 6);
  assert.equal(core2.usedLessons, 1);
  // Legacy callers without the student record still dedupe.
  assert.equal(getStudentAdvanceLessonCredits('s1', [advance], lessons).usedLessons, 2);
  // Duplicate unlinked lesson rows consume one credit.
  const adv3: any = { ...advance, id: 'adv3', bundleSize: 2, lessonIds: [] };
  const dupRows: any = [lessons[1], { ...lessons[1] }];
  assert.equal(getStudentAdvanceLessonCredits('s1', [adv3], dupRows, undefined, stu).usedLessons, 1);
});

// P2-18 core: partially-overlapping pending records prorate, never
// double-count; same lesson ID for another student is not overlap.
check('P2-18 core: standalone overlap prorates to fresh-lesson share', () => {
  const stu: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1', status: 'active', bundleSize: 4 };
  const dates = ['01/12/2026', '02/12/2026', '03/12/2026', '04/12/2026'];
  const rec = (id: string, ids: string[], sid = 'st_1'): any => ({
    id, studentId: sid, groupId: 'g1', status: 'due', bundleSize: 4,
    amountDue: 800, amountPaid: 0, lessonIds: ids, lessonDates: dates,
  });
  // Standalone vs standalone + another student sharing the same IDs.
  const other: any = { id: 'st_2', name: 'Sara', groupId: 'g1', status: 'active', bundleSize: 4 };
  const cycles = calculateDuePaymentCycles(
    [stu, other], [group], [],
    [rec('r1', ['l1', 'l2', 'l3', 'l4']), rec('r2', ['l3', 'l4', 'l5', 'l6']), rec('r3', ['l1', 'l2', 'l3', 'l4'], 'st_2')]
  );
  const byId = Object.fromEntries(cycles.map(c => [c.id, c]));
  assert.equal(byId.r1.amountDue, 800);
  assert.equal(byId.r2.amountDue, 400, 'only l5/l6 are new money');
  assert.deepEqual(byId.r2.lessonIds, ['l5', 'l6'], 'fresh IDs only — no downstream re-prorate');
  assert.equal(byId.r3.amountDue, 800, 'same IDs, different student: not overlap');
  assert.equal(cycles.reduce((sum, c) => sum + c.amountDue, 0), 2000);
  assert.equal(summarizeDueCyclesForBanner(cycles).total, 2000, 'banner total matches, not prorated twice');

  // Partially covered by a PAID record: only the unpaid share is due.
  const paid: any = { ...rec('p1', ['l1', 'l2']), status: 'paid', amountPaid: 800 };
  const afterPaid = calculateDuePaymentCycles([stu], [group], [], [paid, rec('r1', ['l1', 'l2', 'l3', 'l4'])]);
  assert.equal(afterPaid.length, 1);
  assert.equal(afterPaid[0].amountDue, 400);
  assert.deepEqual(afterPaid[0].lessonIds, ['l3', 'l4']);

  // Derived cycle + standalone: 6 lessons at 400 = 2400, not 3200.
  const six = [1, 2, 3, 4, 5, 6].map(i => lesson('l' + i, `2026-12-0${i}`, i,
    { report: { studentAttendance: { st_1: 'present' } } }));
  const r1: any = { ...rec('r1', ['l1', 'l2', 'l3', 'l4']), status: 'pending', amountDue: 1600 };
  const r2: any = { ...rec('r2', ['l3', 'l4', 'l5', 'l6']), status: 'pending', amountDue: 1600 };
  const derived = calculateDuePaymentCycles([stu], [group], six, [r1, r2]);
  assert.equal(derived.reduce((sum, c) => sum + c.amountDue, 0), 2400);
  assert.equal(summarizeDueCyclesForBanner(derived).total, 2400);

  // Finance banner totals prorate the same way (cycles + standalone).
  assert.equal(
    calculateStudentDueBannerTotals([], [rec('r1', ['l1', 'l2', 'l3', 'l4']), rec('r2', ['l3', 'l4', 'l5', 'l6'])]).totalAmountDueFromStudents,
    1200
  );
  assert.equal(
    calculateStudentDueBannerTotals(
      [{ id: 'c1', studentId: 'st_1', amountDue: 800, lessonIds: ['l1', 'l2', 'l3', 'l4'] },
       { id: 'c2', studentId: 'st_1', amountDue: 800, lessonIds: ['l3', 'l4', 'l5', 'l6'] }] as any,
      []
    ).totalAmountDueFromStudents,
    1200
  );
  // Finance totalAmountDue sums the same prorated shares as the
  // overview (computeStudentDueShares prorates P2-18 overlap and adds
  // standalone shares; sumListedDueShares dedupes listed rows) — the
  // money-unity replacement for summarizeDueCyclesForBanner here.
  const fsp = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(fsp.includes('computeStudentDueShares(dueCycles, payments, students)'));
  assert.ok(fsp.includes('() => sumListedDueShares(filteredDueCycles)'));
});

// P3-45 assessed: missing attendance entry bills as attended (core
// convention) but is not displayed as present; offline auto-paid
// lessons are settled, never billable.
check('P3-45: portal billable default-present mirrors core; offline auto-paid intact', () => {
  const oneLesson = [lesson('l1', '2026-12-02', 1, { report: {} })];
  const online: any = portalSnap({ lessons: oneLesson });
  assert.equal(online.attendance.present, 0, 'unknown attendance is not shown as present');
  assert.equal(online.payment.amountDue, 400, 'completed reported lesson bills one slice, as Finance does');
  const offlineGroup: any = { ...group, type: 'offline' };
  const offline: any = portalSnap({ group: offlineGroup, groups: [offlineGroup], lessons: oneLesson });
  assert.equal(offline.payment.amountDue, 0, 'offline auto-paid: settled, not billable');
  assert.equal(offline.payment.status, 'paid');
});

console.log(`\nreview11MoneyCore20261215: ${passed} checks passed`);
