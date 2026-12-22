// Review23 ROUND119 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R118: deadline adjective stack + المنعش/erfrischende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وسبعة وأربعين/مائة وثمانية وأربعين إجابة صحيحة (147-148) +
// German/durations 159-161/Erfrischend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters اربعة وستين
// مليارا ونصف 64.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion kommentieren/die neuen schwierigen
// Wörter zitieren/die alten schwierigen Fragen argumentieren
// verbEngine/worksheet/dictation, ß not folded; numerals
// الألف والخمسة (1005)/الألف والستة (1006) definite-swap
// (الألف وخمسة/الألف وستة neighbours already work)/
// vierundsechzigtausendsten neighbour already works; copy
// نسخة منقولة/transferred copy bare+bracketed stripped, leading
// untouched; dictation twins kommentieren/zitieren/argumentieren
// once; grammar اختر الجواب الأبرز/الأظهر من بين الخيارات kin/Wähle
// die hervorstechendste/weißeste Antwort aus den Wahlmöglichkeiten
// kin -> multiple_choice, matching/true-false stay partials (null),
// ß not folded (weisseste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round119Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende';

check('deadline: موعد التسليم النهائي adjective stack + المنعش/erfrischende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المنعش للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنعش للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنعش للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المنعش للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} منعش لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منعش لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منعش لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي منعش لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} erfrischende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} erfrischende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} erfrischende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Erfrischende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte erfrischende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige erfrischende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} erfrischende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … erfrischende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المنعش للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} erfrischende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible erfrischende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المنعش للتمارين يوم 31.02.2026 23:59`)),
    'impossible المنعش stack date rolled over');
});

check('game: مائة وسبعة وأربعين/مائة وثمانية وأربعين إجابة/Erfrischend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة وأربعين إجابة صحيحة')?.score, 146);
  assert.equal(score('مائة وسبعة وأربعين إجابة صحيحة')?.score, 147,
    "'مائة وسبعة وأربعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وأربعون إجابة صحيحة')?.score, 147);
  assert.equal(score('مائة وثمانية وأربعين إجابة صحيحة')?.score, 148);
  assert.equal(score('مائة وثمانية وأربعون إجابة صحيحة')?.score, 148);
  assert.equal(score('einhundertsechsundvierzig richtige Antworten')?.score, 146);
  assert.equal(score('einhundertsiebenundvierzig richtige Antworten')?.score, 147);
  assert.equal(score('einhundertachtundvierzig richtige Antworten')?.score, 148);
  assert.equal(score('hundertundsiebenundvierzig richtige Antworten')?.score, 147);
  assert.equal(score('hundertundachtundvierzig richtige Antworten')?.score, 148);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وثمانية وخمسين دقيقة'), 9480);
  assert.equal(dur('مائة وتسعة وخمسين دقيقة'), 9540);
  assert.equal(dur('مائة وتسعة وخمسون دقيقة'), 9540);
  assert.equal(dur('مائة وستين دقيقة'), 9600);
  assert.equal(dur('مائة وستون دقيقة'), 9600);
  assert.equal(dur('مائة وواحد وستين دقيقة'), 9660);
  assert.equal(dur('مائة وواحد وستون دقيقة'), 9660);
  assert.equal(dur('einhundertachtundfünfzig Minuten'), 9480);
  assert.equal(dur('einhundertneunundfünfzig Minuten'), 9540);
  assert.equal(dur('einhundertsechzig Minuten'), 9600);
  assert.equal(dur('einhunderteinundsechzig Minuten'), 9660);
  for (const p of ['Erfrischend gemacht du hast gewonnen', 'Erfrischend gemacht! Du hast gewonnen', 'Erfrischend gemacht, du hast bestanden', 'Erfrischend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Erfrischend gemacht, du hast noch nicht gewonnen', 'Erfrischend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Erfrischend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Erfrischend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اربعة وستين/أربعة وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تلاتة وستين مليارا ونصف', 63500000000],
    ['اربعة وستين مليارا ونصف', 64500000000],
    ['أربعة وستين مليارا ونصف', 64500000000],
    ['أربعة وستون مليارا ونصف', 64500000000],
    ['vierundsechzigeinhalb Milliarden', 64500000000],
    ['اربعة وستين تريليونا', 64000000000000],
    ['أربعة وستون تريليونا', 64000000000000],
    ['vierundsechzig Billionen', 64000000000000],
    ['٦٣٫٥ مليار', 63500000000],
    ['٦٤٫٥ مليار', 64500000000],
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

check('verbs: die lange schwierige Lektion kommentieren/die neuen schwierigen Wörter zitieren/die alten schwierigen Fragen argumentieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen formulieren')?.infinitive, 'formulieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion kommentieren', 'kommentieren'],
    ['eine lange schwierige Lektion kommentieren', 'kommentieren'],
    ['die neuen schwierigen Wörter zitieren', 'zitieren'],
    ['das neue schwierige Wort zitieren', 'zitieren'],
    ['ein neues schwieriges Wort zitieren', 'zitieren'],
    ['die alten schwierigen Fragen argumentieren', 'argumentieren'],
    ['die alte schwierige Frage argumentieren', 'argumentieren'],
    ['eine alte schwierige Frage argumentieren', 'argumentieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion kommentieren')?.ich, 'kommentiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter zitieren')?.ich, 'zitiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen argumentieren')?.ich, 'argumentiere');
  assert.ok(searchVerbs('die lange schwierige Lektion kommentieren').some((v) => v.infinitive === 'kommentieren'),
    "search 'die lange schwierige Lektion kommentieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen argumentieren').some((v) => v.infinitive === 'argumentieren'),
    "search 'die alten schwierigen Fragen argumentieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والخمسة (1005)/الألف والستة (1006) definite-swap/vierundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف واربع'), '1004');
  assert.equal(num('الألف وخمسة'), '1005');
  assert.equal(num('الألف وستة'), '1006');
  assert.equal(num('dreiundsechzigtausendsten'), '63000.');
  assert.equal(num('الألف والخمسة'), '1005', "'الألف والخمسة' got no badge");
  assert.equal(num('الألف والستة'), '1006');
  assert.equal(num('vierundsechzigtausendster'), '64000.');
  assert.equal(num('vierundsechzigtausendsten'), '64000.');
  assert.equal(num('vierundsechzigtausendstem'), '64000.');
  assert.equal(num('اربعة وستين مليارا ونصف'), '64500000000');
  assert.equal(num('أربعة وستون مليارا ونصف'), '64500000000');
  assert.equal(num('vierundsechzigeinhalb Milliarden'), '64500000000');
  assert.equal(num('اربعة وستين تريليونا'), '64000000000000');
  assert.equal(num('vierundsechzig Billionen'), '64000000000000');
  assert.equal(num('٦٣٫٥ مليار'), '63500000000');
  assert.equal(num('٦٤٫٥ مليار'), '64500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مسجلة neighbor, نسخة منقولة/transferred copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مسجلة'), 'Set');
  assert.equal(stripCopySuffix('Set recorded copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة منقولة'), 'Set');
  assert.equal(stripCopySuffix('Set transferred copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة منقولة)'), 'Set');
  assert.equal(stripCopySuffix('Set [منقولة]'), 'Set');
  assert.equal(stripCopySuffix('Set {منقولة}'), 'Set');
  assert.equal(stripCopySuffix('Set «منقولة»'), 'Set');
  assert.equal(stripCopySuffix('Set (transferred copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المنقولة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة منقولة'), 'Set');
  assert.equal(stripCopySuffix('Transferred Copy lernen'), 'Transferred Copy lernen');
  assert.equal(stripCopySuffix('نسخة منقولة Set'), 'نسخة منقولة Set');
});

check('dictation deck: kommentieren/zitieren/argumentieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kommentieren', arabic: 'يعلّق' },
    { id: '2', german: 'die schwierige Lektion kommentieren', arabic: 'يعلّق على الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion kommentieren', arabic: 'يعلّق على الدرس الطويل الصعب' },
    { id: '4', german: 'zitieren', arabic: 'يقتبس' },
    { id: '5', german: 'die neuen schwierigen Wörter zitieren', arabic: 'يقتبس الكلمات الجديدة الصعبة' },
    { id: '6', german: 'argumentieren', arabic: 'يحاجج' },
    { id: '7', german: 'die alten schwierigen Fragen argumentieren', arabic: 'يحاجج في الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kommentieren', 'zitieren', 'argumentieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأبرز/الأظهر من بين الخيارات/Wähle die hervorstechendste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوهج من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرز من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرز من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرز من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرز من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرز من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأظهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأظهر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die hervorstechendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die hervorstechendste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weißeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die weisseste Antwort aus den Wahlmoeglichkeiten'), null,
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
