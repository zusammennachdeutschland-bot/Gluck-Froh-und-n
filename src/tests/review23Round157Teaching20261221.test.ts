// Review23 ROUND157 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R156: deadline المسموح/festgestattete permutations
// (المجاز/festbewilligte neighbours already work, impossible NaN);
// results 223-224 + durations 273-275 + Festgestattet gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 102.5B/102T
// across every duplicated parser (caps kept); verbs rollschuhlaufen
// probed missing bare + conjugated inseparable-regular (schlittschuh-
// laufen neighbour already separable) — fresh separable, + kicken/
// dribbeln probed missing bare, inseparable; two-adjective phrases
// verbEngine/worksheet/dictation twins fresh; numeral الألف والاثنان
// والستين (1062) definite kin (واثنان وستين/والثاني والستين neighbours
// already work); copy نسخة جوية/aerial copy + [جوية] probed already
// working — neighbours, bracketed [aerial]/{aerial}/«aerial»/(aerial)
// + definite bracket [الجوية] fresh, leading untouched; grammar
// الأعرض/breiteste + الأسمك/dickste Arabic/German/Optionen/folded
// Waehle probed already working — neighbours, +Möglichkeiten and
// folded Moeglichkeiten fresh (null before), matching/true-false stay
// partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round157Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد المجاز';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد مجاز';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte festbewilligte';

check('deadline: موعد التسليم النهائي adjective stack + المسموح/festgestattete permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المجاز للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festbewilligte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المسموح للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المسموح للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المسموح للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المسموح للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مسموح لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مسموح لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مسموح لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مسموح لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgestattete Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgestattete Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgestattete Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgestattete allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgestattete Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgestattete Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgestattete Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgestattete Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المسموح للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgestattete Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgestattete date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المسموح للتمارين يوم 31.02.2026 23:59`)),
    'impossible المسموح stack date rolled over');
});

check('game: مائتان وثلاثة وعشرون/مائتان وأربعة وعشرون إجابة/Festgestattet gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان واثنان وعشرون إجابة صحيحة')?.score, 222);
  assert.equal(score('مائتان وثلاثة وعشرون إجابة صحيحة')?.score, 223,
    "'مائتان وثلاثة وعشرون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وثلاث وعشرون إجابة صحيحة')?.score, 223);
  assert.equal(score('مائتين وثلاثة وعشرين إجابة صحيحة')?.score, 223);
  assert.equal(score('مائتين وثلاث وعشرين إجابة صحيحة')?.score, 223);
  assert.equal(score('مائتان وأربعة وعشرون إجابة صحيحة')?.score, 224);
  assert.equal(score('مائتان وأربع وعشرون إجابة صحيحة')?.score, 224);
  assert.equal(score('مائتين وأربعة وعشرين إجابة صحيحة')?.score, 224);
  assert.equal(score('مائتين وأربع وعشرين إجابة صحيحة')?.score, 224);
  assert.equal(score('zweihundertzweiundzwanzig richtige Antworten')?.score, 222);
  assert.equal(score('zweihundertdreiundzwanzig richtige Antworten')?.score, 223);
  assert.equal(score('zweihundertunddreiundzwanzig richtige Antworten')?.score, 223);
  assert.equal(score('zweihundertvierundzwanzig richtige Antworten')?.score, 224);
  assert.equal(score('zweihundertundvierundzwanzig richtige Antworten')?.score, 224);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان واثنان وسبعون دقيقة'), 16320);
  for (const [forms, want] of [
    [['مائتان وثلاثة وسبعون دقيقة', 'مائتان وثلاث وسبعون دقيقة', 'مائتان وثلاثة وسبعين دقيقة', 'مائتان وثلاث وسبعين دقيقة', 'مائتين وثلاثة وسبعون دقيقة', 'مائتين وثلاثة وسبعين دقيقة'], 16380],
    [['مائتان وأربعة وسبعون دقيقة', 'مائتان وأربع وسبعون دقيقة', 'مائتان وأربعة وسبعين دقيقة', 'مائتان وأربع وسبعين دقيقة', 'مائتين وأربعة وسبعون دقيقة', 'مائتين وأربعة وسبعين دقيقة'], 16440],
    [['مائتان وخمسة وسبعون دقيقة', 'مائتان وخمس وسبعون دقيقة', 'مائتان وخمسة وسبعين دقيقة', 'مائتان وخمس وسبعين دقيقة', 'مائتين وخمسة وسبعون دقيقة', 'مائتين وخمسة وسبعين دقيقة'], 16500],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertzweiundsiebzig Minuten'), 16320);
  assert.equal(dur('zweihundertdreiundsiebzig Minuten'), 16380);
  assert.equal(dur('zweihundertunddreiundsiebzig Minuten'), 16380);
  assert.equal(dur('zweihundertvierundsiebzig Minuten'), 16440);
  assert.equal(dur('zweihundertundvierundsiebzig Minuten'), 16440);
  assert.equal(dur('zweihundertfünfundsiebzig Minuten'), 16500);
  assert.equal(dur('zweihundertundfünfundsiebzig Minuten'), 16500);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festbewilligt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festgestattet gemacht du hast gewonnen', 'Festgestattet gemacht! Du hast gewonnen', 'Festgestattet gemacht, du hast bestanden', 'Festgestattet gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgestattet gemacht, du hast noch nicht gewonnen', 'Festgestattet gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgestattet gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgestattet gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة واثنان مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة وواحد مليارا ونصف', 101500000000],
    ['مائة واثنان مليارا ونصف', 102500000000],
    ['مئة واثنان مليارا ونصف', 102500000000],
    ['مائة واثنين مليارا ونصف', 102500000000],
    ['مائة واثنتان مليارا ونصف', 102500000000],
    ['مائة واثنان ونصف مليار', 102500000000],
    ['مئة واثنان ونصف مليار', 102500000000],
    ['مايه واثنان مليارا ونصف', 102500000000],
    ['einhundertzweieinhalb Milliarden', 102500000000],
    ['hundertzweieinhalb Milliarden', 102500000000],
    ['einhundertundzweieinhalb Milliarden', 102500000000],
    ['hundertundzweieinhalb Milliarden', 102500000000],
    ['مائة واثنان تريليونا', 102000000000000],
    ['مئة واثنان تريليونا', 102000000000000],
    ['مايه واثنان تريليونا', 102000000000000],
    ['مائة واثنين تريليونا', 102000000000000],
    ['einhundertzwei Billionen', 102000000000000],
    ['hundertzwei Billionen', 102000000000000],
    ['einhundertundzwei Billionen', 102000000000000],
    ['hundertundzwei Billionen', 102000000000000],
    ['١٠١٫٥ مليار', 101500000000],
    ['١٠٢٫٥ مليار', 102500000000],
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

check('verbs: rollschuhlaufen separable bare fresh, kicken/dribbeln bare fresh, two-adjective phrases fresh', () => {
  assert.equal(getVerbByInfinitive('schlittschuhlaufen')?.infinitive, 'schlittschuhlaufen');
  assert.equal(conjugateGermanVerb('schlittschuhlaufen')?.ich, 'laufe schlittschuh');
  for (const [v, want] of [
    ['rollschuhlaufen', 'rollschuhlaufen'],
    ['kicken', 'kicken'],
    ['dribbeln', 'dribbeln'],
    ['den neuen schwierigen Weg rollschuhlaufen', 'rollschuhlaufen'],
    ['einen neuen schwierigen Weg rollschuhlaufen', 'rollschuhlaufen'],
    ['die neuen schwierigen Wege rollschuhlaufen', 'rollschuhlaufen'],
    ['den neuen schwierigen Weg kicken', 'kicken'],
    ['einen neuen schwierigen Weg kicken', 'kicken'],
    ['die neuen schwierigen Wege kicken', 'kicken'],
    ['den neuen schwierigen Weg dribbeln', 'dribbeln'],
    ['einen neuen schwierigen Weg dribbeln', 'dribbeln'],
    ['die neuen schwierigen Wege dribbeln', 'dribbeln'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // rollschuhlaufen separable like schlittschuhlaufen/eislaufen;
  // kicken/dribbeln inseparable.
  assert.equal(conjugateGermanVerb('rollschuhlaufen')?.ich, 'laufe rollschuh');
  assert.equal(conjugateGermanVerb('rollschuhlaufen')?.du, 'läufst rollschuh');
  assert.equal(conjugateGermanVerb('rollschuhlaufen')?.er_sie_es, 'läuft rollschuh');
  assert.equal(conjugateGermanVerb('kicken')?.ich, 'kicke');
  assert.equal(conjugateGermanVerb('dribbeln')?.ich, 'dribble');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg rollschuhlaufen')?.ich, 'laufe rollschuh');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege kicken')?.ich, 'kicke');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg dribbeln')?.ich, 'dribble');
  assert.ok(searchVerbs('den neuen schwierigen Weg rollschuhlaufen').some((v) => v.infinitive === 'rollschuhlaufen'),
    "search 'den neuen schwierigen Weg rollschuhlaufen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege dribbeln').some((v) => v.infinitive === 'dribbeln'),
    "search 'die neuen schwierigen Wege dribbeln' empty");
});

check('worksheet numeral: الألف والاثنان والستين (1062) definite kin/واثنان وستين neighbour/والثاني والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والواحد والستين'), '1061');
  assert.equal(num('الألف واثنان وستين'), '1062');
  assert.equal(num('الألف واثنين وستين'), '1062');
  assert.equal(num('الألف والثاني والستين'), '1062');
  assert.equal(num('الألف والثانية والستين'), '1062');
  assert.equal(num('الألف والاثنان والستين'), '1062', "'الألف والاثنان والستين' got no badge");
  assert.equal(num('الألف والاثنان والستون'), '1062');
  assert.equal(num('الألف والاثنين والستين'), '1062');
  assert.equal(num('الألف والاثنتان والستين'), '1062');
  assert.equal(num('الألف والاثنتان والستون'), '1062');
  assert.equal(num('الألف والاثنتين والستين'), '1062');
  assert.equal(num('مائة واثنان مليارا ونصف'), '102500000000');
  assert.equal(num('مئة واثنان مليارا ونصف'), '102500000000');
  assert.equal(num('مائة واثنين مليارا ونصف'), '102500000000');
  assert.equal(num('مائة واثنتان مليارا ونصف'), '102500000000');
  assert.equal(num('مائة واثنان ونصف مليار'), '102500000000');
  assert.equal(num('مئة واثنان ونصف مليار'), '102500000000');
  assert.equal(num('مايه واثنان مليارا ونصف'), '102500000000');
  assert.equal(num('einhundertzweieinhalb Milliarden'), '102500000000');
  assert.equal(num('hundertzweieinhalb Milliarden'), '102500000000');
  assert.equal(num('einhundertundzweieinhalb Milliarden'), '102500000000');
  assert.equal(num('hundertundzweieinhalb Milliarden'), '102500000000');
  assert.equal(num('مائة واثنان تريليونا'), '102000000000000');
  assert.equal(num('مئة واثنان تريليونا'), '102000000000000');
  assert.equal(num('مايه واثنان تريليونا'), '102000000000000');
  assert.equal(num('مائة واثنين تريليونا'), '102000000000000');
  assert.equal(num('einhundertzwei Billionen'), '102000000000000');
  assert.equal(num('hundertzwei Billionen'), '102000000000000');
  assert.equal(num('einhundertundzwei Billionen'), '102000000000000');
  assert.equal(num('hundertundzwei Billionen'), '102000000000000');
  assert.equal(num('١٠٢٫٥ مليار'), '102500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة بحرية/marine copy neighbours, نسخة جوية/aerial copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بحرية'), 'Set');
  assert.equal(stripCopySuffix('Set terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Set marine copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة جوية)'), 'Set');
  assert.equal(stripCopySuffix('Set [جوية]'), 'Set');
  assert.equal(stripCopySuffix('Set {جوية}'), 'Set');
  assert.equal(stripCopySuffix('Set «جوية»'), 'Set');
  assert.equal(stripCopySuffix('Set (aerial copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الجوية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set - aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set [aerial]'), 'Set');
  assert.equal(stripCopySuffix('Set {aerial}'), 'Set');
  assert.equal(stripCopySuffix('Set «aerial»'), 'Set');
  assert.equal(stripCopySuffix('Set (aerial)'), 'Set');
  assert.equal(stripCopySuffix('Set [الجوية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الجوية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الجوية»'), 'Set');
  assert.equal(stripCopySuffix('Set (الجوية)'), 'Set');
  assert.equal(stripCopySuffix('Aerial Copy lernen'), 'Aerial Copy lernen');
  assert.equal(stripCopySuffix('نسخة جوية Set'), 'نسخة جوية Set');
});

check('dictation deck: rollschuhlaufen/kicken/dribbeln two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'rollschuhlaufen', arabic: 'يتزلج بالزلاجات ذات العجلات' },
    { id: '2', german: 'den schwierigen Weg rollschuhlaufen', arabic: 'يتزلج بالزلاجات في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg rollschuhlaufen', arabic: 'يتزلج بالزلاجات في الطريق الجديد الصعب' },
    { id: '4', german: 'kicken', arabic: 'يركل الكرة' },
    { id: '5', german: 'die neuen schwierigen Wege kicken', arabic: 'يركل الكرة في الطرق الجديدة الصعبة' },
    { id: '6', german: 'dribbeln', arabic: 'يراوغ بالكرة' },
    { id: '7', german: 'den neuen schwierigen Weg dribbeln', arabic: 'يراوغ بالكرة في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['rollschuhlaufen', 'kicken', 'dribbeln'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأعرض/breiteste + الأسمك/dickste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعرض من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعرض من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعرض من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعرض من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسمك من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسمك من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسمك من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسمك من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die breiteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die breiteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die breiteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die breiteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dickste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dickste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die dickste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die dickste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die breiteste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'breiteste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die breiteste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded breiteste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die dickste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'dickste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die dickste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded dickste+Moeglichkeiten alias broke');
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
