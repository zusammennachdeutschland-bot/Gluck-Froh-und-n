import assert from 'node:assert/strict';
import {
  buildQueueProgressKey,
  hashQueueStudentIds,
  getSavedQueueProgress,
  saveQueueProgress
} from '../utils/whatsappQueueUtils.js';

console.log('--- Running Queue Progress Key Unit Tests (X-P2-19) ---');

// Polyfill localStorage in node test environment
if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, val: string) => { store[key] = val; },
    removeItem: (key: string) => { delete store[key]; }
  };
}

// Test 1: "queue key is stable when student count changes"
// The key is a function of the students' IDENTITIES, not of the raw count
// (the old key was `students_all_${queueStudents.length}`). So:
//  (a) the same selection re-derived in any order yields the same key —
//      reordering / re-resolving the queue cannot wipe its progress; and
//  (b) two different selections that happen to have the SAME count get
//      different keys — the old count key aliased them onto one shared
//      key, leaking one selection's progress into the other.
const keyABC = buildQueueProgressKey({ dateStr: 'all', studentIds: ['st_a', 'st_b', 'st_c'] });
const keyCBA = buildQueueProgressKey({ dateStr: 'all', studentIds: ['st_c', 'st_a', 'st_b'] });
assert.equal(keyCBA, keyABC, 'Same student selection in a different order must give the same key');

const keyAB = buildQueueProgressKey({ dateStr: 'all', studentIds: ['st_a', 'st_b'] });
const keyXY = buildQueueProgressKey({ dateStr: 'all', studentIds: ['st_x', 'st_y'] });
assert.notEqual(keyAB, keyXY, 'Different selections with the same count (2) must get different keys');
assert.notEqual(keyAB, 'students_all_2', 'Key must not be the old count-based key');

// Test 2: progress survives re-derivation — save under the key derived from
// the selection, re-derive it (as the modal does on reopen) and read it back.
saveQueueProgress(keyABC, {
  sentStudentIds: ['st_a'],
  skippedStudentIds: [],
  timestamps: { st_a: '10:00 ص' }
});
const reloaded = getSavedQueueProgress(keyCBA);
assert.deepEqual(reloaded.sentStudentIds, ['st_a'], 'Progress saved under a key must be found under the same key re-derived later');
assert.equal(reloaded.timestamps['st_a'], '10:00 ص', 'Saved timestamp must survive re-derivation');
// ...and the other same-count selection has none of it.
assert.deepEqual(getSavedQueueProgress(keyXY).sentStudentIds, [], 'The colliding same-count selection must not see this progress');

// Test 3: date mode — the same date with a different selection gets a
// different key (the old bare `date_X` key was shared by every lesson of
// the day), while the same selection on that date is stable.
const dateKeyA = buildQueueProgressKey({ dateStr: '2026-12-01', studentIds: ['st_a'] });
const dateKeyA2 = buildQueueProgressKey({ dateStr: '2026-12-01', studentIds: ['st_a'] });
const dateKeyB = buildQueueProgressKey({ dateStr: '2026-12-01', studentIds: ['st_b'] });
assert.equal(dateKeyA2, dateKeyA, 'Same date + same selection must give the same key');
assert.notEqual(dateKeyA, dateKeyB, 'Same date + different selection must get a different key');
assert.ok(dateKeyA.startsWith('date_2026-12-01_'), 'Date-mode key keeps the date prefix');
assert.notEqual(dateKeyA, 'date_2026-12-01', 'Date-mode key must not be the old bare date key');

// Test 4: a session filter still scopes the key, on top of the hash.
const sessKey = buildQueueProgressKey({ dateStr: '2026-12-01', sessionId: 'les_1', studentIds: ['st_a'] });
assert.notEqual(sessKey, dateKeyA, 'Session-filtered queue must not share the unfiltered queue key');
assert.ok(sessKey.endsWith('_sess_les_1'), 'Session suffix must be kept');

// Test 5: 'all' mode keeps its stable lesson/group key when the queue is
// scoped to one — only the unscoped fallback changed.
assert.equal(
  buildQueueProgressKey({ dateStr: 'all', lessonId: 'les_1', studentIds: ['st_a'] }),
  'les_1',
  'Lesson-scoped all-mode key is unchanged'
);
assert.equal(
  buildQueueProgressKey({ dateStr: 'all', groupId: 'grp_1', studentIds: ['st_a'] }),
  'grp_1',
  'Group-scoped all-mode key is unchanged'
);

// Test 6: morning mode keys are unchanged (separate store by design).
assert.equal(
  buildQueueProgressKey({ morningMode: true, dateStr: '2026-12-01', studentIds: ['st_a'] }),
  'morning_date_2026-12-01',
  'Morning date key is unchanged'
);
assert.equal(
  buildQueueProgressKey({ morningMode: true, dateStr: 'all', studentIds: ['st_a'] }),
  'morning_all',
  'Morning all key is unchanged'
);

// Test 7: the hash itself is order-independent, duplicate-proof and
// separator-aware.
assert.equal(hashQueueStudentIds(['st_b', 'st_a']), hashQueueStudentIds(['st_a', 'st_b']), 'Hash must be order-independent');
assert.equal(hashQueueStudentIds(['st_a', 'st_a', 'st_b']), hashQueueStudentIds(['st_a', 'st_b']), 'Hash must ignore duplicate ids');
assert.notEqual(hashQueueStudentIds(['ab', 'c']), hashQueueStudentIds(['a', 'bc']), 'Hash must distinguish different id splits');

console.log('✅ All Queue Progress Key Unit Tests Passed Successfully!');
