// Review23 ROUND25 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-24 deduped): certificate tombstone spellings
// (isDeleted/deletedAt/status) + string counts + ISO createdAt +
// Arabic-digit issue date + junk-field crashes, review-list
// 'false'-string isCorrect/pending + padded student ids + string
// counts, homework recording picker padded matched ids/epoch dates,
// memory/sorting NFD duplicates + hasArticles 'false'/padded
// verb_group, grammar allowAnswerless/ignorePunctuation 'false' +
// localized junk + nested heavy-media sync strip, Quran string
// counts/padded daily date/epoch updatedAt, worship notification id
// junk kind/string slot/padded date, gamification 'false' answers +
// string snapshot numbers + junk arrays spreading into chars, and
// game-result string numbers + passed:'false' at >=60%.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round25TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  countStudentAttendanceForCertificate,
  decideCertificateAttendance,
  pickLatestStudentCertificate,
  resolveInitialCertificateRecipientName,
  validateCertificateForm,
} from '../utils/certificateUtils';
import {
  collectWrongWordsFromSubmissions,
  filterRecordingsForHomework,
  mergeReviewLists,
} from '../utils/homeworkIdeas';
import {
  extractSortingItems,
  generateMemoryCards,
  isArticleGameSupported,
} from '../shared/lernstudioQuestionAdapter';
import {
  evaluateNormalizedGrammarAnswer,
  getGrammarLessonExercises,
  getLocalizedGrammarField,
  stripHeavyGrammarMediaForSync,
} from '../shared/grammarEngine';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import {
  isWorshipNotificationId,
  worshipNotificationId,
} from '../services/worship/worshipNotifications';
import {
  applyAnswerGamification,
  applyBonusCardSelection,
  createInitialGamificationState,
  restoreGamificationStateFromSnapshot,
} from '../shared/homeworkGamification';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('certificates: tombstone spellings, string counts, ISO latest, junk fields', () => {
  assert.deepEqual(
    decideCertificateAttendance({ presentCount: '9', lateCount: '1', absentCount: '0' } as any),
    { type: 'perfect_attendance', attendanceRate: 100, attended: 10, completed: 10 },
  );
  const counts = countStudentAttendanceForCertificate([
    { id: '1', status: 'completed', isDeleted: true, report: { studentAttendance: { s: 'present' } } },
    { id: '2', status: 'completed', deletedAt: 123, report: { studentAttendance: { s: 'absent' } } },
    { id: '3', status: 'completed', report: { studentAttendance: { s: 'حاضر' } } },
    { id: '4', status: 'completed', report: { studentAttendance: { s: 'متأخر' } } },
    { id: '5', status: 'canceled', report: { studentAttendance: { s: 'absent' } } },
  ] as any, 's', null, null, null);
  assert.deepEqual(counts, { presentCount: 1, lateCount: 1, absentCount: 0 });
  const latest = pickLatestStudentCertificate([
    { id: 'old', studentId: 's', createdAt: 1000 },
    { id: 'del', studentId: 's', createdAt: 9000, isDeleted: true },
    { id: 'delAt', studentId: 's', createdAt: 8000, deletedAt: 123 },
    { id: 'iso', studentId: 's', createdAt: new Date(Date.now() - 1000).toISOString() },
  ] as any, 's') as any;
  assert.equal(latest?.id, 'iso', 'deleted spelling picked / ISO createdAt ignored');
  assert.equal(validateCertificateForm({
    language: 'de', student: { isDeleted: true }, recipientName: 'Ali',
    issueDate: '2026-12-01', today: '2026-12-21',
  } as any), 'student_archived');
  assert.equal(validateCertificateForm({
    language: 'de', student: {}, recipientName: 'Ali',
    issueDate: '٢٠٢٦-١٢-٠١', today: '2026-12-21',
  } as any), null, 'Arabic-digit issue date refused');
  // Junk-typed ids/names must not crash the form/reopen paths.
  // R37: numeric ids are real ids now — 5 -> 6 is a student change
  // (stronger), while the numeric/string twin 5/'5' is the same student.
  assert.equal(validateCertificateForm({
    language: 'de', student: {}, recipientName: 'Ali', issueDate: '2026-12-01',
    isEditingExisting: true, originalStudentId: 5, studentId: 6, today: '2026-12-21',
  } as any), 'student_changed');
  assert.equal(validateCertificateForm({
    language: 'de', student: {}, recipientName: 'Ali', issueDate: '2026-12-01',
    isEditingExisting: true, originalStudentId: 5, studentId: '5', today: '2026-12-21',
  } as any), null);
  assert.equal(resolveInitialCertificateRecipientName(
    { language: 'arabic', recipientName: 42 } as any, { name: 'علي' },
  ), 'علي');
});

check('homework review list: false-strings, padded ids, string counts', () => {
  const wrong = collectWrongWordsFromSubmissions([
    { studentId: ' s1 ', responses: [{ germanWord: 'Hund', isCorrect: 'false', pendingServerGrading: 'false' }] },
  ] as any, { studentIds: [' s1 '], arabicByGerman: { Hund: 'كلب' } });
  assert.equal(wrong.length, 1, "'false' isCorrect/pending or padded id dropped the wrong word");
  assert.equal(wrong[0].arabic, 'كلب', 'unnormalized arabicByGerman key missed');
  assert.deepEqual(wrong[0].studentIds, ['s1']);
  const merged = mergeReviewLists([
    { key: 'hund', germanWord: ' Hund ', incorrectCount: '3', studentIds: [' s1 ', 's1'] },
  ] as any);
  assert.equal(merged.length, 1, 'string incorrectCount dropped the review word');
  assert.equal(merged[0].incorrectCount, 3);
  assert.deepEqual(merged[0].studentIds, ['s1']);
});

check('homework recordings: padded matched ids, whitespace group, epoch dates', () => {
  const picked = filterRecordingsForHomework([
    { id: ' 1 ', recordingUrl: ' https://x/1 ', matchedGroupId: ' g1 ', startDatetime: '2026-12-20T10:00:00Z' },
    { id: '1', recordingUrl: 'https://x/dup', matchedGroupId: 'g1', startDatetime: '2026-12-18T10:00:00Z' },
    { id: '2', recordingUrl: 'https://x/2', matchedGroupId: '   ', startDatetime: Date.parse('2026-12-21T10:00:00Z') },
    { id: '3', recordingUrl: 'https://x/3', matchedStudentIds: [' s1 '], startDatetime: '2026-12-19T10:00:00Z' },
    { id: '4', recordingUrl: 'https://x/4', matchedGroupId: 'other', startDatetime: '2026-12-21T11:00:00Z' },
  ] as any, { groupId: ' g1 ', studentIds: [' s1 '] });
  assert.deepEqual(picked.map((r: any) => r.id), ['1', '3', '2'],
    'matched first (newest), then unmatched; padded dup/other-group excluded');
  assert.equal((picked[0] as any).recordingUrl, 'https://x/1');
});

check('memory/sorting/article games: NFD duplicates and false-string gates', () => {
  const nfd = 'Ma\u0308dchen';
  const cards = generateMemoryCards([
    { id: '1', german: 'das Mädchen', arabic: 'بنت' },
    { id: '2', german: `das ${nfd}`, arabic: 'فتاة' },
    { id: '3', german: 'der Hund', arabic: 'كلب' },
    { id: '4', german: 'Hund', arabic: 'كلب صغير' },
  ] as any, 4, ' AR ', () => 0.5);
  assert.equal(cards.length, 4, 'NFD/article twins dealt as separate memory pairs');
  assert.equal(generateMemoryCards(
    [{ id: '1', german: 'Hund', arabic: 'كلب' }] as any, 1, 42 as any, () => 0.5,
  ).length, 2, 'junk language crashed memory cards');
  const sorting = extractSortingItems([
    { id: '1', german: 'das Mädchen', article: 'das' },
    { id: '2', german: `das ${nfd}`, article: 'das' },
    { id: '3', german: 'der Hund.', article: 'der' },
    { id: '4', german: 'der Hund', article: 'der' },
  ] as any, () => 0.5);
  assert.equal(sorting.length, 2, 'NFD/punctuated noun twins both sortable');
  const nouns = [{ id: '1', german: 'der Hund' }, { id: '2', german: 'die Katze' }];
  assert.equal(isArticleGameSupported({ hasArticles: 'false', setKind: 'vocab', items: nouns } as any), false);
  assert.equal(isArticleGameSupported({ hasArticles: true, setKind: ' Verb_Group ', items: nouns } as any), false);
  assert.equal(isArticleGameSupported(null as any), false);
});

check('grammar: false-string options, localized junk, nested heavy media', () => {
  assert.equal(getGrammarLessonExercises(
    { customExercises: [{ id: 'e1', type: 'multiple_choice', question: 'Q?' }] } as any,
    { allowAnswerless: 'false' } as any,
  ).length, 0, "allowAnswerless:'false' admitted an answerless exercise");
  assert.equal(evaluateNormalizedGrammarAnswer('Hallo.', {
    correctAnswer: 'Hallo', ignoreTrailingPunctuation: 'false',
  } as any), false, "ignoreTrailingPunctuation:'false' still ignored punctuation");
  assert.equal(getLocalizedGrammarField({ titleAr: { x: 1 }, title: 'Titel' }, 'title', 'ar'), 'Titel');
  assert.equal(getLocalizedGrammarField({ titleDe: 'Titel', titleAr: 'عنوان' }, 'title', 'german'), 'Titel');
  const stripped: any = stripHeavyGrammarMediaForSync({
    customExercises: [{ id: 'e', imageUrl: 'data:image/png;base64,AAAA' }],
    grammarContent: {
      exercises: [{ id: 'g', image: 'data:x' }],
      pageImageRefs: [{ id: 'p', data: 'data:image/png;base64,AAAA', thumbnailDataUrl: 'data:y', page: 1 }],
    },
  } as any);
  assert.equal(stripped.customExercises[0].imageUrl, undefined);
  assert.equal(stripped.grammarContent.exercises[0].image, undefined);
  assert.deepEqual(stripped.grammarContent.pageImageRefs[0], { id: 'p', page: 1 });
});

check('quran state: string counts, padded daily date, epoch updatedAt', () => {
  const now = new Date('2026-12-21T10:00:00+02:00');
  const state = normalizeQuranReadingState({
    lastReadGlobal: '100', khatmas: '2',
    daily: { date: ' 2026-12-21 ', count: '5' },
    updatedAt: Date.parse('2026-12-20T10:00:00Z'),
  }, now);
  assert.equal(state.lastReadGlobal, 100);
  assert.equal(state.khatmas, 2);
  assert.deepEqual(state.daily, { date: '2026-12-21', count: 5 });
  assert.equal(state.updatedAt, '2026-12-20T10:00:00.000Z');
});

check('worship notification ids: junk kind, string slot, padded date stay in band', () => {
  const junk = worshipNotificationId('junk' as any, '2026-12-21', 0);
  assert.ok(isWorshipNotificationId(junk), `junk kind id ${junk} escaped the band`);
  assert.equal(
    worshipNotificationId('adhan', ' 2026-12-20 ', '2' as any),
    worshipNotificationId('adhan', '2026-12-20', 2),
  );
  assert.notEqual(
    worshipNotificationId('adhan', '2026-12-20', '2' as any),
    worshipNotificationId('adhan', '2026-12-20', 0),
  );
});

check('gamification: false-string answers, string snapshot, junk arrays', () => {
  const base = createInitialGamificationState(10);
  const unanswered = applyAnswerGamification(base, {
    questionId: 'q1', questionIndex: 0, isCorrect: 'false', isAnswered: 'false',
  } as any);
  assert.equal(unanswered.pointsDelta, 0, "isAnswered:'false' scored");
  const wrong = applyAnswerGamification(
    { ...base, points: 20, streak: 3 },
    { questionId: 'q1', questionIndex: 0, isCorrect: 'false' } as any,
  );
  assert.equal(wrong.nextState.points, 15, "isCorrect:'false' awarded points");
  assert.equal(wrong.nextState.streak, 0);
  const restored = restoreGamificationStateFromSnapshot({
    points: '50', streak: '3', timeRemainingSeconds: '90',
    processedQuestionIds: [' q1 ', 'q1', 42], bonusHistory: ['junk', { roundId: 'r' }],
  } as any, 10);
  assert.equal(restored.points, 50);
  assert.equal(restored.streak, 3);
  assert.equal(restored.timeRemainingSeconds, 90);
  assert.deepEqual(restored.processedQuestionIds, ['q1', '42']); // stale pin: R34 keeps numeric ids as strings (dropping re-scored the question)
  assert.equal(restored.bonusHistory.length, 1);
  const junkState = applyAnswerGamification(
    { ...base, processedQuestionIds: 'q1' } as any,
    { questionId: 'q2', questionIndex: 0, isCorrect: true },
  );
  assert.deepEqual(junkState.nextState.processedQuestionIds, ['q2'],
    'junk processedQuestionIds spread into characters');
  const bonus = applyBonusCardSelection({
    ...base, bonusHistory: 'junk',
    pendingBonusRound: {
      roundId: 'r1', triggerQuestionId: 'q', triggerQuestionIndex: 0,
      cards: [{ instanceId: 'c1', type: 'lucky_card', pointsDelta: 5 }],
    },
  } as any, 'c1');
  assert.equal(bonus.nextState.bonusHistory.length, 1,
    'junk bonusHistory spread into characters');
});

check('game results: string numbers and passed false-string at >=60%', () => {
  const cleaned = sanitizeLernstudioGameResult({
    id: 'r', setId: 's', gameMode: ' Quiz ', score: '8', maxScore: '10',
    accuracy: '80', passed: 'false', playedAt: '1766300000000',
    teamScores: { A: '5' }, difficulty: ' Hard ',
  } as any)!;
  assert.equal(cleaned.gameMode, 'quiz');
  assert.equal(cleaned.score, 8);
  assert.equal(cleaned.maxScore, 10);
  assert.equal(cleaned.accuracy, 80);
  assert.equal(cleaned.passed, false, "passed:'false' passed at 80%");
  assert.equal(cleaned.playedAt, 1766300000000);
  assert.deepEqual(cleaned.teamScores, { A: 5 });
  assert.equal(cleaned.difficulty, 'hard');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (err) { failed += 1; console.error(`FAIL - ${name}\n  ${(err as Error).message}`); }
}
if (failed) { console.error(`${failed}/${checks.length} checks failed`); process.exit(1); }
console.log(`${checks.length}/${checks.length} checks passed`);
