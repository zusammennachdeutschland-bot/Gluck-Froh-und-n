// Review23 ROUND45 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R44: deadline month-name dates (Dec/December/
// Dezember/ديسمبر — R44 was dayparts/fillers) + bis/spätestens/قبل/
// @/|/- separators + 12:00 ليلاً = midnight (was noon); game
// '8 of 10'/'Score: 8/10' + accuracy fraction 0.8 + passed
// pass/erfolgreich/اجتاز/'bestanden ✓' (R44 was out of/من أصل);
// counters '1000x'/'×1000'/'1000 تسبيحة'/'1000 مرةً'/'1000+'
// (R44 was underscore/paren/مرة) across tasbih/quran/azkar/
// gamification/game/checkpoint; verbs with governed preposition
// 'warten auf'/'sich freuen über'/'sich freuen (über)' (R44 was
// sich placement); Arabic dual/hundred numerals مائتان/ألفان/
// ثلاثمائة (R44 was tens/compounds); copy '[Copy]'/'Copy 2 of'/
// 'نسخة ٢ من' (R44 was repeated markers); dictation twins
// 'der Hund, -e'/'Hund / Hunde' (R44 was plural-note/dictionary).
// ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round45Teaching20261221.test.ts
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

check('deadline: month-name dates + bis/قبل/@ separators + ليلاً midnight', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('Dec 21, 2026 11:59 PM'), pm, "'Dec 21, 2026' never closed");
  assert.equal(parseHomeworkDateMs('21 Dec 2026 23:59'), pm, "'21 Dec 2026' never closed");
  assert.equal(parseHomeworkDateMs('December 21, 2026 11:59 PM'), pm);
  assert.equal(parseHomeworkDateMs('21 December 2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21. Dezember 2026 23:59'), pm, 'Dezember never closed');
  assert.equal(parseHomeworkDateMs('21 ديسمبر 2026 23:59'), pm, 'ديسمبر never closed');
  assert.equal(parseHomeworkDateMs('21.12.2026 bis 23:59'), pm, "'bis' filler never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 spätestens 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21.12.2026 قبل 23:59'), pm, "'قبل' filler never closed");
  assert.equal(parseHomeworkDateMs('21.12.2026 @ 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21.12.2026 | 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21.12.2026 - 23:59'), pm);
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 ليلاً'),
    parseHomeworkDateMs('2026-12-21T00:00'), '12 ليلاً read as noon, not midnight');
  assert.equal(parseHomeworkDateMs('21.12.2026 12:00 ظهراً'),
    parseHomeworkDateMs('2026-12-21T12:00'), '12 ظهراً not noon');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Feb 31, 2026 23:59')),
    'impossible month-name date rolled over');
  assert.equal(homeworkDeadlineToCairoDateInput('Dec 21, 2026 11:59 PM'), '2026-12-21',
    'month-name deadline prefilled blank — edit would clear the close');
});

check('game result: of/Score: prefix + 0.8 accuracy + pass words', () => {
  const en = sanitizeLernstudioGameResult({
    id: 'g1', setId: 's1', score: '8 of 10', accuracy: '0.8',
    passed: 'pass', playedAt: Date.now(),
  } as any);
  assert.equal(en?.score, 8, "'8 of 10' score zeroed");
  assert.equal(en?.maxScore, 10, "'8 of 10' maxScore lost");
  assert.equal(en?.accuracy, 80, "accuracy '0.8' read as 0%");
  assert.equal(en?.passed, true, "'pass' marked failed");
  const labelled = sanitizeLernstudioGameResult({
    id: 'g2', setId: 's1', score: 'Score: 8/10', accuracy: 80,
    passed: 'erfolgreich', playedAt: Date.now(),
  } as any);
  assert.equal(labelled?.score, 8, "'Score: 8/10' score zeroed");
  assert.equal(labelled?.maxScore, 10);
  assert.equal(labelled?.passed, true, "'erfolgreich' marked failed");
  const ar = sanitizeLernstudioGameResult({
    id: 'g3', setId: 's1', score: 8, maxScore: 10, accuracy: 80,
    passed: 'اجتاز', playedAt: Date.now(),
  } as any);
  assert.equal(ar?.passed, true, "'اجتاز' marked failed");
  const tick = sanitizeLernstudioGameResult({
    id: 'g4', setId: 's1', score: 8, maxScore: 10, accuracy: 80,
    passed: 'bestanden ✓', playedAt: Date.now(),
  } as any);
  assert.equal(tick?.passed, true, "'bestanden ✓' marked failed");
  const fail = sanitizeLernstudioGameResult({
    id: 'g5', setId: 's1', score: 8, maxScore: 10, accuracy: 80,
    passed: 'nicht erfolgreich', playedAt: Date.now(),
  } as any);
  assert.equal(fail?.passed, false, "'nicht erfolgreich' passed");
});

check('counters: x/×/تسبيحة/مرةً/+ forms survive normalize', () => {
  for (const form of ['1000x', '×1000', '1000 تسبيحة', '1000 مرةً', '1000+']) {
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
    { lastReadGlobal: '6236x', khatmas: '1' } as any).lastReadGlobal, 6236,
    "quran '6236x' reset — khatma position lost");
  const azkar = normalizeAzkarProgress(
    { date: '2026-12-21', morning: { 'm-al-ikhlas': '1000x' } } as any, '2026-12-21');
  assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, "azkar '1000x' dropped");
  assert.equal(shouldSendProgressCheckpoint({
    answeredCount: 10, totalQuestions: '1000x' as any, lastSyncedAnsweredCount: 0,
  }), true, "checkpoint total '1000x' collapsed");
});

check('verbs: governed preposition stripped, verb resolves', () => {
  assert.equal(getVerbByInfinitive('warten auf')?.infinitive, 'warten',
    "'warten auf' found nothing");
  assert.equal(getVerbByInfinitive('sich freuen über')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('sich freuen (über)')?.infinitive, 'sich freuen',
    "'sich freuen (über)' found nothing");
  assert.equal(getVerbByInfinitive('sich erinnern an')?.infinitive, 'sich erinnern');
  assert.equal(getVerbByInfinitive('denken an')?.infinitive, 'denken');
  assert.equal(getVerbByInfinitive('träumen von')?.infinitive, 'träumen');
  assert.equal(getVerbByInfinitive('sich interessieren für')?.infinitive, 'sich interessieren');
  assert.equal(conjugateGermanVerb('warten auf')?.ich, 'warte');
  assert.equal(conjugateGermanVerb('sich freuen über')?.ich, 'freue mich');
  // ß is never folded.
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: Arabic duals + hundreds compounds', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('Zahl', 'مائتان'), '200', 'مائتان got no badge');
  assert.equal(num('Zahl', 'مائتين'), '200');
  assert.equal(num('Zahl', 'ألفان'), '2000', 'ألفان got no badge');
  assert.equal(num('Zahl', 'ألفين'), '2000');
  assert.equal(num('Zahl', 'ثلاثمائة'), '300', 'ثلاثمائة got no badge');
  assert.equal(num('Zahl', 'خمسمائة'), '500');
  assert.equal(num('Zahl', 'تسعمائة'), '900');
  assert.equal(num('Zahl', 'كلب وقطة'), undefined);
});

check('worksheet title: bracket/numbered copy markers stripped', () => {
  assert.equal(stripCopySuffix('Set [Copy]'), 'Set');
  assert.equal(stripCopySuffix('Copy 2 of Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة ٢ من مجموعة'), 'مجموعة');
  assert.equal(stripCopySuffix('Copy the words'), 'Copy the words');
});

check('dictation deck: plural-ending / slash twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'Hund', arabic: 'كلب' },
    { id: '2', german: 'der Hund, -e', arabic: 'كلب' },
    { id: '3', german: 'Hund / Hunde', arabic: 'كلب' },
    { id: '4', german: 'Katze', arabic: 'قطة' },
    { id: '5', german: 'die Katze, -n', arabic: 'قطة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['Hund', 'Katze'],
    'same word dealt again with plural ending / slash plural');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
