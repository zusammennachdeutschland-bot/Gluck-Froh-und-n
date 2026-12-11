import assert from 'node:assert/strict';
import {
  resolveLessonCycleNumber,
  calculateSequentialSessionNumber,
  getLessonSessionNumber,
  resequenceScheduledLessonsAfterChange,
  getGroupCycleInfo,
  computeStartingSessionNumberForTargetLesson,
  buildGroupCycleAnchorFields,
  compareLessonsChronologically,
  shouldShowLessonPaymentCollection,
  shouldRetainLessonInActiveWindow,
} from '../utils/lessonUtils';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils';
import { Group, Lesson, Student } from '../types';

console.log('===============================================================');
console.log('Running Unified Lesson Cycle Numbering Suite (Tests A - T)...');
console.log('===============================================================');

const makeGroup = (overrides?: Partial<Group>): Group => ({
  id: 'grp_cycle_test',
  name: 'Gruppe B1',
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
  groupId: 'grp_cycle_test',
  groupName: 'Gruppe B1',
  title: 'Gruppe B1 Lektion',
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

let passedCount = 0;
const runTest = (name: string, fn: () => void) => {
  fn();
  passedCount += 1;
  console.log(`  ✓ ${name}`);
};

// TEST A: Basic 4-lesson cycle
runTest('TEST A: Basic 4-lesson cycle (1, 2, 3, 4)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 4 }),
  ];

  const nums = lessons.map(l => resolveLessonCycleNumber(l, lessons, { group }).sessionNumber);
  assert.deepEqual(nums, [1, 2, 3, 4]);
});

// TEST B: Cancelled lesson in the middle
runTest('TEST B: Cancelled lesson in the middle is excluded and subsequent lessons shift (1, excluded, 2, 3, 4)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'cancelled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 4 }),
    makeLesson({ id: 'l5', date: '2026-04-15', status: 'scheduled', sessionNumber: 1 }),
  ];

  const r1 = resolveLessonCycleNumber(lessons[0], lessons, { group });
  const r2 = resolveLessonCycleNumber(lessons[1], lessons, { group });
  const r3 = resolveLessonCycleNumber(lessons[2], lessons, { group });
  const r4 = resolveLessonCycleNumber(lessons[3], lessons, { group });
  const r5 = resolveLessonCycleNumber(lessons[4], lessons, { group });

  assert.equal(r1.sessionNumber, 1);
  assert.equal(r2.isExcluded, true);
  assert.equal(r2.sessionNumber, 0);
  assert.equal(r3.sessionNumber, 2, 'Lesson 3 must be Session 2 after Lesson 2 is cancelled');
  assert.equal(r4.sessionNumber, 3, 'Lesson 4 must be Session 3 after Lesson 2 is cancelled');
  assert.equal(r5.sessionNumber, 4, 'Lesson 5 must be Session 4 after Lesson 2 is cancelled');

  // CANCEL COMPACTION (Abdo 2026-12-11): the STORED numbers now agree with
  // the resolver — cancelling l2 frees its number, so l3 takes 2, l4 takes
  // 3, and l5 (the next cycle's 1) is pulled into this cycle as 4. The
  // stored number is still the single source of truth; it is the cancel
  // itself that rewrites it, not a per-screen recomputation.
  const resequenced = resequenceScheduledLessonsAfterChange(lessons, lessons[1], { group });
  assert.equal(resequenced.find(l => l.id === 'l3')!.sessionNumber, 2);
  assert.equal(resequenced.find(l => l.id === 'l4')!.sessionNumber, 3);
  assert.equal(resequenced.find(l => l.id === 'l5')!.sessionNumber, 4);
});

// TEST C: Multiple cancelled lessons
runTest('TEST C: Multiple consecutive cancelled lessons never consume cycle numbers', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'cancelled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'cancelled', sessionNumber: 3 }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 4 }),
  ];

  assert.equal(resolveLessonCycleNumber(lessons[0], lessons, { group }).sessionNumber, 1);
  assert.equal(resolveLessonCycleNumber(lessons[1], lessons, { group }).isExcluded, true);
  assert.equal(resolveLessonCycleNumber(lessons[2], lessons, { group }).isExcluded, true);
  assert.equal(resolveLessonCycleNumber(lessons[3], lessons, { group }).sessionNumber, 2, 'Lesson 4 must be Session 2');
});

// TEST D: Cancelled first lesson
runTest('TEST D: Cancelled first lesson is excluded; Lesson 2 becomes #1 and Lesson 3 becomes #2', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'cancelled', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
  ];

  assert.equal(resolveLessonCycleNumber(lessons[0], lessons, { group }).isExcluded, true);
  assert.equal(resolveLessonCycleNumber(lessons[1], lessons, { group }).sessionNumber, 1);
  assert.equal(resolveLessonCycleNumber(lessons[2], lessons, { group }).sessionNumber, 2);
});

// TEST E: Un-cancelling a cancelled lesson
runTest('TEST E: Un-cancelling a cancelled lesson shifts the tail back (1, 2, 3)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const beforeCancel: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
  ];

  // Cancel l2: the tail compacts (l3 takes 2).
  const cancelledState = beforeCancel.map(l =>
    l.id === 'l2' ? { ...l, status: 'cancelled' as const } : l
  );
  const afterCancel = resequenceScheduledLessonsAfterChange(
    cancelledState,
    cancelledState.find(l => l.id === 'l2'),
    { group }
  );
  assert.equal(afterCancel.find(l => l.id === 'l3')!.sessionNumber, 2);
  assert.equal(resolveLessonCycleNumber(afterCancel[2], afterCancel, { group }).sessionNumber, 2);

  // Un-cancel l2 back to scheduled (via updateLesson's uncancelShiftUp
  // flag): l2 takes its old 2 back and l3 shifts back up to 3.
  const uncancelledState = afterCancel.map(l =>
    l.id === 'l2' ? { ...l, status: 'scheduled' as const } : l
  );
  const resequenced = resequenceScheduledLessonsAfterChange(
    uncancelledState,
    uncancelledState.find(l => l.id === 'l2'),
    { group, uncancelShiftUp: true }
  );

  assert.equal(resequenced.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(resequenced.find(l => l.id === 'l2')!.sessionNumber, 2);
  assert.equal(resequenced.find(l => l.id === 'l3')!.sessionNumber, 3);
});

// TEST F: Deleting a scheduled lesson
runTest('TEST F: Soft-deleting Lesson 2 keeps Lesson 3 at #3 and Lesson 4 at #4 (sticky)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const initial: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2, deleted: true }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 4 }),
  ];

  const afterDelete = resequenceScheduledLessonsAfterChange(initial, initial[1], { group });
  assert.equal(afterDelete.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(afterDelete.find(l => l.id === 'l3')!.sessionNumber, 3);
  assert.equal(afterDelete.find(l => l.id === 'l4')!.sessionNumber, 4);
});

// TEST G: Restoring a soft-deleted lesson
runTest('TEST G: Restoring soft-deleted Lesson 2 keeps every stored number (1, 2, 3, 4)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const deletedState: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2, deleted: true }),
    // UNIFIED numbering (2026-12-11): deleting l2 never rewrote l3/l4.
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 4 }),
  ];

  const restoredState = deletedState.map(l => (l.id === 'l2' ? { ...l, deleted: false } : l));
  const afterRestore = resequenceScheduledLessonsAfterChange(
    restoredState,
    restoredState.find(l => l.id === 'l2'),
    { group }
  );

  assert.equal(afterRestore.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(afterRestore.find(l => l.id === 'l2')!.sessionNumber, 2);
  assert.equal(afterRestore.find(l => l.id === 'l3')!.sessionNumber, 3);
  assert.equal(afterRestore.find(l => l.id === 'l4')!.sessionNumber, 4);
});

// TEST H: Cycle rollover
runTest('TEST H: 8 active lessons in a 4-session cycle roll over cleanly (1, 2, 3, 4, 1, 2, 3, 4)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const dates = [
    '2026-04-01', '2026-04-04', '2026-04-08', '2026-04-11',
    '2026-04-15', '2026-04-18', '2026-04-22', '2026-04-25',
  ];
  const lessons = dates.map((date, idx) =>
    makeLesson({ id: `l_${idx + 1}`, date, status: idx < 4 ? 'completed' : 'scheduled' })
  );

  const resolutions = lessons.map(l => resolveLessonCycleNumber(l, lessons, { group }));
  assert.deepEqual(
    resolutions.map(r => r.sessionNumber),
    [1, 2, 3, 4, 1, 2, 3, 4]
  );
  assert.deepEqual(
    resolutions.map(r => r.cycleIndex),
    [0, 0, 0, 0, 1, 1, 1, 1]
  );
});

// TEST I: Cycle rollover with cancelled lesson
runTest('TEST I: Cycle rollover with 1 cancelled lesson in Cycle 1 makes the 5th active lesson #1 of Cycle 2', () => {
  const group = makeGroup({ sessionCount: 4 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed' }), // active #1 (1/4, cycle 0)
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'cancelled' }), // excluded
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'completed' }), // active #2 (2/4, cycle 0)
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'completed' }), // active #3 (3/4, cycle 0)
    makeLesson({ id: 'l5', date: '2026-04-15', status: 'completed' }), // active #4 (4/4, cycle 0)
    makeLesson({ id: 'l6', date: '2026-04-18', status: 'scheduled' }), // active #5 (1/4, cycle 1)
  ];

  const r5 = resolveLessonCycleNumber(lessons[4], lessons, { group });
  const r6 = resolveLessonCycleNumber(lessons[5], lessons, { group });

  assert.equal(r5.sessionNumber, 4);
  assert.equal(r5.cycleIndex, 0);
  assert.equal(r6.sessionNumber, 1, '5th active lesson (l6) must roll over to Session 1 of Cycle 2');
  assert.equal(r6.cycleIndex, 1);
});

// TEST J: Custom startingSessionNumber
runTest('TEST J: Group with sessionCount = 4 and startingSessionNumber = 3 numbers lessons 3, 4, 1, 2', () => {
  const group = makeGroup({ sessionCount: 4, startingSessionNumber: 3 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed' }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled' }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled' }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled' }),
  ];

  const nums = lessons.map(l => resolveLessonCycleNumber(l, lessons, { group }).sessionNumber);
  assert.deepEqual(nums, [3, 4, 1, 2]);
});

// TEST K: Cross-modal consistency
runTest('TEST K: LessonReminderModal, ArabicParentReportModal, ParentSummaryModal and the group badge all show the same STORED Session 2 of 4', () => {
  const group = makeGroup({ sessionCount: 4, startingSessionNumber: 1 });
  const student: Student = {
    id: 'st_cross_modal',
    name: 'يوسف أحمد',
    groupId: group.id,
    grade: 'Grade 10',
    parentName: 'أحمد',
    parentPhone: '01000000000',
    studentPhone: '01100000000',
    joinedDate: '2026-01-01',
    documents: [],
  };

  // CANCEL COMPACTION (Abdo 2026-12-11): l2 was cancelled, so the tail
  // compacted — l3 stores 2 and l4 stores 3. Every screen reads the
  // STORED number via getLessonSessionNumber, so they all agree on 2.
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'cancelled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 2 }),
    makeLesson({ id: 'l4', date: '2026-04-11', status: 'scheduled', sessionNumber: 3 }),
  ];

  const targetLesson = lessons[2]; // l3
  const ctx = { group, student, students: [student] };

  // 1. LessonReminderModal resolution
  const reminderRes = getLessonSessionNumber(targetLesson, lessons, ctx);

  // 2. ArabicParentReportModal resolution
  const arabicReportRes = getLessonSessionNumber(targetLesson, lessons, ctx);

  // 3. ParentSummaryModal resolution
  const parentSummaryRes = getLessonSessionNumber(targetLesson, lessons, ctx);

  // 4. GroupCycleInfo badge resolution
  const groupBadgeRes = getGroupCycleInfo(group, lessons, 'ar');

  assert.equal(reminderRes, 2);
  assert.equal(arabicReportRes, 2);
  assert.equal(parentSummaryRes, 2);
  assert.equal(groupBadgeRes.currentSessionNumber, 2);
  assert.equal(groupBadgeRes.label, 'الحصة 2 من 4');
});

// TEST L: Stored sessionNumber is the truth — except a CANCEL rewrites it.
// A legacy state (lesson 3 still stores 3 although lesson 2 was cancelled
// before the compaction fix shipped) is NOT silently repaired by an
// unrelated resequence — but a resequence triggered BY that cancel does
// compact it to 2, which is Abdo's rule.
runTest('TEST L: legacy un-compacted numbers stay put on unrelated resequences, but the cancel itself compacts them to 2', () => {
  const group = makeGroup({ sessionCount: 4 });
  const staleLessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'cancelled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
  ];

  // Direct calculation ignores the stored number and returns 2 — it is only
  // the fallback for lessons with NO stored number (see getLessonSessionNumber).
  assert.equal(calculateSequentialSessionNumber(staleLessons[2], staleLessons, { group }), 2);
  assert.equal(resolveLessonCycleNumber(staleLessons[2], staleLessons, { group }).sessionNumber, 2);
  assert.equal(getLessonSessionNumber(staleLessons[2], staleLessons, { group }), 3);

  // An unrelated resequence (changed lesson = l3 itself, e.g. a reschedule)
  // must NOT overwrite the stored number.
  const untouched = resequenceScheduledLessonsAfterChange(staleLessons, staleLessons[2], { group });
  assert.equal(untouched.find(l => l.id === 'l3')!.sessionNumber, 3);

  // But the cancel itself compacts: re-running the resequence with the
  // cancelled l2 as the changed lesson moves l3 to 2.
  const compacted = resequenceScheduledLessonsAfterChange(staleLessons, staleLessons[1], { group });
  assert.equal(compacted.find(l => l.id === 'l3')!.sessionNumber, 2);
});

// TEST M: Per-lesson group
runTest('TEST M: Per-lesson group (isGroupPerLesson) always resolves Session 1 of 1', () => {
  const perLessonGroup = makeGroup({
    sessionCount: 1,
    paymentCycle: 'per_lesson',
    paymentModel: 'per_session',
  });
  const lessons: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1, totalSessionsInPackage: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 4, totalSessionsInPackage: 4 }),
  ];

  const res = resolveLessonCycleNumber(lessons[1], lessons, { group: perLessonGroup });
  assert.equal(res.isPerLesson, true);
  assert.equal(res.sessionNumber, 1);
  assert.equal(res.totalCycleSessions, 1);
});

// TEST N: Individual student lessons without group
runTest('TEST N: Individual student lessons without a group follow the exact same cycle & cancellation rules', () => {
  const privateStudent = {
    id: 'st_private_1',
    name: 'سارة علي',
    paymentPlan: 'package',
    bundleSize: 4,
  };

  const privateLessons: Lesson[] = [
    makeLesson({ id: 'pl1', groupId: undefined, groupName: undefined, studentId: 'st_private_1', studentName: 'سارة علي', date: '2026-04-01', status: 'completed', sessionNumber: 1, totalSessionsInPackage: 4 }),
    makeLesson({ id: 'pl2', groupId: undefined, groupName: undefined, studentId: 'st_private_1', studentName: 'سارة علي', date: '2026-04-04', status: 'cancelled', sessionNumber: 2, totalSessionsInPackage: 4 }),
    makeLesson({ id: 'pl3', groupId: undefined, groupName: undefined, studentId: 'st_private_1', studentName: 'سارة علي', date: '2026-04-08', status: 'scheduled', sessionNumber: 3, totalSessionsInPackage: 4 }),
    makeLesson({ id: 'pl4', groupId: undefined, groupName: undefined, studentId: 'st_private_1', studentName: 'سارة علي', date: '2026-04-11', status: 'scheduled', sessionNumber: 4, totalSessionsInPackage: 4 }),
  ];

  assert.equal(resolveLessonCycleNumber(privateLessons[0], privateLessons, { student: privateStudent }).sessionNumber, 1);
  assert.equal(resolveLessonCycleNumber(privateLessons[1], privateLessons, { student: privateStudent }).isExcluded, true);
  assert.equal(resolveLessonCycleNumber(privateLessons[2], privateLessons, { student: privateStudent }).sessionNumber, 2);
  assert.equal(resolveLessonCycleNumber(privateLessons[3], privateLessons, { student: privateStudent }).sessionNumber, 3);
});

// TEST O: Rescheduling a lesson date/time
runTest('TEST O: Rescheduling a lesson to a later date keeps every stored number (sticky)', () => {
  const group = makeGroup({ sessionCount: 4 });
  const initial: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-04-01', status: 'completed', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-04-04', status: 'scheduled', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-04-08', status: 'scheduled', sessionNumber: 3 }),
  ];

  // Move l2 from 2026-04-04 to 2026-04-15 (after l3)
  const moved = initial.map(l => (l.id === 'l2' ? { ...l, date: '2026-04-15' } : l));
  const resequenced = resequenceScheduledLessonsAfterChange(moved, moved.find(l => l.id === 'l2'), { group });

  assert.equal(resequenced.find(l => l.id === 'l1')!.sessionNumber, 1);
  assert.equal(resequenced.find(l => l.id === 'l3')!.sessionNumber, 3, 'l3 keeps stored #3 after l2 moves later');
  assert.equal(resequenced.find(l => l.id === 'l2')!.sessionNumber, 2, 'Rescheduled l2 keeps stored #2');
});

// TEST P: Two lessons on the same date (different times + identical time tie-breaking)
runTest('TEST P: Two lessons on the same date (10:00 and 18:00, plus identical time tie-breaker) are ordered deterministically', () => {
  const group = makeGroup({ sessionCount: 4 });
  const sameDayLessons: Lesson[] = [
    makeLesson({ id: 'l_evening', date: '2026-04-10', time: '18:00', status: 'scheduled' }),
    makeLesson({ id: 'l_morning', date: '2026-04-10', time: '10:00', status: 'completed' }),
    makeLesson({ id: 'l_tie_b', date: '2026-04-12', time: '15:00', status: 'scheduled' }),
    makeLesson({ id: 'l_tie_a', date: '2026-04-12', time: '15:00', status: 'scheduled' }),
  ];

  assert.equal(resolveLessonCycleNumber(sameDayLessons[1], sameDayLessons, { group }).sessionNumber, 1, '10:00 lesson must be #1');
  assert.equal(resolveLessonCycleNumber(sameDayLessons[0], sameDayLessons, { group }).sessionNumber, 2, '18:00 lesson must be #2');
  assert.equal(resolveLessonCycleNumber(sameDayLessons[3], sameDayLessons, { group }).sessionNumber, 3, 'l_tie_a must be #3 deterministically');
  assert.equal(resolveLessonCycleNumber(sameDayLessons[2], sameDayLessons, { group }).sessionNumber, 4, 'l_tie_b must be #4 deterministically');

  // Verify manual adjustment anchoring helper (computeStartingSessionNumberForTargetLesson)
  const newStart = computeStartingSessionNumberForTargetLesson(sameDayLessons[0], 4, sameDayLessons, { group });
  const updatedGroup = { ...group, startingSessionNumber: newStart };
  assert.equal(
    resolveLessonCycleNumber(sameDayLessons[0], sameDayLessons, { group: updatedGroup }).sessionNumber,
    4,
    'Manual session override on 2nd lesson to 4 must anchor group startingSessionNumber so it resolves to 4'
  );
  assert.equal(
    resolveLessonCycleNumber(sameDayLessons[3], sameDayLessons, { group: updatedGroup }).sessionNumber,
    1,
    'Subsequent 3rd lesson must roll over to 1 after manual override'
  );
  assert.ok(compareLessonsChronologically(sameDayLessons[1], sameDayLessons[0]) < 0);
});

// TEST Q: LessonControlModal payment collection visibility rules
runTest('TEST Q: Payment collection is hidden mid-cycle (Sessions 1-3 of 4) and shown only for per-session or completed cycle (Session 4 of 4)', () => {
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: false, currentSessionNumber: 1, cycleTotalSessions: 4 }),
    false
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: false, currentSessionNumber: 2, cycleTotalSessions: 4 }),
    false
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: false, currentSessionNumber: 3, cycleTotalSessions: 4 }),
    false
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: false, currentSessionNumber: 4, cycleTotalSessions: 4 }),
    true
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: true, currentSessionNumber: 1, cycleTotalSessions: 1 }),
    true
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: false, currentSessionNumber: 4, cycleTotalSessions: 8 }),
    false
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: false, isPerLessonGroup: false, currentSessionNumber: 8, cycleTotalSessions: 8 }),
    true
  );
  assert.equal(
    shouldShowLessonPaymentCollection({ isQuick: true, isPerLessonGroup: false, currentSessionNumber: 1, cycleTotalSessions: 4 }),
    true
  );
});

// TEST R: Cycle Anchor guarantees 100% immunity to 60-day RAM window pruning & historical deletions/insertions
runTest('TEST R: Corrected stored numbers never drift when older paid lessons are pruned or edited', () => {
  const baseGroup = makeGroup({ sessionCount: 4 });
  // UNIFIED numbering (2026-12-11): the teacher anchored l6 to #1, and the
  // anchor setter wrote the corrected STORED numbers (l6=1, l7=2, l8=3).
  // The anchor fields remain as the resolver fallback for missing numbers.
  const fullHistory: Lesson[] = [
    makeLesson({ id: 'l1', date: '2026-01-05', status: 'completed', paymentStatus: 'paid', sessionNumber: 1 }),
    makeLesson({ id: 'l2', date: '2026-01-12', status: 'completed', paymentStatus: 'paid', sessionNumber: 2 }),
    makeLesson({ id: 'l3', date: '2026-01-19', status: 'completed', paymentStatus: 'paid', sessionNumber: 3 }),
    makeLesson({ id: 'l4', date: '2026-01-26', status: 'completed', paymentStatus: 'paid', sessionNumber: 4 }),
    makeLesson({ id: 'l5', date: '2026-02-02', status: 'completed', paymentStatus: 'paid', sessionNumber: 1 }),
    makeLesson({ id: 'l6', date: '2026-04-06', status: 'completed', paymentStatus: 'pending', sessionNumber: 1 }),
    makeLesson({ id: 'l7', date: '2026-04-13', status: 'scheduled', paymentStatus: 'pending', sessionNumber: 2 }),
    makeLesson({ id: 'l8', date: '2026-04-20', status: 'scheduled', paymentStatus: 'pending', sessionNumber: 3 }),
  ];

  // The anchor still makes the resolver agree with the stored numbers.
  const anchorFields = buildGroupCycleAnchorFields(fullHistory[5], 1, fullHistory, { group: baseGroup });
  const anchoredGroup: Group = { ...baseGroup, ...anchorFields };

  assert.equal(resolveLessonCycleNumber(fullHistory[5], fullHistory, { group: anchoredGroup }).sessionNumber, 1);
  assert.equal(resolveLessonCycleNumber(fullHistory[6], fullHistory, { group: anchoredGroup }).sessionNumber, 2);
  assert.equal(resolveLessonCycleNumber(fullHistory[7], fullHistory, { group: anchoredGroup }).sessionNumber, 3);

  // Drop 1, 2, 3, or 5 older paid lessons from the front (simulating 60-day RAM window eviction!)
  for (const dropCount of [1, 2, 3, 5]) {
    const pruned = fullHistory.slice(dropCount);
    assert.equal(
      getLessonSessionNumber(fullHistory[5], pruned, { group: anchoredGroup }),
      1,
      `Anchored lesson l6 must stay #1 after dropping ${dropCount} older lessons`
    );
    assert.equal(
      getLessonSessionNumber(fullHistory[6], pruned, { group: anchoredGroup }),
      2,
      `Next lesson l7 must stay #2 after dropping ${dropCount} older lessons`
    );
    assert.equal(
      getLessonSessionNumber(fullHistory[7], pruned, { group: anchoredGroup }),
      3,
      `Subsequent lesson l8 must stay #3 after dropping ${dropCount} older lessons`
    );
    assert.equal(
      getGroupCycleInfo(anchoredGroup, pruned, 'en').currentSessionNumber,
      2,
      `getGroupCycleInfo must still report #2 (next scheduled l7) after dropping ${dropCount} older lessons`
    );
  }

  // Also insert an extra historical lesson before the anchor -> must NOT shift l6/l7/l8!
  const withBackdated: Lesson[] = [
    makeLesson({ id: 'l0_backdated', date: '2025-12-29', status: 'completed', paymentStatus: 'paid', sessionNumber: 1 }),
    ...fullHistory,
  ];
  assert.equal(getLessonSessionNumber(fullHistory[5], withBackdated, { group: anchoredGroup }), 1);
  assert.equal(getLessonSessionNumber(fullHistory[6], withBackdated, { group: anchoredGroup }), 2);
});

// TEST S: Cancelling the anchored lesson shifts cleanly to next chronological lesson + anchor retention past 60 days
runTest('TEST S: Cancelling anchored lesson preserves cycle progression & active window retains anchor lesson past 60 days', () => {
  const baseGroup = makeGroup({ sessionCount: 4 });
  const lessons: Lesson[] = [
    makeLesson({ id: 'old_1', date: '2025-11-01', status: 'completed', paymentStatus: 'paid' }),
    makeLesson({ id: 'anc_1', date: '2026-01-05', status: 'scheduled', paymentStatus: 'paid' }),
    makeLesson({ id: 'next_1', date: '2026-01-12', status: 'scheduled', paymentStatus: 'pending' }),
    makeLesson({ id: 'next_2', date: '2026-01-19', status: 'scheduled', paymentStatus: 'pending' }),
  ];

  const anchorFields = buildGroupCycleAnchorFields(lessons[1], 1, lessons, { group: baseGroup });
  const anchoredGroup: Group = { ...baseGroup, ...anchorFields };

  // Cancel the anchored lesson itself
  const withCancelledAnchor = lessons.map(l => (l.id === 'anc_1' ? { ...l, status: 'cancelled' as const } : l));
  // Even if old_1 is dropped, next_1 (the first active lesson after anchor timestamp) takes #1 and next_2 takes #2
  const prunedWithCancelledAnchor = withCancelledAnchor.slice(1);
  assert.equal(
    resolveLessonCycleNumber(prunedWithCancelledAnchor[1], prunedWithCancelledAnchor, { group: anchoredGroup }).sessionNumber,
    1,
    'When anchored lesson #1 is cancelled, the next active lesson seamlessly becomes #1'
  );
  assert.equal(
    resolveLessonCycleNumber(prunedWithCancelledAnchor[2], prunedWithCancelledAnchor, { group: anchoredGroup }).sessionNumber,
    2,
    'Following lesson becomes #2'
  );

  // Verify shouldRetainLessonInActiveWindow retains the anchored paid lesson even >90 days old
  const cutoffStr = '2026-03-16'; // 60 days before 2026-05-15 (anc_1 is 2026-01-05 -> >120 days old)
  const maxCutoffStr = '2025-05-15';
  const completedAnchor = { ...lessons[1], status: 'completed' as const, paymentStatus: 'paid' as const };
  const completedOld = { ...lessons[0], status: 'completed' as const, paymentStatus: 'paid' as const };

  assert.equal(
    shouldRetainLessonInActiveWindow(completedAnchor, cutoffStr, maxCutoffStr, [], [anchoredGroup]),
    true,
    'Anchor lesson must never be evicted by 60-day RAM pruning'
  );
  assert.equal(
    shouldRetainLessonInActiveWindow(completedOld, cutoffStr, maxCutoffStr, [], [anchoredGroup]),
    false,
    'Non-anchor paid lesson older than 60 days may still be pruned normally'
  );
});

// TEST T: Projected future lessons in ScheduleView / Calendar export receive accurate sequential session numbers
runTest('TEST T: getProjectedLessonsForRange computes sequential session numbers instead of hardcoded 1', () => {
  const baseGroup = makeGroup({
    id: 'grp_proj',
    name: 'Proj Group',
    sessionCount: 4,
    scheduleDays: ['Monday'],
    scheduleTime: '17:00',
  });
  const existing: Lesson[] = [
    makeLesson({ id: 'p_old', groupId: 'grp_proj', date: '2026-01-05', time: '17:00', status: 'completed', paymentStatus: 'paid' }),
    makeLesson({ id: 'p1', groupId: 'grp_proj', date: '2026-04-06', time: '17:00', status: 'completed', paymentStatus: 'pending' }),
    makeLesson({ id: 'p2', groupId: 'grp_proj', date: '2026-04-13', time: '17:00', status: 'completed', paymentStatus: 'pending' }),
  ];

  // Anchor p1 (2026-04-06) to session #1 -> p2 is #2
  const anchorFields = buildGroupCycleAnchorFields(existing[1], 1, existing, { group: baseGroup });
  const anchoredGroup: Group = { ...baseGroup, ...anchorFields };

  // Project 5 future Mondays from 2026-04-20 to 2026-05-18
  const projectedAll = getProjectedLessonsForRange(
    '2026-04-20',
    '2026-05-18',
    [anchoredGroup],
    existing.slice(1), // truncated active window without p_old
    undefined,
    [],
    existing // authoritative full numbering basis
  );

  const projectedOnly = projectedAll
    .filter(l => l.id.startsWith('l_auto_'))
    .sort((a, b) => a.date.localeCompare(b.date));

  assert.equal(projectedOnly.length, 5, 'Should project 5 Mondays');
  assert.deepEqual(
    projectedOnly.map(l => ({ date: l.date, sessionNumber: l.sessionNumber, total: l.totalSessionsInPackage })),
    [
      { date: '2026-04-20', sessionNumber: 3, total: 4 },
      { date: '2026-04-27', sessionNumber: 4, total: 4 },
      { date: '2026-05-04', sessionNumber: 1, total: 4 },
      { date: '2026-05-11', sessionNumber: 2, total: 4 },
      { date: '2026-05-18', sessionNumber: 3, total: 4 },
    ]
  );
});

console.log('===============================================================');
console.log(`✅ All ${passedCount}/20 Unified Lesson Cycle Numbering Tests Passed!`);
console.log('===============================================================');
