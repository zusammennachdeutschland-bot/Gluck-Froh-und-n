/** Live finding 2026-12-22: Add Lesson student dropdown showed
 * «-- المجموعة كلها (undefined) --» — `selectedGroup?.name` was
 * interpolated raw into a template literal, so a missing selection
 * (no selectable groups yet / selected group archived or removed by
 * sync while the modal is open) or a legacy group record without a
 * name printed the literal text "undefined". Labels now go through
 * cleanSelectLabelName / resolveWholeGroupOptionLabels /
 * resolveGroupOptionLabel (lessonUtils), the modal re-anchors its
 * selection on the first selectable group, and the same-class spots
 * (group/student select options, archived-group option, lesson
 * payment toast) are guarded the same way.
 * Run: npx tsx src/tests/wholeGroupLabel20261222.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanSelectLabelName,
  resolveWholeGroupOptionLabels,
  resolveGroupOptionLabel,
} from '../utils/lessonUtils';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const ok = (a: any, m: string) => { assert.ok(a, m); n++; };

const here = dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');

// cleanSelectLabelName: only a real, non-junk name survives.
eq(cleanSelectLabelName(' Karma Group '), 'Karma Group', 'name trims');
eq(cleanSelectLabelName(undefined), '', 'undefined name is missing');
eq(cleanSelectLabelName(null), '', 'null name is missing');
eq(cleanSelectLabelName('undefined'), '', 'literal "undefined" is missing');
eq(cleanSelectLabelName(' Null '), '', 'literal "null" is missing');
eq(cleanSelectLabelName(''), '', 'empty name is missing');
eq(cleanSelectLabelName({}), '', 'object name is missing');
eq(cleanSelectLabelName(5), '5', 'numeric grade reads as text');

// Whole-group option: no group -> clean label, never "(undefined)".
deep(resolveWholeGroupOptionLabels(undefined, 0),
  ['-- المجموعة كلها --', '-- Whole group --', '-- Gesamte Gruppe --'],
  'no group: clean label in all languages');
deep(resolveWholeGroupOptionLabels(null, 3),
  ['-- المجموعة كلها --', '-- Whole group --', '-- Gesamte Gruppe --'],
  'null group: clean label, no invented count');
// Group without a name -> correct student count, no undefined.
eq(resolveWholeGroupOptionLabels({ name: undefined }, 5)[0],
  '-- المجموعة كلها (5 طالب) --', 'nameless group: count only');
eq(resolveWholeGroupOptionLabels({ name: 'undefined' }, 2)[1],
  '-- Whole group (2 students) --', 'literal-undefined name: count only');
// Named group -> name + correct count.
eq(resolveWholeGroupOptionLabels({ name: 'Karma, Malika und Asser' }, 3)[0],
  '-- المجموعة كلها (Karma, Malika und Asser • 3 طالب) --',
  'named group: name and count');
eq(resolveWholeGroupOptionLabels({ name: 'Bana Group' }, 0)[2],
  '-- Gesamte Gruppe (Bana Group • 0 Schüler) --', 'zero students is 0');
// Junk counts never print NaN/negative/fraction.
eq(resolveWholeGroupOptionLabels({ name: 'G' }, Number.NaN)[0],
  '-- المجموعة كلها (G • 0 طالب) --', 'NaN count is 0');
eq(resolveWholeGroupOptionLabels({ name: 'G' }, -4)[0],
  '-- المجموعة كلها (G • 0 طالب) --', 'negative count is 0');
eq(resolveWholeGroupOptionLabels({ name: 'G' }, 4.9)[0],
  '-- المجموعة كلها (G • 4 طالب) --', 'fractional count floors');
for (const labels of [
  resolveWholeGroupOptionLabels(undefined, 0),
  resolveWholeGroupOptionLabels({}, 1),
  resolveWholeGroupOptionLabels({ name: null }, 1),
]) {
  ok(!labels.some((l) => /undefined|null|NaN/.test(l)),
    `no junk token in ${JSON.stringify(labels)}`);
}

// Group option label: missing segments omitted, never blank "( • )".
eq(resolveGroupOptionLabel(
  { name: 'Karma Group', grade: 'Grade 5', type: 'online' },
  'Unnamed group', { includeType: true }),
  'Karma Group (Grade 5 • ONLINE)', 'full group label unchanged');
eq(resolveGroupOptionLabel({ name: undefined, grade: undefined, type: 'offline' },
  'مجموعة بدون اسم', { includeType: true }),
  'مجموعة بدون اسم (OFFLINE)', 'nameless/gradeless group label');
eq(resolveGroupOptionLabel({}, 'Unnamed group'),
  'Unnamed group', 'empty group: unnamed label only, no empty parens');
eq(resolveGroupOptionLabel({ name: 'G', grade: 'Grade 4' }, 'Unnamed group'),
  'G (Grade 4)', 'grade-only label (student profile / set editor)');
eq(resolveGroupOptionLabel(
  { name: 'G', grade: 'Grade 4', type: 'online' },
  'Unnamed group', { includeType: true, extra: '🅰️ أسبوع وآسبوع (أ)' }),
  'G (Grade 4 • ONLINE • 🅰️ أسبوع وآسبوع (أ))', 'extra badge joins cleanly');
eq(resolveGroupOptionLabel(null, 'Unnamed group', { includeType: true }),
  'Unnamed group', 'null group label');

// Source guards: the raw interpolations are gone and stay gone.
const addLesson = src('components/AddLessonModal.tsx');
ok(!addLesson.includes('${selectedGroup?.name}'),
  'AddLessonModal: no raw selectedGroup?.name interpolation');
ok(addLesson.includes('resolveWholeGroupOptionLabels(selectedGroup, groupStudents.length)'),
  'AddLessonModal: whole-group label via helper with real count');
ok(addLesson.includes('if (selectedGroup || selectableGroups.length === 0) return;'),
  'AddLessonModal: stale/empty selection re-anchors on first selectable group');
ok(!src('components/LessonControlModal.tsx').includes('${targetSt?.name}'),
  'LessonControlModal: payment toast name guarded');
ok(!src('components/StudentProfileModal.tsx')
  .includes('groups.find(g => g.id === editGroupId)!.name} ('),
  'StudentProfileModal: archived-group option name guarded');
ok(!src('components/certificates/CreateCertificateModal.tsx').includes('(${grp.name})'),
  'CreateCertificateModal: student option group name guarded');
ok(!src('components/finance/FinanceStudentPayments.tsx').includes('(${grp.name})'),
  'FinanceStudentPayments: student option group name guarded');

console.log(`✅ wholeGroupLabel20261222: ${n} checks passed`);
