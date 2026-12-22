// Review23 ROUND104 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R103: deadline adjective stack + الفاتن/betörende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وسبعتاشر/مائة وتمنتاشر إجابة صحيحة (117-118) + German/durations/
// Phänomenal gemacht du hast gewonnen (negations stay failed,
// victory >=60%); counters تسعة وأربعين/تسعة وأربعون مليارا ونصف
// 49.5B/تريليونا + German/Arabic-Indic decimal across every
// duplicated parser (caps kept); verbs two-adjective objects den
// dicken schweren Rucksack tragen/die saubere helle Küche putzen/
// das bunte lustige Spiel gewinnen verbEngine/worksheet/
// dictation, ß not folded; numerals التسعمائة والخامس والسبعون
// (+976)/siebenundvierzigtausendster badges; copy نسخة مجلة/
// magazine copy bare+bracketed stripped, leading untouched;
// dictation twins tragen/putzen/gewinnen once; grammar اختر
// الجواب الأقصر من بين الخيارات kin/Wähle die kürzeste Antwort aus
// den Wahlmöglichkeiten kin -> multiple_choice, matching/true-false
// stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round104Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الفاتن/betörende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الفاتن للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي فاتن لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Betörende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte betörende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige betörende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … betörende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible betörende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن للتمارين يوم 31.02.2026 23:59')),
    'impossible الفاتن stack date rolled over');
});

check('game: مائة وسبعتاشر/مائة وتمنتاشر إجابة/Phänomenal gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستاشر إجابة صحيحة')?.score, 116);
  assert.equal(score('مائة وسبعتاشر إجابة صحيحة')?.score, 117,
    "'مائة وسبعتاشر إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة عشر إجابة صحيحة')?.score, 117);
  assert.equal(score('مائة وتمنتاشر إجابة صحيحة')?.score, 118);
  assert.equal(score('مائة وثمانية عشر إجابة صحيحة')?.score, 118);
  assert.equal(score('einhundertsechzehn richtige Antworten')?.score, 116);
  assert.equal(score('einhundertsiebzehn richtige Antworten')?.score, 117);
  assert.equal(score('einhundertachtzehn richtige Antworten')?.score, 118);
  assert.equal(score('hundertundsiebzehn richtige Antworten')?.score, 117);
  assert.equal(score('hundertundachtzehn richtige Antworten')?.score, 118);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتلتاشر دقيقة'), 6780);
  assert.equal(dur('مائة وأربعتاشر دقيقة'), 6840);
  assert.equal(dur('مائة وأربعة عشر دقيقة'), 6840);
  assert.equal(dur('مائة وخمستاشر دقيقة'), 6900);
  assert.equal(dur('مائة وستاشر دقيقة'), 6960);
  assert.equal(dur('einhundertdreizehn Minuten'), 6780);
  assert.equal(dur('einhundertvierzehn Minuten'), 6840);
  assert.equal(dur('einhundertfünfzehn Minuten'), 6900);
  assert.equal(dur('einhundertsechzehn Minuten'), 6960);
  for (const p of ['Phänomenal gemacht du hast gewonnen', 'Phänomenal gemacht! Du hast gewonnen', 'Phänomenal gemacht, du hast bestanden', 'Phänomenal gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Phänomenal gemacht, du hast noch nicht gewonnen', 'Phänomenal gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Phänomenal gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Phänomenal gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تسعة وأربعين/تسعة وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ثمانية وأربعون مليارا ونصف', 48500000000],
    ['تسعة وأربعين مليارا ونصف', 49500000000],
    ['تسعة وأربعون مليارا ونصف', 49500000000],
    ['تسعه وأربعون مليارا ونصف', 49500000000],
    ['neunundvierzigeinhalb Milliarden', 49500000000],
    ['تسعة وأربعين تريليونا', 49000000000000],
    ['تسعة وأربعون تريليونا', 49000000000000],
    ['neunundvierzig Billionen', 49000000000000],
    ['٤٨٫٥ مليار', 48500000000],
    ['٤٩٫٥ مليار', 49500000000],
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

check('verbs: den dicken schweren Rucksack tragen/die saubere helle Küche putzen/das bunte lustige Spiel gewinnen', () => {
  assert.equal(getVerbByInfinitive('das alte große Haus verkaufen')?.infinitive, 'verkaufen');
  for (const [v, want] of [
    ['den dicken schweren Rucksack tragen', 'tragen'],
    ['einen dicken schweren Rucksack tragen', 'tragen'],
    ['die saubere helle Küche putzen', 'putzen'],
    ['eine saubere helle Küche putzen', 'putzen'],
    ['das bunte lustige Spiel gewinnen', 'gewinnen'],
    ['ein buntes lustiges Spiel gewinnen', 'gewinnen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den dicken schweren Rucksack tragen')?.ich, 'trage');
  assert.equal(conjugateGermanVerb('die saubere helle Küche putzen')?.ich, 'putze');
  assert.equal(conjugateGermanVerb('das bunte lustige Spiel gewinnen')?.ich, 'gewinne');
  assert.ok(searchVerbs('den dicken schweren Rucksack tragen').some((v) => v.infinitive === 'tragen'),
    "search 'den dicken schweren Rucksack tragen' empty");
  assert.ok(searchVerbs('das bunte lustige Spiel gewinnen').some((v) => v.infinitive === 'gewinnen'),
    "search 'das bunte lustige Spiel gewinnen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والخامس والسبعون (+976)/siebenundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والرابع والسبعون'), '974');
  assert.equal(num('sechsundvierzigtausendster'), '46000.');
  assert.equal(num('التسعمائة والخامس والسبعون'), '975', "'التسعمائة والخامس والسبعون' got no badge");
  assert.equal(num('التسعمائة والسادس والسبعون'), '976');
  assert.equal(num('siebenundvierzigtausendster'), '47000.');
  assert.equal(num('تسعة وأربعين مليارا ونصف'), '49500000000');
  assert.equal(num('تسعة وأربعون مليارا ونصف'), '49500000000');
  assert.equal(num('neunundvierzigeinhalb Milliarden'), '49500000000');
  assert.equal(num('تسعة وأربعين تريليونا'), '49000000000000');
  assert.equal(num('neunundvierzig Billionen'), '49000000000000');
  assert.equal(num('٤٨٫٥ مليار'), '48500000000');
  assert.equal(num('٤٩٫٥ مليار'), '49500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة صحفية neighbor, نسخة مجلة/magazine copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة صحفية'), 'Set');
  assert.equal(stripCopySuffix('Set newspaper copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مجلة'), 'Set');
  assert.equal(stripCopySuffix('Set magazine copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مجلة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مجلة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مجلة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مجلة»'), 'Set');
  assert.equal(stripCopySuffix('Set (magazine copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة المجلة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مجلة'), 'Set');
  assert.equal(stripCopySuffix('Magazine Copy lernen'), 'Magazine Copy lernen');
  assert.equal(stripCopySuffix('نسخة مجلة Set'), 'نسخة مجلة Set');
});

check('dictation deck: tragen/putzen/gewinnen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'tragen', arabic: 'يحمل' },
    { id: '2', german: 'den schweren Rucksack tragen', arabic: 'يحمل الحقيبة الثقيلة' },
    { id: '3', german: 'den dicken schweren Rucksack tragen', arabic: 'يحمل الحقيبة السميكة الثقيلة' },
    { id: '4', german: 'putzen', arabic: 'ينظف' },
    { id: '5', german: 'die saubere helle Küche putzen', arabic: 'ينظف المطبخ النظيف المضيء' },
    { id: '6', german: 'gewinnen', arabic: 'يفوز' },
    { id: '7', german: 'das bunte lustige Spiel gewinnen', arabic: 'يفوز باللعبة الملونة الممتعة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['tragen', 'putzen', 'gewinnen'],
    'same word dealt again Rucksack/Küche/Spiel form');
});

check('grammar types: اختر الجواب الأقصر من بين الخيارات/Wähle die kürzeste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأضعف من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقصر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقصر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقصر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kürzeste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die kuerzeste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die knappste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
