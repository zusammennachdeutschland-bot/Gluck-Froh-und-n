// Review23 ROUND151 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R150: deadline الموقع/festunterzeichnete permutations
// (الممهور/festversiegelte neighbours already work, impossible NaN);
// results 211-212 + durations 255-257 + Festunterzeichnet gemacht du
// hast gewonnen (negations stay failed, victory >=60%); counters
// 96.5B/96T across every duplicated parser (caps kept); verbs
// radfahren/skifahren bare neighbours already work and are separable
// (ich fahre rad/ski), eislaufen bare probed missing from the library
// and conjugated inseparable 'eislaufe' — fresh, separable laufe eis;
// two-adjective phrases verbEngine/worksheet/dictation twins fresh;
// numeral الألف والستة والخمسين (1056) definite kin (والسادس
// والخمسون/sechsundneunzigtausendstes neighbours already work); copy
// نسخة فضائية/space copy (نسخة جوية/aerial already work), leading
// untouched; grammar الأعلى/höchste + الأدنى/niedrigste kin all probed
// fresh (الأرفع/dünnste neighbours), matching/true-false stay
// partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round151Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte';

check('deadline: موعد التسليم النهائي adjective stack + الموقع/festunterzeichnete permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الممهور للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festversiegelte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الموقع للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الموقع للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الموقع للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الموقع للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} موقع لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} موقع لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} موقع لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي موقع لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festunterzeichnete Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festunterzeichnete Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festunterzeichnete Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festunterzeichnete allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festunterzeichnete Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festunterzeichnete Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festunterzeichnete Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festunterzeichnete Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الموقع للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festunterzeichnete Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festunterzeichnete date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الموقع للتمارين يوم 31.02.2026 23:59`)),
    'impossible الموقع stack date rolled over');
});

check('game: مائتان وأحد عشر/مائتان واثنا عشر إجابة/Festunterzeichnet gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وعشرة إجابة صحيحة')?.score, 210);
  assert.equal(score('مائتان وأحد عشر إجابة صحيحة')?.score, 211,
    "'مائتان وأحد عشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وإحدى عشرة إجابة صحيحة')?.score, 211);
  assert.equal(score('مائتين وأحد عشر إجابة صحيحة')?.score, 211);
  assert.equal(score('مائتين وإحدى عشرة إجابة صحيحة')?.score, 211);
  assert.equal(score('مائتان واثنا عشر إجابة صحيحة')?.score, 212);
  assert.equal(score('مائتان واثنتا عشرة إجابة صحيحة')?.score, 212);
  assert.equal(score('مائتين واثنا عشر إجابة صحيحة')?.score, 212);
  assert.equal(score('مائتين واثنتا عشرة إجابة صحيحة')?.score, 212);
  assert.equal(score('zweihundertzehn richtige Antworten')?.score, 210);
  assert.equal(score('zweihundertelf richtige Antworten')?.score, 211);
  assert.equal(score('zweihundertundelf richtige Antworten')?.score, 211);
  assert.equal(score('zweihundertzwölf richtige Antworten')?.score, 212);
  assert.equal(score('zweihundertundzwölf richtige Antworten')?.score, 212);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وأربعة وخمسون دقيقة'), 15240);
  for (const [forms, want] of [
    [['مائتان وخمسة وخمسون دقيقة', 'مائتان وخمس وخمسون دقيقة', 'مائتان وخمسة وخمسين دقيقة', 'مائتان وخمس وخمسين دقيقة', 'مائتين وخمسة وخمسون دقيقة', 'مائتين وخمس وخمسين دقيقة'], 15300],
    [['مائتان وستة وخمسون دقيقة', 'مائتان وست وخمسون دقيقة', 'مائتان وستة وخمسين دقيقة', 'مائتان وست وخمسين دقيقة', 'مائتين وستة وخمسون دقيقة', 'مائتين وست وخمسين دقيقة'], 15360],
    [['مائتان وسبعة وخمسون دقيقة', 'مائتان وسبع وخمسون دقيقة', 'مائتان وسبعة وخمسين دقيقة', 'مائتان وسبع وخمسين دقيقة', 'مائتين وسبعة وخمسون دقيقة', 'مائتين وسبع وخمسين دقيقة'], 15420],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertvierundfünfzig Minuten'), 15240);
  assert.equal(dur('zweihundertfünfundfünfzig Minuten'), 15300);
  assert.equal(dur('zweihundertundfünfundfünfzig Minuten'), 15300);
  assert.equal(dur('zweihundertsechsundfünfzig Minuten'), 15360);
  assert.equal(dur('zweihundertundsechsundfünfzig Minuten'), 15360);
  assert.equal(dur('zweihundertsiebenundfünfzig Minuten'), 15420);
  assert.equal(dur('zweihundertundsiebenundfünfzig Minuten'), 15420);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festversiegelt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festunterzeichnet gemacht du hast gewonnen', 'Festunterzeichnet gemacht! Du hast gewonnen', 'Festunterzeichnet gemacht, du hast bestanden', 'Festunterzeichnet gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festunterzeichnet gemacht, du hast noch nicht gewonnen', 'Festunterzeichnet gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festunterzeichnet gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festunterzeichnet gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وتسعين/ستة وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وتسعين مليارا ونصف', 95500000000],
    ['ستة وتسعين مليارا ونصف', 96500000000],
    ['ستة وتسعون مليارا ونصف', 96500000000],
    ['ست وتسعين مليارا ونصف', 96500000000],
    ['ست وتسعون مليارا ونصف', 96500000000],
    ['سته وتسعين مليارا ونصف', 96500000000],
    ['sechsundneunzigeinhalb Milliarden', 96500000000],
    ['ستة وتسعين تريليونا', 96000000000000],
    ['ستة وتسعون تريليونا', 96000000000000],
    ['ست وتسعين تريليونا', 96000000000000],
    ['sechsundneunzig Billionen', 96000000000000],
    ['٩٥٫٥ مليار', 95500000000],
    ['٩٦٫٥ مليار', 96500000000],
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

check('verbs: radfahren/skifahren bare neighbours separable, eislaufen bare fresh separable, two-adjective phrases fresh', () => {
  for (const [v, want] of [
    ['radfahren', 'radfahren'],
    ['skifahren', 'skifahren'],
    ['eislaufen', 'eislaufen'],
    ['den neuen schwierigen Weg radfahren', 'radfahren'],
    ['einen neuen schwierigen Weg radfahren', 'radfahren'],
    ['die neuen schwierigen Wege radfahren', 'radfahren'],
    ['den neuen schwierigen Weg skifahren', 'skifahren'],
    ['einen neuen schwierigen Weg skifahren', 'skifahren'],
    ['die neuen schwierigen Wege skifahren', 'skifahren'],
    ['den neuen schwierigen Weg eislaufen', 'eislaufen'],
    ['einen neuen schwierigen Weg eislaufen', 'eislaufen'],
    ['die neuen schwierigen Wege eislaufen', 'eislaufen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // All three are separable — ich fahre rad / fahre ski / laufe eis.
  assert.equal(conjugateGermanVerb('radfahren')?.ich, 'fahre rad');
  assert.equal(conjugateGermanVerb('skifahren')?.ich, 'fahre ski');
  assert.equal(conjugateGermanVerb('eislaufen')?.ich, 'laufe eis');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg radfahren')?.ich, 'fahre rad');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege skifahren')?.ich, 'fahre ski');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg eislaufen')?.ich, 'laufe eis');
  assert.ok(searchVerbs('den neuen schwierigen Weg radfahren').some((v) => v.infinitive === 'radfahren'),
    "search 'den neuen schwierigen Weg radfahren' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege eislaufen').some((v) => v.infinitive === 'eislaufen'),
    "search 'die neuen schwierigen Wege eislaufen' empty");
});

check('worksheet numeral: الألف والستة والخمسين (1056) definite kin/والسادس والخمسون neighbour/sechsundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والخمسة والخمسين'), '1055');
  assert.equal(num('الألف والسادس والخمسون'), '1056');
  assert.equal(num('الألف وستة وخمسون'), '1056');
  assert.equal(num('الألف وست وخمسين'), '1056');
  assert.equal(num('fünfundneunzigtausendstes'), '95000.');
  assert.equal(num('الألف والستة والخمسين'), '1056', "'الألف والستة والخمسين' got no badge");
  assert.equal(num('الألف والستة والخمسون'), '1056');
  assert.equal(num('الألف والست والخمسين'), '1056');
  assert.equal(num('الألف والست والخمسون'), '1056');
  assert.equal(num('sechsundneunzigtausendster'), '96000.');
  assert.equal(num('sechsundneunzigtausendsten'), '96000.');
  assert.equal(num('sechsundneunzigtausendstem'), '96000.');
  assert.equal(num('sechsundneunzigtausendstes'), '96000.');
  assert.equal(num('ستة وتسعين مليارا ونصف'), '96500000000');
  assert.equal(num('ستة وتسعون مليارا ونصف'), '96500000000');
  assert.equal(num('ست وتسعين مليارا ونصف'), '96500000000');
  assert.equal(num('ست وتسعون مليارا ونصف'), '96500000000');
  assert.equal(num('سته وتسعين مليارا ونصف'), '96500000000');
  assert.equal(num('sechsundneunzigeinhalb Milliarden'), '96500000000');
  assert.equal(num('ستة وتسعين تريليونا'), '96000000000000');
  assert.equal(num('ستة وتسعون تريليونا'), '96000000000000');
  assert.equal(num('ست وتسعين تريليونا'), '96000000000000');
  assert.equal(num('sechsundneunzig Billionen'), '96000000000000');
  assert.equal(num('٩٦٫٥ مليار'), '96500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة جوية/aerial copy neighbours, نسخة فضائية/space copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة بحرية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set marine copy'), 'Set');
  assert.equal(stripCopySuffix('Set aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set space copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة فضائية)'), 'Set');
  assert.equal(stripCopySuffix('Set [فضائية]'), 'Set');
  assert.equal(stripCopySuffix('Set {فضائية}'), 'Set');
  assert.equal(stripCopySuffix('Set «فضائية»'), 'Set');
  assert.equal(stripCopySuffix('Set (space copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الفضائية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة فضائية'), 'Set');
  assert.equal(stripCopySuffix('Set - space copy'), 'Set');
  assert.equal(stripCopySuffix('Space Copy lernen'), 'Space Copy lernen');
  assert.equal(stripCopySuffix('نسخة فضائية Set'), 'نسخة فضائية Set');
});

check('dictation deck: radfahren/skifahren/eislaufen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'radfahren', arabic: 'يركب الدراجة' },
    { id: '2', german: 'den schwierigen Weg radfahren', arabic: 'يركب الدراجة في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg radfahren', arabic: 'يركب الدراجة في الطريق الجديد الصعب' },
    { id: '4', german: 'skifahren', arabic: 'يتزلج' },
    { id: '5', german: 'die neuen schwierigen Wege skifahren', arabic: 'يتزلج في الطرق الجديدة الصعبة' },
    { id: '6', german: 'eislaufen', arabic: 'يتزلج على الجليد' },
    { id: '7', german: 'den neuen schwierigen Weg eislaufen', arabic: 'يتزلج على الجليد في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['radfahren', 'skifahren', 'eislaufen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأعلى/höchste + الأدنى/niedrigste kin fresh (الأرفع/dünnste neighbours)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرفع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dünnste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعلى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعلى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعلى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعلى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدنى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدنى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدنى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأدنى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die höchste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die höchste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die hoechste Antwort aus den Optionen'), 'multiple_choice',
    'folded höchste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die hoechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die niedrigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die niedrigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die niedrigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die niedrigste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
