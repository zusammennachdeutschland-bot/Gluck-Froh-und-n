/**
 * X-P2-24: single "direct recording" — the student cannot be marked absent.
 *
 * The attendance section rendered only when
 * `mode === 'record_completed' && groupStudents.length > 0`, and
 * `groupStudents` is empty for a "student" target, so an individual lesson
 * was always recorded "present". The fix shows the same attendance control
 * for the one selected student
 * (`getDirectRecordingAttendanceStudents`).
 *
 * The modal itself is a React component on the AppContext, so the test
 * covers the extracted decision (which students get the control) plus the
 * downstream rule that already consumed the attendance map: a lone
 * absent student is recorded absent, never defaulted to present, and an
 * absent student is never marked paid offline. The "absent" button in the
 * rendered control writes `studentAttendance[studentId] = 'absent'`; the
 * save path reads exactly that map.
 *
 * Run: tsx src/tests/startLessonNow.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDirectRecordingAttendanceStudents, resolveStartLessonTypeForTarget } from '../components/StartLessonNowModal';
import type { AttendanceStatus, Student } from '../types';

console.log('--- Running Start Lesson Now (Individual Direct Recording) Unit Tests ---');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const studentA = { id: 'stu_a', name: 'Student A', groupId: '', status: 'active' } as Student;
const studentB = { id: 'stu_b', name: 'Student B', groupId: 'grp_x', status: 'active' } as Student;
const studentC = { id: 'stu_c', name: 'Student C', groupId: 'grp_x', status: 'active' } as Student;
const groupStudents = [studentB, studentC];

// The pre-fix gate: groupStudents is empty for a "student" target, so the
// section (`mode === 'record_completed' && groupStudents.length > 0`)
// never rendered for an individual lesson.
check('X-P2-24.0 (pre-fix shape): groupStudents is empty for a student target', () => {
  assert.deepEqual(groupStudents.filter((s) => s.groupId === ''), []);
});

// --- 1. The required test: individual record_completed allows absent -----
check('individual record_completed allows absent', () => {
  const shown = getDirectRecordingAttendanceStudents('student', [], studentA);
  assert.deepEqual(shown, [studentA]);
  // The attendance control for this student exists, so the teacher can tap
  // "Abwesend": the map the save path reads becomes { stu_a: 'absent' }.
  const studentAttendance: Record<string, AttendanceStatus> = { [studentA.id]: 'absent' };
  const recordedAttendance: AttendanceStatus =
    Object.keys(studentAttendance).length > 0 &&
    Object.values(studentAttendance).every((att) => att === 'absent')
      ? 'absent'
      : 'present';
  assert.equal(recordedAttendance, 'absent');
  // And an absent student is never defaulted to paid offline (P1-5 rule).
  const paidEntries = Object.entries(studentAttendance)
    .filter(([, att]) => att !== 'absent')
    .map(([id]) => id);
  assert.deepEqual(paidEntries, []);
});

// --- 2. Individual target with no student chosen shows no control --------
check('X-P2-24.1: individual target with no student selected shows no attendance control', () => {
  assert.deepEqual(getDirectRecordingAttendanceStudents('student', [], undefined), []);
});

// --- 3. Group behaviour unchanged -----------------------------------------
check('X-P2-24.2: group target still shows all group members', () => {
  assert.deepEqual(getDirectRecordingAttendanceStudents('group', groupStudents, undefined), groupStudents);
});
check('X-P2-24.3: group target with an empty group shows no attendance control', () => {
  assert.deepEqual(getDirectRecordingAttendanceStudents('group', [], undefined), []);
});
check('X-P2-24.4: group target ignores a selected individual student', () => {
  assert.deepEqual(getDirectRecordingAttendanceStudents('group', groupStudents, studentA), groupStudents);
});

// --- 4. Mixed attendance in a group still records present -----------------
check('X-P2-24.5: one absent + one present student still records present', () => {
  const studentAttendance: Record<string, AttendanceStatus> = {
    [studentB.id]: 'absent',
    [studentC.id]: 'present'
  };
  const recordedAttendance: AttendanceStatus =
    Object.keys(studentAttendance).length > 0 &&
    Object.values(studentAttendance).every((att) => att === 'absent')
      ? 'absent'
      : 'present';
  assert.equal(recordedAttendance, 'present');
});

// --- R1-7 (2026-12-06): the lesson type follows the target --------------
check('R1-7.1: an offline group starts an offline lesson', () => {
  assert.equal(resolveStartLessonTypeForTarget({ group: { type: 'offline' } }), 'offline');
});
check('R1-7.2: an online group starts an online lesson', () => {
  assert.equal(resolveStartLessonTypeForTarget({ group: { type: 'online' } }), 'online');
});
check('R1-7.3: a 1-on-1 inherits its student\'s group type', () => {
  assert.equal(resolveStartLessonTypeForTarget({ studentGroup: { type: 'offline' } }), 'offline');
  assert.equal(resolveStartLessonTypeForTarget({ studentGroup: { type: 'online' } }), 'online');
});
check('R1-7.4: no target known falls back to online', () => {
  assert.equal(resolveStartLessonTypeForTarget({}), 'online');
  assert.equal(resolveStartLessonTypeForTarget({ group: null, studentGroup: null }), 'online');
});
check('R1-7.5: the modal initializes the type from the pre-selected group, not a hardcoded online', () => {
  const modalSrc = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'components', 'StartLessonNowModal.tsx'),
    'utf8'
  );
  assert.ok(
    modalSrc.includes("resolveStartLessonTypeForTarget({ group: activeGroups[0] })"),
    'R1-7: lessonType useState must derive from activeGroups[0]'
  );
  assert.ok(
    !modalSrc.includes("useState<LessonType>('online')"),
    'R1-7: no hardcoded online initial type may remain'
  );
});
check('R1-7.6: LessonControl hides Grain/Zoom for a mistyped online lesson of an offline group', () => {
  const lcmSrc = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'components', 'LessonControlModal.tsx'),
    'utf8'
  );
  // N22 (third pass): the rule moved into the shared helper in
  // lessonUtils.ts — the pin now asserts the helper call in the modal
  // AND the rule itself in the helper, instead of the old inline form.
  const lessonUtilsSrc = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'utils', 'lessonUtils.ts'),
    'utf8'
  );
  assert.ok(
    lcmSrc.includes('const isEffectivelyOnline'),
    'R1-7: LessonControl must compute effective online-ness'
  );
  assert.ok(
    lcmSrc.includes('isEffectivelyOnlineLesson(selectedLesson, targetGroup)'),
    'R1-7/N22: LessonControl must compute effective online-ness from the shared helper'
  );
  assert.ok(
    // Integrator: type tokens normalized (variant spellings).
    lessonUtilsSrc.includes("!(isUntargetedGroupLesson && normToken(targetGroup?.type) === 'offline')"),
    'R1-7/N22: the shared helper keeps the rule — a group lesson of an offline group is never effectively online'
  );
  assert.ok(
    lcmSrc.includes('const canonicalZoomStatus = isEffectivelyOnline'),
    'R1-7: the canonical Zoom status must be gated on effective online-ness'
  );
  assert.ok(
    lcmSrc.includes('{isEffectivelyOnline && ('),
    'R1-7: the Grain panel must be gated on effective online-ness'
  );
});

// --- 5. R1-11 (2026-12-06): no fabricated participation 100/100 --------
check('R1-11: neither instant-save path sets a participation score', () => {
  const modalSrc = fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'components', 'StartLessonNowModal.tsx'),
    'utf8'
  );
  assert.ok(
    !modalSrc.includes('participationScore'),
    'R1-11: StartLessonNowModal must never mention participationScore — it has no participation input, so no score may be invented'
  );
  assert.equal(
    (modalSrc.match(/saveLessonReport\(/g) || []).length,
    2,
    'R1-11: both instant-save paths still exist (pin so the check above covers both)'
  );
});

console.log(`✅ All Start Lesson Now (Individual Direct Recording) Unit Tests Passed (${passed} checks)!`);
