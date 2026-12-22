// Review23 ROUND74 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R73 (checklist 46): deadline آخر موعد لتقديم الواجب/
// يُغلق تقديم الواجب في/Abgabefrist für die Hausaufgaben/Frist für
// die Hausaufgaben/Hausaufgaben bitte bis/Bitte die Hausaufgaben
// bis/Please return homework by; game أربعة وخمسون إجابة صحيحة/
// خمسة وخمسون/vierundfünfzig richtige Antworten/fünfundfünfzig/
// ثلاثة وثلاثون دقيقة/أربعة وثلاثون/Wunderbar, du hast gewonnen/
// Great, you passed (negations stay failed, victory still >=60%);
// counters تسعة عشر مليارا ونصف/neunzehneinhalb Milliarden/تسعة
// عشر تريليونا/neunzehn Billionen/١٥٫٥ مليار across every
// duplicated parser (caps kept, ثمانية عشر مليارا ونصف neighbor
// passes); verb phrases den Brief lesen/die Musik hören/den Apfel
// essen (+einen Brief/einen Apfel); numerals التسعمائة والثامن
// عشر/dreizehntausendster plus counter forms above; copy نسخة
// تجريبية/(نسخة تجريبية)/[تجريبية]/{تجريبية}/«تجريبية»/(trial
// copy)/النسخة التجريبية/- نسخة تجريبية; dictation lesen/hören/
// essen phrase twins; grammar اختر الجواب الأصح من بين الخيارات/
// اختر الإجابة الأصح من بين الخيارات/Ergänze die Lücke mit der
// richtigen Antwort/mit dem richtigen Wort/Select the correct
// answer to complete the sentence.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round74Teaching20261221.test.ts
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

check('deadline: آخر موعد لتقديم الواجب/Abgabefrist für die Hausaufgaben/Please return homework by', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R73.
  assert.equal(parseHomeworkDateMs('آخر موعد لقبول الواجب 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einsendeschluss für die Hausaufgaben: 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Please hand in homework by 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد لتقديم الواجب 21.12.2026 23:59',
    'يُغلق تقديم الواجب في 21.12.2026 23:59',
    'Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Frist für die Hausaufgaben: 21.12.2026 23:59',
    'Hausaufgaben bitte bis 21.12.2026 23:59',
    'Bitte die Hausaufgaben bis 21.12.2026 23:59',
    'Please return homework by 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد لتقديم الواجب 21.12.2026'), '2026-12-21',
    "'آخر موعد لتقديم الواجب …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد لتقديم الواجب 31.02.2026 23:59')),
    'impossible آخر موعد لتقديم الواجب date rolled over');
});

check('game: أربعة وخمسون إجابة/خمسة وخمسون/vierundfünfzig/Wunderbar, du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('ثلاثة وخمسون إجابة صحيحة')?.score, 53);
  assert.equal(score('أربعة وخمسون إجابة صحيحة')?.score, 54,
    "'أربعة وخمسون إجابة صحيحة' score zeroed");
  assert.equal(score('خمسة وخمسون إجابة صحيحة')?.score, 55);
  assert.equal(score('vierundfünfzig richtige Antworten')?.score, 54);
  assert.equal(score('fünfundfünfzig richtige Antworten')?.score, 55);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('اثنان وثلاثون دقيقة'), 1920);
  assert.equal(dur('ثلاثة وثلاثون دقيقة'), 1980);
  assert.equal(dur('أربعة وثلاثون دقيقة'), 2040);
  for (const p of ['Toll, du hast bestanden', 'Wunderbar, du hast gewonnen', 'Great, you passed', 'أحسنت، لقد نجحت', 'Gut gemacht, du hast bestanden', 'Congratulations, you passed', 'رائع، أنت الفائز']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Wunderbar, du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: تسعة عشر مليارا ونصف/تسعة عشر تريليونا/neunzehn Billionen/١٥٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['ثمانية عشر مليارا ونصف', 18500000000],
    ['تسعة عشر مليارا ونصف', 19500000000], ['neunzehneinhalb Milliarden', 19500000000],
    ['تسعة عشر تريليونا', 19000000000000], ['neunzehn Billionen', 19000000000000],
    ['١٥٫٥ مليار', 15500000000],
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

check('verbs: den Brief lesen/die Musik hören/den Apfel essen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('den Text schreiben')?.infinitive, 'schreiben');
  assert.equal(getVerbByInfinitive('das Buch lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['den Brief lesen', 'lesen'],
    ['einen Brief lesen', 'lesen'],
    ['die Musik hören', 'hören'],
    ['den Apfel essen', 'essen'],
    ['einen Apfel essen', 'essen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den Brief lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('die Musik hören')?.ich, 'höre');
  assert.equal(conjugateGermanVerb('den Apfel essen')?.ich, 'esse');
  assert.ok(searchVerbs('den Brief lesen').some((v) => v.infinitive === 'lesen'),
    "search 'den Brief lesen' empty");
  assert.ok(searchVerbs('den Apfel essen').some((v) => v.infinitive === 'essen'),
    "search 'den Apfel essen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والثامن عشر/dreizehntausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والسابع عشر'), '917');
  assert.equal(num('zwölftausendster'), '12000.');
  assert.equal(num('التسعمائة والثامن عشر'), '918', "'التسعمائة والثامن عشر' got no badge");
  assert.equal(num('dreizehntausendster'), '13000.');
  assert.equal(num('تسعة عشر مليارا ونصف'), '19500000000');
  assert.equal(num('neunzehneinhalb Milliarden'), '19500000000');
  assert.equal(num('تسعة عشر تريليونا'), '19000000000000');
  assert.equal(num('neunzehn Billionen'), '19000000000000');
  assert.equal(num('١٥٫٥ مليار'), '15500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة تجريبية/(نسخة تجريبية)/[تجريبية]/{تجريبية}/«تجريبية»/(trial copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة مؤقتة'), 'Set');
  assert.equal(stripCopySuffix('Set [مؤقتة]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة تجريبية'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة تجريبية)'), 'Set');
  assert.equal(stripCopySuffix('Set [تجريبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {تجريبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «تجريبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (trial copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة التجريبية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة تجريبية'), 'Set');
  assert.equal(stripCopySuffix('Trial Copy lernen'), 'Trial Copy lernen');
});

check('dictation deck: lesen/hören/essen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'lesen', arabic: 'يقرأ' },
    { id: '2', german: 'den Brief lesen', arabic: 'يقرأ الخطاب' },
    { id: '3', german: 'hören', arabic: 'يسمع' },
    { id: '4', german: 'die Musik hören', arabic: 'يسمع الموسيقى' },
    { id: '5', german: 'essen', arabic: 'يأكل' },
    { id: '6', german: 'den Apfel essen', arabic: 'يأكل التفاحة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['lesen', 'hören', 'essen'],
    'same word dealt again Brief/Musik/Apfel form');
});

check('grammar types: اختر الجواب الأصح من بين الخيارات/Ergänze die Lücke mit der richtigen Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب المناسب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der korrekten Antwort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der richtigen Antwort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem richtigen Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Select the correct answer to complete the sentence'), 'multiple_choice');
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
