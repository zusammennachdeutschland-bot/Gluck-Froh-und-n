// Review23 ROUND139 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R138 (dedup vs R137+R138): deadline adjective stack +
// المربوط/angeschlossene permutations (+Übung/Hausaufgaben, impossible
// NaN; الموصول/angebundene neighbours already work); results
// مائة وسبعة وثمانين/مائة وثمانية وثمانين إجابة صحيحة (187-188) +
// German/durations 219-221/Angeschlossen gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters 84.5B/84T +
// German/Arabic-Indic decimal across every duplicated parser
// (caps kept); verbs two-adjective objects die neuen schwierigen
// Übungen beginnen/die neuen schwierigen Spiele verlieren/die neuen
// schwierigen Bücher halten verbEngine/worksheet/dictation twins
// (bare beginnen/verlieren/halten already work, none separable: ich
// beginne/verliere/halte — checked first); numerals
// الألف والأربعة والأربعون (1044) definite kin (1043 definite +
// 1044 indefinite/الرابع + vierundachtzigtausendstes neighbours
// already work, probed); copy نسخة وطنية/national copy
// bare+bracketed+definite new (نسخة محلية/local copy already
// work), leading untouched; grammar اختر الجواب الأبعد من بين
// الخيارات kin (already works, probed)/Wähle die fernste Antwort
// aus den Optionen kin -> multiple_choice (الأقرب/nächste and
// fernste+Wahlmöglichkeiten neighbours already work, probed),
// matching/true-false stay partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round139Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط المنضم المنتسب المنتمي المتعلق المرتبط المتصل الموصول';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط منضم منتسب منتمي متعلق مرتبط متصل موصول';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte beitretende angehörende zugehörende dazugehörende verbundene verknüpfte angebundene';

check('deadline: موعد التسليم النهائي adjective stack + المربوط/angeschlossene permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الموصول للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Angebundene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المربوط للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المربوط للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المربوط للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المربوط للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مربوط لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مربوط لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مربوط لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مربوط لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} angeschlossene Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} angeschlossene Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} angeschlossene Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Angeschlossene allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte angeschlossene Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige angeschlossene Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} angeschlossene Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … angeschlossene Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المربوط للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} angeschlossene Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible angeschlossene date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المربوط للتمارين يوم 31.02.2026 23:59`)),
    'impossible المربوط stack date rolled over');
});

check('game: مائة وسبعة وثمانين/مائة وثمانية وثمانين إجابة/Angeschlossen gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وخمسة وثمانين إجابة صحيحة')?.score, 185);
  assert.equal(score('مائة وستة وثمانين إجابة صحيحة')?.score, 186);
  assert.equal(score('مائة وسبعة وثمانين إجابة صحيحة')?.score, 187,
    "'مائة وسبعة وثمانين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وثمانون إجابة صحيحة')?.score, 187);
  assert.equal(score('مائة وثمانية وثمانين إجابة صحيحة')?.score, 188);
  assert.equal(score('مائة وثمانية وثمانون إجابة صحيحة')?.score, 188);
  assert.equal(score('einhundertsechsundachtzig richtige Antworten')?.score, 186);
  assert.equal(score('einhundertsiebenundachtzig richtige Antworten')?.score, 187);
  assert.equal(score('einhundertachtundachtzig richtige Antworten')?.score, 188);
  assert.equal(score('hundertundsiebenundachtzig richtige Antworten')?.score, 187);
  assert.equal(score('hundertundachtundachtzig richtige Antworten')?.score, 188);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائتان وثماني عشرة دقيقة'), 13080);
  assert.equal(dur('مائتان وتسع عشرة دقيقة'), 13140);
  assert.equal(dur('مائتان وتسعة عشر دقيقة'), 13140);
  assert.equal(dur('مائتين وتسع عشرة دقيقة'), 13140);
  assert.equal(dur('مائتين وتسعة عشر دقيقة'), 13140);
  assert.equal(dur('مائتان وعشرون دقيقة'), 13200);
  assert.equal(dur('مائتان وعشرين دقيقة'), 13200);
  assert.equal(dur('مائتين وعشرون دقيقة'), 13200);
  assert.equal(dur('مائتين وعشرين دقيقة'), 13200);
  assert.equal(dur('مائتان وواحدة وعشرون دقيقة'), 13260);
  assert.equal(dur('مائتان وواحد وعشرون دقيقة'), 13260);
  assert.equal(dur('مائتان وواحدة وعشرين دقيقة'), 13260);
  assert.equal(dur('مائتان وواحد وعشرين دقيقة'), 13260);
  assert.equal(dur('مائتين وواحدة وعشرون دقيقة'), 13260);
  assert.equal(dur('مائتين وواحد وعشرين دقيقة'), 13260);
  assert.equal(dur('zweihundertachtzehn Minuten'), 13080);
  assert.equal(dur('zweihundertneunzehn Minuten'), 13140);
  assert.equal(dur('zweihundertundneunzehn Minuten'), 13140);
  assert.equal(dur('zweihundertzwanzig Minuten'), 13200);
  assert.equal(dur('zweihundertundzwanzig Minuten'), 13200);
  assert.equal(dur('zweihunderteinundzwanzig Minuten'), 13260);
  assert.equal(dur('zweihundertundeinundzwanzig Minuten'), 13260);
  for (const p of ['Angeschlossen gemacht du hast gewonnen', 'Angeschlossen gemacht! Du hast gewonnen', 'Angeschlossen gemacht, du hast bestanden', 'Angeschlossen gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Angeschlossen gemacht, du hast noch nicht gewonnen', 'Angeschlossen gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Angeschlossen gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Angeschlossen gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وثمانين/أربعة وثمانون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثلاثة وثمانين مليارا ونصف', 83500000000],
    ['أربعة وثمانين مليارا ونصف', 84500000000],
    ['أربعة وثمانون مليارا ونصف', 84500000000],
    ['أربع وثمانين مليارا ونصف', 84500000000],
    ['vierundachtzigeinhalb Milliarden', 84500000000],
    ['أربعة وثمانين تريليونا', 84000000000000],
    ['أربعة وثمانون تريليونا', 84000000000000],
    ['vierundachtzig Billionen', 84000000000000],
    ['٨٣٫٥ مليار', 83500000000],
    ['٨٤٫٥ مليار', 84500000000],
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

check('verbs: die neuen schwierigen Übungen beginnen/die neuen schwierigen Spiele verlieren/die neuen schwierigen Bücher halten (bare already work)', () => {
  assert.equal(getVerbByInfinitive('beginnen')?.infinitive, 'beginnen');
  assert.equal(getVerbByInfinitive('verlieren')?.infinitive, 'verlieren');
  assert.equal(getVerbByInfinitive('halten')?.infinitive, 'halten');
  for (const [v, want] of [
    ['die neuen schwierigen Übungen beginnen', 'beginnen'],
    ['das neue schwierige Spiel beginnen', 'beginnen'],
    ['ein neues schwieriges Spiel beginnen', 'beginnen'],
    ['die neuen schwierigen Spiele verlieren', 'verlieren'],
    ['das neue schwierige Spiel verlieren', 'verlieren'],
    ['ein neues schwieriges Spiel verlieren', 'verlieren'],
    ['die neuen schwierigen Bücher halten', 'halten'],
    ['das neue schwierige Buch halten', 'halten'],
    ['ein neues schwieriges Buch halten', 'halten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  // beginnen/verlieren/halten are not separable — ich beginne/verliere/halte.
  assert.equal(conjugateGermanVerb('die neuen schwierigen Übungen beginnen')?.ich, 'beginne');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Spiele verlieren')?.ich, 'verliere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Bücher halten')?.ich, 'halte');
  assert.ok(searchVerbs('die neuen schwierigen Übungen beginnen').some((v) => v.infinitive === 'beginnen'),
    "search 'die neuen schwierigen Übungen beginnen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Bücher halten').some((v) => v.infinitive === 'halten'),
    "search 'die neuen schwierigen Bücher halten' empty");
});

check('worksheet numeral: الألف والأربعة والأربعون (1044) definite kin/الألف والثلاثة والأربعون (1043) neighbour/vierundachtzigtausendstes', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والاثنان والأربعون'), '1042');
  assert.equal(num('الألف والثلاثة والأربعون'), '1043');
  assert.equal(num('الألف وأربعة وأربعون'), '1044');
  assert.equal(num('الألف وأربعة وأربعين'), '1044');
  assert.equal(num('الألف والرابع والأربعون'), '1044');
  assert.equal(num('dreiundachtzigtausendstes'), '83000.');
  assert.equal(num('الألف والأربعة والأربعون'), '1044', "'الألف والأربعة والأربعون' got no badge");
  assert.equal(num('الألف والأربعة والأربعين'), '1044');
  assert.equal(num('الألف والأربع والأربعون'), '1044');
  assert.equal(num('الألف والأربع والأربعين'), '1044');
  assert.equal(num('vierundachtzigtausendster'), '84000.');
  assert.equal(num('vierundachtzigtausendsten'), '84000.');
  assert.equal(num('vierundachtzigtausendstem'), '84000.');
  assert.equal(num('vierundachtzigtausendstes'), '84000.');
  assert.equal(num('أربعة وثمانين مليارا ونصف'), '84500000000');
  assert.equal(num('أربعة وثمانون مليارا ونصف'), '84500000000');
  assert.equal(num('vierundachtzigeinhalb Milliarden'), '84500000000');
  assert.equal(num('أربعة وثمانين تريليونا'), '84000000000000');
  assert.equal(num('vierundachtzig Billionen'), '84000000000000');
  assert.equal(num('٨٤٫٥ مليار'), '84500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة محلية/local copy neighbours, نسخة وطنية/national copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة إقليمية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة محلية'), 'Set');
  assert.equal(stripCopySuffix('Set regional copy'), 'Set');
  assert.equal(stripCopySuffix('Set local copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة وطنية'), 'Set');
  assert.equal(stripCopySuffix('Set national copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة وطنية)'), 'Set');
  assert.equal(stripCopySuffix('Set [وطنية]'), 'Set');
  assert.equal(stripCopySuffix('Set {وطنية}'), 'Set');
  assert.equal(stripCopySuffix('Set «وطنية»'), 'Set');
  assert.equal(stripCopySuffix('Set (national copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الوطنية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة وطنية'), 'Set');
  assert.equal(stripCopySuffix('Set - national copy'), 'Set');
  assert.equal(stripCopySuffix('National Copy lernen'), 'National Copy lernen');
  assert.equal(stripCopySuffix('نسخة وطنية Set'), 'نسخة وطنية Set');
});

check('dictation deck: beginnen/verlieren/halten two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'beginnen', arabic: 'يبدأ' },
    { id: '2', german: 'die schwierigen Übungen beginnen', arabic: 'يبدأ التمارين الصعبة' },
    { id: '3', german: 'die neuen schwierigen Übungen beginnen', arabic: 'يبدأ التمارين الجديدة الصعبة' },
    { id: '4', german: 'verlieren', arabic: 'يخسر' },
    { id: '5', german: 'die neuen schwierigen Spiele verlieren', arabic: 'يخسر الألعاب الجديدة الصعبة' },
    { id: '6', german: 'halten', arabic: 'يمسك' },
    { id: '7', german: 'die neuen schwierigen Bücher halten', arabic: 'يمسك الكتب الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['beginnen', 'verlieren', 'halten'],
    'same word dealt again Übungen/Spiele/Bücher form');
});

check('grammar types: اختر الجواب الأبعد من بين الخيارات/Wähle die fernste Antwort aus den Optionen (الأقرب/nächste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوسع من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبعد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die fernste Antwort aus den Optionen'), 'multiple_choice',
    'ä folded to ae: superseded by R160 folded alias');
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
