// Review23 ROUND128 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R127 (dedup vs R126+R127): deadline adjective stack +
// المساعد/assistierende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وخمسة وستين/مائة وستة وستين إجابة صحيحة (165-166) +
// German/durations 186-188/Assistierend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ثلاثة وسبعين
// مليارا ونصف 73.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion vorbereiten/die neuen schwierigen
// Wörter verstehen/die alten schwierigen Fragen vergessen
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والثلاثة والعشرون/الألف والثلاث والعشرون (1023)/الألف والأربعة
// والعشرون/الألف والأربع والعشرون (1024) definite-swap (indefinite/
// definite-feminine neighbours already work)/dreiundsiebzigtausendstes
// neighbour already works; copy نسخة طلابية/student copy
// bare+bracketed+definite new (نسخة صفية/class copy already work),
// leading untouched; grammar اختر الجواب الأحذق/الأمهر من بين
// الخيارات kin/Wähle die kühlste Antwort aus den Wahlmöglichkeiten
// kin -> multiple_choice, matching/true-false stay partials (null),
// ü not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round128Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende';

check('deadline: موعد التسليم النهائي adjective stack + المساعد/assistierende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المساعد للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المساعد للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المساعد للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المساعد للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مساعد لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مساعد لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مساعد لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مساعد لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} assistierende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} assistierende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} assistierende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Assistierende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte assistierende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige assistierende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} assistierende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … assistierende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المساعد للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} assistierende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible assistierende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المساعد للتمارين يوم 31.02.2026 23:59`)),
    'impossible المساعد stack date rolled over');
});

check('game: مائة وخمسة وستين/مائة وستة وستين إجابة/Assistierend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعة وستين إجابة صحيحة')?.score, 164);
  assert.equal(score('مائة وخمسة وستين إجابة صحيحة')?.score, 165,
    "'مائة وخمسة وستين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وستون إجابة صحيحة')?.score, 165);
  assert.equal(score('مائة وستة وستين إجابة صحيحة')?.score, 166);
  assert.equal(score('مائة وستة وستون إجابة صحيحة')?.score, 166);
  assert.equal(score('einhundertvierundsechzig richtige Antworten')?.score, 164);
  assert.equal(score('einhundertfünfundsechzig richtige Antworten')?.score, 165);
  assert.equal(score('einhundertsechsundsechzig richtige Antworten')?.score, 166);
  assert.equal(score('hundertundfünfundsechzig richtige Antworten')?.score, 165);
  assert.equal(score('hundertundsechsundsechzig richtige Antworten')?.score, 166);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وخمسة وثمانين دقيقة'), 11100);
  assert.equal(dur('مائة وستة وثمانين دقيقة'), 11160);
  assert.equal(dur('مائة وستة وثمانون دقيقة'), 11160);
  assert.equal(dur('مائة وسبعة وثمانين دقيقة'), 11220);
  assert.equal(dur('مائة وسبعة وثمانون دقيقة'), 11220);
  assert.equal(dur('مائة وثمانية وثمانين دقيقة'), 11280);
  assert.equal(dur('مائة وثمانية وثمانون دقيقة'), 11280);
  assert.equal(dur('einhundertfünfundachtzig Minuten'), 11100);
  assert.equal(dur('einhundertsechsundachtzig Minuten'), 11160);
  assert.equal(dur('einhundertsiebenundachtzig Minuten'), 11220);
  assert.equal(dur('einhundertachtundachtzig Minuten'), 11280);
  for (const p of ['Assistierend gemacht du hast gewonnen', 'Assistierend gemacht! Du hast gewonnen', 'Assistierend gemacht, du hast bestanden', 'Assistierend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Assistierend gemacht, du hast noch nicht gewonnen', 'Assistierend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Assistierend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Assistierend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثلاثة وسبعين/ثلاثة وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اثنين وسبعين مليارا ونصف', 72500000000],
    ['ثلاثة وسبعين مليارا ونصف', 73500000000],
    ['ثلاثة وسبعون مليارا ونصف', 73500000000],
    ['dreiundsiebzigeinhalb Milliarden', 73500000000],
    ['ثلاثة وسبعين تريليونا', 73000000000000],
    ['ثلاثة وسبعون تريليونا', 73000000000000],
    ['dreiundsiebzig Billionen', 73000000000000],
    ['٧٢٫٥ مليار', 72500000000],
    ['٧٣٫٥ مليار', 73500000000],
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

check('verbs: die lange schwierige Lektion vorbereiten/die neuen schwierigen Wörter verstehen/die alten schwierigen Fragen vergessen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen aktualisieren')?.infinitive, 'aktualisieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion vorbereiten', 'vorbereiten'],
    ['eine lange schwierige Lektion vorbereiten', 'vorbereiten'],
    ['die neuen schwierigen Wörter verstehen', 'verstehen'],
    ['das neue schwierige Wort verstehen', 'verstehen'],
    ['ein neues schwieriges Wort verstehen', 'verstehen'],
    ['die alten schwierigen Fragen vergessen', 'vergessen'],
    ['die alte schwierige Frage vergessen', 'vergessen'],
    ['eine alte schwierige Frage vergessen', 'vergessen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion vorbereiten')?.ich, 'bereite vor');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter verstehen')?.ich, 'verstehe');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen vergessen')?.ich, 'vergesse');
  assert.ok(searchVerbs('die lange schwierige Lektion vorbereiten').some((v) => v.infinitive === 'vorbereiten'),
    "search 'die lange schwierige Lektion vorbereiten' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen vergessen').some((v) => v.infinitive === 'vergessen'),
    "search 'die alten schwierigen Fragen vergessen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والثلاثة والعشرون (1023)/الألف والأربعة والعشرون (1024) definite-swap/dreiundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف واثنتين وعشرون'), '1022');
  assert.equal(num('الألف وثلاثة وعشرون'), '1023');
  assert.equal(num('الألف والثالثة والعشرون'), '1023');
  assert.equal(num('الألف وأربعة وعشرون'), '1024');
  assert.equal(num('الألف والرابعة والعشرون'), '1024');
  assert.equal(num('zweiundsiebzigtausendstes'), '72000.');
  assert.equal(num('الألف والثلاثة والعشرون'), '1023', "'الألف والثلاثة والعشرون' got no badge");
  assert.equal(num('الألف والثلاث والعشرون'), '1023', "'الألف والثلاث والعشرون' got no badge");
  assert.equal(num('الألف والأربعة والعشرون'), '1024', "'الألف والأربعة والعشرون' got no badge");
  assert.equal(num('الألف والأربع والعشرون'), '1024', "'الألف والأربع والعشرون' got no badge");
  assert.equal(num('dreiundsiebzigtausendster'), '73000.');
  assert.equal(num('dreiundsiebzigtausendsten'), '73000.');
  assert.equal(num('dreiundsiebzigtausendstem'), '73000.');
  assert.equal(num('dreiundsiebzigtausendstes'), '73000.');
  assert.equal(num('ثلاثة وسبعين مليارا ونصف'), '73500000000');
  assert.equal(num('ثلاثة وسبعون مليارا ونصف'), '73500000000');
  assert.equal(num('dreiundsiebzigeinhalb Milliarden'), '73500000000');
  assert.equal(num('ثلاثة وسبعين تريليونا'), '73000000000000');
  assert.equal(num('dreiundsiebzig Billionen'), '73000000000000');
  assert.equal(num('٧٣٫٥ مليار'), '73500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة صفية neighbor, نسخة طلابية/student copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة صفية'), 'Set');
  assert.equal(stripCopySuffix('Set class copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة طلابية'), 'Set');
  assert.equal(stripCopySuffix('Set student copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة طلابية)'), 'Set');
  assert.equal(stripCopySuffix('Set [طلابية]'), 'Set');
  assert.equal(stripCopySuffix('Set {طلابية}'), 'Set');
  assert.equal(stripCopySuffix('Set «طلابية»'), 'Set');
  assert.equal(stripCopySuffix('Set (student copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الطلابية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة طلابية'), 'Set');
  assert.equal(stripCopySuffix('Set - student copy'), 'Set');
  assert.equal(stripCopySuffix('Student Copy lernen'), 'Student Copy lernen');
  assert.equal(stripCopySuffix('نسخة طلابية Set'), 'نسخة طلابية Set');
});

check('dictation deck: vorbereiten/verstehen/vergessen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'vorbereiten', arabic: 'يحضّر' },
    { id: '2', german: 'die schwierige Lektion vorbereiten', arabic: 'يحضّر الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion vorbereiten', arabic: 'يحضّر الدرس الطويل الصعب' },
    { id: '4', german: 'verstehen', arabic: 'يفهم' },
    { id: '5', german: 'die neuen schwierigen Wörter verstehen', arabic: 'يفهم الكلمات الجديدة الصعبة' },
    { id: '6', german: 'vergessen', arabic: 'ينسى' },
    { id: '7', german: 'die alten schwierigen Fragen vergessen', arabic: 'ينسى الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['vorbereiten', 'verstehen', 'vergessen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأحذق/الأمهر من بين الخيارات/Wähle die kühlste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوعى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأحذق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأحذق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأحذق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأحذق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأحذق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأمهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأمهر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die wärmste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kühlste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die kuehlste Antwort aus den Wahlmoeglichkeiten'), null,
    'ü folded to ue');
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
