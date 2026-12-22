// Review23 ROUND75 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R74 (checklist 46): deadline يُغلق تسليم الواجب يوم/
// يُغلق تقديم الواجب يوم/موعد إغلاق تقديم الواجب/آخر موعد لتسليم
// الواجب يوم/Abgabefrist für die Hausaufgabe/Frist für die
// Hausaufgabe/Please return the homework by; game ستة وخمسون إجابة
// صحيحة/سبعة وخمسون/sechsundfünfzig richtige Antworten/
// siebenundfünfzig/خمسة وثلاثون دقيقة/ستة وثلاثون/Fantastisch, du
// hast gewonnen/bestanden/Super gemacht, du hast gewonnen
// (negations stay failed, victory still >=60%); counters عشرون
// مليارا ونصف/zwanzigeinhalb Milliarden/عشرون تريليونا/zwanzig
// Billionen/١٦٫٥ مليار across every duplicated parser (caps kept,
// تسعة عشر مليارا ونصف neighbor passes); verb phrases das Wasser
// trinken/den Bus nehmen (+einen Bus)/die Zeitung lesen; numerals
// التسعمائة والتاسع عشر/vierzehntausendster plus counter forms
// above; copy نسخة معدلة/(نسخة معدلة)/[معدلة]/{معدلة}/«معدلة»/
// (edited copy)/النسخة المعدلة/- نسخة معدلة; dictation trinken/
// nehmen/lesen phrase twins; grammar اختر الجواب الأفضل من بين
// الخيارات/اختر الإجابة الأفضل من بين الخيارات/اختر أفضل جواب من
// بين الخيارات/Wähle die beste Antwort/Select the best answer to
// complete the sentence/Choose the best answer from the options/
// Fill in the blank with the best answer.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round75Teaching20261221.test.ts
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

check('deadline: يُغلق تسليم الواجب يوم/Abgabefrist für die Hausaufgabe/Please return the homework by', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R74.
  assert.equal(parseHomeworkDateMs('آخر موعد لتقديم الواجب 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Abgabefrist für die Hausaufgaben: 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Please return homework by 21.12.2026 23:59'), pm);
  for (const s of [
    'يُغلق تسليم الواجب يوم 21.12.2026 23:59',
    'يُغلق تقديم الواجب يوم 21.12.2026 23:59',
    'موعد إغلاق تقديم الواجب 21.12.2026 23:59',
    'آخر موعد لتسليم الواجب يوم 21.12.2026 23:59',
    'Abgabefrist für die Hausaufgabe: 21.12.2026 23:59',
    'Frist für die Hausaufgabe: 21.12.2026 23:59',
    'Please return the homework by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('يُغلق تسليم الواجب يوم 21.12.2026'), '2026-12-21',
    "'يُغلق تسليم الواجب يوم …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('يُغلق تسليم الواجب يوم 31.02.2026 23:59')),
    'impossible يُغلق تسليم الواجب يوم date rolled over');
});

check('game: ستة وخمسون إجابة/سبعة وخمسون/sechsundfünfzig/Fantastisch, du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('خمسة وخمسون إجابة صحيحة')?.score, 55);
  assert.equal(score('ستة وخمسون إجابة صحيحة')?.score, 56,
    "'ستة وخمسون إجابة صحيحة' score zeroed");
  assert.equal(score('سبعة وخمسون إجابة صحيحة')?.score, 57);
  assert.equal(score('sechsundfünfzig richtige Antworten')?.score, 56);
  assert.equal(score('siebenundfünfzig richtige Antworten')?.score, 57);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('أربعة وثلاثون دقيقة'), 2040);
  assert.equal(dur('خمسة وثلاثون دقيقة'), 2100);
  assert.equal(dur('ستة وثلاثون دقيقة'), 2160);
  for (const p of ['Wunderbar, du hast gewonnen', 'Fantastisch, du hast gewonnen', 'Fantastisch, du hast bestanden', 'Super gemacht, du hast gewonnen', 'Excellent, you passed', 'رائع، لقد فزت', 'ممتاز، لقد نجحت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Fantastisch, du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: عشرون مليارا ونصف/عشرون تريليونا/zwanzig Billionen/١٦٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['تسعة عشر مليارا ونصف', 19500000000],
    ['عشرون مليارا ونصف', 20500000000], ['zwanzigeinhalb Milliarden', 20500000000],
    ['عشرون تريليونا', 20000000000000], ['zwanzig Billionen', 20000000000000],
    ['١٦٫٥ مليار', 16500000000],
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

check('verbs: das Wasser trinken/den Bus nehmen/die Zeitung lesen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('den Brief lesen')?.infinitive, 'lesen');
  assert.equal(getVerbByInfinitive('den Apfel essen')?.infinitive, 'essen');
  for (const [v, want] of [
    ['das Wasser trinken', 'trinken'],
    ['den Bus nehmen', 'nehmen'],
    ['einen Bus nehmen', 'nehmen'],
    ['die Zeitung lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das Wasser trinken')?.ich, 'trinke');
  assert.equal(conjugateGermanVerb('den Bus nehmen')?.ich, 'nehme');
  assert.equal(conjugateGermanVerb('die Zeitung lesen')?.ich, 'lese');
  assert.ok(searchVerbs('das Wasser trinken').some((v) => v.infinitive === 'trinken'),
    "search 'das Wasser trinken' empty");
  assert.ok(searchVerbs('den Bus nehmen').some((v) => v.infinitive === 'nehmen'),
    "search 'den Bus nehmen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والتاسع عشر/vierzehntausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثامن عشر'), '918');
  assert.equal(num('dreizehntausendster'), '13000.');
  assert.equal(num('التسعمائة والتاسع عشر'), '919', "'التسعمائة والتاسع عشر' got no badge");
  assert.equal(num('vierzehntausendster'), '14000.');
  assert.equal(num('عشرون مليارا ونصف'), '20500000000');
  assert.equal(num('zwanzigeinhalb Milliarden'), '20500000000');
  assert.equal(num('عشرون تريليونا'), '20000000000000');
  assert.equal(num('zwanzig Billionen'), '20000000000000');
  assert.equal(num('١٦٫٥ مليار'), '16500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة معدلة/(نسخة معدلة)/[معدلة]/{معدلة}/«معدلة»/(edited copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة تجريبية'), 'Set');
  assert.equal(stripCopySuffix('Set [تجريبية]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة معدلة'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة معدلة)'), 'Set');
  assert.equal(stripCopySuffix('Set [معدلة]'), 'Set');
  assert.equal(stripCopySuffix('Set {معدلة}'), 'Set');
  assert.equal(stripCopySuffix('Set «معدلة»'), 'Set');
  assert.equal(stripCopySuffix('Set (edited copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المعدلة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة معدلة'), 'Set');
  assert.equal(stripCopySuffix('Edited Copy lernen'), 'Edited Copy lernen');
});

check('dictation deck: trinken/nehmen/lesen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'trinken', arabic: 'يشرب' },
    { id: '2', german: 'das Wasser trinken', arabic: 'يشرب الماء' },
    { id: '3', german: 'nehmen', arabic: 'يأخذ' },
    { id: '4', german: 'den Bus nehmen', arabic: 'يركب الأتوبيس' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'die Zeitung lesen', arabic: 'يقرأ الجريدة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['trinken', 'nehmen', 'lesen'],
    'same word dealt again Wasser/Bus/Zeitung form');
});

check('grammar types: اختر الجواب الأفضل من بين الخيارات/Wähle die beste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der richtigen Antwort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفضل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفضل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر أفضل جواب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die beste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Select the best answer to complete the sentence'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Choose the best answer from the options'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the best answer'), 'fill_blank');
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
