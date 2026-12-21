// Review23 ROUND4 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round4TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { parseWeather } from '../services/worship/weather';
import {
  buildDynamicQuestionPool,
  buildSentenceGameQuestions,
  extractGermanArticle,
  resolveItemArticle
} from '../shared/lernstudioQuestionAdapter';
import { getSetVocabularyItems } from '../shared/lernstudioVocabularyAdapter';
import { buildDictationDeck } from '../shared/germanDictation';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// 1. Weather null/'' fields are not a plausible 0°C clear reading;
//    a cached todayMax:null must not rehydrate as 0°.
check('weather rejects null-coerced fields', () => {
  const nulls = parseWeather(
    {
      current: {
        temperature_2m: null, apparent_temperature: null,
        relative_humidity_2m: null, wind_speed_10m: null,
        weather_code: null, is_day: 1
      },
      daily: { temperature_2m_max: [null], temperature_2m_min: [null] }
    },
    'cairo'
  );
  assert.equal(nulls, null);
  const ok = parseWeather(
    {
      current: {
        temperature_2m: 20, apparent_temperature: 19,
        relative_humidity_2m: 40, wind_speed_10m: 10,
        weather_code: 0, is_day: 1
      },
      daily: { temperature_2m_max: [null], temperature_2m_min: [null] }
    },
    'cairo',
    NaN
  );
  assert.equal(ok?.todayMax, null);
  assert.equal(ok?.todayMin, null);
  assert.ok(Number.isFinite(ok?.fetchedAt) && (ok?.fetchedAt || 0) > 0);
});

// 2. Article field case/junk normalized centrally; printed article
//    derived when the field is missing; verbs gain none.
check('article normalization across pool + adapted items', () => {
  assert.equal(resolveItemArticle({ german: 'Hund', article: 'DER' } as any), 'der');
  assert.equal(resolveItemArticle({ german: 'Hund', article: 'xyz' } as any), null);
  assert.equal(resolveItemArticle({ german: 'die Katze', article: 'der' } as any), 'die');
  const adapted = getSetVocabularyItems({
    id: 's',
    items: [
      { id: '1', german: 'der Hund', arabic: 'كلب', article: 'Der' },
      { id: '2', german: 'die Katze', arabic: 'قطة' },
      { id: '3', german: 'spielen', arabic: 'يلعب', wordType: 'verb', article: 'der' }
    ]
  } as any);
  assert.deepEqual(adapted.map((i) => i.article), ['der', 'die', undefined]);
  const pool = buildDynamicQuestionPool(
    {
      id: 's',
      items: [
        { id: '1', german: 'Hund', arabic: 'كلب', article: 'DER' },
        { id: '2', german: 'Katze', arabic: 'قطة', article: 'die' }
      ]
    } as any,
    'ar',
    { questionModeFilter: 'article', rng: () => 0.5 }
  );
  assert.ok(pool.every((q) => q.options?.includes(q.correctAnswer)));
});

// 3. Duplicate-id conflicting-article twins are ambiguous and skipped;
//    a junk item without German does not crash the pool.
check('duplicate-id article twins skipped, junk item safe', () => {
  const pool = buildDynamicQuestionPool(
    {
      id: 's',
      items: [
        { id: 'same', german: 'See', article: 'Der' },
        { id: 'same', german: 'See', article: 'die' },
        { id: '3', arabic: 'بدون ألماني' },
        { id: '4', german: 'Hund', arabic: 'كلب', article: 'der' }
      ]
    } as any,
    'ar',
    { questionModeFilter: 'article', rng: () => 0.5 }
  );
  assert.deepEqual(pool.map((q) => q.correctAnswer), ['der']);
  assert.equal(extractGermanArticle(undefined as any), null);
});

// 4. Non-grammar custom exercises dedupe duplicate ids.
check('custom exercise duplicate ids dealt once', () => {
  const pool = buildDynamicQuestionPool(
    {
      id: 's',
      items: [{ id: '1', german: 'der Hund', arabic: 'كلب' }],
      customExercises: [
        { id: 'dup', type: 'emoji_vocab', question: 'q1', correctAnswer: 'a', options: ['a', 'b'] },
        { id: 'dup', type: 'emoji_vocab', question: 'q2', correctAnswer: 'c', options: ['c', 'd'] }
      ]
    } as any,
    'ar',
    { rng: () => 0.5 }
  );
  assert.equal(pool.filter((q) => q.id === 'dup').length, 1);
});

// 5. Sentence game survives missing question / non-string pieces.
check('sentence game junk-safe', () => {
  const qs = buildSentenceGameQuestions(
    {
      id: 's',
      items: [{ id: '1', german: 'x', sentence4Elements: [1, 2, 3, 4] }],
      customExercises: [
        { id: 'c', type: 'sentence_builder', correctAnswer: 'Ich gehe heute' }
      ]
    } as any,
    'ar',
    () => 0.5
  );
  assert.equal(qs.length, 1);
  assert.equal(qs[0].germanFull, 'Ich gehe heute');
});

// 6. Dictation deck: unique ids, NaN cap bounded.
check('dictation deck ids unique + cap sane', () => {
  const deck = buildDictationDeck([
    { id: 'same', german: 'der Hund', arabic: 'كلب' },
    { id: 'same', german: 'die Katze', arabic: 'قطة' }
  ]);
  assert.equal(new Set(deck.map((d) => d.id)).size, deck.length);
  const capped = buildDictationDeck(
    Array.from({ length: 100 }, (_, i) => ({ german: `Wort${i}` })),
    { maxItems: NaN }
  );
  assert.equal(capped.length, 60);
});

// 7. Game results: empty id/setId rejected, future playedAt clamped.
check('game result sanitize empty id + future clamp', () => {
  assert.equal(
    sanitizeLernstudioGameResult(
      { id: '', setId: 's', score: 5, accuracy: 80, passed: true, playedAt: 1 } as any
    ),
    null
  );
  assert.equal(
    sanitizeLernstudioGameResult(
      { id: 'r', setId: ' ', score: 5, accuracy: 80, passed: true, playedAt: 1 } as any
    ),
    null
  );
  const future = sanitizeLernstudioGameResult(
    { id: 'r', setId: 's', score: 5, accuracy: 80, passed: true, playedAt: 99999999999999 } as any
  );
  assert.ok((future?.playedAt || Infinity) <= Date.now());
});

console.log(`review23Round4TeachingGamesWorship: ${passed} checks passed`);
