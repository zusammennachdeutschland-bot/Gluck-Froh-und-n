// Review23 ROUND120 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R119 (dedup vs R118+R119): deadline adjective stack +
// المنشط/belebende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وتسعة وأربعين/مائة وخمسين إجابة صحيحة (149-150) +
// German/durations 162-164/Belebend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters خمسة وستين
// مليارا ونصف 65.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion reflektieren/die neuen schwierigen
// Wörter strukturieren/die alten schwierigen Fragen thematisieren
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والسبعة (1007)/الألف والثمانية (1008) definite-swap
// (الألف وسبعة/الألف وثمانية neighbours already work)/
// fünfundsechzigtausendsten neighbour already works; copy
// نسخة مهجرة/migrated copy bare+bracketed stripped, leading
// untouched; grammar اختر الجواب الأفصح/الأبلغ من بين الخيارات kin/
// Wähle die auffälligste/heißeste Antwort aus den Wahlmöglichkeiten
// kin -> multiple_choice, matching/true-false stay partials (null),
// ß not folded (heisseste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round120Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende';

check('deadline: موعد التسليم النهائي adjective stack + المنشط/belebende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المنشط للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنشط للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنشط للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المنشط للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} منشط لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منشط لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منشط لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي منشط لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} belebende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} belebende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} belebende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Belebende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte belebende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige belebende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} belebende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … belebende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المنشط للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} belebende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible belebende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المنشط للتمارين يوم 31.02.2026 23:59`)),
    'impossible المنشط stack date rolled over');
});

check('game: مائة وتسعة وأربعين/مائة وخمسين إجابة/Belebend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وثمانية وأربعين إجابة صحيحة')?.score, 148);
  assert.equal(score('مائة وتسعة وأربعين إجابة صحيحة')?.score, 149,
    "'مائة وتسعة وأربعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وأربعون إجابة صحيحة')?.score, 149);
  assert.equal(score('مائة وخمسين إجابة صحيحة')?.score, 150);
  assert.equal(score('مائة وخمسون إجابة صحيحة')?.score, 150);
  assert.equal(score('einhundertachtundvierzig richtige Antworten')?.score, 148);
  assert.equal(score('einhundertneunundvierzig richtige Antworten')?.score, 149);
  assert.equal(score('einhundertfünfzig richtige Antworten')?.score, 150);
  assert.equal(score('hundertundneunundvierzig richtige Antworten')?.score, 149);
  assert.equal(score('hundertundfünfzig richtige Antworten')?.score, 150);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وواحد وستين دقيقة'), 9660);
  assert.equal(dur('مائة واثنين وستين دقيقة'), 9720);
  assert.equal(dur('مائة واثنان وستون دقيقة'), 9720);
  assert.equal(dur('مائة وثلاثة وستين دقيقة'), 9780);
  assert.equal(dur('مائة وثلاثة وستون دقيقة'), 9780);
  assert.equal(dur('مائة وأربعة وستين دقيقة'), 9840);
  assert.equal(dur('مائة وأربعة وستون دقيقة'), 9840);
  assert.equal(dur('einhunderteinundsechzig Minuten'), 9660);
  assert.equal(dur('einhundertzweiundsechzig Minuten'), 9720);
  assert.equal(dur('einhundertdreiundsechzig Minuten'), 9780);
  assert.equal(dur('einhundertvierundsechzig Minuten'), 9840);
  for (const p of ['Belebend gemacht du hast gewonnen', 'Belebend gemacht! Du hast gewonnen', 'Belebend gemacht, du hast bestanden', 'Belebend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Belebend gemacht, du hast noch nicht gewonnen', 'Belebend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Belebend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Belebend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وستين/خمسة وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اربعة وستين مليارا ونصف', 64500000000],
    ['خمسة وستين مليارا ونصف', 65500000000],
    ['خمسة وستون مليارا ونصف', 65500000000],
    ['fünfundsechzigeinhalb Milliarden', 65500000000],
    ['خمسة وستين تريليونا', 65000000000000],
    ['خمسة وستون تريليونا', 65000000000000],
    ['fünfundsechzig Billionen', 65000000000000],
    ['٦٤٫٥ مليار', 64500000000],
    ['٦٥٫٥ مليار', 65500000000],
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

check('verbs: die lange schwierige Lektion reflektieren/die neuen schwierigen Wörter strukturieren/die alten schwierigen Fragen thematisieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen argumentieren')?.infinitive, 'argumentieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion reflektieren', 'reflektieren'],
    ['eine lange schwierige Lektion reflektieren', 'reflektieren'],
    ['die neuen schwierigen Wörter strukturieren', 'strukturieren'],
    ['das neue schwierige Wort strukturieren', 'strukturieren'],
    ['ein neues schwieriges Wort strukturieren', 'strukturieren'],
    ['die alten schwierigen Fragen thematisieren', 'thematisieren'],
    ['die alte schwierige Frage thematisieren', 'thematisieren'],
    ['eine alte schwierige Frage thematisieren', 'thematisieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion reflektieren')?.ich, 'reflektiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter strukturieren')?.ich, 'strukturiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen thematisieren')?.ich, 'thematisiere');
  assert.ok(searchVerbs('die lange schwierige Lektion reflektieren').some((v) => v.infinitive === 'reflektieren'),
    "search 'die lange schwierige Lektion reflektieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen thematisieren').some((v) => v.infinitive === 'thematisieren'),
    "search 'die alten schwierigen Fragen thematisieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والسبعة (1007)/الألف والثمانية (1008) definite-swap/fünfundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والستة'), '1006');
  assert.equal(num('الألف وسبعة'), '1007');
  assert.equal(num('الألف وثمانية'), '1008');
  assert.equal(num('vierundsechzigtausendsten'), '64000.');
  assert.equal(num('الألف والسبعة'), '1007', "'الألف والسبعة' got no badge");
  assert.equal(num('الألف والثمانية'), '1008');
  assert.equal(num('fünfundsechzigtausendster'), '65000.');
  assert.equal(num('fünfundsechzigtausendsten'), '65000.');
  assert.equal(num('fünfundsechzigtausendstem'), '65000.');
  assert.equal(num('خمسة وستين مليارا ونصف'), '65500000000');
  assert.equal(num('خمسة وستون مليارا ونصف'), '65500000000');
  assert.equal(num('fünfundsechzigeinhalb Milliarden'), '65500000000');
  assert.equal(num('خمسة وستين تريليونا'), '65000000000000');
  assert.equal(num('fünfundsechzig Billionen'), '65000000000000');
  assert.equal(num('٦٥٫٥ مليار'), '65500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة منقولة neighbor, نسخة مهجرة/migrated copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة منقولة'), 'Set');
  assert.equal(stripCopySuffix('Set transferred copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مهجرة'), 'Set');
  assert.equal(stripCopySuffix('Set migrated copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مهجرة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مهجرة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مهجرة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مهجرة»'), 'Set');
  assert.equal(stripCopySuffix('Set (migrated copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المهجرة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مهجرة'), 'Set');
  assert.equal(stripCopySuffix('Migrated Copy lernen'), 'Migrated Copy lernen');
  assert.equal(stripCopySuffix('نسخة مهجرة Set'), 'نسخة مهجرة Set');
});

check('dictation deck: reflektieren/strukturieren/thematisieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'reflektieren', arabic: 'يتأمل' },
    { id: '2', german: 'die schwierige Lektion reflektieren', arabic: 'يتأمل الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion reflektieren', arabic: 'يتأمل الدرس الطويل الصعب' },
    { id: '4', german: 'strukturieren', arabic: 'ينظّم' },
    { id: '5', german: 'die neuen schwierigen Wörter strukturieren', arabic: 'ينظّم الكلمات الجديدة الصعبة' },
    { id: '6', german: 'thematisieren', arabic: 'يطرح كموضوع' },
    { id: '7', german: 'die alten schwierigen Fragen thematisieren', arabic: 'يطرح الأسئلة القديمة الصعبة كموضوع' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['reflektieren', 'strukturieren', 'thematisieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأفصح/الأبلغ من بين الخيارات/Wähle die auffälligste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرز من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفصح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفصح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفصح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبلغ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبلغ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die auffälligste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die auffaelligste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die heißeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die heisseste Antwort aus den Wahlmoeglichkeiten'), null,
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
