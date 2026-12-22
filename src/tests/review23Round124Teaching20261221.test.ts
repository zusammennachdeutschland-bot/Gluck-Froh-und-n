// Review23 ROUND124 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R123 (dedup vs R122+R123): deadline adjective stack +
// الداعم/unterstützende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وسبعة وخمسين/مائة وثمانية وخمسين إجابة صحيحة (157-158) +
// German/durations 174-176/Unterstützend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters تسعة وستين
// مليارا ونصف 69.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion fotografieren/die neuen schwierigen
// Wörter sortieren/die alten schwierigen Fragen digitalisieren
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والخامسة عشر (1015)/الألف والسادسة عشر (1016) definite-swap
// (الألف وخمسة عشر/الألف وستة عشر neighbours already work)/
// neunundsechzigtausendsten neighbour already works; copy
// نسخة ثانوية/secondary copy bare+bracketed+definite new, leading untouched; grammar اختر
// الجواب الأفطن/الأذكى من بين الخيارات kin/Wähle die heißeste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null), ß not folded (heisseste null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round124Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende';

check('deadline: موعد التسليم النهائي adjective stack + الداعم/unterstützende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الداعم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الداعم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الداعم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الداعم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} داعم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} داعم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} داعم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي داعم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} unterstützende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} unterstützende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} unterstützende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Unterstützende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte unterstützende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige unterstützende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} unterstützende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … unterstützende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الداعم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} unterstützende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible unterstützende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الداعم للتمارين يوم 31.02.2026 23:59`)),
    'impossible الداعم stack date rolled over');
});

check('game: مائة وسبعة وخمسين/مائة وثمانية وخمسين إجابة/Unterstützend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة وخمسين إجابة صحيحة')?.score, 156);
  assert.equal(score('مائة وسبعة وخمسين إجابة صحيحة')?.score, 157,
    "'مائة وسبعة وخمسين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وخمسون إجابة صحيحة')?.score, 157);
  assert.equal(score('مائة وثمانية وخمسين إجابة صحيحة')?.score, 158);
  assert.equal(score('مائة وثمانية وخمسون إجابة صحيحة')?.score, 158);
  assert.equal(score('einhundertsechsundfünfzig richtige Antworten')?.score, 156);
  assert.equal(score('einhundertsiebenundfünfzig richtige Antworten')?.score, 157);
  assert.equal(score('einhundertachtundfünfzig richtige Antworten')?.score, 158);
  assert.equal(score('hundertundsiebenundfünfzig richtige Antworten')?.score, 157);
  assert.equal(score('hundertundachtundfünfzig richtige Antworten')?.score, 158);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وثلاثة وسبعين دقيقة'), 10380);
  assert.equal(dur('مائة وأربعة وسبعين دقيقة'), 10440);
  assert.equal(dur('مائة وأربعة وسبعون دقيقة'), 10440);
  assert.equal(dur('مائة وخمسة وسبعين دقيقة'), 10500);
  assert.equal(dur('مائة وخمسة وسبعون دقيقة'), 10500);
  assert.equal(dur('مائة وستة وسبعين دقيقة'), 10560);
  assert.equal(dur('مائة وستة وسبعون دقيقة'), 10560);
  assert.equal(dur('einhundertdreiundsiebzig Minuten'), 10380);
  assert.equal(dur('einhundertvierundsiebzig Minuten'), 10440);
  assert.equal(dur('einhundertfünfundsiebzig Minuten'), 10500);
  assert.equal(dur('einhundertsechsundsiebzig Minuten'), 10560);
  for (const p of ['Unterstützend gemacht du hast gewonnen', 'Unterstützend gemacht! Du hast gewonnen', 'Unterstützend gemacht, du hast bestanden', 'Unterstützend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Unterstützend gemacht, du hast noch nicht gewonnen', 'Unterstützend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Unterstützend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Unterstützend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وستين/تسعة وستون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثمانية وستين مليارا ونصف', 68500000000],
    ['تسعة وستين مليارا ونصف', 69500000000],
    ['تسعة وستون مليارا ونصف', 69500000000],
    ['neunundsechzigeinhalb Milliarden', 69500000000],
    ['تسعة وستين تريليونا', 69000000000000],
    ['تسعة وستون تريليونا', 69000000000000],
    ['neunundsechzig Billionen', 69000000000000],
    ['٦٨٫٥ مليار', 68500000000],
    ['٦٩٫٥ مليار', 69500000000],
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

check('verbs: die lange schwierige Lektion fotografieren/die neuen schwierigen Wörter sortieren/die alten schwierigen Fragen digitalisieren', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen organisieren')?.infinitive, 'organisieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion fotografieren', 'fotografieren'],
    ['eine lange schwierige Lektion fotografieren', 'fotografieren'],
    ['die neuen schwierigen Wörter sortieren', 'sortieren'],
    ['das neue schwierige Wort sortieren', 'sortieren'],
    ['ein neues schwieriges Wort sortieren', 'sortieren'],
    ['die alten schwierigen Fragen digitalisieren', 'digitalisieren'],
    ['die alte schwierige Frage digitalisieren', 'digitalisieren'],
    ['eine alte schwierige Frage digitalisieren', 'digitalisieren'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion fotografieren')?.ich, 'fotografiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter sortieren')?.ich, 'sortiere');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen digitalisieren')?.ich, 'digitalisiere');
  assert.ok(searchVerbs('die lange schwierige Lektion fotografieren').some((v) => v.infinitive === 'fotografieren'),
    "search 'die lange schwierige Lektion fotografieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen digitalisieren').some((v) => v.infinitive === 'digitalisieren'),
    "search 'die alten schwierigen Fragen digitalisieren' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والخامسة عشر (1015)/الألف والسادسة عشر (1016) definite-swap/neunundsechzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والرابعة عشر'), '1014');
  assert.equal(num('الألف وخمسة عشر'), '1015');
  assert.equal(num('الألف وستة عشر'), '1016');
  assert.equal(num('achtundsechzigtausendsten'), '68000.');
  assert.equal(num('الألف والخامسة عشر'), '1015', "'الألف والخامسة عشر' got no badge");
  assert.equal(num('الألف والسادسة عشر'), '1016');
  assert.equal(num('neunundsechzigtausendster'), '69000.');
  assert.equal(num('neunundsechzigtausendsten'), '69000.');
  assert.equal(num('neunundsechzigtausendstem'), '69000.');
  assert.equal(num('تسعة وستين مليارا ونصف'), '69500000000');
  assert.equal(num('تسعة وستون مليارا ونصف'), '69500000000');
  assert.equal(num('neunundsechzigeinhalb Milliarden'), '69500000000');
  assert.equal(num('تسعة وستين تريليونا'), '69000000000000');
  assert.equal(num('neunundsechzig Billionen'), '69000000000000');
  assert.equal(num('٦٩٫٥ مليار'), '69500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة بديلة neighbor, نسخة ثانوية/secondary copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة بديلة'), 'Set');
  assert.equal(stripCopySuffix('Set alternative copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة ثانوية'), 'Set');
  assert.equal(stripCopySuffix('Set secondary copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة ثانوية)'), 'Set');
  assert.equal(stripCopySuffix('Set [ثانوية]'), 'Set');
  assert.equal(stripCopySuffix('Set {ثانوية}'), 'Set');
  assert.equal(stripCopySuffix('Set «ثانوية»'), 'Set');
  assert.equal(stripCopySuffix('Set (secondary copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الثانوية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة ثانوية'), 'Set');
  assert.equal(stripCopySuffix('Set - secondary copy'), 'Set');
  assert.equal(stripCopySuffix('Secondary Copy lernen'), 'Secondary Copy lernen');
  assert.equal(stripCopySuffix('نسخة ثانوية Set'), 'نسخة ثانوية Set');
});

check('dictation deck: fotografieren/sortieren/digitalisieren two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'fotografieren', arabic: 'يصوّر' },
    { id: '2', german: 'die schwierige Lektion fotografieren', arabic: 'يصوّر الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion fotografieren', arabic: 'يصوّر الدرس الطويل الصعب' },
    { id: '4', german: 'sortieren', arabic: 'يفرز' },
    { id: '5', german: 'die neuen schwierigen Wörter sortieren', arabic: 'يفرز الكلمات الجديدة الصعبة' },
    { id: '6', german: 'digitalisieren', arabic: 'يرقمن' },
    { id: '7', german: 'die alten schwierigen Fragen digitalisieren', arabic: 'يرقمن الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['fotografieren', 'sortieren', 'digitalisieren'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأفطن/الأذكى من بين الخيارات/Wähle die heißeste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأحصف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفطن من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفطن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفطن من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفطن من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأفطن من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأذكى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأذكى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fleißigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
