/**
 * Startup/hang regression 2026-12-22 (team 1/12): today's synthetic
 * rounds bloated the pure normalizers on the startup path —
 * extractLessonLabelIsoDate ~250us/call, normalizeDateToISO ~49us
 * for DD/MM/YYYY, parseHumanNumber ~35us for plain '150' (desktop;
 * several x on the phone WebView). Due-cycle computation calls the
 * label extractor per payment lesson-date on every array-identity
 * change during hydration, so a realistic roster (71 students,
 * 1800 lessons, 600 payments) cost ~0.9-1.3s desktop per recompute.
 * Fixes are behaviour-identical: bounded memoization of the two
 * pure date functions + a plain-number fast path. This pins the
 * semantics that must not drift (thousands grouping, Arabic labels,
 * invalid dates) and that repeated calls stay cheap.
 */
import assert from 'node:assert/strict';
import { extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';

// --- extractLessonLabelIsoDate: same answers, cached or not ---
const labelCases: Array<[unknown, string]> = [
  ['حصة 21/12/2026', '2026-12-21'],
  ['2026-12-21', '2026-12-21'],
  ['٠١.١٢.٢٠٢٦', '2026-12-01'],
  ['حصة 21 ديسمبر 2026', '2026-12-21'],
  ['no date here', ''],
  ['', ''],
  [null, ''],
  [undefined, ''],
  [20261221, '2026-12-21'],
];
for (const [input, expected] of labelCases) {
  assert.equal(extractLessonLabelIsoDate(input), expected, `label ${String(input)} first`);
  assert.equal(extractLessonLabelIsoDate(input), expected, `label ${String(input)} cached`);
}
// Objects bypass the cache (no toString collision): two objects whose
// String() differs must not share an entry, and neither may poison
// the plain-string entry.
assert.equal(extractLessonLabelIsoDate({ toString: () => 'حصة 01/01/2027' }), '2027-01-01');
assert.equal(extractLessonLabelIsoDate({ toString: () => 'حصة 02/01/2027' }), '2027-01-02');
assert.equal(extractLessonLabelIsoDate('حصة 01/01/2027'), '2027-01-01');

// --- normalizeDateToISO: same answers, cached or not ---
const dateCases: Array<[string, string]> = [
  ['2026-12-21', '2026-12-21'],
  ['21/12/2026', '2026-12-21'],
  ['21.12.2026', '2026-12-21'],
  ['الأحد 21/12/2026', '2026-12-21'],
  ['2026-02-30', ''],
  ['not a date', ''],
  ['', ''],
];
for (const [input, expected] of dateCases) {
  assert.equal(normalizeDateToISO(input), expected, `date ${input} first`);
  assert.equal(normalizeDateToISO(input), expected, `date ${input} cached`);
}

// --- parseHumanNumber fast path must not change semantics ---
assert.equal(parseHumanNumber('150'), 150);
assert.equal(parseHumanNumber(' 150 '), 150);
assert.equal(parseHumanNumber('-400'), -400);
assert.equal(parseHumanNumber('+150'), 150);
assert.equal(parseHumanNumber('150.50'), 150.5);
assert.equal(parseHumanNumber('1500.500'), 1500.5);
// Thousands grouping stays on the slow path: '1.500' is 1500, not 1.5.
assert.equal(parseHumanNumber('1.500'), 1500);
assert.equal(parseHumanNumber('150.500'), 150500);
assert.equal(parseHumanNumber('1,500'), 1500);
assert.equal(parseHumanNumber('١٥٠ جنيه'), 150);
assert.equal(parseHumanNumber('(400)'), -400);
assert.equal(parseHumanNumber('1e3'), 1000);
assert.ok(Number.isNaN(parseHumanNumber('abc')));
assert.ok(Number.isNaN(parseHumanNumber('')));

// --- repeated hot calls stay cheap (loose bound, not a benchmark) ---
extractLessonLabelIsoDate('حصة 21/12/2026');
normalizeDateToISO('21/12/2026');
const started = Date.now();
for (let i = 0; i < 2000; i++) {
  extractLessonLabelIsoDate('حصة 21/12/2026');
  normalizeDateToISO('21/12/2026');
  parseHumanNumber('150');
}
assert.ok(Date.now() - started < 500, '2000 cached hot-path rounds must stay well under the uncached ~700ms');

console.log('startupHangHotPaths20261222: ok');
