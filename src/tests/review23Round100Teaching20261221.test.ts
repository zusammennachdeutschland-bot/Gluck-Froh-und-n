// Review23 ROUND100 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R99: deadline adjective stack + المبهر/faszinierende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتسعة/مائة وعشرة إجابة صحيحة (109-110) + German/durations/
// Ausgezeichnet gemacht du hast gewonnen (negations stay failed,
// victory >=60%); counters خمسة وأربعين/خمسة وأربعون مليارا ونصف
// 45.5B/تريليونا + German/Arabic-Indic decimal across every
// duplicated parser (caps kept); verbs two-adjective objects das
// kleine blaue Auto waschen/die lange schwierige Übung machen/den
// schnellen roten Ball werfen verbEngine/worksheet/dictation, ß not
// folded; numerals التسعمائة والسابع والستون (+968)/
// dreiundvierzigtausendster badges; copy نسخة سينمائية/cinematic
// copy bare+bracketed stripped, leading untouched; dictation twins
// waschen/machen/werfen once; grammar اختر الجواب الأقرب من بين
// الخيارات kin/Wähle die nächstliegende Antwort aus den
// Wahlmöglichkeiten kin -> multiple_choice, matching/true-false stay
// partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round100Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المبهر/faszinierende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المبهر للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي مبهر لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Faszinierende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte faszinierende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige faszinierende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … faszinierende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible faszinierende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر للتمارين يوم 31.02.2026 23:59')),
    'impossible المبهر stack date rolled over');
});

check('game: مائة وتسعة/مائة وعشرة إجابة/Ausgezeichnet gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وتمانية إجابة صحيحة')?.score, 108);
  assert.equal(score('مائة وتسعة إجابة صحيحة')?.score, 109,
    "'مائة وتسعة إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وتسع إجابة صحيحة')?.score, 109);
  assert.equal(score('مائة وعشرة إجابة صحيحة')?.score, 110);
  assert.equal(score('مائة وعشر إجابة صحيحة')?.score, 110);
  assert.equal(score('einhundertacht richtige Antworten')?.score, 108);
  assert.equal(score('einhundertneun richtige Antworten')?.score, 109);
  assert.equal(score('einhundertzehn richtige Antworten')?.score, 110);
  assert.equal(score('hundertundneun richtige Antworten')?.score, 109);
  assert.equal(score('hundertundzehn richtige Antworten')?.score, 110);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة واتنين دقيقة'), 6120);
  assert.equal(dur('مائة وتلاتة دقيقة'), 6180);
  assert.equal(dur('مائة وثلاثة دقيقة'), 6180);
  assert.equal(dur('مائة وأربعة دقيقة'), 6240);
  assert.equal(dur('مائة وأربع دقيقة'), 6240);
  assert.equal(dur('einhundertzwei Minuten'), 6120);
  assert.equal(dur('einhundertdrei Minuten'), 6180);
  assert.equal(dur('einhundertvier Minuten'), 6240);
  for (const p of ['Ausgezeichnet gemacht du hast gewonnen', 'Ausgezeichnet gemacht! Du hast gewonnen', 'Ausgezeichnet gemacht, du hast bestanden', 'Ausgezeichnet gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Ausgezeichnet gemacht, du hast noch nicht gewonnen', 'Ausgezeichnet gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Ausgezeichnet gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Ausgezeichnet gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: خمسة وأربعين/خمسة وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['أربعة وأربعين مليارا ونصف', 44500000000],
    ['خمسة وأربعين مليارا ونصف', 45500000000],
    ['خمسة وأربعون مليارا ونصف', 45500000000],
    ['خمسه وأربعون مليارا ونصف', 45500000000],
    ['fünfundvierzigeinhalb Milliarden', 45500000000],
    ['خمسة وأربعين تريليونا', 45000000000000],
    ['خمسة وأربعون تريليونا', 45000000000000],
    ['fünfundvierzig Billionen', 45000000000000],
    ['٤٤٫٥ مليار', 44500000000],
    ['٤٥٫٥ مليار', 45500000000],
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

check('verbs: das kleine blaue Auto waschen/die lange schwierige Übung machen/den schnellen roten Ball werfen', () => {
  assert.equal(getVerbByInfinitive('die große schwere Tür öffnen')?.infinitive, 'öffnen');
  for (const [v, want] of [
    ['das kleine blaue Auto waschen', 'waschen'],
    ['ein kleines blaues Auto waschen', 'waschen'],
    ['die lange schwierige Übung machen', 'machen'],
    ['eine lange schwierige Übung machen', 'machen'],
    ['den schnellen roten Ball werfen', 'werfen'],
    ['einen schnellen roten Ball werfen', 'werfen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das kleine blaue Auto waschen')?.ich, 'wasche');
  assert.equal(conjugateGermanVerb('die lange schwierige Übung machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('den schnellen roten Ball werfen')?.ich, 'werfe');
  assert.ok(searchVerbs('das kleine blaue Auto waschen').some((v) => v.infinitive === 'waschen'),
    "search 'das kleine blaue Auto waschen' empty");
  assert.ok(searchVerbs('den schnellen roten Ball werfen').some((v) => v.infinitive === 'werfen'),
    "search 'den schnellen roten Ball werfen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والسابع والستون (+968)/dreiundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والسادس والستون'), '966');
  assert.equal(num('zweiundvierzigtausendster'), '42000.');
  assert.equal(num('التسعمائة والسابع والستون'), '967', "'التسعمائة والسابع والستون' got no badge");
  assert.equal(num('التسعمائة والثامن والستون'), '968');
  assert.equal(num('dreiundvierzigtausendster'), '43000.');
  assert.equal(num('خمسة وأربعين مليارا ونصف'), '45500000000');
  assert.equal(num('خمسة وأربعون مليارا ونصف'), '45500000000');
  assert.equal(num('fünfundvierzigeinhalb Milliarden'), '45500000000');
  assert.equal(num('خمسة وأربعين تريليونا'), '45000000000000');
  assert.equal(num('fünfundvierzig Billionen'), '45000000000000');
  assert.equal(num('٤٤٫٥ مليار'), '44500000000');
  assert.equal(num('٤٥٫٥ مليار'), '45500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مسرحية neighbor, نسخة سينمائية/cinematic copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مسرحية'), 'Set');
  assert.equal(stripCopySuffix('Set theatrical copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة سينمائية'), 'Set');
  assert.equal(stripCopySuffix('Set cinematic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة سينمائية)'), 'Set');
  assert.equal(stripCopySuffix('Set [سينمائية]'), 'Set');
  assert.equal(stripCopySuffix('Set {سينمائية}'), 'Set');
  assert.equal(stripCopySuffix('Set «سينمائية»'), 'Set');
  assert.equal(stripCopySuffix('Set (cinematic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة السينمائية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة سينمائية'), 'Set');
  assert.equal(stripCopySuffix('Cinematic Copy lernen'), 'Cinematic Copy lernen');
  assert.equal(stripCopySuffix('نسخة سينمائية Set'), 'نسخة سينمائية Set');
});

check('dictation deck: waschen/machen/werfen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'waschen', arabic: 'يغسل' },
    { id: '2', german: 'das blaue Auto waschen', arabic: 'يغسل السيارة الزرقاء' },
    { id: '3', german: 'das kleine blaue Auto waschen', arabic: 'يغسل السيارة الصغيرة الزرقاء' },
    { id: '4', german: 'machen', arabic: 'يعمل' },
    { id: '5', german: 'die lange schwierige Übung machen', arabic: 'يعمل التمرين الطويل الصعب' },
    { id: '6', german: 'werfen', arabic: 'يرمي' },
    { id: '7', german: 'den schnellen roten Ball werfen', arabic: 'يرمي الكرة السريعة الحمراء' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['waschen', 'machen', 'werfen'],
    'same word dealt again Auto/Übung/Ball form');
});

check('grammar types: اختر الجواب الأقرب من بين الخيارات/Wähle die nächstliegende Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأقرب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأقرب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die nächstliegende Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die naechstliegende Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
