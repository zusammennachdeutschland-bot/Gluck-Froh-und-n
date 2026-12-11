import assert from 'node:assert/strict';
import {
  isGameStartDisabled,
  getMinPlayableItemsForGame,
  MIN_PLAYABLE_ITEMS_FOR_GAME
} from '../shared/components/LernstudioGameSetupScreen.js';
import {
  buildVocabTemplateQuestions,
  decideTemplateGameEnd
} from '../shared/components/games/useTemplateGameQuestions.js';
import { getDistractorChoices } from '../shared/lernstudioVocabularyAdapter.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// N9-S1: a 1-word set is an automatic victory — every question has exactly
// one (correct) choice, so first-attempt accuracy is 100% for free and the
// >=60% victory rule is meaningless.

console.log('--- Running Ninth-Pass S1 Unit Tests (N9-S1) ---');

const makeSet = (partial: Record<string, unknown>): LernstudioSet =>
  ({
    level: 'A1',
    topic: 'general',
    difficulty: 'easy',
    items: [],
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: 0,
    ...partial
  }) as unknown as LernstudioSet;

// --- the hole, documented: a 1-item pool yields exactly one choice ---
const oneWordSet = makeSet({
  id: 'custom_one',
  title: 'كلمة واحدة',
  items: [{ id: 'it_katze', german: 'die Katze', arabic: 'القطة' }]
});
const oneWordQuestions = buildVocabTemplateQuestions(oneWordSet, 'ar', 'de_to_ar', 1, 42);
assert.equal(
  oneWordQuestions.length,
  0,
  'a 1-word set produces NO vocab questions — the single-choice question is dropped, not counted as a free correct answer'
);
assert.equal(
  getDistractorChoices(
    { id: 'it_katze', german: 'die Katze', translation: 'القطة' } as any,
    [{ id: 'it_katze', german: 'die Katze', translation: 'القطة' } as any],
    3
  ).length,
  1,
  'getDistractorChoices still returns just the target for a 1-item pool (the setup gate + the drop above are what close the hole)'
);

// --- the setup gate: vocab question types need >= 4 playable items ---
assert.equal(MIN_PLAYABLE_ITEMS_FOR_GAME, 4, 'minimum is 4 (target + 3 distractors)');
assert.equal(isGameStartDisabled(0), true, 'disabled at 0');
assert.equal(isGameStartDisabled(1), true, 'disabled at 1 vocab item');
assert.equal(isGameStartDisabled(3), true, 'disabled at 3 vocab items');
assert.equal(isGameStartDisabled(4), false, 'enabled at 4 vocab items');
assert.equal(
  getMinPlayableItemsForGame('de_to_ar', false),
  4,
  'de_to_ar needs 4'
);
assert.equal(
  getMinPlayableItemsForGame('ar_to_de', false),
  4,
  'ar_to_de needs 4'
);
assert.equal(
  getMinPlayableItemsForGame('audio', false),
  4,
  'audio needs 4'
);
assert.equal(
  getMinPlayableItemsForGame('article', false),
  4,
  'article needs 4'
);
assert.equal(
  getMinPlayableItemsForGame('mixed', false),
  4,
  'mixed on a pure vocab set needs 4'
);
// --- grammar / verb questions carry their own options: 1 is enough ---
assert.equal(
  getMinPlayableItemsForGame('grammar', false),
  1,
  'grammar exercises carry their own options, 1 exercise is a real question'
);
assert.equal(
  getMinPlayableItemsForGame('verb_conjugation', false),
  1,
  'verb conjugation builds 4 options per verb, 1 verb is enough'
);
assert.equal(
  getMinPlayableItemsForGame('verb_sentence', false),
  1,
  'verb-in-sentence builds its own options, 1 verb is enough'
);
assert.equal(
  getMinPlayableItemsForGame('mixed', true),
  1,
  'mixed on a set with grammar/verb content can draw self-contained questions'
);

// --- a 4-word set builds real 4-choice questions ---
const fourWordSet = makeSet({
  id: 'custom_tiere',
  title: 'الحيوانات',
  items: [
    { id: 'it_katze', german: 'die Katze', arabic: 'القطة' },
    { id: 'it_hund', german: 'der Hund', arabic: 'الكلب' },
    { id: 'it_vogel', german: 'der Vogel', arabic: 'الطائر' },
    { id: 'it_fisch', german: 'der Fisch', arabic: 'السمكة' }
  ]
});
const fourWordQuestions = buildVocabTemplateQuestions(fourWordSet, 'ar', 'de_to_ar', 4, 42);
assert.equal(fourWordQuestions.length, 4, '4-word set yields 4 questions');
for (const q of fourWordQuestions) {
  assert.equal(q.choices.length, 4, 'each question has 4 choices');
  assert.equal(
    q.choices.filter((c) => c.isCorrect).length,
    1,
    'exactly one correct choice per question'
  );
}

// --- a 2-word set yields only 2-choice questions (no free win possible) ---
const twoWordSet = makeSet({
  id: 'custom_two',
  title: 'كلمتان',
  items: [
    { id: 'it_katze', german: 'die Katze', arabic: 'القطة' },
    { id: 'it_hund', german: 'der Hund', arabic: 'الكلب' }
  ]
});
const twoWordQuestions = buildVocabTemplateQuestions(twoWordSet, 'ar', 'de_to_ar', 2, 7);
assert.equal(twoWordQuestions.length, 2, '2-word set still yields questions (with 2 choices each)');
for (const q of twoWordQuestions) {
  assert.equal(q.choices.length, 2, '2-word questions have 2 choices, never 1');
}

// --- the victory rule itself is unchanged: >=60% first-attempt accuracy ---
assert.equal(decideTemplateGameEnd(100).passed, true, '100% still passes');
assert.equal(decideTemplateGameEnd(60).passed, true, '60% still passes');
assert.equal(decideTemplateGameEnd(59).passed, false, '59% still fails');

console.log('All Ninth-Pass S1 tests passed.');
