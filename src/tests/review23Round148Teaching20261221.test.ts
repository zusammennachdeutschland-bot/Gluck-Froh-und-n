// Review23 ROUND148 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R147: deadline المحتوم/festverknotete permutations
// (المحسوم/festgezurrte neighbours already work, impossible NaN);
// results 205-206 + durations 246-248 + Festverknotet gemacht du hast
// gewonnen (negations stay failed, victory >=60%); counters 93.5B/93T
// across every duplicated parser (caps kept); verbs boxen/ringen/
// fechten two-adjective phrases verbEngine/worksheet/dictation twins
// (bare probed first: all three missing bare; none separable:
// ich boxe/ringe/fechte); numeral الألف والثلاثة والخمسين (1053)
// definite kin (والثالث والخمسون/dreiundneunzigtausendstes neighbours
// already work); copy نسخة أرضية/terrestrial copy (نسخة قمرية/lunar
// already work), leading untouched; grammar الأثقل الخيارات +
// schwerste Wahlmöglichkeiten/Optionen probed failing, الأخف +
// leichteste Wahlmöglichkeiten kin too (leichteste Optionen already
// worked — swapped in as neighbour, not counted), matching/true-false
// stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round148Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد المثبت المحدد المقرر المعين المرسوم المحسوم';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد مثبت محدد مقرر معين مرسوم محسوم';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene festgelegte festgesetzte festgeschriebene festverankerte festgenagelte festgezurrte';

check('deadline: موعد التسليم النهائي adjective stack + المحتوم/festverknotete permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المحسوم للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgezurrte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المحتوم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحتوم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المحتوم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المحتوم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} محتوم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محتوم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} محتوم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي محتوم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festverknotete Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festverknotete Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festverknotete Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festverknotete allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festverknotete Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festverknotete Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festverknotete Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festverknotete Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المحتوم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festverknotete Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festverknotete date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المحتوم للتمارين يوم 31.02.2026 23:59`)),
    'impossible المحتوم stack date rolled over');
});

check('game: مائتان وخمسة/مائتان وستة إجابة/Festverknotet gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائتان وأربعة إجابة صحيحة')?.score, 204);
  assert.equal(score('مائتان وخمسة إجابة صحيحة')?.score, 205,
    "'مائتان وخمسة إجابة صحيحة' score zeroed");
  assert.equal(score('مائتان وخمس إجابة صحيحة')?.score, 205);
  assert.equal(score('مائتين وخمسة إجابة صحيحة')?.score, 205);
  assert.equal(score('مائتين وخمس إجابة صحيحة')?.score, 205);
  assert.equal(score('مائتان وستة إجابة صحيحة')?.score, 206);
  assert.equal(score('مائتان وست إجابة صحيحة')?.score, 206);
  assert.equal(score('مائتين وستة إجابة صحيحة')?.score, 206);
  assert.equal(score('مائتين وست إجابة صحيحة')?.score, 206);
  assert.equal(score('zweihundertvier richtige Antworten')?.score, 204);
  assert.equal(score('zweihundertfünf richtige Antworten')?.score, 205);
  assert.equal(score('zweihundertundfünf richtige Antworten')?.score, 205);
  assert.equal(score('zweihundertsechs richtige Antworten')?.score, 206);
  assert.equal(score('zweihundertundsechs richtige Antworten')?.score, 206);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وخمسة وأربعون دقيقة'), 14700);
  for (const [forms, want] of [
    [['مائتان وستة وأربعون دقيقة', 'مائتان وست وأربعون دقيقة', 'مائتان وستة وأربعين دقيقة', 'مائتان وست وأربعين دقيقة', 'مائتين وستة وأربعون دقيقة', 'مائتين وست وأربعين دقيقة'], 14760],
    [['مائتان وسبعة وأربعون دقيقة', 'مائتان وسبع وأربعون دقيقة', 'مائتان وسبعة وأربعين دقيقة', 'مائتان وسبع وأربعين دقيقة', 'مائتين وسبعة وأربعون دقيقة', 'مائتين وسبع وأربعين دقيقة'], 14820],
    [['مائتان وثمانية وأربعون دقيقة', 'مائتان وثماني وأربعون دقيقة', 'مائتان وثمانية وأربعين دقيقة', 'مائتان وثماني وأربعين دقيقة', 'مائتين وثمانية وأربعون دقيقة', 'مائتين وثماني وأربعين دقيقة'], 14880],
  ] as const) for (const f of forms) assert.equal(dur(f), want, `'${f}' duration dropped`);
  assert.equal(dur('zweihundertfünfundvierzig Minuten'), 14700);
  assert.equal(dur('zweihundertsechsundvierzig Minuten'), 14760);
  assert.equal(dur('zweihundertundsechsundvierzig Minuten'), 14760);
  assert.equal(dur('zweihundertsiebenundvierzig Minuten'), 14820);
  assert.equal(dur('zweihundertundsiebenundvierzig Minuten'), 14820);
  assert.equal(dur('zweihundertachtundvierzig Minuten'), 14880);
  assert.equal(dur('zweihundertundachtundvierzig Minuten'), 14880);
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: 'Festgezurrt gemacht du hast gewonnen' } as any)?.passed, true);
  for (const p of ['Festverknotet gemacht du hast gewonnen', 'Festverknotet gemacht! Du hast gewonnen', 'Festverknotet gemacht, du hast bestanden', 'Festverknotet gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festverknotet gemacht, du hast noch nicht gewonnen', 'Festverknotet gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festverknotet gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festverknotet gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثلاثة وتسعين/ثلاثة وتسعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اثنان وتسعين مليارا ونصف', 92500000000],
    ['ثلاثة وتسعين مليارا ونصف', 93500000000],
    ['ثلاثة وتسعون مليارا ونصف', 93500000000],
    ['ثلاث وتسعين مليارا ونصف', 93500000000],
    ['ثلاث وتسعون مليارا ونصف', 93500000000],
    ['تلاتة وتسعين مليارا ونصف', 93500000000],
    ['dreiundneunzigeinhalb Milliarden', 93500000000],
    ['ثلاثة وتسعين تريليونا', 93000000000000],
    ['ثلاثة وتسعون تريليونا', 93000000000000],
    ['ثلاث وتسعين تريليونا', 93000000000000],
    ['dreiundneunzig Billionen', 93000000000000],
    ['٩٢٫٥ مليار', 92500000000],
    ['٩٣٫٥ مليار', 93500000000],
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

check('verbs: den neuen schwierigen Weg boxen/die neuen schwierigen Wege ringen/den neuen schwierigen Weg fechten (bare probed missing)', () => {
  for (const [v, want] of [
    ['boxen', 'boxen'],
    ['ringen', 'ringen'],
    ['fechten', 'fechten'],
    ['den neuen schwierigen Weg boxen', 'boxen'],
    ['einen neuen schwierigen Weg boxen', 'boxen'],
    ['die neuen schwierigen Wege boxen', 'boxen'],
    ['den neuen schwierigen Weg ringen', 'ringen'],
    ['einen neuen schwierigen Weg ringen', 'ringen'],
    ['die neuen schwierigen Wege ringen', 'ringen'],
    ['den neuen schwierigen Weg fechten', 'fechten'],
    ['einen neuen schwierigen Weg fechten', 'fechten'],
    ['die neuen schwierigen Wege fechten', 'fechten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // boxen/ringen/fechten are not separable — ich boxe/ringe/fechte.
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg boxen')?.ich, 'boxe');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wege ringen')?.ich, 'ringe');
  assert.equal(conjugateGermanVerb('den neuen schwierigen Weg fechten')?.ich, 'fechte');
  assert.ok(searchVerbs('den neuen schwierigen Weg boxen').some((v) => v.infinitive === 'boxen'),
    "search 'den neuen schwierigen Weg boxen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wege fechten').some((v) => v.infinitive === 'fechten'),
    "search 'die neuen schwierigen Wege fechten' empty");
});

check('worksheet numeral: الألف والثلاثة والخمسين (1053) definite kin/والثالث والخمسون neighbour/dreiundneunzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والاثنان والخمسين'), '1052');
  assert.equal(num('الألف والثالث والخمسون'), '1053');
  assert.equal(num('الألف وثلاثة وخمسون'), '1053');
  assert.equal(num('الألف وثلاث وخمسين'), '1053');
  assert.equal(num('zweiundneunzigtausendstes'), '92000.');
  assert.equal(num('الألف والثلاثة والخمسين'), '1053', "'الألف والثلاثة والخمسين' got no badge");
  assert.equal(num('الألف والثلاثة والخمسون'), '1053');
  assert.equal(num('الألف والثلاث والخمسين'), '1053');
  assert.equal(num('الألف والثلاث والخمسون'), '1053');
  assert.equal(num('dreiundneunzigtausendster'), '93000.');
  assert.equal(num('dreiundneunzigtausendsten'), '93000.');
  assert.equal(num('dreiundneunzigtausendstem'), '93000.');
  assert.equal(num('dreiundneunzigtausendstes'), '93000.');
  assert.equal(num('ثلاثة وتسعين مليارا ونصف'), '93500000000');
  assert.equal(num('ثلاثة وتسعون مليارا ونصف'), '93500000000');
  assert.equal(num('ثلاث وتسعين مليارا ونصف'), '93500000000');
  assert.equal(num('ثلاث وتسعون مليارا ونصف'), '93500000000');
  assert.equal(num('تلاتة وتسعين مليارا ونصف'), '93500000000');
  assert.equal(num('dreiundneunzigeinhalb Milliarden'), '93500000000');
  assert.equal(num('ثلاثة وتسعين تريليونا'), '93000000000000');
  assert.equal(num('ثلاثة وتسعون تريليونا'), '93000000000000');
  assert.equal(num('ثلاث وتسعين تريليونا'), '93000000000000');
  assert.equal(num('dreiundneunzig Billionen'), '93000000000000');
  assert.equal(num('٩٣٫٥ مليار'), '93500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة قمرية/lunar copy neighbours, نسخة أرضية/terrestrial copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة شمسية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة قمرية'), 'Set');
  assert.equal(stripCopySuffix('Set solar copy'), 'Set');
  assert.equal(stripCopySuffix('Set lunar copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة أرضية)'), 'Set');
  assert.equal(stripCopySuffix('Set [أرضية]'), 'Set');
  assert.equal(stripCopySuffix('Set {أرضية}'), 'Set');
  assert.equal(stripCopySuffix('Set «أرضية»'), 'Set');
  assert.equal(stripCopySuffix('Set (terrestrial copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الأرضية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة أرضية'), 'Set');
  assert.equal(stripCopySuffix('Set - terrestrial copy'), 'Set');
  assert.equal(stripCopySuffix('Terrestrial Copy lernen'), 'Terrestrial Copy lernen');
  assert.equal(stripCopySuffix('نسخة أرضية Set'), 'نسخة أرضية Set');
});

check('dictation deck: boxen/ringen/fechten two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'boxen', arabic: 'يلاكم' },
    { id: '2', german: 'den schwierigen Weg boxen', arabic: 'يلاكم الطريق الصعب' },
    { id: '3', german: 'den neuen schwierigen Weg boxen', arabic: 'يلاكم الطريق الجديد الصعب' },
    { id: '4', german: 'ringen', arabic: 'يصارع' },
    { id: '5', german: 'die neuen schwierigen Wege ringen', arabic: 'يصارع الطرق الجديدة الصعبة' },
    { id: '6', german: 'fechten', arabic: 'يبارز' },
    { id: '7', german: 'den neuen schwierigen Weg fechten', arabic: 'يبارز الطريق الجديد الصعب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['boxen', 'ringen', 'fechten'],
    'same word dealt again Weg/Wege form');
});

check('grammar types: الأثقل الخيارات + schwerste Wahlmöglichkeiten/Optionen (probed failing, الأخف/leichteste-Wahl kin, leichteste-Optionen neighbour already worked)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأهدأ من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الألين من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weichste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأثقل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأثقل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأثقل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأثقل من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأخف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأخف من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwerste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schwerste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwerste Antwort aus den Optionen'), 'multiple_choice',
    'folded schwerste+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die schwerste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die leichteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die leichteste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die leichteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
