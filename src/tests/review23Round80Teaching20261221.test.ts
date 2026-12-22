// Review23 ROUND80 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R79: deadline آخر موعد لتسليم التمارين نهائيا يوم/
// Allerletzte Abgabefrist für die Übungen (+للتمرين/Übung variants);
// results تسعة وستون/سبعون إجابة صحيحة/Toll gemacht du hast gewonnen
// (neighbor; !/bestanden variants, negations stay failed, victory >=60%);
// counters خمسة وعشرون مليارا ونصف/خمسة وعشرون تريليونا/
// fünfundzwanzigeinhalb Milliarden/fünfundzwanzig Billionen/٢١٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Salat machen/
// die E-Mail schreiben (neighbors) + adjective phrases einen frischen
// Salat/die lange E-Mail/einen langen Text lesen; numerals
// التسعمائة والثامن والعشرون/dreiundzwanzigtausendster plus counter forms;
// copy النسخة الأخيرة (neighbor), نسخة ختامية/closing copy bare
// (+[ختامية]/{ختامية}/«ختامية»/(closing copy)); dictation
// machen/schreiben/lesen new phrase twins (einen frischen Salat/
// die lange E-Mail/einen langen Text); grammar اختر الجواب الأدق من بين
// الاختيارات/Wähle die präziseste Antwort. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round80Teaching20261221.test.ts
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

check('deadline: آخر موعد لتسليم التمارين نهائيا يوم/Allerletzte Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R79.
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Letzte Frist für die Abgabe der Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد لتسليم التمارين نهائيا يوم 21.12.2026 23:59',
    'آخر موعد لتسليم التمارين نهائيًا يوم 21.12.2026 23:59',
    'آخر موعد لتسليم التمارين نهائيا 21.12.2026 23:59',
    'آخر موعد لتسليم التمرين نهائيا يوم 21.12.2026 23:59',
    'Allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte Abgabefrist für die Übung: 21.12.2026 23:59',
    'Allerletzte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Very last deadline for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Allerletzte Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Allerletzte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Allerletzte Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Allerletzte Abgabefrist date rolled over');
});

check('game: تسعة وستون/سبعون إجابة/Toll gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('سبعة وستون إجابة صحيحة')?.score, 67);
  assert.equal(score('ثمانية وستون إجابة صحيحة')?.score, 68);
  assert.equal(score('تسعة وستون إجابة صحيحة')?.score, 69,
    "'تسعة وستون إجابة صحيحة' score zeroed");
  assert.equal(score('سبعون إجابة صحيحة')?.score, 70);
  assert.equal(score('neunundsechzig richtige Antworten')?.score, 69);
  assert.equal(score('siebzig richtige Antworten')?.score, 70);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('خمسة وأربعون دقيقة'), 2700);
  assert.equal(dur('ستة وأربعون دقيقة'), 2760);
  assert.equal(dur('سبعة وأربعون دقيقة'), 2820);
  for (const p of ['Toll gemacht du hast gewonnen', 'Toll gemacht! Du hast gewonnen', 'Toll gemacht, du hast bestanden', 'Toll gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Toll gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Toll gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Toll gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وعشرون مليارا ونصف/خمسة وعشرون تريليونا/٢١٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['أربعة وعشرون مليارا ونصف', 24500000000],
    ['خمسة وعشرون مليارا ونصف', 25500000000], ['fünfundzwanzigeinhalb Milliarden', 25500000000],
    ['خمسة وعشرون تريليونا', 25000000000000], ['fünfundzwanzig Billionen', 25000000000000],
    ['٢١٫٥ مليار', 21500000000],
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

check('verbs: einen Salat machen/die E-Mail schreiben neighbors, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die schwierigen Hausaufgaben machen')?.infinitive, 'machen');
  assert.equal(getVerbByInfinitive('einen Salat machen')?.infinitive, 'machen');
  assert.equal(getVerbByInfinitive('die E-Mail schreiben')?.infinitive, 'schreiben');
  for (const [v, want] of [
    ['einen frischen Salat machen', 'machen'],
    ['die lange E-Mail schreiben', 'schreiben'],
    ['einen langen Text lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen frischen Salat machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('die lange E-Mail schreiben')?.ich, 'schreibe');
  assert.equal(conjugateGermanVerb('einen langen Text lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen frischen Salat machen').some((v) => v.infinitive === 'machen'),
    "search 'einen frischen Salat machen' empty");
  assert.ok(searchVerbs('die lange E-Mail schreiben').some((v) => v.infinitive === 'schreiben'),
    "search 'die lange E-Mail schreiben' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثامن والعشرون/dreiundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والسابع والعشرون'), '927');
  assert.equal(num('zweiundzwanzigtausendster'), '22000.');
  assert.equal(num('التسعمائة والثامن والعشرون'), '928', "'التسعمائة والثامن والعشرون' got no badge");
  assert.equal(num('التسعمائة والتاسع والعشرون'), '929');
  assert.equal(num('dreiundzwanzigtausendster'), '23000.');
  assert.equal(num('خمسة وعشرون مليارا ونصف'), '25500000000');
  assert.equal(num('fünfundzwanzigeinhalb Milliarden'), '25500000000');
  assert.equal(num('خمسة وعشرون تريليونا'), '25000000000000');
  assert.equal(num('fünfundzwanzig Billionen'), '25000000000000');
  assert.equal(num('٢١٫٥ مليار'), '21500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set النسخة الأخيرة neighbor, نسخة ختامية/closing copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة أخيرة'), 'Set');
  assert.equal(stripCopySuffix('Set last copy'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الأخيرة'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة ختامية'), 'Set');
  assert.equal(stripCopySuffix('Set closing copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة ختامية)'), 'Set');
  assert.equal(stripCopySuffix('Set [ختامية]'), 'Set');
  assert.equal(stripCopySuffix('Set {ختامية}'), 'Set');
  assert.equal(stripCopySuffix('Set «ختامية»'), 'Set');
  assert.equal(stripCopySuffix('Set (closing copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الختامية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة ختامية'), 'Set');
  assert.equal(stripCopySuffix('Closing Copy lernen'), 'Closing Copy lernen');
});

check('dictation deck: machen/schreiben/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'machen', arabic: 'يفعل' },
    { id: '2', german: 'einen frischen Salat machen', arabic: 'يحضر سلطة طازجة' },
    { id: '3', german: 'schreiben', arabic: 'يكتب' },
    { id: '4', german: 'die lange E-Mail schreiben', arabic: 'يكتب البريد الطويل' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'einen langen Text lesen', arabic: 'يقرأ نصا طويلا' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['machen', 'schreiben', 'lesen'],
    'same word dealt again Salat/E-Mail/Text form');
});

check('grammar types: اختر الجواب الأدق من بين الاختيارات/Wähle die präziseste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die genaueste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die praeziseste Antwort'), 'multiple_choice');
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
