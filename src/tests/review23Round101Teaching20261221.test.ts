// Review23 ROUND101 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R100: deadline adjective stack + الساحر/bezaubernde
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وحداشر/مائة واتناشر إجابة صحيحة (111-112) + German/durations/
// Hervorragend gemacht du hast gewonnen (negations stay failed,
// victory >=60%); counters ستة وأربعين/ستة وأربعون مليارا ونصف
// 46.5B/تريليونا + German/Arabic-Indic decimal across every
// duplicated parser (caps kept); verbs two-adjective objects das
// große rote Fahrrad fahren/die schöne alte Stadt besuchen/die neue
// saubere Hose anziehen verbEngine/worksheet/dictation, ß not
// folded; numerals التسعمائة والتاسع والستون (+970)/
// vierundvierzigtausendster badges; copy نسخة تلفزيونية/television
// copy bare+bracketed stripped, leading untouched; dictation twins
// fahren/besuchen/anziehen once; grammar اختر الجواب الأبعد من بين
// الخيارات kin/Wähle die entfernteste Antwort aus den
// Wahlmöglichkeiten kin -> multiple_choice, matching/true-false stay
// partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round101Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الساحر/bezaubernde permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الساحر للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي ساحر لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Bezaubernde allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte bezaubernde Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige bezaubernde Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … bezaubernde Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible bezaubernde date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر للتمارين يوم 31.02.2026 23:59')),
    'impossible الساحر stack date rolled over');
});

check('game: مائة وحداشر/مائة واتناشر إجابة/Hervorragend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وعشرة إجابة صحيحة')?.score, 110);
  assert.equal(score('مائة وحداشر إجابة صحيحة')?.score, 111,
    "'مائة وحداشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وأحد عشر إجابة صحيحة')?.score, 111);
  assert.equal(score('مائة واتناشر إجابة صحيحة')?.score, 112);
  assert.equal(score('مائة واثنا عشر إجابة صحيحة')?.score, 112);
  assert.equal(score('einhundertzehn richtige Antworten')?.score, 110);
  assert.equal(score('einhundertelf richtige Antworten')?.score, 111);
  assert.equal(score('einhundertzwölf richtige Antworten')?.score, 112);
  assert.equal(score('hundertundelf richtige Antworten')?.score, 111);
  assert.equal(score('hundertundzwölf richtige Antworten')?.score, 112);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وأربعة دقيقة'), 6240);
  assert.equal(dur('مائة وخمسة دقيقة'), 6300);
  assert.equal(dur('مائة وخمس دقيقة'), 6300);
  assert.equal(dur('مائة وستة دقيقة'), 6360);
  assert.equal(dur('مائة وست دقيقة'), 6360);
  assert.equal(dur('einhundertvier Minuten'), 6240);
  assert.equal(dur('einhundertfünf Minuten'), 6300);
  assert.equal(dur('einhundertsechs Minuten'), 6360);
  for (const p of ['Hervorragend gemacht du hast gewonnen', 'Hervorragend gemacht! Du hast gewonnen', 'Hervorragend gemacht, du hast bestanden', 'Hervorragend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Hervorragend gemacht, du hast noch nicht gewonnen', 'Hervorragend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Hervorragend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Hervorragend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وأربعين/ستة وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['خمسة وأربعين مليارا ونصف', 45500000000],
    ['ستة وأربعين مليارا ونصف', 46500000000],
    ['ستة وأربعون مليارا ونصف', 46500000000],
    ['سته وأربعون مليارا ونصف', 46500000000],
    ['sechsundvierzigeinhalb Milliarden', 46500000000],
    ['ستة وأربعين تريليونا', 46000000000000],
    ['ستة وأربعون تريليونا', 46000000000000],
    ['sechsundvierzig Billionen', 46000000000000],
    ['٤٥٫٥ مليار', 45500000000],
    ['٤٦٫٥ مليار', 46500000000],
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

check('verbs: das große rote Fahrrad fahren/die schöne alte Stadt besuchen/die neue saubere Hose anziehen', () => {
  assert.equal(getVerbByInfinitive('das kleine blaue Auto waschen')?.infinitive, 'waschen');
  for (const [v, want] of [
    ['das große rote Fahrrad fahren', 'fahren'],
    ['ein großes rotes Fahrrad fahren', 'fahren'],
    ['die schöne alte Stadt besuchen', 'besuchen'],
    ['eine schöne alte Stadt besuchen', 'besuchen'],
    ['die neue saubere Hose anziehen', 'anziehen'],
    ['eine neue saubere Hose anziehen', 'anziehen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das große rote Fahrrad fahren')?.ich, 'fahre');
  assert.equal(conjugateGermanVerb('die schöne alte Stadt besuchen')?.ich, 'besuche');
  assert.equal(conjugateGermanVerb('die neue saubere Hose anziehen')?.ich, 'ziehe an');
  assert.ok(searchVerbs('das große rote Fahrrad fahren').some((v) => v.infinitive === 'fahren'),
    "search 'das große rote Fahrrad fahren' empty");
  assert.ok(searchVerbs('die neue saubere Hose anziehen').some((v) => v.infinitive === 'anziehen'),
    "search 'die neue saubere Hose anziehen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والتاسع والستون (+970)/vierundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثامن والستون'), '968');
  assert.equal(num('dreiundvierzigtausendster'), '43000.');
  assert.equal(num('التسعمائة والتاسع والستون'), '969', "'التسعمائة والتاسع والستون' got no badge");
  assert.equal(num('التسعمائة والسبعون'), '970');
  assert.equal(num('vierundvierzigtausendster'), '44000.');
  assert.equal(num('ستة وأربعين مليارا ونصف'), '46500000000');
  assert.equal(num('ستة وأربعون مليارا ونصف'), '46500000000');
  assert.equal(num('sechsundvierzigeinhalb Milliarden'), '46500000000');
  assert.equal(num('ستة وأربعين تريليونا'), '46000000000000');
  assert.equal(num('sechsundvierzig Billionen'), '46000000000000');
  assert.equal(num('٤٥٫٥ مليار'), '45500000000');
  assert.equal(num('٤٦٫٥ مليار'), '46500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة سينمائية neighbor, نسخة تلفزيونية/television copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة سينمائية'), 'Set');
  assert.equal(stripCopySuffix('Set cinematic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة تلفزيونية'), 'Set');
  assert.equal(stripCopySuffix('Set television copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة تلفزيونية)'), 'Set');
  assert.equal(stripCopySuffix('Set [تلفزيونية]'), 'Set');
  assert.equal(stripCopySuffix('Set {تلفزيونية}'), 'Set');
  assert.equal(stripCopySuffix('Set «تلفزيونية»'), 'Set');
  assert.equal(stripCopySuffix('Set (television copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة التلفزيونية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة تلفزيونية'), 'Set');
  assert.equal(stripCopySuffix('Television Copy lernen'), 'Television Copy lernen');
  assert.equal(stripCopySuffix('نسخة تلفزيونية Set'), 'نسخة تلفزيونية Set');
});

check('dictation deck: fahren/besuchen/anziehen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'fahren', arabic: 'يقود' },
    { id: '2', german: 'das rote Fahrrad fahren', arabic: 'يقود الدراجة الحمراء' },
    { id: '3', german: 'das große rote Fahrrad fahren', arabic: 'يقود الدراجة الكبيرة الحمراء' },
    { id: '4', german: 'besuchen', arabic: 'يزور' },
    { id: '5', german: 'die schöne alte Stadt besuchen', arabic: 'يزور المدينة الجميلة القديمة' },
    { id: '6', german: 'anziehen', arabic: 'يلبس' },
    { id: '7', german: 'die neue saubere Hose anziehen', arabic: 'يلبس البنطلون الجديد النظيف' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['fahren', 'besuchen', 'anziehen'],
    'same word dealt again Fahrrad/Stadt/Hose form');
});

check('grammar types: اختر الجواب الأبعد من بين الخيارات/Wähle die entfernteste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبعد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die entfernteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die entfernteste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die fernste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
