/**
 * Portal attendance/homework fixes (Abdo screenshot 2026-12-09 19:28):
 * 1) cancelled count inline with Present/Late/Absent.
 * 2) Homework assigned at the latest lesson is UPCOMING — the report's
 *    studentHomeworkDone/Grade describe the PREVIOUS homework checked at
 *    that lesson, so the new assignment must not show Done/grade. An
 *    older assignment takes done/grade from the NEXT reported lesson.
 * Run: tsx src/tests/portalAttendanceHomework20261209.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildParentPortalSnapshotForStudent } from '../services/parentPortalSnapshotPublisher';
import type { Group, Lesson, Student } from '../types';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
const SID = 'stu_hw';
const student = { id: SID, name: 'Test', groupId: 'grp_hw', status: 'active' } as Student;
const group = { id: 'grp_hw', name: 'G', type: 'online', sessionCount: 4, startingSessionNumber: 1 } as Group;
const lesson = (id: string, date: string, report: any): Lesson =>
  ({ id, date, groupId: 'grp_hw', title: 'G Lektion', time: '09:00', type: 'online', status: 'completed', report }) as Lesson;

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

check('newest assigned homework is upcoming: not done, no grade', () => {
  const lessons = [
    lesson('l2', '2026-12-09', {
      arabicHomeworkRequired: 'Seite 12 Seite 31 كتابة براجراف عن نفسك',
      studentHomeworkDone: { [SID]: 'yes' },
      studentHomeworkGrade: { [SID]: 9 }
    }),
    lesson('l1', '2026-12-02', {
      arabicHomeworkRequired: 'Seite 5',
      studentHomeworkDone: { [SID]: 'no' }
    })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  const newest = snap.openHomework[0] as any;
  assert.equal(newest.date, '2026-12-09');
  assert.equal(newest.done, false, 'upcoming homework must not inherit Done');
  assert.equal(newest.upcoming, true);
  assert.equal(newest.grade ?? null, null, 'no invented grade for upcoming');
  const older = snap.openHomework[1] as any;
  assert.equal(older.date, '2026-12-02');
  assert.equal(older.done, true, 'older homework checked done at next lesson');
  assert.equal(older.upcoming, false);
  assert.equal(older.grade, 9, 'grade from checking lesson shown');
});

check('older homework not done at checking lesson stays not done, no grade', () => {
  const lessons = [
    lesson('l2', '2026-12-09', { studentHomeworkDone: { [SID]: 'no' }, studentHomeworkGrade: { [SID]: -1 } }),
    lesson('l1', '2026-12-02', { arabicHomeworkRequired: 'Seite 5' })
  ];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], []);
  const row = snap.openHomework[0] as any;
  assert.equal(row.done, false);
  assert.equal(row.upcoming, false);
  assert.equal(row.grade ?? null, null);
});

check('cancelled inline in attendance status line (source pin)', () => {
  const page = read('src/pages/ParentPortalPage.tsx');
  const statusIdx = page.indexOf('{t.absent} {att.absent}');
  const cancelledIdx = page.indexOf('CANCELLED_LABEL[uiLang](att.cancelled');
  assert.ok(statusIdx > 0 && cancelledIdx > statusIdx);
  const between = page.slice(statusIdx, cancelledIdx);
  assert.ok(!between.includes('</p>'), 'cancelled must be inside same <p> as Present/Late/Absent');
});

check('portal row shows grade and upcoming label (source pin)', () => {
  const page = read('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('hw.grade'), 'homework grade rendered');
  assert.ok(page.includes('hw.upcoming'), 'upcoming distinguished');
  const dto = read('src/api/expressApp.ts');
  assert.ok(dto.includes('grade:'), 'DTO carries grade');
  assert.ok(dto.includes('upcoming:'), 'DTO carries upcoming');
});

console.log(`\n🎉 portalAttendanceHomework20261209: ${passed} checks passed`);
