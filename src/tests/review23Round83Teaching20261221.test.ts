// Review23 ROUND83 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R82: deadline موعد التسليم النهائي الأخير للتمارين يوم/
// Allerletzter Abgabetermin für die Übungen (+للتمرين/Übung variants);
// results خمسة/ستة وسبعون إجابة صحيحة/Wow gemacht du hast gewonnen
// (neighbors; !/bestanden variants, negations stay failed, victory
// >=60%); counters تمانية وعشرون مليارا ونصف/تمانية وعشرون تريليونا/
// achtundzwanzigeinhalb Milliarden/achtundzwanzig Billionen/٢٤٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Apfel
// schneiden/die Suppe kochen + adjective phrases einen roten Apfel/
// die heiße Suppe/die lange Geschichte lesen; numerals
// التسعمائة والرابع والثلاثون/sechsundzwanzigtausendster plus counter
// forms; copy نسخة احتفالية/celebration copy bare (+[احتفالية]/
// {احتفالية}/«احتفالية»/(celebration copy)); dictation schneiden/
// kochen/lesen new phrase twins (einen roten Apfel/die heiße Suppe/
// die lange Geschichte); grammar اختر الإجابة الأبسط من بين الاختيارات/
// Wähle die einfachste Antwort. ß never folded; matching/true-false
// stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round83Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي الأخير للتمارين يوم/Allerletzter Abgabetermin für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R82.
  assert.equal(parseHomeworkDateMs('آخر موعد نهائي لتسليم التمارين نهائيا يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Endgültigste Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأخير للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأخير للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأخير للتمارين 21.12.2026 23:59',
    'Allerletzter Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Allerletzter Abgabetermin für die Übung: 21.12.2026 23:59',
    'Allerletzter Abgabetermin für die Hausaufgaben: 21.12.2026 23:59',
    'Very final deadline for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Allerletzter Abgabetermin für die Übungen: 21.12.2026'), '2026-12-21',
    "'Allerletzter Abgabetermin …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Allerletzter Abgabetermin für die Übungen: 31.02.2026 23:59')),
    'impossible Allerletzter date rolled over');
});

check('game: خمسة/ستة وسبعون إجابة/Wow gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('تلاتة وسبعون إجابة صحيحة')?.score, 73);
  assert.equal(score('أربعة وسبعون إجابة صحيحة')?.score, 74);
  assert.equal(score('خمسة وسبعون إجابة صحيحة')?.score, 75,
    "'خمسة وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('خمس وسبعون إجابة صحيحة')?.score, 75);
  assert.equal(score('ستة وسبعون إجابة صحيحة')?.score, 76,
    "'ستة وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('سته وسبعون إجابة صحيحة')?.score, 76);
  assert.equal(score('fünfundsiebzig richtige Antworten')?.score, 75);
  assert.equal(score('sechsundsiebzig richtige Antworten')?.score, 76);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('واحد وخمسون دقيقة'), 3060);
  assert.equal(dur('اتنين وخمسون دقيقة'), 3120);
  assert.equal(dur('تلاتة وخمسون دقيقة'), 3180);
  assert.equal(dur('أربعة وخمسون دقيقة'), 3240);
  for (const p of ['Wow gemacht du hast gewonnen', 'Wow gemacht! Du hast gewonnen', 'Wow gemacht, du hast bestanden', 'Wow gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Wow gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Wow gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Wow gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تمانية وعشرون مليارا ونصف/تمانية وعشرون تريليونا/٢٤٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['سبعة وعشرون مليارا ونصف', 27500000000],
    ['تمانية وعشرون مليارا ونصف', 28500000000], ['ثمانية وعشرون مليارا ونصف', 28500000000],
    ['achtundzwanzigeinhalb Milliarden', 28500000000],
    ['تمانية وعشرون تريليونا', 28000000000000], ['ثمانية وعشرون تريليونا', 28000000000000],
    ['achtundzwanzig Billionen', 28000000000000],
    ['٢٤٫٥ مليار', 24500000000],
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

check('verbs: einen Apfel schneiden/die Suppe kochen, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen langen Brief öffnen')?.infinitive, 'öffnen');
  assert.equal(getVerbByInfinitive('einen Apfel essen')?.infinitive, 'essen');
  for (const [v, want] of [
    ['einen Apfel schneiden', 'schneiden'],
    ['einen roten Apfel schneiden', 'schneiden'],
    ['die Suppe kochen', 'kochen'],
    ['die heiße Suppe kochen', 'kochen'],
    ['die lange Geschichte lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen roten Apfel schneiden')?.ich, 'schneide');
  assert.equal(conjugateGermanVerb('die heiße Suppe kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('die lange Geschichte lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen Apfel schneiden').some((v) => v.infinitive === 'schneiden'),
    "search 'einen Apfel schneiden' empty");
  assert.ok(searchVerbs('die heiße Suppe kochen').some((v) => v.infinitive === 'kochen'),
    "search 'die heiße Suppe kochen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والرابع والثلاثون/sechsundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثالث والثلاثون'), '933');
  assert.equal(num('fünfundzwanzigtausendster'), '25000.');
  assert.equal(num('التسعمائة والرابع والثلاثون'), '934', "'التسعمائة والرابع والثلاثون' got no badge");
  assert.equal(num('التسعمائة والخامس والثلاثون'), '935');
  assert.equal(num('sechsundzwanzigtausendster'), '26000.');
  assert.equal(num('تمانية وعشرون مليارا ونصف'), '28500000000');
  assert.equal(num('achtundzwanzigeinhalb Milliarden'), '28500000000');
  assert.equal(num('تمانية وعشرون تريليونا'), '28000000000000');
  assert.equal(num('achtundzwanzig Billionen'), '28000000000000');
  assert.equal(num('٢٤٫٥ مليار'), '24500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة تذكارية neighbor, نسخة احتفالية/celebration copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة تذكارية'), 'Set');
  assert.equal(stripCopySuffix('Set souvenir copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة احتفالية'), 'Set');
  assert.equal(stripCopySuffix('Set celebration copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة احتفالية)'), 'Set');
  assert.equal(stripCopySuffix('Set [احتفالية]'), 'Set');
  assert.equal(stripCopySuffix('Set {احتفالية}'), 'Set');
  assert.equal(stripCopySuffix('Set «احتفالية»'), 'Set');
  assert.equal(stripCopySuffix('Set (celebration copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الاحتفالية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة احتفالية'), 'Set');
  assert.equal(stripCopySuffix('Celebration Copy lernen'), 'Celebration Copy lernen');
});

check('dictation deck: schneiden/kochen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schneiden', arabic: 'يقطع' },
    { id: '2', german: 'einen roten Apfel schneiden', arabic: 'يقطع تفاحة حمراء' },
    { id: '3', german: 'kochen', arabic: 'يطبخ' },
    { id: '4', german: 'die heiße Suppe kochen', arabic: 'يطبخ الشوربة الساخنة' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'die lange Geschichte lesen', arabic: 'يقرأ القصة الطويلة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schneiden', 'kochen', 'lesen'],
    'same word dealt again Apfel/Suppe/Geschichte form');
});

check('grammar types: اختر الإجابة الأوضح من بين الاختيارات neighbor/اختر الإجابة الأبسط/Wähle die einfachste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die deutlichste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبسط من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die einfachste Antwort'), 'multiple_choice');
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
