// Review23 ROUND126 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R125 (dedup vs R124+R125): deadline adjective stack +
// المؤازر/helfende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وواحد وستين/مائة واثنين وستين إجابة صحيحة (161-162) +
// German/durations 180-182/Helfend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters واحد وسبعين
// مليارا ونصف 71.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion kopieren/die neuen schwierigen
// Wörter teilen/die alten schwierigen Fragen scannen
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والتاسعة عشر (1019) definite-swap
// (الألف وتسعة عشر/الألف والعشرون (1020) neighbours already work)/
// einundsiebzigtausendsten neighbour already works; copy
// نسخة منزلية/home copy bare+bracketed+definite new, leading untouched; grammar اختر
// الجواب الأفهم/الأعقل من بين الخيارات kin/Wähle die kälteste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null), ß/umlaut not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round126Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde';

check('deadline: موعد التسليم النهائي adjective stack + المؤازر/helfende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المؤازر للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المؤازر للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المؤازر للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المؤازر للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مؤازر لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مؤازر لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مؤازر لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مؤازر لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} helfende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} helfende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} helfende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Helfende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte helfende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige helfende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} helfende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … helfende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المؤازر للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} helfende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible helfende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المؤازر للتمارين يوم 31.02.2026 23:59`)),
    'impossible المؤازر stack date rolled over');
});

check('game: مائة وواحد وستين/مائة واثنين وستين إجابة/Helfend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستين إجابة صحيحة')?.score, 160);
  assert.equal(score('مائة وواحد وستين إجابة صحيحة')?.score, 161,
    "'مائة وواحد وستين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وستون إجابة صحيحة')?.score, 161);
  assert.equal(score('مائة واثنين وستين إجابة صحيحة')?.score, 162);
  assert.equal(score('مائة واثنان وستون إجابة صحيحة')?.score, 162);
  assert.equal(score('einhundertsechzig richtige Antworten')?.score, 160);
  assert.equal(score('einhunderteinundsechzig richtige Antworten')?.score, 161);
  assert.equal(score('einhundertzweiundsechzig richtige Antworten')?.score, 162);
  assert.equal(score('hundertundeinundsechzig richtige Antworten')?.score, 161);
  assert.equal(score('hundertundzweiundsechzig richtige Antworten')?.score, 162);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتسعة وسبعين دقيقة'), 10740);
  assert.equal(dur('مائة وثمانين دقيقة'), 10800);
  assert.equal(dur('مائة وثمانون دقيقة'), 10800);
  assert.equal(dur('مائة وواحد وثمانين دقيقة'), 10860);
  assert.equal(dur('مائة وواحد وثمانون دقيقة'), 10860);
  assert.equal(dur('مائة واثنين وثمانين دقيقة'), 10920);
  assert.equal(dur('مائة واثنان وثمانون دقيقة'), 10920);
  assert.equal(dur('einhundertneunundsiebzig Minuten'), 10740);
  assert.equal(dur('einhundertachtzig Minuten'), 10800);
  assert.equal(dur('einhunderteinundachtzig Minuten'), 10860);
  assert.equal(dur('einhundertzweiundachtzig Minuten'), 10920);
  for (const p of ['Helfend gemacht du hast gewonnen', 'Helfend gemacht! Du hast gewonnen', 'Helfend gemacht, du hast bestanden', 'Helfend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Helfend gemacht, du hast noch nicht gewonnen', 'Helfend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Helfend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Helfend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وسبعين/واحد وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعين مليارا ونصف', 70500000000],
    ['واحد وسبعين مليارا ونصف', 71500000000],
    ['واحد وسبعون مليارا ونصف', 71500000000],
    ['einundsiebzigeinhalb Milliarden', 71500000000],
    ['واحد وسبعين تريليونا', 71000000000000],
    ['واحد وسبعون تريليونا', 71000000000000],
    ['einundsiebzig Billionen', 71000000000000],
    ['٧٠٫٥ مليار', 70500000000],
    ['٧١٫٥ مليار', 71500000000],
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

check('verbs: die lange schwierige Lektion kopieren/die neuen schwierigen Wörter teilen/die alten schwierigen Fragen scannen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen löschen')?.infinitive, 'löschen');
  for (const [v, want] of [
    ['die lange schwierige Lektion kopieren', 'kopieren'],
    ['eine lange schwierige Lektion kopieren', 'kopieren'],
    ['die neuen schwierigen Wörter teilen', 'teilen'],
    ['das neue schwierige Wort teilen', 'teilen'],
    ['ein neues schwieriges Wort teilen', 'teilen'],
    ['die alten schwierigen Fragen scannen', 'scannen'],
    ['die alte schwierige Frage scannen', 'scannen'],
    ['eine alte schwierige Frage scannen', 'scannen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion kopieren')?.ich, 'kopiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter teilen')?.ich, 'teile');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen scannen')?.ich, 'scanne');
  assert.ok(searchVerbs('die lange schwierige Lektion kopieren').some((v) => v.infinitive === 'kopieren'),
    "search 'die lange schwierige Lektion kopieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen scannen').some((v) => v.infinitive === 'scannen'),
    "search 'die alten schwierigen Fragen scannen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والتاسعة عشر (1019) definite-swap/الألف والعشرون (1020)+einundsiebzigtausendsten neighbours', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثامنة عشر'), '1018');
  assert.equal(num('الألف وتسعة عشر'), '1019');
  assert.equal(num('الألف وعشرون'), '1020');
  assert.equal(num('siebzigtausendsten'), '70000.');
  assert.equal(num('الألف والتاسعة عشر'), '1019', "'الألف والتاسعة عشر' got no badge");
  assert.equal(num('الألف والعشرون'), '1020');
  assert.equal(num('einundsiebzigtausendster'), '71000.');
  assert.equal(num('einundsiebzigtausendsten'), '71000.');
  assert.equal(num('einundsiebzigtausendstem'), '71000.');
  assert.equal(num('واحد وسبعين مليارا ونصف'), '71500000000');
  assert.equal(num('واحد وسبعون مليارا ونصف'), '71500000000');
  assert.equal(num('einundsiebzigeinhalb Milliarden'), '71500000000');
  assert.equal(num('واحد وسبعين تريليونا'), '71000000000000');
  assert.equal(num('einundsiebzig Billionen'), '71000000000000');
  assert.equal(num('٧١٫٥ مليار'), '71500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مكتبية neighbor, نسخة منزلية/home copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة مكتبية'), 'Set');
  assert.equal(stripCopySuffix('Set office copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة منزلية'), 'Set');
  assert.equal(stripCopySuffix('Set home copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة منزلية)'), 'Set');
  assert.equal(stripCopySuffix('Set [منزلية]'), 'Set');
  assert.equal(stripCopySuffix('Set {منزلية}'), 'Set');
  assert.equal(stripCopySuffix('Set «منزلية»'), 'Set');
  assert.equal(stripCopySuffix('Set (home copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المنزلية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة منزلية'), 'Set');
  assert.equal(stripCopySuffix('Set - home copy'), 'Set');
  assert.equal(stripCopySuffix('Home Copy lernen'), 'Home Copy lernen');
  assert.equal(stripCopySuffix('نسخة منزلية Set'), 'نسخة منزلية Set');
});

check('dictation deck: kopieren/teilen/scannen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kopieren', arabic: 'ينسخ' },
    { id: '2', german: 'die schwierige Lektion kopieren', arabic: 'ينسخ الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion kopieren', arabic: 'ينسخ الدرس الطويل الصعب' },
    { id: '4', german: 'teilen', arabic: 'يشارك' },
    { id: '5', german: 'die neuen schwierigen Wörter teilen', arabic: 'يشارك الكلمات الجديدة الصعبة' },
    { id: '6', german: 'scannen', arabic: 'يمسح ضوئيًا' },
    { id: '7', german: 'die alten schwierigen Fragen scannen', arabic: 'يمسح الأسئلة القديمة الصعبة ضوئيًا' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kopieren', 'teilen', 'scannen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأفهم/الأعقل من بين الخيارات/Wähle die kälteste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفهم من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفهم من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفهم من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفهم من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفهم من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعقل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعقل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die äußerste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kälteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die aeusserste Antwort aus den Wahlmoeglichkeiten'), null,
    'ß folded to ss');
  assert.equal(canonicalGrammarExerciseType('Waehle die kaelteste Antwort aus den Wahlmoeglichkeiten'), null,
    'ä folded to ae');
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
