// Review23 ROUND92 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R91: deadline آخر موعد نهائي أوحد وحيد لتسليم التمارين
// يوم/Einzige allerallerallerletzte Abgabefrist für die Übungen
// (+للتمرين/Übung/Hausaufgaben variants, impossible date stays NaN);
// results تلاتة/أربعة وتسعين إجابة صحيحة/Gut gemacht du hast gewonnen
// (neighbors; !/bestanden variants, negations stay failed, victory >=60%);
// counters سبعة وتلاتين/سبعة وثلاثون مليارا ونصف/تريليونا/
// siebenunddreißigeinhalb Milliarden/siebenunddreißig Billionen/٣٣٫٥ مليار
// across every duplicated parser (caps kept); verbs die Kartoffel
// schneiden/einen Gemüseeintopf kochen/den dicken Krimi lesen + adjective
// phrases die frische Kartoffel/einen leckeren Gemüseeintopf; numerals
// التسعمائة والثاني والخمسون (+953)/fünfunddreißigtausendster plus counter
// forms; copy نسخة أكاديمية/academic copy bare (+[أكاديمية]/{أكاديمية}/
// «أكاديمية»/(academic copy)); dictation schneiden/kochen/lesen new phrase
// twins (die Kartoffel/einen Gemüseeintopf/den dicken Krimi); grammar
// اختر الجواب الأدق (bare kin)/Wähle die beste Antwort. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round92Teaching20261221.test.ts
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

check('deadline: آخر موعد نهائي أوحد وحيد لتسليم التمارين يوم/Einzige allerallerallerletzte Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerallerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد نهائي أوحد وحيد لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد لتسليم التمارين 21.12.2026 23:59',
    'Einzige allerallerallerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerallerallerletzte Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerallerallerletzte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerallerallerletzte Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerallerallerletzte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد نهائي أوحد وحيد لتسليم التمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerallerallerletzte Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible allerallerallerletzte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد نهائي أوحد وحيد لتسليم التمارين يوم 31.02.2026 23:59')),
    'impossible أوحد وحيد date rolled over');
});

check('game: تلاتة/أربعة وتسعين إجابة/Gut gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('اتنين وتسعين إجابة صحيحة')?.score, 92);
  assert.equal(score('تلاتة وتسعين إجابة صحيحة')?.score, 93,
    "'تلاتة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('ثلاثة وتسعون إجابة صحيحة')?.score, 93);
  assert.equal(score('أربعة وتسعين إجابة صحيحة')?.score, 94);
  assert.equal(score('أربعة وتسعون إجابة صحيحة')?.score, 94);
  assert.equal(score('zweiundneunzig richtige Antworten')?.score, 92);
  assert.equal(score('dreiundneunzig richtige Antworten')?.score, 93);
  assert.equal(score('vierundneunzig richtige Antworten')?.score, 94);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('اتنين وتمانين دقيقة'), 4920);
  assert.equal(dur('تلاتة وتمانين دقيقة'), 4980);
  assert.equal(dur('ثلاثة وثمانون دقيقة'), 4980);
  assert.equal(dur('أربعة وتمانين دقيقة'), 5040);
  assert.equal(dur('أربعة وثمانون دقيقة'), 5040);
  assert.equal(dur('zweiundachtzig Minuten'), 4920);
  assert.equal(dur('dreiundachtzig Minuten'), 4980);
  assert.equal(dur('vierundachtzig Minuten'), 5040);
  for (const p of ['Gut gemacht du hast gewonnen', 'Gut gemacht! Du hast gewonnen', 'Gut gemacht, du hast bestanden', 'Gut gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Gut gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Gut gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Gut gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وتلاتين/سبعة وثلاثون مليارا ونصف/تريليونا/٣٣٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وتلاتين مليارا ونصف', 36500000000],
    ['سبعة وتلاتين مليارا ونصف', 37500000000],
    ['سبعة وثلاثون مليارا ونصف', 37500000000],
    ['siebenunddreißigeinhalb Milliarden', 37500000000],
    ['سبعة وتلاتين تريليونا', 37000000000000],
    ['سبعة وثلاثون تريليونا', 37000000000000],
    ['siebenunddreißig Billionen', 37000000000000],
    ['٣٣٫٥ مليار', 33500000000],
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

check('verbs: die Kartoffel schneiden/einen Gemüseeintopf kochen/den dicken Krimi lesen, adjective phrases new', () => {
  assert.equal(getVerbByInfinitive('die Aubergine schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('eine Linsensuppe kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den kurzen Roman lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die Kartoffel schneiden', 'schneiden'],
    ['die frische Kartoffel schneiden', 'schneiden'],
    ['einen Gemüseeintopf kochen', 'kochen'],
    ['einen leckeren Gemüseeintopf kochen', 'kochen'],
    ['den dicken Krimi lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frische Kartoffel schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('einen leckeren Gemüseeintopf kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den dicken Krimi lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Kartoffel schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Kartoffel schneiden' empty");
  assert.ok(searchVerbs('einen leckeren Gemüseeintopf kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen leckeren Gemüseeintopf kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثاني والخمسون (+953)/fünfunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والخمسون'), '950');
  assert.equal(num('التسعمائة والحادي والخمسون'), '951');
  assert.equal(num('vierunddreißigtausendster'), '34000.');
  assert.equal(num('التسعمائة والثاني والخمسون'), '952', "'التسعمائة والثاني والخمسون' got no badge");
  assert.equal(num('التسعمائة والثالث والخمسون'), '953');
  assert.equal(num('fünfunddreißigtausendster'), '35000.');
  assert.equal(num('سبعة وتلاتين مليارا ونصف'), '37500000000');
  assert.equal(num('سبعة وثلاثون مليارا ونصف'), '37500000000');
  assert.equal(num('siebenunddreißigeinhalb Milliarden'), '37500000000');
  assert.equal(num('سبعة وتلاتين تريليونا'), '37000000000000');
  assert.equal(num('siebenunddreißig Billionen'), '37000000000000');
  assert.equal(num('٣٣٫٥ مليار'), '33500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة جامعية neighbor, نسخة أكاديمية/academic copy bare new', () => {
  assert.equal(stripCopySuffix('Set نسخة جامعية'), 'Set');
  assert.equal(stripCopySuffix('Set university copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أكاديمية'), 'Set');
  assert.equal(stripCopySuffix('Set academic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة أكاديمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [أكاديمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {أكاديمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «أكاديمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (academic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الأكاديمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة أكاديمية'), 'Set');
  assert.equal(stripCopySuffix('Academic Copy lernen'), 'Academic Copy lernen');
  assert.equal(stripCopySuffix('نسخة أكاديمية Set'), 'نسخة أكاديمية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die Kartoffel schneiden', arabic: 'يقطع البطاطس' },
    { id: '3', german: 'die frische Kartoffel schneiden', arabic: 'يقطع البطاطس الطازجة' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'einen Gemüseeintopf kochen', arabic: 'يطبخ يخنة خضار' },
    { id: '6', german: 'einen leckeren Gemüseeintopf kochen', arabic: 'يطبخ يخنة خضار لذيذة' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den dicken Krimi lesen', arabic: 'يقرأ الرواية البوليسية السميكة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Kartoffel/Gemüseeintopf/Krimi form');
});

check('grammar types: اختر الجواب الأدق/Wähle die beste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtigste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die beste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die beste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die beste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die beste Antwort'), 'multiple_choice');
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
