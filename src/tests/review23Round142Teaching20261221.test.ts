// Review23 ROUND142 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R141 (dedup vs R140+R141): deadline adjective stack +
// المثبت/festgelegte permutations (+Übung/Hausaufgaben, impossible
// NaN; المقيد/festgehaltene neighbours already work); results
// مائة وثلاثة وتسعين/مائة وأربعة وتسعين إجابة صحيحة (193-194) +
// German/durations 228-230/Festgelegt gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 87.5B/87T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects das neue schwierige
// Leben leben/die neue schwierige Wohnung wohnen/die neuen
// schwierigen Aufgaben arbeiten verbEngine/worksheet/dictation
// twins (bare leben/wohnen/arbeiten probed first, none separable:
// ich lebe/wohne/arbeite — checked first); numerals
// الألف والسبعة والأربعون (1047) definite kin (1046 definite +
// 1047 indefinite/السابع + siebenundachtzigtausendstes neighbours
// probed); copy نسخة كونية/cosmic copy bare+bracketed+definite new
// (نسخة عالمية/global copy already work), leading untouched;
// grammar الأكبر الخيارات probed failing + größte
// Wahlmöglichkeiten probed already working, swapped fresh German
// kin Wähle die größte Antwort aus den Optionen ->
// multiple_choice (الأصغر/kleinste neighbours already work),
// matching/true-false stay partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round142Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول المربوط المشدود المقيد';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول مربوط مشدود مقيد';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene angeschlossene festgebundene festgehaltene';

check('deadline: موعد التسليم النهائي adjective stack + المثبت/festgelegte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المقيد للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Festgehaltene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المثبت للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المثبت للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المثبت للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المثبت للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مثبت لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مثبت لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مثبت لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مثبت لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} festgelegte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} festgelegte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} festgelegte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Festgelegte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte festgelegte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige festgelegte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} festgelegte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … festgelegte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المثبت للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} festgelegte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible festgelegte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المثبت للتمارين يوم 31.02.2026 23:59`)),
    'impossible المثبت stack date rolled over');
});

check('game: مائة وثلاثة وتسعين/مائة وأربعة وتسعين إجابة/Festgelegt gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وواحد وتسعين إجابة صحيحة')?.score, 191);
  assert.equal(score('مائة واثنين وتسعين إجابة صحيحة')?.score, 192);
  assert.equal(score('مائة وثلاثة وتسعين إجابة صحيحة')?.score, 193,
    "'مائة وثلاثة وتسعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وتسعون إجابة صحيحة')?.score, 193);
  assert.equal(score('مائة وثلاث وتسعين إجابة صحيحة')?.score, 193);
  assert.equal(score('مائة وثلاث وتسعون إجابة صحيحة')?.score, 193);
  assert.equal(score('مائة وأربعة وتسعين إجابة صحيحة')?.score, 194);
  assert.equal(score('مائة وأربعة وتسعون إجابة صحيحة')?.score, 194);
  assert.equal(score('مائة وأربع وتسعين إجابة صحيحة')?.score, 194);
  assert.equal(score('مائة وأربع وتسعون إجابة صحيحة')?.score, 194);
  assert.equal(score('einhunderteinundneunzig richtige Antworten')?.score, 191);
  assert.equal(score('einhundertzweiundneunzig richtige Antworten')?.score, 192);
  assert.equal(score('einhundertdreiundneunzig richtige Antworten')?.score, 193);
  assert.equal(score('einhundertvierundneunzig richtige Antworten')?.score, 194);
  assert.equal(score('hundertunddreiundneunzig richtige Antworten')?.score, 193);
  assert.equal(score('hundertundvierundneunzig richtige Antworten')?.score, 194);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وسبع وعشرون دقيقة'), 13620);
  assert.equal(dur('مائتان وثمان وعشرون دقيقة'), 13680);
  assert.equal(dur('مائتان وثمانية وعشرون دقيقة'), 13680);
  assert.equal(dur('مائتان وثمان وعشرين دقيقة'), 13680);
  assert.equal(dur('مائتان وثمانية وعشرين دقيقة'), 13680);
  assert.equal(dur('مائتين وثمان وعشرون دقيقة'), 13680);
  assert.equal(dur('مائتين وثمانية وعشرين دقيقة'), 13680);
  assert.equal(dur('مائتان وتسع وعشرون دقيقة'), 13740);
  assert.equal(dur('مائتان وتسعة وعشرون دقيقة'), 13740);
  assert.equal(dur('مائتان وتسع وعشرين دقيقة'), 13740);
  assert.equal(dur('مائتان وتسعة وعشرين دقيقة'), 13740);
  assert.equal(dur('مائتان وثلاثون دقيقة'), 13800);
  assert.equal(dur('مائتان وثلاثين دقيقة'), 13800);
  assert.equal(dur('مائتين وثلاثون دقيقة'), 13800);
  assert.equal(dur('مائتين وثلاثين دقيقة'), 13800);
  assert.equal(dur('zweihundertsiebenundzwanzig Minuten'), 13620);
  assert.equal(dur('zweihundertachtundzwanzig Minuten'), 13680);
  assert.equal(dur('zweihundertundachtundzwanzig Minuten'), 13680);
  assert.equal(dur('zweihundertneunundzwanzig Minuten'), 13740);
  assert.equal(dur('zweihundertundneunundzwanzig Minuten'), 13740);
  assert.equal(dur('zweihundertdreißig Minuten'), 13800);
  assert.equal(dur('zweihundertunddreißig Minuten'), 13800);
  for (const p of ['Festgelegt gemacht du hast gewonnen', 'Festgelegt gemacht! Du hast gewonnen', 'Festgelegt gemacht, du hast bestanden', 'Festgelegt gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Festgelegt gemacht, du hast noch nicht gewonnen', 'Festgelegt gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Festgelegt gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Festgelegt gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وثمانين/سبعة وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وثمانين مليارا ونصف', 86500000000],
    ['سبعة وثمانين مليارا ونصف', 87500000000],
    ['سبعة وثمانون مليارا ونصف', 87500000000],
    ['سبع وثمانين مليارا ونصف', 87500000000],
    ['siebenundachtzigeinhalb Milliarden', 87500000000],
    ['سبعة وثمانين تريليونا', 87000000000000],
    ['سبعة وثمانون تريليونا', 87000000000000],
    ['siebenundachtzig Billionen', 87000000000000],
    ['٨٦٫٥ مليار', 86500000000],
    ['٨٧٫٥ مليار', 87500000000],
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

check('verbs: das neue schwierige Leben leben/die neue schwierige Wohnung wohnen/die neuen schwierigen Aufgaben arbeiten (bare probed)', () => {
  assert.equal(getVerbByInfinitive('leben')?.infinitive, 'leben');
  assert.equal(getVerbByInfinitive('wohnen')?.infinitive, 'wohnen');
  assert.equal(getVerbByInfinitive('arbeiten')?.infinitive, 'arbeiten');
  for (const [v, want] of [
    ['das neue schwierige Leben leben', 'leben'],
    ['ein neues schwieriges Leben leben', 'leben'],
    ['die neuen schwierigen Tage leben', 'leben'],
    ['die neue schwierige Wohnung wohnen', 'wohnen'],
    ['eine neue schwierige Wohnung wohnen', 'wohnen'],
    ['die neuen schwierigen Wohnungen wohnen', 'wohnen'],
    ['die neuen schwierigen Aufgaben arbeiten', 'arbeiten'],
    ['die neue schwierige Aufgabe arbeiten', 'arbeiten'],
    ['eine neue schwierige Aufgabe arbeiten', 'arbeiten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // leben/wohnen/arbeiten are not separable — ich lebe/wohne/arbeite.
  assert.equal(conjugateGermanVerb('das neue schwierige Leben leben')?.ich, 'lebe');
  assert.equal(conjugateGermanVerb('die neue schwierige Wohnung wohnen')?.ich, 'wohne');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Aufgaben arbeiten')?.ich, 'arbeite');
  assert.ok(searchVerbs('das neue schwierige Leben leben').some((v) => v.infinitive === 'leben'),
    "search 'das neue schwierige Leben leben' empty");
  assert.ok(searchVerbs('die neuen schwierigen Aufgaben arbeiten').some((v) => v.infinitive === 'arbeiten'),
    "search 'die neuen schwierigen Aufgaben arbeiten' empty");
});

check('worksheet numeral: الألف والسبعة والأربعون (1047) definite kin/الألف والستة والأربعون (1046) neighbour/siebenundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والخمسة والأربعون'), '1045');
  assert.equal(num('الألف والستة والأربعون'), '1046');
  assert.equal(num('الألف وسبعة وأربعون'), '1047');
  assert.equal(num('الألف وسبعة وأربعين'), '1047');
  assert.equal(num('الألف والسابع والأربعون'), '1047');
  assert.equal(num('sechsundachtzigtausendstes'), '86000.');
  assert.equal(num('الألف والسبعة والأربعون'), '1047', "'الألف والسبعة والأربعون' got no badge");
  assert.equal(num('الألف والسبعة والأربعين'), '1047');
  assert.equal(num('الألف والسبع والأربعون'), '1047');
  assert.equal(num('الألف والسبع والأربعين'), '1047');
  assert.equal(num('siebenundachtzigtausendster'), '87000.');
  assert.equal(num('siebenundachtzigtausendsten'), '87000.');
  assert.equal(num('siebenundachtzigtausendstem'), '87000.');
  assert.equal(num('siebenundachtzigtausendstes'), '87000.');
  assert.equal(num('سبعة وثمانين مليارا ونصف'), '87500000000');
  assert.equal(num('سبعة وثمانون مليارا ونصف'), '87500000000');
  assert.equal(num('siebenundachtzigeinhalb Milliarden'), '87500000000');
  assert.equal(num('سبعة وثمانين تريليونا'), '87000000000000');
  assert.equal(num('siebenundachtzig Billionen'), '87000000000000');
  assert.equal(num('٨٧٫٥ مليار'), '87500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة عالمية/global copy neighbours, نسخة كونية/cosmic copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة وطنية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة دولية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة عالمية'), 'Set');
  assert.equal(stripCopySuffix('Set national copy'), 'Set');
  assert.equal(stripCopySuffix('Set international copy'), 'Set');
  assert.equal(stripCopySuffix('Set global copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة كونية)'), 'Set');
  assert.equal(stripCopySuffix('Set [كونية]'), 'Set');
  assert.equal(stripCopySuffix('Set {كونية}'), 'Set');
  assert.equal(stripCopySuffix('Set «كونية»'), 'Set');
  assert.equal(stripCopySuffix('Set (cosmic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الكونية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة كونية'), 'Set');
  assert.equal(stripCopySuffix('Set - cosmic copy'), 'Set');
  assert.equal(stripCopySuffix('Cosmic Copy lernen'), 'Cosmic Copy lernen');
  assert.equal(stripCopySuffix('نسخة كونية Set'), 'نسخة كونية Set');
});

check('dictation deck: leben/wohnen/arbeiten two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'leben', arabic: 'يعيش' },
    { id: '2', german: 'das schwierige Leben leben', arabic: 'يعيش الحياة الصعبة' },
    { id: '3', german: 'das neue schwierige Leben leben', arabic: 'يعيش الحياة الجديدة الصعبة' },
    { id: '4', german: 'wohnen', arabic: 'يسكن' },
    { id: '5', german: 'die neue schwierige Wohnung wohnen', arabic: 'يسكن الشقة الجديدة الصعبة' },
    { id: '6', german: 'arbeiten', arabic: 'يعمل' },
    { id: '7', german: 'die neuen schwierigen Aufgaben arbeiten', arabic: 'يعمل على المهام الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['leben', 'wohnen', 'arbeiten'],
    'same word dealt again Leben/Wohnung/Aufgaben form');
});

check('grammar types: اختر الجواب الأكبر من بين الخيارات/Wähle die größte Antwort aus den Optionen (الأصغر/kleinste + größte/Wahlmöglichkeiten neighbours probed already working)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصغر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأكبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأكبر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأكبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأكبر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kleinste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die größte Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die größte Antwort aus den Optionen'), 'multiple_choice',
    'folded größte+Optionen alias broke');
  assert.equal(canonicalGrammarExerciseType('Waehle die größte Antwort aus den Wahlmoeglichkeiten'), null,
    'ö folded to oe');
  assert.equal(canonicalGrammarExerciseType('Waehle die kleinste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ö folded to oe: superseded by R161 folded alias');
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
