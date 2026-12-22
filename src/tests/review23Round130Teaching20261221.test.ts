// Review23 ROUND130 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R129 (dedup vs R128+R129): deadline adjective stack +
// المشارك/teilnehmende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وتسعة وستين/مائة وسبعين إجابة صحيحة (169-170) +
// German/durations 192-194/Teilnehmend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters خمسة وسبعين
// مليارا ونصف 75.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion wiedergeben/die neuen schwierigen
// Wörter anwenden/die alten schwierigen Fragen nachholen
// verbEngine/worksheet/dictation twins (wiederholen/üben/lernen
// already work R110), ß not folded; numerals الألف والسبعة والعشرون/
// الألف والسبع والعشرون (1027)/الألف والثمانية والعشرون/الألف والثمان
// والعشرون (1028) definite-swap (indefinite/definite-feminine
// neighbours already work)/fünfundsiebzigtausendstes neighbour
// already works; copy نسخة إدارية/administrative copy
// bare+bracketed+definite new (نسخة مدرسية/school copy already work),
// leading untouched; grammar اختر الجواب الأشهر/الأسرع من بين
// الخيارات kin/Wähle die nasseste Antwort aus den Wahlmöglichkeiten
// kin -> multiple_choice (الأفطن/الأذكى neighbours already work),
// matching/true-false stay partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round130Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المشارك/teilnehmende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المشارك للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المشارك للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المشارك للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المشارك للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مشارك لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مشارك لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مشارك لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مشارك لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} teilnehmende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} teilnehmende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} teilnehmende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Teilnehmende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte teilnehmende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige teilnehmende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} teilnehmende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … teilnehmende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المشارك للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} teilnehmende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible teilnehmende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المشارك للتمارين يوم 31.02.2026 23:59`)),
    'impossible المشارك stack date rolled over');
});

check('game: مائة وتسعة وستين/مائة وسبعين إجابة/Teilnehmend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة وستين إجابة صحيحة')?.score, 166);
  assert.equal(score('مائة وسبعة وستين إجابة صحيحة')?.score, 167);
  assert.equal(score('مائة وتسعة وستين إجابة صحيحة')?.score, 169,
    "'مائة وتسعة وستين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وستون إجابة صحيحة')?.score, 169);
  assert.equal(score('مائة وثمانية وستين إجابة صحيحة')?.score, 168);
  assert.equal(score('مائة وسبعين إجابة صحيحة')?.score, 170);
  assert.equal(score('مائة وسبعون إجابة صحيحة')?.score, 170);
  assert.equal(score('einhundertsechsundsechzig richtige Antworten')?.score, 166);
  assert.equal(score('einhundertneunundsechzig richtige Antworten')?.score, 169);
  assert.equal(score('einhundertsiebzig richtige Antworten')?.score, 170);
  assert.equal(score('hundertundneunundsechzig richtige Antworten')?.score, 169);
  assert.equal(score('hundertundsiebzig richtige Antworten')?.score, 170);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وثمانية وثمانين دقيقة'), 11280);
  assert.equal(dur('مائة واثنين وتسعين دقيقة'), 11520);
  assert.equal(dur('مائة واثنان وتسعون دقيقة'), 11520);
  assert.equal(dur('مائة وثلاثة وتسعين دقيقة'), 11580);
  assert.equal(dur('مائة وثلاثة وتسعون دقيقة'), 11580);
  assert.equal(dur('مائة وأربعة وتسعين دقيقة'), 11640);
  assert.equal(dur('مائة وأربعة وتسعون دقيقة'), 11640);
  assert.equal(dur('einhundertachtundachtzig Minuten'), 11280);
  assert.equal(dur('einhundertzweiundneunzig Minuten'), 11520);
  assert.equal(dur('einhundertdreiundneunzig Minuten'), 11580);
  assert.equal(dur('einhundertvierundneunzig Minuten'), 11640);
  for (const p of ['Teilnehmend gemacht du hast gewonnen', 'Teilnehmend gemacht! Du hast gewonnen', 'Teilnehmend gemacht, du hast bestanden', 'Teilnehmend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Teilnehmend gemacht, du hast noch nicht gewonnen', 'Teilnehmend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Teilnehmend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Teilnehmend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وسبعين/خمسة وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثلاثة وسبعين مليارا ونصف', 73500000000],
    ['خمسة وسبعين مليارا ونصف', 75500000000],
    ['خمسة وسبعون مليارا ونصف', 75500000000],
    ['fünfundsiebzigeinhalb Milliarden', 75500000000],
    ['خمسة وسبعين تريليونا', 75000000000000],
    ['خمسة وسبعون تريليونا', 75000000000000],
    ['fünfundsiebzig Billionen', 75000000000000],
    ['٧٣٫٥ مليار', 73500000000],
    ['٧٥٫٥ مليار', 75500000000],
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

check('verbs: die lange schwierige Lektion wiedergeben/die neuen schwierigen Wörter anwenden/die alten schwierigen Fragen nachholen (wiederholen/üben/lernen already work R110)', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen vergessen')?.infinitive, 'vergessen');
  for (const [v, want] of [
    ['die lange schwierige Lektion wiedergeben', 'wiedergeben'],
    ['eine lange schwierige Lektion wiedergeben', 'wiedergeben'],
    ['die neuen schwierigen Wörter anwenden', 'anwenden'],
    ['das neue schwierige Wort anwenden', 'anwenden'],
    ['ein neues schwieriges Wort anwenden', 'anwenden'],
    ['die alten schwierigen Fragen nachholen', 'nachholen'],
    ['die alte schwierige Frage nachholen', 'nachholen'],
    ['eine alte schwierige Frage nachholen', 'nachholen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion wiedergeben')?.ich, 'gebe wieder');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter anwenden')?.ich, 'wende an');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen nachholen')?.ich, 'hole nach');
  assert.ok(searchVerbs('die lange schwierige Lektion wiedergeben').some((v) => v.infinitive === 'wiedergeben'),
    "search 'die lange schwierige Lektion wiedergeben' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen nachholen').some((v) => v.infinitive === 'nachholen'),
    "search 'die alten schwierigen Fragen nachholen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والسبعة والعشرون (1027)/الألف والثمانية والعشرون (1028) definite-swap/fünfundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف وأربعة وعشرون'), '1024');
  assert.equal(num('الألف وخمسة وعشرون'), '1025');
  assert.equal(num('الألف وسبعة وعشرون'), '1027');
  assert.equal(num('الألف والسابعة والعشرون'), '1027');
  assert.equal(num('الألف وثمانية وعشرون'), '1028');
  assert.equal(num('الألف والثامنة والعشرون'), '1028');
  assert.equal(num('fünfundsiebzigtausendstes'), '75000.');
  assert.equal(num('الألف والسبعة والعشرون'), '1027', "'الألف والسبعة والعشرون' got no badge");
  assert.equal(num('الألف والسبع والعشرون'), '1027', "'الألف والسبع والعشرون' got no badge");
  assert.equal(num('الألف والثمانية والعشرون'), '1028', "'الألف والثمانية والعشرون' got no badge");
  assert.equal(num('الألف والثمان والعشرون'), '1028', "'الألف والثمان والعشرون' got no badge");
  assert.equal(num('fünfundsiebzigtausendster'), '75000.');
  assert.equal(num('fünfundsiebzigtausendsten'), '75000.');
  assert.equal(num('fünfundsiebzigtausendstem'), '75000.');
  assert.equal(num('fünfundsiebzigtausendstes'), '75000.');
  assert.equal(num('خمسة وسبعين مليارا ونصف'), '75500000000');
  assert.equal(num('خمسة وسبعون مليارا ونصف'), '75500000000');
  assert.equal(num('fünfundsiebzigeinhalb Milliarden'), '75500000000');
  assert.equal(num('خمسة وسبعين تريليونا'), '75000000000000');
  assert.equal(num('fünfundsiebzig Billionen'), '75000000000000');
  assert.equal(num('٧٥٫٥ مليار'), '75500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مدرسية/school copy neighbours, نسخة إدارية/administrative copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة طلابية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مدرسية'), 'Set');
  assert.equal(stripCopySuffix('Set school copy'), 'Set');
  assert.equal(stripCopySuffix('Set student copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إدارية'), 'Set');
  assert.equal(stripCopySuffix('Set administrative copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة إدارية)'), 'Set');
  assert.equal(stripCopySuffix('Set [إدارية]'), 'Set');
  assert.equal(stripCopySuffix('Set {إدارية}'), 'Set');
  assert.equal(stripCopySuffix('Set «إدارية»'), 'Set');
  assert.equal(stripCopySuffix('Set (administrative copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الإدارية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة إدارية'), 'Set');
  assert.equal(stripCopySuffix('Set - administrative copy'), 'Set');
  assert.equal(stripCopySuffix('Administrative Copy lernen'), 'Administrative Copy lernen');
  assert.equal(stripCopySuffix('نسخة إدارية Set'), 'نسخة إدارية Set');
});

check('dictation deck: wiedergeben/anwenden/nachholen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'wiedergeben', arabic: 'يعيد صياغة' },
    { id: '2', german: 'die schwierige Lektion wiedergeben', arabic: 'يعيد الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion wiedergeben', arabic: 'يعيد الدرس الطويل الصعب' },
    { id: '4', german: 'anwenden', arabic: 'يطبق' },
    { id: '5', german: 'die neuen schwierigen Wörter anwenden', arabic: 'يطبق الكلمات الجديدة الصعبة' },
    { id: '6', german: 'nachholen', arabic: 'يعوض' },
    { id: '7', german: 'die alten schwierigen Fragen nachholen', arabic: 'يعوض الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['wiedergeben', 'anwenden', 'nachholen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأشهر/الأسرع من بين الخيارات/Wähle die nasseste Antwort aus den Wahlmöglichkeiten (الأفطن/الأذكى neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفطن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأذكى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأشهر من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأشهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأشهر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأشهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأشهر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسرع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die trockenste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nasseste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die nasseste Antwort aus den Wahlmoeglichkeiten'), null,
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
