// Review23 ROUND95 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R94: deadline adjective stack + الاستثنائي/
// außergewöhnliche permutations (+Übung/Hausaufgaben, impossible NaN);
// results تسعة وتسعين/مائة إجابة صحيحة (99-100) + German/durations/
// Wunderbar gemacht du hast gewonnen (negations stay failed, victory
// >=60%); counters أربعين/أربعون مليارا ونصف 40.5B/تريليونا + German/
// Arabic-Indic decimal across every duplicated parser (caps kept);
// verbs two/three-adjective objects den großen roten Apfel essen/den
// großen heißen Tee trinken/einen langen spannenden Brief schreiben
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والثامن والخمسون (+959)/achtunddreißigtausendster badges;
// copy نسخة فنية/artistic copy bare+bracketed stripped, leading
// untouched; dictation twins essen/trinken/schreiben once; grammar
// اختر الجواب الأقصر kin/Wähle die kürzeste Antwort kin ->
// multiple_choice, matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round95Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الاستثنائي/außergewöhnliche permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الاستثنائي للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي استثنائي لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Außergewöhnliche allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte außergewöhnliche Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige außergewöhnliche Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible außergewöhnliche date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي للتمارين يوم 31.02.2026 23:59')),
    'impossible الاستثنائي stack date rolled over');
});

check('game: تسعة وتسعين/مائة إجابة/Wunderbar gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('تمانية وتسعين إجابة صحيحة')?.score, 98);
  assert.equal(score('تسعة وتسعين إجابة صحيحة')?.score, 99,
    "'تسعة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('تسعة وتسعون إجابة صحيحة')?.score, 99);
  assert.equal(score('مائة إجابة صحيحة')?.score, 100);
  assert.equal(score('مئة إجابة صحيحة')?.score, 100);
  assert.equal(score('مية إجابة صحيحة')?.score, 100);
  assert.equal(score('achtundneunzig richtige Antworten')?.score, 98);
  assert.equal(score('neunundneunzig richtige Antworten')?.score, 99);
  assert.equal(score('hundert richtige Antworten')?.score, 100);
  assert.equal(score('einhundert richtige Antworten')?.score, 100);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تمانية وتمانين دقيقة'), 5280);
  assert.equal(dur('تسعة وتمانين دقيقة'), 5340);
  assert.equal(dur('تسعة وثمانون دقيقة'), 5340);
  assert.equal(dur('تسعين دقيقة'), 5400);
  assert.equal(dur('تسعون دقيقة'), 5400);
  assert.equal(dur('achtundachtzig Minuten'), 5280);
  assert.equal(dur('neunundachtzig Minuten'), 5340);
  assert.equal(dur('neunzig Minuten'), 5400);
  for (const p of ['Wunderbar gemacht du hast gewonnen', 'Wunderbar gemacht! Du hast gewonnen', 'Wunderbar gemacht, du hast bestanden', 'Wunderbar gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Wunderbar gemacht, du hast noch nicht gewonnen', 'Wunderbar gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Wunderbar gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Wunderbar gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعين/أربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وتلاتين مليارا ونصف', 39500000000],
    ['أربعين مليارا ونصف', 40500000000],
    ['أربعون مليارا ونصف', 40500000000],
    ['vierzigeinhalb Milliarden', 40500000000],
    ['أربعين تريليونا', 40000000000000],
    ['أربعون تريليونا', 40000000000000],
    ['vierzig Billionen', 40000000000000],
    ['٣٩٫٥ مليار', 39500000000],
    ['٤٠٫٥ مليار', 40500000000],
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

check('verbs: den großen roten Apfel essen/den großen heißen Tee trinken/einen langen spannenden Brief schreiben', () => {
  assert.equal(getVerbByInfinitive('die große rote Zwiebel schneiden')?.infinitive, 'schneiden');
  for (const [v, want] of [
    ['den großen roten Apfel essen', 'essen'],
    ['die große gelbe Banane essen', 'essen'],
    ['den großen heißen Tee trinken', 'trinken'],
    ['ein großes kaltes Wasser trinken', 'trinken'],
    ['einen langen spannenden Brief schreiben', 'schreiben'],
    ['die sehr lange schöne Geschichte schreiben', 'schreiben'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den großen roten Apfel essen')?.ich, 'esse');
  assert.equal(conjugateGermanVerb('den großen heißen Tee trinken')?.ich, 'trinke');
  assert.equal(conjugateGermanVerb('einen langen spannenden Brief schreiben')?.ich, 'schreibe');
  assert.ok(searchVerbs('den großen roten Apfel essen').some((v) => v.infinitive === 'essen'),
    "search 'den großen roten Apfel essen' empty");
  assert.ok(searchVerbs('einen langen spannenden Brief schreiben').some((v) => v.infinitive === 'schreiben'),
    "search 'einen langen spannenden Brief schreiben' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثامن والخمسون (+959)/achtunddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسابع والخمسون'), '957');
  assert.equal(num('siebenunddreißigtausendster'), '37000.');
  assert.equal(num('التسعمائة والثامن والخمسون'), '958', "'التسعمائة والثامن والخمسون' got no badge");
  assert.equal(num('التسعمائة والتاسع والخمسون'), '959');
  assert.equal(num('achtunddreißigtausendster'), '38000.');
  assert.equal(num('أربعين مليارا ونصف'), '40500000000');
  assert.equal(num('أربعون مليارا ونصف'), '40500000000');
  assert.equal(num('vierzigeinhalb Milliarden'), '40500000000');
  assert.equal(num('أربعين تريليونا'), '40000000000000');
  assert.equal(num('vierzig Billionen'), '40000000000000');
  assert.equal(num('٣٩٫٥ مليار'), '39500000000');
  assert.equal(num('٤٠٫٥ مليار'), '40500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة علمية neighbor, نسخة فنية/artistic copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة علمية'), 'Set');
  assert.equal(stripCopySuffix('Set scientific copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة فنية'), 'Set');
  assert.equal(stripCopySuffix('Set artistic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة فنية)'), 'Set');
  assert.equal(stripCopySuffix('Set [فنية]'), 'Set');
  assert.equal(stripCopySuffix('Set {فنية}'), 'Set');
  assert.equal(stripCopySuffix('Set «فنية»'), 'Set');
  assert.equal(stripCopySuffix('Set (artistic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الفنية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة فنية'), 'Set');
  assert.equal(stripCopySuffix('Artistic Copy lernen'), 'Artistic Copy lernen');
  assert.equal(stripCopySuffix('نسخة فنية Set'), 'نسخة فنية Set');
});

check('dictation deck: essen/trinken/schreiben two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'essen', arabic: 'يأكل' },
    { id: '2', german: 'den roten Apfel essen', arabic: 'يأكل التفاحة الحمراء' },
    { id: '3', german: 'den großen roten Apfel essen', arabic: 'يأكل التفاحة الحمراء الكبيرة' },
    { id: '4', german: 'trinken', arabic: 'يشرب' },
    { id: '5', german: 'den heißen Tee trinken', arabic: 'يشرب الشاي الساخن' },
    { id: '6', german: 'den großen heißen Tee trinken', arabic: 'يشرب الشاي الساخن الكبير' },
    { id: '7', german: 'schreiben', arabic: 'يكتب' },
    { id: '8', german: 'einen langen spannenden Brief schreiben', arabic: 'يكتب خطابا طويلا مشوقا' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['essen', 'trinken', 'schreiben'],
    'same word dealt again Apfel/Tee/Brief form');
});

check('grammar types: اختر الجواب الأقصر/Wähle die kürzeste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einfachste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقصر'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقصر من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die kuerzeste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the correct answer'), 'fill_blank');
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
