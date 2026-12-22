// Review23 ROUND163 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R162: deadline المخوّل/مخوّل/festbevollmächtigte permutations
// probed NaN (المفوض/festdelegierte neighbours already work, impossible
// NaN); results 235-236 + durations 291-293 + Festbevollmächtigt gemacht
// du hast gewonnen probed failed/zeroed (negations stay failed, victory
// >=60%); counters 108.5B/108T probed zeroed across every duplicated
// parser (caps kept); verbs squashspielen/bowlingspielen/dartspielen all
// probed missing bare (cricketspielen neighbour already works) — fresh,
// all separable; two-adjective phrases verbEngine/worksheet/search/
// dictation twins fresh; numeral الألف والثمانية والستين (1068) definite
// kin probed undefined (وثمانية وستين/والثامن والستين neighbours already
// work); copy نسخة كوكبية/planetary copy + [كوكبية] probed already working
// — neighbours, bracketed [planetary]/{planetary}/«planetary»/(planetary)
// + definite bracket [الكوكبية] fresh, leading untouched; grammar
// الأقوى/stärkste + الأضعف/schwächste Arabic/German Wahlmöglichkeiten/
// Optionen (+folded Wahlmoeglichkeiten/Optionen) probed already working —
// neighbours, +Möglichkeiten and folded/mixed Moeglichkeiten fresh (null
// before; schnellste/langsamste already fully worked, swapped held),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round163Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المخوّل/festbevollmächtigte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المفوض للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festdelegierte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المخوّل للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المخوّل للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المخوّل للتمارين 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المخول للتمارين يوم 21.12.2026 23:59`,
    'موعد التسليم النهائي المخوّل للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي المخول للتمرين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مخوّل لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مخوّل لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مخوّل لتسليم التمارين 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مخول لتسليم التمارين يوم 21.12.2026 23:59`,
    'آخر موعد نهائي مخوّل لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festbevollmächtigte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festbevollmächtigte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festbevollmächtigte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festbevollmächtigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festbevollmächtigte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festbevollmächtigte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festbevollmächtigte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festbevollmächtigte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المخوّل للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festbevollmächtigte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festbevollmächtigte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المخوّل للتمارين يوم 31.02.2026 23:59`)),
    'impossible المخوّل stack date rolled over');
});

check('game: مائتان وخمسة وثلاثون/مائتان وستة وثلاثون إجابة/Festbevollmächtigt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وأربعة وثلاثون إجابة صحيحة')?.score, 234);
  for (const f of ['مائتان وخمسة وثلاثون إجابة صحيحة', 'مائتان وخمس وثلاثون إجابة صحيحة', 'مائتان وخمسة وثلاثين إجابة صحيحة', 'مائتان وخمس وثلاثين إجابة صحيحة', 'مائتين وخمسة وثلاثون إجابة صحيحة', 'مائتين وخمسة وثلاثين إجابة صحيحة'])
    assert.equal(score(f)?.score, 235, `'${f}' score zeroed`);
  for (const f of ['مائتان وستة وثلاثون إجابة صحيحة', 'مائتان وست وثلاثون إجابة صحيحة', 'مائتان وستة وثلاثين إجابة صحيحة', 'مائتان وست وثلاثين إجابة صحيحة', 'مائتين وستة وثلاثون إجابة صحيحة', 'مائتين وستة وثلاثين إجابة صحيحة'])
    assert.equal(score(f)?.score, 236, `'${f}' score zeroed`);
  assert.equal(score('zweihundertvierunddreißig richtige Antworten')?.score, 234);
  assert.equal(score('zweihundertfünfunddreißig richtige Antworten')?.score, 235);
  assert.equal(score('zweihundertundfünfunddreißig richtige Antworten')?.score, 235);
  assert.equal(score('zweihundertsechsunddreißig richtige Antworten')?.score, 236);
  assert.equal(score('zweihundertundsechsunddreißig richtige Antworten')?.score, 236);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وتسعون دقيقة'), 17400);
  for (const [forms, want] of [
    [['مائتان وواحد وتسعون دقيقة', 'مائتان وواحدة وتسعون دقيقة', 'مائتان وإحدى وتسعون دقيقة', 'مائتان وواحد وتسعين دقيقة', 'مائتان وواحدة وتسعين دقيقة', 'مائتان وإحدى وتسعين دقيقة', 'مائتين وواحد وتسعون دقيقة', 'مائتين وواحد وتسعين دقيقة'], 17460],
    [['مائتان واثنان وتسعون دقيقة', 'مائتان واثنتان وتسعون دقيقة', 'مائتان واثنين وتسعين دقيقة', 'مائتان واثنتين وتسعين دقيقة', 'مائتين واثنان وتسعون دقيقة', 'مائتين واثنين وتسعين دقيقة'], 17520],
    [['مائتان وثلاثة وتسعون دقيقة', 'مائتان وثلاث وتسعون دقيقة', 'مائتان وثلاثة وتسعين دقيقة', 'مائتان وثلاث وتسعين دقيقة', 'مائتين وثلاثة وتسعون دقيقة', 'مائتين وثلاثة وتسعين دقيقة'], 17580],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertneunzig Minuten'), 17400);
  assert.equal(dur('zweihunderteinundneunzig Minuten'), 17460);
  assert.equal(dur('zweihundertundeinundneunzig Minuten'), 17460);
  assert.equal(dur('zweihundertzweiundneunzig Minuten'), 17520);
  assert.equal(dur('zweihundertundzweiundneunzig Minuten'), 17520);
  assert.equal(dur('zweihundertdreiundneunzig Minuten'), 17580);
  assert.equal(dur('zweihundertunddreiundneunzig Minuten'), 17580);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festdelegiert gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festbevollmächtigt gemacht du hast gewonnen', 'Festbevollmächtigt gemacht! Du hast gewonnen', 'Festbevollmächtigt gemacht, du hast bestanden', 'Festbevollmächtigt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festbevollmächtigt gemacht, du hast noch nicht gewonnen', 'Festbevollmächtigt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festbevollmächtigt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festbevollmächtigt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وثمانية مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وسبعة مليارا ونصف', 107500000000],
    ['مائة وثمانية مليارا ونصف', 108500000000],
    ['مئة وثمانية مليارا ونصف', 108500000000],
    ['مائة وثمان مليارا ونصف', 108500000000],
    ['مائة وثمانية ونصف مليار', 108500000000],
    ['مئة وثمانية ونصف مليار', 108500000000],
    ['مايه وثمانية مليارا ونصف', 108500000000],
    ['einhundertachteinhalb Milliarden', 108500000000],
    ['hundertachteinhalb Milliarden', 108500000000],
    ['einhundertundachteinhalb Milliarden', 108500000000],
    ['hundertundachteinhalb Milliarden', 108500000000],
    ['مائة وثمانية تريليونا', 108000000000000],
    ['مئة وثمانية تريليونا', 108000000000000],
    ['مايه وثمانية تريليونا', 108000000000000],
    ['مائة وثمان تريليونا', 108000000000000],
    ['einhundertacht Billionen', 108000000000000],
    ['hundertacht Billionen', 108000000000000],
    ['einhundertundacht Billionen', 108000000000000],
    ['hundertundacht Billionen', 108000000000000],
    ['١٠٧٫٥ مليار', 107500000000],
    ['١٠٨٫٥ مليار', 108500000000],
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

check('verbs: squashspielen/bowlingspielen/dartspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('cricketspielen')?.infinitive, 'cricketspielen');
  for (const [v, want] of [
    ['squashspielen', 'squashspielen'], ['bowlingspielen', 'bowlingspielen'], ['dartspielen', 'dartspielen'],
    ['den neuen schwierigen Weg squashspielen', 'squashspielen'],
    ['einen neuen schwierigen Weg squashspielen', 'squashspielen'],
    ['die neuen schwierigen Wege squashspielen', 'squashspielen'],
    ['den neuen schwierigen Weg bowlingspielen', 'bowlingspielen'],
    ['einen neuen schwierigen Weg bowlingspielen', 'bowlingspielen'],
    ['die neuen schwierigen Wege bowlingspielen', 'bowlingspielen'],
    ['den neuen schwierigen Weg dartspielen', 'dartspielen'],
    ['einen neuen schwierigen Weg dartspielen', 'dartspielen'],
    ['die neuen schwierigen Wege dartspielen', 'dartspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want, `'${v}' found nothing`);
  // all separable like fußballspielen/tennisspielen.
  assert.equal(conjugateGermanVerb('squashspielen')?.ich, 'spiele squash');
  assert.equal(conjugateGermanVerb('squashspielen')?.du, 'spielst squash');
  assert.equal(conjugateGermanVerb('bowlingspielen')?.ich, 'spiele bowling');
  assert.equal(conjugateGermanVerb('dartspielen')?.ich, 'spiele dart');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg squashspielen')?.ich, 'spiele squash');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege bowlingspielen')?.ich, 'spiele bowling');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg dartspielen')?.ich, 'spiele dart');
  assert.ok(searchVerbs('den neuen schwierigen Weg squashspielen').some((v) => v.infinitive === 'squashspielen'),
    "search 'den neuen schwierigen Weg squashspielen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege dartspielen').some((v) => v.infinitive === 'dartspielen'),
    "search 'die neuen schwierigen Wege dartspielen' empty");
});

check('worksheet numeral: الألف والثمانية والستين (1068) definite kin/وثمانية وستين neighbour/والثامن والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والسبعة والستين'), '1067');
  assert.equal(num('الألف وثمانية وستين'), '1068');
  assert.equal(num('الألف وثمان وستين'), '1068');
  assert.equal(num('الألف والثامن والستين'), '1068');
  assert.equal(num('الألف والثامنة والستين'), '1068');
  assert.equal(num('الألف والثمانية والستين'), '1068', "'الألف والثمانية والستين' got no badge");
  assert.equal(num('الألف والثمانية والستون'), '1068');
  assert.equal(num('الألف والثماني والستين'), '1068');
  assert.equal(num('الألف والثماني والستون'), '1068');
  assert.equal(num('مائة وثمانية مليارا ونصف'), '108500000000');
  assert.equal(num('مئة وثمانية مليارا ونصف'), '108500000000');
  assert.equal(num('مائة وثمان مليارا ونصف'), '108500000000');
  assert.equal(num('مائة وثمانية ونصف مليار'), '108500000000');
  assert.equal(num('مئة وثمانية ونصف مليار'), '108500000000');
  assert.equal(num('مايه وثمانية مليارا ونصف'), '108500000000');
  assert.equal(num('einhundertachteinhalb Milliarden'), '108500000000');
  assert.equal(num('hundertachteinhalb Milliarden'), '108500000000');
  assert.equal(num('einhundertundachteinhalb Milliarden'), '108500000000');
  assert.equal(num('hundertundachteinhalb Milliarden'), '108500000000');
  assert.equal(num('مائة وثمانية تريليونا'), '108000000000000');
  assert.equal(num('مئة وثمانية تريليونا'), '108000000000000');
  assert.equal(num('مايه وثمانية تريليونا'), '108000000000000');
  assert.equal(num('مائة وثمان تريليونا'), '108000000000000');
  assert.equal(num('einhundertacht Billionen'), '108000000000000');
  assert.equal(num('hundertacht Billionen'), '108000000000000');
  assert.equal(num('einhundertundacht Billionen'), '108000000000000');
  assert.equal(num('hundertundacht Billionen'), '108000000000000');
  assert.equal(num('١٠٨٫٥ مليار'), '108500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مجرية/galactic copy neighbours, نسخة كوكبية/planetary copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة نجمية'), 'Set');
  assert.equal(stripCopySuffix('Set stellar copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مجرية'), 'Set');
  assert.equal(stripCopySuffix('Set galactic copy'), 'Set');
  assert.equal(stripCopySuffix('Set [مجرية]'), 'Set');
  assert.equal(stripCopySuffix('Set [galactic]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كوكبية'), 'Set');
  assert.equal(stripCopySuffix('Set planetary copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة كوكبية)'), 'Set');
  assert.equal(stripCopySuffix('Set [كوكبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {كوكبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «كوكبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (planetary copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الكوكبية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة كوكبية'), 'Set');
  assert.equal(stripCopySuffix('Set - planetary copy'), 'Set');
  assert.equal(stripCopySuffix('Set [planetary]'), 'Set');
  assert.equal(stripCopySuffix('Set {planetary}'), 'Set');
  assert.equal(stripCopySuffix('Set «planetary»'), 'Set');
  assert.equal(stripCopySuffix('Set (planetary)'), 'Set');
  assert.equal(stripCopySuffix('Set [الكوكبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الكوكبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الكوكبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (الكوكبية)'), 'Set');
  assert.equal(stripCopySuffix('Planetary Copy lernen'), 'Planetary Copy lernen');
  assert.equal(stripCopySuffix('نسخة كوكبية Set'), 'نسخة كوكبية Set');
});

check('dictation deck: squashspielen/bowlingspielen/dartspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'squashspielen', arabic: 'يلعب الاسكواش' },
    { id: '2', german: 'den schwierigen Weg squashspielen', arabic: 'يلعب الاسكواش في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg squashspielen', arabic: 'يلعب الاسكواش في الطريق الجديد الصعب' },
    { id: '4', german: 'bowlingspielen', arabic: 'يلعب البولينج' },
    { id: '5', german: 'die neuen schwierigen Wege bowlingspielen', arabic: 'يلعب البولينج في الطرق الجديدة الصعبة' },
    { id: '6', german: 'dartspielen', arabic: 'يلعب الدارتس' },
    { id: '7', german: 'den neuen schwierigen Weg dartspielen', arabic: 'يلعب الدارتس في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['squashspielen', 'bowlingspielen', 'dartspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأقوى/stärkste + الأضعف/schwächste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضعف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'stärkste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die staerkste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded stärkste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die stärkste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'mixed stärkste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die staerkste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded stärkste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die staerkste Antwort aus den Optionen'), 'multiple_choice',
    'folded stärkste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'schwächste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwaechste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded schwächste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwächste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'mixed schwächste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwaechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'folded schwächste+Wahlmoeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwaechste Antwort aus den Optionen'), 'multiple_choice',
    'folded schwächste+Optionen alias broke');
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
