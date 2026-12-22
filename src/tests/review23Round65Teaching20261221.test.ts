// Review23 ROUND65 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R64 (checklist 46): deadline موعد تسليم الواجب/يرجى
// تسليم الواجب في موعد لا يتجاوز/آخر موعد لتسليم الواجب هو/
// Abgabeschluss ist der/Bitte reiche die Hausaufgabe bis … ein/
// Submit your homework no later than/Homework must be handed in by;
// game عشرون إجابة صحيحة/واحد وعشرون/اثنتان وعشرون/خمس وعشرون/
// أجبت عن عشرين سؤالا/einundzwanzig richtige Antworten/
// zweiundzwanzig/fünfundzwanzig/أحسنت، لقد فزت/مبروك، نجحت/أنت
// ناجح/You did it (negations stay failed, victory still >=60%);
// counters zehn Milliarden/تسعة تريليونات/zehn Billionen/٦٫٥ مليار
// across every duplicated parser (caps kept, سبعمائة ألف neighbor
// passes); verb phrases im Garten spielen/zu Hause essen/auf dem
// Stuhl sitzen/im Auto fahren; numerals الخمسمائة والسابع/الستمائة
// والثامن/viertausendster/dreieinhalb Millionen plus counter forms
// above; copy نسخة محدثة/(نسخة جديدة)/[جديد]/{جديد}/«جديد»/(new
// version)/النسخة المحدثة/- نسخة محدثة; dictation spielen/essen/
// sitzen/fahren phrase twins; grammar اختر الإجابة الصحيحة من
// الاختيارات/Wähle die passende Antwort aus/اختر الكلمة الصحيحة
// لإكمال الجملة/Setze das richtige Wort in die Lücke ein/fill in
// the blank with the correct word/أكمل الجملة بالكلمة الصحيحة. ß
// never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round65Teaching20261221.test.ts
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

check('deadline: موعد تسليم الواجب/لا يتجاوز/Abgabeschluss ist der/reiche … ein', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R64.
  assert.equal(parseHomeworkDateMs('يغلق باب التسليم في 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Hand in your homework by 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد تسليم الواجب 21.12.2026 23:59',
    'يرجى تسليم الواجب في موعد لا يتجاوز 21.12.2026 23:59',
    'آخر موعد لتسليم الواجب هو 21.12.2026 23:59',
    'Abgabeschluss ist der 21.12.2026 23:59',
    'Bitte reiche die Hausaufgabe bis 21.12.2026 23:59 ein',
    'Submit your homework no later than 21.12.2026 23:59',
    'Homework must be handed in by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('موعد تسليم الواجب 21.12.2026'), '2026-12-21',
    "'موعد تسليم الواجب …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد تسليم الواجب 31.02.2026 23:59')),
    'impossible موعد تسليم الواجب date rolled over');
});

check('game: عشرون إجابة/واحد وعشرون/einundzwanzig/أحسنت، لقد فزت', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('تسع عشرة إجابة صحيحة')?.score, 19);
  assert.equal(score('عشرون إجابة صحيحة')?.score, 20,
    "'عشرون إجابة صحيحة' score zeroed");
  assert.equal(score('واحد وعشرون إجابة صحيحة')?.score, 21);
  assert.equal(score('اثنتان وعشرون إجابة صحيحة')?.score, 22);
  assert.equal(score('خمس وعشرون إجابة صحيحة')?.score, 25);
  assert.equal(score('أجبت عن عشرين سؤالا')?.score, 20);
  assert.equal(score('einundzwanzig richtige Antworten')?.score, 21);
  assert.equal(score('zweiundzwanzig richtige Antworten')?.score, 22);
  assert.equal(score('fünfundzwanzig richtige Antworten')?.score, 25);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('sechs Minuten und dreißig Sekunden'), 390);
  assert.equal(dur('neun Minuten und fünfzehn Sekunden'), 555);
  assert.equal(dur('zehn Minuten'), 600);
  for (const p of ['أحسنت، لقد فزت', 'مبروك، نجحت', 'أنت ناجح', 'You did it']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح في اللعبة', 'nicht gewonnen', 'لم تفز']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'أنت ناجح' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: zehn Milliarden/تسعة تريليونات/zehn Billionen/٦٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['سبعمائة ألف', 700000],
    ['zehn Milliarden', 10000000000], ['تسعة تريليونات', 9000000000000],
    ['zehn Billionen', 10000000000000], ['٦٫٥ مليار', 6500000000],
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

check('verbs: im Garten spielen/zu Hause essen/auf dem Stuhl sitzen/im Auto fahren phrases', () => {
  // Pass neighbor.
  assert.equal(getVerbByInfinitive('in der Bibliothek lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['im Garten spielen', 'spielen'],
    ['zu Hause essen', 'essen'],
    ['auf dem Stuhl sitzen', 'sitzen'],
    ['im Auto fahren', 'fahren'],
    ['in der Schule lernen', 'lernen'],
    ['in der Küche kochen', 'kochen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('im Garten spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('zu Hause essen')?.ich, 'esse');
  assert.equal(conjugateGermanVerb('auf dem Stuhl sitzen')?.ich, 'sitze');
  assert.equal(conjugateGermanVerb('im Auto fahren')?.ich, 'fahre');
  assert.equal(conjugateGermanVerb('in der Schule lernen')?.ich, 'lerne');
  assert.equal(conjugateGermanVerb('in der Küche kochen')?.ich, 'koche');
  assert.ok(searchVerbs('im Garten spielen').some((v) => v.infinitive === 'spielen'),
    "search 'im Garten spielen' empty");
  assert.ok(searchVerbs('zu Hause essen').some((v) => v.infinitive === 'essen'),
    "search 'zu Hause essen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: الخمسمائة والسابع/viertausendster/dreieinhalb Millionen/zehn Milliarden', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('ثلاثون بالمائة'), '30%');
  assert.equal(num('الأربعمائة والسادس'), '406');
  assert.equal(num('أربعون بالمائة'), '40%');
  assert.equal(num('الخمسمائة والسابع'), '507', "'الخمسمائة والسابع' got no badge");
  assert.equal(num('الستمائة والثامن'), '608');
  assert.equal(num('viertausendster'), '4000.');
  assert.equal(num('dreieinhalb Millionen'), '3500000');
  assert.equal(num('zehn Milliarden'), '10000000000');
  assert.equal(num('تسعة تريليونات'), '9000000000000');
  assert.equal(num('zehn Billionen'), '10000000000000');
  assert.equal(num('٦٫٥ مليار'), '6500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة محدثة/(نسخة جديدة)/[جديد]/{جديد}/«جديد»/(new version)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة جديدة'), 'Set');
  assert.equal(stripCopySuffix('Set [neue Version]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة محدثة'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة جديدة)'), 'Set');
  assert.equal(stripCopySuffix('Set [جديد]'), 'Set');
  assert.equal(stripCopySuffix('Set {جديد}'), 'Set');
  assert.equal(stripCopySuffix('Set «جديد»'), 'Set');
  assert.equal(stripCopySuffix('Set (new version)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المحدثة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة محدثة'), 'Set');
  assert.equal(stripCopySuffix('Neue Version lernen'), 'Neue Version lernen');
});

check('dictation deck: spielen/essen/sitzen/fahren phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'spielen', arabic: 'يلعب' },
    { id: '2', german: 'im Garten spielen', arabic: 'يلعب في الحديقة' },
    { id: '3', german: 'essen', arabic: 'يأكل' },
    { id: '4', german: 'zu Hause essen', arabic: 'يأكل في البيت' },
    { id: '5', german: 'sitzen', arabic: 'يجلس' },
    { id: '6', german: 'auf dem Stuhl sitzen', arabic: 'يجلس على الكرسي' },
    { id: '7', german: 'fahren', arabic: 'يسوق' },
    { id: '8', german: 'im Auto fahren', arabic: 'يسوق السيارة' },
    { id: '9', german: 'lernen', arabic: 'يتعلم' },
    { id: '10', german: 'in der Schule lernen', arabic: 'يتعلم في المدرسة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['spielen', 'essen', 'sitzen', 'fahren', 'lernen'],
    'same word dealt again Garten/Hause/Stuhl/Auto/Schule form');
});

check('grammar types: اختر الإجابة الصحيحة من الاختيارات/Setze das richtige Wort in die Lücke ein', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من بين القوسين'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fülle die Lücke mit dem passenden Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passende Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الكلمة الصحيحة لإكمال الجملة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Setze das richtige Wort in die Lücke ein'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill in the blank with the correct word'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('أكمل الجملة بالكلمة الصحيحة'), 'fill_blank');
  // Integrator partials stay partial: no matching/true-false type exists.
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
