// Review23 ROUND55 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R54: deadline zu erledigen bis/Abzugeben bis/
// يتم التسليم قبل/آخر ميعاد للتسليم/Submission closes/Must be
// submitted by/bis spätestens/… spätestens suffix; game
// Punktestand:/8 إجابة صحيحة/8 questions correct/8/10 right/
// 3 von 5 Sternen, accuracy نسبة النجاح/الدقة/Genauigkeit/accuracy:,
// duration تسعون ثانية; counters مليون/مليونان/ثلاثة ملايين/
// eine Million/zwei Millionen/1 Million/مليار across every
// duplicated parser (caps respected); verbs sich die Hände
// waschen, principal parts with colon separator; numerals
// ein Vierzehntel/Sechzehntel/Millionstel, الثلثان/تسعة أعشار/
// المليون/الألف; copy نسخة أخرى من:/نسخة ثانية من:; dictation
// Hund masc./Katze fem./Kind neut., colon principal parts,
// sich die Hände waschen twin; grammar Lückensatz/إكمال الفراغ/
// Kreuze an/complete the sentence/صحح الجملة/إجابة مفتوحة.
// ß never folded; matching/true-false/star stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round55Teaching20261221.test.ts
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

check('deadline: zu erledigen bis/يتم التسليم قبل/Submission closes/spätestens', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'zu erledigen bis 21.12.2026 23:59', 'erledigen bis 21.12.2026 23:59',
    'Fertig bis 21.12.2026 23:59',
    'Hausaufgabe abgeben bis 21.12.2026 23:59',
    'Abzugeben bis 21.12.2026 23:59', 'Einzureichen bis 21.12.2026 23:59',
    'bis spätestens 21.12.2026 23:59',
    '21.12.2026 23:59 spätestens',
    'يتم التسليم قبل 21.12.2026 23:59',
    'يجب إرسال الواجب قبل 21.12.2026 23:59',
    'آخر ميعاد للتسليم 21.12.2026 23:59', 'ميعاد التسليم 21.12.2026 23:59',
    'آخر موعد للإرسال 21.12.2026 23:59', 'موعد الإرسال 21.12.2026 23:59',
    'ينتهي الإرسال 21.12.2026 23:59', 'تسليم الواجب قبل 21.12.2026 23:59',
    'يُرسل قبل 21.12.2026 23:59', 'آخر أجل للإرسال 21.12.2026 23:59',
    'Submission closes 21.12.2026 23:59', 'Closes on 21.12.2026 23:59',
    'Must be submitted by 21.12.2026 23:59',
    'To be submitted by 21.12.2026 23:59',
    'Deadline for submission: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('zu erledigen bis 21.12.2026'), '2026-12-21',
    "'zu erledigen bis …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('zu erledigen bis 31.02.2026 23:59')),
    'impossible zu-erledigen date rolled over');
});

check('game: Punktestand/إجابة صحيحة/questions correct/right/Sternen, labels', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['Punktestand: 8/10', 8, 10], ['8 إجابة صحيحة', 8, undefined],
    ['8 questions correct', 8, undefined], ['8/10 right', 8, 10],
    ['3 von 5 Sternen', 3, 5],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    if (max !== undefined) assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const a of ['نسبة النجاح 80%', 'الدقة: 80%', 'Genauigkeit: 80%', 'accuracy: 80%']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, 80, `'${a}' accuracy zeroed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعون ثانية'), 90, "'تسعون ثانية' dropped");
  assert.equal(dur('سبعون ثانية'), 70, "'سبعون ثانية' dropped");
});

check('counters: مليون/eine Million survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مليون', 1000000], ['مليونان', 2000000], ['مليونين', 2000000],
    ['ثلاثة ملايين', 3000000], ['خمسة ملايين', 5000000],
    ['عشرة ملايين', 10000000], ['مليون ومائة ألف', 1100000],
    ['eine Million', 1000000], ['zwei Millionen', 2000000],
    ['drei Millionen', 3000000], ['zehn Millionen', 10000000],
    ['Million', 1000000], ['1 Million', 1000000], ['2 Millionen', 2000000],
    ['مليار', 1000000000], ['eine Milliarde', 1000000000],
    ['zwei Milliarden', 2000000000],
  ];
  for (const [form, want] of forms) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      Math.min(want, 100000), `tasbih ${form} zeroed (100k cap)`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any, 10).points, Math.min(want, 1000000),
      `points ${form} reset (1M cap)`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, want, `game score ${form} zeroed`);
    assert.equal(normalizeQuranReadingState(
      { lastReadGlobal: form } as any).lastReadGlobal, 6236,
      `quran ${form} reset — khatma position lost (6236 cap)`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: sich die Hände waschen, colon principal parts', () => {
  assert.equal(getVerbByInfinitive('sich die Hände waschen')?.infinitive, 'sich waschen',
    "'sich die Hände waschen' found nothing");
  assert.equal(getVerbByInfinitive('sich das Gesicht waschen')?.infinitive, 'sich waschen');
  assert.equal(getVerbByInfinitive('gehen: ging, gegangen')?.infinitive, 'gehen',
    "'gehen: ging, gegangen' found nothing");
  assert.equal(getVerbByInfinitive('aufstehen: stand auf, aufgestanden')?.infinitive, 'aufstehen');
  assert.equal(conjugateGermanVerb('sich die Hände waschen')?.ich, 'wasche mich');
  assert.equal(conjugateGermanVerb('gehen: ging, gegangen')?.ich, 'gehe');
  assert.ok(searchVerbs('sich die Hände waschen').some((v) => v.infinitive === 'sich waschen'),
    "search 'sich die Hände waschen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: Vierzehntel/Millionstel, الثلثان/تسعة أعشار/المليون', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('ein Vierzehntel'), '1/14', "'ein Vierzehntel' got no badge");
  assert.equal(num('ein Sechzehntel'), '1/16');
  assert.equal(num('ein Millionstel'), '1/1000000');
  assert.equal(num('الثلثان'), '2/3');
  assert.equal(num('تسعة أعشار'), '9/10');
  assert.equal(num('المليون'), '1000000');
  assert.equal(num('الألف'), '1000');
  assert.equal(num('العشرة'), '10');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: نسخة أخرى من/نسخة ثانية من copy forms', () => {
  assert.equal(stripCopySuffix('نسخة أخرى من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة ثانية من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة أخرى من Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: masc/fem/neut, colon parts, Hände twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'der Hund', arabic: 'كلب' },
    { id: '2', german: 'Hund masc.', arabic: 'كلب' },
    { id: '3', german: 'die Katze', arabic: 'قطة' },
    { id: '4', german: 'Katze fem.', arabic: 'قطة' },
    { id: '5', german: 'das Kind', arabic: 'طفل' },
    { id: '6', german: 'Kind neut.', arabic: 'طفل' },
    { id: '7', german: 'gehen', arabic: 'يذهب' },
    { id: '8', german: 'gehen: ging, gegangen', arabic: 'يذهب' },
    { id: '9', german: 'sich waschen', arabic: 'يغتسل' },
    { id: '10', german: 'sich die Hände waschen', arabic: 'يغتسل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['der Hund', 'die Katze', 'das Kind', 'gehen', 'sich waschen'],
    'same word dealt again masc/colon/Hände form');
});

check('grammar types: Lückensatz/إكمال الفراغ/Kreuze an/صحح الجملة', () => {
  assert.equal(canonicalGrammarExerciseType('Lückensatz'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Satzlücke'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Wortlücke'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('إكمال الفراغ'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('املأ الفراغات'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze den Text'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('أكمل النص'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر من متعدد'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('choose the answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('pick the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Kreuze an'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ankreuzen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('sentence completion'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('complete the sentence'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Vervollständige den Satz'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('رتب الجملة'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Ordne den Satz'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('correct the sentence'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Verbessere den Satz'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('صحح الجملة'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('open answer'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('freie Antwort'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('إجابة مفتوحة'), 'short_answer');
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
