// Review23 ROUND94 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R93: deadline adjective stack + المتفرد/einzigartige
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// سبعة/تمانية وتسعين إجابة صحيحة + German/durations/Prima gemacht du
// hast gewonnen (negations stay failed, victory >=60%); counters
// تسعة وتلاتين/تسعة وثلاثون مليارا ونصف/تريليونا + German/
// Arabic-Indic decimal across every duplicated parser (caps kept);
// verbs two-adjective object phrases die große rote Zwiebel schneiden/
// einen großen würzigen Kartoffeleintopf kochen/den großen langen Roman
// lesen verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والسادس والخمسون (+957)/siebenunddreißigtausendster
// badges; copy نسخة علمية/scientific copy bare+bracketed stripped,
// leading untouched; dictation twins schneiden/kochen/lesen once;
// grammar اختر الجواب الأبسط kin/Wähle die einfachste Antwort kin ->
// multiple_choice, matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round94Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المتفرد/einzigartige permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المتفرد للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي متفرد لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Einzigartige allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte einzigartige Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige einzigartige Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte einzige einzigartige Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible einzigartige date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد للتمارين يوم 31.02.2026 23:59')),
    'impossible المتفرد stack date rolled over');
});

check('game: سبعة/تمانية وتسعين إجابة/Prima gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('ستة وتسعين إجابة صحيحة')?.score, 96);
  assert.equal(score('سبعة وتسعين إجابة صحيحة')?.score, 97,
    "'سبعة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('سبعة وتسعون إجابة صحيحة')?.score, 97);
  assert.equal(score('تمانية وتسعين إجابة صحيحة')?.score, 98);
  assert.equal(score('ثمانية وتسعون إجابة صحيحة')?.score, 98);
  assert.equal(score('sechsundneunzig richtige Antworten')?.score, 96);
  assert.equal(score('siebenundneunzig richtige Antworten')?.score, 97);
  assert.equal(score('achtundneunzig richtige Antworten')?.score, 98);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ستة وتمانين دقيقة'), 5160);
  assert.equal(dur('سبعة وتمانين دقيقة'), 5220);
  assert.equal(dur('سبعة وثمانون دقيقة'), 5220);
  assert.equal(dur('تمانية وتمانين دقيقة'), 5280);
  assert.equal(dur('ثمانية وثمانون دقيقة'), 5280);
  assert.equal(dur('sechsundachtzig Minuten'), 5160);
  assert.equal(dur('siebenundachtzig Minuten'), 5220);
  assert.equal(dur('achtundachtzig Minuten'), 5280);
  for (const p of ['Prima gemacht du hast gewonnen', 'Prima gemacht! Du hast gewonnen', 'Prima gemacht, du hast bestanden', 'Prima gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Prima gemacht, du hast noch nicht gewonnen', 'Prima gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Prima gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Prima gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وتلاتين/تسعة وثلاثون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تمانية وتلاتين مليارا ونصف', 38500000000],
    ['تسعة وتلاتين مليارا ونصف', 39500000000],
    ['تسعة وثلاثون مليارا ونصف', 39500000000],
    ['neununddreißigeinhalb Milliarden', 39500000000],
    ['تسعة وتلاتين تريليونا', 39000000000000],
    ['تسعة وثلاثون تريليونا', 39000000000000],
    ['neununddreißig Billionen', 39000000000000],
    ['٣٨٫٥ مليار', 38500000000],
    ['٣٩٫٥ مليار', 39500000000],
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

check('verbs: die große rote Zwiebel schneiden/einen großen würzigen Kartoffeleintopf kochen/den großen langen Roman lesen', () => {
  assert.equal(getVerbByInfinitive('die rote Zwiebel schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen würzigen Kartoffeleintopf kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den langen Roman lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die große rote Zwiebel schneiden', 'schneiden'],
    ['die rote frische Zwiebel schneiden', 'schneiden'],
    ['einen großen würzigen Kartoffeleintopf kochen', 'kochen'],
    ['den großen langen Roman lesen', 'lesen'],
    ['den sehr langen spannenden Roman lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die große rote Zwiebel schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen großen würzigen Kartoffeleintopf kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den großen langen Roman lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die große rote Zwiebel schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die große rote Zwiebel schneiden' empty");
  assert.ok(searchVerbs('einen großen würzigen Kartoffeleintopf kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen großen würzigen Kartoffeleintopf kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسادس والخمسون (+957)/siebenunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والخامس والخمسون'), '955');
  assert.equal(num('sechsunddreißigtausendster'), '36000.');
  assert.equal(num('التسعمائة والسادس والخمسون'), '956', "'التسعمائة والسادس والخمسون' got no badge");
  assert.equal(num('التسعمائة والسابع والخمسون'), '957');
  assert.equal(num('siebenunddreißigtausendster'), '37000.');
  assert.equal(num('تسعة وتلاتين مليارا ونصف'), '39500000000');
  assert.equal(num('تسعة وثلاثون مليارا ونصف'), '39500000000');
  assert.equal(num('neununddreißigeinhalb Milliarden'), '39500000000');
  assert.equal(num('تسعة وتلاتين تريليونا'), '39000000000000');
  assert.equal(num('neununddreißig Billionen'), '39000000000000');
  assert.equal(num('٣٨٫٥ مليار'), '38500000000');
  assert.equal(num('٣٩٫٥ مليار'), '39500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة بحثية neighbor, نسخة علمية/scientific copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة بحثية'), 'Set');
  assert.equal(stripCopySuffix('Set research copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة علمية'), 'Set');
  assert.equal(stripCopySuffix('Set scientific copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة علمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [علمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {علمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «علمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (scientific copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة العلمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة علمية'), 'Set');
  assert.equal(stripCopySuffix('Scientific Copy lernen'), 'Scientific Copy lernen');
  assert.equal(stripCopySuffix('نسخة علمية Set'), 'نسخة علمية Set');
});

check('dictation deck: schneiden/kochen/lesen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die rote Zwiebel schneiden', arabic: 'يقطع البصلة الحمراء' },
    { id: '3', german: 'die große rote Zwiebel schneiden', arabic: 'يقطع البصلة الحمراء الكبيرة' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'einen würzigen Kartoffeleintopf kochen', arabic: 'يطبخ يخنة بطاطس متبلة' },
    { id: '6', german: 'einen großen würzigen Kartoffeleintopf kochen', arabic: 'يطبخ يخنة بطاطس متبلة كبيرة' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den großen langen Roman lesen', arabic: 'يقرأ الرواية الطويلة الكبيرة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Zwiebel/Kartoffeleintopf/Roman form');
});

check('grammar types: اختر الجواب الأبسط/Wähle die einfachste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبسط'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die einfachste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the correct answer'), 'fill_blank');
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
