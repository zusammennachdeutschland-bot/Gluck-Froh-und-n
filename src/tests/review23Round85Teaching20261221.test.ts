// Review23 ROUND85 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R84: deadline موعد التسليم النهائي الأوحد للتمارين يوم/
// Einziger endgültiger Abgabetermin für die Übungen (+للتمرين/Übung
// variants); results تسعة وسبعون/تمانين إجابة صحيحة/Hurra gemacht du
// hast gewonnen (neighbors; !/bestanden variants, negations stay failed,
// victory >=60%); counters تلاتين مليارا ونصف/تلاتين تريليونا/
// dreißigeinhalb Milliarden/dreißig Billionen/٢٦٫٥ مليار across every
// duplicated parser (caps kept); verbs einen Salat schneiden/die Eier
// kochen + adjective phrases einen frischen Salat/die frischen Eier/
// das spannende Buch lesen; numerals التسعمائة والثامن والثلاثون/
// achtundzwanzigtausendster plus counter forms; copy نسخة كرنفالية/
// carnival copy bare (+[كرنفالية]/{كرنفالية}/«كرنفالية»/(carnival copy));
// dictation schneiden/kochen/lesen new phrase twins (einen frischen
// Salat/die frischen Eier/das spannende Buch); grammar اختر الإجابة
// الأسهل من بين الاختيارات/Wähle die unkomplizierteste Antwort. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round85Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي الأوحد للتمارين يوم/Einziger endgültiger Abgabetermin für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R84.
  assert.equal(parseHomeworkDateMs('آخر موعد نهائي أخير لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Endgültigster Abgabetermin für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد للتمارين 21.12.2026 23:59',
    'Einziger endgültiger Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Einziger endgültiger Abgabetermin für die Übung: 21.12.2026 23:59',
    'Einziger endgültiger Abgabetermin für die Hausaufgaben: 21.12.2026 23:59',
    'Only final deadline for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einziger endgültiger Abgabetermin für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einziger endgültiger Abgabetermin …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einziger endgültiger Abgabetermin für die Übungen: 31.02.2026 23:59')),
    'impossible Einziger endgültiger date rolled over');
});

check('game: تسعة وسبعون/تمانين إجابة/Hurra gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('سبعة وسبعون إجابة صحيحة')?.score, 77);
  assert.equal(score('تمانية وسبعون إجابة صحيحة')?.score, 78);
  assert.equal(score('تسعة وسبعون إجابة صحيحة')?.score, 79,
    "'تسعة وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('تسع وسبعون إجابة صحيحة')?.score, 79);
  assert.equal(score('تمانين إجابة صحيحة')?.score, 80,
    "'تمانين إجابة صحيحة' score zeroed");
  assert.equal(score('ثمانون إجابة صحيحة')?.score, 80);
  assert.equal(score('neunundsiebzig richtige Antworten')?.score, 79);
  assert.equal(score('achtzig richtige Antworten')?.score, 80);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('سبعة وخمسون دقيقة'), 3420);
  assert.equal(dur('تمانية وخمسون دقيقة'), 3480);
  assert.equal(dur('تسعة وخمسون دقيقة'), 3540);
  assert.equal(dur('ستين دقيقة'), 3600);
  for (const p of ['Hurra gemacht du hast gewonnen', 'Hurra gemacht! Du hast gewonnen', 'Hurra gemacht, du hast bestanden', 'Hurra gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Hurra gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Hurra gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Hurra gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تلاتين مليارا ونصف/تلاتين تريليونا/٢٦٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['تسعة وعشرون مليارا ونصف', 29500000000],
    ['تلاتين مليارا ونصف', 30500000000],
    ['dreißigeinhalb Milliarden', 30500000000],
    ['تلاتين تريليونا', 30000000000000],
    ['dreißig Billionen', 30000000000000],
    ['٢٦٫٥ مليار', 26500000000],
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
      { lastReadGlobal: form } as any).lastReadGlobal, Math.min(want, 6236),
      `quran ${form} reset — khatma position lost (6236 cap)`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: einen Salat schneiden/die Eier kochen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen Kuchen schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('die Kartoffeln kochen')?.infinitive, 'kochen');
  for (const [v, want] of [
    ['einen Salat schneiden', 'schneiden'],
    ['einen frischen Salat schneiden', 'schneiden'],
    ['die Eier kochen', 'kochen'],
    ['die frischen Eier kochen', 'kochen'],
    ['das spannende Buch lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen frischen Salat schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('die frischen Eier kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('das spannende Buch lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen Salat schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'einen Salat schneiden' empty");
  assert.ok(searchVerbs('die frischen Eier kochen').some((v) => v.infinitive === 'kochen'),
    "search 'die frischen Eier kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثامن والثلاثون/achtundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والسادس والثلاثون'), '936');
  assert.equal(num('siebenundzwanzigtausendster'), '27000.');
  assert.equal(num('التسعمائة والثامن والثلاثون'), '938', "'التسعمائة والثامن والثلاثون' got no badge");
  assert.equal(num('التسعمائة والتاسع والثلاثون'), '939');
  assert.equal(num('achtundzwanzigtausendster'), '28000.');
  assert.equal(num('تلاتين مليارا ونصف'), '30500000000');
  assert.equal(num('dreißigeinhalb Milliarden'), '30500000000');
  assert.equal(num('تلاتين تريليونا'), '30000000000000');
  assert.equal(num('dreißig Billionen'), '30000000000000');
  assert.equal(num('٢٦٫٥ مليار'), '26500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مهرجانية neighbor, نسخة كرنفالية/carnival copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة مهرجانية'), 'Set');
  assert.equal(stripCopySuffix('Set festival copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كرنفالية'), 'Set');
  assert.equal(stripCopySuffix('Set carnival copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة كرنفالية)'), 'Set');
  assert.equal(stripCopySuffix('Set [كرنفالية]'), 'Set');
  assert.equal(stripCopySuffix('Set {كرنفالية}'), 'Set');
  assert.equal(stripCopySuffix('Set «كرنفالية»'), 'Set');
  assert.equal(stripCopySuffix('Set (carnival copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الكرنفالية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة كرنفالية'), 'Set');
  assert.equal(stripCopySuffix('Carnival Copy lernen'), 'Carnival Copy lernen');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'einen frischen Salat schneiden', arabic: 'يقطع سلطة طازجة' },
    { id: '3', german: 'kochen', arabic: 'يطبخ' },
    { id: '4', german: 'die frischen Eier kochen', arabic: 'يطبخ البيض الطازج' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'das spannende Buch lesen', arabic: 'يقرأ الكتاب المشوق' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Salat/Eier/Buch form');
});

check('grammar types: اختر الإجابة الأسهل من بين الاختيارات/Wähle die unkomplizierteste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسهل من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die unkomplizierteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die unkomplizierteste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die unkomplizierteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die unkomplizierteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the correct answer'), 'fill_blank');
  // Integrator partials stay partial: no matching/true-false type exists.
  assert.equal(canonicalGrammarExerciseType('matching'), null);
  assert.equal(canonicalGrammarExerciseType('true_false'), null);
  assert.equal(canonicalGrammarExerciseType('Zuordnung'), null);
  assert.equal(canonicalGrammarExerciseType('Verbinde die Sätze'), null);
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
