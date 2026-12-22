// Review23 ROUND46 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R45: deadline month-name DATE-ONLY ('Dec 21 2026'
// never closed — R45 was month-name with time) + ordinals
// (21st December) + weekday prefixes (Mon/Montag/الاثنين) + German
// month abbrevs Dez/Okt/Mär + Levantine كانون الأول/تشرين الثاني +
// combo fillers قبل الساعة/spätestens um + spaced 'p. m.' + en/em
// dash separators; game '8/10 correct'/'8 correct out of 10'/
// '8 richtige von 10' + passed نجح/gewonnen/✅/'passed!' + duration
// strings '2m 30s'/'2:30'/'90s'/'1.5 min'; counters '1000-mal'/
// '[1000]'/'1000 ذكر'/'(1000) مرة'/'1000 مرةً.' across tasbih/quran/
// azkar/gamification/game/checkpoint; verbs case annotation
// 'warten auf + Akk.'/'(auf + Akk.)', placeholder 'warten auf
// jemanden', 'bitten um'/'sich kümmern um' (um never stripped),
// 'freuen sich über'; numerals dreitausend/einhundertzwanzig/
// eine Million + مليون/ثلاثة آلاف/مائة ألف/مائتان وخمسون/إحدى عشرة;
// copy duplicate/Duplikat/'Copy:'/'{Copy}'/'Set [2]'/'(Copy 2).';
// dictation twins 'der Hund (die Hunde)'/'Hund, -e, der'/
// 'Hund / der Hund'/'die Katze (-n)'. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round46Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput, cairoEndOfDayMs } from '../shared/homeworkDeadline';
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

check('deadline: month-name date-only + ordinal/weekday/Dez/Levantine/combo filler', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  const eod = cairoEndOfDayMs('2026-12-21');
  assert.equal(parseHomeworkDateMs('Dec 21 2026'), eod, "'Dec 21 2026' date-only never closed");
  assert.equal(parseHomeworkDateMs('21 Dec 2026'), eod, "'21 Dec 2026' date-only never closed");
  assert.equal(homeworkDeadlineToCairoDateInput('Dec 21 2026'), '2026-12-21',
    'month-name date-only prefilled blank — edit would clear the close');
  assert.equal(parseHomeworkDateMs('21st December 2026 23:59'), pm, 'ordinal never closed');
  assert.equal(parseHomeworkDateMs('December 21st, 2026 11:59 PM'), pm);
  assert.equal(parseHomeworkDateMs('Mon, 21 Dec 2026 23:59'), pm, 'weekday prefix never closed');
  assert.equal(parseHomeworkDateMs('Montag, 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('الاثنين 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21. Dez 2026 23:59'), pm, "'Dez' abbrev never closed");
  assert.equal(parseHomeworkDateMs('21. Okt 2026 23:59'), parseHomeworkDateMs('2026-10-21T23:59'));
  assert.equal(parseHomeworkDateMs('3. Mär 2026 23:59'), parseHomeworkDateMs('2026-03-03T23:59'));
  assert.equal(parseHomeworkDateMs('21 كانون الأول 2026 23:59'), pm, 'Levantine December never closed');
  assert.equal(parseHomeworkDateMs('21 تشرين الثاني 2026 23:59'),
    parseHomeworkDateMs('2026-11-21T23:59'), 'Levantine November never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 قبل الساعة 23:59'), pm, "'قبل الساعة' combo never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 spätestens um 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21.12.2026 11:59 p. m.'), pm, "spaced 'p. m.' never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 – 23:59'), pm, 'en-dash separator never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 — 23:59'), pm, 'em-dash separator never closed');
  assert.ok(Number.isNaN(parseHomeworkDateMs('31st February 2026 23:59')),
    'impossible ordinal date rolled over');
});

check('game result: correct/richtige fractions + نجح/gewonnen/✅ + duration strings', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  for (const score of ['8/10 correct', '8 correct out of 10', '8 richtige von 10', '8 von 10 richtig']) {
    const r = sanitizeLernstudioGameResult({ ...base, score } as any);
    assert.equal(r?.score, 8, `'${score}' score zeroed`);
    assert.equal(r?.maxScore, 10, `'${score}' maxScore lost`);
  }
  for (const passed of ['نجح', 'نجحت', 'gewonnen', '✅', 'passed!', 'Bestanden.', 'won', 'فاز']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['لم ينجح', 'nicht gewonnen', 'verloren']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('2m 30s'), 150, "'2m 30s' duration dropped");
  assert.equal(dur('2:30'), 150, "'2:30' duration dropped");
  assert.equal(dur('90s'), 90);
  assert.equal(dur('1.5 min'), 90);
  assert.equal(dur('٢:٣٠'), 150, 'Arabic-digit duration dropped');
  assert.equal(dur(95), 95);
});

check('counters: mal/bracket/ذكر/paren+unit/trailing-dot survive normalize', () => {
  for (const form of ['1000-mal', '1000 mal', '[1000]', '1000 ذكر', '1000 تسبيح',
    '(1000) مرة', '1000 مرةً.']) {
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
    { lastReadGlobal: '[6236]', khatmas: '1' } as any).lastReadGlobal, 6236,
    "quran '[6236]' reset — khatma position lost");
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '1000-mal' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, "azkar '1000-mal' dropped");
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: '[1000]' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total '[1000]' collapsed");
});

check('verbs: case annotation / placeholder / um / sich-after-verb resolve', () => {
  assert.equal(getVerbByInfinitive('warten auf + Akk.')?.infinitive, 'warten',
    "'warten auf + Akk.' found nothing");
  assert.equal(getVerbByInfinitive('warten (auf + Akk.)')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('träumen von + Dat.')?.infinitive, 'träumen');
  assert.equal(getVerbByInfinitive('warten auf jemanden')?.infinitive, 'warten',
    "'warten auf jemanden' found nothing");
  assert.equal(getVerbByInfinitive('sich freuen über etwas')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('bitten um')?.infinitive, 'bitten', "'bitten um' found nothing");
  assert.equal(getVerbByInfinitive('sich kümmern um')?.infinitive, 'sich kümmern');
  assert.equal(getVerbByInfinitive('freuen sich über')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('sich freuen, über')?.infinitive, 'sich freuen');
  assert.equal(conjugateGermanVerb('warten auf + Akk.')?.ich, 'warte');
  assert.equal(conjugateGermanVerb('bitten um')?.ich, 'bitte');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: thousands/million + Arabic آلاف/مليون compounds', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('dreitausend'), '3000', 'dreitausend got no badge');
  assert.equal(num('zweitausend'), '2000');
  assert.equal(num('einhundertzwanzig'), '120', 'einhundertzwanzig got no badge');
  assert.equal(num('zweihundertzwanzig'), '220');
  assert.equal(num('eine Million'), '1000000', 'eine Million got no badge');
  assert.equal(num('zwei Millionen'), '2000000');
  assert.equal(num('Zahl', 'مليون'), '1000000', 'مليون got no badge');
  assert.equal(num('Zahl', 'مليونان'), '2000000');
  assert.equal(num('Zahl', 'ثلاثة آلاف'), '3000', 'ثلاثة آلاف got no badge');
  assert.equal(num('Zahl', 'مائة ألف'), '100000');
  assert.equal(num('Zahl', 'مائتان وخمسون'), '250', 'مائتان وخمسون got no badge');
  assert.equal(num('Zahl', 'ثلاثمائة وخمسة وعشرون'), '325');
  assert.equal(num('Zahl', 'إحدى عشرة'), '11');
  assert.equal(num('Zahl', 'اثنتا عشرة'), '12');
  assert.equal(num('Zahl', 'كلب وقطة'), undefined);
});

check('worksheet title: duplicate/Duplikat/colon/brace/bracket-number stripped', () => {
  assert.equal(stripCopySuffix('Duplicate of Set'), 'Set');
  assert.equal(stripCopySuffix('Set (duplicate)'), 'Set');
  assert.equal(stripCopySuffix('Set (Duplikat)'), 'Set');
  assert.equal(stripCopySuffix('Set - duplicate 2'), 'Set');
  assert.equal(stripCopySuffix('Copy: Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة: مجموعة'), 'مجموعة');
  assert.equal(stripCopySuffix('Set {Copy}'), 'Set');
  assert.equal(stripCopySuffix('Set [2]'), 'Set');
  assert.equal(stripCopySuffix('Set (Copy 2).'), 'Set');
  assert.equal(stripCopySuffix('Copy the words'), 'Copy the words');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: parenthetical-plural / ending+article / slash-article twins once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'Hund', arabic: 'كلب' },
    { id: '2', german: 'der Hund (die Hunde)', arabic: 'كلب' },
    { id: '3', german: 'Hund, -e, der', arabic: 'كلب' },
    { id: '4', german: 'Hund / der Hund', arabic: 'كلب' },
    { id: '5', german: 'Katze', arabic: 'قطة' },
    { id: '6', german: 'die Katze (-n)', arabic: 'قطة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['Hund', 'Katze'],
    'same word dealt again with parenthetical plural / ending+article');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
