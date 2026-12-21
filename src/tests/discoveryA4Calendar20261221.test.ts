import assert from 'node:assert/strict';
import { getLessonsForDate, getPendingPastLessons } from '../utils/dailyLessonUtils';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils';
import {
  computeDashboardPeriodStats,
  getDashboardLessonsForRange,
  getDashboardTodaySummary,
  getMonthDateRange,
  getWeekDateRangeFridayToThursday,
} from '../utils/dashboardStatsUtils';
import { formatLocalDate, normalizeDateToISO } from '../utils/timeUtils';

/**
 * Discovery A4 2026-12-21 — calendar/home projection consistency.
 * Run: TZ=Africa/Cairo npx tsx src/tests/discoveryA4Calendar20261221.test.ts
 * (also passes under TZ=UTC; zoned instants resolve to the LOCAL day,
 * so under UTC a 22:30Z instant is still the 21st, under Cairo +02 it
 * is already the 22nd — device-local semantics by design.)
 */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };
const L = (o: any) => ({
  id: 'l_x', groupId: 'g1', date: '2026-12-21', time: '17:00', durationMinutes: 60,
  status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: 4, ...o,
});
const G = (o: any = {}) => ({
  id: 'g1', name: 'Karma', type: 'online', scheduleDays: ['Monday'],
  scheduleTime: '17:00', sessionCount: 4, ...o,
});
const range = (lessons: any[], groups: any[] = [G()], extra: any = {}) =>
  getDashboardLessonsForRange({
    startDateStr: '2026-12-18', endDateStr: '2026-12-24', todayStr: '2026-12-21',
    lessons, groups, students: [], ...extra,
  });
const calDay = (lessons: any[], groups: any[] = [G()], date = '2026-12-21') =>
  getProjectedLessonsForRange(date, date, groups, lessons, undefined, [], lessons)
    .filter((l) => l.date === date);

check('A4-1 weekly/monthly range: re-created live lesson beats cancelled twin (both orders)', () => {
  const canc = L({ id: 'c', status: 'cancelled', updatedAt: 1000 });
  const rec = L({ id: 'r', status: 'scheduled', updatedAt: 2000 });
  const prog = L({ id: 'p', status: 'in_progress', updatedAt: 2000 });
  for (const input of [[canc, rec], [rec, canc], [canc, prog], [prog, canc]]) {
    const out = range(input as any);
    assert.equal(out.length, 1);
    assert.notEqual(out[0].status, 'cancelled');
    const stats = computeDashboardPeriodStats(out);
    assert.equal(stats.cancelled, 0);
    assert.equal(stats.remaining, 1);
  }
  // Home agrees with the range for the same slot.
  const home = getLessonsForDate('2026-12-21', [canc, rec] as any, [G()] as any, [], { includeCancelled: true, students: [] });
  assert.deepEqual(home.map((l) => l.id), ['r']);
  const summary = getDashboardTodaySummary({
    todayStr: '2026-12-21', lessons: [canc, rec] as any, groups: [G()] as any, students: [],
  });
  assert.equal(summary.lessonsCount, 1);
  assert.equal(summary.cancelledCount, 0);
  assert.equal(summary.remainingCount, 1);
});

check('A4-1b cancelled alone: counted cancelled in range, never resurrected by projection', () => {
  const canc = L({ id: 'c', status: 'cancelled', updatedAt: 1000 });
  const out = range([canc] as any);
  assert.deepEqual(out.map((l) => l.id), ['c']);
  assert.equal(computeDashboardPeriodStats(out).cancelled, 1);
  assert.equal(getLessonsForDate('2026-12-21', [canc] as any, [G()] as any, []).length, 0);
});

check('A4-2 calendar projection: same-slot twins collapse to one card like Home', () => {
  const dupA = L({ id: 'a', updatedAt: 1000 });
  const dupB = L({ id: 'b', updatedAt: 2000 });
  assert.deepEqual(calDay([dupA, dupB] as any).map((l) => l.id), ['b']);
  assert.deepEqual(calDay([dupB, dupA] as any).map((l) => l.id), ['b']);
  const canc = L({ id: 'c', status: 'cancelled', updatedAt: 1000 });
  const rec = L({ id: 'r', status: 'scheduled', updatedAt: 2000 });
  assert.deepEqual(calDay([canc, rec] as any).map((l) => l.id), ['r']);
  assert.deepEqual(calDay([rec, canc] as any).map((l) => l.id), ['r']);
  // Cancelled alone still shows on the calendar (history badge).
  assert.deepEqual(calDay([canc] as any).map((l) => l.id), ['c']);
  // Completed beats a scheduled duplicate; two quick lessons both stay.
  const done = L({ id: 'd', status: 'completed', updatedAt: 500 });
  assert.deepEqual(calDay([dupA, done] as any).map((l) => l.id), ['d']);
  const q1 = L({ id: 'q1', groupId: 'quick_group', time: '09:30' });
  const q2 = L({ id: 'q2', groupId: 'quick_group', time: '09:30', studentName: 'Other' });
  assert.equal(calDay([q1, q2] as any, []).length, 2);
});

check('A4-3 past pending: archived phantom dropped, cancelled twin does not hide live, dupes collapse', () => {
  const past = { date: '2026-12-20' }; // Sunday
  const archStudent = { id: 's1', name: 'Arch', status: 'archived', groupId: 'g1' };
  const phantom = L({ id: 'ph', ...past, studentId: 's1' });
  assert.equal(getPendingPastLessons([phantom] as any, '2026-12-21', [], [archStudent] as any, [G()] as any).length, 0);
  const archGroupLesson = L({ id: 'ag', ...past, groupId: 'g9' });
  assert.equal(
    getPendingPastLessons([archGroupLesson] as any, '2026-12-21', [], [], [G({ id: 'g9', status: 'archived' })] as any).length, 0);
  // A classmate still active => the group lesson is real and stays.
  const activeMate = { id: 's2', name: 'Mate', status: 'active', groupId: 'g1' };
  assert.equal(
    getPendingPastLessons([phantom] as any, '2026-12-21', [], [archStudent, activeMate] as any, [G()] as any).length, 1);
  // Cancelled twin + re-created live past lesson: live still needs action.
  const canc = L({ id: 'c', ...past, status: 'cancelled', updatedAt: 1000 });
  const rec = L({ id: 'r', ...past, updatedAt: 2000 });
  assert.deepEqual(getPendingPastLessons([canc, rec] as any, '2026-12-21', [], [], [G()] as any).map((l) => l.id), ['r']);
  // Completed twin resolves the slot; duplicates show once; today/future excluded.
  const done = L({ id: 'd', ...past, status: 'completed' });
  assert.equal(getPendingPastLessons([done, rec] as any, '2026-12-21', [], [], [G()] as any).length, 0);
  const dup = L({ id: 'r2', ...past, updatedAt: 3000 });
  assert.equal(getPendingPastLessons([rec, dup] as any, '2026-12-21', [], [], [G()] as any).length, 1);
  assert.equal(getPendingPastLessons([L({ id: 't' })] as any, '2026-12-21', [], [], [G()] as any).length, 0);
});

check('standing: quick lesson visible on Home, Calendar and dashboard range', () => {
  const quick = L({ id: 'q1', groupId: 'quick_group', studentName: 'Quick Kid', time: '09:30' });
  assert.deepEqual(getLessonsForDate('2026-12-21', [quick] as any, [] as any, [], { students: [] }).map((l) => l.id), ['q1']);
  assert.deepEqual(calDay([quick] as any, []).map((l) => l.id), ['q1']);
  assert.deepEqual(range([quick] as any, []).map((l) => l.id), ['q1']);
  assert.equal(getDashboardTodaySummary({
    todayStr: '2026-12-21', lessons: [quick] as any, groups: [], students: [],
  }).lessonsCount, 1);
});

check('boundaries: Fri-Thu week, month ends incl. leap Feb, zoned instant = local day', () => {
  assert.deepEqual(
    [getWeekDateRangeFridayToThursday('2026-12-17').startDateStr, getWeekDateRangeFridayToThursday('2026-12-17').endDateStr],
    ['2026-12-11', '2026-12-17']); // Thursday closes the week
  assert.deepEqual(
    [getWeekDateRangeFridayToThursday('2026-12-18').startDateStr, getWeekDateRangeFridayToThursday('2026-12-18').endDateStr],
    ['2026-12-18', '2026-12-24']); // Friday opens the next
  assert.equal(getMonthDateRange('2028-02-10').endDateStr, '2028-02-29');
  assert.equal(getMonthDateRange('2026-12-31').endDateStr, '2026-12-31');
  assert.equal(getMonthDateRange('2027-01-01').startDateStr, '2027-01-01');
  const instant = '2026-12-21T22:30:00Z';
  assert.equal(normalizeDateToISO(instant), formatLocalDate(new Date(instant)));
  // Zone-less wall date never shifts, whatever the device zone.
  assert.equal(normalizeDateToISO('2026-12-21'), '2026-12-21');
  assert.equal(normalizeDateToISO('21.12.2026'), '2026-12-21');
});

console.log(`\n${passed} checks passed`);
