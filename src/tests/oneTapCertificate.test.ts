import assert from 'node:assert/strict';
import { buildOneTapCertificatePrefill } from '../components/certificates/CreateCertificateModal';

console.log('--- Running One-Tap Certificate Unit Tests ---');

// Test 1: Perfect attendance (100%) picks the perfect-attendance type
const perfect = buildOneTapCertificatePrefill({
  level: 'A1.2',
  grade: 'Grade 11',
  presentCount: 10,
  lateCount: 0,
  absentCount: 0
});
assert.equal(perfect.type, 'perfect_attendance', '10/10 attendance should pick perfect_attendance');
assert.equal(perfect.language, 'de', 'One-tap certificate defaults to German');
assert.equal(perfect.courseOrLevelTitle, 'Deutschkurs A1.2', 'Title should use the group academic level');
assert.equal(perfect.gradeOrScore, '100% (10/10)', 'Score should show the attendance rate and count');

// Test 2: 90%+ attendance picks excellent_attendance (boundary: exactly 90%)
const excellent = buildOneTapCertificatePrefill({
  level: 'A1.1',
  grade: 'Grade 10',
  presentCount: 9,
  lateCount: 0,
  absentCount: 1
});
assert.equal(excellent.type, 'excellent_attendance', '9/10 attendance (90%) should pick excellent_attendance');
assert.equal(excellent.gradeOrScore, '90% (9/10)', 'Score should show 90% (9/10)');

// Test 3: Below 90% falls back to the general achievement type
const regular = buildOneTapCertificatePrefill({
  level: 'A2',
  grade: 'Grade 10',
  presentCount: 8,
  lateCount: 0,
  absentCount: 2
});
assert.equal(regular.type, 'achievement', '8/10 attendance (80%) should pick achievement');
assert.equal(regular.courseOrLevelTitle, 'Deutschkurs A2', 'Title should use the group level A2');
assert.equal(regular.gradeOrScore, '80% (8/10)', 'Score should show 80% (8/10)');

// Test 4: Late counts as attended — 9 present + 1 late is still 100%
const withLate = buildOneTapCertificatePrefill({
  level: 'A1.2',
  grade: 'Grade 11',
  presentCount: 9,
  lateCount: 1,
  absentCount: 0
});
assert.equal(withLate.type, 'perfect_attendance', 'Late students were there — 9 present + 1 late is 100%');
assert.equal(withLate.gradeOrScore, '100% (10/10)', 'Score should count late as attended');

// Test 5: No completed lessons yet — achievement, no score, no crash
const noLessons = buildOneTapCertificatePrefill({
  level: 'A1.1',
  grade: 'Grade 10',
  presentCount: 0,
  lateCount: 0,
  absentCount: 0
});
assert.equal(noLessons.type, 'achievement', 'No lessons yet should fall back to achievement');
assert.equal(noLessons.gradeOrScore, undefined, 'No lessons yet means no attendance score');
assert.equal(noLessons.courseOrLevelTitle, 'Deutschkurs A1.1', 'Title still uses the level with no lessons');

// Test 6: Group level wins over the school grade
const levelWins = buildOneTapCertificatePrefill({
  level: 'B1',
  grade: 'Grade 10',
  presentCount: 5,
  lateCount: 0,
  absentCount: 0
});
assert.equal(levelWins.courseOrLevelTitle, 'Deutschkurs B1', 'Group level should win over the school grade');

// Test 7: CEFR grade is used when there is no group level
const cefrGrade = buildOneTapCertificatePrefill({
  grade: 'A2',
  presentCount: 5,
  lateCount: 0,
  absentCount: 0
});
assert.equal(cefrGrade.courseOrLevelTitle, 'Deutschkurs A2', 'A CEFR grade should be used as the course level');

// Test 8: A plain school grade is NOT forced into the title —
// the modal falls back to its own default title instead
const schoolGrade = buildOneTapCertificatePrefill({
  grade: 'Grade 10',
  presentCount: 5,
  lateCount: 0,
  absentCount: 0
});
assert.equal(schoolGrade.courseOrLevelTitle, undefined, 'Grade 10 must not become "Deutschkurs Grade 10"');

// Test 9: Level whitespace is trimmed
const paddedLevel = buildOneTapCertificatePrefill({
  level: '  B1  ',
  grade: 'Grade 10',
  presentCount: 1,
  lateCount: 0,
  absentCount: 0
});
assert.equal(paddedLevel.courseOrLevelTitle, 'Deutschkurs B1', 'Level whitespace should be trimmed');

// Test 10: 89% stays achievement (just under the 90% boundary)
const justUnder = buildOneTapCertificatePrefill({
  level: 'A1.2',
  grade: 'Grade 11',
  presentCount: 8,
  lateCount: 0,
  absentCount: 1
});
assert.equal(justUnder.type, 'achievement', '8/9 attendance (89%) should stay achievement, not excellent_attendance');
assert.equal(justUnder.gradeOrScore, '89% (8/9)', 'Score should show 89% (8/9)');

console.log('✅ All One-Tap Certificate Unit Tests Passed Successfully!');
