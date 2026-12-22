// Review23 ROUND62 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R61 (checklist 46): deadline ينتهي التسليم يوم/
// يُسلَّم الواجب قبل/Die Abgabe muss bis … erfolgen/Die
// Hausaufgabe ist bis … abzugeben; game إحدى عشرة إجابة صحيحة/
// اثنتا عشرة إجابة صحيحة/أجبت عن أحد عشر سؤالا/drei Minuten und
// fünfzehn Sekunden/elf Minuten/Super, du hast gewonnen/
// Herzlichen Glückwunsch, bestanden/تهانينا، فزت (negations stay
// failed, victory still >=60%); counters أربعمائة ألف/
// vierhunderttausend/خمسمائة ألف/fünfhunderttausend/سبعة
// مليارات ونصف/siebeneinhalb Milliarden/ستة تريليونات/sieben
// Billionen/٣٫٥ مليار across every duplicated parser (caps kept,
// سبعون ألفا neighbor passes); verb phrases im Park laufen/am
// Wochenende arbeiten/mit Freunden spielen/im Garten arbeiten/in
// der Küche kochen/auf dem Sofa sitzen; numerals خمسة أعشار/
// المائتان والسبعون/المائتان والثمانون/المائتان والتسعون plus
// counter forms above; copy — [النسخة الثانية]/[zweite Kopie]/
// [second copy]; dictation laufen/arbeiten/spielen/kochen/sitzen
// phrase twins; grammar رتّب الحروف/Kreise die richtige Antwort
// ein/اختر الإجابة من الأقواس/Wähle aus den Klammern/choose the
// word in brackets. ß never folded; matching/true-false stay
// partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round62Teaching20261221.test.ts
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

check('deadline: ينتهي التسليم يوم/يُسلَّم الواجب قبل/Die Abgabe muss bis … erfolgen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbor from R61.
  assert.equal(parseHomeworkDateMs('Einsendeschluss ist der 21.12.2026 23:59'), pm);
  for (const s of [
    'ينتهي التسليم يوم 21.12.2026 23:59',
    'يُسلَّم الواجب قبل 21.12.2026 23:59',
    'Die Abgabe muss bis 21.12.2026 23:59 erfolgen',
    'Die Hausaufgabe ist bis 21.12.2026 23:59 abzugeben',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('ينتهي التسليم يوم 21.12.2026'), '2026-12-21',
    "'ينتهي التسليم يوم …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('ينتهي التسليم يوم 31.02.2026 23:59')),
    'impossible ينتهي التسليم date rolled over');
});

check('game: إحدى عشرة إجابة/اثنتا عشرة/drei Minuten und fünfzehn Sekunden/Super, du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('عشر إجابات صحيحة')?.score, 10);
  assert.equal(score('إحدى عشرة إجابة صحيحة')?.score, 11,
    "'إحدى عشرة إجابة صحيحة' score zeroed");
  assert.equal(score('اثنتا عشرة إجابة صحيحة')?.score, 12);
  assert.equal(score('أجبت عن أحد عشر سؤالا')?.score, 11);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('zwei Minuten und dreißig Sekunden'), 150);
  assert.equal(dur('drei Minuten und fünfzehn Sekunden'), 195,
    "'drei Minuten und fünfzehn Sekunden' dropped");
  assert.equal(dur('elf Minuten'), 660);
  assert.equal(dur('zwanzig Sekunden'), 20);
  for (const p of ['Super, du hast gewonnen',
    'Herzlichen Glückwunsch, bestanden', 'تهانينا، فزت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht gewonnen', 'لم تفز', 'nicht geschafft', 'لم تنجح']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Super, du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: أربعمائة ألف/سبعة مليارات ونصف/٣٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['سبعون ألفا', 70000],
    ['أربعمائة ألف', 400000], ['vierhunderttausend', 400000],
    ['خمسمائة ألف', 500000], ['fünfhunderttausend', 500000],
    ['سبعة مليارات ونصف', 7500000000], ['siebeneinhalb Milliarden', 7500000000],
    ['ستة تريليونات', 6000000000000], ['sieben Billionen', 7000000000000],
    ['٣٫٥ مليار', 3500000000],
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

check('verbs: im Park laufen/am Wochenende arbeiten/mit Freunden spielen phrases', () => {
  for (const [v, want] of [
    ['im Park laufen', 'laufen'],
    ['am Wochenende arbeiten', 'arbeiten'],
    ['mit Freunden spielen', 'spielen'],
    ['im Garten arbeiten', 'arbeiten'],
    ['in der Küche kochen', 'kochen'],
    ['auf dem Sofa sitzen', 'sitzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('im Park laufen')?.ich, 'laufe');
  assert.equal(conjugateGermanVerb('am Wochenende arbeiten')?.ich, 'arbeite');
  assert.equal(conjugateGermanVerb('mit Freunden spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('in der Küche kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('auf dem Sofa sitzen')?.ich, 'sitze');
  assert.ok(searchVerbs('im Park laufen').some((v) => v.infinitive === 'laufen'),
    "search 'im Park laufen' empty");
  assert.ok(searchVerbs('mit Freunden spielen').some((v) => v.infinitive === 'spielen'),
    "search 'mit Freunden spielen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
});

check('worksheet numeral: خمسة أعشار/المائتان والسبعون/سبعة مليارات ونصف', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('ستة أعشار'), '6/10');
  assert.equal(num('المائتان والستون'), '260.');
  assert.equal(num('خمسة أعشار'), '5/10', "'خمسة أعشار' got no badge");
  assert.equal(num('المائتان والسبعون'), '270.');
  assert.equal(num('المائتان والثمانون'), '280.');
  assert.equal(num('المائتان والتسعون'), '290.');
  assert.equal(num('أربعمائة ألف'), '400000');
  assert.equal(num('vierhunderttausend'), '400000');
  assert.equal(num('خمسمائة ألف'), '500000');
  assert.equal(num('fünfhunderttausend'), '500000');
  assert.equal(num('سبعة مليارات ونصف'), '7500000000');
  assert.equal(num('siebeneinhalb Milliarden'), '7500000000');
  assert.equal(num('ستة تريليونات'), '6000000000000');
  assert.equal(num('sieben Billionen'), '7000000000000');
  assert.equal(num('٣٫٥ مليار'), '3500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set [النسخة الثانية]/[zweite Kopie]/[second copy]', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set [النسخة رقم 3]'), 'Set');
  assert.equal(stripCopySuffix('Set — النسخة الثانية'), 'Set');
  assert.equal(stripCopySuffix('Set [النسخة الثانية]'), 'Set');
  assert.equal(stripCopySuffix('Set [نسخة ثانية]'), 'Set');
  assert.equal(stripCopySuffix('Set [zweite Kopie]'), 'Set');
  assert.equal(stripCopySuffix('Set [second copy]'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: laufen/arbeiten/spielen/kochen/sitzen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'laufen', arabic: 'يجري' },
    { id: '2', german: 'im Park laufen', arabic: 'يجري في الحديقة' },
    { id: '3', german: 'arbeiten', arabic: 'يعمل' },
    { id: '4', german: 'am Wochenende arbeiten', arabic: 'يعمل في عطلة نهاية الأسبوع' },
    { id: '5', german: 'spielen', arabic: 'يلعب' },
    { id: '6', german: 'mit Freunden spielen', arabic: 'يلعب مع الأصدقاء' },
    { id: '7', german: 'kochen', arabic: 'يطبخ' },
    { id: '8', german: 'in der Küche kochen', arabic: 'يطبخ في المطبخ' },
    { id: '9', german: 'sitzen', arabic: 'يجلس' },
    { id: '10', german: 'auf dem Sofa sitzen', arabic: 'يجلس على الأريكة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['laufen', 'arbeiten', 'spielen', 'kochen', 'sitzen'],
    'same word dealt again Park/Wochenende/Freunden form');
});

check('grammar types: رتّب الحروف/Kreise die richtige Antwort ein/Wähle aus den Klammern', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('رتّب الكلمات'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('circle the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('رتّب الحروف'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Kreise die richtige Antwort ein'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة من الأقواس'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle aus den Klammern'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('choose the word in brackets'), 'multiple_choice');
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
