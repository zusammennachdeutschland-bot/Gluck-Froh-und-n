// Review23 ROUND114 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R113: deadline adjective stack + المسلي/vergnügliche
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وسبعة وتلاتين/مائة وتمانية وتلاتين إجابة صحيحة (137-138) +
// German/durations 144-146/Wundervoll gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters تسعة وخمسين
// مليارا ونصف 59.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwierige Lektion vorlesen/die neuen schwierigen
// Wörter abschreiben/die alten schwierigen Fragen aussprechen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والخامس والتسعون (+996)/neunundfünfzigtausendsten
// neighbour; copy نسخة مؤرشفة/archived copy bare+bracketed
// stripped, leading untouched; dictation twins
// vorlesen/abschreiben/aussprechen once; grammar اختر الجواب
// الأرقى/الأسمى من بين الخيارات kin/Wähle die edelste/vornehmste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round114Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame';

check('deadline: موعد التسليم النهائي adjective stack + المسلي/vergnügliche permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المسلي للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المسلي للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المسلي للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المسلي للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} مسلي لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مسلي لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} مسلي لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي مسلي لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} vergnügliche Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} vergnügliche Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} vergnügliche Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Vergnügliche allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte vergnügliche Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige vergnügliche Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} vergnügliche Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … vergnügliche Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المسلي للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} vergnügliche Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible vergnügliche date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المسلي للتمارين يوم 31.02.2026 23:59`)),
    'impossible المسلي stack date rolled over');
});

check('game: مائة وسبعة وتلاتين/مائة وتمانية وتلاتين إجابة/Wundervoll gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة وتلاتين إجابة صحيحة')?.score, 136);
  assert.equal(score('مائة وسبعة وتلاتين إجابة صحيحة')?.score, 137,
    "'مائة وسبعة وتلاتين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وثلاثين إجابة صحيحة')?.score, 137);
  assert.equal(score('مائة وسبعة وثلاثون إجابة صحيحة')?.score, 137);
  assert.equal(score('مائة وتمانية وتلاتين إجابة صحيحة')?.score, 138);
  assert.equal(score('مائة وثمانية وتلاتين إجابة صحيحة')?.score, 138);
  assert.equal(score('مائة وثمانية وثلاثين إجابة صحيحة')?.score, 138);
  assert.equal(score('مائة وثمانية وثلاثون إجابة صحيحة')?.score, 138);
  assert.equal(score('einhundertsechsunddreißig richtige Antworten')?.score, 136);
  assert.equal(score('einhundertsiebenunddreißig richtige Antworten')?.score, 137);
  assert.equal(score('einhundertachtunddreißig richtige Antworten')?.score, 138);
  assert.equal(score('hundertundsiebenunddreißig richtige Antworten')?.score, 137);
  assert.equal(score('hundertundachtunddreißig richtige Antworten')?.score, 138);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتلاتة وأربعين دقيقة'), 8580);
  assert.equal(dur('مائة وأربعة وأربعين دقيقة'), 8640);
  assert.equal(dur('مائة وأربعة وأربعون دقيقة'), 8640);
  assert.equal(dur('مائة وخمسة وأربعين دقيقة'), 8700);
  assert.equal(dur('مائة وخمسة وأربعون دقيقة'), 8700);
  assert.equal(dur('مائة وستة وأربعين دقيقة'), 8760);
  assert.equal(dur('مائة وستة وأربعون دقيقة'), 8760);
  assert.equal(dur('einhundertdreiundvierzig Minuten'), 8580);
  assert.equal(dur('einhundertvierundvierzig Minuten'), 8640);
  assert.equal(dur('einhundertfünfundvierzig Minuten'), 8700);
  assert.equal(dur('einhundertsechsundvierzig Minuten'), 8760);
  for (const p of ['Wundervoll gemacht du hast gewonnen', 'Wundervoll gemacht! Du hast gewonnen', 'Wundervoll gemacht, du hast bestanden', 'Wundervoll gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Wundervoll gemacht, du hast noch nicht gewonnen', 'Wundervoll gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Wundervoll gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Wundervoll gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وخمسين/تسعة وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تمانية وخمسين مليارا ونصف', 58500000000],
    ['تسعة وخمسين مليارا ونصف', 59500000000],
    ['تسعة وخمسون مليارا ونصف', 59500000000],
    ['neunundfünfzigeinhalb Milliarden', 59500000000],
    ['تسعة وخمسين تريليونا', 59000000000000],
    ['تسعة وخمسون تريليونا', 59000000000000],
    ['neunundfünfzig Billionen', 59000000000000],
    ['٥٨٫٥ مليار', 58500000000],
    ['٥٩٫٥ مليار', 59500000000],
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

check('verbs: die lange schwierige Lektion vorlesen/die neuen schwierigen Wörter abschreiben/die alten schwierigen Fragen aussprechen', () => {
  assert.equal(getVerbByInfinitive('die alten schwierigen Fragen beantworten')?.infinitive, 'beantworten');
  for (const [v, want] of [
    ['die lange schwierige Lektion vorlesen', 'vorlesen'],
    ['eine lange schwierige Lektion vorlesen', 'vorlesen'],
    ['die neuen schwierigen Wörter abschreiben', 'abschreiben'],
    ['das neue schwierige Wort abschreiben', 'abschreiben'],
    ['ein neues schwieriges Wort abschreiben', 'abschreiben'],
    ['die alten schwierigen Fragen aussprechen', 'aussprechen'],
    ['die alte schwierige Frage aussprechen', 'aussprechen'],
    ['eine alte schwierige Frage aussprechen', 'aussprechen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwierige Lektion vorlesen')?.ich, 'lese vor');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter abschreiben')?.ich, 'schreibe ab');
  assert.equal(conjugateGermanVerb('die alten schwierigen Fragen aussprechen')?.ich, 'spreche aus');
  assert.ok(searchVerbs('die lange schwierige Lektion vorlesen').some((v) => v.infinitive === 'vorlesen'),
    "search 'die lange schwierige Lektion vorlesen' empty");
  assert.ok(searchVerbs('die alten schwierigen Fragen aussprechen').some((v) => v.infinitive === 'aussprechen'),
    "search 'die alten schwierigen Fragen aussprechen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والخامس والتسعون (+996)/neunundfünfzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والرابع والتسعون'), '994');
  assert.equal(num('achtundfünfzigtausendsten'), '58000.');
  assert.equal(num('التسعمائة والخامس والتسعون'), '995', "'التسعمائة والخامس والتسعون' got no badge");
  assert.equal(num('التسعمائة والخامس والتسعين'), '995');
  assert.equal(num('التسعمائة والسادس والتسعون'), '996');
  assert.equal(num('التسعمائة والسادس والتسعين'), '996');
  assert.equal(num('neunundfünfzigtausendster'), '59000.');
  assert.equal(num('neunundfünfzigtausendsten'), '59000.');
  assert.equal(num('neunundfünfzigtausendstem'), '59000.');
  assert.equal(num('تسعة وخمسين مليارا ونصف'), '59500000000');
  assert.equal(num('تسعة وخمسون مليارا ونصف'), '59500000000');
  assert.equal(num('neunundfünfzigeinhalb Milliarden'), '59500000000');
  assert.equal(num('تسعة وخمسين تريليونا'), '59000000000000');
  assert.equal(num('neunundfünfzig Billionen'), '59000000000000');
  assert.equal(num('٥٨٫٥ مليار'), '58500000000');
  assert.equal(num('٥٩٫٥ مليار'), '59500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة سحابية neighbor, نسخة مؤرشفة/archived copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة سحابية'), 'Set');
  assert.equal(stripCopySuffix('Set cloud copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مؤرشفة'), 'Set');
  assert.equal(stripCopySuffix('Set archived copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مؤرشفة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مؤرشفة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مؤرشفة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مؤرشفة»'), 'Set');
  assert.equal(stripCopySuffix('Set (archived copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المؤرشفة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مؤرشفة'), 'Set');
  assert.equal(stripCopySuffix('Archived Copy lernen'), 'Archived Copy lernen');
  assert.equal(stripCopySuffix('نسخة مؤرشفة Set'), 'نسخة مؤرشفة Set');
});

check('dictation deck: vorlesen/abschreiben/aussprechen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'vorlesen', arabic: 'يقرأ بصوت عال' },
    { id: '2', german: 'die schwierige Lektion vorlesen', arabic: 'يقرأ الدرس الصعب' },
    { id: '3', german: 'die lange schwierige Lektion vorlesen', arabic: 'يقرأ الدرس الطويل الصعب' },
    { id: '4', german: 'abschreiben', arabic: 'ينسخ' },
    { id: '5', german: 'die neuen schwierigen Wörter abschreiben', arabic: 'ينسخ الكلمات الجديدة الصعبة' },
    { id: '6', german: 'aussprechen', arabic: 'ينطق' },
    { id: '7', german: 'die alten schwierigen Fragen aussprechen', arabic: 'ينطق الأسئلة القديمة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['vorlesen', 'abschreiben', 'aussprechen'],
    'same word dealt again Lektion/Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأرقى/الأسمى من بين الخيارات/Wähle die edelste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطيب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرقى من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأرقى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرقى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأرقى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسمى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأسمى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die edelste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die edelste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die vornehmste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
