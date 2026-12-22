// Review23 ROUND88 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R87: deadline آخر موعد وحيد نهائي لتسليم التمارين يوم/
// Einzige allerletzte Abgabefrist für die Übungen (+للتمرين/Übung/
// Hausaufgaben variants, impossible date stays NaN); results خمسة/ستة
// وتمانين إجابة صحيحة/Toll gemacht du hast gewonnen (neighbors;
// !/bestanden variants, negations stay failed, victory >=60%); counters
// تلاتة وتلاتين/ثلاثة وثلاثون مليارا ونصف/تريليونا/
// dreiunddreißigeinhalb Milliarden/dreiunddreißig Billionen/٢٩٫٥ مليار
// across every duplicated parser (caps kept); verbs die Paprika
// schneiden/einen Pudding kochen/den dicken Roman lesen + adjective
// phrases die frische Paprika/einen leckeren Pudding; numerals
// التسعمائة والرابع والأربعون (+945)/einunddreißigtausendster plus
// counter forms; copy نسخة تدريبية/training copy bare (+[تدريبية]/
// {تدريبية}/«تدريبية»/(training copy)); dictation schneiden/kochen/
// lesen new phrase twins (die Paprika/einen Pudding/den dicken Roman);
// grammar اختر الإجابة الأدق من بين الاختيارات/Wähle die genaueste
// Antwort. ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round88Teaching20261221.test.ts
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

check('deadline: آخر موعد وحيد نهائي لتسليم التمارين يوم/Einzige allerletzte Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R87.
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المنفرد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige letzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد وحيد نهائي لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد وحيد نهائي لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد وحيد نهائي لتسليم التمارين 21.12.2026 23:59',
    'Einzige allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد وحيد نهائي لتسليم التمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Einzige allerletzte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد وحيد نهائي لتسليم التمارين يوم 31.02.2026 23:59')),
    'impossible وحيد نهائي date rolled over');
});

check('game: خمسة/ستة وتمانين إجابة/Toll gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('تلاتة وتمانين إجابة صحيحة')?.score, 83);
  assert.equal(score('أربعة وتمانين إجابة صحيحة')?.score, 84);
  assert.equal(score('خمسة وتمانين إجابة صحيحة')?.score, 85,
    "'خمسة وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('خمسة وثمانون إجابة صحيحة')?.score, 85);
  assert.equal(score('ستة وتمانين إجابة صحيحة')?.score, 86,
    "'ستة وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('ستة وثمانون إجابة صحيحة')?.score, 86);
  assert.equal(score('fünfundachtzig richtige Antworten')?.score, 85);
  assert.equal(score('sechsundachtzig richtige Antworten')?.score, 86);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('سبعة وستين دقيقة'), 4020);
  assert.equal(dur('تمانية وستين دقيقة'), 4080);
  assert.equal(dur('تسعة وستين دقيقة'), 4140);
  assert.equal(dur('سبعين دقيقة'), 4200);
  assert.equal(dur('واحد وسبعين دقيقة'), 4260);
  assert.equal(dur('اتنين وسبعين دقيقة'), 4320);
  assert.equal(dur('neunundsechzig Minuten'), 4140);
  assert.equal(dur('siebzig Minuten'), 4200);
  for (const p of ['Toll gemacht du hast gewonnen', 'Toll gemacht! Du hast gewonnen', 'Toll gemacht, du hast bestanden', 'Toll gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Toll gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Toll gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Toll gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تلاتة وتلاتين/ثلاثة وثلاثون مليارا ونصف/تريليونا/٢٩٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['اتنين وتلاتين مليارا ونصف', 32500000000],
    ['تلاتة وتلاتين مليارا ونصف', 33500000000],
    ['ثلاثة وثلاثون مليارا ونصف', 33500000000],
    ['dreiunddreißigeinhalb Milliarden', 33500000000],
    ['تلاتة وتلاتين تريليونا', 33000000000000],
    ['ثلاثة وثلاثون تريليونا', 33000000000000],
    ['dreiunddreißig Billionen', 33000000000000],
    ['٢٩٫٥ مليار', 29500000000],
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

check('verbs: die Paprika schneiden/einen Pudding kochen/den dicken Roman lesen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die Tomaten schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen Reis kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den spannenden Roman lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die Paprika schneiden', 'schneiden'],
    ['die frische Paprika schneiden', 'schneiden'],
    ['einen Pudding kochen', 'kochen'],
    ['einen leckeren Pudding kochen', 'kochen'],
    ['den dicken Roman lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frische Paprika schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen leckeren Pudding kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den dicken Roman lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Paprika schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Paprika schneiden' empty");
  assert.ok(searchVerbs('einen leckeren Pudding kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen leckeren Pudding kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والرابع والأربعون (+945)/einunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثاني والأربعون'), '942');
  assert.equal(num('التسعمائة والثالث والأربعون'), '943');
  assert.equal(num('dreißigtausendster'), '30000.');
  assert.equal(num('التسعمائة والرابع والأربعون'), '944', "'التسعمائة والرابع والأربعون' got no badge");
  assert.equal(num('التسعمائة والخامس والأربعون'), '945');
  assert.equal(num('einunddreißigtausendster'), '31000.');
  assert.equal(num('تلاتة وتلاتين مليارا ونصف'), '33500000000');
  assert.equal(num('ثلاثة وثلاثون مليارا ونصف'), '33500000000');
  assert.equal(num('dreiunddreißigeinhalb Milliarden'), '33500000000');
  assert.equal(num('تلاتة وتلاتين تريليونا'), '33000000000000');
  assert.equal(num('dreiunddreißig Billionen'), '33000000000000');
  assert.equal(num('٢٩٫٥ مليار'), '29500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة عرضية neighbor, نسخة تدريبية/training copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة عرضية'), 'Set');
  assert.equal(stripCopySuffix('Set presentation copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة تدريبية'), 'Set');
  assert.equal(stripCopySuffix('Set training copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة تدريبية)'), 'Set');
  assert.equal(stripCopySuffix('Set [تدريبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {تدريبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «تدريبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (training copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة التدريبية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة تدريبية'), 'Set');
  assert.equal(stripCopySuffix('Training Copy lernen'), 'Training Copy lernen');
  assert.equal(stripCopySuffix('نسخة تدريبية Set'), 'نسخة تدريبية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die Paprika schneiden', arabic: 'يقطع الفلفل' },
    { id: '3', german: 'die frische Paprika schneiden', arabic: 'يقطع الفلفل الطازج' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'einen Pudding kochen', arabic: 'يطبخ بودينج' },
    { id: '6', german: 'einen leckeren Pudding kochen', arabic: 'يطبخ بودينج لذيذا' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den dicken Roman lesen', arabic: 'يقرأ الرواية السميكة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Paprika/Pudding/Roman form');
});

check('grammar types: اختر الإجابة الأدق من بين الاختيارات/Wähle die genaueste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächstliegende Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die genaueste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die genaueste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die genaueste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die genaueste Antwort'), 'multiple_choice');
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
