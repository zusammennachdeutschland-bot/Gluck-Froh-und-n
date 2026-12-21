// Review23 ROUND20 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-19 deduped): B1 verbs leaking past the A2 cap
// (builtin grammar/topic groups, game-setup picker, two distractor
// pools), homework open-for-students status variants, dictation NFD
// umlauts, certificate attendance status/id variants, imported-set
// grade B1/Arabic digits, qtc param casing.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round20TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_VERBS, BUILTIN_VERB_GROUPS, VERBS_BY_ID } from '../shared/verbLibrary/verbGroups';
import {
  isHomeworkAssignmentOpenForStudents,
  parseQuestionTypeCountsParam
} from '../shared/homeworkStorageSync';
import {
  classifyRecognitionError,
  judgeDictationAttempt,
  normalizeGermanForDictation
} from '../shared/germanDictation';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
import { sanitizeImportedSetGrade } from '../shared/lernstudioAiUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('A2 cap: builtin grammar/topic verb groups carry no B1 verbs', () => {
  assert.ok(ALL_VERBS.some((v) => v.level === 'B1'), 'library itself keeps B1 data');
  for (const group of BUILTIN_VERB_GROUPS) {
    if (group.category === 'cefr') continue; // A1/A2/B1 reference groups
    const b1 = group.verbIds.filter((id) => VERBS_BY_ID.get(id)?.level === 'B1');
    assert.deepEqual(b1, [], `${group.id} leaks ${b1.length} B1 verbs into play/homework`);
    assert.ok(group.verbIds.length > 0, group.id);
  }
});

check('A2 cap: game setup picker and distractor pools exclude B1', () => {
  const setup = readFileSync('src/shared/components/LernstudioGameSetupScreen.tsx', 'utf8');
  assert.ok(!setup.includes('{BUILTIN_VERB_GROUPS.map('), 'setup offers the B1-only group');
  const runner = readFileSync('src/shared/components/LernstudioGameRunner.tsx', 'utf8');
  assert.ok(
    !runner.includes('buildVerbSentenceGapExercise(currentVerbEntry, ALL_VERBS)'),
    'game runner distractor pool is ALL_VERBS incl. B1'
  );
  const board = readFileSync('src/shared/components/LernstudioClassroomBoard.tsx', 'utf8');
  assert.ok(
    !/resolvedVerbPool\.length >= 4 \? resolvedVerbPool : ALL_VERBS\s*\n/.test(board),
    'classroom board fallback pool is ALL_VERBS incl. B1'
  );
});

check('homework open: padded/cased/archived status variants stay closed', () => {
  const open = (hw: any) => isHomeworkAssignmentOpenForStudents(hw);
  assert.equal(open({ id: 'a', status: 'open' }), true);
  assert.equal(open({ id: 'a', status: ' Closed ' }), false);
  assert.equal(open({ id: 'a', status: 'ARCHIVED' }), false);
  assert.equal(open({ id: 'a', status: 'deleted' }), false);
  assert.equal(open({ id: 'a', archived: true }), false);
  assert.equal(open({ id: 'a', archived: 'true' }), false);
  assert.equal(open({ id: 'a', deleted: 'true' }), false);
  assert.equal(open({ id: 'a', revoked: 'true' }), false);
  assert.equal(open({ id: 'a', isActive: 'false' }), false);
  assert.equal(open({ id: 'a', isActive: false }), false);
  assert.equal(open({ id: '  ', status: 'open' }), false);
});

check('qtc param: padded/cased type still parses', () => {
  assert.deepEqual(parseQuestionTypeCountsParam(' TRUE_FALSE : 5 '), { true_false: 5 });
  assert.deepEqual(parseQuestionTypeCountsParam('true_false:5,choice_2:3'), {
    true_false: 5,
    choice_2: 3
  });
});

check('dictation: NFD umlaut normalizes like NFC, error code canonical', () => {
  assert.equal(normalizeGermanForDictation('schön'), normalizeGermanForDictation('schön'));
  assert.equal(judgeDictationAttempt('schön', 'schön').verdict, 'exact');
  assert.equal(judgeDictationAttempt('der grüne Apfel', 'der grüne Apfel').verdict, 'exact');
  assert.equal(classifyRecognitionError(' NETWORK '), 'network');
  assert.equal(classifyRecognitionError('Not-Allowed'), 'permission');
});

check('certificate attendance: status/id variants, archived lesson excluded', () => {
  const lesson = (o: any) => ({
    id: 'l1',
    status: 'completed',
    studentId: 's1',
    report: { attendanceStatus: 'present' },
    ...o
  });
  const count = (lessons: any[], sid = 's1') =>
    countStudentAttendanceForCertificate(lessons as any, sid, null, null, null);
  assert.deepEqual(count([lesson({})]), { presentCount: 1, lateCount: 0, absentCount: 0 });
  assert.equal(count([lesson({ status: ' Completed ' })]).presentCount, 1);
  assert.equal(count([lesson({ report: { attendanceStatus: ' Present ' } })]).presentCount, 1);
  assert.equal(count([lesson({ archived: true })]).presentCount, 0);
  assert.equal(count([lesson({ status: ' Cancelled ' })]).presentCount, 0);
  assert.equal(
    count([lesson({ report: { studentAttendance: { ' s1 ': 'late' } } })]).lateCount,
    1
  );
  assert.equal(count([lesson({}), lesson({ id: ' l1 ' })]).presentCount, 1, 'padded dup id');
  assert.equal(count([lesson({})], ' s1 ').presentCount, 1, 'padded student id');
});

check('imported grade: B1/B2 above cap dropped, Arabic digits recognised', () => {
  assert.equal(sanitizeImportedSetGrade('B1'), undefined);
  assert.equal(sanitizeImportedSetGrade('B2'), undefined);
  assert.equal(sanitizeImportedSetGrade('Grade 3 (B1)'), undefined);
  assert.equal(sanitizeImportedSetGrade('A1'), 'A1');
  assert.equal(sanitizeImportedSetGrade('A2'), 'A2');
  assert.ok(sanitizeImportedSetGrade('جريد ٣'));
  assert.ok(sanitizeImportedSetGrade('Grade 5'));
  assert.equal(sanitizeImportedSetGrade('Grade 99'), undefined);
});

console.log(`\n${passed} checks passed`);
