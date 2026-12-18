/**
 * Review20 Army24 (games) fix batch — the 8 problems from
 * ~/workspace/review20-army24-games.md:
 *  1. P2 template games + TugOfWar auto-spoke the answer pre-answer.
 *  2. WordDetective ß key was a trap (ß→SS uppercase).
 *  3. Solo/team category mismatch (Island/PitStop/Puzzle/Target/Box
 *     team games got solo setup; Rocket solo got team setup).
 *  4. SentenceGame synthesized invented sentences.
 *  5. Duplicate team/student names overwrote each other in teamScores.
 *  6. Question-type picker was a dead setting for vocab-only games.
 *  7. GameRunner sentence predicate accepted 3-element sentences the
 *     renderer shows as an unanswerable empty question.
 *  8. GameRunner grammar-retry %/bar divided by the full grammar list.
 *  9. Hearts-out >=60% divided by attempts only, not the whole deck
 *     (army-learning #2 handoff).
 *
 * Run: ./node_modules/.bin/tsx src/tests/review20Fix24Games.test.ts
 * (Needs package.json test registration by the integrator.)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTeamScoresMap,
  computeWholeDeckAccuracy,
  decideHeartsOutGameEnd,
  resolveNonSpoilerSpeakText,
  stripLeadingGermanArticle
} from '../shared/components/games/useTemplateGameQuestions';
import {
  normalizeWordDetectiveChar,
  wordDetectiveRequiredChars
} from '../shared/components/games/LernstudioWordDetectiveGame';
import {
  buildDynamicQuestionPool,
  buildSentenceGameQuestions,
  getGameCompatibilityForSet
} from '../shared/lernstudioQuestionAdapter';
import { NANO_BANANA_GAME_ART_MANIFEST } from '../data/nanoBananaGameArtManifest';
import {
  getSupportedQuestionTypes,
  isQuestionTypePoolEmpty,
  resolveEffectiveQuestionType
} from '../shared/components/LernstudioGameSetupScreen';
import { hasSentenceBuilderMaterial } from '../shared/components/LernstudioGameRunner';
import type { LernstudioItem, LernstudioSet } from '../types/lernstudio';

console.log('--- Running Review20 Fix24 Games Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const items: LernstudioItem[] = [
  { id: '1', german: 'der Hund', arabic: 'الكلب', article: 'der', emoji: '🐶', plural: 'die Hunde', missingLetterWord: 'H_nd' },
  { id: '2', german: 'die Katze', arabic: 'القطة', article: 'die', emoji: '🐱', plural: 'die Katzen', missingLetterWord: 'K_tze' },
  { id: '3', german: 'das Haus', arabic: 'البيت', article: 'das', emoji: '🏠', plural: 'die Häuser' },
  { id: '4', german: 'die Straße', arabic: 'الشارع', article: 'die', emoji: '🛣️', plural: 'die Straßen' }
] as LernstudioItem[];
const makeSet = (its: LernstudioItem[], extra: Partial<LernstudioSet> = {}): LernstudioSet =>
  ({ id: 'fix24-set', title: 'Fix24', items: its, ...extra } as unknown as LernstudioSet);

// --- 1. Auto-speak giveaway -------------------------------------------------
check('1: speak text never reveals the answer (ar_to_de/article/missing/grammar)', () => {
  // ar_to_de: the German word IS the correct answer.
  assert.equal(
    resolveNonSpoilerSpeakText({ type: 'multiple_choice', correctAnswer: 'der Hund', itemRef: { german: 'der Hund' } }),
    ''
  );
  // article: pronounce the noun only.
  assert.equal(
    resolveNonSpoilerSpeakText({ type: 'der_die_das', correctAnswer: 'der', itemRef: { german: 'der Hund' } }),
    'Hund'
  );
  // missing letter: the unmasked word stays silent.
  assert.equal(
    resolveNonSpoilerSpeakText({ type: 'missing_letter', correctAnswer: 'u', itemRef: { german: 'der Hund' } }),
    ''
  );
  // de_to_ar: German is already the prompt — speaking it is pronunciation.
  assert.equal(
    resolveNonSpoilerSpeakText({ type: 'multiple_choice', correctAnswer: 'الكلب', itemRef: { german: 'der Hund' } }),
    'der Hund'
  );
  // grammar/custom with no item ref: prompt may contain the answer.
  assert.equal(resolveNonSpoilerSpeakText({ type: 'grammar_exercise', correctAnswer: 'ist' }), '');
  // accepted-answer equality also silences.
  assert.equal(
    resolveNonSpoilerSpeakText({
      type: 'multiple_choice', correctAnswer: 'Hund', acceptedAnswers: ['der Hund'],
      itemRef: { german: 'der Hund' }
    }),
    ''
  );
  assert.equal(stripLeadingGermanArticle('die Straße'), 'Straße');
});

check('1: dynamic pool questions all resolve to non-spoiler speech', () => {
  for (const filter of ['ar_to_de', 'article', 'mixed'] as const) {
    const pool = buildDynamicQuestionPool(makeSet(items), 'ar', {
      questionModeFilter: filter,
      seed: 'fix24'
    });
    assert.ok(pool.length > 0, `${filter} pool non-empty`);
    for (const q of pool) {
      const speak = resolveNonSpoilerSpeakText(q);
      assert.notEqual(
        speak.trim().toLowerCase(),
        q.correctAnswer.trim().toLowerCase(),
        `${filter}/${q.type}: speech must not equal the answer`
      );
      if (q.type === 'der_die_das') {
        assert.ok(!/^(der|die|das)\s/i.test(speak), `article speech has no article: ${speak}`);
      }
      if (q.type === 'missing_letter') assert.equal(speak, '');
    }
  }
  const hook = read('src/shared/components/games/useTemplateGameQuestions.ts');
  assert.ok(hook.includes('speakText: resolveNonSpoilerSpeakText(q)'), 'template session wires the guard');
  assert.ok(!hook.includes('speakText: q.itemRef?.german'), 'old unconditional speakText gone');
  const tug = read('src/shared/components/games/LernstudioTugOfWarGame.tsx');
  assert.ok(tug.includes('stripLeadingGermanArticle(currentQ.item.german)'), 'Tug strips article pre-answer');
  assert.ok(tug.includes("gameMode !== 'vs_bot'"), 'Tug speaks on both human teams, not team 1 only');
});

// --- 2. WordDetective ß ------------------------------------------------------
check('2: ß is one guessable letter, never SS', () => {
  assert.equal(normalizeWordDetectiveChar('ß'), 'ß');
  assert.equal(normalizeWordDetectiveChar('ẞ'), 'ß');
  assert.equal(normalizeWordDetectiveChar('ä'), 'Ä');
  const req = wordDetectiveRequiredChars('die Straße');
  assert.ok(req.includes('ß'), 'ß in required set');
  assert.ok(!req.includes('SS'), 'no SS pseudo-letter');
  // Simulating the component: guessing every required char solves the word,
  // and the ß slot reveals via guessedLetters.has(normalize('ß')).
  const guessed = new Set(req);
  assert.ok(req.every((c) => guessed.has(c)), 'word solvable');
  assert.ok(guessed.has(normalizeWordDetectiveChar('ß')), 'ß slot reveals');
  assert.deepEqual(wordDetectiveRequiredChars('Spaß'), ['S', 'P', 'A', 'ß']);
  const src = read('src/shared/components/games/LernstudioWordDetectiveGame.tsx');
  assert.ok(!src.includes('targetWord\n      .toUpperCase()'), 'old length-changing uppercase gone');
});

// --- 3. Solo/team categories -------------------------------------------------
check('3: manifest + portal categories match gameplay', () => {
  for (const id of ['island_crossing', 'pit_stop', 'puzzle_masters', 'target_attack', 'whats_in_box']) {
    assert.equal(NANO_BANANA_GAME_ART_MANIFEST[id].category, 'team', `${id} is team`);
  }
  assert.equal(NANO_BANANA_GAME_ART_MANIFEST['rocket_countdown'].category, 'solo', 'rocket is solo');
  const portal = read('src/shared/components/LernstudioGamesPortalView.tsx');
  const teamSection = portal.slice(portal.indexOf('const teamGames'), portal.indexOf('const soloGames'));
  const soloSection = portal.slice(portal.indexOf('const soloGames'));
  for (const id of ['island_crossing', 'pit_stop', 'puzzle_masters', 'target_attack', 'whats_in_box']) {
    assert.ok(teamSection.includes(`id: '${id}'`), `${id} listed under team games`);
    assert.ok(!soloSection.includes(`id: '${id}'`), `${id} not under solo games`);
  }
  assert.ok(soloSection.includes("id: 'rocket_countdown'"), 'rocket listed under solo games');
  assert.ok(!teamSection.includes("id: 'rocket_countdown'"), 'rocket not under team games');
  const setup = read('src/shared/components/LernstudioGameSetupScreen.tsx');
  assert.ok(!setup.includes("gameModeId === 'whats_in_box'"), 'setup no longer forces Box solo');
  const box = read('src/shared/components/games/LernstudioWhatsInTheBoxGame.tsx');
  assert.ok(box.includes('resolveTemplateTeamCount(gameConfig)'), 'Box honours team count/roster');
});

// --- 4. No invented sentences ------------------------------------------------
check('4: SentenceGame uses only real sentence material', () => {
  assert.deepEqual(buildSentenceGameQuestions(makeSet(items), 'ar', () => 0.5), [],
    'vocab-only set (incl. plurals) yields no invented sentences');
  const verbSet = makeSet([
    { id: 'v1', german: 'spielen', arabic: 'يلعب' },
    { id: 'v2', german: 'die Kinder', arabic: 'الأطفال', article: 'die', plural: 'die Kinder' }
  ] as LernstudioItem[]);
  assert.deepEqual(buildSentenceGameQuestions(verbSet, 'ar', () => 0.5), [],
    'no "Wir lernen heute spielen zusammen" / "Der Kinder ist sehr schön"');
  const realSet = makeSet([
    { id: 'r1', german: 'der Hund', arabic: 'الكلب', article: 'der',
      exampleSentenceGerman: 'Der Hund spielt im Garten.', exampleSentenceArabic: 'الكلب يلعب في الحديقة.' }
  ] as LernstudioItem[]);
  const real = buildSentenceGameQuestions(realSet, 'ar', () => 0.5);
  assert.equal(real.length, 1);
  assert.equal(real[0].germanFull, 'Der Hund spielt im Garten.');
  // Compatibility gate now honestly disables sentence modes without material.
  assert.equal(getGameCompatibilityForSet('sentence_builder', makeSet(items), 'ar').isPlayable, false);
  assert.equal(getGameCompatibilityForSet('solo_sentence', realSet, 'ar').isPlayable, true);
});

// --- 5. Duplicate names in teamScores ---------------------------------------
check('5: duplicate team/student names keep every score', () => {
  assert.deepEqual(buildTeamScoresMap(['Ahmed', 'Ahmed'], [300, 100]), { Ahmed: 300, 'Ahmed (2)': 100 });
  assert.deepEqual(
    buildTeamScoresMap(['Ahmed', 'Ahmed', 'Ahmed'], [1, 2, 3]),
    { Ahmed: 1, 'Ahmed (2)': 2, 'Ahmed (3)': 3 }
  );
  // A literal "Ahmed (2)" team cannot collide with the generated suffix.
  const m = buildTeamScoresMap(['Ahmed', 'Ahmed', 'Ahmed (2)'], [1, 2, 3]);
  assert.equal(Object.keys(m).length, 3);
  assert.deepEqual(Object.values(m).sort(), [1, 2, 3]);
  assert.deepEqual(buildTeamScoresMap(['Red', 'Blue'], [5, 7]), { Red: 5, Blue: 7 }, 'unique names unchanged');
  // Every payload site routes through the helper (no name-keyed assignment left).
  for (const rel of [
    'LernstudioIslandCrossingGame', 'LernstudioPitStopGame', 'LernstudioPuzzleMastersGame',
    'LernstudioSpaceFleetGame', 'LernstudioTargetAttackGame', 'LernstudioTeamAuctionGame',
    'LernstudioTowerArchitectsGame', 'LernstudioRaceGame', 'LernstudioWheelGame',
    'LernstudioSentenceGame', 'LernstudioTicTacToeGame', 'LernstudioTugOfWarGame',
    'LernstudioSpaceDefenseGame', 'LernstudioWhatsInTheBoxGame'
  ]) {
    const src = read(`src/shared/components/games/${rel}.tsx`);
    assert.ok(src.includes('buildTeamScoresMap('), `${rel} uses buildTeamScoresMap`);
    assert.ok(!/teamScores(Map)?\[(name|tm\.name|cleanTeamDisplayName)/.test(src),
      `${rel} has no name-keyed overwrite`);
  }
  const classroom = read('src/shared/components/LernstudioClassroomBoard.tsx');
  assert.ok(classroom.includes('buildTeamScoresMap('), 'Classroom uses buildTeamScoresMap');
});

// --- 6. Question-type picker --------------------------------------------------
check('6: picker offers only types each game consumes', () => {
  for (const id of ['memory', 'word_ninja', 'whats_in_box', 'sorting', 'word_detective',
                    'whack_a_mole', 'space_defense', 'tictactoe', 'ultimate_tictactoe',
                    'sentence_builder', 'solo_sentence']) {
    assert.deepEqual(getSupportedQuestionTypes(id), [], `${id}: picker hidden`);
  }
  assert.deepEqual(getSupportedQuestionTypes('balloon_pop'), ['de_to_ar', 'article']);
  assert.deepEqual(getSupportedQuestionTypes('basket_catch'), ['de_to_ar', 'article']);
  assert.deepEqual(getSupportedQuestionTypes('tug_of_war'), ['mixed', 'de_to_ar', 'article']);
  for (const id of ['bridge_builder', 'island_crossing', 'rocket_countdown', 'race', 'wheel', 'classroom', 'game']) {
    assert.equal(getSupportedQuestionTypes(id).length, 8, `${id}: all types`);
  }
  // Effective type = what the game really plays; guards check that pool.
  assert.equal(resolveEffectiveQuestionType('memory', 'grammar'), 'de_to_ar');
  assert.equal(resolveEffectiveQuestionType('memory', 'verb_conjugation'), 'de_to_ar');
  assert.equal(resolveEffectiveQuestionType('sentence_builder', 'grammar'), 'mixed');
  assert.equal(resolveEffectiveQuestionType('balloon_pop', 'mixed'), 'de_to_ar');
  assert.equal(resolveEffectiveQuestionType('balloon_pop', 'article'), 'article');
  assert.equal(resolveEffectiveQuestionType('bridge_builder', 'grammar'), 'grammar');
  // Vocab-only game on a grammar-only set is blocked by its real pool,
  // and a grammar choice no longer blocks/permits it spuriously.
  const pools = { itemCount: 0, grammarExerciseCount: 5, hasVerbContent: false, isArticleSupported: false };
  assert.equal(isQuestionTypePoolEmpty(resolveEffectiveQuestionType('memory', 'grammar'), pools), true);
  assert.equal(isQuestionTypePoolEmpty(resolveEffectiveQuestionType('sentence_builder', 'grammar'), pools), false);
  const setup = read('src/shared/components/LernstudioGameSetupScreen.tsx');
  assert.ok(setup.includes('supportedQuestionTypes.length > 0'), 'picker hidden when unsupported');
  assert.ok(setup.includes('questionType: effectiveQuestionType'), 'start sends effective type');
});

// --- 7. Sentence predicate vs renderer ---------------------------------------
check('7: hasSentenceBuilderMaterial matches the renderer (length === 4)', () => {
  const item = (extra: Partial<LernstudioItem>) =>
    ({ id: 'x', german: 'der Hund', arabic: 'الكلب', ...extra } as LernstudioItem);
  assert.equal(hasSentenceBuilderMaterial(item({ sentence4Elements: ['Der Hund', 'spielt', 'im Garten'] as any })), false,
    '3-element array, no example: not playable');
  assert.equal(hasSentenceBuilderMaterial(item({ sentence4Elements: ['a', 'b', 'c', 'd', 'e'] as any })), false,
    '5-element array, no example: not playable');
  assert.equal(hasSentenceBuilderMaterial(item({ sentence4Elements: ['Der Hund', 'spielt', 'im', 'Garten'] })), true);
  assert.equal(hasSentenceBuilderMaterial(item({ sentence4Elements: ['Der Hund', '', ' ', 'Garten'] })), false,
    '4 slots but only 2 non-empty');
  assert.equal(hasSentenceBuilderMaterial(item({
    sentence4Elements: ['Der Hund', 'spielt', 'im Garten'] as any,
    exampleSentenceGerman: 'Der Hund spielt im Garten.'
  })), true, 'example sentence rescues a 3-element array');
  assert.equal(hasSentenceBuilderMaterial(item({ exampleSentenceGerman: 'Hund spielt.' })), false);
  assert.equal(hasSentenceBuilderMaterial(item({ exampleSentenceGerman: 'Der Hund spielt.' })), true);
  assert.equal(hasSentenceBuilderMaterial(item({})), false);
});

// --- 8. Grammar-retry progress denominator ------------------------------------
check('8: retry progress %/bar use the retry denominator', () => {
  const src = read('src/shared/components/LernstudioGameRunner.tsx');
  const uses = src.split('(retryGrammarDeck ?? grammarQuestions).length').length - 1;
  assert.ok(uses >= 3, `counter + % + bar all retry-aware (found ${uses})`);
  assert.ok(!src.includes('Math.max(1, grammarQuestions.length)) * 100'),
    'no %/bar dividing by the full grammar list');
});

// --- 9. Hearts-out whole-deck >=60% (army-learning #2) -----------------------
check('9: hearts-out victory/accuracy divide by the whole deck', () => {
  // 3 correct + 2 wrong, hearts out on a 10-question deck: answered-only
  // said 60% (pass); whole-deck is 30% (fail). Unanswered != correct.
  assert.equal(computeWholeDeckAccuracy(3, 5, 10), 30);
  assert.deepEqual(decideHeartsOutGameEnd(3, 5, 10), { passed: false, showVictory: false });
  // Genuinely passing hearts-out still wins: 7/10 of the deck.
  assert.equal(computeWholeDeckAccuracy(7, 10, 10), 70);
  assert.deepEqual(decideHeartsOutGameEnd(7, 10, 10), { passed: true, showVictory: true });
  // Boundary: exactly 60% of the deck passes even if hearts ran out early
  // in attempt terms (6 correct, 3 wrong, 1 unanswered of 10).
  assert.deepEqual(decideHeartsOutGameEnd(6, 9, 10), { passed: true, showVictory: true });
  assert.deepEqual(decideHeartsOutGameEnd(5, 8, 10), { passed: false, showVictory: false });
  // Repeat wrong taps beyond the deck still count (max(attempts, deck)).
  assert.equal(computeWholeDeckAccuracy(6, 20, 10), 30);
  // No deck size (legacy/unit callers): falls back to attempts.
  assert.equal(computeWholeDeckAccuracy(7, 10), 70);
  // Every hearts-out caller passes its deck and stores whole-deck accuracy.
  for (const rel of [
    'LernstudioBalloonPopGame', 'LernstudioBasketCatchGame', 'LernstudioSortingGame',
    'LernstudioSpaceDefenseGame', 'LernstudioWhackAMoleGame', 'LernstudioWordNinjaGame'
  ]) {
    const src = read(`src/shared/components/games/${rel}.tsx`);
    assert.ok(/decideHeartsOutGameEnd\([^)]*\.length\)/.test(src),
      `${rel}: hearts-out decision gets the deck size`);
    assert.ok(src.includes('computeWholeDeckAccuracy('),
      `${rel}: stored accuracy is whole-deck`);
    assert.ok(!/accuracy[^\n]*correct\w*Ref\.current \/ (total|attempts)/.test(src),
      `${rel}: no answered-only stored accuracy`);
  }
});

console.log('All Review20 Fix24 games tests passed.');
