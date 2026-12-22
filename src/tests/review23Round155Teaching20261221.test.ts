// Review23 ROUND155 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R154: deadline المعتمد/festgenehmigte permutations
// (المؤكد/festbestätigte neighbours already work, impossible NaN);
// results 219-220 + durations 267-269 + Festgenehmigt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 100.5B/100T
// across every duplicated parser (caps kept); verbs schnorcheln/
// bouldern/bowlen all probed missing bare from the library
// (windsurfen neighbour already works) — fresh, all inseparable;
// two-adjective phrases verbEngine/worksheet/dictation twins fresh;
// numeral الألف والستين (1060) definite-oblique kin
// (والستون/hunderttausendstes neighbours already work); copy
// نسخة أرضية/terrestrial copy probed already working in main lists —
// neighbours, bracketed [terrestrial]/{terrestrial}/«terrestrial»/
// (terrestrial) + definite bracket [الأرضية] fresh, leading untouched;
// grammar الألين/weichste + الأقسى/härteste Arabic/German/Optionen/
// folded Waehle probed already working — neighbours,
// +Möglichkeiten and folded Moeglichkeiten fresh (null before),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round155Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق المؤكد';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق مؤكد';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte festbestätigte';

check('deadline: موعد التسليم النهائي adjective stack + المعتمد/festgenehmigte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المؤكد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festbestätigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المعتمد للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المعتمد للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المعتمد للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المعتمد للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} معتمد لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} معتمد لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} معتمد لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي معتمد لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgenehmigte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgenehmigte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgenehmigte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgenehmigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgenehmigte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgenehmigte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgenehmigte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgenehmigte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المعتمد للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgenehmigte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgenehmigte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المعتمد للتمارين يوم 31.02.2026 23:59`)),
    'impossible المعتمد stack date rolled over');
});

check('game: مائتان وتسعة عشر/مائتان وعشرون إجابة/Festgenehmigt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وثمانية عشر إجابة صحيحة')?.score, 218);
  assert.equal(score('مائتان وتسعة عشر إجابة صحيحة')?.score, 219,
    "'مائتان وتسعة عشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وتسع عشرة إجابة صحيحة')?.score, 219);
  assert.equal(score('مائتين وتسعة عشر إجابة صحيحة')?.score, 219);
  assert.equal(score('مائتين وتسع عشرة إجابة صحيحة')?.score, 219);
  assert.equal(score('مائتان وعشرون إجابة صحيحة')?.score, 220);
  assert.equal(score('مائتان وعشرين إجابة صحيحة')?.score, 220);
  assert.equal(score('مائتين وعشرون إجابة صحيحة')?.score, 220);
  assert.equal(score('مائتين وعشرين إجابة صحيحة')?.score, 220);
  assert.equal(score('zweihundertachtzehn richtige Antworten')?.score, 218);
  assert.equal(score('zweihundertneunzehn richtige Antworten')?.score, 219);
  assert.equal(score('zweihundertundneunzehn richtige Antworten')?.score, 219);
  assert.equal(score('zweihundertzwanzig richtige Antworten')?.score, 220);
  assert.equal(score('zweihundertundzwanzig richtige Antworten')?.score, 220);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وستة وستون دقيقة'), 15960);
  for (const [forms, want] of [
    [['مائتان وسبعة وستون دقيقة', 'مائتان وسبع وستون دقيقة', 'مائتان وسبعة وستين دقيقة', 'مائتان وسبع وستين دقيقة', 'مائتين وسبعة وستون دقيقة', 'مائتين وسبع وستين دقيقة'], 16020],
    [['مائتان وثمانية وستون دقيقة', 'مائتان وثمان وستون دقيقة', 'مائتان وثمانية وستين دقيقة', 'مائتان وثمان وستين دقيقة', 'مائتين وثمانية وستون دقيقة', 'مائتين وثمان وستين دقيقة'], 16080],
    [['مائتان وتسعة وستون دقيقة', 'مائتان وتسع وستون دقيقة', 'مائتان وتسعة وستين دقيقة', 'مائتان وتسع وستين دقيقة', 'مائتين وتسعة وستون دقيقة', 'مائتين وتسع وستين دقيقة'], 16140],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertsechsundsechzig Minuten'), 15960);
  assert.equal(dur('zweihundertsiebenundsechzig Minuten'), 16020);
  assert.equal(dur('zweihundertundsiebenundsechzig Minuten'), 16020);
  assert.equal(dur('zweihundertachtundsechzig Minuten'), 16080);
  assert.equal(dur('zweihundertundachtundsechzig Minuten'), 16080);
  assert.equal(dur('zweihundertneunundsechzig Minuten'), 16140);
  assert.equal(dur('zweihundertundneunundsechzig Minuten'), 16140);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festbestätigt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festgenehmigt gemacht du hast gewonnen', 'Festgenehmigt gemacht! Du hast gewonnen', 'Festgenehmigt gemacht, du hast bestanden', 'Festgenehmigt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgenehmigt gemacht, du hast noch nicht gewonnen', 'Festgenehmigt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgenehmigt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgenehmigt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: مائة/مئة مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وتسعين مليارا ونصف', 99500000000],
    ['مائة مليارا ونصف', 100500000000],
    ['مئة مليارا ونصف', 100500000000],
    ['مائة ونصف مليار', 100500000000],
    ['مئة ونصف مليار', 100500000000],
    ['مايه مليارا ونصف', 100500000000],
    ['einhunderteinhalb Milliarden', 100500000000],
    ['hunderteinhalb Milliarden', 100500000000],
    ['مائة تريليونا', 100000000000000],
    ['مئة تريليونا', 100000000000000],
    ['مايه تريليونا', 100000000000000],
    ['einhundert Billionen', 100000000000000],
    ['hundert Billionen', 100000000000000],
    ['٩٩٫٥ مليار', 99500000000],
    ['١٠٠٫٥ مليار', 100500000000],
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

check('verbs: schnorcheln/bouldern/bowlen bare fresh, two-adjective phrases fresh', () => {
  for (const [v, want] of [
    ['schnorcheln', 'schnorcheln'],
    ['bouldern', 'bouldern'],
    ['bowlen', 'bowlen'],
    ['den neuen schwierigen Weg schnorcheln', 'schnorcheln'],
    ['einen neuen schwierigen Weg schnorcheln', 'schnorcheln'],
    ['die neuen schwierigen Wege schnorcheln', 'schnorcheln'],
    ['den neuen schwierigen Weg bouldern', 'bouldern'],
    ['einen neuen schwierigen Weg bouldern', 'bouldern'],
    ['die neuen schwierigen Wege bouldern', 'bouldern'],
    ['den neuen schwierigen Weg bowlen', 'bowlen'],
    ['einen neuen schwierigen Weg bowlen', 'bowlen'],
    ['die neuen schwierigen Wege bowlen', 'bowlen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // schnorcheln/bouldern/bowlen all inseparable.
  assert.equal(conjugateGermanVerb('schnorcheln')?.ich, 'schnorchle');
  assert.equal(conjugateGermanVerb('bouldern')?.ich, 'bouldere');
  assert.equal(conjugateGermanVerb('bowlen')?.ich, 'bowle');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg schnorcheln')?.ich, 'schnorchle');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege bouldern')?.ich, 'bouldere');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg bowlen')?.ich, 'bowle');
  assert.ok(searchVerbs('den neuen schwierigen Weg schnorcheln').some((v) => v.infinitive === 'schnorcheln'),
    "search 'den neuen schwierigen Weg schnorcheln' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege bowlen').some((v) => v.infinitive === 'bowlen'),
    "search 'die neuen schwierigen Wege bowlen' empty");
});

check('worksheet numeral: الألف والستين (1060) definite-oblique kin/والستون neighbour/hunderttausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والتسعة والخمسين'), '1059');
  assert.equal(num('الألف والستون'), '1060');
  assert.equal(num('الألف وستين'), '1060');
  assert.equal(num('الألف وستون'), '1060');
  assert.equal(num('neunundneunzigtausendstes'), '99000.');
  assert.equal(num('الألف والستين'), '1060', "'الألف والستين' got no badge");
  assert.equal(num('hunderttausendster'), '100000.');
  assert.equal(num('hunderttausendsten'), '100000.');
  assert.equal(num('hunderttausendstem'), '100000.');
  assert.equal(num('hunderttausendstes'), '100000.');
  assert.equal(num('مائة مليارا ونصف'), '100500000000');
  assert.equal(num('مئة مليارا ونصف'), '100500000000');
  assert.equal(num('مائة ونصف مليار'), '100500000000');
  assert.equal(num('مئة ونصف مليار'), '100500000000');
  assert.equal(num('مايه مليارا ونصف'), '100500000000');
  assert.equal(num('einhunderteinhalb Milliarden'), '100500000000');
  assert.equal(num('hunderteinhalb Milliarden'), '100500000000');
  assert.equal(num('مائة تريليونا'), '100000000000000');
  assert.equal(num('مئة تريليونا'), '100000000000000');
  assert.equal(num('مايه تريليونا'), '100000000000000');
  assert.equal(num('einhundert Billionen'), '100000000000000');
  assert.equal(num('hundert Billionen'), '100000000000000');
  assert.equal(num('١٠٠٫٥ مليار'), '100500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة قمرية/lunar copy neighbours, نسخة أرضية/terrestrial copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة قمرية'), 'Set');
  assert.equal(stripCopySuffix('Set solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set lunar copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة أرضية)'), 'Set');
  assert.equal(stripCopySuffix('Set [أرضية]'), 'Set');
  assert.equal(stripCopySuffix('Set {أرضية}'), 'Set');
  assert.equal(stripCopySuffix('Set «أرضية»'), 'Set');
  assert.equal(stripCopySuffix('Set (terrestrial copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الأرضية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set - terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Set [terrestrial]'), 'Set');
  assert.equal(stripCopySuffix('Set {terrestrial}'), 'Set');
  assert.equal(stripCopySuffix('Set «terrestrial»'), 'Set');
  assert.equal(stripCopySuffix('Set (terrestrial)'), 'Set');
  assert.equal(stripCopySuffix('Set [الأرضية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الأرضية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الأرضية»'), 'Set');
  assert.equal(stripCopySuffix('Terrestrial Copy lernen'), 'Terrestrial Copy lernen');
  assert.equal(stripCopySuffix('نسخة أرضية Set'), 'نسخة أرضية Set');
});

check('dictation deck: schnorcheln/bouldern/bowlen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schnorcheln', arabic: 'يغوص بأنبوب التنفس' },
    { id: '2', german: 'den schwierigen Weg schnorcheln', arabic: 'يغوص بأنبوب التنفس في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg schnorcheln', arabic: 'يغوص بأنبوب التنفس في الطريق الجديد الصعب' },
    { id: '4', german: 'bouldern', arabic: 'يتسلق الصخور' },
    { id: '5', german: 'die neuen schwierigen Wege bouldern', arabic: 'يتسلق الصخور في الطرق الجديدة الصعبة' },
    { id: '6', german: 'bowlen', arabic: 'يلعب البولينج' },
    { id: '7', german: 'den neuen schwierigen Weg bowlen', arabic: 'يلعب البولينج في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schnorcheln', 'bouldern', 'bowlen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الألين/weichste + الأقسى/härteste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الألين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الألين من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الألين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الألين من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقسى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقسى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقسى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقسى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weichste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weichste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die weichste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die weichste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die härteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die härteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die haerteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die haerteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weichste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'weichste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die weichste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded weichste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die härteste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'härteste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die haerteste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded haerteste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die härteste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded härteste+Moeglichkeiten alias broke');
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
