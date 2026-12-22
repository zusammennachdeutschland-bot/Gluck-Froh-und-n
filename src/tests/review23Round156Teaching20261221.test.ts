// Review23 ROUND156 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R155: deadline المجاز/festbewilligte permutations
// (المعتمد/festgenehmigte neighbours already work, impossible NaN);
// results 221-222 + durations 270-272 + Festbewilligt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 101.5B/101T
// across every duplicated parser (caps kept); verbs longboarden/
// mountainbiken/rodeln all probed missing bare from the library
// (bowlen neighbour already works) — fresh, all inseparable;
// two-adjective phrases verbEngine/worksheet/dictation twins fresh;
// numeral الألف والواحد والستين (1061) definite-oblique kin
// (والواحد والستون/والحادي والستين neighbours already work); copy
// نسخة بحرية/marine copy probed already working in main lists —
// neighbours, bracketed [marine]/{marine}/«marine»/(marine) +
// definite bracket [البحرية] fresh, leading untouched;
// grammar الأخف/leichteste + الأثقل/schwerste Arabic/German/Optionen/
// folded Waehle probed already working — neighbours,
// +Möglichkeiten and folded Moeglichkeiten fresh (null before),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round156Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد المعتمد';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد معتمد';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte festgenehmigte';

check('deadline: موعد التسليم النهائي adjective stack + المجاز/festbewilligte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المعتمد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgenehmigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المجاز للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المجاز للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المجاز للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المجاز للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مجاز لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مجاز لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مجاز لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مجاز لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festbewilligte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festbewilligte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festbewilligte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festbewilligte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festbewilligte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festbewilligte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festbewilligte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festbewilligte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المجاز للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festbewilligte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festbewilligte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المجاز للتمارين يوم 31.02.2026 23:59`)),
    'impossible المجاز stack date rolled over');
});

check('game: مائتان وواحد وعشرون/مائتان واثنان وعشرون إجابة/Festbewilligt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وعشرون إجابة صحيحة')?.score, 220);
  assert.equal(score('مائتان وواحد وعشرون إجابة صحيحة')?.score, 221,
    "'مائتان وواحد وعشرون إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وواحدة وعشرون إجابة صحيحة')?.score, 221);
  assert.equal(score('مائتان وإحدى وعشرون إجابة صحيحة')?.score, 221);
  assert.equal(score('مائتين وواحد وعشرين إجابة صحيحة')?.score, 221);
  assert.equal(score('مائتين وواحدة وعشرين إجابة صحيحة')?.score, 221);
  assert.equal(score('مائتان واثنان وعشرون إجابة صحيحة')?.score, 222);
  assert.equal(score('مائتان واثنتان وعشرون إجابة صحيحة')?.score, 222);
  assert.equal(score('مائتين واثنين وعشرين إجابة صحيحة')?.score, 222);
  assert.equal(score('مائتين واثنتين وعشرين إجابة صحيحة')?.score, 222);
  assert.equal(score('zweihundertzwanzig richtige Antworten')?.score, 220);
  assert.equal(score('zweihunderteinundzwanzig richtige Antworten')?.score, 221);
  assert.equal(score('zweihundertundeinundzwanzig richtige Antworten')?.score, 221);
  assert.equal(score('zweihundertzweiundzwanzig richtige Antworten')?.score, 222);
  assert.equal(score('zweihundertundzweiundzwanzig richtige Antworten')?.score, 222);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وتسعة وستون دقيقة'), 16140);
  for (const [forms, want] of [
    [['مائتان وسبعون دقيقة', 'مائتان وسبعين دقيقة', 'مائتين وسبعون دقيقة', 'مائتين وسبعين دقيقة'], 16200],
    [['مائتان وواحد وسبعون دقيقة', 'مائتان وواحدة وسبعون دقيقة', 'مائتان وإحدى وسبعون دقيقة', 'مائتان وواحد وسبعين دقيقة', 'مائتين وواحد وسبعون دقيقة', 'مائتين وواحد وسبعين دقيقة'], 16260],
    [['مائتان واثنان وسبعون دقيقة', 'مائتان واثنتان وسبعون دقيقة', 'مائتان واثنين وسبعين دقيقة', 'مائتان واثنتين وسبعين دقيقة', 'مائتين واثنان وسبعون دقيقة', 'مائتين واثنين وسبعين دقيقة'], 16320],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertneunundsechzig Minuten'), 16140);
  assert.equal(dur('zweihundertsiebzig Minuten'), 16200);
  assert.equal(dur('zweihundertundsiebzig Minuten'), 16200);
  assert.equal(dur('zweihunderteinundsiebzig Minuten'), 16260);
  assert.equal(dur('zweihundertundeinundsiebzig Minuten'), 16260);
  assert.equal(dur('zweihundertzweiundsiebzig Minuten'), 16320);
  assert.equal(dur('zweihundertundzweiundsiebzig Minuten'), 16320);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festgenehmigt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festbewilligt gemacht du hast gewonnen', 'Festbewilligt gemacht! Du hast gewonnen', 'Festbewilligt gemacht, du hast bestanden', 'Festbewilligt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festbewilligt gemacht, du hast noch nicht gewonnen', 'Festbewilligt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festbewilligt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festbewilligt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة وواحد مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['مائة مليارا ونصف', 100500000000],
    ['مائة وواحد مليارا ونصف', 101500000000],
    ['مئة وواحد مليارا ونصف', 101500000000],
    ['مائة وواحد ونصف مليار', 101500000000],
    ['مئة وواحد ونصف مليار', 101500000000],
    ['مايه وواحد مليارا ونصف', 101500000000],
    ['einhunderteineinhalb Milliarden', 101500000000],
    ['hunderteineinhalb Milliarden', 101500000000],
    ['مائة وواحد تريليونا', 101000000000000],
    ['مئة وواحد تريليونا', 101000000000000],
    ['مايه وواحد تريليونا', 101000000000000],
    ['einhunderteins Billionen', 101000000000000],
    ['hunderteins Billionen', 101000000000000],
    ['einhundertundeins Billionen', 101000000000000],
    ['hundertundeins Billionen', 101000000000000],
    ['١٠٠٫٥ مليار', 100500000000],
    ['١٠١٫٥ مليار', 101500000000],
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

check('verbs: longboarden/mountainbiken/rodeln bare fresh, two-adjective phrases fresh', () => {
  for (const [v, want] of [
    ['longboarden', 'longboarden'],
    ['mountainbiken', 'mountainbiken'],
    ['rodeln', 'rodeln'],
    ['den neuen schwierigen Weg longboarden', 'longboarden'],
    ['einen neuen schwierigen Weg longboarden', 'longboarden'],
    ['die neuen schwierigen Wege longboarden', 'longboarden'],
    ['den neuen schwierigen Weg mountainbiken', 'mountainbiken'],
    ['einen neuen schwierigen Weg mountainbiken', 'mountainbiken'],
    ['die neuen schwierigen Wege mountainbiken', 'mountainbiken'],
    ['den neuen schwierigen Weg rodeln', 'rodeln'],
    ['einen neuen schwierigen Weg rodeln', 'rodeln'],
    ['die neuen schwierigen Wege rodeln', 'rodeln'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // longboarden/mountainbiken/rodeln all inseparable.
  assert.equal(conjugateGermanVerb('longboarden')?.ich, 'longboarde');
  assert.equal(conjugateGermanVerb('mountainbiken')?.ich, 'mountainbike');
  assert.equal(conjugateGermanVerb('rodeln')?.ich, 'rodle');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg longboarden')?.ich, 'longboarde');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege mountainbiken')?.ich, 'mountainbike');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg rodeln')?.ich, 'rodle');
  assert.ok(searchVerbs('den neuen schwierigen Weg longboarden').some((v) => v.infinitive === 'longboarden'),
    "search 'den neuen schwierigen Weg longboarden' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege rodeln').some((v) => v.infinitive === 'rodeln'),
    "search 'die neuen schwierigen Wege rodeln' empty");
});

check('worksheet numeral: الألف والواحد والستين (1061) definite-oblique kin/والواحد والستون neighbour/والحادي والستين neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والستين'), '1060');
  assert.equal(num('الألف والواحد والستون'), '1061');
  assert.equal(num('الألف وواحد وستين'), '1061');
  assert.equal(num('الألف وواحد وستون'), '1061');
  assert.equal(num('الألف والحادي والستين'), '1061');
  assert.equal(num('الألف والواحد والستين'), '1061', "'الألف والواحد والستين' got no badge");
  assert.equal(num('الألف والواحدة والستين'), '1061');
  assert.equal(num('الألف والواحدة والستون'), '1061');
  assert.equal(num('مائة وواحد مليارا ونصف'), '101500000000');
  assert.equal(num('مئة وواحد مليارا ونصف'), '101500000000');
  assert.equal(num('مائة وواحد ونصف مليار'), '101500000000');
  assert.equal(num('مئة وواحد ونصف مليار'), '101500000000');
  assert.equal(num('مايه وواحد مليارا ونصف'), '101500000000');
  assert.equal(num('einhunderteineinhalb Milliarden'), '101500000000');
  assert.equal(num('hunderteineinhalb Milliarden'), '101500000000');
  assert.equal(num('مائة وواحد تريليونا'), '101000000000000');
  assert.equal(num('مئة وواحد تريليونا'), '101000000000000');
  assert.equal(num('مايه وواحد تريليونا'), '101000000000000');
  assert.equal(num('einhunderteins Billionen'), '101000000000000');
  assert.equal(num('hunderteins Billionen'), '101000000000000');
  assert.equal(num('einhundertundeins Billionen'), '101000000000000');
  assert.equal(num('hundertundeins Billionen'), '101000000000000');
  assert.equal(num('١٠١٫٥ مليار'), '101500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة أرضية/terrestrial copy neighbours, نسخة بحرية/marine copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة قمرية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set lunar copy'), 'Set');
  assert.equal(stripCopySuffix('Set terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بحرية'), 'Set');
  assert.equal(stripCopySuffix('Set marine copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة بحرية)'), 'Set');
  assert.equal(stripCopySuffix('Set [بحرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {بحرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «بحرية»'), 'Set');
  assert.equal(stripCopySuffix('Set (marine copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة البحرية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة بحرية'), 'Set');
  assert.equal(stripCopySuffix('Set - marine copy'), 'Set');
  assert.equal(stripCopySuffix('Set [marine]'), 'Set');
  assert.equal(stripCopySuffix('Set {marine}'), 'Set');
  assert.equal(stripCopySuffix('Set «marine»'), 'Set');
  assert.equal(stripCopySuffix('Set (marine)'), 'Set');
  assert.equal(stripCopySuffix('Set [البحرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {البحرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «البحرية»'), 'Set');
  assert.equal(stripCopySuffix('Marine Copy lernen'), 'Marine Copy lernen');
  assert.equal(stripCopySuffix('نسخة بحرية Set'), 'نسخة بحرية Set');
});

check('dictation deck: longboarden/mountainbiken/rodeln two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'longboarden', arabic: 'يتزلج بلوح طويل' },
    { id: '2', german: 'den schwierigen Weg longboarden', arabic: 'يتزلج بلوح طويل في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg longboarden', arabic: 'يتزلج بلوح طويل في الطريق الجديد الصعب' },
    { id: '4', german: 'mountainbiken', arabic: 'يركب الدراجة الجبلية' },
    { id: '5', german: 'die neuen schwierigen Wege mountainbiken', arabic: 'يركب الدراجة الجبلية في الطرق الجديدة الصعبة' },
    { id: '6', german: 'rodeln', arabic: 'يتزلج بالمزلجة' },
    { id: '7', german: 'den neuen schwierigen Weg rodeln', arabic: 'يتزلج بالمزلجة في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['longboarden', 'mountainbiken', 'rodeln'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأخف/leichteste + الأثقل/schwerste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأخف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأخف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأثقل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأثقل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأثقل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأثقل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die leichteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die leichteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwerste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwerste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwerste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwerste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'leichteste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die leichteste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded leichteste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwerste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'schwerste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwerste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded schwerste+Moeglichkeiten alias broke');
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
