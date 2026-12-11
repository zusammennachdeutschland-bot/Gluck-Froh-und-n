import assert from 'node:assert/strict';
import {
  buildSetGameStatsMap,
  recordLernstudioGameResult,
  loadLernstudioGameResults,
  LERNSTUDIO_GAME_RESULTS_STORAGE_KEY
} from '../shared/lernstudioGameResults.js';
import { storage } from '../services/storageService.js';
import type { LernstudioGameResult } from '../types/lernstudio.js';

// N9-S6: per-set "best score" mixes game modes and score scales.
// N9-S7: game-result recording is a read-modify-write race; two
// near-simultaneous completions can lose one result.

console.log('--- Running Ninth-Pass S6/S7 Unit Tests (N9-S6, N9-S7) ---');

const result = (
  partial: Partial<LernstudioGameResult>
): LernstudioGameResult =>
  ({
    id: `r_${Math.random().toString(36).slice(2, 8)}`,
    setId: 'set_tiere',
    gameMode: 'memory',
    score: 0,
    maxScore: 10,
    accuracy: 0,
    playedAt: Date.now(),
    ...partial
  }) as LernstudioGameResult;

// --- N9-S6: a WordNinja combo score must not dwarf a quiz best ---
const mixed = buildSetGameStatsMap([
  result({ gameMode: 'memory', score: 10, maxScore: 10, accuracy: 100, playedAt: 1000 }),
  result({ gameMode: 'word_ninja', score: 320, maxScore: 800, accuracy: 40, playedAt: 2000 })
]);
const stats = mixed.get('set_tiere')!;
assert.equal(stats.attempts, 2, 'both attempts counted');
assert.deepEqual(
  stats.bestByMode,
  { memory: 10, word_ninja: 320 },
  'N9-S6: each mode keeps its own best'
);
assert.equal(
  stats.bestScore,
  320,
  'headline best is the LAST-PLAYED mode (word_ninja) best, not the cross-mode max of a stale mode'
);
assert.equal(stats.lastMode, 'word_ninja', 'last mode tracked');

// --- the reverse order: quiz played last → headline is the quiz best ---
const mixedReversed = buildSetGameStatsMap([
  result({ gameMode: 'word_ninja', score: 320, maxScore: 800, accuracy: 40, playedAt: 1000 }),
  result({ gameMode: 'memory', score: 10, maxScore: 10, accuracy: 100, playedAt: 2000 })
]);
const statsReversed = mixedReversed.get('set_tiere')!;
assert.equal(
  statsReversed.bestScore,
  10,
  'N9-S6: with quiz played last, the headline is the quiz best (10) — the old code showed 320 forever'
);
assert.equal(statsReversed.bestByMode.word_ninja, 320, 'ninja best still kept per-mode');
assert.equal(statsReversed.bestByMode.memory, 10, 'quiz best still kept per-mode');

// --- per-mode bests accumulate within a mode ---
const sameMode = buildSetGameStatsMap([
  result({ gameMode: 'memory', score: 6, maxScore: 10, playedAt: 1000 }),
  result({ gameMode: 'memory', score: 9, maxScore: 10, playedAt: 2000 }),
  result({ gameMode: 'memory', score: 7, maxScore: 10, playedAt: 3000 })
]);
assert.equal(sameMode.get('set_tiere')!.bestScore, 9, 'best within one mode is still the max of that mode');
assert.equal(sameMode.get('set_tiere')!.attempts, 3, 'attempts counted');

// --- N9-S7: two near-simultaneous completions must both survive ---
await storage.removeItem(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY);
const [first, second] = await Promise.all([
  recordLernstudioGameResult({
    setId: 'set_tiere',
    gameMode: 'memory',
    score: 8,
    maxScore: 10,
    accuracy: 80,
    playedAt: 1000
  }),
  recordLernstudioGameResult({
    setId: 'set_tiere',
    gameMode: 'word_ninja',
    score: 120,
    maxScore: 800,
    accuracy: 50,
    playedAt: 1001
  })
]);
assert.equal(first.length, 1, 'first concurrent write sees 1 result');
assert.equal(second.length, 2, 'N9-S7: second concurrent write sees BOTH results (old race dropped the first)');
const stored = await loadLernstudioGameResults();
assert.equal(stored.length, 2, 'N9-S7: both completions are stored after concurrent recording');
assert.deepEqual(
  stored.map((r) => r.score).sort((a, b) => a - b),
  [8, 120],
  'N9-S7: no result lost'
);
await storage.removeItem(LERNSTUDIO_GAME_RESULTS_STORAGE_KEY);

console.log('All Ninth-Pass S6/S7 tests passed.');
