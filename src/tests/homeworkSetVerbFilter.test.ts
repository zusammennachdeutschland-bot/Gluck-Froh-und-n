import assert from 'node:assert/strict';
import {
  buildSelectableHomeworkSets,
  filterAndSortHomeworkSets,
  resolveHomeworkSetKind
} from '../shared/lernstudioTranslations.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// F-P1-8: the homework set-picker 'أفعال' (verb_group) filter chip used to
// match nothing — pure verb-group sets lived in neither the vocab list (which
// excludes them) nor the grammar list (which needs grammar content), so the
// selectable source never contained them. The fix builds the selectable
// source with buildSelectableHomeworkSets, which includes verb-group sets
// for the vocab/mixed picker.

console.log('--- Running Homework Set Verb Filter Unit Tests ---');

const ids = (sets: readonly LernstudioSet[]): string[] => sets.map((s) => s.id);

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

// Pure verb-group set (stored kind), older
const verbSetOld = makeSet({
  id: 'vgrp_starke_verben',
  title: 'أفعال قوية',
  setKind: 'verb_group',
  verbIds: ['spielen', 'machen'],
  items: [
    { id: 'it_spielen', german: 'spielen', arabic: 'يلعب' },
    { id: 'it_machen', german: 'machen', arabic: 'يفعل' }
  ],
  createdAt: '2026-11-20T10:00:00.000Z'
});

// Pure verb-group set (stored kind), newer
const verbSetNew = makeSet({
  id: 'vgrp_modalverben',
  title: 'الأفعال الناقصة',
  setKind: 'verb_group',
  verbIds: ['koennen'],
  items: [{ id: 'it_koennen', german: 'können', arabic: 'يستطيع' }],
  createdAt: '2026-11-28T10:00:00.000Z'
});

// Legacy verb-group set: no stored setKind, recognised by the vgrp_ id prefix
const verbSetLegacy = makeSet({
  id: 'vgrp_alte_verben',
  title: 'أفعال قديمة',
  verbIds: ['gehen'],
  items: [{ id: 'it_gehen', german: 'gehen', arabic: 'يذهب' }],
  createdAt: '2026-11-10T10:00:00.000Z'
});

const vocabSet = makeSet({
  id: 'set_woerter_lektion1',
  title: 'كلمات الدرس الأول',
  setKind: 'vocab',
  items: [{ id: 'it_haus', german: 'Haus', arabic: 'بيت' }],
  createdAt: '2026-11-25T10:00:00.000Z'
});

// Older vocab set with no stored setKind
const vocabSetLegacy = makeSet({
  id: 'set_alte_woerter',
  title: 'كلمات قديمة',
  items: [{ id: 'it_buch', german: 'Buch', arabic: 'كتاب' }],
  createdAt: '2026-11-05T10:00:00.000Z'
});

// Grammar lesson WITH anchor items: selectable from the vocab source too
const grammarWithItems = makeSet({
  id: 'set_grammatik_perfekt',
  title: 'درس قاعدة Perfekt',
  setKind: 'grammar',
  items: [{ id: 'it_hat', german: 'hat', arabic: 'لديه' }],
  createdAt: '2026-11-22T10:00:00.000Z'
});

// Pure grammar lesson (no items): only selectable from the grammar source
const pureGrammarSet = makeSet({
  id: 'set_grammatik_akkusativ',
  title: 'قاعدة Akkusativ',
  setKind: 'grammar',
  items: [],
  createdAt: '2026-11-18T10:00:00.000Z'
});

// Mixed set: vocab items + grammar content
const mixedSet = makeSet({
  id: 'set_gemischt',
  title: 'مختلط: كلمات + قاعدة',
  setKind: 'mixed',
  grammarContent: { rules: ['Perfekt mit haben/sein'] },
  items: [{ id: 'it_schule', german: 'Schule', arabic: 'مدرسة' }],
  createdAt: '2026-11-26T10:00:00.000Z'
});

const allSets = [
  verbSetOld,
  verbSetNew,
  verbSetLegacy,
  vocabSet,
  vocabSetLegacy,
  grammarWithItems,
  pureGrammarSet,
  mixedSet
];

// The modal's picker pipeline for one source: selectable source, then the
// search + kind filter with newest-first ordering.
const pick = (
  sets: readonly LernstudioSet[],
  contentSource: 'vocab' | 'grammar' | 'mixed' | 'verb',
  query: string,
  kind: 'all' | 'vocab' | 'verb_group' | 'grammar' | 'mixed'
): LernstudioSet[] =>
  filterAndSortHomeworkSets(buildSelectableHomeworkSets(sets, contentSource), query, kind);

// Test 1: the selectable vocab source contains pure verb-group sets (the fix)
const vocabSource = buildSelectableHomeworkSets(allSets, 'vocab');
assert.ok(ids(vocabSource).includes('vgrp_starke_verben'), 'Vocab source must contain the stored verb-group set');
assert.ok(ids(vocabSource).includes('vgrp_modalverben'), 'Vocab source must contain the newer verb-group set');
assert.ok(ids(vocabSource).includes('vgrp_alte_verben'), 'Vocab source must contain the legacy vgrp_ verb set');
assert.ok(!ids(vocabSource).includes('set_grammatik_akkusativ'), 'Vocab source must still exclude pure grammar lessons');

// Test 2: the 'أفعال' (verb_group) filter lists the verb sets — previously []
const verbFiltered = pick(allSets, 'vocab', '', 'verb_group');
assert.deepEqual(
  ids(verbFiltered),
  ['vgrp_modalverben', 'vgrp_starke_verben', 'vgrp_alte_verben'],
  'Verb filter must list every pure verb-group set, newest first'
);

// Test 3: the vocab filter still excludes pure verb sets
const vocabFiltered = pick(allSets, 'vocab', '', 'vocab');
assert.deepEqual(
  ids(vocabFiltered),
  ['set_woerter_lektion1', 'set_alte_woerter'],
  'Vocab filter must list only vocab sets, never verb-group sets'
);

// Test 4: grammar / mixed filters unchanged on the vocab source
const grammarFiltered = pick(allSets, 'vocab', '', 'grammar');
assert.deepEqual(
  ids(grammarFiltered),
  ['set_grammatik_perfekt'],
  'Grammar filter must still list only grammar lessons with items'
);
const mixedFiltered = pick(allSets, 'vocab', '', 'mixed');
assert.deepEqual(
  ids(mixedFiltered),
  ['set_gemischt'],
  'Mixed filter must still list only mixed sets'
);

// Test 5: 'all' now includes the verb sets too, newest first overall,
// and still excludes the pure grammar lesson
const allFiltered = pick(allSets, 'vocab', '', 'all');
assert.deepEqual(
  ids(allFiltered),
  [
    'vgrp_modalverben',
    'set_gemischt',
    'set_woerter_lektion1',
    'set_grammatik_perfekt',
    'vgrp_starke_verben',
    'vgrp_alte_verben',
    'set_alte_woerter'
  ],
  'All filter must list vocab + verb + grammar-with-items + mixed sets, newest first'
);

// Test 6: the grammar source is unchanged — verb sets do not belong there,
// grammar + mixed sets do
const grammarSource = buildSelectableHomeworkSets(allSets, 'grammar');
assert.deepEqual(
  ids(grammarSource).sort(),
  ['set_gemischt', 'set_grammatik_akkusativ', 'set_grammatik_perfekt'].sort(),
  'Grammar source must hold only grammar/mixed sets, never vocab or verb sets'
);
assert.deepEqual(
  ids(pick(allSets, 'grammar', '', 'verb_group')),
  [],
  'Verb filter on the grammar source correctly stays empty (grammar lessons only)'
);
assert.deepEqual(
  ids(pick(allSets, 'grammar', '', 'grammar')),
  ['set_grammatik_perfekt', 'set_grammatik_akkusativ'],
  'Grammar filter on the grammar source lists grammar lessons, newest first'
);

// Test 7: search-inside-words still works on the verb-filtered list
const searchVerbWord = pick(allSets, 'vocab', 'spielen', 'verb_group');
assert.deepEqual(
  ids(searchVerbWord),
  ['vgrp_starke_verben'],
  'Searching a verb word inside the verb filter must find its verb set'
);
const searchVerbWordNew = pick(allSets, 'vocab', 'können', 'verb_group');
assert.deepEqual(
  ids(searchVerbWordNew),
  ['vgrp_modalverben'],
  'Searching another verb word must find the newer verb set'
);
const searchVocabWordInVerbFilter = pick(allSets, 'vocab', 'Haus', 'verb_group');
assert.deepEqual(
  ids(searchVocabWordInVerbFilter),
  [],
  'A vocab word must not leak into the verb-filtered list'
);
const searchTitleInVerbFilter = pick(allSets, 'vocab', 'الناقصة', 'verb_group');
assert.deepEqual(
  ids(searchTitleInVerbFilter),
  ['vgrp_modalverben'],
  'Searching by the verb set title must find it'
);

// Test 8: kind resolution — legacy verb sets (no stored kind) resolve by id
assert.equal(resolveHomeworkSetKind(verbSetLegacy), 'verb_group', 'Legacy vgrp_ set must resolve to verb_group');
assert.equal(resolveHomeworkSetKind(verbSetOld), 'verb_group', 'Stored verb-group set must resolve to verb_group');
assert.equal(resolveHomeworkSetKind(vocabSetLegacy), 'vocab', 'Legacy vocab set must resolve to vocab');
assert.equal(resolveHomeworkSetKind(mixedSet), 'mixed', 'Mixed set must resolve to mixed');

// Test 9: the mixed source shares the vocab source (words + verbs)
const mixedSource = buildSelectableHomeworkSets(allSets, 'mixed');
assert.deepEqual(
  ids(mixedSource).sort(),
  ids(vocabSource).sort(),
  'Mixed source must equal the vocab source (vocab + verb sets, no pure grammar)'
);
assert.deepEqual(
  ids(pick(allSets, 'mixed', '', 'verb_group')),
  ['vgrp_modalverben', 'vgrp_starke_verben', 'vgrp_alte_verben'],
  'Verb filter must also work from the mixed source'
);

console.log('✅ All Homework Set Verb Filter Unit Tests Passed Successfully!');
