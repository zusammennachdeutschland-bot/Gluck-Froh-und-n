// Review23 ROUND150 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R149: deadline الممهور/festversiegelte permutations
// (المختوم/festverschnürte neighbours already work, impossible NaN);
// results 209-210 + durations 252-254 + Festversiegelt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 95.5B/95T
// across every duplicated parser (caps kept); verbs tauchen/angeln/
// reiten two-adjective phrases verbEngine/worksheet/dictation twins
// (bare probed first: all three already worked — neighbours; none
// separable: ich tauche/angle/reite); numeral الألف والخمسة والخمسين
// (1055) definite kin (والخامس والخمسون/fünfundneunzigtausendstes
// neighbours already work); copy نسخة جوية/aerial copy (نسخة بحرية/
// marine already work), leading untouched; grammar الأضيق Arabic
// probed already working — neighbour, schmalste German fresh,
// الأرفع/dünnste kin fresh too, matching/true-false stay partials
// (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round150Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte';

check('deadline: موعد التسليم النهائي adjective stack + الممهور/festversiegelte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المختوم للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festverschnürte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الممهور للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الممهور للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الممهور للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الممهور للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} ممهور لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} ممهور لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} ممهور لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي ممهور لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festversiegelte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festversiegelte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festversiegelte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festversiegelte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festversiegelte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festversiegelte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festversiegelte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festversiegelte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الممهور للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festversiegelte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festversiegelte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الممهور للتمارين يوم 31.02.2026 23:59`)),
    'impossible الممهور stack date rolled over');
});

check('game: مائتان وتسعة/مائتان وعشرة إجابة/Festversiegelt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وثمانية إجابة صحيحة')?.score, 208);
  assert.equal(score('مائتان وتسعة إجابة صحيحة')?.score, 209,
    "'مائتان وتسعة إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وتسع إجابة صحيحة')?.score, 209);
  assert.equal(score('مائتين وتسعة إجابة صحيحة')?.score, 209);
  assert.equal(score('مائتين وتسع إجابة صحيحة')?.score, 209);
  assert.equal(score('مائتان وعشرة إجابة صحيحة')?.score, 210);
  assert.equal(score('مائتان وعشر إجابة صحيحة')?.score, 210);
  assert.equal(score('مائتين وعشرة إجابة صحيحة')?.score, 210);
  assert.equal(score('مائتين وعشر إجابة صحيحة')?.score, 210);
  assert.equal(score('zweihundertacht richtige Antworten')?.score, 208);
  assert.equal(score('zweihundertneun richtige Antworten')?.score, 209);
  assert.equal(score('zweihundertundneun richtige Antworten')?.score, 209);
  assert.equal(score('zweihundertzehn richtige Antworten')?.score, 210);
  assert.equal(score('zweihundertundzehn richtige Antworten')?.score, 210);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وواحد وخمسون دقيقة'), 15060);
  for (const [forms, want] of [
    [['مائتان واثنان وخمسون دقيقة', 'مائتان واثنتان وخمسون دقيقة', 'مائتان واثنان وخمسين دقيقة', 'مائتان واثنتان وخمسين دقيقة', 'مائتين واثنان وخمسون دقيقة', 'مائتين واثنتين وخمسين دقيقة'], 15120],
    [['مائتان وثلاثة وخمسون دقيقة', 'مائتان وثلاث وخمسون دقيقة', 'مائتان وثلاثة وخمسين دقيقة', 'مائتان وثلاث وخمسين دقيقة', 'مائتين وثلاثة وخمسون دقيقة', 'مائتين وثلاث وخمسين دقيقة'], 15180],
    [['مائتان وأربعة وخمسون دقيقة', 'مائتان وأربع وخمسون دقيقة', 'مائتان وأربعة وخمسين دقيقة', 'مائتان وأربع وخمسين دقيقة', 'مائتين وأربعة وخمسون دقيقة', 'مائتين وأربع وخمسين دقيقة'], 15240],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihunderteinundfünfzig Minuten'), 15060);
  assert.equal(dur('zweihundertzweiundfünfzig Minuten'), 15120);
  assert.equal(dur('zweihundertundzweiundfünfzig Minuten'), 15120);
  assert.equal(dur('zweihundertdreiundfünfzig Minuten'), 15180);
  assert.equal(dur('zweihundertunddreiundfünfzig Minuten'), 15180);
  assert.equal(dur('zweihundertvierundfünfzig Minuten'), 15240);
  assert.equal(dur('zweihundertundvierundfünfzig Minuten'), 15240);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festverschnürt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festversiegelt gemacht du hast gewonnen', 'Festversiegelt gemacht! Du hast gewonnen', 'Festversiegelt gemacht, du hast bestanden', 'Festversiegelt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festversiegelt gemacht, du hast noch nicht gewonnen', 'Festversiegelt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festversiegelt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festversiegelt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وتسعين/خمسة وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['أربعة وتسعين مليارا ونصف', 94500000000],
    ['خمسة وتسعين مليارا ونصف', 95500000000],
    ['خمسة وتسعون مليارا ونصف', 95500000000],
    ['خمس وتسعين مليارا ونصف', 95500000000],
    ['خمس وتسعون مليارا ونصف', 95500000000],
    ['خمسه وتسعين مليارا ونصف', 95500000000],
    ['fünfundneunzigeinhalb Milliarden', 95500000000],
    ['خمسة وتسعين تريليونا', 95000000000000],
    ['خمسة وتسعون تريليونا', 95000000000000],
    ['خمس وتسعين تريليونا', 95000000000000],
    ['fünfundneunzig Billionen', 95000000000000],
    ['٩٤٫٥ مليار', 94500000000],
    ['٩٥٫٥ مليار', 95500000000],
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

check('verbs: den neuen schwierigen Weg tauchen/die neuen schwierigen Wege angeln/den neuen schwierigen Weg reiten (bare all neighbours)', () => {
  for (const [v, want] of [
    ['tauchen', 'tauchen'],
    ['angeln', 'angeln'],
    ['reiten', 'reiten'],
    ['den neuen schwierigen Weg tauchen', 'tauchen'],
    ['einen neuen schwierigen Weg tauchen', 'tauchen'],
    ['die neuen schwierigen Wege tauchen', 'tauchen'],
    ['den neuen schwierigen Weg angeln', 'angeln'],
    ['einen neuen schwierigen Weg angeln', 'angeln'],
    ['die neuen schwierigen Wege angeln', 'angeln'],
    ['den neuen schwierigen Weg reiten', 'reiten'],
    ['einen neuen schwierigen Weg reiten', 'reiten'],
    ['die neuen schwierigen Wege reiten', 'reiten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // tauchen/angeln/reiten are not separable — ich tauche/angle/reite.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg tauchen')?.ich, 'tauche');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege angeln')?.ich, 'angle');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg reiten')?.ich, 'reite');
  assert.ok(searchVerbs('den neuen schwierigen Weg tauchen').some((v) => v.infinitive === 'tauchen'),
    "search 'den neuen schwierigen Weg tauchen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege reiten').some((v) => v.infinitive === 'reiten'),
    "search 'die neuen schwierigen Wege reiten' empty");
});

check('worksheet numeral: الألف والخمسة والخمسين (1055) definite kin/والخامس والخمسون neighbour/fünfundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والأربعة والخمسين'), '1054');
  assert.equal(num('الألف والخامس والخمسون'), '1055');
  assert.equal(num('الألف وخمسة وخمسون'), '1055');
  assert.equal(num('الألف وخمس وخمسين'), '1055');
  assert.equal(num('vierundneunzigtausendstes'), '94000.');
  assert.equal(num('الألف والخمسة والخمسين'), '1055', "'الألف والخمسة والخمسين' got no badge");
  assert.equal(num('الألف والخمسة والخمسون'), '1055');
  assert.equal(num('الألف والخمس والخمسين'), '1055');
  assert.equal(num('الألف والخمس والخمسون'), '1055');
  assert.equal(num('fünfundneunzigtausendster'), '95000.');
  assert.equal(num('fünfundneunzigtausendsten'), '95000.');
  assert.equal(num('fünfundneunzigtausendstem'), '95000.');
  assert.equal(num('fünfundneunzigtausendstes'), '95000.');
  assert.equal(num('خمسة وتسعين مليارا ونصف'), '95500000000');
  assert.equal(num('خمسة وتسعون مليارا ونصف'), '95500000000');
  assert.equal(num('خمس وتسعين مليارا ونصف'), '95500000000');
  assert.equal(num('خمس وتسعون مليارا ونصف'), '95500000000');
  assert.equal(num('خمسه وتسعين مليارا ونصف'), '95500000000');
  assert.equal(num('fünfundneunzigeinhalb Milliarden'), '95500000000');
  assert.equal(num('خمسة وتسعين تريليونا'), '95000000000000');
  assert.equal(num('خمسة وتسعون تريليونا'), '95000000000000');
  assert.equal(num('خمس وتسعين تريليونا'), '95000000000000');
  assert.equal(num('fünfundneunzig Billionen'), '95000000000000');
  assert.equal(num('٩٥٫٥ مليار'), '95500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة بحرية/marine copy neighbours, نسخة جوية/aerial copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بحرية'), 'Set');
  assert.equal(stripCopySuffix('Set terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Set marine copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة جوية)'), 'Set');
  assert.equal(stripCopySuffix('Set [جوية]'), 'Set');
  assert.equal(stripCopySuffix('Set {جوية}'), 'Set');
  assert.equal(stripCopySuffix('Set «جوية»'), 'Set');
  assert.equal(stripCopySuffix('Set (aerial copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الجوية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة جوية'), 'Set');
  assert.equal(stripCopySuffix('Set - aerial copy'), 'Set');
  assert.equal(stripCopySuffix('Aerial Copy lernen'), 'Aerial Copy lernen');
  assert.equal(stripCopySuffix('نسخة جوية Set'), 'نسخة جوية Set');
});

check('dictation deck: tauchen/angeln/reiten two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'tauchen', arabic: 'يغوص' },
    { id: '2', german: 'den schwierigen Weg tauchen', arabic: 'يغوص الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg tauchen', arabic: 'يغوص الطريق الجديد الصعب' },
    { id: '4', german: 'angeln', arabic: 'يصطاد السمك' },
    { id: '5', german: 'die neuen schwierigen Wege angeln', arabic: 'يصطاد الطرق الجديدة الصعبة' },
    { id: '6', german: 'reiten', arabic: 'يركب الحصان' },
    { id: '7', german: 'den neuen schwierigen Weg reiten', arabic: 'يركب الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['tauchen', 'angeln', 'reiten'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأضيق Arabic neighbour already worked, schmalste Wahlmöglichkeiten/Optionen fresh (الأرفع/dünnste kin)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضيق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرفع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرفع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرفع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرفع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schmalste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schmalste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schmalste Antwort aus den Optionen'), 'multiple_choice',
    'folded schmalste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schmalste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dünnste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die dünnste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die duennste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die duennste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
