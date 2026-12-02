import assert from 'node:assert/strict';
import type { Group, Lesson, Student } from '../types';
import {
  analyzeLessonCleanup,
  executeLessonCleanup,
  getLastAutoCleanupSummary,
  getPrunedLessonIds,
  hasPortalFeedingReport,
  recordLastAutoCleanupSummary
} from '../services/lessonCleanupService';

// Ensure clean browser-like globals for node test runner
const memoryLocalStorage = new Map<string, string>();

if (typeof globalThis.localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
    setItem: (k: string, v: string) => {
      memoryLocalStorage.set(k, String(v));
    },
    removeItem: (k: string) => {
      memoryLocalStorage.delete(k);
    },
    clear: () => {
      memoryLocalStorage.clear();
    },
    key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
    get length() {
      return memoryLocalStorage.size;
    }
  };
}

// lessonCleanupService guards browser-only helpers with `typeof window`.
(globalThis as any).window = globalThis;

const refToday = new Date(2026, 10, 22, 10, 0, 0); // 2026-11-22 -> 30 days ago = 2026-10-23
const oldDate = '2026-09-06'; // > 30 days before refToday
const futureDate = '2026-12-12'; // 20 days ahead -> future bloat window

const groupG1 = { id: 'g1', name: 'Group 1', status: 'active' } as Group;
const studentS1 = { id: 's1', name: 'Omar', groupId: 'g1', status: 'active' } as Student;

function baseLesson(overrides: Partial<Lesson>): Lesson {
  return {
    id: 'l_base',
    groupId: 'g1',
    groupName: 'Group 1',
    title: 'Lesson',
    date: oldDate,
    time: '18:00',
    type: 'online',
    sessionNumber: 1,
    totalSessionsInPackage: 8,
    status: 'completed',
    paymentStatus: 'paid',
    amountDue: 200,
    amountPaid: 200,
    ...overrides
  } as Lesson;
}

// P2-24: a lesson that feeds the parent portal (report / attendance) must
// NEVER be pruned, or the portal's attendance/history silently shrinks
// after 30 days. The publisher only counts lessons with `l.report`
// (parentPortalSnapshotPublisher.ts:233, :473), so the gate mirrors it.
{
  const withReport = baseLesson({
    id: 'l_with_report',
    report: { studentAttendance: { s1: 'present' } } as any
  });
  const withoutReport = baseLesson({ id: 'l_no_report' });
  const attendanceOnly = baseLesson({
    id: 'l_attendance_only',
    attendance: { s1: 'present' } as any
  });
  const emptyReport = baseLesson({ id: 'l_empty_report', report: {} as any });
  const notCompletedWithReport = baseLesson({
    id: 'l_scheduled_report',
    status: 'scheduled',
    paymentStatus: 'pending',
    amountPaid: 0,
    report: { studentAttendance: { s1: 'present' } } as any
  });
  const futureAuto = baseLesson({
    id: 'l_auto_g1_2026-12-12_1800',
    title: 'Future Auto Lesson',
    date: futureDate,
    status: 'scheduled',
    paymentStatus: 'pending',
    amountPaid: 0
  });

  // hasPortalFeedingReport unit checks
  assert.equal(hasPortalFeedingReport(withReport), true, 'P2-24: lesson with a report feeds the portal');
  assert.equal(hasPortalFeedingReport(attendanceOnly), true, 'P2-24: lesson-level attendance feeds the portal');
  assert.equal(hasPortalFeedingReport(emptyReport), true, 'P2-24: even an empty report object counts (mirrors the publisher truthy l.report gate)');
  assert.equal(hasPortalFeedingReport(withoutReport), false, 'P2-24: no report and no attendance does not feed the portal');
  assert.equal(
    hasPortalFeedingReport(baseLesson({ id: 'l_empty_att', attendance: {} as any })),
    false,
    'P2-24: an empty attendance map does not feed the portal'
  );

  const lessons = [withReport, withoutReport, attendanceOnly, emptyReport, notCompletedWithReport, futureAuto];
  const analysis = analyzeLessonCleanup(lessons, [groupG1], [studentS1], [], [], refToday);

  assert.equal(analysis.financialInvarianceVerified, true, 'P2-24: financial invariance still verifies');
  assert.deepEqual(
    analysis.historicalEligibleToPrune.map((l) => l.id),
    ['l_no_report'],
    'P2-24: ONLY the completed + settled lesson WITHOUT a report is eligible — report/attendance lessons survive'
  );
  assert.equal(
    analysis.historicalProtectedByReportCount,
    3,
    'P2-24: exactly the 3 completed + settled lessons kept ONLY because of the portal are counted (the scheduled one was protected anyway)'
  );
  assert.deepEqual(
    analysis.futureBloatToPrune.map((l) => l.id),
    ['l_auto_g1_2026-12-12_1800'],
    'P2-24: future auto-bloat rule unchanged'
  );

  const res = await executeLessonCleanup(lessons, analysis);
  assert.equal(res.prunedCount, 2, 'P2-24: execute prunes two lessons (1 historical report-less + 1 future bloat)');
  assert.deepEqual(
    res.prunedLessons.map((l) => l.id).sort(),
    ['l_auto_g1_2026-12-12_1800', 'l_no_report'],
    'P2-24: the pruned lessons are the report-less historical one and the future bloat one'
  );
  assert.equal(
    res.cleanedLessons.some((l) => l.id === 'l_with_report'),
    true,
    'P2-24: the report lesson stays in the cleaned lessons (portal history intact)'
  );
  assert.equal(
    getPrunedLessonIds().has('l_no_report'),
    true,
    'P2-24: the pruned lesson is tombstoned'
  );
  assert.equal(
    getPrunedLessonIds().has('l_with_report'),
    false,
    'P2-24: the protected report lesson is NOT tombstoned'
  );
  console.log('✓ P2-24 portal-history protection passed');
}

// P2-24: the automatic run's archive is local-only — its summary must be
// recorded and readable so the cleanup card can show it and warn.
{
  memoryLocalStorage.clear();
  assert.equal(getLastAutoCleanupSummary(), null, 'P2-24: no summary before any auto run');
  recordLastAutoCleanupSummary({
    date: '2026-12-02',
    prunedCount: 2,
    prunedLessonIds: ['l_old_1', 'l_old_2'],
    archiveKey: 'gluck_pruned_lessons_archive'
  });
  assert.deepEqual(
    getLastAutoCleanupSummary(),
    {
      date: '2026-12-02',
      prunedCount: 2,
      prunedLessonIds: ['l_old_1', 'l_old_2'],
      archiveKey: 'gluck_pruned_lessons_archive'
    },
    'P2-24: auto-cleanup summary round-trips through storage'
  );
  console.log('✓ P2-24 auto-cleanup summary passed');
}

console.log('lessonCleanupPortalHistory: all P2-24 checks passed');
