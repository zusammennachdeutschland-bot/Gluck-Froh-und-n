// Review23 ROUND127 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R126 (dedup vs R125+R126): deadline adjective stack +
// المعاون/beistehende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وثلاثة وستين/مائة وأربعة وستين إجابة صحيحة (163-164) +
// German/durations 183-185/Beistehend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters اثنين وسبعين
// مليارا ونصف 72.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion kontrollieren/die neuen schwierigen
// Wörter verbessern/die alten schwierigen Fragen aktualisieren
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف وواحدة وعشرون (1021)/الألف واثنتين وعشرون (1022) feminine-
// indefinite (masculine/definite-feminine neighbours already work)/
// zweiundsiebzigtausendstes new (ster/sten/stem neighbours work); copy
// نسخة صفية/class copy bare+bracketed+definite new (نسخة مدرسية/
// school copy already work), leading untouched; grammar اختر
// الجواب الأرشد/الأوعى من بين الخيارات kin/Wähle die wärmste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null), ä not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round127Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende';

check('deadline: موعد التسليم النهائي adjective stack + المعاون/beistehende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المعاون للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المعاون للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المعاون للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المعاون للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} معاون لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} معاون لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} معاون لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي معاون لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} beistehende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} beistehende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} beistehende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Beistehende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte beistehende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige beistehende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} beistehende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … beistehende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المعاون للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} beistehende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible beistehende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المعاون للتمارين يوم 31.02.2026 23:59`)),
    'impossible المعاون stack date rolled over');
});

check('game: مائة وثلاثة وستين/مائة وأربعة وستين إجابة/Beistehend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واثنين وستين إجابة صحيحة')?.score, 162);
  assert.equal(score('مائة وثلاثة وستين إجابة صحيحة')?.score, 163,
    "'مائة وثلاثة وستين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وستون إجابة صحيحة')?.score, 163);
  assert.equal(score('مائة وأربعة وستين إجابة صحيحة')?.score, 164);
  assert.equal(score('مائة وأربعة وستون إجابة صحيحة')?.score, 164);
  assert.equal(score('einhundertzweiundsechzig richtige Antworten')?.score, 162);
  assert.equal(score('einhundertdreiundsechzig richtige Antworten')?.score, 163);
  assert.equal(score('einhundertvierundsechzig richtige Antworten')?.score, 164);
  assert.equal(score('hundertunddreiundsechzig richtige Antworten')?.score, 163);
  assert.equal(score('hundertundvierundsechzig richtige Antworten')?.score, 164);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة واثنين وثمانين دقيقة'), 10920);
  assert.equal(dur('مائة وثلاثة وثمانين دقيقة'), 10980);
  assert.equal(dur('مائة وثلاثة وثمانون دقيقة'), 10980);
  assert.equal(dur('مائة وأربعة وثمانين دقيقة'), 11040);
  assert.equal(dur('مائة وأربعة وثمانون دقيقة'), 11040);
  assert.equal(dur('مائة وخمسة وثمانين دقيقة'), 11100);
  assert.equal(dur('مائة وخمسة وثمانون دقيقة'), 11100);
  assert.equal(dur('einhundertzweiundachtzig Minuten'), 10920);
  assert.equal(dur('einhundertdreiundachtzig Minuten'), 10980);
  assert.equal(dur('einhundertvierundachtzig Minuten'), 11040);
  assert.equal(dur('einhundertfünfundachtzig Minuten'), 11100);
  for (const p of ['Beistehend gemacht du hast gewonnen', 'Beistehend gemacht! Du hast gewonnen', 'Beistehend gemacht, du hast bestanden', 'Beistehend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Beistehend gemacht, du hast noch nicht gewonnen', 'Beistehend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Beistehend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Beistehend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اثنين وسبعين/اثنان وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['واحد وسبعين مليارا ونصف', 71500000000],
    ['اثنين وسبعين مليارا ونصف', 72500000000],
    ['اثنان وسبعون مليارا ونصف', 72500000000],
    ['zweiundsiebzigeinhalb Milliarden', 72500000000],
    ['اثنين وسبعين تريليونا', 72000000000000],
    ['اثنان وسبعون تريليونا', 72000000000000],
    ['zweiundsiebzig Billionen', 72000000000000],
    ['٧١٫٥ مليار', 71500000000],
    ['٧٢٫٥ مليار', 72500000000],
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

check('verbs: die lange schwierige Lektion kontrollieren/die neuen schwierigen Wörter verbessern/die alten schwierigen Fragen aktualisieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen scannen')?.infinitive, 'scannen');
  for (const [v, want] of [
    ['die lange schwierige Lektion kontrollieren', 'kontrollieren'],
    ['eine lange schwierige Lektion kontrollieren', 'kontrollieren'],
    ['die neuen schwierigen Wörter verbessern', 'verbessern'],
    ['das neue schwierige Wort verbessern', 'verbessern'],
    ['ein neues schwieriges Wort verbessern', 'verbessern'],
    ['die alten schwierigen Fragen aktualisieren', 'aktualisieren'],
    ['die alte schwierige Frage aktualisieren', 'aktualisieren'],
    ['eine alte schwierige Frage aktualisieren', 'aktualisieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion kontrollieren')?.ich, 'kontrolliere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter verbessern')?.ich, 'verbessere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen aktualisieren')?.ich, 'aktualisiere');
  assert.ok(searchVerbs('die lange schwierige Lektion kontrollieren').some((v) => v.infinitive === 'kontrollieren'),
    "search 'die lange schwierige Lektion kontrollieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen aktualisieren').some((v) => v.infinitive === 'aktualisieren'),
    "search 'die alten schwierigen Fragen aktualisieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف وواحدة وعشرون (1021)/الألف واثنتين وعشرون (1022) feminine-indefinite/zweiundsiebzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والعشرون'), '1020');
  assert.equal(num('الألف وواحد وعشرون'), '1021');
  assert.equal(num('الألف والحادية والعشرون'), '1021');
  assert.equal(num('الألف واثنين وعشرون'), '1022');
  assert.equal(num('الألف والثانية والعشرون'), '1022');
  assert.equal(num('einundsiebzigtausendsten'), '71000.');
  assert.equal(num('الألف وواحدة وعشرون'), '1021', "'الألف وواحدة وعشرون' got no badge");
  assert.equal(num('الألف واثنتين وعشرون'), '1022', "'الألف واثنتين وعشرون' got no badge");
  assert.equal(num('zweiundsiebzigtausendster'), '72000.');
  assert.equal(num('zweiundsiebzigtausendsten'), '72000.');
  assert.equal(num('zweiundsiebzigtausendstem'), '72000.');
  assert.equal(num('zweiundsiebzigtausendstes'), '72000.');
  assert.equal(num('اثنين وسبعين مليارا ونصف'), '72500000000');
  assert.equal(num('اثنان وسبعون مليارا ونصف'), '72500000000');
  assert.equal(num('zweiundsiebzigeinhalb Milliarden'), '72500000000');
  assert.equal(num('اثنين وسبعين تريليونا'), '72000000000000');
  assert.equal(num('zweiundsiebzig Billionen'), '72000000000000');
  assert.equal(num('٧٢٫٥ مليار'), '72500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مدرسية neighbor, نسخة صفية/class copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة مدرسية'), 'Set');
  assert.equal(stripCopySuffix('Set school copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة صفية'), 'Set');
  assert.equal(stripCopySuffix('Set class copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة صفية)'), 'Set');
  assert.equal(stripCopySuffix('Set [صفية]'), 'Set');
  assert.equal(stripCopySuffix('Set {صفية}'), 'Set');
  assert.equal(stripCopySuffix('Set «صفية»'), 'Set');
  assert.equal(stripCopySuffix('Set (class copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الصفية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة صفية'), 'Set');
  assert.equal(stripCopySuffix('Set - class copy'), 'Set');
  assert.equal(stripCopySuffix('Class Copy lernen'), 'Class Copy lernen');
  assert.equal(stripCopySuffix('نسخة صفية Set'), 'نسخة صفية Set');
});

check('dictation deck: kontrollieren/verbessern/aktualisieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kontrollieren', arabic: 'يراجع' },
    { id: '2', german: 'die schwierige Lektion kontrollieren', arabic: 'يراجع الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion kontrollieren', arabic: 'يراجع الدرس الطويل الصعب' },
    { id: '4', german: 'verbessern', arabic: 'يحسّن' },
    { id: '5', german: 'die neuen schwierigen Wörter verbessern', arabic: 'يحسّن الكلمات الجديدة الصعبة' },
    { id: '6', german: 'aktualisieren', arabic: 'يحدّث' },
    { id: '7', german: 'die alten schwierigen Fragen aktualisieren', arabic: 'يحدّث الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kontrollieren', 'verbessern', 'aktualisieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأرشد/الأوعى من بين الخيارات/Wähle die wärmste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعقل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرشد من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرشد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرشد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرشد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرشد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوعى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوعى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kälteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die wärmste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die waermste Antwort aus den Wahlmoeglichkeiten'), null,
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
