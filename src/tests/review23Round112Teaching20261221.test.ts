// Review23 ROUND112 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R111: deadline adjective stack + المثير/aufregende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتلاتة وتلاتين/مائة وأربعة وتلاتين إجابة صحيحة (133-134) +
// German/durations 138-140/Paradiesisch gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters سبعة وخمسين
// مليارا ونصف 57.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion erklären/die neuen schwierigen
// Wörter übersetzen/die alten schwierigen Sätze markieren
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والحادي والتسعون (+992)/sechsundfünfzigtausendsten
// neighbour; copy نسخة افتراضية/virtual copy bare+bracketed
// stripped, leading untouched; dictation twins
// erklären/übersetzen/markieren once; grammar اختر الجواب
// الأبرك/الأنقى من بين الخيارات kin/Wähle die gesegnetste/seligste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round112Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende';

check('deadline: موعد التسليم النهائي adjective stack + المثير/aufregende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المثير للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المثير للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المثير للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المثير للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مثير لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مثير لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مثير لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مثير لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} aufregende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} aufregende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} aufregende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Aufregende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte aufregende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige aufregende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} aufregende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … aufregende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المثير للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} aufregende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible aufregende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المثير للتمارين يوم 31.02.2026 23:59`)),
    'impossible المثير stack date rolled over');
});

check('game: مائة وتلاتة وتلاتين/مائة وأربعة وتلاتين إجابة/Paradiesisch gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واتنين وتلاتين إجابة صحيحة')?.score, 132);
  assert.equal(score('مائة وتلاتة وتلاتين إجابة صحيحة')?.score, 133,
    "'مائة وتلاتة وتلاتين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وثلاثين إجابة صحيحة')?.score, 133);
  assert.equal(score('مائة وثلاثة وثلاثون إجابة صحيحة')?.score, 133);
  assert.equal(score('مائة وأربعة وتلاتين إجابة صحيحة')?.score, 134);
  assert.equal(score('مائة وأربعة وثلاثين إجابة صحيحة')?.score, 134);
  assert.equal(score('مائة وأربعة وثلاثون إجابة صحيحة')?.score, 134);
  assert.equal(score('einhundertzweiunddreißig richtige Antworten')?.score, 132);
  assert.equal(score('einhundertdreiunddreißig richtige Antworten')?.score, 133);
  assert.equal(score('einhundertvierunddreißig richtige Antworten')?.score, 134);
  assert.equal(score('hundertunddreiunddreißig richtige Antworten')?.score, 133);
  assert.equal(score('hundertundvierunddreißig richtige Antworten')?.score, 134);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وسبعة وتلاتين دقيقة'), 8220);
  assert.equal(dur('مائة وثمانية وتلاتين دقيقة'), 8280);
  assert.equal(dur('مائة وثمانية وثلاثين دقيقة'), 8280);
  assert.equal(dur('مائة وثمانية وثلاثون دقيقة'), 8280);
  assert.equal(dur('مائة وتسعة وتلاتين دقيقة'), 8340);
  assert.equal(dur('مائة وتسعة وثلاثين دقيقة'), 8340);
  assert.equal(dur('مائة وتسعة وثلاثون دقيقة'), 8340);
  assert.equal(dur('مائة وأربعين دقيقة'), 8400);
  assert.equal(dur('مائة وأربعون دقيقة'), 8400);
  assert.equal(dur('einhundertsiebenunddreißig Minuten'), 8220);
  assert.equal(dur('einhundertachtunddreißig Minuten'), 8280);
  assert.equal(dur('einhundertneununddreißig Minuten'), 8340);
  assert.equal(dur('einhundertvierzig Minuten'), 8400);
  for (const p of ['Paradiesisch gemacht du hast gewonnen', 'Paradiesisch gemacht! Du hast gewonnen', 'Paradiesisch gemacht, du hast bestanden', 'Paradiesisch gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Paradiesisch gemacht, du hast noch nicht gewonnen', 'Paradiesisch gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Paradiesisch gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Paradiesisch gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وخمسين/سبعة وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وخمسين مليارا ونصف', 56500000000],
    ['سبعة وخمسين مليارا ونصف', 57500000000],
    ['سبعة وخمسون مليارا ونصف', 57500000000],
    ['siebenundfünfzigeinhalb Milliarden', 57500000000],
    ['سبعة وخمسين تريليونا', 57000000000000],
    ['سبعة وخمسون تريليونا', 57000000000000],
    ['siebenundfünfzig Billionen', 57000000000000],
    ['٥٦٫٥ مليار', 56500000000],
    ['٥٧٫٥ مليار', 57500000000],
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

check('verbs: die lange schwierige Lektion erklären/die neuen schwierigen Wörter übersetzen/die alten schwierigen Sätze markieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Sätze korrigieren')?.infinitive, 'korrigieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion erklären', 'erklären'],
    ['eine lange schwierige Lektion erklären', 'erklären'],
    ['die neuen schwierigen Wörter übersetzen', 'übersetzen'],
    ['das neue schwierige Wort übersetzen', 'übersetzen'],
    ['ein neues schwieriges Wort übersetzen', 'übersetzen'],
    ['die alten schwierigen Sätze markieren', 'markieren'],
    ['den alten schwierigen Satz markieren', 'markieren'],
    ['einen alten schwierigen Satz markieren', 'markieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion erklären')?.ich, 'erkläre');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter übersetzen')?.ich, 'übersetze');
  assert.equal(conjugateGermanVerb('die alten schwierigen Sätze markieren')?.ich, 'markiere');
  assert.ok(searchVerbs('die lange schwierige Lektion erklären').some((v) => v.infinitive === 'erklären'),
    "search 'die lange schwierige Lektion erklären' empty");
  assert.ok(searchVerbs('die alten schwierigen Sätze markieren').some((v) => v.infinitive === 'markieren'),
    "search 'die alten schwierigen Sätze markieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والحادي والتسعون (+992)/sechsundfünfzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والتسعون'), '990');
  assert.equal(num('fünfundfünfzigtausendsten'), '55000.');
  assert.equal(num('التسعمائة والحادي والتسعون'), '991', "'التسعمائة والحادي والتسعون' got no badge");
  assert.equal(num('التسعمائة والحادي والتسعين'), '991');
  assert.equal(num('التسعمائة والثاني والتسعون'), '992');
  assert.equal(num('التسعمائة والثاني والتسعين'), '992');
  assert.equal(num('sechsundfünfzigtausendster'), '56000.');
  assert.equal(num('sechsundfünfzigtausendsten'), '56000.');
  assert.equal(num('sechsundfünfzigtausendstem'), '56000.');
  assert.equal(num('سبعة وخمسين مليارا ونصف'), '57500000000');
  assert.equal(num('سبعة وخمسون مليارا ونصف'), '57500000000');
  assert.equal(num('siebenundfünfzigeinhalb Milliarden'), '57500000000');
  assert.equal(num('سبعة وخمسين تريليونا'), '57000000000000');
  assert.equal(num('siebenundfünfzig Billionen'), '57000000000000');
  assert.equal(num('٥٦٫٥ مليار'), '56500000000');
  assert.equal(num('٥٧٫٥ مليار'), '57500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة إلكترونية neighbor, نسخة افتراضية/virtual copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة إلكترونية'), 'Set');
  assert.equal(stripCopySuffix('Set electronic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة افتراضية'), 'Set');
  assert.equal(stripCopySuffix('Set virtual copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة افتراضية)'), 'Set');
  assert.equal(stripCopySuffix('Set [افتراضية]'), 'Set');
  assert.equal(stripCopySuffix('Set {افتراضية}'), 'Set');
  assert.equal(stripCopySuffix('Set «افتراضية»'), 'Set');
  assert.equal(stripCopySuffix('Set (virtual copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الافتراضية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة افتراضية'), 'Set');
  assert.equal(stripCopySuffix('Virtual Copy lernen'), 'Virtual Copy lernen');
  assert.equal(stripCopySuffix('نسخة افتراضية Set'), 'نسخة افتراضية Set');
});

check('dictation deck: erklären/übersetzen/markieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'erklären', arabic: 'يشرح' },
    { id: '2', german: 'die schwierige Lektion erklären', arabic: 'يشرح الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion erklären', arabic: 'يشرح الدرس الطويل الصعب' },
    { id: '4', german: 'übersetzen', arabic: 'يترجم' },
    { id: '5', german: 'die neuen schwierigen Wörter übersetzen', arabic: 'يترجم الكلمات الجديدة الصعبة' },
    { id: '6', german: 'markieren', arabic: 'يحدد' },
    { id: '7', german: 'die alten schwierigen Sätze markieren', arabic: 'يحدد الجمل القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['erklären', 'übersetzen', 'markieren'],
    'same word dealt again Lektion/Wörter/Sätze form');
});

check('grammar types: اختر الجواب الأبرك/الأنقى من بين الخيارات/Wähle die gesegnetste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقدس من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرك من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرك من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرك من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرك من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرك من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنقى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die gesegnetste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die gesegnetste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die seligste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
