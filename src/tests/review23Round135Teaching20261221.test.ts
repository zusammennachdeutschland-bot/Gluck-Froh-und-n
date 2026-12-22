// Review23 ROUND135 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R134 (dedup vs R133+R134): deadline adjective stack +
// المتعلق/dazugehörende permutations (+Übung/Hausaufgaben, impossible
// NaN; المرتبط/verbundene probed, also fail — next kin); results
// مائة وتسعة وسبعين/مائة وثمانين إجابة صحيحة (179-180) +
// German/durations 207-209/Dazugehörend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ثمانين مليارا
// ونصف 80.5B/تريليونا + German/Arabic-Indic decimal across every
// duplicated parser (caps kept); verbs two-adjective objects die
// neuen schwierigen Zahlen rechnen/die neuen schwierigen Zahlen
// zählen/die neuen schwierigen Längen messen verbEngine/worksheet/
// dictation twins (bare rechnen/zählen/messen already work, none
// separable: ich rechne/zähle/messe), ß not folded; numerals الألف
// والسبعة والثلاثون (1037)/الألف والثمانية والثلاثون (1038)
// definite-swap (1037/1038 indefinite + السابع/الثامن neighbours
// already work)/achtzigtausendstes; copy نسخة وزارية/ministerial
// copy bare+bracketed+definite new (نسخة حكومية/governmental copy
// already work), leading untouched; grammar اختر الجواب الأفتح من
// بين الخيارات kin/Wähle die schärfste Antwort aus den
// Wahlmöglichkeiten kin -> multiple_choice (الأعمق/tiefste
// neighbours already work), matching/true-false stay partials
// (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round135Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende';

check('deadline: موعد التسليم النهائي adjective stack + المتعلق/dazugehörende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المنتمي للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Zugehörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المتعلق للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المتعلق للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المتعلق للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المتعلق للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} متعلق لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} متعلق لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} متعلق لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي متعلق لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} dazugehörende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} dazugehörende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} dazugehörende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Dazugehörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte dazugehörende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige dazugehörende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} dazugehörende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … dazugehörende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المتعلق للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} dazugehörende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible dazugehörende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المتعلق للتمارين يوم 31.02.2026 23:59`)),
    'impossible المتعلق stack date rolled over');
});

check('game: مائة وتسعة وسبعين/مائة وثمانين إجابة/Dazugehörend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وسبعة وسبعين إجابة صحيحة')?.score, 177);
  assert.equal(score('مائة وثمانية وسبعين إجابة صحيحة')?.score, 178);
  assert.equal(score('مائة وتسعة وسبعين إجابة صحيحة')?.score, 179,
    "'مائة وتسعة وسبعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وسبعون إجابة صحيحة')?.score, 179);
  assert.equal(score('مائة وثمانين إجابة صحيحة')?.score, 180);
  assert.equal(score('مائة وثمانون إجابة صحيحة')?.score, 180);
  assert.equal(score('einhundertsiebenundsiebzig richtige Antworten')?.score, 177);
  assert.equal(score('einhundertneunundsiebzig richtige Antworten')?.score, 179);
  assert.equal(score('einhundertachtzig richtige Antworten')?.score, 180);
  assert.equal(score('hundertundneunundsiebzig richtige Antworten')?.score, 179);
  assert.equal(score('hundertundachtzig richtige Antworten')?.score, 180);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وست دقيقة'), 12360);
  assert.equal(dur('مائتان وسبع دقيقة'), 12420);
  assert.equal(dur('مائتان وسبعة دقيقة'), 12420);
  assert.equal(dur('مائتين وسبع دقيقة'), 12420);
  assert.equal(dur('مائتين وسبعة دقيقة'), 12420);
  assert.equal(dur('مائتان وثماني دقيقة'), 12480);
  assert.equal(dur('مائتان وثمانية دقيقة'), 12480);
  assert.equal(dur('مائتين وثماني دقيقة'), 12480);
  assert.equal(dur('مائتين وثمانية دقيقة'), 12480);
  assert.equal(dur('مائتان وتسع دقيقة'), 12540);
  assert.equal(dur('مائتان وتسعة دقيقة'), 12540);
  assert.equal(dur('مائتين وتسع دقيقة'), 12540);
  assert.equal(dur('مائتين وتسعة دقيقة'), 12540);
  assert.equal(dur('zweihundertsechs Minuten'), 12360);
  assert.equal(dur('zweihundertsieben Minuten'), 12420);
  assert.equal(dur('zweihundertundsieben Minuten'), 12420);
  assert.equal(dur('zweihundertacht Minuten'), 12480);
  assert.equal(dur('zweihundertundacht Minuten'), 12480);
  assert.equal(dur('zweihundertneun Minuten'), 12540);
  assert.equal(dur('zweihundertundneun Minuten'), 12540);
  for (const p of ['Dazugehörend gemacht du hast gewonnen', 'Dazugehörend gemacht! Du hast gewonnen', 'Dazugehörend gemacht, du hast bestanden', 'Dazugehörend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Dazugehörend gemacht, du hast noch nicht gewonnen', 'Dazugehörend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Dazugehörend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Dazugehörend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثمانين/ثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وسبعين مليارا ونصف', 79500000000],
    ['ثمانين مليارا ونصف', 80500000000],
    ['ثمانون مليارا ونصف', 80500000000],
    ['achtzigeinhalb Milliarden', 80500000000],
    ['ثمانين تريليونا', 80000000000000],
    ['ثمانون تريليونا', 80000000000000],
    ['achtzig Billionen', 80000000000000],
    ['٧٩٫٥ مليار', 79500000000],
    ['٨٠٫٥ مليار', 80500000000],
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

check('verbs: die neuen schwierigen Zahlen rechnen/die neuen schwierigen Zahlen zählen/die neuen schwierigen Längen messen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('rechnen')?.infinitive, 'rechnen');
  assert.equal(getVerbByInfinitive('zählen')?.infinitive, 'zählen');
  assert.equal(getVerbByInfinitive('messen')?.infinitive, 'messen');
  for (const [v, want] of [
    ['die neuen schwierigen Zahlen rechnen', 'rechnen'],
    ['die neue schwierige Zahl rechnen', 'rechnen'],
    ['eine neue schwierige Zahl rechnen', 'rechnen'],
    ['die neuen schwierigen Zahlen zählen', 'zählen'],
    ['die neue schwierige Zahl zählen', 'zählen'],
    ['eine neue schwierige Zahl zählen', 'zählen'],
    ['die neuen schwierigen Längen messen', 'messen'],
    ['die neue schwierige Länge messen', 'messen'],
    ['eine neue schwierige Länge messen', 'messen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // rechnen/zählen/messen are not separable — ich rechne/zähle/messe.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Zahlen rechnen')?.ich, 'rechne');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Zahlen zählen')?.ich, 'zähle');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Längen messen')?.ich, 'messe');
  assert.ok(searchVerbs('die neuen schwierigen Zahlen rechnen').some((v) => v.infinitive === 'rechnen'),
    "search 'die neuen schwierigen Zahlen rechnen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Längen messen').some((v) => v.infinitive === 'messen'),
    "search 'die neuen schwierigen Längen messen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والسبعة والثلاثون (1037)/الألف والثمانية والثلاثون (1038) definite-swap/achtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والخمسة والثلاثون'), '1035');
  assert.equal(num('الألف والستة والثلاثون'), '1036');
  assert.equal(num('الألف وسبعة وثلاثون'), '1037');
  assert.equal(num('الألف وسبع وثلاثون'), '1037');
  assert.equal(num('الألف والسابع والثلاثون'), '1037');
  assert.equal(num('الألف وثمانية وثلاثون'), '1038');
  assert.equal(num('الألف وثماني وثلاثون'), '1038');
  assert.equal(num('الألف والثامن والثلاثون'), '1038');
  assert.equal(num('neunundsiebzigtausendstes'), '79000.');
  assert.equal(num('الألف والسبعة والثلاثون'), '1037', "'الألف والسبعة والثلاثون' got no badge");
  assert.equal(num('الألف والسبعة والثلاثين'), '1037');
  assert.equal(num('الألف والسبع والثلاثون'), '1037');
  assert.equal(num('الألف والسبع والثلاثين'), '1037');
  assert.equal(num('الألف والثمانية والثلاثون'), '1038', "'الألف والثمانية والثلاثون' got no badge");
  assert.equal(num('الألف والثمانية والثلاثين'), '1038');
  assert.equal(num('الألف والثماني والثلاثون'), '1038');
  assert.equal(num('الألف والثماني والثلاثين'), '1038');
  assert.equal(num('achtzigtausendster'), '80000.');
  assert.equal(num('achtzigtausendsten'), '80000.');
  assert.equal(num('achtzigtausendstem'), '80000.');
  assert.equal(num('achtzigtausendstes'), '80000.');
  assert.equal(num('ثمانين مليارا ونصف'), '80500000000');
  assert.equal(num('ثمانون مليارا ونصف'), '80500000000');
  assert.equal(num('achtzigeinhalb Milliarden'), '80500000000');
  assert.equal(num('ثمانين تريليونا'), '80000000000000');
  assert.equal(num('achtzig Billionen'), '80000000000000');
  assert.equal(num('٨٠٫٥ مليار'), '80500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة حكومية/governmental copy neighbours, نسخة وزارية/ministerial copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة عامة'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة حكومية'), 'Set');
  assert.equal(stripCopySuffix('Set public copy'), 'Set');
  assert.equal(stripCopySuffix('Set governmental copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة وزارية'), 'Set');
  assert.equal(stripCopySuffix('Set ministerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة وزارية)'), 'Set');
  assert.equal(stripCopySuffix('Set [وزارية]'), 'Set');
  assert.equal(stripCopySuffix('Set {وزارية}'), 'Set');
  assert.equal(stripCopySuffix('Set «وزارية»'), 'Set');
  assert.equal(stripCopySuffix('Set (ministerial copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الوزارية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة وزارية'), 'Set');
  assert.equal(stripCopySuffix('Set - ministerial copy'), 'Set');
  assert.equal(stripCopySuffix('Ministerial Copy lernen'), 'Ministerial Copy lernen');
  assert.equal(stripCopySuffix('نسخة وزارية Set'), 'نسخة وزارية Set');
});

check('dictation deck: rechnen/zählen/messen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'rechnen', arabic: 'يحسب' },
    { id: '2', german: 'die schwierigen Zahlen rechnen', arabic: 'يحسب الأرقام الصعبة' },
    { id: '3', german: 'die neuen schwierigen Zahlen rechnen', arabic: 'يحسب الأرقام الجديدة الصعبة' },
    { id: '4', german: 'zählen', arabic: 'يعد' },
    { id: '5', german: 'die neuen schwierigen Zahlen zählen', arabic: 'يعد الأرقام الجديدة الصعبة' },
    { id: '6', german: 'messen', arabic: 'يقيس' },
    { id: '7', german: 'die neuen schwierigen Längen messen', arabic: 'يقيس الأطوال الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['rechnen', 'zählen', 'messen'],
    'same word dealt again Zahlen/Längen form');
});

check('grammar types: اختر الجواب الأفتح من بين الخيارات/Wähle die schärfste Antwort aus den Wahlmöglichkeiten (الأعمق/tiefste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمض من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعمق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفتح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفتح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفتح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفتح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفتح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die tiefste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schärfste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schaerfste Antwort aus den Wahlmoeglichkeiten'), null,
    'ä/ö folded to ae/oe');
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
