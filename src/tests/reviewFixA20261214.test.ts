import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateDuePaymentCycles,
  calculateMonthlyIncomeForecast,
  computeProratedFirstCycleAmountDue,
  expandPaidLessonIdsToCycles,
  resolveCycleBundleSize,
} from '../utils/paymentUtils';
import { assignSessionNumberForNewLesson, resequenceScheduledLessonsAfterChange } from '../utils/lessonUtils';
import { calculateStudentDueBannerTotals } from '../services/financeService';
import { formatTimeDisplay, parseTime } from '../utils/timeUtils';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';

// Review 2026-12-14, stream A (money/lessons): problems 1, 2, 3, 11, 12,
// 28, 29, 30. Run: npx tsx src/tests/reviewFixA20261214.test.ts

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
  monthlyPackagePrice: 1200, scheduleDays: ['Monday'], scheduleTime: '17:00',
};
const student: any = { id: 'st_1', name: 'Ahmed', groupId: 'g1', status: 'active' };
const lesson = (id: string, date: string, sessionNumber: number, over: any = {}): any => ({
  id, date, time: '17:00', groupId: 'g1', groupName: 'Gruppe',
  title: 'Gruppe Lektion', type: 'online', status: 'completed',
  sessionNumber, totalSessionsInPackage: 4, paymentStatus: 'pending',
  ...over,
});

// ------------------------------------------------------------------ #1
check('#1: prorated first cycle — session 3/4 start, 2 real lessons = half package', () => {
  assert.equal(computeProratedFirstCycleAmountDue(1200, 4, 2, 2), 600);
  assert.equal(computeProratedFirstCycleAmountDue(1200, 4, 2, 5), 600, 'next-cycle lessons never inflate the first cycle');
  assert.equal(computeProratedFirstCycleAmountDue(1200, 4, 0, 4), null, 'normal cycle is not prorated');
  assert.equal(computeProratedFirstCycleAmountDue(1200, 4, 2, 1), 300, 'early partial prorate');
});

check('#1/#2: due cycle for a 3/4 start bills 600 for the 2 real lessons only', () => {
  const grp = { ...group, startingSessionNumber: 3 };
  const st = { ...student, joinedDate: '2026-11-01' };
  const lessons = [
    lesson('decoy_sched', '2026-12-21', 1, { status: 'scheduled' }),
    lesson('decoy_absent', '2026-11-30', 2, { report: { studentAttendance: { st_1: 'absent' } } }),
    lesson('l3', '2026-12-07', 3),
    lesson('l4', '2026-12-14', 4),
    lesson('next1', '2026-12-21', 1),
  ];
  const cycles = calculateDuePaymentCycles([st], [grp], lessons, []);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 600, 'half the 1200 package after 2 lessons');
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4'], 'no scheduled/absent/next-cycle lesson is billed');
  assert.equal(cycles[0].status, 'due');
});

check('#1/#11: a full-price open record for a prorated first cycle is capped and forecast', () => {
  const grp = { ...group, startingSessionNumber: 3 };
  const lessons = [lesson('l3', '2026-12-07', 3), lesson('l4', '2026-12-14', 4)];
  const record: any = {
    id: 'pay_full', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe',
    status: 'pending', bundleSize: 4, amountDue: 1200, amountPaid: 0,
    lessonIds: ['l3', 'l4'],
    lessonDates: ['23/11/2026 (Session 1/4)', '30/11/2026 (Session 2/4)', '07/12/2026 (Session 3/4)', '14/12/2026 (Session 4/4)'],
  };
  const cycles = calculateDuePaymentCycles([student], [grp], lessons, [record]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].amountDue, 600);
  assert.equal(cycles[0].status, 'due', 'complete cycle backed by an open record is due');
  const forecast = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 14));
  assert.equal(forecast.length, 1);
  assert.equal(forecast[0].monthKey, '2026-12');
  assert.equal(forecast[0].totalAmount, 600);
});

// ------------------------------------------------------------------ #2
check('#2: missing-session fill never bills scheduled/cancelled/absent lessons', () => {
  const lessons = [
    lesson('decoy_sched', '2026-12-21', 1, { status: 'scheduled' }),
    lesson('decoy_cancelled', '2026-11-23', 2, { status: 'cancelled' }),
    lesson('decoy_absent', '2026-11-30', 3, { report: { studentAttendance: { st_1: 'absent' } } }),
    lesson('l4', '2026-12-07', 4),
  ];
  const cycles = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].lessonIds, ['l4'], 'only the real completed lesson is billed');
  // 2026-12-22: the absent session-3 slot holds its cycle position
  // but is never listed in the due notice, so the labels are the two
  // virtual fills + session 4 (was 4 when absent was virtual-filled).
  assert.equal(cycles[0].lessonDates.length, 3, 'virtual slots label the cycle, absent slot unlisted');
  assert.ok(!cycles[0].lessonDates.some(d => d.includes('Session 3/4')), 'absent session not listed');
});

// ------------------------------------------------------------------ #3
check('#3: pre-join lessons are never billed in the due cycle', () => {
  const grp = { ...group, startingSessionNumber: 3 };
  const st = { ...student, joinedDate: '2026-12-01' };
  const lessons = [
    lesson('pre1', '2026-11-16', 1),
    lesson('pre2', '2026-11-23', 2),
    lesson('l3', '2026-12-07', 3),
    lesson('l4', '2026-12-14', 4),
  ];
  const cycles = calculateDuePaymentCycles([st], [grp], lessons, []);
  assert.equal(cycles.length, 1);
  assert.deepEqual(cycles[0].lessonIds, ['l3', 'l4']);
  assert.equal(cycles[0].amountDue, 600);
});

check('#3: report-save wiring — join guard, group-scoped open record, no hijack', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('isLessonBeforeStudentJoinedGroup(targetLesson, st, targetLesson.groupId || st.groupId)'),
    'pre-join target lesson is not billed');
  assert.ok(ctx.includes('if (recordGroupId && targetGroupId) return false;'),
    'another group\'s open record never matches');
  assert.ok(ctx.includes('otherGroupBilledIds'), 'lessons billed in another group are excluded');
  assert.ok(ctx.includes('alreadyBilledIndex !== foundOpenCycleIndex'),
    'already-billed record wins over a different open cycle');
  assert.ok(ctx.includes('computeProratedFirstCycleAmountDue(bundlePrice, bundleSize, virtualOffset, actualCount)'),
    '#1: new report record is prorated even at cycle end');
  assert.ok(ctx.includes('proratedDueForRecord(currentRec, updatedIds)'),
    '#1: open auto record is re-priced to the real lessons');
});

// ----------------------------------------------------------------- #11
check('#11: standalone complete record (old group) is due and forecast', () => {
  const st = { ...student, groupId: 'g2' };
  const grp2 = { ...group, id: 'g2', name: 'Gruppe 2' };
  const record: any = {
    id: 'pay_old', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe',
    status: 'pending', bundleSize: 4, amountDue: 500, amountPaid: 0,
    lessonIds: ['a', 'b', 'c', 'd'],
    lessonDates: ['02/11/2026 (Session 1/4)', '09/11/2026 (Session 2/4)', '16/11/2026 (Session 3/4)', '23/11/2026 (Session 4/4)'],
  };
  const cycles = calculateDuePaymentCycles([st], [group, grp2], [], [record]);
  assert.equal(cycles.length, 1);
  assert.equal(cycles[0].status, 'due');
  assert.equal(cycles[0].amountDue, 500);
  const forecast = calculateMonthlyIncomeForecast(cycles, new Date(2026, 11, 14));
  assert.equal(forecast[0]?.monthKey, '2026-11');
  assert.equal(forecast[0]?.totalAmount, 500);
});

check('#11: forecast still excludes a genuinely incomplete not_yet cycle', () => {
  const forecast = calculateMonthlyIncomeForecast([{
    id: 'c1', studentId: 'st_1', studentName: 'Ahmed', groupId: 'g1', groupName: 'Gruppe',
    cycleLength: 4, amountDue: 900, lessonDates: ['07/12/2026 (Session 1/4)'],
    lessonIds: ['l1'], status: 'not_yet',
  }], new Date(2026, 11, 14));
  assert.deepEqual(forecast, []);
});

// ----------------------------------------------------------------- #12
check('#12: mature group continuation after a re-anchor does not duplicate', () => {
  // Stored sequence re-anchored mid-history: 1,2,3,4 then 2,3. The
  // chronological probe would say 3 again (duplicate); continuation
  // from the stored previous number says 4.
  const lessons = [
    lesson('a1', '2026-11-02', 1), lesson('a2', '2026-11-09', 2),
    lesson('a3', '2026-11-16', 3), lesson('a4', '2026-11-23', 4),
    lesson('b2', '2026-11-30', 2), lesson('b3', '2026-12-07', 3),
  ];
  const next = lesson('n1', '2026-12-14', 0, { status: 'scheduled' });
  assert.equal(assignSessionNumberForNewLesson(next, [...lessons, next], { group }), 4);
});

check('#12: append after session 4 in a mature group wraps to 1', () => {
  const lessons = [
    lesson('a1', '2026-11-02', 1), lesson('a2', '2026-11-09', 2),
    lesson('a3', '2026-11-16', 3), lesson('a4', '2026-11-23', 4),
    lesson('b1', '2026-11-30', 1), lesson('b2', '2026-12-07', 2),
    lesson('b3', '2026-12-14', 3), lesson('b4', '2026-12-21', 4),
  ];
  const next = lesson('n1', '2026-12-28', 0, { status: 'scheduled' });
  assert.equal(assignSessionNumberForNewLesson(next, [...lessons, next], { group }), 1);
});

check('#12: a cancelled lesson frees its number for the replacement lesson', () => {
  const lessons = [
    lesson('a1', '2026-11-02', 1),
    lesson('a2', '2026-11-09', 2, { status: 'cancelled' }),
    lesson('a3', '2026-11-16', 3, { status: 'scheduled' }),
    lesson('a4', '2026-11-23', 4, { status: 'scheduled' }),
  ];
  const replacement = lesson('n1', '2026-11-10', 0, { status: 'scheduled' });
  assert.equal(assignSessionNumberForNewLesson(replacement, [...lessons, replacement], { group }), 2);
});

check('#12: after cancel-compaction the following lesson holds the freed number', () => {
  const lessons = [
    lesson('a1', '2026-11-02', 1),
    lesson('a2', '2026-11-09', 2, { status: 'cancelled' }),
    lesson('a3', '2026-11-16', 3, { status: 'scheduled' }),
    lesson('a4', '2026-11-23', 4, { status: 'scheduled' }),
    lesson('b1', '2026-11-30', 1, { status: 'scheduled' }),
  ];
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group });
  assert.deepEqual(out.map((l: any) => [l.id, l.sessionNumber]),
    [['a1', 1], ['a2', 2], ['a3', 2], ['a4', 3], ['b1', 4]],
    'cancelled 2 is taken by the following lesson, tail compacts');
  const next = lesson('n1', '2026-12-07', 0, { status: 'scheduled' });
  assert.equal(assignSessionNumberForNewLesson(next, [...out, next], { group }), 1,
    'new lesson continues the compacted sequence');
});

check('#12: backfill inside a young cycle still avoids an in-cycle duplicate', () => {
  const lessons = [
    lesson('a1', '2026-11-02', 1), lesson('a2', '2026-11-09', 2),
    lesson('a3', '2026-11-16', 3, { status: 'scheduled' }),
  ];
  const backfill = lesson('n1', '2026-11-11', 0, { status: 'scheduled' });
  assert.equal(assignSessionNumberForNewLesson(backfill, [...lessons, backfill], { group }), 4);
});

// ----------------------------------------------------------------- #28
check('#28: finance banner counts students, not cycles', () => {
  const totals = calculateStudentDueBannerTotals(
    [
      { id: 'c1', studentId: 'st_1', amountDue: 600 },
      { id: 'c2', studentId: 'st_1', amountDue: 600 },
      { id: 'c3', studentId: 'st_2', amountDue: 300 },
    ],
    [
      { id: 'p1', studentId: 'st_1', status: 'pending', amountDue: 200, amountPaid: 0 } as any,
      { id: 'p2', studentId: 'st_3', status: 'partial', amountDue: 500, amountPaid: 100 } as any,
    ]
  );
  assert.equal(totals.totalStudentsNeedingPayment, 3, 'st_1 once, st_2, st_3');
  assert.equal(totals.totalAmountDueFromStudents, 600 + 600 + 300 + 200 + 400);
});

// ----------------------------------------------------------------- #29
check('#29: 12-hour times parse to the right half of the day', () => {
  assert.equal(parseTime('3:00 PM'), 15 * 60);
  assert.equal(parseTime('3:00 pm'), 15 * 60);
  assert.equal(parseTime('12:00 AM'), 0);
  assert.equal(parseTime('12:00 PM'), 12 * 60);
  assert.equal(parseTime('٩:٣٠ ص'), 9 * 60 + 30);
  assert.equal(parseTime('٣:٠٠ م'), 15 * 60);
  assert.equal(parseTime('15:00'), 15 * 60, '24-hour unchanged');
  assert.equal(parseTime('09:05'), 9 * 60 + 5);
  assert.ok(parseTime('3:00 PM') > parseTime('9:00 AM'));
  assert.equal(formatTimeDisplay('3:00 PM', 'en'), '3:00 PM');
  assert.equal(formatTimeDisplay('15:00', 'ar'), '3:00 م');
  assert.equal(formatTimeDisplay('12:00 AM', 'en'), '12:00 AM');
});

check('#29: portal ordering is chronological for 12-hour lesson times', () => {
  const lessons = [
    lesson('am', '2026-12-01', 1, { time: '9:00 AM', title: 'Morning', report: { studentAttendance: { st_1: 'present' } } }),
    lesson('pm', '2026-12-01', 2, { time: '3:00 PM', title: 'Afternoon', report: { studentAttendance: { st_1: 'present' } } }),
  ];
  const snap: any = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], []);
  assert.equal(snap.attendance.last[0].title, 'Afternoon', 'newest first: 3 PM after 9 AM');
  assert.equal(snap.attendance.last[1].title, 'Morning');
  const publisher = read('src/services/parentPortalSnapshotPublisher.ts');
  assert.ok(publisher.includes('formatTime(parseTime(l.time'), 'lessonKey normalizes time');
  assert.ok(publisher.includes('parseTime(time) <= now.getHours()'), 'weekly slot compares parsed minutes');
});

// ----------------------------------------------------------------- #30
check('#30: bundleSize resolves from explicit value, session labels, then counts', () => {
  assert.equal(resolveCycleBundleSize({ bundleSize: 8, lessonDates: ['01/12/2026 (Session 1/4)'] }), 8);
  assert.equal(resolveCycleBundleSize({ cycleLength: 4 }), 4);
  assert.equal(
    resolveCycleBundleSize({ lessonDates: ['07/12/2026 (Session 3/4)', '14/12/2026 (Session 4/4)'], lessonIds: ['l3', 'l4'] }),
    4, 'prorated first cycle: denominator is the package size, not the 2 real lessons'
  );
  assert.equal(resolveCycleBundleSize({ lessonIds: ['l1', 'l2', 'l3'] }), 3);
  assert.equal(resolveCycleBundleSize({}), 1);
});

check('#30: a paid bundle record with bundleSize settles its whole cycle', () => {
  const lessons = [
    lesson('l1', '2026-11-16', 1), lesson('l2', '2026-11-23', 2),
    lesson('l3', '2026-12-07', 3), lesson('l4', '2026-12-14', 4),
  ];
  const paid: any = {
    id: 'pay_1', studentId: 'st_1', groupId: 'g1', status: 'paid',
    bundleSize: resolveCycleBundleSize({ lessonDates: ['07/12/2026 (Session 3/4)', '14/12/2026 (Session 4/4)'], lessonIds: ['l3', 'l4'] }),
    amountDue: 600, amountPaid: 600, lessonIds: ['l3', 'l4'],
  };
  const settled = expandPaidLessonIdsToCycles({
    student, group, lessons, payments: [paid], paidLessonIds: new Set(['l3', 'l4']),
  });
  assert.deepEqual([...settled].sort(), ['l1', 'l2', 'l3', 'l4'],
    'the paid cycle does not reappear as due');
});

check('#30: Finance-created records carry bundleSize (source wiring)', () => {
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('bundleSize: resolvedBundleSize'), 'mark-paid / not-yet records carry bundleSize');
  assert.ok(ctx.includes('bundleSize: p.bundleSize || resolvedBundleSize'), 'legacy records healed on update');
  assert.ok(ctx.includes('resolveCycleBundleSize(\n      data,'), 'bundle size resolved from the cycle payload');
});

console.log(`\nreviewFixA20261214: ${passed} checks passed`);
