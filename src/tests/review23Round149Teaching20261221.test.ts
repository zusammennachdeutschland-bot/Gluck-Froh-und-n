// Review23 ROUND149 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R148: deadline المختوم/festverschnürte permutations
// (المحتوم/festverknotete neighbours already work, impossible NaN);
// results 207-208 + durations 249-251 + Festverschnürt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 94.5B/94T
// across every duplicated parser (caps kept); verbs paddeln/surfen/
// golfen two-adjective phrases verbEngine/worksheet/dictation twins
// (bare probed first: paddeln/surfen already worked — neighbours,
// golfen missing bare; none separable: ich paddle/surfe/golfe);
// numeral الألف والأربعة والخمسين (1054) definite kin (والرابع
// والخمسون/vierundneunzigtausendstes neighbours already work); copy
// نسخة بحرية/marine copy (نسخة أرضية/terrestrial already work),
// leading untouched; grammar الأطول/längste + الأقصر/kürzeste probed
// already working — neighbours, swapped fresh الأعرض الخيارات +
// breiteste Wahlmöglichkeiten/Optionen, الأسمك/dickste kin too,
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round149Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete';

check('deadline: موعد التسليم النهائي adjective stack + المختوم/festverschnürte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المحتوم للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festverknotete allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المختوم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المختوم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المختوم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المختوم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مختوم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مختوم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مختوم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مختوم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festverschnürte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festverschnürte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festverschnürte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festverschnürte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festverschnürte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festverschnürte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festverschnürte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festverschnürte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المختوم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festverschnürte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festverschnürte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المختوم للتمارين يوم 31.02.2026 23:59`)),
    'impossible المختوم stack date rolled over');
});

check('game: مائتان وسبعة/مائتان وثمانية إجابة/Festverschnürt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وستة إجابة صحيحة')?.score, 206);
  assert.equal(score('مائتان وسبعة إجابة صحيحة')?.score, 207,
    "'مائتان وسبعة إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وسبع إجابة صحيحة')?.score, 207);
  assert.equal(score('مائتين وسبعة إجابة صحيحة')?.score, 207);
  assert.equal(score('مائتين وسبع إجابة صحيحة')?.score, 207);
  assert.equal(score('مائتان وثمانية إجابة صحيحة')?.score, 208);
  assert.equal(score('مائتان وثماني إجابة صحيحة')?.score, 208);
  assert.equal(score('مائتين وثمانية إجابة صحيحة')?.score, 208);
  assert.equal(score('مائتين وثماني إجابة صحيحة')?.score, 208);
  assert.equal(score('zweihundertsechs richtige Antworten')?.score, 206);
  assert.equal(score('zweihundertsieben richtige Antworten')?.score, 207);
  assert.equal(score('zweihundertundsieben richtige Antworten')?.score, 207);
  assert.equal(score('zweihundertacht richtige Antworten')?.score, 208);
  assert.equal(score('zweihundertundacht richtige Antworten')?.score, 208);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثمانية وأربعون دقيقة'), 14880);
  for (const [forms, want] of [
    [['مائتان وتسعة وأربعون دقيقة', 'مائتان وتسع وأربعون دقيقة', 'مائتان وتسعة وأربعين دقيقة', 'مائتان وتسع وأربعين دقيقة', 'مائتين وتسعة وأربعون دقيقة', 'مائتين وتسع وأربعين دقيقة'], 14940],
    [['مائتان وخمسون دقيقة', 'مائتان وخمسين دقيقة', 'مائتين وخمسون دقيقة', 'مائتين وخمسين دقيقة'], 15000],
    [['مائتان وواحد وخمسون دقيقة', 'مائتان وواحدة وخمسون دقيقة', 'مائتان وواحد وخمسين دقيقة', 'مائتان وواحدة وخمسين دقيقة', 'مائتين وواحد وخمسون دقيقة', 'مائتين وواحدة وخمسين دقيقة'], 15060],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertachtundvierzig Minuten'), 14880);
  assert.equal(dur('zweihundertneunundvierzig Minuten'), 14940);
  assert.equal(dur('zweihundertundneunundvierzig Minuten'), 14940);
  assert.equal(dur('zweihundertfünfzig Minuten'), 15000);
  assert.equal(dur('zweihundertundfünfzig Minuten'), 15000);
  assert.equal(dur('zweihunderteinundfünfzig Minuten'), 15060);
  assert.equal(dur('zweihundertundeinundfünfzig Minuten'), 15060);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festverknotet gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festverschnürt gemacht du hast gewonnen', 'Festverschnürt gemacht! Du hast gewonnen', 'Festverschnürt gemacht, du hast bestanden', 'Festverschnürt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festverschnürt gemacht, du hast noch nicht gewonnen', 'Festverschnürt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festverschnürt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festverschnürt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وتسعين/أربعة وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثلاثة وتسعين مليارا ونصف', 93500000000],
    ['أربعة وتسعين مليارا ونصف', 94500000000],
    ['أربعة وتسعون مليارا ونصف', 94500000000],
    ['أربع وتسعين مليارا ونصف', 94500000000],
    ['أربع وتسعون مليارا ونصف', 94500000000],
    ['اربعة وتسعين مليارا ونصف', 94500000000],
    ['vierundneunzigeinhalb Milliarden', 94500000000],
    ['أربعة وتسعين تريليونا', 94000000000000],
    ['أربعة وتسعون تريليونا', 94000000000000],
    ['أربع وتسعين تريليونا', 94000000000000],
    ['vierundneunzig Billionen', 94000000000000],
    ['٩٣٫٥ مليار', 93500000000],
    ['٩٤٫٥ مليار', 94500000000],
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

check('verbs: den neuen schwierigen Weg paddeln/die neuen schwierigen Wege surfen/den neuen schwierigen Weg golfen (bare paddeln/surfen neighbours, golfen missing)', () => {
  for (const [v, want] of [
    ['paddeln', 'paddeln'],
    ['surfen', 'surfen'],
    ['golfen', 'golfen'],
    ['den neuen schwierigen Weg paddeln', 'paddeln'],
    ['einen neuen schwierigen Weg paddeln', 'paddeln'],
    ['die neuen schwierigen Wege paddeln', 'paddeln'],
    ['den neuen schwierigen Weg surfen', 'surfen'],
    ['einen neuen schwierigen Weg surfen', 'surfen'],
    ['die neuen schwierigen Wege surfen', 'surfen'],
    ['den neuen schwierigen Weg golfen', 'golfen'],
    ['einen neuen schwierigen Weg golfen', 'golfen'],
    ['die neuen schwierigen Wege golfen', 'golfen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // paddeln/surfen/golfen are not separable — ich paddle/surfe/golfe.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg paddeln')?.ich, 'paddle');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege surfen')?.ich, 'surfe');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg golfen')?.ich, 'golfe');
  assert.ok(searchVerbs('den neuen schwierigen Weg paddeln').some((v) => v.infinitive === 'paddeln'),
    "search 'den neuen schwierigen Weg paddeln' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege golfen').some((v) => v.infinitive === 'golfen'),
    "search 'die neuen schwierigen Wege golfen' empty");
});

check('worksheet numeral: الألف والأربعة والخمسين (1054) definite kin/والرابع والخمسون neighbour/vierundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثلاثة والخمسين'), '1053');
  assert.equal(num('الألف والرابع والخمسون'), '1054');
  assert.equal(num('الألف وأربعة وخمسون'), '1054');
  assert.equal(num('الألف وأربع وخمسين'), '1054');
  assert.equal(num('dreiundneunzigtausendstes'), '93000.');
  assert.equal(num('الألف والأربعة والخمسين'), '1054', "'الألف والأربعة والخمسين' got no badge");
  assert.equal(num('الألف والأربعة والخمسون'), '1054');
  assert.equal(num('الألف والأربع والخمسين'), '1054');
  assert.equal(num('الألف والأربع والخمسون'), '1054');
  assert.equal(num('vierundneunzigtausendster'), '94000.');
  assert.equal(num('vierundneunzigtausendsten'), '94000.');
  assert.equal(num('vierundneunzigtausendstem'), '94000.');
  assert.equal(num('vierundneunzigtausendstes'), '94000.');
  assert.equal(num('أربعة وتسعين مليارا ونصف'), '94500000000');
  assert.equal(num('أربعة وتسعون مليارا ونصف'), '94500000000');
  assert.equal(num('أربع وتسعين مليارا ونصف'), '94500000000');
  assert.equal(num('أربع وتسعون مليارا ونصف'), '94500000000');
  assert.equal(num('اربعة وتسعين مليارا ونصف'), '94500000000');
  assert.equal(num('vierundneunzigeinhalb Milliarden'), '94500000000');
  assert.equal(num('أربعة وتسعين تريليونا'), '94000000000000');
  assert.equal(num('أربعة وتسعون تريليونا'), '94000000000000');
  assert.equal(num('أربع وتسعين تريليونا'), '94000000000000');
  assert.equal(num('vierundneunzig Billionen'), '94000000000000');
  assert.equal(num('٩٤٫٥ مليار'), '94500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة أرضية/terrestrial copy neighbours, نسخة بحرية/marine copy new', () => {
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
  assert.equal(stripCopySuffix('Marine Copy lernen'), 'Marine Copy lernen');
  assert.equal(stripCopySuffix('نسخة بحرية Set'), 'نسخة بحرية Set');
});

check('dictation deck: paddeln/surfen/golfen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'paddeln', arabic: 'يجدف' },
    { id: '2', german: 'den schwierigen Weg paddeln', arabic: 'يجدف الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg paddeln', arabic: 'يجدف الطريق الجديد الصعب' },
    { id: '4', german: 'surfen', arabic: 'يتصفح' },
    { id: '5', german: 'die neuen schwierigen Wege surfen', arabic: 'يتصفح الطرق الجديدة الصعبة' },
    { id: '6', german: 'golfen', arabic: 'يلعب الجولف' },
    { id: '7', german: 'den neuen schwierigen Weg golfen', arabic: 'يلعب الجولف الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['paddeln', 'surfen', 'golfen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأطول/längste + الأقصر/kürzeste neighbours already worked, الأعرض الخيارات + breiteste Wahlmöglichkeiten/Optionen fresh (الأسمك/dickste kin)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Optionen'), 'multiple_choice');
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
  assert.equal(canonicalGrammarExerciseType('Waehle die breiteste Antwort aus den Optionen'), 'multiple_choice',
    'folded breiteste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die breiteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dickste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dickste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die dickste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die dickste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
