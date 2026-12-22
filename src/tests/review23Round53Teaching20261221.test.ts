// Review23 ROUND53 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R52: deadline Einreichen bis/Einreichungsschluss/
// Abgabedatum/Stichtag/Letzte Abgabe/späteste Abgabe/Abgabe bis
// spätestens/آخر فرصة للتسليم/يُسلَّم قبل/بحد أقصى/الموعد الأقصى/
// Please submit by/Turn in by/Complete by/Homework due/Deadline is/
// تسليم الواجب يوم, Ende des Tages/قبل نهاية اليوم/by end of day,
// (Ortszeit); game Punkte erreicht/Du hast … richtig/Fragen richtig/
// نتيجة:/درجتك/أحرزت/إجابات صحيحة من أصل/Richtig:/Fragen richtig
// beantwortet, accuracy percent/vom Hundert/v. H./ثمانون بالمئة,
// passed toll gemacht/prima/klasse/wunderbar/fantastisch/عظيم/
// أبدعت/ناجح بامتياز/well done/great job/excellent/perfect/🌟,
// durations dreißig Sekunden/ساعتان ونصف/ثلاثة أرباع الساعة/
// خمس دقايق/نص ساعة/ساعة إلا ربع/دقيقة ونص; counters أحد عشر ألفا/
// عشرون ألفا/ألف وثلاثمائة/خمسة آلاف وخمسمائة/elftausend/
// zwanzigtausend/eintausendzweihundert/fünftausendfünfhundert
// across every duplicated parser; verbs jemandem etwas geben
// (double placeholder-first), principal parts gehen, ging,
// gegangen / gehen – ging – gegangen, auf stehen spaced separable,
// [trennbar]/(trennbares Verb) annotation; numerals ein Elftel/
// Zwölftel/Zwanzigstel/Hundertstel, fünfundzwanzig Prozent,
// feminine ordinals الأولى/الثانية/الحادية والعشرون, الربع/الثمن/
// ثلاثة أخماس fractions; copy نسخة (2) من:/Copy (2):/Kopie (2):/
// Set | Copy/Set / Copy; dictation auf stehen/an rufen spaced,
// Hund m./Katze f. gender abbrev, freuen sich twin, aufstehen
// (stand auf) two-word paren part; grammar Lückensätze/
// Satzergänzung/Ergänze den Satz/Fülle die Lücke aus/ترتيب الكلمات/
// أكمل الجملة/سؤال مفتوح/sentence ordering/word order exercise/
// Fehlerkorrektur/Wähle die richtige Antwort/MC question.
// ß never folded; matching/true-false stay null (integrator
// partials). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round53Teaching20261221.test.ts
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

check('deadline: Einreichen bis/Stichtag/آخر فرصة/بحد أقصى/Ende des Tages', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Einreichen bis 21.12.2026 23:59', 'Einreichungsschluss: 21.12.2026 23:59',
    'Abgabedatum: 21.12.2026 23:59', 'Stichtag: 21.12.2026 23:59',
    'Letzte Abgabe: 21.12.2026 23:59', 'späteste Abgabe 21.12.2026 23:59',
    'Abgabe bis spätestens 21.12.2026 23:59',
    'آخر فرصة للتسليم 21.12.2026 23:59', 'يُسلَّم قبل 21.12.2026 23:59',
    'يسلم قبل 21.12.2026 23:59', 'التسليم بحد أقصى 21.12.2026 23:59',
    'بحد أقصى 21.12.2026 23:59', 'الموعد الأقصى 21.12.2026 23:59',
    'أقصى موعد للتسليم 21.12.2026 23:59',
    'Please submit by 21.12.2026 23:59', 'Turn in by 21.12.2026 23:59',
    'Complete by 21.12.2026 23:59', 'Finish by 21.12.2026 23:59',
    'Homework due 21.12.2026 23:59', 'Deadline is 21.12.2026 23:59',
    'تسليم الواجب يوم 21.12.2026 الساعة 23:59',
    '21.12.2026 bis zum Ende des Tages', '21.12.2026 am Ende des Tages',
    '21.12.2026 قبل نهاية اليوم', '21.12.2026 by end of day',
    '21.12.2026 23:59 Uhr (Ortszeit)',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Abgabedatum: 21.12.2026'), '2026-12-21',
    "'Abgabedatum: …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Stichtag: 31.02.2026 23:59')),
    'impossible Stichtag date rolled over');
});

check('game: Punkte erreicht/Du hast richtig/درجتك, praise, Egyptian durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['8/10 Punkte erreicht', 8, 10], ['Du hast 8 von 10 richtig', 8, 10],
    ['8 Fragen richtig', 8, undefined], ['نتيجة: 8/10', 8, 10],
    ['درجتك 8 من 10', 8, 10], ['أحرزت 8 نقاط', 8, undefined],
    ['8 إجابات صحيحة من أصل 10', 8, 10], ['8/10 Fragen richtig', 8, 10],
    ['Richtig: 8/10', 8, 10], ['8 von 10 Fragen richtig beantwortet', 8, 10],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    if (max !== undefined) assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const [a, want] of [['80 percent', 80], ['80 vom Hundert', 80],
    ['80 v. H.', 80], ['ثمانون بالمئة', 80]] as const) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, want, `'${a}' accuracy zeroed`);
  }
  for (const passed of ['toll gemacht', 'prima', 'klasse', 'wunderbar',
    'fantastisch', 'عظيم', 'أبدعت', 'ناجح بامتياز', 'well done',
    'great job', 'excellent', 'perfect', '🌟', 'sehr erfolgreich']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['nicht toll gemacht', 'nicht prima', 'not excellent',
    'راسب', 'لم ينجح']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('dreißig Sekunden'), 30, "'dreißig Sekunden' dropped");
  assert.equal(dur('ساعتان ونصف'), 9000, "'ساعتان ونصف' dropped");
  assert.equal(dur('ثلاثة أرباع الساعة'), 2700, "'ثلاثة أرباع الساعة' dropped");
  assert.equal(dur('خمس دقايق'), 300, "'خمس دقايق' dropped");
  assert.equal(dur('عشر دقايق'), 600, "'عشر دقايق' dropped");
  assert.equal(dur('نص ساعة'), 1800, "'نص ساعة' dropped");
  assert.equal(dur('ساعة إلا ربع'), 2700, "'ساعة إلا ربع' dropped");
  assert.equal(dur('دقيقة ونص'), 90, "'دقيقة ونص' dropped");
});

check('counters: أحد عشر ألفا/elftausend survive every parser', () => {
  const forms: Array<[string, number]> = [
    ['أحد عشر ألفا', 11000], ['اثنا عشر ألفا', 12000],
    ['عشرون ألفا', 20000], ['ثلاثون ألفا', 30000],
    ['ألف وثلاثمائة', 1300], ['ألفان وثلاثمائة', 2300],
    ['خمسة آلاف وخمسمائة', 5500], ['أربعة آلاف وخمسمائة', 4500],
    ['ألف ومائة وخمسون', 1150], ['ألف ومئتان وخمسون', 1250],
    ['elftausend', 11000], ['zwölftausend', 12000],
    ['zwanzigtausend', 20000], ['dreißigtausend', 30000],
    ['eintausendzweihundert', 1200], ['zweitausenddreihundert', 2300],
    ['fünftausendfünfhundert', 5500], ['viertausendfünfhundert', 4500],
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
      { lastReadGlobal: form } as any).lastReadGlobal, Math.min(want, 6236),
      `quran ${form} reset — khatma position lost (6236 = total ayahs cap)`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: double placeholder-first, principal parts, spaced separable', () => {
  assert.equal(getVerbByInfinitive('jemandem etwas geben')?.infinitive, 'geben',
    "'jemandem etwas geben' found nothing");
  assert.equal(getVerbByInfinitive('etwas jemandem geben')?.infinitive, 'geben');
  assert.equal(getVerbByInfinitive('jmdm. etwas geben')?.infinitive, 'geben');
  assert.equal(getVerbByInfinitive('jemanden etwas fragen')?.infinitive, 'fragen');
  assert.equal(getVerbByInfinitive('gehen, ging, gegangen')?.infinitive, 'gehen',
    "'gehen, ging, gegangen' found nothing");
  assert.equal(getVerbByInfinitive('gehen – ging – gegangen')?.infinitive, 'gehen');
  assert.equal(getVerbByInfinitive('aufstehen, stand auf, aufgestanden')?.infinitive, 'aufstehen');
  assert.equal(getVerbByInfinitive('lesen – las – gelesen')?.infinitive, 'lesen');
  assert.equal(getVerbByInfinitive('auf stehen')?.infinitive, 'aufstehen',
    "'auf stehen' found nothing");
  assert.equal(getVerbByInfinitive('an rufen')?.infinitive, 'anrufen');
  assert.equal(getVerbByInfinitive('aufstehen [trennbar]')?.infinitive, 'aufstehen');
  assert.equal(getVerbByInfinitive('sich freuen [reflexiv]')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('aufstehen (trennbares Verb)')?.infinitive, 'aufstehen');
  assert.equal(getVerbByInfinitive('sich freuen (reflexives Verb)')?.infinitive, 'sich freuen');
  assert.equal(conjugateGermanVerb('jemandem etwas geben')?.ich, 'gebe');
  assert.equal(conjugateGermanVerb('gehen, ging, gegangen')?.ich, 'gehe');
  assert.equal(conjugateGermanVerb('auf stehen')?.ich, 'stehe auf');
  assert.ok(searchVerbs('jemandem etwas geben').some((v) => v.infinitive === 'geben'),
    "search 'jemandem etwas geben' empty");
  assert.ok(searchVerbs('auf stehen').some((v) => v.infinitive === 'aufstehen'),
    "search 'auf stehen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: Elftel/Hundertstel, feminine ordinal, أخماس', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('ein Elftel'), '1/11', "'ein Elftel' got no badge");
  assert.equal(num('ein Zwölftel'), '1/12');
  assert.equal(num('ein Zwanzigstel'), '1/20');
  assert.equal(num('ein Hundertstel'), '1/100');
  assert.equal(num('fünfundzwanzig Prozent'), '25%');
  assert.equal(num('الأولى'), '1.', "'الأولى' got no badge");
  assert.equal(num('الثانية'), '2.');
  assert.equal(num('العاشرة'), '10.');
  assert.equal(num('الحادية والعشرون'), '21.');
  assert.equal(num('الثالثة والعشرون'), '23.');
  assert.equal(num('الربع'), '1/4');
  assert.equal(num('الثلث'), '1/3');
  assert.equal(num('الثمن'), '1/8');
  assert.equal(num('السبع'), '1/7');
  assert.equal(num('التسع'), '1/9');
  assert.equal(num('ثلاثة أخماس'), '3/5');
  assert.equal(num('أربعة أخماس'), '4/5');
  assert.equal(num('خمسة أسداس'), '5/6');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: numbered colon copy prefix, pipe/slash suffix', () => {
  assert.equal(stripCopySuffix('نسخة (2) من: Set'), 'Set');
  assert.equal(stripCopySuffix('Copy (2): Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie (2): Set'), 'Set');
  assert.equal(stripCopySuffix('Set | Copy'), 'Set');
  assert.equal(stripCopySuffix('Set / Copy'), 'Set');
  assert.equal(stripCopySuffix('Set | Kopie'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: spaced separable/gender abbrev/sich twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'aufstehen', arabic: 'يستيقظ' },
    { id: '2', german: 'auf stehen', arabic: 'يستيقظ' },
    { id: '3', german: 'aufstehen (stand auf)', arabic: 'يستيقظ' },
    { id: '4', german: 'anrufen', arabic: 'يتصل' },
    { id: '5', german: 'an rufen', arabic: 'يتصل' },
    { id: '6', german: 'der Hund', arabic: 'كلب' },
    { id: '7', german: 'Hund m.', arabic: 'كلب' },
    { id: '8', german: 'die Katze', arabic: 'قطة' },
    { id: '9', german: 'Katze f.', arabic: 'قطة' },
    { id: '10', german: 'sich freuen', arabic: 'يفرح' },
    { id: '11', german: 'freuen sich', arabic: 'يفرح' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['aufstehen', 'anrufen', 'der Hund', 'die Katze', 'sich freuen'],
    'same word dealt again spaced/gender-abbrev/sich-flipped');
});

check('grammar types: Lückensätze/Satzergänzung/ترتيب الكلمات/Fehlerkorrektur', () => {
  assert.equal(canonicalGrammarExerciseType('Lückensätze'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Satzergänzung'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze den Satz'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Fülle die Lücke aus'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('ترتيب الكلمات'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('أكمل الجملة'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('سؤال مفتوح'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('sentence ordering'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('word order exercise'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Fehlerkorrektur'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('richtige Antwort wählen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Antwort wählen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('MC question'), 'multiple_choice');
  // Integrator partials stay partial: no matching/true-false type exists.
  assert.equal(canonicalGrammarExerciseType('matching'), null);
  assert.equal(canonicalGrammarExerciseType('true_false'), null);
  assert.equal(canonicalGrammarExerciseType('Zuordnung'), null);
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
