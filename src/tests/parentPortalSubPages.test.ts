/**
 * Parent portal sub-pages tests — cycle-level payment, page-side placeholder
 * filter, and sub-page routing (2026-11-28).
 *
 * Pure-function tests (node:assert, tsx):
 * - PP-S1..S4: buildParentPortalSnapshotForStudent payment amounts —
 *   a 4-lesson cycle student owes the whole cycle (1200, not one lesson's
 *   300 slice); a partial payment nets off; a per-lesson student still
 *   owes one lesson (100); mid-cycle with nothing billed falls back to
 *   the latest lesson's amount.
 * - PP-S5: filterPortalHomeworkRows drops placeholder rows from a DTO.
 * - PP-S6: sub-page hashes extract the token + page (or home by default).
 *
 * Run: tsx src/tests/parentPortalSubPages.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildParentPortalSnapshotForStudent,
  filterPortalHomeworkRows
} from '../services/parentPortalSnapshotPublisher';
import {
  extractParentPortalSubPage,
  extractParentPortalTokenFromLocation
} from '../shared/parentPortalToken';
import type { Group, Lesson, PaymentRecord, Student } from '../types';

const STUDENT_ID = 'stu_subpages';
const TOKEN = 'AbCdEfGhJjKm'; // 12 chars, valid portal-token alphabet

const makeStudent = (overrides?: Partial<Student>): Student =>
  ({
    id: STUDENT_ID,
    name: 'Judy Test',
    groupId: 'grp_subpages',
    status: 'active',
    ...overrides
  }) as Student;

const makeCycleGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_subpages',
    name: 'Kinda und Judy',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 4,
    startingSessionNumber: 1,
    monthlyPackagePrice: 1200,
    pricePerSession: 300,
    paymentCycle: 'monthly',
    paymentModel: 'package',
    ...overrides
  }) as Group;

const makePerLessonGroup = (overrides?: Partial<Group>): Group =>
  ({
    id: 'grp_perlesson',
    name: 'Private',
    grade: 'Grade 5',
    type: 'online',
    sessionCount: 1,
    startingSessionNumber: 1,
    pricePerSession: 100,
    paymentCycle: 'per_lesson',
    paymentModel: 'per_session',
    ...overrides
  }) as Group;

const makeLesson = (
  overrides: Partial<Lesson> & { id: string; date: string }
): Lesson =>
  ({
    groupId: 'grp_subpages',
    groupName: 'Kinda und Judy',
    title: 'Kinda und Judy Lektion',
    time: '09:00',
    durationMinutes: 60,
    type: 'online',
    status: 'completed',
    ...overrides
  }) as Lesson;

// Four completed lessons of one 4-lesson cycle; each lesson carries one
// lesson's slice (300) — exactly what AddLessonModal stores.
const fourCycleLessons = (amountDuePerLesson = 300): Lesson[] =>
  [7, 14, 21, 28].map((day, i) =>
    makeLesson({
      id: `l-cycle-${day}`,
      date: `2026-11-${String(day).padStart(2, '0')}`,
      sessionNumber: i + 1,
      amountDue: amountDuePerLesson,
      report: {} as any
    })
  );

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const student = makeStudent();
const cycleGroup = makeCycleGroup();

// --- 1. Cycle-level payment -----------------------------------------------
check('PP-S1: 4-lesson cycle student owes the whole cycle (1200, not 300)', () => {
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    fourCycleLessons(),
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.amountDue, 1200);
  assert.equal(snap.payment.status, 'pending');
});

check('PP-S2: per-lesson student still owes one lesson (100)', () => {
  const perLessonStudent = makeStudent({ groupId: 'grp_perlesson' });
  const perLessonGroup = makePerLessonGroup();
  const lessons = [
    makeLesson({
      id: 'l-pl-1',
      date: '2026-11-28',
      groupId: 'grp_perlesson',
      amountDue: 100,
      report: {} as any
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(
    perLessonStudent,
    perLessonGroup,
    lessons,
    [perLessonGroup],
    [],
    []
  );
  assert.equal(snap.payment.amountDue, 100);
  assert.equal(snap.payment.status, 'pending');
  assert.equal(snap.cycle, null);
});

check('PP-S3: partial payment nets off the cycle amount (1200 - 300 = 900)', () => {
  const lessons = fourCycleLessons();
  const partialRec = {
    id: 'pay-partial-1',
    studentId: STUDENT_ID,
    studentName: 'Judy Test',
    groupId: 'grp_subpages',
    groupName: 'Kinda und Judy',
    lessonIds: lessons.map((l) => l.id),
    amountDue: 1200,
    amountPaid: 300,
    dueDate: '2026-11-28',
    status: 'partial'
  } as PaymentRecord;
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    [partialRec]
  );
  assert.equal(snap.payment.amountDue, 900);
  assert.equal(snap.payment.status, 'partial');
});

check('PP-S4: mid-cycle with nothing billed falls back to the latest lesson slice', () => {
  const lessons = fourCycleLessons().slice(0, 2);
  const snap = buildParentPortalSnapshotForStudent(
    student,
    cycleGroup,
    lessons,
    [cycleGroup],
    [],
    []
  );
  assert.equal(snap.payment.amountDue, 300);
  assert.equal(snap.payment.status, 'pending');
});

// --- 2. Page-side placeholder filter ---------------------------------------
check('PP-S5: DTO placeholder rows are filtered out, real rows kept', () => {
  const dtoHomework = [
    {
      assignmentId: null,
      title: 'Keine Hausaufgabe',
      writtenText: 'لا يوجد واجب',
      deadline: null,
      done: false,
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: null
    },
    {
      assignmentId: 'a-1',
      title: 'حفظ أدوات المدرسة و haben و sein',
      writtenText: 'حفظ أدوات المدرسة و haben و sein',
      deadline: null,
      done: false,
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: null
    },
    {
      assignmentId: null,
      title: 'None assigned',
      writtenText: 'لا يوجد واجب',
      deadline: null,
      done: false,
      scorePercent: null,
      attempts: 0,
      completedAt: null,
      shortId: null
    },
    {
      assignmentId: 'a-2',
      title: 'مراجعة وحل التدريبات',
      writtenText: 'مراجعة وحل التدريبات',
      deadline: null,
      done: true,
      scorePercent: 90,
      attempts: 1,
      completedAt: '2026-11-27',
      shortId: null
    }
  ];
  const visible = filterPortalHomeworkRows(dtoHomework);
  assert.equal(visible.length, 2);
  assert.deepEqual(
    visible.map((r) => r.title),
    ['حفظ أدوات المدرسة و haben و sein', 'مراجعة وحل التدريبات']
  );
  assert.ok(!JSON.stringify(visible).includes('Keine Hausaufgabe'));
  assert.ok(!JSON.stringify(visible).includes('None assigned'));
});

// --- 3. Sub-page routing ----------------------------------------------------
check('PP-S6: sub-page hashes extract the token + page (home by default)', () => {
  assert.equal(
    extractParentPortalTokenFromLocation('', `#/parent/${TOKEN}/grades`),
    TOKEN
  );
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/grades`), 'grades');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/homework`), 'homework');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/recordings`), 'recordings');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/attendance`), 'attendance');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}`), 'home');
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/`), 'home');
  // Unknown segment falls back to home, token still extracts.
  assert.equal(extractParentPortalSubPage('', `#/parent/${TOKEN}/nope`), 'home');
  assert.equal(
    extractParentPortalTokenFromLocation('', `#/parent/${TOKEN}/nope`),
    TOKEN
  );
  // Invalid token → null, page → home.
  assert.equal(extractParentPortalTokenFromLocation('', '#/parent/bad/grades'), null);
  assert.equal(extractParentPortalSubPage('', '#/parent/bad/grades'), 'home');
});

console.log(`\n🎉 ALL PARENT PORTAL SUB-PAGE TESTS PASSED (${passed} checks)!`);
