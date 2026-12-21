// Review23 ROUND17 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-16 deduped): series/grade-folder padding+script
// variants, game-result id/mode padding, non-spoiler speech type/NFD/
// article variants, recorder NaN deck + key type, game text/memory/
// playable/team-count junk, German voice lang boundary, homework
// checkpoint infinite totals, quran invalid-now/label/updatedAt,
// word-detective tally junk, worship nav padding, team-score NFD dupes.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round17Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  getSetSeriesKey,
  matchesGradeFolder,
  sanitizeSeriesEdition,
  seriesExpectedInGrade,
  stagesForBookInGrade
} from '../shared/seriesMeta';
import {
  buildSetGameStatsMap,
  mergeLernstudioGameResults,
  sanitizeLernstudioGameResult
} from '../shared/lernstudioGameResults';
import {
  buildTeamScoresMap,
  computeWholeDeckAccuracy,
  createTemplateAttemptRecorder,
  isPlayableTemplateQuestion,
  pickGameText,
  resolveMemoryPairCount,
  resolveNonSpoilerSpeakText,
  resolveTemplateTeamCount,
  stripLeadingGermanArticle
} from '../shared/components/games/useTemplateGameQuestions';
import { decideWebSpeechVoice, findGermanVoice } from '../shared/audioSpeechUtils';
import {
  buildInProgressCheckpointSubmission,
  shouldSendProgressCheckpoint
} from '../shared/homeworkCheckpointSync';
import {
  currentGlobalAyah,
  emptyQuranReadingState,
  markAyahRead,
  normalizeQuranReadingState,
  revelationLabelArabic
} from '../services/worship/quranService';
import {
  computeWordDetectiveAccuracy,
  normalizeWordDetectiveChar,
  recordWordDetectiveHint,
  recordWordDetectiveLetterGuess
} from '../shared/components/games/LernstudioWordDetectiveGame';
import { consumeWorshipSection, requestWorshipSection } from '../services/worship/worshipNav';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('series: padded/cased series, builtin id and edition stay in folder', () => {
  assert.equal(getSetSeriesKey({ series: ' Schritte ' } as any), 'schritte');
  assert.equal(getSetSeriesKey({ id: ' curric_x ' } as any), 'general');
  assert.equal(getSetSeriesKey({ contentOrigin: ' Builtin ' } as any), 'general');
  assert.deepEqual(sanitizeSeriesEdition(' Dabei ', ' a1 .1 '), {
    series: 'dabei',
    edition: 'A1.1'
  });
  assert.deepEqual(sanitizeSeriesEdition('sonnenschein', 'grade 3'), {
    series: 'sonnenschein',
    edition: 'grade3'
  });
});

check('grade folder: hyphen, Persian digits, ordinal; unknown folder fails closed', () => {
  assert.equal(matchesGradeFolder({ title: 'Grade-10 Wortschatz' } as any, 'grade_10'), true);
  assert.equal(matchesGradeFolder({ title: 'جريد ۱۰' } as any, 'grade_10'), true);
  assert.equal(matchesGradeFolder({ title: '10. Klasse' } as any, 'grade_10'), true);
  assert.equal(matchesGradeFolder({ title: '11. Klasse' } as any, 'klasse_11'), true);
  assert.equal(matchesGradeFolder({ title: 'Klasse 10' } as any, ' grade_10 '), true);
  assert.equal(matchesGradeFolder({ title: 'Klasse 7' } as any, 'grade_7'), false);
  assert.equal(matchesGradeFolder({ title: 'Klasse 10' } as any, 'junk'), false);
  // A grade-10 set must not also land in the catch-all via the variants above.
  assert.equal(matchesGradeFolder({ title: '10. Klasse' } as any, 'general'), false);
});

check('series stages: grade-bound book outside its grades shows no stages', () => {
  assert.deepEqual(stagesForBookInGrade('sonnenschein', 'grade_10'), []);
  assert.deepEqual(stagesForBookInGrade('sonnenschein', 'klasse_11'), []);
  assert.deepEqual(stagesForBookInGrade(' Sonnenschein ', ' grade_3 ').map((s) => s.id), ['grade3']);
  assert.deepEqual(seriesExpectedInGrade(' grade_10 '), ['schritte']);
  assert.deepEqual(seriesExpectedInGrade('GRADE_2'), ['sonnenschein']);
});

check('game result: padded id/setId/mode canonical, merge+stats do not split', () => {
  const a: any = {
    id: ' r1 ', setId: ' s1 ', gameMode: ' quiz ', score: 8, maxScore: 10,
    accuracy: 80, passed: true, playedAt: 1000
  };
  const cleaned = sanitizeLernstudioGameResult(a)!;
  assert.equal(cleaned.id, 'r1');
  assert.equal(cleaned.setId, 's1');
  assert.equal(cleaned.gameMode, 'quiz');
  assert.equal(
    sanitizeLernstudioGameResult({ ...a, id: 'r2', gameMode: '   ' })!.gameMode,
    'game'
  );
  const merged = mergeLernstudioGameResults([a], [{ ...a, id: 'r1', setId: 's1' }]);
  assert.equal(merged.length, 1);
  const stats = buildSetGameStatsMap([a, { ...a, id: 'r2', setId: 's1', playedAt: 2000 }]);
  assert.equal(stats.size, 1);
  assert.equal(stats.get('s1')!.attempts, 2);
});

check('non-spoiler speech: padded type, NFD answer, article variant never spoken', () => {
  assert.equal(stripLeadingGermanArticle('  der Hund'), 'Hund');
  assert.equal(stripLeadingGermanArticle('die\u00a0Katze'), 'Katze');
  assert.equal(
    resolveNonSpoilerSpeakText({
      type: ' Missing_Letter ', correctAnswer: 'ö', itemRef: { german: 'schön' }
    }),
    ''
  );
  assert.equal(
    resolveNonSpoilerSpeakText({
      type: ' DER_DIE_DAS ', correctAnswer: 'der', itemRef: { german: 'der Hund' }
    }),
    'Hund'
  );
  // NFD correct answer vs NFC candidate is still the answer.
  assert.equal(
    resolveNonSpoilerSpeakText({
      type: 'ar_to_de', correctAnswer: 'scho\u0308n', itemRef: { german: 'schön' }
    }),
    ''
  );
  // Candidate carries the article, answer is the bare noun: speaking it
  // reveals the correct choice.
  assert.equal(
    resolveNonSpoilerSpeakText({
      type: 'ar_to_de', correctAnswer: 'Hund', itemRef: { german: 'der Hund' }
    }),
    ''
  );
  // Junk acceptedAnswers (a string) must not crash or iterate chars.
  assert.equal(
    resolveNonSpoilerSpeakText({
      type: 'de_to_ar', correctAnswer: 'كلب', acceptedAnswers: 'Hund' as any,
      itemRef: { german: 'Hund' }
    }),
    'Hund'
  );
});

check('recorder: NaN deck never zeroes accuracy; 1 and "1" are one attempt', () => {
  const rec = createTemplateAttemptRecorder();
  rec.record(true, 1);
  assert.equal(rec.record(true, '1'), false);
  rec.record(false, 2);
  assert.equal(rec.accuracy(NaN as any), 50);
  assert.equal(rec.accuracy(Infinity as any), 50);
  assert.equal(computeWholeDeckAccuracy(6, 10, NaN as any), 60);
  assert.equal(computeWholeDeckAccuracy(6, 10, Infinity as any), 60);
});

check('game helpers: locale variants, difficulty padding, playable junk, team count', () => {
  assert.equal(pickGameText('ar-EG', 'ع', 'en', 'de'), 'ع');
  assert.equal(pickGameText(' DE ', 'ع', 'en', 'de'), 'de');
  assert.equal(pickGameText('de_DE', 'ع', 'en', 'de'), 'de');
  assert.equal(resolveMemoryPairCount(undefined, ' Easy '), 4);
  assert.equal(resolveMemoryPairCount(undefined, 'HARD'), 8);
  assert.equal(isPlayableTemplateQuestion(null as any), false);
  assert.equal(isPlayableTemplateQuestion({ choices: null } as any), false);
  assert.equal(
    isPlayableTemplateQuestion({ choices: [{ isCorrect: true }, null] } as any),
    false
  );
  assert.equal(
    resolveTemplateTeamCount({ rosterMode: ' Individual ', teamNames: ['A', ' ', 'B'] } as any),
    2
  );
  assert.equal(resolveTemplateTeamCount({ gameMode: ' PVP_4TEAMS ' } as any), 4);
});

check('team scores: NFD/NFC duplicate names keep both scores; junk arrays safe', () => {
  const map = buildTeamScoresMap(['schön', 'scho\u0308n'], [10, 20]);
  assert.deepEqual(Object.values(map).sort((x, y) => x - y), [10, 20]);
  assert.equal(Object.keys(map).length, 2);
  assert.deepEqual(buildTeamScoresMap(null as any, null as any), {});
  assert.deepEqual(buildTeamScoresMap(['A'], null as any), { A: 0 });
});

check('german voice: lang boundary, padded lang, junk-only list does not warn', () => {
  const den: any = { lang: 'den', name: 'x' };
  const padded: any = { lang: ' de-DE ', name: 'y' };
  assert.equal(findGermanVoice([den]), null);
  assert.equal(findGermanVoice([padded]), padded);
  assert.equal(decideWebSpeechVoice([den], den).useWebSpeech, false);
  assert.deepEqual(decideWebSpeechVoice([null, { lang: 7 }] as any), {
    useWebSpeech: false,
    voice: null,
    warnNoGermanVoice: false
  });
});

check('homework checkpoint: infinite interval/total never wedge or persist', () => {
  assert.equal(
    shouldSendProgressCheckpoint({
      answeredCount: 20, totalQuestions: 50, lastSyncedAnsweredCount: 0, interval: Infinity
    }),
    true
  );
  assert.equal(
    shouldSendProgressCheckpoint({
      answeredCount: 20, totalQuestions: Infinity, lastSyncedAnsweredCount: 0
    }),
    true
  );
  const built = buildInProgressCheckpointSubmission({
    id: 's', totalQuestions: Infinity,
    responses: [{ questionId: 'q1', isCorrect: true }, null]
  } as any);
  assert.ok(Number.isFinite(built.totalQuestions));
  // R23 R32 stale pin: R31 made corrupt rows not inflate the
  // denominator, so [q1, null] totals 1, not 2.
  assert.equal(built.totalQuestions, 1);
  assert.ok(Number.isFinite(built.scorePercentage));
  const frac = buildInProgressCheckpointSubmission({
    id: 's', totalQuestions: 10.9, responses: []
  } as any);
  assert.equal(frac.totalQuestions, 10);
});

check('quran: invalid now, junk revelation/updatedAt, junk current state', () => {
  const state = emptyQuranReadingState(new Date('2026-12-21T10:00:00+02:00'));
  const marked = markAyahRead(state, new Date(NaN));
  assert.equal(marked.lastReadGlobal, 1);
  assert.ok(!Number.isNaN(Date.parse(marked.updatedAt!)));
  assert.equal(revelationLabelArabic('Makki'), 'مكية');
  assert.equal(revelationLabelArabic('Madani' as any), 'مدنية');
  assert.equal(revelationLabelArabic('junk' as any), '');
  const normalized = normalizeQuranReadingState(
    { lastReadGlobal: 5, updatedAt: 'not-a-date' },
    new Date('2026-12-21T10:00:00+02:00')
  );
  assert.equal(normalized.updatedAt, null);
  assert.equal(currentGlobalAyah(null as any), 1);
  assert.equal(currentGlobalAyah({ lastReadGlobal: NaN } as any), 1);
});

check('word detective: junk tally never NaN/negative; char stays one letter', () => {
  assert.deepEqual(recordWordDetectiveLetterGuess(null as any, true), {
    correctGuesses: 1,
    totalGuesses: 1
  });
  assert.deepEqual(
    recordWordDetectiveHint({ correctGuesses: -3, totalGuesses: NaN } as any),
    { correctGuesses: 0, totalGuesses: 1 }
  );
  assert.equal(computeWordDetectiveAccuracy(null as any), 0);
  assert.equal(normalizeWordDetectiveChar('ßx'), 'ß');
  assert.equal(normalizeWordDetectiveChar(''), '');
  assert.equal(normalizeWordDetectiveChar(null as any), '');
});

check('worship nav: padded/cased section intent still lands', () => {
  const store = new Map<string, string>();
  (globalThis as any).sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k)
  };
  requestWorshipSection(' Quran ' as any);
  assert.equal(consumeWorshipSection(), 'quran');
  requestWorshipSection('junk' as any);
  assert.equal(consumeWorshipSection(), null);
  delete (globalThis as any).sessionStorage;
});

console.log(`\n${passed} checks passed`);
