// Review23 ROUND122 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R121 (dedup vs R120+R121): deadline adjective stack +
// الملهم/inspirierende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وثلاثة وخمسين/مائة وأربعة وخمسين إجابة صحيحة (153-154) +
// German/durations 168-170/Inspirierend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters سبعة وستين
// مليارا ونصف 67.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion illustrieren/die neuen schwierigen
// Wörter recherchieren/die alten schwierigen Fragen skizzieren
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والأحد عشر (1011)/الألف والاثنا عشر (1012) definite-swap
// (الألف وأحد عشر/الألف واثنا عشر neighbours already work)/
// siebenundsechzigtausendsten neighbour already works; copy
// نسخة إضافية/additional copy (Arabic forms already worked, English
// bare+bracketed new), leading untouched; grammar اختر
// الجواب الأمتن/الأحكم من بين الخيارات kin/Wähle die süßeste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null), ß not folded (suesseste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round122Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende';

check('deadline: موعد التسليم النهائي adjective stack + الملهم/inspirierende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الملهم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الملهم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الملهم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الملهم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} ملهم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} ملهم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} ملهم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي ملهم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} inspirierende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} inspirierende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} inspirierende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Inspirierende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte inspirierende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige inspirierende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} inspirierende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … inspirierende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الملهم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} inspirierende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible inspirierende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الملهم للتمارين يوم 31.02.2026 23:59`)),
    'impossible الملهم stack date rolled over');
});

check('game: مائة وثلاثة وخمسين/مائة وأربعة وخمسين إجابة/Inspirierend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واثنين وخمسين إجابة صحيحة')?.score, 152);
  assert.equal(score('مائة وثلاثة وخمسين إجابة صحيحة')?.score, 153,
    "'مائة وثلاثة وخمسين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وخمسون إجابة صحيحة')?.score, 153);
  assert.equal(score('مائة وأربعة وخمسين إجابة صحيحة')?.score, 154);
  assert.equal(score('مائة وأربعة وخمسون إجابة صحيحة')?.score, 154);
  assert.equal(score('einhundertzweiundfünfzig richtige Antworten')?.score, 152);
  assert.equal(score('einhundertdreiundfünfzig richtige Antworten')?.score, 153);
  assert.equal(score('einhundertvierundfünfzig richtige Antworten')?.score, 154);
  assert.equal(score('hundertunddreiundfünfzig richtige Antworten')?.score, 153);
  assert.equal(score('hundertundvierundfünfzig richtige Antworten')?.score, 154);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وسبعة وستين دقيقة'), 10020);
  assert.equal(dur('مائة وثمانية وستين دقيقة'), 10080);
  assert.equal(dur('مائة وثمانية وستون دقيقة'), 10080);
  assert.equal(dur('مائة وتسعة وستين دقيقة'), 10140);
  assert.equal(dur('مائة وتسعة وستون دقيقة'), 10140);
  assert.equal(dur('مائة وسبعين دقيقة'), 10200);
  assert.equal(dur('مائة وسبعون دقيقة'), 10200);
  assert.equal(dur('einhundertsiebenundsechzig Minuten'), 10020);
  assert.equal(dur('einhundertachtundsechzig Minuten'), 10080);
  assert.equal(dur('einhundertneunundsechzig Minuten'), 10140);
  assert.equal(dur('einhundertsiebzig Minuten'), 10200);
  for (const p of ['Inspirierend gemacht du hast gewonnen', 'Inspirierend gemacht! Du hast gewonnen', 'Inspirierend gemacht, du hast bestanden', 'Inspirierend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Inspirierend gemacht, du hast noch nicht gewonnen', 'Inspirierend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Inspirierend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Inspirierend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وستين/سبعة وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وستين مليارا ونصف', 66500000000],
    ['سبعة وستين مليارا ونصف', 67500000000],
    ['سبعة وستون مليارا ونصف', 67500000000],
    ['siebenundsechzigeinhalb Milliarden', 67500000000],
    ['سبعة وستين تريليونا', 67000000000000],
    ['سبعة وستون تريليونا', 67000000000000],
    ['siebenundsechzig Billionen', 67000000000000],
    ['٦٦٫٥ مليار', 66500000000],
    ['٦٧٫٥ مليار', 67500000000],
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

check('verbs: die lange schwierige Lektion illustrieren/die neuen schwierigen Wörter recherchieren/die alten schwierigen Fragen skizzieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen moderieren')?.infinitive, 'moderieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion illustrieren', 'illustrieren'],
    ['eine lange schwierige Lektion illustrieren', 'illustrieren'],
    ['die neuen schwierigen Wörter recherchieren', 'recherchieren'],
    ['das neue schwierige Wort recherchieren', 'recherchieren'],
    ['ein neues schwieriges Wort recherchieren', 'recherchieren'],
    ['die alten schwierigen Fragen skizzieren', 'skizzieren'],
    ['die alte schwierige Frage skizzieren', 'skizzieren'],
    ['eine alte schwierige Frage skizzieren', 'skizzieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion illustrieren')?.ich, 'illustriere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter recherchieren')?.ich, 'recherchiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen skizzieren')?.ich, 'skizziere');
  assert.ok(searchVerbs('die lange schwierige Lektion illustrieren').some((v) => v.infinitive === 'illustrieren'),
    "search 'die lange schwierige Lektion illustrieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen skizzieren').some((v) => v.infinitive === 'skizzieren'),
    "search 'die alten schwierigen Fragen skizzieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والأحد عشر (1011)/الألف والاثنا عشر (1012) definite-swap/siebenundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والعشرة'), '1010');
  assert.equal(num('الألف وأحد عشر'), '1011');
  assert.equal(num('الألف واثنا عشر'), '1012');
  assert.equal(num('sechsundsechzigtausendsten'), '66000.');
  assert.equal(num('الألف والأحد عشر'), '1011', "'الألف والأحد عشر' got no badge");
  assert.equal(num('الألف والاثنا عشر'), '1012');
  assert.equal(num('siebenundsechzigtausendster'), '67000.');
  assert.equal(num('siebenundsechzigtausendsten'), '67000.');
  assert.equal(num('siebenundsechzigtausendstem'), '67000.');
  assert.equal(num('سبعة وستين مليارا ونصف'), '67500000000');
  assert.equal(num('سبعة وستون مليارا ونصف'), '67500000000');
  assert.equal(num('siebenundsechzigeinhalb Milliarden'), '67500000000');
  assert.equal(num('سبعة وستين تريليونا'), '67000000000000');
  assert.equal(num('siebenundsechzig Billionen'), '67000000000000');
  assert.equal(num('٦٧٫٥ مليار'), '67500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مكررة neighbor, نسخة إضافية/additional copy (Arabic already worked, English new)', () => {
  assert.equal(stripCopySuffix('Set نسخة مكررة'), 'Set');
  assert.equal(stripCopySuffix('Set duplicated copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إضافية'), 'Set');
  assert.equal(stripCopySuffix('Set additional copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة إضافية)'), 'Set');
  assert.equal(stripCopySuffix('Set [إضافية]'), 'Set');
  assert.equal(stripCopySuffix('Set {إضافية}'), 'Set');
  assert.equal(stripCopySuffix('Set «إضافية»'), 'Set');
  assert.equal(stripCopySuffix('Set (additional copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الإضافية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة إضافية'), 'Set');
  assert.equal(stripCopySuffix('Set - additional copy'), 'Set');
  assert.equal(stripCopySuffix('Additional Copy lernen'), 'Additional Copy lernen');
  assert.equal(stripCopySuffix('نسخة إضافية Set'), 'نسخة إضافية Set');
});

check('dictation deck: illustrieren/recherchieren/skizzieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'illustrieren', arabic: 'يوضّح بالصور' },
    { id: '2', german: 'die schwierige Lektion illustrieren', arabic: 'يوضّح الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion illustrieren', arabic: 'يوضّح الدرس الطويل الصعب' },
    { id: '4', german: 'recherchieren', arabic: 'يبحث' },
    { id: '5', german: 'die neuen schwierigen Wörter recherchieren', arabic: 'يبحث الكلمات الجديدة الصعبة' },
    { id: '6', german: 'skizzieren', arabic: 'يرسم مخططا' },
    { id: '7', german: 'die alten schwierigen Fragen skizzieren', arabic: 'يرسم مخطط الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['illustrieren', 'recherchieren', 'skizzieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأمتن/الأحكم من بين الخيارات/Wähle die süßeste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوثق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأمتن من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأمتن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأمتن من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأمتن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأمتن من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأحكم من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأحكم من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die süßeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die suesseste Antwort aus den Wahlmoeglichkeiten'), null,
    'ß folded to ss');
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
