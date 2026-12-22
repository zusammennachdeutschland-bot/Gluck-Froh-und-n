// Review23 ROUND164 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R163: deadline المكلّف/مكلّف/festbeauftragte permutations
// probed NaN (المخوّل/festbevollmächtigte neighbours already work,
// impossible NaN); results 237-238 + durations 294-296 +
// Festbeauftragt gemacht du hast gewonnen probed failed/zeroed
// (negations stay failed, victory >=60%); counters 109.5B/109T probed
// zeroed across every duplicated parser (caps kept); verbs
// beachvolleyballspielen/minigolfspielen/tischfußballspielen all probed
// missing bare (dartspielen neighbour already works) — fresh, all
// separable; two-adjective phrases verbEngine/worksheet/search/
// dictation twins fresh; numeral الألف والتسعة والستين (1069) definite
// kin probed undefined (وتسعة وستين/والتاسع والستين neighbours already
// work); copy نسخة شمسية/solar copy + [solar]/{solar}/«solar»/(solar) +
// [الشمسية]/{الشمسية}/«الشمسية» probed already working — neighbours,
// swapped fresh definite paren (الشمسية) alone, leading untouched;
// grammar الأوضح + hellste/dunkelste Wahlmöglichkeiten probed already
// working — neighbours, الأغمق and hellste/dunkelste + Optionen/
// Möglichkeiten and folded/mixed Moeglichkeiten/Wahlmoeglichkeiten
// fresh (null before), matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round164Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد المجاز المسموح المباح المأذون المرخص المفوض';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد مجاز مسموح مباح مأذون مرخص مفوض';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte festbewilligte festgestattete festerlaubte festzugelassene festlizenzierte festdelegierte';

check('deadline: موعد التسليم النهائي adjective stack + المكلّف/festbeauftragte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المخوّل للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festbevollmächtigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المكلّف للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المكلّف للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المكلّف للتمارين 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المكلف للتمارين يوم 21.12.2026 23:59`,
    'موعد التسليم النهائي المكلّف للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي المكلف للتمرين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مكلّف لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مكلّف لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مكلّف لتسليم التمارين 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مكلف لتسليم التمارين يوم 21.12.2026 23:59`,
    'آخر موعد نهائي مكلّف لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festbeauftragte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festbeauftragte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festbeauftragte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festbeauftragte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festbeauftragte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festbeauftragte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festbeauftragte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festbeauftragte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المكلّف للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festbeauftragte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festbeauftragte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المكلّف للتمارين يوم 31.02.2026 23:59`)),
    'impossible المكلّف stack date rolled over');
});

check('game: مائتان وسبعة وثلاثون/مائتان وثمانية وثلاثون إجابة/Festbeauftragt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وستة وثلاثون إجابة صحيحة')?.score, 236);
  for (const f of ['مائتان وسبعة وثلاثون إجابة صحيحة', 'مائتان وسبع وثلاثون إجابة صحيحة', 'مائتان وسبعة وثلاثين إجابة صحيحة', 'مائتان وسبع وثلاثين إجابة صحيحة', 'مائتين وسبعة وثلاثون إجابة صحيحة', 'مائتين وسبعة وثلاثين إجابة صحيحة'])
    assert.equal(score(f)?.score, 237, `'${f}' score zeroed`);
  for (const f of ['مائتان وثمانية وثلاثون إجابة صحيحة', 'مائتان وثمان وثلاثون إجابة صحيحة', 'مائتان وثمانية وثلاثين إجابة صحيحة', 'مائتان وثمان وثلاثين إجابة صحيحة', 'مائتين وثمانية وثلاثون إجابة صحيحة', 'مائتين وثمانية وثلاثين إجابة صحيحة'])
    assert.equal(score(f)?.score, 238, `'${f}' score zeroed`);
  assert.equal(score('zweihundertsechsunddreißig richtige Antworten')?.score, 236);
  assert.equal(score('zweihundertsiebenunddreißig richtige Antworten')?.score, 237);
  assert.equal(score('zweihundertundsiebenunddreißig richtige Antworten')?.score, 237);
  assert.equal(score('zweihundertachtunddreißig richtige Antworten')?.score, 238);
  assert.equal(score('zweihundertundachtunddreißig richtige Antworten')?.score, 238);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثلاثة وتسعون دقيقة'), 17580);
  for (const [forms, want] of [
    [['مائتان وأربعة وتسعون دقيقة', 'مائتان وأربع وتسعون دقيقة', 'مائتان وأربعة وتسعين دقيقة', 'مائتان وأربع وتسعين دقيقة', 'مائتين وأربعة وتسعون دقيقة', 'مائتين وأربعة وتسعين دقيقة'], 17640],
    [['مائتان وخمسة وتسعون دقيقة', 'مائتان وخمس وتسعون دقيقة', 'مائتان وخمسة وتسعين دقيقة', 'مائتان وخمس وتسعين دقيقة', 'مائتين وخمسة وتسعون دقيقة', 'مائتين وخمسة وتسعين دقيقة'], 17700],
    [['مائتان وستة وتسعون دقيقة', 'مائتان وست وتسعون دقيقة', 'مائتان وستة وتسعين دقيقة', 'مائتان وست وتسعين دقيقة', 'مائتين وستة وتسعون دقيقة', 'مائتين وستة وتسعين دقيقة'], 17760],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertdreiundneunzig Minuten'), 17580);
  assert.equal(dur('zweihundertvierundneunzig Minuten'), 17640);
  assert.equal(dur('zweihundertundvierundneunzig Minuten'), 17640);
  assert.equal(dur('zweihundertfünfundneunzig Minuten'), 17700);
  assert.equal(dur('zweihundertundfünfundneunzig Minuten'), 17700);
  assert.equal(dur('zweihundertsechsundneunzig Minuten'), 17760);
  assert.equal(dur('zweihundertundsechsundneunzig Minuten'), 17760);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festbevollmächtigt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festbeauftragt gemacht du hast gewonnen', 'Festbeauftragt gemacht! Du hast gewonnen', 'Festbeauftragt gemacht, du hast bestanden', 'Festbeauftragt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festbeauftragt gemacht, du hast noch nicht gewonnen', 'Festbeauftragt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festbeauftragt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festbeauftragt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وتسعة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وثمانية مليارا ونصف', 108500000000],
    ['مائة وتسعة مليارا ونصف', 109500000000],
    ['مئة وتسعة مليارا ونصف', 109500000000],
    ['مائة وتسع مليارا ونصف', 109500000000],
    ['مائة وتسعة ونصف مليار', 109500000000],
    ['مئة وتسعة ونصف مليار', 109500000000],
    ['مايه وتسعة مليارا ونصف', 109500000000],
    ['einhundertneuneinhalb Milliarden', 109500000000],
    ['hundertneuneinhalb Milliarden', 109500000000],
    ['einhundertundneuneinhalb Milliarden', 109500000000],
    ['hundertundneuneinhalb Milliarden', 109500000000],
    ['مائة وتسعة تريليونا', 109000000000000],
    ['مئة وتسعة تريليونا', 109000000000000],
    ['مايه وتسعة تريليونا', 109000000000000],
    ['مائة وتسع تريليونا', 109000000000000],
    ['einhundertneun Billionen', 109000000000000],
    ['hundertneun Billionen', 109000000000000],
    ['einhundertundneun Billionen', 109000000000000],
    ['hundertundneun Billionen', 109000000000000],
    ['١٠٨٫٥ مليار', 108500000000],
    ['١٠٩٫٥ مليار', 109500000000],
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

check('verbs: beachvolleyballspielen/minigolfspielen/tischfußballspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('dartspielen')?.infinitive, 'dartspielen');
  for (const [v, want] of [
    ['beachvolleyballspielen', 'beachvolleyballspielen'], ['minigolfspielen', 'minigolfspielen'], ['tischfußballspielen', 'tischfußballspielen'],
    ['den neuen schwierigen Weg beachvolleyballspielen', 'beachvolleyballspielen'],
    ['einen neuen schwierigen Weg beachvolleyballspielen', 'beachvolleyballspielen'],
    ['die neuen schwierigen Wege beachvolleyballspielen', 'beachvolleyballspielen'],
    ['den neuen schwierigen Weg minigolfspielen', 'minigolfspielen'],
    ['einen neuen schwierigen Weg minigolfspielen', 'minigolfspielen'],
    ['die neuen schwierigen Wege minigolfspielen', 'minigolfspielen'],
    ['den neuen schwierigen Weg tischfußballspielen', 'tischfußballspielen'],
    ['einen neuen schwierigen Weg tischfußballspielen', 'tischfußballspielen'],
    ['die neuen schwierigen Wege tischfußballspielen', 'tischfußballspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want, `'${v}' found nothing`);
  // all separable like fußballspielen/tennisspielen.
  assert.equal(conjugateGermanVerb('beachvolleyballspielen')?.ich, 'spiele beachvolleyball');
  assert.equal(conjugateGermanVerb('beachvolleyballspielen')?.du, 'spielst beachvolleyball');
  assert.equal(conjugateGermanVerb('minigolfspielen')?.ich, 'spiele minigolf');
  assert.equal(conjugateGermanVerb('tischfußballspielen')?.ich, 'spiele tischfußball');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg beachvolleyballspielen')?.ich, 'spiele beachvolleyball');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege minigolfspielen')?.ich, 'spiele minigolf');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg tischfußballspielen')?.ich, 'spiele tischfußball');
  assert.ok(searchVerbs('den neuen schwierigen Weg beachvolleyballspielen').some((v) => v.infinitive === 'beachvolleyballspielen'),
    "search 'den neuen schwierigen Weg beachvolleyballspielen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege tischfußballspielen').some((v) => v.infinitive === 'tischfußballspielen'),
    "search 'die neuen schwierigen Wege tischfußballspielen' empty");
});

check('worksheet numeral: الألف والتسعة والستين (1069) definite kin/وتسعة وستين neighbour/والتاسع والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثمانية والستين'), '1068');
  assert.equal(num('الألف وتسعة وستين'), '1069');
  assert.equal(num('الألف وتسع وستين'), '1069');
  assert.equal(num('الألف والتاسع والستين'), '1069');
  assert.equal(num('الألف والتاسعة والستين'), '1069');
  assert.equal(num('الألف والتسعة والستين'), '1069', "'الألف والتسعة والستين' got no badge");
  assert.equal(num('الألف والتسعة والستون'), '1069');
  assert.equal(num('الألف والتسع والستين'), '1069');
  assert.equal(num('الألف والتسع والستون'), '1069');
  assert.equal(num('مائة وتسعة مليارا ونصف'), '109500000000');
  assert.equal(num('مئة وتسعة مليارا ونصف'), '109500000000');
  assert.equal(num('مائة وتسع مليارا ونصف'), '109500000000');
  assert.equal(num('مائة وتسعة ونصف مليار'), '109500000000');
  assert.equal(num('مئة وتسعة ونصف مليار'), '109500000000');
  assert.equal(num('مايه وتسعة مليارا ونصف'), '109500000000');
  assert.equal(num('einhundertneuneinhalb Milliarden'), '109500000000');
  assert.equal(num('hundertneuneinhalb Milliarden'), '109500000000');
  assert.equal(num('einhundertundneuneinhalb Milliarden'), '109500000000');
  assert.equal(num('hundertundneuneinhalb Milliarden'), '109500000000');
  assert.equal(num('مائة وتسعة تريليونا'), '109000000000000');
  assert.equal(num('مئة وتسعة تريليونا'), '109000000000000');
  assert.equal(num('مايه وتسعة تريليونا'), '109000000000000');
  assert.equal(num('مائة وتسع تريليونا'), '109000000000000');
  assert.equal(num('einhundertneun Billionen'), '109000000000000');
  assert.equal(num('hundertneun Billionen'), '109000000000000');
  assert.equal(num('einhundertundneun Billionen'), '109000000000000');
  assert.equal(num('hundertundneun Billionen'), '109000000000000');
  assert.equal(num('١٠٩٫٥ مليار'), '109500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة كوكبية/planetary copy neighbours, نسخة شمسية/solar copy probed working, (الشمسية) fresh', () => {
  assert.equal(stripCopySuffix('Set نسخة مجرية'), 'Set');
  assert.equal(stripCopySuffix('Set galactic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كوكبية'), 'Set');
  assert.equal(stripCopySuffix('Set planetary copy'), 'Set');
  assert.equal(stripCopySuffix('Set [planetary]'), 'Set');
  assert.equal(stripCopySuffix('Set [الكوكبية]'), 'Set');
  assert.equal(stripCopySuffix('Set (الكوكبية)'), 'Set');
  // probed already working — neighbours, not fresh:
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة شمسية)'), 'Set');
  assert.equal(stripCopySuffix('Set [شمسية]'), 'Set');
  assert.equal(stripCopySuffix('Set [solar]'), 'Set');
  assert.equal(stripCopySuffix('Set {solar}'), 'Set');
  assert.equal(stripCopySuffix('Set «solar»'), 'Set');
  assert.equal(stripCopySuffix('Set (solar)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الشمسية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set - solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set [الشمسية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الشمسية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الشمسية»'), 'Set');
  // fresh: definite paren alone survived the probe.
  assert.equal(stripCopySuffix('Set (الشمسية)'), 'Set', "'Set (الشمسية)' kept its copy suffix");
  assert.equal(stripCopySuffix('Solar Copy lernen'), 'Solar Copy lernen');
  assert.equal(stripCopySuffix('نسخة شمسية Set'), 'نسخة شمسية Set');
});

check('dictation deck: beachvolleyballspielen/minigolfspielen/tischfußballspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'beachvolleyballspielen', arabic: 'يلعب الكرة الطائرة الشاطئية' },
    { id: '2', german: 'den schwierigen Weg beachvolleyballspielen', arabic: 'يلعب الكرة الطائرة الشاطئية في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg beachvolleyballspielen', arabic: 'يلعب الكرة الطائرة الشاطئية في الطريق الجديد الصعب' },
    { id: '4', german: 'minigolfspielen', arabic: 'يلعب الجولف المصغر' },
    { id: '5', german: 'die neuen schwierigen Wege minigolfspielen', arabic: 'يلعب الجولف المصغر في الطرق الجديدة الصعبة' },
    { id: '6', german: 'tischfußballspielen', arabic: 'يلعب كرة قدم الطاولة' },
    { id: '7', german: 'den neuen schwierigen Weg tischfußballspielen', arabic: 'يلعب كرة قدم الطاولة في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['beachvolleyballspielen', 'minigolfspielen', 'tischfußballspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأوضح/hellste Wahlmöglichkeiten neighbours, الأغمق + hellste/dunkelste Optionen/Möglichkeiten/folded fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأغمق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأغمق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die hellste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die hellste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dunkelste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dunkelste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die hellste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'hellste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die hellste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded hellste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die hellste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'mixed hellste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die hellste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded hellste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die hellste Antwort aus den Optionen'), 'multiple_choice',
    'folded hellste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die dunkelste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'dunkelste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die dunkelste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded dunkelste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die dunkelste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'mixed dunkelste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die dunkelste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded dunkelste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die dunkelste Antwort aus den Optionen'), 'multiple_choice',
    'folded dunkelste+Optionen alias broke');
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
