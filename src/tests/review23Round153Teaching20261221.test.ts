// Review23 ROUND153 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R152: deadline الموثق/festbeglaubigte permutations
// (المصدق/festbesiegelte neighbours already work, impossible NaN);
// results 215-216 + durations 261-263 + Festbeglaubigt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 98.5B/98T
// across every duplicated parser (caps kept); verbs skateboarden/
// rollerbladen/eishockeyspielen all probed missing bare from the
// library (eishockey alone is the noun; eishockeyspielen conjugated
// inseparable) — fresh, separable spiele eishockey, others
// inseparable; two-adjective phrases verbEngine/worksheet/dictation
// twins fresh; numeral الألف والثمانية والخمسين (1058) definite kin
// (والثامن والخمسون/achtundneunzigtausendstes neighbours already
// work); copy نسخة شمسية/solar copy probed already working in main
// lists — neighbours, bracketed [solar]/{solar}/«solar»/(solar) +
// definite bracket [الشمسية] fresh, leading untouched; grammar
// الأسرع/schnellste + الأبطأ/langsamste Arabic/German/Optionen/folded
// Waehle probed already working — neighbours, +Möglichkeiten and
// folded Moeglichkeiten fresh (null before), matching/true-false
// stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round153Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الموثق/festbeglaubigte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الموثق للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festbeglaubigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الموثق للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الموثق للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الموثق للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الموثق للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} موثق لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} موثق لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} موثق لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي موثق لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festbeglaubigte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festbeglaubigte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festbeglaubigte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festbeglaubigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festbeglaubigte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festbeglaubigte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festbeglaubigte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festbeglaubigte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الموثق للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festbeglaubigte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festbeglaubigte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الموثق للتمارين يوم 31.02.2026 23:59`)),
    'impossible الموثق stack date rolled over');
});

check('game: مائتان وخمسة عشر/مائتان وستة عشر إجابة/Festbeglaubigt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وأربعة عشر إجابة صحيحة')?.score, 214);
  assert.equal(score('مائتان وخمسة عشر إجابة صحيحة')?.score, 215,
    "'مائتان وخمسة عشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وخمس عشرة إجابة صحيحة')?.score, 215);
  assert.equal(score('مائتين وخمسة عشر إجابة صحيحة')?.score, 215);
  assert.equal(score('مائتين وخمس عشرة إجابة صحيحة')?.score, 215);
  assert.equal(score('مائتان وستة عشر إجابة صحيحة')?.score, 216);
  assert.equal(score('مائتان وست عشرة إجابة صحيحة')?.score, 216);
  assert.equal(score('مائتين وستة عشر إجابة صحيحة')?.score, 216);
  assert.equal(score('مائتين وست عشرة إجابة صحيحة')?.score, 216);
  assert.equal(score('zweihundertvierzehn richtige Antworten')?.score, 214);
  assert.equal(score('zweihundertfünfzehn richtige Antworten')?.score, 215);
  assert.equal(score('zweihundertundfünfzehn richtige Antworten')?.score, 215);
  assert.equal(score('zweihundertsechzehn richtige Antworten')?.score, 216);
  assert.equal(score('zweihundertundsechzehn richtige Antworten')?.score, 216);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وستون دقيقة'), 15600);
  for (const [forms, want] of [
    [['مائتان وواحد وستون دقيقة', 'مائتان وإحدى وستون دقيقة', 'مائتان وواحد وستين دقيقة', 'مائتان وإحدى وستين دقيقة', 'مائتين وواحد وستون دقيقة', 'مائتين وإحدى وستين دقيقة'], 15660],
    [['مائتان واثنان وستون دقيقة', 'مائتان واثنتان وستون دقيقة', 'مائتان واثنين وستين دقيقة', 'مائتان واثنتين وستين دقيقة', 'مائتين واثنان وستون دقيقة', 'مائتين واثنتين وستين دقيقة'], 15720],
    [['مائتان وثلاثة وستون دقيقة', 'مائتان وثلاث وستون دقيقة', 'مائتان وثلاثة وستين دقيقة', 'مائتان وثلاث وستين دقيقة', 'مائتين وثلاثة وستون دقيقة', 'مائتين وثلاث وستين دقيقة'], 15780],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertsechzig Minuten'), 15600);
  assert.equal(dur('zweihunderteinundsechzig Minuten'), 15660);
  assert.equal(dur('zweihundertundeinundsechzig Minuten'), 15660);
  assert.equal(dur('zweihundertzweiundsechzig Minuten'), 15720);
  assert.equal(dur('zweihundertundzweiundsechzig Minuten'), 15720);
  assert.equal(dur('zweihundertdreiundsechzig Minuten'), 15780);
  assert.equal(dur('zweihundertunddreiundsechzig Minuten'), 15780);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festbeglaubigt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festbeglaubigt gemacht du hast gewonnen', 'Festbeglaubigt gemacht! Du hast gewonnen', 'Festbeglaubigt gemacht, du hast bestanden', 'Festbeglaubigt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festbeglaubigt gemacht, du hast noch nicht gewonnen', 'Festbeglaubigt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festbeglaubigt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festbeglaubigt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثمانية وتسعين/ثمانية وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وتسعين مليارا ونصف', 97500000000],
    ['ثمانية وتسعين مليارا ونصف', 98500000000],
    ['ثمانية وتسعون مليارا ونصف', 98500000000],
    ['ثمان وتسعين مليارا ونصف', 98500000000],
    ['ثمان وتسعون مليارا ونصف', 98500000000],
    ['ثمانيه وتسعين مليارا ونصف', 98500000000],
    ['achtundneunzigeinhalb Milliarden', 98500000000],
    ['ثمانية وتسعين تريليونا', 98000000000000],
    ['ثمانية وتسعون تريليونا', 98000000000000],
    ['ثمان وتسعين تريليونا', 98000000000000],
    ['achtundneunzig Billionen', 98000000000000],
    ['٩٧٫٥ مليار', 97500000000],
    ['٩٨٫٥ مليار', 98500000000],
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

check('verbs: skateboarden/rollerbladen/eishockeyspielen bare fresh, two-adjective phrases fresh', () => {
  for (const [v, want] of [
    ['skateboarden', 'skateboarden'],
    ['rollerbladen', 'rollerbladen'],
    ['eishockeyspielen', 'eishockeyspielen'],
    ['den neuen schwierigen Weg skateboarden', 'skateboarden'],
    ['einen neuen schwierigen Weg skateboarden', 'skateboarden'],
    ['die neuen schwierigen Wege skateboarden', 'skateboarden'],
    ['den neuen schwierigen Weg rollerbladen', 'rollerbladen'],
    ['einen neuen schwierigen Weg rollerbladen', 'rollerbladen'],
    ['die neuen schwierigen Wege rollerbladen', 'rollerbladen'],
    ['den neuen schwierigen Weg eishockeyspielen', 'eishockeyspielen'],
    ['einen neuen schwierigen Weg eishockeyspielen', 'eishockeyspielen'],
    ['die neuen schwierigen Wege eishockeyspielen', 'eishockeyspielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // skateboarden/rollerbladen inseparable; eishockeyspielen separable.
  assert.equal(conjugateGermanVerb('skateboarden')?.ich, 'skateboarde');
  assert.equal(conjugateGermanVerb('rollerbladen')?.ich, 'rollerblade');
  assert.equal(conjugateGermanVerb('eishockeyspielen')?.ich, 'spiele eishockey');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg skateboarden')?.ich, 'skateboarde');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege rollerbladen')?.ich, 'rollerblade');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg eishockeyspielen')?.ich, 'spiele eishockey');
  assert.ok(searchVerbs('den neuen schwierigen Weg skateboarden').some((v) => v.infinitive === 'skateboarden'),
    "search 'den neuen schwierigen Weg skateboarden' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege eishockeyspielen').some((v) => v.infinitive === 'eishockeyspielen'),
    "search 'die neuen schwierigen Wege eishockeyspielen' empty");
});

check('worksheet numeral: الألف والثمانية والخمسين (1058) definite kin/والثامن والخمسون neighbour/achtundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والسبعة والخمسين'), '1057');
  assert.equal(num('الألف والثامن والخمسون'), '1058');
  assert.equal(num('الألف وثمانية وخمسون'), '1058');
  assert.equal(num('الألف وثمان وخمسين'), '1058');
  assert.equal(num('achtundneunzigtausendstes'), '98000.');
  assert.equal(num('الألف والثمانية والخمسين'), '1058', "'الألف والثمانية والخمسين' got no badge");
  assert.equal(num('الألف والثمانية والخمسون'), '1058');
  assert.equal(num('الألف والثمان والخمسين'), '1058');
  assert.equal(num('الألف والثمان والخمسون'), '1058');
  assert.equal(num('achtundneunzigtausendster'), '98000.');
  assert.equal(num('achtundneunzigtausendsten'), '98000.');
  assert.equal(num('achtundneunzigtausendstem'), '98000.');
  assert.equal(num('achtundneunzigtausendstes'), '98000.');
  assert.equal(num('ثمانية وتسعين مليارا ونصف'), '98500000000');
  assert.equal(num('ثمانية وتسعون مليارا ونصف'), '98500000000');
  assert.equal(num('ثمان وتسعين مليارا ونصف'), '98500000000');
  assert.equal(num('ثمان وتسعون مليارا ونصف'), '98500000000');
  assert.equal(num('ثمانيه وتسعين مليارا ونصف'), '98500000000');
  assert.equal(num('achtundneunzigeinhalb Milliarden'), '98500000000');
  assert.equal(num('ثمانية وتسعين تريليونا'), '98000000000000');
  assert.equal(num('ثمانية وتسعون تريليونا'), '98000000000000');
  assert.equal(num('ثمان وتسعين تريليونا'), '98000000000000');
  assert.equal(num('achtundneunzig Billionen'), '98000000000000');
  assert.equal(num('٩٨٫٥ مليار'), '98500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مدارية/orbital copy neighbours, نسخة شمسية/solar copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set space copy'), 'Set');
  assert.equal(stripCopySuffix('Set orbital copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة شمسية)'), 'Set');
  assert.equal(stripCopySuffix('Set [شمسية]'), 'Set');
  assert.equal(stripCopySuffix('Set {شمسية}'), 'Set');
  assert.equal(stripCopySuffix('Set «شمسية»'), 'Set');
  assert.equal(stripCopySuffix('Set (solar copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الشمسية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set - solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set [solar]'), 'Set');
  assert.equal(stripCopySuffix('Set {solar}'), 'Set');
  assert.equal(stripCopySuffix('Set «solar»'), 'Set');
  assert.equal(stripCopySuffix('Set (solar)'), 'Set');
  assert.equal(stripCopySuffix('Set [الشمسية]'), 'Set');
  assert.equal(stripCopySuffix('Set {الشمسية}'), 'Set');
  assert.equal(stripCopySuffix('Set «الشمسية»'), 'Set');
  assert.equal(stripCopySuffix('Solar Copy lernen'), 'Solar Copy lernen');
  assert.equal(stripCopySuffix('نسخة شمسية Set'), 'نسخة شمسية Set');
});

check('dictation deck: skateboarden/rollerbladen/eishockeyspielen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'skateboarden', arabic: 'يتزلج بلوح التزلج' },
    { id: '2', german: 'den schwierigen Weg skateboarden', arabic: 'يتزلج بلوح التزلج في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg skateboarden', arabic: 'يتزلج بلوح التزلج في الطريق الجديد الصعب' },
    { id: '4', german: 'rollerbladen', arabic: 'يتزلج بالزلاجات ذات العجلات' },
    { id: '5', german: 'die neuen schwierigen Wege rollerbladen', arabic: 'يتزلج بالزلاجات ذات العجلات ذات العجلات في الطرق الجديدة الصعبة' },
    { id: '6', german: 'eishockeyspielen', arabic: 'يلعب هوكي الجليد' },
    { id: '7', german: 'den neuen schwierigen Weg eishockeyspielen', arabic: 'يلعب هوكي الجليد في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['skateboarden', 'rollerbladen', 'eishockeyspielen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأسرع/schnellste + الأبطأ/langsamste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسرع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسرع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبطأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبطأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبطأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبطأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schnellste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schnellste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schnellste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schnellste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die langsamste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die langsamste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die langsamste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die langsamste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schnellste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'schnellste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schnellste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded schnellste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die langsamste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'langsamste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die langsamste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded langsamste+Moeglichkeiten alias broke');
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
