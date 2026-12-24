import assert from 'node:assert/strict';
import {
  SERIES_IDS,
  SERIES_META,
  SERIES_LIST,
  MINE_FOLDER_ID,
  GRADE_FOLDERS,
  isSeriesId,
  getSetSeriesKey,
  getSetEdition,
  matchesGradeFolder,
  stagesForBookInGrade,
  seriesExpectedInGrade,
  sanitizeSeriesEdition
} from '../shared/seriesMeta.js';
import type { LernstudioSet } from '../types/lernstudio.js';

// OLD-C2: zero test files referenced seriesMeta/SERIES_META, so the folders /
// book-series registry had no coverage at all. These tests lock in what the
// folders feature promises: the registry is complete, every series stays
// inside the A2 cap, folder derivation falls back correctly, grade folders
// route sets to the right place, and series+edition pairs validate cleanly.
// No seriesMeta behaviour was changed to make these pass.

console.log('--- Running Series Meta / Folders Unit Tests (OLD-C2) ---');

const makeSet = (partial: Record<string, unknown>): Partial<LernstudioSet> =>
  ({ level: 'A1', topic: 'general', items: [], ...partial }) as Partial<LernstudioSet>;

// --- Registry completeness ---

assert.equal(SERIES_IDS.length, 8, 'registry holds 8 series ids');
assert.equal(new Set(SERIES_IDS).size, SERIES_IDS.length, 'series ids are unique');
assert.ok(SERIES_IDS.includes('general'), 'general fallback series is registered');
assert.deepEqual(
  SERIES_LIST.map((m) => m.id),
  SERIES_IDS,
  'SERIES_LIST follows SERIES_IDS in the same order'
);
for (const id of SERIES_IDS) {
  const meta = SERIES_META[id];
  assert.ok(meta, `SERIES_META has an entry for ${id}`);
  assert.equal(meta.id, id, `${id}: meta.id matches its registry key`);
  assert.ok(meta.nameAr.trim(), `${id}: has an Arabic name`);
  assert.ok(meta.nameDe.trim(), `${id}: has a German name`);
  assert.match(meta.color, /^#[0-9a-f]{6}$/i, `${id}: color is a 6-digit hex`);
  assert.ok(meta.publisher.trim(), `${id}: has a publisher`);
  assert.ok(meta.ageGroup.trim(), `${id}: has an age group`);
  assert.ok(meta.maxLevel === 'A1' || meta.maxLevel === 'A2', `${id}: maxLevel is A1 or A2`);
  assert.ok(Array.isArray(meta.stages), `${id}: stages is an array`);
  assert.equal(
    new Set(meta.stages.map((s) => s.id)).size,
    meta.stages.length,
    `${id}: stage ids are unique`
  );
  for (const stage of meta.stages) {
    assert.ok(stage.labelAr.trim() && stage.labelDe.trim(), `${id}/${stage.id}: stage has labels`);
    assert.ok(!/^B1/i.test(stage.id), `${id}/${stage.id}: no stage above the A2 cap`);
  }
}

// Series-specific stages (the A2 cap + the grade-bound books).
assert.deepEqual(
  SERIES_META.sonnenschein.stages.map((s) => s.id),
  ['grade1', 'grade2', 'grade3', 'grade4', 'grade5', 'grade6'],
  'Sonnenschein has one stage per grade 1-6'
);
for (const id of ['dabei', 'beste_freunde', 'deutsch_profis'] as const) {
  assert.deepEqual(
    SERIES_META[id].stages.map((s) => s.id),
    ['A1.1', 'A1.2', 'A2.1', 'A2.2'],
    `${id} has the four CEFR stages up to A2`
  );
}
assert.deepEqual(
  SERIES_META.schritte.stages.map((s) => s.id),
  ['grade10'],
  'Schritte has only the grade-10 stage'
);
assert.equal(SERIES_META.ping_pong.maxLevel, 'A1', 'Ping Pong caps at A1');

// --- Herr Abdul-rahman course folder (2026-12-04, SETS half of the course) ---
// The course's practice sets + grammar cards live in their own folder, not
// inside any book series — the course is a distinct curriculum. Stages are
// the CEFR levels themselves (A1/A2), so a set's edition is its level.

assert.ok(SERIES_IDS.includes('herr_abdul_rahman'), 'course folder is registered');
assert.equal(
  SERIES_IDS.indexOf('herr_abdul_rahman'),
  SERIES_IDS.length - 2,
  'course folder sits after the book series, before the general fallback'
);
assert.deepEqual(
  SERIES_META.herr_abdul_rahman.stages.map((s) => s.id),
  ['A1', 'A2'],
  'course folder has one stage per CEFR level up to the A2 cap'
);
assert.equal(SERIES_META.herr_abdul_rahman.maxLevel, 'A2', 'course folder caps at A2');
assert.equal(
  SERIES_META.herr_abdul_rahman.publisher,
  'Herr Abdul-rahman',
  'course folder publisher is Herr Abdul-rahman'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'course_pset_s301', series: 'herr_abdul_rahman', contentOrigin: 'builtin' })),
  'herr_abdul_rahman',
  'a course set routes to the course folder'
);
assert.deepEqual(
  sanitizeSeriesEdition('herr_abdul_rahman', 'A1'),
  { series: 'herr_abdul_rahman', edition: 'A1' },
  'A1 edition is a course stage, so it is kept'
);
assert.deepEqual(
  sanitizeSeriesEdition('herr_abdul_rahman', 'A2'),
  { series: 'herr_abdul_rahman', edition: 'A2' },
  'A2 edition is a course stage, so it is kept'
);
assert.deepEqual(
  sanitizeSeriesEdition('herr_abdul_rahman', 'B1'),
  { series: 'herr_abdul_rahman' },
  'a B1 edition is above the cap, so it is dropped'
);
assert.deepEqual(
  sanitizeSeriesEdition('herr_abdul_rahman', 'A1.1'),
  { series: 'herr_abdul_rahman' },
  'a book-stage edition is not a course stage, so it is dropped'
);
assert.deepEqual(
  SERIES_META.ping_pong.stages.map((s) => s.id),
  ['vol1', 'vol2', 'vol3'],
  'Ping Pong has three volumes'
);
assert.deepEqual(SERIES_META.general.stages, [], 'general has no stages');

// --- isSeriesId ---

for (const id of SERIES_IDS) assert.equal(isSeriesId(id), true, `${id} is a series id`);
assert.equal(isSeriesId('foo'), false, 'unknown string is not a series id');
assert.equal(isSeriesId(''), false, 'empty string is not a series id');
assert.equal(isSeriesId(null), false, 'null is not a series id');
assert.equal(isSeriesId(undefined), false, 'undefined is not a series id');
assert.equal(isSeriesId(5), false, 'a number is not a series id');

// --- Menschen removed (2026-12-01, Abdo: "شيلها") ---
// Adult book (16+), app is for kids — the folder is gone. Sets created
// before the removal are NOT deleted: they fall back to a reachable
// folder instead of vanishing.
assert.equal(isSeriesId('menschen'), false, 'menschen is no longer a series id');
assert.ok(
  !SERIES_IDS.includes('menschen' as never),
  'menschen is not in the registry'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'custom_1', series: 'menschen' })),
  'mine',
  'a teacher set filed under menschen stays reachable in "mine"'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'curric_1', series: 'menschen' })),
  'general',
  'a builtin set filed under menschen stays reachable in "general"'
);

// --- getSetSeriesKey: folder derivation ---

assert.equal(
  getSetSeriesKey(makeSet({ id: 'x', series: 'dabei' })),
  'dabei',
  'explicit series wins'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'curric_1', series: 'dabei' })),
  'dabei',
  'explicit series wins even for a builtin-looking id'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'curric_1', contentOrigin: 'builtin' })),
  'general',
  'builtin set without a series falls back to general'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'curric_1' })),
  'general',
  'curric_ id prefix falls back to general'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'set_def_1' })),
  'general',
  'set_def_ id prefix falls back to general'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'custom_1' })),
  'mine',
  'teacher set without a series falls back to mine'
);
assert.equal(
  getSetSeriesKey(makeSet({ id: 'custom_1', series: 'not_a_series' })),
  'mine',
  'unknown series string on a teacher set falls back to mine'
);
assert.equal(getSetSeriesKey(null), 'general', 'null set falls back to general');
assert.equal(getSetSeriesKey(undefined), 'general', 'undefined set falls back to general');
assert.equal(MINE_FOLDER_ID, 'mine', 'mine folder id is "mine"');

// --- getSetEdition ---

assert.equal(getSetEdition(makeSet({ edition: 'A1.2' })), 'A1.2', 'edition passes through');
assert.equal(getSetEdition(makeSet({ edition: ' A1.2 ' })), 'A1.2', 'edition is trimmed');
assert.equal(getSetEdition(makeSet({ edition: '' })), undefined, 'empty edition is undefined');
assert.equal(getSetEdition(makeSet({ edition: '   ' })), undefined, 'blank edition is undefined');
assert.equal(
  getSetEdition(makeSet({ edition: 5 as unknown as string })),
  undefined,
  'non-string edition is undefined'
);
assert.equal(getSetEdition(makeSet({})), undefined, 'missing edition is undefined');
assert.equal(getSetEdition(null), undefined, 'null set has no edition');

// --- Grade folders ---

assert.equal(GRADE_FOLDERS.length, 9, 'nine grade folders');
assert.equal(new Set(GRADE_FOLDERS.map((g) => g.id)).size, 9, 'grade folder ids are unique');
for (const g of GRADE_FOLDERS) {
  assert.ok(g.labelAr.trim() && g.labelDe.trim(), `${g.id}: folder has labels`);
}

const grade3Set = makeSet({ grade: '3', title: 'كلمات', topic: 'Tiere' });
assert.equal(matchesGradeFolder(grade3Set, 'grade_3'), true, 'grade 3 set is in grade_3');
assert.equal(matchesGradeFolder(grade3Set, 'grade_4'), false, 'grade 3 set is not in grade_4');
assert.equal(matchesGradeFolder(grade3Set, 'grade_10'), false, 'grade 3 set is not in grade_10');
assert.equal(matchesGradeFolder(grade3Set, ''), true, 'empty folder id matches everything');

const schritteSet = makeSet({ series: 'schritte', title: 'درس', topic: 'Schule' });
assert.equal(matchesGradeFolder(schritteSet, 'grade_10'), true, 'Schritte set is in grade_10');
assert.equal(matchesGradeFolder(schritteSet, 'grade_3'), false, 'Schritte set is not in grade_3');
assert.equal(
  matchesGradeFolder(makeSet({ title: 'جريد 10 — درس' }), 'grade_10'),
  true,
  'grade-10 text in the title routes to grade_10'
);

assert.equal(
  matchesGradeFolder(makeSet({ title: 'Klasse 11 — Dabei' }), 'klasse_11'),
  true,
  'Klasse 11 text routes to klasse_11'
);
assert.equal(
  matchesGradeFolder(makeSet({ title: 'Klasse 1 — Sonnenschein' }), 'klasse_11'),
  false,
  'Klasse 1 must not leak into klasse_11'
);

// The 'general' grade folder is the catch-all: only sets matching no
// specific grade folder belong there.
assert.equal(matchesGradeFolder(grade3Set, 'general'), false, 'grade 3 set is not in general');
assert.equal(
  matchesGradeFolder(makeSet({ title: 'كلمات عامة', level: 'A1' }), 'general'),
  true,
  'a set with no grade lands in the general grade folder'
);

// --- Stages of a book inside a grade folder ---

assert.deepEqual(
  stagesForBookInGrade('sonnenschein', 'grade_3').map((s) => s.id),
  ['grade3'],
  'Sonnenschein in grade_3 shows only the grade3 stage'
);
assert.deepEqual(
  stagesForBookInGrade('sonnenschein', 'grade_1').map((s) => s.id),
  ['grade1'],
  'Sonnenschein in grade_1 shows only the grade1 stage'
);
assert.deepEqual(
  stagesForBookInGrade('sonnenschein', 'general').map((s) => s.id),
  ['grade1', 'grade2', 'grade3', 'grade4', 'grade5', 'grade6'],
  'Sonnenschein outside a grade shows all its stages'
);
assert.deepEqual(
  stagesForBookInGrade('schritte', 'grade_10').map((s) => s.id),
  ['grade10'],
  'Schritte shows its single stage'
);
assert.deepEqual(
  stagesForBookInGrade('dabei', 'grade_1').map((s) => s.id),
  ['A1.1', 'A1.2', 'A2.1', 'A2.2'],
  'CEFR series show all stages inside a grade (stages are not grade-bound)'
);
assert.deepEqual(stagesForBookInGrade('nope', 'grade_1'), [], 'unknown series has no stages');

// --- Which series are expected in a grade folder ---

assert.deepEqual(seriesExpectedInGrade('grade_1'), ['sonnenschein'], 'grade_1 expects Sonnenschein');
assert.deepEqual(seriesExpectedInGrade('grade_6'), ['sonnenschein'], 'grade_6 expects Sonnenschein');
assert.deepEqual(seriesExpectedInGrade('grade_10'), ['schritte'], 'grade_10 expects Schritte');
assert.deepEqual(seriesExpectedInGrade('klasse_11'), ['dabei'], 'klasse_11 expects Dabei');
assert.deepEqual(seriesExpectedInGrade('general'), [], 'general grade expects no series');
assert.deepEqual(seriesExpectedInGrade('nope'), [], 'unknown grade expects no series');

// --- sanitizeSeriesEdition ---

assert.deepEqual(
  sanitizeSeriesEdition('dabei', 'A1.2'),
  { series: 'dabei', edition: 'A1.2' },
  'valid series+edition pair is kept'
);
assert.deepEqual(
  sanitizeSeriesEdition('dabei', ' A1.1 '),
  { series: 'dabei', edition: 'A1.1' },
  'edition is trimmed'
);
assert.deepEqual(
  sanitizeSeriesEdition('dabei', 'B1.1'),
  { series: 'dabei' },
  'edition above the A2 cap is dropped'
);
assert.deepEqual(
  sanitizeSeriesEdition('sonnenschein', 'grade3'),
  { series: 'sonnenschein', edition: 'grade3' },
  'Sonnenschein grade stage is kept'
);
assert.deepEqual(
  sanitizeSeriesEdition('sonnenschein', 'A1.1'),
  { series: 'sonnenschein' },
  'a CEFR edition is not a Sonnenschein stage, so it is dropped'
);
assert.deepEqual(
  sanitizeSeriesEdition('nope', 'A1.1'),
  { series: 'general' },
  'unknown series falls back to general and drops the edition'
);
assert.deepEqual(
  sanitizeSeriesEdition('menschen', 'A1.1'),
  { series: 'general' },
  'a pasted/imported menschen pair maps to general (folder removed)'
);
assert.deepEqual(sanitizeSeriesEdition(null, null), { series: 'general' }, 'null pair → general');
assert.deepEqual(
  sanitizeSeriesEdition('dabei', undefined),
  { series: 'dabei' },
  'missing edition stays missing'
);

console.log('All Series Meta / Folders tests passed.');
