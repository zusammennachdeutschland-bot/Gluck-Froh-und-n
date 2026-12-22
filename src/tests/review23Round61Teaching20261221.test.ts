// Review23 ROUND61 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R60 (checklist 46): deadline Einsendeschluss ist
// der/Der Abgabetermin ist am/Please submit before/التسليم ينتهي
// في/موعد التسليم النهائي; game عشر إجابات صحيحة/عشرة أسئلة
// صحيحة/أجبت عن عشرة أسئلة/٨ من ١٠ صح/2 Minuten und 30
// Sekunden/zwei Minuten und dreißig Sekunden/two and a half
// minutes/Klasse, bestanden/Bravo, du hast es geschafft/مبروك،
// فزت/You won the game/Du hast gewonnen/لقد فزت (negations stay
// failed, victory still >=60%); counters سبعون ألفا/
// siebzigtausend/ستمائة ألف/sechshunderttausend/ثلاثمائة ألف/
// dreihunderttausend/ستة مليارات ونصف/sechseinhalb Milliarden/
// خمسة تريليونات/fünf Billionen/eine Dreiviertelmillion/ربع
// مليون/eine halbe Million/٢٫٥ مليار across every duplicated
// parser (caps kept, تسعون ألفا neighbor passes); verb phrases
// nach Hause kommen/ein Foto machen/Sport treiben (conjugate
// only — treiben is not in the A1/A2 library)/zu Hause bleiben/
// im Bett liegen/am Tisch sitzen; numerals ستة أعشار/أربعة
// أعشار/المائتان والأربعون/المائتان والخمسون/المائتان والستون/
// fünfhundertster/sechshundertster/siebenhundertster/
// neunhundertster plus counter forms above; copy — النسخة رقم
// 3/[النسخة رقم 3]/(النسخة رقم ٣)/— copy no. 3/[Kopie Nr. 3]/
// — Kopie Nr. 3; dictation kommen/machen/treiben/bleiben/
// liegen/sitzen phrase twins; grammar رتّب الكلمات/رتّب
// الكلمات التالية/ضع علامة صح/Markiere die richtige Antwort/
// Unterstreiche das richtige Wort/ضع خطا تحت الكلمة الصحيحة/
// underline the correct word/اختر من بين الأقواس/choose from
// the brackets. ß never folded; matching/true-false stay
// partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round61Teaching20261221.test.ts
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

check('deadline: Einsendeschluss ist der/التسليم ينتهي في/Please submit before', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbor from R60.
  assert.equal(parseHomeworkDateMs('Die Abgabe endet am 21.12.2026 23:59'), pm);
  for (const s of [
    'Einsendeschluss ist der 21.12.2026 23:59',
    'Der Abgabetermin ist am 21.12.2026 23:59',
    'Please submit before 21.12.2026 23:59',
    'التسليم ينتهي في 21.12.2026 23:59',
    'موعد التسليم النهائي 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einsendeschluss ist der 21.12.2026'), '2026-12-21',
    "'Einsendeschluss ist der …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einsendeschluss ist der 31.02.2026 23:59')),
    'impossible Einsendeschluss date rolled over');
});

check('game: عشر إجابات/٨ من ١٠ صح/2 Minuten und 30 Sekunden/Klasse, bestanden', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('تسع إجابات صحيحة')?.score, 9);
  assert.equal(score('You got 8 right')?.score, 8);
  assert.equal(score('عشر إجابات صحيحة')?.score, 10,
    "'عشر إجابات صحيحة' score zeroed");
  assert.equal(score('عشرة أسئلة صحيحة')?.score, 10);
  assert.equal(score('أجبت عن عشرة أسئلة')?.score, 10);
  assert.equal(score('٨ من ١٠ صح')?.score, 8, "'٨ من ١٠ صح' score zeroed");
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('finished in 90 seconds'), 90);
  assert.equal(dur('2 Minuten und 30 Sekunden'), 150,
    "'2 Minuten und 30 Sekunden' dropped");
  assert.equal(dur('zwei Minuten und dreißig Sekunden'), 150);
  assert.equal(dur('two and a half minutes'), 150);
  for (const p of ['Klasse, bestanden', 'Bravo, du hast es geschafft',
    'مبروك، فزت', 'You won the game', 'Du hast gewonnen', 'لقد فزت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht gewonnen', 'لم تفز', 'nicht bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Klasse, bestanden' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: سبعون ألفا/sechseinhalb Milliarden/٢٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbors.
    ['تسعون ألفا', 90000], ['neunzigtausend', 90000],
    ['سبعون ألفا', 70000], ['siebzigtausend', 70000],
    ['ستمائة ألف', 600000], ['sechshunderttausend', 600000],
    ['ثلاثمائة ألف', 300000], ['dreihunderttausend', 300000],
    ['ستة مليارات ونصف', 6500000000], ['sechseinhalb Milliarden', 6500000000],
    ['خمسة تريليونات', 5000000000000], ['fünf Billionen', 5000000000000],
    ['eine Dreiviertelmillion', 750000],
    ['ربع مليون', 250000], ['eine halbe Million', 500000],
    ['٢٫٥ مليار', 2500000000],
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

check('verbs: nach Hause kommen/ein Foto machen/zu Hause bleiben phrases', () => {
  for (const [v, want] of [
    ['nach Hause kommen', 'kommen'],
    ['ein Foto machen', 'machen'],
    ['zu Hause bleiben', 'bleiben'],
    ['im Bett liegen', 'liegen'],
    ['am Tisch sitzen', 'sitzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('nach Hause kommen')?.ich, 'komme');
  assert.equal(conjugateGermanVerb('ein Foto machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('Sport treiben')?.ich, 'treibe');
  assert.equal(conjugateGermanVerb('zu Hause bleiben')?.ich, 'bleibe');
  assert.equal(conjugateGermanVerb('im Bett liegen')?.ich, 'liege');
  assert.equal(conjugateGermanVerb('am Tisch sitzen')?.ich, 'sitze');
  assert.ok(searchVerbs('nach Hause kommen').some((v) => v.infinitive === 'kommen'),
    "search 'nach Hause kommen' empty");
  assert.ok(searchVerbs('zu Hause bleiben').some((v) => v.infinitive === 'bleiben'),
    "search 'zu Hause bleiben' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
});

check('worksheet numeral: ستة أعشار/المائتان والأربعون/fünfhundertster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('ثمانية أعشار'), '8/10');
  assert.equal(num('المائتان والثلاثون'), '230.');
  assert.equal(num('vierhundertster'), '400.');
  assert.equal(num('ستة أعشار'), '6/10', "'ستة أعشار' got no badge");
  assert.equal(num('أربعة أعشار'), '4/10');
  assert.equal(num('المائتان والأربعون'), '240.');
  assert.equal(num('المائتان والخمسون'), '250.');
  assert.equal(num('المائتان والستون'), '260.');
  assert.equal(num('fünfhundertster'), '500.');
  assert.equal(num('fünfhundertste'), '500.');
  assert.equal(num('sechshundertster'), '600.');
  assert.equal(num('siebenhundertster'), '700.');
  assert.equal(num('neunhundertster'), '900.');
  assert.equal(num('سبعون ألفا'), '70000');
  assert.equal(num('siebzigtausend'), '70000');
  assert.equal(num('ستمائة ألف'), '600000');
  assert.equal(num('sechshunderttausend'), '600000');
  assert.equal(num('ثلاثمائة ألف'), '300000');
  assert.equal(num('dreihunderttausend'), '300000');
  assert.equal(num('ستة مليارات ونصف'), '6500000000');
  assert.equal(num('sechseinhalb Milliarden'), '6500000000');
  assert.equal(num('خمسة تريليونات'), '5000000000000');
  assert.equal(num('fünf Billionen'), '5000000000000');
  assert.equal(num('eine Dreiviertelmillion'), '750000');
  assert.equal(num('ربع مليون'), '250000');
  assert.equal(num('eine halbe Million'), '500000');
  assert.equal(num('٢٫٥ مليار'), '2500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set — النسخة رقم 3/[النسخة رقم 3]/[Kopie Nr. 3]', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set (النسخة 3)'), 'Set');
  assert.equal(stripCopySuffix('Set (Kopie Nr. 3)'), 'Set');
  assert.equal(stripCopySuffix('Set — النسخة رقم 3'), 'Set');
  assert.equal(stripCopySuffix('Set — نسخة رقم 3'), 'Set');
  assert.equal(stripCopySuffix('Set [النسخة رقم 3]'), 'Set');
  assert.equal(stripCopySuffix('Set (النسخة رقم ٣)'), 'Set');
  assert.equal(stripCopySuffix('Set — copy no. 3'), 'Set');
  assert.equal(stripCopySuffix('Set [Kopie Nr. 3]'), 'Set');
  assert.equal(stripCopySuffix('Set — Kopie Nr. 3'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: kommen/machen/treiben/bleiben/liegen/sitzen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kommen', arabic: 'يأتي' },
    { id: '2', german: 'nach Hause kommen', arabic: 'يعود إلى المنزل' },
    { id: '3', german: 'machen', arabic: 'يفعل' },
    { id: '4', german: 'ein Foto machen', arabic: 'يلتقط صورة' },
    { id: '5', german: 'treiben', arabic: 'يمارس' },
    { id: '6', german: 'Sport treiben', arabic: 'يمارس الرياضة' },
    { id: '7', german: 'bleiben', arabic: 'يبقى' },
    { id: '8', german: 'zu Hause bleiben', arabic: 'يبقى في المنزل' },
    { id: '9', german: 'liegen', arabic: 'يستلقي' },
    { id: '10', german: 'im Bett liegen', arabic: 'يستلقي في السرير' },
    { id: '11', german: 'sitzen', arabic: 'يجلس' },
    { id: '12', german: 'am Tisch sitzen', arabic: 'يجلس على الطاولة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kommen', 'machen', 'treiben', 'bleiben', 'liegen', 'sitzen'],
    'same word dealt again Hause/Foto/Sport form');
});

check('grammar types: رتّب الكلمات/ضع علامة صح/Unterstreiche/underline the correct word', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('Ergänze das fehlende Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('choose the correct word'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('رتّب الكلمات'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('رتّب الكلمات التالية'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('ضع علامة صح'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Markiere die richtige Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Unterstreiche das richtige Wort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Unterstreiche die richtige Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('ضع خطا تحت الكلمة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('underline the correct word'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('underline the right answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر من بين الأقواس'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('choose from the brackets'), 'multiple_choice');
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
