// Review23 ROUND125 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R124 (dedup vs R123+R124): deadline adjective stack +
// المساند/fördernde permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وتسعة وخمسين/مائة وستين إجابة صحيحة (159-160) +
// German/durations 177-179/Fördernd gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters سبعين
// مليارا ونصف 70.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion drucken/die neuen schwierigen
// Wörter speichern/die alten schwierigen Fragen löschen
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والسابعة عشر (1017)/الألف والثامنة عشر (1018) definite-swap
// (الألف وسبعة عشر/الألف وثمانية عشر neighbours already work)/
// siebzigtausendsten neighbour already works; copy
// نسخة مكتبية/office copy bare+bracketed+definite new, leading untouched; grammar اختر
// الجواب الأنجب/الأبرع من بين الخيارات kin/Wähle die äußerste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null), ß not folded (aeusserste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round125Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende';

check('deadline: موعد التسليم النهائي adjective stack + المساند/fördernde permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المساند للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المساند للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المساند للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المساند للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مساند لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مساند لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مساند لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مساند لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} fördernde Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} fördernde Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} fördernde Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Fördernde allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte fördernde Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige fördernde Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} fördernde Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … fördernde Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المساند للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} fördernde Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible fördernde date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المساند للتمارين يوم 31.02.2026 23:59`)),
    'impossible المساند stack date rolled over');
});

check('game: مائة وتسعة وخمسين/مائة وستين إجابة/Fördernd gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وثمانية وخمسين إجابة صحيحة')?.score, 158);
  assert.equal(score('مائة وتسعة وخمسين إجابة صحيحة')?.score, 159,
    "'مائة وتسعة وخمسين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وخمسون إجابة صحيحة')?.score, 159);
  assert.equal(score('مائة وستين إجابة صحيحة')?.score, 160);
  assert.equal(score('مائة وستون إجابة صحيحة')?.score, 160);
  assert.equal(score('einhundertachtundfünfzig richtige Antworten')?.score, 158);
  assert.equal(score('einhundertneunundfünfzig richtige Antworten')?.score, 159);
  assert.equal(score('einhundertsechzig richtige Antworten')?.score, 160);
  assert.equal(score('hundertundneunundfünfzig richtige Antworten')?.score, 159);
  assert.equal(score('hundertundsechzig richtige Antworten')?.score, 160);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وستة وسبعين دقيقة'), 10560);
  assert.equal(dur('مائة وسبعة وسبعين دقيقة'), 10620);
  assert.equal(dur('مائة وسبعة وسبعون دقيقة'), 10620);
  assert.equal(dur('مائة وثمانية وسبعين دقيقة'), 10680);
  assert.equal(dur('مائة وثمانية وسبعون دقيقة'), 10680);
  assert.equal(dur('مائة وتسعة وسبعين دقيقة'), 10740);
  assert.equal(dur('مائة وتسعة وسبعون دقيقة'), 10740);
  assert.equal(dur('einhundertsechsundsiebzig Minuten'), 10560);
  assert.equal(dur('einhundertsiebenundsiebzig Minuten'), 10620);
  assert.equal(dur('einhundertachtundsiebzig Minuten'), 10680);
  assert.equal(dur('einhundertneunundsiebzig Minuten'), 10740);
  for (const p of ['Fördernd gemacht du hast gewonnen', 'Fördernd gemacht! Du hast gewonnen', 'Fördernd gemacht, du hast bestanden', 'Fördernd gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Fördernd gemacht, du hast noch nicht gewonnen', 'Fördernd gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Fördernd gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Fördernd gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعين/سبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعة وستين مليارا ونصف', 69500000000],
    ['سبعين مليارا ونصف', 70500000000],
    ['سبعون مليارا ونصف', 70500000000],
    ['siebzigeinhalb Milliarden', 70500000000],
    ['سبعين تريليونا', 70000000000000],
    ['سبعون تريليونا', 70000000000000],
    ['siebzig Billionen', 70000000000000],
    ['٦٩٫٥ مليار', 69500000000],
    ['٧٠٫٥ مليار', 70500000000],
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

check('verbs: die lange schwierige Lektion drucken/die neuen schwierigen Wörter speichern/die alten schwierigen Fragen löschen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen digitalisieren')?.infinitive, 'digitalisieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion drucken', 'drucken'],
    ['eine lange schwierige Lektion drucken', 'drucken'],
    ['die neuen schwierigen Wörter speichern', 'speichern'],
    ['das neue schwierige Wort speichern', 'speichern'],
    ['ein neues schwieriges Wort speichern', 'speichern'],
    ['die alten schwierigen Fragen löschen', 'löschen'],
    ['die alte schwierige Frage löschen', 'löschen'],
    ['eine alte schwierige Frage löschen', 'löschen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion drucken')?.ich, 'drucke');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter speichern')?.ich, 'speichere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen löschen')?.ich, 'lösche');
  assert.ok(searchVerbs('die lange schwierige Lektion drucken').some((v) => v.infinitive === 'drucken'),
    "search 'die lange schwierige Lektion drucken' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen löschen').some((v) => v.infinitive === 'löschen'),
    "search 'die alten schwierigen Fragen löschen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والسابعة عشر (1017)/الألف والثامنة عشر (1018) definite-swap/siebzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والسادسة عشر'), '1016');
  assert.equal(num('الألف وسبعة عشر'), '1017');
  assert.equal(num('الألف وثمانية عشر'), '1018');
  assert.equal(num('neunundsechzigtausendsten'), '69000.');
  assert.equal(num('الألف والسابعة عشر'), '1017', "'الألف والسابعة عشر' got no badge");
  assert.equal(num('الألف والثامنة عشر'), '1018');
  assert.equal(num('siebzigtausendster'), '70000.');
  assert.equal(num('siebzigtausendsten'), '70000.');
  assert.equal(num('siebzigtausendstem'), '70000.');
  assert.equal(num('سبعين مليارا ونصف'), '70500000000');
  assert.equal(num('سبعون مليارا ونصف'), '70500000000');
  assert.equal(num('siebzigeinhalb Milliarden'), '70500000000');
  assert.equal(num('سبعين تريليونا'), '70000000000000');
  assert.equal(num('siebzig Billionen'), '70000000000000');
  assert.equal(num('٧٠٫٥ مليار'), '70500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة ثانوية neighbor, نسخة مكتبية/office copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة ثانوية'), 'Set');
  assert.equal(stripCopySuffix('Set secondary copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مكتبية'), 'Set');
  assert.equal(stripCopySuffix('Set office copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مكتبية)'), 'Set');
  assert.equal(stripCopySuffix('Set [مكتبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {مكتبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «مكتبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (office copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المكتبية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مكتبية'), 'Set');
  assert.equal(stripCopySuffix('Set - office copy'), 'Set');
  assert.equal(stripCopySuffix('Office Copy lernen'), 'Office Copy lernen');
  assert.equal(stripCopySuffix('نسخة مكتبية Set'), 'نسخة مكتبية Set');
});

check('dictation deck: drucken/speichern/löschen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'drucken', arabic: 'يطبع' },
    { id: '2', german: 'die schwierige Lektion drucken', arabic: 'يطبع الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion drucken', arabic: 'يطبع الدرس الطويل الصعب' },
    { id: '4', german: 'speichern', arabic: 'يحفظ' },
    { id: '5', german: 'die neuen schwierigen Wörter speichern', arabic: 'يحفظ الكلمات الجديدة الصعبة' },
    { id: '6', german: 'löschen', arabic: 'يمسح' },
    { id: '7', german: 'die alten schwierigen Fragen löschen', arabic: 'يمسح الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['drucken', 'speichern', 'löschen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأنجب/الأبرع من بين الخيارات/Wähle die äußerste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأذكى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنجب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنجب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنجب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنجب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنجب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die heißeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die äußerste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die aeusserste Antwort aus den Wahlmoeglichkeiten'), null,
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
