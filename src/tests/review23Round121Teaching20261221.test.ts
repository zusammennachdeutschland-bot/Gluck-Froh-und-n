// Review23 ROUND121 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R120 (dedup vs R119+R120): deadline adjective stack +
// المحفز/motivierende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وواحد وخمسين/مائة واثنين وخمسين إجابة صحيحة (151-152) +
// German/durations 165-167/Motivierend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ستة وستين
// مليارا ونصف 66.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion charakterisieren/die neuen schwierigen
// Wörter dokumentieren/die alten schwierigen Fragen moderieren
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والتسعة (1009)/الألف والعشرة (1010) definite-swap
// (الألف وتسعة/الألف وعشرة neighbours already work)/
// sechsundsechzigtausendsten neighbour already works; copy
// نسخة مكررة/duplicated copy bracketed+definite stripped (bare
// نسخة مكررة already worked), leading untouched; grammar اختر
// الجواب الأدق/الأوثق من بين الخيارات kin/Wähle die deutlichste
// (neighbour)/größte Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null),
// ß not folded (groesste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round121Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المحفز';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش محفز';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende motivierende';

check('deadline: موعد التسليم النهائي adjective stack + المحفز/motivierende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المحفز للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحفز للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحفز للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المحفز للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} محفز لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محفز لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محفز لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي محفز لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} motivierende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} motivierende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} motivierende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Motivierende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte motivierende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige motivierende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} motivierende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … motivierende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المحفز للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} motivierende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible motivierende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المحفز للتمارين يوم 31.02.2026 23:59`)),
    'impossible المحفز stack date rolled over');
});

check('game: مائة وواحد وخمسين/مائة واثنين وخمسين إجابة/Motivierend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وخمسين إجابة صحيحة')?.score, 150);
  assert.equal(score('مائة وواحد وخمسين إجابة صحيحة')?.score, 151,
    "'مائة وواحد وخمسين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وخمسون إجابة صحيحة')?.score, 151);
  assert.equal(score('مائة واثنين وخمسين إجابة صحيحة')?.score, 152);
  assert.equal(score('مائة واثنان وخمسون إجابة صحيحة')?.score, 152);
  assert.equal(score('einhundertfünfzig richtige Antworten')?.score, 150);
  assert.equal(score('einhunderteinundfünfzig richtige Antworten')?.score, 151);
  assert.equal(score('einhundertzweiundfünfzig richtige Antworten')?.score, 152);
  assert.equal(score('hundertundeinundfünfzig richtige Antworten')?.score, 151);
  assert.equal(score('hundertundzweiundfünfzig richtige Antworten')?.score, 152);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وأربعة وستين دقيقة'), 9840);
  assert.equal(dur('مائة وخمسة وستين دقيقة'), 9900);
  assert.equal(dur('مائة وخمسة وستون دقيقة'), 9900);
  assert.equal(dur('مائة وستة وستين دقيقة'), 9960);
  assert.equal(dur('مائة وستة وستون دقيقة'), 9960);
  assert.equal(dur('مائة وسبعة وستين دقيقة'), 10020);
  assert.equal(dur('مائة وسبعة وستون دقيقة'), 10020);
  assert.equal(dur('einhundertvierundsechzig Minuten'), 9840);
  assert.equal(dur('einhundertfünfundsechzig Minuten'), 9900);
  assert.equal(dur('einhundertsechsundsechzig Minuten'), 9960);
  assert.equal(dur('einhundertsiebenundsechzig Minuten'), 10020);
  for (const p of ['Motivierend gemacht du hast gewonnen', 'Motivierend gemacht! Du hast gewonnen', 'Motivierend gemacht, du hast bestanden', 'Motivierend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Motivierend gemacht, du hast noch nicht gewonnen', 'Motivierend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Motivierend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Motivierend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وستين/ستة وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وستين مليارا ونصف', 65500000000],
    ['ستة وستين مليارا ونصف', 66500000000],
    ['ستة وستون مليارا ونصف', 66500000000],
    ['sechsundsechzigeinhalb Milliarden', 66500000000],
    ['ستة وستين تريليونا', 66000000000000],
    ['ستة وستون تريليونا', 66000000000000],
    ['sechsundsechzig Billionen', 66000000000000],
    ['٦٥٫٥ مليار', 65500000000],
    ['٦٦٫٥ مليار', 66500000000],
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

check('verbs: die lange schwierige Lektion charakterisieren/die neuen schwierigen Wörter dokumentieren/die alten schwierigen Fragen moderieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen moderieren')?.infinitive, 'moderieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion charakterisieren', 'charakterisieren'],
    ['eine lange schwierige Lektion charakterisieren', 'charakterisieren'],
    ['die neuen schwierigen Wörter dokumentieren', 'dokumentieren'],
    ['das neue schwierige Wort dokumentieren', 'dokumentieren'],
    ['ein neues schwieriges Wort dokumentieren', 'dokumentieren'],
    ['die alten schwierigen Fragen moderieren', 'moderieren'],
    ['die alte schwierige Frage moderieren', 'moderieren'],
    ['eine alte schwierige Frage moderieren', 'moderieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion charakterisieren')?.ich, 'charakterisiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter dokumentieren')?.ich, 'dokumentiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen moderieren')?.ich, 'moderiere');
  assert.ok(searchVerbs('die lange schwierige Lektion charakterisieren').some((v) => v.infinitive === 'charakterisieren'),
    "search 'die lange schwierige Lektion charakterisieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen moderieren').some((v) => v.infinitive === 'moderieren'),
    "search 'die alten schwierigen Fragen moderieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والتسعة (1009)/الألف والعشرة (1010) definite-swap/sechsundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثمانية'), '1008');
  assert.equal(num('الألف وتسعة'), '1009');
  assert.equal(num('الألف وعشرة'), '1010');
  assert.equal(num('fünfundsechzigtausendsten'), '65000.');
  assert.equal(num('الألف والتسعة'), '1009', "'الألف والتسعة' got no badge");
  assert.equal(num('الألف والعشرة'), '1010');
  assert.equal(num('sechsundsechzigtausendster'), '66000.');
  assert.equal(num('sechsundsechzigtausendsten'), '66000.');
  assert.equal(num('sechsundsechzigtausendstem'), '66000.');
  assert.equal(num('ستة وستين مليارا ونصف'), '66500000000');
  assert.equal(num('ستة وستون مليارا ونصف'), '66500000000');
  assert.equal(num('sechsundsechzigeinhalb Milliarden'), '66500000000');
  assert.equal(num('ستة وستين تريليونا'), '66000000000000');
  assert.equal(num('sechsundsechzig Billionen'), '66000000000000');
  assert.equal(num('٦٦٫٥ مليار'), '66500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مهجرة neighbor, نسخة مكررة/duplicated copy bracketed+definite new (bare already worked)', () => {
  assert.equal(stripCopySuffix('Set نسخة مهجرة'), 'Set');
  assert.equal(stripCopySuffix('Set migrated copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مكررة'), 'Set');
  assert.equal(stripCopySuffix('Set duplicated copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مكررة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مكررة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مكررة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مكررة»'), 'Set');
  assert.equal(stripCopySuffix('Set (duplicated copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المكررة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مكررة'), 'Set');
  assert.equal(stripCopySuffix('Duplicated Copy lernen'), 'Duplicated Copy lernen');
  assert.equal(stripCopySuffix('نسخة مكررة Set'), 'نسخة مكررة Set');
});

check('dictation deck: charakterisieren/dokumentieren/moderieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'charakterisieren', arabic: 'يصف' },
    { id: '2', german: 'die schwierige Lektion charakterisieren', arabic: 'يصف الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion charakterisieren', arabic: 'يصف الدرس الطويل الصعب' },
    { id: '4', german: 'dokumentieren', arabic: 'يوثّق' },
    { id: '5', german: 'die neuen schwierigen Wörter dokumentieren', arabic: 'يوثّق الكلمات الجديدة الصعبة' },
    { id: '6', german: 'moderieren', arabic: 'يدير' },
    { id: '7', german: 'die alten schwierigen Fragen moderieren', arabic: 'يدير الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['charakterisieren', 'dokumentieren', 'moderieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأدق/الأوثق من بين الخيارات/Wähle die deutlichste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوثق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوثق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die deutlichste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die deutlichste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die groesste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ß folded to ss: superseded by R161 folded alias');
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
