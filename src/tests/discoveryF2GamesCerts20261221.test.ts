import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeTemplateGameAccuracy,
  decideTemplateGameEnd,
  isTemplateGamePassed,
} from '../shared/components/games/useTemplateGameQuestions';
import { buildSetGameStatsMap } from '../shared/lernstudioGameResults';
import {
  decideCertificateAttendance,
  pickLatestStudentCertificate,
  resolveInitialCertificateRecipientName,
} from '../utils/certificateUtils';
import { buildOneTapCertificatePrefill } from '../components/certificates/CreateCertificateModal';

console.log('--- Discovery F2 games + certificates ---');

// 1. 59.5% must not round into the >=60% victory rule.
assert.equal(computeTemplateGameAccuracy(25, 42), 59, '25/42 = 59.5% floors to 59');
assert.equal(isTemplateGamePassed(25, 42), false, '59.5% does not pass');
assert.equal(decideTemplateGameEnd(computeTemplateGameAccuracy(25, 42)).showVictory, false);
assert.equal(computeTemplateGameAccuracy(3, 5), 60, 'exact 60% still passes');
assert.equal(isTemplateGamePassed(3, 5), true);
assert.equal(computeTemplateGameAccuracy(2, 3), 66, 'accuracy never overstates');

// 2. No local game accuracy computation rounds into the threshold.
for (const f of [
  'src/shared/components/games/LernstudioMemoryGame.tsx',
  'src/shared/components/games/LernstudioRaceGame.tsx',
  'src/shared/components/games/LernstudioSentenceGame.tsx',
  'src/shared/components/games/LernstudioTicTacToeGame.tsx',
  'src/shared/components/games/LernstudioTugOfWarGame.tsx',
  'src/shared/components/games/LernstudioUltimateTicTacToeGame.tsx',
  'src/shared/components/games/LernstudioWheelGame.tsx',
  'src/shared/components/LernstudioGameRunner.tsx',
  'src/shared/components/LernstudioClassroomBoard.tsx',
]) {
  const src = readFileSync(f, 'utf8');
  const accLines = src.split('\n').filter(l => /accuracy|classroomAccuracy|computeAccuracy/.test(l) && l.includes('Math.round'));
  assert.deepEqual(accLines, [], `${f}: accuracy must floor, not round`);
}

// 3. Stored-result invariants + NaN-safe stats.
const resultsSrc = readFileSync('src/shared/lernstudioGameResults.ts', 'utf8');
// Stale pin 2026-12-21: resultFlag stronger than Boolean (passed:'false'
// is no longer truthy); >=60% gate unchanged.
assert.ok(resultsSrc.includes('passed: resultFlag(result.passed) && accuracy >= 60'), 'passed below 60% is stored as a fail');
const stats = buildSetGameStatsMap([
  { id: 'a', setId: 's1', gameMode: 'quiz' as never, score: Number.NaN, accuracy: Number.NaN, playedAt: Number.NaN },
  { id: 'b', setId: 's1', gameMode: 'quiz' as never, score: 50, accuracy: 80, playedAt: 10 },
]);
assert.equal(stats.get('s1')?.bestScore, 50, 'NaN score does not poison best');
assert.equal(stats.get('s1')?.lastAccuracy, 80);

// 4. Arabic certificate reopens with the Arabic recipient, not Latin.
assert.equal(
  resolveInitialCertificateRecipientName(
    { language: 'ar', recipientName: 'علي أحمد', studentCertificateName: 'Ali Ahmed' },
    { name: 'علي أحمد', certificateName: 'Ali Ahmed' }
  ),
  'علي أحمد'
);
assert.equal(
  resolveInitialCertificateRecipientName(
    { language: 'de', recipientName: 'Ali Ahmed', studentCertificateName: 'Ali Ahmed' },
    { name: 'علي أحمد', certificateName: 'Ali Ahmed' }
  ),
  'Ali Ahmed'
);

// 5. Attendance type from the exact fraction.
assert.equal(decideCertificateAttendance({ presentCount: 199, lateCount: 0, absentCount: 1 }).type, 'excellent_attendance', '199/200 is not perfect');
assert.equal(decideCertificateAttendance({ presentCount: 8, lateCount: 0, absentCount: 1 }).attendanceRate, 89, 'display rate keeps normal rounding');
assert.equal(decideCertificateAttendance({ presentCount: 224, lateCount: 0, absentCount: 26 }).type, 'achievement', '89.6% is not excellent');
assert.equal(decideCertificateAttendance({ presentCount: 9, lateCount: 1, absentCount: 0 }).type, 'perfect_attendance');
assert.equal(
  buildOneTapCertificatePrefill({ presentCount: 199, lateCount: 0, absentCount: 1 }).type,
  'excellent_attendance'
);

// 6. Deleted certificates are never the parent-report certificate.
const latest = pickLatestStudentCertificate(
  [
    { studentId: 's1', createdAt: 100 },
    { studentId: 's1', createdAt: 200, deleted: true },
    { studentId: 's2', createdAt: 300 },
  ],
  's1'
);
assert.equal(latest?.createdAt, 100, 'deleted latest is skipped');

// 7. Bulk defaults + script-crossing edits + archived groups.
const bulk = readFileSync('src/components/certificates/BulkCertificateModal.tsx', 'utf8');
assert.ok(bulk.includes("getCertificateDefaultText('achievement', 'de').title"), 'bulk title defaults in German');
assert.ok(bulk.includes("if ((language === 'ar') !== (newLang === 'ar')) setLatinNamesEdits({})"), 'name edits do not cross scripts');
assert.ok(bulk.includes('activeGroups.map'), 'bulk dropdown lists active groups only');

// 8. Boody/MCP generate_certificate: teacher name, own-language text,
// Arabic-script Latin name refused, archived refused.
const exec = readFileSync('src/services/teacherCommandExecutors.ts', 'utf8');
assert.ok(exec.includes('getTeacherEnglishName(getTeacherProfile(ctx), TEACHER_BRAND_NAME)') && exec.includes('getTeacherArabicName(getTeacherProfile(ctx), TEACHER_BRAND_NAME_AR)'), 'signature carries the teacher/brand name in the certificate language (Team34)');
assert.ok(exec.includes('getCertificateDefaultText(type, language).description'), 'description in certificate language');
assert.ok(exec.includes('اسم الشهادة مكتوب بالعربية'), 'Arabic-script Latin name refused');
// Integrator: effective-archived isArchivedRecord.
assert.ok(exec.includes('isArchivedRecord(student)'), 'archived student refused');

// 9. hideTeacherBranding must not return; crest always in renderer.
const renderer = readFileSync('src/components/certificates/templates/CertificateRenderer.tsx', 'utf8');
assert.ok(renderer.includes('TeacherCrestLogo'), 'teacher crest always rendered');
assert.ok(!renderer.includes('hideTeacherBranding'));

console.log('Discovery F2 games + certificates: all assertions passed');
