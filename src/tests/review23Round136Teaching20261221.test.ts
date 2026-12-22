// Review23 ROUND136 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R135 (dedup vs R134+R135): deadline adjective stack +
// المرتبط/verbundene permutations (+Übung/Hausaufgaben, impossible
// NaN; المتعلق/dazugehörende neighbours already work); results
// مائة وواحد وثمانين/مائة واثنين وثمانين إجابة صحيحة (181-182) +
// German/durations 210-212/Verbunden gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 81.5B/81T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects die neuen schwierigen
// Sätze sprechen/die neuen schwierigen Fragen fragen/die neuen
// schwierigen Fragen antworten verbEngine/worksheet/dictation
// twins (bare sprechen/fragen/antworten already work, none
// separable: ich spreche/frage/antworte; schreiben/lesen/hören
// phrases probed already working, swapped out), ß not folded;
// numerals الألف والتسعة والثلاثون (1039) definite-swap (1039
// indefinite + الألف والأربعون 1040 + einundachtzigtausendstes
// neighbours already work); copy نسخة بلدية/municipal copy
// bare+bracketed+definite new (نسخة وزارية/ministerial copy
// already work), leading untouched; grammar اختر الجواب الأضيق
// من بين الخيارات kin/Wähle die engste Antwort aus den
// Wahlmöglichkeiten kin -> multiple_choice (الأفتح/schärfste
// neighbours already work), matching/true-false stay partials
// (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round136Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المرتبط/verbundene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي المتعلق للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Dazugehörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المرتبط للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المرتبط للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المرتبط للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المرتبط للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مرتبط لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مرتبط لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مرتبط لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مرتبط لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} verbundene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} verbundene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} verbundene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Verbundene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte verbundene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige verbundene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} verbundene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … verbundene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المرتبط للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} verbundene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible verbundene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المرتبط للتمارين يوم 31.02.2026 23:59`)),
    'impossible المرتبط stack date rolled over');
});

check('game: مائة وواحد وثمانين/مائة واثنين وثمانين إجابة/Verbunden gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتسعة وسبعين إجابة صحيحة')?.score, 179);
  assert.equal(score('مائة وثمانين إجابة صحيحة')?.score, 180);
  assert.equal(score('مائة وواحد وثمانين إجابة صحيحة')?.score, 181,
    "'مائة وواحد وثمانين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وواحد وثمانون إجابة صحيحة')?.score, 181);
  assert.equal(score('مائة واثنين وثمانين إجابة صحيحة')?.score, 182);
  assert.equal(score('مائة واثنان وثمانون إجابة صحيحة')?.score, 182);
  assert.equal(score('einhundertneunundsiebzig richtige Antworten')?.score, 179);
  assert.equal(score('einhunderteinundachtzig richtige Antworten')?.score, 181);
  assert.equal(score('einhundertzweiundachtzig richtige Antworten')?.score, 182);
  assert.equal(score('hundertundeinundachtzig richtige Antworten')?.score, 181);
  assert.equal(score('hundertundzweiundachtzig richtige Antworten')?.score, 182);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وتسع دقيقة'), 12540);
  assert.equal(dur('مائتان وعشر دقيقة'), 12600);
  assert.equal(dur('مائتان وعشرة دقيقة'), 12600);
  assert.equal(dur('مائتين وعشر دقيقة'), 12600);
  assert.equal(dur('مائتين وعشرة دقيقة'), 12600);
  assert.equal(dur('مائتان وإحدى عشرة دقيقة'), 12660);
  assert.equal(dur('مائتان وأحد عشر دقيقة'), 12660);
  assert.equal(dur('مائتين وإحدى عشرة دقيقة'), 12660);
  assert.equal(dur('مائتين وأحد عشر دقيقة'), 12660);
  assert.equal(dur('مائتان واثنتا عشرة دقيقة'), 12720);
  assert.equal(dur('مائتان واثنا عشر دقيقة'), 12720);
  assert.equal(dur('مائتين واثنتا عشرة دقيقة'), 12720);
  assert.equal(dur('مائتين واثنا عشر دقيقة'), 12720);
  assert.equal(dur('zweihundertneun Minuten'), 12540);
  assert.equal(dur('zweihundertzehn Minuten'), 12600);
  assert.equal(dur('zweihundertundzehn Minuten'), 12600);
  assert.equal(dur('zweihundertelf Minuten'), 12660);
  assert.equal(dur('zweihundertundelf Minuten'), 12660);
  assert.equal(dur('zweihundertzwölf Minuten'), 12720);
  assert.equal(dur('zweihundertundzwölf Minuten'), 12720);
  for (const p of ['Verbunden gemacht du hast gewonnen', 'Verbunden gemacht! Du hast gewonnen', 'Verbunden gemacht, du hast bestanden', 'Verbunden gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Verbunden gemacht, du hast noch nicht gewonnen', 'Verbunden gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Verbunden gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Verbunden gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: واحد وثمانين/واحد وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثمانين مليارا ونصف', 80500000000],
    ['واحد وثمانين مليارا ونصف', 81500000000],
    ['واحد وثمانون مليارا ونصف', 81500000000],
    ['إحدى وثمانين مليارا ونصف', 81500000000],
    ['einundachtzigeinhalb Milliarden', 81500000000],
    ['واحد وثمانين تريليونا', 81000000000000],
    ['واحد وثمانون تريليونا', 81000000000000],
    ['einundachtzig Billionen', 81000000000000],
    ['٨٠٫٥ مليار', 80500000000],
    ['٨١٫٥ مليار', 81500000000],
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

check('verbs: die neuen schwierigen Sätze sprechen/die neuen schwierigen Fragen fragen/die neuen schwierigen Fragen antworten (bare already work)', () => {
  assert.equal(getVerbByInfinitive('sprechen')?.infinitive, 'sprechen');
  assert.equal(getVerbByInfinitive('fragen')?.infinitive, 'fragen');
  assert.equal(getVerbByInfinitive('antworten')?.infinitive, 'antworten');
  for (const [v, want] of [
    ['die neuen schwierigen Sätze sprechen', 'sprechen'],
    ['der neue schwierige Satz sprechen', 'sprechen'],
    ['einen neuen schwierigen Satz sprechen', 'sprechen'],
    ['die neuen schwierigen Fragen fragen', 'fragen'],
    ['die neue schwierige Frage fragen', 'fragen'],
    ['eine neue schwierige Frage fragen', 'fragen'],
    ['die neuen schwierigen Fragen antworten', 'antworten'],
    ['die neue schwierige Frage antworten', 'antworten'],
    ['eine neue schwierige Frage antworten', 'antworten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // sprechen/fragen/antworten are not separable — ich spreche/frage/antworte.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Sätze sprechen')?.ich, 'spreche');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Fragen fragen')?.ich, 'frage');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Fragen antworten')?.ich, 'antworte');
  assert.ok(searchVerbs('die neuen schwierigen Sätze sprechen').some((v) => v.infinitive === 'sprechen'),
    "search 'die neuen schwierigen Sätze sprechen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Fragen antworten').some((v) => v.infinitive === 'antworten'),
    "search 'die neuen schwierigen Fragen antworten' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف والتسعة والثلاثون (1039) definite-swap/الألف والأربعون (1040) neighbour/einundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والسبعة والثلاثون'), '1037');
  assert.equal(num('الألف والثمانية والثلاثون'), '1038');
  assert.equal(num('الألف وتسعة وثلاثون'), '1039');
  assert.equal(num('الألف وتسع وثلاثون'), '1039');
  assert.equal(num('الألف والتاسع والثلاثون'), '1039');
  assert.equal(num('الألف وأربعون'), '1040');
  assert.equal(num('الألف والأربعون'), '1040');
  assert.equal(num('الألف والأربعين'), '1040');
  assert.equal(num('achtzigtausendstes'), '80000.');
  assert.equal(num('الألف والتسعة والثلاثون'), '1039', "'الألف والتسعة والثلاثون' got no badge");
  assert.equal(num('الألف والتسعة والثلاثين'), '1039');
  assert.equal(num('الألف والتسع والثلاثون'), '1039');
  assert.equal(num('الألف والتسع والثلاثين'), '1039');
  assert.equal(num('einundachtzigtausendster'), '81000.');
  assert.equal(num('einundachtzigtausendsten'), '81000.');
  assert.equal(num('einundachtzigtausendstem'), '81000.');
  assert.equal(num('einundachtzigtausendstes'), '81000.');
  assert.equal(num('واحد وثمانين مليارا ونصف'), '81500000000');
  assert.equal(num('واحد وثمانون مليارا ونصف'), '81500000000');
  assert.equal(num('einundachtzigeinhalb Milliarden'), '81500000000');
  assert.equal(num('واحد وثمانين تريليونا'), '81000000000000');
  assert.equal(num('einundachtzig Billionen'), '81000000000000');
  assert.equal(num('٨١٫٥ مليار'), '81500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة وزارية/ministerial copy neighbours, نسخة بلدية/municipal copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة حكومية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة وزارية'), 'Set');
  assert.equal(stripCopySuffix('Set governmental copy'), 'Set');
  assert.equal(stripCopySuffix('Set ministerial copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة بلدية'), 'Set');
  assert.equal(stripCopySuffix('Set municipal copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة بلدية)'), 'Set');
  assert.equal(stripCopySuffix('Set [بلدية]'), 'Set');
  assert.equal(stripCopySuffix('Set {بلدية}'), 'Set');
  assert.equal(stripCopySuffix('Set «بلدية»'), 'Set');
  assert.equal(stripCopySuffix('Set (municipal copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة البلدية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة بلدية'), 'Set');
  assert.equal(stripCopySuffix('Set - municipal copy'), 'Set');
  assert.equal(stripCopySuffix('Municipal Copy lernen'), 'Municipal Copy lernen');
  assert.equal(stripCopySuffix('نسخة بلدية Set'), 'نسخة بلدية Set');
});

check('dictation deck: sprechen/fragen/antworten two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'sprechen', arabic: 'يتحدث' },
    { id: '2', german: 'die schwierigen Sätze sprechen', arabic: 'يتحدث بالجمل الصعبة' },
    { id: '3', german: 'die neuen schwierigen Sätze sprechen', arabic: 'يتحدث بالجمل الجديدة الصعبة' },
    { id: '4', german: 'fragen', arabic: 'يسأل' },
    { id: '5', german: 'die neuen schwierigen Fragen fragen', arabic: 'يسأل الأسئلة الجديدة الصعبة' },
    { id: '6', german: 'antworten', arabic: 'يجيب' },
    { id: '7', german: 'die neuen schwierigen Fragen antworten', arabic: 'يجيب عن الأسئلة الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['sprechen', 'fragen', 'antworten'],
    'same word dealt again Sätze/Fragen form');
});

check('grammar types: اختر الجواب الأضيق من بين الخيارات/Wähle die engste Antwort aus den Wahlmöglichkeiten (الأفتح/schärfste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعمق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأفتح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضيق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضيق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأضيق من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schärfste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die engste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die engste Antwort aus den Wahlmoeglichkeiten'), null,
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
