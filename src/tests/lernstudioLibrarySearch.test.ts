import assert from 'node:assert/strict';
import {
  matchesLibrarySearchQuery,
  sortSetsNewestFirst
} from '../shared/components/LernstudioView.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// OLD-C3: the main Lernstudio library search only checked title/topic/grade/
// teacher/grammar titles — searching for a word a set contains found nothing,
// even though the homework set picker already searched inside words
// (filterLernstudioSetsByQuery). The fix reuses that pattern in the main
// library (matchesLibrarySearchQuery) and orders the library newest-first
// (sortSetsNewestFirst), same rule as the picker.

console.log('--- Running Lernstudio Library Search Unit Tests (OLD-C3) ---');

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

const animals = makeSet({
  id: 'custom_tiere',
  title: 'الحيوانات',
  topic: 'Tiere',
  grade: 'جريد 4',
  createdByTeacherName: 'Herr Abdul-rahman',
  items: [item('it_katze', 'die Katze', 'القطة'), item('it_hund', 'der Hund', 'الكلب')]
});

const school = makeSet({
  id: 'custom_schule',
  title: 'أدوات المدرسة',
  topic: 'Schule',
  grade: 'جريد 3',
  createdByTeacherName: 'Herr Abdul-rahman',
  items: [item('it_stift', 'der Stift', 'القلم'), item('it_buch', 'das Buch', 'الكتاب')]
});

const grammar = makeSet({
  id: 'custom_grammatik',
  title: 'قواعد',
  topic: 'Grammatik',
  items: [],
  grammarContent: { lessonTitleAr: 'أدوات التعريف', lessonTitleDe: 'Der bestimmte Artikel' }
});

const teacherOf = (s: Partial<LernstudioSet>): string => s.createdByTeacherName || '';

// --- Search inside the words (the reported gap) ---

assert.equal(
  matchesLibrarySearchQuery(animals, 'Katze', teacherOf(animals)),
  true,
  'German word inside the set matches'
);
assert.equal(
  matchesLibrarySearchQuery(animals, 'القطة', teacherOf(animals)),
  true,
  'Arabic word inside the set matches'
);
assert.equal(
  matchesLibrarySearchQuery(school, 'القلم', teacherOf(school)),
  true,
  'Arabic word finds the set whose title does not contain it'
);
assert.equal(
  matchesLibrarySearchQuery(school, 'katze', teacherOf(school)),
  false,
  "a word from ANOTHER set's items must not match this set"
);
assert.equal(
  matchesLibrarySearchQuery(animals, 'KATZE', teacherOf(animals)),
  true,
  'word search is case-insensitive'
);
assert.equal(
  matchesLibrarySearchQuery(animals, '  katze  ', teacherOf(animals)),
  true,
  'word search trims the query'
);
assert.equal(
  matchesLibrarySearchQuery(animals, 'Vogel', teacherOf(animals)),
  false,
  'a word in no field of the set does not match'
);

// --- The fields the old check already covered must keep working ---

assert.equal(matchesLibrarySearchQuery(animals, 'الحيوانات', ''), true, 'title still matches');
assert.equal(matchesLibrarySearchQuery(animals, 'tiere', ''), true, 'topic still matches');
assert.equal(matchesLibrarySearchQuery(animals, 'جريد 4', ''), true, 'grade still matches');
assert.equal(
  matchesLibrarySearchQuery(animals, 'abdul-rahman', teacherOf(animals)),
  true,
  'creator teacher name still matches'
);
assert.equal(
  matchesLibrarySearchQuery(grammar, 'أدوات التعريف', ''),
  true,
  'grammar lesson title (Arabic) still matches'
);
assert.equal(
  matchesLibrarySearchQuery(grammar, 'bestimmte artikel', ''),
  true,
  'grammar lesson title (German) still matches'
);

// --- Edges ---

assert.equal(matchesLibrarySearchQuery(animals, '', ''), true, 'empty query matches');
assert.equal(matchesLibrarySearchQuery(animals, '   ', ''), true, 'blank query matches');
assert.equal(matchesLibrarySearchQuery(null, 'Katze', ''), false, 'null set never matches a query');
assert.equal(
  matchesLibrarySearchQuery(animals, 'Katze', ''),
  true,
  'word match does not depend on the teacher name being passed'
);

// --- Newest-first ordering (same rule as the homework picker) ---

const oldSet = makeSet({ id: 's_old', title: 'قديم', createdAt: '2026-11-01T10:00:00.000Z' });
const midSet = makeSet({ id: 's_mid', title: 'وسط', createdAt: '2026-11-20T10:00:00.000Z' });
const newSet = makeSet({ id: 's_new', title: 'جديد', createdAt: '2026-11-30T10:00:00.000Z' });
const undatedA = makeSet({ id: 's_undated_a', title: 'بلا تاريخ أ' });
const undatedB = makeSet({ id: 's_undated_b', title: 'بلا تاريخ ب' });
delete (undatedA as unknown as Record<string, unknown>).createdAt;
delete (undatedB as unknown as Record<string, unknown>).createdAt;
const invalidDate = makeSet({ id: 's_invalid', title: 'تاريخ فاسد', createdAt: 'not-a-date' });

const input = [oldSet, undatedA, newSet, midSet, undatedB, invalidDate];
const sorted = sortSetsNewestFirst(input);

assert.deepEqual(
  sorted.map((s) => s.id),
  ['s_new', 's_mid', 's_old', 's_undated_a', 's_undated_b', 's_invalid'],
  'newest first; undated/invalid-date sets sink to the bottom in input order'
);
assert.deepEqual(
  input.map((s) => s.id),
  ['s_old', 's_undated_a', 's_new', 's_mid', 's_undated_b', 's_invalid'],
  'sorting does not mutate the input array'
);
assert.deepEqual(sortSetsNewestFirst([]), [], 'empty input sorts to empty');
assert.deepEqual(
  sortSetsNewestFirst([undatedB, undatedA]).map((s) => s.id),
  ['s_undated_b', 's_undated_a'],
  'all-undated input keeps its relative order (stable sort)'
);

console.log('All Lernstudio Library Search tests passed.');
