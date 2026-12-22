// Review23 ROUND117 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R116: deadline adjective stack + المسعد/beglückende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتلاتة وأربعين/مائة وأربعة وأربعين إجابة صحيحة (143-144) +
// German/durations 153-155/Beglückend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters اتنين وستين
// مليارا ونصف 62.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion präsentieren/die neuen schwierigen
// Wörter vergleichen/die alten schwierigen Fragen analysieren
// verbEngine/worksheet/dictation, ß not folded; numerals
// الألف والواحد (1001)/الألف واتنين (1002) probe-swap
// (الألف وواحد/الألف والثاني neighbours already work)/
// zweiundsechzigtausendsten neighbour; copy نسخة مودعة/deposited
// copy bare+bracketed stripped, leading untouched; dictation twins
// präsentieren/vergleichen/analysieren once; grammar اختر الجواب
// الأسطع/الألمع من بين الخيارات kin/Wähle die funkelndste/
// glitzerndste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round117Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche';

check('deadline: موعد التسليم النهائي adjective stack + المسعد/beglückende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المسعد للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المسعد للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المسعد للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المسعد للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مسعد لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مسعد لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مسعد لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مسعد لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} beglückende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} beglückende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} beglückende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Beglückende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte beglückende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige beglückende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} beglückende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … beglückende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المسعد للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} beglückende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible beglückende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المسعد للتمارين يوم 31.02.2026 23:59`)),
    'impossible المسعد stack date rolled over');
});

check('game: مائة وتلاتة وأربعين/مائة وأربعة وأربعين إجابة/Beglückend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واتنين وأربعين إجابة صحيحة')?.score, 142);
  assert.equal(score('مائة وتلاتة وأربعين إجابة صحيحة')?.score, 143,
    "'مائة وتلاتة وأربعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وأربعين إجابة صحيحة')?.score, 143);
  assert.equal(score('مائة وثلاثة وأربعون إجابة صحيحة')?.score, 143);
  assert.equal(score('مائة وأربعة وأربعين إجابة صحيحة')?.score, 144);
  assert.equal(score('مائة وأربعة وأربعون إجابة صحيحة')?.score, 144);
  assert.equal(score('einhundertzweiundvierzig richtige Antworten')?.score, 142);
  assert.equal(score('einhundertdreiundvierzig richtige Antworten')?.score, 143);
  assert.equal(score('einhundertvierundvierzig richtige Antworten')?.score, 144);
  assert.equal(score('hundertunddreiundvierzig richtige Antworten')?.score, 143);
  assert.equal(score('hundertundvierundvierzig richtige Antworten')?.score, 144);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة واتنين وخمسين دقيقة'), 9120);
  assert.equal(dur('مائة وتلاتة وخمسين دقيقة'), 9180);
  assert.equal(dur('مائة وثلاثة وخمسين دقيقة'), 9180);
  assert.equal(dur('مائة وثلاثة وخمسون دقيقة'), 9180);
  assert.equal(dur('مائة وأربعة وخمسين دقيقة'), 9240);
  assert.equal(dur('مائة وأربعة وخمسون دقيقة'), 9240);
  assert.equal(dur('مائة وخمسة وخمسين دقيقة'), 9300);
  assert.equal(dur('مائة وخمسة وخمسون دقيقة'), 9300);
  assert.equal(dur('einhundertzweiundfünfzig Minuten'), 9120);
  assert.equal(dur('einhundertdreiundfünfzig Minuten'), 9180);
  assert.equal(dur('einhundertvierundfünfzig Minuten'), 9240);
  assert.equal(dur('einhundertfünfundfünfzig Minuten'), 9300);
  for (const p of ['Beglückend gemacht du hast gewonnen', 'Beglückend gemacht! Du hast gewonnen', 'Beglückend gemacht, du hast bestanden', 'Beglückend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Beglückend gemacht, du hast noch nicht gewonnen', 'Beglückend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Beglückend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Beglückend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اتنين وستين/اثنان وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['واحد وستين مليارا ونصف', 61500000000],
    ['اتنين وستين مليارا ونصف', 62500000000],
    ['اثنين وستين مليارا ونصف', 62500000000],
    ['اثنان وستون مليارا ونصف', 62500000000],
    ['zweiundsechzigeinhalb Milliarden', 62500000000],
    ['اتنين وستين تريليونا', 62000000000000],
    ['اثنان وستون تريليونا', 62000000000000],
    ['zweiundsechzig Billionen', 62000000000000],
    ['٦١٫٥ مليار', 61500000000],
    ['٦٢٫٥ مليار', 62500000000],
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

check('verbs: die lange schwierige Lektion präsentieren/die neuen schwierigen Wörter vergleichen/die alten schwierigen Fragen analysieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen ergänzen')?.infinitive, 'ergänzen');
  for (const [v, want] of [
    ['die lange schwierige Lektion präsentieren', 'präsentieren'],
    ['eine lange schwierige Lektion präsentieren', 'präsentieren'],
    ['die neuen schwierigen Wörter vergleichen', 'vergleichen'],
    ['das neue schwierige Wort vergleichen', 'vergleichen'],
    ['ein neues schwieriges Wort vergleichen', 'vergleichen'],
    ['die alten schwierigen Fragen analysieren', 'analysieren'],
    ['die alte schwierige Frage analysieren', 'analysieren'],
    ['eine alte schwierige Frage analysieren', 'analysieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion präsentieren')?.ich, 'präsentiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter vergleichen')?.ich, 'vergleiche');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen analysieren')?.ich, 'analysiere');
  assert.ok(searchVerbs('die lange schwierige Lektion präsentieren').some((v) => v.infinitive === 'präsentieren'),
    "search 'die lange schwierige Lektion präsentieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen analysieren').some((v) => v.infinitive === 'analysieren'),
    "search 'die alten schwierigen Fragen analysieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والواحد (1001)/الألف واتنين (1002) probe-swap/zweiundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف'), '1000');
  assert.equal(num('الألف وواحد'), '1001');
  assert.equal(num('الألف والثاني'), '1002');
  assert.equal(num('einundsechzigtausendsten'), '61000.');
  assert.equal(num('الألف والواحد'), '1001', "'الألف والواحد' got no badge");
  assert.equal(num('الألف واتنين'), '1002');
  assert.equal(num('zweiundsechzigtausendster'), '62000.');
  assert.equal(num('zweiundsechzigtausendsten'), '62000.');
  assert.equal(num('zweiundsechzigtausendstem'), '62000.');
  assert.equal(num('اتنين وستين مليارا ونصف'), '62500000000');
  assert.equal(num('اثنان وستون مليارا ونصف'), '62500000000');
  assert.equal(num('zweiundsechzigeinhalb Milliarden'), '62500000000');
  assert.equal(num('اتنين وستين تريليونا'), '62000000000000');
  assert.equal(num('zweiundsechzig Billionen'), '62000000000000');
  assert.equal(num('٦١٫٥ مليار'), '61500000000');
  assert.equal(num('٦٢٫٥ مليار'), '62500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مخزنة neighbor, نسخة مودعة/deposited copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مخزنة'), 'Set');
  assert.equal(stripCopySuffix('Set stored copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مودعة'), 'Set');
  assert.equal(stripCopySuffix('Set deposited copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مودعة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مودعة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مودعة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مودعة»'), 'Set');
  assert.equal(stripCopySuffix('Set (deposited copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المودعة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مودعة'), 'Set');
  assert.equal(stripCopySuffix('Deposited Copy lernen'), 'Deposited Copy lernen');
  assert.equal(stripCopySuffix('نسخة مودعة Set'), 'نسخة مودعة Set');
});

check('dictation deck: präsentieren/vergleichen/analysieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'präsentieren', arabic: 'يقدم' },
    { id: '2', german: 'die schwierige Lektion präsentieren', arabic: 'يقدم الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion präsentieren', arabic: 'يقدم الدرس الطويل الصعب' },
    { id: '4', german: 'vergleichen', arabic: 'يقارن' },
    { id: '5', german: 'die neuen schwierigen Wörter vergleichen', arabic: 'يقارن الكلمات الجديدة الصعبة' },
    { id: '6', german: 'analysieren', arabic: 'يحلل' },
    { id: '7', german: 'die alten schwierigen Fragen analysieren', arabic: 'يحلل الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['präsentieren', 'vergleichen', 'analysieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأسطع/الألمع من بين الخيارات/Wähle die funkelndste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضوأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسطع من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسطع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسطع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسطع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسطع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الألمع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الألمع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die funkelndste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die funkelndste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die glitzerndste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
