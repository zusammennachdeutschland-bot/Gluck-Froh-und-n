// Review23 ROUND115 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R114: deadline adjective stack + المبهج/erheiternde
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتسعة وتلاتين/مائة وأربعين إجابة صحيحة (139-140) +
// German/durations 147-149/Bezaubernd gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ستين
// مليارا ونصف 60.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion zusammenfassen/die neuen schwierigen
// Wörter beschreiben/die alten schwierigen Fragen besprechen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والسابع والتسعون (+998)/sechzigtausendsten
// neighbour; copy نسخة محفوظة/preserved copy bare+bracketed
// stripped, leading untouched; dictation twins
// zusammenfassen/beschreiben/besprechen once; grammar اختر الجواب
// الأبهى/الأزهى من بين الخيارات kin/Wähle die glänzendste/strahlendste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round115Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche';

check('deadline: موعد التسليم النهائي adjective stack + المبهج/erheiternde permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المبهج للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المبهج للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المبهج للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المبهج للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مبهج لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مبهج لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مبهج لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مبهج لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} erheiternde Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} erheiternde Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} erheiternde Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Erheiternde allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte erheiternde Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige erheiternde Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} erheiternde Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … erheiternde Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المبهج للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} erheiternde Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible erheiternde date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المبهج للتمارين يوم 31.02.2026 23:59`)),
    'impossible المبهج stack date rolled over');
});

check('game: مائة وتسعة وتلاتين/مائة وأربعين إجابة/Bezaubernd gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتمانية وتلاتين إجابة صحيحة')?.score, 138);
  assert.equal(score('مائة وتسعة وتلاتين إجابة صحيحة')?.score, 139,
    "'مائة وتسعة وتلاتين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وثلاثين إجابة صحيحة')?.score, 139);
  assert.equal(score('مائة وتسعة وثلاثون إجابة صحيحة')?.score, 139);
  assert.equal(score('مائة وأربعين إجابة صحيحة')?.score, 140);
  assert.equal(score('مائة وأربعون إجابة صحيحة')?.score, 140);
  assert.equal(score('einhundertachtunddreißig richtige Antworten')?.score, 138);
  assert.equal(score('einhundertneununddreißig richtige Antworten')?.score, 139);
  assert.equal(score('einhundertvierzig richtige Antworten')?.score, 140);
  assert.equal(score('hundertundneununddreißig richtige Antworten')?.score, 139);
  assert.equal(score('hundertundvierzig richtige Antworten')?.score, 140);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وستة وأربعين دقيقة'), 8760);
  assert.equal(dur('مائة وسبعة وأربعين دقيقة'), 8820);
  assert.equal(dur('مائة وسبعة وأربعون دقيقة'), 8820);
  assert.equal(dur('مائة وتمانية وأربعين دقيقة'), 8880);
  assert.equal(dur('مائة وثمانية وأربعين دقيقة'), 8880);
  assert.equal(dur('مائة وثمانية وأربعون دقيقة'), 8880);
  assert.equal(dur('مائة وتسعة وأربعين دقيقة'), 8940);
  assert.equal(dur('مائة وتسعة وأربعون دقيقة'), 8940);
  assert.equal(dur('einhundertsechsundvierzig Minuten'), 8760);
  assert.equal(dur('einhundertsiebenundvierzig Minuten'), 8820);
  assert.equal(dur('einhundertachtundvierzig Minuten'), 8880);
  assert.equal(dur('einhundertneunundvierzig Minuten'), 8940);
  for (const p of ['Bezaubernd gemacht du hast gewonnen', 'Bezaubernd gemacht! Du hast gewonnen', 'Bezaubernd gemacht, du hast bestanden', 'Bezaubernd gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Bezaubernd gemacht, du hast noch nicht gewonnen', 'Bezaubernd gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Bezaubernd gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Bezaubernd gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستين/ستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وخمسين مليارا ونصف', 59500000000],
    ['ستين مليارا ونصف', 60500000000],
    ['ستون مليارا ونصف', 60500000000],
    ['sechzigeinhalb Milliarden', 60500000000],
    ['ستين تريليونا', 60000000000000],
    ['ستون تريليونا', 60000000000000],
    ['sechzig Billionen', 60000000000000],
    ['٥٩٫٥ مليار', 59500000000],
    ['٦٠٫٥ مليار', 60500000000],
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

check('verbs: die lange schwierige Lektion zusammenfassen/die neuen schwierigen Wörter beschreiben/die alten schwierigen Fragen besprechen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen aussprechen')?.infinitive, 'aussprechen');
  for (const [v, want] of [
    ['die lange schwierige Lektion zusammenfassen', 'zusammenfassen'],
    ['eine lange schwierige Lektion zusammenfassen', 'zusammenfassen'],
    ['die neuen schwierigen Wörter beschreiben', 'beschreiben'],
    ['das neue schwierige Wort beschreiben', 'beschreiben'],
    ['ein neues schwieriges Wort beschreiben', 'beschreiben'],
    ['die alten schwierigen Fragen besprechen', 'besprechen'],
    ['die alte schwierige Frage besprechen', 'besprechen'],
    ['eine alte schwierige Frage besprechen', 'besprechen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion zusammenfassen')?.ich, 'fasse zusammen');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter beschreiben')?.ich, 'beschreibe');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen besprechen')?.ich, 'bespreche');
  assert.ok(searchVerbs('die lange schwierige Lektion zusammenfassen').some((v) => v.infinitive === 'zusammenfassen'),
    "search 'die lange schwierige Lektion zusammenfassen' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen besprechen').some((v) => v.infinitive === 'besprechen'),
    "search 'die alten schwierigen Fragen besprechen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسابع والتسعون (+998)/sechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسادس والتسعون'), '996');
  assert.equal(num('neunundfünfzigtausendsten'), '59000.');
  assert.equal(num('التسعمائة والسابع والتسعون'), '997', "'التسعمائة والسابع والتسعون' got no badge");
  assert.equal(num('التسعمائة والسابع والتسعين'), '997');
  assert.equal(num('التسعمائة والثامن والتسعون'), '998');
  assert.equal(num('التسعمائة والثامن والتسعين'), '998');
  assert.equal(num('sechzigtausendster'), '60000.');
  assert.equal(num('sechzigtausendsten'), '60000.');
  assert.equal(num('sechzigtausendstem'), '60000.');
  assert.equal(num('ستين مليارا ونصف'), '60500000000');
  assert.equal(num('ستون مليارا ونصف'), '60500000000');
  assert.equal(num('sechzigeinhalb Milliarden'), '60500000000');
  assert.equal(num('ستين تريليونا'), '60000000000000');
  assert.equal(num('sechzig Billionen'), '60000000000000');
  assert.equal(num('٥٩٫٥ مليار'), '59500000000');
  assert.equal(num('٦٠٫٥ مليار'), '60500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مؤرشفة neighbor, نسخة محفوظة/preserved copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مؤرشفة'), 'Set');
  assert.equal(stripCopySuffix('Set archived copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة محفوظة'), 'Set');
  assert.equal(stripCopySuffix('Set preserved copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة محفوظة)'), 'Set');
  assert.equal(stripCopySuffix('Set [محفوظة]'), 'Set');
  assert.equal(stripCopySuffix('Set {محفوظة}'), 'Set');
  assert.equal(stripCopySuffix('Set «محفوظة»'), 'Set');
  assert.equal(stripCopySuffix('Set (preserved copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المحفوظة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة محفوظة'), 'Set');
  assert.equal(stripCopySuffix('Preserved Copy lernen'), 'Preserved Copy lernen');
  assert.equal(stripCopySuffix('نسخة محفوظة Set'), 'نسخة محفوظة Set');
});

check('dictation deck: zusammenfassen/beschreiben/besprechen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'zusammenfassen', arabic: 'يلخص' },
    { id: '2', german: 'die schwierige Lektion zusammenfassen', arabic: 'يلخص الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion zusammenfassen', arabic: 'يلخص الدرس الطويل الصعب' },
    { id: '4', german: 'beschreiben', arabic: 'يصف' },
    { id: '5', german: 'die neuen schwierigen Wörter beschreiben', arabic: 'يصف الكلمات الجديدة الصعبة' },
    { id: '6', german: 'besprechen', arabic: 'يناقش' },
    { id: '7', german: 'die alten schwierigen Fragen besprechen', arabic: 'يناقش الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['zusammenfassen', 'beschreiben', 'besprechen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأبهى/الأزهى من بين الخيارات/Wähle die glänzendste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسمى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبهى من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبهى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبهى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبهى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبهى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأزهى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأزهى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die glänzendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die glaenzendste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die strahlendste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
