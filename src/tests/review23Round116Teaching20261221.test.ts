// Review23 ROUND116 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R115: deadline adjective stack + المفرح/erfreuliche
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وواحد وأربعين/مائة واتنين وأربعين إجابة صحيحة (141-142) +
// German/durations 150-152/Erfreulich gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters واحد وستين
// مليارا ونصف 61.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion diskutieren/die neuen schwierigen
// Wörter prüfen/die alten schwierigen Fragen ergänzen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والتاسع والتسعون (999, الألف=1000 neighbour)/
// einundsechzigtausendsten neighbour; copy نسخة مخزنة/stored copy
// bare+bracketed stripped, leading untouched; dictation twins
// diskutieren/prüfen/ergänzen once; grammar اختر الجواب
// الأضوأ/الأنور من بين الخيارات kin/Wähle die leuchtendste/
// schimmerndste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round116Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde';

check('deadline: موعد التسليم النهائي adjective stack + المفرح/erfreuliche permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المفرح للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المفرح للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المفرح للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المفرح للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مفرح لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مفرح لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مفرح لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مفرح لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} erfreuliche Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} erfreuliche Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} erfreuliche Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Erfreuliche allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte erfreuliche Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige erfreuliche Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} erfreuliche Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … erfreuliche Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المفرح للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} erfreuliche Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible erfreuliche date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المفرح للتمارين يوم 31.02.2026 23:59`)),
    'impossible المفرح stack date rolled over');
});

check('game: مائة وواحد وأربعين/مائة واتنين وأربعين إجابة/Erfreulich gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعين إجابة صحيحة')?.score, 140);
  assert.equal(score('مائة وواحد وأربعين إجابة صحيحة')?.score, 141,
    "'مائة وواحد وأربعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وأربعون إجابة صحيحة')?.score, 141);
  assert.equal(score('مائة واتنين وأربعين إجابة صحيحة')?.score, 142);
  assert.equal(score('مائة واثنين وأربعين إجابة صحيحة')?.score, 142);
  assert.equal(score('مائة واثنان وأربعون إجابة صحيحة')?.score, 142);
  assert.equal(score('einhundertvierzig richtige Antworten')?.score, 140);
  assert.equal(score('einhunderteinundvierzig richtige Antworten')?.score, 141);
  assert.equal(score('einhundertzweiundvierzig richtige Antworten')?.score, 142);
  assert.equal(score('hundertundeinundvierzig richtige Antworten')?.score, 141);
  assert.equal(score('hundertundzweiundvierzig richtige Antworten')?.score, 142);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتسعة وأربعين دقيقة'), 8940);
  assert.equal(dur('مائة وخمسين دقيقة'), 9000);
  assert.equal(dur('مائة وخمسون دقيقة'), 9000);
  assert.equal(dur('مائة وواحد وخمسين دقيقة'), 9060);
  assert.equal(dur('مائة وواحد وخمسون دقيقة'), 9060);
  assert.equal(dur('مائة واتنين وخمسين دقيقة'), 9120);
  assert.equal(dur('مائة واثنين وخمسين دقيقة'), 9120);
  assert.equal(dur('مائة واثنان وخمسون دقيقة'), 9120);
  assert.equal(dur('einhundertneunundvierzig Minuten'), 8940);
  assert.equal(dur('einhundertfünfzig Minuten'), 9000);
  assert.equal(dur('einhunderteinundfünfzig Minuten'), 9060);
  assert.equal(dur('einhundertzweiundfünfzig Minuten'), 9120);
  for (const p of ['Erfreulich gemacht du hast gewonnen', 'Erfreulich gemacht! Du hast gewonnen', 'Erfreulich gemacht, du hast bestanden', 'Erfreulich gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Erfreulich gemacht, du hast noch nicht gewonnen', 'Erfreulich gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Erfreulich gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Erfreulich gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وستين/واحد وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستين مليارا ونصف', 60500000000],
    ['واحد وستين مليارا ونصف', 61500000000],
    ['واحد وستون مليارا ونصف', 61500000000],
    ['einundsechzigeinhalb Milliarden', 61500000000],
    ['واحد وستين تريليونا', 61000000000000],
    ['واحد وستون تريليونا', 61000000000000],
    ['einundsechzig Billionen', 61000000000000],
    ['٦٠٫٥ مليار', 60500000000],
    ['٦١٫٥ مليار', 61500000000],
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

check('verbs: die lange schwierige Lektion diskutieren/die neuen schwierigen Wörter prüfen/die alten schwierigen Fragen ergänzen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen besprechen')?.infinitive, 'besprechen');
  for (const [v, want] of [
    ['die lange schwierige Lektion diskutieren', 'diskutieren'],
    ['eine lange schwierige Lektion diskutieren', 'diskutieren'],
    ['die neuen schwierigen Wörter prüfen', 'prüfen'],
    ['das neue schwierige Wort prüfen', 'prüfen'],
    ['ein neues schwieriges Wort prüfen', 'prüfen'],
    ['die alten schwierigen Fragen ergänzen', 'ergänzen'],
    ['die alte schwierige Frage ergänzen', 'ergänzen'],
    ['eine alte schwierige Frage ergänzen', 'ergänzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion diskutieren')?.ich, 'diskutiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter prüfen')?.ich, 'prüfe');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen ergänzen')?.ich, 'ergänze');
  assert.ok(searchVerbs('die lange schwierige Lektion diskutieren').some((v) => v.infinitive === 'diskutieren'),
    "search 'die lange schwierige Lektion diskutieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen ergänzen').some((v) => v.infinitive === 'ergänzen'),
    "search 'die alten schwierigen Fragen ergänzen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والتاسع والتسعون (999, الألف 1000)/einundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثامن والتسعون'), '998');
  assert.equal(num('sechzigtausendsten'), '60000.');
  assert.equal(num('التسعمائة والتاسع والتسعون'), '999', "'التسعمائة والتاسع والتسعون' got no badge");
  assert.equal(num('التسعمائة والتاسع والتسعين'), '999');
  assert.equal(num('الألف'), '1000');
  assert.equal(num('einundsechzigtausendster'), '61000.');
  assert.equal(num('einundsechzigtausendsten'), '61000.');
  assert.equal(num('einundsechzigtausendstem'), '61000.');
  assert.equal(num('واحد وستين مليارا ونصف'), '61500000000');
  assert.equal(num('واحد وستون مليارا ونصف'), '61500000000');
  assert.equal(num('einundsechzigeinhalb Milliarden'), '61500000000');
  assert.equal(num('واحد وستين تريليونا'), '61000000000000');
  assert.equal(num('einundsechzig Billionen'), '61000000000000');
  assert.equal(num('٦٠٫٥ مليار'), '60500000000');
  assert.equal(num('٦١٫٥ مليار'), '61500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة محفوظة neighbor, نسخة مخزنة/stored copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة محفوظة'), 'Set');
  assert.equal(stripCopySuffix('Set preserved copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مخزنة'), 'Set');
  assert.equal(stripCopySuffix('Set stored copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مخزنة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مخزنة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مخزنة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مخزنة»'), 'Set');
  assert.equal(stripCopySuffix('Set (stored copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المخزنة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مخزنة'), 'Set');
  assert.equal(stripCopySuffix('Stored Copy lernen'), 'Stored Copy lernen');
  assert.equal(stripCopySuffix('نسخة مخزنة Set'), 'نسخة مخزنة Set');
});

check('dictation deck: diskutieren/prüfen/ergänzen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'diskutieren', arabic: 'يناقش' },
    { id: '2', german: 'die schwierige Lektion diskutieren', arabic: 'يناقش الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion diskutieren', arabic: 'يناقش الدرس الطويل الصعب' },
    { id: '4', german: 'prüfen', arabic: 'يختبر' },
    { id: '5', german: 'die neuen schwierigen Wörter prüfen', arabic: 'يختبر الكلمات الجديدة الصعبة' },
    { id: '6', german: 'ergänzen', arabic: 'يكمل' },
    { id: '7', german: 'die alten schwierigen Fragen ergänzen', arabic: 'يكمل الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['diskutieren', 'prüfen', 'ergänzen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأضوأ/الأنور من بين الخيارات/Wähle die leuchtendste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأزهى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضوأ من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضوأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضوأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضوأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضوأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنور من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنور من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leuchtendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die leuchtendste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schimmerndste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
