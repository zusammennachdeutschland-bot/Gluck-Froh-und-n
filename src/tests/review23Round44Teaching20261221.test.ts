// Review23 ROUND44 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R43: deadline Egyptian dayparts (بالليل/الصبح/الضهر/
// العصر, فجراً/عصراً/مغرباً/عشاءً — R43 was abends/ليلاً/ظهراً) +
// 'um'/'الساعة' filler + mittags/Mitternacht + 'p.m'/'23:59h'; game
// '8 out of 10'/'8 من أصل 10'/'8 von 10 Punkten' + passed
// bestanden/ناجح/✓/ja (R43 was von/Punkte); counters '1_000'/
// '(1000)'/'1000 مرة' (R43 was dot-grouped) across tasbih/quran/
// azkar/gamification/game/checkpoint; verbs 'freuen sich' (no comma)
// + 'sich-freuen' + 'sich anzumelden'; Arabic tens ثلاثون..تسعون +
// compound خمسة وعشرون (R43 was عشرون alone); repeated copy
// prefixes/suffixes 'Copy of Copy of'/'Set copy (2)'; dictation
// twins 'der Hund (Pl. Hunde)'/'Hund, der'. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round44Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { shouldSendProgressCheckpoint } from '../shared/homeworkCheckpointSync';
import { getVerbByInfinitive } from '../shared/verbEngine';
import { buildDictationDeck } from '../shared/germanDictation';
import { conjugateGermanVerb, extractNumeralForItem, stripCopySuffix } from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('deadline: Egyptian dayparts + um/الساعة + mittags/Mitternacht close', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 بالليل'), pm, 'بالليل never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 4:00 العصر'),
    parseHomeworkDateMs('2026-12-21T16:00'), 'العصر not PM');
  assert.equal(parseHomeworkDateMs('21.12.2026 6:00 مغرباً'),
    parseHomeworkDateMs('2026-12-21T18:00'), 'مغرباً not PM');
  assert.equal(parseHomeworkDateMs('21.12.2026 8:00 عشاءً'),
    parseHomeworkDateMs('2026-12-21T20:00'), 'عشاءً not PM');
  const am = parseHomeworkDateMs('2026-12-21T11:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 الصبح'), am, 'الصبح read PM/NaN');
  assert.equal(parseHomeworkDateMs('21.12.2026 5:00 فجراً'),
    parseHomeworkDateMs('2026-12-21T05:00'), 'فجراً not AM');
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 الضهر'),
    parseHomeworkDateMs('2026-12-21T12:00'), 'الضهر not noon');
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 mittags'),
    parseHomeworkDateMs('2026-12-21T12:00'), 'mittags not noon');
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 Mitternacht'),
    parseHomeworkDateMs('2026-12-21T00:00'), 'Mitternacht not midnight');
  assert.equal(parseHomeworkDateMs('21.12.2026 um 23:59'), pm, "'um' filler never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 الساعة 23:59'), pm, "'الساعة' filler never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 p.m'), pm, "'p.m' (no final dot) never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59h'), pm, "'23:59h' never closed");
  assert.ok(Number.isNaN(parseHomeworkDateMs('21.12.2026 23:59 بالليل')),
    '23:59 بالليل rolled into the next day');
  assert.equal(homeworkDeadlineToCairoDateInput('21.12.2026 11:59 بالليل'), '2026-12-21',
    'بالليل deadline prefilled blank — edit would clear the close');
});

check('game result: out of/من أصل/von Punkten + bestanden/ناجح pass', () => {
  const en = sanitizeLernstudioGameResult({
    id: 'g1', setId: 's1', score: '8 out of 10', accuracy: '80 pct',
    passed: 'bestanden', playedAt: Date.now(),
  } as any);
  assert.equal(en?.score, 8, "'8 out of 10' score zeroed");
  assert.equal(en?.maxScore, 10, "'8 out of 10' maxScore lost");
  assert.equal(en?.accuracy, 80, "'80 pct' accuracy zeroed");
  assert.equal(en?.passed, true, 'bestanden 80% marked failed');
  const ar = sanitizeLernstudioGameResult({
    id: 'g2', setId: 's1', score: '٨ من أصل ١٠', accuracy: 80,
    passed: 'ناجح', playedAt: Date.now(),
  } as any);
  assert.equal(ar?.score, 8, "'٨ من أصل ١٠' score zeroed");
  assert.equal(ar?.maxScore, 10);
  assert.equal(ar?.passed, true, 'ناجح marked failed');
  const de = sanitizeLernstudioGameResult({
    id: 'g3', setId: 's1', score: '8 von 10 Punkten', accuracy: 80,
    passed: 'ja', playedAt: Date.now(),
  } as any);
  assert.equal(de?.score, 8, "'8 von 10 Punkten' score zeroed");
  assert.equal(de?.maxScore, 10);
  assert.equal(de?.passed, true, "'ja' marked failed");
  const tick = sanitizeLernstudioGameResult({
    id: 'g4', setId: 's1', score: 8, maxScore: 10, accuracy: 80,
    passed: '✓', playedAt: Date.now(),
  } as any);
  assert.equal(tick?.passed, true, "'✓' marked failed");
  // A fail word still fails even at passing accuracy.
  const fail = sanitizeLernstudioGameResult({
    id: 'g5', setId: 's1', score: 8, maxScore: 10, accuracy: 80,
    passed: 'nicht bestanden', playedAt: Date.now(),
  } as any);
  assert.equal(fail?.passed, false, "'nicht bestanden' passed");
});

check('counters: underscore/paren/مرة forms survive normalize', () => {
  for (const form of ['1_000', '(1000)', '1000 مرة', '١٠٠٠ مرة']) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      1000, `tasbih ${form} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any).points, 1000, `points ${form} reset`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, 1000, `game score ${form} zeroed`);
  }
  assert.equal(normalizeQuranReadingState(
    { lastReadGlobal: '6_236', khatmas: '1' } as any).lastReadGlobal, 6236,
    "quran '6_236' reset — khatma position lost");
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '(1000)' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, "azkar '(1000)' dropped");
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: '1_000' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total '1_000' collapsed");
  // Two plain numbers are not a grouped thousand.
  assert.equal(restoreGamificationStateFromSnapshot(
    { points: '8_10' } as any).points, 0, "'8_10' invented 810");
});

check('verbs: freuen sich / sich-freuen / sich anzumelden resolve', () => {
  assert.equal(getVerbByInfinitive('freuen sich')?.infinitive, 'sich freuen',
    "'freuen sich' (no comma) found nothing");
  assert.equal(getVerbByInfinitive('sich-freuen')?.infinitive, 'sich freuen',
    "'sich-freuen' found nothing");
  assert.equal(getVerbByInfinitive('sich anzumelden')?.infinitive, 'anmelden',
    "'sich anzumelden' found nothing");
  assert.equal(conjugateGermanVerb('freuen sich')?.ich, 'freue mich');
  assert.equal(conjugateGermanVerb('sich-freuen')?.ich, 'freue mich',
    "worksheet printed 'sich-freue'");
  assert.equal(conjugateGermanVerb('sich anzumelden')?.ich, 'melde an');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen sich')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: Arabic tens + compound خمسة وعشرون', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('Zahl', 'ثلاثون'), '30', 'ثلاثون got no badge');
  assert.equal(num('Zahl', 'أربعون'), '40');
  assert.equal(num('Zahl', 'خمسين'), '50');
  assert.equal(num('Zahl', 'تسعون'), '90');
  assert.equal(num('Zahl', 'خمسة وعشرون'), '25', 'خمسة وعشرون got no badge');
  assert.equal(num('واحد وعشرون'), '21', 'واحد وعشرون in german field got no badge');
  assert.equal(num('Zahl', 'أحد عشر'), '11');
  // A و-compound of non-numbers stays badgeless.
  assert.equal(num('Zahl', 'كلب وقطة'), undefined);
});

check('worksheet title: repeated copy markers stripped, real titles kept', () => {
  assert.equal(stripCopySuffix('Copy of Copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie von Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة من نسخة من مجموعة'), 'مجموعة');
  assert.equal(stripCopySuffix('Set copy (2)'), 'Set');
  assert.equal(stripCopySuffix('Set - Copy (2)'), 'Set');
  assert.equal(stripCopySuffix('Copy the words'), 'Copy the words');
  assert.equal(stripCopySuffix('Kopie und Original'), 'Kopie und Original');
});

check('dictation deck: plural-note / dictionary-article twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'Hund', arabic: 'كلب' },
    { id: '2', german: 'der Hund (Pl. Hunde)', arabic: 'كلب' },
    { id: '3', german: 'Hund, der', arabic: 'كلب' },
    { id: '4', german: 'die Katze (Pl. Katzen)', arabic: 'قطة' },
    { id: '5', german: 'Katze, die', arabic: 'قطة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['Hund', 'die Katze (Pl. Katzen)'],
    'same word dealt again with plural note / dictionary article');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
