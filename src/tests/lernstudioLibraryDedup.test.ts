import assert from 'node:assert/strict';
import {
  dedupeLibrarySets,
  getLibraryDedupKey,
  getSetContentFingerprint
} from '../shared/components/LernstudioView.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// X-P2-11: two sets with the same title used to collapse into one card in the
// library (dedup key was title + '::' + teacher), while the "my sets" counter
// counted both — "5 sets" with 4 cards. The fix dedups on title + teacher +
// level/grade/topic + a content fingerprint of the words, so only a true
// duplicate (same content, e.g. the same set synced twice over P2P) collapses.

console.log('--- Running Lernstudio Library Dedup Unit Tests (X-P2-11) ---');

const teacherOf = (s: Partial<LernstudioSet>): string => s.createdByTeacherName || '';

const makeSet = (partial: Record<string, unknown>): LernstudioSet =>
  ({
    level: 'A1',
    topic: 'general',
    difficulty: 'easy',
    items: [],
    createdAt: '2026-11-20T10:00:00.000Z',
    updatedAt: 0,
    ...partial
  }) as unknown as LernstudioSet;

const item = (id: string, german: string, arabic: string) => ({ id, german, arabic });

// Same title, same teacher, DIFFERENT words — the reported bug: both must show.
const setA = makeSet({
  id: 'custom_tiere_a',
  title: 'الحيوانات',
  createdByTeacherName: 'Herr Abdul-rahman',
  items: [item('it_katze', 'die Katze', 'القطة'), item('it_hund', 'der Hund', 'الكلب')]
});
const setB = makeSet({
  id: 'custom_tiere_b',
  title: 'الحيوانات',
  createdByTeacherName: 'Herr Abdul-rahman',
  items: [item('it_vogel', 'der Vogel', 'الطائر'), item('it_fisch', 'der Fisch', 'السمكة')]
});

// Same set synced twice over P2P: same id — must still collapse to one.
const setASecondCopySameId = makeSet({
  id: 'custom_tiere_a',
  title: 'الحيوانات',
  createdByTeacherName: 'Herr Abdul-rahman',
  items: [item('it_katze', 'die Katze', 'القطة'), item('it_hund', 'der Hund', 'الكلب')]
});

// True duplicate under a new id (e.g. re-imported / P2P copy): same title,
// same words, different ids — must still collapse to one (dedup is the only
// protection against duplicate P2P copies; saveLernstudioSet dedups by id only).
const setADuplicateNewId = makeSet({
  id: 'custom_tiere_a_copy',
  title: 'الحيوانات (Copy)',
  createdByTeacherName: 'Herr Abdul-rahman',
  items: [item('it_katze', 'die Katze', 'القطة'), item('it_hund', 'der Hund', 'الكلب')]
});

// Same title + same words but a DIFFERENT teacher — different set, must show.
const setOtherTeacher = makeSet({
  id: 'custom_tiere_other',
  title: 'الحيوانات',
  createdByTeacherName: 'Herr Emad',
  items: [item('it_katze', 'die Katze', 'القطة'), item('it_hund', 'der Hund', 'الكلب')]
});

// Two distinct EMPTY sets with the same title — no content to fingerprint,
// so the id fallback keeps both visible.
const emptyA = makeSet({ id: 'custom_empty_a', title: 'فارغ', createdByTeacherName: 'Herr Abdul-rahman', items: [] });
const emptyB = makeSet({ id: 'custom_empty_b', title: 'فارغ', createdByTeacherName: 'Herr Abdul-rahman', items: [] });

// --- fingerprint sanity ---
assert.notEqual(
  getSetContentFingerprint(setA),
  getSetContentFingerprint(setB),
  'different words must give different fingerprints'
);
assert.equal(
  getSetContentFingerprint(setA),
  getSetContentFingerprint(setADuplicateNewId),
  'same words must give the same fingerprint even with different item ids / "(Copy)" title'
);
assert.equal(getSetContentFingerprint(emptyA), '', 'empty set has no content fingerprint');
assert.notEqual(
  getLibraryDedupKey(setA, teacherOf(setA)),
  getLibraryDedupKey(setB, teacherOf(setB)),
  'same-title sets with different words must have different dedup keys'
);
assert.equal(
  getLibraryDedupKey(setA, teacherOf(setA)),
  getLibraryDedupKey(setADuplicateNewId, teacherOf(setADuplicateNewId)),
  'true duplicate (same content) must share a dedup key'
);

// --- the reported case: two same-title sets with different words both appear ---
const bothVisible = dedupeLibrarySets([setA, setB], teacherOf);
assert.deepEqual(
  bothVisible.map((s) => s.id),
  ['custom_tiere_a', 'custom_tiere_b'],
  'two sets with the same title and different words both appear'
);

// --- dedup protection is kept ---
assert.deepEqual(
  dedupeLibrarySets([setA, setASecondCopySameId], teacherOf).map((s) => s.id),
  ['custom_tiere_a'],
  'same set synced twice (same id) still collapses to one'
);
assert.deepEqual(
  dedupeLibrarySets([setA, setADuplicateNewId], teacherOf).map((s) => s.id),
  ['custom_tiere_a'],
  'true duplicate under a new id (same content) still collapses to one'
);
assert.deepEqual(
  dedupeLibrarySets([setA, setOtherTeacher], teacherOf).map((s) => s.id),
  ['custom_tiere_a', 'custom_tiere_other'],
  'same title + same words from a different teacher are different sets'
);
assert.deepEqual(
  dedupeLibrarySets([emptyA, emptyB], teacherOf).map((s) => s.id),
  ['custom_empty_a', 'custom_empty_b'],
  'two distinct empty sets with the same title both stay visible'
);

// --- full mixed library: 5 input entries, 3 distinct cards ---
const mixed = dedupeLibrarySets(
  [setA, setB, setASecondCopySameId, setADuplicateNewId, setOtherTeacher],
  teacherOf
);
assert.equal(mixed.length, 3, 'mixed library keeps exactly the distinct sets (A, B, other-teacher)');

console.log('All Lernstudio Library Dedup tests passed.');
