// Review23 ROUND14 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-13 deduped): class-code leading zeros/KG order/
// default grade, teacher-name script leak, certificate recipient script
// + infinite attendance, verb search folding, set grade/kind/sort,
// team-name substring + locale variants, dictation word order,
// azkar completion prototype period + cairoInstant overflow,
// review-list key normalization bypasses.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round14Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import { compareClassCodes, normalizeClassCode } from '../utils/classNormalizer';
import {
  getTeacherArabicName,
  getTeacherEnglishName,
  isGenericTeacherName,
  TEACHER_BRAND_NAME,
  TEACHER_BRAND_NAME_AR
} from '../utils/teacherUtils';
import {
  decideCertificateAttendance,
  resolveCertificateRecipientName,
  resolveInitialCertificateRecipientName
} from '../utils/certificateUtils';
import { searchVerbs } from '../shared/verbEngine';
import {
  filterAndSortHomeworkSets,
  getLocalizedTeamName,
  getLernstudioTranslations,
  getWheelSegments,
  matchesGradeFilter,
  resolveHomeworkSetKind
} from '../shared/lernstudioTranslations';
import { judgeDictationAttempt } from '../shared/germanDictation';
import { azkarCompletion, emptyAzkarProgress } from '../services/worship/azkarProgress';
import { cairoInstant } from '../services/worship/prayerTimes';
import {
  filterDismissedReviewWords,
  pruneLearnedReviewWords
} from '../utils/homeworkIdeas';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('class code: leading zeros canonical, KG before grade 1, junk default invents nothing', () => {
  assert.equal(normalizeClassCode('01A'), '1A');
  assert.equal(normalizeClassCode('01/2'), '1B');
  assert.equal(normalizeClassCode('Grade 01'), '1A');
  assert.equal(normalizeClassCode('٠١A'), '1A');
  assert.ok(compareClassCodes('KG2A', '1A') < 0, 'KG2 sorts before grade 1');
  assert.ok(compareClassCodes('KG1A', 'KG2A') < 0);
  assert.equal(normalizeClassCode('', '13'), '');
  assert.equal(normalizeClassCode('B', '99'), 'B'); // section kept, junk grade not invented
  assert.equal(normalizeClassCode('', ' 07 '), '7A');
});

check('teacher name: wrong-script profile name never beats the brand fallback', () => {
  assert.equal(
    getTeacherEnglishName({ displayName: 'عبد الرحمن غريب' } as any, TEACHER_BRAND_NAME),
    TEACHER_BRAND_NAME
  );
  assert.equal(
    getTeacherArabicName({ displayName: 'Abdul-rahman Ghareeb' } as any, TEACHER_BRAND_NAME_AR),
    TEACHER_BRAND_NAME_AR
  );
  // Mixed real name still wins; generic with punctuation/spacing is generic.
  assert.equal(
    getTeacherEnglishName({ displayName: 'Herr عبد الرحمن' } as any, TEACHER_BRAND_NAME),
    'Herr عبد الرحمن'
  );
  assert.equal(
    getTeacherEnglishName({ displayNameEn: 'عبد الرحمن' } as any, TEACHER_BRAND_NAME),
    TEACHER_BRAND_NAME
  );
  assert.equal(
    getTeacherArabicName({ displayNameAr: 'Abdul-rahman' } as any, TEACHER_BRAND_NAME_AR),
    TEACHER_BRAND_NAME_AR
  );
  assert.equal(isGenericTeacherName('Teacher.'), true);
  assert.equal(isGenericTeacherName('Authorized   Instructor'), true);
  assert.equal(isGenericTeacherName('المعلم.'), true);
});

check('certificate: Arabic recipient is missing on Latin cert; infinite counts never NaN', () => {
  const fromStudent = resolveCertificateRecipientName('de', { certificateName: 'جودي محمد' } as any);
  assert.equal(fromStudent.isMissing, true);
  assert.equal(fromStudent.name, '');
  const custom = resolveCertificateRecipientName('en', undefined, 'جودي محمد');
  assert.equal(custom.isMissing, true);
  assert.equal(
    resolveInitialCertificateRecipientName(
      { language: 'de', recipientName: 'جودي محمد', studentCertificateName: 'جودي' },
      { name: 'جودي محمد', certificateName: '' }
    ),
    ''
  );
  const junk = decideCertificateAttendance({ presentCount: Infinity, lateCount: 0, absentCount: 1 });
  assert.ok(Number.isFinite(junk.attendanceRate ?? 0), `rate finite: ${junk.attendanceRate}`);
  assert.notEqual(junk.type, 'perfect_attendance');
});

check('verb search: digraph/plain-umlaut/Arabic-variant queries find the verb', () => {
  for (const q of ['koennen', 'konnen', 'können', 'muessen', 'mussen']) {
    assert.ok(
      searchVerbs(q).some((v) => v.infinitive === 'können' || v.infinitive === 'müssen'),
      `${q} finds its verb`
    );
  }
  assert.ok(searchVerbs('يجب').some((v) => v.infinitive === 'müssen'));
});

check('sets: KG preschool, A10 is not A1, junk kind inferred, future set does not pin first', () => {
  assert.equal(matchesGradeFilter({ grade: 'KG1' } as any, 'preschool'), true);
  assert.equal(matchesGradeFilter({ title: 'KG Farben' } as any, 'preschool'), true);
  assert.equal(matchesGradeFilter({ grade: 'A10' } as any, 'level_a1'), false);
  assert.equal(matchesGradeFilter({ level: 'a1' } as any, 'level_a1'), true);
  assert.equal(
    resolveHomeworkSetKind({ setKind: 'junk-kind', items: [{ id: '1', german: 'der Hund', arabic: 'كلب' }] } as any),
    'vocab'
  );
  const sorted = filterAndSortHomeworkSets(
    [
      { id: 'future', title: 'Future', createdAt: '2999-01-01T00:00:00.000Z', items: [] },
      { id: 'today', title: 'Today', createdAt: new Date().toISOString(), items: [] }
    ] as any,
    '',
    'all'
  );
  assert.equal(sorted[0].id, 'today');
});

check('games i18n: team substring traps + locale variants resolve like base lang', () => {
  assert.equal(getLocalizedTeamName('redwood', 'en', 'Redwood'), 'Redwood');
  assert.equal(getLocalizedTeamName('blueberry', 'en', 'Blueberry'), 'Blueberry');
  assert.equal(getLocalizedTeamName('botanical', 'en', 'Botanical'), 'Botanical');
  assert.equal(getLocalizedTeamName('teamRed', 'de-DE'), 'Team Rot 🦁');
  assert.equal(getWheelSegments('de-DE')[0].label, '100 Pkt');
  assert.equal(getWheelSegments('en-US')[0].label, '100 Pts');
  assert.equal(
    getLernstudioTranslations('de-DE').hubTitle,
    getLernstudioTranslations('de').hubTitle
  );
});

check('dictation: scrambled sentence is not a perfect score', () => {
  const scrambled = judgeDictationAttempt(
    'Ich gehe heute zur Schule',
    'Schule zur heute gehe Ich'
  );
  assert.ok(scrambled.score < 0.8, `scrambled score ${scrambled.score}`);
  assert.notEqual(scrambled.verdict, 'exact');
  // Dropping one word with the rest in order stays close.
  const dropped = judgeDictationAttempt('Ich gehe heute zur Schule', 'Ich gehe zur Schule');
  assert.equal(dropped.verdict, 'close');
});

check('worship: azkar completion prototype period safe; cairoInstant clamps overflow', () => {
  const progress = emptyAzkarProgress('2026-12-21');
  assert.deepEqual(azkarCompletion(progress, '__proto__' as any), {
    done: 0, total: 0, percent: 0, completedRepeats: 0, totalRepeats: 0, repeatPercent: 0
  });
  assert.deepEqual(azkarCompletion(progress, 'constructor' as any).total, 0);
  assert.ok(Number.isFinite(cairoInstant('2026-12-21', 1e15).getTime()));
  assert.ok(Number.isFinite(cairoInstant('2026-12-21', -1e15).getTime()));
});

check('homework review: unnormalized stored/dismissed keys still prune and dismiss', () => {
  const stored = [
    { key: 'Hund', germanWord: 'der Hund', incorrectCount: 2, studentIds: ['s1'] },
    { key: 'katze', germanWord: 'die Katze', incorrectCount: 1, studentIds: ['s1'] }
  ] as any;
  const submissions = [
    {
      studentId: 's1',
      updatedAt: '2026-12-20T10:00:00.000Z',
      responses: [{ germanWord: 'hund', isCorrect: true }]
    }
  ] as any;
  const pruned = pruneLearnedReviewWords(stored, submissions, { studentIds: ['s1'] });
  assert.deepEqual(pruned.map((w) => w.key), ['katze']);
  const kept = filterDismissedReviewWords(stored, [' HUND ']);
  assert.deepEqual(kept.map((w) => w.key), ['katze']);
});

console.log(`\n${passed} checks passed`);
