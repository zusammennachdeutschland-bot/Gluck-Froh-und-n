// Review23 ROUND5 teaching/games+worship — 2026-12-21. Unwired on
// purpose: run directly with
// `tsx src/tests/review23Round5TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { seededShuffle } from '../shared/lernstudioWorksheetBuilder';
import {
  buildSeededSessionDeck,
  getDistractorChoices,
  getSetVocabularyItems
} from '../shared/lernstudioVocabularyAdapter';
import {
  computeHomeworkContentFingerprint,
  matchesHomeworkContentFingerprint,
  loadActiveHomeworkSession
} from '../shared/homeworkGamification';
import {
  saveQuranReadingState,
  loadQuranReadingState,
  setLastRead,
  emptyQuranReadingState
} from '../services/worship/quranService';
import {
  computeStreakArcadeMaxScore,
  computeWordNinjaMaxScore,
  computeSpaceDefenseMaxScore
} from '../shared/components/games/useTemplateGameQuestions';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

// 1. Central shuffle: NaN/out-of-range rng used to write undefined
//    holes and strand items on NaN/negative keys (every game deals
//    through seededShuffle).
check('seededShuffle survives junk rng', () => {
  for (const rng of [() => NaN, () => 1, () => -1, () => Infinity]) {
    const out = seededShuffle([1, 2, 3, 4], rng);
    assert.deepEqual([...out].sort(), [1, 2, 3, 4]);
    assert.equal(Object.keys(out).length, 4);
  }
});

// 2. Deck count: Infinity/huge looped forever on game open.
check('seeded deck count bounded', () => {
  assert.deepEqual(buildSeededSessionDeck([1, 2], Infinity, 's'), []);
  assert.equal(buildSeededSessionDeck([1, 2], 1e9, 's').length, 1000);
  assert.equal(buildSeededSessionDeck([1, 2], 2.5, 's').length, 2);
  const set = {
    id: 's',
    items: [
      { id: '1', german: 'der Hund', arabic: 'كلب' },
      { id: '2', german: 'die Katze', arabic: 'قطة' }
    ]
  } as any;
  assert.equal(getSetVocabularyItems(set, 'ar', Infinity, 'seed').length, 0);
});

// 3. Distractor count: 0 dealt one, NaN dealt the whole pool.
check('distractor count sane', () => {
  const t: any = { id: 'a', german: 'der Hund', translation: 'كلب', emoji: '', originalItem: {} };
  const pool: any[] = [
    t,
    { id: 'b', german: 'die Katze', translation: 'قطة', emoji: '', originalItem: {} },
    { id: 'c', german: 'das Haus', translation: 'بيت', emoji: '', originalItem: {} },
    { id: 'd', german: 'der Baum', translation: 'شجرة', emoji: '', originalItem: {} },
    { id: 'e', german: 'die Blume', translation: 'وردة', emoji: '', originalItem: {} }
  ];
  assert.equal(getDistractorChoices(t, pool, 0, () => 0.5).length, 1);
  assert.equal(getDistractorChoices(t, pool, -2, () => 0.5).length, 1);
  assert.equal(getDistractorChoices(t, pool, NaN, () => 0.5).length, 4);
  assert.deepEqual(getDistractorChoices(null as any, pool, 3), []);
});

// 4. Fingerprint: delimiter collisions + null question; both legacy
//    materials still accepted once.
check('fingerprint unambiguous + legacy accepted', () => {
  const a = [{ id: 'a', correctAnswer: 'x', options: ['a|b', 'c'] }];
  const b = [{ id: 'a', correctAnswer: 'x', options: ['a', 'b|c'] }];
  assert.notEqual(
    computeHomeworkContentFingerprint(a as any),
    computeHomeworkContentFingerprint(b as any)
  );
  assert.ok(computeHomeworkContentFingerprint([null] as any));
  // Legacy full-field material for a simple question, computed by hand
  // from the pre-R5 formula (26 fields, all empty).
  const q = [{ id: 'a', correctAnswer: 'x', options: ['x', 'y'] }];
  const legacyFullMaterial = `a=x[x|y](${Array(26).fill('').join(',')})`;
  let h = 5381;
  for (let i = 0; i < legacyFullMaterial.length; i++) {
    h = ((h << 5) + h + legacyFullMaterial.charCodeAt(i)) >>> 0;
  }
  const legacyFull = `fp_${legacyFullMaterial.length}_${h.toString(36)}`;
  assert.equal(matchesHomeworkContentFingerprint(legacyFull, q as any), true);
  assert.equal(
    matchesHomeworkContentFingerprint(computeHomeworkContentFingerprint(q as any), q as any),
    true
  );
  assert.equal(matchesHomeworkContentFingerprint(legacyFull, b as any), false);
});

// 5. Active session: future/junk updatedAtMs never expired.
check('active session future timestamp expires', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }
  };
  const key = 'gluck_hw_active_session_v1_hw1';
  const base = { version: 1, assignmentId: 'hw1' };
  store.set(key, JSON.stringify({ ...base, updatedAtMs: Date.now() + 7 * 24 * 3600e3 }));
  assert.equal(loadActiveHomeworkSession('hw1'), null);
  store.set(key, JSON.stringify({ ...base, updatedAtMs: 'junk' }));
  assert.equal(loadActiveHomeworkSession('hw1'), null);
  store.set(key, JSON.stringify({ ...base, updatedAtMs: Date.now() - 1000 }));
  assert.ok(loadActiveHomeworkSession('hw1'));
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;
});

// 6. Quran: impossible daily date must not roll over and persist an
//    invented day; setLastRead normalizes corrupt state and survives
//    an invalid clock.
check('quran save/jump junk-safe', () => {
  const store = new Map<string, string>();
  const st = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); }
  };
  saveQuranReadingState(
    { version: 1, lastReadGlobal: 10, khatmas: 0, daily: { date: '2026-02-31', count: 5 }, updatedAt: null } as any,
    st
  );
  const saved = JSON.parse([...store.values()][0]);
  assert.notEqual(saved.daily.date, '2026-03-03');
  assert.equal(loadQuranReadingState(st).lastReadGlobal, 10);

  const now = new Date('2026-12-21T10:00:00Z');
  const jumped = setLastRead(
    { version: 1, lastReadGlobal: 0, khatmas: -3, daily: { date: '2020-01-01', count: -9 }, updatedAt: null } as any,
    5,
    now
  );
  assert.equal(jumped.khatmas, 0);
  assert.ok(jumped.daily.count >= 0);
  const noThrow = setLastRead(emptyQuranReadingState(now), 5, new Date(NaN));
  assert.equal(noThrow.lastReadGlobal, 5);
});

// 7. Max-score helpers: Infinity never hangs or declares Infinity;
//    WordNinja closed form matches the old loop.
check('max score helpers finite + exact', () => {
  assert.equal(computeWordNinjaMaxScore(Infinity), 0);
  assert.equal(computeStreakArcadeMaxScore(Infinity), 0);
  assert.equal(computeSpaceDefenseMaxScore(NaN), 0);
  for (let n = 0; n <= 12; n++) {
    let loop = 0;
    for (let k = 1; k <= n; k++) loop += 20 * Math.min(4, k);
    assert.equal(computeWordNinjaMaxScore(n), loop);
  }
});

console.log(`\n${passed} checks passed`);
