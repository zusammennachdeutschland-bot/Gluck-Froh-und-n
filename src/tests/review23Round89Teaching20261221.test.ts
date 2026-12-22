// Review23 ROUND89 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R88: deadline موعد التسليم النهائي الأوحد المنفرد للتمارين
// يوم/Einzige einzige Abgabefrist für die Übungen (+للتمرين/Übung/
// Hausaufgaben variants, impossible date stays NaN); results سبعة/تمانية
// وتمانين إجابة صحيحة/Stark gemacht du hast gewonnen (neighbors;
// !/bestanden variants, negations stay failed, victory >=60%); counters
// أربعة وتلاتين/أربعة وثلاثون مليارا ونصف/تريليونا/
// vierunddreißigeinhalb Milliarden/vierunddreißig Billionen/٣٠٫٥ مليار
// across every duplicated parser (caps kept); verbs die Möhren
// schneiden/einen Brei kochen/den alten Roman lesen + adjective phrases
// die frischen Möhren/einen leckeren Brei; numerals التسعمائة والسادس
// والأربعون (+947)/zweiunddreißigtausendster plus counter forms; copy
// نسخة تعليمية/educational copy bare (+[تعليمية]/{تعليمية}/«تعليمية»/
// (educational copy)); dictation schneiden/kochen/lesen new phrase twins
// (die Möhren/einen Brei/den alten Roman); grammar اختر الإجابة الأوضح
// من بين الاختيارات/Wähle die präziseste Antwort. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round89Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي الأوحد المنفرد للتمارين يوم/Einzige einzige Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R88.
  assert.equal(parseHomeworkDateMs('آخر موعد وحيد نهائي لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد المنفرد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد المنفرد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد المنفرد للتمارين 21.12.2026 23:59',
    'Einzige einzige Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige einzige Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige einzige Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige einzige Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige einzige Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد المنفرد للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige einzige Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Einzige einzige date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد المنفرد للتمارين يوم 31.02.2026 23:59')),
    'impossible الأوحد المنفرد date rolled over');
});

check('game: سبعة/تمانية وتمانين إجابة/Stark gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('خمسة وتمانين إجابة صحيحة')?.score, 85);
  assert.equal(score('ستة وتمانين إجابة صحيحة')?.score, 86);
  assert.equal(score('سبعة وتمانين إجابة صحيحة')?.score, 87,
    "'سبعة وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('سبعة وثمانون إجابة صحيحة')?.score, 87);
  assert.equal(score('تمانية وتمانين إجابة صحيحة')?.score, 88,
    "'تمانية وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('ثمانية وثمانون إجابة صحيحة')?.score, 88);
  assert.equal(score('siebenundachtzig richtige Antworten')?.score, 87);
  assert.equal(score('achtundachtzig richtige Antworten')?.score, 88);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تلاتة وسبعين دقيقة'), 4380);
  assert.equal(dur('أربعة وسبعين دقيقة'), 4440);
  assert.equal(dur('خمسة وسبعين دقيقة'), 4500);
  assert.equal(dur('ستة وسبعين دقيقة'), 4560);
  assert.equal(dur('سبعة وسبعين دقيقة'), 4620);
  assert.equal(dur('تمانية وسبعين دقيقة'), 4680);
  assert.equal(dur('einundsiebzig Minuten'), 4260);
  assert.equal(dur('zweiundsiebzig Minuten'), 4320);
  assert.equal(dur('dreiundsiebzig Minuten'), 4380);
  assert.equal(dur('vierundsiebzig Minuten'), 4440);
  for (const p of ['Stark gemacht du hast gewonnen', 'Stark gemacht! Du hast gewonnen', 'Stark gemacht, du hast bestanden', 'Stark gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Stark gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Stark gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Stark gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وتلاتين/أربعة وثلاثون مليارا ونصف/تريليونا/٣٠٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['تلاتة وتلاتين مليارا ونصف', 33500000000],
    ['أربعة وتلاتين مليارا ونصف', 34500000000],
    ['أربعة وثلاثون مليارا ونصف', 34500000000],
    ['vierunddreißigeinhalb Milliarden', 34500000000],
    ['أربعة وتلاتين تريليونا', 34000000000000],
    ['أربعة وثلاثون تريليونا', 34000000000000],
    ['vierunddreißig Billionen', 34000000000000],
    ['٣٠٫٥ مليار', 30500000000],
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

check('verbs: die Möhren schneiden/einen Brei kochen/den alten Roman lesen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die Paprika schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen Pudding kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den dicken Roman lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die Möhren schneiden', 'schneiden'],
    ['die frischen Möhren schneiden', 'schneiden'],
    ['einen Brei kochen', 'kochen'],
    ['einen leckeren Brei kochen', 'kochen'],
    ['den alten Roman lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frischen Möhren schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen leckeren Brei kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den alten Roman lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Möhren schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Möhren schneiden' empty");
  assert.ok(searchVerbs('einen leckeren Brei kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen leckeren Brei kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسادس والأربعون (+947)/zweiunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والرابع والأربعون'), '944');
  assert.equal(num('التسعمائة والخامس والأربعون'), '945');
  assert.equal(num('einunddreißigtausendster'), '31000.');
  assert.equal(num('التسعمائة والسادس والأربعون'), '946', "'التسعمائة والسادس والأربعون' got no badge");
  assert.equal(num('التسعمائة والسابع والأربعون'), '947');
  assert.equal(num('zweiunddreißigtausendster'), '32000.');
  assert.equal(num('أربعة وتلاتين مليارا ونصف'), '34500000000');
  assert.equal(num('أربعة وثلاثون مليارا ونصف'), '34500000000');
  assert.equal(num('vierunddreißigeinhalb Milliarden'), '34500000000');
  assert.equal(num('أربعة وتلاتين تريليونا'), '34000000000000');
  assert.equal(num('vierunddreißig Billionen'), '34000000000000');
  assert.equal(num('٣٠٫٥ مليار'), '30500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة تدريبية neighbor, نسخة تعليمية/educational copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة تدريبية'), 'Set');
  assert.equal(stripCopySuffix('Set training copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة تعليمية'), 'Set');
  assert.equal(stripCopySuffix('Set educational copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة تعليمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [تعليمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {تعليمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «تعليمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (educational copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة التعليمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة تعليمية'), 'Set');
  assert.equal(stripCopySuffix('Educational Copy lernen'), 'Educational Copy lernen');
  assert.equal(stripCopySuffix('نسخة تعليمية Set'), 'نسخة تعليمية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die Möhren schneiden', arabic: 'يقطع الجزر' },
    { id: '3', german: 'die frischen Möhren schneiden', arabic: 'يقطع الجزر الطازج' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'einen Brei kochen', arabic: 'يطبخ عصيدة' },
    { id: '6', german: 'einen leckeren Brei kochen', arabic: 'يطبخ عصيدة لذيذة' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den alten Roman lesen', arabic: 'يقرأ الرواية القديمة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Möhren/Brei/Roman form');
});

check('grammar types: اختر الإجابة الأوضح من بين الاختيارات/Wähle die präziseste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die genaueste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die präziseste Antwort'), 'multiple_choice');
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
