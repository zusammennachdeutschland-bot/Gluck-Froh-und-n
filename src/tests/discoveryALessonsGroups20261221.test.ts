import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeTime } from '../utils/lessonUtils';

/** Discovery A (lessons/groups) 2026-12-21. Run: npx tsx src/tests/discoveryALessonsGroups20261221.test.ts */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

check('normalizeTime: out-of-range times are not slots', () => {
  assert.equal(normalizeTime('25:00'), '');
  assert.equal(normalizeTime('17:99'), '');
  assert.equal(normalizeTime('17:00:99'), '');
  assert.equal(normalizeTime('13:00 PM'), '');
  assert.equal(normalizeTime('5:99 PM'), '');
  assert.equal(normalizeTime('0:30 AM'), '00:30');
});

check('normalizeTime: valid forms still normalize', () => {
  assert.equal(normalizeTime('17:00'), '17:00');
  assert.equal(normalizeTime('5:00 PM'), '17:00');
  assert.equal(normalizeTime('12:30 ص'), '00:30');
  assert.equal(normalizeTime('12:30 م'), '12:30');
  assert.equal(normalizeTime('٩:٣٠ م'), '21:30');
  assert.equal(normalizeTime('17:00:00'), '17:00');
  assert.equal(normalizeTime('00:00'), '00:00');
  assert.equal(normalizeTime('23:59'), '23:59');
});

check('addLesson choke point validates date/time and clamps repeat/duration', () => {
  const app = src('context/AppContext.tsx');
  const addLesson = app.slice(app.indexOf('const addLesson = useCallback'), app.indexOf('const updateLesson = useCallback'));
  assert.ok(addLesson.includes("const safeDate = normalizeDateToISO(String(lessonData.date || ''))"));
  assert.ok(addLesson.includes("const safeTime = normalizeTime(String(lessonData.time || ''))"));
  assert.ok(addLesson.includes('Math.min(52, Math.max(1, Math.floor(repeatWeeks)))'));
  assert.ok(addLesson.includes('Math.min(600, Math.max(1, Math.round(rawDuration)))'));
});

check('group counts are integer-clamped in form and choke point', () => {
  const form = src('components/GroupForm.tsx');
  assert.ok(form.includes('Math.min(100, Math.max(2, Math.floor(Number(sessionCount)) || 4))'));
  assert.ok(form.includes('Math.min(effectiveSessionCount,'));
  const app = src('context/AppContext.tsx');
  const addGroup = app.slice(app.indexOf('const addGroup = useCallback'), app.indexOf('const duplicateGroup'));
  assert.ok(addGroup.includes('Math.floor(Number(groupData.sessionCount))'));
  assert.ok(addGroup.includes('Math.floor(Number(groupData.startingSessionNumber))'));
});

check('student choke points: archived duplicate, false success, re-delete', () => {
  const app = src('context/AppContext.tsx');
  const addStudent = app.slice(app.indexOf('const addStudent = useCallback'), app.indexOf('const updateStudent = useCallback'));
  assert.ok(addStudent.includes('findDuplicateNameInGroup(students, studentData.name, assignedGroupId)'));
  assert.ok(addStudent.includes('liveAssignedGroup'));
  const updateStudent = app.slice(app.indexOf('const updateStudent = useCallback'), app.indexOf('const cleanupDeletedStudentData'));
  assert.ok(updateStudent.includes('if (!existingStudent) return false;'));
  const deleteStudent = app.slice(app.indexOf('const deleteStudent = useCallback'), app.indexOf('const deleteStudentsBulk'));
  // Integrator: effective-archived isArchivedRecord.
  assert.ok(deleteStudent.includes('isArchivedRecord(targetStudent)) return;'));
  const byGroup = app.slice(app.indexOf('const deleteStudentsByGroup'), app.indexOf('const moveStudent'));
  assert.ok(byGroup.includes('!isArchivedRecord(s)'));
  assert.ok(byGroup.includes('deleteIdSet.has(s.id)'));
});

console.log(`${passed} checks passed`);
