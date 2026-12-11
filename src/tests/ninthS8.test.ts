import assert from 'node:assert/strict';
import { buildDynamicQuestionPool } from '../shared/lernstudioQuestionAdapter.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// N9-S8: a custom exercise with options but an empty correct answer becomes
// an unwinnable question (every choice maps to isCorrect: false, dragging
// accuracy down and potentially making 60% unreachable in a small pool).

console.log('--- Running Ninth-Pass S8 Unit Tests (N9-S8) ---');

const baseSet = (partial: Record<string, unknown>): LernstudioSet =>
  ({
    id: 'custom_s8',
    title: 'تمارين',
    level: 'A1',
    topic: 'general',
    difficulty: 'easy',
    items: [],
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: 0,
    ...partial
  }) as unknown as LernstudioSet;

// --- legacy branch (no grammar exercises): answer-less exercise dropped ---
const legacySet = baseSet({
  customExercises: [
    {
      id: 'ex_good',
      type: 'multiple_choice',
      question: 'Was ist richtig?',
      options: ['der Hund', 'die Hund', 'das Hund'],
      correctAnswer: 'der Hund'
    },
    {
      id: 'ex_bad',
      type: 'multiple_choice',
      question: 'Leere Antwort?',
      options: ['a', 'b', 'c'],
      correctAnswer: ''
    },
    {
      id: 'ex_blank',
      type: 'multiple_choice',
      question: 'Nur Leerzeichen?',
      options: ['a', 'b', 'c'],
      correctAnswer: '   '
    }
  ]
});
const legacyPool = buildDynamicQuestionPool(legacySet, 'ar', {
  questionModeFilter: 'mixed'
});
assert.deepEqual(
  legacyPool.map((q) => q.id),
  ['ex_good'],
  'N9-S8: only the exercise with a real correct answer enters the pool'
);
assert.equal(
  legacyPool[0].correctAnswer,
  'der Hund',
  'the kept question carries its correct answer'
);

// --- grammar-present branch: non-grammar custom exercises filtered too ---
const grammarSet = baseSet({
  grammarContent: {
    lessonTitle: 'Akkusativ',
    grammarTopic: 'Akkusativ',
    explanationAr: 'شرح',
    rules: [],
    examples: [],
    exercises: [
      {
        id: 'gram_1',
        type: 'multiple_choice',
        question: 'Ich sehe ___ Hund.',
        options: ['den', 'der', 'dem'],
        correctAnswer: 'den'
      }
    ],
    origin: 'manual'
  },
  customExercises: [
    {
      id: 'ex_good2',
      type: 'multiple_choice',
      question: 'Was ist richtig?',
      options: ['der Hund', 'die Hund'],
      correctAnswer: 'der Hund'
    },
    {
      id: 'ex_bad2',
      type: 'multiple_choice',
      question: 'Leere Antwort?',
      options: ['a', 'b'],
      correctAnswer: ''
    }
  ]
});
const grammarPool = buildDynamicQuestionPool(grammarSet, 'ar', {
  questionModeFilter: 'mixed'
});
const grammarIds = grammarPool.map((q) => q.id);
assert.ok(grammarIds.includes('gram_1'), 'grammar exercise still in the pool');
assert.ok(grammarIds.includes('ex_good2'), 'answered custom exercise still in the pool');
assert.ok(
  !grammarIds.includes('ex_bad2'),
  'N9-S8: answer-less custom exercise is dropped even when grammar exercises are present'
);
for (const q of grammarPool) {
  assert.ok(
    String(q.correctAnswer || '').trim() !== '',
    `every pool question has a non-empty correct answer (got empty for ${q.id})`
  );
}

// --- an exercise whose options do not include the answer is still kept ---
// (the hook prepends the correct answer to the shown options, so it stays
// winnable — only an EMPTY correct answer is unwinnable).
const missingOptionSet = baseSet({
  customExercises: [
    {
      id: 'ex_missing',
      type: 'multiple_choice',
      question: 'Was ist richtig?',
      options: ['die Hund', 'das Hund'],
      correctAnswer: 'der Hund'
    }
  ]
});
const missingPool = buildDynamicQuestionPool(missingOptionSet, 'ar', {
  questionModeFilter: 'mixed'
});
assert.equal(
  missingPool.length,
  1,
  'an exercise with a non-empty answer stays in the pool even if its options lack it'
);

console.log('All Ninth-Pass S8 tests passed.');
