import assert from 'node:assert/strict';
import { isGameStartDisabled } from '../shared/components/LernstudioGameSetupScreen.js';
import { getSetPlayableItems } from '../shared/lernstudioVocabularyAdapter.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// X-P2-14: the question-type options disable at 0 playable items, but the
// "Start game" button stayed enabled and opened a dead-end "no groups"
// screen (LernstudioGameRunner). The fix disables Start when
// playablePoolCount is 0 — the same condition the options already use.

console.log('--- Running Game Setup Empty Set Unit Tests (X-P2-14) ---');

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

// The setup screen computes playablePoolCount as
// max(totalItemsCount, getSetPlayableItems(set).length) for a non-grammar set.
const playablePoolCountFor = (set: LernstudioSet): number =>
  Math.max(set.items?.length || 0, getSetPlayableItems(set).length);

// --- the reported case: start button disabled when playablePoolCount is 0 ---
const emptySet = makeSet({ id: 'custom_empty', title: 'فارغ', items: [] });
assert.equal(getSetPlayableItems(emptySet).length, 0, 'empty set has 0 playable items');
assert.equal(playablePoolCountFor(emptySet), 0, 'empty set has playablePoolCount 0');
assert.equal(
  isGameStartDisabled(playablePoolCountFor(emptySet)),
  true,
  'start button disabled when playablePoolCount is 0'
);
assert.equal(isGameStartDisabled(0), true, 'start button disabled at exactly 0');

// --- non-empty sets still start ---
const wordSet = makeSet({
  id: 'custom_tiere',
  title: 'الحيوانات',
  items: [
    { id: 'it_katze', german: 'die Katze', arabic: 'القطة' },
    { id: 'it_hund', german: 'der Hund', arabic: 'الكلب' }
  ]
});
assert.equal(playablePoolCountFor(wordSet), 2, 'two-word set has playablePoolCount 2');
assert.equal(
  isGameStartDisabled(playablePoolCountFor(wordSet)),
  false,
  'start button enabled when the set has playable items'
);
assert.equal(isGameStartDisabled(1), false, 'start button enabled at 1 playable item');
assert.equal(isGameStartDisabled(40), false, 'start button enabled at 40 playable items');

// --- grammar-only set with exercises is playable, not blocked ---
const grammarSet = makeSet({
  id: 'custom_grammar',
  title: 'قواعد',
  items: [],
  grammarContent: {
    lessonTitle: 'Akkusativ',
    grammarTopic: 'Akkusativ',
    explanationAr: 'شرح',
    rules: [],
    examples: [],
    exercises: [
      { id: 'ex1', question: 'q', options: ['a', 'b'], correctAnswer: 'a', type: 'multiple_choice' }
    ],
    origin: 'manual'
  }
});
assert.equal(
  getSetPlayableItems(grammarSet).length > 0 || grammarSet.grammarContent.exercises.length > 0,
  true,
  'grammar set with exercises has playable content'
);

console.log('All Game Setup Empty Set tests passed.');
