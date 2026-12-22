// Review23 ROUND86 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R85: deadline موعد التسليم النهائي الوحيد للتمارين يوم/
// Einzige endgültige Abgabefrist für die Übungen/Only final deadline
// (+للتمرين/Übung/Hausaufgaben variants, impossible date stays NaN);
// results واحد وتمانين/اتنين وتمانين إجابة صحيحة/Juhu gemacht du hast
// gewonnen (neighbors; !/bestanden variants, negations stay failed,
// victory >=60%); counters واحد وتلاتين/واحد وثلاثون مليارا ونصف/
// تريليونا/einunddreißigeinhalb Milliarden/einunddreißig Billionen/
// ٢٧٫٥ مليار across every duplicated parser (caps kept); verbs einen
// Fisch kochen/die Zwiebeln schneiden + adjective phrases einen
// frischen Fisch/die frischen Zwiebeln/den langen Brief lesen;
// numerals التسعمائة والأربعون (+941)/neunundzwanzigtausendster plus
// counter forms; copy نسخة استعراضية/show copy bare
// (+[استعراضية]/{استعراضية}/«استعراضية»/(show copy)); dictation
// kochen/schneiden/lesen new phrase twins (einen frischen Fisch/die
// frischen Zwiebeln/den langen Brief); grammar اختر الإجابة الأنسب من
// بين الاختيارات/Wähle die passendste Antwort. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round86Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي الوحيد للتمارين يوم/Einzige endgültige Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R85.
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einziger endgültiger Abgabetermin für die Übungen: 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Only final deadline for submitting the exercises: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الوحيد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الوحيد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الوحيد للتمارين 21.12.2026 23:59',
    'Einzige endgültige Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige endgültige Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige endgültige Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Only final deadline for the exercises: 21.12.2026 23:59',
    'Only final deadline for submitting the homework: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige endgültige Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige endgültige Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الوحيد للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige endgültige Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Einzige endgültige date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الوحيد للتمارين يوم 31.02.2026 23:59')),
    'impossible الوحيد date rolled over');
});

check('game: واحد وتمانين/اتنين وتمانين إجابة/Juhu gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('تسعة وسبعون إجابة صحيحة')?.score, 79);
  assert.equal(score('تمانين إجابة صحيحة')?.score, 80);
  assert.equal(score('واحد وتمانين إجابة صحيحة')?.score, 81,
    "'واحد وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('واحد وثمانون إجابة صحيحة')?.score, 81);
  assert.equal(score('اتنين وتمانين إجابة صحيحة')?.score, 82,
    "'اتنين وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('اثنان وثمانون إجابة صحيحة')?.score, 82);
  assert.equal(score('einundachtzig richtige Antworten')?.score, 81);
  assert.equal(score('zweiundachtzig richtige Antworten')?.score, 82);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعة وخمسون دقيقة'), 3540);
  assert.equal(dur('ستين دقيقة'), 3600);
  assert.equal(dur('واحد وستين دقيقة'), 3660);
  assert.equal(dur('اتنين وستين دقيقة'), 3720);
  assert.equal(dur('تلاتة وستين دقيقة'), 3780);
  assert.equal(dur('أربعة وستين دقيقة'), 3840);
  assert.equal(dur('einundsechzig Minuten'), 3660);
  assert.equal(dur('zweiundsechzig Minuten'), 3720);
  for (const p of ['Juhu gemacht du hast gewonnen', 'Juhu gemacht! Du hast gewonnen', 'Juhu gemacht, du hast bestanden', 'Juhu gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Juhu gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Juhu gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Juhu gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وتلاتين/واحد وثلاثون مليارا ونصف/تريليونا/٢٧٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['تلاتين مليارا ونصف', 30500000000],
    ['واحد وتلاتين مليارا ونصف', 31500000000],
    ['واحد وثلاثون مليارا ونصف', 31500000000],
    ['einunddreißigeinhalb Milliarden', 31500000000],
    ['واحد وتلاتين تريليونا', 31000000000000],
    ['واحد وثلاثون تريليونا', 31000000000000],
    ['einunddreißig Billionen', 31000000000000],
    ['٢٧٫٥ مليار', 27500000000],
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

check('verbs: einen Fisch kochen/die Zwiebeln schneiden, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen Salat schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('die Eier kochen')?.infinitive, 'kochen');
  for (const [v, want] of [
    ['einen Fisch kochen', 'kochen'],
    ['einen frischen Fisch kochen', 'kochen'],
    ['die Zwiebeln schneiden', 'schneiden'],
    ['die frischen Zwiebeln schneiden', 'schneiden'],
    ['den langen Brief lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen frischen Fisch kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('die frischen Zwiebeln schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('den langen Brief lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen Fisch kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen Fisch kochen' empty");
  assert.ok(searchVerbs('die frischen Zwiebeln schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die frischen Zwiebeln schneiden' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والأربعون (+941)/neunundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثامن والثلاثون'), '938');
  assert.equal(num('التسعمائة والتاسع والثلاثون'), '939');
  assert.equal(num('achtundzwanzigtausendster'), '28000.');
  assert.equal(num('التسعمائة والأربعون'), '940', "'التسعمائة والأربعون' got no badge");
  assert.equal(num('التسعمائة والواحد والأربعون'), '941');
  assert.equal(num('neunundzwanzigtausendster'), '29000.');
  assert.equal(num('واحد وتلاتين مليارا ونصف'), '31500000000');
  assert.equal(num('واحد وثلاثون مليارا ونصف'), '31500000000');
  assert.equal(num('einunddreißigeinhalb Milliarden'), '31500000000');
  assert.equal(num('واحد وتلاتين تريليونا'), '31000000000000');
  assert.equal(num('einunddreißig Billionen'), '31000000000000');
  assert.equal(num('٢٧٫٥ مليار'), '27500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة كرنفالية neighbor, نسخة استعراضية/show copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة كرنفالية'), 'Set');
  assert.equal(stripCopySuffix('Set carnival copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة استعراضية'), 'Set');
  assert.equal(stripCopySuffix('Set show copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة استعراضية)'), 'Set');
  assert.equal(stripCopySuffix('Set [استعراضية]'), 'Set');
  assert.equal(stripCopySuffix('Set {استعراضية}'), 'Set');
  assert.equal(stripCopySuffix('Set «استعراضية»'), 'Set');
  assert.equal(stripCopySuffix('Set (show copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الاستعراضية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة استعراضية'), 'Set');
  assert.equal(stripCopySuffix('Show Copy lernen'), 'Show Copy lernen');
  assert.equal(stripCopySuffix('نسخة استعراضية Set'), 'نسخة استعراضية Set');
});

check('dictation deck: kochen/schneiden/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kochen', arabic: 'يطبخ' },
    { id: '2', german: 'einen frischen Fisch kochen', arabic: 'يطبخ سمكة طازجة' },
    { id: '3', german: 'schneiden', arabic: 'يقطع' },
    { id: '4', german: 'die frischen Zwiebeln schneiden', arabic: 'يقطع البصل الطازج' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'den langen Brief lesen', arabic: 'يقرأ الخطاب الطويل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kochen', 'schneiden', 'lesen'],
    'same word dealt again Fisch/Zwiebeln/Brief form');
});

check('grammar types: اختر الإجابة الأنسب من بين الاختيارات/Wähle die passendste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسهل من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die unkomplizierteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنسب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die passendste Antwort'), 'multiple_choice');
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
