// Review23 ROUND15 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-14 deduped): grammar-option pipe/NFD dedupe,
// same-word German edit + substring stale fields, MC distractor
// top-up duplicates, sentence-builder material, extraction image
// size/mime, recent-sets/clamp/sort/dedup-key normalization,
// TicTacToe >100% gate, worship city/weather-stale/quiet/cache,
// worksheet page validation NaN.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round15Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  applySetItemGermanEdit,
  dedupeGrammarOptions,
  parseGrammarOptionsText
} from '../shared/components/LernstudioSetEditorModal';
import {
  hasSentenceBuilderMaterial,
  topUpMcDistractors
} from '../shared/components/LernstudioGameRunner';
import {
  computeExtractionImageSize,
  isAcceptedExtractionImageFile
} from '../shared/components/LernstudioAiModal';
import {
  clampLibraryPage,
  getLibraryDedupKey,
  loadRecentSetIds,
  recordRecentSetId,
  saveRecentSetIds,
  sortSetsNewestFirst
} from '../shared/components/LernstudioView';
import { decideTicTacToeMatchPassed } from '../shared/components/games/LernstudioTicTacToeGame';
import { getCityById } from '../services/worship/prayerTimes';
import { weatherIsStale } from '../services/worship/weather';
import { isQuietNow } from '../services/worship/worshipSettings';
import { unwrapQuranCacheEntry } from '../services/worship/quranService';
import { validateRenderedPages } from '../shared/lernstudioPdfUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('grammar options: pipe inside an option, NFD and spacing dupes', () => {
  // An option legitimately containing '|' must not split into two.
  assert.deepEqual(dedupeGrammarOptions(['a | b', 'c']), ['a | b', 'c']);
  // NFC vs NFD spelling of the same option is one option.
  assert.deepEqual(parseGrammarOptionsText('schön | scho\u0308n'), ['schön']);
  // Correct answer differing only by inner spacing is already present.
  assert.deepEqual(dedupeGrammarOptions(['im Park', 'am Park'], 'im  Park'), ['im Park', 'am Park']);
  assert.deepEqual(dedupeGrammarOptions(['scho\u0308n'], 'schön'), ['scho\u0308n']);
});

check('german edit: case/space-only fix keeps derived fields; substring is not the word', () => {
  const item: any = {
    id: 'i1', german: 'der Hund', arabic: 'كلب', english: 'dog',
    imageUrl: 'img://dog', category: 'Tiere', plural: 'die Hunde',
    exampleSentenceGerman: 'Der Hund schläft.', emoji: '🐶'
  };
  const fixed = applySetItemGermanEdit(item, { german: 'Der  Hund' });
  assert.equal(fixed.english, 'dog');
  assert.equal(fixed.imageUrl, 'img://dog');
  assert.equal(fixed.category, 'Tiere');
  // Haustier -> Haus: the old example/plural mention a DIFFERENT word
  // that merely contains the new one as a substring.
  const pet: any = {
    id: 'i2', german: 'das Haustier', arabic: 'حيوان أليف',
    plural: 'die Haustiere', exampleSentenceGerman: 'Das Haustier schläft.'
  };
  const house = applySetItemGermanEdit(pet, { german: 'das Haus' });
  assert.equal(house.plural, undefined);
  assert.equal(house.exampleSentenceGerman, undefined);
});

check('mc top-up: existing dupes/correct/empties do not fill the quota', () => {
  const pool = [
    { german: 'die Katze', arabic: 'قطة' },
    { german: 'das Pferd', arabic: 'حصان' },
    { german: 'der Vogel', arabic: 'طائر' }
  ];
  const out = topUpMcDistractors('der Hund', ['Hund', 'hund', ''], 'كلب', pool, 3);
  assert.equal(out.length, 3);
  assert.ok(!out.some((o) => o.trim().toLowerCase().replace(/^(der|die|das)\s+/, '') === 'hund'));
  // NFD fallback twin of an existing option is a duplicate.
  const out2 = topUpMcDistractors('der Hund', ['schön'], 'كلب', [
    { german: 'scho\u0308n', arabic: 'جميل' },
    { german: 'groß', arabic: 'كبير' }
  ], 2);
  assert.deepEqual(out2, ['schön', 'groß']);
});

check('sentence builder material: duplicates/punctuation are not a sentence', () => {
  assert.equal(hasSentenceBuilderMaterial({ sentence4Elements: ['Ich', 'Ich', 'Ich', ''] } as any), false);
  assert.equal(hasSentenceBuilderMaterial({ exampleSentenceGerman: 'Ja ja ja.' } as any), false);
  assert.equal(hasSentenceBuilderMaterial({ exampleSentenceGerman: '... --- !!!' } as any), false);
  assert.equal(hasSentenceBuilderMaterial({ exampleSentenceGerman: 'Ich gehe heute.' } as any), true);
  assert.equal(hasSentenceBuilderMaterial({ sentence4Elements: ['Ich', 'gehe', 'heute', ''] } as any), true);
});

check('extraction image: non-finite size, mime parameters, padded filename', () => {
  assert.deepEqual(computeExtractionImageSize(NaN, 800), { width: 1, height: 800 });
  assert.deepEqual(computeExtractionImageSize(Infinity, 800), { width: 1600, height: 1 });
  assert.deepEqual(computeExtractionImageSize(3200, 1600, NaN), { width: 1600, height: 800 });
  assert.equal(isAcceptedExtractionImageFile({ name: 'p.jpg', type: 'image/jpeg; charset=binary' }), true);
  assert.equal(isAcceptedExtractionImageFile({ name: 'photo.JPG ', type: '' }), true);
  assert.equal(isAcceptedExtractionImageFile({ name: '.jpg', type: '' }), false);
  assert.equal(isAcceptedExtractionImageFile({ name: 'p.heic', type: 'image/heic' }), false);
});

check('recent sets: dupes/whitespace cleaned and capped on every path', () => {
  assert.deepEqual(recordRecentSetId(['a', 'a', ' b ', ''], ''), ['a', 'b']);
  assert.deepEqual(recordRecentSetId(['a', 'b', 'c', 'd', 'e', 'f', 'g'], 'h'), ['h', 'a', 'b', 'c', 'd', 'e']);
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v)
  };
  try {
    saveRecentSetIds(['a', 'a', ' b ', '', 'c'] as any);
    assert.deepEqual(loadRecentSetIds(), ['a', 'b', 'c']);
    store.set('dl_lernstudio_recent_sets', JSON.stringify(['x', 'x', ' y ', 7, '']));
    assert.deepEqual(loadRecentSetIds(), ['x', 'y']);
  } finally {
    delete (globalThis as any).localStorage;
  }
});

check('library page/sort/dedup key: fractional, invalid dates, NFD title', () => {
  assert.equal(clampLibraryPage(2.5, 5), 2);
  assert.equal(clampLibraryPage(Infinity, Infinity), 1);
  assert.equal(clampLibraryPage(3, 2.5), 2);
  const sorted = sortSetsNewestFirst([
    { id: 'bad', createdAt: 'not-a-date' },
    { id: 'old', createdAt: '1960-01-01T00:00:00Z' },
    { id: 'new', createdAt: '2026-01-01T00:00:00Z' }
  ] as any);
  assert.deepEqual(sorted.map((s: any) => s.id), ['new', 'old', 'bad']);
  const a: any = { id: '1', title: 'Schön', items: [{ german: 'Hund', arabic: 'كلب' }] };
  const b: any = { id: '2', title: 'Scho\u0308n', items: [{ german: 'Hund', arabic: 'كلب' }] };
  assert.equal(getLibraryDedupKey(a, ' Herr X '), getLibraryDedupKey(b, 'herr x'));
});

check('tic-tac-toe: >100% accuracy and junk winner never pass', () => {
  assert.equal(decideTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'ai' as any, accuracy: 60 }), true);
  assert.equal(decideTicTacToeMatchPassed({ matchWinner: 'X', opponentMode: 'ai' as any, accuracy: 101 }), false);
  assert.equal(decideTicTacToeMatchPassed({ matchWinner: 'junk' as any, opponentMode: 'pvp', accuracy: 90 }), false);
  assert.equal(decideTicTacToeMatchPassed({ matchWinner: 'draw', opponentMode: 'pvp', accuracy: 90 }), true);
});

check('worship: city case/space, stale NaN, quiet invalid clock', () => {
  assert.equal(getCityById(' ALEXANDRIA ').id, 'alexandria');
  assert.equal(getCityById('manial_shiha').id, 'manial-shiha');
  assert.equal(weatherIsStale({ fetchedAt: NaN } as any, Date.now()), true);
  assert.equal(weatherIsStale({ fetchedAt: Date.now() } as any, NaN), true);
  const quiet: any = { quietUntil: Date.now() + 60_000 };
  assert.equal(isQuietNow(quiet, new Date(NaN)), true);
  assert.equal(isQuietNow({ quietUntil: Infinity } as any, new Date()), false);
  assert.equal(isQuietNow(null as any, new Date()), false);
});

check('quran cache unwrap: NaN clock and undefined payload are not fresh', () => {
  const now = Date.now();
  assert.equal(unwrapQuranCacheEntry({ cachedAt: now, payload: { a: 1 } }, NaN)?.fresh, false);
  assert.equal(unwrapQuranCacheEntry({ cachedAt: now, payload: undefined }, now), null);
  assert.equal(unwrapQuranCacheEntry([1, 2], now), null);
  assert.equal(unwrapQuranCacheEntry({ cachedAt: now, payload: { a: 1 } }, now)?.fresh, true);
});

check('worksheet validation: NaN dimensions/canvas are invalid, not clean', () => {
  const page: any = {
    scrollHeight: NaN, clientHeight: 100,
    querySelector: () => null,
    querySelectorAll: (sel: string) => (sel === '.ws-block' ? [{ clientHeight: 10, scrollHeight: 10, getAttribute: () => 'b1' }] : [])
  };
  const report = validateRenderedPages([page], [{ width: NaN, height: 100 } as any]);
  assert.equal(report.isValid, false);
  assert.ok(report.issues.length >= 2, report.issues.join('; '));
});

console.log(`\n${passed} checks passed`);
