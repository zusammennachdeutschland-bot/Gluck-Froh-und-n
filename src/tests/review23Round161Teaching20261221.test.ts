// Review23 ROUND161 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R160: deadline المصرح/مصرح/festautorisierte permutations
// probed null (المرخص/festlizenzierte neighbours already work, impossible
// NaN); results 231-232 + durations 285-287 + Festautorisiert gemacht du
// hast gewonnen probed failed/zeroed (negations stay failed, victory
// >=60%); counters 106.5B/106T probed zeroed across every duplicated
// parser (caps kept); verbs golfspielen/hockeyspielen/baseballspielen all
// probed missing bare (fußballspielen neighbour already works) — fresh,
// all separable; two-adjective phrases verbEngine/worksheet/dictation
// twins fresh; numeral الألف والستة والستين (1066) definite kin probed
// undefined (وستة وستين/والسادس والستين neighbours already work); copy
// نسخة نجمية/stellar copy + [نجمية] probed already working — neighbours,
// bracketed [stellar]/{stellar}/«stellar»/(stellar) + definite bracket
// [النجمية] fresh, leading untouched; grammar الأكبر/größte + الأصغر/
// kleinste Arabic/German Wahlmöglichkeiten/Optionen probed already
// working — neighbours, +Möglichkeiten and folded Moeglichkeiten/
// Wahlmoeglichkeiten/Optionen fresh (null before), matching/true-false
// stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round161Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد المجاز المسموح المباح المأذون المرخص';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد مجاز مسموح مباح مأذون مرخص';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte festbewilligte festgestattete festerlaubte festzugelassene festlizenzierte';

check('deadline: موعد التسليم النهائي adjective stack + المصرح/festautorisierte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المرخص للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festlizenzierte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المصرح للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المصرح للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المصرح للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المصرح للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مصرح لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مصرح لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مصرح لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مصرح لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festautorisierte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festautorisierte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festautorisierte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festautorisierte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festautorisierte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festautorisierte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festautorisierte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festautorisierte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المصرح للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festautorisierte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festautorisierte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المصرح للتمارين يوم 31.02.2026 23:59`)),
    'impossible المصرح stack date rolled over');
});

check('game: مائتان وواحد وثلاثون/مائتان واثنان وثلاثون إجابة/Festautorisiert gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وثلاثون إجابة صحيحة')?.score, 230);
  assert.equal(score('مائتان وواحد وثلاثون إجابة صحيحة')?.score, 231,
    "'مائتان وواحد وثلاثون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وواحدة وثلاثون إجابة صحيحة')?.score, 231);
  assert.equal(score('مائتان وإحدى وثلاثون إجابة صحيحة')?.score, 231);
  assert.equal(score('مائتين وواحد وثلاثين إجابة صحيحة')?.score, 231);
  assert.equal(score('مائتين وواحدة وثلاثين إجابة صحيحة')?.score, 231);
  assert.equal(score('مائتين وإحدى وثلاثين إجابة صحيحة')?.score, 231);
  assert.equal(score('مائتان واثنان وثلاثون إجابة صحيحة')?.score, 232);
  assert.equal(score('مائتان واثنتان وثلاثون إجابة صحيحة')?.score, 232);
  assert.equal(score('مائتان واثنين وثلاثين إجابة صحيحة')?.score, 232);
  assert.equal(score('مائتان واثنتين وثلاثين إجابة صحيحة')?.score, 232);
  assert.equal(score('مائتين واثنان وثلاثون إجابة صحيحة')?.score, 232);
  assert.equal(score('مائتين واثنين وثلاثين إجابة صحيحة')?.score, 232);
  assert.equal(score('zweihundertdreißig richtige Antworten')?.score, 230);
  assert.equal(score('zweihunderteinunddreißig richtige Antworten')?.score, 231);
  assert.equal(score('zweihundertundeinunddreißig richtige Antworten')?.score, 231);
  assert.equal(score('zweihundertzweiunddreißig richtige Antworten')?.score, 232);
  assert.equal(score('zweihundertundzweiunddreißig richtige Antworten')?.score, 232);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وأربعة وثمانون دقيقة'), 17040);
  for (const [forms, want] of [
    [['مائتان وخمسة وثمانون دقيقة', 'مائتان وخمس وثمانون دقيقة', 'مائتان وخمسة وثمانين دقيقة', 'مائتان وخمس وثمانين دقيقة', 'مائتين وخمسة وثمانون دقيقة', 'مائتين وخمسة وثمانين دقيقة'], 17100],
    [['مائتان وستة وثمانون دقيقة', 'مائتان وست وثمانون دقيقة', 'مائتان وستة وثمانين دقيقة', 'مائتان وست وثمانين دقيقة', 'مائتين وستة وثمانون دقيقة', 'مائتين وستة وثمانين دقيقة'], 17160],
    [['مائتان وسبعة وثمانون دقيقة', 'مائتان وسبع وثمانون دقيقة', 'مائتان وسبعة وثمانين دقيقة', 'مائتان وسبع وثمانين دقيقة', 'مائتين وسبعة وثمانون دقيقة', 'مائتين وسبعة وثمانين دقيقة'], 17220],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertvierundachtzig Minuten'), 17040);
  assert.equal(dur('zweihundertfünfundachtzig Minuten'), 17100);
  assert.equal(dur('zweihundertundfünfundachtzig Minuten'), 17100);
  assert.equal(dur('zweihundertsechsundachtzig Minuten'), 17160);
  assert.equal(dur('zweihundertundsechsundachtzig Minuten'), 17160);
  assert.equal(dur('zweihundertsiebenundachtzig Minuten'), 17220);
  assert.equal(dur('zweihundertundsiebenundachtzig Minuten'), 17220);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festlizenziert gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festautorisiert gemacht du hast gewonnen', 'Festautorisiert gemacht! Du hast gewonnen', 'Festautorisiert gemacht, du hast bestanden', 'Festautorisiert gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festautorisiert gemacht, du hast noch nicht gewonnen', 'Festautorisiert gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festautorisiert gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festautorisiert gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وستة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وخمسة مليارا ونصف', 105500000000],
    ['مائة وستة مليارا ونصف', 106500000000],
    ['مئة وستة مليارا ونصف', 106500000000],
    ['مائة وست مليارا ونصف', 106500000000],
    ['مائة وستة ونصف مليار', 106500000000],
    ['مئة وستة ونصف مليار', 106500000000],
    ['مايه وستة مليارا ونصف', 106500000000],
    ['einhundertsechseinhalb Milliarden', 106500000000],
    ['hundertsechseinhalb Milliarden', 106500000000],
    ['einhundertundsechseinhalb Milliarden', 106500000000],
    ['hundertundsechseinhalb Milliarden', 106500000000],
    ['مائة وستة تريليونا', 106000000000000],
    ['مئة وستة تريليونا', 106000000000000],
    ['مايه وستة تريليونا', 106000000000000],
    ['مائة وست تريليونا', 106000000000000],
    ['einhundertsechs Billionen', 106000000000000],
    ['hundertsechs Billionen', 106000000000000],
    ['einhundertundsechs Billionen', 106000000000000],
    ['hundertundsechs Billionen', 106000000000000],
    ['١٠٥٫٥ مليار', 105500000000],
    ['١٠٦٫٥ مليار', 106500000000],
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

check('verbs: golfspielen/hockeyspielen/baseballspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('fußballspielen')?.infinitive, 'fußballspielen');
  for (const [v, want] of [
    ['golfspielen', 'golfspielen'], ['hockeyspielen', 'hockeyspielen'], ['baseballspielen', 'baseballspielen'],
    ['den neuen schwierigen Weg golfspielen', 'golfspielen'],
    ['einen neuen schwierigen Weg golfspielen', 'golfspielen'],
    ['die neuen schwierigen Wege golfspielen', 'golfspielen'],
    ['den neuen schwierigen Weg hockeyspielen', 'hockeyspielen'],
    ['einen neuen schwierigen Weg hockeyspielen', 'hockeyspielen'],
    ['die neuen schwierigen Wege hockeyspielen', 'hockeyspielen'],
    ['den neuen schwierigen Weg baseballspielen', 'baseballspielen'],
    ['einen neuen schwierigen Weg baseballspielen', 'baseballspielen'],
    ['die neuen schwierigen Wege baseballspielen', 'baseballspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want, `'${v}' found nothing`);
  // all separable like fußballspielen/tennisspielen.
  assert.equal(conjugateGermanVerb('golfspielen')?.ich, 'spiele golf');
  assert.equal(conjugateGermanVerb('golfspielen')?.du, 'spielst golf');
  assert.equal(conjugateGermanVerb('hockeyspielen')?.ich, 'spiele hockey');
  assert.equal(conjugateGermanVerb('baseballspielen')?.ich, 'spiele baseball');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg golfspielen')?.ich, 'spiele golf');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege hockeyspielen')?.ich, 'spiele hockey');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg baseballspielen')?.ich, 'spiele baseball');
  assert.ok(searchVerbs('den neuen schwierigen Weg golfspielen').some((v) => v.infinitive === 'golfspielen'),
    "search 'den neuen schwierigen Weg golfspielen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege baseballspielen').some((v) => v.infinitive === 'baseballspielen'),
    "search 'die neuen schwierigen Wege baseballspielen' empty");
});

check('worksheet numeral: الألف والستة والستين (1066) definite kin/وستة وستين neighbour/والسادس والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والخمسة والستين'), '1065');
  assert.equal(num('الألف وستة وستين'), '1066');
  assert.equal(num('الألف وست وستين'), '1066');
  assert.equal(num('الألف والسادس والستين'), '1066');
  assert.equal(num('الألف والسادسة والستين'), '1066');
  assert.equal(num('الألف والستة والستين'), '1066', "'الألف والستة والستين' got no badge");
  assert.equal(num('الألف والستة والستون'), '1066');
  assert.equal(num('الألف والست والستين'), '1066');
  assert.equal(num('الألف والست والستون'), '1066');
  assert.equal(num('مائة وستة مليارا ونصف'), '106500000000');
  assert.equal(num('مئة وستة مليارا ونصف'), '106500000000');
  assert.equal(num('مائة وست مليارا ونصف'), '106500000000');
  assert.equal(num('مائة وستة ونصف مليار'), '106500000000');
  assert.equal(num('مئة وستة ونصف مليار'), '106500000000');
  assert.equal(num('مايه وستة مليارا ونصف'), '106500000000');
  assert.equal(num('einhundertsechseinhalb Milliarden'), '106500000000');
  assert.equal(num('hundertsechseinhalb Milliarden'), '106500000000');
  assert.equal(num('einhundertundsechseinhalb Milliarden'), '106500000000');
  assert.equal(num('hundertundsechseinhalb Milliarden'), '106500000000');
  assert.equal(num('مائة وستة تريليونا'), '106000000000000');
  assert.equal(num('مئة وستة تريليونا'), '106000000000000');
  assert.equal(num('مايه وستة تريليونا'), '106000000000000');
  assert.equal(num('مائة وست تريليونا'), '106000000000000');
  assert.equal(num('einhundertsechs Billionen'), '106000000000000');
  assert.equal(num('hundertsechs Billionen'), '106000000000000');
  assert.equal(num('einhundertundsechs Billionen'), '106000000000000');
  assert.equal(num('hundertundsechs Billionen'), '106000000000000');
  assert.equal(num('١٠٦٫٥ مليار'), '106500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة كونية/cosmic copy neighbours, نسخة نجمية/stellar copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set orbital copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Set [كونية]'), 'Set');
  assert.equal(stripCopySuffix('Set [cosmic]'), 'Set');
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
  assert.equal(stripCopySuffix('Set [stellar]'), 'Set');
  assert.equal(stripCopySuffix('Set {stellar}'), 'Set');
  assert.equal(stripCopySuffix('Set «stellar»'), 'Set');
  assert.equal(stripCopySuffix('Set (stellar)'), 'Set');
  assert.equal(stripCopySuffix('Set [النجمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {النجمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «النجمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (النجمية)'), 'Set');
  assert.equal(stripCopySuffix('Stellar Copy lernen'), 'Stellar Copy lernen');
  assert.equal(stripCopySuffix('نسخة نجمية Set'), 'نسخة نجمية Set');
});

check('dictation deck: golfspielen/hockeyspielen/baseballspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'golfspielen', arabic: 'يلعب الجولف' },
    { id: '2', german: 'den schwierigen Weg golfspielen', arabic: 'يلعب الجولف في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg golfspielen', arabic: 'يلعب الجولف في الطريق الجديد الصعب' },
    { id: '4', german: 'hockeyspielen', arabic: 'يلعب الهوكي' },
    { id: '5', german: 'die neuen schwierigen Wege hockeyspielen', arabic: 'يلعب الهوكي في الطرق الجديدة الصعبة' },
    { id: '6', german: 'baseballspielen', arabic: 'يلعب البيسبول' },
    { id: '7', german: 'den neuen schwierigen Weg baseballspielen', arabic: 'يلعب البيسبول في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['golfspielen', 'hockeyspielen', 'baseballspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأكبر/größte + الأصغر/kleinste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأكبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأكبر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأكبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأكبر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصغر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصغر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصغر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصغر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Möglichkeiten'), 'multiple_choice',
    'größte+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die groesste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded größte+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die groesste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded größte+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die groesste Antwort aus den Optionen'), 'multiple_choice',
    'folded größte+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'kleinste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded kleinste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded kleinste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Optionen'), 'multiple_choice',
    'folded kleinste+Optionen alias broke');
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
