// Review23 ROUND72 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R71 (checklist 46): deadline آخر موعد لاستلام الواجب/
// يُغلق استلام الواجب في/Abgabe der Hausaufgabe bis/
// Hausaufgabenabgabe bis/Deadline für die Hausaufgabe/Please submit
// homework by/Einsendeschluss für die Hausaufgabe; game تسعة وأربعون
// إجابة صحيحة/واحد وخمسون/تسعون/neunundvierzig richtige Antworten/
// einundfünfzig/neunzig/سبعة وعشرون دقيقة/Prima, du hast bestanden/
// Great, you won (negations stay failed, victory still >=60%);
// counters سبعة عشر مليارا ونصف/siebzehneinhalb Milliarden/سبعة عشر
// تريليونا/siebzehn Billionen/١٣٫٥ مليار across every duplicated
// parser (caps kept, ستة عشر مليارا ونصف neighbor passes); verb
// phrases das Buch lesen/die Hausaufgaben machen/das Essen kochen/
// das Fenster öffnen/die Tür schließen; numerals التسعمائة والسادس
// عشر/elftausendster/dreizehneinhalb Millionen plus counter forms
// above; copy نسخة إضافية/(نسخة إضافية)/[إضافية]/{إضافية}/
// «إضافية»/(extra copy)/النسخة الإضافية/- نسخة إضافية; dictation
// lesen/machen/kochen/öffnen/schließen phrase twins; grammar اختر
// الجواب الصحيح من بين الخيارات/اختر الإجابة المناسبة لإكمال الجملة/
// Wähle die korrekte Antwort/Ergänze die Lücke mit dem korrekten
// Wort/Choose the correct answer to complete the sentence.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round72Teaching20261221.test.ts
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

check('deadline: آخر موعد لاستلام الواجب/Abgabe der Hausaufgabe bis/Please submit homework by', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R71.
  assert.equal(parseHomeworkDateMs('يُغلق تسليم الواجب في 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Abgabeschluss für die Hausaufgabe: 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Homework due date: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد لاستلام الواجب 21.12.2026 23:59',
    'يُغلق استلام الواجب في 21.12.2026 23:59',
    'Abgabe der Hausaufgabe bis 21.12.2026 23:59',
    'Hausaufgabenabgabe bis 21.12.2026 23:59',
    'Deadline für die Hausaufgabe: 21.12.2026 23:59',
    'Please submit homework by 21.12.2026 23:59',
    'Einsendeschluss für die Hausaufgabe: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد لاستلام الواجب 21.12.2026'), '2026-12-21',
    "'آخر موعد لاستلام الواجب …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد لاستلام الواجب 31.02.2026 23:59')),
    'impossible آخر موعد لاستلام الواجب date rolled over');
});

check('game: تسعة وأربعون إجابة/تسعون/neunundvierzig/neunzig/Prima, du hast bestanden', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('ثمانون إجابة صحيحة')?.score, 80);
  assert.equal(score('تسعة وأربعون إجابة صحيحة')?.score, 49,
    "'تسعة وأربعون إجابة صحيحة' score zeroed");
  assert.equal(score('واحد وخمسون إجابة صحيحة')?.score, 51);
  assert.equal(score('تسعون إجابة صحيحة')?.score, 90);
  assert.equal(score('أجبت عن تسعين سؤالا')?.score, 90);
  assert.equal(score('neunundvierzig richtige Antworten')?.score, 49);
  assert.equal(score('einundfünfzig richtige Antworten')?.score, 51);
  assert.equal(score('neunzig richtige Antworten')?.score, 90);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ستة وعشرون دقيقة'), 1560);
  assert.equal(dur('سبعة وعشرون دقيقة'), 1620);
  assert.equal(dur('ثمانية وعشرون دقيقة'), 1680);
  assert.equal(dur('تسعة وعشرون دقيقة'), 1740);
  for (const p of ['Prima, du hast bestanden', 'Prima, du hast gewonnen', 'Great, you won', 'Klasse, du hast gewonnen', 'ممتاز، فزت', 'برافو، فزت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح بعد', 'you have not won', 'du hast noch nicht bestanden', 'you have not won yet', 'لم تنجح في اللعبة']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Prima, du hast bestanden' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: سبعة عشر مليارا ونصف/سبعة عشر تريليونا/siebzehn Billionen/١٣٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['ستة عشر مليارا ونصف', 16500000000],
    ['سبعة عشر مليارا ونصف', 17500000000], ['siebzehneinhalb Milliarden', 17500000000],
    ['سبعة عشر تريليونا', 17000000000000], ['siebzehn Billionen', 17000000000000],
    ['١٣٫٥ مليار', 13500000000],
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

check('verbs: das Buch lesen/die Hausaufgaben machen/die Tür schließen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('mit der Lehrerin sprechen')?.infinitive, 'sprechen');
  assert.equal(getVerbByInfinitive('ein Buch lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['das Buch lesen', 'lesen'],
    ['die Hausaufgaben machen', 'machen'],
    ['das Essen kochen', 'kochen'],
    ['das Fenster öffnen', 'öffnen'],
    ['die Tür schließen', 'schließen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das Buch lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('die Hausaufgaben machen')?.ich, 'mache');
  assert.equal(conjugateGermanVerb('das Essen kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('das Fenster öffnen')?.ich, 'öffne');
  assert.equal(conjugateGermanVerb('die Tür schließen')?.ich, 'schließe');
  assert.ok(searchVerbs('das Buch lesen').some((v) => v.infinitive === 'lesen'),
    "search 'das Buch lesen' empty");
  assert.ok(searchVerbs('die Tür schließen').some((v) => v.infinitive === 'schließen'),
    "search 'die Tür schließen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والسادس عشر/elftausendster/dreizehneinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والخامس عشر'), '915');
  assert.equal(num('zwölfeinhalb Millionen'), '12500000');
  assert.equal(num('التسعمائة والسادس عشر'), '916', "'التسعمائة والسادس عشر' got no badge");
  assert.equal(num('elftausendster'), '11000.');
  assert.equal(num('dreizehneinhalb Millionen'), '13500000');
  assert.equal(num('سبعة عشر مليارا ونصف'), '17500000000');
  assert.equal(num('siebzehneinhalb Milliarden'), '17500000000');
  assert.equal(num('سبعة عشر تريليونا'), '17000000000000');
  assert.equal(num('siebzehn Billionen'), '17000000000000');
  assert.equal(num('١٣٫٥ مليار'), '13500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة إضافية/(نسخة إضافية)/[إضافية]/{إضافية}/«إضافية»/(extra copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة احتياطية'), 'Set');
  assert.equal(stripCopySuffix('Set [احتياطية]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة إضافية'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة إضافية)'), 'Set');
  assert.equal(stripCopySuffix('Set [إضافية]'), 'Set');
  assert.equal(stripCopySuffix('Set {إضافية}'), 'Set');
  assert.equal(stripCopySuffix('Set «إضافية»'), 'Set');
  assert.equal(stripCopySuffix('Set (extra copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الإضافية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة إضافية'), 'Set');
  assert.equal(stripCopySuffix('Extra Copy lernen'), 'Extra Copy lernen');
});

check('dictation deck: lesen/machen/kochen/öffnen/schließen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'lesen', arabic: 'يقرأ' },
    { id: '2', german: 'das Buch lesen', arabic: 'يقرأ الكتاب' },
    { id: '3', german: 'machen', arabic: 'يفعل' },
    { id: '4', german: 'die Hausaufgaben machen', arabic: 'يعمل الواجب' },
    { id: '5', german: 'kochen', arabic: 'يطبخ' },
    { id: '6', german: 'das Essen kochen', arabic: 'يطبخ الأكل' },
    { id: '7', german: 'öffnen', arabic: 'يفتح' },
    { id: '8', german: 'das Fenster öffnen', arabic: 'يفتح الشباك' },
    { id: '9', german: 'schließen', arabic: 'يغلق' },
    { id: '10', german: 'die Tür schließen', arabic: 'يغلق الباب' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['lesen', 'machen', 'kochen', 'öffnen', 'schließen'],
    'same word dealt again Buch/Hausaufgaben/Essen/Fenster/Tür form');
});

check('grammar types: اختر الجواب الصحيح من بين الخيارات/Wähle die korrekte Antwort/Ergänze die Lücke mit dem korrekten Wort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب المناسب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der korrekten Form'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة المناسبة لإكمال الجملة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die korrekte Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die korrekte Lösung'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem korrekten Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Choose the correct answer to complete the sentence'), 'multiple_choice');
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
