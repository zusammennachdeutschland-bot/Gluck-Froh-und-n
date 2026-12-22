// Review23 ROUND105 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R104: deadline adjective stack + الباهر/betäubende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتسعتاشر/مائة وعشرين إجابة صحيحة (119-120) + German/durations
// 117-119/Spektakulär gemacht du hast gewonnen (negations stay
// failed, victory >=60%); counters خمسين/خمسون مليارا ونصف 50.5B/
// تريليونا + German/Arabic-Indic decimal across every duplicated
// parser (caps kept); verbs two-adjective objects den warmen weichen
// Pullover ausziehen/den kleinen süßen Hund streicheln/das große
// helle Zimmer aufräumen verbEngine/worksheet/dictation, ß not
// folded; numerals التسعمائة والسابع والسبعون (+978)/
// achtundvierzigtausendsten/-stem badges (…ster already passed);
// copy نسخة دورية/periodical copy bare+bracketed stripped, leading
// untouched; dictation twins ausziehen/streicheln/aufräumen once;
// grammar اختر الجواب الأبين/الأجلى من بين الخيارات kin/Wähle die
// deutlichste/einleuchtendste Antwort aus den Wahlmöglichkeiten kin
// -> multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round105Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الباهر/betäubende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الباهر للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي باهر لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Betäubende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte betäubende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige betäubende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … betäubende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible betäubende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر للتمارين يوم 31.02.2026 23:59')),
    'impossible الباهر stack date rolled over');
});

check('game: مائة وتسعتاشر/مائة وعشرين إجابة/Spektakulär gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتمنتاشر إجابة صحيحة')?.score, 118);
  assert.equal(score('مائة وتسعتاشر إجابة صحيحة')?.score, 119,
    "'مائة وتسعتاشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة عشر إجابة صحيحة')?.score, 119);
  assert.equal(score('مائة وعشرين إجابة صحيحة')?.score, 120);
  assert.equal(score('مائة وعشرون إجابة صحيحة')?.score, 120);
  assert.equal(score('einhundertachtzehn richtige Antworten')?.score, 118);
  assert.equal(score('einhundertneunzehn richtige Antworten')?.score, 119);
  assert.equal(score('einhundertzwanzig richtige Antworten')?.score, 120);
  assert.equal(score('hundertundneunzehn richtige Antworten')?.score, 119);
  assert.equal(score('hundertundzwanzig richtige Antworten')?.score, 120);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وستاشر دقيقة'), 6960);
  assert.equal(dur('مائة وسبعتاشر دقيقة'), 7020);
  assert.equal(dur('مائة وسبعة عشر دقيقة'), 7020);
  assert.equal(dur('مائة وتمنتاشر دقيقة'), 7080);
  assert.equal(dur('مائة وتسعتاشر دقيقة'), 7140);
  assert.equal(dur('einhundertsechzehn Minuten'), 6960);
  assert.equal(dur('einhundertsiebzehn Minuten'), 7020);
  assert.equal(dur('einhundertachtzehn Minuten'), 7080);
  assert.equal(dur('einhundertneunzehn Minuten'), 7140);
  for (const p of ['Spektakulär gemacht du hast gewonnen', 'Spektakulär gemacht! Du hast gewonnen', 'Spektakulär gemacht, du hast bestanden', 'Spektakulär gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Spektakulär gemacht, du hast noch nicht gewonnen', 'Spektakulär gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Spektakulär gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Spektakulär gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسين/خمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وأربعون مليارا ونصف', 49500000000],
    ['خمسين مليارا ونصف', 50500000000],
    ['خمسون مليارا ونصف', 50500000000],
    ['fünfzigeinhalb Milliarden', 50500000000],
    ['خمسين تريليونا', 50000000000000],
    ['خمسون تريليونا', 50000000000000],
    ['fünfzig Billionen', 50000000000000],
    ['٤٩٫٥ مليار', 49500000000],
    ['٥٠٫٥ مليار', 50500000000],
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

check('verbs: den warmen weichen Pullover ausziehen/den kleinen süßen Hund streicheln/das große helle Zimmer aufräumen', () => {
  assert.equal(getVerbByInfinitive('das bunte lustige Spiel gewinnen')?.infinitive, 'gewinnen');
  for (const [v, want] of [
    ['den warmen weichen Pullover ausziehen', 'ausziehen'],
    ['einen warmen weichen Pullover ausziehen', 'ausziehen'],
    ['den kleinen süßen Hund streicheln', 'streicheln'],
    ['einen kleinen süßen Hund streicheln', 'streicheln'],
    ['das große helle Zimmer aufräumen', 'aufräumen'],
    ['ein großes helles Zimmer aufräumen', 'aufräumen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den warmen weichen Pullover ausziehen')?.ich, 'ziehe aus');
  assert.equal(conjugateGermanVerb('den kleinen süßen Hund streicheln')?.ich, 'streichle');
  assert.equal(conjugateGermanVerb('das große helle Zimmer aufräumen')?.ich, 'räume auf');
  assert.ok(searchVerbs('den warmen weichen Pullover ausziehen').some((v) => v.infinitive === 'ausziehen'),
    "search 'den warmen weichen Pullover ausziehen' empty");
  assert.ok(searchVerbs('das große helle Zimmer aufräumen').some((v) => v.infinitive === 'aufräumen'),
    "search 'das große helle Zimmer aufräumen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسابع والسبعون (+978)/achtundvierzigtausendsten', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسادس والسبعون'), '976');
  assert.equal(num('achtundvierzigtausendster'), '48000.');
  assert.equal(num('التسعمائة والسابع والسبعون'), '977', "'التسعمائة والسابع والسبعون' got no badge");
  assert.equal(num('التسعمائة والثامن والسبعون'), '978');
  assert.equal(num('achtundvierzigtausendsten'), '48000.');
  assert.equal(num('achtundvierzigtausendstem'), '48000.');
  assert.equal(num('خمسين مليارا ونصف'), '50500000000');
  assert.equal(num('خمسون مليارا ونصف'), '50500000000');
  assert.equal(num('fünfzigeinhalb Milliarden'), '50500000000');
  assert.equal(num('خمسين تريليونا'), '50000000000000');
  assert.equal(num('fünfzig Billionen'), '50000000000000');
  assert.equal(num('٤٩٫٥ مليار'), '49500000000');
  assert.equal(num('٥٠٫٥ مليار'), '50500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مجلة neighbor, نسخة دورية/periodical copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مجلة'), 'Set');
  assert.equal(stripCopySuffix('Set magazine copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة دورية'), 'Set');
  assert.equal(stripCopySuffix('Set periodical copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة دورية)'), 'Set');
  assert.equal(stripCopySuffix('Set [دورية]'), 'Set');
  assert.equal(stripCopySuffix('Set {دورية}'), 'Set');
  assert.equal(stripCopySuffix('Set «دورية»'), 'Set');
  assert.equal(stripCopySuffix('Set (periodical copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الدورية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة دورية'), 'Set');
  assert.equal(stripCopySuffix('Periodical Copy lernen'), 'Periodical Copy lernen');
  assert.equal(stripCopySuffix('نسخة دورية Set'), 'نسخة دورية Set');
});

check('dictation deck: ausziehen/streicheln/aufräumen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'ausziehen', arabic: 'يخلع' },
    { id: '2', german: 'den weichen Pullover ausziehen', arabic: 'يخلع الكنزة الناعمة' },
    { id: '3', german: 'den warmen weichen Pullover ausziehen', arabic: 'يخلع الكنزة الدافئة الناعمة' },
    { id: '4', german: 'streicheln', arabic: 'يربت' },
    { id: '5', german: 'den kleinen süßen Hund streicheln', arabic: 'يربت على الكلب الصغير اللطيف' },
    { id: '6', german: 'aufräumen', arabic: 'يرتب' },
    { id: '7', german: 'das große helle Zimmer aufräumen', arabic: 'يرتب الغرفة الكبيرة المضيئة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['ausziehen', 'streicheln', 'aufräumen'],
    'same word dealt again Pullover/Hund/Zimmer form');
});

check('grammar types: اختر الجواب الأبين/الأجلى من بين الخيارات/Wähle die deutlichste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبين من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبين من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبين من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأجلى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأجلى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die deutlichste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die deutlichste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die einleuchtendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
