// Review23 ROUND131 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R130 (dedup vs R129+R130): deadline adjective stack +
// المنخرط/beteiligte permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وواحد وسبعين/مائة واثنين وسبعين إجابة صحيحة (171-172) +
// German/durations 195-197/Beteiligt gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ستة وسبعين
// مليارا ونصف 76.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die alten schwierigen Wörter auffrischen/die neuen schwierigen
// Wörter einprägen/die alten schwierigen Fragen vertiefen
// verbEngine/worksheet/dictation twins (bare auffrischen/einprägen/
// sich vertiefen already work; festigen/einüben/memorieren probed,
// no bare entry — swapped to vertiefen), ß not folded; numerals
// الألف والتسعة والعشرون/الألف والتسع والعشرون (1029) definite-swap
// (1030 definite + indefinite/definite-feminine neighbours already
// work)/sechsundsiebzigtausendstes neighbour already works; copy
// نسخة شخصية/personal copy bare+bracketed+definite new (نسخة إدارية/
// administrative copy already work), leading untouched; grammar
// اختر الجواب الأسهل/الأصعب من بين الخيارات kin/Wähle die feuchteste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice (الأشهر/
// الأسرع/nasseste neighbours already work), matching/true-false stay
// partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round131Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende';

check('deadline: موعد التسليم النهائي adjective stack + المنخرط/beteiligte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المنخرط للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنخرط للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنخرط للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المنخرط للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} منخرط لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منخرط لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منخرط لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي منخرط لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} beteiligte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} beteiligte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} beteiligte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Beteiligte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte beteiligte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige beteiligte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} beteiligte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … beteiligte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المنخرط للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} beteiligte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible beteiligte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المنخرط للتمارين يوم 31.02.2026 23:59`)),
    'impossible المنخرط stack date rolled over');
});

check('game: مائة وواحد وسبعين/مائة واثنين وسبعين إجابة/Beteiligt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتسعة وستين إجابة صحيحة')?.score, 169);
  assert.equal(score('مائة وسبعين إجابة صحيحة')?.score, 170);
  assert.equal(score('مائة وواحد وسبعين إجابة صحيحة')?.score, 171,
    "'مائة وواحد وسبعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وسبعون إجابة صحيحة')?.score, 171);
  assert.equal(score('مائة واثنين وسبعين إجابة صحيحة')?.score, 172);
  assert.equal(score('مائة واثنان وسبعون إجابة صحيحة')?.score, 172);
  assert.equal(score('einhundertneunundsechzig richtige Antworten')?.score, 169);
  assert.equal(score('einhunderteinundsiebzig richtige Antworten')?.score, 171);
  assert.equal(score('einhundertzweiundsiebzig richtige Antworten')?.score, 172);
  assert.equal(score('hundertundeinundsiebzig richtige Antworten')?.score, 171);
  assert.equal(score('hundertundzweiundsiebzig richtige Antworten')?.score, 172);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وأربعة وتسعين دقيقة'), 11640);
  assert.equal(dur('مائة وخمسة وتسعين دقيقة'), 11700);
  assert.equal(dur('مائة وخمسة وتسعون دقيقة'), 11700);
  assert.equal(dur('مائة وستة وتسعين دقيقة'), 11760);
  assert.equal(dur('مائة وستة وتسعون دقيقة'), 11760);
  assert.equal(dur('مائة وسبعة وتسعين دقيقة'), 11820);
  assert.equal(dur('مائة وسبعة وتسعون دقيقة'), 11820);
  assert.equal(dur('einhundertvierundneunzig Minuten'), 11640);
  assert.equal(dur('einhundertfünfundneunzig Minuten'), 11700);
  assert.equal(dur('einhundertsechsundneunzig Minuten'), 11760);
  assert.equal(dur('einhundertsiebenundneunzig Minuten'), 11820);
  for (const p of ['Beteiligt gemacht du hast gewonnen', 'Beteiligt gemacht! Du hast gewonnen', 'Beteiligt gemacht, du hast bestanden', 'Beteiligt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Beteiligt gemacht, du hast noch nicht gewonnen', 'Beteiligt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Beteiligt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Beteiligt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وسبعين/ستة وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وسبعين مليارا ونصف', 75500000000],
    ['ستة وسبعين مليارا ونصف', 76500000000],
    ['ستة وسبعون مليارا ونصف', 76500000000],
    ['sechsundsiebzigeinhalb Milliarden', 76500000000],
    ['ستة وسبعين تريليونا', 76000000000000],
    ['ستة وسبعون تريليونا', 76000000000000],
    ['sechsundsiebzig Billionen', 76000000000000],
    ['٧٥٫٥ مليار', 75500000000],
    ['٧٦٫٥ مليار', 76500000000],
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

check('verbs: die alten schwierigen Wörter auffrischen/die neuen schwierigen Wörter einprägen/die alten schwierigen Fragen vertiefen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('auffrischen')?.infinitive, 'auffrischen');
  assert.equal(getVerbByInfinitive('einprägen')?.infinitive, 'einprägen');
  assert.equal(getVerbByInfinitive('vertiefen')?.infinitive, 'sich vertiefen');
  for (const [v, want] of [
    ['die alten schwierigen Wörter auffrischen', 'auffrischen'],
    ['eine alte schwierige Lektion auffrischen', 'auffrischen'],
    ['die neuen schwierigen Wörter einprägen', 'einprägen'],
    ['das neue schwierige Wort einprägen', 'einprägen'],
    ['ein neues schwieriges Wort einprägen', 'einprägen'],
    ['die alten schwierigen Fragen vertiefen', 'sich vertiefen'],
    ['die alte schwierige Frage vertiefen', 'sich vertiefen'],
    ['eine alte schwierige Frage vertiefen', 'sich vertiefen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die alten schwierigen Wörter auffrischen')?.ich, 'frische auf');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter einprägen')?.ich, 'präge ein');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen vertiefen')?.ich, 'vertiefe mich');
  assert.ok(searchVerbs('die alten schwierigen Wörter auffrischen').some((v) => v.infinitive === 'auffrischen'),
    "search 'die alten schwierigen Wörter auffrischen' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen vertiefen').some((v) => v.infinitive === 'sich vertiefen'),
    "search 'die alten schwierigen Fragen vertiefen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والتسعة والعشرون (1029) definite-swap/الألف والثلاثون (1030) neighbour/sechsundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف وسبعة وعشرون'), '1027');
  assert.equal(num('الألف والسبعة والعشرون'), '1027');
  assert.equal(num('الألف وتسعة وعشرون'), '1029');
  assert.equal(num('الألف والتاسعة والعشرون'), '1029');
  assert.equal(num('الألف وثلاثون'), '1030');
  assert.equal(num('الألف والثلاثون'), '1030');
  assert.equal(num('الألف وثلاثين'), '1030');
  assert.equal(num('الألف والثلاثين'), '1030');
  assert.equal(num('sechsundsiebzigtausendstes'), '76000.');
  assert.equal(num('الألف والتسعة والعشرون'), '1029', "'الألف والتسعة والعشرون' got no badge");
  assert.equal(num('الألف والتسع والعشرون'), '1029', "'الألف والتسع والعشرون' got no badge");
  assert.equal(num('sechsundsiebzigtausendster'), '76000.');
  assert.equal(num('sechsundsiebzigtausendsten'), '76000.');
  assert.equal(num('sechsundsiebzigtausendstem'), '76000.');
  assert.equal(num('sechsundsiebzigtausendstes'), '76000.');
  assert.equal(num('ستة وسبعين مليارا ونصف'), '76500000000');
  assert.equal(num('ستة وسبعون مليارا ونصف'), '76500000000');
  assert.equal(num('sechsundsiebzigeinhalb Milliarden'), '76500000000');
  assert.equal(num('ستة وسبعين تريليونا'), '76000000000000');
  assert.equal(num('sechsundsiebzig Billionen'), '76000000000000');
  assert.equal(num('٧٦٫٥ مليار'), '76500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة إدارية/administrative copy neighbours, نسخة شخصية/personal copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة أسرية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إدارية'), 'Set');
  assert.equal(stripCopySuffix('Set administrative copy'), 'Set');
  assert.equal(stripCopySuffix('Set family copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شخصية'), 'Set');
  assert.equal(stripCopySuffix('Set personal copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة شخصية)'), 'Set');
  assert.equal(stripCopySuffix('Set [شخصية]'), 'Set');
  assert.equal(stripCopySuffix('Set {شخصية}'), 'Set');
  assert.equal(stripCopySuffix('Set «شخصية»'), 'Set');
  assert.equal(stripCopySuffix('Set (personal copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الشخصية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة شخصية'), 'Set');
  assert.equal(stripCopySuffix('Set - personal copy'), 'Set');
  assert.equal(stripCopySuffix('Personal Copy lernen'), 'Personal Copy lernen');
  assert.equal(stripCopySuffix('نسخة شخصية Set'), 'نسخة شخصية Set');
});

check('dictation deck: auffrischen/einprägen/vertiefen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'auffrischen', arabic: 'ينعش' },
    { id: '2', german: 'die schwierigen Wörter auffrischen', arabic: 'ينعش الكلمات الصعبة' },
    { id: '3', german: 'die alten schwierigen Wörter auffrischen', arabic: 'ينعش الكلمات القديمة الصعبة' },
    { id: '4', german: 'einprägen', arabic: 'يحفظ في الذاكرة' },
    { id: '5', german: 'die neuen schwierigen Wörter einprägen', arabic: 'يحفظ الكلمات الجديدة الصعبة' },
    { id: '6', german: 'vertiefen', arabic: 'يعمق' },
    { id: '7', german: 'die alten schwierigen Fragen vertiefen', arabic: 'يعمق الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['auffrischen', 'einprägen', 'vertiefen'],
    'same word dealt again Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأسهل/الأصعب من بين الخيارات/Wähle die feuchteste Antwort aus den Wahlmöglichkeiten (الأشهر/الأسرع/nasseste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأشهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسهل من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسهل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسهل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسهل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسهل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصعب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصعب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nasseste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die feuchteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die feuchteste Antwort aus den Wahlmoeglichkeiten'), null,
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
