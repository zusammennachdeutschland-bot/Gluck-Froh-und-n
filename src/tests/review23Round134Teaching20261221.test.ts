// Review23 ROUND134 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R133 (dedup vs R132+R133): deadline adjective stack +
// المنتمي/zugehörende permutations (+Übung/Hausaufgaben, impossible NaN;
// المتعلق/المرتبط/dazugehörende/verbundene probed, also fail — next kin);
// results مائة وسبعة وسبعين/مائة وثمانية وسبعين إجابة صحيحة (177-178) +
// German/durations 204-206/Zugehörend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters تسعة وسبعين
// مليارا ونصف 79.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die neuen schwierigen Bilder anmalen/die neuen schwierigen Bilder
// ausmalen/die neuen schwierigen Formen zeichnen
// verbEngine/worksheet/dictation twins (bare anmalen/ausmalen/
// zeichnen already work; einkreisen/nachschreiben/diktieren probed, no
// bare entry — swapped to anmalen/ausmalen/zeichnen; anmalen/ausmalen
// separable: male an/male aus), ß not folded; numerals الألف والخمسة
// والثلاثون (1035)/الألف والستة والثلاثون (1036) definite-swap
// (1035/1036 indefinite + الخامس/السادس neighbours already work)/
// neunundsiebzigtausendstes neighbour already works; copy نسخة
// حكومية/governmental copy bare+bracketed+definite new (نسخة
// عامة/public copy + نسخة رسمية/official version already work;
// رسمية/official copy probed partial — swapped to حكومية/governmental),
// leading untouched; grammar اختر الجواب الأعمق من بين الخيارات kin/
// Wähle die tiefste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice (الأفتح/schärfste probed, also fail — next kin;
// الأغمض/dunkelste neighbours already work), matching/true-false stay
// partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round134Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende';

check('deadline: موعد التسليم النهائي adjective stack + المنتمي/zugehörende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المنتسب للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Angehörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المنتمي للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنتمي للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنتمي للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المنتمي للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} منتمي لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منتمي لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منتمي لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي منتمي لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} zugehörende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} zugehörende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} zugehörende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Zugehörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte zugehörende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige zugehörende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} zugehörende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … zugehörende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المنتمي للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} zugehörende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible zugehörende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المنتمي للتمارين يوم 31.02.2026 23:59`)),
    'impossible المنتمي stack date rolled over');
});

check('game: مائة وسبعة وسبعين/مائة وثمانية وسبعين إجابة/Zugehörend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وخمسة وسبعين إجابة صحيحة')?.score, 175);
  assert.equal(score('مائة وستة وسبعين إجابة صحيحة')?.score, 176);
  assert.equal(score('مائة وسبعة وسبعين إجابة صحيحة')?.score, 177,
    "'مائة وسبعة وسبعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وسبعون إجابة صحيحة')?.score, 177);
  assert.equal(score('مائة وثمانية وسبعين إجابة صحيحة')?.score, 178);
  assert.equal(score('مائة وثمانية وسبعون إجابة صحيحة')?.score, 178);
  assert.equal(score('einhundertfünfundsiebzig richtige Antworten')?.score, 175);
  assert.equal(score('einhundertsiebenundsiebzig richtige Antworten')?.score, 177);
  assert.equal(score('einhundertachtundsiebzig richtige Antworten')?.score, 178);
  assert.equal(score('hundertundsiebenundsiebzig richtige Antworten')?.score, 177);
  assert.equal(score('hundertundachtundsiebzig richtige Antworten')?.score, 178);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثلاث دقيقة'), 12180);
  assert.equal(dur('مائتين وثلاثة دقيقة'), 12180);
  assert.equal(dur('مائتان وأربع دقيقة'), 12240);
  assert.equal(dur('مائتان وأربعة دقيقة'), 12240);
  assert.equal(dur('مائتين وأربع دقيقة'), 12240);
  assert.equal(dur('مائتين وأربعة دقيقة'), 12240);
  assert.equal(dur('مائتان وخمس دقيقة'), 12300);
  assert.equal(dur('مائتان وخمسة دقيقة'), 12300);
  assert.equal(dur('مائتين وخمس دقيقة'), 12300);
  assert.equal(dur('مائتين وخمسة دقيقة'), 12300);
  assert.equal(dur('مائتان وست دقيقة'), 12360);
  assert.equal(dur('مائتان وستة دقيقة'), 12360);
  assert.equal(dur('مائتين وست دقيقة'), 12360);
  assert.equal(dur('مائتين وستة دقيقة'), 12360);
  assert.equal(dur('zweihundertdrei Minuten'), 12180);
  assert.equal(dur('zweihundertvier Minuten'), 12240);
  assert.equal(dur('zweihundertundvier Minuten'), 12240);
  assert.equal(dur('zweihundertfünf Minuten'), 12300);
  assert.equal(dur('zweihundertundfünf Minuten'), 12300);
  assert.equal(dur('zweihundertsechs Minuten'), 12360);
  assert.equal(dur('zweihundertundsechs Minuten'), 12360);
  for (const p of ['Zugehörend gemacht du hast gewonnen', 'Zugehörend gemacht! Du hast gewonnen', 'Zugehörend gemacht, du hast bestanden', 'Zugehörend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Zugehörend gemacht, du hast noch nicht gewonnen', 'Zugehörend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Zugehörend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Zugehörend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وسبعين/تسعة وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثمانية وسبعين مليارا ونصف', 78500000000],
    ['تسعة وسبعين مليارا ونصف', 79500000000],
    ['تسعة وسبعون مليارا ونصف', 79500000000],
    ['neunundsiebzigeinhalb Milliarden', 79500000000],
    ['تسعة وسبعين تريليونا', 79000000000000],
    ['تسعة وسبعون تريليونا', 79000000000000],
    ['neunundsiebzig Billionen', 79000000000000],
    ['٧٨٫٥ مليار', 78500000000],
    ['٧٩٫٥ مليار', 79500000000],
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

check('verbs: die neuen schwierigen Bilder anmalen/die neuen schwierigen Bilder ausmalen/die neuen schwierigen Formen zeichnen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('anmalen')?.infinitive, 'anmalen');
  assert.equal(getVerbByInfinitive('ausmalen')?.infinitive, 'ausmalen');
  assert.equal(getVerbByInfinitive('zeichnen')?.infinitive, 'zeichnen');
  for (const [v, want] of [
    ['die neuen schwierigen Bilder anmalen', 'anmalen'],
    ['das neue schwierige Bild anmalen', 'anmalen'],
    ['ein neues schwieriges Bild anmalen', 'anmalen'],
    ['die neuen schwierigen Bilder ausmalen', 'ausmalen'],
    ['das neue schwierige Bild ausmalen', 'ausmalen'],
    ['ein neues schwieriges Bild ausmalen', 'ausmalen'],
    ['die neuen schwierigen Formen zeichnen', 'zeichnen'],
    ['die neue schwierige Form zeichnen', 'zeichnen'],
    ['eine neue schwierige Form zeichnen', 'zeichnen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // anmalen/ausmalen are separable (R133 lesson: fülle aus/kreuze an)
  // — ich form splits, so 'male an'/'male aus', not anmale/ausmale.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bilder anmalen')?.ich, 'male an');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bilder ausmalen')?.ich, 'male aus');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Formen zeichnen')?.ich, 'zeichne');
  assert.ok(searchVerbs('die neuen schwierigen Bilder anmalen').some((v) => v.infinitive === 'anmalen'),
    "search 'die neuen schwierigen Bilder anmalen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Formen zeichnen').some((v) => v.infinitive === 'zeichnen'),
    "search 'die neuen schwierigen Formen zeichnen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والخمسة والثلاثون (1035)/الألف والستة والثلاثون (1036) definite-swap/neunundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثلاثة والثلاثون'), '1033');
  assert.equal(num('الألف والأربعة والثلاثون'), '1034');
  assert.equal(num('الألف وخمسة وثلاثون'), '1035');
  assert.equal(num('الألف وخمس وثلاثون'), '1035');
  assert.equal(num('الألف والخامس والثلاثون'), '1035');
  assert.equal(num('الألف وستة وثلاثون'), '1036');
  assert.equal(num('الألف وست وثلاثون'), '1036');
  assert.equal(num('الألف والسادس والثلاثون'), '1036');
  assert.equal(num('achtundsiebzigtausendstes'), '78000.');
  assert.equal(num('الألف والخمسة والثلاثون'), '1035', "'الألف والخمسة والثلاثون' got no badge");
  assert.equal(num('الألف والخمسة والثلاثين'), '1035');
  assert.equal(num('الألف والخمس والثلاثون'), '1035');
  assert.equal(num('الألف والخمس والثلاثين'), '1035');
  assert.equal(num('الألف والستة والثلاثون'), '1036', "'الألف والستة والثلاثون' got no badge");
  assert.equal(num('الألف والستة والثلاثين'), '1036');
  assert.equal(num('الألف والست والثلاثون'), '1036');
  assert.equal(num('الألف والست والثلاثين'), '1036');
  assert.equal(num('neunundsiebzigtausendster'), '79000.');
  assert.equal(num('neunundsiebzigtausendsten'), '79000.');
  assert.equal(num('neunundsiebzigtausendstem'), '79000.');
  assert.equal(num('neunundsiebzigtausendstes'), '79000.');
  assert.equal(num('تسعة وسبعين مليارا ونصف'), '79500000000');
  assert.equal(num('تسعة وسبعون مليارا ونصف'), '79500000000');
  assert.equal(num('neunundsiebzigeinhalb Milliarden'), '79500000000');
  assert.equal(num('تسعة وسبعين تريليونا'), '79000000000000');
  assert.equal(num('neunundsiebzig Billionen'), '79000000000000');
  assert.equal(num('٧٩٫٥ مليار'), '79500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة عامة/public copy neighbours, نسخة حكومية/governmental copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة خاصة'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة عامة'), 'Set');
  assert.equal(stripCopySuffix('Set private copy'), 'Set');
  assert.equal(stripCopySuffix('Set public copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة حكومية'), 'Set');
  assert.equal(stripCopySuffix('Set governmental copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة حكومية)'), 'Set');
  assert.equal(stripCopySuffix('Set [حكومية]'), 'Set');
  assert.equal(stripCopySuffix('Set {حكومية}'), 'Set');
  assert.equal(stripCopySuffix('Set «حكومية»'), 'Set');
  assert.equal(stripCopySuffix('Set (governmental copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الحكومية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة حكومية'), 'Set');
  assert.equal(stripCopySuffix('Set - governmental copy'), 'Set');
  assert.equal(stripCopySuffix('Governmental Copy lernen'), 'Governmental Copy lernen');
  assert.equal(stripCopySuffix('نسخة حكومية Set'), 'نسخة حكومية Set');
});

check('dictation deck: anmalen/ausmalen/zeichnen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'anmalen', arabic: 'يلون' },
    { id: '2', german: 'die schwierigen Bilder anmalen', arabic: 'يلون الصور الصعبة' },
    { id: '3', german: 'die neuen schwierigen Bilder anmalen', arabic: 'يلون الصور الجديدة الصعبة' },
    { id: '4', german: 'ausmalen', arabic: 'يلون بالكامل' },
    { id: '5', german: 'die neuen schwierigen Bilder ausmalen', arabic: 'يلون الصور الجديدة الصعبة بالكامل' },
    { id: '6', german: 'zeichnen', arabic: 'يرسم' },
    { id: '7', german: 'die neuen schwierigen Formen zeichnen', arabic: 'يرسم الأشكال الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['anmalen', 'ausmalen', 'zeichnen'],
    'same word dealt again Bilder/Formen form');
});

check('grammar types: اختر الجواب الأعمق من بين الخيارات/Wähle die tiefste Antwort aus den Wahlmöglichkeiten (الأوضح/الأبسط/الأعقد/الأغمض/dunkelste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعقد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمض من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعمق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعمق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعمق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعمق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعمق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dunkelste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die tiefste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die tiefste Antwort aus den Wahlmoeglichkeiten'), null,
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
