import assert from 'node:assert/strict';
import { Lesson } from '../types';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';

// One-tap certificate suggestion on cycle completion — Idea 6
// (REVIEW-2026-12-01-extra-ar.md, '💡 أفكار جديدة' #6).
// The suggestion triggers ONLY when a cycle completes; the prefill needs
// the student's attendance counts across completed lessons. The pure
// counting lives in countStudentAttendanceForCertificate
// (utils/certificateUtils.ts — moved from LessonControlModal.tsx so the
// parent-report modal can reuse it without a circular import): the lesson
// being saved right now is counted with its just-saved attendance (the
// lessons list may not carry the fresh report yet) and is never
// double-counted.
// Run with:
//   npx tsx src/tests/cycleCertificateSuggestion.test.ts

console.log('--- Running Cycle Certificate Suggestion Tests (Idea 6) ---');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

function makeLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'lesson_1',
    date: '2026-12-01',
    time: '16:00',
    groupId: 'grp_a1',
    status: 'completed',
    ...overrides
  } as unknown as Lesson;
}

check('counts completed lessons for the student only', () => {
  const lessons = [
    makeLesson({ id: 'l1', studentId: 's1', report: { studentAttendance: { s1: 'present' } } }),
    makeLesson({ id: 'l2', studentId: 's1', report: { attendanceStatus: 'late' } }),
    // Another student's lesson: not counted.
    makeLesson({ id: 'l3', studentId: 's2', report: { studentAttendance: { s2: 'present' } } }),
    // Cancelled / not completed / deleted: not counted.
    makeLesson({ id: 'l4', studentId: 's1', status: 'cancelled', report: { studentAttendance: { s1: 'present' } } }),
    makeLesson({ id: 'l5', studentId: 's1', status: 'scheduled', report: { studentAttendance: { s1: 'present' } } }),
    makeLesson({ id: 'l6', studentId: 's1', deleted: true, report: { studentAttendance: { s1: 'absent' } } }),
  ];
  assert.deepEqual(
    countStudentAttendanceForCertificate(lessons, 's1', 'grp_a1', null, null),
    { presentCount: 1, lateCount: 1, absentCount: 0 }
  );
});

check('the lesson being saved is counted once, with its fresh attendance', () => {
  const lessons = [
    makeLesson({ id: 'l1', studentId: 's1', report: { studentAttendance: { s1: 'present' } } }),
    // The current lesson is still in the list with its OLD report
    // (absent) — the fresh attendance (present) must win, counted once.
    makeLesson({ id: 'current', studentId: 's1', report: { studentAttendance: { s1: 'absent' } } }),
  ];
  assert.deepEqual(
    countStudentAttendanceForCertificate(lessons, 's1', 'grp_a1', 'current', 'present'),
    { presentCount: 2, lateCount: 0, absentCount: 0 }
  );
});

check('a group lesson without an attendance map counts via group + status', () => {
  const lessons = [
    // Old-format group report: no studentAttendance map, group matches.
    makeLesson({ id: 'l1', groupId: 'grp_a1', report: { attendanceStatus: 'present' } }),
    // Same group, but a different group id: not counted.
    makeLesson({ id: 'l2', groupId: 'grp_other', report: { attendanceStatus: 'present' } }),
  ];
  assert.deepEqual(
    countStudentAttendanceForCertificate(lessons, 's1', 'grp_a1', null, null),
    { presentCount: 1, lateCount: 0, absentCount: 0 }
  );
});

check('absent counts, and no current lesson means list only', () => {
  const lessons = [
    makeLesson({ id: 'l1', studentId: 's1', report: { studentAttendance: { s1: 'absent' } } }),
    makeLesson({ id: 'l2', studentId: 's1', report: { studentAttendance: { s1: 'absent' } } }),
  ];
  assert.deepEqual(
    countStudentAttendanceForCertificate(lessons, 's1', null, null, null),
    { presentCount: 0, lateCount: 0, absentCount: 2 }
  );
});

console.log('✅ All Cycle Certificate Suggestion Tests PASSED!');
