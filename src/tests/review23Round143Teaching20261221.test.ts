// Review23 ROUND143 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R142 (dedup vs R141+R142): deadline adjective stack +
// المحدد/festgesetzte permutations (+Übung/Hausaufgaben, impossible
// NaN; المثبت/festgelegte neighbours already work); results
// مائة وخمسة وتسعين/مائة وستة وتسعين إجابة صحيحة (195-196) +
// German/durations 231-233/Festgesetzt gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 88.5B/88T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects den neuen schwierigen
// Weg gehen/die neuen schwierigen Wege kommen/das neue schwierige
// Auto fahren verbEngine/worksheet/dictation twins (bare
// gehen/kommen/fahren probed first, none separable: ich
// gehe/komme/fahre — checked first; fahren phrase already worked,
// gehen/kommen fresh); numerals الألف والثمانية والأربعون (1048)
// definite kin (1047 definite + 1048 indefinite/الثامن +
// achtundachtzigtausendstes neighbours probed already working);
// copy نسخة مجرية/galactic copy bare+bracketed+definite new
// (نسخة كونية/cosmic copy already work), leading untouched;
// grammar الأقوى الخيارات + stärkste Wahlmöglichkeiten probed
// already working, swapped fresh German kin Wähle die stärkste
// Antwort aus den Optionen -> multiple_choice (الأكبر/größte
// neighbours already work), matching/true-false stay partials
// (null), ä/ö not folded. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round143Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte';

check('deadline: موعد التسليم النهائي adjective stack + المحدد/festgesetzte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المثبت للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgelegte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المحدد للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحدد للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحدد للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المحدد للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} محدد لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محدد لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محدد لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي محدد لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgesetzte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgesetzte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgesetzte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgesetzte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgesetzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgesetzte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgesetzte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgesetzte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المحدد للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgesetzte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgesetzte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المحدد للتمارين يوم 31.02.2026 23:59`)),
    'impossible المحدد stack date rolled over');
});

check('game: مائة وخمسة وتسعين/مائة وستة وتسعين إجابة/Festgesetzt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وثلاثة وتسعين إجابة صحيحة')?.score, 193);
  assert.equal(score('مائة وأربعة وتسعين إجابة صحيحة')?.score, 194);
  assert.equal(score('مائة وخمسة وتسعين إجابة صحيحة')?.score, 195,
    "'مائة وخمسة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وتسعون إجابة صحيحة')?.score, 195);
  assert.equal(score('مائة وخمس وتسعين إجابة صحيحة')?.score, 195);
  assert.equal(score('مائة وخمس وتسعون إجابة صحيحة')?.score, 195);
  assert.equal(score('مائة وستة وتسعين إجابة صحيحة')?.score, 196);
  assert.equal(score('مائة وستة وتسعون إجابة صحيحة')?.score, 196);
  assert.equal(score('مائة وست وتسعين إجابة صحيحة')?.score, 196);
  assert.equal(score('مائة وست وتسعون إجابة صحيحة')?.score, 196);
  assert.equal(score('einhundertdreiundneunzig richtige Antworten')?.score, 193);
  assert.equal(score('einhundertvierundneunzig richtige Antworten')?.score, 194);
  assert.equal(score('einhundertfünfundneunzig richtige Antworten')?.score, 195);
  assert.equal(score('einhundertsechsundneunzig richtige Antworten')?.score, 196);
  assert.equal(score('hundertundfünfundneunzig richtige Antworten')?.score, 195);
  assert.equal(score('hundertundsechsundneunzig richtige Antworten')?.score, 196);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثلاثون دقيقة'), 13800);
  assert.equal(dur('مائتان وواحد وثلاثون دقيقة'), 13860);
  assert.equal(dur('مائتان وواحدة وثلاثون دقيقة'), 13860);
  assert.equal(dur('مائتان وواحد وثلاثين دقيقة'), 13860);
  assert.equal(dur('مائتان وواحدة وثلاثين دقيقة'), 13860);
  assert.equal(dur('مائتين وواحد وثلاثون دقيقة'), 13860);
  assert.equal(dur('مائتين وواحدة وثلاثين دقيقة'), 13860);
  assert.equal(dur('مائتان واثنان وثلاثون دقيقة'), 13920);
  assert.equal(dur('مائتان واثنتان وثلاثون دقيقة'), 13920);
  assert.equal(dur('مائتان واثنين وثلاثين دقيقة'), 13920);
  assert.equal(dur('مائتان واثنتين وثلاثين دقيقة'), 13920);
  assert.equal(dur('مائتين واثنان وثلاثون دقيقة'), 13920);
  assert.equal(dur('مائتين واثنتين وثلاثين دقيقة'), 13920);
  assert.equal(dur('مائتان وثلاث وثلاثون دقيقة'), 13980);
  assert.equal(dur('مائتان وثلاثة وثلاثون دقيقة'), 13980);
  assert.equal(dur('مائتان وثلاث وثلاثين دقيقة'), 13980);
  assert.equal(dur('مائتان وثلاثة وثلاثين دقيقة'), 13980);
  assert.equal(dur('مائتين وثلاث وثلاثون دقيقة'), 13980);
  assert.equal(dur('مائتين وثلاثة وثلاثين دقيقة'), 13980);
  assert.equal(dur('zweihundertdreißig Minuten'), 13800);
  assert.equal(dur('zweihunderteinunddreißig Minuten'), 13860);
  assert.equal(dur('zweihundertundeinunddreißig Minuten'), 13860);
  assert.equal(dur('zweihundertzweiunddreißig Minuten'), 13920);
  assert.equal(dur('zweihundertundzweiunddreißig Minuten'), 13920);
  assert.equal(dur('zweihundertdreiunddreißig Minuten'), 13980);
  assert.equal(dur('zweihundertunddreiunddreißig Minuten'), 13980);
  for (const p of ['Festgesetzt gemacht du hast gewonnen', 'Festgesetzt gemacht! Du hast gewonnen', 'Festgesetzt gemacht, du hast bestanden', 'Festgesetzt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgesetzt gemacht, du hast noch nicht gewonnen', 'Festgesetzt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgesetzt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgesetzt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثمانية وثمانين/ثمانية وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وثمانين مليارا ونصف', 87500000000],
    ['ثمانية وثمانين مليارا ونصف', 88500000000],
    ['ثمانية وثمانون مليارا ونصف', 88500000000],
    ['ثمان وثمانين مليارا ونصف', 88500000000],
    ['achtundachtzigeinhalb Milliarden', 88500000000],
    ['ثمانية وثمانين تريليونا', 88000000000000],
    ['ثمانية وثمانون تريليونا', 88000000000000],
    ['achtundachtzig Billionen', 88000000000000],
    ['٨٧٫٥ مليار', 87500000000],
    ['٨٨٫٥ مليار', 88500000000],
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

check('verbs: den neuen schwierigen Weg gehen/die neuen schwierigen Wege kommen/das neue schwierige Auto fahren (bare probed, fahren phrase already worked)', () => {
  assert.equal(getVerbByInfinitive('gehen')?.infinitive, 'gehen');
  assert.equal(getVerbByInfinitive('kommen')?.infinitive, 'kommen');
  assert.equal(getVerbByInfinitive('fahren')?.infinitive, 'fahren');
  for (const [v, want] of [
    ['den neuen schwierigen Weg gehen', 'gehen'],
    ['einen neuen schwierigen Weg gehen', 'gehen'],
    ['die neuen schwierigen Wege gehen', 'gehen'],
    ['den neuen schwierigen Weg kommen', 'kommen'],
    ['einen neuen schwierigen Weg kommen', 'kommen'],
    ['die neuen schwierigen Wege kommen', 'kommen'],
    ['das neue schwierige Auto fahren', 'fahren'],
    ['ein neues schwieriges Auto fahren', 'fahren'],
    ['die neuen schwierigen Autos fahren', 'fahren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // gehen/kommen/fahren are not separable — ich gehe/komme/fahre.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg gehen')?.ich, 'gehe');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege kommen')?.ich, 'komme');
  assert.equal(conjugateGermanVerb('das neue schwierige Auto fahren')?.ich, 'fahre');
  assert.ok(searchVerbs('den neuen schwierigen Weg gehen').some((v) => v.infinitive === 'gehen'),
    "search 'den neuen schwierigen Weg gehen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege kommen').some((v) => v.infinitive === 'kommen'),
    "search 'die neuen schwierigen Wege kommen' empty");
});

check('worksheet numeral: الألف والثمانية والأربعون (1048) definite kin/الألف والسبعة والأربعون (1047) neighbour/achtundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والستة والأربعون'), '1046');
  assert.equal(num('الألف والسبعة والأربعون'), '1047');
  assert.equal(num('الألف وثمانية وأربعون'), '1048');
  assert.equal(num('الألف وثمانية وأربعين'), '1048');
  assert.equal(num('الألف والثامن والأربعون'), '1048');
  assert.equal(num('siebenundachtzigtausendstes'), '87000.');
  assert.equal(num('الألف والثمانية والأربعون'), '1048', "'الألف والثمانية والأربعون' got no badge");
  assert.equal(num('الألف والثمانية والأربعين'), '1048');
  assert.equal(num('الألف والثمان والأربعون'), '1048');
  assert.equal(num('الألف والثمان والأربعين'), '1048');
  assert.equal(num('achtundachtzigtausendster'), '88000.');
  assert.equal(num('achtundachtzigtausendsten'), '88000.');
  assert.equal(num('achtundachtzigtausendstem'), '88000.');
  assert.equal(num('achtundachtzigtausendstes'), '88000.');
  assert.equal(num('ثمانية وثمانين مليارا ونصف'), '88500000000');
  assert.equal(num('ثمانية وثمانون مليارا ونصف'), '88500000000');
  assert.equal(num('achtundachtzigeinhalb Milliarden'), '88500000000');
  assert.equal(num('ثمانية وثمانين تريليونا'), '88000000000000');
  assert.equal(num('achtundachtzig Billionen'), '88000000000000');
  assert.equal(num('٨٨٫٥ مليار'), '88500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة عالمية/global copy + نسخة كونية/cosmic copy neighbours, نسخة مجرية/galactic copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة دولية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة عالمية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set international copy'), 'Set');
  assert.equal(stripCopySuffix('Set global copy'), 'Set');
  assert.equal(stripCopySuffix('Set cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مجرية'), 'Set');
  assert.equal(stripCopySuffix('Set galactic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مجرية)'), 'Set');
  assert.equal(stripCopySuffix('Set [مجرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {مجرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «مجرية»'), 'Set');
  assert.equal(stripCopySuffix('Set (galactic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المجرية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مجرية'), 'Set');
  assert.equal(stripCopySuffix('Set - galactic copy'), 'Set');
  assert.equal(stripCopySuffix('Galactic Copy lernen'), 'Galactic Copy lernen');
  assert.equal(stripCopySuffix('نسخة مجرية Set'), 'نسخة مجرية Set');
});

check('dictation deck: gehen/kommen/fahren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'gehen', arabic: 'يذهب' },
    { id: '2', german: 'den schwierigen Weg gehen', arabic: 'يذهب الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg gehen', arabic: 'يذهب الطريق الجديد الصعب' },
    { id: '4', german: 'kommen', arabic: 'يأتي' },
    { id: '5', german: 'die neuen schwierigen Wege kommen', arabic: 'يأتي الطرق الجديدة الصعبة' },
    { id: '6', german: 'fahren', arabic: 'يسوق' },
    { id: '7', german: 'das neue schwierige Auto fahren', arabic: 'يسوق السيارة الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['gehen', 'kommen', 'fahren'],
    'same word dealt again Weg/Wege/Auto form');
});

check('grammar types: Wähle die stärkste Antwort aus den Optionen (الأقوى/الخيارات + stärkste/Wahlmöglichkeiten probed already working, swapped fresh kin)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصغر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأكبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die stärkste Antwort aus den Optionen'), 'multiple_choice',
    'folded stärkste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die größte Antwort aus den Wahlmoeglichkeiten'), null,
    'ö folded to oe');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ö folded to oe: superseded by R161 folded alias');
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
