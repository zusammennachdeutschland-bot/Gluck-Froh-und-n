import assert from 'node:assert/strict';
import {
  resolveUrlFallbackSet,
  resolveFallbackAttemptLimits
} from '../shared/homeworkStorageSync.js';

// N9-S10: the URL-fallback loader still serves a soft-deleted set.
// N9-S11: the URL-fallback assignment fabricates maxAttempts: 3 +
// allowReplay: true when the server assignment has no snapshot.

console.log('--- Running Ninth-Pass S10/S11 Unit Tests (N9-S10, N9-S11) ---');

const liveSet = { id: 'set_live', title: 'Live', deleted: false };
const deletedSet = { id: 'set_gone', title: 'Trashed', deleted: true };
const deletedOnlyInDefaults = { id: 'set_def_gone', title: 'Trashed default', deleted: true };

// --- N9-S10: a soft-deleted set is never served from the fallback ---
assert.equal(
  resolveUrlFallbackSet('set_gone', [], [deletedSet]),
  null,
  'N9-S10: a deleted local set resolves to null (no longer available)'
);
assert.equal(
  resolveUrlFallbackSet('set_def_gone', [deletedOnlyInDefaults], []),
  null,
  'N9-S10: a deleted built-in set resolves to null'
);
assert.equal(
  resolveUrlFallbackSet('set_live', [], [liveSet]),
  liveSet,
  'a live local set still resolves'
);
assert.equal(
  resolveUrlFallbackSet('set_live', [liveSet], [deletedSet]),
  liveSet,
  'built-ins are searched before local sets'
);
assert.equal(
  resolveUrlFallbackSet('set_live', [{ ...liveSet, deleted: true }], [liveSet]),
  liveSet,
  'N9-S10: a deleted built-in copy is skipped and the live local copy is used instead'
);
assert.equal(
  resolveUrlFallbackSet('set_missing', [liveSet], [deletedSet]),
  null,
  'an unknown id resolves to null'
);
assert.equal(resolveUrlFallbackSet('', [liveSet], []), null, 'an empty id resolves to null');

// --- N9-S11: server limits are inherited, never fabricated ---
assert.deepEqual(
  resolveFallbackAttemptLimits({ maxAttempts: 1, allowReplay: true }),
  { maxAttempts: 1, allowReplay: false },
  'N9-S11: the teacher-set single attempt is inherited (replay forced off)'
);
assert.deepEqual(
  resolveFallbackAttemptLimits({ maxAttempts: 5, allowReplay: true }),
  { maxAttempts: 5, allowReplay: true },
  'N9-S11: a 5-attempt limit is inherited as-is'
);
assert.deepEqual(
  resolveFallbackAttemptLimits({ maxAttempts: 0, allowReplay: true }),
  { maxAttempts: 0, allowReplay: true },
  'N9-S11: maxAttempts 0 (the app unset/unlimited default) passes through'
);
assert.deepEqual(
  resolveFallbackAttemptLimits({ maxAttempts: 2, allowReplay: false }),
  { maxAttempts: 2, allowReplay: false },
  'N9-S11: allowReplay false is inherited'
);
assert.deepEqual(
  resolveFallbackAttemptLimits({}),
  { maxAttempts: 1, allowReplay: false },
  'N9-S11: unknown server limits fail CLOSED (1 attempt, no replay) instead of fabricating 3/true'
);
assert.deepEqual(
  resolveFallbackAttemptLimits({ maxAttempts: 'three' as any, allowReplay: 'yes' as any }),
  { maxAttempts: 1, allowReplay: false },
  'N9-S11: non-numeric / non-boolean server values fail closed too'
);
assert.deepEqual(
  resolveFallbackAttemptLimits({ maxAttempts: -2 }),
  { maxAttempts: 1, allowReplay: false },
  'N9-S11: a negative maxAttempts fails closed'
);

console.log('All Ninth-Pass S10/S11 tests passed.');
