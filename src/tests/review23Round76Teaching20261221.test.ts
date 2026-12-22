// Review23 ROUND76 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R75: deadline آخر موعد لتسليم التمارين يوم/
// Einsendeschluss für die Übungen (+التمرين/يُغلق تسليم التمارين/
// Abgabefrist/Frist für die Übungen/hand in/submit the exercises);
// results ثمانية وخمسون إجابة صحيحة/تسعة وخمسون/achtundfünfzig/
// neunundfünfzig/سبعة وثلاثون دقيقة/Wunderbar du hast gewonnen
// (no comma, !, bestanden; negations stay failed, victory >=60%);
// counters واحد وعشرون مليارا ونصف/واحد وعشرون تريليونا/
// einundzwanzigeinhalb Milliarden/einundzwanzig Billionen/١٧٫٥ مليار
// across every duplicated parser (caps kept); verbs eine Zeitung
// lesen/einen Saft trinken/den Saft trinken (die Zeitung lesen +
// einen Apfel essen neighbors pass); numerals التسعمائة والعشرون/
// التسعمائة والحادي والعشرون/fünfzehntausendster/
// sechzehntausendster plus counter forms above; copy نسخة منقحة/
// (revised copy)/revised copy; dictation essen/lesen/trinken new
// phrase twins (einen Apfel/eine Zeitung/einen Saft); grammar
// اختر الجواب الصحيح من الاختيارات/Wähle die richtige Antwort aus
// den Möglichkeiten/Select the correct answer from the options.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round76Teaching20261221.test.ts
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

check('deadline: آخر موعد لتسليم التمارين يوم/Einsendeschluss für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R75.
  assert.equal(parseHomeworkDateMs('آخر موعد لتسليم الواجب يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einsendeschluss für die Hausaufgaben: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد لتسليم التمرين يوم 21.12.2026 23:59',
    'يُغلق تسليم التمارين يوم 21.12.2026 23:59',
    'موعد تسليم التمارين 21.12.2026 23:59',
    'Einsendeschluss für die Übungen: 21.12.2026 23:59',
    'Einsendeschluss für die Übung: 21.12.2026 23:59',
    'Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Frist für die Übungen: 21.12.2026 23:59',
    'Please hand in the exercises by 21.12.2026 23:59',
    'Please submit the exercises by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد لتسليم التمارين يوم 21.12.2026'), '2026-12-21',
    "'آخر موعد لتسليم التمارين يوم …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد لتسليم التمارين يوم 31.02.2026 23:59')),
    'impossible آخر موعد لتسليم التمارين يوم date rolled over');
});

check('game: ثمانية وخمسون إجابة/achtundfünfzig/Wunderbar du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('سبعة وخمسون إجابة صحيحة')?.score, 57);
  assert.equal(score('ثمانية وخمسون إجابة صحيحة')?.score, 58,
    "'ثمانية وخمسون إجابة صحيحة' score zeroed");
  assert.equal(score('تسعة وخمسون إجابة صحيحة')?.score, 59);
  assert.equal(score('achtundfünfzig richtige Antworten')?.score, 58);
  assert.equal(score('neunundfünfzig richtige Antworten')?.score, 59);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ستة وثلاثون دقيقة'), 2160);
  assert.equal(dur('سبعة وثلاثون دقيقة'), 2220);
  assert.equal(dur('ثمانية وثلاثون دقيقة'), 2280);
  for (const p of ['Wunderbar, du hast gewonnen', 'Wunderbar du hast gewonnen', 'Wunderbar! Du hast gewonnen', 'Wunderbar du hast bestanden', 'Toll du hast gewonnen', 'Großartig du hast gewonnen', 'أحسنت لقد فزت', 'رائع لقد فزت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Wunderbar, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Wunderbar du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Wunderbar du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وعشرون مليارا ونصف/واحد وعشرون تريليونا/١٧٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['عشرون مليارا ونصف', 20500000000],
    ['واحد وعشرون مليارا ونصف', 21500000000], ['einundzwanzigeinhalb Milliarden', 21500000000],
    ['واحد وعشرون تريليونا', 21000000000000], ['einundzwanzig Billionen', 21000000000000],
    ['١٧٫٥ مليار', 17500000000],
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

check('verbs: eine Zeitung lesen/einen Saft trinken (die Zeitung/einen Apfel neighbors)', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die Zeitung lesen')?.infinitive, 'lesen');
  assert.equal(getVerbByInfinitive('einen Apfel essen')?.infinitive, 'essen');
  for (const [v, want] of [
    ['eine Zeitung lesen', 'lesen'],
    ['einen Saft trinken', 'trinken'],
    ['den Saft trinken', 'trinken'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('eine Zeitung lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('einen Saft trinken')?.ich, 'trinke');
  assert.equal(conjugateGermanVerb('einen Apfel essen')?.ich, 'esse');
  assert.ok(searchVerbs('eine Zeitung lesen').some((v) => v.infinitive === 'lesen'),
    "search 'eine Zeitung lesen' empty");
  assert.ok(searchVerbs('einen Saft trinken').some((v) => v.infinitive === 'trinken'),
    "search 'einen Saft trinken' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والعشرون/fünfzehntausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والتاسع عشر'), '919');
  assert.equal(num('vierzehntausendster'), '14000.');
  assert.equal(num('التسعمائة والعشرون'), '920', "'التسعمائة والعشرون' got no badge");
  assert.equal(num('التسعمائة والحادي والعشرون'), '921');
  assert.equal(num('fünfzehntausendster'), '15000.');
  assert.equal(num('sechzehntausendster'), '16000.');
  assert.equal(num('واحد وعشرون مليارا ونصف'), '21500000000');
  assert.equal(num('einundzwanzigeinhalb Milliarden'), '21500000000');
  assert.equal(num('واحد وعشرون تريليونا'), '21000000000000');
  assert.equal(num('einundzwanzig Billionen'), '21000000000000');
  assert.equal(num('١٧٫٥ مليار'), '17500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة منقحة/(نسخة منقحة)/[منقحة]/{منقحة}/«منقحة»/(revised copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة معدلة'), 'Set');
  assert.equal(stripCopySuffix('Set (edited copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة منقحة'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة منقحة)'), 'Set');
  assert.equal(stripCopySuffix('Set [منقحة]'), 'Set');
  assert.equal(stripCopySuffix('Set {منقحة}'), 'Set');
  assert.equal(stripCopySuffix('Set «منقحة»'), 'Set');
  assert.equal(stripCopySuffix('Set (revised copy)'), 'Set');
  assert.equal(stripCopySuffix('Set revised copy'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المنقحة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة منقحة'), 'Set');
  assert.equal(stripCopySuffix('Revised Copy lernen'), 'Revised Copy lernen');
});

check('dictation deck: essen/lesen/trinken new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'essen', arabic: 'يأكل' },
    { id: '2', german: 'einen Apfel essen', arabic: 'يأكل تفاحة' },
    { id: '3', german: 'lesen', arabic: 'يقرأ' },
    { id: '4', german: 'eine Zeitung lesen', arabic: 'يقرأ جريدة' },
    { id: '5', german: 'trinken', arabic: 'يشرب' },
    { id: '6', german: 'einen Saft trinken', arabic: 'يشرب عصيرا' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['essen', 'lesen', 'trinken'],
    'same word dealt again Apfel/Zeitung/Saft form');
});

check('grammar types: اختر الإجابة الصحيحة من الاختيارات/Wähle die richtige Antwort aus den Optionen', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Antwort aus den Möglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Select the correct answer from the options'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Choose the correct answer from the options'), 'multiple_choice');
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
