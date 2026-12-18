/**
 * Audit 2026-12-08 (Abdo: "وشوف لو في أي تعديل تاني"), scoped to the same
 * game areas as Problems 1/3: other modes/questions that reveal the
 * answer or mishandle duplicate letters/options.
 *
 * Findings fixed here:
 * - WordDetective clue card passed the ADAPTED item to
 *   getItemTranslation() (no arabic/english fields) so it always showed
 *   the German target above its hidden letter slots — Problem 1's root.
 * - Every raw-item prompt built with getItemTranslation() fell back to
 *   the German word when a set item has no translation: Balloon/Basket
 *   (incl. article-mode subline), SpaceDefense, WhackAMole, WordNinja,
 *   UltimateTicTacToe, Sorting (article answer in the subline),
 *   ClassroomBoard (ar->de/audio/article prompt + de->ar choice label),
 *   GameRunner (MC / missing-letter / scrambled prompts), Teach stages
 *   2-8, and the dynamic question pool (ar->de prompt, de->ar correct
 *   option, article/missing-letter sub-prompts). Meaning-only prompts
 *   now come from getItemPromptText()/getVocabPromptText(); question
 *   types that need a meaning are skipped when there is none.
 * - Template de->ar games, TugOfWar meaning questions and WhatsInTheBox
 *   showed the German word as the correct "translation" choice.
 * - Memory pairs: duplicate German/meaning pairs were interchangeable
 *   on screen but judged by pairId; no-meaning items produced two
 *   identical German cards.
 * - Sentence-builder prompt fell back to the German sentence itself
 *   (grammar examples without translation; synthesized de prompts).
 * - Teach stage 5 (syllables) and stage 7 (missing sequence) had the
 *   stage-8 stale-closure tap judging: duplicate syllables/letters
 *   tapped fast overwrote each other's progress and false-locked.
 * - Teach stage 2/3/4 distractors filtered by id only: a duplicated
 *   set entry / synonym appeared as an identical or correct-looking
 *   option judged wrong (stage 2 "false" pairing could be true).
 * - Template dynamic options were sliced to 4 and could drop the
 *   correct answer when a grammar exercise carried more options.
 *
 * Run with:
 *   ./node_modules/.bin/tsx src/tests/gamePromptGiveawayAudit.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getItemPromptText,
  getSetVocabularyItems,
  getVocabPromptText
} from '../shared/lernstudioVocabularyAdapter';
import {
  buildDynamicQuestionPool,
  buildSentenceGameQuestions,
  generateMemoryCards
} from '../shared/lernstudioQuestionAdapter';
import {
  applySequenceChoice,
  dedupeTeachChoices,
  emptySequenceChoiceProgress,
  isValidTeachDistractor,
  type SequenceChoiceProgress
} from '../shared/components/LernstudioTeachPage';
import type { LernstudioItem, LernstudioSet } from '../types/lernstudio';

console.log('--- Running Game Prompt Giveaway Audit Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const noTransItems: LernstudioItem[] = [
  { id: '1', german: 'das Abendessen', arabic: '', article: 'das', emoji: '🍲', plural: 'die Abendessen', missingLetterWord: 'Abend_ss_n' },
  { id: '2', german: 'der Saft', arabic: '', article: 'der', emoji: '🧃', plural: 'die Säfte' },
  { id: '3', german: 'die Katze', arabic: '', article: 'die', emoji: '🐱', plural: 'die Katzen' },
  { id: '4', german: 'das Brot', arabic: '', article: 'das', emoji: '🍞', plural: 'die Brote' }
] as LernstudioItem[];

const transItems: LernstudioItem[] = [
  { id: '1', german: 'das Abendessen', arabic: 'وجبة العشاء', article: 'das', emoji: '🍲' },
  { id: '2', german: 'der Saft', arabic: 'العصير', article: 'der', emoji: '🧃' },
  { id: '3', german: 'die Katze', arabic: 'القطة', article: 'die', emoji: '🐱' },
  { id: '4', german: 'das Brot', arabic: 'الخبز', article: 'das', emoji: '🍞' }
] as LernstudioItem[];

function makeSet(items: LernstudioItem[], extra: Partial<LernstudioSet> = {}): LernstudioSet {
  return { id: 'audit-set', title: 'Audit', items, ...extra } as unknown as LernstudioSet;
}

check('getItemPromptText: meaning only, never the German fallback', () => {
  assert.equal(getItemPromptText(noTransItems[0], 'ar'), '');
  assert.equal(getItemPromptText(transItems[0], 'ar'), 'وجبة العشاء');
  assert.equal(
    getItemPromptText({ german: 'das Abendessen', arabic: 'Abendessen' } as LernstudioItem, 'ar'),
    '',
    'translation copied from the German is rejected'
  );
  assert.equal(
    getItemPromptText({ german: 'das Abendessen', arabic: '', english: 'dinner' } as LernstudioItem, 'ar'),
    'dinner'
  );
  assert.equal(getItemPromptText(undefined, 'ar'), '');
});

check('WordDetective clue uses the meaning-only prompt (adapted item)', () => {
  const adapted = getSetVocabularyItems(makeSet(transItems), 'ar');
  assert.equal(getVocabPromptText(adapted[0], 'ar'), 'وجبة العشاء');
  const src = read('src/shared/components/games/LernstudioWordDetectiveGame.tsx');
  assert.ok(src.includes('getVocabPromptText(currentItem, language)'));
  assert.ok(!src.includes('{getItemTranslation(currentItem'), 'no German-fallback clue');
});

check('dynamic pool: no-translation items produce no giveaway questions', () => {
  const pool = buildDynamicQuestionPool(makeSet(noTransItems), 'ar', {
    questionModeFilter: 'mixed',
    seed: 'audit'
  });
  for (const q of pool) {
    assert.ok(
      !q.prompt.includes('das Abendessen') || q.type === 'plural_match',
      `${q.type} prompt must not contain the target German: ${q.prompt}`
    );
    if (q.subPrompt) {
      assert.ok(
        !/^(der|die|das)\s/i.test(q.subPrompt.trim()),
        `${q.type} subPrompt must not reveal article+word: ${q.subPrompt}`
      );
    }
    const opts = (q.options || []).map((o) => o.trim().toLowerCase());
    assert.equal(new Set(opts).size, opts.length, `${q.type} options must be unique`);
  }
  assert.ok(
    !pool.some((q) => q.id.startsWith('dyn_mc_')),
    'ar->de / de->ar MC questions are skipped without a meaning'
  );
  const articleQs = pool.filter((q) => q.type === 'der_die_das');
  assert.ok(articleQs.length > 0, 'article questions still generated');
  assert.ok(articleQs.every((q) => !q.subPrompt), 'article subPrompt carries no German');
});

check('dynamic pool: with translations, ar->de prompt hides the German answer', () => {
  const pool = buildDynamicQuestionPool(makeSet(transItems), 'ar', {
    questionModeFilter: 'ar_to_de',
    seed: 'audit'
  });
  assert.ok(pool.length > 0);
  for (const q of pool) {
    assert.ok(!q.prompt.includes(q.correctAnswer), `prompt reveals answer: ${q.prompt}`);
    assert.equal(
      (q.options || []).filter((o) => o === q.correctAnswer).length,
      1,
      'correct option exactly once'
    );
  }
});

check('memory cards: duplicates and no-meaning items never form pairs', () => {
  const items = [
    ...transItems,
    { id: '5', german: 'das Abendessen', arabic: 'وجبة العشاء', emoji: '🍲' },
    { id: '6', german: 'der Hund', arabic: 'القطة', emoji: '🐶' },
    { id: '7', german: 'das Haus', arabic: '', emoji: '🏠' }
  ] as LernstudioItem[];
  const cards = generateMemoryCards(items, 6, 'ar', () => 0.42);
  const wordCards = cards.filter((c) => c.type === 'word');
  const meaningCards = cards.filter((c) => c.type === 'meaning');
  assert.equal(wordCards.length, meaningCards.length);
  assert.equal(new Set(wordCards.map((c) => c.content)).size, wordCards.length, 'unique German cards');
  assert.equal(new Set(meaningCards.map((c) => c.content)).size, meaningCards.length, 'unique meaning cards');
  for (const card of meaningCards) {
    assert.ok(!/^(der|die|das)\s/i.test(card.content), `meaning card is not German: ${card.content}`);
  }
  assert.ok(!cards.some((c) => c.content === 'das Haus'), 'no-meaning item excluded');
});

check('sentence builder prompt never falls back to the German sentence', () => {
  const grammarSet = makeSet([], {
    grammarContent: {
      examples: [{ id: 'ex1', german: 'Ich trinke heute Wasser', arabic: '', english: '' }]
    }
  } as Partial<LernstudioSet>);
  const questions = buildSentenceGameQuestions(grammarSet, 'ar', () => 0.5);
  assert.ok(questions.length > 0);
  for (const q of questions) {
    assert.notEqual(q.arabicFull, q.germanFull);
    assert.ok(!q.arabicFull.includes('Ich trinke'), `prompt reveals order: ${q.arabicFull}`);
  }
  // Army24 #4: no real sentence material = no questions. The old
  // synthesis fallback invented sentences and graded them as correct.
  const synthDe = buildSentenceGameQuestions(makeSet(noTransItems), 'de', () => 0.5);
  assert.equal(synthDe.length, 0, 'no invented sentences for a vocab-only set');
});

check('sequence taps: duplicate syllables each consume their own tile', () => {
  const expected = ['Ba', 'na', 'na'];
  const tiles = expected.map((value, i) => ({ id: `syl_${i}`, value }));
  let progress: SequenceChoiceProgress = emptySequenceChoiceProgress();
  // Rapid taps, second "na" tile before the first: chaining the returned
  // progress is exactly what the component ref does.
  for (const tile of [tiles[0], tiles[2], tiles[1]]) {
    const result = applySequenceChoice(progress, expected, tile);
    assert.notEqual(result.outcome, 'wrong', `tap ${tile.id} must not be false-wrong`);
    progress = result.progress;
  }
  assert.deepEqual(progress.filled, expected);
  assert.equal(progress.locked, true);
});

check('sequence taps: duplicate missing letters (S,S) and wrong-tile locking', () => {
  const expected = ['e', 's', 's'];
  const tiles = [
    { id: 'exp_0_E', value: 'E' },
    { id: 'exp_1_S', value: 'S' },
    { id: 'exp_2_S', value: 'S' },
    { id: 'dist_X', value: 'X' }
  ];
  let progress = emptySequenceChoiceProgress();
  for (const tile of [tiles[0], tiles[2], tiles[1]]) {
    const result = applySequenceChoice(progress, expected, tile, true);
    assert.notEqual(result.outcome, 'wrong');
    progress = result.progress;
  }
  assert.deepEqual(progress.filled, expected);

  // Double-fired tap on a used tile is ignored, not judged wrong.
  let p2 = applySequenceChoice(emptySequenceChoiceProgress(), expected, tiles[0], true).progress;
  const refired = applySequenceChoice(p2, expected, tiles[0], true);
  assert.equal(refired.outcome, 'ignored');
  p2 = refired.progress;
  assert.equal(applySequenceChoice(p2, expected, tiles[1], true).outcome, 'correct');

  // A genuinely wrong tile still locks.
  const wrong = applySequenceChoice(emptySequenceChoiceProgress(), expected, tiles[3], true);
  assert.equal(wrong.outcome, 'wrong');
  assert.equal(wrong.progress.locked, true);
  assert.equal(applySequenceChoice(wrong.progress, expected, tiles[0], true).outcome, 'ignored');
});

check('teach distractors: duplicate German / synonym entries are invalid', () => {
  const target = transItems[0];
  const duplicate = { id: 'dup', german: 'das Abendessen', arabic: 'وجبة العشاء' } as LernstudioItem;
  const synonym = { id: 'syn', german: 'das Nachtessen', arabic: 'وجبة العشاء' } as LernstudioItem;
  assert.equal(isValidTeachDistractor(target, duplicate, 'ar'), false);
  assert.equal(isValidTeachDistractor(target, synonym, 'ar'), false);
  assert.equal(isValidTeachDistractor(target, transItems[1], 'ar'), true);

  const choices = dedupeTeachChoices(target, [target, duplicate, synonym, ...transItems.slice(1)], 'ar');
  assert.equal(choices.filter((c) => c.german === 'das Abendessen').length, 1);
  assert.ok(!choices.some((c) => c.id === 'syn'));
  assert.equal(choices.length, 4);
});

check('wiring pins: prompts/choices use meaning-only helpers', () => {
  const pins: Array<[string, string, string]> = [
    ['src/shared/components/games/LernstudioBalloonPopGame.tsx', 'getItemPromptText(targetItem, language)', 'getItemTranslation(targetItem'],
    ['src/shared/components/games/LernstudioBasketCatchGame.tsx', 'getVocabPromptText(targetItem, language)', 'getItemTranslation(targetItem'],
    ['src/shared/components/games/LernstudioSpaceDefenseGame.tsx', 'getVocabPromptText(targetItem, language)', 'getItemTranslation(targetItem'],
    ['src/shared/components/games/LernstudioWhackAMoleGame.tsx', 'getItemPromptText(targetItem, language)', 'getItemTranslation(targetItem'],
    ['src/shared/components/games/LernstudioWordNinjaGame.tsx', 'getItemPromptText(targetItem, language)', 'getItemTranslation(targetItem'],
    ['src/shared/components/games/LernstudioSortingGame.tsx', 'getItemPromptText(currentItem, language)', 'getItemTranslation(currentItem'],
    ['src/shared/components/games/LernstudioUltimateTicTacToeGame.tsx', 'getItemPromptText(vocabQuestion.targetItem, language)', 'getItemTranslation(vocabQuestion.targetItem'],
    ['src/shared/components/games/LernstudioTugOfWarGame.tsx', 'getVocabPromptText(item, language)', 'getItemTranslation(item.originalItem'],
    ['src/shared/components/games/LernstudioWhatsInTheBoxGame.tsx', 'getVocabPromptText(choice, language)', '{choice.translation}'],
    ['src/shared/components/LernstudioGameRunner.tsx', 'getItemPromptText(currentItem, language)', 'getItemTranslation(currentItem'],
    ['src/shared/components/LernstudioClassroomBoard.tsx', 'getItemPromptText(item, activeLanguage)', 'item.exampleSentenceArabic ||\n          item.german']
  ];
  for (const [file, must, mustNot] of pins) {
    const src = read(file);
    assert.ok(src.includes(must), `${file} must use ${must}`);
    assert.ok(!src.includes(mustNot), `${file} must not contain ${mustNot}`);
  }

  const template = read('src/shared/components/games/useTemplateGameQuestions.ts');
  assert.ok(template.includes('label: getVocabPromptText(c, language)'), 'template choices are meaning-only');
  assert.ok(template.includes('cappedOpts'), 'correct option survives the 4-option cap');

  const teach = read('src/shared/components/LernstudioTeachPage.tsx');
  assert.ok(teach.includes('applySequenceChoice(\n      syllableProgressRef.current'), 'syllable handler judges via ref');
  assert.ok(teach.includes('applySequenceChoice(\n      stage6ProgressRef.current'), 'missing-sequence handler judges via ref');
  assert.ok(teach.includes('syllableProgressRef.current = emptySequenceChoiceProgress();'), 'reset clears syllable ref');
  assert.ok(teach.includes('stage6ProgressRef.current = emptySequenceChoiceProgress();'), 'reset clears stage6 ref');
  const handlerBody = (startMarker: string, endMarker: string) => {
    const start = teach.indexOf(startMarker);
    assert.ok(start >= 0, `${startMarker} exists`);
    const end = teach.indexOf(endMarker, start);
    return teach.slice(start, end >= 0 ? end : start + 4000);
  };
  const syllableBody = handlerBody('const handleSyllableChoiceClick', '// --- Handlers for Stage 6');
  assert.ok(!syllableBody.includes('usedSyllableChoiceIds.includes'), 'no stale-closure syllable judging');
  assert.ok(!syllableBody.includes('expectedSyllables[syllableStepIndex]'), 'no closure step index');
  const race = read('src/shared/components/games/LernstudioRaceGame.tsx');
  assert.ok(race.includes('sentenceArrangedRef.current'), 'race sentence taps judge via ref');
  assert.ok(!race.includes('const nextArranged = [...sentenceArranged, piece]'), 'no stale-closure arrangement');

  const seqBody = handlerBody('const handleStage6ChoiceClick', '// --- Handlers for Stage 8');
  assert.ok(!seqBody.includes('stage6UsedChoiceIds.includes'), 'no stale-closure sequence judging');
  assert.ok(!seqBody.includes('expectedChars[stage6StepIndex]'), 'no closure step index');
});

console.log('All game prompt giveaway audit tests passed.');
