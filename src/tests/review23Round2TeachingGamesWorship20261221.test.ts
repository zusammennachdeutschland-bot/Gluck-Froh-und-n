// Review23 ROUND2 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round2TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  normalizeGrammarExercise,
  shuffleGrammarExerciseForDisplay
} from '../shared/grammarEngine';
import {
  buildSentenceGameQuestions,
  extractSortingItems,
  generateMemoryCards
} from '../shared/lernstudioQuestionAdapter';
import { computePrayerTimes, getNextPrayer } from '../services/worship/prayerTimes';
import { globalToSurahAyah, surahAyahToGlobal } from '../services/worship/quranService';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// 1. Options cap never slices the correct answer off (was: correct at
// position 9 dropped, question unwinnable).
check('grammar options cap keeps correct answer', () => {
  const ex = normalizeGrammarExercise({
    question: 'q', type: 'multiple_choice', correctAnswer: 'richtig',
    options: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'richtig']
  });
  assert.ok(ex?.options?.includes('richtig'));
  assert.equal(ex?.options?.length, 8);
  const early = normalizeGrammarExercise({
    question: 'q', type: 'multiple_choice', correctAnswer: 'a',
    options: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
  });
  assert.deepEqual(early?.options, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
});

// 2. Display shuffle avoids the SOLUTION order even when stored tokens
// are already scrambled (was: 2-token exercise solved 200/200 seeds).
check('ordering display never shows solved sentence', () => {
  for (let i = 0; i < 200; i++) {
    const two = shuffleGrammarExerciseForDisplay(
      { id: `y${i}`, type: 'sentence_ordering', question: 'q', correctAnswer: 'Ich gehe', tokens: ['gehe', 'Ich'] } as any,
      `s${i}`
    );
    assert.notEqual(two.tokens?.join(' '), 'Ich gehe');
    const three = shuffleGrammarExerciseForDisplay(
      { id: `x${i}`, type: 'sentence_ordering', question: 'q', correctAnswer: 'Ich gehe heute', tokens: ['heute', 'Ich', 'gehe'] } as any,
      `seed${i}`
    );
    assert.notEqual(three.tokens?.join(' '), 'Ich gehe heute');
    // Multiset preserved.
    assert.deepEqual([...(three.tokens || [])].sort(), ['Ich', 'gehe', 'heute']);
  }
});

// 3. Memory pairIds unique even with duplicate item ids.
check('memory pairIds unique on duplicate item ids', () => {
  const cards = generateMemoryCards(
    [
      { id: 'same', german: 'der Hund', arabic: 'كلب' },
      { id: 'same', german: 'die Katze', arabic: 'قطة' }
    ] as any,
    2, 'ar', () => 0.5
  );
  assert.equal(cards.length, 4);
  assert.equal(new Set(cards.map((c) => c.pairId)).size, 2);
  for (const pairId of new Set(cards.map((c) => c.pairId))) {
    assert.equal(cards.filter((c) => c.pairId === pairId).length, 2);
  }
});

// 4. Sorting accepts capitalized article fields from AI/synced sets.
check('sorting article field case-normalized', () => {
  const items = extractSortingItems(
    [
      { id: '1', german: 'Hund', arabic: 'كلب', article: 'Der' },
      { id: '2', german: 'Katze', arabic: 'قطة', article: 'DIE' },
      { id: '3', german: 'See', arabic: 'بحيرة', article: 'der' },
      { id: '4', german: 'See', arabic: 'بحر', article: 'Die' }
    ] as any,
    () => 0.5
  );
  assert.deepEqual(items.map((i) => i.german).sort(), ['Hund', 'Katze']);
  assert.ok(items.every((i) => ['der', 'die', 'das'].includes(i.article)));
});

// 5. Duplicate sentence_ordering exercises deal one round, not two.
check('sentence game dedupes grammar exercises', () => {
  const set: any = {
    id: 's', items: [],
    grammarContent: {
      exercises: [
        { id: 'a', type: 'sentence_ordering', question: 'رتب: أنا أذهب', correctAnswer: 'Ich gehe heute', tokens: ['heute', 'Ich', 'gehe'] },
        { id: 'b', type: 'sentence_ordering', question: 'رتب: أنا أذهب', correctAnswer: 'Ich gehe heute', tokens: ['gehe', 'heute', 'Ich'] }
      ]
    }
  };
  assert.equal(buildSentenceGameQuestions(set, 'ar', () => 0.5).length, 1);
});

// 6. Worship cross-checks verified clean this round (regression pins):
// DST transition days keep local prayer order; quran mapping round-trips.
check('worship pins: DST order + quran round-trip', () => {
  for (const ds of ['2026-04-24', '2026-10-30']) {
    const t = computePrayerTimes(ds).times;
    const order = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha].map((d) => d.getTime());
    assert.deepEqual(order, [...order].sort((a, b) => a - b), ds);
  }
  const next = getNextPrayer(new Date('2026-12-21T17:00:00Z'));
  assert.equal(next.name, 'fajr');
  assert.equal(next.isTomorrow, true);
  for (const g of [1, 7, 8, 293, 6235, 6236]) {
    const r = globalToSurahAyah(g);
    assert.equal(surahAyahToGlobal(r.surah, r.ayah), g);
  }
});

console.log(`review23Round2TeachingGamesWorship: ${passed} checks passed`);
