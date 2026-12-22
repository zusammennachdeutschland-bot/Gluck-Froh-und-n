// Review23 ROUND66 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R65 (checklist 46): deadline ينتهي موعد التسليم في/
// تسليم الواجب متاح حتى/Bitte geben Sie die Hausaufgabe bis … ab/
// Please hand in your homework by/The homework deadline is; game
// ستة وعشرون إجابة صحيحة/سبعة وعشرون/ثمانية وعشرون/ثلاثون إجابة
// صحيحة/أجبت عن ثلاثين سؤالا/sechsundzwanzig richtige Antworten/
// siebenundzwanzig/dreißig/عمل رائع، لقد فزت/رائع، لقد نجحت/Great
// job, you passed (negations stay failed, victory still >=60%);
// counters عشرة مليارات ونصف/zehneinhalb Milliarden/عشرة
// تريليونات/elf Billionen/٧٫٥ مليار across every duplicated parser
// (caps kept, سبعمائة ألف neighbor passes); verb phrases im
// Klassenzimmer lernen/am Fenster stehen/auf dem Spielplatz
// spielen/in der Mensa essen/im Schwimmbad schwimmen/am Computer
// arbeiten/Deutsch sprechen; numerals السبعمائة والتاسع/الثمانمائة
// والعاشر/fünftausendster/siebeneinhalb Millionen plus counter
// forms above; copy نسخة منقحة/(نسخة منقحة)/[منقحة]/{منقحة}/
// «منقحة»/(revised version)/النسخة المنقحة/- نسخة منقحة; dictation
// lernen/spielen/essen/schwimmen/arbeiten phrase twins; grammar
// اختر الإجابة المناسبة من الاختيارات/حدد الإجابة الصحيحة/Ergänze
// die Lücke mit dem richtigen Wort/complete the blank with the
// correct word/املأ الفراغ بالكلمة الصحيحة. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round66Teaching20261221.test.ts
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

check('deadline: ينتهي موعد التسليم في/تسليم الواجب متاح حتى/Bitte geben Sie … ab/The homework deadline is', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R65.
  assert.equal(parseHomeworkDateMs('موعد تسليم الواجب 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('يجب تسليم الواجب قبل 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Die Hausaufgabe ist bis 21.12.2026 23:59 abzugeben'), pm);
  for (const s of [
    'ينتهي موعد التسليم في 21.12.2026 23:59',
    'تسليم الواجب متاح حتى 21.12.2026 23:59',
    'Bitte geben Sie die Hausaufgabe bis 21.12.2026 23:59 ab',
    'Please hand in your homework by 21.12.2026 23:59',
    'The homework deadline is 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('ينتهي موعد التسليم في 21.12.2026'), '2026-12-21',
    "'ينتهي موعد التسليم في …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('ينتهي موعد التسليم في 31.02.2026 23:59')),
    'impossible ينتهي موعد التسليم في date rolled over');
});

check('game: ستة وعشرون إجابة/ثلاثون/sechsundzwanzig/dreißig/عمل رائع، لقد فزت', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('عشرون إجابة صحيحة')?.score, 20);
  assert.equal(score('ستة وعشرون إجابة صحيحة')?.score, 26,
    "'ستة وعشرون إجابة صحيحة' score zeroed");
  assert.equal(score('سبعة وعشرون إجابة صحيحة')?.score, 27);
  assert.equal(score('ثمانية وعشرون إجابة صحيحة')?.score, 28);
  assert.equal(score('ثلاثون إجابة صحيحة')?.score, 30);
  assert.equal(score('أجبت عن ثلاثين سؤالا')?.score, 30);
  assert.equal(score('sechsundzwanzig richtige Antworten')?.score, 26);
  assert.equal(score('siebenundzwanzig richtige Antworten')?.score, 27);
  assert.equal(score('dreißig richtige Antworten')?.score, 30);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('zehn Minuten'), 600);
  assert.equal(dur('elf Minuten und zehn Sekunden'), 670);
  assert.equal(dur('zwölf Minuten'), 720);
  for (const p of ['عمل رائع، لقد فزت', 'رائع، لقد نجحت', 'Great job, you passed']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح في اللعبة', 'du hast nicht gewonnen', 'لم تفز في اللعبة']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'عمل رائع، لقد فزت' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: عشرة مليارات ونصف/عشرة تريليونات/elf Billionen/٧٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['سبعمائة ألف', 700000],
    ['عشرة مليارات ونصف', 10500000000], ['zehneinhalb Milliarden', 10500000000],
    ['عشرة تريليونات', 10000000000000], ['elf Billionen', 11000000000000],
    ['٧٫٥ مليار', 7500000000],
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

check('verbs: im Klassenzimmer lernen/am Fenster stehen/auf dem Spielplatz spielen/Deutsch sprechen phrases', () => {
  // Pass neighbor.
  assert.equal(getVerbByInfinitive('im Garten spielen')?.infinitive, 'spielen');
  for (const [v, want] of [
    ['im Klassenzimmer lernen', 'lernen'],
    ['am Fenster stehen', 'stehen'],
    ['auf dem Spielplatz spielen', 'spielen'],
    ['in der Mensa essen', 'essen'],
    ['im Schwimmbad schwimmen', 'schwimmen'],
    ['am Computer arbeiten', 'arbeiten'],
    ['Deutsch sprechen', 'sprechen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('im Klassenzimmer lernen')?.ich, 'lerne');
  assert.equal(conjugateGermanVerb('am Fenster stehen')?.ich, 'stehe');
  assert.equal(conjugateGermanVerb('auf dem Spielplatz spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('in der Mensa essen')?.ich, 'esse');
  assert.equal(conjugateGermanVerb('im Schwimmbad schwimmen')?.ich, 'schwimme');
  assert.equal(conjugateGermanVerb('am Computer arbeiten')?.ich, 'arbeite');
  assert.equal(conjugateGermanVerb('Deutsch sprechen')?.ich, 'spreche');
  assert.ok(searchVerbs('im Klassenzimmer lernen').some((v) => v.infinitive === 'lernen'),
    "search 'im Klassenzimmer lernen' empty");
  assert.ok(searchVerbs('auf dem Spielplatz spielen').some((v) => v.infinitive === 'spielen'),
    "search 'auf dem Spielplatz spielen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: السبعمائة والتاسع/الثمانمائة والعاشر/fünftausendster/siebeneinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('الخمسمائة والسابع'), '507');
  assert.equal(num('viereinhalb Millionen'), '4500000');
  assert.equal(num('السبعمائة والتاسع'), '709', "'السبعمائة والتاسع' got no badge");
  assert.equal(num('الثمانمائة والعاشر'), '810');
  assert.equal(num('fünftausendster'), '5000.');
  assert.equal(num('siebeneinhalb Millionen'), '7500000');
  assert.equal(num('عشرة مليارات ونصف'), '10500000000');
  assert.equal(num('zehneinhalb Milliarden'), '10500000000');
  assert.equal(num('عشرة تريليونات'), '10000000000000');
  assert.equal(num('elf Billionen'), '11000000000000');
  assert.equal(num('٧٫٥ مليار'), '7500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة منقحة/(نسخة منقحة)/[منقحة]/{منقحة}/«منقحة»/(revised version)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة محدثة'), 'Set');
  assert.equal(stripCopySuffix('Set [جديد]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة منقحة'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة منقحة)'), 'Set');
  assert.equal(stripCopySuffix('Set [منقحة]'), 'Set');
  assert.equal(stripCopySuffix('Set {منقحة}'), 'Set');
  assert.equal(stripCopySuffix('Set «منقحة»'), 'Set');
  assert.equal(stripCopySuffix('Set (revised version)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المنقحة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة منقحة'), 'Set');
  assert.equal(stripCopySuffix('Revised Version lernen'), 'Revised Version lernen');
});

check('dictation deck: lernen/spielen/essen/schwimmen/arbeiten phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'lernen', arabic: 'يتعلم' },
    { id: '2', german: 'im Klassenzimmer lernen', arabic: 'يتعلم في الفصل' },
    { id: '3', german: 'spielen', arabic: 'يلعب' },
    { id: '4', german: 'auf dem Spielplatz spielen', arabic: 'يلعب في الملعب' },
    { id: '5', german: 'essen', arabic: 'يأكل' },
    { id: '6', german: 'in der Mensa essen', arabic: 'يأكل في المطعم' },
    { id: '7', german: 'schwimmen', arabic: 'يسبح' },
    { id: '8', german: 'im Schwimmbad schwimmen', arabic: 'يسبح في حمام السباحة' },
    { id: '9', german: 'arbeiten', arabic: 'يعمل' },
    { id: '10', german: 'am Computer arbeiten', arabic: 'يعمل على الحاسوب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['lernen', 'spielen', 'essen', 'schwimmen', 'arbeiten'],
    'same word dealt again Klassenzimmer/Spielplatz/Mensa/Schwimmbad/Computer form');
});

check('grammar types: اختر الإجابة المناسبة من الاختيارات/حدد الإجابة الصحيحة/Ergänze die Lücke mit dem richtigen Wort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Setze das richtige Wort in die Lücke ein'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة المناسبة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('حدد الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem richtigen Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('complete the blank with the correct word'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('املأ الفراغ بالكلمة الصحيحة'), 'fill_blank');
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
