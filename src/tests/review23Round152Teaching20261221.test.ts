// Review23 ROUND152 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R151: deadline المصدق/festbesiegelte permutations
// (الموقع/festunterzeichnete neighbours already work, impossible NaN);
// results 213-214 + durations 258-260 + Festbesiegelt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 97.5B/97T
// across every duplicated parser (caps kept); verbs snowboarden/
// inlineskaten/schlittschuhlaufen all probed missing bare from the
// library (schlittschuhlaufen conjugated inseparable) — fresh,
// separable laufe schlittschuh, others inseparable; two-adjective
// phrases verbEngine/worksheet/dictation twins fresh; numeral
// الألف والسبعة والخمسين (1057) definite kin (والسابع والخمسون/
// siebenundneunzigtausendstes neighbours already work); copy
// نسخة مدارية/orbital copy (نسخة فضائية/space already work), leading
// untouched; grammar الأقوى/stärkste + الأضعف/schwächste Arabic and
// umlaut German probed already working — neighbours, folded
// staerkste/schwaechste + Optionen fresh (null before), matching/
// true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round152Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete';

check('deadline: موعد التسليم النهائي adjective stack + المصدق/festbesiegelte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الموقع للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festunterzeichnete allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المصدق للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المصدق للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المصدق للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المصدق للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مصدق لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مصدق لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مصدق لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مصدق لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festbesiegelte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festbesiegelte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festbesiegelte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festbesiegelte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festbesiegelte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festbesiegelte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festbesiegelte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festbesiegelte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المصدق للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festbesiegelte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festbesiegelte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المصدق للتمارين يوم 31.02.2026 23:59`)),
    'impossible المصدق stack date rolled over');
});

check('game: مائتان وثلاثة عشر/مائتان وأربعة عشر إجابة/Festbesiegelt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان واثنا عشر إجابة صحيحة')?.score, 212);
  assert.equal(score('مائتان وثلاثة عشر إجابة صحيحة')?.score, 213,
    "'مائتان وثلاثة عشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وثلاث عشرة إجابة صحيحة')?.score, 213);
  assert.equal(score('مائتين وثلاثة عشر إجابة صحيحة')?.score, 213);
  assert.equal(score('مائتين وثلاث عشرة إجابة صحيحة')?.score, 213);
  assert.equal(score('مائتان وأربعة عشر إجابة صحيحة')?.score, 214);
  assert.equal(score('مائتان وأربع عشرة إجابة صحيحة')?.score, 214);
  assert.equal(score('مائتين وأربعة عشر إجابة صحيحة')?.score, 214);
  assert.equal(score('مائتين وأربع عشرة إجابة صحيحة')?.score, 214);
  assert.equal(score('zweihundertzwölf richtige Antworten')?.score, 212);
  assert.equal(score('zweihundertdreizehn richtige Antworten')?.score, 213);
  assert.equal(score('zweihundertunddreizehn richtige Antworten')?.score, 213);
  assert.equal(score('zweihundertvierzehn richtige Antworten')?.score, 214);
  assert.equal(score('zweihundertundvierzehn richtige Antworten')?.score, 214);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وسبعة وخمسون دقيقة'), 15420);
  for (const [forms, want] of [
    [['مائتان وثمانية وخمسون دقيقة', 'مائتان وثمان وخمسون دقيقة', 'مائتان وثمانية وخمسين دقيقة', 'مائتان وثمان وخمسين دقيقة', 'مائتين وثمانية وخمسون دقيقة', 'مائتين وثمان وخمسين دقيقة'], 15480],
    [['مائتان وتسعة وخمسون دقيقة', 'مائتان وتسع وخمسون دقيقة', 'مائتان وتسعة وخمسين دقيقة', 'مائتان وتسع وخمسين دقيقة', 'مائتين وتسعة وخمسون دقيقة', 'مائتين وتسع وخمسين دقيقة'], 15540],
    [['مائتان وستون دقيقة', 'مائتان وستين دقيقة', 'مائتين وستون دقيقة', 'مائتين وستين دقيقة'], 15600],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertsiebenundfünfzig Minuten'), 15420);
  assert.equal(dur('zweihundertachtundfünfzig Minuten'), 15480);
  assert.equal(dur('zweihundertundachtundfünfzig Minuten'), 15480);
  assert.equal(dur('zweihundertneunundfünfzig Minuten'), 15540);
  assert.equal(dur('zweihundertundneunundfünfzig Minuten'), 15540);
  assert.equal(dur('zweihundertsechzig Minuten'), 15600);
  assert.equal(dur('zweihundertundsechzig Minuten'), 15600);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festunterzeichnet gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festbesiegelt gemacht du hast gewonnen', 'Festbesiegelt gemacht! Du hast gewonnen', 'Festbesiegelt gemacht, du hast bestanden', 'Festbesiegelt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festbesiegelt gemacht, du hast noch nicht gewonnen', 'Festbesiegelt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festbesiegelt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festbesiegelt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وتسعين/سبعة وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وتسعين مليارا ونصف', 96500000000],
    ['سبعة وتسعين مليارا ونصف', 97500000000],
    ['سبعة وتسعون مليارا ونصف', 97500000000],
    ['سبع وتسعين مليارا ونصف', 97500000000],
    ['سبع وتسعون مليارا ونصف', 97500000000],
    ['سبعه وتسعين مليارا ونصف', 97500000000],
    ['siebenundneunzigeinhalb Milliarden', 97500000000],
    ['سبعة وتسعين تريليونا', 97000000000000],
    ['سبعة وتسعون تريليونا', 97000000000000],
    ['سبع وتسعين تريليونا', 97000000000000],
    ['siebenundneunzig Billionen', 97000000000000],
    ['٩٦٫٥ مليار', 96500000000],
    ['٩٧٫٥ مليار', 97500000000],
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

check('verbs: snowboarden/inlineskaten/schlittschuhlaufen bare fresh, two-adjective phrases fresh', () => {
  for (const [v, want] of [
    ['snowboarden', 'snowboarden'],
    ['inlineskaten', 'inlineskaten'],
    ['schlittschuhlaufen', 'schlittschuhlaufen'],
    ['den neuen schwierigen Weg snowboarden', 'snowboarden'],
    ['einen neuen schwierigen Weg snowboarden', 'snowboarden'],
    ['die neuen schwierigen Wege snowboarden', 'snowboarden'],
    ['den neuen schwierigen Weg inlineskaten', 'inlineskaten'],
    ['einen neuen schwierigen Weg inlineskaten', 'inlineskaten'],
    ['die neuen schwierigen Wege inlineskaten', 'inlineskaten'],
    ['den neuen schwierigen Weg schlittschuhlaufen', 'schlittschuhlaufen'],
    ['einen neuen schwierigen Weg schlittschuhlaufen', 'schlittschuhlaufen'],
    ['die neuen schwierigen Wege schlittschuhlaufen', 'schlittschuhlaufen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // snowboarden/inlineskaten inseparable; schlittschuhlaufen separable.
  assert.equal(conjugateGermanVerb('snowboarden')?.ich, 'snowboarde');
  assert.equal(conjugateGermanVerb('inlineskaten')?.ich, 'inlineskate');
  assert.equal(conjugateGermanVerb('schlittschuhlaufen')?.ich, 'laufe schlittschuh');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg snowboarden')?.ich, 'snowboarde');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege inlineskaten')?.ich, 'inlineskate');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg schlittschuhlaufen')?.ich, 'laufe schlittschuh');
  assert.ok(searchVerbs('den neuen schwierigen Weg snowboarden').some((v) => v.infinitive === 'snowboarden'),
    "search 'den neuen schwierigen Weg snowboarden' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege schlittschuhlaufen').some((v) => v.infinitive === 'schlittschuhlaufen'),
    "search 'die neuen schwierigen Wege schlittschuhlaufen' empty");
});

check('worksheet numeral: الألف والسبعة والخمسين (1057) definite kin/والسابع والخمسون neighbour/siebenundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والستة والخمسين'), '1056');
  assert.equal(num('الألف والسابع والخمسون'), '1057');
  assert.equal(num('الألف وسبعة وخمسون'), '1057');
  assert.equal(num('الألف وسبع وخمسين'), '1057');
  assert.equal(num('sechsundneunzigtausendstes'), '96000.');
  assert.equal(num('الألف والسبعة والخمسين'), '1057', "'الألف والسبعة والخمسين' got no badge");
  assert.equal(num('الألف والسبعة والخمسون'), '1057');
  assert.equal(num('الألف والسبع والخمسين'), '1057');
  assert.equal(num('الألف والسبع والخمسون'), '1057');
  assert.equal(num('siebenundneunzigtausendster'), '97000.');
  assert.equal(num('siebenundneunzigtausendsten'), '97000.');
  assert.equal(num('siebenundneunzigtausendstem'), '97000.');
  assert.equal(num('siebenundneunzigtausendstes'), '97000.');
  assert.equal(num('سبعة وتسعين مليارا ونصف'), '97500000000');
  assert.equal(num('سبعة وتسعون مليارا ونصف'), '97500000000');
  assert.equal(num('سبع وتسعين مليارا ونصف'), '97500000000');
  assert.equal(num('سبع وتسعون مليارا ونصف'), '97500000000');
  assert.equal(num('سبعه وتسعين مليارا ونصف'), '97500000000');
  assert.equal(num('siebenundneunzigeinhalb Milliarden'), '97500000000');
  assert.equal(num('سبعة وتسعين تريليونا'), '97000000000000');
  assert.equal(num('سبعة وتسعون تريليونا'), '97000000000000');
  assert.equal(num('سبع وتسعين تريليونا'), '97000000000000');
  assert.equal(num('siebenundneunzig Billionen'), '97000000000000');
  assert.equal(num('٩٧٫٥ مليار'), '97500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة فضائية/space copy neighbours, نسخة مدارية/orbital copy new', () => {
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
  assert.equal(stripCopySuffix('Orbital Copy lernen'), 'Orbital Copy lernen');
  assert.equal(stripCopySuffix('نسخة مدارية Set'), 'نسخة مدارية Set');
});

check('dictation deck: snowboarden/inlineskaten/schlittschuhlaufen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'snowboarden', arabic: 'يتزلج بلوح الثلج' },
    { id: '2', german: 'den schwierigen Weg snowboarden', arabic: 'يتزلج بلوح الثلج في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg snowboarden', arabic: 'يتزلج بلوح الثلج في الطريق الجديد الصعب' },
    { id: '4', german: 'inlineskaten', arabic: 'يتزلج بالزلاجات' },
    { id: '5', german: 'die neuen schwierigen Wege inlineskaten', arabic: 'يتزلج بالزلاجات في الطرق الجديدة الصعبة' },
    { id: '6', german: 'schlittschuhlaufen', arabic: 'يتزلج على الجليد' },
    { id: '7', german: 'den neuen schwierigen Weg schlittschuhlaufen', arabic: 'يتزلج على الجليد في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['snowboarden', 'inlineskaten', 'schlittschuhlaufen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأقوى/stärkste + الأضعف/schwächste neighbours, folded staerkste/schwaechste + Optionen fresh', () => {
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
  assert.equal(canonicalGrammarExerciseType('Waehle die staerkste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die staerkste Antwort aus den Optionen'), 'multiple_choice',
    'folded stärkste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwaechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
