import assert from 'node:assert/strict';
import {
  resolveLessonCycleNumber,
  getLessonSessionNumber,
  assignSessionNumberForNewLesson,
  resequenceScheduledLessonsAfterChange,
  getGroupCycleInfo,
  buildGroupCycleAnchorFields,
} from '../utils/lessonUtils';
import { Group, Lesson } from '../types';

console.log('===============================================================');
console.log('Running Session Number Unification Suite (2026-12-11)...');
console.log('===============================================================');

// Abdo's goal: "عايزين نوحد رقم الحصة" — ONE source of truth: the STORED
// lesson.sessionNumber. Every screen reads it; nothing recomputes it per
// screen; no save/sync/cancel/reschedule may move an existing number.

const makeGroup = (overrides?: Partial<Group>): Group => ({
  id: 'grp_unify_test',
  name: 'Gruppe U',
  grade: 'Grade 10',
  type: 'online',
  sessionCount: 4,
  startingSessionNumber: 1,
  paymentCycle: 'monthly',
  paymentModel: 'package',
  monthlyPackagePrice: 1200,
  scheduleDays: ['Monday', 'Thursday'],
  scheduleTime: '17:00',
  ...overrides,
} as Group);

const makeLesson = (overrides: Partial<Lesson> & { id: string; date: string }): Lesson => ({
  groupId: 'grp_unify_test',
  groupName: 'Gruppe U',
  title: 'Gruppe U Lektion',
  time: '17:00',
  durationMinutes: 60,
  type: 'online',
  grade: 'Grade 10',
  sessionNumber: 1,
  totalSessionsInPackage: 4,
  status: 'scheduled',
  paymentStatus: 'pending',
  amountDue: 300,
  amountPaid: 0,
  ...overrides,
} as Lesson);

// Four-lesson cycle, stored numbers 1-4, then next cycle starts at 1.
const cycle4 = (): Lesson[] => [
  makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
  makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2 }),
  makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
  makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 4 }),
  makeLesson({ id: 'l5', date: '2026-04-15', status: 'scheduled', sessionNumber: 1 }),
];

let passedCount = 0;
const runTest = (name: string, fn: () => void) => {
  fn();
  passedCount += 1;
  console.log(`  ✓ ${name}`);
};

// U1: stored number wins over a recomputation that disagrees.
// Abdo's example: a lesson that should be 1 showed as 4 — the engine said 4
// because three extra lessons sat before it in the passed list.
runTest('U1: stored 1 wins when the engine would say 4 (extra lessons before it)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const extra = [
    makeLesson({ id: 'x1', date: '2026-03-20', status: 'completed', sessionNumber: 2 }),
    makeLesson({ id: 'x2', date: '2026-03-23', status: 'completed', sessionNumber: 3 }),
    makeLesson({ id: 'x3', date: '2026-03-27', status: 'completed', sessionNumber: 4 }),
  ];
  const withExtras = [...extra, ...lessons];
  assert.equal(resolveLessonCycleNumber(lessons[0], withExtras, { group }).sessionNumber, 4);
  assert.equal(getLessonSessionNumber(lessons[0], withExtras, { group }), 1);
});

// U2: stored 4 wins when the engine would say 3 (one lesson missing before it).
runTest('U2: stored 4 wins when the engine would say 3 (earlier lesson missing from list)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const partial = lessons.filter(l => l.id !== 'l1');
  assert.equal(resolveLessonCycleNumber(lessons[3], partial, { group }).sessionNumber, 3);
  assert.equal(getLessonSessionNumber(lessons[3], partial, { group }), 4);
});

// U3: CANCEL COMPACTION (Abdo 2026-12-11: "لو الحصة رقم 3 اتلغت ف إللي
// بعدها هتبقى 3 بردوا مش 4") — cancelling an earlier lesson FREES its
// number: the next lesson in the same cycle takes it and the tail shifts
// down by one. The cycle boundary moves one lesson later: the 4 delivered
// sessions are now l1, l3, l4, l5 -> 1, 2, 3, 4 (l5 becomes 4, the next
// cycle starts at the lesson after it — same as the engine, TEST B).
runTest('U3: cancelling l2 shifts l3->2, l4->3, l5->4 (cancel frees the number)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().map(l => (l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l));
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group });
  assert.equal(out.find(l => l.id === 'l3')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l4')!.sessionNumber, 3);
  assert.equal(out.find(l => l.id === 'l5')!.sessionNumber, 4);
});

// U3b: compaction is idempotent — re-running the same cancel changes nothing.
runTest('U3b: re-running the same cancel leaves the compacted numbers alone', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().map(l => (l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l));
  const once = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group });
  const twice = resequenceScheduledLessonsAfterChange(once, once[1], { group });
  assert.deepEqual(
    twice.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 2], ['l4', 3], ['l5', 4]]
  );
});

// U4: deleting an earlier lesson must NOT move later numbers.
runTest('U4: deleting l1 keeps l2=2, l3=3, l4=4', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().filter(l => l.id !== 'l1');
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[0], { group });
  assert.equal(out.find(l => l.id === 'l2')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l3')!.sessionNumber, 3);
  assert.equal(out.find(l => l.id === 'l4')!.sessionNumber, 4);
});

// U5: rescheduling a lesson to a later date must NOT renumber the others.
runTest('U5: moving l1 to Apr 20 keeps every stored number', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().map(l => (l.id === 'l1' ? { ...l, date: '2026-04-20' } : l));
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[0], { group });
  assert.deepEqual(
    out.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 3], ['l4', 4], ['l5', 1]]
  );
});

// U6: cancel then UN-CANCEL returns every number to its original value:
// the cancel compacts (l3->2, l4->3, l5->4) and the un-cancel — via the
// explicit uncancelShiftUp flag from updateLesson — shifts the tail back
// up (l3->3, l4->4, l5->1) while l2 takes its old 2 back.
runTest('U6: cancel then un-cancel (with flag) restores all numbers 1,2,3,4,1', () => {
  const group = makeGroup({ sessionCount: 4 });
  const cancelled = cycle4().map(l => (l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l));
  const afterCancel = resequenceScheduledLessonsAfterChange(cancelled, cancelled[1], { group });
  assert.equal(afterCancel.find(l => l.id === 'l3')!.sessionNumber, 2);
  const restored = afterCancel.map(l => (l.id === 'l2' ? { ...l, status: 'scheduled' as const } : l));
  const afterRestore = resequenceScheduledLessonsAfterChange(restored, restored[1], { group, uncancelShiftUp: true });
  assert.deepEqual(
    afterRestore.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 3], ['l4', 4], ['l5', 1]]
  );
});

// U6b: the same restore WITHOUT the flag stays sticky — only updateLesson's
// un-cancel path passes the flag, so a stray resequence can never shift
// numbers on its own. (The restored lesson keeps its stored number; the
// tail it compacted past keeps its compacted numbers.)
runTest('U6b: restore without the un-cancel flag shifts nothing', () => {
  const group = makeGroup({ sessionCount: 4 });
  const cancelled = cycle4().map(l => (l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l));
  const afterCancel = resequenceScheduledLessonsAfterChange(cancelled, cancelled[1], { group });
  const restored = afterCancel.map(l => (l.id === 'l2' ? { ...l, status: 'scheduled' as const } : l));
  const afterRestore = resequenceScheduledLessonsAfterChange(restored, restored[1], { group });
  assert.deepEqual(
    afterRestore.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 2], ['l4', 3], ['l5', 4]]
  );
});

// U7: a manual anchor correction sticks through a resequence whose list lost
// the anchor lesson (the old silent fallback to the starting formula).
runTest('U7: manual anchor survives resequence with the anchor lesson missing from the list', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const anchorFields = buildGroupCycleAnchorFields(lessons[3], 4, lessons, { group });
  const anchoredGroup = { ...group, ...anchorFields };
  // Resequence a list that does NOT contain the anchor lesson l4 at all.
  const withoutAnchor = lessons.filter(l => l.id !== 'l4');
  const out = resequenceScheduledLessonsAfterChange(withoutAnchor, withoutAnchor[1], { group: anchoredGroup });
  assert.equal(out.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(out.find(l => l.id === 'l2')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l3')!.sessionNumber, 3);
  assert.equal(out.find(l => l.id === 'l5')!.sessionNumber, 1);
});

// U8: a lesson with NO stored number gets one continuing the sequence;
// the wrap 4 -> 1 works.
runTest('U8: new lesson after stored 4 gets 1; new lesson after stored 1 gets 2', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const afterL4 = makeLesson({ id: 'n1', date: '2026-04-13', status: 'scheduled', sessionNumber: 0 });
  assert.equal(assignSessionNumberForNewLesson(afterL4, [...lessons, afterL4], { group }), 1);
  const afterL5 = makeLesson({ id: 'n2', date: '2026-04-18', status: 'scheduled', sessionNumber: 0 });
  assert.equal(assignSessionNumberForNewLesson(afterL5, [...lessons, afterL5], { group }), 2);
});

// U9: a backfilled lesson fills the gap (stored 1,2,4 -> gets 3).
runTest('U9: backfilled lesson between stored 2 and 4 gets 3', () => {
  const group = makeGroup({ sessionCount: 8 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'a', date: '2026-04-01', status: 'completed', sessionNumber: 1, totalSessionsInPackage: 8 }),
    makeLesson({ id: 'b', date: '2026-04-04', status: 'completed', sessionNumber: 2, totalSessionsInPackage: 8 }),
    makeLesson({ id: 'c', date: '2026-04-11', status: 'scheduled', sessionNumber: 4, totalSessionsInPackage: 8 }),
  ];
  const backfill = makeLesson({ id: 'd', date: '2026-04-08', status: 'scheduled', sessionNumber: 0, totalSessionsInPackage: 8 });
  assert.equal(assignSessionNumberForNewLesson(backfill, [...lessons, backfill], { group }), 3);
});

// U10: resequence fills a missing number without touching the others.
runTest('U10: resequence assigns a missing number and leaves stored ones alone', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const missing = makeLesson({ id: 'n3', date: '2026-04-18', status: 'scheduled', sessionNumber: 0 });
  const out = resequenceScheduledLessonsAfterChange([...lessons, missing], missing, { group });
  assert.equal(out.find(l => l.id === 'n3')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l4')!.sessionNumber, 4);
  assert.equal(out.find(l => l.id === 'l5')!.sessionNumber, 1);
});

// U11: the group header uses the STORED number of the upcoming lesson,
// even when the engine would compute a different one from a partial list.
runTest('U11: getGroupCycleInfo shows stored 2 for upcoming l2 on a partial list', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const partial = lessons.filter(l => l.id !== 'l1');
  const info = getGroupCycleInfo(group, partial, 'de');
  assert.equal(info.currentSessionNumber, 2);
  assert.equal(info.label, 'Sitzung 2 von 4');
});

// U12: per-lesson groups always show 1.
runTest('U12: per-lesson group lesson shows 1 regardless of stored number', () => {
  const group = makeGroup({ sessionCount: 1, paymentCycle: 'per_lesson', paymentModel: 'per_session' });
  const lesson = makeLesson({ id: 'p1', date: '2026-04-01', status: 'scheduled', sessionNumber: 3, totalSessionsInPackage: 1 });
  assert.equal(getLessonSessionNumber(lesson, [lesson], { group }), 1);
});

// U13: a lesson with no stored number and no list falls back to the engine.
runTest('U13: missing number with no list falls back to starting number', () => {
  const group = makeGroup({ sessionCount: 4, startingSessionNumber: 3 });
  const lesson = makeLesson({ id: 'q1', date: '2026-04-01', status: 'scheduled', sessionNumber: 0 });
  assert.equal(getLessonSessionNumber(lesson, [], { group }), 3);
});

// U14: the ONE exception to stickiness — an explicit manual correction
// (setLessonSessionNumberAnchor) re-derives the anchor lesson AND the tail
// after it, so the teacher's correction visibly follows through. Lessons
// BEFORE the anchor are never touched.
runTest('U14: manual anchor re-derives the tail (l2->1 makes l3=2, l4=3); l1 before the anchor stays 1', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const anchorFields = buildGroupCycleAnchorFields(lessons[1], 1, lessons, { group });
  const anchoredGroup = { ...group, ...anchorFields };
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], {
    group: anchoredGroup,
    rederiveFromAnchor: true,
  });
  assert.equal(out.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(out.find(l => l.id === 'l2')!.sessionNumber, 1);
  assert.equal(out.find(l => l.id === 'l3')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l4')!.sessionNumber, 3);
  assert.equal(out.find(l => l.id === 'l5')!.sessionNumber, 4);
});

// U15: the same anchor input WITHOUT rederive stays sticky — automatic
// callers never get the tail rewrite.
runTest('U15: same anchor, no rederive flag: every stored number stays put', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4();
  const anchorFields = buildGroupCycleAnchorFields(lessons[1], 1, lessons, { group });
  const anchoredGroup = { ...group, ...anchorFields };
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group: anchoredGroup });
  assert.deepEqual(
    out.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 3], ['l4', 4], ['l5', 1]]
  );
});

// U16: Abdo's exact example — lesson 3 cancelled, the next one becomes 3.
// With only l1..l4 in the list there is no next cycle after it, so the
// compacted tail is just l4 -> 3.
runTest('U16: cancelling l3 (Abdo\'s example) makes l4 become 3', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().slice(0, 4).map(l => (l.id === 'l3' ? { ...l, status: 'cancelled' as const } : l));
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[2], { group });
  assert.equal(out.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(out.find(l => l.id === 'l2')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l4')!.sessionNumber, 3);
});

// U17: cancelling the FIRST lesson of a cycle shifts the whole tail down,
// and the next cycle's first lesson is pulled into this cycle as 4 (a
// cycle is 4 DELIVERED sessions — the boundary moves one lesson later).
runTest('U17: cancelling l1 shifts l2->1, l3->2, l4->3, l5->4', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().map(l => (l.id === 'l1' ? { ...l, status: 'cancelled' as const } : l));
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[0], { group });
  assert.deepEqual(
    out.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 1], ['l3', 2], ['l4', 3], ['l5', 4]]
  );
});

// U18: cancelling the LAST lesson of a cycle still pulls the next lesson
// in: l5 was the next cycle's 1, it becomes this cycle's 4.
runTest('U18: cancelling l4 (last of cycle) pulls l5 in as 4', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().map(l => (l.id === 'l4' ? { ...l, status: 'cancelled' as const } : l));
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[3], { group });
  assert.deepEqual(
    out.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 3], ['l4', 4], ['l5', 4]]
  );
});

// U19: two consecutive cancels compact twice — the active lessons end up
// numbered 1, 2 in order, with no gap.
runTest('U19: cancelling l2 then l3 leaves active lessons numbered 1, 2', () => {
  const group = makeGroup({ sessionCount: 4 });
  const first = cycle4().map(l => (l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l));
  const afterFirst = resequenceScheduledLessonsAfterChange(first, first[1], { group });
  assert.equal(afterFirst.find(l => l.id === 'l4')!.sessionNumber, 3);
  const second = afterFirst.map(l => (l.id === 'l3' ? { ...l, status: 'cancelled' as const } : l));
  const afterSecond = resequenceScheduledLessonsAfterChange(second, second[2], { group });
  assert.equal(afterSecond.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(afterSecond.find(l => l.id === 'l4')!.sessionNumber, 2);
  assert.equal(afterSecond.find(l => l.id === 'l5')!.sessionNumber, 3);
});

// U20: cancelling with a LATER cancelled lesson already in the cycle still
// compacts only the active tail — the already-cancelled lesson keeps its
// stored number and never re-enters the sequence.
runTest('U20: cancel l2 when l4 is already cancelled: l3->2, l5->3', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons = cycle4().map(l =>
    l.id === 'l4' ? { ...l, status: 'cancelled' as const } :
    l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l
  );
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group });
  assert.equal(out.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(out.find(l => l.id === 'l3')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'l5')!.sessionNumber, 3);
});

// U21: pruned history (the cycle-start lesson is missing from the list) —
// the (cycleStart, activeBefore) pair is invariant to where the chain
// breaks, so the numbers still come out right: l3->2, l4->3, and l5 (the
// 4th delivered session) becomes 4.
runTest('U21: cancel l2 on a pruned list (l1 missing): l3->2, l4->3, l5->4', () => {
  const group = makeGroup({ sessionCount: 4 });
  const pruned = cycle4()
    .filter(l => l.id !== 'l1')
    .map(l => (l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l));
  const out = resequenceScheduledLessonsAfterChange(pruned, pruned[0], { group });
  assert.deepEqual(
    out.map(l => [l.id, l.sessionNumber]),
    [['l2', 2], ['l3', 2], ['l4', 3], ['l5', 4]]
  );
});

// U22: a cycle that starts at 3 (wrapping 3, 4, 1, 2) — cancelling the 4
// shifts the wrapped tail: 1->4, 2->1, and the next lesson (old cycle-2
// #1, stored 3) becomes this cycle's 4th delivered session -> 2.
runTest('U22: start-at-3 cycle, cancelling the 4 shifts 1->4, 2->1, next->2', () => {
  const group = makeGroup({ sessionCount: 4, startingSessionNumber: 3 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'w1', date: '2026-04-01', status: 'completed', sessionNumber: 3 }),
    makeLesson({ id: 'w2', date: '2026-04-04', status: 'cancelled', sessionNumber: 4 }),
    makeLesson({ id: 'w3', date: '2026-04-08', status: 'scheduled', sessionNumber: 1 }),
    makeLesson({ id: 'w4', date: '2026-04-11', status: 'scheduled', sessionNumber: 2 }),
    makeLesson({ id: 'w5', date: '2026-04-15', status: 'scheduled', sessionNumber: 3 }),
  ];
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group });
  assert.equal(out.find(l => l.id === 'w1')!.sessionNumber, 3);
  assert.equal(out.find(l => l.id === 'w3')!.sessionNumber, 4);
  assert.equal(out.find(l => l.id === 'w4')!.sessionNumber, 1);
  assert.equal(out.find(l => l.id === 'w5')!.sessionNumber, 2);
});

// U23: a private (1:1) student's lessons compact on cancel exactly like a
// group's — same rule, student scope instead of group scope.
runTest('U23: private student cancel compacts the tail (pl3->2, pl4->3)', () => {
  const student = { id: 'st_private_1', name: 'سارة علي', paymentPlan: 'package', bundleSize: 4 };
  const mk = (id: string, date: string, n: number, status: Lesson['status']): Lesson => ({
    groupId: undefined,
    groupName: undefined,
    studentId: 'st_private_1',
    studentName: 'سارة علي',
    title: 'Private',
    time: '17:00',
    durationMinutes: 60,
    type: 'online',
    grade: 'Grade 10',
    sessionNumber: n,
    totalSessionsInPackage: 4,
    status,
    paymentStatus: 'pending',
    amountDue: 300,
    amountPaid: 0,
    date,
    id,
  } as Lesson);
  const lessons = [
    mk('pl1', '2026-04-01', 1, 'completed'),
    mk('pl2', '2026-04-04', 2, 'cancelled'),
    mk('pl3', '2026-04-08', 3, 'scheduled'),
    mk('pl4', '2026-04-11', 4, 'scheduled'),
  ];
  const out = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { student });
  assert.equal(out.find(l => l.id === 'pl3')!.sessionNumber, 2);
  assert.equal(out.find(l => l.id === 'pl4')!.sessionNumber, 3);
});

// U24: un-cancelling l4 pulls l5 back out: the cancel made l5 the 4th
// delivered session (4), the un-cancel returns it to 1.
runTest('U24: un-cancelling l4 shifts l5 back from 4 to 1', () => {
  const group = makeGroup({ sessionCount: 4 });
  const cancelled = cycle4().map(l => (l.id === 'l4' ? { ...l, status: 'cancelled' as const } : l));
  const afterCancel = resequenceScheduledLessonsAfterChange(cancelled, cancelled[3], { group });
  assert.equal(afterCancel.find(l => l.id === 'l5')!.sessionNumber, 4);
  const restored = afterCancel.map(l => (l.id === 'l4' ? { ...l, status: 'scheduled' as const } : l));
  const afterRestore = resequenceScheduledLessonsAfterChange(restored, restored[3], { group, uncancelShiftUp: true });
  assert.deepEqual(
    afterRestore.map(l => [l.id, l.sessionNumber]),
    [['l1', 1], ['l2', 2], ['l3', 3], ['l4', 4], ['l5', 1]]
  );
});

console.log(`\n✅ All Session Number Unification Tests Passed! (${passedCount} tests)`);
