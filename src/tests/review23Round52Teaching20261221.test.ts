// Review23 ROUND52 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R51: deadline Abgabetermin/einschließlich/Submit by/
// Submission deadline/Hand in by/Due date/Fälligkeitsdatum/
// Einsendung/Hausaufgabe bis, آخر يوم للتسليم/يجب التسليم قبل/سلّم قبل/
// موعد الاستحقاق/التسليم في, قبل منتصف الليل/vor Mitternacht/
// before midnight; game Punktzahl:/Dein Ergebnis:/نتيجتك fraction
// labels, acht/zehn word-slash, richtige Antworten von, richtig
// beantwortet/✅ suffix, passed مبروك/🏅/🥇/💯/erfolgreich
// abgeschlossen/sehr gut gemacht/أحسنت صنعا/gut, durations دقيقة
// واحدة/ساعة واحدة/عشر ثوانٍ/1h30/نصف ساعة و5 دقائق; counters
// ستة…عشرة آلاف/ألف وخمسمائة/ثلثمائة/سبعمائة/ثمانمائة/اربعمائة/
// viertausend…neuntausend/zweihundertfünfzig/eintausendfünfhundert
// across every duplicated parser; verbs [+Akk.] bracket,
// (trennbar)/(sep.)/(reflexiv) annotation, auf-stehen hyphen,
// principal-part paren gehen (ging)/lesen (liest); numerals
// Fünftel…Zehntel, percent 50%/fünfzig Prozent/٥٠٪, Arabic
// الحادي والعشرون ordinal, الخمس/سدس/العشر fractions; copy
// 'نسخة من: Set'/'Kopie von: Set'/'Copy of: Set' colon-of prefix;
// dictation auf-stehen/auf/stehen/an-rufen hyphen/slash twins;
// grammar cloze/Satz bilden/Sätze ordnen/Wörter ordnen/offene
// Frage/Fehler korrigieren/richtigen Satz wählen/اختر الإجابة
// الصحيحة/رتب الكلمات. ß never folded; matching/true-false stay
// null (integrator partials). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round52Teaching20261221.test.ts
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

check('deadline: Abgabetermin/einschließlich/Submit by/آخر يوم/قبل منتصف الليل', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Abgabetermin: 21.12.2026 23:59', 'Abgabetermin:21.12.2026 23:59',
    'bis einschließlich 21.12.2026 23:59', 'einschließlich 21.12.2026 23:59',
    'Submit by 21.12.2026 23:59', 'Submission deadline: 21.12.2026 23:59',
    'Hand in by 21.12.2026 23:59', 'Due date: 21.12.2026 23:59',
    'Fälligkeitsdatum: 21.12.2026 23:59', 'Einsendung bis 21.12.2026 23:59',
    'Hausaufgabe bis 21.12.2026 23:59',
    'آخر يوم للتسليم 21.12.2026 23:59', 'يجب التسليم قبل 21.12.2026 23:59',
    'سلّم قبل 21.12.2026 23:59', 'سلم قبل 21.12.2026 23:59',
    'موعد الاستحقاق 21.12.2026 23:59', 'التسليم في 21.12.2026 23:59',
    '21.12.2026 قبل منتصف الليل', '21.12.2026 vor Mitternacht',
    '21.12.2026 before midnight',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Abgabetermin: 21.12.2026'), '2026-12-21',
    "'Abgabetermin: …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Abgabetermin: 31.02.2026 23:59')),
    'impossible Abgabetermin date rolled over');
});

check('game: Punktzahl/Ergebnis labels, word-slash, praise passed, fresh durations', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['Punktzahl: 8/10', 8, 10], ['Dein Ergebnis: 8 von 10', 8, 10],
    ['نتيجتك ٨ من ١٠', 8, 10], ['acht/zehn', 8, 10],
    ['8 richtige Antworten von 10', 8, 10],
    ['8/10 richtig beantwortet', 8, 10], ['8/10 ✅', 8, 10],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const passed of ['مبروك', '🏅', '🥇', '💯', 'erfolgreich abgeschlossen',
    'sehr gut gemacht', 'أحسنت صنعا', 'gut']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, true, `'${passed}' marked failed`);
  }
  for (const passed of ['nicht gut', 'nicht erfolgreich abgeschlossen', 'knapp nicht bestanden']) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, maxScore: 10, passed } as any);
    assert.equal(r?.passed, false, `'${passed}' passed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('دقيقة واحدة'), 60, "'دقيقة واحدة' dropped");
  assert.equal(dur('ساعة واحدة'), 3600, "'ساعة واحدة' dropped");
  assert.equal(dur('عشر ثوانٍ'), 10, "'عشر ثوانٍ' dropped");
  assert.equal(dur('1h30'), 5400, "'1h30' dropped");
  assert.equal(dur('نصف ساعة و5 دقائق'), 2100, "'نصف ساعة و5 دقائق' dropped");
});

check('counters: ستة آلاف/ثلثمائة/viertausend survive every parser', () => {
  const forms: Array<[string, number]> = [
    ['ستة آلاف', 6000], ['سبعة آلاف', 7000], ['ثمانية آلاف', 8000],
    ['تسعة آلاف', 9000], ['عشرة آلاف', 10000], ['ألف وخمسمائة', 1500],
    ['ألفان وخمسمائة', 2500], ['ثلثمائة', 300], ['اربعمائة', 400],
    ['سبعمائة', 700], ['ثمانمائة', 800], ['viertausend', 4000],
    ['sechtausend', 6000], ['siebentausend', 7000],
    ['achttausend', 8000], ['neuntausend', 9000],
    ['zweihundertfünfzig', 250], ['eintausendfünfhundert', 1500],
    ['zweitausendfünfhundert', 2500],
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

check('verbs: [+Akk.] bracket, (trennbar)/(reflexiv), hyphen, principal-part paren', () => {
  assert.equal(getVerbByInfinitive('warten auf [+Akk.]')?.infinitive, 'warten',
    "'warten auf [+Akk.]' found nothing");
  assert.equal(getVerbByInfinitive('helfen [+Dat.]')?.infinitive, 'helfen');
  assert.equal(getVerbByInfinitive('aufstehen (trennbar)')?.infinitive, 'aufstehen',
    "'aufstehen (trennbar)' found nothing");
  assert.equal(getVerbByInfinitive('anrufen (sep.)')?.infinitive, 'anrufen');
  assert.equal(getVerbByInfinitive('sich freuen (reflexiv)')?.infinitive, 'sich freuen');
  assert.equal(getVerbByInfinitive('auf-stehen')?.infinitive, 'aufstehen',
    "'auf-stehen' found nothing");
  assert.equal(getVerbByInfinitive('an-rufen')?.infinitive, 'anrufen');
  assert.equal(getVerbByInfinitive('gehen (ging)')?.infinitive, 'gehen',
    "'gehen (ging)' found nothing");
  assert.equal(getVerbByInfinitive('lesen (liest)')?.infinitive, 'lesen');
  assert.equal(conjugateGermanVerb('aufstehen (trennbar)')?.ich, 'stehe auf');
  assert.equal(conjugateGermanVerb('auf-stehen')?.ich, 'stehe auf');
  assert.equal(conjugateGermanVerb('gehen (ging)')?.ich, 'gehe');
  assert.equal(conjugateGermanVerb('warten auf [+Akk.]')?.ich, 'warte');
  assert.ok(searchVerbs('aufstehen (trennbar)').some((v) => v.infinitive === 'aufstehen'),
    "search 'aufstehen (trennbar)' empty");
  assert.ok(searchVerbs('auf-stehen').some((v) => v.infinitive === 'aufstehen'),
    "search 'auf-stehen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: -tel fractions, percent, Arabic ordinal/fractions', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('ein Fünftel'), '1/5', "'ein Fünftel' got no badge");
  assert.equal(num('zwei Fünftel'), '2/5');
  assert.equal(num('drei Fünftel'), '3/5');
  assert.equal(num('ein Sechstel'), '1/6');
  assert.equal(num('ein Siebtel'), '1/7');
  assert.equal(num('ein Achtel'), '1/8');
  assert.equal(num('ein Neuntel'), '1/9');
  assert.equal(num('ein Zehntel'), '1/10');
  assert.equal(num('50%'), '50%', "'50%' got no badge");
  assert.equal(num('50 Prozent'), '50%');
  assert.equal(num('fünfzig Prozent'), '50%');
  assert.equal(num('٥٠٪'), '50%');
  assert.equal(num('الحادي والعشرون'), '21.', "'الحادي والعشرون' got no badge");
  assert.equal(num('الثاني والعشرون'), '22.');
  assert.equal(num('الخمس'), '1/5');
  assert.equal(num('سدس'), '1/6');
  assert.equal(num('السدس'), '1/6');
  assert.equal(num('العشر'), '1/10');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: colon-of copy prefix (نسخة من:/Kopie von:/Copy of:)', () => {
  assert.equal(stripCopySuffix('نسخة من: Set'), 'Set');
  assert.equal(stripCopySuffix('Kopie von: Set'), 'Set');
  assert.equal(stripCopySuffix('Copy of: Set'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: hyphen/slash separable twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'aufstehen', arabic: 'يستيقظ' },
    { id: '2', german: 'auf-stehen', arabic: 'يستيقظ' },
    { id: '3', german: 'auf/stehen', arabic: 'يستيقظ' },
    { id: '4', german: 'anrufen', arabic: 'يتصل' },
    { id: '5', german: 'an-rufen', arabic: 'يتصل' },
    { id: '6', german: 'an/rufen', arabic: 'يتصل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['aufstehen', 'anrufen'],
    'same separable verb dealt again with hyphen/slash');
});

check('grammar types: cloze/Satz bilden/offene Frage/اختر الإجابة الصحيحة', () => {
  assert.equal(canonicalGrammarExerciseType('cloze'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Cloze-Test'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Satz bilden'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Sätze ordnen'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Wörter ordnen'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('offene Frage'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('Fehler korrigieren'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('Korrigiere den Fehler'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('finde den Fehler'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('richtigen Satz wählen'), 'choose_correct_sentence');
  assert.equal(canonicalGrammarExerciseType('Wähle den richtigen Satz'), 'choose_correct_sentence');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('رتب الكلمات'), 'sentence_ordering');
  // Integrator partials stay partial: no matching/true-false type exists.
  assert.equal(canonicalGrammarExerciseType('matching'), null);
  assert.equal(canonicalGrammarExerciseType('true_false'), null);
  assert.equal(canonicalGrammarExerciseType('Zuordnung'), null);
  assert.equal(canonicalGrammarExerciseType('richtig oder falsch'), null);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
