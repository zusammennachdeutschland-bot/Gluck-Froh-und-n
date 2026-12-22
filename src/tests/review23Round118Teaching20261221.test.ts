// Review23 ROUND118 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R117: deadline adjective stack + المطرب/beseligende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وخمسة وأربعين/مائة وستة وأربعين إجابة صحيحة (145-146) +
// German/durations 156-158/Beseligend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters تلاتة وستين
// مليارا ونصف 63.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion interpretieren/die neuen schwierigen
// Wörter definieren/die alten schwierigen Fragen formulieren
// verbEngine/worksheet/dictation, ß not folded; numerals
// الألف وتلاتة (1003)/الألف واربع (1004) probe-swap
// (الألف وثلاثة/الألف وأربعة neighbours already work)/
// dreiundsechzigtausendsten neighbour already works; copy
// نسخة مسجلة/recorded copy bare+bracketed stripped, leading
// untouched; dictation twins interpretieren/definieren/formulieren
// once; grammar اختر الجواب الأوهج/الأبرق من بين الخيارات kin/Wähle
// die blendendste/gleißendste Antwort aus den Wahlmöglichkeiten kin
// -> multiple_choice, matching/true-false stay partials (null),
// ß not folded (gleissendste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round118Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende';

check('deadline: موعد التسليم النهائي adjective stack + المطرب/beseligende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المطرب للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المطرب للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المطرب للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المطرب للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مطرب لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مطرب لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مطرب لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مطرب لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} beseligende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} beseligende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} beseligende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Beseligende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte beseligende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige beseligende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} beseligende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … beseligende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المطرب للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} beseligende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible beseligende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المطرب للتمارين يوم 31.02.2026 23:59`)),
    'impossible المطرب stack date rolled over');
});

check('game: مائة وخمسة وأربعين/مائة وستة وأربعين إجابة/Beseligend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعة وأربعين إجابة صحيحة')?.score, 144);
  assert.equal(score('مائة وخمسة وأربعين إجابة صحيحة')?.score, 145,
    "'مائة وخمسة وأربعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وأربعون إجابة صحيحة')?.score, 145);
  assert.equal(score('مائة وستة وأربعين إجابة صحيحة')?.score, 146);
  assert.equal(score('مائة وستة وأربعون إجابة صحيحة')?.score, 146);
  assert.equal(score('einhundertvierundvierzig richtige Antworten')?.score, 144);
  assert.equal(score('einhundertfünfundvierzig richtige Antworten')?.score, 145);
  assert.equal(score('einhundertsechsundvierzig richtige Antworten')?.score, 146);
  assert.equal(score('hundertundfünfundvierzig richtige Antworten')?.score, 145);
  assert.equal(score('hundertundsechsundvierzig richtige Antworten')?.score, 146);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وخمسة وخمسين دقيقة'), 9300);
  assert.equal(dur('مائة وستة وخمسين دقيقة'), 9360);
  assert.equal(dur('مائة وستة وخمسون دقيقة'), 9360);
  assert.equal(dur('مائة وسبعة وخمسين دقيقة'), 9420);
  assert.equal(dur('مائة وسبعة وخمسون دقيقة'), 9420);
  assert.equal(dur('مائة وثمانية وخمسين دقيقة'), 9480);
  assert.equal(dur('مائة وثمانية وخمسون دقيقة'), 9480);
  assert.equal(dur('einhundertfünfundfünfzig Minuten'), 9300);
  assert.equal(dur('einhundertsechsundfünfzig Minuten'), 9360);
  assert.equal(dur('einhundertsiebenundfünfzig Minuten'), 9420);
  assert.equal(dur('einhundertachtundfünfzig Minuten'), 9480);
  for (const p of ['Beseligend gemacht du hast gewonnen', 'Beseligend gemacht! Du hast gewonnen', 'Beseligend gemacht, du hast bestanden', 'Beseligend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Beseligend gemacht, du hast noch nicht gewonnen', 'Beseligend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Beseligend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Beseligend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تلاتة وستين/ثلاثة وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اتنين وستين مليارا ونصف', 62500000000],
    ['تلاتة وستين مليارا ونصف', 63500000000],
    ['ثلاثة وستين مليارا ونصف', 63500000000],
    ['ثلاثة وستون مليارا ونصف', 63500000000],
    ['dreiundsechzigeinhalb Milliarden', 63500000000],
    ['تلاتة وستين تريليونا', 63000000000000],
    ['ثلاثة وستون تريليونا', 63000000000000],
    ['dreiundsechzig Billionen', 63000000000000],
    ['٦٢٫٥ مليار', 62500000000],
    ['٦٣٫٥ مليار', 63500000000],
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

check('verbs: die lange schwierige Lektion interpretieren/die neuen schwierigen Wörter definieren/die alten schwierigen Fragen formulieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen analysieren')?.infinitive, 'analysieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion interpretieren', 'interpretieren'],
    ['eine lange schwierige Lektion interpretieren', 'interpretieren'],
    ['die neuen schwierigen Wörter definieren', 'definieren'],
    ['das neue schwierige Wort definieren', 'definieren'],
    ['ein neues schwieriges Wort definieren', 'definieren'],
    ['die alten schwierigen Fragen formulieren', 'formulieren'],
    ['die alte schwierige Frage formulieren', 'formulieren'],
    ['eine alte schwierige Frage formulieren', 'formulieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion interpretieren')?.ich, 'interpretiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter definieren')?.ich, 'definiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen formulieren')?.ich, 'formuliere');
  assert.ok(searchVerbs('die lange schwierige Lektion interpretieren').some((v) => v.infinitive === 'interpretieren'),
    "search 'die lange schwierige Lektion interpretieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen formulieren').some((v) => v.infinitive === 'formulieren'),
    "search 'die alten schwierigen Fragen formulieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف وتلاتة (1003)/الألف واربع (1004) probe-swap/dreiundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف واتنين'), '1002');
  assert.equal(num('الألف وثلاثة'), '1003');
  assert.equal(num('الألف وأربعة'), '1004');
  assert.equal(num('zweiundsechzigtausendsten'), '62000.');
  assert.equal(num('الألف وتلاتة'), '1003', "'الألف وتلاتة' got no badge");
  assert.equal(num('الألف واربع'), '1004');
  assert.equal(num('dreiundsechzigtausendster'), '63000.');
  assert.equal(num('dreiundsechzigtausendsten'), '63000.');
  assert.equal(num('dreiundsechzigtausendstem'), '63000.');
  assert.equal(num('تلاتة وستين مليارا ونصف'), '63500000000');
  assert.equal(num('ثلاثة وستون مليارا ونصف'), '63500000000');
  assert.equal(num('dreiundsechzigeinhalb Milliarden'), '63500000000');
  assert.equal(num('تلاتة وستين تريليونا'), '63000000000000');
  assert.equal(num('dreiundsechzig Billionen'), '63000000000000');
  assert.equal(num('٦٢٫٥ مليار'), '62500000000');
  assert.equal(num('٦٣٫٥ مليار'), '63500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مودعة neighbor, نسخة مسجلة/recorded copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مودعة'), 'Set');
  assert.equal(stripCopySuffix('Set deposited copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مسجلة'), 'Set');
  assert.equal(stripCopySuffix('Set recorded copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مسجلة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مسجلة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مسجلة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مسجلة»'), 'Set');
  assert.equal(stripCopySuffix('Set (recorded copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المسجلة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مسجلة'), 'Set');
  assert.equal(stripCopySuffix('Recorded Copy lernen'), 'Recorded Copy lernen');
  assert.equal(stripCopySuffix('نسخة مسجلة Set'), 'نسخة مسجلة Set');
});

check('dictation deck: interpretieren/definieren/formulieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'interpretieren', arabic: 'يفسر' },
    { id: '2', german: 'die schwierige Lektion interpretieren', arabic: 'يفسر الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion interpretieren', arabic: 'يفسر الدرس الطويل الصعب' },
    { id: '4', german: 'definieren', arabic: 'يعرّف' },
    { id: '5', german: 'die neuen schwierigen Wörter definieren', arabic: 'يعرّف الكلمات الجديدة الصعبة' },
    { id: '6', german: 'formulieren', arabic: 'يصيغ' },
    { id: '7', german: 'die alten schwierigen Fragen formulieren', arabic: 'يصيغ الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['interpretieren', 'definieren', 'formulieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأوهج/الأبرق من بين الخيارات/Wähle die blendendste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسطع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوهج من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوهج من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوهج من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوهج من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوهج من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die blendendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die blendendste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die gleißendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die gleissendste Antwort aus den Wahlmoeglichkeiten'), null,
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
