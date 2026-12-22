// Review23 ROUND56 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R55: deadline Abgabe erfolgt bis/Zu bearbeiten bis/
// Frist endet/Einsendefrist/ينتهي موعد التسليم/يرجى التسليم قبل/
// Submission deadline is/Due no later than/Homework is due; game
// Endstand/Spielstand/richtige Fragen/correct questions/answers
// correct/من 10 صحيحة/Sterne:/stars out of/من 5 نجوم/Punkte
// erreicht, accuracy Trefferquote/نسبة الإجابات الصحيحة, duration
// neunzig Sekunden/ninety seconds/eine Minute dreißig, passed
// bestanden mit Auszeichnung/passed with distinction (negations
// stay failed); counters ملياران/ثلاثة مليارات/نصف مليون/مليون
// ونصف/ألف مليون/عشرون مليونا/eineinhalb Millionen/1,5 Millionen/
// zwanzig Millionen across every duplicated parser (caps kept);
// verbs sich die Schuhe anziehen/die Zähne putzen/Platz nehmen/
// sich Zeit nehmen; numerals Siebzehntel/Dreißigstel/Milliardstel,
// الربعان/سبعة أثمان/المليار/الثلاثون/نصف المليون/ein Dutzend;
// copy نسخة جديدة من/Another copy of/Neue Kopie von/(another copy);
// dictation die Zähne putzen/Platz nehmen twins; grammar
// Lückentextaufgabe/Ergänze die Sätze/اختر الصواب/circle the
// correct answer/Ordne die Sätze/تصحيح الخطأ/short response.
// ß never folded; matching/true-false/star stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round56Teaching20261221.test.ts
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

check('deadline: erfolgt/bearbeiten/Frist endet/يرجى التسليم/no later than', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  for (const s of [
    'Abgabe erfolgt bis 21.12.2026 23:59',
    'Einreichung erfolgt bis 21.12.2026 23:59',
    'Zu bearbeiten bis 21.12.2026 23:59', 'Bearbeiten bis 21.12.2026 23:59',
    'Hausaufgabe erledigen bis 21.12.2026 23:59',
    'Bitte erledigen bis 21.12.2026 23:59',
    'Frist endet am 21.12.2026 23:59', 'Frist läuft bis 21.12.2026 23:59',
    'Einsendefrist 21.12.2026 23:59', 'Abgabefrist endet 21.12.2026 23:59',
    'Letzter Einsendetermin 21.12.2026 23:59',
    'Spätester Abgabetermin 21.12.2026 23:59',
    'ينتهي موعد التسليم 21.12.2026 23:59', 'انتهاء التسليم 21.12.2026 23:59',
    'الموعد الأخير للتسليم 21.12.2026 23:59',
    'أخر موعد للتسليم 21.12.2026 23:59',
    'يجب تسليم الواجب قبل 21.12.2026 23:59',
    'يجب الانتهاء قبل 21.12.2026 23:59',
    'على الطالب التسليم قبل 21.12.2026 23:59',
    'يرجى التسليم قبل 21.12.2026 23:59',
    'يرجى إرسال الواجب قبل 21.12.2026 23:59',
    'إرسال الواجب قبل 21.12.2026 23:59',
    'Submission deadline is 21.12.2026 23:59',
    'Due no later than 21.12.2026 23:59',
    'Complete no later than 21.12.2026 23:59',
    'Finish no later than 21.12.2026 23:59',
    'Homework is due 21.12.2026 23:59', 'Assignment due 21.12.2026 23:59',
    'Please complete by 21.12.2026 23:59',
    'Please finish by 21.12.2026 23:59',
    'spätestens am 21.12.2026 23:59',
    'حتى 21.12.2026 23:59', 'المهلة تنتهي 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Zu bearbeiten bis 21.12.2026'), '2026-12-21',
    "'Zu bearbeiten bis …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Frist endet am 31.02.2026 23:59')),
    'impossible Frist date rolled over');
});

check('game: Endstand/richtige Fragen/correct questions/Sterne:/نجوم', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  for (const [s, want, max] of [
    ['Endstand: 8/10', 8, 10], ['Spielstand: 8/10', 8, 10],
    ['Ergebnisstand: 8/10', 8, 10], ['Gesamtpunkte: 8/10', 8, 10],
    ['Erreichte Punkte: 8/10', 8, 10],
    ['8 richtige Fragen', 8, undefined],
    ['8 Antworten waren richtig', 8, undefined],
    ['8 correct questions', 8, undefined],
    ['8 questions answered correctly', 8, undefined],
    ['8 answers correct', 8, undefined], ['8/10 answers correct', 8, 10],
    ['8 من 10 صحيحة', 8, 10], ['8 إجابات صح', 8, undefined],
    ['ثماني إجابات صحيحة', 8, undefined],
    ['3/5 Sterne erreicht', 3, 5], ['Sterne: 3/5', 3, 5],
    ['Stars: 3/5', 3, 5], ['3 stars out of 5', 3, 5],
    ['نجوم: 3/5', 3, 5], ['3 من 5 نجوم', 3, 5],
    ['8 Punkte erreicht', 8, undefined],
  ] as const) {
    assert.equal(score(s)?.score, want, `'${s}' score zeroed`);
    if (max !== undefined) assert.equal(score(s)?.maxScore, max, `'${s}' maxScore wrong`);
  }
  for (const a of [
    'نسبة الإجابات الصحيحة 80%', 'نسبة الصحة 80%', 'معدل الدقة 80%',
    'دقة الإجابة 80%', 'Trefferquote: 80%', 'Erfolgsquote: 80%',
    'Richtigquote: 80%', 'correct rate: 80%', 'success rate: 80%',
    'accuracy rate: 80%',
  ]) {
    const r = sanitizeLernstudioGameResult({ ...base, score: 8, accuracy: a } as any);
    assert.equal(r?.accuracy, 80, `'${a}' accuracy zeroed`);
  }
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('neunzig Sekunden'), 90, "'neunzig Sekunden' dropped");
  assert.equal(dur('achtzig Sekunden'), 80);
  assert.equal(dur('siebzig Sekunden'), 70);
  assert.equal(dur('ninety seconds'), 90, "'ninety seconds' dropped");
  assert.equal(dur('eighty seconds'), 80);
  assert.equal(dur('eine Minute dreißig'), 90, "'eine Minute dreißig' dropped");
  assert.equal(dur('zwei Minuten vierzig'), 160);
  for (const p of [
    'bestanden mit Auszeichnung', 'mit Auszeichnung bestanden',
    'sehr gut bestanden', 'gut bestanden', 'erfolgreich bestanden',
    'ناجح بتقدير ممتاز', 'اجتاز بنجاح', 'نجح بتفوق',
    'passed with distinction', 'passed with honors',
    'successfully completed', 'completed successfully',
    'erfolgreich abgeschlossen ✓',
  ]) assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  for (const p of ['nicht bestanden', 'failed', 'راسب', 'لم ينجح', 'nicht erfolgreich bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
});

check('counters: ملياران/نصف مليون/eineinhalb Millionen survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ملياران', 2000000000], ['مليارين', 2000000000],
    ['ثلاثة مليارات', 3000000000], ['خمسة مليارات', 5000000000],
    ['عشرة مليارات', 10000000000],
    ['مليون ونصف', 1500000], ['مليونان ونصف', 2500000],
    ['نصف مليون', 500000], ['ربع مليون', 250000],
    ['ثلاثة أرباع المليون', 750000],
    ['ألف مليون', 1000000000], ['مائة مليون', 100000000],
    ['مئة مليون', 100000000], ['عشرون مليونا', 20000000],
    ['واحد وعشرون مليونا', 21000000],
    ['eineinhalb Millionen', 1500000], ['anderthalb Millionen', 1500000],
    ['zweieinhalb Millionen', 2500000], ['eine halbe Million', 500000],
    ['1,5 Millionen', 1500000], ['1.5 Millionen', 1500000],
    ['tausend Millionen', 1000000000], ['hundert Millionen', 100000000],
    ['zwanzig Millionen', 20000000], ['einundzwanzig Millionen', 21000000],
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
      { lastReadGlobal: form } as any).lastReadGlobal, 6236,
      `quran ${form} reset — khatma position lost (6236 cap)`);
    const azkar = normalizeAzkarProgress(
      { date: '2026-12-21', morning: { 'm-al-ikhlas': form } } as any, '2026-12-21');
    assert.ok((azkar.morning['m-al-ikhlas'] ?? 0) > 1, `azkar ${form} dropped`);
    assert.equal(shouldSendProgressCheckpoint({
      answeredCount: 10, totalQuestions: form as any, lastSyncedAnsweredCount: 0,
    }), true, `checkpoint total ${form} collapsed`);
  }
});

check('verbs: sich die Schuhe anziehen/die Zähne putzen/Platz nehmen', () => {
  assert.equal(getVerbByInfinitive('sich die Schuhe anziehen')?.infinitive, 'sich anziehen',
    "'sich die Schuhe anziehen' found nothing");
  assert.equal(getVerbByInfinitive('sich die Jacke anziehen')?.infinitive, 'sich anziehen');
  assert.equal(getVerbByInfinitive('die Zähne putzen')?.infinitive, 'putzen',
    "'die Zähne putzen' found nothing");
  assert.equal(getVerbByInfinitive('die Hände waschen')?.infinitive, 'waschen');
  assert.equal(getVerbByInfinitive('sich die Nägel schneiden')?.infinitive, 'schneiden');
  assert.equal(getVerbByInfinitive('Platz nehmen')?.infinitive, 'nehmen',
    "'Platz nehmen' found nothing");
  assert.equal(getVerbByInfinitive('sich Zeit nehmen')?.infinitive, 'nehmen');
  assert.equal(getVerbByInfinitive('Abschied nehmen')?.infinitive, 'nehmen');
  assert.equal(conjugateGermanVerb('sich die Schuhe anziehen')?.ich, 'ziehe mich an');
  assert.equal(conjugateGermanVerb('die Zähne putzen')?.ich, 'putze');
  assert.equal(conjugateGermanVerb('Platz nehmen')?.ich, 'nehme');
  assert.ok(searchVerbs('sich die Schuhe anziehen').some((v) => v.infinitive === 'sich anziehen'),
    "search 'sich die Schuhe anziehen' empty");
  assert.ok(searchVerbs('die Zähne putzen').some((v) => v.infinitive === 'putzen'),
    "search 'die Zähne putzen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
});

check('worksheet numeral: Siebzehntel/Dreißigstel, الربعان/المليار/الثلاثون/Dutzend', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('ein Siebzehntel'), '1/17', "'ein Siebzehntel' got no badge");
  assert.equal(num('ein Achtzehntel'), '1/18');
  assert.equal(num('ein Neunzehntel'), '1/19');
  assert.equal(num('ein Einundzwanzigstel'), '1/21');
  assert.equal(num('ein Zweiundzwanzigstel'), '1/22');
  assert.equal(num('ein Dreißigstel'), '1/30');
  assert.equal(num('ein Vierzigstel'), '1/40');
  assert.equal(num('ein Fünfzigstel'), '1/50');
  assert.equal(num('ein Sechzigstel'), '1/60');
  assert.equal(num('ein Siebzigstel'), '1/70');
  assert.equal(num('ein Achtzigstel'), '1/80');
  assert.equal(num('ein Neunzigstel'), '1/90');
  assert.equal(num('ein Milliardstel'), '1/1000000000');
  assert.equal(num('الربعان'), '1/2');
  assert.equal(num('الخمسة أسداس'), '5/6');
  assert.equal(num('سبعة أثمان'), '7/8');
  assert.equal(num('ثلاثة أعشار'), '3/10');
  assert.equal(num('المليار'), '1000000000');
  assert.equal(num('المليونان'), '2000000');
  assert.equal(num('الألفان'), '2000');
  assert.equal(num('الثلاثون'), '30.');
  assert.equal(num('الأربعون'), '40.');
  assert.equal(num('التسعون'), '90.');
  assert.equal(num('نصف المليون'), '500000');
  assert.equal(num('ربع المليون'), '250000');
  assert.equal(num('ثلاثة أرباع المليون'), '750000');
  assert.equal(num('عشرون مليونا'), '20000000');
  assert.equal(num('مائة مليون'), '100000000');
  assert.equal(num('ein Dutzend'), '12');
  assert.equal(num('zwei Dutzend'), '24');
  assert.equal(num('ein halbes Dutzend'), '6');
  assert.equal(num('الدزينة'), '12');
  assert.equal(num('نصف دزينة'), '6');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: نسخة جديدة من/Another copy of/Neue Kopie von', () => {
  assert.equal(stripCopySuffix('نسخة جديدة من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة إضافية من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة مكررة من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة مطابقة من: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة أخرى: Set'), 'Set');
  assert.equal(stripCopySuffix('نسخة ثانية: Set'), 'Set');
  assert.equal(stripCopySuffix('Another copy of Set'), 'Set');
  assert.equal(stripCopySuffix('Neue Kopie von: Set'), 'Set');
  assert.equal(stripCopySuffix('Weitere Kopie von: Set'), 'Set');
  assert.equal(stripCopySuffix('Set (another copy)'), 'Set');
  assert.equal(stripCopySuffix('Set (new copy)'), 'Set');
  assert.equal(stripCopySuffix('Set - another copy'), 'Set');
  assert.equal(stripCopySuffix('Set - new copy'), 'Set');
  assert.equal(stripCopySuffix('Duplicate the words'), 'Duplicate the words');
});

check('dictation deck: die Zähne putzen/Platz nehmen twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'putzen', arabic: 'ينظف' },
    { id: '2', german: 'die Zähne putzen', arabic: 'ينظف' },
    { id: '3', german: 'nehmen', arabic: 'يأخذ' },
    { id: '4', german: 'Platz nehmen', arabic: 'يجلس' },
    { id: '5', german: 'sich Zeit nehmen', arabic: 'يأخذ وقتاً' },
    { id: '6', german: 'sich anziehen', arabic: 'يلبس' },
    { id: '7', german: 'sich die Schuhe anziehen', arabic: 'يلبس' },
    { id: '8', german: 'waschen', arabic: 'يغسل' },
    { id: '9', german: 'die Hände waschen', arabic: 'يغسل' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['putzen', 'nehmen', 'sich anziehen', 'waschen'],
    'same word dealt again Zähne/Platz/Zeit form');
});

check('grammar types: Lückentextaufgabe/اختر الصواب/circle/Ordne die Sätze', () => {
  assert.equal(canonicalGrammarExerciseType('Lückentextaufgabe'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänzungsaufgabe'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Sätze'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Fülle die Lücken aus'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Füllen Sie die Lücken aus'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('أكمل الجمل'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('إكمال الجمل'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('تعبئة الفراغات'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الصواب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('الاختيار من متعدد'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('ضع علامة على الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('ضع دائرة حول الإجابة الصحيحة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('circle the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('tick the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('mark the correct answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Richtiges ankreuzen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Kreuz an'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ordne die Sätze'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('Sätze in die richtige Reihenfolge bringen'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('put the words in order'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('reorder the sentence'), 'sentence_ordering');
  assert.equal(canonicalGrammarExerciseType('تصحيح الخطأ'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('find the mistake'), 'correct_mistake');
  assert.equal(canonicalGrammarExerciseType('short response'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('open response'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('freie Textantwort'), 'short_answer');
  assert.equal(canonicalGrammarExerciseType('اكتب إجابة قصيرة'), 'short_answer');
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
