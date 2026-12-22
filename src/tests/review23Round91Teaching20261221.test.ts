// Review23 ROUND91 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R90: deadline موعد التسليم النهائي الأوحد الوحيد للتمارين
// يوم/Einzige allerallerletzte Abgabefrist für die Übungen (+للتمرين/Übung/
// Hausaufgaben variants, impossible date stays NaN); results واحد وتسعين/
// اتنين وتسعين إجابة صحيحة/Fein gemacht du hast gewonnen (neighbors;
// !/bestanden variants, negations stay failed, victory >=60%); counters
// ستة وتلاتين/ستة وثلاثون مليارا ونصف/تريليونا/
// sechsunddreißigeinhalb Milliarden/sechsunddreißig Billionen/٣٢٫٥ مليار
// across every duplicated parser (caps kept); verbs die Aubergine
// schneiden/eine Linsensuppe kochen/den kurzen Roman lesen + adjective
// phrases die frische Aubergine/eine leckere Linsensuppe; numerals
// التسعمائة والخمسون (+951)/vierunddreißigtausendster plus counter forms;
// copy نسخة جامعية/university copy bare (+[جامعية]/{جامعية}/«جامعية»/
// (university copy)); dictation schneiden/kochen/lesen new phrase twins
// (die Aubergine/eine Linsensuppe/den kurzen Roman); grammar اختر الجواب
// الأقرب (bare kin)/Wähle die richtigste Antwort. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round91Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي الأوحد الوحيد للتمارين يوم/Einzige allerallerletzte Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Allereinzigste Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد للتمارين 21.12.2026 23:59',
    'Einzige allerallerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerallerletzte Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerallerletzte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerallerletzte Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerallerletzte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerallerletzte Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible allerallerletzte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد للتمارين يوم 31.02.2026 23:59')),
    'impossible الأوحد الوحيد date rolled over');
});

check('game: واحد وتسعين/اتنين وتسعين إجابة/Fein gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('تسعة وتمانين إجابة صحيحة')?.score, 89);
  assert.equal(score('تسعين إجابة صحيحة')?.score, 90);
  assert.equal(score('واحد وتسعين إجابة صحيحة')?.score, 91,
    "'واحد وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('واحد وتسعون إجابة صحيحة')?.score, 91);
  assert.equal(score('اتنين وتسعين إجابة صحيحة')?.score, 92);
  assert.equal(score('اثنان وتسعون إجابة صحيحة')?.score, 92);
  assert.equal(score('neunzig richtige Antworten')?.score, 90);
  assert.equal(score('einundneunzig richtige Antworten')?.score, 91);
  assert.equal(score('zweiundneunzig richtige Antworten')?.score, 92);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعة وسبعين دقيقة'), 4740);
  assert.equal(dur('تمانين دقيقة'), 4800);
  assert.equal(dur('واحد وتمانين دقيقة'), 4860);
  assert.equal(dur('واحد وثمانون دقيقة'), 4860);
  assert.equal(dur('اتنين وتمانين دقيقة'), 4920);
  assert.equal(dur('اثنان وثمانون دقيقة'), 4920);
  assert.equal(dur('neunundsiebzig Minuten'), 4740);
  assert.equal(dur('achtzig Minuten'), 4800);
  assert.equal(dur('einundachtzig Minuten'), 4860);
  assert.equal(dur('zweiundachtzig Minuten'), 4920);
  for (const p of ['Fein gemacht du hast gewonnen', 'Fein gemacht! Du hast gewonnen', 'Fein gemacht, du hast bestanden', 'Fein gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Fein gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Fein gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Fein gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وتلاتين/ستة وثلاثون مليارا ونصف/تريليونا/٣٢٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وتلاتين مليارا ونصف', 35500000000],
    ['ستة وتلاتين مليارا ونصف', 36500000000],
    ['ستة وثلاثون مليارا ونصف', 36500000000],
    ['sechsunddreißigeinhalb Milliarden', 36500000000],
    ['ستة وتلاتين تريليونا', 36000000000000],
    ['ستة وثلاثون تريليونا', 36000000000000],
    ['sechsunddreißig Billionen', 36000000000000],
    ['٣٢٫٥ مليار', 32500000000],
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

check('verbs: die Aubergine schneiden/eine Linsensuppe kochen/den kurzen Roman lesen, adjective phrases new', () => {
  assert.equal(getVerbByInfinitive('die Zucchini schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('einen Eintopf kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('den neuen Roman lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['die Aubergine schneiden', 'schneiden'],
    ['die frische Aubergine schneiden', 'schneiden'],
    ['eine Linsensuppe kochen', 'kochen'],
    ['eine leckere Linsensuppe kochen', 'kochen'],
    ['den kurzen Roman lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die frische Aubergine schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('eine leckere Linsensuppe kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('den kurzen Roman lesen')?.ich, 'lese');
  assert.ok(searchVerbs('die Aubergine schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'die Aubergine schneiden' empty");
  assert.ok(searchVerbs('eine leckere Linsensuppe kochen').some((v) => v.infinitive === 'kochen'),
    "search 'eine leckere Linsensuppe kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والخمسون (+951)/vierunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثامن والأربعون'), '948');
  assert.equal(num('التسعمائة والتاسع والأربعون'), '949');
  assert.equal(num('dreiunddreißigtausendster'), '33000.');
  assert.equal(num('التسعمائة والخمسون'), '950', "'التسعمائة والخمسون' got no badge");
  assert.equal(num('التسعمائة والحادي والخمسون'), '951');
  assert.equal(num('vierunddreißigtausendster'), '34000.');
  assert.equal(num('ستة وتلاتين مليارا ونصف'), '36500000000');
  assert.equal(num('ستة وثلاثون مليارا ونصف'), '36500000000');
  assert.equal(num('sechsunddreißigeinhalb Milliarden'), '36500000000');
  assert.equal(num('ستة وتلاتين تريليونا'), '36000000000000');
  assert.equal(num('sechsunddreißig Billionen'), '36000000000000');
  assert.equal(num('٣٢٫٥ مليار'), '32500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مدرسية neighbor, نسخة جامعية/university copy bare new', () => {
  assert.equal(stripCopySuffix('Set نسخة مدرسية'), 'Set');
  assert.equal(stripCopySuffix('Set school copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة جامعية'), 'Set');
  assert.equal(stripCopySuffix('Set university copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة جامعية)'), 'Set');
  assert.equal(stripCopySuffix('Set [جامعية]'), 'Set');
  assert.equal(stripCopySuffix('Set {جامعية}'), 'Set');
  assert.equal(stripCopySuffix('Set «جامعية»'), 'Set');
  assert.equal(stripCopySuffix('Set (university copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الجامعية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة جامعية'), 'Set');
  assert.equal(stripCopySuffix('University Copy lernen'), 'University Copy lernen');
  assert.equal(stripCopySuffix('نسخة جامعية Set'), 'نسخة جامعية Set');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'die Aubergine schneiden', arabic: 'يقطع الباذنجان' },
    { id: '3', german: 'die frische Aubergine schneiden', arabic: 'يقطع الباذنجان الطازج' },
    { id: '4', german: 'kochen', arabic: 'يطبخ' },
    { id: '5', german: 'eine Linsensuppe kochen', arabic: 'يطبخ شوربة عدس' },
    { id: '6', german: 'eine leckere Linsensuppe kochen', arabic: 'يطبخ شوربة عدس لذيذة' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'den kurzen Roman lesen', arabic: 'يقرأ الرواية القصيرة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Aubergine/Linsensuppe/Roman form');
});

check('grammar types: اختر الجواب الأقرب/Wähle die richtigste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die zutreffendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtigste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtigste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die richtigste Antwort'), 'multiple_choice');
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
