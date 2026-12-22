// Review23 ROUND96 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R95: deadline adjective stack + المميز/besondere
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وواحد/مائة واتنين إجابة صحيحة (101-102) + German/durations/
// Fantastisch gemacht du hast gewonnen (negations stay failed, victory
// >=60%); counters واحد وأربعين/واحد وأربعون مليارا ونصف 41.5B/تريليونا
// + German/Arabic-Indic decimal across every duplicated parser (caps
// kept); verbs two-adjective objects den großen roten Ball kaufen/das
// lange spannende Spiel spielen/die schöne leise Musik hören
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والتاسع والخمسون (+960)/neununddreißigtausendster badges;
// copy نسخة أدبية/literary copy bare+bracketed stripped, leading
// untouched; dictation twins kaufen/spielen/hören once; grammar
// اختر الجواب الأطول kin/Wähle die längste Antwort kin ->
// multiple_choice, matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round96Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المميز/besondere permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المميز للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي مميز لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Besondere allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte besondere Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige besondere Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible besondere date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز للتمارين يوم 31.02.2026 23:59')),
    'impossible المميز stack date rolled over');
});

check('game: مائة وواحد/مائة واتنين إجابة/Fantastisch gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة إجابة صحيحة')?.score, 100);
  assert.equal(score('مائة وواحد إجابة صحيحة')?.score, 101,
    "'مائة وواحد إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحدة إجابة صحيحة')?.score, 101);
  assert.equal(score('مائة واتنين إجابة صحيحة')?.score, 102);
  assert.equal(score('مائة واثنان إجابة صحيحة')?.score, 102);
  assert.equal(score('مائة واثنين إجابة صحيحة')?.score, 102);
  assert.equal(score('hundert richtige Antworten')?.score, 100);
  assert.equal(score('einhunderteins richtige Antworten')?.score, 101);
  assert.equal(score('einhundertzwei richtige Antworten')?.score, 102);
  assert.equal(score('hundertundeins richtige Antworten')?.score, 101);
  assert.equal(score('hundertundzwei richtige Antworten')?.score, 102);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعين دقيقة'), 5400);
  assert.equal(dur('واحد وتسعين دقيقة'), 5460);
  assert.equal(dur('واحد وتسعون دقيقة'), 5460);
  assert.equal(dur('اتنين وتسعين دقيقة'), 5520);
  assert.equal(dur('اثنان وتسعون دقيقة'), 5520);
  assert.equal(dur('تلاتة وتسعين دقيقة'), 5580);
  assert.equal(dur('ثلاثة وتسعون دقيقة'), 5580);
  assert.equal(dur('einundneunzig Minuten'), 5460);
  assert.equal(dur('zweiundneunzig Minuten'), 5520);
  assert.equal(dur('dreiundneunzig Minuten'), 5580);
  for (const p of ['Fantastisch gemacht du hast gewonnen', 'Fantastisch gemacht! Du hast gewonnen', 'Fantastisch gemacht, du hast bestanden', 'Fantastisch gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Fantastisch gemacht, du hast noch nicht gewonnen', 'Fantastisch gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Fantastisch gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Fantastisch gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وأربعين/واحد وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['أربعين مليارا ونصف', 40500000000],
    ['واحد وأربعين مليارا ونصف', 41500000000],
    ['واحد وأربعون مليارا ونصف', 41500000000],
    ['einundvierzigeinhalb Milliarden', 41500000000],
    ['واحد وأربعين تريليونا', 41000000000000],
    ['واحد وأربعون تريليونا', 41000000000000],
    ['einundvierzig Billionen', 41000000000000],
    ['٤٠٫٥ مليار', 40500000000],
    ['٤١٫٥ مليار', 41500000000],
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

check('verbs: den großen roten Ball kaufen/das lange spannende Spiel spielen/die schöne leise Musik hören', () => {
  assert.equal(getVerbByInfinitive('den großen roten Apfel essen')?.infinitive, 'essen');
  for (const [v, want] of [
    ['den großen roten Ball kaufen', 'kaufen'],
    ['den kleinen blauen Stift kaufen', 'kaufen'],
    ['das lange spannende Spiel spielen', 'spielen'],
    ['ein neues tolles Spiel spielen', 'spielen'],
    ['die schöne leise Musik hören', 'hören'],
    ['die ruhige schöne Musik hören', 'hören'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den großen roten Ball kaufen')?.ich, 'kaufe');
  assert.equal(conjugateGermanVerb('das lange spannende Spiel spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('die schöne leise Musik hören')?.ich, 'höre');
  assert.ok(searchVerbs('den großen roten Ball kaufen').some((v) => v.infinitive === 'kaufen'),
    "search 'den großen roten Ball kaufen' empty");
  assert.ok(searchVerbs('die schöne leise Musik hören').some((v) => v.infinitive === 'hören'),
    "search 'die schöne leise Musik hören' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والتاسع والخمسون (+960)/neununddreißigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثامن والخمسون'), '958');
  assert.equal(num('achtunddreißigtausendster'), '38000.');
  assert.equal(num('التسعمائة والتاسع والخمسون'), '959', "'التسعمائة والتاسع والخمسون' got no badge");
  assert.equal(num('التسعمائة والستون'), '960');
  assert.equal(num('neununddreißigtausendster'), '39000.');
  assert.equal(num('واحد وأربعين مليارا ونصف'), '41500000000');
  assert.equal(num('واحد وأربعون مليارا ونصف'), '41500000000');
  assert.equal(num('einundvierzigeinhalb Milliarden'), '41500000000');
  assert.equal(num('واحد وأربعين تريليونا'), '41000000000000');
  assert.equal(num('einundvierzig Billionen'), '41000000000000');
  assert.equal(num('٤٠٫٥ مليار'), '40500000000');
  assert.equal(num('٤١٫٥ مليار'), '41500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة فنية neighbor, نسخة أدبية/literary copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة فنية'), 'Set');
  assert.equal(stripCopySuffix('Set artistic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أدبية'), 'Set');
  assert.equal(stripCopySuffix('Set literary copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة أدبية)'), 'Set');
  assert.equal(stripCopySuffix('Set [أدبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {أدبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «أدبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (literary copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الأدبية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة أدبية'), 'Set');
  assert.equal(stripCopySuffix('Literary Copy lernen'), 'Literary Copy lernen');
  assert.equal(stripCopySuffix('نسخة أدبية Set'), 'نسخة أدبية Set');
});

check('dictation deck: kaufen/spielen/hören two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kaufen', arabic: 'يشتري' },
    { id: '2', german: 'den roten Ball kaufen', arabic: 'يشتري الكرة الحمراء' },
    { id: '3', german: 'den großen roten Ball kaufen', arabic: 'يشتري الكرة الحمراء الكبيرة' },
    { id: '4', german: 'spielen', arabic: 'يلعب' },
    { id: '5', german: 'das lange spannende Spiel spielen', arabic: 'يلعب اللعبة الطويلة المشوقة' },
    { id: '6', german: 'hören', arabic: 'يسمع' },
    { id: '7', german: 'die schöne leise Musik hören', arabic: 'يسمع الموسيقى الجميلة الهادئة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kaufen', 'spielen', 'hören'],
    'same word dealt again Ball/Spiel/Musik form');
});

check('grammar types: اختر الجواب الأطول/Wähle die längste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطول'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطول من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort'), 'multiple_choice');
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
