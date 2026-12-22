// Review23 ROUND110 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R109: deadline adjective stack + المغري/verlockende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتسعة وعشرين/مائة وتلاتين إجابة صحيحة (129-130) +
// German/durations 132-134/Göttlich gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters خمسة وخمسين
// مليارا ونصف 55.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion lernen/die neuen schwierigen Wörter
// üben/die alten schwierigen Sätze wiederholen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والسابع والثمانون (+988)/dreiundfünfzigtausendsten
// neighbour; copy نسخة رقمية/digital copy bare+bracketed stripped,
// leading untouched; dictation twins lernen/üben/wiederholen
// once; grammar اختر الجواب الأتقى/الأزكى من بين الخيارات kin/Wähle
// die gottesfürchtigste/reinste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round110Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المغري/verlockende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المغري للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي مغري لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Verlockende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte verlockende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige verlockende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … verlockende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible verlockende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري للتمارين يوم 31.02.2026 23:59')),
    'impossible المغري stack date rolled over');
});

check('game: مائة وتسعة وعشرين/مائة وتلاتين إجابة/Göttlich gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتمنية وعشرين إجابة صحيحة')?.score, 128);
  assert.equal(score('مائة وتسعة وعشرين إجابة صحيحة')?.score, 129,
    "'مائة وتسعة وعشرين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وعشرون إجابة صحيحة')?.score, 129);
  assert.equal(score('مائة وتلاتين إجابة صحيحة')?.score, 130);
  assert.equal(score('مائة وثلاثين إجابة صحيحة')?.score, 130);
  assert.equal(score('مائة وثلاثون إجابة صحيحة')?.score, 130);
  assert.equal(score('einhundertachtundzwanzig richtige Antworten')?.score, 128);
  assert.equal(score('einhundertneunundzwanzig richtige Antworten')?.score, 129);
  assert.equal(score('einhundertdreißig richtige Antworten')?.score, 130);
  assert.equal(score('hundertundneunundzwanzig richtige Antworten')?.score, 129);
  assert.equal(score('hundertunddreißig richtige Antworten')?.score, 130);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وواحد وتلاتين دقيقة'), 7860);
  assert.equal(dur('مائة واتنين وتلاتين دقيقة'), 7920);
  assert.equal(dur('مائة واثنين وثلاثين دقيقة'), 7920);
  assert.equal(dur('مائة واثنان وثلاثون دقيقة'), 7920);
  assert.equal(dur('مائة وتلاتة وتلاتين دقيقة'), 7980);
  assert.equal(dur('مائة وثلاثة وثلاثين دقيقة'), 7980);
  assert.equal(dur('مائة وثلاثة وثلاثون دقيقة'), 7980);
  assert.equal(dur('مائة وأربعة وتلاتين دقيقة'), 8040);
  assert.equal(dur('مائة وأربعة وثلاثين دقيقة'), 8040);
  assert.equal(dur('مائة وأربعة وثلاثون دقيقة'), 8040);
  assert.equal(dur('einhunderteinunddreißig Minuten'), 7860);
  assert.equal(dur('einhundertzweiunddreißig Minuten'), 7920);
  assert.equal(dur('einhundertdreiunddreißig Minuten'), 7980);
  assert.equal(dur('einhundertvierunddreißig Minuten'), 8040);
  for (const p of ['Göttlich gemacht du hast gewonnen', 'Göttlich gemacht! Du hast gewonnen', 'Göttlich gemacht, du hast bestanden', 'Göttlich gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Göttlich gemacht, du hast noch nicht gewonnen', 'Göttlich gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Göttlich gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Göttlich gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وخمسين/خمسة وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['أربعة وخمسين مليارا ونصف', 54500000000],
    ['خمسة وخمسين مليارا ونصف', 55500000000],
    ['خمسة وخمسون مليارا ونصف', 55500000000],
    ['fünfundfünfzigeinhalb Milliarden', 55500000000],
    ['خمسة وخمسين تريليونا', 55000000000000],
    ['خمسة وخمسون تريليونا', 55000000000000],
    ['fünfundfünfzig Billionen', 55000000000000],
    ['٥٤٫٥ مليار', 54500000000],
    ['٥٥٫٥ مليار', 55500000000],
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

check('verbs: die lange schwierige Lektion lernen/die neuen schwierigen Wörter üben/die alten schwierigen Sätze wiederholen', () => {
  assert.equal(getVerbByInfinitive('den neuen großen Computer benutzen')?.infinitive, 'benutzen');
  for (const [v, want] of [
    ['die lange schwierige Lektion lernen', 'lernen'],
    ['eine lange schwierige Lektion lernen', 'lernen'],
    ['die neuen schwierigen Wörter üben', 'üben'],
    ['den neuen schwierigen Satz üben', 'üben'],
    ['einen neuen schwierigen Satz üben', 'üben'],
    ['die alten schwierigen Sätze wiederholen', 'wiederholen'],
    ['den alten schwierigen Satz wiederholen', 'wiederholen'],
    ['einen alten schwierigen Satz wiederholen', 'wiederholen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion lernen')?.ich, 'lerne');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter üben')?.ich, 'übe');
  assert.equal(conjugateGermanVerb('die alten schwierigen Sätze wiederholen')?.ich, 'wiederhole');
  assert.ok(searchVerbs('die lange schwierige Lektion lernen').some((v) => v.infinitive === 'lernen'),
    "search 'die lange schwierige Lektion lernen' empty");
  assert.ok(searchVerbs('die alten schwierigen Sätze wiederholen').some((v) => v.infinitive === 'wiederholen'),
    "search 'die alten schwierigen Sätze wiederholen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسابع والثمانون (+988)/dreiundfünfzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والخامس والثمانون'), '985');
  assert.equal(num('zweiundfünfzigtausendsten'), '52000.');
  assert.equal(num('التسعمائة والسابع والثمانون'), '987', "'التسعمائة والسابع والثمانون' got no badge");
  assert.equal(num('التسعمائة والثامن والثمانون'), '988');
  assert.equal(num('dreiundfünfzigtausendster'), '53000.');
  assert.equal(num('dreiundfünfzigtausendsten'), '53000.');
  assert.equal(num('dreiundfünfzigtausendstem'), '53000.');
  assert.equal(num('خمسة وخمسين مليارا ونصف'), '55500000000');
  assert.equal(num('خمسة وخمسون مليارا ونصف'), '55500000000');
  assert.equal(num('fünfundfünfzigeinhalb Milliarden'), '55500000000');
  assert.equal(num('خمسة وخمسين تريليونا'), '55000000000000');
  assert.equal(num('fünfundfünfzig Billionen'), '55000000000000');
  assert.equal(num('٥٤٫٥ مليار'), '54500000000');
  assert.equal(num('٥٥٫٥ مليار'), '55500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة ممسوحة neighbor, نسخة رقمية/digital copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة ممسوحة'), 'Set');
  assert.equal(stripCopySuffix('Set scanned copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة رقمية'), 'Set');
  assert.equal(stripCopySuffix('Set digital copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة رقمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [رقمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {رقمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «رقمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (digital copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الرقمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة رقمية'), 'Set');
  assert.equal(stripCopySuffix('Digital Copy lernen'), 'Digital Copy lernen');
  assert.equal(stripCopySuffix('نسخة رقمية Set'), 'نسخة رقمية Set');
});

check('dictation deck: lernen/üben/wiederholen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'lernen', arabic: 'يتعلم' },
    { id: '2', german: 'die schwierige Lektion lernen', arabic: 'يتعلم الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion lernen', arabic: 'يتعلم الدرس الطويل الصعب' },
    { id: '4', german: 'üben', arabic: 'يتدرب' },
    { id: '5', german: 'die neuen schwierigen Wörter üben', arabic: 'يتدرب على الكلمات الجديدة الصعبة' },
    { id: '6', german: 'wiederholen', arabic: 'يكرر' },
    { id: '7', german: 'die alten schwierigen Sätze wiederholen', arabic: 'يكرر الجمل القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['lernen', 'üben', 'wiederholen'],
    'same word dealt again Lektion/Wörter/Sätze form');
});

check('grammar types: اختر الجواب الأتقى/الأزكى من بين الخيارات/Wähle die gottesfürchtigste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخلص من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأتقى من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأتقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأتقى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأتقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأتقى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأزكى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأزكى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die gottesfürchtigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die gottesfuerchtigste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die reinste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
