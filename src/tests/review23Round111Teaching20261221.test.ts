// Review23 ROUND111 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R110: deadline adjective stack + المشوق/spannende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وواحد وتلاتين/مائة واتنين وتلاتين إجابة صحيحة (131-132) +
// German/durations 135-137/Engelsgleich gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ستة وخمسين
// مليارا ونصف 56.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion studieren/die neuen schwierigen
// Wörter buchstabieren/die alten schwierigen Sätze korrigieren
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والتاسع والثمانون (+990)/vierundfünfzigtausendsten
// neighbour; copy نسخة إلكترونية/electronic copy bare+bracketed
// stripped, leading untouched; dictation twins
// studieren/buchstabieren/korrigieren once; grammar اختر الجواب
// الأقدس/الأطهر من بين الخيارات kin/Wähle die heiligste/lauterste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round111Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المشوق/spannende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المشوق للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي مشوق لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Spannende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte spannende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige spannende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … spannende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible spannende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق للتمارين يوم 31.02.2026 23:59')),
    'impossible المشوق stack date rolled over');
});

check('game: مائة وواحد وتلاتين/مائة واتنين وتلاتين إجابة/Engelsgleich gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتلاتين إجابة صحيحة')?.score, 130);
  assert.equal(score('مائة وواحد وتلاتين إجابة صحيحة')?.score, 131,
    "'مائة وواحد وتلاتين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وثلاثين إجابة صحيحة')?.score, 131);
  assert.equal(score('مائة وواحد وثلاثون إجابة صحيحة')?.score, 131);
  assert.equal(score('مائة واتنين وتلاتين إجابة صحيحة')?.score, 132);
  assert.equal(score('مائة واثنين وثلاثين إجابة صحيحة')?.score, 132);
  assert.equal(score('مائة واثنان وثلاثون إجابة صحيحة')?.score, 132);
  assert.equal(score('einhundertdreißig richtige Antworten')?.score, 130);
  assert.equal(score('einhunderteinunddreißig richtige Antworten')?.score, 131);
  assert.equal(score('einhundertzweiunddreißig richtige Antworten')?.score, 132);
  assert.equal(score('hundertundeinunddreißig richtige Antworten')?.score, 131);
  assert.equal(score('hundertundzweiunddreißig richtige Antworten')?.score, 132);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وأربعة وتلاتين دقيقة'), 8040);
  assert.equal(dur('مائة وخمسة وتلاتين دقيقة'), 8100);
  assert.equal(dur('مائة وخمسة وثلاثين دقيقة'), 8100);
  assert.equal(dur('مائة وخمسة وثلاثون دقيقة'), 8100);
  assert.equal(dur('مائة وستة وتلاتين دقيقة'), 8160);
  assert.equal(dur('مائة وستة وثلاثين دقيقة'), 8160);
  assert.equal(dur('مائة وستة وثلاثون دقيقة'), 8160);
  assert.equal(dur('مائة وسبعة وتلاتين دقيقة'), 8220);
  assert.equal(dur('مائة وسبعة وثلاثين دقيقة'), 8220);
  assert.equal(dur('مائة وسبعة وثلاثون دقيقة'), 8220);
  assert.equal(dur('einhundertvierunddreißig Minuten'), 8040);
  assert.equal(dur('einhundertfünfunddreißig Minuten'), 8100);
  assert.equal(dur('einhundertsechsunddreißig Minuten'), 8160);
  assert.equal(dur('einhundertsiebenunddreißig Minuten'), 8220);
  for (const p of ['Engelsgleich gemacht du hast gewonnen', 'Engelsgleich gemacht! Du hast gewonnen', 'Engelsgleich gemacht, du hast bestanden', 'Engelsgleich gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Engelsgleich gemacht, du hast noch nicht gewonnen', 'Engelsgleich gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Engelsgleich gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Engelsgleich gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وخمسين/ستة وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وخمسين مليارا ونصف', 55500000000],
    ['ستة وخمسين مليارا ونصف', 56500000000],
    ['ستة وخمسون مليارا ونصف', 56500000000],
    ['sechsundfünfzigeinhalb Milliarden', 56500000000],
    ['ستة وخمسين تريليونا', 56000000000000],
    ['ستة وخمسون تريليونا', 56000000000000],
    ['sechsundfünfzig Billionen', 56000000000000],
    ['٥٥٫٥ مليار', 55500000000],
    ['٥٦٫٥ مليار', 56500000000],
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

check('verbs: die lange schwierige Lektion studieren/die neuen schwierigen Wörter buchstabieren/die alten schwierigen Sätze korrigieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Sätze wiederholen')?.infinitive, 'wiederholen');
  for (const [v, want] of [
    ['die lange schwierige Lektion studieren', 'studieren'],
    ['eine lange schwierige Lektion studieren', 'studieren'],
    ['die neuen schwierigen Wörter buchstabieren', 'buchstabieren'],
    ['das neue schwierige Wort buchstabieren', 'buchstabieren'],
    ['ein neues schwieriges Wort buchstabieren', 'buchstabieren'],
    ['die alten schwierigen Sätze korrigieren', 'korrigieren'],
    ['den alten schwierigen Satz korrigieren', 'korrigieren'],
    ['einen alten schwierigen Satz korrigieren', 'korrigieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion studieren')?.ich, 'studiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter buchstabieren')?.ich, 'buchstabiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Sätze korrigieren')?.ich, 'korrigiere');
  assert.ok(searchVerbs('die lange schwierige Lektion studieren').some((v) => v.infinitive === 'studieren'),
    "search 'die lange schwierige Lektion studieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Sätze korrigieren').some((v) => v.infinitive === 'korrigieren'),
    "search 'die alten schwierigen Sätze korrigieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والتاسع والثمانون (+990)/vierundfünfzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسابع والثمانون'), '987');
  assert.equal(num('dreiundfünfzigtausendsten'), '53000.');
  assert.equal(num('التسعمائة والتاسع والثمانون'), '989', "'التسعمائة والتاسع والثمانون' got no badge");
  assert.equal(num('التسعمائة والتسعون'), '990');
  assert.equal(num('التسعمائة والتسعين'), '990');
  assert.equal(num('vierundfünfzigtausendster'), '54000.');
  assert.equal(num('vierundfünfzigtausendsten'), '54000.');
  assert.equal(num('vierundfünfzigtausendstem'), '54000.');
  assert.equal(num('ستة وخمسين مليارا ونصف'), '56500000000');
  assert.equal(num('ستة وخمسون مليارا ونصف'), '56500000000');
  assert.equal(num('sechsundfünfzigeinhalb Milliarden'), '56500000000');
  assert.equal(num('ستة وخمسين تريليونا'), '56000000000000');
  assert.equal(num('sechsundfünfzig Billionen'), '56000000000000');
  assert.equal(num('٥٥٫٥ مليار'), '55500000000');
  assert.equal(num('٥٦٫٥ مليار'), '56500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة رقمية neighbor, نسخة إلكترونية/electronic copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة رقمية'), 'Set');
  assert.equal(stripCopySuffix('Set digital copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إلكترونية'), 'Set');
  assert.equal(stripCopySuffix('Set electronic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة إلكترونية)'), 'Set');
  assert.equal(stripCopySuffix('Set [إلكترونية]'), 'Set');
  assert.equal(stripCopySuffix('Set {إلكترونية}'), 'Set');
  assert.equal(stripCopySuffix('Set «إلكترونية»'), 'Set');
  assert.equal(stripCopySuffix('Set (electronic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الإلكترونية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة إلكترونية'), 'Set');
  assert.equal(stripCopySuffix('Electronic Copy lernen'), 'Electronic Copy lernen');
  assert.equal(stripCopySuffix('نسخة إلكترونية Set'), 'نسخة إلكترونية Set');
});

check('dictation deck: studieren/buchstabieren/korrigieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'studieren', arabic: 'يدرس' },
    { id: '2', german: 'die schwierige Lektion studieren', arabic: 'يدرس الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion studieren', arabic: 'يدرس الدرس الطويل الصعب' },
    { id: '4', german: 'buchstabieren', arabic: 'يتهجى' },
    { id: '5', german: 'die neuen schwierigen Wörter buchstabieren', arabic: 'يتهجى الكلمات الجديدة الصعبة' },
    { id: '6', german: 'korrigieren', arabic: 'يصحح' },
    { id: '7', german: 'die alten schwierigen Sätze korrigieren', arabic: 'يصحح الجمل القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['studieren', 'buchstabieren', 'korrigieren'],
    'same word dealt again Lektion/Wörter/Sätze form');
});

check('grammar types: اختر الجواب الأقدس/الأطهر من بين الخيارات/Wähle die heiligste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأتقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقدس من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقدس من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقدس من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقدس من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقدس من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطهر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die heiligste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die heiligste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die lauterste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
