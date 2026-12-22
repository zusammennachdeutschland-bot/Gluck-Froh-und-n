// Review23 ROUND103 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R102: deadline adjective stack + الآسر/fesselnde
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وخمستاشر/مائة وستاشر إجابة صحيحة (115-116) + German/durations/
// Großartig gemacht du hast gewonnen (negations stay failed,
// victory >=60%); counters تمانية وأربعين/ثمانية وأربعون مليارا ونصف
// 48.5B/تريليونا + German/Arabic-Indic decimal across every
// duplicated parser (caps kept); verbs two-adjective objects den
// langen interessanten Brief schreiben/die schöne neue Wohnung
// finden/das alte große Haus verkaufen verbEngine/worksheet/
// dictation, ß not folded; numerals التسعمائة والثالث والسبعون
// (+974)/sechsundvierzigtausendster badges; copy نسخة صحفية/
// newspaper copy bare+bracketed stripped, leading untouched;
// dictation twins schreiben/finden/verkaufen once; grammar اختر
// الجواب الأضعف من بين الخيارات kin/Wähle die schwächste Antwort aus
// den Wahlmöglichkeiten kin -> multiple_choice, matching/true-false
// stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round103Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الآسر/fesselnde permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الآسر للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي آسر لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Fesselnde allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte fesselnde Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige fesselnde Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … fesselnde Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible fesselnde date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر للتمارين يوم 31.02.2026 23:59')),
    'impossible الآسر stack date rolled over');
});

check('game: مائة وخمستاشر/مائة وستاشر إجابة/Großartig gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعتاشر إجابة صحيحة')?.score, 114);
  assert.equal(score('مائة وخمستاشر إجابة صحيحة')?.score, 115,
    "'مائة وخمستاشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة عشر إجابة صحيحة')?.score, 115);
  assert.equal(score('مائة وستاشر إجابة صحيحة')?.score, 116);
  assert.equal(score('مائة وستة عشر إجابة صحيحة')?.score, 116);
  assert.equal(score('einhundertvierzehn richtige Antworten')?.score, 114);
  assert.equal(score('einhundertfünfzehn richtige Antworten')?.score, 115);
  assert.equal(score('einhundertsechzehn richtige Antworten')?.score, 116);
  assert.equal(score('hundertundfünfzehn richtige Antworten')?.score, 115);
  assert.equal(score('hundertundsechzehn richtige Antworten')?.score, 116);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتسعة دقيقة'), 6540);
  assert.equal(dur('مائة وعشرة دقيقة'), 6600);
  assert.equal(dur('مائة وعشر دقيقة'), 6600);
  assert.equal(dur('مائة وحداشر دقيقة'), 6660);
  assert.equal(dur('مائة واتناشر دقيقة'), 6720);
  assert.equal(dur('مائة وتلتاشر دقيقة'), 6780);
  assert.equal(dur('einhundertneun Minuten'), 6540);
  assert.equal(dur('einhundertzehn Minuten'), 6600);
  assert.equal(dur('einhundertelf Minuten'), 6660);
  assert.equal(dur('einhundertzwölf Minuten'), 6720);
  assert.equal(dur('einhundertdreizehn Minuten'), 6780);
  for (const p of ['Großartig gemacht du hast gewonnen', 'Großartig gemacht! Du hast gewonnen', 'Großartig gemacht, du hast bestanden', 'Großartig gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Großartig gemacht, du hast noch nicht gewonnen', 'Großartig gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Großartig gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Großartig gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تمانية وأربعين/ثمانية وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وأربعين مليارا ونصف', 47500000000],
    ['تمانية وأربعين مليارا ونصف', 48500000000],
    ['ثمانية وأربعين مليارا ونصف', 48500000000],
    ['ثمانية وأربعون مليارا ونصف', 48500000000],
    ['ثمانيه وأربعون مليارا ونصف', 48500000000],
    ['achtundvierzigeinhalb Milliarden', 48500000000],
    ['تمانية وأربعين تريليونا', 48000000000000],
    ['ثمانية وأربعون تريليونا', 48000000000000],
    ['achtundvierzig Billionen', 48000000000000],
    ['٤٧٫٥ مليار', 47500000000],
    ['٤٨٫٥ مليار', 48500000000],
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

check('verbs: den langen interessanten Brief schreiben/die schöne neue Wohnung finden/das alte große Haus verkaufen', () => {
  assert.equal(getVerbByInfinitive('den neuen blauen Stift nehmen')?.infinitive, 'nehmen');
  for (const [v, want] of [
    ['den langen interessanten Brief schreiben', 'schreiben'],
    ['einen langen interessanten Brief schreiben', 'schreiben'],
    ['die schöne neue Wohnung finden', 'finden'],
    ['eine schöne neue Wohnung finden', 'finden'],
    ['das alte große Haus verkaufen', 'verkaufen'],
    ['ein altes großes Haus verkaufen', 'verkaufen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den langen interessanten Brief schreiben')?.ich, 'schreibe');
  assert.equal(conjugateGermanVerb('die schöne neue Wohnung finden')?.ich, 'finde');
  assert.equal(conjugateGermanVerb('das alte große Haus verkaufen')?.ich, 'verkaufe');
  assert.ok(searchVerbs('den langen interessanten Brief schreiben').some((v) => v.infinitive === 'schreiben'),
    "search 'den langen interessanten Brief schreiben' empty");
  assert.ok(searchVerbs('das alte große Haus verkaufen').some((v) => v.infinitive === 'verkaufen'),
    "search 'das alte große Haus verkaufen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثالث والسبعون (+974)/sechsundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثاني والسبعون'), '972');
  assert.equal(num('fünfundvierzigtausendster'), '45000.');
  assert.equal(num('التسعمائة والثالث والسبعون'), '973', "'التسعمائة والثالث والسبعون' got no badge");
  assert.equal(num('التسعمائة والرابع والسبعون'), '974');
  assert.equal(num('sechsundvierzigtausendster'), '46000.');
  assert.equal(num('تمانية وأربعين مليارا ونصف'), '48500000000');
  assert.equal(num('ثمانية وأربعون مليارا ونصف'), '48500000000');
  assert.equal(num('achtundvierzigeinhalb Milliarden'), '48500000000');
  assert.equal(num('تمانية وأربعين تريليونا'), '48000000000000');
  assert.equal(num('achtundvierzig Billionen'), '48000000000000');
  assert.equal(num('٤٧٫٥ مليار'), '47500000000');
  assert.equal(num('٤٨٫٥ مليار'), '48500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة إذاعية neighbor, نسخة صحفية/newspaper copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة إذاعية'), 'Set');
  assert.equal(stripCopySuffix('Set radio copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة صحفية'), 'Set');
  assert.equal(stripCopySuffix('Set newspaper copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة صحفية)'), 'Set');
  assert.equal(stripCopySuffix('Set [صحفية]'), 'Set');
  assert.equal(stripCopySuffix('Set {صحفية}'), 'Set');
  assert.equal(stripCopySuffix('Set «صحفية»'), 'Set');
  assert.equal(stripCopySuffix('Set (newspaper copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الصحفية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة صحفية'), 'Set');
  assert.equal(stripCopySuffix('Newspaper Copy lernen'), 'Newspaper Copy lernen');
  assert.equal(stripCopySuffix('نسخة صحفية Set'), 'نسخة صحفية Set');
});

check('dictation deck: schreiben/finden/verkaufen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schreiben', arabic: 'يكتب' },
    { id: '2', german: 'den interessanten Brief schreiben', arabic: 'يكتب الخطاب المثير' },
    { id: '3', german: 'den langen interessanten Brief schreiben', arabic: 'يكتب الخطاب الطويل المثير' },
    { id: '4', german: 'finden', arabic: 'يجد' },
    { id: '5', german: 'die schöne neue Wohnung finden', arabic: 'يجد الشقة الجميلة الجديدة' },
    { id: '6', german: 'verkaufen', arabic: 'يبيع' },
    { id: '7', german: 'das alte große Haus verkaufen', arabic: 'يبيع البيت القديم الكبير' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schreiben', 'finden', 'verkaufen'],
    'same word dealt again Brief/Wohnung/Haus form');
});

check('grammar types: اختر الجواب الأضعف من بين الخيارات/Wähle die schwächste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضعف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwaechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kraftloseste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
