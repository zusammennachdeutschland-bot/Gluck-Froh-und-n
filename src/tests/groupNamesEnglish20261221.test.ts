import assert from 'node:assert/strict';
import {
  hasArabicText,
  toEnglishGroupName,
  englishizeGroupNames,
  transliterateArabicNameToEnglish
} from '../utils/nameUtils';

/** Group names in English (2026-12-21). Run: npx tsx src/tests/groupNamesEnglish20261221.test.ts */
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log('ok -', name); };

check('hasArabicText', () => {
  assert.equal(hasArabicText(null), false);
  assert.equal(hasArabicText(undefined), false);
  assert.equal(hasArabicText(''), false);
  assert.equal(hasArabicText('Grade 5, Karma und Judy (Kopie)'), false);
  assert.equal(hasArabicText('جودي'), true);
  assert.equal(hasArabicText('Grade 5 جودي'), true);
});

check('exact Judy Hossam El-Din, even without a student record', () => {
  assert.equal(toEnglishGroupName('جودي حسام الدين'), 'Judy Hossam El-Din');
  assert.equal(toEnglishGroupName('جودي'), 'Judy'); // group context: Judy, not Joudy
  assert.equal(toEnglishGroupName('حسام الدين'), 'Hossam El-Din');
  assert.equal(toEnglishGroupName('حسام'), 'Hossam');
  // Certificate transliteration is unchanged by the group-only override.
  assert.equal(transliterateArabicNameToEnglish('جودي حسام'), 'Joudy Hossam');
});

check('known student mapping, longest match wins', () => {
  const students = [
    { name: 'كندا', certificateName: 'Kinda Short' },
    { name: 'كندا محمد سيد', certificateName: 'Kinda Mohamed Sayed' },
    { name: 'جودي حسام الدين', certificateName: 'Judy Hossam El-Din' }
  ];
  assert.equal(
    toEnglishGroupName('كندا محمد سيد و جودي حسام الدين', students),
    'Kinda Mohamed Sayed und Judy Hossam El-Din'
  );
  // nameAr -> nameEn when there is no certificateName; Latin cert beats nameEn;
  // an Arabic certificateName is not a Latin target and falls through to nameEn.
  assert.equal(
    toEnglishGroupName('ريتال طارق', [{ nameAr: 'ريتال طارق', nameEn: 'Rital Tarek' }]),
    'Rital Tarek'
  );
  assert.equal(
    toEnglishGroupName('ريتال طارق', [{ name: 'ريتال طارق', certificateName: 'Rital T.', nameEn: 'Rital Tarek' }]),
    'Rital T.'
  );
  assert.equal(
    toEnglishGroupName('ريتال طارق', [{ name: 'ريتال طارق', certificateName: 'ريتال طارق', nameEn: 'Rital Tarek' }]),
    'Rital Tarek'
  );
});

check('multi-name und, commas and attached و preserved', () => {
  assert.equal(
    toEnglishGroupName('بانا، أروى، لجين و فيروز'),
    'Bana، Arwa، Lojain und Fairoz'
  );
  assert.equal(toEnglishGroupName('بانا, أروى, لجين وفيروز'), 'Bana, Arwa, Lojain und Fairoz');
  assert.equal(toEnglishGroupName('كندا وجودي'), 'Kinda und Judy');
  assert.equal(toEnglishGroupName('كندا و جودي'), 'Kinda und Judy');
  // A real و-initial name is not split into "und ...".
  assert.equal(toEnglishGroupName('وليد و كارما'), 'Waleed und Karma');
});

check('create-time Arabic name: keywords, grade, digits, all tokens kept', () => {
  assert.equal(
    toEnglishGroupName('مجموعة جودي حسام الدين الصف ٥ أونلاين'),
    'Group Judy Hossam El-Din Grade 5 Online'
  );
  assert.equal(toEnglishGroupName('جروب خاص حضوري'), 'Group Private Offline');
  assert.equal(toEnglishGroupName('برايفت أوفلاين'), 'Private Offline');
  // No two-part truncation: every name survives.
  assert.equal(
    toEnglishGroupName('كارما و ماليكا و آسر و ياسمين و ليان'),
    'Karma und Malika und Asser und Yasmin und Layan'
  );
  // Mixed Latin/Arabic keeps separators and Latin tokens verbatim.
  assert.equal(toEnglishGroupName('Grade 5 - جودي, كارما (Kopie)'), 'Grade 5 - Judy, Karma (Kopie)');
});

check('English names unchanged (trimmed only)', () => {
  assert.equal(toEnglishGroupName('Grade 5, Karma und Judy (Kopie)'), 'Grade 5, Karma und Judy (Kopie)');
  assert.equal(toEnglishGroupName('  Karma und Malika  '), 'Karma und Malika');
  assert.equal(toEnglishGroupName(''), '');
});

check('englishize: convert, preserve ids/fields/order, never merge', () => {
  const groups = [
    { id: 'g1', name: 'جودي حسام الدين', grade: '5', color: 'red' },
    { id: 'g2', name: 'Karma und Malika', grade: '5', color: 'blue' },
    { id: 'g3', name: 'كندا وجودي', grade: '4', color: 'green' }
  ];
  const { groups: out, changes } = englishizeGroupNames(groups);
  assert.deepEqual(out.map(g => g.id), ['g1', 'g2', 'g3']);
  assert.deepEqual(out.map(g => g.name), ['Judy Hossam El-Din', 'Karma und Malika', 'Kinda und Judy']);
  assert.equal(out[0].color, 'red');
  assert.equal(out[2].grade, '4');
  assert.equal(out[1], groups[1]); // unchanged group keeps identity
  assert.deepEqual(changes, [
    { id: 'g1', from: 'جودي حسام الدين', to: 'Judy Hossam El-Din' },
    { id: 'g3', from: 'كندا وجودي', to: 'Kinda und Judy' }
  ]);
  // Idempotent: a second pass changes nothing.
  assert.deepEqual(englishizeGroupNames(out).changes, []);
});

check('englishize duplicate guard: conversion collisions suffix (2), (3)', () => {
  // Arabic group listed BEFORE the English group it would collide with.
  const a = englishizeGroupNames([
    { id: 'a1', name: 'جودي حسام الدين' },
    { id: 'a2', name: 'Judy Hossam El-Din' }
  ]);
  assert.deepEqual(a.groups.map(g => g.name), ['Judy Hossam El-Din (2)', 'Judy Hossam El-Din']);

  // Two Arabic groups converting to the same name: first plain, then (2), (3).
  const b = englishizeGroupNames([
    { id: 'b1', name: 'كارما' },
    { id: 'b2', name: 'كارما' },
    { id: 'b3', name: 'كارما' }
  ]);
  assert.deepEqual(b.groups.map(g => g.name), ['Karma', 'Karma (2)', 'Karma (3)']);
  assert.equal(b.groups.length, 3); // never merged

  // Existing "X" and "X (2)": the conversion skips to the first free suffix.
  const c = englishizeGroupNames([
    { id: 'c1', name: 'Karma' },
    { id: 'c2', name: 'Karma (2)' },
    { id: 'c3', name: 'كارما' }
  ]);
  assert.deepEqual(c.groups.map(g => g.name), ['Karma', 'Karma (2)', 'Karma (3)']);
});

check('englishize: pre-existing identical English duplicates untouched', () => {
  const { groups: out, changes } = englishizeGroupNames([
    { id: 'd1', name: 'Karma' },
    { id: 'd2', name: 'Karma' }
  ]);
  assert.deepEqual(out.map(g => g.name), ['Karma', 'Karma']);
  assert.deepEqual(changes, []);
});

check('englishize: deleted/archived convert but never force a live suffix', () => {
  const { groups: out, changes } = englishizeGroupNames([
    { id: 'e1', name: 'كارما', deleted: true },
    { id: 'e2', name: 'كارما' },
    { id: 'e3', name: 'Judy Hossam El-Din' },
    { id: 'e4', name: 'جودي حسام الدين', status: 'archived' }
  ]);
  assert.deepEqual(out.map(g => g.name), [
    'Karma', // deleted: converted, unsuffixed
    'Karma', // live: NOT pushed to (2) by the deleted group
    'Judy Hossam El-Din',
    'Judy Hossam El-Din' // archived: converted, unsuffixed
  ]);
  assert.deepEqual(changes.map(c => c.id), ['e1', 'e2', 'e4']);
});

check('purity: student names and inputs untouched', () => {
  const students = [
    { name: 'كندا محمد سيد', nameAr: 'كندا محمد سيد', certificateName: 'Kinda Mohamed Sayed', nameEn: 'Kinda M.' },
    { name: 'جودي حسام الدين', certificateName: 'Judy Hossam El-Din' }
  ];
  const groups = [{ id: 'f1', name: 'كندا محمد سيد وجودي حسام الدين', students: ['s1', 's2'] }];
  const studentsBefore = JSON.stringify(students);
  const groupsBefore = JSON.stringify(groups);
  const { groups: out } = englishizeGroupNames(groups, students);
  assert.equal(out[0].name, 'Kinda Mohamed Sayed und Judy Hossam El-Din');
  assert.equal(JSON.stringify(students), studentsBefore);
  assert.equal(JSON.stringify(groups), groupsBefore);
  assert.deepEqual(out[0].students, ['s1', 's2']);
});

console.log(`\n${passed} checks passed`);

// Source pins: central + Boody + MCP ingresses use the converter.
import { readFileSync } from 'node:fs';
check('ingress pins: AppContext/Boody/MCP convert group names', () => {
  const app = readFileSync('src/context/AppContext.tsx', 'utf8');
  assert.ok(app.includes('englishizeGroupNames'), 'AppContext englishizes');
  assert.ok(app.includes('originalArabicName'), 'original Arabic kept for undo');
  const ai = readFileSync('src/utils/aiAssistantCore.ts', 'utf8');
  assert.ok(ai.includes('englishize_group_names'), 'Boody bulk op');
  assert.ok(ai.includes('أسماء المجموعات دايمًا بالإنجليزي'), 'Boody prompt rule');
  const parity = readFileSync('src/utils/boodyParity.ts', 'utf8');
  assert.ok(parity.includes("case 'englishize_group_names'"), 'parity executor');
  const mcp = readFileSync('src/services/teacherCommandExecutors.ts', 'utf8');
  assert.ok(mcp.includes('toEnglishGroupName'), 'MCP converts');
  const pkg = readFileSync('package.json', 'utf8');
  assert.ok(pkg.includes('groupNamesEnglish20261221.test.ts'), 'wired in npm test');
});
console.log(`\n${passed} checks passed (with pins)`);
