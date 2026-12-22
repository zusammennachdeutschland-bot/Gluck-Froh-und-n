// Review23 ROUND79 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R78: deadline موعد التسليم النهائي للتمارين يوم (neighbor)/
// Letzte Frist für die Abgabe der Übungen (+للتمرين/Übung variants);
// results ستة/سبعة وستون إجابة صحيحة/Gratulation du hast gewonnen
// (neighbor; !/bestanden variants, negations stay failed, victory >=60%);
// counters أربعة وعشرون مليارا ونصف/أربعة وعشرون تريليونا/
// vierundzwanzigeinhalb Milliarden/vierundzwanzig Billionen/٢٠٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Kuchen backen/
// die Hausaufgaben machen (neighbors) + adjective phrases einen leckeren
// Kuchen/die schwierigen Hausaufgaben/ein spannendes Buch; numerals
// التسعمائة والسادس والعشرون/einundzwanzigtausendster plus counter forms;
// copy نسخة أخيرة/last copy bare (+[أخيرة]/{أخيرة}/«أخيرة»/(last copy));
// dictation backen/machen/lesen new phrase twins (einen leckeren Kuchen/
// die schwierigen Hausaufgaben/ein spannendes Buch); grammar اختر الإجابة
// الأدق من بين الاختيارات (neighbor)/Wähle die genaueste Antwort. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round79Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي للتمارين يوم/Letzte Frist für die Abgabe der Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R78.
  assert.equal(parseHomeworkDateMs('آخر موعد نهائي لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Endgültiger Abgabetermin für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي للتمرين يوم 21.12.2026 23:59',
    'الموعد النهائي لتسليم التمارين 21.12.2026 23:59',
    'Letzte Frist für die Abgabe der Übungen: 21.12.2026 23:59',
    'Letzte Frist für die Abgabe der Übung: 21.12.2026 23:59',
    'Letzte Frist für die Abgabe der Hausaufgaben: 21.12.2026 23:59',
    'Last deadline for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Letzte Frist für die Abgabe der Übungen: 21.12.2026'), '2026-12-21',
    "'Letzte Frist …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Letzte Frist für die Abgabe der Übungen: 31.02.2026 23:59')),
    'impossible Letzte Frist date rolled over');
});

check('game: ستة/سبعة وستون إجابة/Gratulation du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('خمسة وستون إجابة صحيحة')?.score, 65);
  assert.equal(score('ستة وستون إجابة صحيحة')?.score, 66,
    "'ستة وستون إجابة صحيحة' score zeroed");
  assert.equal(score('سبعة وستون إجابة صحيحة')?.score, 67);
  assert.equal(score('ثمانية وستون إجابة صحيحة')?.score, 68);
  assert.equal(score('sechsundsechzig richtige Antworten')?.score, 66);
  assert.equal(score('siebenundsechzig richtige Antworten')?.score, 67);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ثلاثة وأربعون دقيقة'), 2580);
  assert.equal(dur('أربعة وأربعون دقيقة'), 2640);
  assert.equal(dur('خمسة وأربعون دقيقة'), 2700);
  for (const p of ['Gratulation du hast gewonnen', 'Gratulation! Du hast gewonnen', 'Gratulation, du hast bestanden', 'Gratulation du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Gratulation, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Gratulation du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Gratulation du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وعشرون مليارا ونصف/أربعة وعشرون تريليونا/٢٠٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['ثلاثة وعشرون مليارا ونصف', 23500000000],
    ['أربعة وعشرون مليارا ونصف', 24500000000], ['vierundzwanzigeinhalb Milliarden', 24500000000],
    ['أربعة وعشرون تريليونا', 24000000000000], ['vierundzwanzig Billionen', 24000000000000],
    ['٢٠٫٥ مليار', 20500000000],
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

check('verbs: einen Kuchen backen/die Hausaufgaben machen neighbors, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('ein interessantes Buch lesen')?.infinitive, 'lesen');
  assert.equal(getVerbByInfinitive('die Hausaufgaben machen')?.infinitive, 'machen');
  assert.equal(getVerbByInfinitive('einen Kuchen backen')?.infinitive, 'backen');
  for (const [v, want] of [
    ['einen leckeren Kuchen backen', 'backen'],
    ['die schwierigen Hausaufgaben machen', 'machen'],
    ['ein spannendes Buch lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen leckeren Kuchen backen')?.ich, 'backe');
  assert.equal(conjugateGermanVerb('die schwierigen Hausaufgaben machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('ein spannendes Buch lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen leckeren Kuchen backen').some((v) => v.infinitive === 'backen'),
    "search 'einen leckeren Kuchen backen' empty");
  assert.ok(searchVerbs('die schwierigen Hausaufgaben machen').some((v) => v.infinitive === 'machen'),
    "search 'die schwierigen Hausaufgaben machen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسادس والعشرون/einundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والخامس والعشرون'), '925');
  assert.equal(num('zwanzigtausendster'), '20000.');
  assert.equal(num('التسعمائة والسادس والعشرون'), '926', "'التسعمائة والسادس والعشرون' got no badge");
  assert.equal(num('التسعمائة والسابع والعشرون'), '927');
  assert.equal(num('einundzwanzigtausendster'), '21000.');
  assert.equal(num('zweiundzwanzigtausendster'), '22000.');
  assert.equal(num('أربعة وعشرون مليارا ونصف'), '24500000000');
  assert.equal(num('vierundzwanzigeinhalb Milliarden'), '24500000000');
  assert.equal(num('أربعة وعشرون تريليونا'), '24000000000000');
  assert.equal(num('vierundzwanzig Billionen'), '24000000000000');
  assert.equal(num('٢٠٫٥ مليار'), '20500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة أخيرة/last copy bare, [أخيرة]/{أخيرة}/«أخيرة»/(last copy) new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة نهائية'), 'Set');
  assert.equal(stripCopySuffix('Set final copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أخيرة'), 'Set');
  assert.equal(stripCopySuffix('Set last copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة أخيرة)'), 'Set');
  assert.equal(stripCopySuffix('Set [أخيرة]'), 'Set');
  assert.equal(stripCopySuffix('Set {أخيرة}'), 'Set');
  assert.equal(stripCopySuffix('Set «أخيرة»'), 'Set');
  assert.equal(stripCopySuffix('Set (last copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الأخيرة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة أخيرة'), 'Set');
  assert.equal(stripCopySuffix('Last Copy lernen'), 'Last Copy lernen');
});

check('dictation deck: backen/machen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'backen', arabic: 'يخبز' },
    { id: '2', german: 'einen leckeren Kuchen backen', arabic: 'يخبز كعكة لذيذة' },
    { id: '3', german: 'machen', arabic: 'يفعل' },
    { id: '4', german: 'die schwierigen Hausaufgaben machen', arabic: 'يؤدي الواجبات الصعبة' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'ein spannendes Buch lesen', arabic: 'يقرأ كتابا مشوقا' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['backen', 'machen', 'lesen'],
    'same word dealt again Kuchen/Hausaufgaben/Buch form');
});

check('grammar types: اختر الإجابة الأدق من بين الاختيارات/Wähle die genaueste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die korrekteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من الاختيارات'), 'multiple_choice');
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
