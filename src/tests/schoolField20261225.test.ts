/**
 * Student school field (2026-12-25) — companions pin test.
 * Validator batch cap, snapshot publishing (own student only), rules
 * allowlist/cap, and minimal form/report/Boody source pins.
 * Run: ./node_modules/.bin/tsx src/tests/schoolField20261225.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SET_STUDENT_SCHOOLS_MAX_BATCH,
  STUDENT_SCHOOL_MAX_CHARS,
  SET_STUDENT_CURRICULUMS_MAX_BATCH,
  validateTeacherCommand,
} from '../shared/teacherCommands';
import {
  buildParentPortalSnapshotForStudent,
  clampSnapshotToRules,
} from '../services/parentPortalSnapshotPublisher';
import { normalizeParentPortalDto } from '../shared/parentPortalTypes';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void): void => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const doc = (type: string, payload: Record<string, unknown>): any => ({
  id: `cmd-${type}`,
  type,
  payload,
  status: 'pending',
  createdAt: '2026-12-25T05:00:00.000Z',
  expiresAt: '2099-01-01T00:00:00.000Z',
  createdBy: 'mcp-server',
  ownerUid: 'teacher-uid-1',
});
const entries = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ studentId: `s${i + 1}`, school: 'الألسن' }));

check('caps are the agreed constants (batch 10, school 120 chars)', () => {
  assert.equal(SET_STUDENT_SCHOOLS_MAX_BATCH, 10);
  assert.equal(STUDENT_SCHOOL_MAX_CHARS, 120);
});

check('validator: batch of exactly 10 accepted, 11 refused whole (never truncated)', () => {
  assert.deepEqual(validateTeacherCommand(doc('set_student_schools', { entries: entries(10) })), { ok: true });
  const v = validateTeacherCommand(doc('set_student_schools', { entries: entries(11) }));
  assert.equal(v.ok, false);
  assert.equal((v as { reason: string }).reason, 'too_many_entries:set_student_schools_max_10');
});

check('validator: empty batch / duplicate / blank or over-long school refused', () => {
  assert.equal(validateTeacherCommand(doc('set_student_schools', { entries: [] })).ok, false);
  assert.equal(
    validateTeacherCommand(doc('set_student_schools', {
      entries: [{ studentId: 's1', school: 'أ' }, { studentId: 's1', school: 'ب' }],
    })).ok,
    false
  );
  assert.equal(
    validateTeacherCommand(doc('set_student_schools', { entries: [{ studentId: 's1', school: '  ' }] })).ok,
    false
  );
  assert.equal(
    validateTeacherCommand(doc('set_student_schools', {
      entries: [{ studentId: 's1', school: 'x'.repeat(121) }],
    })).ok,
    false
  );
});

check('validator: add_student school optional+validated; update_student school alone valid, "" clears', () => {
  assert.equal(validateTeacherCommand(doc('add_student', { name: 'أحمد', grade: 'Grade 5', groupId: 'g1', certificateName: 'Ahmed', parentPhone: '01000000000', school: 'الألسن' })).ok, true);
  assert.equal(validateTeacherCommand(doc('add_student', { name: 'أحمد', grade: 'Grade 5', groupId: 'g1', certificateName: 'Ahmed', parentPhone: '01000000000', school: '' })).ok, false);
  assert.equal(validateTeacherCommand(doc('update_student', { studentId: 's1', school: 'فيوتشرز' })).ok, true);
  assert.equal(validateTeacherCommand(doc('update_student', { studentId: 's1', school: '' })).ok, true);
  assert.equal(validateTeacherCommand(doc('update_student', { studentId: 's1', school: 'x'.repeat(121) })).ok, false);
});

const mkStudent = (extra: any = {}): any => ({
  id: 's1', name: 'S', groupId: 'g1', bundleSize: 4,
  paymentDueTiming: 'on_completion', ...extra,
});
const group: any = { id: 'g1', name: 'G', sessionCount: 4, paymentCycle: 'monthly' };

check('snapshot publishes student.school (trimmed) in own snapshot; absent when not recorded', () => {
  const withSchool = buildParentPortalSnapshotForStudent(
    mkStudent({ school: '  الألسن  ' }), group, [], [group], []);
  assert.equal(withSchool.student.school, 'الألسن');
  const without = buildParentPortalSnapshotForStudent(mkStudent(), group, [], [group], []);
  assert.equal('school' in without.student, false, 'no school recorded -> key absent, never invented/undefined');
  const blank = buildParentPortalSnapshotForStudent(mkStudent({ school: '   ' }), group, [], [group], []);
  assert.equal('school' in blank.student, false);
});

check('clampSnapshotToRules caps school at 120 and deletes a blank one', () => {
  const snap: any = buildParentPortalSnapshotForStudent(mkStudent({ school: 'x'.repeat(200) }), group, [], [group], []);
  assert.equal(snap.student.school.length, 120);
  const raw: any = { ...snap, student: { ...snap.student, school: '  ' } };
  assert.equal('school' in clampSnapshotToRules(raw).student, false);
});

check('portal DTO normalize keeps own school, drops blank; family picker never carries school', () => {
  const dto = normalizeParentPortalDto({
    student: { name: 'S', groupName: 'G', school: ' الألسن ' },
    homework: [], attendance: { present: 0, absent: 0, late: 0, last: [] },
    nextLesson: null, payment: { status: 'paid', amountDue: 0 }, feedback: null, lastUpdatedAt: '',
  });
  assert.equal(dto?.student.school, 'الألسن');
  const noSchool = normalizeParentPortalDto({
    student: { name: 'S', groupName: 'G' },
    homework: [], attendance: { present: 0, absent: 0, late: 0, last: [] },
    nextLesson: null, payment: { status: 'paid', amountDue: 0 }, feedback: null, lastUpdatedAt: '',
  });
  assert.equal(noSchool?.student.school, undefined);
  // Family-picker list type/normalizer must not gain a school field.
  const types = read('src/shared/parentPortalTypes.ts');
  const picker = types.slice(types.indexOf('normalizeParentPortalFamilyList'));
  assert.equal(picker.slice(0, picker.indexOf('emptyParentPortalDto')).includes('school'), false);
});

check('firestore.rules: set_student_schools allowlisted + student.school capped at 120', () => {
  const rules = read('firestore.rules');
  assert.ok(rules.includes("'set_student_schools'"), 'teacher-command allowlist includes set_student_schools');
  assert.ok(rules.includes("data.student.school.size() <= 120"), 'snapshot student.school cap');
});

check('form pins: add + profile forms carry an optional school field with suggestions', () => {
  const add = read('src/components/AddStudentModal.tsx');
  assert.ok(add.includes('id="fld-addstudentmodal-school"') && add.includes('dl-school-suggestions'));
  const profile = read('src/components/StudentProfileModal.tsx');
  assert.ok(profile.includes('id="fld-studentprofile-school"') && profile.includes('dl-student-school-suggestions'));
});

check('report pins: parent report + reports list show school only when recorded', () => {
  assert.ok(/activeStudent\?\.school/.test(read('src/components/ArabicParentReportModal.tsx')));
  assert.ok(/\.school \|\| ''\)\.trim\(\)/.test(read('src/components/ReportsView.tsx')));
});

check('Boody pins: school action field + grounding guard (only a school Abdo said)', () => {
  for (const rel of ['src/utils/aiAssistant.ts', 'src/utils/aiAssistantCore.ts']) {
    const src = read(rel);
    assert.ok(src.includes('schoolInQuestion'), `${rel}: invented-school grounding guard`);
    assert.ok(/school\?: string/.test(src), `${rel}: add/update student school field`);
  }
});

check('MCP pins: set_student_schools tool + list_students school, batch cap in schema', () => {
  const mcp = read('src/api/mcpServer.ts');
  assert.ok(mcp.includes("type: 'set_student_schools'"));
  assert.ok(mcp.includes('school: studentSchoolOfSnapshot(snap)'));
  assert.ok(mcp.includes('.max(\n          SET_STUDENT_SCHOOLS_MAX_BATCH,'));
});


check('curriculumType: batch 10 ok, 11 refused, snapshot own only', () => {
  assert.equal(SET_STUDENT_CURRICULUMS_MAX_BATCH, 10);
  const e=(n:number)=>Array.from({length:n},(_,i)=>({studentId:`s${i+1}`,curriculumType:'Dabei!'}));
  assert.equal(validateTeacherCommand(doc('set_student_curriculums',{entries:e(10)})).ok,true);
  assert.equal(validateTeacherCommand(doc('set_student_curriculums',{entries:e(11)})).ok,false);
  const snap=buildParentPortalSnapshotForStudent(mkStudent({curriculumType:' Dabei! '}),group,[],[group],[]);
  assert.equal((snap.student as any).curriculumType,'Dabei!');
  assert.ok(read('firestore.rules').includes("'set_student_curriculums'"));
  assert.ok(read('src/api/mcpServer.ts').includes("type: 'set_student_curriculums'"));
});
console.log(`✅ schoolField20261225 passed (${passed} checks)`);
