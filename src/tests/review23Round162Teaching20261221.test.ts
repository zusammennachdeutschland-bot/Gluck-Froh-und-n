// Review23 ROUND162 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R161: deadline المفوض/مفوض/festdelegierte permutations
// probed null (المصرح/festautorisierte neighbours already work, impossible
// NaN); results 233-234 + durations 288-290 + Festdelegiert gemacht du
// hast gewonnen probed failed/zeroed (negations stay failed, victory
// >=60%); counters 107.5B/107T probed zeroed across every duplicated
// parser (caps kept); verbs softballspielen/rugbyspielen/cricketspielen
// all probed missing bare (baseballspielen neighbour already works) —
// fresh, all separable; two-adjective phrases verbEngine/worksheet/
// dictation twins fresh; numeral الألف والسبعة والستين (1067) definite
// kin probed undefined (وسبعة وستين/والسابع والستين neighbours already
// work); copy نسخة مجرية/galactic copy + [مجرية] probed already working
// — neighbours, bracketed [galactic]/{galactic}/«galactic»/(galactic) +
// definite bracket [المجرية] fresh, leading untouched; grammar
// الأطول/längste + الأقصر/kürzeste Arabic/German Wahlmöglichkeiten/
// Optionen probed already working — neighbours, +Möglichkeiten and
// folded Moeglichkeiten/Wahlmoeglichkeiten/Optionen fresh (null before),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round162Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المفوض/festdelegierte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المصرح للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festautorisierte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المفوض للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المفوض للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المفوض للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المفوض للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مفوض لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مفوض لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مفوض لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مفوض لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festdelegierte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festdelegierte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festdelegierte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festdelegierte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festdelegierte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festdelegierte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festdelegierte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festdelegierte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المفوض للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festdelegierte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festdelegierte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المفوض للتمارين يوم 31.02.2026 23:59`)),
    'impossible المفوض stack date rolled over');
});

check('game: مائتان وثلاثة وثلاثون/مائتان وأربعة وثلاثون إجابة/Festdelegiert gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان واثنان وثلاثون إجابة صحيحة')?.score, 232);
  assert.equal(score('مائتان وثلاثة وثلاثون إجابة صحيحة')?.score, 233,
    "'مائتان وثلاثة وثلاثون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وثلاث وثلاثون إجابة صحيحة')?.score, 233);
  assert.equal(score('مائتان وثلاثة وثلاثون إجابة صحيحة')?.score, 233);
  assert.equal(score('مائتين وثلاثة وثلاثين إجابة صحيحة')?.score, 233);
  assert.equal(score('مائتين وثلاث وثلاثين إجابة صحيحة')?.score, 233);
  assert.equal(score('مائتين وثلاث وثلاثين إجابة صحيحة')?.score, 233);
  assert.equal(score('مائتان وأربعة وثلاثون إجابة صحيحة')?.score, 234);
  assert.equal(score('مائتان وأربع وثلاثون إجابة صحيحة')?.score, 234);
  assert.equal(score('مائتان وأربعة وثلاثين إجابة صحيحة')?.score, 234);
  assert.equal(score('مائتان وأربع وثلاثين إجابة صحيحة')?.score, 234);
  assert.equal(score('مائتين وأربعة وثلاثون إجابة صحيحة')?.score, 234);
  assert.equal(score('مائتين وأربعة وثلاثين إجابة صحيحة')?.score, 234);
  assert.equal(score('zweihundertzweiunddreißig richtige Antworten')?.score, 232);
  assert.equal(score('zweihundertdreiunddreißig richtige Antworten')?.score, 233);
  assert.equal(score('zweihundertunddreiunddreißig richtige Antworten')?.score, 233);
  assert.equal(score('zweihundertvierunddreißig richtige Antworten')?.score, 234);
  assert.equal(score('zweihundertundvierunddreißig richtige Antworten')?.score, 234);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وسبعة وثمانون دقيقة'), 17220);
  for (const [forms, want] of [
    [['مائتان وثمانية وثمانون دقيقة', 'مائتان وثمان وثمانون دقيقة', 'مائتان وثمانية وثمانين دقيقة', 'مائتان وثمان وثمانين دقيقة', 'مائتين وثمانية وثمانون دقيقة', 'مائتين وثمانية وثمانين دقيقة'], 17280],
    [['مائتان وتسعة وثمانون دقيقة', 'مائتان وتسع وثمانون دقيقة', 'مائتان وتسعة وثمانين دقيقة', 'مائتان وتسع وثمانين دقيقة', 'مائتين وتسعة وثمانون دقيقة', 'مائتين وتسعة وثمانين دقيقة'], 17340],
    [['مائتان وتسعون دقيقة', 'مائتان وتسعون دقيقة', 'مائتان وتسعين دقيقة', 'مائتان وتسعين دقيقة', 'مائتين وتسعون دقيقة', 'مائتين وتسعين دقيقة'], 17400],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertsiebenundachtzig Minuten'), 17220);
  assert.equal(dur('zweihundertachtundachtzig Minuten'), 17280);
  assert.equal(dur('zweihundertundachtundachtzig Minuten'), 17280);
  assert.equal(dur('zweihundertneunundachtzig Minuten'), 17340);
  assert.equal(dur('zweihundertundneunundachtzig Minuten'), 17340);
  assert.equal(dur('zweihundertneunzig Minuten'), 17400);
  assert.equal(dur('zweihundertundneunzig Minuten'), 17400);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festautorisiert gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festdelegiert gemacht du hast gewonnen', 'Festdelegiert gemacht! Du hast gewonnen', 'Festdelegiert gemacht, du hast bestanden', 'Festdelegiert gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festdelegiert gemacht, du hast noch nicht gewonnen', 'Festdelegiert gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festdelegiert gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festdelegiert gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وسبعة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وستة مليارا ونصف', 106500000000],
    ['مائة وسبعة مليارا ونصف', 107500000000],
    ['مئة وسبعة مليارا ونصف', 107500000000],
    ['مائة وسبع مليارا ونصف', 107500000000],
    ['مائة وسبعة ونصف مليار', 107500000000],
    ['مئة وسبعة ونصف مليار', 107500000000],
    ['مايه وسبعة مليارا ونصف', 107500000000],
    ['einhundertsiebeneinhalb Milliarden', 107500000000],
    ['hundertsiebeneinhalb Milliarden', 107500000000],
    ['einhundertundsiebeneinhalb Milliarden', 107500000000],
    ['hundertundsiebeneinhalb Milliarden', 107500000000],
    ['مائة وسبعة تريليونا', 107000000000000],
    ['مئة وسبعة تريليونا', 107000000000000],
    ['مايه وسبعة تريليونا', 107000000000000],
    ['مائة وسبع تريليونا', 107000000000000],
    ['einhundertsieben Billionen', 107000000000000],
    ['hundertsieben Billionen', 107000000000000],
    ['einhundertundsieben Billionen', 107000000000000],
    ['hundertundsieben Billionen', 107000000000000],
    ['١٠٦٫٥ مليار', 106500000000],
    ['١٠٧٫٥ مليار', 107500000000],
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

check('verbs: softballspielen/rugbyspielen/cricketspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('baseballspielen')?.infinitive, 'baseballspielen');
  for (const [v, want] of [
    ['softballspielen', 'softballspielen'], ['rugbyspielen', 'rugbyspielen'], ['cricketspielen', 'cricketspielen'],
    ['den neuen schwierigen Weg softballspielen', 'softballspielen'],
    ['einen neuen schwierigen Weg softballspielen', 'softballspielen'],
    ['die neuen schwierigen Wege softballspielen', 'softballspielen'],
    ['den neuen schwierigen Weg rugbyspielen', 'rugbyspielen'],
    ['einen neuen schwierigen Weg rugbyspielen', 'rugbyspielen'],
    ['die neuen schwierigen Wege rugbyspielen', 'rugbyspielen'],
    ['den neuen schwierigen Weg cricketspielen', 'cricketspielen'],
    ['einen neuen schwierigen Weg cricketspielen', 'cricketspielen'],
    ['die neuen schwierigen Wege cricketspielen', 'cricketspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want, `'${v}' found nothing`);
  // all separable like fußballspielen/tennisspielen.
  assert.equal(conjugateGermanVerb('softballspielen')?.ich, 'spiele softball');
  assert.equal(conjugateGermanVerb('softballspielen')?.du, 'spielst softball');
  assert.equal(conjugateGermanVerb('rugbyspielen')?.ich, 'spiele rugby');
  assert.equal(conjugateGermanVerb('cricketspielen')?.ich, 'spiele cricket');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg softballspielen')?.ich, 'spiele softball');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege rugbyspielen')?.ich, 'spiele rugby');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg cricketspielen')?.ich, 'spiele cricket');
  assert.ok(searchVerbs('den neuen schwierigen Weg softballspielen').some((v) => v.infinitive === 'softballspielen'),
    "search 'den neuen schwierigen Weg softballspielen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege cricketspielen').some((v) => v.infinitive === 'cricketspielen'),
    "search 'die neuen schwierigen Wege cricketspielen' empty");
});

check('worksheet numeral: الألف والسبعة والستين (1067) definite kin/وسبعة وستين neighbour/والسابع والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والستة والستين'), '1066');
  assert.equal(num('الألف وسبعة وستين'), '1067');
  assert.equal(num('الألف وسبع وستين'), '1067');
  assert.equal(num('الألف والسابع والستين'), '1067');
  assert.equal(num('الألف والسابعة والستين'), '1067');
  assert.equal(num('الألف والسبعة والستين'), '1067', "'الألف والسبعة والستين' got no badge");
  assert.equal(num('الألف والسبعة والستون'), '1067');
  assert.equal(num('الألف والسبع والستين'), '1067');
  assert.equal(num('الألف والسبع والستون'), '1067');
  assert.equal(num('مائة وسبعة مليارا ونصف'), '107500000000');
  assert.equal(num('مئة وسبعة مليارا ونصف'), '107500000000');
  assert.equal(num('مائة وسبع مليارا ونصف'), '107500000000');
  assert.equal(num('مائة وسبعة ونصف مليار'), '107500000000');
  assert.equal(num('مئة وسبعة ونصف مليار'), '107500000000');
  assert.equal(num('مايه وسبعة مليارا ونصف'), '107500000000');
  assert.equal(num('einhundertsiebeneinhalb Milliarden'), '107500000000');
  assert.equal(num('hundertsiebeneinhalb Milliarden'), '107500000000');
  assert.equal(num('einhundertundsiebeneinhalb Milliarden'), '107500000000');
  assert.equal(num('hundertundsiebeneinhalb Milliarden'), '107500000000');
  assert.equal(num('مائة وسبعة تريليونا'), '107000000000000');
  assert.equal(num('مئة وسبعة تريليونا'), '107000000000000');
  assert.equal(num('مايه وسبعة تريليونا'), '107000000000000');
  assert.equal(num('مائة وسبع تريليونا'), '107000000000000');
  assert.equal(num('einhundertsieben Billionen'), '107000000000000');
  assert.equal(num('hundertsieben Billionen'), '107000000000000');
  assert.equal(num('einhundertundsieben Billionen'), '107000000000000');
  assert.equal(num('hundertundsieben Billionen'), '107000000000000');
  assert.equal(num('١٠٧٫٥ مليار'), '107500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة نجمية/stellar copy neighbours, نسخة مجرية/galactic copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set orbital copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة نجمية'), 'Set');
  assert.equal(stripCopySuffix('Set stellar copy'), 'Set');
  assert.equal(stripCopySuffix('Set [نجمية]'), 'Set');
  assert.equal(stripCopySuffix('Set [stellar]'), 'Set');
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
  assert.equal(stripCopySuffix('Set [galactic]'), 'Set');
  assert.equal(stripCopySuffix('Set {galactic}'), 'Set');
  assert.equal(stripCopySuffix('Set «galactic»'), 'Set');
  assert.equal(stripCopySuffix('Set (galactic)'), 'Set');
  assert.equal(stripCopySuffix('Set [المجرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {المجرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «المجرية»'), 'Set');
  assert.equal(stripCopySuffix('Set (المجرية)'), 'Set');
  assert.equal(stripCopySuffix('Galactic Copy lernen'), 'Galactic Copy lernen');
  assert.equal(stripCopySuffix('نسخة مجرية Set'), 'نسخة مجرية Set');
});

check('dictation deck: softballspielen/rugbyspielen/cricketspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'softballspielen', arabic: 'يلعب السوفتبول' },
    { id: '2', german: 'den schwierigen Weg softballspielen', arabic: 'يلعب السوفتبول في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg softballspielen', arabic: 'يلعب السوفتبول في الطريق الجديد الصعب' },
    { id: '4', german: 'rugbyspielen', arabic: 'يلعب الرجبي' },
    { id: '5', german: 'die neuen schwierigen Wege rugbyspielen', arabic: 'يلعب الرجبي في الطرق الجديدة الصعبة' },
    { id: '6', german: 'cricketspielen', arabic: 'يلعب الكريكيت' },
    { id: '7', german: 'den neuen schwierigen Weg cricketspielen', arabic: 'يلعب الكريكيت في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['softballspielen', 'rugbyspielen', 'cricketspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأطول/längste + الأقصر/kürzeste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطول من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطول من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقصر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'längste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded längste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded längste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort aus den Optionen'), 'multiple_choice',
    'folded längste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'kürzeste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kürzeste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded kürzeste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kürzeste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded kürzeste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kürzeste Antwort aus den Optionen'), 'multiple_choice',
    'folded kürzeste+Optionen alias broke');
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
