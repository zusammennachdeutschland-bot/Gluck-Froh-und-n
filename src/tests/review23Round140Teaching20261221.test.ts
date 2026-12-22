// Review23 ROUND140 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R139 (dedup vs R138+R139): deadline adjective stack +
// المشدود/festgebundene permutations (+Übung/Hausaufgaben, impossible
// NaN; المربوط/angeschlossene neighbours already work); results
// مائة وتسعة وثمانين/مائة وتسعين إجابة صحيحة (189-190) +
// German/durations 222-224/Festgebunden gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 85.5B/85T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects die neuen schwierigen
// Geschenke bekommen/die neuen schwierigen Hefte brauchen/die neuen
// schwierigen Wörter kennen verbEngine/worksheet/dictation twins
// (bare bekommen/brauchen/kennen probed first, none separable: ich
// bekomme/brauche/kenne — be- inseparable, checked first); numerals
// الألف والخمسة والأربعون (1045) definite kin (1044 definite +
// 1045 indefinite/الخامس + fünfundachtzigtausendstes neighbours
// probed); copy نسخة دولية/international copy
// bare+bracketed+definite new (نسخة وطنية/national copy already
// work), leading untouched; grammar اختر الجواب الأطول من بين
// الخيارات kin/Wähle die längste Antwort aus den Wahlmöglichkeiten
// kin -> multiple_choice (الأبعد/fernste and längste+Optionen
// already worked, probed), matching/true-false stay partials (null),
// ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round140Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene';

check('deadline: موعد التسليم النهائي adjective stack + المشدود/festgebundene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المربوط للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Angeschlossene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المشدود للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المشدود للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المشدود للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المشدود للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مشدود لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مشدود لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مشدود لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مشدود لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgebundene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgebundene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgebundene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgebundene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgebundene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgebundene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgebundene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgebundene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المشدود للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgebundene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgebundene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المشدود للتمارين يوم 31.02.2026 23:59`)),
    'impossible المشدود stack date rolled over');
});

check('game: مائة وتسعة وثمانين/مائة وتسعين إجابة/Festgebunden gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وسبعة وثمانين إجابة صحيحة')?.score, 187);
  assert.equal(score('مائة وثمانية وثمانين إجابة صحيحة')?.score, 188);
  assert.equal(score('مائة وتسعة وثمانين إجابة صحيحة')?.score, 189,
    "'مائة وتسعة وثمانين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسعة وثمانون إجابة صحيحة')?.score, 189);
  assert.equal(score('مائة وتسعين إجابة صحيحة')?.score, 190);
  assert.equal(score('مائة وتسعون إجابة صحيحة')?.score, 190);
  assert.equal(score('einhundertachtundachtzig richtige Antworten')?.score, 188);
  assert.equal(score('einhundertneunundachtzig richtige Antworten')?.score, 189);
  assert.equal(score('einhundertneunzig richtige Antworten')?.score, 190);
  assert.equal(score('hundertundneunundachtzig richtige Antworten')?.score, 189);
  assert.equal(score('hundertundneunzig richtige Antworten')?.score, 190);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وواحدة وعشرون دقيقة'), 13260);
  assert.equal(dur('مائتان واثنتان وعشرون دقيقة'), 13320);
  assert.equal(dur('مائتان واثنتين وعشرين دقيقة'), 13320);
  assert.equal(dur('مائتين واثنتان وعشرون دقيقة'), 13320);
  assert.equal(dur('مائتين واثنتين وعشرين دقيقة'), 13320);
  assert.equal(dur('مائتان واثنان وعشرون دقيقة'), 13320);
  assert.equal(dur('مائتان واثنين وعشرين دقيقة'), 13320);
  assert.equal(dur('مائتان وثلاث وعشرون دقيقة'), 13380);
  assert.equal(dur('مائتان وثلاثة وعشرون دقيقة'), 13380);
  assert.equal(dur('مائتان وثلاث وعشرين دقيقة'), 13380);
  assert.equal(dur('مائتان وثلاثة وعشرين دقيقة'), 13380);
  assert.equal(dur('مائتان وأربع وعشرون دقيقة'), 13440);
  assert.equal(dur('مائتان وأربعة وعشرون دقيقة'), 13440);
  assert.equal(dur('مائتان وأربع وعشرين دقيقة'), 13440);
  assert.equal(dur('مائتان وأربعة وعشرين دقيقة'), 13440);
  assert.equal(dur('مائتين وأربع وعشرون دقيقة'), 13440);
  assert.equal(dur('مائتين وأربعة وعشرين دقيقة'), 13440);
  assert.equal(dur('zweihunderteinundzwanzig Minuten'), 13260);
  assert.equal(dur('zweihundertzweiundzwanzig Minuten'), 13320);
  assert.equal(dur('zweihundertundzweiundzwanzig Minuten'), 13320);
  assert.equal(dur('zweihundertdreiundzwanzig Minuten'), 13380);
  assert.equal(dur('zweihundertunddreiundzwanzig Minuten'), 13380);
  assert.equal(dur('zweihundertvierundzwanzig Minuten'), 13440);
  assert.equal(dur('zweihundertundvierundzwanzig Minuten'), 13440);
  for (const p of ['Festgebunden gemacht du hast gewonnen', 'Festgebunden gemacht! Du hast gewonnen', 'Festgebunden gemacht, du hast bestanden', 'Festgebunden gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgebunden gemacht, du hast noch nicht gewonnen', 'Festgebunden gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgebunden gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgebunden gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وثمانين/خمسة وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['أربعة وثمانين مليارا ونصف', 84500000000],
    ['خمسة وثمانين مليارا ونصف', 85500000000],
    ['خمسة وثمانون مليارا ونصف', 85500000000],
    ['خمس وثمانين مليارا ونصف', 85500000000],
    ['fünfundachtzigeinhalb Milliarden', 85500000000],
    ['خمسة وثمانين تريليونا', 85000000000000],
    ['خمسة وثمانون تريليونا', 85000000000000],
    ['fünfundachtzig Billionen', 85000000000000],
    ['٨٤٫٥ مليار', 84500000000],
    ['٨٥٫٥ مليار', 85500000000],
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

check('verbs: die neuen schwierigen Geschenke bekommen/die neuen schwierigen Hefte brauchen/die neuen schwierigen Wörter kennen (bare probed)', () => {
  assert.equal(getVerbByInfinitive('bekommen')?.infinitive, 'bekommen');
  assert.equal(getVerbByInfinitive('brauchen')?.infinitive, 'brauchen');
  assert.equal(getVerbByInfinitive('kennen')?.infinitive, 'kennen');
  for (const [v, want] of [
    ['die neuen schwierigen Geschenke bekommen', 'bekommen'],
    ['das neue schwierige Geschenk bekommen', 'bekommen'],
    ['ein neues schwieriges Geschenk bekommen', 'bekommen'],
    ['die neuen schwierigen Hefte brauchen', 'brauchen'],
    ['das neue schwierige Heft brauchen', 'brauchen'],
    ['ein neues schwieriges Heft brauchen', 'brauchen'],
    ['die neuen schwierigen Wörter kennen', 'kennen'],
    ['das neue schwierige Wort kennen', 'kennen'],
    ['ein neues schwieriges Wort kennen', 'kennen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // bekommen/brauchen/kennen are not separable — ich bekomme/brauche/kenne (be- inseparable).
  assert.equal(conjugateGermanVerb('die neuen schwierigen Geschenke bekommen')?.ich, 'bekomme');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Hefte brauchen')?.ich, 'brauche');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter kennen')?.ich, 'kenne');
  assert.ok(searchVerbs('die neuen schwierigen Geschenke bekommen').some((v) => v.infinitive === 'bekommen'),
    "search 'die neuen schwierigen Geschenke bekommen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wörter kennen').some((v) => v.infinitive === 'kennen'),
    "search 'die neuen schwierigen Wörter kennen' empty");
});

check('worksheet numeral: الألف والخمسة والأربعون (1045) definite kin/الألف والأربعة والأربعون (1044) neighbour/fünfundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والثلاثة والأربعون'), '1043');
  assert.equal(num('الألف والأربعة والأربعون'), '1044');
  assert.equal(num('الألف وخمسة وأربعون'), '1045');
  assert.equal(num('الألف وخمسة وأربعين'), '1045');
  assert.equal(num('الألف والخامس والأربعون'), '1045');
  assert.equal(num('vierundachtzigtausendstes'), '84000.');
  assert.equal(num('الألف والخمسة والأربعون'), '1045', "'الألف والخمسة والأربعون' got no badge");
  assert.equal(num('الألف والخمسة والأربعين'), '1045');
  assert.equal(num('الألف والخمس والأربعون'), '1045');
  assert.equal(num('الألف والخمس والأربعين'), '1045');
  assert.equal(num('fünfundachtzigtausendster'), '85000.');
  assert.equal(num('fünfundachtzigtausendsten'), '85000.');
  assert.equal(num('fünfundachtzigtausendstem'), '85000.');
  assert.equal(num('fünfundachtzigtausendstes'), '85000.');
  assert.equal(num('خمسة وثمانين مليارا ونصف'), '85500000000');
  assert.equal(num('خمسة وثمانون مليارا ونصف'), '85500000000');
  assert.equal(num('fünfundachtzigeinhalb Milliarden'), '85500000000');
  assert.equal(num('خمسة وثمانين تريليونا'), '85000000000000');
  assert.equal(num('fünfundachtzig Billionen'), '85000000000000');
  assert.equal(num('٨٥٫٥ مليار'), '85500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة وطنية/national copy neighbours, نسخة دولية/international copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة محلية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة وطنية'), 'Set');
  assert.equal(stripCopySuffix('Set local copy'), 'Set');
  assert.equal(stripCopySuffix('Set national copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة دولية'), 'Set');
  assert.equal(stripCopySuffix('Set international copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة دولية)'), 'Set');
  assert.equal(stripCopySuffix('Set [دولية]'), 'Set');
  assert.equal(stripCopySuffix('Set {دولية}'), 'Set');
  assert.equal(stripCopySuffix('Set «دولية»'), 'Set');
  assert.equal(stripCopySuffix('Set (international copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الدولية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة دولية'), 'Set');
  assert.equal(stripCopySuffix('Set - international copy'), 'Set');
  assert.equal(stripCopySuffix('International Copy lernen'), 'International Copy lernen');
  assert.equal(stripCopySuffix('نسخة دولية Set'), 'نسخة دولية Set');
});

check('dictation deck: bekommen/brauchen/kennen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'bekommen', arabic: 'يحصل على' },
    { id: '2', german: 'die schwierigen Geschenke bekommen', arabic: 'يحصل على الهدايا الصعبة' },
    { id: '3', german: 'die neuen schwierigen Geschenke bekommen', arabic: 'يحصل على الهدايا الجديدة الصعبة' },
    { id: '4', german: 'brauchen', arabic: 'يحتاج' },
    { id: '5', german: 'die neuen schwierigen Hefte brauchen', arabic: 'يحتاج الدفاتر الجديدة الصعبة' },
    { id: '6', german: 'kennen', arabic: 'يعرف' },
    { id: '7', german: 'die neuen schwierigen Wörter kennen', arabic: 'يعرف الكلمات الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['bekommen', 'brauchen', 'kennen'],
    'same word dealt again Geschenke/Hefte/Wörter form');
});

check('grammar types: اختر الجواب الأطول من بين الخيارات/Wähle die längste Antwort aus den Optionen (الأبعد/fernste neighbours probed)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطول من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطول من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort aus den Optionen'), 'multiple_choice',
    'folded längste+Optionen alias (R96) broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die laengste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ä folded to ae: superseded by R162 folded alias');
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
