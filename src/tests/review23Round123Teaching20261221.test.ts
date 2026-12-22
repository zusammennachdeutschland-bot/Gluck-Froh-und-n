// Review23 ROUND123 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R122 (dedup vs R121+R122): deadline adjective stack +
// المشجع/ermutigende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وخمسة وخمسين/مائة وستة وخمسين إجابة صحيحة (155-156) +
// German/durations 171-173/Ermutigend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ثمانية وستين
// مليارا ونصف 68.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion protokollieren/die neuen schwierigen
// Wörter nummerieren/die alten schwierigen Fragen organisieren
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والثالثة عشر (1013)/الألف والرابعة عشر (1014) definite-swap
// (الألف وثلاثة عشر/الألف وأربعة عشر neighbours already work)/
// achtundsechzigtausendsten neighbour already works; copy
// نسخة بديلة/alternative copy bare+bracketed+definite new, leading untouched; grammar اختر
// الجواب الأرصن/الأحصف من بين الخيارات kin/Wähle die fleißigste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null), ß not folded (fleissigste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round123Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende';

check('deadline: موعد التسليم النهائي adjective stack + المشجع/ermutigende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المشجع للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المشجع للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المشجع للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المشجع للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مشجع لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مشجع لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مشجع لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مشجع لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} ermutigende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} ermutigende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} ermutigende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Ermutigende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte ermutigende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige ermutigende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} ermutigende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … ermutigende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المشجع للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} ermutigende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible ermutigende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المشجع للتمارين يوم 31.02.2026 23:59`)),
    'impossible المشجع stack date rolled over');
});

check('game: مائة وخمسة وخمسين/مائة وستة وخمسين إجابة/Ermutigend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعة وخمسين إجابة صحيحة')?.score, 154);
  assert.equal(score('مائة وخمسة وخمسين إجابة صحيحة')?.score, 155,
    "'مائة وخمسة وخمسين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وخمسون إجابة صحيحة')?.score, 155);
  assert.equal(score('مائة وستة وخمسين إجابة صحيحة')?.score, 156);
  assert.equal(score('مائة وستة وخمسون إجابة صحيحة')?.score, 156);
  assert.equal(score('einhundertvierundfünfzig richtige Antworten')?.score, 154);
  assert.equal(score('einhundertfünfundfünfzig richtige Antworten')?.score, 155);
  assert.equal(score('einhundertsechsundfünfzig richtige Antworten')?.score, 156);
  assert.equal(score('hundertundfünfundfünfzig richtige Antworten')?.score, 155);
  assert.equal(score('hundertundsechsundfünfzig richtige Antworten')?.score, 156);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وسبعين دقيقة'), 10200);
  assert.equal(dur('مائة وواحد وسبعين دقيقة'), 10260);
  assert.equal(dur('مائة وواحد وسبعون دقيقة'), 10260);
  assert.equal(dur('مائة واثنين وسبعين دقيقة'), 10320);
  assert.equal(dur('مائة واثنان وسبعون دقيقة'), 10320);
  assert.equal(dur('مائة وثلاثة وسبعين دقيقة'), 10380);
  assert.equal(dur('مائة وثلاثة وسبعون دقيقة'), 10380);
  assert.equal(dur('einhundertsiebzig Minuten'), 10200);
  assert.equal(dur('einhunderteinundsiebzig Minuten'), 10260);
  assert.equal(dur('einhundertzweiundsiebzig Minuten'), 10320);
  assert.equal(dur('einhundertdreiundsiebzig Minuten'), 10380);
  for (const p of ['Ermutigend gemacht du hast gewonnen', 'Ermutigend gemacht! Du hast gewonnen', 'Ermutigend gemacht, du hast bestanden', 'Ermutigend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Ermutigend gemacht, du hast noch nicht gewonnen', 'Ermutigend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Ermutigend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Ermutigend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثمانية وستين/ثمانية وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وستين مليارا ونصف', 67500000000],
    ['ثمانية وستين مليارا ونصف', 68500000000],
    ['ثمانية وستون مليارا ونصف', 68500000000],
    ['achtundsechzigeinhalb Milliarden', 68500000000],
    ['ثمانية وستين تريليونا', 68000000000000],
    ['ثمانية وستون تريليونا', 68000000000000],
    ['achtundsechzig Billionen', 68000000000000],
    ['٦٧٫٥ مليار', 67500000000],
    ['٦٨٫٥ مليار', 68500000000],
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

check('verbs: die lange schwierige Lektion protokollieren/die neuen schwierigen Wörter nummerieren/die alten schwierigen Fragen organisieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen skizzieren')?.infinitive, 'skizzieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion protokollieren', 'protokollieren'],
    ['eine lange schwierige Lektion protokollieren', 'protokollieren'],
    ['die neuen schwierigen Wörter nummerieren', 'nummerieren'],
    ['das neue schwierige Wort nummerieren', 'nummerieren'],
    ['ein neues schwieriges Wort nummerieren', 'nummerieren'],
    ['die alten schwierigen Fragen organisieren', 'organisieren'],
    ['die alte schwierige Frage organisieren', 'organisieren'],
    ['eine alte schwierige Frage organisieren', 'organisieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion protokollieren')?.ich, 'protokolliere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter nummerieren')?.ich, 'nummeriere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen organisieren')?.ich, 'organisiere');
  assert.ok(searchVerbs('die lange schwierige Lektion protokollieren').some((v) => v.infinitive === 'protokollieren'),
    "search 'die lange schwierige Lektion protokollieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen organisieren').some((v) => v.infinitive === 'organisieren'),
    "search 'die alten schwierigen Fragen organisieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والثالثة عشر (1013)/الألف والرابعة عشر (1014) definite-swap/achtundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والاثنا عشر'), '1012');
  assert.equal(num('الألف وثلاثة عشر'), '1013');
  assert.equal(num('الألف وأربعة عشر'), '1014');
  assert.equal(num('siebenundsechzigtausendsten'), '67000.');
  assert.equal(num('الألف والثالثة عشر'), '1013', "'الألف والثالثة عشر' got no badge");
  assert.equal(num('الألف والرابعة عشر'), '1014');
  assert.equal(num('achtundsechzigtausendster'), '68000.');
  assert.equal(num('achtundsechzigtausendsten'), '68000.');
  assert.equal(num('achtundsechzigtausendstem'), '68000.');
  assert.equal(num('ثمانية وستين مليارا ونصف'), '68500000000');
  assert.equal(num('ثمانية وستون مليارا ونصف'), '68500000000');
  assert.equal(num('achtundsechzigeinhalb Milliarden'), '68500000000');
  assert.equal(num('ثمانية وستين تريليونا'), '68000000000000');
  assert.equal(num('achtundsechzig Billionen'), '68000000000000');
  assert.equal(num('٦٨٫٥ مليار'), '68500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة إضافية neighbor, نسخة بديلة/alternative copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة إضافية'), 'Set');
  assert.equal(stripCopySuffix('Set additional copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بديلة'), 'Set');
  assert.equal(stripCopySuffix('Set alternative copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة بديلة)'), 'Set');
  assert.equal(stripCopySuffix('Set [بديلة]'), 'Set');
  assert.equal(stripCopySuffix('Set {بديلة}'), 'Set');
  assert.equal(stripCopySuffix('Set «بديلة»'), 'Set');
  assert.equal(stripCopySuffix('Set (alternative copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة البديلة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة بديلة'), 'Set');
  assert.equal(stripCopySuffix('Set - alternative copy'), 'Set');
  assert.equal(stripCopySuffix('Alternative Copy lernen'), 'Alternative Copy lernen');
  assert.equal(stripCopySuffix('نسخة بديلة Set'), 'نسخة بديلة Set');
});

check('dictation deck: protokollieren/nummerieren/organisieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'protokollieren', arabic: 'يدوّن محضرا' },
    { id: '2', german: 'die schwierige Lektion protokollieren', arabic: 'يدوّن محضر الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion protokollieren', arabic: 'يدوّن محضر الدرس الطويل الصعب' },
    { id: '4', german: 'nummerieren', arabic: 'يرقّم' },
    { id: '5', german: 'die neuen schwierigen Wörter nummerieren', arabic: 'يرقّم الكلمات الجديدة الصعبة' },
    { id: '6', german: 'organisieren', arabic: 'ينظّم' },
    { id: '7', german: 'die alten schwierigen Fragen organisieren', arabic: 'ينظّم الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['protokollieren', 'nummerieren', 'organisieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأرصن/الأحصف من بين الخيارات/Wähle die fleißigste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأمتن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرصن من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرصن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرصن من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرصن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرصن من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأحصف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأحصف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die süßeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fleißigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die fleissigste Antwort aus den Wahlmoeglichkeiten'), null,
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
