// Review23 ROUND144 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R143 (dedup vs R142+R143): deadline adjective stack +
// المقرر/festgeschriebene permutations (+Übung/Hausaufgaben, impossible
// NaN; المحدد/festgesetzte neighbours already work); results
// مائة وسبعة وتسعين/مائة وثمانية وتسعين إجابة صحيحة (197-198) +
// German/durations 234-236/Festgeschrieben gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 89.5B/89T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects den neuen schwierigen
// Weg laufen/die neuen schwierigen Wege springen/den neuen
// schwierigen Weg schwimmen verbEngine/worksheet/dictation twins
// (bare laufen/springen/schwimmen probed first, none separable: ich
// laufe/springe/schwimme — checked first); numerals
// الألف والتسعة والأربعون (1049) definite kin (1048 definite +
// 1049 indefinite/التاسع + neunundachtzigtausendstes neighbours
// probed already working); copy نسخة نجمية/stellar copy
// bare+bracketed+definite new (نسخة مجرية/galactic copy already
// work), leading untouched; grammar الأضعف الخيارات + schwächste
// Wahlmöglichkeiten probed already working, swapped fresh German
// kin Wähle die schwächste Antwort aus den Optionen ->
// multiple_choice (الأقوى/stärkste neighbours already work),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round144Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte';

check('deadline: موعد التسليم النهائي adjective stack + المقرر/festgeschriebene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المحدد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgesetzte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المقرر للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المقرر للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المقرر للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المقرر للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مقرر لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مقرر لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مقرر لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مقرر لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgeschriebene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgeschriebene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgeschriebene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgeschriebene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgeschriebene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgeschriebene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgeschriebene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgeschriebene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المقرر للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgeschriebene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgeschriebene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المقرر للتمارين يوم 31.02.2026 23:59`)),
    'impossible المقرر stack date rolled over');
});

check('game: مائة وسبعة وتسعين/مائة وثمانية وتسعين إجابة/Festgeschrieben gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وخمسة وتسعين إجابة صحيحة')?.score, 195);
  assert.equal(score('مائة وستة وتسعين إجابة صحيحة')?.score, 196);
  assert.equal(score('مائة وسبعة وتسعين إجابة صحيحة')?.score, 197,
    "'مائة وسبعة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وتسعون إجابة صحيحة')?.score, 197);
  assert.equal(score('مائة وسبع وتسعين إجابة صحيحة')?.score, 197);
  assert.equal(score('مائة وسبع وتسعون إجابة صحيحة')?.score, 197);
  assert.equal(score('مائة وثمانية وتسعين إجابة صحيحة')?.score, 198);
  assert.equal(score('مائة وثمانية وتسعون إجابة صحيحة')?.score, 198);
  assert.equal(score('مائة وثمان وتسعين إجابة صحيحة')?.score, 198);
  assert.equal(score('مائة وثمان وتسعون إجابة صحيحة')?.score, 198);
  assert.equal(score('einhundertfünfundneunzig richtige Antworten')?.score, 195);
  assert.equal(score('einhundertsechsundneunzig richtige Antworten')?.score, 196);
  assert.equal(score('einhundertsiebenundneunzig richtige Antworten')?.score, 197);
  assert.equal(score('einhundertachtundneunzig richtige Antworten')?.score, 198);
  assert.equal(score('hundertundsiebenundneunzig richtige Antworten')?.score, 197);
  assert.equal(score('hundertundachtundneunzig richtige Antworten')?.score, 198);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثلاث وثلاثون دقيقة'), 13980);
  assert.equal(dur('مائتان وأربع وثلاثون دقيقة'), 14040);
  assert.equal(dur('مائتان وأربعة وثلاثون دقيقة'), 14040);
  assert.equal(dur('مائتان وأربع وثلاثين دقيقة'), 14040);
  assert.equal(dur('مائتان وأربعة وثلاثين دقيقة'), 14040);
  assert.equal(dur('مائتين وأربع وثلاثون دقيقة'), 14040);
  assert.equal(dur('مائتين وأربعة وثلاثين دقيقة'), 14040);
  assert.equal(dur('مائتان وخمس وثلاثون دقيقة'), 14100);
  assert.equal(dur('مائتان وخمسة وثلاثون دقيقة'), 14100);
  assert.equal(dur('مائتان وخمس وثلاثين دقيقة'), 14100);
  assert.equal(dur('مائتان وخمسة وثلاثين دقيقة'), 14100);
  assert.equal(dur('مائتين وخمس وثلاثون دقيقة'), 14100);
  assert.equal(dur('مائتين وخمسة وثلاثين دقيقة'), 14100);
  assert.equal(dur('مائتان وست وثلاثون دقيقة'), 14160);
  assert.equal(dur('مائتان وستة وثلاثون دقيقة'), 14160);
  assert.equal(dur('مائتان وست وثلاثين دقيقة'), 14160);
  assert.equal(dur('مائتان وستة وثلاثين دقيقة'), 14160);
  assert.equal(dur('مائتين وست وثلاثون دقيقة'), 14160);
  assert.equal(dur('مائتين وستة وثلاثين دقيقة'), 14160);
  assert.equal(dur('zweihundertdreiunddreißig Minuten'), 13980);
  assert.equal(dur('zweihundertvierunddreißig Minuten'), 14040);
  assert.equal(dur('zweihundertundvierunddreißig Minuten'), 14040);
  assert.equal(dur('zweihundertfünfunddreißig Minuten'), 14100);
  assert.equal(dur('zweihundertundfünfunddreißig Minuten'), 14100);
  assert.equal(dur('zweihundertsechsunddreißig Minuten'), 14160);
  assert.equal(dur('zweihundertundsechsunddreißig Minuten'), 14160);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festgesetzt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festgeschrieben gemacht du hast gewonnen', 'Festgeschrieben gemacht! Du hast gewonnen', 'Festgeschrieben gemacht, du hast bestanden', 'Festgeschrieben gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgeschrieben gemacht, du hast noch nicht gewonnen', 'Festgeschrieben gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgeschrieben gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgeschrieben gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وثمانين/تسعة وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثمانية وثمانين مليارا ونصف', 88500000000],
    ['تسعة وثمانين مليارا ونصف', 89500000000],
    ['تسعة وثمانون مليارا ونصف', 89500000000],
    ['تسع وثمانين مليارا ونصف', 89500000000],
    ['neunundachtzigeinhalb Milliarden', 89500000000],
    ['تسعة وثمانين تريليونا', 89000000000000],
    ['تسعة وثمانون تريليونا', 89000000000000],
    ['neunundachtzig Billionen', 89000000000000],
    ['٨٨٫٥ مليار', 88500000000],
    ['٨٩٫٥ مليار', 89500000000],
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

check('verbs: den neuen schwierigen Weg laufen/die neuen schwierigen Wege springen/den neuen schwierigen Weg schwimmen (bare probed)', () => {
  assert.equal(getVerbByInfinitive('laufen')?.infinitive, 'laufen');
  assert.equal(getVerbByInfinitive('springen')?.infinitive, 'springen');
  assert.equal(getVerbByInfinitive('schwimmen')?.infinitive, 'schwimmen');
  for (const [v, want] of [
    ['den neuen schwierigen Weg laufen', 'laufen'],
    ['einen neuen schwierigen Weg laufen', 'laufen'],
    ['die neuen schwierigen Wege laufen', 'laufen'],
    ['den neuen schwierigen Weg springen', 'springen'],
    ['einen neuen schwierigen Weg springen', 'springen'],
    ['die neuen schwierigen Wege springen', 'springen'],
    ['den neuen schwierigen Weg schwimmen', 'schwimmen'],
    ['einen neuen schwierigen Weg schwimmen', 'schwimmen'],
    ['die neuen schwierigen Wege schwimmen', 'schwimmen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // laufen/springen/schwimmen are not separable — ich laufe/springe/schwimme.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg laufen')?.ich, 'laufe');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege springen')?.ich, 'springe');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg schwimmen')?.ich, 'schwimme');
  assert.ok(searchVerbs('den neuen schwierigen Weg laufen').some((v) => v.infinitive === 'laufen'),
    "search 'den neuen schwierigen Weg laufen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege springen').some((v) => v.infinitive === 'springen'),
    "search 'die neuen schwierigen Wege springen' empty");
});

check('worksheet numeral: الألف والتسعة والأربعون (1049) definite kin/الألف والثمانية والأربعون (1048) neighbour/neunundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والسبعة والأربعون'), '1047');
  assert.equal(num('الألف والثمانية والأربعون'), '1048');
  assert.equal(num('الألف وتسعة وأربعون'), '1049');
  assert.equal(num('الألف وتسعة وأربعين'), '1049');
  assert.equal(num('الألف والتاسع والأربعون'), '1049');
  assert.equal(num('achtundachtzigtausendstes'), '88000.');
  assert.equal(num('الألف والتسعة والأربعون'), '1049', "'الألف والتسعة والأربعون' got no badge");
  assert.equal(num('الألف والتسعة والأربعين'), '1049');
  assert.equal(num('الألف والتسع والأربعون'), '1049');
  assert.equal(num('الألف والتسع والأربعين'), '1049');
  assert.equal(num('neunundachtzigtausendster'), '89000.');
  assert.equal(num('neunundachtzigtausendsten'), '89000.');
  assert.equal(num('neunundachtzigtausendstem'), '89000.');
  assert.equal(num('neunundachtzigtausendstes'), '89000.');
  assert.equal(num('تسعة وثمانين مليارا ونصف'), '89500000000');
  assert.equal(num('تسعة وثمانون مليارا ونصف'), '89500000000');
  assert.equal(num('neunundachtzigeinhalb Milliarden'), '89500000000');
  assert.equal(num('تسعة وثمانين تريليونا'), '89000000000000');
  assert.equal(num('neunundachtzig Billionen'), '89000000000000');
  assert.equal(num('٨٩٫٥ مليار'), '89500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة كونية/cosmic copy + نسخة مجرية/galactic copy neighbours, نسخة نجمية/stellar copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة عالمية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مجرية'), 'Set');
  assert.equal(stripCopySuffix('Set global copy'), 'Set');
  assert.equal(stripCopySuffix('Set cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Set galactic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة نجمية'), 'Set');
  assert.equal(stripCopySuffix('Set stellar copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة نجمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [نجمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {نجمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «نجمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (stellar copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة النجمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة نجمية'), 'Set');
  assert.equal(stripCopySuffix('Set - stellar copy'), 'Set');
  assert.equal(stripCopySuffix('Stellar Copy lernen'), 'Stellar Copy lernen');
  assert.equal(stripCopySuffix('نسخة نجمية Set'), 'نسخة نجمية Set');
});

check('dictation deck: laufen/springen/schwimmen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'laufen', arabic: 'يجري' },
    { id: '2', german: 'den schwierigen Weg laufen', arabic: 'يجري الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg laufen', arabic: 'يجري الطريق الجديد الصعب' },
    { id: '4', german: 'springen', arabic: 'يقفز' },
    { id: '5', german: 'die neuen schwierigen Wege springen', arabic: 'يقفز الطرق الجديدة الصعبة' },
    { id: '6', german: 'schwimmen', arabic: 'يسبح' },
    { id: '7', german: 'den neuen schwierigen Weg schwimmen', arabic: 'يسبح الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['laufen', 'springen', 'schwimmen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: Wähle die schwächste Antwort aus den Optionen (الأضعف/الخيارات + schwächste/Wahlmöglichkeiten probed already working, swapped fresh kin)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأكبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضعف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwächste Antwort aus den Optionen'), 'multiple_choice',
    'folded schwächste+Optionen alias broke');
  // Fully-folded Wahlmoeglichkeiten aliases pre-exist (R102/R103), so
  // mixed transliteration resolves there — unlike größte/kleinste.
  assert.equal(canonicalGrammarExerciseType('Waehle die schwächste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die stärkste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
