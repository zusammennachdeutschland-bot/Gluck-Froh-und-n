// Review23 ROUND67 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R66 (checklist 46): deadline آخر موعد لتسليم الواجب/
// يغلق باب تسليم الواجب في/تسليم الواجب ينتهي في/الواجب متاح
// للتسليم حتى/Die Abgabe der Hausaufgabe ist bis … möglich/
// Hausaufgabe bitte bis … einreichen/Homework must be submitted by;
// game واحد وثلاثون إجابة صحيحة/اثنان وثلاثون/ثلاثة وثلاثون/أربعون/
// einunddreißig richtige Antworten/zweiunddreißig/vierzig/ست عشرة
// دقيقة/ممتاز، نجحت في اللعبة/Excellent, you passed (negations stay
// failed, victory still >=60%); counters أحد عشر مليارا ونصف/
// elfeinhalb Milliarden/اثنا عشر تريليونا/zwölf Billionen/٨٫٥ مليار
// across every duplicated parser (caps kept, عشرة مليارات ونصف
// neighbor passes); verb phrases am Handy spielen/im Zug fahren/
// an der Tür stehen/im Krankenhaus arbeiten/auf dem Balkon sitzen/
// in der Küche essen/am See schwimmen; numerals التسعمائة والحادي
// عشر/sechstausendster/achteinhalb Millionen plus counter forms
// above; copy نسخة نهائية/(نسخة نهائية)/[نهائية]/{نهائية}/«نهائية»/
// (final version)/النسخة النهائية/- نسخة نهائية; dictation
// spielen/fahren/arbeiten/sitzen/schwimmen phrase twins; grammar
// اختر الكلمة المناسبة من الاختيارات/Choose the correct answer from
// the options/Ergänze den Satz mit dem richtigen Wort/أكمل الجملة
// بالكلمة المناسبة/fill in the blank with the right word. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round67Teaching20261221.test.ts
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

check('deadline: آخر موعد لتسليم الواجب/يغلق باب تسليم الواجب في/Die Abgabe der Hausaufgabe ist bis … möglich', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R66.
  assert.equal(parseHomeworkDateMs('ينتهي موعد التسليم في 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Bitte geben Sie die Hausaufgabe bis 21.12.2026 23:59 ab'), pm);
  assert.equal(parseHomeworkDateMs('The homework deadline is 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد لتسليم الواجب 21.12.2026 23:59',
    'يغلق باب تسليم الواجب في 21.12.2026 23:59',
    'تسليم الواجب ينتهي في 21.12.2026 23:59',
    'الواجب متاح للتسليم حتى 21.12.2026 23:59',
    'Die Abgabe der Hausaufgabe ist bis 21.12.2026 23:59 möglich',
    'Hausaufgabe bitte bis 21.12.2026 23:59 einreichen',
    'Homework must be submitted by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد لتسليم الواجب 21.12.2026'), '2026-12-21',
    "'آخر موعد لتسليم الواجب …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد لتسليم الواجب 31.02.2026 23:59')),
    'impossible آخر موعد لتسليم الواجب date rolled over');
});

check('game: واحد وثلاثون إجابة/أربعون/einunddreißig/vierzig/ممتاز، نجحت في اللعبة', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('ثلاثون إجابة صحيحة')?.score, 30);
  assert.equal(score('واحد وثلاثون إجابة صحيحة')?.score, 31,
    "'واحد وثلاثون إجابة صحيحة' score zeroed");
  assert.equal(score('اثنان وثلاثون إجابة صحيحة')?.score, 32);
  assert.equal(score('ثلاثة وثلاثون إجابة صحيحة')?.score, 33);
  assert.equal(score('أربعون إجابة صحيحة')?.score, 40);
  assert.equal(score('أجبت عن أربعين سؤالا')?.score, 40);
  assert.equal(score('einunddreißig richtige Antworten')?.score, 31);
  assert.equal(score('zweiunddreißig richtige Antworten')?.score, 32);
  assert.equal(score('vierzig richtige Antworten')?.score, 40);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('dreizehn Minuten'), 780);
  assert.equal(dur('ست عشرة دقيقة'), 960);
  assert.equal(dur('سبع عشرة دقيقة'), 1020);
  for (const p of ['ممتاز، نجحت في اللعبة', 'Excellent, you passed']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح هذه المرة', 'you did not pass', 'لم تفز في اللعبة']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'ممتاز، نجحت في اللعبة' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: أحد عشر مليارا ونصف/اثنا عشر تريليونا/zwölf Billionen/٨٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['عشرة مليارات ونصف', 10500000000],
    ['أحد عشر مليارا ونصف', 11500000000], ['elfeinhalb Milliarden', 11500000000],
    ['اثنا عشر تريليونا', 12000000000000], ['zwölf Billionen', 12000000000000],
    ['٨٫٥ مليار', 8500000000],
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

check('verbs: am Handy spielen/im Zug fahren/an der Tür stehen/im Krankenhaus arbeiten phrases', () => {
  // Pass neighbor.
  assert.equal(getVerbByInfinitive('im Klassenzimmer lernen')?.infinitive, 'lernen');
  for (const [v, want] of [
    ['am Handy spielen', 'spielen'],
    ['im Zug fahren', 'fahren'],
    ['an der Tür stehen', 'stehen'],
    ['im Krankenhaus arbeiten', 'arbeiten'],
    ['auf dem Balkon sitzen', 'sitzen'],
    ['in der Küche essen', 'essen'],
    ['am See schwimmen', 'schwimmen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('am Handy spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('im Zug fahren')?.ich, 'fahre');
  assert.equal(conjugateGermanVerb('an der Tür stehen')?.ich, 'stehe');
  assert.equal(conjugateGermanVerb('im Krankenhaus arbeiten')?.ich, 'arbeite');
  assert.equal(conjugateGermanVerb('auf dem Balkon sitzen')?.ich, 'sitze');
  assert.equal(conjugateGermanVerb('in der Küche essen')?.ich, 'esse');
  assert.equal(conjugateGermanVerb('am See schwimmen')?.ich, 'schwimme');
  assert.ok(searchVerbs('am Handy spielen').some((v) => v.infinitive === 'spielen'),
    "search 'am Handy spielen' empty");
  assert.ok(searchVerbs('im Zug fahren').some((v) => v.infinitive === 'fahren'),
    "search 'im Zug fahren' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والحادي عشر/sechstausendster/achteinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('الثمانمائة والعاشر'), '810');
  assert.equal(num('siebeneinhalb Millionen'), '7500000');
  assert.equal(num('التسعمائة والحادي عشر'), '911', "'التسعمائة والحادي عشر' got no badge");
  assert.equal(num('sechstausendster'), '6000.');
  assert.equal(num('achteinhalb Millionen'), '8500000');
  assert.equal(num('أحد عشر مليارا ونصف'), '11500000000');
  assert.equal(num('elfeinhalb Milliarden'), '11500000000');
  assert.equal(num('اثنا عشر تريليونا'), '12000000000000');
  assert.equal(num('zwölf Billionen'), '12000000000000');
  assert.equal(num('٨٫٥ مليار'), '8500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة نهائية/(نسخة نهائية)/[نهائية]/{نهائية}/«نهائية»/(final version)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة منقحة'), 'Set');
  assert.equal(stripCopySuffix('Set [منقحة]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة نهائية'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة نهائية)'), 'Set');
  assert.equal(stripCopySuffix('Set [نهائية]'), 'Set');
  assert.equal(stripCopySuffix('Set {نهائية}'), 'Set');
  assert.equal(stripCopySuffix('Set «نهائية»'), 'Set');
  assert.equal(stripCopySuffix('Set (final version)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة النهائية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة نهائية'), 'Set');
  assert.equal(stripCopySuffix('Final Version lernen'), 'Final Version lernen');
});

check('dictation deck: spielen/fahren/arbeiten/sitzen/schwimmen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'spielen', arabic: 'يلعب' },
    { id: '2', german: 'am Handy spielen', arabic: 'يلعب على الهاتف' },
    { id: '3', german: 'fahren', arabic: 'يسافر' },
    { id: '4', german: 'im Zug fahren', arabic: 'يسافر بالقطار' },
    { id: '5', german: 'arbeiten', arabic: 'يعمل' },
    { id: '6', german: 'im Krankenhaus arbeiten', arabic: 'يعمل في المستشفى' },
    { id: '7', german: 'sitzen', arabic: 'يجلس' },
    { id: '8', german: 'auf dem Balkon sitzen', arabic: 'يجلس في الشرفة' },
    { id: '9', german: 'schwimmen', arabic: 'يسبح' },
    { id: '10', german: 'am See schwimmen', arabic: 'يسبح في البحيرة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['spielen', 'fahren', 'arbeiten', 'sitzen', 'schwimmen'],
    'same word dealt again Handy/Zug/Krankenhaus/Balkon/See form');
});

check('grammar types: اختر الكلمة المناسبة من الاختيارات/Choose the correct answer from the options/Ergänze den Satz', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة المناسبة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem richtigen Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الكلمة المناسبة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Choose the correct answer from the options'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze den Satz mit dem richtigen Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('أكمل الجملة بالكلمة المناسبة'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill in the blank with the right word'), 'fill_blank');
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
