// Review23 ROUND90 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R89: deadline آخر موعد نهائي أوحد منفرد لتسليم التمارين
// يوم/Allereinzigste Abgabefrist für die Übungen (+للتمرين/Übung/
// Hausaufgaben variants, impossible date stays NaN); results تسعة
// وتمانين/تسعين إجابة صحيحة/Cool gemacht du hast gewonnen (neighbors;
// !/bestanden variants, negations stay failed, victory >=60%); counters
// خمسة وتلاتين/خمسة وثلاثون مليارا ونصف/تريليونا/
// fünfunddreißigeinhalb Milliarden/fünfunddreißig Billionen/٣١٫٥ مليار
// across every duplicated parser (caps kept); verbs die Zucchini
// schneiden/einen Eintopf kochen/den neuen Roman lesen + adjective
// phrases die frische Zucchini/einen leckeren Eintopf; numerals
// التسعمائة والثامن والأربعون (+949)/dreiunddreißigtausendster plus
// counter forms; copy نسخة مدرسية/school copy bare (+[مدرسية]/{مدرسية}/
// «مدرسية»/(school copy)); dictation schneiden/kochen/lesen new phrase
// twins (die Zucchini/einen Eintopf/den neuen Roman); grammar اختر
// الإجابة الأقرب (bare/الجواب)/Wähle die zutreffendste Antwort. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round90Teaching20261221.test.ts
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

check('deadline: آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم/Allereinzigste Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R89/R88.
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد المنفرد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige einzige Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('آخر موعد وحيد نهائي لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد منفرد لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد منفرد لتسليم التمارين 21.12.2026 23:59',
    'Allereinzigste Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allereinzigste Abgabefrist für die Übung: 21.12.2026 23:59',
    'Allereinzigste Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Allereinzigste Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Allereinzigste Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Allereinzigste Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Allereinzigste date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم 31.02.2026 23:59')),
    'impossible أوحد منفرد date rolled over');
});

check('game: تسعة وتمانين/تسعين إجابة/Cool gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('سبعة وتمانين إجابة صحيحة')?.score, 87);
  assert.equal(score('تمانية وتمانين إجابة صحيحة')?.score, 88);
  assert.equal(score('تسعة وتمانين إجابة صحيحة')?.score, 89,
    "'تسعة وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('تسعة وثمانون إجابة صحيحة')?.score, 89);
  assert.equal(score('تسعين إجابة صحيحة')?.score, 90);
  assert.equal(score('تسعون إجابة صحيحة')?.score, 90);
  assert.equal(score('neunundachtzig richtige Antworten')?.score, 89);
  assert.equal(score('neunzig richtige Antworten')?.score, 90);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('سبعة وسبعين دقيقة'), 4620);
  assert.equal(dur('تمانية وسبعين دقيقة'), 4680);
  assert.equal(dur('تسعة وسبعين دقيقة'), 4740);
  assert.equal(dur('تسعة وسبعون دقيقة'), 4740);
  assert.equal(dur('تمانين دقيقة'), 4800);
  assert.equal(dur('ثمانون دقيقة'), 4800);
  assert.equal(dur('fünfundsiebzig Minuten'), 4500);
  assert.equal(dur('sechsundsiebzig Minuten'), 4560);
  assert.equal(dur('siebenundsiebzig Minuten'), 4620);
  assert.equal(dur('achtundsiebzig Minuten'), 4680);
  assert.equal(dur('neunundsiebzig Minuten'), 4740);
  assert.equal(dur('achtzig Minuten'), 4800);
  for (const p of ['Cool gemacht du hast gewonnen', 'Cool gemacht! Du hast gewonnen', 'Cool gemacht, du hast bestanden', 'Cool gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Cool gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Cool gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Cool gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وتلاتين/خمسة وثلاثون مليارا ونصف/تريليونا/٣١٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['أربعة وتلاتين مليارا ونصف', 34500000000],
    ['خمسة وتلاتين مليارا ونصف', 35500000000],
    ['خمسة وثلاثون مليارا ونصف', 35500000000],
    ['fünfunddreißigeinhalb Milliarden', 35500000000],
    ['خمسة وتلاتين تريليونا', 35000000000000],
    ['خمسة وثلاثون تريليونا', 35000000000000],
    ['fünfunddreißig Billionen', 35000000000000],
    ['٣١٫٥ مليار', 31500000000],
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

check('verbs: die Zucchini schneiden/einen Eintopf kochen/den neuen Roman lesen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die Möhren schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen Brei kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den alten Roman lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die Zucchini schneiden', 'schneiden'],
    ['die frische Zucchini schneiden', 'schneiden'],
    ['einen Eintopf kochen', 'kochen'],
    ['einen leckeren Eintopf kochen', 'kochen'],
    ['den neuen Roman lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frische Zucchini schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen leckeren Eintopf kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den neuen Roman lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Zucchini schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Zucchini schneiden' empty");
  assert.ok(searchVerbs('einen leckeren Eintopf kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen leckeren Eintopf kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثامن والأربعون (+949)/dreiunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والسادس والأربعون'), '946');
  assert.equal(num('التسعمائة والسابع والأربعون'), '947');
  assert.equal(num('zweiunddreißigtausendster'), '32000.');
  assert.equal(num('التسعمائة والثامن والأربعون'), '948', "'التسعمائة والثامن والأربعون' got no badge");
  assert.equal(num('التسعمائة والتاسع والأربعون'), '949');
  assert.equal(num('dreiunddreißigtausendster'), '33000.');
  assert.equal(num('خمسة وتلاتين مليارا ونصف'), '35500000000');
  assert.equal(num('خمسة وثلاثون مليارا ونصف'), '35500000000');
  assert.equal(num('fünfunddreißigeinhalb Milliarden'), '35500000000');
  assert.equal(num('خمسة وتلاتين تريليونا'), '35000000000000');
  assert.equal(num('fünfunddreißig Billionen'), '35000000000000');
  assert.equal(num('٣١٫٥ مليار'), '31500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة تعليمية neighbor, نسخة مدرسية/school copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة تعليمية'), 'Set');
  assert.equal(stripCopySuffix('Set educational copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مدرسية'), 'Set');
  assert.equal(stripCopySuffix('Set school copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مدرسية)'), 'Set');
  assert.equal(stripCopySuffix('Set [مدرسية]'), 'Set');
  assert.equal(stripCopySuffix('Set {مدرسية}'), 'Set');
  assert.equal(stripCopySuffix('Set «مدرسية»'), 'Set');
  assert.equal(stripCopySuffix('Set (school copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المدرسية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مدرسية'), 'Set');
  assert.equal(stripCopySuffix('School Copy lernen'), 'School Copy lernen');
  assert.equal(stripCopySuffix('نسخة مدرسية Set'), 'نسخة مدرسية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die Zucchini schneiden', arabic: 'يقطع الكوسة' },
    { id: '3', german: 'die frische Zucchini schneiden', arabic: 'يقطع الكوسة الطازجة' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'einen Eintopf kochen', arabic: 'يطبخ يخنة' },
    { id: '6', german: 'einen leckeren Eintopf kochen', arabic: 'يطبخ يخنة لذيذة' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den neuen Roman lesen', arabic: 'يقرأ الرواية الجديدة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Zucchini/Eintopf/Roman form');
});

check('grammar types: اختر الإجابة الأقرب/Wähle die zutreffendste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die zutreffendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die zutreffendste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die zutreffendste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die zutreffendste Antwort'), 'multiple_choice');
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
