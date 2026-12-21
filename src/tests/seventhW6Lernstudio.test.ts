import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  teachQuestionKey,
  makeTeachPlaceholderDistractor,
  pickTeachRetryDistractors,
  resolveTeachReanswer,
  type TeachAnswerOutcome
} from '../shared/components/LernstudioTeachPage';
import {
  buildDynamicQuestionPool,
  chunkSentenceIntoBlocks
} from '../shared/lernstudioQuestionAdapter';
import {
  isValidMeaningDistractor,
  partitionSaveableSetItems
} from '../shared/lernstudioVocabularyAdapter';
import { ALL_VERBS, buildVerbSentenceGapExercise } from '../shared/verbEngine';
import {
  clampLernstudioLevel,
  validateAndParseLernstudioJson
} from '../shared/lernstudioAiUtils';
import {
  computeStreakArcadeMaxScore,
  computeWordNinjaMaxScore
} from '../shared/components/games/useTemplateGameQuestions';
import {
  computeWordDetectiveAccuracy,
  recordWordDetectiveHint,
  recordWordDetectiveLetterGuess
} from '../shared/components/games/LernstudioWordDetectiveGame';
import {
  buildChoicesForItem,
  mergeClassroomTeamScores
} from '../shared/components/LernstudioClassroomBoard';
import type { LernstudioItem, LernstudioSet } from '../types/lernstudio';

// Seventh-pass W6 (S7-51..S7-63) — Lernstudio teach page + games.
// Run: ./node_modules/.bin/tsx src/tests/seventhW6Lernstudio.test.ts

console.log('--- Running Seventh W6 Lernstudio Tests (S7-51..S7-63) ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (rel: string) => readFileSync(join(root, rel), 'utf8');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const item = (
  id: string,
  german: string,
  arabic: string,
  extra: Partial<LernstudioItem> = {}
): LernstudioItem => ({ id, german, arabic, emoji: '📚', ...extra });

// S7-51: answered map keyed by stage + item id, so a reshuffle cannot make
// a different word inherit another word's outcome; reset clears the map.
check('S7-51 teach key follows the item, not the shuffled index', () => {
  assert.equal(teachQuestionKey(2, 'hund'), 's2:hund');
  assert.notEqual(teachQuestionKey(2, 'hund'), teachQuestionKey(2, 'katze'));
  const answered = new Map<string, TeachAnswerOutcome>();
  // Word A wrong at index 0, then a reshuffle puts word B at index 0 and
  // word A later: B must be a first answer, A correct-after-wrong.
  resolveTeachReanswer(answered, teachQuestionKey(2, 'hund'), false);
  assert.deepEqual(resolveTeachReanswer(answered, teachQuestionKey(2, 'katze'), true), {
    firstAnswer: true,
    wasWrongBefore: false
  });
  assert.deepEqual(resolveTeachReanswer(answered, teachQuestionKey(2, 'hund'), true), {
    firstAnswer: false,
    wasWrongBefore: true
  });
});

check('S7-51 wiring: handlers key by item id and reset clears the map', () => {
  const teach = src('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(!/applyTeachAnswer\(`s\d:\$\{stageQuestionIndex\}`/.test(teach),
    'no stage handler may key by question index');
  const resetBody = teach.slice(teach.indexOf('const handleResetProgress'));
  assert.ok(
    resetBody.slice(0, 1600).includes('answeredQuestionsRef.current = new Map()'),
    'handleResetProgress must clear the answered map'
  );
});

// S7-52: sentence builder chunks the WHOLE example sentence into <=4 blocks.
check('S7-52 chunkSentenceIntoBlocks keeps the full sentence', () => {
  const sentence = 'Ich gehe heute mit meinem Freund in die Schule.';
  const blocks = chunkSentenceIntoBlocks(sentence);
  assert.ok(blocks.length >= 3 && blocks.length <= 4, `blocks=${blocks.length}`);
  assert.equal(blocks.join(' '), sentence);
  assert.deepEqual(chunkSentenceIntoBlocks('Das Buch ist neu.'), [
    'Das', 'Buch', 'ist', 'neu.'
  ]);
  assert.deepEqual(chunkSentenceIntoBlocks('Nur zwei'), ['Nur', 'zwei']);
});

check('S7-52 dynamic sentence_builder never teaches a truncated fragment', () => {
  const set = {
    id: 's1', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy',
    items: [
      item('a', 'die Schule', 'المدرسة', {
        article: 'die',
        exampleSentenceGerman: 'Ich gehe heute mit meinem Freund in die Schule.',
        exampleSentenceArabic: 'أذهب اليوم مع صديقي إلى المدرسة.'
      }),
      item('b', 'der Hund', 'الكلب', { article: 'der' }),
      item('c', 'die Katze', 'القطة', { article: 'die' }),
      item('d', 'das Buch', 'الكتاب', { article: 'das' })
    ]
  } as unknown as LernstudioSet;
  const pool = buildDynamicQuestionPool(set, 'ar', { seed: 'w6' });
  const sent = pool.find((q) => q.type === 'sentence_builder');
  assert.ok(sent, 'sentence_builder question exists');
  assert.equal(sent!.correctAnswer, 'Ich gehe heute mit meinem Freund in die Schule.');
  assert.equal((sent!.sentencePieces || []).join(' '), sent!.correctAnswer);
});

// S7-53: verb-sentence fallback must not show the unblanked sentence.
check('S7-53 stem token is blanked when no Präsens form matches', () => {
  const spielen = ALL_VERBS.find((v) => v.infinitive === 'spielen');
  assert.ok(spielen);
  const gap = buildVerbSentenceGapExercise(
    { ...spielen!, exampleGerman: 'Gestern spielte er Fußball.' },
    ALL_VERBS
  );
  assert.ok(gap.sentenceWithBlank.includes('______'));
  assert.ok(!/\bspielte\b/.test(gap.sentenceWithBlank),
    `answer leaked: ${gap.sentenceWithBlank}`);
  assert.equal(gap.correctAnswer, 'spielte');
  assert.ok(gap.options.includes('spielte'));
});

check('S7-53 no-stem fallback never prints the original sentence', () => {
  const gehen = ALL_VERBS.find((v) => v.infinitive === 'gehen');
  assert.ok(gehen);
  const gap = buildVerbSentenceGapExercise(
    { ...gehen!, exampleGerman: 'Gestern war er zu Hause.' },
    ALL_VERBS
  );
  assert.ok(gap.sentenceWithBlank.includes('______'));
  assert.ok(!gap.sentenceWithBlank.includes('Gestern war er zu Hause'),
    `original leaked: ${gap.sentenceWithBlank}`);
  const answerTokens = gap.correctAnswer.split(/\s+/).filter((t) => t !== '...');
  for (const tok of answerTokens) {
    assert.ok(
      !new RegExp(`(^|\\s)${tok}(\\s|$|[.,!?])`, 'i').test(gap.sentenceWithBlank),
      `correct form "${tok}" leaked in: ${gap.sentenceWithBlank}`
    );
  }
  assert.ok(gap.options.includes(gap.correctAnswer));
});

// S7-54: synonym distractors (same meaning) are invalid on all surfaces.
const synonymItems = [
  item('hund', 'der Hund', 'الكلب', { article: 'der' }),
  item('koeter', 'der Köter', 'الكلب', { article: 'der' }),
  item('katze', 'die Katze', 'القطة', { article: 'die' }),
  item('buch', 'das Buch', 'الكتاب', { article: 'das' }),
  item('vogel', 'der Vogel', 'الطائر', { article: 'der' })
];

check('S7-54 isValidMeaningDistractor rejects synonyms and duplicates', () => {
  assert.equal(isValidMeaningDistractor(synonymItems[0], synonymItems[1], 'ar'), false);
  assert.equal(isValidMeaningDistractor(synonymItems[0], synonymItems[2], 'ar'), true);
  assert.equal(
    isValidMeaningDistractor(synonymItems[0], item('x', 'der Hund', 'حيوان'), 'ar'),
    false
  );
});

check('S7-54 adapter ar->de options exclude the synonym', () => {
  const set = {
    id: 's2', title: 'T', topic: 'T', level: 'A1', difficulty: 'easy',
    items: synonymItems
  } as unknown as LernstudioSet;
  const pool = buildDynamicQuestionPool(set, 'ar', {
    seed: 'w6-syn', questionModeFilter: 'ar_to_de'
  });
  const hundQ = pool.find((q) => q.correctAnswer === 'der Hund');
  assert.ok(hundQ);
  assert.ok(!(hundQ!.options || []).includes('der Köter'),
    `synonym offered: ${hundQ!.options}`);
});

check('S7-54 ClassroomBoard choices exclude the synonym', () => {
  const choices = buildChoicesForItem(
    synonymItems[0], synonymItems, 'ar_to_de', 'ar', () => 0.42
  );
  assert.ok(!choices.some((c) => c.label === 'der Köter'),
    `synonym offered: ${choices.map((c) => c.label)}`);
  assert.equal(choices.filter((c) => c.isCorrect).length, 1);
});

check('S7-54 GameRunner mc pool filters by meaning too', () => {
  const runner = src('src/shared/components/LernstudioGameRunner.tsx');
  assert.ok(runner.includes('isValidMeaningDistractor'),
    'GameRunner must filter synonym distractors');
});

// S7-55: stage-3 placeholder distractor has its own id.
check('S7-55 placeholder distractor does not share the target id', () => {
  const target = item('only', 'der Hund', 'الكلب');
  const fake = makeTeachPlaceholderDistractor(target);
  assert.notEqual(fake.id, target.id);
  assert.notEqual(fake.german, target.german);
  const teach = src('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teach.includes('makeTeachPlaceholderDistractor(target)'));
});

// S7-56: retry round dedupes German text and drops synonyms.
check('S7-56 retry distractors drop synonyms and repeated German', () => {
  const pool = [
    ...synonymItems,
    item('hund2', 'der Hund', 'حيوان أليف'),
    item('katze2', 'die Katze', 'قطة أخرى')
  ];
  const picked = pickTeachRetryDistractors(synonymItems[0], pool, 'ar', 3);
  const germans = picked.map((p) => p.german);
  assert.ok(!germans.includes('der Köter'), `synonym in retry: ${germans}`);
  assert.equal(new Set(germans).size, germans.length, `dup German: ${germans}`);
  assert.ok(!picked.some((p) => p.id === 'hund'));
  const teach = src('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teach.includes('pickTeachRetryDistractors'),
    'retryOptions must use the deduping picker');
});

// S7-57: pasted-code import validation.
check('S7-57 level clamps to A2 max', () => {
  assert.equal(clampLernstudioLevel('B1'), 'A2');
  assert.equal(clampLernstudioLevel('C2'), 'A2');
  assert.equal(clampLernstudioLevel('A2'), 'A2');
  assert.equal(clampLernstudioLevel('A1'), 'A1');
  assert.equal(clampLernstudioLevel('nonsense'), 'A1');
});

check('S7-57 import remints duplicate ids and repairs inconsistent fields', () => {
  const res = validateAndParseLernstudioJson(JSON.stringify({
    title: 'T', topic: 'T', level: 'B2',
    items: [
      {
        id: 'dup', german: 'die Schule', article: 'der', arabic: 'المدرسة',
        wordType: 'noun', syllables: ['Schu', 'XYZ'],
        missingLetterWord: 'Q_qqqq'
      },
      {
        id: 'dup', german: 'spielen', article: 'das', arabic: 'يلعب',
        wordType: 'verb', syllables: ['spie', 'len'],
        missingLetterWord: 'sp_elen'
      },
      {
        id: 'ok', german: 'das Buch', article: 'das', arabic: 'الكتاب',
        wordType: 'noun', syllables: ['Buch'],
        missingLetterWord: 'B_ch'
      }
    ]
  }));
  assert.equal(res.success, true, res.error);
  assert.equal(res.data!.level, 'A2');
  const items = res.data!.items!;
  assert.equal(new Set(items.map((i) => i.id)).size, items.length,
    `duplicate ids kept: ${items.map((i) => i.id)}`);
  // Article field contradicting the visible prefix: prefix wins.
  assert.equal(items[0].article, 'die');
  // Syllables that do not join to the word are dropped (regenerated later).
  assert.equal(items[0].syllables, undefined);
  // Mask that is not a mask of the word is regenerated as one.
  const mask = items[0].missingLetterWord!;
  assert.equal(mask.length, 'Schule'.length);
  // Review20: missing letter is a consonant, never a vowel (was 'u').
  const hiddenAt = mask.indexOf('_');
  assert.ok(hiddenAt >= 0 && mask.indexOf('_', hiddenAt + 1) === -1, 'exactly one blank');
  assert.ok(!'aeiouäöü'.includes('schule'[hiddenAt]), 'hidden letter is a consonant');
  assert.equal(
    [...mask].map((c, i) => (c === '_' ? 'schule'[i] : c.toLowerCase())).join(''),
    'schule'
  );
  // Verb keeps no article.
  assert.equal(items[1].article, undefined);
  assert.deepEqual(items[1].syllables, ['spie', 'len']);
  // Integrator: 'B_ch' hides the vowel 'u' — the consonant-mask rule
  // regenerates it to a mask hiding a consonant of Buch.
  assert.equal(items[2].missingLetterWord, 'Bu_h');
});

// S7-58: editor save keeps English-only items, counts truly dropped ones.
check('S7-58 partition keeps English-only, counts dropped', () => {
  const { validItems, droppedCount, englishOnlyCount } = partitionSaveableSetItems([
    item('a', 'der Hund', 'الكلب'),
    item('b', 'die Katze', '', { english: 'the cat' }),
    item('c', '', 'بدون ألماني'),
    item('d', 'das Buch', '')
  ]);
  assert.deepEqual(validItems.map((i) => i.id), ['a', 'b']);
  assert.equal(englishOnlyCount, 1);
  assert.equal(droppedCount, 2);
  const editor = src('src/shared/components/LernstudioSetEditorModal.tsx');
  assert.ok(editor.includes('partitionSaveableSetItems'));
  assert.ok(editor.includes('droppedCount'),
    'editor must warn with the dropped count instead of dropping silently');
});

// S7-59: template vocab questions have 4 options (target + 3).
check('S7-59 template vocab asks for 3 distractors, not 4', () => {
  const hook = src('src/shared/components/games/useTemplateGameQuestions.ts');
  const call = hook.slice(hook.indexOf('getDistractorChoices('));
  assert.ok(/getDistractorChoices\(\s*item,[\s\S]{0,200}?,\s*3,/.test(call),
    'getDistractorChoices must be called with count 3');
});

// S7-60: true max scores for streak/combo arcade games.
check('S7-60 streak max score matches 100+25*streak accumulation', () => {
  // Perfect run of n: sum_{k=1..n} (100 + 25k)
  assert.equal(computeStreakArcadeMaxScore(1), 125);
  assert.equal(computeStreakArcadeMaxScore(4), 125 + 150 + 175 + 200);
  assert.equal(computeStreakArcadeMaxScore(0), 0);
  for (const f of ['LernstudioBalloonPopGame.tsx', 'LernstudioWhackAMoleGame.tsx']) {
    const game = src(`src/shared/components/games/${f}`);
    assert.ok(game.includes('computeStreakArcadeMaxScore(items.length)'), f);
    assert.ok(!game.includes('items.length * 150'), f);
  }
});

check('S7-60 word ninja max score matches 20*min(4,combo) accumulation', () => {
  assert.equal(computeWordNinjaMaxScore(1), 20);
  assert.equal(computeWordNinjaMaxScore(4), 20 + 40 + 60 + 80);
  assert.equal(computeWordNinjaMaxScore(6), 20 + 40 + 60 + 80 + 80 + 80);
  const ninja = src('src/shared/components/games/LernstudioWordNinjaGame.tsx');
  assert.ok(ninja.includes('computeWordNinjaMaxScore(items.length)'));
  assert.ok(!ninja.includes('items.length * 40'));
});

// S7-61: hint letters count as non-correct attempts.
check('S7-61 hints lower accuracy below the 60% victory gate', () => {
  let tally = recordWordDetectiveLetterGuess(
    { correctGuesses: 0, totalGuesses: 0 }, true
  );
  for (let i = 0; i < 4; i++) tally = recordWordDetectiveHint(tally);
  assert.equal(computeWordDetectiveAccuracy(tally), 20);
  const game = src('src/shared/components/games/LernstudioWordDetectiveGame.tsx');
  assert.ok(game.includes('recordWordDetectiveHint'),
    'hint path must tally hint letters');
});

// S7-62: synchronous ref guards in arcade answer handlers.
check('S7-62 balloon/memory/whack/ninja guard via refs, not stale state', () => {
  const balloon = src('src/shared/components/games/LernstudioBalloonPopGame.tsx');
  assert.ok(balloon.includes('balloonsRef.current.find'),
    'balloon pop must re-check popped in the ref');
  const memory = src('src/shared/components/games/LernstudioMemoryGame.tsx');
  assert.ok(memory.includes('flippedCardsRef'), 'memory needs a flipped-cards ref');
  assert.ok(memory.includes('cardsRef'), 'memory needs a cards ref');
  const whack = src('src/shared/components/games/LernstudioWhackAMoleGame.tsx');
  assert.ok(whack.includes('holesRef'), 'whack needs a holes ref guard');
  const ninja = src('src/shared/components/games/LernstudioWordNinjaGame.tsx');
  assert.ok(ninja.includes('slicedFruitIdsRef'), 'ninja needs a sliced-ids ref guard');
});

// S7-63: classroom team rebuild preserves score/streak/name by team id.
check('S7-63 team rebuild preserves scores by id', () => {
  const prev = [
    { id: 'team_1', name: 'الأسود', score: 120, streak: 2 },
    { id: 'team_2', name: 'النمور', score: 80, streak: 0 }
  ];
  const rebuilt = [
    { id: 'team_1', name: 'الفريق الأحمر', score: 0, streak: 0 },
    { id: 'team_2', name: 'الفريق الأزرق', score: 0, streak: 0 },
    { id: 'team_3', name: 'الفريق الأخضر', score: 0, streak: 0 }
  ];
  const merged = mergeClassroomTeamScores(prev, rebuilt);
  assert.equal(merged[0].score, 120);
  assert.equal(merged[0].streak, 2);
  assert.equal(merged[0].name, 'الأسود');
  assert.equal(merged[1].score, 80);
  assert.equal(merged[2].score, 0);
  const board = src('src/shared/components/LernstudioClassroomBoard.tsx');
  assert.ok(board.includes('mergeClassroomTeamScores'),
    'team-building effect must merge preserved scores');
});

console.log('All seventh W6 Lernstudio tests passed.');
