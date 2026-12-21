// Review23 ROUND22 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-21 deduped): B1 verbs via direct selection /
// set-from-verbs / sentence-gap default pool (+ a distractor filler
// hang), dictation wrong-article-exact + digit/number-word + deck
// article, grammar/set normalization canonicalisation, phrase and
// wrong-article missing-letter masks (import + worksheet), certificate
// language/status variants, race sanitize/board-mask corruption,
// prayer asr/sunrise variants, URL-fallback deleted variants, and
// gamification snapshot 'false' double-points.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round22TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { ALL_VERBS } from '../shared/verbLibrary/verbGroups';
import {
  buildLernstudioSetFromVerbs,
  buildVerbSentenceGapExercise,
  getVerbsForGroups,
  resolveVerbsFromSelection
} from '../shared/verbEngine';
import { buildDictationDeck, judgeDictationAttempt } from '../shared/germanDictation';
import { normalizeGrammarExercise, normalizeLernstudioSet } from '../shared/grammarEngine';
import { validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';
import { buildWorksheetData, createMissingLetterWord } from '../shared/lernstudioWorksheetBuilder';
import {
  pickLatestStudentCertificate,
  resolveCertificateRecipientName,
  validateCertificateForm
} from '../utils/certificateUtils';
import { normalizeRaceStore, raceDayScore, validateBoardResponse } from '../services/worship/raceTracker';
import { computePrayerTimes, getNextPrayer } from '../services/worship/prayerTimes';
import { resolveUrlFallbackSet } from '../shared/homeworkStorageSync';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

const b1 = ALL_VERBS.find((v) => v.level === 'B1')!;
const a2 = ALL_VERBS.find((v) => v.level === 'A2')!;

check('A2 cap: direct verb selection / groups / set-from-verbs carry no B1', () => {
  assert.deepEqual(
    resolveVerbsFromSelection({ verbIds: [b1.id, a2.id] }).map((v) => v.id),
    [a2.id]
  );
  // The builtin B1 CEFR group itself must not deal B1 verbs into play.
  assert.equal(getVerbsForGroups(['vgrp_builtin_cefr_b1']).length, 0);
  assert.ok(getVerbsForGroups(['vgrp_builtin_cefr_a2']).every((v) => v.level !== 'B1'));
  const mixed = buildLernstudioSetFromVerbs({ id: 'x', title: 'X', verbs: [b1, a2], level: 'B1' as any });
  assert.deepEqual(mixed.items.map((i) => i.id), [a2.id]);
  assert.deepEqual(mixed.verbIds, [a2.id]);
  assert.notEqual(mixed.level, 'B1');
  const b1Only = buildLernstudioSetFromVerbs({ id: 'y', title: 'Y', verbs: [b1] });
  assert.equal(b1Only.items.length, 0);
  assert.notEqual(b1Only.level, 'B1');
});

check('dictation: wrong article is never exact; deck carries the article', () => {
  // Bare target + an unverifiable article cannot be a perfect score.
  const bare = judgeDictationAttempt('Hund', 'die Hund');
  assert.notEqual(bare.verdict, 'exact');
  assert.equal(bare.articleWrong, true);
  // The deck must surface the stored article so the right one can pass
  // and the wrong one is judged wrong (article is part of the word).
  const deck = buildDictationDeck([
    { id: '1', german: 'Hund', article: 'der', arabic: 'كلب' } as any,
    { id: '2', german: 'die Katze', article: 'die', arabic: 'قطة' } as any,
    { id: '3', german: 'spielen', wordType: 'verb', arabic: 'يلعب' } as any
  ]);
  assert.equal(deck[0].german, 'der Hund');
  assert.equal(deck[1].german, 'die Katze');
  assert.equal(deck[2].german, 'spielen');
  assert.equal(judgeDictationAttempt(deck[0].german, 'der Hund').verdict, 'exact');
  assert.equal(judgeDictationAttempt(deck[0].german, 'die Hund').articleWrong, true);
});

check('dictation: recognizer digits match German number words', () => {
  assert.equal(judgeDictationAttempt('zwei', '2').verdict, 'exact');
  assert.equal(judgeDictationAttempt('zwölf', '12').verdict, 'exact');
  assert.equal(judgeDictationAttempt('Ich habe zwei Hunde.', 'ich habe 2 hunde').verdict, 'exact');
  assert.notEqual(judgeDictationAttempt('zwei', '3').verdict, 'exact');
});

check('grammar/set normalization: canonical type/kind/level/difficulty/id', () => {
  const ex = normalizeGrammarExercise({
    type: ' Multiple_Choice ',
    question: '___ Hund',
    correctAnswer: 'der',
    options: ['die', 'das']
  });
  assert.equal(ex?.type, 'multiple_choice');
  // Correct answer must be present in the options (unwinnable otherwise).
  assert.ok(ex?.options?.includes('der'));
  const set = normalizeLernstudioSet({
    id: ' s1 ',
    title: 'T',
    level: 'B1',
    difficulty: ' Hard ',
    setKind: ' Grammar ',
    items: [],
    grammarContent: {
      exercises: [{ type: ' Fill_Blank ', question: 'Er ___ hier.', correctAnswer: 'ist' }]
    }
  });
  assert.equal(set.id, 's1');
  assert.equal(set.level, 'A2');
  assert.equal(set.difficulty, 'hard');
  assert.equal(set.setKind, 'grammar');
  assert.equal(set.grammarContent?.exercises[0].type, 'fill_blank');
});

check('missing letter: phrase masks and wrong-article masks never print', () => {
  const imported = validateAndParseLernstudioJson(
    JSON.stringify({
      title: 'T',
      items: [{ german: 'guten Morgen', arabic: 'صباح الخير', missingLetterWord: 'guten Mo_gen' }]
    })
  );
  assert.equal(imported.success, true);
  assert.equal(imported.data?.items?.[0].missingLetterWord, '');

  const ws = buildWorksheetData(
    {
      id: 's',
      title: 'T',
      level: 'A1',
      items: [
        { id: '1', german: 'guten Morgen', arabic: 'صباح', missingLetterWord: 'guten Mo_gen' },
        { id: '2', german: 'der Hund', arabic: 'كلب', article: 'der', missingLetterWord: 'die Hu_d' },
        { id: '3', german: 'die Katze', arabic: 'قطة', article: 'die', missingLetterWord: 'K_tze' },
        { id: '4', german: 'das Schulbuch', arabic: 'كتاب مدرسي', article: 'das' }
      ]
    } as any,
    { includeMatching: false }
  );
  const questions = ws.missingLetters || [];
  assert.ok(questions.length >= 3);
  for (const q of questions) {
    assert.notEqual(q.fullWord, 'guten Morgen', 'phrase drilled as missing-letter');
    assert.equal((q.gappedWord.match(/_/g) || []).length, 1, q.gappedWord);
    const printedArticle = q.gappedWord.match(/^(der|die|das)\s/i)?.[1].toLowerCase();
    const realArticle = q.fullWord.match(/^(der|die|das)\s/i)?.[1].toLowerCase();
    if (printedArticle) assert.equal(printedArticle, realArticle, q.gappedWord);
  }
  // Generator itself: one internal consonant, phrases get no gap.
  assert.equal((createMissingLetterWord('Schulbuch', () => 0.1).gappedWord.match(/_/g) || []).length, 1);
  assert.ok(!createMissingLetterWord('guten Morgen', () => 0.1).gappedWord.includes('_'));
  assert.equal(createMissingLetterWord('der Hund', () => 0.1).gappedWord, 'der Hu_d');
});

check('certificates: language/status/deleted variants cannot bypass gates', () => {
  const latin = resolveCertificateRecipientName(' DE ' as any, { name: 'جودي' } as any);
  assert.equal(latin.isLatinRequired, true);
  assert.equal(latin.isMissing, true);
  assert.equal(
    validateCertificateForm({
      language: ' DE ' as any,
      student: { status: ' Archived ' } as any,
      recipientName: 'جودي',
      issueDate: '2026-12-21',
      today: '2026-12-21'
    }),
    'student_archived'
  );
  assert.equal(
    validateCertificateForm({
      language: 'de',
      student: { deleted: 'true' } as any,
      recipientName: 'Judy',
      issueDate: '2026-12-21',
      today: '2026-12-21'
    }),
    'student_archived'
  );
  const latest = pickLatestStudentCertificate(
    [
      { id: 'dead', studentId: 's1', createdAt: 2, deleted: 'true' },
      { id: 'arch', studentId: 's1', createdAt: 3, status: ' Archived ' },
      { id: 'live', studentId: ' s1 ', createdAt: 1 }
    ] as any,
    ' s1 '
  ) as any;
  assert.equal(latest?.id, 'live');
});

check('worship race: corrupt sanitize/board values score nothing', () => {
  const store = normalizeRaceStore({
    '2026-12-21': { p: [1, 0, 0, 0, 0], a: -1, q: 'false', t: 'false', k: 'false', f: 'false' }
  } as any);
  assert.deepEqual(store['2026-12-21'], { p: [1, 0, 0, 0, 0], a: 0, q: 0, t: 0, k: 0, f: 0 });
  assert.equal(raceDayScore(store['2026-12-21'], '2026-12-21'), 1);
  const board = validateBoardResponse({
    players: [{ pid: 'p1', name: 'بودا', today: 9, mask: -1 }]
  });
  assert.equal(board.players[0].mask, 0);
});

check('prayer: asr method and sunrise variants resolve canonically', () => {
  assert.equal(computePrayerTimes('2026-12-21', { asrMethod: ' Hanafi ' as any }).asrMethod, 'hanafi');
  const next = getNextPrayer(new Date('2026-12-21T05:30:00+02:00'), {
    includeSunrise: 'false' as any
  });
  assert.notEqual(next.name, 'sunrise');
});

check('homework fallback: deleted-variant sets stay unavailable, archived readable', () => {
  assert.equal(resolveUrlFallbackSet('s1', [{ id: 's1', deleted: 'true' } as any], []), null);
  assert.equal(resolveUrlFallbackSet('s1', [{ id: ' s1 ', status: ' Deleted ' } as any], []), null);
  assert.equal(resolveUrlFallbackSet(' s1 ', [{ id: 's1' } as any], [])?.id, 's1');
  // Archived (not deleted) stays readable for old assignments (R10).
  assert.equal(
    resolveUrlFallbackSet('s1', [{ id: 's1', isArchived: true } as any], [])?.id,
    's1'
  );
});

check('gamification snapshot: string false is not double-points', () => {
  const restored = restoreGamificationStateFromSnapshot(
    { doublePointsActive: 'false', points: 10 } as any,
    10
  );
  assert.equal(restored.doublePointsActive, false);
});

check('verb sentence gap: duplicate-only distractor pool cannot hang', () => {
  const verb: any = {
    id: 'v1',
    infinitive: 'spielen',
    arabic: 'يلعب',
    english: 'play',
    level: 'A1',
    praesens: { ich: 'spielt', du: 'spielt', er_sie_es: 'spielt', wir: 'spielt', ihr: 'spielt', sie_Sie: 'spielt' },
    classifications: [],
    isSeparable: false,
    isReflexive: false,
    exampleGerman: 'Er spielte gestern.',
    exampleArabic: '',
    topics: [],
    meta: {}
  };
  const other: any = { ...verb, id: 'v2', infinitive: 'machen' };
  const ex = buildVerbSentenceGapExercise(verb, [other, other, other]);
  assert.ok(ex.options.includes(ex.correctAnswer));
  assert.equal(new Set(ex.options.map((o) => o.toLowerCase())).size, ex.options.length);
});

console.log(`\n${passed} checks passed`);
