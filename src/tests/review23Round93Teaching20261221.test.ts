// Review23 ROUND93 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R92: deadline موعد التسليم النهائي + adjective stack
// (الأوحد الوحيد الفريد/فريد kin)/Einzige allerletzte einzige
// Abgabefrist kin (+Übung/Hausaufgaben, permutations, impossible NaN);
// results خمسة/ستة وتسعين إجابة صحيحة + German/durations/Schön gemacht
// du hast gewonnen (negations stay failed, victory >=60%); counters
// تمانية وتلاتين/ثمانية وثلاثون مليارا ونصف/تريليونا + German/
// Arabic-Indic decimal across every duplicated parser (caps kept);
// verbs die Süßkartoffel schneiden/einen Linseneintopf kochen/den
// spannenden Krimi lesen verbEngine/worksheet/dictation, ß not folded;
// numerals التسعمائة والرابع والخمسون (+955)/sechsunddreißigtausendster
// badges; copy نسخة بحثية/research copy bare+bracketed stripped,
// leading untouched; dictation twins schneiden/kochen/lesen once;
// grammar اختر الجواب الأوضح kin/Wähle die klarste Antwort kin ->
// multiple_choice, matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round93Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack/Einzige allerletzte einzige Abgabefrist', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('آخر موعد نهائي أوحد وحيد لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerallerallerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الفريد للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي فريد لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Einzige einzige allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte einzige Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte einzige Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible allerletzte einzige date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد للتمارين يوم 31.02.2026 23:59')),
    'impossible الفريد stack date rolled over');
});

check('game: خمسة/ستة وتسعين إجابة/Schön gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('أربعة وتسعين إجابة صحيحة')?.score, 94);
  assert.equal(score('خمسة وتسعين إجابة صحيحة')?.score, 95,
    "'خمسة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('خمسة وتسعون إجابة صحيحة')?.score, 95);
  assert.equal(score('ستة وتسعين إجابة صحيحة')?.score, 96);
  assert.equal(score('ستة وتسعون إجابة صحيحة')?.score, 96);
  assert.equal(score('vierundneunzig richtige Antworten')?.score, 94);
  assert.equal(score('fünfundneunzig richtige Antworten')?.score, 95);
  assert.equal(score('sechsundneunzig richtige Antworten')?.score, 96);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('أربعة وتمانين دقيقة'), 5040);
  assert.equal(dur('خمسة وتمانين دقيقة'), 5100);
  assert.equal(dur('خمسة وثمانون دقيقة'), 5100);
  assert.equal(dur('ستة وتمانين دقيقة'), 5160);
  assert.equal(dur('ستة وثمانون دقيقة'), 5160);
  assert.equal(dur('vierundachtzig Minuten'), 5040);
  assert.equal(dur('fünfundachtzig Minuten'), 5100);
  assert.equal(dur('sechsundachtzig Minuten'), 5160);
  for (const p of ['Schön gemacht du hast gewonnen', 'Schön gemacht! Du hast gewonnen', 'Schön gemacht, du hast bestanden', 'Schön gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Schön gemacht, du hast noch nicht gewonnen', 'Schön gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Schön gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Schön gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تمانية وتلاتين/ثمانية وثلاثون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وتلاتين مليارا ونصف', 37500000000],
    ['تمانية وتلاتين مليارا ونصف', 38500000000],
    ['ثمانية وثلاثون مليارا ونصف', 38500000000],
    ['achtunddreißigeinhalb Milliarden', 38500000000],
    ['تمانية وتلاتين تريليونا', 38000000000000],
    ['ثمانية وثلاثون تريليونا', 38000000000000],
    ['achtunddreißig Billionen', 38000000000000],
    ['٣٤٫٥ مليار', 34500000000],
    ['٣٨٫٥ مليار', 38500000000],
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

check('verbs: die Süßkartoffel schneiden/einen Linseneintopf kochen/den spannenden Krimi lesen', () => {
  assert.equal(getVerbByInfinitive('die Kartoffel schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen Gemüseeintopf kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den dicken Krimi lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die Süßkartoffel schneiden', 'schneiden'],
    ['die frische Süßkartoffel schneiden', 'schneiden'],
    ['einen Linseneintopf kochen', 'kochen'],
    ['einen leckeren Linseneintopf kochen', 'kochen'],
    ['den spannenden Krimi lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frische Süßkartoffel schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen leckeren Linseneintopf kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den spannenden Krimi lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Süßkartoffel schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Süßkartoffel schneiden' empty");
  assert.ok(searchVerbs('einen leckeren Linseneintopf kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen leckeren Linseneintopf kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والرابع والخمسون (+955)/sechsunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثالث والخمسون'), '953');
  assert.equal(num('fünfunddreißigtausendster'), '35000.');
  assert.equal(num('التسعمائة والرابع والخمسون'), '954', "'التسعمائة والرابع والخمسون' got no badge");
  assert.equal(num('التسعمائة والخامس والخمسون'), '955');
  assert.equal(num('sechsunddreißigtausendster'), '36000.');
  assert.equal(num('تمانية وتلاتين مليارا ونصف'), '38500000000');
  assert.equal(num('ثمانية وثلاثون مليارا ونصف'), '38500000000');
  assert.equal(num('achtunddreißigeinhalb Milliarden'), '38500000000');
  assert.equal(num('تمانية وتلاتين تريليونا'), '38000000000000');
  assert.equal(num('achtunddreißig Billionen'), '38000000000000');
  assert.equal(num('٣٤٫٥ مليار'), '34500000000');
  assert.equal(num('٣٨٫٥ مليار'), '38500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة أكاديمية neighbor, نسخة بحثية/research copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة أكاديمية'), 'Set');
  assert.equal(stripCopySuffix('Set academic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بحثية'), 'Set');
  assert.equal(stripCopySuffix('Set research copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة بحثية)'), 'Set');
  assert.equal(stripCopySuffix('Set [بحثية]'), 'Set');
  assert.equal(stripCopySuffix('Set {بحثية}'), 'Set');
  assert.equal(stripCopySuffix('Set «بحثية»'), 'Set');
  assert.equal(stripCopySuffix('Set (research copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة البحثية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة بحثية'), 'Set');
  assert.equal(stripCopySuffix('Research Copy lernen'), 'Research Copy lernen');
  assert.equal(stripCopySuffix('نسخة بحثية Set'), 'نسخة بحثية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die Süßkartoffel schneiden', arabic: 'يقطع البطاطا الحلوة' },
    { id: '3', german: 'die frische Süßkartoffel schneiden', arabic: 'يقطع البطاطا الحلوة الطازجة' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'einen Linseneintopf kochen', arabic: 'يطبخ يخنة عدس' },
    { id: '6', german: 'einen leckeren Linseneintopf kochen', arabic: 'يطبخ يخنة عدس لذيذة' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den spannenden Krimi lesen', arabic: 'يقرأ الرواية البوليسية المشوقة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Süßkartoffel/Linseneintopf/Krimi form');
});

check('grammar types: اختر الجواب الأوضح/Wähle die klarste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die beste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die klarste Antwort'), 'multiple_choice');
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
