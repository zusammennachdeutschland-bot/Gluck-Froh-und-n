// Review23 ROUND133 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R132 (dedup vs R131+R132): deadline adjective stack +
// المنتسب/angehörende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وخمسة وسبعين/مائة وستة وسبعين إجابة صحيحة (175-176) +
// German/durations 201-203/Angehörend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters ثمانية وسبعين
// مليارا ونصف 78.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die neuen schwierigen Aufgaben bearbeiten/die neuen schwierigen
// Formulare ausfüllen/die neuen schwierigen Antworten ankreuzen
// verbEngine/worksheet/dictation twins (bare bearbeiten/ausfüllen/
// ankreuzen already work; praktizieren/einüben/memorieren probed, no
// bare entry — swapped to bearbeiten/ausfüllen/ankreuzen), ß not
// folded; numerals الألف والثلاثة والثلاثون (1033)/الألف والأربعة
// والثلاثون (1034) definite-swap (1033/1034 indefinite + الثالث/الرابع
// neighbours already work)/achtundsiebzigtausendstes neighbour already
// works; copy نسخة عامة/public copy bare+bracketed+definite new (نسخة
// خاصة/private copy already work), leading untouched; grammar اختر
// الجواب الأغمض من بين الخيارات kin/Wähle die dunkelste Antwort aus
// den Wahlmöglichkeiten kin -> multiple_choice (الأوضح probed, already
// works since R81/R93 — neighbour only; الأبسط/الأعقد/hellste
// neighbours already work), matching/true-false stay partials (null),
// ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round133Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende';

check('deadline: موعد التسليم النهائي adjective stack + المنتسب/angehörende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المنتسب للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنتسب للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنتسب للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المنتسب للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} منتسب لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منتسب لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منتسب لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي منتسب لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} angehörende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} angehörende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} angehörende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Angehörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte angehörende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige angehörende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} angehörende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … angehörende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المنتسب للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} angehörende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible angehörende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المنتسب للتمارين يوم 31.02.2026 23:59`)),
    'impossible المنتسب stack date rolled over');
});

check('game: مائة وخمسة وسبعين/مائة وستة وسبعين إجابة/Angehörend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وثلاثة وسبعين إجابة صحيحة')?.score, 173);
  assert.equal(score('مائة وأربعة وسبعين إجابة صحيحة')?.score, 174);
  assert.equal(score('مائة وخمسة وسبعين إجابة صحيحة')?.score, 175,
    "'مائة وخمسة وسبعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وسبعون إجابة صحيحة')?.score, 175);
  assert.equal(score('مائة وستة وسبعين إجابة صحيحة')?.score, 176);
  assert.equal(score('مائة وستة وسبعون إجابة صحيحة')?.score, 176);
  assert.equal(score('einhundertdreiundsiebzig richtige Antworten')?.score, 173);
  assert.equal(score('einhundertfünfundsiebzig richtige Antworten')?.score, 175);
  assert.equal(score('einhundertsechsundsiebzig richtige Antworten')?.score, 176);
  assert.equal(score('hundertundfünfundsiebzig richtige Antworten')?.score, 175);
  assert.equal(score('hundertundsechsundsiebzig richtige Antworten')?.score, 176);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وثمانية وتسعين دقيقة'), 11880);
  assert.equal(dur('مائة وتسعة وتسعين دقيقة'), 11940);
  assert.equal(dur('مائتان دقيقة'), 12000);
  assert.equal(dur('مائتين دقيقة'), 12000);
  assert.equal(dur('مائتان وواحدة دقيقة'), 12060);
  assert.equal(dur('مائتان وواحد دقيقة'), 12060);
  assert.equal(dur('مائتين وواحدة دقيقة'), 12060);
  assert.equal(dur('مائتين وواحد دقيقة'), 12060);
  assert.equal(dur('مائتان واثنتان دقيقة'), 12120);
  assert.equal(dur('مائتان واثنان دقيقة'), 12120);
  assert.equal(dur('مائتين واثنتين دقيقة'), 12120);
  assert.equal(dur('مائتين واثنين دقيقة'), 12120);
  assert.equal(dur('مائتان وثلاث دقيقة'), 12180);
  assert.equal(dur('مائتان وثلاثة دقيقة'), 12180);
  assert.equal(dur('مائتين وثلاث دقيقة'), 12180);
  assert.equal(dur('مائتين وثلاثة دقيقة'), 12180);
  assert.equal(dur('einhundertachtundneunzig Minuten'), 11880);
  assert.equal(dur('zweihundert Minuten'), 12000);
  assert.equal(dur('zweihunderteins Minuten'), 12060);
  assert.equal(dur('zweihundertein Minuten'), 12060);
  assert.equal(dur('zweihundertundeins Minuten'), 12060);
  assert.equal(dur('zweihundertzwei Minuten'), 12120);
  assert.equal(dur('zweihundertundzwei Minuten'), 12120);
  assert.equal(dur('zweihundertdrei Minuten'), 12180);
  assert.equal(dur('zweihundertunddrei Minuten'), 12180);
  for (const p of ['Angehörend gemacht du hast gewonnen', 'Angehörend gemacht! Du hast gewonnen', 'Angehörend gemacht, du hast bestanden', 'Angehörend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Angehörend gemacht, du hast noch nicht gewonnen', 'Angehörend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Angehörend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Angehörend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثمانية وسبعين/ثمانية وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وسبعين مليارا ونصف', 77500000000],
    ['ثمانية وسبعين مليارا ونصف', 78500000000],
    ['ثمانية وسبعون مليارا ونصف', 78500000000],
    ['achtundsiebzigeinhalb Milliarden', 78500000000],
    ['ثمانية وسبعين تريليونا', 78000000000000],
    ['ثمانية وسبعون تريليونا', 78000000000000],
    ['achtundsiebzig Billionen', 78000000000000],
    ['٧٧٫٥ مليار', 77500000000],
    ['٧٨٫٥ مليار', 78500000000],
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

check('verbs: die neuen schwierigen Aufgaben bearbeiten/die neuen schwierigen Formulare ausfüllen/die neuen schwierigen Antworten ankreuzen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('bearbeiten')?.infinitive, 'bearbeiten');
  assert.equal(getVerbByInfinitive('ausfüllen')?.infinitive, 'ausfüllen');
  assert.equal(getVerbByInfinitive('ankreuzen')?.infinitive, 'ankreuzen');
  for (const [v, want] of [
    ['die neuen schwierigen Aufgaben bearbeiten', 'bearbeiten'],
    ['eine neue schwierige Aufgabe bearbeiten', 'bearbeiten'],
    ['die neuen schwierigen Formulare ausfüllen', 'ausfüllen'],
    ['das neue schwierige Formular ausfüllen', 'ausfüllen'],
    ['ein neues schwieriges Formular ausfüllen', 'ausfüllen'],
    ['die neuen schwierigen Antworten ankreuzen', 'ankreuzen'],
    ['die neue schwierige Antwort ankreuzen', 'ankreuzen'],
    ['eine neue schwierige Antwort ankreuzen', 'ankreuzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die neuen schwierigen Aufgaben bearbeiten')?.ich, 'bearbeite');
  // ausfüllen/ankreuzen are separable (R130 pattern: gebe wieder/wende
  // an) — ich form splits, so 'fülle aus'/'kreuze an', not ausfülle/ankreuze.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Formulare ausfüllen')?.ich, 'fülle aus');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Antworten ankreuzen')?.ich, 'kreuze an');
  assert.ok(searchVerbs('die neuen schwierigen Aufgaben bearbeiten').some((v) => v.infinitive === 'bearbeiten'),
    "search 'die neuen schwierigen Aufgaben bearbeiten' empty");
  assert.ok(searchVerbs('die neuen schwierigen Antworten ankreuzen').some((v) => v.infinitive === 'ankreuzen'),
    "search 'die neuen schwierigen Antworten ankreuzen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والثلاثة والثلاثون (1033)/الألف والأربعة والثلاثون (1034) definite-swap/achtundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف وواحدة وثلاثون'), '1031');
  assert.equal(num('الألف والاثنان والثلاثون'), '1032');
  assert.equal(num('الألف وثلاثة وثلاثون'), '1033');
  assert.equal(num('الألف وثلاث وثلاثون'), '1033');
  assert.equal(num('الألف والثالث والثلاثون'), '1033');
  assert.equal(num('الألف وأربعة وثلاثون'), '1034');
  assert.equal(num('الألف وأربع وثلاثون'), '1034');
  assert.equal(num('الألف والرابع والثلاثون'), '1034');
  assert.equal(num('achtundsiebzigtausendstes'), '78000.');
  assert.equal(num('الألف والثلاثة والثلاثون'), '1033', "'الألف والثلاثة والثلاثون' got no badge");
  assert.equal(num('الألف والثلاثة والثلاثين'), '1033');
  assert.equal(num('الألف والثلاث والثلاثون'), '1033');
  assert.equal(num('الألف والثلاث والثلاثين'), '1033');
  assert.equal(num('الألف والأربعة والثلاثون'), '1034', "'الألف والأربعة والثلاثون' got no badge");
  assert.equal(num('الألف والأربعة والثلاثين'), '1034');
  assert.equal(num('الألف والأربع والثلاثون'), '1034');
  assert.equal(num('الألف والأربع والثلاثين'), '1034');
  assert.equal(num('achtundsiebzigtausendster'), '78000.');
  assert.equal(num('achtundsiebzigtausendsten'), '78000.');
  assert.equal(num('achtundsiebzigtausendstem'), '78000.');
  assert.equal(num('achtundsiebzigtausendstes'), '78000.');
  assert.equal(num('ثمانية وسبعين مليارا ونصف'), '78500000000');
  assert.equal(num('ثمانية وسبعون مليارا ونصف'), '78500000000');
  assert.equal(num('achtundsiebzigeinhalb Milliarden'), '78500000000');
  assert.equal(num('ثمانية وسبعين تريليونا'), '78000000000000');
  assert.equal(num('achtundsiebzig Billionen'), '78000000000000');
  assert.equal(num('٧٨٫٥ مليار'), '78500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة خاصة/private copy neighbours, نسخة عامة/public copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة شخصية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة خاصة'), 'Set');
  assert.equal(stripCopySuffix('Set personal copy'), 'Set');
  assert.equal(stripCopySuffix('Set private copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة عامة'), 'Set');
  assert.equal(stripCopySuffix('Set public copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة عامة)'), 'Set');
  assert.equal(stripCopySuffix('Set [عامة]'), 'Set');
  assert.equal(stripCopySuffix('Set {عامة}'), 'Set');
  assert.equal(stripCopySuffix('Set «عامة»'), 'Set');
  assert.equal(stripCopySuffix('Set (public copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة العامة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة عامة'), 'Set');
  assert.equal(stripCopySuffix('Set - public copy'), 'Set');
  assert.equal(stripCopySuffix('Public Copy lernen'), 'Public Copy lernen');
  assert.equal(stripCopySuffix('نسخة عامة Set'), 'نسخة عامة Set');
});

check('dictation deck: bearbeiten/ausfüllen/ankreuzen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'bearbeiten', arabic: 'يعالج' },
    { id: '2', german: 'die schwierigen Aufgaben bearbeiten', arabic: 'يعالج المهام الصعبة' },
    { id: '3', german: 'die neuen schwierigen Aufgaben bearbeiten', arabic: 'يعالج المهام الجديدة الصعبة' },
    { id: '4', german: 'ausfüllen', arabic: 'يملأ' },
    { id: '5', german: 'die neuen schwierigen Formulare ausfüllen', arabic: 'يملأ الاستمارات الجديدة الصعبة' },
    { id: '6', german: 'ankreuzen', arabic: 'يضع علامة' },
    { id: '7', german: 'die neuen schwierigen Antworten ankreuzen', arabic: 'يضع علامة على الإجابات الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['bearbeiten', 'ausfüllen', 'ankreuzen'],
    'same word dealt again Aufgaben/Formulare/Antworten form');
});

check('grammar types: اختر الجواب الأغمض من بين الخيارات/Wähle die dunkelste Antwort aus den Wahlmöglichkeiten (الأوضح/الأبسط/الأعقد/hellste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعقد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمض من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمض من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأغمض من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأغمض من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأغمض من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die hellste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dunkelste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die dunkelste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ä/ö folded to ae/oe: superseded by R164 folded alias');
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
