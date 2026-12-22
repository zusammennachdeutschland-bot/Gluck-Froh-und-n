// Review23 ROUND78 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R77: deadline آخر موعد نهائي لتسليم التمارين يوم (neighbor)/
// Endgültiger Abgabetermin für die Übungen (+Endgültige Abgabefrist/
// Finaler Abgabetermin/آخر موعد نهائي لتسليم التمرين); results ثلاثة/
// أربعة وستون إجابة صحيحة/Herzlichen Glückwunsch du hast gewonnen
// (neighbor; !/bestanden variants, negations stay failed, victory >=60%);
// counters ثلاثة وعشرون مليارا ونصف/ثلاثة وعشرون تريليونا/
// dreiundzwanzigeinhalb Milliarden/dreiundzwanzig Billionen/١٩٫٥ مليار
// across every duplicated parser (caps kept); verbs ein Buch lesen/
// den Film sehen/ein Lied hören (neighbors) + adjective phrases
// ein interessantes Buch/den neuen Film/ein schönes Lied; numerals
// التسعمائة والرابع والعشرون/neunzehntausendster plus counter forms;
// copy نسخة نهائية/final copy bare (+[نهائية]/{نهائية}/«نهائية»/
// (final copy)); dictation lesen/sehen/hören new phrase twins
// (ein interessantes Buch/den neuen Film/ein schönes Lied); grammar اختر الجواب الأصح من بين
// الاختيارات (neighbor)/Wähle die korrekteste Antwort. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round78Teaching20261221.test.ts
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

check('deadline: آخر موعد نهائي لتسليم التمارين يوم/Endgültiger Abgabetermin für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R77.
  assert.equal(parseHomeworkDateMs('آخر موعد نهائي لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Letzter Abgabetermin für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد نهائي لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي لتسليم التمرين يوم 21.12.2026 23:59',
    'الموعد النهائي الأخير لتسليم التمارين يوم 21.12.2026 23:59',
    'Endgültiger Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Endgültiger Abgabetermin für die Übung: 21.12.2026 23:59',
    'Endgültige Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Finaler Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Final submission deadline for the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Endgültiger Abgabetermin für die Übungen: 21.12.2026'), '2026-12-21',
    "'Endgültiger Abgabetermin …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Endgültiger Abgabetermin für die Übungen: 31.02.2026 23:59')),
    'impossible Endgültiger Abgabetermin date rolled over');
});

check('game: ثلاثة/أربعة وستون إجابة/Herzlichen Glückwunsch du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('اثنان وستون إجابة صحيحة')?.score, 62);
  assert.equal(score('ثلاثة وستون إجابة صحيحة')?.score, 63,
    "'ثلاثة وستون إجابة صحيحة' score zeroed");
  assert.equal(score('أربعة وستون إجابة صحيحة')?.score, 64);
  assert.equal(score('خمسة وستون إجابة صحيحة')?.score, 65);
  assert.equal(score('dreiundsechzig richtige Antworten')?.score, 63);
  assert.equal(score('vierundsechzig richtige Antworten')?.score, 64);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('واحد وأربعون دقيقة'), 2460);
  assert.equal(dur('اثنان وأربعون دقيقة'), 2520);
  assert.equal(dur('ثلاثة وأربعون دقيقة'), 2580);
  for (const p of ['Herzlichen Glückwunsch du hast gewonnen', 'Herzlichen Glückwunsch! Du hast gewonnen', 'Herzlichen Glückwunsch, du hast bestanden', 'Herzlichen Glückwunsch du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Herzlichen Glückwunsch, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Herzlichen Glückwunsch du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Herzlichen Glückwunsch du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثلاثة وعشرون مليارا ونصف/ثلاثة وعشرون تريليونا/١٩٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['اثنان وعشرون مليارا ونصف', 22500000000],
    ['ثلاثة وعشرون مليارا ونصف', 23500000000], ['dreiundzwanzigeinhalb Milliarden', 23500000000],
    ['ثلاثة وعشرون تريليونا', 23000000000000], ['dreiundzwanzig Billionen', 23000000000000],
    ['١٩٫٥ مليار', 19500000000],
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

check('verbs: ein Buch lesen/den Film sehen neighbors, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('den Text lesen')?.infinitive, 'lesen');
  assert.equal(getVerbByInfinitive('eine Musik hören')?.infinitive, 'hören');
  assert.equal(getVerbByInfinitive('ein Buch lesen')?.infinitive, 'lesen');
  assert.equal(getVerbByInfinitive('den Film sehen')?.infinitive, 'sehen');
  assert.equal(getVerbByInfinitive('ein Lied hören')?.infinitive, 'hören');
  for (const [v, want] of [
    ['ein interessantes Buch lesen', 'lesen'],
    ['den neuen Film sehen', 'sehen'],
    ['ein schönes Lied hören', 'hören'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('ein interessantes Buch lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('den neuen Film sehen')?.ich, 'sehe');
  assert.equal(conjugateGermanVerb('ein schönes Lied hören')?.ich, 'höre');
  assert.ok(searchVerbs('ein interessantes Buch lesen').some((v) => v.infinitive === 'lesen'),
    "search 'ein interessantes Buch lesen' empty");
  assert.ok(searchVerbs('den neuen Film sehen').some((v) => v.infinitive === 'sehen'),
    "search 'den neuen Film sehen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والرابع والعشرون/neunzehntausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثالث والعشرون'), '923');
  assert.equal(num('achtzehntausendster'), '18000.');
  assert.equal(num('التسعمائة والرابع والعشرون'), '924', "'التسعمائة والرابع والعشرون' got no badge");
  assert.equal(num('التسعمائة والخامس والعشرون'), '925');
  assert.equal(num('neunzehntausendster'), '19000.');
  assert.equal(num('zwanzigtausendster'), '20000.');
  assert.equal(num('ثلاثة وعشرون مليارا ونصف'), '23500000000');
  assert.equal(num('dreiundzwanzigeinhalb Milliarden'), '23500000000');
  assert.equal(num('ثلاثة وعشرون تريليونا'), '23000000000000');
  assert.equal(num('dreiundzwanzig Billionen'), '23000000000000');
  assert.equal(num('١٩٫٥ مليار'), '19500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة نهائية/final copy bare, [نهائية]/{نهائية}/«نهائية»/(final copy) new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة محدثة'), 'Set');
  assert.equal(stripCopySuffix('Set updated copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة نهائية'), 'Set');
  assert.equal(stripCopySuffix('Set final copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة نهائية)'), 'Set');
  assert.equal(stripCopySuffix('Set [نهائية]'), 'Set');
  assert.equal(stripCopySuffix('Set {نهائية}'), 'Set');
  assert.equal(stripCopySuffix('Set «نهائية»'), 'Set');
  assert.equal(stripCopySuffix('Set (final copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة النهائية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة نهائية'), 'Set');
  assert.equal(stripCopySuffix('Final Copy lernen'), 'Final Copy lernen');
});

check('dictation deck: lesen/sehen/hören new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'lesen', arabic: 'يقرأ' },
    { id: '2', german: 'ein interessantes Buch lesen', arabic: 'يقرأ كتابا ممتعا' },
    { id: '3', german: 'sehen', arabic: 'يرى' },
    { id: '4', german: 'den neuen Film sehen', arabic: 'يرى الفيلم الجديد' },
    { id: '5', german: 'hören', arabic: 'يسمع' },
    { id: '6', german: 'ein schönes Lied hören', arabic: 'يسمع أغنية جميلة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['lesen', 'sehen', 'hören'],
    'same word dealt again Buch/Film/Lied form');
});

check('grammar types: اختر الجواب الأصح من بين الاختيارات/Wähle die korrekteste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die korrekteste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die korrekteste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die korrekteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtigste Antwort'), 'multiple_choice');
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
