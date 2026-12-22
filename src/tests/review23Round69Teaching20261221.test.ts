// Review23 ROUND69 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R68 (checklist 46): deadline ينتهي تسليم الواجب
// يوم/تسليم الواجب ينتهي يوم/Die Abgabe der Hausaufgabe endet am/
// Hausaufgabe abgeben bis spätestens/Homework deadline is/Deadline
// for the homework; game سبعة وثلاثون إجابة صحيحة/ثمانية وثلاثون/
// تسعة وثلاثون/اثنان وأربعون/ستون/siebenunddreißig richtige
// Antworten/achtunddreißig/neununddreißig/zweiundvierzig/sechzig/
// واحد وعشرون دقيقة/رائع، لقد فزت/ممتاز، لقد نجحت (negations stay
// failed, victory still >=60%); counters ثلاثة عشر مليارا ونصف/
// dreizehneinhalb Milliarden/أربعة عشر تريليونا/vierzehn
// Billionen/١٠٫٥ مليار across every duplicated parser (caps kept,
// اثنا عشر مليارا ونصف neighbor passes); verb phrases im See
// schwimmen/auf der Party tanzen/im Chor singen/im Bett lesen/am
// Schreibtisch schreiben; numerals التسعمائة والثالث عشر/
// achttausendster/zehneinhalb Millionen plus counter forms above;
// copy نسخة رسمية/(نسخة رسمية)/[رسمية]/{رسمية}/«رسمية»/(official
// version)/النسخة الرسمية/- نسخة رسمية; dictation schwimmen/
// tanzen/singen/lesen/schreiben phrase twins; grammar اختر الجواب
// الصحيح من الخيارات/اختر الإجابة المناسبة من الخيارات/Wähle die
// passende Antwort/Ergänze die Lücke mit der richtigen Form/
// Complete the sentence with the right word. ß never folded;
// matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round69Teaching20261221.test.ts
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

check('deadline: ينتهي تسليم الواجب يوم/Die Abgabe der Hausaufgabe endet am/Homework deadline is', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R68.
  assert.equal(parseHomeworkDateMs('الموعد الأخير لتسليم الواجب 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Die Hausaufgabe muss spätestens bis 21.12.2026 23:59 abgegeben werden'), pm);
  assert.equal(parseHomeworkDateMs('Homework is due by 21.12.2026 23:59'), pm);
  for (const s of [
    'ينتهي تسليم الواجب يوم 21.12.2026 23:59',
    'تسليم الواجب ينتهي يوم 21.12.2026 23:59',
    'Die Abgabe der Hausaufgabe endet am 21.12.2026 23:59',
    'Hausaufgabe abgeben bis spätestens 21.12.2026 23:59',
    'Homework deadline is 21.12.2026 23:59',
    'Deadline for the homework: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('ينتهي تسليم الواجب يوم 21.12.2026'), '2026-12-21',
    "'ينتهي تسليم الواجب يوم …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('ينتهي تسليم الواجب يوم 31.02.2026 23:59')),
    'impossible ينتهي تسليم الواجب يوم date rolled over');
});

check('game: سبعة وثلاثون إجابة/ستون/siebenunddreißig/sechzig/رائع، لقد فزت', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('خمسون إجابة صحيحة')?.score, 50);
  assert.equal(score('سبعة وثلاثون إجابة صحيحة')?.score, 37,
    "'سبعة وثلاثون إجابة صحيحة' score zeroed");
  assert.equal(score('ثمانية وثلاثون إجابة صحيحة')?.score, 38);
  assert.equal(score('تسعة وثلاثون إجابة صحيحة')?.score, 39);
  assert.equal(score('اثنان وأربعون إجابة صحيحة')?.score, 42);
  assert.equal(score('ستون إجابة صحيحة')?.score, 60);
  assert.equal(score('أجبت عن ستين سؤالا')?.score, 60);
  assert.equal(score('siebenunddreißig richtige Antworten')?.score, 37);
  assert.equal(score('achtunddreißig richtige Antworten')?.score, 38);
  assert.equal(score('neununddreißig richtige Antworten')?.score, 39);
  assert.equal(score('zweiundvierzig richtige Antworten')?.score, 42);
  assert.equal(score('sechzig richtige Antworten')?.score, 60);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ثماني عشرة دقيقة'), 1080);
  assert.equal(dur('واحد وعشرون دقيقة'), 1260);
  assert.equal(dur('اثنتان وعشرون دقيقة'), 1320);
  for (const p of ['رائع، لقد فزت', 'ممتاز، لقد نجحت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح في هذه الجولة', 'you failed this time', 'لم تفز في هذه الجولة', 'du hast verloren']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'رائع، لقد فزت' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: ثلاثة عشر مليارا ونصف/أربعة عشر تريليونا/vierzehn Billionen/١٠٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['اثنا عشر مليارا ونصف', 12500000000],
    ['ثلاثة عشر مليارا ونصف', 13500000000], ['dreizehneinhalb Milliarden', 13500000000],
    ['أربعة عشر تريليونا', 14000000000000], ['vierzehn Billionen', 14000000000000],
    ['١٠٫٥ مليار', 10500000000],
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

check('verbs: im See schwimmen/auf der Party tanzen/im Chor singen/im Bett lesen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('am Bahnhof warten')?.infinitive, 'warten');
  assert.equal(getVerbByInfinitive('in der Küche kochen')?.infinitive, 'kochen');
  for (const [v, want] of [
    ['im See schwimmen', 'schwimmen'],
    ['auf der Party tanzen', 'tanzen'],
    ['im Chor singen', 'singen'],
    ['im Bett lesen', 'lesen'],
    ['am Schreibtisch schreiben', 'schreiben'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('im See schwimmen')?.ich, 'schwimme');
  assert.equal(conjugateGermanVerb('auf der Party tanzen')?.ich, 'tanze');
  assert.equal(conjugateGermanVerb('im Chor singen')?.ich, 'singe');
  assert.equal(conjugateGermanVerb('im Bett lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('am Schreibtisch schreiben')?.ich, 'schreibe');
  assert.ok(searchVerbs('im See schwimmen').some((v) => v.infinitive === 'schwimmen'),
    "search 'im See schwimmen' empty");
  assert.ok(searchVerbs('am Schreibtisch schreiben').some((v) => v.infinitive === 'schreiben'),
    "search 'am Schreibtisch schreiben' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والثالث عشر/achttausendster/zehneinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثاني عشر'), '912');
  assert.equal(num('neuneinhalb Millionen'), '9500000');
  assert.equal(num('التسعمائة والثالث عشر'), '913', "'التسعمائة والثالث عشر' got no badge");
  assert.equal(num('achttausendster'), '8000.');
  assert.equal(num('zehneinhalb Millionen'), '10500000');
  assert.equal(num('ثلاثة عشر مليارا ونصف'), '13500000000');
  assert.equal(num('dreizehneinhalb Milliarden'), '13500000000');
  assert.equal(num('أربعة عشر تريليونا'), '14000000000000');
  assert.equal(num('vierzehn Billionen'), '14000000000000');
  assert.equal(num('١٠٫٥ مليار'), '10500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة رسمية/(نسخة رسمية)/[رسمية]/{رسمية}/«رسمية»/(official version)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة معتمدة'), 'Set');
  assert.equal(stripCopySuffix('Set [معتمدة]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة رسمية'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة رسمية)'), 'Set');
  assert.equal(stripCopySuffix('Set [رسمية]'), 'Set');
  assert.equal(stripCopySuffix('Set {رسمية}'), 'Set');
  assert.equal(stripCopySuffix('Set «رسمية»'), 'Set');
  assert.equal(stripCopySuffix('Set (official version)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الرسمية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة رسمية'), 'Set');
  assert.equal(stripCopySuffix('Official Version lernen'), 'Official Version lernen');
});

check('dictation deck: schwimmen/tanzen/singen/lesen/schreiben phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schwimmen', arabic: 'يسبح' },
    { id: '2', german: 'im See schwimmen', arabic: 'يسبح في البحيرة' },
    { id: '3', german: 'tanzen', arabic: 'يرقص' },
    { id: '4', german: 'auf der Party tanzen', arabic: 'يرقص في الحفلة' },
    { id: '5', german: 'singen', arabic: 'يغني' },
    { id: '6', german: 'im Chor singen', arabic: 'يغني في الكورال' },
    { id: '7', german: 'lesen', arabic: 'يقرأ' },
    { id: '8', german: 'im Bett lesen', arabic: 'يقرأ في السرير' },
    { id: '9', german: 'schreiben', arabic: 'يكتب' },
    { id: '10', german: 'am Schreibtisch schreiben', arabic: 'يكتب على المكتب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schwimmen', 'tanzen', 'singen', 'lesen', 'schreiben'],
    'same word dealt again See/Party/Chor/Bett/Schreibtisch form');
});

check('grammar types: اختر الجواب الصحيح من الخيارات/Wähle die passende Antwort/Ergänze die Lücke mit der richtigen Form', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem passenden Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة المناسبة من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passende Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der richtigen Form'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Complete the sentence with the right word'), 'fill_blank');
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
