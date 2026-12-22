// Review23 ROUND160 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R159: deadline المرخص/festlizenzierte permutations
// (المأذون/festzugelassene neighbours already work, impossible NaN);
// results 229-230 + durations 282-284 + Festlizenziert gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 105.5B/105T
// across every duplicated parser (caps kept); verbs fußballspielen/
// tischtennisspielen/badmintonspielen all probed missing bare
// (tennisspielen neighbour already works) — fresh, all separable;
// two-adjective phrases verbEngine/worksheet/dictation twins fresh;
// numeral الألف والخمسة والستين (1065) definite kin (وخمسة وستين/
// والخامس والستين neighbours already work); copy نسخة كونية/cosmic
// copy + [كونية] probed already working — neighbours, bracketed
// [cosmic]/{cosmic}/«cosmic»/(cosmic) + definite bracket [الكونية]
// fresh, leading untouched; grammar الأقرب/nächste + الأبعد/fernste
// Arabic/German Wahlmöglichkeiten/Optionen probed already working —
// neighbours (folded Waehle nächste/fernste-Optionen probed null too),
// +Möglichkeiten and folded Moeglichkeiten fresh (null
// before), matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round160Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد المجاز المسموح المباح المأذون';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد مجاز مسموح مباح مأذون';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte festbewilligte festgestattete festerlaubte festzugelassene';

check('deadline: موعد التسليم النهائي adjective stack + المرخص/festlizenzierte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المأذون للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festzugelassene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المرخص للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المرخص للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المرخص للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المرخص للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مرخص لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مرخص لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مرخص لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مرخص لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festlizenzierte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festlizenzierte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festlizenzierte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festlizenzierte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festlizenzierte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festlizenzierte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festlizenzierte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festlizenzierte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المرخص للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festlizenzierte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festlizenzierte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المرخص للتمارين يوم 31.02.2026 23:59`)),
    'impossible المرخص stack date rolled over');
});

check('game: مائتان وتسعة وعشرون/مائتان وثلاثون إجابة/Festlizenziert gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وثمانية وعشرون إجابة صحيحة')?.score, 228);
  assert.equal(score('مائتان وتسعة وعشرون إجابة صحيحة')?.score, 229,
    "'مائتان وتسعة وعشرون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وتسع وعشرون إجابة صحيحة')?.score, 229);
  assert.equal(score('مائتين وتسعة وعشرين إجابة صحيحة')?.score, 229);
  assert.equal(score('مائتين وتسع وعشرين إجابة صحيحة')?.score, 229);
  assert.equal(score('مائتان وثلاثون إجابة صحيحة')?.score, 230);
  assert.equal(score('مائتان وثلاثين إجابة صحيحة')?.score, 230);
  assert.equal(score('مائتين وثلاثون إجابة صحيحة')?.score, 230);
  assert.equal(score('مائتين وثلاثين إجابة صحيحة')?.score, 230);
  assert.equal(score('zweihundertachtundzwanzig richtige Antworten')?.score, 228);
  assert.equal(score('zweihundertneunundzwanzig richtige Antworten')?.score, 229);
  assert.equal(score('zweihundertundneunundzwanzig richtige Antworten')?.score, 229);
  assert.equal(score('zweihundertdreißig richtige Antworten')?.score, 230);
  assert.equal(score('zweihundertunddreißig richtige Antworten')?.score, 230);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وواحد وثمانون دقيقة'), 16860);
  for (const [forms, want] of [
    [['مائتان واثنان وثمانون دقيقة', 'مائتان واثنتان وثمانون دقيقة', 'مائتان واثنان وثمانين دقيقة', 'مائتان واثنتين وثمانين دقيقة', 'مائتين واثنان وثمانون دقيقة', 'مائتين واثنان وثمانين دقيقة'], 16920],
    [['مائتان وثلاثة وثمانون دقيقة', 'مائتان وثلاث وثمانون دقيقة', 'مائتان وثلاثة وثمانين دقيقة', 'مائتان وثلاث وثمانين دقيقة', 'مائتين وثلاثة وثمانون دقيقة', 'مائتين وثلاثة وثمانين دقيقة'], 16980],
    [['مائتان وأربعة وثمانون دقيقة', 'مائتان وأربع وثمانون دقيقة', 'مائتان وأربعة وثمانين دقيقة', 'مائتان وأربع وثمانين دقيقة', 'مائتين وأربعة وثمانون دقيقة', 'مائتين وأربعة وثمانين دقيقة'], 17040],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihunderteinundachtzig Minuten'), 16860);
  assert.equal(dur('zweihundertzweiundachtzig Minuten'), 16920);
  assert.equal(dur('zweihundertundzweiundachtzig Minuten'), 16920);
  assert.equal(dur('zweihundertdreiundachtzig Minuten'), 16980);
  assert.equal(dur('zweihundertunddreiundachtzig Minuten'), 16980);
  assert.equal(dur('zweihundertvierundachtzig Minuten'), 17040);
  assert.equal(dur('zweihundertundvierundachtzig Minuten'), 17040);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festzugelassen gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festlizenziert gemacht du hast gewonnen', 'Festlizenziert gemacht! Du hast gewonnen', 'Festlizenziert gemacht, du hast bestanden', 'Festlizenziert gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festlizenziert gemacht, du hast noch nicht gewonnen', 'Festlizenziert gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festlizenziert gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festlizenziert gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وخمسة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وأربعة مليارا ونصف', 104500000000],
    ['مائة وخمسة مليارا ونصف', 105500000000],
    ['مئة وخمسة مليارا ونصف', 105500000000],
    ['مائة وخمس مليارا ونصف', 105500000000],
    ['مائة وخمسة ونصف مليار', 105500000000],
    ['مئة وخمسة ونصف مليار', 105500000000],
    ['مايه وخمسة مليارا ونصف', 105500000000],
    ['einhundertfünfeinhalb Milliarden', 105500000000],
    ['hundertfünfeinhalb Milliarden', 105500000000],
    ['einhundertundfünfeinhalb Milliarden', 105500000000],
    ['hundertundfünfeinhalb Milliarden', 105500000000],
    ['مائة وخمسة تريليونا', 105000000000000],
    ['مئة وخمسة تريليونا', 105000000000000],
    ['مايه وخمسة تريليونا', 105000000000000],
    ['مائة وخمس تريليونا', 105000000000000],
    ['einhundertfünf Billionen', 105000000000000],
    ['hundertfünf Billionen', 105000000000000],
    ['einhundertundfünf Billionen', 105000000000000],
    ['hundertundfünf Billionen', 105000000000000],
    ['١٠٤٫٥ مليار', 104500000000],
    ['١٠٥٫٥ مليار', 105500000000],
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

check('verbs: fußballspielen/tischtennisspielen/badmintonspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('tennisspielen')?.infinitive, 'tennisspielen');
  for (const [v, want] of [
    ['fußballspielen', 'fußballspielen'], ['tischtennisspielen', 'tischtennisspielen'], ['badmintonspielen', 'badmintonspielen'],
    ['den neuen schwierigen Weg fußballspielen', 'fußballspielen'],
    ['einen neuen schwierigen Weg fußballspielen', 'fußballspielen'],
    ['die neuen schwierigen Wege fußballspielen', 'fußballspielen'],
    ['den neuen schwierigen Weg tischtennisspielen', 'tischtennisspielen'],
    ['einen neuen schwierigen Weg tischtennisspielen', 'tischtennisspielen'],
    ['die neuen schwierigen Wege tischtennisspielen', 'tischtennisspielen'],
    ['den neuen schwierigen Weg badmintonspielen', 'badmintonspielen'],
    ['einen neuen schwierigen Weg badmintonspielen', 'badmintonspielen'],
    ['die neuen schwierigen Wege badmintonspielen', 'badmintonspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want, `'${v}' found nothing`);
  // all separable like tennisspielen/eishockeyspielen.
  assert.equal(conjugateGermanVerb('fußballspielen')?.ich, 'spiele fußball');
  assert.equal(conjugateGermanVerb('fußballspielen')?.du, 'spielst fußball');
  assert.equal(conjugateGermanVerb('tischtennisspielen')?.ich, 'spiele tischtennis');
  assert.equal(conjugateGermanVerb('badmintonspielen')?.ich, 'spiele badminton');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg fußballspielen')?.ich, 'spiele fußball');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege tischtennisspielen')?.ich, 'spiele tischtennis');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg badmintonspielen')?.ich, 'spiele badminton');
  assert.ok(searchVerbs('den neuen schwierigen Weg fußballspielen').some((v) => v.infinitive === 'fußballspielen'),
    "search 'den neuen schwierigen Weg fußballspielen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege badmintonspielen').some((v) => v.infinitive === 'badmintonspielen'),
    "search 'die neuen schwierigen Wege badmintonspielen' empty");
});

check('worksheet numeral: الألف والخمسة والستين (1065) definite kin/وخمسة وستين neighbour/والخامس والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والأربعة والستين'), '1064');
  assert.equal(num('الألف وخمسة وستين'), '1065');
  assert.equal(num('الألف وخمس وستين'), '1065');
  assert.equal(num('الألف والخامس والستين'), '1065');
  assert.equal(num('الألف والخامسة والستين'), '1065');
  assert.equal(num('الألف والخمسة والستين'), '1065', "'الألف والخمسة والستين' got no badge");
  assert.equal(num('الألف والخمسة والستون'), '1065');
  assert.equal(num('الألف والخمس والستين'), '1065');
  assert.equal(num('الألف والخمس والستون'), '1065');
  assert.equal(num('مائة وخمسة مليارا ونصف'), '105500000000');
  assert.equal(num('مئة وخمسة مليارا ونصف'), '105500000000');
  assert.equal(num('مائة وخمس مليارا ونصف'), '105500000000');
  assert.equal(num('مائة وخمسة ونصف مليار'), '105500000000');
  assert.equal(num('مئة وخمسة ونصف مليار'), '105500000000');
  assert.equal(num('مايه وخمسة مليارا ونصف'), '105500000000');
  assert.equal(num('einhundertfünfeinhalb Milliarden'), '105500000000');
  assert.equal(num('hundertfünfeinhalb Milliarden'), '105500000000');
  assert.equal(num('einhundertundfünfeinhalb Milliarden'), '105500000000');
  assert.equal(num('hundertundfünfeinhalb Milliarden'), '105500000000');
  assert.equal(num('مائة وخمسة تريليونا'), '105000000000000');
  assert.equal(num('مئة وخمسة تريليونا'), '105000000000000');
  assert.equal(num('مايه وخمسة تريليونا'), '105000000000000');
  assert.equal(num('مائة وخمس تريليونا'), '105000000000000');
  assert.equal(num('einhundertfünf Billionen'), '105000000000000');
  assert.equal(num('hundertfünf Billionen'), '105000000000000');
  assert.equal(num('einhundertundfünf Billionen'), '105000000000000');
  assert.equal(num('hundertundfünf Billionen'), '105000000000000');
  assert.equal(num('١٠٥٫٥ مليار'), '105500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مدارية/orbital copy neighbours, نسخة كونية/cosmic copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set space copy'), 'Set');
  assert.equal(stripCopySuffix('Set orbital copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة كونية)'), 'Set');
  assert.equal(stripCopySuffix('Set [كونية]'), 'Set');
  assert.equal(stripCopySuffix('Set {كونية}'), 'Set');
  assert.equal(stripCopySuffix('Set «كونية»'), 'Set');
  assert.equal(stripCopySuffix('Set (cosmic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الكونية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set - cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Set [cosmic]'), 'Set');
  assert.equal(stripCopySuffix('Set {cosmic}'), 'Set');
  assert.equal(stripCopySuffix('Set «cosmic»'), 'Set');
  assert.equal(stripCopySuffix('Set (cosmic)'), 'Set');
  assert.equal(stripCopySuffix('Set [الكونية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الكونية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الكونية»'), 'Set');
  assert.equal(stripCopySuffix('Set (الكونية)'), 'Set');
  assert.equal(stripCopySuffix('Cosmic Copy lernen'), 'Cosmic Copy lernen');
  assert.equal(stripCopySuffix('نسخة كونية Set'), 'نسخة كونية Set');
});

check('dictation deck: fußballspielen/tischtennisspielen/badmintonspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'fußballspielen', arabic: 'يلعب كرة القدم' },
    { id: '2', german: 'den schwierigen Weg fußballspielen', arabic: 'يلعب كرة القدم في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg fußballspielen', arabic: 'يلعب كرة القدم في الطريق الجديد الصعب' },
    { id: '4', german: 'tischtennisspielen', arabic: 'يلعب تنس الطاولة' },
    { id: '5', german: 'die neuen schwierigen Wege tischtennisspielen', arabic: 'يلعب تنس الطاولة في الطرق الجديدة الصعبة' },
    { id: '6', german: 'badmintonspielen', arabic: 'يلعب الريشة الطائرة' },
    { id: '7', german: 'den neuen schwierigen Weg badmintonspielen', arabic: 'يلعب الريشة الطائرة في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['fußballspielen', 'tischtennisspielen', 'badmintonspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأقرب/nächste + الأبعد/fernste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبعد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die naechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die naechste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die fernste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die fernste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'nächste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die naechste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded nächste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'fernste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die fernste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded fernste+Moeglichkeiten alias broke');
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
