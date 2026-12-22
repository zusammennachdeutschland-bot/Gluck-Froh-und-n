// Review23 ROUND158 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R157: deadline المباح/festerlaubte permutations
// (المسموح/festgestattete neighbours already work, impossible NaN);
// results 225-226 + durations 276-278 + Festerlaubt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 103.5B/103T
// across every duplicated parser (caps kept); verbs walken/sprinten/
// basketballspielen all probed missing bare (skateboarden neighbour
// already works) — fresh, basketballspielen separable, walken/sprinten
// inseparable; two-adjective phrases verbEngine/worksheet/dictation
// twins fresh; numeral الألف والثلاثة والستين (1063) definite kin
// (وثلاثة وستين/والثالث والستين neighbours already work); copy
// نسخة فضائية/space copy + [فضائية] probed already working —
// neighbours, bracketed [space]/{space}/«space»/(space) + definite
// bracket [الفضائية] fresh, leading untouched; grammar
// الأضيق/schmalste + الأرفع/dünnste Arabic/German/Optionen/folded
// Waehle probed already working — neighbours, +Möglichkeiten and
// folded Moeglichkeiten fresh (null before), matching/true-false stay
// partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round158Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد المجاز المسموح';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد مجاز مسموح';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte festbewilligte festgestattete';

check('deadline: موعد التسليم النهائي adjective stack + المباح/festerlaubte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المسموح للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgestattete allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المباح للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المباح للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المباح للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المباح للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مباح لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مباح لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مباح لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مباح لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festerlaubte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festerlaubte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festerlaubte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festerlaubte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festerlaubte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festerlaubte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festerlaubte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festerlaubte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المباح للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festerlaubte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festerlaubte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المباح للتمارين يوم 31.02.2026 23:59`)),
    'impossible المباح stack date rolled over');
});

check('game: مائتان وخمسة وعشرون/مائتان وستة وعشرون إجابة/Festerlaubt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وأربعة وعشرون إجابة صحيحة')?.score, 224);
  assert.equal(score('مائتان وخمسة وعشرون إجابة صحيحة')?.score, 225,
    "'مائتان وخمسة وعشرون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وخمس وعشرون إجابة صحيحة')?.score, 225);
  assert.equal(score('مائتين وخمسة وعشرين إجابة صحيحة')?.score, 225);
  assert.equal(score('مائتين وخمس وعشرين إجابة صحيحة')?.score, 225);
  assert.equal(score('مائتان وستة وعشرون إجابة صحيحة')?.score, 226);
  assert.equal(score('مائتان وست وعشرون إجابة صحيحة')?.score, 226);
  assert.equal(score('مائتين وستة وعشرين إجابة صحيحة')?.score, 226);
  assert.equal(score('مائتين وست وعشرين إجابة صحيحة')?.score, 226);
  assert.equal(score('zweihundertvierundzwanzig richtige Antworten')?.score, 224);
  assert.equal(score('zweihundertfünfundzwanzig richtige Antworten')?.score, 225);
  assert.equal(score('zweihundertundfünfundzwanzig richtige Antworten')?.score, 225);
  assert.equal(score('zweihundertsechsundzwanzig richtige Antworten')?.score, 226);
  assert.equal(score('zweihundertundsechsundzwanzig richtige Antworten')?.score, 226);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وخمسة وسبعون دقيقة'), 16500);
  for (const [forms, want] of [
    [['مائتان وستة وسبعون دقيقة', 'مائتان وست وسبعون دقيقة', 'مائتان وستة وسبعين دقيقة', 'مائتان وست وسبعين دقيقة', 'مائتين وستة وسبعون دقيقة', 'مائتين وستة وسبعين دقيقة'], 16560],
    [['مائتان وسبعة وسبعون دقيقة', 'مائتان وسبع وسبعون دقيقة', 'مائتان وسبعة وسبعين دقيقة', 'مائتان وسبع وسبعين دقيقة', 'مائتين وسبعة وسبعون دقيقة', 'مائتين وسبعة وسبعين دقيقة'], 16620],
    [['مائتان وثمانية وسبعون دقيقة', 'مائتان وثمان وسبعون دقيقة', 'مائتان وثمانية وسبعين دقيقة', 'مائتان وثمان وسبعين دقيقة', 'مائتين وثمانية وسبعون دقيقة', 'مائتين وثمانية وسبعين دقيقة'], 16680],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertfünfundsiebzig Minuten'), 16500);
  assert.equal(dur('zweihundertsechsundsiebzig Minuten'), 16560);
  assert.equal(dur('zweihundertundsechsundsiebzig Minuten'), 16560);
  assert.equal(dur('zweihundertsiebenundsiebzig Minuten'), 16620);
  assert.equal(dur('zweihundertundsiebenundsiebzig Minuten'), 16620);
  assert.equal(dur('zweihundertachtundsiebzig Minuten'), 16680);
  assert.equal(dur('zweihundertundachtundsiebzig Minuten'), 16680);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festgestattet gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festerlaubt gemacht du hast gewonnen', 'Festerlaubt gemacht! Du hast gewonnen', 'Festerlaubt gemacht, du hast bestanden', 'Festerlaubt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festerlaubt gemacht, du hast noch nicht gewonnen', 'Festerlaubt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festerlaubt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festerlaubt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وثلاثة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة واثنان مليارا ونصف', 102500000000],
    ['مائة وثلاثة مليارا ونصف', 103500000000],
    ['مئة وثلاثة مليارا ونصف', 103500000000],
    ['مائة وثلاث مليارا ونصف', 103500000000],
    ['مائة وثلاثة ونصف مليار', 103500000000],
    ['مئة وثلاثة ونصف مليار', 103500000000],
    ['مايه وثلاثة مليارا ونصف', 103500000000],
    ['einhundertdreieinhalb Milliarden', 103500000000],
    ['hundertdreieinhalb Milliarden', 103500000000],
    ['einhundertunddreieinhalb Milliarden', 103500000000],
    ['hundertunddreieinhalb Milliarden', 103500000000],
    ['مائة وثلاثة تريليونا', 103000000000000],
    ['مئة وثلاثة تريليونا', 103000000000000],
    ['مايه وثلاثة تريليونا', 103000000000000],
    ['مائة وثلاث تريليونا', 103000000000000],
    ['einhundertdrei Billionen', 103000000000000],
    ['hundertdrei Billionen', 103000000000000],
    ['einhundertunddrei Billionen', 103000000000000],
    ['hundertunddrei Billionen', 103000000000000],
    ['١٠٢٫٥ مليار', 102500000000],
    ['١٠٣٫٥ مليار', 103500000000],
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

check('verbs: walken/sprinten/basketballspielen bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('skateboarden')?.infinitive, 'skateboarden');
  for (const [v, want] of [
    ['walken', 'walken'],
    ['sprinten', 'sprinten'],
    ['basketballspielen', 'basketballspielen'],
    ['den neuen schwierigen Weg walken', 'walken'],
    ['einen neuen schwierigen Weg walken', 'walken'],
    ['die neuen schwierigen Wege walken', 'walken'],
    ['den neuen schwierigen Weg sprinten', 'sprinten'],
    ['einen neuen schwierigen Weg sprinten', 'sprinten'],
    ['die neuen schwierigen Wege sprinten', 'sprinten'],
    ['den neuen schwierigen Weg basketballspielen', 'basketballspielen'],
    ['einen neuen schwierigen Weg basketballspielen', 'basketballspielen'],
    ['die neuen schwierigen Wege basketballspielen', 'basketballspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // basketballspielen separable like eishockeyspielen; walken/sprinten inseparable.
  assert.equal(conjugateGermanVerb('walken')?.ich, 'walke');
  assert.equal(conjugateGermanVerb('sprinten')?.ich, 'sprinte');
  assert.equal(conjugateGermanVerb('basketballspielen')?.ich, 'spiele basketball');
  assert.equal(conjugateGermanVerb('basketballspielen')?.du, 'spielst basketball');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg walken')?.ich, 'walke');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege sprinten')?.ich, 'sprinte');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg basketballspielen')?.ich, 'spiele basketball');
  assert.ok(searchVerbs('den neuen schwierigen Weg walken').some((v) => v.infinitive === 'walken'),
    "search 'den neuen schwierigen Weg walken' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege basketballspielen').some((v) => v.infinitive === 'basketballspielen'),
    "search 'die neuen schwierigen Wege basketballspielen' empty");
});

check('worksheet numeral: الألف والثلاثة والستين (1063) definite kin/وثلاثة وستين neighbour/والثالث والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والاثنان والستين'), '1062');
  assert.equal(num('الألف وثلاثة وستين'), '1063');
  assert.equal(num('الألف وثلاث وستين'), '1063');
  assert.equal(num('الألف والثالث والستين'), '1063');
  assert.equal(num('الألف والثالثة والستين'), '1063');
  assert.equal(num('الألف والثلاثة والستين'), '1063', "'الألف والثلاثة والستين' got no badge");
  assert.equal(num('الألف والثلاثة والستون'), '1063');
  assert.equal(num('الألف والثلاث والستين'), '1063');
  assert.equal(num('الألف والثلاث والستون'), '1063');
  assert.equal(num('مائة وثلاثة مليارا ونصف'), '103500000000');
  assert.equal(num('مئة وثلاثة مليارا ونصف'), '103500000000');
  assert.equal(num('مائة وثلاث مليارا ونصف'), '103500000000');
  assert.equal(num('مائة وثلاثة ونصف مليار'), '103500000000');
  assert.equal(num('مئة وثلاثة ونصف مليار'), '103500000000');
  assert.equal(num('مايه وثلاثة مليارا ونصف'), '103500000000');
  assert.equal(num('einhundertdreieinhalb Milliarden'), '103500000000');
  assert.equal(num('hundertdreieinhalb Milliarden'), '103500000000');
  assert.equal(num('einhundertunddreieinhalb Milliarden'), '103500000000');
  assert.equal(num('hundertunddreieinhalb Milliarden'), '103500000000');
  assert.equal(num('مائة وثلاثة تريليونا'), '103000000000000');
  assert.equal(num('مئة وثلاثة تريليونا'), '103000000000000');
  assert.equal(num('مايه وثلاثة تريليونا'), '103000000000000');
  assert.equal(num('مائة وثلاث تريليونا'), '103000000000000');
  assert.equal(num('einhundertdrei Billionen'), '103000000000000');
  assert.equal(num('hundertdrei Billionen'), '103000000000000');
  assert.equal(num('einhundertunddrei Billionen'), '103000000000000');
  assert.equal(num('hundertunddrei Billionen'), '103000000000000');
  assert.equal(num('١٠٣٫٥ مليار'), '103500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة جوية/aerial copy neighbours, نسخة فضائية/space copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة بحرية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set marine copy'), 'Set');
  assert.equal(stripCopySuffix('Set aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set space copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة فضائية)'), 'Set');
  assert.equal(stripCopySuffix('Set [فضائية]'), 'Set');
  assert.equal(stripCopySuffix('Set {فضائية}'), 'Set');
  assert.equal(stripCopySuffix('Set «فضائية»'), 'Set');
  assert.equal(stripCopySuffix('Set (space copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الفضائية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set - space copy'), 'Set');
  assert.equal(stripCopySuffix('Set [space]'), 'Set');
  assert.equal(stripCopySuffix('Set {space}'), 'Set');
  assert.equal(stripCopySuffix('Set «space»'), 'Set');
  assert.equal(stripCopySuffix('Set (space)'), 'Set');
  assert.equal(stripCopySuffix('Set [الفضائية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الفضائية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الفضائية»'), 'Set');
  assert.equal(stripCopySuffix('Set (الفضائية)'), 'Set');
  assert.equal(stripCopySuffix('Space Copy lernen'), 'Space Copy lernen');
  assert.equal(stripCopySuffix('نسخة فضائية Set'), 'نسخة فضائية Set');
});

check('dictation deck: walken/sprinten/basketballspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'walken', arabic: 'يمشي رياضياً' },
    { id: '2', german: 'den schwierigen Weg walken', arabic: 'يمشي رياضياً في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg walken', arabic: 'يمشي رياضياً في الطريق الجديد الصعب' },
    { id: '4', german: 'sprinten', arabic: 'يعدو بسرعة' },
    { id: '5', german: 'die neuen schwierigen Wege sprinten', arabic: 'يعدو بسرعة في الطرق الجديدة الصعبة' },
    { id: '6', german: 'basketballspielen', arabic: 'يلعب كرة السلة' },
    { id: '7', german: 'den neuen schwierigen Weg basketballspielen', arabic: 'يلعب كرة السلة في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['walken', 'sprinten', 'basketballspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأضيق/schmalste + الأرفع/dünnste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضيق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرفع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرفع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرفع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرفع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schmalste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schmalste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schmalste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schmalste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dünnste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dünnste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die duennste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die duennste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schmalste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'schmalste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schmalste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded schmalste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die dünnste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'dünnste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die duennste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded dünnste+Moeglichkeiten alias broke');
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
