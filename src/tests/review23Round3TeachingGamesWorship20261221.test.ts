// Review23 ROUND3 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round3TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeGrammarExercise,
  scrambleOrderingTokensDeterministic,
  shuffleGrammarExerciseForDisplay
} from '../shared/grammarEngine';
import { buildSentenceGameQuestions } from '../shared/lernstudioQuestionAdapter';
import {
  cairoDateStr,
  computePrayerTimes,
  formatCountdown,
  getCurrentPrayer,
  getNextPrayer
} from '../services/worship/prayerTimes';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// 1. Punctuation-less / multi-word tokens never display solved
// (was 34/200 seeds solved when tokens dropped the final '.').
check('ordering display avoids solution across punctuation/token shapes', () => {
  for (let i = 0; i < 200; i++) {
    const ex = shuffleGrammarExerciseForDisplay(
      { id: `a${i}`, type: 'sentence_ordering', question: 'q', correctAnswer: 'Ich gehe heute.', tokens: ['Ich', 'gehe', 'heute'] } as any,
      `s${i}`
    );
    assert.notEqual(ex.tokens?.join(' '), 'Ich gehe heute');
    const multi = scrambleOrderingTokensDeterministic(
      ['Die Lehrerin', 'erklärt', 'eine neue', 'Regel'],
      `seed${i}`,
      ['Die', 'Lehrerin', 'erklärt', 'eine', 'neue', 'Regel.']
    );
    assert.notEqual(multi.join(' '), 'Die Lehrerin erklärt eine neue Regel');
    // Stored scrambled order one swap from solution must not be
    // swapped INTO the solution.
    const near = shuffleGrammarExerciseForDisplay(
      { id: `n${i}`, type: 'sentence_ordering', question: 'q', correctAnswer: 'Ich gehe heute', tokens: ['gehe', 'Ich', 'heute'] } as any,
      `s${i}`
    );
    assert.notEqual(near.tokens?.join(' '), 'Ich gehe heute');
  }
});

// 2. Accepted variant is not a second correct option.
check('normalize drops accepted-variant distractors', () => {
  const ex = normalizeGrammarExercise({
    question: 'q', type: 'multiple_choice', correctAnswer: 'der',
    acceptedAnswers: ['die'], options: ['der', 'die', 'das']
  });
  assert.deepEqual(ex?.options, ['der', 'das']);
  assert.deepEqual(ex?.acceptedAnswers, ['der', 'die']);
});

// 3. Sentence dedupe sees punctuation/spacing variants as one round.
check('sentence game dedupes punctuation/spacing variants', () => {
  const set: any = {
    id: 's', items: [],
    grammarContent: {
      exercises: [
        { id: 'a', type: 'sentence_ordering', question: 'رتب: x', correctAnswer: 'Ich gehe heute.', tokens: ['heute', 'Ich', 'gehe'] },
        { id: 'b', type: 'sentence_ordering', question: 'رتب: x', correctAnswer: 'Ich gehe heute', tokens: ['gehe', 'heute', 'Ich'] },
        { id: 'c', type: 'sentence_ordering', question: 'رتب: x', correctAnswer: 'Ich  gehe   heute', tokens: ['gehe', 'heute', 'Ich'] },
        { id: 'd', type: 'sentence_ordering', question: 'رتب: y', correctAnswer: 'Sie kommt morgen', tokens: ['morgen', 'Sie', 'kommt'] }
      ]
    }
  };
  assert.equal(buildSentenceGameQuestions(set, 'ar', () => 0.5).length, 2);
});

// 4. Invalid coords / invalid now never yield Invalid Date or throw.
check('prayer times survive invalid coords and invalid now', () => {
  const day = computePrayerTimes('2026-12-21', { latitude: NaN, longitude: 999 } as any);
  assert.ok(Number.isFinite(day.times.fajr.getTime()));
  assert.equal(day.latitude, day.city.latitude);
  assert.equal(day.longitude, day.city.longitude);
  assert.match(cairoDateStr(new Date(NaN)), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Number.isFinite(getNextPrayer(new Date(NaN)).time.getTime()));
  assert.ok(Number.isFinite(getCurrentPrayer(new Date(NaN)).time.getTime()));
  assert.equal(formatCountdown(NaN), '00:00:00');
});

// 5. Weather hydration: fresher Dexie copy beats older on-screen copy.
check('prayer card weather hydration is fresher-wins', () => {
  const card = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
  assert.match(card, /prev\.fetchedAt >= cached\.fetchedAt \? prev : cached/);
});

console.log(`review23Round3TeachingGamesWorship: ${passed} checks passed`);
