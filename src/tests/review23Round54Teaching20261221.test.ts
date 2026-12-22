// Review23 ROUND54 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R53: deadline Fälligkeit/Anmeldeschluss/Bitte bis …
// abgeben/Abgabe spätestens am/letzter Termin/ينتهي التسليم/
// يغلق التسليم/آخر أجل/المهلة حتى/Submit no later than/Due by/
// by midnight; game 8/10 korrekt/8 Antworten richtig/النقاط:/
// نقاطك:/Gesamtpunktzahl/8 Treffer, accuracy ثمانون في المئة/80 vH,
// passed super gemacht/success (negations stay failed), durations
// ثلث ساعة/خمسة عشر دقيقة/دقيقتين ونص; counters ثلاثة عشر ألفا/
// خمسة عشر ألفا/مائة ألف/عشرة آلاف وخمسمائة/ألف ومائتان/
// dreizehntausend/hunderttausend/tausendfünfhundert/
// zehntausendfünfhundert across every duplicated parser; verbs
// sich etwas merken/wünschen, principal parts with / — | separators;
// numerals ein Dreizehntel/Fünfzehntel/Tausendstel, المائة/النصف,
// خمسة أثمان/سبعة أعشار; copy نسخة 2 من:/نسخة رقم 2 من:/
// Copy #2:/Kopie Nr. 2:/Set (Copy #2); dictation Hund [m]/
// Katze f/Kind n bracket & no-dot gender twins;
// grammar Satzbildung/Bilde Sätze/Ordne die Wörter/إعادة ترتيب الجمل/
// Korrigiere den Satz/Ergänze die Lücken/أكمل الفراغات/free answer/
// Multiple Choice Frage/Ankreuzaufgabe.
// ß never folded; matching/true-false/star stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round54Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { normalizeTasbih } from '../services/worship/tasbih';
import { normalizeQuranReadingState } from '../services/worship/quranService';
import { normalizeAzkarProgress } from '../services/worship/azkarProgress';
import { restoreGamificationStateFromSnapshot } from '../shared/homeworkGamification';
import { shouldSendProgressCheckpoint } from '../shared/homeworkCheckpointSync';
import { getVerbByInfinitive, searchVerbs } from '../shared/verbEngine';
import { buildDictationDeck } from '../shared/germanDictation';
import { conjugateGermanVerb, extractNumeralForItem, stripCopySuffix } from '../shared/lernstudioWorksheetBuilder';
import { canonicalGrammarExerciseType } from '../shared/grammarEngine';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('deadline: Fälligkeit/Bitte bis abgeben/ينتهي التسليم/no later than', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Fälligkeit: 21.12.2026 23:59', 'Anmeldeschluss: 21.12.2026 23:59',
    'Bitte bis 21.12.2026 23:59 abgeben',
    'Bitte bis zum 21.12.2026 23:59 einreichen',
    'Abgabe spätestens am 21.12.2026 23:59',
    'letzter Termin: 21.12.2026 23:59',
    'ينتهي التسليم 21.12.2026 23:59', 'يغلق التسليم 21.12.2026 23:59',
    'آخر أجل للتسليم 21.12.2026 23:59', 'المهلة حتى 21.12.2026 23:59',
    'تنتهي المهلة 21.12.2026 23:59', 'ينتهي في 21.12.2026 23:59',
    'Submit no later than 21.12.2026 23:59',
    'Hand in no later than 21.12.2026 23:59',
    'Due by 21.12.2026 23:59',
    '21.12.2026 by midnight',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Fälligkeit: 21.12.2026'), '2026-12-21',
    "'Fälligkeit: …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Fälligkeit: 31.02.2026 23:59')),
    'impossible Fälligkeit date rolled over');
});

check('game: korrekt/النقاط/Gesamtpunktzahl/Treffer, في المئة, durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['8/10 korrekt', 8, 10], ['8 Antworten richtig', 8, undefined],
    ['8 richtig beantwortet', 8, undefined],
    ['النقاط: 8/10', 8, 10], ['نقاطك: 8/10', 8, 10],
    ['Gesamtpunktzahl 8/10', 8, 10],
    ['8 Treffer', 8, undefined], ['8 von 10 Treffern', 8, 10],
    ['3 Sterne von 5', 3, 5],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    if (max !== undefined) assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const [a, want] of [['ثمانون في المئة', 80], ['80 vH', 80]] as const) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, want, `'${a}' accuracy zeroed`);
  }
  for (const passed of ['super gemacht', 'success']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['nicht super gemacht', 'no success']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ثلث ساعة'), 1200, "'ثلث ساعة' dropped");
  assert.equal(dur('خمسة عشر دقيقة'), 900, "'خمسة عشر دقيقة' dropped");
  assert.equal(dur('دقيقتين ونص'), 150, "'دقيقتين ونص' dropped");
});

check('counters: ثلاثة عشر ألفا/dreizehntausend survive every parser', () => {
  const forms: Array<[string, number]> = [
    ['ثلاثة عشر ألفا', 13000], ['خمسة عشر ألفا', 15000],
    ['مائة ألف', 100000], ['مئة ألف', 100000],
    ['عشرة آلاف وخمسمائة', 10500], ['ألف ومائتان', 1200],
    ['ألفا ومائة', 1100],
    ['dreizehntausend', 13000], ['fünfzehntausend', 15000],
    ['hunderttausend', 100000], ['einhunderttausend', 100000],
    ['tausendfünfhundert', 1500], ['zehntausendfünfhundert', 10500],
  ];
  for (const [form, want] of forms) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      want, `tasbih ${form} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any, 10).points, want, `points ${form} reset`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, want, `game score ${form} zeroed`);
    assert.equal(normalizeQuranReadingState(
      { lastReadGlobal: form } as any).lastReadGlobal, Math.min(want, 6236),
      `quran ${form} reset — khatma position lost (6236 = total ayahs cap)`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: sich etwas merken, principal parts / — | separators', () => {
  assert.equal(getVerbByInfinitive('sich etwas merken')?.infinitive, 'sich merken',
    "'sich etwas merken' found nothing");
  assert.equal(getVerbByInfinitive('sich etwas wünschen')?.infinitive, 'wünschen');
  assert.equal(getVerbByInfinitive('gehen / ging / gegangen')?.infinitive, 'gehen',
    "'gehen / ging / gegangen' found nothing");
  assert.equal(getVerbByInfinitive('aufstehen — stand auf — aufgestanden')?.infinitive, 'aufstehen');
  assert.equal(getVerbByInfinitive('lesen | las | gelesen')?.infinitive, 'lesen');
  assert.equal(conjugateGermanVerb('sich etwas merken')?.ich, 'merke mich');
  assert.equal(conjugateGermanVerb('gehen / ging / gegangen')?.ich, 'gehe');
  assert.ok(searchVerbs('sich etwas merken').some((v) => v.infinitive === 'sich merken'),
    "search 'sich etwas merken' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: Dreizehntel/Tausendstel, المائة/النصف/أثمان', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('ein Dreizehntel'), '1/13', "'ein Dreizehntel' got no badge");
  assert.equal(num('ein Fünfzehntel'), '1/15');
  assert.equal(num('ein Tausendstel'), '1/1000');
  assert.equal(num('المائة'), '100.');
  assert.equal(num('النصف'), '1/2');
  assert.equal(num('خمسة أثمان'), '5/8');
  assert.equal(num('سبعة أعشار'), '7/10');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: نسخة 2 من/Copy #2/Kopie Nr. 2 copy forms', () => {
  assert.equal(stripCopySuffix('نسخة 2 من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة رقم 2 من: Set'), 'Set');
  assert.equal(stripCopySuffix('Copy #2: Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie Nr. 2: Set'), 'Set');
  assert.equal(stripCopySuffix('Set (Copy #2)'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: plural shorthand/gender-abbrev twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'der Hund', arabic: 'كلب' },
    { id: '2', german: 'Hund, -e', arabic: 'كلب' },
    { id: '3', german: 'Hund [m]', arabic: 'كلب' },
    { id: '4', german: 'die Katze', arabic: 'قطة' },
    { id: '5', german: 'Katze f', arabic: 'قطة' },
    { id: '6', german: 'das Kind', arabic: 'طفل' },
    { id: '7', german: 'Kind n', arabic: 'طفل' },
    { id: '8', german: 'Kind [n]', arabic: 'طفل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['der Hund', 'die Katze', 'das Kind'],
    'same noun dealt again plural-shorthand/gender-abbrev');
});

check('grammar types: Satzbildung/Ordne die Wörter/أكمل الفراغات/Ankreuz', () => {
  assert.equal(canonicalGrammarExerciseType('Satzbildung'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Bilde Sätze'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Ordne die Wörter'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('إعادة ترتيب الجمل'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Korrigiere den Satz'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücken'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('أكمل الفراغات'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('free answer'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('Multiple Choice Frage'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ankreuzaufgabe'), 'multiple_choice');
  // Integrator partials stay partial: no matching/true-false type exists.
  assert.equal(canonicalGrammarExerciseType('matching'), null);
  assert.equal(canonicalGrammarExerciseType('true_false'), null);
  assert.equal(canonicalGrammarExerciseType('Zuordnung'), null);
  assert.equal(canonicalGrammarExerciseType('richtig oder falsch'), null);
  assert.equal(canonicalGrammarExerciseType('صح أم خطأ'), null);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
