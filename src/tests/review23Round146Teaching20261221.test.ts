// Review23 ROUND146 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R145: deadline المرسوم/festgenagelte permutations
// (المعين/festverankerte neighbours already work, impossible NaN);
// results 201-202 + durations 240-242 + Festgenagelt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 91.5B/91T
// across every duplicated parser (caps kept); verbs reisen/segeln/
// rudern two-adjective phrases verbEngine/worksheet/dictation twins
// (bare probed first, none separable: ich reise/segle/rudere);
// numeral الألف والواحد والخمسين (1051) definite-oblique/feminine kin
// (والواحد والخمسون/einundneunzigtausendstes neighbours already work);
// copy نسخة شمسية/solar copy (نسخة كوكبية/planetary already work),
// leading untouched; grammar الأهدأ الخيارات + ruhigste
// Wahlmöglichkeiten/Optionen probed failing (not already-working
// swap), lauteste/الأصخب kin too (الأبطأ/langsamste neighbours work),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round146Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte';

check('deadline: موعد التسليم النهائي adjective stack + المرسوم/festgenagelte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المعين للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festverankerte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المرسوم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المرسوم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المرسوم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المرسوم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مرسوم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مرسوم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مرسوم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مرسوم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgenagelte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgenagelte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgenagelte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgenagelte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgenagelte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgenagelte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgenagelte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgenagelte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المرسوم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgenagelte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgenagelte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المرسوم للتمارين يوم 31.02.2026 23:59`)),
    'impossible المرسوم stack date rolled over');
});

check('game: مائتان وواحد/مائتان واثنان إجابة/Festgenagelt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتسعة وتسعين إجابة صحيحة')?.score, 199);
  assert.equal(score('مائتان إجابة صحيحة')?.score, 200);
  assert.equal(score('مائتين إجابة صحيحة')?.score, 200);
  assert.equal(score('مائتان وواحد إجابة صحيحة')?.score, 201,
    "'مائتان وواحد إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وواحدة إجابة صحيحة')?.score, 201);
  assert.equal(score('مائتين وواحد إجابة صحيحة')?.score, 201);
  assert.equal(score('مائتين وواحدة إجابة صحيحة')?.score, 201);
  assert.equal(score('مائتان واثنان إجابة صحيحة')?.score, 202);
  assert.equal(score('مائتان واثنتان إجابة صحيحة')?.score, 202);
  assert.equal(score('مائتين واثنين إجابة صحيحة')?.score, 202);
  assert.equal(score('مائتين واثنتين إجابة صحيحة')?.score, 202);
  assert.equal(score('einhundertneunundneunzig richtige Antworten')?.score, 199);
  assert.equal(score('zweihundert richtige Antworten')?.score, 200);
  assert.equal(score('zweihunderteins richtige Antworten')?.score, 201);
  assert.equal(score('zweihundertein richtige Antworten')?.score, 201);
  assert.equal(score('zweihundertundeins richtige Antworten')?.score, 201);
  assert.equal(score('zweihundertundein richtige Antworten')?.score, 201);
  assert.equal(score('zweihundertzwei richtige Antworten')?.score, 202);
  assert.equal(score('zweihundertundzwei richtige Antworten')?.score, 202);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وتسع وثلاثون دقيقة'), 14340);
  for (const [forms, want] of [
    [['مائتان وأربعون دقيقة', 'مائتان وأربعين دقيقة', 'مائتين وأربعون دقيقة', 'مائتين وأربعين دقيقة'], 14400],
    [['مائتان وواحد وأربعون دقيقة', 'مائتان وواحدة وأربعون دقيقة', 'مائتان وواحد وأربعين دقيقة', 'مائتان وواحدة وأربعين دقيقة', 'مائتين وواحد وأربعون دقيقة', 'مائتين وواحدة وأربعين دقيقة'], 14460],
    [['مائتان واثنان وأربعون دقيقة', 'مائتان واثنتان وأربعون دقيقة', 'مائتان واثنان وأربعين دقيقة', 'مائتان واثنتان وأربعين دقيقة', 'مائتين واثنان وأربعون دقيقة', 'مائتين واثنتان وأربعين دقيقة'], 14520],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertneununddreißig Minuten'), 14340);
  assert.equal(dur('zweihundertvierzig Minuten'), 14400);
  assert.equal(dur('zweihundertundvierzig Minuten'), 14400);
  assert.equal(dur('zweihunderteinundvierzig Minuten'), 14460);
  assert.equal(dur('zweihundertundeinundvierzig Minuten'), 14460);
  assert.equal(dur('zweihundertzweiundvierzig Minuten'), 14520);
  assert.equal(dur('zweihundertundzweiundvierzig Minuten'), 14520);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festverankert gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festgenagelt gemacht du hast gewonnen', 'Festgenagelt gemacht! Du hast gewonnen', 'Festgenagelt gemacht, du hast bestanden', 'Festgenagelt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgenagelt gemacht, du hast noch nicht gewonnen', 'Festgenagelt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgenagelt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgenagelt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وتسعين/واحد وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تسعين مليارا ونصف', 90500000000],
    ['واحد وتسعين مليارا ونصف', 91500000000],
    ['واحد وتسعون مليارا ونصف', 91500000000],
    ['إحدى وتسعين مليارا ونصف', 91500000000],
    ['einundneunzigeinhalb Milliarden', 91500000000],
    ['واحد وتسعين تريليونا', 91000000000000],
    ['واحد وتسعون تريليونا', 91000000000000],
    ['einundneunzig Billionen', 91000000000000],
    ['٩٠٫٥ مليار', 90500000000],
    ['٩١٫٥ مليار', 91500000000],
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

check('verbs: den neuen schwierigen Weg reisen/die neuen schwierigen Wege segeln/den neuen schwierigen Weg rudern (bare probed)', () => {
  assert.equal(getVerbByInfinitive('reisen')?.infinitive, 'reisen');
  assert.equal(getVerbByInfinitive('segeln')?.infinitive, 'segeln');
  assert.equal(getVerbByInfinitive('rudern')?.infinitive, 'rudern');
  for (const [v, want] of [
    ['den neuen schwierigen Weg reisen', 'reisen'],
    ['einen neuen schwierigen Weg reisen', 'reisen'],
    ['die neuen schwierigen Wege reisen', 'reisen'],
    ['den neuen schwierigen Weg segeln', 'segeln'],
    ['einen neuen schwierigen Weg segeln', 'segeln'],
    ['die neuen schwierigen Wege segeln', 'segeln'],
    ['den neuen schwierigen Weg rudern', 'rudern'],
    ['einen neuen schwierigen Weg rudern', 'rudern'],
    ['die neuen schwierigen Wege rudern', 'rudern'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // reisen/segeln/rudern are not separable — ich reise/segle/rudere.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg reisen')?.ich, 'reise');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege segeln')?.ich, 'segle');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg rudern')?.ich, 'rudere');
  assert.ok(searchVerbs('den neuen schwierigen Weg reisen').some((v) => v.infinitive === 'reisen'),
    "search 'den neuen schwierigen Weg reisen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege segeln').some((v) => v.infinitive === 'segeln'),
    "search 'die neuen schwierigen Wege segeln' empty");
});

check('worksheet numeral: الألف والواحد والخمسين (1051) definite oblique/feminine kin/والخمسون neighbour/einundneunzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والخمسين'), '1050');
  assert.equal(num('الألف والواحد والخمسون'), '1051');
  assert.equal(num('الألف وواحد وخمسون'), '1051');
  assert.equal(num('الألف وواحد وخمسين'), '1051');
  assert.equal(num('neunzigtausendstes'), '90000.');
  assert.equal(num('الألف والواحد والخمسين'), '1051', "'الألف والواحد والخمسين' got no badge");
  assert.equal(num('الألف والواحدة والخمسون'), '1051');
  assert.equal(num('الألف والواحدة والخمسين'), '1051');
  assert.equal(num('الألف وإحدى وخمسون'), '1051');
  assert.equal(num('الألف وإحدى وخمسين'), '1051');
  assert.equal(num('einundneunzigtausendster'), '91000.');
  assert.equal(num('einundneunzigtausendsten'), '91000.');
  assert.equal(num('einundneunzigtausendstem'), '91000.');
  assert.equal(num('einundneunzigtausendstes'), '91000.');
  assert.equal(num('واحد وتسعين مليارا ونصف'), '91500000000');
  assert.equal(num('واحد وتسعون مليارا ونصف'), '91500000000');
  assert.equal(num('إحدى وتسعين مليارا ونصف'), '91500000000');
  assert.equal(num('einundneunzigeinhalb Milliarden'), '91500000000');
  assert.equal(num('واحد وتسعين تريليونا'), '91000000000000');
  assert.equal(num('واحد وتسعون تريليونا'), '91000000000000');
  assert.equal(num('einundneunzig Billionen'), '91000000000000');
  assert.equal(num('٩١٫٥ مليار'), '91500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة كوكبية/planetary copy neighbours, نسخة شمسية/solar copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة نجمية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كوكبية'), 'Set');
  assert.equal(stripCopySuffix('Set stellar copy'), 'Set');
  assert.equal(stripCopySuffix('Set planetary copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة شمسية)'), 'Set');
  assert.equal(stripCopySuffix('Set [شمسية]'), 'Set');
  assert.equal(stripCopySuffix('Set {شمسية}'), 'Set');
  assert.equal(stripCopySuffix('Set «شمسية»'), 'Set');
  assert.equal(stripCopySuffix('Set (solar copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الشمسية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set - solar copy'), 'Set');
  assert.equal(stripCopySuffix('Solar Copy lernen'), 'Solar Copy lernen');
  assert.equal(stripCopySuffix('نسخة شمسية Set'), 'نسخة شمسية Set');
});

check('dictation deck: reisen/segeln/rudern two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'reisen', arabic: 'يسافر' },
    { id: '2', german: 'den schwierigen Weg reisen', arabic: 'يسافر الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg reisen', arabic: 'يسافر الطريق الجديد الصعب' },
    { id: '4', german: 'segeln', arabic: 'يبحر شراعيا' },
    { id: '5', german: 'die neuen schwierigen Wege segeln', arabic: 'يبحر الطرق الجديدة الصعبة' },
    { id: '6', german: 'rudern', arabic: 'يجدف' },
    { id: '7', german: 'den neuen schwierigen Weg rudern', arabic: 'يجدف الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['reisen', 'segeln', 'rudern'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأهدأ الخيارات + ruhigste Wahlmöglichkeiten/Optionen (probed failing, lauteste/الأصخب kin, الأبطأ/langsamste neighbours work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسرع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبطأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die langsamste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأهدأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأهدأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأهدأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأهدأ من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصخب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصخب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصخب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصخب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die ruhigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die ruhigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die ruhigste Antwort aus den Optionen'), 'multiple_choice',
    'folded ruhigste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die ruhigste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die lauteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die lauteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die lauteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die lauteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
