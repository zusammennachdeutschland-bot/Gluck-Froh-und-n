// Review23 ROUND47 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R46: deadline 2-digit year ('21.12.26'/'21/12/26'),
// '23h59m', '21st of December', comma-after-year, label prefixes
// (Frist:/Deadline:/الموعد:) and DMY-with-T+offset; game '8/10 pts'/
// 'Score 8 of 10'/'8 من 10 نقاط'/'8/10 (80%)'/'80% (8/10)' + passed
// ✔️/'passed ✓'/'gewonnen 🏆'/🏆 + durations '2 Minuten 30
// Sekunden'/'150 Sekunden'/'2:30 min'/'2,5 min'/'دقيقتان و30 ثانية'/
// 'ساعة و5 دقائق'; counters '1000-mal.'/'1000 mal!'/'~1000'/'«1000»'/
// '"1000"'/'*1000'/'1000 مرة باليوم' across tasbih/quran/azkar/
// gamification/game/checkpoint; verbs placeholder etw./jmd./jem./
// jemanden/etwas + bare case 'warten auf Akk.'/'warten (Akk.)';
// numerals zehntausend/einhunderttausend/fünfzehntausend/eine
// Milliarde + مليار/ملياران/ثلاثة ملايين/خمسة وعشرون ألفاً; copy
// 'Set - Copy - Copy'/'Copy - Set'/'Set_copy'/'Copy Copy Set'/
// 'Set (Copy of Copy)'; dictation twins 'der Hund, die Hunde'/
// 'laufen, lief, gelaufen'. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round47Teaching20261221.test.ts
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

check('deadline: 2-digit year / 23h59m / of-ordinal / label prefix / T+offset', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  const eod = cairoEndOfDayMs('2026-12-21');
  assert.equal(parseHomeworkDateMs('21.12.26 23:59'), pm, "'21.12.26' never closed");
  assert.equal(parseHomeworkDateMs('21/12/26 23:59'), pm, "'21/12/26' never closed");
  assert.equal(parseHomeworkDateMs('21.12.26'), eod, "'21.12.26' date-only never closed");
  assert.equal(homeworkDeadlineToCairoDateInput('21.12.26'), '2026-12-21',
    '2-digit-year prefilled blank — edit would clear the close');
  assert.equal(parseHomeworkDateMs('21.12.2026 23h59m'), pm, "'23h59m' never closed");
  assert.equal(parseHomeworkDateMs('21st of December 2026 23:59'), pm, "'21st of December' never closed");
  assert.equal(parseHomeworkDateMs('21 December, 2026, 23:59'), pm, 'comma-after-year never closed');
  assert.equal(parseHomeworkDateMs('Frist: 21.12.2026 23:59'), pm, "'Frist:' label never closed");
  assert.equal(parseHomeworkDateMs('Deadline: 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('الموعد: 21.12.2026 23:59'), pm, "'الموعد:' label never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026T23:59:00+02:00'), pm, 'DMY T+offset never closed');
  assert.ok(Number.isNaN(parseHomeworkDateMs('31.02.26 23:59')),
    'impossible 2-digit-year date rolled over');
});

check('game result: pts/label/نقاط/percent-paren fractions + ✔️/🏆 + word durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  for (const score of ['8/10 pts', 'Score 8 of 10', '8 من 10 نقاط', '8/10 (80%)', '80% (8/10)']) {
    const r = sanitizeLernstudioGameResult({ ...base, score } as any);
    assert.equal(r?.score, 8, `'${score}' score zeroed`);
    assert.equal(r?.maxScore, 10, `'${score}' maxScore lost`);
  }
  for (const passed of ['✔️', 'passed ✓', 'gewonnen 🏆', '🏆']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['failed ✗', 'nicht bestanden', 'راسب']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('2 Minuten 30 Sekunden'), 150, "'2 Minuten 30 Sekunden' duration dropped");
  assert.equal(dur('150 Sekunden'), 150);
  assert.equal(dur('2:30 min'), 150, "'2:30 min' duration dropped");
  assert.equal(dur('2,5 min'), 150, "'2,5 min' duration dropped");
  assert.equal(dur('2.5 Minuten'), 150);
  assert.equal(dur('دقيقتان و30 ثانية'), 150, 'Arabic dual-minute duration dropped');
  assert.equal(dur('ساعة و5 دقائق'), 3900, 'Arabic hour duration dropped');
});

check('counters: mal-punct/tilde/quote/star/مرة باليوم survive normalize', () => {
  for (const form of ['1000-mal.', '1000 mal!', '~1000', '«1000»', '"1000"',
    '*1000', '1000*', '1000 مرة باليوم']) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      1000, `tasbih ${form} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any, 10).points, 1000, `points ${form} reset`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, 1000, `game score ${form} zeroed`);
  }
  assert.equal(normalizeQuranReadingState(
    { lastReadGlobal: '«6236»', khatmas: '1' } as any).lastReadGlobal, 6236,
    "quran '«6236»' reset — khatma position lost");
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '~1000' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, "azkar '~1000' dropped");
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: '«1000»' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total '«1000»' collapsed");
});

check('verbs: etw./jmd./jem. placeholders + bare case annotation resolve', () => {
  assert.equal(getVerbByInfinitive('warten auf etw.')?.infinitive, 'warten',
    "'warten auf etw.' found nothing");
  assert.equal(getVerbByInfinitive('warten auf etw')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('warten auf jmd.')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('warten auf jem.')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('sich freuen über etw.')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('bitten um etw.')?.infinitive, 'bitten');
  assert.equal(getVerbByInfinitive('warten auf jemanden/etwas')?.infinitive, 'warten',
    "'jemanden/etwas' found nothing");
  assert.equal(getVerbByInfinitive('warten auf Akk.')?.infinitive, 'warten',
    "'warten auf Akk.' found nothing");
  assert.equal(getVerbByInfinitive('warten (Akk.)')?.infinitive, 'warten');
  assert.equal(conjugateGermanVerb('warten auf etw.')?.ich, 'warte');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: zehntausend/Milliarde + Arabic مليار/ملايين compounds', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('zehntausend'), '10000', 'zehntausend got no badge');
  assert.equal(num('fünfzehntausend'), '15000');
  assert.equal(num('einhunderttausend'), '100000', 'einhunderttausend got no badge');
  assert.equal(num('eine Milliarde'), '1000000000', 'eine Milliarde got no badge');
  assert.equal(num('zwei Milliarden'), '2000000000');
  assert.equal(num('Zahl', 'مليار'), '1000000000', 'مليار got no badge');
  assert.equal(num('Zahl', 'ملياران'), '2000000000');
  assert.equal(num('Zahl', 'ثلاثة ملايين'), '3000000', 'ثلاثة ملايين got no badge');
  assert.equal(num('Zahl', 'خمسة وعشرون ألفاً'), '25000', 'خمسة وعشرون ألفاً got no badge');
  assert.equal(num('Zahl', 'كلب وقطة'), undefined);
});

check('worksheet title: repeated dash-copy / Copy-dash / underscore / nested stripped', () => {
  assert.equal(stripCopySuffix('Set - Copy - Copy'), 'Set');
  assert.equal(stripCopySuffix('Copy - Set'), 'Set');
  assert.equal(stripCopySuffix('Set_copy'), 'Set');
  assert.equal(stripCopySuffix('Set_copy_2'), 'Set');
  assert.equal(stripCopySuffix('Copy Copy Set'), 'Set');
  assert.equal(stripCopySuffix('Set (Copy of Copy)'), 'Set');
  assert.equal(stripCopySuffix('Copy the words'), 'Copy the words');
});

check('dictation deck: article+plural / principal-parts twins once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'Hund', arabic: 'كلب' },
    { id: '2', german: 'der Hund, die Hunde', arabic: 'كلب' },
    { id: '3', german: 'Katze', arabic: 'قطة' },
    { id: '4', german: 'laufen', arabic: 'يجري' },
    { id: '5', german: 'laufen, lief, gelaufen', arabic: 'يجري' },
    { id: '6', german: 'schön', arabic: 'جميل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['Hund', 'Katze', 'laufen', 'schön'],
    'same word dealt again with article+plural / principal parts');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
