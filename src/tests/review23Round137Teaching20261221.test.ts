// Review23 ROUND137 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R136 (dedup vs R135+R136): deadline adjective stack +
// المتصل/verknüpfte permutations (+Übung/Hausaufgaben, impossible
// NaN; المرتبط/verbundene neighbours already work); results
// مائة وثلاثة وثمانين/مائة وأربعة وثمانين إجابة صحيحة (183-184) +
// German/durations 213-215/Verknüpft gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 82.5B/82T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects die neuen schwierigen
// Bücher bringen/die neuen schwierigen Bücher holen/die neuen
// schwierigen Wörter suchen verbEngine/worksheet/dictation twins
// (bare bringen/holen/suchen already work, none separable: ich
// bringe/hole/suche — checked first), ß not folded; numerals
// الألف والاثنان والأربعون (1042) definite-swap (1041 definite
// الواحد/الحادي + 1042 indefinite/الثاني + zweiundachtzigtausendstes
// neighbours already work, probed and swapped); copy نسخة
// إقليمية/regional copy bare+bracketed+definite new (نسخة
// بلدية/municipal copy already work), leading untouched; grammar
// اختر الجواب الأوسع من بين الخيارات kin/Wähle die weiteste Antwort
// aus den Wahlmöglichkeiten kin -> multiple_choice (الأضيق/engste
// neighbours already work), matching/true-false stay partials
// (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round137Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende';

check('deadline: موعد التسليم النهائي adjective stack + المتصل/verknüpfte permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المرتبط للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} verbundene Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المرتبط للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Verbundene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المتصل للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المتصل للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المتصل للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المتصل للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} متصل لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} متصل لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} متصل لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي متصل لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} verknüpfte Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} verknüpfte Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} verknüpfte Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Verknüpfte allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte verknüpfte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige verknüpfte Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} verknüpfte Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … verknüpfte Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المتصل للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} verknüpfte Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible verknüpfte date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المتصل للتمارين يوم 31.02.2026 23:59`)),
    'impossible المتصل stack date rolled over');
});

check('game: مائة وثلاثة وثمانين/مائة وأربعة وثمانين إجابة/Verknüpft gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وواحد وثمانين إجابة صحيحة')?.score, 181);
  assert.equal(score('مائة واثنين وثمانين إجابة صحيحة')?.score, 182);
  assert.equal(score('مائة وثلاثة وثمانين إجابة صحيحة')?.score, 183,
    "'مائة وثلاثة وثمانين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وثمانون إجابة صحيحة')?.score, 183);
  assert.equal(score('مائة وأربعة وثمانين إجابة صحيحة')?.score, 184);
  assert.equal(score('مائة وأربعة وثمانون إجابة صحيحة')?.score, 184);
  assert.equal(score('einhundertzweiundachtzig richtige Antworten')?.score, 182);
  assert.equal(score('einhundertdreiundachtzig richtige Antworten')?.score, 183);
  assert.equal(score('einhundertvierundachtzig richtige Antworten')?.score, 184);
  assert.equal(score('hundertunddreiundachtzig richtige Antworten')?.score, 183);
  assert.equal(score('hundertundvierundachtzig richtige Antworten')?.score, 184);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان واثنتا عشرة دقيقة'), 12720);
  assert.equal(dur('مائتان وثلاث عشرة دقيقة'), 12780);
  assert.equal(dur('مائتان وثلاثة عشر دقيقة'), 12780);
  assert.equal(dur('مائتين وثلاث عشرة دقيقة'), 12780);
  assert.equal(dur('مائتين وثلاثة عشر دقيقة'), 12780);
  assert.equal(dur('مائتان وأربع عشرة دقيقة'), 12840);
  assert.equal(dur('مائتان وأربعة عشر دقيقة'), 12840);
  assert.equal(dur('مائتين وأربع عشرة دقيقة'), 12840);
  assert.equal(dur('مائتين وأربعة عشر دقيقة'), 12840);
  assert.equal(dur('مائتان وخمس عشرة دقيقة'), 12900);
  assert.equal(dur('مائتان وخمسة عشر دقيقة'), 12900);
  assert.equal(dur('مائتين وخمس عشرة دقيقة'), 12900);
  assert.equal(dur('مائتين وخمسة عشر دقيقة'), 12900);
  assert.equal(dur('zweihundertzwölf Minuten'), 12720);
  assert.equal(dur('zweihundertdreizehn Minuten'), 12780);
  assert.equal(dur('zweihundertunddreizehn Minuten'), 12780);
  assert.equal(dur('zweihundertvierzehn Minuten'), 12840);
  assert.equal(dur('zweihundertundvierzehn Minuten'), 12840);
  assert.equal(dur('zweihundertfünfzehn Minuten'), 12900);
  assert.equal(dur('zweihundertundfünfzehn Minuten'), 12900);
  for (const p of ['Verknüpft gemacht du hast gewonnen', 'Verknüpft gemacht! Du hast gewonnen', 'Verknüpft gemacht, du hast bestanden', 'Verknüpft gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Verknüpft gemacht, du hast noch nicht gewonnen', 'Verknüpft gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Verknüpft gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Verknüpft gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اثنين وثمانين/اثنان وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['واحد وثمانين مليارا ونصف', 81500000000],
    ['اثنين وثمانين مليارا ونصف', 82500000000],
    ['اثنان وثمانون مليارا ونصف', 82500000000],
    ['اثنتين وثمانين مليارا ونصف', 82500000000],
    ['zweiundachtzigeinhalb Milliarden', 82500000000],
    ['اثنين وثمانين تريليونا', 82000000000000],
    ['اثنان وثمانون تريليونا', 82000000000000],
    ['zweiundachtzig Billionen', 82000000000000],
    ['٨١٫٥ مليار', 81500000000],
    ['٨٢٫٥ مليار', 82500000000],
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

check('verbs: die neuen schwierigen Bücher bringen/die neuen schwierigen Bücher holen/die neuen schwierigen Wörter suchen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('bringen')?.infinitive, 'bringen');
  assert.equal(getVerbByInfinitive('holen')?.infinitive, 'holen');
  assert.equal(getVerbByInfinitive('suchen')?.infinitive, 'suchen');
  for (const [v, want] of [
    ['die neuen schwierigen Bücher bringen', 'bringen'],
    ['das neue schwierige Buch bringen', 'bringen'],
    ['ein neues schwieriges Buch bringen', 'bringen'],
    ['die neuen schwierigen Bücher holen', 'holen'],
    ['das neue schwierige Buch holen', 'holen'],
    ['ein neues schwieriges Buch holen', 'holen'],
    ['die neuen schwierigen Wörter suchen', 'suchen'],
    ['das neue schwierige Wort suchen', 'suchen'],
    ['ein neues schwieriges Wort suchen', 'suchen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // bringen/holen/suchen are not separable — ich bringe/hole/suche.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bücher bringen')?.ich, 'bringe');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bücher holen')?.ich, 'hole');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter suchen')?.ich, 'suche');
  assert.ok(searchVerbs('die neuen schwierigen Bücher bringen').some((v) => v.infinitive === 'bringen'),
    "search 'die neuen schwierigen Bücher bringen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Wörter suchen').some((v) => v.infinitive === 'suchen'),
    "search 'die neuen schwierigen Wörter suchen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والاثنان والأربعون (1042) definite-swap/الألف والواحد والأربعون (1041) neighbour/zweiundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والتسعة والثلاثون'), '1039');
  assert.equal(num('الألف والأربعون'), '1040');
  assert.equal(num('الألف وواحد وأربعون'), '1041');
  assert.equal(num('الألف والواحد والأربعون'), '1041');
  assert.equal(num('الألف والحادي والأربعون'), '1041');
  assert.equal(num('الألف واثنان وأربعون'), '1042');
  assert.equal(num('الألف واثنين وأربعين'), '1042');
  assert.equal(num('الألف والثاني والأربعون'), '1042');
  assert.equal(num('einundachtzigtausendstes'), '81000.');
  assert.equal(num('الألف والاثنان والأربعون'), '1042', "'الألف والاثنان والأربعون' got no badge");
  assert.equal(num('الألف والاثنان والأربعين'), '1042');
  assert.equal(num('الألف والاثنين والأربعين'), '1042');
  assert.equal(num('الألف والاثنتان والأربعون'), '1042');
  assert.equal(num('الألف والاثنتين والأربعين'), '1042');
  assert.equal(num('zweiundachtzigtausendster'), '82000.');
  assert.equal(num('zweiundachtzigtausendsten'), '82000.');
  assert.equal(num('zweiundachtzigtausendstem'), '82000.');
  assert.equal(num('zweiundachtzigtausendstes'), '82000.');
  assert.equal(num('اثنين وثمانين مليارا ونصف'), '82500000000');
  assert.equal(num('اثنان وثمانون مليارا ونصف'), '82500000000');
  assert.equal(num('zweiundachtzigeinhalb Milliarden'), '82500000000');
  assert.equal(num('اثنين وثمانين تريليونا'), '82000000000000');
  assert.equal(num('zweiundachtzig Billionen'), '82000000000000');
  assert.equal(num('٨٢٫٥ مليار'), '82500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة بلدية/municipal copy neighbours, نسخة إقليمية/regional copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة وزارية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بلدية'), 'Set');
  assert.equal(stripCopySuffix('Set ministerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set municipal copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إقليمية'), 'Set');
  assert.equal(stripCopySuffix('Set regional copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة إقليمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [إقليمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {إقليمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «إقليمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (regional copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الإقليمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة إقليمية'), 'Set');
  assert.equal(stripCopySuffix('Set - regional copy'), 'Set');
  assert.equal(stripCopySuffix('Regional Copy lernen'), 'Regional Copy lernen');
  assert.equal(stripCopySuffix('نسخة إقليمية Set'), 'نسخة إقليمية Set');
});

check('dictation deck: bringen/holen/suchen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'bringen', arabic: 'يحضر' },
    { id: '2', german: 'die schwierigen Bücher bringen', arabic: 'يحضر الكتب الصعبة' },
    { id: '3', german: 'die neuen schwierigen Bücher bringen', arabic: 'يحضر الكتب الجديدة الصعبة' },
    { id: '4', german: 'holen', arabic: 'يجلب' },
    { id: '5', german: 'die neuen schwierigen Bücher holen', arabic: 'يجلب الكتب الجديدة الصعبة' },
    { id: '6', german: 'suchen', arabic: 'يبحث عن' },
    { id: '7', german: 'die neuen schwierigen Wörter suchen', arabic: 'يبحث عن الكلمات الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['bringen', 'holen', 'suchen'],
    'same word dealt again Bücher/Wörter form');
});

check('grammar types: اختر الجواب الأوسع من بين الخيارات/Wähle die weiteste Antwort aus den Wahlmöglichkeiten (الأضيق/engste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفتح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوسع من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوسع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوسع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوسع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوسع من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die engste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die weiteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die weiteste Antwort aus den Wahlmoeglichkeiten'), null,
    'ä/ö folded to ae/oe');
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
