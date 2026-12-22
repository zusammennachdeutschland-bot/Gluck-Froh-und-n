// Review23 ROUND159 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R158: deadline المأذون/festzugelassene permutations
// (المباح/festerlaubte neighbours already work, impossible NaN);
// results 227-228 + durations 279-281 + Festzugelassen gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 104.5B/104T
// across every duplicated parser (caps kept); verbs volleyballspielen/
// handballspielen/tennisspielen all probed missing bare (basketball-
// spielen neighbour already works) — fresh, all separable; two-adjective
// phrases verbEngine/worksheet/dictation twins fresh; numeral الألف
// والأربعة والستين (1064) definite kin (وأربعة وستين/والرابع والستين
// neighbours already work); copy نسخة مدارية/orbital copy + [مدارية]
// probed already working — neighbours, bracketed [orbital]/{orbital}/
// «orbital»/(orbital) + definite bracket [المدارية] fresh, leading
// untouched; grammar الأعلى/höchste + الأدنى/niedrigste Arabic/German/
// Optionen/folded Waehle probed already working — neighbours,
// +Möglichkeiten and folded Moeglichkeiten fresh (null before),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round159Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد المجاز المسموح المباح';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد مجاز مسموح مباح';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte festbewilligte festgestattete festerlaubte';

check('deadline: موعد التسليم النهائي adjective stack + المأذون/festzugelassene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المباح للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festerlaubte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المأذون للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المأذون للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المأذون للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المأذون للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مأذون لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مأذون لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مأذون لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مأذون لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festzugelassene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festzugelassene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festzugelassene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festzugelassene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festzugelassene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festzugelassene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festzugelassene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festzugelassene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المأذون للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festzugelassene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festzugelassene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المأذون للتمارين يوم 31.02.2026 23:59`)),
    'impossible المأذون stack date rolled over');
});

check('game: مائتان وسبعة وعشرون/مائتان وثمانية وعشرون إجابة/Festzugelassen gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وستة وعشرون إجابة صحيحة')?.score, 226);
  assert.equal(score('مائتان وسبعة وعشرون إجابة صحيحة')?.score, 227,
    "'مائتان وسبعة وعشرون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وسبع وعشرون إجابة صحيحة')?.score, 227);
  assert.equal(score('مائتين وسبعة وعشرين إجابة صحيحة')?.score, 227);
  assert.equal(score('مائتين وسبع وعشرين إجابة صحيحة')?.score, 227);
  assert.equal(score('مائتان وثمانية وعشرون إجابة صحيحة')?.score, 228);
  assert.equal(score('مائتان وثمان وعشرون إجابة صحيحة')?.score, 228);
  assert.equal(score('مائتين وثمانية وعشرين إجابة صحيحة')?.score, 228);
  assert.equal(score('مائتين وثمان وعشرين إجابة صحيحة')?.score, 228);
  assert.equal(score('zweihundertsechsundzwanzig richtige Antworten')?.score, 226);
  assert.equal(score('zweihundertsiebenundzwanzig richtige Antworten')?.score, 227);
  assert.equal(score('zweihundertundsiebenundzwanzig richtige Antworten')?.score, 227);
  assert.equal(score('zweihundertachtundzwanzig richtige Antworten')?.score, 228);
  assert.equal(score('zweihundertundachtundzwanzig richtige Antworten')?.score, 228);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثمانية وسبعون دقيقة'), 16680);
  for (const [forms, want] of [
    [['مائتان وتسعة وسبعون دقيقة', 'مائتان وتسع وسبعون دقيقة', 'مائتان وتسعة وسبعين دقيقة', 'مائتان وتسع وسبعين دقيقة', 'مائتين وتسعة وسبعون دقيقة', 'مائتين وتسعة وسبعين دقيقة'], 16740],
    [['مائتان وثمانون دقيقة', 'مائتان وثمانين دقيقة', 'مائتين وثمانون دقيقة', 'مائتين وثمانين دقيقة'], 16800],
    [['مائتان وواحد وثمانون دقيقة', 'مائتان وواحدة وثمانون دقيقة', 'مائتان وإحدى وثمانون دقيقة', 'مائتان وواحد وثمانين دقيقة', 'مائتين وواحد وثمانون دقيقة', 'مائتين وواحد وثمانين دقيقة'], 16860],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertachtundsiebzig Minuten'), 16680);
  assert.equal(dur('zweihundertneunundsiebzig Minuten'), 16740);
  assert.equal(dur('zweihundertundneunundsiebzig Minuten'), 16740);
  assert.equal(dur('zweihundertachtzig Minuten'), 16800);
  assert.equal(dur('zweihundertundachtzig Minuten'), 16800);
  assert.equal(dur('zweihunderteinundachtzig Minuten'), 16860);
  assert.equal(dur('zweihundertundeinundachtzig Minuten'), 16860);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festerlaubt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festzugelassen gemacht du hast gewonnen', 'Festzugelassen gemacht! Du hast gewonnen', 'Festzugelassen gemacht, du hast bestanden', 'Festzugelassen gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festzugelassen gemacht, du hast noch nicht gewonnen', 'Festzugelassen gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festzugelassen gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festzugelassen gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وأربعة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وثلاثة مليارا ونصف', 103500000000],
    ['مائة وأربعة مليارا ونصف', 104500000000],
    ['مئة وأربعة مليارا ونصف', 104500000000],
    ['مائة وأربع مليارا ونصف', 104500000000],
    ['مائة وأربعة ونصف مليار', 104500000000],
    ['مئة وأربعة ونصف مليار', 104500000000],
    ['مايه وأربعة مليارا ونصف', 104500000000],
    ['einhundertviereinhalb Milliarden', 104500000000],
    ['hundertviereinhalb Milliarden', 104500000000],
    ['einhundertundviereinhalb Milliarden', 104500000000],
    ['hundertundviereinhalb Milliarden', 104500000000],
    ['مائة وأربعة تريليونا', 104000000000000],
    ['مئة وأربعة تريليونا', 104000000000000],
    ['مايه وأربعة تريليونا', 104000000000000],
    ['مائة وأربع تريليونا', 104000000000000],
    ['einhundertvier Billionen', 104000000000000],
    ['hundertvier Billionen', 104000000000000],
    ['einhundertundvier Billionen', 104000000000000],
    ['hundertundvier Billionen', 104000000000000],
    ['١٠٣٫٥ مليار', 103500000000],
    ['١٠٤٫٥ مليار', 104500000000],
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

check('verbs: volleyballspielen/handballspielen/tennisspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('basketballspielen')?.infinitive, 'basketballspielen');
  for (const [v, want] of [
    ['volleyballspielen', 'volleyballspielen'], ['handballspielen', 'handballspielen'], ['tennisspielen', 'tennisspielen'],
    ['den neuen schwierigen Weg volleyballspielen', 'volleyballspielen'],
    ['einen neuen schwierigen Weg volleyballspielen', 'volleyballspielen'],
    ['die neuen schwierigen Wege volleyballspielen', 'volleyballspielen'],
    ['den neuen schwierigen Weg handballspielen', 'handballspielen'],
    ['einen neuen schwierigen Weg handballspielen', 'handballspielen'],
    ['die neuen schwierigen Wege handballspielen', 'handballspielen'],
    ['den neuen schwierigen Weg tennisspielen', 'tennisspielen'],
    ['einen neuen schwierigen Weg tennisspielen', 'tennisspielen'],
    ['die neuen schwierigen Wege tennisspielen', 'tennisspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want, `'${v}' found nothing`);
  // all separable like basketballspielen/eishockeyspielen.
  assert.equal(conjugateGermanVerb('volleyballspielen')?.ich, 'spiele volleyball');
  assert.equal(conjugateGermanVerb('volleyballspielen')?.du, 'spielst volleyball');
  assert.equal(conjugateGermanVerb('handballspielen')?.ich, 'spiele handball');
  assert.equal(conjugateGermanVerb('tennisspielen')?.ich, 'spiele tennis');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg volleyballspielen')?.ich, 'spiele volleyball');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege handballspielen')?.ich, 'spiele handball');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg tennisspielen')?.ich, 'spiele tennis');
  assert.ok(searchVerbs('den neuen schwierigen Weg volleyballspielen').some((v) => v.infinitive === 'volleyballspielen'),
    "search 'den neuen schwierigen Weg volleyballspielen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege tennisspielen').some((v) => v.infinitive === 'tennisspielen'),
    "search 'die neuen schwierigen Wege tennisspielen' empty");
});

check('worksheet numeral: الألف والأربعة والستين (1064) definite kin/وأربعة وستين neighbour/والرابع والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثلاثة والستين'), '1063');
  assert.equal(num('الألف وأربعة وستين'), '1064');
  assert.equal(num('الألف وأربع وستين'), '1064');
  assert.equal(num('الألف والرابع والستين'), '1064');
  assert.equal(num('الألف والرابعة والستين'), '1064');
  assert.equal(num('الألف والأربعة والستين'), '1064', "'الألف والأربعة والستين' got no badge");
  assert.equal(num('الألف والأربعة والستون'), '1064');
  assert.equal(num('الألف والأربع والستين'), '1064');
  assert.equal(num('الألف والأربع والستون'), '1064');
  assert.equal(num('مائة وأربعة مليارا ونصف'), '104500000000');
  assert.equal(num('مئة وأربعة مليارا ونصف'), '104500000000');
  assert.equal(num('مائة وأربع مليارا ونصف'), '104500000000');
  assert.equal(num('مائة وأربعة ونصف مليار'), '104500000000');
  assert.equal(num('مئة وأربعة ونصف مليار'), '104500000000');
  assert.equal(num('مايه وأربعة مليارا ونصف'), '104500000000');
  assert.equal(num('einhundertviereinhalb Milliarden'), '104500000000');
  assert.equal(num('hundertviereinhalb Milliarden'), '104500000000');
  assert.equal(num('einhundertundviereinhalb Milliarden'), '104500000000');
  assert.equal(num('hundertundviereinhalb Milliarden'), '104500000000');
  assert.equal(num('مائة وأربعة تريليونا'), '104000000000000');
  assert.equal(num('مئة وأربعة تريليونا'), '104000000000000');
  assert.equal(num('مايه وأربعة تريليونا'), '104000000000000');
  assert.equal(num('مائة وأربع تريليونا'), '104000000000000');
  assert.equal(num('einhundertvier Billionen'), '104000000000000');
  assert.equal(num('hundertvier Billionen'), '104000000000000');
  assert.equal(num('einhundertundvier Billionen'), '104000000000000');
  assert.equal(num('hundertundvier Billionen'), '104000000000000');
  assert.equal(num('١٠٤٫٥ مليار'), '104500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة فضائية/space copy neighbours, نسخة مدارية/orbital copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set space copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set orbital copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مدارية)'), 'Set');
  assert.equal(stripCopySuffix('Set [مدارية]'), 'Set');
  assert.equal(stripCopySuffix('Set {مدارية}'), 'Set');
  assert.equal(stripCopySuffix('Set «مدارية»'), 'Set');
  assert.equal(stripCopySuffix('Set (orbital copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المدارية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set - orbital copy'), 'Set');
  assert.equal(stripCopySuffix('Set [orbital]'), 'Set');
  assert.equal(stripCopySuffix('Set {orbital}'), 'Set');
  assert.equal(stripCopySuffix('Set «orbital»'), 'Set');
  assert.equal(stripCopySuffix('Set (orbital)'), 'Set');
  assert.equal(stripCopySuffix('Set [المدارية]'), 'Set');
  assert.equal(stripCopySuffix('Set {المدارية}'), 'Set');
  assert.equal(stripCopySuffix('Set «المدارية»'), 'Set');
  assert.equal(stripCopySuffix('Set (المدارية)'), 'Set');
  assert.equal(stripCopySuffix('Orbital Copy lernen'), 'Orbital Copy lernen');
  assert.equal(stripCopySuffix('نسخة مدارية Set'), 'نسخة مدارية Set');
});

check('dictation deck: volleyballspielen/handballspielen/tennisspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'volleyballspielen', arabic: 'يلعب الكرة الطائرة' },
    { id: '2', german: 'den schwierigen Weg volleyballspielen', arabic: 'يلعب الكرة الطائرة في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg volleyballspielen', arabic: 'يلعب الكرة الطائرة في الطريق الجديد الصعب' },
    { id: '4', german: 'handballspielen', arabic: 'يلعب كرة اليد' },
    { id: '5', german: 'die neuen schwierigen Wege handballspielen', arabic: 'يلعب كرة اليد في الطرق الجديدة الصعبة' },
    { id: '6', german: 'tennisspielen', arabic: 'يلعب التنس' },
    { id: '7', german: 'den neuen schwierigen Weg tennisspielen', arabic: 'يلعب التنس في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['volleyballspielen', 'handballspielen', 'tennisspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأعلى/höchste + الأدنى/niedrigste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعلى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعلى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعلى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعلى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدنى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدنى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدنى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدنى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die höchste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die höchste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die hoechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die hoechste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die niedrigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die niedrigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die niedrigste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die niedrigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die höchste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'höchste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die hoechste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded höchste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die niedrigste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'niedrigste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die niedrigste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded niedrigste+Moeglichkeiten alias broke');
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
