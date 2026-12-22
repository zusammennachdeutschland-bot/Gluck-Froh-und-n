// Review23 ROUND60 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R59 (checklist 46): deadline Die Abgabe endet am/
// Die Frist endet am/آخر أجل لتسليم الواجب/موعد إغلاق الواجب/
// يُغلق الواجب في/تسليم الواجب حتى/Homework closes on/Last day
// to submit; game تسع إجابات صحيحة/You got 8 right/أجبت عن 8
// أسئلة بشكل صحيح/Richtige Antworten:/عدد الإجابات الصحيحة/
// نسبة الصواب/finished in 90 seconds/أنهيت في 90 ثانية/in
// anderthalb Minuten fertig/90 seconds total/Super, geschafft/
// رائع، أنجزتها/Great job, you did it/لقد نجحت في اللعبة
// (negations stay failed, victory still >=60%); counters تسعون/
// ثمانون ألفا/neunzig/achtzigtausend/تسعمائة ألف/
// neunhunderttausend/مائتا ألف/zweihunderttausend/أربعة ملايين
// ونصف/viereinhalb Millionen/خمسة مليارات ونصف/fünfeinhalb
// Milliarden/أربعة تريليونات/vier Billionen/eine Viertelmillion/
// ثلاثة أرباع مليون/drei Viertelmillionen/١٫٥ مليار across
// every duplicated parser (caps kept, عشرة ملايين neighbor
// passes); verb phrases Musik hören/ein Buch lesen/Deutsch
// lernen/einen Film sehen/einen Brief schreiben/ein Lied
// singen; numerals ثمانية أعشار/المائتان والثلاثون/
// vierhundertster/achthundertster plus counter forms above;
// copy Set (النسخة 3)/[النسخة 3]/— النسخة 3/(Kopie Nr. 3)/
// (copy no. 3)/— copy #3/(3. copy); dictation Musik/Buch/
// Deutsch/Film/Brief/Lied twins; grammar Ergänze das fehlende
// Wort/Ergänze die fehlenden Wörter/Setze den richtigen Artikel
// ein/اكتب جملة كاملة/put the sentences in order/Wähle den
// richtigen Artikel/اختر الكلمة الصحيحة/choose the correct
// word. ß never folded; matching/true-false stay partials.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round60Teaching20261221.test.ts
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

check('deadline: Abgabe endet am/آخر أجل لتسليم/Homework closes on', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbor from R59.
  assert.equal(parseHomeworkDateMs('Frist für die Abgabe: 21.12.2026 23:59'), pm);
  for (const s of [
    'Die Abgabe endet am 21.12.2026 23:59',
    'Die Frist endet am 21.12.2026 23:59',
    'آخر أجل لتسليم الواجب 21.12.2026 23:59',
    'موعد إغلاق الواجب 21.12.2026 23:59',
    'يُغلق الواجب في 21.12.2026 23:59',
    'تسليم الواجب حتى 21.12.2026 23:59',
    'Homework closes on 21.12.2026 23:59',
    'Last day to submit: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Die Abgabe endet am 21.12.2026'), '2026-12-21',
    "'Die Abgabe endet am …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Die Abgabe endet am 31.02.2026 23:59')),
    'impossible Abgabe-endet date rolled over');
});

check('game: تسع إجابات/You got 8 right/finished in/Super, geschafft', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('eight correct answers')?.score, 8);
  assert.equal(score('ثماني إجابات صحيحة')?.score, 8);
  assert.equal(score('تسع إجابات صحيحة')?.score, 9,
    "'تسع إجابات صحيحة' score zeroed");
  assert.equal(score('You got 8 right')?.score, 8, "'You got 8 right' score zeroed");
  assert.equal(score('أجبت عن 8 أسئلة بشكل صحيح')?.score, 8);
  assert.equal(score('Richtige Antworten: 8')?.score, 8);
  assert.equal(score('عدد الإجابات الصحيحة 8')?.score, 8);
  const acc = sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 'نسبة الصواب 80%' } as any);
  assert.equal(acc?.accuracy, 80, "'نسبة الصواب 80%' accuracy zeroed");
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('took 1.5 minutes'), 90);
  assert.equal(dur('finished in 90 seconds'), 90, "'finished in 90 seconds' dropped");
  assert.equal(dur('أنهيت في 90 ثانية'), 90, "'أنهيت في 90 ثانية' dropped");
  assert.equal(dur('in anderthalb Minuten fertig'), 90);
  assert.equal(dur('90 seconds total'), 90);
  for (const p of ['Super, geschafft', 'رائع، أنجزتها',
    'Great job, you did it', 'لقد نجحت في اللعبة']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht geschafft', 'لم تنجزها', 'nicht bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Super, geschafft' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: تسعون ألفا/viereinhalb Millionen/١٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbors.
    ['عشرة ملايين', 10000000], ['zehn Millionen', 10000000],
    ['تسعون ألفا', 90000], ['ثمانون ألفا', 80000],
    ['neunzigtausend', 90000], ['achtzigtausend', 80000],
    ['تسعمائة ألف', 900000], ['neunhunderttausend', 900000],
    ['مائتا ألف', 200000], ['zweihunderttausend', 200000],
    ['أربعة ملايين ونصف', 4500000], ['viereinhalb Millionen', 4500000],
    ['خمسة مليارات ونصف', 5500000000], ['fünfeinhalb Milliarden', 5500000000],
    ['أربعة تريليونات', 4000000000000], ['vier Billionen', 4000000000000],
    ['eine Viertelmillion', 250000],
    ['ثلاثة أرباع مليون', 750000], ['drei Viertelmillionen', 750000],
    ['١٫٥ مليار', 1500000000],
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

check('verbs: Musik hören/ein Buch lesen/Deutsch lernen/ein Lied singen phrases', () => {
  for (const [v, want] of [
    ['Musik hören', 'hören'],
    ['ein Buch lesen', 'lesen'],
    ['Deutsch lernen', 'lernen'],
    ['einen Film sehen', 'sehen'],
    ['einen Brief schreiben', 'schreiben'],
    ['ein Lied singen', 'singen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('Musik hören')?.ich, 'höre');
  assert.equal(conjugateGermanVerb('ein Buch lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('Deutsch lernen')?.ich, 'lerne');
  assert.equal(conjugateGermanVerb('einen Film sehen')?.ich, 'sehe');
  assert.equal(conjugateGermanVerb('einen Brief schreiben')?.ich, 'schreibe');
  assert.equal(conjugateGermanVerb('ein Lied singen')?.ich, 'singe');
  assert.ok(searchVerbs('Musik hören').some((v) => v.infinitive === 'hören'),
    "search 'Musik hören' empty");
  assert.ok(searchVerbs('ein Buch lesen').some((v) => v.infinitive === 'lesen'),
    "search 'ein Buch lesen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
});

check('worksheet numeral: ثمانية أعشار/المائتان والثلاثون/vierhundertster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('سبعة أتساع'), '7/9');
  assert.equal(num('تسعة أعشار'), '9/10');
  assert.equal(num('المائتان والعشرون'), '220.');
  assert.equal(num('dreihundertster'), '300.');
  assert.equal(num('ثمانية أعشار'), '8/10', "'ثمانية أعشار' got no badge");
  assert.equal(num('المائتان والثلاثون'), '230.');
  assert.equal(num('vierhundertster'), '400.');
  assert.equal(num('vierhundertste'), '400.');
  assert.equal(num('achthundertster'), '800.');
  assert.equal(num('تسعون ألفا'), '90000');
  assert.equal(num('neunzigtausend'), '90000');
  assert.equal(num('أربعة ملايين ونصف'), '4500000');
  assert.equal(num('viereinhalb Millionen'), '4500000');
  assert.equal(num('خمسة مليارات ونصف'), '5500000000');
  assert.equal(num('fünfeinhalb Milliarden'), '5500000000');
  assert.equal(num('أربعة تريليونات'), '4000000000000');
  assert.equal(num('vier Billionen'), '4000000000000');
  assert.equal(num('eine Viertelmillion'), '250000');
  assert.equal(num('ثلاثة أرباع مليون'), '750000');
  assert.equal(num('drei Viertelmillionen'), '750000');
  assert.equal(num('١٫٥ مليار'), '1500000000');
  assert.equal(num('مائتا ألف'), '200000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set (النسخة 3)/[النسخة 3]/(Kopie Nr. 3)/(3. copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set [3. Kopie]'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة 3)'), 'Set');
  assert.equal(stripCopySuffix('Set (3rd copy)'), 'Set');
  assert.equal(stripCopySuffix('Set (النسخة 3)'), 'Set');
  assert.equal(stripCopySuffix('Set [النسخة 3]'), 'Set');
  assert.equal(stripCopySuffix('Set — النسخة 3'), 'Set');
  assert.equal(stripCopySuffix('Set (Kopie Nr. 3)'), 'Set');
  assert.equal(stripCopySuffix('Set (copy no. 3)'), 'Set');
  assert.equal(stripCopySuffix('Set — copy #3'), 'Set');
  assert.equal(stripCopySuffix('Set (3. copy)'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: Musik/Buch/Deutsch/Film/Brief/Lied phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'hören', arabic: 'يسمع' },
    { id: '2', german: 'Musik hören', arabic: 'يستمع إلى الموسيقى' },
    { id: '3', german: 'lesen', arabic: 'يقرأ' },
    { id: '4', german: 'ein Buch lesen', arabic: 'يقرأ كتابا' },
    { id: '5', german: 'lernen', arabic: 'يتعلم' },
    { id: '6', german: 'Deutsch lernen', arabic: 'يتعلم الألمانية' },
    { id: '7', german: 'sehen', arabic: 'يرى' },
    { id: '8', german: 'einen Film sehen', arabic: 'يشاهد فيلما' },
    { id: '9', german: 'schreiben', arabic: 'يكتب' },
    { id: '10', german: 'einen Brief schreiben', arabic: 'يكتب خطابا' },
    { id: '11', german: 'singen', arabic: 'يغني' },
    { id: '12', german: 'ein Lied singen', arabic: 'يغني أغنية' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['hören', 'lesen', 'lernen', 'sehen', 'schreiben', 'singen'],
    'same word dealt again Musik/Buch/Lied form');
});

check('grammar types: Ergänze das fehlende Wort/اكتب جملة كاملة/choose the correct word', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('Ergänze den fehlenden Artikel'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('choose the right answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze das fehlende Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze die fehlenden Wörter'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Setze den richtigen Artikel ein'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اكتب جملة كاملة'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('put the sentences in order'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Wähle den richtigen Artikel'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الكلمة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('choose the correct word'), 'multiple_choice');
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
