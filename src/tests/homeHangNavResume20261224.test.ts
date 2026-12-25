/**
 * Home hang hunt 2026-12-24 — navigation + resume.
 *
 * Pins equivalence of the home-render perf fixes so the caches /
 * indexes / deferral can never drift from the computations they
 * replaced:
 * - dashboardStatsUtils: identity-cached today summary + range
 *   lessons (Header/SmartDaily duplicate, Weekly/Monthly rescans).
 * - dailyLessonUtils: identity-cached pending-past lessons.
 * - homeworkFollowUpUtils: lesson-by-group index, traditional
 *   pass reuse, dismissed-ids raw cache.
 * - paymentUtils: peekCachedDuePaymentCycles (deferred dues hook
 *   paints first, derives on idle, same values).
 *
 * Run: tsx src/tests/homeHangNavResume20261224.test.ts
 */
import assert from 'node:assert/strict';
import {
  getDashboardLessonsForRange,
  getDashboardTodaySummary,
} from '../utils/dashboardStatsUtils';
import { getPendingPastLessons } from '../utils/dailyLessonUtils';
import {
  buildOnlineAwareHomeworkFollowUps,
  buildSeparatedHomeworkTrackingLists,
  getPendingHomeworkFollowUps,
  isHomeworkFollowUpDismissed,
  markHomeworkFollowUpDismissed,
} from '../utils/homeworkFollowUpUtils';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
// Cue1 (2026-12-25): peek lives on the selector cache (it never
// existed in paymentUtils — the deferred hook was broken).
import {
  peekCachedDuePaymentCycles,
  selectDuePaymentCycles,
} from '../utils/duePaymentCyclesSelector';
import { preloadHomeworkLinkModule } from '../utils/lessonHomeworkLinkUtils';

// Bundle E: homeworkStorageSync loads on demand and the link
// wrappers fail closed (assignment reads as deleted) until it
// lands — without this, standalone hw1/hw-standalone are skipped
// in buildSeparatedHomeworkTrackingLists and only the private
// lesson-linked hw2 survives. Same preload every other homework
// test does.
await preloadHomeworkLinkModule();

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const today = new Date();
const iso = (offsetDays: number) => {
  const d = new Date(today.getTime() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const todayStr = iso(0);

const groups: any[] = [
  { id: 'g1', name: 'G1', pricePerSession: 100, sessionCount: 4, scheduleDays: [today.getDay()], scheduleTime: '10:00' },
  { id: 'g2', name: 'G2', pricePerSession: 150, sessionCount: 4 },
];
const students: any[] = [
  { id: 's1', name: 'S One', groupId: 'g1' },
  { id: 's2', name: 'S Two', groupId: 'g1' },
  { id: 's3', name: 'S Three', groupId: 'g2' },
];
const lessons: any[] = [
  { id: 'past-done', groupId: 'g1', date: iso(-7), time: '10:00', status: 'completed',
    report: { homeworkTitle: 'Seite 1', onlineHomeworkAssignmentId: 'hw1' } },
  { id: 'past-pending', groupId: 'g1', date: iso(-3), time: '10:00', status: 'scheduled' },
  { id: 'today-1', groupId: 'g1', date: todayStr, time: '10:00', status: 'completed',
    report: { attendanceStatus: 'present' } },
  { id: 'today-2', groupId: 'g2', date: todayStr, time: '12:00', status: 'cancelled' },
  { id: 'future-1', groupId: 'g1', date: iso(2), time: '10:00', status: 'scheduled' },
  { id: 'private-past', studentId: 's3', studentName: 'S Three', date: iso(-1), time: '09:00',
    status: 'completed', report: { onlineHomeworkAssignmentId: 'hw2' } },
];
const sessions: any[] = [];

// --- dashboard today summary cache ----------------------------------
check('today summary: identity cache hit, fresh arrays equal', () => {
  const params = {
    todayStr, lessons, groups, groupWeeklySessions: sessions,
    students, dismissedDashboardLessonIds: [] as string[],
  };
  const a = getDashboardTodaySummary(params);
  const b = getDashboardTodaySummary(params);
  assert.equal(a, b, 'same identities must return the cached object');
  const fresh = getDashboardTodaySummary({ ...params, lessons: [...lessons] });
  assert.notEqual(fresh, a);
  assert.equal(fresh.lessonsCount, a.lessonsCount);
  assert.equal(fresh.studentsCount, a.studentsCount);
  assert.equal(fresh.completedCount, a.completedCount);
  assert.equal(fresh.cancelledCount, a.cancelledCount);
});

check('today summary: dismissed identity change is honoured', () => {
  const base = {
    todayStr, lessons, groups, groupWeeklySessions: sessions, students,
  };
  const shown = getDashboardTodaySummary({ ...base, dismissedDashboardLessonIds: [] });
  const hidden = getDashboardTodaySummary({
    ...base, dismissedDashboardLessonIds: ['today-1'],
  });
  assert.equal(hidden.lessonsCount, shown.lessonsCount - 1);
});

// --- dashboard range cache -------------------------------------------
check('range lessons: cache hit + copy isolation + fresh equal', () => {
  const params = {
    startDateStr: iso(-7), endDateStr: iso(2), todayStr,
    lessons, groups, groupWeeklySessions: sessions, students,
  };
  const a = getDashboardLessonsForRange(params);
  const b = getDashboardLessonsForRange(params);
  assert.deepEqual(b.map((l: any) => l.id), a.map((l: any) => l.id));
  a.push({ id: 'pollution' } as any);
  const c = getDashboardLessonsForRange(params);
  assert.equal(c.some((l: any) => l.id === 'pollution'), false,
    'mutating a returned list must not pollute the cache');
  const fresh = getDashboardLessonsForRange({ ...params, lessons: [...lessons] });
  assert.deepEqual(fresh.map((l: any) => l.id), c.map((l: any) => l.id));
});

// --- pending past cache ----------------------------------------------
check('pending past: identity cache + copy isolation', () => {
  const dismissed: string[] = [];
  const a = getPendingPastLessons(lessons, todayStr, dismissed, students, groups);
  assert.deepEqual(a.map((l: any) => l.id), ['past-pending']);
  a.pop();
  const b = getPendingPastLessons(lessons, todayStr, dismissed, students, groups);
  assert.deepEqual(b.map((l: any) => l.id), ['past-pending'],
    'mutating a returned list must not pollute the cache');
  const fresh = getPendingPastLessons([...lessons], todayStr, dismissed, students, groups);
  assert.deepEqual(fresh.map((l: any) => l.id), ['past-pending']);
  const dismissedOut = getPendingPastLessons(
    lessons, todayStr, ['past-pending'], students, groups);
  assert.equal(dismissedOut.length, 0);
});

// --- homework follow-up index + traditional reuse ---------------------
const assignments: any[] = [
  { id: 'hw1', groupId: 'g1', title: 'HW1', status: 'open',
    createdAt: iso(-2), dueDate: iso(1) },
  { id: 'hw2', title: 'HW2', status: 'open', createdAt: iso(-1), dueDate: iso(2) },
  { id: 'hw-standalone', groupId: 'g2', title: 'HW3', status: 'open',
    createdAt: iso(-1), dueDate: iso(2) },
];
const submissions: any[] = [
  { id: 'sub1', assignmentId: 'hw1', studentId: 's1', status: 'submitted' },
];

check('separated lists: indexed build keeps group/private/standalone items', () => {
  const out = buildSeparatedHomeworkTrackingLists({
    lessons, groups, students, assignments, submissions, now: today,
  } as any);
  const onlineIds = out.onlineFollowUps.map((i: any) => i.assignmentId).sort();
  assert.ok(onlineIds.includes('hw1'), `hw1 missing from ${onlineIds}`);
  assert.ok(onlineIds.includes('hw-standalone'), `standalone missing from ${onlineIds}`);
  // No assignment counted twice across scopes.
  assert.equal(new Set(onlineIds).size, onlineIds.length);
});

check('online-aware: traditionalItems pass-through equals recompute', () => {
  const params = {
    lessons, groups, students, assignments, submissions, now: today,
  } as any;
  const direct = buildOnlineAwareHomeworkFollowUps(params);
  const traditionalItems = getPendingHomeworkFollowUps(lessons, groups, today);
  const viaPassThrough = buildOnlineAwareHomeworkFollowUps({
    ...params, traditionalItems,
  });
  assert.deepEqual(
    viaPassThrough.map((i: any) => `${i.scopeType}:${i.groupId}:${i.latestCompletedLesson?.id}:${i.needsFollowUpCount}`),
    direct.map((i: any) => `${i.scopeType}:${i.groupId}:${i.latestCompletedLesson?.id}:${i.needsFollowUpCount}`),
  );
});

// --- dismissed ids cache ----------------------------------------------
check('dismissed ids: mark is visible immediately despite cache', () => {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  assert.equal(isHomeworkFollowUpDismissed('hw-x'), false);
  assert.equal(isHomeworkFollowUpDismissed('hw-x'), false); // cached parse
  markHomeworkFollowUpDismissed('hw-x');
  assert.equal(isHomeworkFollowUpDismissed('hw-x'), true,
    'a dismissal write changes the raw string and must miss the cache');
  delete (globalThis as any).localStorage;
});

// --- deferred dues peek -------------------------------------------------
check('peek dues: null before compute, exact result after, null on fresh identity', () => {
  const payments: any[] = [
    { id: 'p1', studentId: 's1', groupId: 'g1', amount: 400, amountPaid: 400,
      status: 'paid', date: iso(-6), lessonIds: ['past-done'] },
  ];
  const s = [...students];
  const g = [...groups];
  const l = [...lessons];
  const p = [...payments];
  assert.equal(peekCachedDuePaymentCycles(s, g, l, p), null,
    'peek must not compute');
  const computed = selectDuePaymentCycles(s, g, l, p);
  assert.deepEqual(computed, calculateDuePaymentCycles(s, g, l, p),
    'selector result identical to direct engine');
  assert.equal(peekCachedDuePaymentCycles(s, g, l, p), computed,
    'peek after compute returns the identical cached result');
  assert.equal(peekCachedDuePaymentCycles([...s], g, l, p), null,
    'fresh input identity is a cache miss (hook defers + recomputes)');
  // Length change on the same array identity must not read stale.
  l.push({ id: 'extra', groupId: 'g1', date: iso(-2), time: '10:00', status: 'completed' });
  assert.equal(peekCachedDuePaymentCycles(s, g, l, p), null);
});

console.log(`\nhomeHangNavResume20261224: ${passed} checks passed`);
