// Review23 ROUND102 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R101: deadline adjective stack + الجذاب/anziehende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتلتاشر/مائة وأربعتاشر إجابة صحيحة (113-114) + German/durations/
// Glänzend gemacht du hast gewonnen (negations stay failed,
// victory >=60%); counters سبعة وأربعين/سبعة وأربعون مليارا ونصف
// 47.5B/تريليونا + German/Arabic-Indic decimal across every
// duplicated parser (caps kept); verbs two-adjective objects den
// neuen blauen Stift nehmen/das kleine rote Heft geben/die lange
// schwere Aufgabe lösen verbEngine/worksheet/dictation, ß not
// folded; numerals التسعمائة والواحد والسبعون (+972)/
// fünfundvierzigtausendster badges; copy نسخة إذاعية/radio copy
// bare+bracketed stripped, leading untouched; dictation twins
// nehmen/geben/lösen once; grammar اختر الجواب الأقوى من بين
// الخيارات kin/Wähle die stärkste Antwort aus den
// Wahlmöglichkeiten kin -> multiple_choice, matching/true-false stay
// partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round102Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الجذاب/anziehende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الجذاب للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي جذاب لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Anziehende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte anziehende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige anziehende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … anziehende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible anziehende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب للتمارين يوم 31.02.2026 23:59')),
    'impossible الجذاب stack date rolled over');
});

check('game: مائة وتلتاشر/مائة وأربعتاشر إجابة/Glänzend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واتناشر إجابة صحيحة')?.score, 112);
  assert.equal(score('مائة وتلتاشر إجابة صحيحة')?.score, 113,
    "'مائة وتلتاشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة عشر إجابة صحيحة')?.score, 113);
  assert.equal(score('مائة وأربعتاشر إجابة صحيحة')?.score, 114);
  assert.equal(score('مائة وأربعة عشر إجابة صحيحة')?.score, 114);
  assert.equal(score('einhundertzwölf richtige Antworten')?.score, 112);
  assert.equal(score('einhundertdreizehn richtige Antworten')?.score, 113);
  assert.equal(score('einhundertvierzehn richtige Antworten')?.score, 114);
  assert.equal(score('hundertunddreizehn richtige Antworten')?.score, 113);
  assert.equal(score('hundertundvierzehn richtige Antworten')?.score, 114);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وستة دقيقة'), 6360);
  assert.equal(dur('مائة وسبعة دقيقة'), 6420);
  assert.equal(dur('مائة وسبع دقيقة'), 6420);
  assert.equal(dur('مائة وتمانية دقيقة'), 6480);
  assert.equal(dur('مائة وثمانية دقيقة'), 6480);
  assert.equal(dur('مائة وتسعة دقيقة'), 6540);
  assert.equal(dur('مائة وتسع دقيقة'), 6540);
  assert.equal(dur('einhundertsechs Minuten'), 6360);
  assert.equal(dur('einhundertsieben Minuten'), 6420);
  assert.equal(dur('einhundertacht Minuten'), 6480);
  assert.equal(dur('einhundertneun Minuten'), 6540);
  for (const p of ['Glänzend gemacht du hast gewonnen', 'Glänzend gemacht! Du hast gewonnen', 'Glänzend gemacht, du hast bestanden', 'Glänzend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Glänzend gemacht, du hast noch nicht gewonnen', 'Glänzend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Glänzend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Glänzend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وأربعين/سبعة وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وأربعين مليارا ونصف', 46500000000],
    ['سبعة وأربعين مليارا ونصف', 47500000000],
    ['سبعة وأربعون مليارا ونصف', 47500000000],
    ['سبعه وأربعون مليارا ونصف', 47500000000],
    ['siebenundvierzigeinhalb Milliarden', 47500000000],
    ['سبعة وأربعين تريليونا', 47000000000000],
    ['سبعة وأربعون تريليونا', 47000000000000],
    ['siebenundvierzig Billionen', 47000000000000],
    ['٤٦٫٥ مليار', 46500000000],
    ['٤٧٫٥ مليار', 47500000000],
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

check('verbs: den neuen blauen Stift nehmen/das kleine rote Heft geben/die lange schwere Aufgabe lösen', () => {
  assert.equal(getVerbByInfinitive('das große rote Fahrrad fahren')?.infinitive, 'fahren');
  for (const [v, want] of [
    ['den neuen blauen Stift nehmen', 'nehmen'],
    ['einen neuen blauen Stift nehmen', 'nehmen'],
    ['das kleine rote Heft geben', 'geben'],
    ['ein kleines rotes Heft geben', 'geben'],
    ['die lange schwere Aufgabe lösen', 'lösen'],
    ['eine lange schwere Aufgabe lösen', 'lösen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den neuen blauen Stift nehmen')?.ich, 'nehme');
  assert.equal(conjugateGermanVerb('das kleine rote Heft geben')?.ich, 'gebe');
  assert.equal(conjugateGermanVerb('die lange schwere Aufgabe lösen')?.ich, 'löse');
  assert.ok(searchVerbs('den neuen blauen Stift nehmen').some((v) => v.infinitive === 'nehmen'),
    "search 'den neuen blauen Stift nehmen' empty");
  assert.ok(searchVerbs('die lange schwere Aufgabe lösen').some((v) => v.infinitive === 'lösen'),
    "search 'die lange schwere Aufgabe lösen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والواحد والسبعون (+972)/fünfundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسبعون'), '970');
  assert.equal(num('vierundvierzigtausendster'), '44000.');
  assert.equal(num('التسعمائة والواحد والسبعون'), '971', "'التسعمائة والواحد والسبعون' got no badge");
  assert.equal(num('التسعمائة والحادي والسبعون'), '971');
  assert.equal(num('التسعمائة والثاني والسبعون'), '972');
  assert.equal(num('fünfundvierzigtausendster'), '45000.');
  assert.equal(num('سبعة وأربعين مليارا ونصف'), '47500000000');
  assert.equal(num('سبعة وأربعون مليارا ونصف'), '47500000000');
  assert.equal(num('siebenundvierzigeinhalb Milliarden'), '47500000000');
  assert.equal(num('سبعة وأربعين تريليونا'), '47000000000000');
  assert.equal(num('siebenundvierzig Billionen'), '47000000000000');
  assert.equal(num('٤٦٫٥ مليار'), '46500000000');
  assert.equal(num('٤٧٫٥ مليار'), '47500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة تلفزيونية neighbor, نسخة إذاعية/radio copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة تلفزيونية'), 'Set');
  assert.equal(stripCopySuffix('Set television copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إذاعية'), 'Set');
  assert.equal(stripCopySuffix('Set radio copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة إذاعية)'), 'Set');
  assert.equal(stripCopySuffix('Set [إذاعية]'), 'Set');
  assert.equal(stripCopySuffix('Set {إذاعية}'), 'Set');
  assert.equal(stripCopySuffix('Set «إذاعية»'), 'Set');
  assert.equal(stripCopySuffix('Set (radio copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الإذاعية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة إذاعية'), 'Set');
  assert.equal(stripCopySuffix('Radio Copy lernen'), 'Radio Copy lernen');
  assert.equal(stripCopySuffix('نسخة إذاعية Set'), 'نسخة إذاعية Set');
});

check('dictation deck: nehmen/geben/lösen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'nehmen', arabic: 'يأخذ' },
    { id: '2', german: 'den blauen Stift nehmen', arabic: 'يأخذ القلم الأزرق' },
    { id: '3', german: 'den neuen blauen Stift nehmen', arabic: 'يأخذ القلم الجديد الأزرق' },
    { id: '4', german: 'geben', arabic: 'يعطي' },
    { id: '5', german: 'das kleine rote Heft geben', arabic: 'يعطي الكراسة الصغيرة الحمراء' },
    { id: '6', german: 'lösen', arabic: 'يحل' },
    { id: '7', german: 'die lange schwere Aufgabe lösen', arabic: 'يحل المهمة الطويلة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['nehmen', 'geben', 'lösen'],
    'same word dealt again Stift/Heft/Aufgabe form');
});

check('grammar types: اختر الجواب الأقوى من بين الخيارات/Wähle die stärkste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبعد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقوى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوى من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقوى من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die stärkste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die staerkste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kraftvollste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
