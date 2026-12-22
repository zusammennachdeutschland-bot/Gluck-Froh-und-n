// Review23 ROUND87 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R86: deadline موعد التسليم النهائي المنفرد للتمارين يوم/
// Einzige letzte Abgabefrist für die Übungen (+للتمرين/Übung/Hausaufgaben
// variants, impossible date stays NaN); results تلاتة وتمانين/أربعة
// وتمانين إجابة صحيحة/Bravo gemacht du hast gewonnen (neighbors;
// !/bestanden variants, negations stay failed, victory >=60%); counters
// اتنين وتلاتين/اثنان وثلاثون مليارا ونصف/تريليونا/
// zweiunddreißigeinhalb Milliarden/zweiunddreißig Billionen/٢٨٫٥ مليار
// across every duplicated parser (caps kept); verbs die Tomaten
// schneiden/einen Reis kochen + adjective phrases die frischen Tomaten/
// einen frischen Reis/den spannenden Roman lesen; numerals التسعمائة
// والثاني والأربعون (+943)/dreißigtausendster plus counter forms; copy
// نسخة عرضية/presentation copy bare (+[عرضية]/{عرضية}/«عرضية»/
// (presentation copy)); dictation schneiden/kochen/lesen new phrase
// twins (die frischen Tomaten/einen frischen Reis/den spannenden Roman);
// grammar اختر الإجابة الأقرب من بين الاختيارات/Wähle die
// nächstliegende Antwort. ß never folded; matching/true-false stay
// partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round87Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي المنفرد للتمارين يوم/Einzige letzte Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R86.
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الوحيد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige endgültige Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي المنفرد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي المنفرد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي المنفرد للتمارين 21.12.2026 23:59',
    'Einzige letzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige letzte Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige letzte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige letzte Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige letzte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي المنفرد للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige letzte Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Einzige letzte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي المنفرد للتمارين يوم 31.02.2026 23:59')),
    'impossible المنفرد date rolled over');
});

check('game: تلاتة/أربعة وتمانين إجابة/Bravo gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('واحد وتمانين إجابة صحيحة')?.score, 81);
  assert.equal(score('اتنين وتمانين إجابة صحيحة')?.score, 82);
  assert.equal(score('تلاتة وتمانين إجابة صحيحة')?.score, 83,
    "'تلاتة وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('ثلاثة وثمانون إجابة صحيحة')?.score, 83);
  assert.equal(score('أربعة وتمانين إجابة صحيحة')?.score, 84,
    "'أربعة وتمانين إجابة صحيحة' score zeroed");
  assert.equal(score('أربعة وثمانون إجابة صحيحة')?.score, 84);
  assert.equal(score('dreiundachtzig richtige Antworten')?.score, 83);
  assert.equal(score('vierundachtzig richtige Antworten')?.score, 84);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تلاتة وستين دقيقة'), 3780);
  assert.equal(dur('أربعة وستين دقيقة'), 3840);
  assert.equal(dur('خمسة وستين دقيقة'), 3900);
  assert.equal(dur('ستة وستين دقيقة'), 3960);
  assert.equal(dur('سبعة وستين دقيقة'), 4020);
  assert.equal(dur('تمانية وستين دقيقة'), 4080);
  assert.equal(dur('fünfundsechzig Minuten'), 3900);
  assert.equal(dur('sechsundsechzig Minuten'), 3960);
  for (const p of ['Bravo gemacht du hast gewonnen', 'Bravo gemacht! Du hast gewonnen', 'Bravo gemacht, du hast bestanden', 'Bravo gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Bravo gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Bravo gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Bravo gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اتنين وتلاتين/اثنان وثلاثون مليارا ونصف/تريليونا/٢٨٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['واحد وتلاتين مليارا ونصف', 31500000000],
    ['اتنين وتلاتين مليارا ونصف', 32500000000],
    ['اثنان وثلاثون مليارا ونصف', 32500000000],
    ['zweiunddreißigeinhalb Milliarden', 32500000000],
    ['اتنين وتلاتين تريليونا', 32000000000000],
    ['اثنان وثلاثون تريليونا', 32000000000000],
    ['zweiunddreißig Billionen', 32000000000000],
    ['٢٨٫٥ مليار', 28500000000],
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

check('verbs: die Tomaten schneiden/einen Reis kochen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die Zwiebeln schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen Fisch kochen')?.infinitive, 'kochen');
  for (const [v, want] of [
    ['die Tomaten schneiden', 'schneiden'],
    ['die frischen Tomaten schneiden', 'schneiden'],
    ['einen Reis kochen', 'kochen'],
    ['einen frischen Reis kochen', 'kochen'],
    ['den spannenden Roman lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frischen Tomaten schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen frischen Reis kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den spannenden Roman lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Tomaten schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Tomaten schneiden' empty");
  assert.ok(searchVerbs('einen frischen Reis kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen frischen Reis kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثاني والأربعون (+943)/dreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والأربعون'), '940');
  assert.equal(num('التسعمائة والواحد والأربعون'), '941');
  assert.equal(num('neunundzwanzigtausendster'), '29000.');
  assert.equal(num('التسعمائة والثاني والأربعون'), '942', "'التسعمائة والثاني والأربعون' got no badge");
  assert.equal(num('التسعمائة والثالث والأربعون'), '943');
  assert.equal(num('dreißigtausendster'), '30000.');
  assert.equal(num('اتنين وتلاتين مليارا ونصف'), '32500000000');
  assert.equal(num('اثنان وثلاثون مليارا ونصف'), '32500000000');
  assert.equal(num('zweiunddreißigeinhalb Milliarden'), '32500000000');
  assert.equal(num('اتنين وتلاتين تريليونا'), '32000000000000');
  assert.equal(num('zweiunddreißig Billionen'), '32000000000000');
  assert.equal(num('٢٨٫٥ مليار'), '28500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة استعراضية neighbor, نسخة عرضية/presentation copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة استعراضية'), 'Set');
  assert.equal(stripCopySuffix('Set show copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة عرضية'), 'Set');
  assert.equal(stripCopySuffix('Set presentation copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة عرضية)'), 'Set');
  assert.equal(stripCopySuffix('Set [عرضية]'), 'Set');
  assert.equal(stripCopySuffix('Set {عرضية}'), 'Set');
  assert.equal(stripCopySuffix('Set «عرضية»'), 'Set');
  assert.equal(stripCopySuffix('Set (presentation copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة العرضية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة عرضية'), 'Set');
  assert.equal(stripCopySuffix('Presentation Copy lernen'), 'Presentation Copy lernen');
  assert.equal(stripCopySuffix('نسخة عرضية Set'), 'نسخة عرضية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die frischen Tomaten schneiden', arabic: 'يقطع الطماطم الطازجة' },
    { id: '3', german: 'kochen', arabic: 'يطبخ' },
    { id: '4', german: 'einen frischen Reis kochen', arabic: 'يطبخ أرزا طازجا' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'den spannenden Roman lesen', arabic: 'يقرأ الرواية المشوقة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Tomaten/Reis/Roman form');
});

check('grammar types: اختر الإجابة الأقرب من بين الاختيارات/Wähle die nächstliegende Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنسب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächstliegende Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächstliegende Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächstliegende Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die naechstliegende Antwort'), 'multiple_choice');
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
