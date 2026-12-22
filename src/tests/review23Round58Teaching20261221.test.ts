// Review23 ROUND58 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R57: deadline Abgabefrist bis/Einreichungsfrist/
// letzter Abgabetag/المهلة الأخيرة/تسلم الواجب قبل/Abgabe bis
// einschließlich/einzureichen bis spätestens; game سجلت 8 نقاط/
// 8 إجابات صحيحة/acht richtige Antworten/خمسة نجوم/You got 8 out
// of 10/Geschafft: 8 Punkte/نسبة الصح/durations in/nach/استغرقت/
// Zeit gebraucht/minute and a half/passed Du hast es geschafft/
// نجاح/أنجزت بنجاح; counters خمسون مليونا/vier Milliarden/
// fünfzig Millionen/2,5 Millionen/٣٫٥ مليون/تريليون/eine Billion/
// ألف مليار/tausend Milliarden/خمسة ملايين ونصف/fünfeinhalb
// Millionen/ملياران ونصف/zweieinhalb Milliarden across every
// duplicated parser (caps kept); idiom verbs Fotos/Musik/Lärm/
// Fehler/Urlaub machen, mit dem Zug/Fahrrad fahren, zur Schule/
// zum Arzt/ins Kino/zu Bett gehen, Fußball/Klavier spielen,
// Kaffee trinken, Frühstück essen, einen Termin haben; numerals
// خمسة أسباع/ثلاثة أتساع/الحادي والثلاثون/المائة والعشرون/
// zweihundertster/دزينتان/ثلاث دزينات/den dritten/نصف مليون;
// copy النسخة الثالثة من/dritte Kopie von/third copy of/new copy
// of/Kopie Nr. 2 von/Copy No. 2 of/Set (نسخة ثالثة); dictation
// spielen/haben/trinken/essen idiom twins; grammar Setze das
// richtige Wort ein/fill in the blanks/ضع الكلمة المناسبة/اختر من
// الاختيارات/reorder the sentences/رتب الكلمات لتكوين جملة/كون
// جملا/Finde den Fehler/صحح الخطأ/answer the questions.
// ß never folded; matching/true-false/star/time-first stay partials.
// Max A2. Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round58Teaching20261221.test.ts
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

check('deadline: Abgabefrist bis/Einreichungsfrist/المهلة الأخيرة/تسلم الواجب قبل', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Abgabefrist bis 21.12.2026 23:59',
    'Einreichungsfrist 21.12.2026 23:59',
    'Einreichungsfrist bis 21.12.2026 23:59',
    'letzter Abgabetag 21.12.2026 23:59',
    'Abgabe bis einschließlich 21.12.2026 23:59',
    'einzureichen bis spätestens 21.12.2026 23:59',
    'المهلة الأخيرة 21.12.2026 23:59',
    'الواجب لازم يتسلم 21.12.2026 23:59',
    'الواجب لازم يتسلم قبل 21.12.2026 23:59',
    'تسلم الواجب قبل 21.12.2026 23:59',
    'سلّم الواجب قبل 21.12.2026 23:59',
    'سلم الواجب قبل 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Abgabefrist bis 21.12.2026'), '2026-12-21',
    "'Abgabefrist bis …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Abgabefrist bis 31.02.2026 23:59')),
    'impossible Abgabefrist-bis date rolled over');
});

check('game: سجلت/إجابات صحيحة/acht richtige/You got/Geschafft/Du hast es geschafft', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['سجلت 8 نقاط', 8, undefined], ['سجلت 8 من 10', 8, 10],
    ['8 إجابات صحيحة', 8, undefined], ['8 أسئلة صحيحة', 8, undefined],
    ['acht richtige Antworten', 8, undefined],
    ['acht richtige Fragen', 8, undefined],
    ['خمسة نجوم', 5, undefined], ['خمس نجوم', 5, undefined],
    ['You got 8 out of 10', 8, 10], ['You got 8 points', 8, undefined],
    ['Geschafft: 8 Punkte', 8, undefined], ['Geschafft: 8 von 10', 8, 10],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    if (max !== undefined) assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const a of ['نسبة الصح 80%', 'نسبة صحة الإجابات 80%']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, 80, `'${a}' accuracy zeroed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('90 Sekunden gebraucht'), 90, "'90 Sekunden gebraucht' dropped");
  assert.equal(dur('in 90 Sekunden'), 90, "'in 90 Sekunden' dropped");
  assert.equal(dur('nach 90 Sekunden'), 90);
  assert.equal(dur('استغرقت 90 ثانية'), 90, "'استغرقت 90 ثانية' dropped");
  assert.equal(dur('في 90 ثانية'), 90);
  assert.equal(dur('Zeit gebraucht: 90 Sekunden'), 90);
  assert.equal(dur('Gebrauchte Zeit: 90 Sekunden'), 90);
  assert.equal(dur('الوقت المستغرق 90 ثانية'), 90);
  assert.equal(dur('minute and a half'), 90, "'minute and a half' dropped");
  assert.equal(dur('a minute and a half'), 90);
  for (const p of ['Du hast es geschafft', 'es geschafft', 'نجاح', 'أنجزت بنجاح', 'انجزت بنجاح']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht geschafft', 'لم تنجح', 'ما نجحتش', 'did not pass', 'not passed', 'راسب']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Du hast es geschafft' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: خمسون مليونا/vier Milliarden/2,5 Millionen/تريليون survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسون مليونا', 50000000], ['أربعون مليونا', 40000000],
    ['ستون مليونا', 60000000], ['سبعون مليونا', 70000000],
    ['vier Milliarden', 4000000000], ['fünf Milliarden', 5000000000],
    ['fünfzig Millionen', 50000000], ['vierzig Millionen', 40000000],
    ['sechzig Millionen', 60000000],
    ['2,5 Millionen', 2500000], ['2.5 Millionen', 2500000],
    ['٣٫٥ مليون', 3500000], ['2,5 Milliarden', 2500000000],
    ['تريليون', 1000000000000], ['eine Billion', 1000000000000],
    ['zwei Billionen', 2000000000000], ['ألف مليار', 1000000000000],
    ['tausend Milliarden', 1000000000000],
    ['خمسة ملايين ونصف', 5500000], ['fünfeinhalb Millionen', 5500000],
    ['ملياران ونصف', 2500000000], ['zweieinhalb Milliarden', 2500000000],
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

check('verbs: Fotos machen/mit dem Zug fahren/zur Schule gehen/Fußball spielen idioms', () => {
  for (const [v, want] of [
    ['Fotos machen', 'machen'], ['Musik machen', 'machen'],
    ['Lärm machen', 'machen'], ['Fehler machen', 'machen'],
    ['Urlaub machen', 'machen'], ['Pause machen', 'machen'],
    ['sich auf den Weg machen', 'machen'],
    ['mit dem Zug fahren', 'fahren'], ['mit dem Fahrrad fahren', 'fahren'],
    ['in den Urlaub fahren', 'fahren'], ['nach Berlin fahren', 'fahren'],
    ['zur Schule gehen', 'gehen'], ['zum Arzt gehen', 'gehen'],
    ['ins Kino gehen', 'gehen'], ['zu Bett gehen', 'gehen'],
    ['Fußball spielen', 'spielen'], ['Klavier spielen', 'spielen'],
    ['Gitarre spielen', 'spielen'],
    ['Kaffee trinken', 'trinken'], ['Tee trinken', 'trinken'],
    ['Frühstück essen', 'essen'], ['zu Mittag essen', 'essen'],
    ['einen Termin haben', 'haben'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('Fotos machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('mit dem Zug fahren')?.ich, 'fahre');
  assert.equal(conjugateGermanVerb('zur Schule gehen')?.ich, 'gehe');
  assert.equal(conjugateGermanVerb('Fußball spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('Kaffee trinken')?.ich, 'trinke');
  assert.ok(searchVerbs('Fußball spielen').some((v) => v.infinitive === 'spielen'),
    "search 'Fußball spielen' empty");
  assert.ok(searchVerbs('zur Schule gehen').some((v) => v.infinitive === 'gehen'),
    "search 'zur Schule gehen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: أسباع/الحادي والثلاثون/zweihundertster/دزينتان/نصف مليون', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('خمسة أسباع'), '5/7', "'خمسة أسباع' got no badge");
  assert.equal(num('ثلاثة أتساع'), '3/9');
  assert.equal(num('أربعة أتساع'), '4/9');
  assert.equal(num('الحادي والثلاثون'), '31.');
  assert.equal(num('الثاني والأربعون'), '42.');
  assert.equal(num('الحادية والثلاثون'), '31.');
  assert.equal(num('المائة والعشرون'), '120.');
  assert.equal(num('zweihundertster'), '200.');
  assert.equal(num('zweihundertste'), '200.');
  assert.equal(num('den dritten'), '3.');
  assert.equal(num('dem ersten'), '1.');
  assert.equal(num('دزينتان'), '24');
  assert.equal(num('دزينتين'), '24');
  assert.equal(num('ثلاث دزينات'), '36');
  assert.equal(num('نصف مليون'), '500000');
  assert.equal(num('مليون ونصف'), '1500000');
  assert.equal(num('خمسة ملايين ونصف'), '5500000');
  assert.equal(num('ملياران ونصف'), '2500000000');
  assert.equal(num('تريليون'), '1000000000000');
  assert.equal(num('ألف مليار'), '1000000000000');
  assert.equal(num('eine Billion'), '1000000000000');
  assert.equal(num('zwei Billionen'), '2000000000000');
  assert.equal(num('tausend Milliarden'), '1000000000000');
  assert.equal(num('fünfeinhalb Millionen'), '5500000');
  assert.equal(num('zweieinhalb Milliarden'), '2500000000');
  assert.equal(num('2,5 Millionen'), '2500000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: النسخة الثالثة من/dritte Kopie von/third copy of/Kopie Nr. 2 von', () => {
  assert.equal(stripCopySuffix('النسخة الثالثة من Set'), 'Set');
  assert.equal(stripCopySuffix('النسخة الرابعة من Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة ثالثة من Set'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة ثالثة)'), 'Set');
  assert.equal(stripCopySuffix('Set - النسخة الثالثة'), 'Set');
  assert.equal(stripCopySuffix('dritte Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('vierte Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('third copy of Set'), 'Set');
  assert.equal(stripCopySuffix('fourth copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Set (third copy)'), 'Set');
  assert.equal(stripCopySuffix('Set - dritte Kopie'), 'Set');
  assert.equal(stripCopySuffix('new copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie Nr. 2 von Set'), 'Set');
  assert.equal(stripCopySuffix('Copy No. 2 of Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: spielen/haben/trinken/essen idiom twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'spielen', arabic: 'يلعب' },
    { id: '2', german: 'Fußball spielen', arabic: 'يلعب كرة القدم' },
    { id: '3', german: 'Klavier spielen', arabic: 'يعزف البيانو' },
    { id: '4', german: 'haben', arabic: 'عنده' },
    { id: '5', german: 'Hunger haben', arabic: 'جائع' },
    { id: '6', german: 'einen Termin haben', arabic: 'عنده موعد' },
    { id: '7', german: 'trinken', arabic: 'يشرب' },
    { id: '8', german: 'Kaffee trinken', arabic: 'يشرب قهوة' },
    { id: '9', german: 'essen', arabic: 'يأكل' },
    { id: '10', german: 'Frühstück essen', arabic: 'يتناول الفطور' },
    { id: '11', german: 'machen', arabic: 'يعمل' },
    { id: '12', german: 'Fotos machen', arabic: 'يلتقط صورا' },
    { id: '13', german: 'fahren', arabic: 'يسافر' },
    { id: '14', german: 'mit dem Zug fahren', arabic: 'يسافر بالقطار' },
    { id: '15', german: 'gehen', arabic: 'يذهب' },
    { id: '16', german: 'zur Schule gehen', arabic: 'يذهب إلى المدرسة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['spielen', 'haben', 'trinken', 'essen', 'machen', 'fahren', 'gehen'],
    'same word dealt again Fußball/Hunger/Kaffee form');
});

check('grammar types: Setze das richtige Wort ein/fill in the blanks/اختر من الاختيارات', () => {
  assert.equal(canonicalGrammarExerciseType('Setze das richtige Wort ein'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill in the blanks'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill in the missing words'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('ضع الكلمة المناسبة'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Bringe in die richtige Reihenfolge'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('reorder the sentences'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('رتب الكلمات لتكوين جملة'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('كون جملا'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('make a sentence'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Finde den Fehler'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('صحح الخطأ'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('اكتشف الخطأ'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Beantworte die Fragen'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('أجب عن الأسئلة'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('answer the questions'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('Schreibe Sätze'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('اكتب جملا'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('write sentences'), 'short_answer');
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
