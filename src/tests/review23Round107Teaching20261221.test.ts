// Review23 ROUND107 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R106: deadline adjective stack + البديع/entzückende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتلاتة وعشرين/مائة وأربعة وعشرين إجابة صحيحة (123-124) +
// German/durations 123-125/Fabelhaft gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters اتنين وخمسين
// مليارا ونصف 52.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// den alten kaputten Stuhl reparieren/die helle große Wohnung
// mieten/die leckere große Pizza bestellen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والحادي والثمانون (+982)/fünfzigtausendsten/-stem
// badges (…ster already passed); copy نسخة مطبوعة/printed copy
// bare+bracketed stripped, leading untouched; dictation twins
// reparieren/mieten/bestellen once; grammar اختر الجواب
// الأقوم/الأعدل من بين الخيارات kin/Wähle die gerechteste/
// aufrichtigste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round107Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + البديع/entzückende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي البديع للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي بديع لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Entzückende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte entzückende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige entzückende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … entzückende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible entzückende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع للتمارين يوم 31.02.2026 23:59')),
    'impossible البديع stack date rolled over');
});

check('game: مائة وتلاتة وعشرين/مائة وأربعة وعشرين إجابة/Fabelhaft gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واتنين وعشرين إجابة صحيحة')?.score, 122);
  assert.equal(score('مائة وتلاتة وعشرين إجابة صحيحة')?.score, 123,
    "'مائة وتلاتة وعشرين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وعشرون إجابة صحيحة')?.score, 123);
  assert.equal(score('مائة وأربعة وعشرين إجابة صحيحة')?.score, 124);
  assert.equal(score('مائة وأربعة وعشرون إجابة صحيحة')?.score, 124);
  assert.equal(score('einhundertzweiundzwanzig richtige Antworten')?.score, 122);
  assert.equal(score('einhundertdreiundzwanzig richtige Antworten')?.score, 123);
  assert.equal(score('einhundertvierundzwanzig richtige Antworten')?.score, 124);
  assert.equal(score('hundertunddreiundzwanzig richtige Antworten')?.score, 123);
  assert.equal(score('hundertundvierundzwanzig richtige Antworten')?.score, 124);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة واتنين وعشرين دقيقة'), 7320);
  assert.equal(dur('مائة وتلاتة وعشرين دقيقة'), 7380);
  assert.equal(dur('مائة وثلاثة وعشرون دقيقة'), 7380);
  assert.equal(dur('مائة وأربعة وعشرين دقيقة'), 7440);
  assert.equal(dur('مائة وخمسة وعشرين دقيقة'), 7500);
  assert.equal(dur('einhundertzweiundzwanzig Minuten'), 7320);
  assert.equal(dur('einhundertdreiundzwanzig Minuten'), 7380);
  assert.equal(dur('einhundertvierundzwanzig Minuten'), 7440);
  assert.equal(dur('einhundertfünfundzwanzig Minuten'), 7500);
  for (const p of ['Fabelhaft gemacht du hast gewonnen', 'Fabelhaft gemacht! Du hast gewonnen', 'Fabelhaft gemacht, du hast bestanden', 'Fabelhaft gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Fabelhaft gemacht, du hast noch nicht gewonnen', 'Fabelhaft gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Fabelhaft gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Fabelhaft gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اتنين وخمسين/اثنان وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['واحد وخمسين مليارا ونصف', 51500000000],
    ['اتنين وخمسين مليارا ونصف', 52500000000],
    ['اثنان وخمسون مليارا ونصف', 52500000000],
    ['zweiundfünfzigeinhalb Milliarden', 52500000000],
    ['اتنين وخمسين تريليونا', 52000000000000],
    ['اثنان وخمسون تريليونا', 52000000000000],
    ['zweiundfünfzig Billionen', 52000000000000],
    ['٥١٫٥ مليار', 51500000000],
    ['٥٢٫٥ مليار', 52500000000],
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

check('verbs: den alten kaputten Stuhl reparieren/die helle große Wohnung mieten/die leckere große Pizza bestellen', () => {
  assert.equal(getVerbByInfinitive('die neue schwere Aufgabe erledigen')?.infinitive, 'erledigen');
  for (const [v, want] of [
    ['den alten kaputten Stuhl reparieren', 'reparieren'],
    ['einen alten kaputten Stuhl reparieren', 'reparieren'],
    ['die helle große Wohnung mieten', 'mieten'],
    ['eine helle große Wohnung mieten', 'mieten'],
    ['die leckere große Pizza bestellen', 'bestellen'],
    ['eine leckere große Pizza bestellen', 'bestellen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den alten kaputten Stuhl reparieren')?.ich, 'repariere');
  assert.equal(conjugateGermanVerb('die helle große Wohnung mieten')?.ich, 'miete');
  assert.equal(conjugateGermanVerb('die leckere große Pizza bestellen')?.ich, 'bestelle');
  assert.ok(searchVerbs('den alten kaputten Stuhl reparieren').some((v) => v.infinitive === 'reparieren'),
    "search 'den alten kaputten Stuhl reparieren' empty");
  assert.ok(searchVerbs('die leckere große Pizza bestellen').some((v) => v.infinitive === 'bestellen'),
    "search 'die leckere große Pizza bestellen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والحادي والثمانون (+982)/fünfzigtausendsten', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والتاسع والسبعون'), '979');
  assert.equal(num('neunundvierzigtausendster'), '49000.');
  assert.equal(num('التسعمائة والحادي والثمانون'), '981', "'التسعمائة والحادي والثمانون' got no badge");
  assert.equal(num('التسعمائة والثاني والثمانون'), '982');
  assert.equal(num('fünfzigtausendster'), '50000.');
  assert.equal(num('fünfzigtausendsten'), '50000.');
  assert.equal(num('fünfzigtausendstem'), '50000.');
  assert.equal(num('اتنين وخمسين مليارا ونصف'), '52500000000');
  assert.equal(num('اثنان وخمسون مليارا ونصف'), '52500000000');
  assert.equal(num('zweiundfünfzigeinhalb Milliarden'), '52500000000');
  assert.equal(num('اتنين وخمسين تريليونا'), '52000000000000');
  assert.equal(num('zweiundfünfzig Billionen'), '52000000000000');
  assert.equal(num('٥١٫٥ مليار'), '51500000000');
  assert.equal(num('٥٢٫٥ مليار'), '52500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة نشرة neighbor, نسخة مطبوعة/printed copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة نشرة'), 'Set');
  assert.equal(stripCopySuffix('Set bulletin copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مطبوعة'), 'Set');
  assert.equal(stripCopySuffix('Set printed copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مطبوعة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مطبوعة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مطبوعة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مطبوعة»'), 'Set');
  assert.equal(stripCopySuffix('Set (printed copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المطبوعة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مطبوعة'), 'Set');
  assert.equal(stripCopySuffix('Printed Copy lernen'), 'Printed Copy lernen');
  assert.equal(stripCopySuffix('نسخة مطبوعة Set'), 'نسخة مطبوعة Set');
});

check('dictation deck: reparieren/mieten/bestellen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'reparieren', arabic: 'يصلح' },
    { id: '2', german: 'den alten Stuhl reparieren', arabic: 'يصلح الكرسي القديم' },
    { id: '3', german: 'den alten kaputten Stuhl reparieren', arabic: 'يصلح الكرسي القديم المكسور' },
    { id: '4', german: 'mieten', arabic: 'يستأجر' },
    { id: '5', german: 'die helle große Wohnung mieten', arabic: 'يستأجر الشقة الواسعة المضيئة' },
    { id: '6', german: 'bestellen', arabic: 'يطلب' },
    { id: '7', german: 'die leckere große Pizza bestellen', arabic: 'يطلب البيتزا الكبيرة اللذيذة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['reparieren', 'mieten', 'bestellen'],
    'same word dealt again Stuhl/Wohnung/Pizza form');
});

check('grammar types: اختر الجواب الأقوم/الأعدل من بين الخيارات/Wähle die gerechteste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرسخ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوم من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوم من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوم من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوم من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوم من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعدل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعدل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die gerechteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die gerechteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die aufrichtigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
