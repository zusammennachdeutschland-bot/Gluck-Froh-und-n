// Review23 ROUND50 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R49: deadline compound prefixes (Abgabe bis/
// Einreichung bis zum/Letzter Abgabetermin/آخر موعد للتسليم/يغلق/
// التسليم قبل/Closes/Due … at), bare UTC + '(UTC+02:00)' + Cairo
// time/بتوقيت القاهرة + 'Uhr.' + 'Mo.,' + '23.59h'; game labelled/
// word scores (acht Punkte/Score: 8/النتيجة/٨ نقاط/eight out of
// ten/8 richtige Antworten/80% richtig/8 : 10), passed ✓ bestanden/
// super/ممتاز, durations 1:30 Minuten/1 min 30 sec/ثلاثون ثانية/
// ربع دقيقة/ساعتان/halbe Stunde/Viertelstunde; counters مئتان/
// ألف ومائة/خمسة آلاف/zweihundert/eintausend/zweitausend across
// every duplicated parser; verbs auxiliary paren (aufstehen (ist)/
// gehen (ist gegangen)) + aus-government (bestehen aus/kommen aus);
// numerals fractions 1/2, dotted ordinal 1., anderthalb, Arabic
// ordinals الأول…العاشر; copy نسخة Set/Copy_2_of_Set/Kopie 2: Set;
// dictation article-paren (Hund (der)), separable pipe (auf|stehen),
// grammar-note paren (Plural:/Komparativ:/er liest); grammar type
// aliases mcq/Lückentext/gap-fill/Satzbau/Kurzantwort. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round50Teaching20261221.test.ts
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

check('deadline: compound prefixes, bare/paren zone, Cairo time, Mo., 23.59h', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Abgabe bis 21.12.2026 23:59', 'Einreichung bis zum 21.12.2026 23:59',
    'Letzter Abgabetermin: 21.12.2026 23:59', 'آخر موعد للتسليم 21.12.2026 23:59',
    'يغلق 21.12.2026 23:59', 'التسليم قبل 21.12.2026 23:59',
    'Closes 21.12.2026 23:59', 'Due: Dec 21, 2026 at 11:59 PM',
    '21.12.2026 23:59 (UTC+02:00)', '21.12.2026 23:59 Cairo time',
    '21.12.2026 23:59 بتوقيت القاهرة', '21.12.2026 23:59 Uhr.',
    'Mo., 21.12.2026 23:59', '21.12.2026 23.59h',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(parseHomeworkDateMs('21.12.2026 21:59 UTC'), pm,
    "bare 'UTC' must convert, not read as Cairo");
  assert.equal(homeworkDeadlineToCairoDateInput('Abgabe bis 21.12.2026'), '2026-12-21',
    "'Abgabe bis …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Abgabe bis 31.02.2026 23:59')),
    'impossible prefixed date rolled over');
});

check('game: labelled/word scores, ✓ bestanden/super/ممتاز, fresh durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['acht Punkte', 8, undefined], ['8 P.', 8, undefined],
    ['Score: 8', 8, undefined], ['Punktzahl: 8', 8, undefined],
    ['النتيجة: 8', 8, undefined], ['٨ نقاط', 8, undefined],
    ['8 out of ten', 8, 10], ['eight out of ten', 8, 10],
    ['8 richtige Antworten', 8, undefined], ['8 correct answers', 8, undefined],
    ['80% richtig', 80, undefined], ['8 : 10', 8, 10],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const passed of ['✓ bestanden', 'super', 'toll', 'bravo', 'ممتاز', 'جيد جداً']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['nicht super', 'غير ممتاز']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('1:30 Minuten'), 90, "'1:30 Minuten' dropped");
  assert.equal(dur('1 min 30 sec'), 90, "'1 min 30 sec' dropped");
  assert.equal(dur('ثلاثون ثانية'), 30, "'ثلاثون ثانية' dropped");
  assert.equal(dur('ربع دقيقة'), 15, "'ربع دقيقة' dropped");
  assert.equal(dur('ساعتان'), 7200, "'ساعتان' dropped");
  assert.equal(dur('eine halbe Stunde'), 1800, "'eine halbe Stunde' dropped");
  assert.equal(dur('halbe Stunde'), 1800, "'halbe Stunde' dropped");
  assert.equal(dur('eine Viertelstunde'), 900, "'eine Viertelstunde' dropped");
});

check('counters: مئتان/ألف ومائة/خمسة آلاف/zweihundert survive every parser', () => {
  const forms: Array<[string, number]> = [
    ['مئتان', 200], ['مائتين', 200], ['ألف ومائة', 1100], ['خمسة آلاف', 5000],
    ['zweihundert', 200], ['dreihundert', 300],
    ['einhundert', 100], ['eintausend', 1000], ['zweitausend', 2000],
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

check('verbs: auxiliary paren + aus-government resolve, conjugate, search', () => {
  assert.equal(getVerbByInfinitive('aufstehen (ist)')?.infinitive, 'aufstehen',
    "'aufstehen (ist)' found nothing");
  assert.equal(getVerbByInfinitive('gehen (ist gegangen)')?.infinitive, 'gehen');
  assert.equal(getVerbByInfinitive('fahren (ist)')?.infinitive, 'fahren');
  assert.equal(getVerbByInfinitive('haben (hat)')?.infinitive, 'haben');
  assert.equal(getVerbByInfinitive('bestehen aus')?.infinitive, 'bestehen',
    "'bestehen aus' found nothing");
  assert.equal(getVerbByInfinitive('kommen aus')?.infinitive, 'kommen');
  assert.equal(getVerbByInfinitive('sich bedanken für')?.infinitive, 'sich bedanken');
  assert.equal(conjugateGermanVerb('aufstehen (ist)')?.ich, 'stehe auf');
  assert.equal(conjugateGermanVerb('bestehen aus')?.ich, 'bestehe');
  assert.ok(searchVerbs('bestehen aus').some((v) => v.infinitive === 'bestehen'),
    "search 'bestehen aus' empty");
  assert.ok(searchVerbs('gehen (ist gegangen)').some((v) => v.infinitive === 'gehen'),
    "search 'gehen (ist gegangen)' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: fractions, dotted ordinal, anderthalb, Arabic ordinals', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('1/2'), '1/2', "'1/2' got no badge");
  assert.equal(num('1/4'), '1/4');
  assert.equal(num('3/4'), '3/4');
  assert.equal(num('1.'), '1.', "'1.' got no badge");
  assert.equal(num('10.'), '10.');
  assert.equal(num('anderthalb'), '1,5', "'anderthalb' got no badge");
  assert.equal(num('eineinhalb'), '1,5');
  assert.equal(num('zweieinhalb'), '2,5');
  assert.equal(num('الأول'), '1.', "'الأول' got no badge");
  assert.equal(num('الثاني'), '2.');
  assert.equal(num('الثالث'), '3.');
  assert.equal(num('العاشر'), '10.');
  assert.equal(num('Hund', 'الأول'), '1.');
  assert.equal(num('1/0'), undefined);
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: bare نسخة / underscored-numbered / colon-numbered copy', () => {
  assert.equal(stripCopySuffix('نسخة Set'), 'Set');
  assert.equal(stripCopySuffix('Copy_2_of_Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie_2_von_Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie 2: Set'), 'Set');
  assert.equal(stripCopySuffix('Copy 2: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة ٢: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة القرآن'), 'نسخة القرآن');
});

check('dictation deck: article-paren / separable pipe / grammar-note twins once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'der Hund', arabic: 'كلب' },
    { id: '2', german: 'Hund (der)', arabic: 'كلب' },
    { id: '3', german: 'die Katze', arabic: 'قطة' },
    { id: '4', german: 'Katze (die)', arabic: 'قطة' },
    { id: '5', german: 'aufstehen', arabic: 'يستيقظ' },
    { id: '6', german: 'auf|stehen', arabic: 'يستيقظ' },
    { id: '7', german: 'das Haus', arabic: 'بيت' },
    { id: '8', german: 'Haus (Plural: Häuser)', arabic: 'بيت' },
    { id: '9', german: 'schön', arabic: 'جميل' },
    { id: '10', german: 'schön (Komparativ: schöner)', arabic: 'جميل' },
    { id: '11', german: 'lesen', arabic: 'يقرأ' },
    { id: '12', german: 'lesen (er liest)', arabic: 'يقرأ' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['der Hund', 'die Katze', 'aufstehen', 'das Haus', 'schön', 'lesen'],
    'same word dealt again with article/pipe/grammar note');
});

check('grammar types: mcq/Lückentext/gap-fill/Satzbau/Kurzantwort aliases', () => {
  assert.equal(canonicalGrammarExerciseType('mcq'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('MC'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Lückentext'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('gap-fill'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('fill-in-the-blank'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('word-order'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Satzbau'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Kurzantwort'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('matching'), null);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
