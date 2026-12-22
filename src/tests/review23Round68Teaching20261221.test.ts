// Review23 ROUND68 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R67 (checklist 46): deadline الموعد الأخير لتسليم
// الواجب/يجب تسليم الواجب في موعد أقصاه/ينتهي وقت تسليم الواجب
// في/باب تسليم الواجب يغلق في/Die Hausaufgabe muss spätestens bis
// … abgegeben werden/Homework is due by/Please submit the homework
// by; game أربعة وثلاثون إجابة صحيحة/خمسة وثلاثون/ستة وثلاثون/
// واحد وأربعون/خمسون/vierunddreißig richtige Antworten/
// fünfunddreißig/einundvierzig/fünfzig/ثماني عشرة دقيقة/أحسنت،
// أنت الفائز/You are the winner (negations stay failed, victory
// still >=60%); counters اثنا عشر مليارا ونصف/zwölfeinhalb
// Milliarden/ثلاثة عشر تريليونا/dreizehn Billionen/٩٫٥ مليار
// across every duplicated parser (caps kept, أحد عشر مليارا ونصف
// neighbor passes); verb phrases in der Schule arbeiten/im
// Restaurant essen/auf dem Land wohnen/am Meer sitzen/im Wald
// laufen/an der Ampel stehen/am Bahnhof warten; numerals
// التسعمائة والثاني عشر/siebentausendster/neuneinhalb Millionen
// plus counter forms above; copy نسخة معتمدة/(نسخة معتمدة)/
// [معتمدة]/{معتمدة}/«معتمدة»/(approved version)/النسخة المعتمدة/
// - نسخة معتمدة; dictation arbeiten/essen/wohnen/sitzen/laufen/
// stehen/warten phrase twins; grammar اختر الإجابة الصحيحة من بين
// الاختيارات/اختر الكلمة الصحيحة من الاختيارات/Wähle die
// richtige Antwort aus den Optionen/Ergänze die Lücke mit dem
// passenden Wort/Choose the right word to complete the sentence.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round68Teaching20261221.test.ts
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

check('deadline: الموعد الأخير لتسليم الواجب/موعد أقصاه/Die Hausaufgabe muss spätestens bis', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R67.
  assert.equal(parseHomeworkDateMs('آخر موعد لتسليم الواجب 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Bitte die Hausaufgabe bis 21.12.2026 23:59 abgeben'), pm);
  assert.equal(parseHomeworkDateMs('Homework must be submitted by 21.12.2026 23:59'), pm);
  for (const s of [
    'الموعد الأخير لتسليم الواجب 21.12.2026 23:59',
    'يجب تسليم الواجب في موعد أقصاه 21.12.2026 23:59',
    'ينتهي وقت تسليم الواجب في 21.12.2026 23:59',
    'باب تسليم الواجب يغلق في 21.12.2026 23:59',
    'Die Hausaufgabe muss spätestens bis 21.12.2026 23:59 abgegeben werden',
    'Homework is due by 21.12.2026 23:59',
    'Please submit the homework by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('الموعد الأخير لتسليم الواجب 21.12.2026'), '2026-12-21',
    "'الموعد الأخير لتسليم الواجب …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('الموعد الأخير لتسليم الواجب 31.02.2026 23:59')),
    'impossible الموعد الأخير لتسليم الواجب date rolled over');
});

check('game: أربعة وثلاثون إجابة/خمسون/vierunddreißig/fünfzig/أحسنت، أنت الفائز', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('أربعون إجابة صحيحة')?.score, 40);
  assert.equal(score('أربعة وثلاثون إجابة صحيحة')?.score, 34,
    "'أربعة وثلاثون إجابة صحيحة' score zeroed");
  assert.equal(score('خمسة وثلاثون إجابة صحيحة')?.score, 35);
  assert.equal(score('ستة وثلاثون إجابة صحيحة')?.score, 36);
  assert.equal(score('واحد وأربعون إجابة صحيحة')?.score, 41);
  assert.equal(score('خمسون إجابة صحيحة')?.score, 50);
  assert.equal(score('أجبت عن خمسين سؤالا')?.score, 50);
  assert.equal(score('vierunddreißig richtige Antworten')?.score, 34);
  assert.equal(score('fünfunddreißig richtige Antworten')?.score, 35);
  assert.equal(score('einundvierzig richtige Antworten')?.score, 41);
  assert.equal(score('fünfzig richtige Antworten')?.score, 50);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('سبع عشرة دقيقة'), 1020);
  assert.equal(dur('ثماني عشرة دقيقة'), 1080);
  assert.equal(dur('تسع عشرة دقيقة'), 1140);
  for (const p of ['أحسنت، أنت الفائز', 'مبروك، أنت الفائز', 'You are the winner']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح في هذه الجولة', 'you failed this time', 'لم تفز في هذه الجولة']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'أحسنت، أنت الفائز' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: اثنا عشر مليارا ونصف/ثلاثة عشر تريليونا/dreizehn Billionen/٩٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['أحد عشر مليارا ونصف', 11500000000],
    ['اثنا عشر مليارا ونصف', 12500000000], ['zwölfeinhalb Milliarden', 12500000000],
    ['ثلاثة عشر تريليونا', 13000000000000], ['dreizehn Billionen', 13000000000000],
    ['٩٫٥ مليار', 9500000000],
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

check('verbs: in der Schule arbeiten/im Restaurant essen/auf dem Land wohnen/am Meer sitzen phrases', () => {
  // Pass neighbor.
  assert.equal(getVerbByInfinitive('am Handy spielen')?.infinitive, 'spielen');
  for (const [v, want] of [
    ['in der Schule arbeiten', 'arbeiten'],
    ['im Restaurant essen', 'essen'],
    ['auf dem Land wohnen', 'wohnen'],
    ['am Meer sitzen', 'sitzen'],
    ['im Wald laufen', 'laufen'],
    ['an der Ampel stehen', 'stehen'],
    ['am Bahnhof warten', 'warten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('in der Schule arbeiten')?.ich, 'arbeite');
  assert.equal(conjugateGermanVerb('im Restaurant essen')?.ich, 'esse');
  assert.equal(conjugateGermanVerb('auf dem Land wohnen')?.ich, 'wohne');
  assert.equal(conjugateGermanVerb('am Meer sitzen')?.ich, 'sitze');
  assert.equal(conjugateGermanVerb('im Wald laufen')?.ich, 'laufe');
  assert.equal(conjugateGermanVerb('an der Ampel stehen')?.ich, 'stehe');
  assert.equal(conjugateGermanVerb('am Bahnhof warten')?.ich, 'warte');
  assert.ok(searchVerbs('in der Schule arbeiten').some((v) => v.infinitive === 'arbeiten'),
    "search 'in der Schule arbeiten' empty");
  assert.ok(searchVerbs('am Bahnhof warten').some((v) => v.infinitive === 'warten'),
    "search 'am Bahnhof warten' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والثاني عشر/siebentausendster/neuneinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والحادي عشر'), '911');
  assert.equal(num('achteinhalb Millionen'), '8500000');
  assert.equal(num('التسعمائة والثاني عشر'), '912', "'التسعمائة والثاني عشر' got no badge");
  assert.equal(num('siebentausendster'), '7000.');
  assert.equal(num('neuneinhalb Millionen'), '9500000');
  assert.equal(num('اثنا عشر مليارا ونصف'), '12500000000');
  assert.equal(num('zwölfeinhalb Milliarden'), '12500000000');
  assert.equal(num('ثلاثة عشر تريليونا'), '13000000000000');
  assert.equal(num('dreizehn Billionen'), '13000000000000');
  assert.equal(num('٩٫٥ مليار'), '9500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة معتمدة/(نسخة معتمدة)/[معتمدة]/{معتمدة}/«معتمدة»/(approved version)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة نهائية'), 'Set');
  assert.equal(stripCopySuffix('Set [نهائية]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة معتمدة'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة معتمدة)'), 'Set');
  assert.equal(stripCopySuffix('Set [معتمدة]'), 'Set');
  assert.equal(stripCopySuffix('Set {معتمدة}'), 'Set');
  assert.equal(stripCopySuffix('Set «معتمدة»'), 'Set');
  assert.equal(stripCopySuffix('Set (approved version)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المعتمدة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة معتمدة'), 'Set');
  assert.equal(stripCopySuffix('Approved Version lernen'), 'Approved Version lernen');
});

check('dictation deck: arbeiten/essen/wohnen/sitzen/laufen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'arbeiten', arabic: 'يعمل' },
    { id: '2', german: 'in der Schule arbeiten', arabic: 'يعمل في المدرسة' },
    { id: '3', german: 'essen', arabic: 'يأكل' },
    { id: '4', german: 'im Restaurant essen', arabic: 'يأكل في المطعم' },
    { id: '5', german: 'wohnen', arabic: 'يسكن' },
    { id: '6', german: 'auf dem Land wohnen', arabic: 'يسكن في الريف' },
    { id: '7', german: 'sitzen', arabic: 'يجلس' },
    { id: '8', german: 'am Meer sitzen', arabic: 'يجلس عند البحر' },
    { id: '9', german: 'laufen', arabic: 'يجري' },
    { id: '10', german: 'im Wald laufen', arabic: 'يجري في الغابة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['arbeiten', 'essen', 'wohnen', 'sitzen', 'laufen'],
    'same word dealt again Schule/Restaurant/Land/Meer/Wald form');
});

check('grammar types: اختر الإجابة الصحيحة من بين الاختيارات/Wähle die richtige Antwort aus den Optionen/Ergänze die Lücke mit dem passenden Wort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الكلمة المناسبة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze den Satz mit dem richtigen Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الكلمة الصحيحة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem passenden Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Choose the right word to complete the sentence'), 'fill_blank');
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
