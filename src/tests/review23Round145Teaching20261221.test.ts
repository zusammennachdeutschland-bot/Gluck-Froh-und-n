// Review23 ROUND145 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R144: deadline المعين/festverankerte permutations
// (المقرر/festgeschriebene neighbours already work, impossible NaN);
// results 199-200 + durations 237-239 + Festverankert gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 90.5B/90T
// across every duplicated parser (caps kept); verbs wandern/klettern/
// tanzen two-adjective phrases verbEngine/worksheet/dictation twins
// (bare probed first, none separable: ich wandere/klettere/tanze);
// numeral الألف والخمسين (1050) definite oblique kin (والخمسون/
// وخمسون/وخمسين + neunzigtausendstes neighbours already work); copy
// نسخة كوكبية/planetary copy (نسخة نجمية/stellar already work),
// leading untouched; grammar الأبطأ الخيارات + langsamste
// Wahlmöglichkeiten/Optionen probed failing (not already-working
// swap), schnellste kin too (الأسرع neighbour already works),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round145Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene';

check('deadline: موعد التسليم النهائي adjective stack + المعين/festverankerte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المقرر للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgeschriebene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المعين للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المعين للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المعين للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المعين للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} معين لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} معين لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} معين لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي معين لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festverankerte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festverankerte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festverankerte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festverankerte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festverankerte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festverankerte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festverankerte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festverankerte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المعين للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festverankerte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festverankerte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المعين للتمارين يوم 31.02.2026 23:59`)),
    'impossible المعين stack date rolled over');
});

check('game: مائة وتسعة وتسعين/مائتان إجابة/Festverankert gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وسبعة وتسعين إجابة صحيحة')?.score, 197);
  assert.equal(score('مائة وثمانية وتسعين إجابة صحيحة')?.score, 198);
  assert.equal(score('مائة وتسعة وتسعين إجابة صحيحة')?.score, 199,
    "'مائة وتسعة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وتسعون إجابة صحيحة')?.score, 199);
  assert.equal(score('مائة وتسع وتسعين إجابة صحيحة')?.score, 199);
  assert.equal(score('مائة وتسع وتسعون إجابة صحيحة')?.score, 199);
  assert.equal(score('مائتان إجابة صحيحة')?.score, 200);
  assert.equal(score('مائتين إجابة صحيحة')?.score, 200);
  assert.equal(score('einhundertsiebenundneunzig richtige Antworten')?.score, 197);
  assert.equal(score('einhundertachtundneunzig richtige Antworten')?.score, 198);
  assert.equal(score('einhundertneunundneunzig richtige Antworten')?.score, 199);
  assert.equal(score('hundertundneunundneunzig richtige Antworten')?.score, 199);
  assert.equal(score('zweihundert richtige Antworten')?.score, 200);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وست وثلاثون دقيقة'), 14160);
  for (const [forms, want] of [
    [['مائتان وسبع وثلاثون دقيقة', 'مائتان وسبعة وثلاثون دقيقة', 'مائتان وسبع وثلاثين دقيقة', 'مائتان وسبعة وثلاثين دقيقة', 'مائتين وسبع وثلاثون دقيقة', 'مائتين وسبعة وثلاثين دقيقة'], 14220],
    [['مائتان وثمان وثلاثون دقيقة', 'مائتان وثمانية وثلاثون دقيقة', 'مائتان وثمان وثلاثين دقيقة', 'مائتان وثمانية وثلاثين دقيقة', 'مائتين وثمان وثلاثون دقيقة', 'مائتين وثمانية وثلاثين دقيقة'], 14280],
    [['مائتان وتسع وثلاثون دقيقة', 'مائتان وتسعة وثلاثون دقيقة', 'مائتان وتسع وثلاثين دقيقة', 'مائتان وتسعة وثلاثين دقيقة', 'مائتين وتسع وثلاثون دقيقة', 'مائتين وتسعة وثلاثين دقيقة'], 14340],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertsechsunddreißig Minuten'), 14160);
  assert.equal(dur('zweihundertsiebenunddreißig Minuten'), 14220);
  assert.equal(dur('zweihundertundsiebenunddreißig Minuten'), 14220);
  assert.equal(dur('zweihundertachtunddreißig Minuten'), 14280);
  assert.equal(dur('zweihundertundachtunddreißig Minuten'), 14280);
  assert.equal(dur('zweihundertneununddreißig Minuten'), 14340);
  assert.equal(dur('zweihundertundneununddreißig Minuten'), 14340);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festgeschrieben gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festverankert gemacht du hast gewonnen', 'Festverankert gemacht! Du hast gewonnen', 'Festverankert gemacht, du hast bestanden', 'Festverankert gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festverankert gemacht, du hast noch nicht gewonnen', 'Festverankert gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festverankert gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festverankert gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعين/تسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وثمانين مليارا ونصف', 89500000000],
    ['تسعين مليارا ونصف', 90500000000],
    ['تسعون مليارا ونصف', 90500000000],
    ['neunzigeinhalb Milliarden', 90500000000],
    ['تسعين تريليونا', 90000000000000],
    ['تسعون تريليونا', 90000000000000],
    ['neunzig Billionen', 90000000000000],
    ['٨٩٫٥ مليار', 89500000000],
    ['٩٠٫٥ مليار', 90500000000],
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

check('verbs: den neuen schwierigen Weg wandern/die neuen schwierigen Wege klettern/den neuen schwierigen Weg tanzen (bare probed)', () => {
  assert.equal(getVerbByInfinitive('wandern')?.infinitive, 'wandern');
  assert.equal(getVerbByInfinitive('klettern')?.infinitive, 'klettern');
  assert.equal(getVerbByInfinitive('tanzen')?.infinitive, 'tanzen');
  for (const [v, want] of [
    ['den neuen schwierigen Weg wandern', 'wandern'],
    ['einen neuen schwierigen Weg wandern', 'wandern'],
    ['die neuen schwierigen Wege wandern', 'wandern'],
    ['den neuen schwierigen Weg klettern', 'klettern'],
    ['einen neuen schwierigen Weg klettern', 'klettern'],
    ['die neuen schwierigen Wege klettern', 'klettern'],
    ['den neuen schwierigen Weg tanzen', 'tanzen'],
    ['einen neuen schwierigen Weg tanzen', 'tanzen'],
    ['die neuen schwierigen Wege tanzen', 'tanzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // wandern/klettern/tanzen are not separable — ich wandere/klettere/tanze.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg wandern')?.ich, 'wandere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege klettern')?.ich, 'klettere');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg tanzen')?.ich, 'tanze');
  assert.ok(searchVerbs('den neuen schwierigen Weg wandern').some((v) => v.infinitive === 'wandern'),
    "search 'den neuen schwierigen Weg wandern' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege klettern').some((v) => v.infinitive === 'klettern'),
    "search 'die neuen schwierigen Wege klettern' empty");
});

check('worksheet numeral: الألف والخمسين (1050) definite oblique kin/الألف والخمسون neighbour/neunzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والتسعة والأربعون'), '1049');
  assert.equal(num('الألف والخمسون'), '1050');
  assert.equal(num('الألف وخمسون'), '1050');
  assert.equal(num('الألف وخمسين'), '1050');
  assert.equal(num('neunundachtzigtausendstes'), '89000.');
  assert.equal(num('الألف والخمسين'), '1050', "'الألف والخمسين' got no badge");
  assert.equal(num('neunzigtausendster'), '90000.');
  assert.equal(num('neunzigtausendsten'), '90000.');
  assert.equal(num('neunzigtausendstem'), '90000.');
  assert.equal(num('neunzigtausendstes'), '90000.');
  assert.equal(num('تسعين مليارا ونصف'), '90500000000');
  assert.equal(num('تسعون مليارا ونصف'), '90500000000');
  assert.equal(num('neunzigeinhalb Milliarden'), '90500000000');
  assert.equal(num('تسعين تريليونا'), '90000000000000');
  assert.equal(num('تسعون تريليونا'), '90000000000000');
  assert.equal(num('neunzig Billionen'), '90000000000000');
  assert.equal(num('٩٠٫٥ مليار'), '90500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة نجمية/stellar copy neighbours, نسخة كوكبية/planetary copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة مجرية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة نجمية'), 'Set');
  assert.equal(stripCopySuffix('Set galactic copy'), 'Set');
  assert.equal(stripCopySuffix('Set stellar copy'), 'Set');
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
  assert.equal(stripCopySuffix('Planetary Copy lernen'), 'Planetary Copy lernen');
  assert.equal(stripCopySuffix('نسخة كوكبية Set'), 'نسخة كوكبية Set');
});

check('dictation deck: wandern/klettern/tanzen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'wandern', arabic: 'يتجول' },
    { id: '2', german: 'den schwierigen Weg wandern', arabic: 'يتجول الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg wandern', arabic: 'يتجول الطريق الجديد الصعب' },
    { id: '4', german: 'klettern', arabic: 'يتسلق' },
    { id: '5', german: 'die neuen schwierigen Wege klettern', arabic: 'يتسلق الطرق الجديدة الصعبة' },
    { id: '6', german: 'tanzen', arabic: 'يرقص' },
    { id: '7', german: 'den neuen schwierigen Weg tanzen', arabic: 'يرقص الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['wandern', 'klettern', 'tanzen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأبطأ الخيارات + langsamste Wahlmöglichkeiten/Optionen (probed failing, schnellste kin, الأسرع neighbour works)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبطأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبطأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبطأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبطأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwächste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die langsamste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die langsamste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die langsamste Antwort aus den Optionen'), 'multiple_choice',
    'folded langsamste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die langsamste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schnellste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schnellste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schnellste Antwort aus den Optionen'), 'multiple_choice');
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
