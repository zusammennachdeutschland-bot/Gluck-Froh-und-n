import assert from 'node:assert/strict';
import {
  RECENT_SETS_STORAGE_KEY,
  MAX_RECENT_SETS,
  recordRecentSetId,
  loadRecentSetIds,
  saveRecentSetIds,
  resolveRecentSets
} from '../shared/components/LernstudioView.js';

// Idea 7: "Recently used sets" row at the top of Lernstudio — tracked
// locally in localStorage only (no sync, no Firestore). D4 is the
// aria-label on the library search field (markup-only, covered by tsc).

// Polyfill localStorage in node test environment (same shape as the
// morningButton test).
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}

console.log('--- Running Lernstudio Recent Sets Unit Tests (Idea 7) ---');

const storageKey = RECENT_SETS_STORAGE_KEY;

// Newest first: the most recently opened set heads the row.
assert.deepEqual(recordRecentSetId([], 'set_a'), ['set_a']);
assert.deepEqual(recordRecentSetId(['set_a'], 'set_b'), ['set_b', 'set_a']);

// Re-opening a set moves it to the front instead of duplicating it.
assert.deepEqual(
  recordRecentSetId(['set_b', 'set_a'], 'set_a'),
  ['set_a', 'set_b']
);

// Empty/blank ids are ignored.
assert.deepEqual(recordRecentSetId(['set_a'], ''), ['set_a']);
assert.deepEqual(recordRecentSetId(['set_a'], '   '), ['set_a']);

// The row stays compact: capped at MAX_RECENT_SETS.
const many = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'];
assert.equal(recordRecentSetId(many, 's9').length, MAX_RECENT_SETS);
assert.equal(recordRecentSetId(many, 's9')[0], 's9');
// Newest-first: the 6 most recent stay (s9 + s1..s5); the oldest drop out.
assert.ok(recordRecentSetId(many, 's9').includes('s1'));
assert.ok(!recordRecentSetId(many, 's9').includes('s8'));
assert.ok(!recordRecentSetId(many, 's9').includes('s7'));
assert.ok(!recordRecentSetId(many, 's9').includes('s6'));

// Round-trip through localStorage under the dl_ key.
saveRecentSetIds(['set_b', 'set_a']);
assert.deepEqual(loadRecentSetIds(), ['set_b', 'set_a']);
assert.equal(
  (globalThis as any).localStorage.getItem(storageKey),
  JSON.stringify(['set_b', 'set_a'])
);

// Corrupt / wrong-shaped stored values degrade to an empty row, never throw.
(globalThis as any).localStorage.setItem(storageKey, 'not-json{');
assert.deepEqual(loadRecentSetIds(), []);
(globalThis as any).localStorage.setItem(storageKey, JSON.stringify({ a: 1 }));
assert.deepEqual(loadRecentSetIds(), []);
(globalThis as any).localStorage.setItem(
  storageKey,
  JSON.stringify(['set_a', 42, null, '', 'set_b'])
);
assert.deepEqual(loadRecentSetIds(), ['set_a', 'set_b']);

// Resolution keeps stored order, drops ids no longer in the library
// (deleted / archived sets silently leave the row).
const lib = [{ id: 'set_a' }, { id: 'set_c' }, { id: 'set_b' }];
assert.deepEqual(
  resolveRecentSets(['set_b', 'gone', 'set_a'], lib).map((s) => s.id),
  ['set_b', 'set_a']
);
assert.deepEqual(resolveRecentSets(['gone'], lib), []);
assert.deepEqual(resolveRecentSets([], lib), []);

console.log('All Lernstudio Recent Sets tests passed.');
