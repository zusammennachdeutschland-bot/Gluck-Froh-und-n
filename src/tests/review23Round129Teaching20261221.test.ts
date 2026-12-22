// Review23 ROUND129 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R128 (dedup vs R127+R128): deadline adjective stack +
// المساهم/mitwirkende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وسبعة وستين/مائة وثمانية وستين إجابة صحيحة (167-168) +
// German/durations 189-191/Mitwirkend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters أربعة وسبعين
// مليارا ونصف 74.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion behalten/die neuen schwierigen
// Wörter merken/die alten schwierigen Fragen testen
// verbEngine/worksheet/dictation twins, ß not folded; numerals
// الألف والخمسة والعشرون/الألف والخمس والعشرون (1025)/الألف والستة
// والعشرون/الألف والست والعشرون (1026) definite-swap (indefinite/
// definite-feminine neighbours already work)/vierundsiebzigtausendstes
// neighbour already works; copy نسخة أسرية/family copy
// bare+bracketed+definite new (نسخة طلابية/student copy already work),
// leading untouched; grammar اختر الجواب الأبرع/الأقدر من بين
// الخيارات kin/Wähle die trockenste Antwort aus den Wahlmöglichkeiten
// kin -> multiple_choice, matching/true-false stay partials (null),
// ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round129Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المساهم/mitwirkende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المساهم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المساهم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المساهم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المساهم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مساهم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مساهم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مساهم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مساهم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} mitwirkende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} mitwirkende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} mitwirkende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Mitwirkende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte mitwirkende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige mitwirkende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} mitwirkende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … mitwirkende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المساهم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} mitwirkende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible mitwirkende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المساهم للتمارين يوم 31.02.2026 23:59`)),
    'impossible المساهم stack date rolled over');
});

check('game: مائة وسبعة وستين/مائة وثمانية وستين إجابة/Mitwirkend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة وستين إجابة صحيحة')?.score, 166);
  assert.equal(score('مائة وسبعة وستين إجابة صحيحة')?.score, 167,
    "'مائة وسبعة وستين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وستون إجابة صحيحة')?.score, 167);
  assert.equal(score('مائة وثمانية وستين إجابة صحيحة')?.score, 168);
  assert.equal(score('مائة وثمانية وستون إجابة صحيحة')?.score, 168);
  assert.equal(score('einhundertsechsundsechzig richtige Antworten')?.score, 166);
  assert.equal(score('einhundertsiebenundsechzig richtige Antworten')?.score, 167);
  assert.equal(score('einhundertachtundsechzig richtige Antworten')?.score, 168);
  assert.equal(score('hundertundsiebenundsechzig richtige Antworten')?.score, 167);
  assert.equal(score('hundertundachtundsechzig richtige Antworten')?.score, 168);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وثمانية وثمانين دقيقة'), 11280);
  assert.equal(dur('مائة وتسعة وثمانين دقيقة'), 11340);
  assert.equal(dur('مائة وتسعة وثمانون دقيقة'), 11340);
  assert.equal(dur('مائة وتسعين دقيقة'), 11400);
  assert.equal(dur('مائة وتسعون دقيقة'), 11400);
  assert.equal(dur('مائة وواحد وتسعين دقيقة'), 11460);
  assert.equal(dur('مائة وواحد وتسعون دقيقة'), 11460);
  assert.equal(dur('einhundertachtundachtzig Minuten'), 11280);
  assert.equal(dur('einhundertneunundachtzig Minuten'), 11340);
  assert.equal(dur('einhundertneunzig Minuten'), 11400);
  assert.equal(dur('einhunderteinundneunzig Minuten'), 11460);
  for (const p of ['Mitwirkend gemacht du hast gewonnen', 'Mitwirkend gemacht! Du hast gewonnen', 'Mitwirkend gemacht, du hast bestanden', 'Mitwirkend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Mitwirkend gemacht, du hast noch nicht gewonnen', 'Mitwirkend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Mitwirkend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Mitwirkend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وسبعين/أربعة وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثلاثة وسبعين مليارا ونصف', 73500000000],
    ['أربعة وسبعين مليارا ونصف', 74500000000],
    ['أربعة وسبعون مليارا ونصف', 74500000000],
    ['vierundsiebzigeinhalb Milliarden', 74500000000],
    ['أربعة وسبعين تريليونا', 74000000000000],
    ['أربعة وسبعون تريليونا', 74000000000000],
    ['vierundsiebzig Billionen', 74000000000000],
    ['٧٣٫٥ مليار', 73500000000],
    ['٧٤٫٥ مليار', 74500000000],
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

check('verbs: die lange schwierige Lektion behalten/die neuen schwierigen Wörter merken/die alten schwierigen Fragen testen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen vergessen')?.infinitive, 'vergessen');
  for (const [v, want] of [
    ['die lange schwierige Lektion behalten', 'behalten'],
    ['eine lange schwierige Lektion behalten', 'behalten'],
    ['die neuen schwierigen Wörter merken', 'merken'],
    ['das neue schwierige Wort merken', 'merken'],
    ['ein neues schwieriges Wort merken', 'merken'],
    ['die alten schwierigen Fragen testen', 'testen'],
    ['die alte schwierige Frage testen', 'testen'],
    ['eine alte schwierige Frage testen', 'testen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion behalten')?.ich, 'behalte');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter merken')?.ich, 'merke');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen testen')?.ich, 'teste');
  assert.ok(searchVerbs('die lange schwierige Lektion behalten').some((v) => v.infinitive === 'behalten'),
    "search 'die lange schwierige Lektion behalten' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen testen').some((v) => v.infinitive === 'testen'),
    "search 'die alten schwierigen Fragen testen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والخمسة والعشرون (1025)/الألف والستة والعشرون (1026) definite-swap/vierundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف وأربعة وعشرون'), '1024');
  assert.equal(num('الألف وخمسة وعشرون'), '1025');
  assert.equal(num('الألف والخامسة والعشرون'), '1025');
  assert.equal(num('الألف وستة وعشرون'), '1026');
  assert.equal(num('الألف والسادسة والعشرون'), '1026');
  assert.equal(num('dreiundsiebzigtausendstes'), '73000.');
  assert.equal(num('الألف والخمسة والعشرون'), '1025', "'الألف والخمسة والعشرون' got no badge");
  assert.equal(num('الألف والخمس والعشرون'), '1025', "'الألف والخمس والعشرون' got no badge");
  assert.equal(num('الألف والستة والعشرون'), '1026', "'الألف والستة والعشرون' got no badge");
  assert.equal(num('الألف والست والعشرون'), '1026', "'الألف والست والعشرون' got no badge");
  assert.equal(num('vierundsiebzigtausendster'), '74000.');
  assert.equal(num('vierundsiebzigtausendsten'), '74000.');
  assert.equal(num('vierundsiebzigtausendstem'), '74000.');
  assert.equal(num('vierundsiebzigtausendstes'), '74000.');
  assert.equal(num('أربعة وسبعين مليارا ونصف'), '74500000000');
  assert.equal(num('أربعة وسبعون مليارا ونصف'), '74500000000');
  assert.equal(num('vierundsiebzigeinhalb Milliarden'), '74500000000');
  assert.equal(num('أربعة وسبعين تريليونا'), '74000000000000');
  assert.equal(num('vierundsiebzig Billionen'), '74000000000000');
  assert.equal(num('٧٤٫٥ مليار'), '74500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة طلابية neighbor, نسخة أسرية/family copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة طلابية'), 'Set');
  assert.equal(stripCopySuffix('Set student copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أسرية'), 'Set');
  assert.equal(stripCopySuffix('Set family copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة أسرية)'), 'Set');
  assert.equal(stripCopySuffix('Set [أسرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {أسرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «أسرية»'), 'Set');
  assert.equal(stripCopySuffix('Set (family copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الأسرية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة أسرية'), 'Set');
  assert.equal(stripCopySuffix('Set - family copy'), 'Set');
  assert.equal(stripCopySuffix('Family Copy lernen'), 'Family Copy lernen');
  assert.equal(stripCopySuffix('نسخة أسرية Set'), 'نسخة أسرية Set');
});

check('dictation deck: behalten/merken/testen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'behalten', arabic: 'يحتفظ بـ' },
    { id: '2', german: 'die schwierige Lektion behalten', arabic: 'يحتفظ بالدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion behalten', arabic: 'يحتفظ بالدرس الطويل الصعب' },
    { id: '4', german: 'merken', arabic: 'يلاحظ' },
    { id: '5', german: 'die neuen schwierigen Wörter merken', arabic: 'يلاحظ الكلمات الجديدة الصعبة' },
    { id: '6', german: 'testen', arabic: 'يختبر' },
    { id: '7', german: 'die alten schwierigen Fragen testen', arabic: 'يختبر الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['behalten', 'merken', 'testen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأبرع/الأقدر من بين الخيارات/Wähle die trockenste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأمهر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرع من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبرع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبرع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقدر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقدر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kühlste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die trockenste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die trockenste Antwort aus den Wahlmoeglichkeiten'), null,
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
