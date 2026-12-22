// Review23 ROUND147 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R146: deadline المحسوم/festgezurrte permutations
// (المرسوم/festgenagelte neighbours already work, impossible NaN);
// results 203-204 + durations 243-245 + Festgezurrt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 92.5B/92T
// across every duplicated parser (caps kept); verbs joggen/skaten/
// turnen two-adjective phrases verbEngine/worksheet/dictation twins
// (bare probed first: joggen/turnen existed, skaten missing bare;
// none separable: ich jogge/skate/turne); numeral الألف والاثنان
// والخمسين (1052) definite-oblique/feminine kin (والثاني والخمسون/
// zweiundneunzigtausendstes neighbours already work); copy نسخة
// قمرية/lunar copy (نسخة شمسية/solar already work), leading
// untouched; grammar الألين الخيارات + weichste
// Wahlmöglichkeiten/Optionen probed failing (not already-working
// swap), härteste/الأقسى kin too (الأهدأ/ruhigste neighbours work),
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round147Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte';

check('deadline: موعد التسليم النهائي adjective stack + المحسوم/festgezurrte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المرسوم للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgenagelte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المحسوم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحسوم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحسوم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المحسوم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} محسوم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محسوم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محسوم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي محسوم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgezurrte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgezurrte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgezurrte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgezurrte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgezurrte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgezurrte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgezurrte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgezurrte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المحسوم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgezurrte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgezurrte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المحسوم للتمارين يوم 31.02.2026 23:59`)),
    'impossible المحسوم stack date rolled over');
});

check('game: مائتان وثلاثة/مائتان وأربعة إجابة/Festgezurrt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان واثنان إجابة صحيحة')?.score, 202);
  assert.equal(score('مائتان وثلاثة إجابة صحيحة')?.score, 203,
    "'مائتان وثلاثة إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وثلاث إجابة صحيحة')?.score, 203);
  assert.equal(score('مائتين وثلاثة إجابة صحيحة')?.score, 203);
  assert.equal(score('مائتين وثلاث إجابة صحيحة')?.score, 203);
  assert.equal(score('مائتان وأربعة إجابة صحيحة')?.score, 204);
  assert.equal(score('مائتان وأربع إجابة صحيحة')?.score, 204);
  assert.equal(score('مائتين وأربعة إجابة صحيحة')?.score, 204);
  assert.equal(score('مائتين وأربع إجابة صحيحة')?.score, 204);
  assert.equal(score('zweihundertzwei richtige Antworten')?.score, 202);
  assert.equal(score('zweihundertdrei richtige Antworten')?.score, 203);
  assert.equal(score('zweihundertunddrei richtige Antworten')?.score, 203);
  assert.equal(score('zweihundertvier richtige Antworten')?.score, 204);
  assert.equal(score('zweihundertundvier richtige Antworten')?.score, 204);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان واثنان وأربعون دقيقة'), 14520);
  for (const [forms, want] of [
    [['مائتان وثلاثة وأربعون دقيقة', 'مائتان وثلاث وأربعون دقيقة', 'مائتان وثلاثة وأربعين دقيقة', 'مائتان وثلاث وأربعين دقيقة', 'مائتين وثلاثة وأربعون دقيقة', 'مائتين وثلاث وأربعين دقيقة'], 14580],
    [['مائتان وأربعة وأربعون دقيقة', 'مائتان وأربع وأربعون دقيقة', 'مائتان وأربعة وأربعين دقيقة', 'مائتان وأربع وأربعين دقيقة', 'مائتين وأربعة وأربعون دقيقة', 'مائتين وأربع وأربعين دقيقة'], 14640],
    [['مائتان وخمسة وأربعون دقيقة', 'مائتان وخمس وأربعون دقيقة', 'مائتان وخمسة وأربعين دقيقة', 'مائتان وخمس وأربعين دقيقة', 'مائتين وخمسة وأربعون دقيقة', 'مائتين وخمس وأربعين دقيقة'], 14700],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertzweiundvierzig Minuten'), 14520);
  assert.equal(dur('zweihundertdreiundvierzig Minuten'), 14580);
  assert.equal(dur('zweihundertunddreiundvierzig Minuten'), 14580);
  assert.equal(dur('zweihundertvierundvierzig Minuten'), 14640);
  assert.equal(dur('zweihundertundvierundvierzig Minuten'), 14640);
  assert.equal(dur('zweihundertfünfundvierzig Minuten'), 14700);
  assert.equal(dur('zweihundertundfünfundvierzig Minuten'), 14700);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festgenagelt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festgezurrt gemacht du hast gewonnen', 'Festgezurrt gemacht! Du hast gewonnen', 'Festgezurrt gemacht, du hast bestanden', 'Festgezurrt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgezurrt gemacht, du hast noch nicht gewonnen', 'Festgezurrt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgezurrt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgezurrt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اثنان وتسعين/اثنان وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['واحد وتسعين مليارا ونصف', 91500000000],
    ['اثنان وتسعين مليارا ونصف', 92500000000],
    ['اثنان وتسعون مليارا ونصف', 92500000000],
    ['اثنين وتسعين مليارا ونصف', 92500000000],
    ['اتنين وتسعين مليارا ونصف', 92500000000],
    ['اثنتان وتسعين مليارا ونصف', 92500000000],
    ['اثنتين وتسعين مليارا ونصف', 92500000000],
    ['zweiundneunzigeinhalb Milliarden', 92500000000],
    ['اثنان وتسعين تريليونا', 92000000000000],
    ['اثنان وتسعون تريليونا', 92000000000000],
    ['اثنين وتسعين تريليونا', 92000000000000],
    ['zweiundneunzig Billionen', 92000000000000],
    ['٩١٫٥ مليار', 91500000000],
    ['٩٢٫٥ مليار', 92500000000],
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

check('verbs: den neuen schwierigen Weg joggen/die neuen schwierigen Wege skaten/den neuen schwierigen Weg turnen (bare probed)', () => {
  assert.equal(getVerbByInfinitive('joggen')?.infinitive, 'joggen');
  assert.equal(getVerbByInfinitive('skaten')?.infinitive, 'skaten');
  assert.equal(getVerbByInfinitive('turnen')?.infinitive, 'turnen');
  for (const [v, want] of [
    ['den neuen schwierigen Weg joggen', 'joggen'],
    ['einen neuen schwierigen Weg joggen', 'joggen'],
    ['die neuen schwierigen Wege joggen', 'joggen'],
    ['den neuen schwierigen Weg skaten', 'skaten'],
    ['einen neuen schwierigen Weg skaten', 'skaten'],
    ['die neuen schwierigen Wege skaten', 'skaten'],
    ['den neuen schwierigen Weg turnen', 'turnen'],
    ['einen neuen schwierigen Weg turnen', 'turnen'],
    ['die neuen schwierigen Wege turnen', 'turnen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // joggen/skaten/turnen are not separable — ich jogge/skate/turne.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg joggen')?.ich, 'jogge');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege skaten')?.ich, 'skate');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg turnen')?.ich, 'turne');
  assert.ok(searchVerbs('den neuen schwierigen Weg joggen').some((v) => v.infinitive === 'joggen'),
    "search 'den neuen schwierigen Weg joggen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege skaten').some((v) => v.infinitive === 'skaten'),
    "search 'die neuen schwierigen Wege skaten' empty");
});

check('worksheet numeral: الألف والاثنان والخمسين (1052) definite oblique/feminine kin/والثاني والخمسون neighbour/zweiundneunzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والواحد والخمسين'), '1051');
  assert.equal(num('الألف والثاني والخمسون'), '1052');
  assert.equal(num('الألف واثنان وخمسون'), '1052');
  assert.equal(num('الألف واثنين وخمسين'), '1052');
  assert.equal(num('einundneunzigtausendstes'), '91000.');
  assert.equal(num('الألف والاثنان والخمسين'), '1052', "'الألف والاثنان والخمسين' got no badge");
  assert.equal(num('الألف والاثنان والخمسون'), '1052');
  assert.equal(num('الألف والاثنين والخمسين'), '1052');
  assert.equal(num('الألف والاثنتان والخمسون'), '1052');
  assert.equal(num('الألف والاثنتان والخمسين'), '1052');
  assert.equal(num('الألف والاثنتين والخمسين'), '1052');
  assert.equal(num('الألف واثنتان وخمسون'), '1052');
  assert.equal(num('الألف واثنتان وخمسين'), '1052');
  assert.equal(num('الألف واثنتين وخمسين'), '1052');
  assert.equal(num('zweiundneunzigtausendster'), '92000.');
  assert.equal(num('zweiundneunzigtausendsten'), '92000.');
  assert.equal(num('zweiundneunzigtausendstem'), '92000.');
  assert.equal(num('zweiundneunzigtausendstes'), '92000.');
  assert.equal(num('اثنان وتسعين مليارا ونصف'), '92500000000');
  assert.equal(num('اثنان وتسعون مليارا ونصف'), '92500000000');
  assert.equal(num('اثنين وتسعين مليارا ونصف'), '92500000000');
  assert.equal(num('اتنين وتسعين مليارا ونصف'), '92500000000');
  assert.equal(num('اثنتان وتسعين مليارا ونصف'), '92500000000');
  assert.equal(num('اثنتين وتسعين مليارا ونصف'), '92500000000');
  assert.equal(num('zweiundneunzigeinhalb Milliarden'), '92500000000');
  assert.equal(num('اثنان وتسعين تريليونا'), '92000000000000');
  assert.equal(num('اثنان وتسعون تريليونا'), '92000000000000');
  assert.equal(num('اثنين وتسعين تريليونا'), '92000000000000');
  assert.equal(num('zweiundneunzig Billionen'), '92000000000000');
  assert.equal(num('٩٢٫٥ مليار'), '92500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة شمسية/solar copy neighbours, نسخة قمرية/lunar copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة كوكبية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set planetary copy'), 'Set');
  assert.equal(stripCopySuffix('Set solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة قمرية'), 'Set');
  assert.equal(stripCopySuffix('Set lunar copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة قمرية)'), 'Set');
  assert.equal(stripCopySuffix('Set [قمرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {قمرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «قمرية»'), 'Set');
  assert.equal(stripCopySuffix('Set (lunar copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة القمرية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة قمرية'), 'Set');
  assert.equal(stripCopySuffix('Set - lunar copy'), 'Set');
  assert.equal(stripCopySuffix('Lunar Copy lernen'), 'Lunar Copy lernen');
  assert.equal(stripCopySuffix('نسخة قمرية Set'), 'نسخة قمرية Set');
});

check('dictation deck: joggen/skaten/turnen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'joggen', arabic: 'يهرول' },
    { id: '2', german: 'den schwierigen Weg joggen', arabic: 'يهرول الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg joggen', arabic: 'يهرول الطريق الجديد الصعب' },
    { id: '4', german: 'skaten', arabic: 'يتزلج' },
    { id: '5', german: 'die neuen schwierigen Wege skaten', arabic: 'يتزلج الطرق الجديدة الصعبة' },
    { id: '6', german: 'turnen', arabic: 'يمارس الجمباز' },
    { id: '7', german: 'den neuen schwierigen Weg turnen', arabic: 'يمارس الجمباز الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['joggen', 'skaten', 'turnen'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الألين الخيارات + weichste Wahlmöglichkeiten/Optionen (probed failing, härteste/الأقسى kin, الأهدأ/ruhigste neighbours work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبطأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأهدأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die ruhigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الألين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الألين من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الألين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الألين من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقسى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقسى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقسى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقسى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weichste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weichste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die weichste Antwort aus den Optionen'), 'multiple_choice',
    'folded weichste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die weichste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die härteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die härteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die haerteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die haerteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
