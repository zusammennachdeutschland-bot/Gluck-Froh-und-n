// Review23 ROUND84 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R83: deadline آخر موعد نهائي أخير لتسليم التمارين يوم/
// Endgültigster Abgabetermin für die Übungen (+للتمرين/Übung variants);
// results سبعة/تمانية وسبعون إجابة صحيحة/Yay gemacht du hast gewonnen
// (neighbors; !/bestanden variants, negations stay failed, victory
// >=60%); counters تسعة وعشرون مليارا ونصف/تسعة وعشرون تريليونا/
// neunundzwanzigeinhalb Milliarden/neunundzwanzig Billionen/٢٥٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Kuchen
// schneiden/die Kartoffeln kochen + adjective phrases einen leckeren
// Kuchen/die frischen Kartoffeln/die kurze Geschichte lesen; numerals
// التسعمائة والسادس والثلاثون/siebenundzwanzigtausendster plus counter
// forms; copy نسخة مهرجانية/festival copy bare (+[مهرجانية]/
// {مهرجانية}/«مهرجانية»/(festival copy)); dictation schneiden/
// kochen/lesen new phrase twins (einen leckeren Kuchen/die frischen
// Kartoffeln/die kurze Geschichte); grammar اختر الجواب الأبسط من بين
// الاختيارات (R83 neighbor)/Wähle die leichteste Antwort. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round84Teaching20261221.test.ts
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

check('deadline: آخر موعد نهائي أخير لتسليم التمارين يوم/Endgültigster Abgabetermin für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R83.
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأخير للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Allerletzter Abgabetermin für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد نهائي أخير لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أخير لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أخير لتسليم التمارين 21.12.2026 23:59',
    'Endgültigster Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Endgültigster Abgabetermin für die Übung: 21.12.2026 23:59',
    'Endgültigster Abgabetermin für die Hausaufgaben: 21.12.2026 23:59',
    'Most final deadline for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Endgültigster Abgabetermin für die Übungen: 21.12.2026'), '2026-12-21',
    "'Endgültigster Abgabetermin …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Endgültigster Abgabetermin für die Übungen: 31.02.2026 23:59')),
    'impossible Endgültigster date rolled over');
});

check('game: سبعة/تمانية وسبعون إجابة/Yay gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('خمسة وسبعون إجابة صحيحة')?.score, 75);
  assert.equal(score('ستة وسبعون إجابة صحيحة')?.score, 76);
  assert.equal(score('سبعة وسبعون إجابة صحيحة')?.score, 77,
    "'سبعة وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('سبع وسبعون إجابة صحيحة')?.score, 77);
  assert.equal(score('تمانية وسبعون إجابة صحيحة')?.score, 78,
    "'تمانية وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('ثمانية وسبعون إجابة صحيحة')?.score, 78);
  assert.equal(score('siebenundsiebzig richtige Antworten')?.score, 77);
  assert.equal(score('achtundsiebzig richtige Antworten')?.score, 78);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تلاتة وخمسون دقيقة'), 3180);
  assert.equal(dur('أربعة وخمسون دقيقة'), 3240);
  assert.equal(dur('خمسة وخمسون دقيقة'), 3300);
  assert.equal(dur('ستة وخمسون دقيقة'), 3360);
  for (const p of ['Yay gemacht du hast gewonnen', 'Yay gemacht! Du hast gewonnen', 'Yay gemacht, du hast bestanden', 'Yay gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Yay gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Yay gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Yay gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وعشرون مليارا ونصف/تسعة وعشرون تريليونا/٢٥٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['تمانية وعشرون مليارا ونصف', 28500000000],
    ['تسعة وعشرون مليارا ونصف', 29500000000],
    ['neunundzwanzigeinhalb Milliarden', 29500000000],
    ['تسعة وعشرون تريليونا', 29000000000000],
    ['neunundzwanzig Billionen', 29000000000000],
    ['٢٥٫٥ مليار', 25500000000],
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

check('verbs: einen Kuchen schneiden/die Kartoffeln kochen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen roten Apfel schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('die heiße Suppe kochen')?.infinitive, 'kochen');
  for (const [v, want] of [
    ['einen Kuchen schneiden', 'schneiden'],
    ['einen leckeren Kuchen schneiden', 'schneiden'],
    ['die Kartoffeln kochen', 'kochen'],
    ['die frischen Kartoffeln kochen', 'kochen'],
    ['die kurze Geschichte lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen leckeren Kuchen schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('die frischen Kartoffeln kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('die kurze Geschichte lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen Kuchen schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'einen Kuchen schneiden' empty");
  assert.ok(searchVerbs('die frischen Kartoffeln kochen').some((v) => v.infinitive === 'kochen'),
    "search 'die frischen Kartoffeln kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسادس والثلاثون/siebenundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والرابع والثلاثون'), '934');
  assert.equal(num('sechsundzwanzigtausendster'), '26000.');
  assert.equal(num('التسعمائة والسادس والثلاثون'), '936', "'التسعمائة والسادس والثلاثون' got no badge");
  assert.equal(num('التسعمائة والسابع والثلاثون'), '937');
  assert.equal(num('siebenundzwanzigtausendster'), '27000.');
  assert.equal(num('تسعة وعشرون مليارا ونصف'), '29500000000');
  assert.equal(num('neunundzwanzigeinhalb Milliarden'), '29500000000');
  assert.equal(num('تسعة وعشرون تريليونا'), '29000000000000');
  assert.equal(num('neunundzwanzig Billionen'), '29000000000000');
  assert.equal(num('٢٥٫٥ مليار'), '25500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة احتفالية neighbor, نسخة مهرجانية/festival copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة احتفالية'), 'Set');
  assert.equal(stripCopySuffix('Set celebration copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مهرجانية'), 'Set');
  assert.equal(stripCopySuffix('Set festival copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مهرجانية)'), 'Set');
  assert.equal(stripCopySuffix('Set [مهرجانية]'), 'Set');
  assert.equal(stripCopySuffix('Set {مهرجانية}'), 'Set');
  assert.equal(stripCopySuffix('Set «مهرجانية»'), 'Set');
  assert.equal(stripCopySuffix('Set (festival copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المهرجانية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مهرجانية'), 'Set');
  assert.equal(stripCopySuffix('Festival Copy lernen'), 'Festival Copy lernen');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'einen leckeren Kuchen schneiden', arabic: 'يقطع كعكة لذيذة' },
    { id: '3', german: 'kochen', arabic: 'يطبخ' },
    { id: '4', german: 'die frischen Kartoffeln kochen', arabic: 'يطبخ البطاطس الطازجة' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'die kurze Geschichte lesen', arabic: 'يقرأ القصة القصيرة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Kuchen/Kartoffeln/Geschichte form');
});

check('grammar types: اختر الجواب الأبسط من بين الاختيارات neighbor/Wähle die leichteste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die leichteste Antwort'), 'multiple_choice');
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
