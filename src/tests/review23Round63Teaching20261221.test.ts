// Review23 ROUND63 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R62 (checklist 46): deadline آخر موعد للتسليم هو/
// الموعد النهائي لتسليم الواجب/Die Hausaufgabe muss bis …
// abgegeben werden/Submit your homework by; game ثلاث عشرة إجابة
// صحيحة/أربع عشرة/خمس عشرة/أجبت عن ثلاثة عشر سؤالا/dreizehn
// richtige Antworten/fünf Minuten und fünfundvierzig Sekunden/
// أحسنت، فزت/رائع، فزت/Toll, du hast es geschafft (negations stay
// failed, victory still >=60%); counters سبعمائة ألف/
// siebenhunderttausend/ثمانمائة ألف/achthunderttausend/ثمانية
// مليارات ونصف/achteinhalb Milliarden/سبعة تريليونات/acht
// Billionen/٤٫٥ مليار across every duplicated parser (caps kept,
// أربعمائة ألف neighbor passes); verb phrases im Meer schwimmen/
// im Bett schlafen/in der Schule lernen/im Supermarkt einkaufen/
// am Strand spielen/in der Stadt wohnen; numerals عشرة بالمائة/
// عشرون بالمائة/خمسون بالمائة/الثلاثمائة والخمسة/zweitausendster
// plus counter forms above; copy {النسخة الثانية}/«النسخة
// الثانية»/نسخة مكررة/(مكرر)/النسخة ٢/[النسخة رقم اثنين]/
// [zweite Version]/[second version]; dictation schwimmen/
// schlafen/lernen/einkaufen/wohnen phrase twins; grammar ضع خطا
// تحت الإجابة الصحيحة/underline the correct answer/ضع الكلمة
// المناسبة في الفراغ/Setze das passende Wort ein. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round63Teaching20261221.test.ts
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

check('deadline: آخر موعد للتسليم هو/الموعد النهائي لتسليم الواجب/Die Hausaufgabe muss bis … abgegeben werden', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R62.
  assert.equal(parseHomeworkDateMs('ينتهي التسليم يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('يجب تسليم الواجب قبل 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد للتسليم هو 21.12.2026 23:59',
    'الموعد النهائي لتسليم الواجب 21.12.2026 23:59',
    'Die Hausaufgabe muss bis 21.12.2026 23:59 abgegeben werden',
    'Submit your homework by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد للتسليم هو 21.12.2026'), '2026-12-21',
    "'آخر موعد للتسليم هو …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد للتسليم هو 31.02.2026 23:59')),
    'impossible آخر موعد للتسليم هو date rolled over');
});

check('game: ثلاث عشرة إجابة/خمس عشرة/fünf Minuten und fünfundvierzig Sekunden/أحسنت، فزت', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('إحدى عشرة إجابة صحيحة')?.score, 11);
  assert.equal(score('ثلاث عشرة إجابة صحيحة')?.score, 13,
    "'ثلاث عشرة إجابة صحيحة' score zeroed");
  assert.equal(score('أربع عشرة إجابة صحيحة')?.score, 14);
  assert.equal(score('خمس عشرة إجابة صحيحة')?.score, 15);
  assert.equal(score('أجبت عن ثلاثة عشر سؤالا')?.score, 13);
  assert.equal(score('dreizehn richtige Antworten')?.score, 13);
  assert.equal(score('vierzehn richtige Antworten')?.score, 14);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('drei Minuten und fünfzehn Sekunden'), 195);
  assert.equal(dur('fünf Minuten und fünfundvierzig Sekunden'), 345,
    "'fünf Minuten und fünfundvierzig Sekunden' dropped");
  assert.equal(dur('zwölf Minuten'), 720);
  for (const p of ['أحسنت، فزت', 'رائع، فزت', 'Toll, du hast es geschafft']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح في اللعبة', 'nicht gewonnen', 'لم تفز']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'أحسنت، فزت' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: سبعمائة ألف/ثمانية مليارات ونصف/٤٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['أربعمائة ألف', 400000],
    ['سبعمائة ألف', 700000], ['siebenhunderttausend', 700000],
    ['ثمانمائة ألف', 800000], ['achthunderttausend', 800000],
    ['ثمانية مليارات ونصف', 8500000000], ['achteinhalb Milliarden', 8500000000],
    ['سبعة تريليونات', 7000000000000], ['acht Billionen', 8000000000000],
    ['٤٫٥ مليار', 4500000000],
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

check('verbs: im Meer schwimmen/im Bett schlafen/in der Schule lernen phrases', () => {
  // Pass neighbor.
  assert.equal(getVerbByInfinitive('in die Schule gehen')?.infinitive, 'gehen');
  for (const [v, want] of [
    ['im Meer schwimmen', 'schwimmen'],
    ['im Bett schlafen', 'schlafen'],
    ['in der Schule lernen', 'lernen'],
    ['im Supermarkt einkaufen', 'einkaufen'],
    ['am Strand spielen', 'spielen'],
    ['in der Stadt wohnen', 'wohnen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('im Meer schwimmen')?.ich, 'schwimme');
  assert.equal(conjugateGermanVerb('im Bett schlafen')?.ich, 'schlafe');
  assert.equal(conjugateGermanVerb('in der Schule lernen')?.ich, 'lerne');
  assert.equal(conjugateGermanVerb('im Supermarkt einkaufen')?.ich, 'kaufe ein');
  assert.equal(conjugateGermanVerb('am Strand spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('in der Stadt wohnen')?.ich, 'wohne');
  assert.ok(searchVerbs('im Meer schwimmen').some((v) => v.infinitive === 'schwimmen'),
    "search 'im Meer schwimmen' empty");
  assert.ok(searchVerbs('in der Stadt wohnen').some((v) => v.infinitive === 'wohnen'),
    "search 'in der Stadt wohnen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: عشرون بالمائة/الثلاثمائة والخمسة/ثمانية مليارات ونصف', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('zehn Prozent'), '10%');
  assert.equal(num('المائتان والسبعون'), '270.');
  assert.equal(num('عشرة بالمائة'), '10%', "'عشرة بالمائة' got no badge");
  assert.equal(num('عشرون بالمائة'), '20%');
  assert.equal(num('خمسون بالمائة'), '50%');
  assert.equal(num('الثلاثمائة والخمسة'), '305');
  assert.equal(num('zweitausendster'), '2000.');
  assert.equal(num('سبعمائة ألف'), '700000');
  assert.equal(num('siebenhunderttausend'), '700000');
  assert.equal(num('ثمانمائة ألف'), '800000');
  assert.equal(num('achthunderttausend'), '800000');
  assert.equal(num('ثمانية مليارات ونصف'), '8500000000');
  assert.equal(num('achteinhalb Milliarden'), '8500000000');
  assert.equal(num('سبعة تريليونات'), '7000000000000');
  assert.equal(num('acht Billionen'), '8000000000000');
  assert.equal(num('٤٫٥ مليار'), '4500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set {النسخة الثانية}/«النسخة الثانية»/نسخة مكررة/[zweite Version]', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set [النسخة الثالثة]'), 'Set');
  assert.equal(stripCopySuffix('Set (duplicate)'), 'Set');
  assert.equal(stripCopySuffix('Set {النسخة الثانية}'), 'Set');
  assert.equal(stripCopySuffix('Set «النسخة الثانية»'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مكررة'), 'Set');
  assert.equal(stripCopySuffix('Set (مكرر)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة ٢'), 'Set');
  assert.equal(stripCopySuffix('Set [النسخة رقم اثنين]'), 'Set');
  assert.equal(stripCopySuffix('Set [zweite Version]'), 'Set');
  assert.equal(stripCopySuffix('Set [second version]'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: schwimmen/schlafen/lernen/einkaufen/wohnen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schwimmen', arabic: 'يسبح' },
    { id: '2', german: 'im Meer schwimmen', arabic: 'يسبح في البحر' },
    { id: '3', german: 'schlafen', arabic: 'ينام' },
    { id: '4', german: 'im Bett schlafen', arabic: 'ينام في السرير' },
    { id: '5', german: 'lernen', arabic: 'يتعلم' },
    { id: '6', german: 'in der Schule lernen', arabic: 'يتعلم في المدرسة' },
    { id: '7', german: 'einkaufen', arabic: 'يتسوق' },
    { id: '8', german: 'im Supermarkt einkaufen', arabic: 'يتسوق في السوبر ماركت' },
    { id: '9', german: 'wohnen', arabic: 'يسكن' },
    { id: '10', german: 'in der Stadt wohnen', arabic: 'يسكن في المدينة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schwimmen', 'schlafen', 'lernen', 'einkaufen', 'wohnen'],
    'same word dealt again Meer/Bett/Schule/Supermarkt/Stadt form');
});

check('grammar types: ضع خطا تحت الإجابة الصحيحة/underline the correct answer/Setze das passende Wort ein', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('Unterstreiche die richtige Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('أكمل الجملة'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('ضع خطا تحت الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('underline the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('ضع الكلمة المناسبة في الفراغ'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Setze das passende Wort ein'), 'fill_blank');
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
