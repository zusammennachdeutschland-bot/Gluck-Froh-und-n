// Review23 ROUND138 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R137 (dedup vs R136+R137): deadline adjective stack +
// الموصول/angebundene permutations (+Übung/Hausaufgaben, impossible
// NaN; المتصل/verknüpfte neighbours already work); results
// مائة وخمسة وثمانين/مائة وستة وثمانين إجابة صحيحة (185-186) +
// German/durations 216-218/Angebunden gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 83.5B/83T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects die neuen schwierigen
// Wörter sagen/die neuen schwierigen Bücher zeigen/die neuen
// schwierigen Bücher schließen verbEngine/worksheet/dictation twins
// (bare sagen/zeigen/schließen already work, none separable: ich
// sage/zeige/schließe — checked first), ß not folded; numerals
// الألف والثلاثة والأربعون (1043) definite kin (1042 definite +
// 1043 indefinite/الثالث + dreiundachtzigtausendstes neighbours
// already work, probed); copy نسخة محلية/local copy
// bare+bracketed+definite new (نسخة إقليمية/regional copy already
// work), leading untouched; grammar اختر الجواب الأقرب من بين
// الخيارات kin (already works, probed)/Wähle die nächste Antwort
// aus den Wahlmöglichkeiten kin -> multiple_choice (الأوسع/weiteste
// neighbours already work), matching/true-false stay partials
// (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round138Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte';

check('deadline: موعد التسليم النهائي adjective stack + الموصول/angebundene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المتصل للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Verknüpfte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الموصول للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الموصول للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الموصول للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الموصول للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} موصول لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} موصول لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} موصول لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي موصول لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} angebundene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} angebundene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} angebundene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Angebundene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte angebundene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige angebundene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} angebundene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … angebundene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الموصول للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} angebundene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible angebundene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الموصول للتمارين يوم 31.02.2026 23:59`)),
    'impossible الموصول stack date rolled over');
});

check('game: مائة وخمسة وثمانين/مائة وستة وثمانين إجابة/Angebunden gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وثلاثة وثمانين إجابة صحيحة')?.score, 183);
  assert.equal(score('مائة وأربعة وثمانين إجابة صحيحة')?.score, 184);
  assert.equal(score('مائة وخمسة وثمانين إجابة صحيحة')?.score, 185,
    "'مائة وخمسة وثمانين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وثمانون إجابة صحيحة')?.score, 185);
  assert.equal(score('مائة وستة وثمانين إجابة صحيحة')?.score, 186);
  assert.equal(score('مائة وستة وثمانون إجابة صحيحة')?.score, 186);
  assert.equal(score('einhundertvierundachtzig richtige Antworten')?.score, 184);
  assert.equal(score('einhundertfünfundachtzig richtige Antworten')?.score, 185);
  assert.equal(score('einhundertsechsundachtzig richtige Antworten')?.score, 186);
  assert.equal(score('hundertundfünfundachtzig richtige Antworten')?.score, 185);
  assert.equal(score('hundertundsechsundachtzig richtige Antworten')?.score, 186);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وخمس عشرة دقيقة'), 12900);
  assert.equal(dur('مائتان وست عشرة دقيقة'), 12960);
  assert.equal(dur('مائتان وستة عشر دقيقة'), 12960);
  assert.equal(dur('مائتين وست عشرة دقيقة'), 12960);
  assert.equal(dur('مائتين وستة عشر دقيقة'), 12960);
  assert.equal(dur('مائتان وسبع عشرة دقيقة'), 13020);
  assert.equal(dur('مائتان وسبعة عشر دقيقة'), 13020);
  assert.equal(dur('مائتين وسبع عشرة دقيقة'), 13020);
  assert.equal(dur('مائتين وسبعة عشر دقيقة'), 13020);
  assert.equal(dur('مائتان وثماني عشرة دقيقة'), 13080);
  assert.equal(dur('مائتان وثمانية عشر دقيقة'), 13080);
  assert.equal(dur('مائتين وثماني عشرة دقيقة'), 13080);
  assert.equal(dur('مائتين وثمانية عشر دقيقة'), 13080);
  assert.equal(dur('zweihundertfünfzehn Minuten'), 12900);
  assert.equal(dur('zweihundertsechzehn Minuten'), 12960);
  assert.equal(dur('zweihundertundsechzehn Minuten'), 12960);
  assert.equal(dur('zweihundertsiebzehn Minuten'), 13020);
  assert.equal(dur('zweihundertundsiebzehn Minuten'), 13020);
  assert.equal(dur('zweihundertachtzehn Minuten'), 13080);
  assert.equal(dur('zweihundertundachtzehn Minuten'), 13080);
  for (const p of ['Angebunden gemacht du hast gewonnen', 'Angebunden gemacht! Du hast gewonnen', 'Angebunden gemacht, du hast bestanden', 'Angebunden gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Angebunden gemacht, du hast noch nicht gewonnen', 'Angebunden gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Angebunden gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Angebunden gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ثلاثة وثمانين/ثلاثة وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اثنين وثمانين مليارا ونصف', 82500000000],
    ['ثلاثة وثمانين مليارا ونصف', 83500000000],
    ['ثلاثة وثمانون مليارا ونصف', 83500000000],
    ['ثلاث وثمانين مليارا ونصف', 83500000000],
    ['dreiundachtzigeinhalb Milliarden', 83500000000],
    ['ثلاثة وثمانين تريليونا', 83000000000000],
    ['ثلاثة وثمانون تريليونا', 83000000000000],
    ['dreiundachtzig Billionen', 83000000000000],
    ['٨٢٫٥ مليار', 82500000000],
    ['٨٣٫٥ مليار', 83500000000],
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

check('verbs: die neuen schwierigen Wörter sagen/die neuen schwierigen Bücher zeigen/die neuen schwierigen Bücher schließen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('sagen')?.infinitive, 'sagen');
  assert.equal(getVerbByInfinitive('zeigen')?.infinitive, 'zeigen');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
  for (const [v, want] of [
    ['die neuen schwierigen Wörter sagen', 'sagen'],
    ['das neue schwierige Wort sagen', 'sagen'],
    ['ein neues schwieriges Wort sagen', 'sagen'],
    ['die neuen schwierigen Bücher zeigen', 'zeigen'],
    ['das neue schwierige Buch zeigen', 'zeigen'],
    ['ein neues schwieriges Buch zeigen', 'zeigen'],
    ['die neuen schwierigen Bücher schließen', 'schließen'],
    ['das neue schwierige Buch schließen', 'schließen'],
    ['ein neues schwieriges Buch schließen', 'schließen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // sagen/zeigen/schließen are not separable — ich sage/zeige/schließe.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter sagen')?.ich, 'sage');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bücher zeigen')?.ich, 'zeige');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bücher schließen')?.ich, 'schließe');
  assert.ok(searchVerbs('die neuen schwierigen Wörter sagen').some((v) => v.infinitive === 'sagen'),
    "search 'die neuen schwierigen Wörter sagen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Bücher schließen').some((v) => v.infinitive === 'schließen'),
    "search 'die neuen schwierigen Bücher schließen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والثلاثة والأربعون (1043) definite kin/الألف والاثنان والأربعون (1042) neighbour/dreiundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والأربعون'), '1040');
  assert.equal(num('الألف والواحد والأربعون'), '1041');
  assert.equal(num('الألف والاثنان والأربعون'), '1042');
  assert.equal(num('الألف وثلاثة وأربعون'), '1043');
  assert.equal(num('الألف وثلاثة وأربعين'), '1043');
  assert.equal(num('الألف والثالث والأربعون'), '1043');
  assert.equal(num('zweiundachtzigtausendstes'), '82000.');
  assert.equal(num('الألف والثلاثة والأربعون'), '1043', "'الألف والثلاثة والأربعون' got no badge");
  assert.equal(num('الألف والثلاثة والأربعين'), '1043');
  assert.equal(num('الألف والثلاث والأربعون'), '1043');
  assert.equal(num('الألف والثلاث والأربعين'), '1043');
  assert.equal(num('dreiundachtzigtausendster'), '83000.');
  assert.equal(num('dreiundachtzigtausendsten'), '83000.');
  assert.equal(num('dreiundachtzigtausendstem'), '83000.');
  assert.equal(num('dreiundachtzigtausendstes'), '83000.');
  assert.equal(num('ثلاثة وثمانين مليارا ونصف'), '83500000000');
  assert.equal(num('ثلاثة وثمانون مليارا ونصف'), '83500000000');
  assert.equal(num('dreiundachtzigeinhalb Milliarden'), '83500000000');
  assert.equal(num('ثلاثة وثمانين تريليونا'), '83000000000000');
  assert.equal(num('dreiundachtzig Billionen'), '83000000000000');
  assert.equal(num('٨٣٫٥ مليار'), '83500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة إقليمية/regional copy neighbours, نسخة محلية/local copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة بلدية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إقليمية'), 'Set');
  assert.equal(stripCopySuffix('Set municipal copy'), 'Set');
  assert.equal(stripCopySuffix('Set regional copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة محلية'), 'Set');
  assert.equal(stripCopySuffix('Set local copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة محلية)'), 'Set');
  assert.equal(stripCopySuffix('Set [محلية]'), 'Set');
  assert.equal(stripCopySuffix('Set {محلية}'), 'Set');
  assert.equal(stripCopySuffix('Set «محلية»'), 'Set');
  assert.equal(stripCopySuffix('Set (local copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المحلية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة محلية'), 'Set');
  assert.equal(stripCopySuffix('Set - local copy'), 'Set');
  assert.equal(stripCopySuffix('Local Copy lernen'), 'Local Copy lernen');
  assert.equal(stripCopySuffix('نسخة محلية Set'), 'نسخة محلية Set');
});

check('dictation deck: sagen/zeigen/schließen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'sagen', arabic: 'يقول' },
    { id: '2', german: 'die schwierigen Wörter sagen', arabic: 'يقول الكلمات الصعبة' },
    { id: '3', german: 'die neuen schwierigen Wörter sagen', arabic: 'يقول الكلمات الجديدة الصعبة' },
    { id: '4', german: 'zeigen', arabic: 'يعرض' },
    { id: '5', german: 'die neuen schwierigen Bücher zeigen', arabic: 'يعرض الكتب الجديدة الصعبة' },
    { id: '6', german: 'schließen', arabic: 'يغلق' },
    { id: '7', german: 'die neuen schwierigen Bücher schließen', arabic: 'يغلق الكتب الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['sagen', 'zeigen', 'schließen'],
    'same word dealt again Wörter/Bücher form');
});

check('grammar types: اختر الجواب الأقرب من بين الخيارات/Wähle die nächste Antwort aus den Wahlmöglichkeiten (الأوسع/weiteste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوسع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weiteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die naechste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ä/ö folded to ae/oe: superseded by R160 folded alias');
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
