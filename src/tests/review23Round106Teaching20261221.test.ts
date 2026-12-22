// Review23 ROUND106 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R105: deadline adjective stack + الأخاذ/hinreißende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وواحد وعشرين/مائة واتنين وعشرين إجابة صحيحة (121-122) +
// German/durations 120-122/Grandios gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters واحد وخمسين
// مليارا ونصف 51.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// das kleine braune Pferd füttern/den langen spannenden Film
// anschauen/die neue schwere Aufgabe erledigen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والتاسع والسبعون (+980)/neunundvierzigtausendsten/-stem
// badges (…ster already passed); copy نسخة نشرة/bulletin copy
// bare+bracketed stripped, leading untouched; dictation twins
// füttern/anschauen/erledigen once; grammar اختر الجواب
// الأرسخ/الأثبت من بين الخيارات kin/Wähle die festeste/
// standhafteste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round106Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الأخاذ/hinreißende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الأخاذ للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي أخاذ لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Hinreißende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte hinreißende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige hinreißende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … hinreißende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible hinreißende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ للتمارين يوم 31.02.2026 23:59')),
    'impossible الأخاذ stack date rolled over');
});

check('game: مائة وواحد وعشرين/مائة واتنين وعشرين إجابة/Grandios gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وعشرين إجابة صحيحة')?.score, 120);
  assert.equal(score('مائة وواحد وعشرين إجابة صحيحة')?.score, 121,
    "'مائة وواحد وعشرين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وعشرون إجابة صحيحة')?.score, 121);
  assert.equal(score('مائة واتنين وعشرين إجابة صحيحة')?.score, 122);
  assert.equal(score('مائة واثنان وعشرون إجابة صحيحة')?.score, 122);
  assert.equal(score('einhundertzwanzig richtige Antworten')?.score, 120);
  assert.equal(score('einhunderteinundzwanzig richtige Antworten')?.score, 121);
  assert.equal(score('einhundertzweiundzwanzig richtige Antworten')?.score, 122);
  assert.equal(score('hundertundeinundzwanzig richtige Antworten')?.score, 121);
  assert.equal(score('hundertundzweiundzwanzig richtige Antworten')?.score, 122);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتسعتاشر دقيقة'), 7140);
  assert.equal(dur('مائة وعشرين دقيقة'), 7200);
  assert.equal(dur('مائة وعشرون دقيقة'), 7200);
  assert.equal(dur('مائة وواحد وعشرين دقيقة'), 7260);
  assert.equal(dur('مائة واتنين وعشرين دقيقة'), 7320);
  assert.equal(dur('einhundertneunzehn Minuten'), 7140);
  assert.equal(dur('einhundertzwanzig Minuten'), 7200);
  assert.equal(dur('einhunderteinundzwanzig Minuten'), 7260);
  assert.equal(dur('einhundertzweiundzwanzig Minuten'), 7320);
  for (const p of ['Grandios gemacht du hast gewonnen', 'Grandios gemacht! Du hast gewonnen', 'Grandios gemacht, du hast bestanden', 'Grandios gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Grandios gemacht, du hast noch nicht gewonnen', 'Grandios gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Grandios gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Grandios gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وخمسين/واحد وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسين مليارا ونصف', 50500000000],
    ['واحد وخمسين مليارا ونصف', 51500000000],
    ['واحد وخمسون مليارا ونصف', 51500000000],
    ['einundfünfzigeinhalb Milliarden', 51500000000],
    ['واحد وخمسين تريليونا', 51000000000000],
    ['واحد وخمسون تريليونا', 51000000000000],
    ['einundfünfzig Billionen', 51000000000000],
    ['٥٠٫٥ مليار', 50500000000],
    ['٥١٫٥ مليار', 51500000000],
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

check('verbs: das kleine braune Pferd füttern/den langen spannenden Film anschauen/die neue schwere Aufgabe erledigen', () => {
  assert.equal(getVerbByInfinitive('das große helle Zimmer aufräumen')?.infinitive, 'aufräumen');
  for (const [v, want] of [
    ['das kleine braune Pferd füttern', 'füttern'],
    ['ein kleines braunes Pferd füttern', 'füttern'],
    ['den langen spannenden Film anschauen', 'anschauen'],
    ['einen langen spannenden Film anschauen', 'anschauen'],
    ['die neue schwere Aufgabe erledigen', 'erledigen'],
    ['eine neue schwere Aufgabe erledigen', 'erledigen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das kleine braune Pferd füttern')?.ich, 'füttere');
  assert.equal(conjugateGermanVerb('den langen spannenden Film anschauen')?.ich, 'schaue an');
  assert.equal(conjugateGermanVerb('die neue schwere Aufgabe erledigen')?.ich, 'erledige');
  assert.ok(searchVerbs('das kleine braune Pferd füttern').some((v) => v.infinitive === 'füttern'),
    "search 'das kleine braune Pferd füttern' empty");
  assert.ok(searchVerbs('die neue schwere Aufgabe erledigen').some((v) => v.infinitive === 'erledigen'),
    "search 'die neue schwere Aufgabe erledigen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والتاسع والسبعون (+980)/neunundvierzigtausendsten', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسابع والسبعون'), '977');
  assert.equal(num('neunundvierzigtausendster'), '49000.');
  assert.equal(num('التسعمائة والتاسع والسبعون'), '979', "'التسعمائة والتاسع والسبعون' got no badge");
  assert.equal(num('التسعمائة والثمانون'), '980');
  assert.equal(num('neunundvierzigtausendsten'), '49000.');
  assert.equal(num('neunundvierzigtausendstem'), '49000.');
  assert.equal(num('واحد وخمسين مليارا ونصف'), '51500000000');
  assert.equal(num('واحد وخمسون مليارا ونصف'), '51500000000');
  assert.equal(num('einundfünfzigeinhalb Milliarden'), '51500000000');
  assert.equal(num('واحد وخمسين تريليونا'), '51000000000000');
  assert.equal(num('einundfünfzig Billionen'), '51000000000000');
  assert.equal(num('٥٠٫٥ مليار'), '50500000000');
  assert.equal(num('٥١٫٥ مليار'), '51500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة دورية neighbor, نسخة نشرة/bulletin copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة دورية'), 'Set');
  assert.equal(stripCopySuffix('Set periodical copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة نشرة'), 'Set');
  assert.equal(stripCopySuffix('Set bulletin copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة نشرة)'), 'Set');
  assert.equal(stripCopySuffix('Set [نشرة]'), 'Set');
  assert.equal(stripCopySuffix('Set {نشرة}'), 'Set');
  assert.equal(stripCopySuffix('Set «نشرة»'), 'Set');
  assert.equal(stripCopySuffix('Set (bulletin copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة النشرة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة نشرة'), 'Set');
  assert.equal(stripCopySuffix('Bulletin Copy lernen'), 'Bulletin Copy lernen');
  assert.equal(stripCopySuffix('نسخة نشرة Set'), 'نسخة نشرة Set');
});

check('dictation deck: füttern/anschauen/erledigen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'füttern', arabic: 'يطعم' },
    { id: '2', german: 'das kleine Pferd füttern', arabic: 'يطعم الحصان الصغير' },
    { id: '3', german: 'das kleine braune Pferd füttern', arabic: 'يطعم الحصان الصغير البني' },
    { id: '4', german: 'anschauen', arabic: 'يشاهد' },
    { id: '5', german: 'den langen spannenden Film anschauen', arabic: 'يشاهد الفيلم الطويل المشوق' },
    { id: '6', german: 'erledigen', arabic: 'ينجز' },
    { id: '7', german: 'die neue schwere Aufgabe erledigen', arabic: 'ينجز المهمة الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['füttern', 'anschauen', 'erledigen'],
    'same word dealt again Pferd/Film/Aufgabe form');
});

check('grammar types: اختر الجواب الأرسخ/الأثبت من بين الخيارات/Wähle die festeste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرسخ من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرسخ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرسخ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرسخ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرسخ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأثبت من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأثبت من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die festeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die festeste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die standhafteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
