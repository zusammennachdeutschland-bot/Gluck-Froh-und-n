// Review23 ROUND57 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R56: deadline Abgabe spätestens/Einzureichen bis zum/
// Hausaufgaben bis/Hand it in by/Submit before/آخر تسليم/يتسلم قبل/
// موعد نهائي للتسليم/Abgabetermin ist der; game Punkte geschafft/
// Deine Punktzahl/You scored/حصلت على نقاط/جبت 8 من 10/vier Sterne/
// نسبة الدقة/two minutes/Zeit: 90 Sekunden/Du hast bestanden/
// مبروك نجحت/you passed; counters مليار ونصف/نصف مليار/مائتا مليون/
// drei Milliarden/eine halbe Milliarde/fünfundzwanzig Millionen/
// نصف ألف across every duplicated parser (caps kept); idiom verbs
// Sport/Hausaufgaben/das Bett machen, Rad/Auto fahren, spazieren/
// einkaufen gehen; numerals أربعة أسباع/الواحد والعشرون/hundertster/
// der erste/ein Paar/دزينة; copy النسخة الثانية من/zweite Kopie von/
// second copy of/Set (2. Kopie); dictation machen/fahren/gehen
// idiom twins; grammar Lücken ausfüllen/complete the sentences/
// اختر/choose the correct answer/رتب الجمل/answer the question.
// ß never folded; matching/true-false/star/time-first stay partials.
// Max A2. Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round57Teaching20261221.test.ts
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

check('deadline: bis zum/Hand it in/Submit before/يتسلم قبل/ist der', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Abgabe spätestens 21.12.2026 23:59',
    'Einzureichen bis zum 21.12.2026 23:59',
    'Abzugeben bis zum 21.12.2026 23:59',
    'Hausaufgaben bis 21.12.2026 23:59',
    'Hausaufgaben bis zum 21.12.2026 23:59',
    'Abgabetermin ist der 21.12.2026 23:59',
    'Abgabetermin ist am 21.12.2026 23:59',
    'Hand it in by 21.12.2026 23:59',
    'Turn it in by 21.12.2026 23:59',
    'Submit before 21.12.2026 23:59',
    'Hand in before 21.12.2026 23:59',
    'آخر تسليم 21.12.2026 23:59',
    'الواجب يتسلم قبل 21.12.2026 23:59',
    'لازم يتسلم قبل 21.12.2026 23:59',
    'المطلوب تسليمه قبل 21.12.2026 23:59',
    'موعد نهائي للتسليم 21.12.2026 23:59',
    'حد أقصى للتسليم 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzureichen bis zum 21.12.2026'), '2026-12-21',
    "'Einzureichen bis zum …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Submit before 31.02.2026 23:59')),
    'impossible Submit-before date rolled over');
});

check('game: Punkte geschafft/You scored/جبت/vier Sterne/Du hast bestanden', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['8 Punkte geschafft', 8, undefined], ['Deine Punktzahl: 8', 8, undefined],
    ['You scored 8', 8, undefined], ['Score 8 points', 8, undefined],
    ['8 points scored', 8, undefined],
    ['حصلت على 8 نقاط', 8, undefined], ['جبت 8 من 10', 8, 10],
    ['8 نقاط من 10', 8, 10],
    ['vier Sterne', 4, undefined], ['أربعة نجوم', 4, undefined],
    ['Richtig: 8', 8, undefined], ['8 richtig, 2 falsch', 8, undefined],
    ['8 correct, 2 wrong', 8, undefined],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    if (max !== undefined) assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const a of ['نسبة الدقة 80%', 'دقتك 80%', 'Richtigkeit: 80%']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, 80, `'${a}' accuracy zeroed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('two minutes'), 120, "'two minutes' dropped");
  assert.equal(dur('three minutes'), 180);
  assert.equal(dur('one and a half minutes'), 90, "'one and a half minutes' dropped");
  assert.equal(dur('Zeit: 90 Sekunden'), 90, "'Zeit: 90 Sekunden' dropped");
  assert.equal(dur('Dauer: 90 Sekunden'), 90);
  assert.equal(dur('المدة: 90 ثانية'), 90);
  for (const p of [
    'Du hast bestanden', 'you passed', 'مبروك نجحت', 'اجتزت',
    'أحسنت نجحت', 'gerade so bestanden',
  ]) assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  for (const p of ['nicht geschafft', 'لم تنجح', 'ما نجحتش', 'did not pass', 'not passed']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
});

check('counters: مليار ونصف/نصف مليار/drei Milliarden survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مليار ونصف', 1500000000], ['نصف مليار', 500000000],
    ['ربع مليار', 250000000], ['ثلاثة مليارات ونصف', 3500000000],
    ['خمسة وعشرون مليونا', 25000000], ['ثلاثون مليونا', 30000000],
    ['مائتا مليون', 200000000], ['مئتا مليون', 200000000],
    ['drei Milliarden', 3000000000], ['eine halbe Milliarde', 500000000],
    ['anderthalb Milliarden', 1500000000], ['1,5 Milliarden', 1500000000],
    ['fünfundzwanzig Millionen', 25000000], ['dreißig Millionen', 30000000],
    ['zweihundert Millionen', 200000000],
    ['نصف ألف', 500], ['ألف ونصف', 1500],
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

check('verbs: Sport machen/Rad fahren/spazieren gehen idioms', () => {
  for (const [v, want] of [
    ['das Bett machen', 'machen'],
    ['Sport machen', 'machen'], ['Hausaufgaben machen', 'machen'],
    ['Einkäufe machen', 'machen'], ['eine Pause machen', 'machen'],
    ['sich Sorgen machen', 'machen'], ['sich Gedanken machen', 'machen'],
    ['sich fertig machen', 'machen'], ['sich bereit machen', 'machen'],
    ['Rad fahren', 'fahren'], ['Auto fahren', 'fahren'],
    ['mit dem Bus fahren', 'fahren'],
    ['zu Fuß gehen', 'gehen'], ['spazieren gehen', 'gehen'],
    ['einkaufen gehen', 'gehen'], ['schwimmen gehen', 'gehen'],
    ['in die Schule gehen', 'gehen'], ['nach Hause gehen', 'gehen'],
    ['ins Bett gehen', 'gehen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('Sport machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('Rad fahren')?.ich, 'fahre');
  assert.equal(conjugateGermanVerb('spazieren gehen')?.ich, 'gehe');
  assert.ok(searchVerbs('Sport machen').some((v) => v.infinitive === 'machen'),
    "search 'Sport machen' empty");
  assert.ok(searchVerbs('Rad fahren').some((v) => v.infinitive === 'fahren'),
    "search 'Rad fahren' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: أسباع/الواحد والعشرون/hundertster/der erste/ein Paar', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('أربعة أسباع'), '4/7', "'أربعة أسباع' got no badge");
  assert.equal(num('خمسة أتساع'), '5/9');
  assert.equal(num('ستة أسباع'), '6/7');
  assert.equal(num('النصفان'), '1/2');
  assert.equal(num('الواحد والعشرون'), '21.');
  assert.equal(num('الواحدة والعشرون'), '21.');
  assert.equal(num('hundertster'), '100.');
  assert.equal(num('tausendster'), '1000.');
  assert.equal(num('der erste'), '1.');
  assert.equal(num('die zweite'), '2.');
  assert.equal(num('das dritte'), '3.');
  assert.equal(num('ein Paar'), '2');
  assert.equal(num('zwei Paar'), '4');
  assert.equal(num('دزينة'), '12');
  assert.equal(num('الملياران'), '2000000000');
  assert.equal(num('مليار ونصف'), '1500000000');
  assert.equal(num('نصف مليار'), '500000000');
  assert.equal(num('مائتا مليون'), '200000000');
  assert.equal(num('eine halbe Milliarde'), '500000000');
  assert.equal(num('anderthalb Milliarden'), '1500000000');
  assert.equal(num('fünfundzwanzig Millionen'), '25000000');
  assert.equal(num('dreißig Millionen'), '30000000');
  assert.equal(num('zweihundert Millionen'), '200000000');
  assert.equal(num('نصف ألف'), '500');
  assert.equal(num('ألف ونصف'), '1500');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: النسخة الثانية من/zweite Kopie von/second copy of', () => {
  assert.equal(stripCopySuffix('النسخة الثانية من Set'), 'Set');
  assert.equal(stripCopySuffix('النسخة الأولى من Set'), 'Set');
  assert.equal(stripCopySuffix('النسخة المكررة من Set'), 'Set');
  assert.equal(stripCopySuffix('النسخة 2 من Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة مكررة: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة (2) Set'), 'Set');
  assert.equal(stripCopySuffix('2. Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('zweite Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('second copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Set (2. Kopie)'), 'Set');
  assert.equal(stripCopySuffix('Set (second copy)'), 'Set');
  assert.equal(stripCopySuffix('Set - zweite Kopie'), 'Set');
  assert.equal(stripCopySuffix('Kopie der Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('copy of a copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: machen/fahren/gehen idiom twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'machen', arabic: 'يعمل' },
    { id: '2', german: 'Sport machen', arabic: 'يمارس الرياضة' },
    { id: '3', german: 'Hausaufgaben machen', arabic: 'يعمل الواجب' },
    { id: '4', german: 'das Bett machen', arabic: 'يرتب السرير' },
    { id: '5', german: 'fahren', arabic: 'يسوق' },
    { id: '6', german: 'Rad fahren', arabic: 'يركب الدراجة' },
    { id: '7', german: 'gehen', arabic: 'يذهب' },
    { id: '8', german: 'spazieren gehen', arabic: 'يتمشى' },
    { id: '9', german: 'einkaufen gehen', arabic: 'يذهب للتسوق' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['machen', 'fahren', 'gehen'],
    'same word dealt again Sport/Rad/spazieren form');
});

check('grammar types: Lücken ausfüllen/اختر/choose the correct answer/رتب الجمل', () => {
  assert.equal(canonicalGrammarExerciseType('Lücken ausfüllen'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Vervollständige die Sätze'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('complete the sentences'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('املأ الفراغات بالكلمة المناسبة'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر من بين الإجابات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('choose the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('select the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Kreuze die richtige Antwort an'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('ضع علامة صح على الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Bringe die Wörter in die richtige Reihenfolge'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('رتب الجمل'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('رتّب الجمل'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('arrange the words'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('order the sentences'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Ordne die Wörter zu Sätzen'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('كون جملة'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('make sentences'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('form sentences'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('fix the mistake'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Beantworte die Frage'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('أجب عن السؤال'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('answer the question'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('Schreibe einen Satz'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('اكتب جملة'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('write a sentence'), 'short_answer');
  // Integrator partials stay partial: no matching/true-false type exists.
  assert.equal(canonicalGrammarExerciseType('matching'), null);
  assert.equal(canonicalGrammarExerciseType('true_false'), null);
  assert.equal(canonicalGrammarExerciseType('Zuordnung'), null);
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
