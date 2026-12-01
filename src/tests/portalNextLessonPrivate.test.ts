/**
 * F-P1-7: portal "next lesson" for private (1-on-1) students.
 *
 * The old next-lesson filter matched only `l.groupId === student.groupId`,
 * so a private student's own lessons never matched — and because groupless
 * students/lessons are stored sometimes as '' and sometimes as undefined,
 * the bare `===` could also match ANY groupless lesson to ANY groupless
 * student (another child's lesson shown as this child's "next lesson").
 *
 * Covers isLessonForStudent (the matching decision) and the end-to-end
 * snapshot nextLesson / nextLessons for private, groupless and grouped
 * students.
 *
 * Run: tsx src/tests/portalNextLessonPrivate.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildParentPortalSnapshotForStudent,
  isLessonForStudent
} from '../services/parentPortalSnapshotPublisher';
import type { Group, Lesson, Student } from '../types';

console.log('--- Running Portal Next Lesson (Private Students) Unit Tests ---');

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

// Private student stored with groupId '' (AppContext writes '' when a
// group is deleted / a student is ungrouped).
const privateA: Student = {
  id: 'stu_private_a',
  name: 'Private A',
  groupId: '',
  status: 'active'
} as Student;

// Private student stored with groupId undefined (groupId is optional).
const privateB: Student = {
  id: 'stu_private_b',
  name: 'Private B',
  status: 'active'
} as Student;

const groupedStudent: Student = {
  id: 'stu_grouped',
  name: 'Grouped',
  groupId: 'grp_x',
  status: 'active'
} as Student;

const otherGroupedStudent: Student = {
  id: 'stu_grouped_other',
  name: 'Grouped Other',
  groupId: 'grp_x',
  status: 'active'
} as Student;

const groupX: Group = {
  id: 'grp_x',
  name: 'Group X',
  grade: 'Grade 10',
  type: 'online',
  sessionCount: 4,
  paymentCycle: 'monthly',
  paymentModel: 'package'
} as Group;

const makeLesson = (overrides: Partial<Lesson> & { id: string }): Lesson =>
  ({
    groupName: '',
    title: 'Lektion',
    date: datePlusDays(2),
    time: '18:00',
    durationMinutes: 60,
    type: 'online',
    status: 'scheduled',
    ...overrides
  }) as Lesson;

// Private lessons: 1-on-1, named by studentId, groupless in both spellings.
const lessonPrivA = makeLesson({
  id: 'l_priv_a',
  groupId: '',
  studentId: 'stu_private_a',
  title: 'Einzelunterricht - Private A'
});
const lessonPrivB = makeLesson({
  id: 'l_priv_b',
  groupId: undefined,
  studentId: 'stu_private_b',
  title: 'Einzelunterricht - Private B'
});
// Groupless lesson with NO studentId at all — belongs to nobody.
const lessonOrphan = makeLesson({
  id: 'l_orphan',
  groupId: '',
  title: 'Orphan lesson'
});
const lessonOrphanUndef = makeLesson({
  id: 'l_orphan_undef',
  groupId: undefined,
  title: 'Orphan lesson (undefined group)'
});
// Group lesson.
const lessonGroup = makeLesson({
  id: 'l_group',
  groupId: 'grp_x',
  groupName: 'Group X',
  title: 'Group X Lektion'
});
// 1-on-1 lesson for a student who IS in a group: carries both studentId
// and that student's groupId (see StartLessonNowModal).
const lessonPrivForGrouped = makeLesson({
  id: 'l_priv_grouped',
  groupId: 'grp_x',
  studentId: 'stu_grouped',
  title: 'Einzelunterricht - Grouped'
});

// --- 1. isLessonForStudent: private lesson matches its own student -------
check('F-P1-7.1: private lesson matches its own student (groupId \'\')', () => {
  assert.equal(isLessonForStudent(lessonPrivA, privateA), true);
});
check('F-P1-7.2: private lesson matches its own student (groupId undefined)', () => {
  assert.equal(isLessonForStudent(lessonPrivB, privateB), true);
});

// --- 2. No cross-match between groupless students --------------------------
check('F-P1-7.3: another private student\'s lesson never matches (groupId \'\' vs undefined)', () => {
  assert.equal(isLessonForStudent(lessonPrivA, privateB), false);
  assert.equal(isLessonForStudent(lessonPrivB, privateA), false);
});
check('F-P1-7.4: groupless lesson without studentId matches NO groupless student', () => {
  assert.equal(isLessonForStudent(lessonOrphan, privateA), false);
  assert.equal(isLessonForStudent(lessonOrphan, privateB), false);
  assert.equal(isLessonForStudent(lessonOrphanUndef, privateA), false);
  assert.equal(isLessonForStudent(lessonOrphanUndef, privateB), false);
});

// --- 3. Grouped students unchanged -----------------------------------------
check('F-P1-7.5: group lesson matches a member of that group', () => {
  assert.equal(isLessonForStudent(lessonGroup, groupedStudent), true);
  assert.equal(isLessonForStudent(lessonGroup, otherGroupedStudent), true);
});
check('F-P1-7.6: group lesson does not match a private student', () => {
  assert.equal(isLessonForStudent(lessonGroup, privateA), false);
  assert.equal(isLessonForStudent(lessonGroup, privateB), false);
});
check('F-P1-7.7: a 1-on-1 lesson of a grouped student matches only that student, not group-mates', () => {
  assert.equal(isLessonForStudent(lessonPrivForGrouped, groupedStudent), true);
  assert.equal(isLessonForStudent(lessonPrivForGrouped, otherGroupedStudent), false);
});

// --- 4. End-to-end: snapshot nextLesson ------------------------------------
const allLessons = [lessonPrivA, lessonPrivB, lessonOrphan, lessonOrphanUndef, lessonGroup];

check('F-P1-7.8: private student (groupId \'\') sees their own upcoming lesson as next', () => {
  const snap = buildParentPortalSnapshotForStudent(privateA, undefined, allLessons, [groupX], []);
  assert.ok(snap.nextLesson, 'private student must have a next lesson');
  assert.equal(snap.nextLesson!.date, datePlusDays(2));
  assert.equal(snap.nextLesson!.title, 'Einzelunterricht - Private A');
  assert.equal(snap.nextLessons.length, 1);
  assert.equal(snap.nextLessons[0].title, 'Einzelunterricht - Private A');
});

check('F-P1-7.9: private student (groupId undefined) sees their own upcoming lesson as next', () => {
  const snap = buildParentPortalSnapshotForStudent(privateB, undefined, allLessons, [groupX], []);
  assert.ok(snap.nextLesson, 'private student must have a next lesson');
  assert.equal(snap.nextLesson!.title, 'Einzelunterricht - Private B');
  assert.equal(snap.nextLessons.length, 1);
});

check('F-P1-7.10: private student with NO own lesson sees none — not another student\'s', () => {
  const snap = buildParentPortalSnapshotForStudent(
    privateA,
    undefined,
    [lessonPrivB, lessonOrphan, lessonOrphanUndef, lessonGroup],
    [groupX],
    []
  );
  assert.equal(snap.nextLesson, null);
  assert.deepEqual(snap.nextLessons, []);
});

check('F-P1-7.11: grouped student still sees the group lesson (unchanged behaviour)', () => {
  const snap = buildParentPortalSnapshotForStudent(
    groupedStudent,
    groupX,
    allLessons,
    [groupX],
    []
  );
  assert.ok(snap.nextLesson, 'grouped student must have a next lesson');
  assert.equal(snap.nextLesson!.title, 'Group X Lektion');
  assert.equal(snap.nextLessons.length, 1);
});

check('F-P1-7.12: a grouped student\'s 1-on-1 lesson is their next lesson, never a group-mate\'s', () => {
  const snap = buildParentPortalSnapshotForStudent(
    groupedStudent,
    groupX,
    [lessonPrivForGrouped],
    [groupX],
    []
  );
  assert.ok(snap.nextLesson, 'grouped student must see their own 1-on-1 lesson');
  assert.equal(snap.nextLesson!.title, 'Einzelunterricht - Grouped');
  const mateSnap = buildParentPortalSnapshotForStudent(
    otherGroupedStudent,
    groupX,
    [lessonPrivForGrouped],
    [groupX],
    []
  );
  assert.equal(mateSnap.nextLesson, null);
  assert.deepEqual(mateSnap.nextLessons, []);
});

check('F-P1-7.13: private student\'s attendance does not count another groupless student\'s lesson', () => {
  const reported = makeLesson({
    id: 'l_priv_b_done',
    groupId: undefined,
    studentId: 'stu_private_b',
    status: 'completed',
    date: datePlusDays(-1),
    report: { studentAttendance: { stu_private_b: 'present' } } as any
  });
  const snap = buildParentPortalSnapshotForStudent(
    privateA,
    undefined,
    [reported],
    [groupX],
    []
  );
  assert.equal(snap.attendance.present, 0);
  assert.equal(snap.attendance.last.length, 0);
});

console.log(`✅ All Portal Next Lesson (Private Students) Unit Tests Passed (${passed} checks)!`);
