// Review23 ROUND113 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R112: deadline adjective stack + الممتع/unterhaltsame
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وخمسة وتلاتين/مائة وستة وتلاتين إجابة صحيحة (135-136) +
// German/durations 141-143/Zauberhaft gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters تمانية وخمسين
// مليارا ونصف 58.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion notieren/die neuen schwierigen
// Wörter unterstreichen/die alten schwierigen Fragen beantworten
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والثالث والتسعون (+994)/achtundfünfzigtausendsten
// neighbour; copy نسخة سحابية/cloud copy bare+bracketed
// stripped, leading untouched; dictation twins
// notieren/unterstreichen/beantworten once; grammar اختر الجواب
// الأصفى/الأطيب من بين الخيارات kin/Wähle die gütigste/sanfteste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round113Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende';

check('deadline: موعد التسليم النهائي adjective stack + الممتع/unterhaltsame permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} الممتع للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الممتع للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} الممتع للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي الممتع للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} ممتع لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} ممتع لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} ممتع لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي ممتع لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} unterhaltsame Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} unterhaltsame Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} unterhaltsame Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Unterhaltsame allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte unterhaltsame Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige unterhaltsame Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} unterhaltsame Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … unterhaltsame Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} الممتع للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} unterhaltsame Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible unterhaltsame date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} الممتع للتمارين يوم 31.02.2026 23:59`)),
    'impossible الممتع stack date rolled over');
});

check('game: مائة وخمسة وتلاتين/مائة وستة وتلاتين إجابة/Zauberhaft gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعة وتلاتين إجابة صحيحة')?.score, 134);
  assert.equal(score('مائة وخمسة وتلاتين إجابة صحيحة')?.score, 135,
    "'مائة وخمسة وتلاتين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمسة وثلاثين إجابة صحيحة')?.score, 135);
  assert.equal(score('مائة وخمسة وثلاثون إجابة صحيحة')?.score, 135);
  assert.equal(score('مائة وستة وتلاتين إجابة صحيحة')?.score, 136);
  assert.equal(score('مائة وستة وثلاثين إجابة صحيحة')?.score, 136);
  assert.equal(score('مائة وستة وثلاثون إجابة صحيحة')?.score, 136);
  assert.equal(score('einhundertvierunddreißig richtige Antworten')?.score, 134);
  assert.equal(score('einhundertfünfunddreißig richtige Antworten')?.score, 135);
  assert.equal(score('einhundertsechsunddreißig richtige Antworten')?.score, 136);
  assert.equal(score('hundertundfünfunddreißig richtige Antworten')?.score, 135);
  assert.equal(score('hundertundsechsunddreißig richtige Antworten')?.score, 136);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وأربعين دقيقة'), 8400);
  assert.equal(dur('مائة وواحد وأربعين دقيقة'), 8460);
  assert.equal(dur('مائة وواحد وأربعون دقيقة'), 8460);
  assert.equal(dur('مائة واتنين وأربعين دقيقة'), 8520);
  assert.equal(dur('مائة واثنين وأربعين دقيقة'), 8520);
  assert.equal(dur('مائة واثنان وأربعون دقيقة'), 8520);
  assert.equal(dur('مائة وتلاتة وأربعين دقيقة'), 8580);
  assert.equal(dur('مائة وثلاثة وأربعين دقيقة'), 8580);
  assert.equal(dur('مائة وثلاثة وأربعون دقيقة'), 8580);
  assert.equal(dur('einhundertvierzig Minuten'), 8400);
  assert.equal(dur('einhunderteinundvierzig Minuten'), 8460);
  assert.equal(dur('einhundertzweiundvierzig Minuten'), 8520);
  assert.equal(dur('einhundertdreiundvierzig Minuten'), 8580);
  for (const p of ['Zauberhaft gemacht du hast gewonnen', 'Zauberhaft gemacht! Du hast gewonnen', 'Zauberhaft gemacht, du hast bestanden', 'Zauberhaft gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Zauberhaft gemacht, du hast noch nicht gewonnen', 'Zauberhaft gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Zauberhaft gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Zauberhaft gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تمانية وخمسين/ثمانية وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['سبعة وخمسين مليارا ونصف', 57500000000],
    ['تمانية وخمسين مليارا ونصف', 58500000000],
    ['ثمانية وخمسين مليارا ونصف', 58500000000],
    ['ثمانية وخمسون مليارا ونصف', 58500000000],
    ['achtundfünfzigeinhalb Milliarden', 58500000000],
    ['تمانية وخمسين تريليونا', 58000000000000],
    ['ثمانية وخمسون تريليونا', 58000000000000],
    ['achtundfünfzig Billionen', 58000000000000],
    ['٥٧٫٥ مليار', 57500000000],
    ['٥٨٫٥ مليار', 58500000000],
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

check('verbs: die lange schwierige Lektion notieren/die neuen schwierigen Wörter unterstreichen/die alten schwierigen Fragen beantworten', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Sätze markieren')?.infinitive, 'markieren');
  for (const [v, want] of [
    ['die lange schwierige Lektion notieren', 'notieren'],
    ['eine lange schwierige Lektion notieren', 'notieren'],
    ['die neuen schwierigen Wörter unterstreichen', 'unterstreichen'],
    ['das neue schwierige Wort unterstreichen', 'unterstreichen'],
    ['ein neues schwieriges Wort unterstreichen', 'unterstreichen'],
    ['die alten schwierigen Fragen beantworten', 'beantworten'],
    ['die alte schwierige Frage beantworten', 'beantworten'],
    ['eine alte schwierige Frage beantworten', 'beantworten'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion notieren')?.ich, 'notiere');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter unterstreichen')?.ich, 'unterstreiche');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen beantworten')?.ich, 'beantworte');
  assert.ok(searchVerbs('die lange schwierige Lektion notieren').some((v) => v.infinitive === 'notieren'),
    "search 'die lange schwierige Lektion notieren' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen beantworten').some((v) => v.infinitive === 'beantworten'),
    "search 'die alten schwierigen Fragen beantworten' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثالث والتسعون (+994)/achtundfünfzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثاني والتسعون'), '992');
  assert.equal(num('siebenundfünfzigtausendsten'), '57000.');
  assert.equal(num('التسعمائة والثالث والتسعون'), '993', "'التسعمائة والثالث والتسعون' got no badge");
  assert.equal(num('التسعمائة والثالث والتسعين'), '993');
  assert.equal(num('التسعمائة والرابع والتسعون'), '994');
  assert.equal(num('التسعمائة والرابع والتسعين'), '994');
  assert.equal(num('achtundfünfzigtausendster'), '58000.');
  assert.equal(num('achtundfünfzigtausendsten'), '58000.');
  assert.equal(num('achtundfünfzigtausendstem'), '58000.');
  assert.equal(num('تمانية وخمسين مليارا ونصف'), '58500000000');
  assert.equal(num('ثمانية وخمسون مليارا ونصف'), '58500000000');
  assert.equal(num('achtundfünfzigeinhalb Milliarden'), '58500000000');
  assert.equal(num('تمانية وخمسين تريليونا'), '58000000000000');
  assert.equal(num('achtundfünfzig Billionen'), '58000000000000');
  assert.equal(num('٥٧٫٥ مليار'), '57500000000');
  assert.equal(num('٥٨٫٥ مليار'), '58500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة افتراضية neighbor, نسخة سحابية/cloud copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة افتراضية'), 'Set');
  assert.equal(stripCopySuffix('Set virtual copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة سحابية'), 'Set');
  assert.equal(stripCopySuffix('Set cloud copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة سحابية)'), 'Set');
  assert.equal(stripCopySuffix('Set [سحابية]'), 'Set');
  assert.equal(stripCopySuffix('Set {سحابية}'), 'Set');
  assert.equal(stripCopySuffix('Set «سحابية»'), 'Set');
  assert.equal(stripCopySuffix('Set (cloud copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة السحابية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة سحابية'), 'Set');
  assert.equal(stripCopySuffix('Cloud Copy lernen'), 'Cloud Copy lernen');
  assert.equal(stripCopySuffix('نسخة سحابية Set'), 'نسخة سحابية Set');
});

check('dictation deck: notieren/unterstreichen/beantworten two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'notieren', arabic: 'يدون' },
    { id: '2', german: 'die schwierige Lektion notieren', arabic: 'يدون الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion notieren', arabic: 'يدون الدرس الطويل الصعب' },
    { id: '4', german: 'unterstreichen', arabic: 'يضع خطا تحت' },
    { id: '5', german: 'die neuen schwierigen Wörter unterstreichen', arabic: 'يضع خطا تحت الكلمات الجديدة الصعبة' },
    { id: '6', german: 'beantworten', arabic: 'يجيب عن' },
    { id: '7', german: 'die alten schwierigen Fragen beantworten', arabic: 'يجيب عن الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['notieren', 'unterstreichen', 'beantworten'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأصفى/الأطيب من بين الخيارات/Wähle die gütigste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصفى من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصفى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصفى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصفى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصفى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطيب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأطيب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die gütigste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die guetigste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die sanfteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
