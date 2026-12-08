/**
 * Problem 1 (2026-12-08 screenshot): the TicTacToe cell-challenge modal
 * ("تحدي السيطرة على المربع #2") showed the target German word
 * "das Abendessen" on the prompt card while the same word was one of the
 * three choices — a giveaway.
 *
 * Root cause: AdaptedVocabItem has no arabic/english fields (they live on
 * originalItem), so getItemTranslation(adaptedItem) always fell through to
 * its German fallback. The prompt now comes from getVocabPromptText(),
 * which returns the Arabic/English meaning and rejects any candidate that
 * still contains the target word (emoji/image-only prompt instead).
 *
 * Run with:
 *   ./node_modules/.bin/tsx src/tests/ticTacToePromptGiveaway.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getSetVocabularyItems,
  getDistractorChoices,
  getVocabPromptText,
  createSeededRandom
} from '../shared/lernstudioVocabularyAdapter';
import type { LernstudioItem, LernstudioSet } from '../types/lernstudio';

console.log('--- Running TicTacToe Prompt Giveaway Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function makeSet(items: LernstudioItem[]): LernstudioSet {
  return { id: 'test-set', title: 'Test', items } as unknown as LernstudioSet;
}

function assertPromptHidesTarget(prompt: string, german: string): void {
  assert.ok(
    !prompt.toLowerCase().includes(german.toLowerCase()),
    `prompt "${prompt}" must not contain the target German word "${german}"`
  );
  const noun = german.replace(/^(der|die|das)\s+/i, '');
  assert.ok(
    !prompt.toLowerCase().includes(noun.toLowerCase()),
    `prompt "${prompt}" must not contain the target noun "${noun}"`
  );
}

function assertChoicesContainTargetOnce(
  choices: { german: string }[],
  german: string
): void {
  assert.equal(
    choices.filter((c) => c.german === german).length,
    1,
    `choices must include "${german}" exactly once, got: ${choices.map((c) => c.german).join(', ')}`
  );
}

// ==========================================================================
// Screenshot case: das Abendessen / der Saft / trinken, Arabic meanings set
// ==========================================================================
{
  const items = getSetVocabularyItems(
    makeSet([
      { id: '1', german: 'das Abendessen', arabic: 'وجبة العشاء', emoji: '🍲' },
      { id: '2', german: 'der Saft', arabic: 'العصير', emoji: '🧃' },
      { id: '3', german: 'trinken', arabic: 'يشرب', emoji: '🥤' }
    ]),
    'ar'
  );
  const target = items.find((i) => i.german === 'das Abendessen')!;
  const prompt = getVocabPromptText(target, 'ar');
  assert.equal(prompt, 'وجبة العشاء', 'prompt shows the Arabic meaning');
  assertPromptHidesTarget(prompt, target.german);

  const choices = getDistractorChoices(target, items, 2, createSeededRandom(42));
  assert.equal(choices.length, 3, 'three choices as in the screenshot');
  assertChoicesContainTargetOnce(choices, 'das Abendessen');
  console.log('[PASS] screenshot case: Arabic prompt, target once in choices');
}

// ==========================================================================
// No translation at all: prompt must be empty (emoji/image only), never
// the German fallback that caused the giveaway
// ==========================================================================
{
  const items = getSetVocabularyItems(
    makeSet([
      { id: '1', german: 'das Abendessen', arabic: '', emoji: '🍲' },
      { id: '2', german: 'der Saft', arabic: '', emoji: '🧃' },
      { id: '3', german: 'trinken', arabic: '', emoji: '🥤' }
    ]),
    'ar'
  );
  const target = items.find((i) => i.german === 'das Abendessen')!;
  const prompt = getVocabPromptText(target, 'ar');
  assert.equal(prompt, '', 'no translation -> empty prompt (emoji only)');
  assertPromptHidesTarget(prompt, target.german);
  assert.ok(target.emoji, 'emoji prompt dimension still present');

  const choices = getDistractorChoices(target, items, 2, createSeededRandom(7));
  assertChoicesContainTargetOnce(choices, 'das Abendessen');
  console.log('[PASS] missing translation: empty prompt, target once in choices');
}

// ==========================================================================
// Translation copied from the German (with or without article) is rejected
// ==========================================================================
for (const copied of ['das Abendessen', 'Abendessen']) {
  const items = getSetVocabularyItems(
    makeSet([
      { id: '1', german: 'das Abendessen', arabic: copied, emoji: '🍲' },
      { id: '2', german: 'der Saft', arabic: 'العصير', emoji: '🧃' },
      { id: '3', german: 'trinken', arabic: 'يشرب', emoji: '🥤' }
    ]),
    'ar'
  );
  const target = items.find((i) => i.german === 'das Abendessen')!;
  const prompt = getVocabPromptText(target, 'ar');
  assert.equal(prompt, '', `copied translation "${copied}" -> empty prompt`);
  assertPromptHidesTarget(prompt, target.german);
  console.log(`[PASS] copied translation "${copied}" rejected`);
}

// ==========================================================================
// English meaning is used when Arabic is missing; every item in a mixed
// set keeps its German word out of the prompt and once in the choices
// ==========================================================================
{
  const items = getSetVocabularyItems(
    makeSet([
      { id: '1', german: 'das Abendessen', arabic: '', english: 'dinner', emoji: '🍲' },
      { id: '2', german: 'der Saft', arabic: 'العصير', emoji: '🧃' },
      { id: '3', german: 'trinken', arabic: 'يشرب', emoji: '🥤' },
      { id: '4', german: 'das Brot', arabic: 'الخبز', emoji: '🍞' }
    ]),
    'ar'
  );
  for (const target of items) {
    const prompt = getVocabPromptText(target, 'ar');
    assert.ok(prompt, `prompt for "${target.german}" should show a meaning`);
    assertPromptHidesTarget(prompt, target.german);
    const choices = getDistractorChoices(target, items, 2, createSeededRandom(99));
    assertChoicesContainTargetOnce(choices, target.german);
  }
  assert.equal(
    getVocabPromptText(items[0], 'ar'),
    'dinner',
    'English meaning used when Arabic is missing'
  );
  console.log('[PASS] mixed set: no prompt reveals its target');
}

// ==========================================================================
// Wiring pin: the modal renders the meaning-only prompt, not
// getItemTranslation(adaptedItem) with its German fallback
// ==========================================================================
{
  const src = readFileSync(
    join(root, 'src/shared/components/games/LernstudioTicTacToeGame.tsx'),
    'utf8'
  );
  assert.ok(
    src.includes('getVocabPromptText(activeQuestion.targetItem, language)'),
    'TicTacToe modal must build its prompt via getVocabPromptText'
  );
  assert.ok(
    !src.includes('getItemTranslation(activeQuestion.targetItem'),
    'TicTacToe modal must not pass the adapted item to getItemTranslation'
  );
  console.log('[PASS] TicTacToe modal wiring pin');
}

console.log('--- All TicTacToe Prompt Giveaway Tests Passed ---');
