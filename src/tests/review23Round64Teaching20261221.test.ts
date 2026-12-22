// Review23 ROUND64 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R63 (checklist 46): deadline تسليم الواجب في موعد
// أقصاه/لا يتأخر تسليم الواجب عن/يغلق باب التسليم في/Die Abgabe
// ist bis … möglich/Bitte gib die Hausaufgabe bis … ab/Hand in
// your homework by/Homework is due on; game ست عشرة إجابة صحيحة/
// سبع عشرة/ثماني عشرة/تسع عشرة/أجبت عن ستة عشر سؤالا/sechzehn
// richtige Antworten/neunzehn/sechs Minuten und dreißig Sekunden/
// أنت الفائز/Gut gemacht, du hast gewonnen/Well done, you won
// (negations stay failed, victory still >=60%); counters تسعة
// مليارات ونصف/neuneinhalb Milliarden/ثمانية تريليونات/neun
// Billionen/٥٫٥ مليار across every duplicated parser (caps kept,
// سبعمائة ألف neighbor passes); verb phrases auf dem Markt
// kaufen/im Büro arbeiten/an der Tafel schreiben/im Kino sehen/
// im Café trinken/in der Bibliothek lesen; numerals ثلاثون
// بالمائة/الأربعمائة والسادس/dreitausendster/eineinhalb Millionen
// plus counter forms above; copy نسخة جديدة/(جديد)/[نسخة حديثة]/
// {نسخة أخرى}/«نسخة أخرى»/[neue Version]/[new version]/النسخة
// الجديدة/- نسخة جديدة; dictation kaufen/arbeiten/schreiben/
// sehen/lesen phrase twins; grammar اختر الإجابة الصحيحة من بين
// القوسين/أكمل الفراغ بالكلمة المناسبة/Fülle die Lücke mit dem
// passenden Wort/Ergänze den Satz mit dem passenden Wort. ß never
// folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round64Teaching20261221.test.ts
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

check('deadline: تسليم الواجب في موعد أقصاه/يغلق باب التسليم في/Die Abgabe ist bis … möglich', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R63.
  assert.equal(parseHomeworkDateMs('آخر موعد للتسليم هو 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Submit your homework by 21.12.2026 23:59'), pm);
  for (const s of [
    'تسليم الواجب في موعد أقصاه 21.12.2026 23:59',
    'لا يتأخر تسليم الواجب عن 21.12.2026 23:59',
    'يغلق باب التسليم في 21.12.2026 23:59',
    'Die Abgabe ist bis 21.12.2026 23:59 möglich',
    'Bitte gib die Hausaufgabe bis 21.12.2026 23:59 ab',
    'Hand in your homework by 21.12.2026 23:59',
    'Homework is due on 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('يغلق باب التسليم في 21.12.2026'), '2026-12-21',
    "'يغلق باب التسليم في …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('يغلق باب التسليم في 31.02.2026 23:59')),
    'impossible يغلق باب التسليم في date rolled over');
});

check('game: ست عشرة إجابة/تسع عشرة/sechs Minuten und dreißig Sekunden/أنت الفائز', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('ثلاث عشرة إجابة صحيحة')?.score, 13);
  assert.equal(score('ست عشرة إجابة صحيحة')?.score, 16,
    "'ست عشرة إجابة صحيحة' score zeroed");
  assert.equal(score('سبع عشرة إجابة صحيحة')?.score, 17);
  assert.equal(score('ثماني عشرة إجابة صحيحة')?.score, 18);
  assert.equal(score('تسع عشرة إجابة صحيحة')?.score, 19);
  assert.equal(score('أجبت عن ستة عشر سؤالا')?.score, 16);
  assert.equal(score('sechzehn richtige Antworten')?.score, 16);
  assert.equal(score('siebzehn richtige Antworten')?.score, 17);
  assert.equal(score('achtzehn richtige Antworten')?.score, 18);
  assert.equal(score('neunzehn richtige Antworten')?.score, 19);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('fünf Minuten und fünfundvierzig Sekunden'), 345);
  assert.equal(dur('sechs Minuten und dreißig Sekunden'), 390,
    "'sechs Minuten und dreißig Sekunden' dropped");
  assert.equal(dur('sieben Minuten und zwanzig Sekunden'), 440);
  assert.equal(dur('acht Minuten'), 480);
  for (const p of ['أنت الفائز', 'Gut gemacht, du hast gewonnen', 'Well done, you won']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح في اللعبة', 'nicht gewonnen', 'لم تفز']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'أنت الفائز' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: تسعة مليارات ونصف/ثمانية تريليونات/٥٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['سبعمائة ألف', 700000],
    ['تسعة مليارات ونصف', 9500000000], ['neuneinhalb Milliarden', 9500000000],
    ['ثمانية تريليونات', 8000000000000], ['neun Billionen', 9000000000000],
    ['٥٫٥ مليار', 5500000000],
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

check('verbs: auf dem Markt kaufen/im Büro arbeiten/an der Tafel schreiben phrases', () => {
  // Pass neighbor.
  assert.equal(getVerbByInfinitive('im Meer schwimmen')?.infinitive, 'schwimmen');
  for (const [v, want] of [
    ['auf dem Markt kaufen', 'kaufen'],
    ['im Büro arbeiten', 'arbeiten'],
    ['an der Tafel schreiben', 'schreiben'],
    ['im Kino sehen', 'sehen'],
    ['im Café trinken', 'trinken'],
    ['in der Bibliothek lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('auf dem Markt kaufen')?.ich, 'kaufe');
  assert.equal(conjugateGermanVerb('im Büro arbeiten')?.ich, 'arbeite');
  assert.equal(conjugateGermanVerb('an der Tafel schreiben')?.ich, 'schreibe');
  assert.equal(conjugateGermanVerb('im Kino sehen')?.ich, 'sehe');
  assert.equal(conjugateGermanVerb('im Café trinken')?.ich, 'trinke');
  assert.equal(conjugateGermanVerb('in der Bibliothek lesen')?.ich, 'lese');
  assert.ok(searchVerbs('auf dem Markt kaufen').some((v) => v.infinitive === 'kaufen'),
    "search 'auf dem Markt kaufen' empty");
  assert.ok(searchVerbs('in der Bibliothek lesen').some((v) => v.infinitive === 'lesen'),
    "search 'in der Bibliothek lesen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: ثلاثون بالمائة/الأربعمائة والسادس/تسعة مليارات ونصف', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('عشرة بالمائة'), '10%');
  assert.equal(num('الثلاثمائة والخمسة'), '305');
  assert.equal(num('ثلاثون بالمائة'), '30%', "'ثلاثون بالمائة' got no badge");
  assert.equal(num('ستون بالمائة'), '60%');
  assert.equal(num('تسعون بالمائة'), '90%');
  assert.equal(num('الأربعمائة والسادس'), '406');
  assert.equal(num('dreitausendster'), '3000.');
  assert.equal(num('eineinhalb Millionen'), '1500000');
  assert.equal(num('تسعة مليارات ونصف'), '9500000000');
  assert.equal(num('neuneinhalb Milliarden'), '9500000000');
  assert.equal(num('ثمانية تريليونات'), '8000000000000');
  assert.equal(num('neun Billionen'), '9000000000000');
  assert.equal(num('٥٫٥ مليار'), '5500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة جديدة/(جديد)/[نسخة حديثة]/{نسخة أخرى}/[neue Version]', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set {النسخة الثانية}'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مكررة'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة جديدة'), 'Set');
  assert.equal(stripCopySuffix('Set (جديد)'), 'Set');
  assert.equal(stripCopySuffix('Set [نسخة حديثة]'), 'Set');
  assert.equal(stripCopySuffix('Set {نسخة أخرى}'), 'Set');
  assert.equal(stripCopySuffix('Set «نسخة أخرى»'), 'Set');
  assert.equal(stripCopySuffix('Set [neue Version]'), 'Set');
  assert.equal(stripCopySuffix('Set [new version]'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الجديدة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة جديدة'), 'Set');
  assert.equal(stripCopySuffix('Neue Version lernen'), 'Neue Version lernen');
});

check('dictation deck: kaufen/arbeiten/schreiben/sehen/lesen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kaufen', arabic: 'يشتري' },
    { id: '2', german: 'auf dem Markt kaufen', arabic: 'يشتري من السوق' },
    { id: '3', german: 'arbeiten', arabic: 'يعمل' },
    { id: '4', german: 'im Büro arbeiten', arabic: 'يعمل في المكتب' },
    { id: '5', german: 'schreiben', arabic: 'يكتب' },
    { id: '6', german: 'an der Tafel schreiben', arabic: 'يكتب على السبورة' },
    { id: '7', german: 'sehen', arabic: 'يرى' },
    { id: '8', german: 'im Kino sehen', arabic: 'يرى في السينما' },
    { id: '9', german: 'lesen', arabic: 'يقرأ' },
    { id: '10', german: 'in der Bibliothek lesen', arabic: 'يقرأ في المكتبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kaufen', 'arbeiten', 'schreiben', 'sehen', 'lesen'],
    'same word dealt again Markt/Büro/Tafel/Kino/Bibliothek form');
});

check('grammar types: اختر الإجابة الصحيحة من بين القوسين/أكمل الفراغ/Fülle die Lücke', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('ضع خطا تحت الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Setze das passende Wort ein'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من بين القوسين'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('أكمل الفراغ بالكلمة المناسبة'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Fülle die Lücke mit dem passenden Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze den Satz mit dem passenden Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('complete the sentence with the correct word'), 'fill_blank');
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
