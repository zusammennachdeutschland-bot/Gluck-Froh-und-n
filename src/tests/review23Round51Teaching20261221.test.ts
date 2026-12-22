// Review23 ROUND51 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R50: deadline no-space colon labels (Abgabe:/Deadline:/
// آخر موعد:), compound spätestens, Einreichung/Abgabeschluss/موعد
// التسليم/الموعد النهائي للتسليم, am/den/Montag den, semicolon,
// bare +02:00 / (UTC +02:00), Kairo/Egypt time/بتوقيت مصر; game
// 8 aus 10/حصل على/إجابات صحيحة/Ergebnis:/achtzig Prozent/8/10 ⭐/
// Du hast 8 Punkte, passed sehr gut/ausgezeichnet/رائع/برافو/👏/🎉/
// ناجح ✓, durations ساعة وربع/ثلاث دقائق ونصف/خمس وأربعون ثانية;
// counters أربعة آلاف/ثلاثمائة…تسعمائة/ألف ومئتان/vierhundert/
// dreitausend/fünftausend across every duplicated parser; verbs
// (+Akk.)/(+Dat.) case paren, sich zu freuen, auf/stehen slash;
// numerals fraction words (ein Drittel/die Hälfte/نصف/ثلاثة أرباع),
// unicode ½/1½, ordinal endings erster/zwanzigster/العشرون; copy
// Duplicate:/Duplikat: colon prefix; dictation auf·stehen/auf•stehen
// middle-dot twins; grammar single-choice/Lücke/Ergänzen/
// Wortstellung/Freitext/أكمل/ترتيب الجمل aliases. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round51Teaching20261221.test.ts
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

check('deadline: colon labels, spätestens compound, am/den, semicolon, zone/Egypt', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Abgabe:21.12.2026 23:59', 'Deadline:21.12.2026 23:59',
    'Fällig:21.12.2026 23:59', 'آخر موعد:21.12.2026 23:59',
    'Abgabe bis spätestens 21.12.2026 23:59',
    'Spätestens bis 21.12.2026 23:59',
    'Einreichung: 21.12.2026 23:59', 'Abgabeschluss: 21.12.2026 23:59',
    'موعد التسليم 21.12.2026 23:59', 'الموعد النهائي للتسليم 21.12.2026 23:59',
    'Montag, den 21. Dezember 2026 23:59', 'am 21.12.2026 23:59',
    'den 21.12.2026 23:59', '21.12.2026; 23:59',
    '21.12.2026 23:59 +02:00', '21.12.2026 23:59 (UTC +02:00)',
    '21.12.2026 23:59 Kairo', '21.12.2026 23:59 Egypt time',
    '21.12.2026 23:59 بتوقيت مصر', '21.12.2026 23:59 (Egypt)',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Abgabeschluss: 21.12.2026'), '2026-12-21',
    "'Abgabeschluss: …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Abgabe:31.02.2026 23:59')),
    'impossible colon-labelled date rolled over');
});

check('game: aus/حصل على/Ergebnis scores, praise passed, fresh durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['8 aus 10', 8, 10], ['8 aus zehn', 8, 10],
    ['حصل على 8 من 10', 8, 10], ['8/10 إجابات صحيحة', 8, 10],
    ['Ergebnis: 8/10', 8, 10], ['achtzig Prozent', 80, undefined],
    ['8/10 ⭐', 8, 10], ['8 von 10 Fragen', 8, 10],
    ['Du hast 8 Punkte', 8, undefined], ['نتيجتك 8', 8, undefined],
    ['ثماني نقاط', 8, undefined], ['8 أسئلة صحيحة', 8, undefined],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const passed of ['sehr gut', 'ausgezeichnet', 'رائع', 'برافو', '👏', '🎉', 'ناجح ✓']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['nicht sehr gut', 'غير رائع', 'sehr schlecht']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ساعة وربع'), 4500, "'ساعة وربع' dropped");
  assert.equal(dur('ثلاث دقائق ونصف'), 210, "'ثلاث دقائق ونصف' dropped");
  assert.equal(dur('خمس وأربعون ثانية'), 45, "'خمس وأربعون ثانية' dropped");
});

check('counters: أربعة آلاف/ثلاثمائة/vierhundert survive every parser', () => {
  const forms: Array<[string, number]> = [
    ['أربعة آلاف', 4000], ['ثلاثمائة', 300], ['أربعمائة', 400],
    ['ستمائة', 600], ['تسعمائة', 900], ['ألف ومئتان', 1200],
    ['ألفان ومائة', 2100], ['vierhundert', 400], ['sechshundert', 600],
    ['dreitausend', 3000], ['fünftausend', 5000],
  ];
  for (const [form, want] of forms) {
    assert.equal(normalizeTasbih(
      { count: form, total: form, date: '2026-12-21' } as any, '2026-12-21').count,
      want, `tasbih ${form} zeroed`);
    assert.equal(restoreGamificationStateFromSnapshot(
      { points: form } as any, 10).points, want, `points ${form} reset`);
    assert.equal(sanitizeLernstudioGameResult({
      id: 'g', setId: 's', score: form, accuracy: 80,
      passed: true, playedAt: Date.now(),
    } as any)?.score, want, `game score ${form} zeroed`);
    assert.equal(normalizeQuranReadingState(
      { lastReadGlobal: form } as any).lastReadGlobal, want,
      `quran ${form} reset — khatma position lost`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: (+Akk.)/(+Dat.) paren, sich zu …, slash separable resolve', () => {
  assert.equal(getVerbByInfinitive('warten auf (+Akk)')?.infinitive, 'warten',
    "'warten auf (+Akk)' found nothing");
  assert.equal(getVerbByInfinitive('warten auf (+ Akk.)')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('helfen (+Dat.)')?.infinitive, 'helfen');
  assert.equal(getVerbByInfinitive('sich freuen auf (+Akk.)')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('denken an (+Akk.)')?.infinitive, 'denken');
  assert.equal(getVerbByInfinitive('sich zu freuen')?.infinitive, 'sich freuen',
    "'sich zu freuen' found nothing");
  assert.equal(getVerbByInfinitive('auf/stehen')?.infinitive, 'aufstehen',
    "'auf/stehen' found nothing");
  assert.equal(getVerbByInfinitive('an/rufen')?.infinitive, 'anrufen');
  assert.equal(conjugateGermanVerb('warten auf (+Akk.)')?.ich, 'warte');
  assert.equal(conjugateGermanVerb('sich zu freuen')?.ich, 'freue mich');
  assert.equal(conjugateGermanVerb('auf/stehen')?.ich, 'stehe auf');
  assert.ok(searchVerbs('warten auf (+Akk.)').some((v) => v.infinitive === 'warten'),
    "search 'warten auf (+Akk.)' empty");
  assert.ok(searchVerbs('auf/stehen').some((v) => v.infinitive === 'aufstehen'),
    "search 'auf/stehen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: fraction words, unicode fractions, ordinal endings', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('ein Drittel'), '1/3', "'ein Drittel' got no badge");
  assert.equal(num('zwei Drittel'), '2/3');
  assert.equal(num('ein Viertel'), '1/4');
  assert.equal(num('drei Viertel'), '3/4');
  assert.equal(num('die Hälfte'), '1/2');
  assert.equal(num('½'), '1/2');
  assert.equal(num('¼'), '1/4');
  assert.equal(num('¾'), '3/4');
  assert.equal(num('1½'), '1 1/2');
  assert.equal(num('1 1/2'), '1 1/2');
  assert.equal(num('نصف'), '1/2');
  assert.equal(num('ربع'), '1/4');
  assert.equal(num('ثلث'), '1/3');
  assert.equal(num('ثلاثة أرباع'), '3/4');
  assert.equal(num('erster'), '1.');
  assert.equal(num('zweiter'), '2.');
  assert.equal(num('zwanzigster'), '20.');
  assert.equal(num('einundzwanzigster'), '21.');
  assert.equal(num('العشرون'), '20.');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Duplicate:/Duplikat: colon prefix', () => {
  assert.equal(stripCopySuffix('Duplicate: Set'), 'Set');
  assert.equal(stripCopySuffix('Duplikat: Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate:Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: middle-dot separable twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'aufstehen', arabic: 'يستيقظ' },
    { id: '2', german: 'auf·stehen', arabic: 'يستيقظ' },
    { id: '3', german: 'auf•stehen', arabic: 'يستيقظ' },
    { id: '4', german: 'anrufen', arabic: 'يتصل' },
    { id: '5', german: 'an·rufen', arabic: 'يتصل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['aufstehen', 'anrufen'],
    'same separable verb dealt again with middle dot');
});

check('grammar types: single-choice/Lücke/Ergänzen/Wortstellung/Freitext/أكمل', () => {
  assert.equal(canonicalGrammarExerciseType('single_choice'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('single choice'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('multiple choice question'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Lücke'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänzen'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill the blank'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill the gaps'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Satzordnung'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Wortstellung'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('build a sentence'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Freitext'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('correct the mistake'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('error correction'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('choose the correct sentence'), 'choose_correct_sentence');
  assert.equal(canonicalGrammarExerciseType('أكمل'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('ترتيب الجمل'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('matching'), null);
  assert.equal(canonicalGrammarExerciseType('true_false'), null);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
