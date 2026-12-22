// Review23 ROUND42 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R41: deadline Arabic meridiem WORDS (مساءً/صباحاً, R41
// was ص/م letters) + p.m./a.m. + comma + German dot-time 23.59;
// game fraction score '8/10'/'٨ من ١٠' zeroed AND failed a passing
// result + accuracy '٨٠ بالمئة'/'80/100'; space/apostrophe-grouped
// counters '1 000'/"1'000" (R41 was ٬/comma) in tasbih/quran/azkar/
// gamification/game; verb 'zu hören'/'hören.'/'(sich) freuen' lookup
// + worksheet conjugation printed 'zu höre'; worksheet numeral
// diacritic/tatweel Arabic word + '(١٠)' arabic field, wordType
// Hauptwort/Zeitwort/Eigenschaftswort + qualified 'Nomen (der)' /
// 'اسم مذكر', copy suffix 'Set - Copy'/'مجموعة نسخة ٢'; dictation
// deck dealt 'der Hund' AND 'Hund' as two words. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round42Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { getVerbByInfinitive } from '../shared/verbEngine';
import { buildDictationDeck } from '../shared/germanDictation';
import {
  conjugateGermanVerb, detectWordType, extractNumeralForItem, stripCopySuffix,
} from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('deadline: مساءً/صباحاً + p.m. + comma + dot-time close', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 مساءً'), pm, 'مساءً never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 ١١:٥٩ مساء'), pm);
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 p.m.'), pm, 'p.m. never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026, 23:59'), pm, 'comma separator never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 23.59'), pm, 'German dot-time never closed');
  const am = parseHomeworkDateMs('2026-12-21T11:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 صباحاً'), am, 'صباحاً read PM/NaN');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 a.m.'), am);
  assert.ok(Number.isNaN(parseHomeworkDateMs('21.12.2026 23:59 مساءً')),
    '23:59 مساءً rolled into the next day');
  assert.equal(homeworkDeadlineToCairoDateInput('21.12.2026 11:59 مساءً'), '2026-12-21',
    'مساءً deadline prefilled blank — edit would clear the close');
});

check('game result: fraction score + بالمئة/fraction accuracy pass', () => {
  const frac = sanitizeLernstudioGameResult({
    id: 'g1', setId: 's1', score: '8/10', accuracy: 80,
    passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(frac?.score, 8, "'8/10' score zeroed");
  assert.equal(frac?.maxScore, 10, "'8/10' maxScore lost");
  assert.equal(frac?.passed, true, 'fraction 80% marked failed');
  const ar = sanitizeLernstudioGameResult({
    id: 'g2', setId: 's1', score: '٨ من ١٠', accuracy: '٨٠ بالمئة',
    passed: 'نعم', playedAt: Date.now(),
  } as any);
  assert.equal(ar?.score, 8, "'٨ من ١٠' score zeroed");
  assert.equal(ar?.accuracy, 80, "'٨٠ بالمئة' accuracy zeroed");
  assert.equal(ar?.passed, true);
  const accFrac = sanitizeLernstudioGameResult({
    id: 'g3', setId: 's1', score: 8, maxScore: 10, accuracy: '80/100',
    passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(accFrac?.accuracy, 80, "'80/100' accuracy zeroed");
  // A fraction above its denominator is capped, not invented.
  const over = sanitizeLernstudioGameResult({
    id: 'g4', setId: 's1', score: '12/10', accuracy: 100,
    passed: true, playedAt: Date.now(),
  } as any);
  assert.equal(over?.score, 10);
});

check('counters: space/apostrophe-grouped 1 000 survive normalize', () => {
  for (const grouped of ['1 000', "1'000", '١ ٠٠٠', '1\u00a0000']) {
    assert.equal(normalizeTasbih(
      { count: grouped, total: grouped, date: '2026-12-21' } as any, '2026-12-21').count,
      1000, `tasbih ${JSON.stringify(grouped)} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: grouped } as any).points, 1000, `points ${grouped} reset`);
  }
  assert.equal(normalizeQuranReadingState(
    { lastReadGlobal: '6 236', khatmas: '1' } as any).lastReadGlobal, 6236,
    'space-grouped khatma position reset to 0');
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '1 000' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 0, 'space-grouped azkar count dropped');
  assert.equal(sanitizeLernstudioGameResult({
    id: 'g', setId: 's', score: '1 000', accuracy: 80,
    passed: true, playedAt: Date.now(),
  } as any)?.score, 1000, 'space-grouped game score zeroed');
  // Two plain numbers are not a grouped thousand.
  assert.equal(restoreGamificationStateFromSnapshot(
    { points: '8 10' } as any).points, 0, "'8 10' invented 810");
});

check('verbs: zu/(sich)/trailing-dot infinitive resolves + conjugates', () => {
  assert.equal(getVerbByInfinitive('zu hören')?.infinitive, 'hören',
    "'zu hören' found nothing");
  assert.equal(getVerbByInfinitive('hören.')?.infinitive, 'hören');
  assert.equal(getVerbByInfinitive('(sich) freuen')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('freuen (sich)')?.infinitive, 'sich freuen');
  assert.equal(conjugateGermanVerb('zu hören')?.ich, 'höre',
    "worksheet printed 'zu höre'");
  assert.equal(conjugateGermanVerb('hören.')?.ich, 'höre',
    "'hören.' got no conjugation table");
  assert.equal(conjugateGermanVerb('(sich) freuen')?.ich, 'freue mich');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('zu heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet: numeral diacritic/tatweel + (١٠), wordType synonyms', () => {
  assert.equal(extractNumeralForItem({ german: 'عَشَرَة', arabic: '' } as any), '10',
    'diacritic numeral word got no badge');
  assert.equal(extractNumeralForItem({ german: 'عشــرة', arabic: '' } as any), '10',
    'tatweel numeral word got no badge');
  assert.equal(extractNumeralForItem({ german: 'Zahl', arabic: '(١٠)' } as any), '10',
    'Arabic-digit (١٠) in arabic field got no badge');
  const wt = (wordType: string) => detectWordType({ german: 'Hund', wordType } as any);
  assert.equal(wt('Hauptwort'), 'noun', 'Hauptwort read as other');
  assert.equal(wt('Zeitwort'), 'verb', 'Zeitwort read as other');
  assert.equal(wt('Eigenschaftswort'), 'adjective', 'Eigenschaftswort read as other');
  assert.equal(wt('Nomen (der)'), 'noun', 'qualified Nomen read as other');
  assert.equal(wt('اسم مذكر'), 'noun', 'اسم مذكر read as other');
  assert.equal(wt('فعل مضارع'), 'verb', 'فعل مضارع read as other');
});

check('worksheet title: dash/bare copy suffixes stripped', () => {
  assert.equal(stripCopySuffix('Set - Copy'), 'Set');
  assert.equal(stripCopySuffix('Set – Kopie'), 'Set');
  assert.equal(stripCopySuffix('مجموعة - نسخة'), 'مجموعة');
  assert.equal(stripCopySuffix('مجموعة نسخة ٢'), 'مجموعة');
  // A real title containing the word mid-title is untouched.
  assert.equal(stripCopySuffix('Copy the words'), 'Copy the words');
});

check('dictation deck: article twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'der Hund', arabic: 'كلب' },
    { id: '2', german: 'Hund', arabic: 'كلب' },
    { id: '3', german: 'die Katze', arabic: 'قطة' },
    { id: '4', german: 'Katze', arabic: 'قطة' },
    { id: '5', german: 'das Haus', arabic: 'بيت' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['der Hund', 'die Katze', 'das Haus'],
    'same word dealt twice with/without article');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
