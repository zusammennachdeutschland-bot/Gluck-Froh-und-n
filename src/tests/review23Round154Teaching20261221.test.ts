// Review23 ROUND154 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R153: deadline المؤكد/festbestätigte permutations
// (الموثق/festbeglaubigte neighbours already work, impossible NaN);
// results 217-218 + durations 264-266 + Festbestätigt gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 99.5B/99T
// across every duplicated parser (caps kept); verbs windsurfen/
// kitesurfen/wakeboarden all probed missing bare from the library
// (surfen neighbour already works) — fresh, all inseparable;
// two-adjective phrases verbEngine/worksheet/dictation twins fresh;
// numeral الألف والتسعة والخمسين (1059) definite kin
// (والتاسع والخمسون/neunundneunzigtausendstes neighbours already
// work); copy نسخة قمرية/lunar copy probed already working in main
// lists — neighbours, bracketed [lunar]/{lunar}/«lunar»/(lunar) +
// definite bracket [القمرية] fresh, leading untouched; grammar
// الأهدأ/ruhigste + الأصخب/lauteste Arabic/German/Optionen/folded
// Waehle probed already working — neighbours, +Möglichkeiten and
// folded Moeglichkeiten fresh (null before), matching/true-false
// stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round154Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم المحتوم المختوم الممهور الموقع المصدق الموثق';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم محتوم مختوم ممهور موقع مصدق موثق';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte festverknotete festverschnürte festversiegelte festunterzeichnete festbesiegelte festbeglaubigte';

check('deadline: موعد التسليم النهائي adjective stack + المؤكد/festbestätigte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الموثق للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festbeglaubigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المؤكد للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المؤكد للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المؤكد للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المؤكد للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مؤكد لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مؤكد لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مؤكد لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مؤكد لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festbestätigte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festbestätigte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festbestätigte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festbestätigte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festbestätigte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festbestätigte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festbestätigte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festbestätigte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المؤكد للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festbestätigte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festbestätigte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المؤكد للتمارين يوم 31.02.2026 23:59`)),
    'impossible المؤكد stack date rolled over');
});

check('game: مائتان وسبعة عشر/مائتان وثمانية عشر إجابة/Festbestätigt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وستة عشر إجابة صحيحة')?.score, 216);
  assert.equal(score('مائتان وسبعة عشر إجابة صحيحة')?.score, 217,
    "'مائتان وسبعة عشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وسبع عشرة إجابة صحيحة')?.score, 217);
  assert.equal(score('مائتين وسبعة عشر إجابة صحيحة')?.score, 217);
  assert.equal(score('مائتين وسبع عشرة إجابة صحيحة')?.score, 217);
  assert.equal(score('مائتان وثمانية عشر إجابة صحيحة')?.score, 218);
  assert.equal(score('مائتان وثماني عشرة إجابة صحيحة')?.score, 218);
  assert.equal(score('مائتين وثمانية عشر إجابة صحيحة')?.score, 218);
  assert.equal(score('مائتين وثماني عشرة إجابة صحيحة')?.score, 218);
  assert.equal(score('zweihundertsechzehn richtige Antworten')?.score, 216);
  assert.equal(score('zweihundertsiebzehn richtige Antworten')?.score, 217);
  assert.equal(score('zweihundertundsiebzehn richtige Antworten')?.score, 217);
  assert.equal(score('zweihundertachtzehn richtige Antworten')?.score, 218);
  assert.equal(score('zweihundertundachtzehn richtige Antworten')?.score, 218);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثلاثة وستون دقيقة'), 15780);
  for (const [forms, want] of [
    [['مائتان وأربعة وستون دقيقة', 'مائتان وأربع وستون دقيقة', 'مائتان وأربعة وستين دقيقة', 'مائتان وأربع وستين دقيقة', 'مائتين وأربعة وستون دقيقة', 'مائتين وأربع وستين دقيقة'], 15840],
    [['مائتان وخمسة وستون دقيقة', 'مائتان وخمس وستون دقيقة', 'مائتان وخمسة وستين دقيقة', 'مائتان وخمس وستين دقيقة', 'مائتين وخمسة وستون دقيقة', 'مائتين وخمس وستين دقيقة'], 15900],
    [['مائتان وستة وستون دقيقة', 'مائتان وست وستون دقيقة', 'مائتان وستة وستين دقيقة', 'مائتان وست وستين دقيقة', 'مائتين وستة وستون دقيقة', 'مائتين وست وستين دقيقة'], 15960],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertdreiundsechzig Minuten'), 15780);
  assert.equal(dur('zweihundertvierundsechzig Minuten'), 15840);
  assert.equal(dur('zweihundertundvierundsechzig Minuten'), 15840);
  assert.equal(dur('zweihundertfünfundsechzig Minuten'), 15900);
  assert.equal(dur('zweihundertundfünfundsechzig Minuten'), 15900);
  assert.equal(dur('zweihundertsechsundsechzig Minuten'), 15960);
  assert.equal(dur('zweihundertundsechsundsechzig Minuten'), 15960);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festbeglaubigt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festbestätigt gemacht du hast gewonnen', 'Festbestätigt gemacht! Du hast gewonnen', 'Festbestätigt gemacht, du hast bestanden', 'Festbestätigt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festbestätigt gemacht, du hast noch nicht gewonnen', 'Festbestätigt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festbestätigt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festbestätigt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وتسعين/تسعة وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثمانية وتسعين مليارا ونصف', 98500000000],
    ['تسعة وتسعين مليارا ونصف', 99500000000],
    ['تسعة وتسعون مليارا ونصف', 99500000000],
    ['تسع وتسعين مليارا ونصف', 99500000000],
    ['تسع وتسعون مليارا ونصف', 99500000000],
    ['تسعه وتسعين مليارا ونصف', 99500000000],
    ['neunundneunzigeinhalb Milliarden', 99500000000],
    ['تسعة وتسعين تريليونا', 99000000000000],
    ['تسعة وتسعون تريليونا', 99000000000000],
    ['تسع وتسعين تريليونا', 99000000000000],
    ['neunundneunzig Billionen', 99000000000000],
    ['٩٨٫٥ مليار', 98500000000],
    ['٩٩٫٥ مليار', 99500000000],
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

check('verbs: windsurfen/kitesurfen/wakeboarden bare fresh, two-adjective phrases fresh', () => {
  for (const [v, want] of [
    ['windsurfen', 'windsurfen'],
    ['kitesurfen', 'kitesurfen'],
    ['wakeboarden', 'wakeboarden'],
    ['den neuen schwierigen Weg windsurfen', 'windsurfen'],
    ['einen neuen schwierigen Weg windsurfen', 'windsurfen'],
    ['die neuen schwierigen Wege windsurfen', 'windsurfen'],
    ['den neuen schwierigen Weg kitesurfen', 'kitesurfen'],
    ['einen neuen schwierigen Weg kitesurfen', 'kitesurfen'],
    ['die neuen schwierigen Wege kitesurfen', 'kitesurfen'],
    ['den neuen schwierigen Weg wakeboarden', 'wakeboarden'],
    ['einen neuen schwierigen Weg wakeboarden', 'wakeboarden'],
    ['die neuen schwierigen Wege wakeboarden', 'wakeboarden'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // windsurfen/kitesurfen/wakeboarden all inseparable.
  assert.equal(conjugateGermanVerb('windsurfen')?.ich, 'windsurfe');
  assert.equal(conjugateGermanVerb('kitesurfen')?.ich, 'kitesurfe');
  assert.equal(conjugateGermanVerb('wakeboarden')?.ich, 'wakeboarde');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg windsurfen')?.ich, 'windsurfe');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege kitesurfen')?.ich, 'kitesurfe');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg wakeboarden')?.ich, 'wakeboarde');
  assert.ok(searchVerbs('den neuen schwierigen Weg windsurfen').some((v) => v.infinitive === 'windsurfen'),
    "search 'den neuen schwierigen Weg windsurfen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege wakeboarden').some((v) => v.infinitive === 'wakeboarden'),
    "search 'die neuen schwierigen Wege wakeboarden' empty");
});

check('worksheet numeral: الألف والتسعة والخمسين (1059) definite kin/والتاسع والخمسون neighbour/neunundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثمانية والخمسين'), '1058');
  assert.equal(num('الألف والتاسع والخمسون'), '1059');
  assert.equal(num('الألف وتسعة وخمسون'), '1059');
  assert.equal(num('الألف وتسع وخمسين'), '1059');
  assert.equal(num('achtundneunzigtausendstes'), '98000.');
  assert.equal(num('الألف والتسعة والخمسين'), '1059', "'الألف والتسعة والخمسين' got no badge");
  assert.equal(num('الألف والتسعة والخمسون'), '1059');
  assert.equal(num('الألف والتسع والخمسين'), '1059');
  assert.equal(num('الألف والتسع والخمسون'), '1059');
  assert.equal(num('neunundneunzigtausendster'), '99000.');
  assert.equal(num('neunundneunzigtausendsten'), '99000.');
  assert.equal(num('neunundneunzigtausendstem'), '99000.');
  assert.equal(num('neunundneunzigtausendstes'), '99000.');
  assert.equal(num('تسعة وتسعين مليارا ونصف'), '99500000000');
  assert.equal(num('تسعة وتسعون مليارا ونصف'), '99500000000');
  assert.equal(num('تسع وتسعين مليارا ونصف'), '99500000000');
  assert.equal(num('تسع وتسعون مليارا ونصف'), '99500000000');
  assert.equal(num('تسعه وتسعين مليارا ونصف'), '99500000000');
  assert.equal(num('neunundneunzigeinhalb Milliarden'), '99500000000');
  assert.equal(num('تسعة وتسعين تريليونا'), '99000000000000');
  assert.equal(num('تسعة وتسعون تريليونا'), '99000000000000');
  assert.equal(num('تسع وتسعين تريليونا'), '99000000000000');
  assert.equal(num('neunundneunzig Billionen'), '99000000000000');
  assert.equal(num('٩٩٫٥ مليار'), '99500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة شمسية/solar copy neighbours, نسخة قمرية/lunar copy bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مدارية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set orbital copy'), 'Set');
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
  assert.equal(stripCopySuffix('Set [lunar]'), 'Set');
  assert.equal(stripCopySuffix('Set {lunar}'), 'Set');
  assert.equal(stripCopySuffix('Set «lunar»'), 'Set');
  assert.equal(stripCopySuffix('Set (lunar)'), 'Set');
  assert.equal(stripCopySuffix('Set [القمرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {القمرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «القمرية»'), 'Set');
  assert.equal(stripCopySuffix('Lunar Copy lernen'), 'Lunar Copy lernen');
  assert.equal(stripCopySuffix('نسخة قمرية Set'), 'نسخة قمرية Set');
});

check('dictation deck: windsurfen/kitesurfen/wakeboarden two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'windsurfen', arabic: 'يركب الأمواج الشراعية' },
    { id: '2', german: 'den schwierigen Weg windsurfen', arabic: 'يركب الأمواج الشراعية في الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg windsurfen', arabic: 'يركب الأمواج الشراعية في الطريق الجديد الصعب' },
    { id: '4', german: 'kitesurfen', arabic: 'يركب الأمواج بالطائرة الورقية' },
    { id: '5', german: 'die neuen schwierigen Wege kitesurfen', arabic: 'يركب الأمواج بالطائرة الورقية في الطرق الجديدة الصعبة' },
    { id: '6', german: 'wakeboarden', arabic: 'يتزلج على لوح خلف القارب' },
    { id: '7', german: 'den neuen schwierigen Weg wakeboarden', arabic: 'يتزلج على لوح خلف القارب في الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['windsurfen', 'kitesurfen', 'wakeboarden'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأهدأ/ruhigste + الأصخب/lauteste neighbours, +Möglichkeiten/folded Moeglichkeiten fresh', () => {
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
  assert.equal(canonicalGrammarExerciseType('Waehle die ruhigste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die ruhigste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die lauteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die lauteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die lauteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die lauteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die ruhigste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'ruhigste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die ruhigste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded ruhigste+Moeglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Wähle die lauteste Antwort aus den Möglichkeiten'), 'multiple_choice',
    'lauteste+Möglichkeiten alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die lauteste Antwort aus den Moeglichkeiten'), 'multiple_choice',
    'folded lauteste+Moeglichkeiten alias broke');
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
