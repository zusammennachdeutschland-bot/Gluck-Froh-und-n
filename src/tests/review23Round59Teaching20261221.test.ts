// Review23 ROUND59 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R58 (checklist 46): deadline Abgabe nicht später als/
// Frist für die Abgabe/Hausaufgabe ist fällig/Bitte … einreichen/
// letzte Möglichkeit zur Abgabe/آخر موعد لرفع الواجب/يجب رفع الواجب
// قبل/الموعد الختامي للتسليم/Upload your homework by/Final
// submission time; game eight correct answers/دقة الإجابات/
// took 1.5 minutes/استغرق دقيقة ونصف/90 Sekunden Dauer/passed
// Gut gemacht, bestanden/أحسنت، نجحت/Well done, you passed
// (negations stay failed, victory still >=60%); counters ثمانون/
// تسعون مليونا/sechs/sieben Milliarden/siebzig/achtzig Millionen/
// 3,5 Millionen/٤٫٥ مليون/drei Billionen/ثلاثة تريليونات/ستة
// ملايين ونصف/sechseinhalb Millionen/ثلاث مليارات ونصف/
// dreieinhalb Milliarden/نصف تريليون/eine halbe Billion across
// every duplicated parser (caps kept, مائة مليون neighbor passes);
// verb phrases Angst/Recht/Lust/Zeit haben, einen Ausflug/eine
// Reise machen, nach Hause/in die Schule gehen, mit dem Bus
// fahren, Tennis spielen, Wasser trinken, Suppe essen; numerals
// سبعة أتساع/المائتان والعشرون/dreihundertster/خمس دزينات plus
// counter forms above; copy Set [3. Kopie]/Set — Kopie drei/
// Set (نسخة رقم ثلاثة)/Set (copy three)/Set (3rd copy)/3rd copy
// of; dictation Ausflug/Reise/Tennis/Wasser/Suppe twins; grammar
// Ergänze den fehlenden Artikel/Ordne die Sätze in die richtige
// Reihenfolge/Beantworte die Frage in einem Satz/اختر الإجابة
// المناسبة/صحح الجملة الخاطئة/أجب في جملة كاملة/choose the right
// answer/fill in the gap. ß never folded; matching/true-false
// stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round59Teaching20261221.test.ts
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

check('deadline: nicht später als/Frist für die Abgabe/آخر موعد لرفع/Upload by', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbor from R58.
  assert.equal(parseHomeworkDateMs('Abgabefrist bis 21.12.2026 23:59'), pm);
  for (const s of [
    'Abgabe nicht später als 21.12.2026 23:59',
    'Frist für die Abgabe: 21.12.2026 23:59',
    'Die Hausaufgabe ist fällig am 21.12.2026 23:59',
    'Bitte die Hausaufgabe bis 21.12.2026 23:59 einreichen',
    'letzte Möglichkeit zur Abgabe 21.12.2026 23:59',
    'آخر موعد لرفع الواجب 21.12.2026 23:59',
    'يجب رفع الواجب قبل 21.12.2026 23:59',
    'الموعد الختامي للتسليم 21.12.2026 23:59',
    'Upload your homework by 21.12.2026 23:59',
    'Final submission time: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Frist für die Abgabe: 21.12.2026'), '2026-12-21',
    "'Frist für die Abgabe: …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Abgabe nicht später als 31.02.2026 23:59')),
    'impossible nicht-später-als date rolled over');
});

check('game: eight correct/دقة الإجابات/1.5 minutes/Gut gemacht, bestanden', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('Dein Ergebnis: 8 von 10')?.score, 8);
  assert.equal(score('Dein Ergebnis: 8 von 10')?.maxScore, 10);
  assert.equal(score('أحرزت 8 نقاط')?.score, 8);
  assert.equal(score('نتيجتك 8 من 10')?.maxScore, 10);
  assert.equal(score('ثماني إجابات صحيحة')?.score, 8);
  assert.equal(score('acht von zehn richtig')?.maxScore, 10);
  assert.equal(score('eight correct answers')?.score, 8,
    "'eight correct answers' score zeroed");
  for (const [a, want] of [['Genauigkeit 80%', 80], ['دقة الإجابات 80%', 80]] as const) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, want, `'${a}' accuracy zeroed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('Dauer: anderthalb Minuten'), 90);
  assert.equal(dur('Dauer 90 Sekunden'), 90);
  assert.equal(dur('took 1.5 minutes'), 90, "'took 1.5 minutes' dropped");
  assert.equal(dur('1.5 minutes taken'), 90);
  assert.equal(dur('استغرق دقيقة ونصف'), 90, "'استغرق دقيقة ونصف' dropped");
  assert.equal(dur('90 Sekunden Dauer'), 90, "'90 Sekunden Dauer' dropped");
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'bestanden' } as any)?.passed, true);
  for (const p of ['Gut gemacht, bestanden', 'أحسنت، نجحت', 'Well done, you passed']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['leider nicht bestanden', 'للأسف لم تنجح', 'nicht bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Gut gemacht, bestanden' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: ثمانون مليونا/sechs Milliarden/3,5 Millionen/نصف تريليون survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbors.
    ['مائة مليون', 100000000], ['hundert Millionen', 100000000],
    ['ثمانون مليونا', 80000000], ['تسعون مليونا', 90000000],
    ['sechs Milliarden', 6000000000], ['sieben Milliarden', 7000000000],
    ['siebzig Millionen', 70000000], ['achtzig Millionen', 80000000],
    ['3,5 Millionen', 3500000], ['٤٫٥ مليون', 4500000],
    ['drei Billionen', 3000000000000], ['ثلاثة تريليونات', 3000000000000],
    ['ستة ملايين ونصف', 6500000], ['sechseinhalb Millionen', 6500000],
    ['ثلاث مليارات ونصف', 3500000000], ['dreieinhalb Milliarden', 3500000000],
    ['نصف تريليون', 500000000000], ['eine halbe Billion', 500000000000],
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

check('verbs: Angst haben/einen Ausflug machen/Tennis spielen/Wasser trinken phrases', () => {
  for (const [v, want] of [
    ['Angst haben', 'haben'], ['Recht haben', 'haben'],
    ['Lust haben', 'haben'], ['Zeit haben', 'haben'],
    ['einen Ausflug machen', 'machen'], ['eine Reise machen', 'machen'],
    ['nach Hause gehen', 'gehen'], ['in die Schule gehen', 'gehen'],
    ['mit dem Bus fahren', 'fahren'],
    ['Tennis spielen', 'spielen'],
    ['Wasser trinken', 'trinken'],
    ['Suppe essen', 'essen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('Angst haben')?.ich, 'habe');
  assert.equal(conjugateGermanVerb('einen Ausflug machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('eine Reise machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('Tennis spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('Wasser trinken')?.ich, 'trinke');
  assert.equal(conjugateGermanVerb('Suppe essen')?.ich, 'esse');
  assert.ok(searchVerbs('Tennis spielen').some((v) => v.infinitive === 'spielen'),
    "search 'Tennis spielen' empty");
  assert.ok(searchVerbs('einen Ausflug machen').some((v) => v.infinitive === 'machen'),
    "search 'einen Ausflug machen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
});

check('worksheet numeral: سبعة أتساع/المائتان والعشرون/dreihundertster/خمس دزينات', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('ستة أسباع'), '6/7');
  assert.equal(num('الثالث والثلاثون'), '33.');
  assert.equal(num('الرابع والأربعون'), '44.');
  assert.equal(num('den vierten'), '4.');
  assert.equal(num('dem zweiten'), '2.');
  assert.equal(num('drei Viertel'), '3/4');
  assert.equal(num('fünf Achtel'), '5/8');
  assert.equal(num('سبعة أتساع'), '7/9', "'سبعة أتساع' got no badge");
  assert.equal(num('المائتان والعشرون'), '220.');
  assert.equal(num('dreihundertster'), '300.');
  assert.equal(num('dreihundertste'), '300.');
  assert.equal(num('خمس دزينات'), '60');
  assert.equal(num('٤٫٥ مليون'), '4500000');
  assert.equal(num('ثلاثة تريليونات'), '3000000000000');
  assert.equal(num('ستة ملايين ونصف'), '6500000');
  assert.equal(num('sechseinhalb Millionen'), '6500000');
  assert.equal(num('ثلاث مليارات ونصف'), '3500000000');
  assert.equal(num('dreieinhalb Milliarden'), '3500000000');
  assert.equal(num('نصف تريليون'), '500000000000');
  assert.equal(num('eine halbe Billion'), '500000000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set [3. Kopie]/Kopie drei/copy three/3rd copy of', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('النسخة الخامسة من Set'), 'Set');
  assert.equal(stripCopySuffix('fünfte Kopie von Set'), 'Set');
  assert.equal(stripCopySuffix('fifth copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie Nr. 3 von Set'), 'Set');
  assert.equal(stripCopySuffix('Copy No. 3 of Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة رقم 3 من Set'), 'Set');
  assert.equal(stripCopySuffix('Set (3. Kopie)'), 'Set');
  assert.equal(stripCopySuffix('Set [3. Kopie]'), 'Set');
  assert.equal(stripCopySuffix('Set — Kopie drei'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة رقم ثلاثة)'), 'Set');
  assert.equal(stripCopySuffix('Set (copy three)'), 'Set');
  assert.equal(stripCopySuffix('Set (3rd copy)'), 'Set');
  assert.equal(stripCopySuffix('3rd copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: Ausflug/Reise/Tennis/Wasser/Suppe phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'haben', arabic: 'عنده' },
    { id: '2', german: 'Angst haben', arabic: 'خائف' },
    { id: '3', german: 'Recht haben', arabic: 'معه حق' },
    { id: '4', german: 'machen', arabic: 'يعمل' },
    { id: '5', german: 'einen Ausflug machen', arabic: 'يقوم برحلة' },
    { id: '6', german: 'eine Reise machen', arabic: 'يسافر' },
    { id: '7', german: 'gehen', arabic: 'يذهب' },
    { id: '8', german: 'nach Hause gehen', arabic: 'يذهب إلى البيت' },
    { id: '9', german: 'fahren', arabic: 'يسافر' },
    { id: '10', german: 'mit dem Bus fahren', arabic: 'يسافر بالحافلة' },
    { id: '11', german: 'spielen', arabic: 'يلعب' },
    { id: '12', german: 'Tennis spielen', arabic: 'يلعب التنس' },
    { id: '13', german: 'trinken', arabic: 'يشرب' },
    { id: '14', german: 'Wasser trinken', arabic: 'يشرب الماء' },
    { id: '15', german: 'essen', arabic: 'يأكل' },
    { id: '16', german: 'Suppe essen', arabic: 'يأكل الشوربة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['haben', 'machen', 'gehen', 'fahren', 'spielen', 'trinken', 'essen'],
    'same word dealt again Ausflug/Tennis/Wasser form');
});

check('grammar types: Ergänze den fehlenden Artikel/choose the right answer/fill in the gap', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Korrigiere den Satz'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('املأ الفراغ'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('رتب الجمل'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('put the words in order'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('correct the sentence'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Ergänze den fehlenden Artikel'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ordne die Sätze in die richtige Reihenfolge'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Beantworte die Frage in einem Satz'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة المناسبة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('صحح الجملة الخاطئة'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('أجب في جملة كاملة'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('choose the right answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('fill in the gap'), 'fill_blank');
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
