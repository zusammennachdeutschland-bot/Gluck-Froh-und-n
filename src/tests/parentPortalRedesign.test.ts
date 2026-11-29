/**
 * Parent portal redesign tests — snapshot publisher rules (2026-11-28).
 * Pure-function tests for buildParentPortalSnapshotForStudent:
 * placeholder homework skip, cancelled excluded from attendance, cycle, dictation/exam
 * grades, level + skills, taught, last payment, homework completion,
 * recordings (video links only — never a live join link), next lessons.
 *
 * Run: tsx src/tests/parentPortalRedesign.test.ts
 */
import assert from 'node:assert/strict';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import type { Group, Lesson, Student } from '../types';

const STUDENT_ID = 'stu_redesign';

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: STUDENT_ID,
    name: 'Judy Test',
    groupId: 'grp_redesign',
    status: 'active',
    ...overrides
  }) as Student;

const makeGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_redesign',
    name: 'Kinda und Judy',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

const makeLesson = (overrides: Partial<Lesson> & { id: string; date: string }): Lesson =>
  ({
    groupId: 'grp_redesign',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

function datePlusDays(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student = makeStudent();
const group = makeGroup();

// --- 1. Placeholder homework rows are skipped -------------------------------
check('PP-R1: placeholder "no homework" rows never appear as homework', () => {
  const lessons = [
    makeLesson({
      id: 'l-ph-1',
      date: '2026-11-28',
      report: {
        arabicHomeworkRequired: 'لا يوجد واجب',
        homeworkTitle: 'Keine Hausaufgabe'
      } as any
    }),
    makeLesson({
      id: 'l-ph-2',
      date: '2026-11-21',
      report: {
        arabicHomeworkRequired: 'None assigned',
        homeworkTitle: 'None assigned'
      } as any
    }),
    makeLesson({
      id: 'l-real',
      date: '2026-11-14',
      report: {
        arabicHomeworkRequired: 'احفظ الكلمات الجديدة',
        homeworkTitle: 'حفظ الكلمات'
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.openHomework.length, 1);
  assert.equal(snap.openHomework[0].title, 'حفظ الكلمات');
});

// --- 2. Cancelled lesson excluded from attendance (Abdo 2026-11-28:
// a cancelled lesson is not an absence) ---------------------------------
check('PP-R2: cancelled lesson is excluded from attendance (not absent)', () => {
  const lessons = [
    makeLesson({
      id: 'l-cancelled',
      date: '2026-11-28',
      status: 'cancelled',
      report: {} as any
    }),
    makeLesson({
      id: 'l-done',
      date: '2026-11-21',
      report: { studentAttendance: { [STUDENT_ID]: 'present' } } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.attendance.present, 1);
  assert.equal(snap.attendance.absent, 0);
  assert.equal(snap.attendance.cancelled, 1);
  assert.equal(snap.attendance.last.length, 1);
  assert.equal(snap.attendance.last[0].status, 'present');
  assert.equal(snap.attendance.last[0].date, '2026-11-21');
});

// --- 3. Cycle position ------------------------------------------------------
check('PP-R3: cycle position from the newest reported lesson', () => {
  const lessons = [7, 14, 21, 28].map((day) =>
    makeLesson({
      id: `l-cycle-${day}`,
      date: `2026-11-${String(day).padStart(2, '0')}`,
      report: {} as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.deepEqual(snap.cycle, { current: 4, total: 4 });
});

check('PP-R4: per-lesson group has no cycle', () => {
  const perLessonGroup = makeGroup({ paymentCycle: 'per_lesson', sessionCount: 1 });
  const lessons = [
    makeLesson({ id: 'l-pl-1', date: '2026-11-28', report: {} as any })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, perLessonGroup, lessons, [perLessonGroup], []);
  assert.equal(snap.cycle, null);
});

// --- 4. Dictation / exam grades ---------------------------------------------
check('PP-R5: dictation + exam grades extracted, -1 skipped', () => {
  const lessons = [
    makeLesson({
      id: 'l-g1',
      date: '2026-11-28',
      report: {
        studentDictationGrade: { [STUDENT_ID]: 8 },
        studentExamGrade: { [STUDENT_ID]: 9 }
      } as any
    }),
    makeLesson({
      id: 'l-g2',
      date: '2026-11-21',
      report: {
        studentDictationGrade: { [STUDENT_ID]: -1 },
        studentExamGrade: { [STUDENT_ID]: 7 }
      } as any
    }),
    makeLesson({
      id: 'l-g3',
      date: '2026-11-14',
      report: { studentDictationGrade: { [STUDENT_ID]: 10 } } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.deepEqual(
    snap.dictationGrades.map((g) => g.grade),
    [8, 10]
  );
  assert.deepEqual(
    snap.examGrades.map((g) => g.grade),
    [9, 7]
  );
  assert.equal(snap.dictationGrades[0].date, '2026-11-28');
});

// --- 5. Level + skills -------------------------------------------------------
check('PP-R6: academic level + skill bars from the latest performance', () => {
  const lessons = [
    makeLesson({
      id: 'l-lvl-1',
      date: '2026-11-28',
      report: {
        studentPerformance: {
          [STUDENT_ID]: {
            level: 'very_good',
            speaking: 'confident',
            reading: 'good',
            writing: 'improving',
            understanding: 'excellent',
            participation: 'active',
            focus: 'good'
          }
        }
      } as any
    }),
    makeLesson({
      id: 'l-lvl-2',
      date: '2026-11-21',
      report: {
        studentPerformance: { [STUDENT_ID]: { level: 'good' } }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.level?.current, 'very_good');
  assert.equal(snap.level?.date, '2026-11-28');
  assert.deepEqual(snap.level?.trend, [3, 4]);
  const byKey = new Map((snap.skills || []).map((s) => [s.key, s.value]));
  assert.equal(byKey.get('speaking'), 5);
  assert.equal(byKey.get('reading'), 4);
  assert.equal(byKey.get('writing'), 3);
  assert.equal(byKey.get('understanding'), 5);
  assert.equal(byKey.get('participation'), 5);
  assert.equal(byKey.get('focus'), 4);
});

// --- 6. Taught + last payment -------------------------------------------------
check('PP-R7: what was taught + last payment from reports', () => {
  const lessons = [
    makeLesson({
      id: 'l-t1',
      date: '2026-11-28',
      report: {
        arabicTopicsExplained: 'شرح أدوات المدرسة',
        studentPayments: { [STUDENT_ID]: { status: 'paid', amount: 100 } }
      } as any
    }),
    makeLesson({
      id: 'l-t2',
      date: '2026-11-21',
      report: {
        studentPayments: { [STUDENT_ID]: { status: 'pending', amount: 100 } }
      } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.taught, 'شرح أدوات المدرسة');
  assert.deepEqual(snap.lastPayment, { date: '2026-11-28', amount: 100 });
});

// --- 7. Homework completion ----------------------------------------------------
check('PP-R8: homework completion over the last 10 countable lessons', () => {
  const flags: Array<'yes' | 'no' | 'none'> = [
    'yes', 'yes', 'no', 'yes', 'none', 'yes', 'no', 'yes', 'yes', 'no', 'yes', 'yes'
  ];
  const lessons = flags.map((flag, i) =>
    makeLesson({
      id: `l-hw-${i}`,
      date: `2026-10-${String(3 + i).padStart(2, '0')}`,
      report: { studentHomeworkDone: { [STUDENT_ID]: flag } } as any
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  // Newest-first countable (yes/no only): yes,yes,no,yes,yes,no,yes,yes,no,yes → 7/10
  assert.deepEqual(snap.homeworkCompletion, { done: 7, total: 10 });
});

check('PP-R9: no countable homework → completion is null', () => {
  const lessons = [
    makeLesson({
      id: 'l-hw-none',
      date: '2026-11-28',
      report: { studentHomeworkDone: { [STUDENT_ID]: 'none' } } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.homeworkCompletion, null);
});

// --- 8. Recordings -------------------------------------------------------------
check('PP-R10: recordings include video links, never live join links', () => {
  const lessons = [
    makeLesson({
      id: 'l-rec-1',
      date: '2026-11-28',
      report: {
        recordingLink: 'https://zoom.us/rec/share/abc',
        zoomMeetingLink: 'https://zoom.us/j/999999'
      } as any
    }),
    makeLesson({
      id: 'l-rec-2',
      date: '2026-11-21',
      report: { zoomMeetingLink: 'https://zoom.us/j/888888' } as any
    }),
    makeLesson({
      id: 'l-rec-3',
      date: '2026-11-14',
      report: { recordingLink2: 'https://grain.com/rec/xyz' } as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.recordings.length, 2);
  assert.equal(snap.recordings[0].url, 'https://zoom.us/rec/share/abc');
  assert.equal(snap.recordings[1].url, 'https://grain.com/rec/xyz');
  assert.ok(!JSON.stringify(snap.recordings).includes('zoom.us/j/'));
});

// --- 9. Next lessons ------------------------------------------------------------
check('PP-R11: next lessons list (up to 3, first = nextLesson)', () => {
  const lessons = [7, 14, 21].map((d) =>
    makeLesson({
      id: `l-next-${d}`,
      date: datePlusDays(d),
      status: 'scheduled'
    })
  );
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  assert.equal(snap.nextLessons.length, 3);
  assert.equal(snap.nextLesson?.date, datePlusDays(7));
  assert.equal(snap.nextLessons[0].date, datePlusDays(7));
  assert.equal(snap.nextLessons[2].date, datePlusDays(21));
});

console.log(`\n🎉 ALL PARENT PORTAL REDESIGN TESTS PASSED (${passed} checks)!`);
