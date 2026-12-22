// Review23 ROUND108 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R107: deadline adjective stack + الخلاب/berückende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وخمسة وعشرين/مائة وستة وعشرين إجابة صحيحة (125-126) +
// German/durations 126-128/Traumhaft gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters تلاتة وخمسين
// مليارا ونصف 53.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// den schweren großen Koffer packen/das helle große Zimmer
// reservieren/die lange spannende Reise buchen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والثالث والثمانون (+984)/einundfünfzigtausendsten/-stem
// badges (…ster already passed); copy نسخة مصورة/photocopied copy
// bare+bracketed stripped, leading untouched; dictation twins
// packen/reservieren/buchen once; grammar اختر الجواب
// الأصدق/الأوفى من بين الخيارات kin/Wähle die ehrlichste/
// treueste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round108Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الخلاب/berückende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الخلاب للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي خلاب لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Berückende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte berückende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige berückende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … berückende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible berückende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب للتمارين يوم 31.02.2026 23:59')),
    'impossible الخلاب stack date rolled over');
});

check('game: مائة وخمسة وعشرين/مائة وستة وعشرين إجابة/Traumhaft gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعة وعشرين إجابة صحيحة')?.score, 124);
  assert.equal(score('مائة وخمسة وعشرين إجابة صحيحة')?.score, 125,
    "'مائة وخمسة وعشرين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وعشرون إجابة صحيحة')?.score, 125);
  assert.equal(score('مائة وستة وعشرين إجابة صحيحة')?.score, 126);
  assert.equal(score('مائة وستة وعشرون إجابة صحيحة')?.score, 126);
  assert.equal(score('einhundertvierundzwanzig richtige Antworten')?.score, 124);
  assert.equal(score('einhundertfünfundzwanzig richtige Antworten')?.score, 125);
  assert.equal(score('einhundertsechsundzwanzig richtige Antworten')?.score, 126);
  assert.equal(score('hundertundfünfundzwanzig richtige Antworten')?.score, 125);
  assert.equal(score('hundertundsechsundzwanzig richtige Antworten')?.score, 126);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وخمسة وعشرين دقيقة'), 7500);
  assert.equal(dur('مائة وستة وعشرين دقيقة'), 7560);
  assert.equal(dur('مائة وستة وعشرون دقيقة'), 7560);
  assert.equal(dur('مائة وسبعة وعشرين دقيقة'), 7620);
  assert.equal(dur('مائة وتمنية وعشرين دقيقة'), 7680);
  assert.equal(dur('مائة وثمانية وعشرون دقيقة'), 7680);
  assert.equal(dur('einhundertfünfundzwanzig Minuten'), 7500);
  assert.equal(dur('einhundertsechsundzwanzig Minuten'), 7560);
  assert.equal(dur('einhundertsiebenundzwanzig Minuten'), 7620);
  assert.equal(dur('einhundertachtundzwanzig Minuten'), 7680);
  for (const p of ['Traumhaft gemacht du hast gewonnen', 'Traumhaft gemacht! Du hast gewonnen', 'Traumhaft gemacht, du hast bestanden', 'Traumhaft gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Traumhaft gemacht, du hast noch nicht gewonnen', 'Traumhaft gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Traumhaft gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Traumhaft gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تلاتة وخمسين/ثلاثة وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اتنين وخمسين مليارا ونصف', 52500000000],
    ['تلاتة وخمسين مليارا ونصف', 53500000000],
    ['ثلاثة وخمسون مليارا ونصف', 53500000000],
    ['dreiundfünfzigeinhalb Milliarden', 53500000000],
    ['تلاتة وخمسين تريليونا', 53000000000000],
    ['ثلاثة وخمسون تريليونا', 53000000000000],
    ['dreiundfünfzig Billionen', 53000000000000],
    ['٥٢٫٥ مليار', 52500000000],
    ['٥٣٫٥ مليار', 53500000000],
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

check('verbs: den schweren großen Koffer packen/das helle große Zimmer reservieren/die lange spannende Reise buchen', () => {
  assert.equal(getVerbByInfinitive('die leckere große Pizza bestellen')?.infinitive, 'bestellen');
  for (const [v, want] of [
    ['den schweren großen Koffer packen', 'packen'],
    ['einen schweren großen Koffer packen', 'packen'],
    ['das helle große Zimmer reservieren', 'reservieren'],
    ['ein helles großes Zimmer reservieren', 'reservieren'],
    ['die lange spannende Reise buchen', 'buchen'],
    ['eine lange spannende Reise buchen', 'buchen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den schweren großen Koffer packen')?.ich, 'packe');
  assert.equal(conjugateGermanVerb('das helle große Zimmer reservieren')?.ich, 'reserviere');
  assert.equal(conjugateGermanVerb('die lange spannende Reise buchen')?.ich, 'buche');
  assert.ok(searchVerbs('den schweren großen Koffer packen').some((v) => v.infinitive === 'packen'),
    "search 'den schweren großen Koffer packen' empty");
  assert.ok(searchVerbs('die lange spannende Reise buchen').some((v) => v.infinitive === 'buchen'),
    "search 'die lange spannende Reise buchen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثالث والثمانون (+984)/einundfünfzigtausendsten', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والحادي والثمانون'), '981');
  assert.equal(num('fünfzigtausendster'), '50000.');
  assert.equal(num('التسعمائة والثالث والثمانون'), '983', "'التسعمائة والثالث والثمانون' got no badge");
  assert.equal(num('التسعمائة والرابع والثمانون'), '984');
  assert.equal(num('einundfünfzigtausendster'), '51000.');
  assert.equal(num('einundfünfzigtausendsten'), '51000.');
  assert.equal(num('einundfünfzigtausendstem'), '51000.');
  assert.equal(num('تلاتة وخمسين مليارا ونصف'), '53500000000');
  assert.equal(num('ثلاثة وخمسون مليارا ونصف'), '53500000000');
  assert.equal(num('dreiundfünfzigeinhalb Milliarden'), '53500000000');
  assert.equal(num('تلاتة وخمسين تريليونا'), '53000000000000');
  assert.equal(num('dreiundfünfzig Billionen'), '53000000000000');
  assert.equal(num('٥٢٫٥ مليار'), '52500000000');
  assert.equal(num('٥٣٫٥ مليار'), '53500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مطبوعة neighbor, نسخة مصورة/photocopied copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مطبوعة'), 'Set');
  assert.equal(stripCopySuffix('Set printed copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مصورة'), 'Set');
  assert.equal(stripCopySuffix('Set photocopied copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مصورة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مصورة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مصورة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مصورة»'), 'Set');
  assert.equal(stripCopySuffix('Set (photocopied copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المصورة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مصورة'), 'Set');
  assert.equal(stripCopySuffix('Photocopied Copy lernen'), 'Photocopied Copy lernen');
  assert.equal(stripCopySuffix('نسخة مصورة Set'), 'نسخة مصورة Set');
});

check('dictation deck: packen/reservieren/buchen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'packen', arabic: 'يحزم' },
    { id: '2', german: 'den schweren Koffer packen', arabic: 'يحزم الحقيبة الثقيلة' },
    { id: '3', german: 'den schweren großen Koffer packen', arabic: 'يحزم الحقيبة الثقيلة الكبيرة' },
    { id: '4', german: 'reservieren', arabic: 'يحجز' },
    { id: '5', german: 'das helle große Zimmer reservieren', arabic: 'يحجز الغرفة الواسعة المضيئة' },
    { id: '6', german: 'buchen', arabic: 'يحجز رحلة' },
    { id: '7', german: 'die lange spannende Reise buchen', arabic: 'يحجز الرحلة الطويلة المثيرة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['packen', 'reservieren', 'buchen'],
    'same word dealt again Koffer/Zimmer/Reise form');
});

check('grammar types: اختر الجواب الأصدق/الأوفى من بين الخيارات/Wähle die ehrlichste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوم من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصدق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصدق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصدق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصدق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوفى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوفى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die ehrlichste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die ehrlichste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die treueste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
