// Review23 ROUND141 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R140 (dedup vs R139+R140): deadline adjective stack +
// المقيد/festgehaltene permutations (+Übung/Hausaufgaben, impossible
// NaN; المشدود/festgebundene neighbours already work); results
// مائة وواحد وتسعين/مائة واثنين وتسعين إجابة صحيحة (191-192) +
// German/durations 225-227/Festgehalten gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 86.5B/86T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects die neuen schwierigen
// Gedanken denken/die neuen schwierigen Sätze glauben/die neuen
// schwierigen Ergebnisse hoffen verbEngine/worksheet/dictation twins
// (bare denken/glauben/hoffen probed first, none separable: ich
// denke/glaube/hoffe — checked first); numerals
// الألف والستة والأربعون (1046) definite kin (1045 definite +
// 1046 indefinite/السادس + fünfundachtzigtausendstes neighbours
// probed); copy نسخة عالمية/global copy bare+bracketed+definite new
// (نسخة دولية/international copy already work), leading untouched;
// grammar الأقصر/kürzeste الخيارات/Wahlmöglichkeiten probed already
// working, swapped fresh kin اختر الجواب الأصغر من بين الخيارات/
// Wähle die kleinste Antwort aus den Wahlmöglichkeiten ->
// multiple_choice (الأقصر/kürzeste neighbours already work, probed),
// matching/true-false stay partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round141Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene';

check('deadline: موعد التسليم النهائي adjective stack + المقيد/festgehaltene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المشدود للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgebundene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المقيد للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المقيد للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المقيد للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المقيد للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مقيد لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مقيد لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مقيد لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مقيد لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgehaltene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgehaltene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgehaltene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgehaltene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgehaltene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgehaltene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgehaltene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgehaltene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المقيد للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgehaltene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgehaltene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المقيد للتمارين يوم 31.02.2026 23:59`)),
    'impossible المقيد stack date rolled over');
});

check('game: مائة وواحد وتسعين/مائة واثنين وتسعين إجابة/Festgehalten gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتسعة وثمانين إجابة صحيحة')?.score, 189);
  assert.equal(score('مائة وتسعين إجابة صحيحة')?.score, 190);
  assert.equal(score('مائة وواحد وتسعين إجابة صحيحة')?.score, 191,
    "'مائة وواحد وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وتسعون إجابة صحيحة')?.score, 191);
  assert.equal(score('مائة وواحدة وتسعين إجابة صحيحة')?.score, 191);
  assert.equal(score('مائة وواحدة وتسعون إجابة صحيحة')?.score, 191);
  assert.equal(score('مائة واثنين وتسعين إجابة صحيحة')?.score, 192);
  assert.equal(score('مائة واثنان وتسعون إجابة صحيحة')?.score, 192);
  assert.equal(score('مائة واثنتين وتسعين إجابة صحيحة')?.score, 192);
  assert.equal(score('مائة واثنتان وتسعون إجابة صحيحة')?.score, 192);
  assert.equal(score('einhundertneunundachtzig richtige Antworten')?.score, 189);
  assert.equal(score('einhundertneunzig richtige Antworten')?.score, 190);
  assert.equal(score('einhunderteinundneunzig richtige Antworten')?.score, 191);
  assert.equal(score('einhundertzweiundneunzig richtige Antworten')?.score, 192);
  assert.equal(score('hundertundeinundneunzig richtige Antworten')?.score, 191);
  assert.equal(score('hundertundzweiundneunzig richtige Antworten')?.score, 192);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وأربع وعشرون دقيقة'), 13440);
  assert.equal(dur('مائتان وخمس وعشرون دقيقة'), 13500);
  assert.equal(dur('مائتان وخمسة وعشرون دقيقة'), 13500);
  assert.equal(dur('مائتان وخمس وعشرين دقيقة'), 13500);
  assert.equal(dur('مائتان وخمسة وعشرين دقيقة'), 13500);
  assert.equal(dur('مائتين وخمس وعشرون دقيقة'), 13500);
  assert.equal(dur('مائتين وخمسة وعشرين دقيقة'), 13500);
  assert.equal(dur('مائتان وست وعشرون دقيقة'), 13560);
  assert.equal(dur('مائتان وستة وعشرون دقيقة'), 13560);
  assert.equal(dur('مائتان وست وعشرين دقيقة'), 13560);
  assert.equal(dur('مائتان وستة وعشرين دقيقة'), 13560);
  assert.equal(dur('مائتان وسبع وعشرون دقيقة'), 13620);
  assert.equal(dur('مائتان وسبعة وعشرون دقيقة'), 13620);
  assert.equal(dur('مائتان وسبع وعشرين دقيقة'), 13620);
  assert.equal(dur('مائتان وسبعة وعشرين دقيقة'), 13620);
  assert.equal(dur('مائتين وسبع وعشرون دقيقة'), 13620);
  assert.equal(dur('مائتين وسبعة وعشرين دقيقة'), 13620);
  assert.equal(dur('zweihundertvierundzwanzig Minuten'), 13440);
  assert.equal(dur('zweihundertfünfundzwanzig Minuten'), 13500);
  assert.equal(dur('zweihundertundfünfundzwanzig Minuten'), 13500);
  assert.equal(dur('zweihundertsechsundzwanzig Minuten'), 13560);
  assert.equal(dur('zweihundertundsechsundzwanzig Minuten'), 13560);
  assert.equal(dur('zweihundertsiebenundzwanzig Minuten'), 13620);
  assert.equal(dur('zweihundertundsiebenundzwanzig Minuten'), 13620);
  for (const p of ['Festgehalten gemacht du hast gewonnen', 'Festgehalten gemacht! Du hast gewonnen', 'Festgehalten gemacht, du hast bestanden', 'Festgehalten gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgehalten gemacht, du hast noch nicht gewonnen', 'Festgehalten gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgehalten gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgehalten gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وثمانين/ستة وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وثمانين مليارا ونصف', 85500000000],
    ['ستة وثمانين مليارا ونصف', 86500000000],
    ['ستة وثمانون مليارا ونصف', 86500000000],
    ['ست وثمانين مليارا ونصف', 86500000000],
    ['sechsundachtzigeinhalb Milliarden', 86500000000],
    ['ستة وثمانين تريليونا', 86000000000000],
    ['ستة وثمانون تريليونا', 86000000000000],
    ['sechsundachtzig Billionen', 86000000000000],
    ['٨٥٫٥ مليار', 85500000000],
    ['٨٦٫٥ مليار', 86500000000],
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

check('verbs: die neuen schwierigen Gedanken denken/die neuen schwierigen Sätze glauben/die neuen schwierigen Ergebnisse hoffen (bare probed)', () => {
  assert.equal(getVerbByInfinitive('denken')?.infinitive, 'denken');
  assert.equal(getVerbByInfinitive('glauben')?.infinitive, 'glauben');
  assert.equal(getVerbByInfinitive('hoffen')?.infinitive, 'hoffen');
  for (const [v, want] of [
    ['die neuen schwierigen Gedanken denken', 'denken'],
    ['den neuen schwierigen Gedanken denken', 'denken'],
    ['einen neuen schwierigen Gedanken denken', 'denken'],
    ['die neuen schwierigen Sätze glauben', 'glauben'],
    ['den neuen schwierigen Satz glauben', 'glauben'],
    ['einen neuen schwierigen Satz glauben', 'glauben'],
    ['die neuen schwierigen Ergebnisse hoffen', 'hoffen'],
    ['das neue schwierige Ergebnis hoffen', 'hoffen'],
    ['ein neues schwieriges Ergebnis hoffen', 'hoffen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // denken/glauben/hoffen are not separable — ich denke/glaube/hoffe.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Gedanken denken')?.ich, 'denke');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Sätze glauben')?.ich, 'glaube');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Ergebnisse hoffen')?.ich, 'hoffe');
  assert.ok(searchVerbs('die neuen schwierigen Gedanken denken').some((v) => v.infinitive === 'denken'),
    "search 'die neuen schwierigen Gedanken denken' empty");
  assert.ok(searchVerbs('die neuen schwierigen Ergebnisse hoffen').some((v) => v.infinitive === 'hoffen'),
    "search 'die neuen schwierigen Ergebnisse hoffen' empty");
});

check('worksheet numeral: الألف والستة والأربعون (1046) definite kin/الألف والخمسة والأربعون (1045) neighbour/sechsundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والأربعة والأربعون'), '1044');
  assert.equal(num('الألف والخمسة والأربعون'), '1045');
  assert.equal(num('الألف وستة وأربعون'), '1046');
  assert.equal(num('الألف وستة وأربعين'), '1046');
  assert.equal(num('الألف والسادس والأربعون'), '1046');
  assert.equal(num('fünfundachtzigtausendstes'), '85000.');
  assert.equal(num('الألف والستة والأربعون'), '1046', "'الألف والستة والأربعون' got no badge");
  assert.equal(num('الألف والستة والأربعين'), '1046');
  assert.equal(num('الألف والست والأربعون'), '1046');
  assert.equal(num('الألف والست والأربعين'), '1046');
  assert.equal(num('sechsundachtzigtausendster'), '86000.');
  assert.equal(num('sechsundachtzigtausendsten'), '86000.');
  assert.equal(num('sechsundachtzigtausendstem'), '86000.');
  assert.equal(num('sechsundachtzigtausendstes'), '86000.');
  assert.equal(num('ستة وثمانين مليارا ونصف'), '86500000000');
  assert.equal(num('ستة وثمانون مليارا ونصف'), '86500000000');
  assert.equal(num('sechsundachtzigeinhalb Milliarden'), '86500000000');
  assert.equal(num('ستة وثمانين تريليونا'), '86000000000000');
  assert.equal(num('sechsundachtzig Billionen'), '86000000000000');
  assert.equal(num('٨٦٫٥ مليار'), '86500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة دولية/international copy neighbours, نسخة عالمية/global copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة محلية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة وطنية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة دولية'), 'Set');
  assert.equal(stripCopySuffix('Set local copy'), 'Set');
  assert.equal(stripCopySuffix('Set national copy'), 'Set');
  assert.equal(stripCopySuffix('Set international copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة عالمية'), 'Set');
  assert.equal(stripCopySuffix('Set global copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة عالمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [عالمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {عالمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «عالمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (global copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة العالمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة عالمية'), 'Set');
  assert.equal(stripCopySuffix('Set - global copy'), 'Set');
  assert.equal(stripCopySuffix('Global Copy lernen'), 'Global Copy lernen');
  assert.equal(stripCopySuffix('نسخة عالمية Set'), 'نسخة عالمية Set');
});

check('dictation deck: denken/glauben/hoffen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'denken', arabic: 'يفكر' },
    { id: '2', german: 'die schwierigen Gedanken denken', arabic: 'يفكر في الأفكار الصعبة' },
    { id: '3', german: 'die neuen schwierigen Gedanken denken', arabic: 'يفكر في الأفكار الجديدة الصعبة' },
    { id: '4', german: 'glauben', arabic: 'يصدق' },
    { id: '5', german: 'die neuen schwierigen Sätze glauben', arabic: 'يصدق الجمل الجديدة الصعبة' },
    { id: '6', german: 'hoffen', arabic: 'يأمل' },
    { id: '7', german: 'die neuen schwierigen Ergebnisse hoffen', arabic: 'يأمل النتائج الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['denken', 'glauben', 'hoffen'],
    'same word dealt again Gedanken/Sätze/Ergebnisse form');
});

check('grammar types: اختر الجواب الأصغر من بين الخيارات/Wähle die kleinste Antwort aus den Wahlmöglichkeiten (الأقصر/kürzeste neighbours probed already working)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصغر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصغر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصغر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصغر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Optionen'), 'multiple_choice',
    'folded kleinste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ö folded to oe: superseded by R161 folded alias');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ä folded to ae: superseded by R162 folded alias');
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
