// Review23 ROUND71 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R70 (checklist 46): deadline يُغلق تسليم الواجب في/
// موعد تسليم الواجب النهائي/Abgabeschluss für die Hausaufgabe/
// Homework due date/يُغلق باب استلام الواجب في/Submission deadline
// for homework is; game ستة وأربعون إجابة صحيحة/سبعة وأربعون/
// ثمانية وأربعون/ثمانون/sechsundvierzig richtige Antworten/
// siebenundvierzig/achtundvierzig/achtzig/خمسة وعشرون دقيقة/
// Super, du hast bestanden/Toll, du hast gewonnen/Congratulations,
// you won (negations stay failed, victory still >=60%); counters
// ستة عشر مليارا ونصف/sechzehneinhalb Milliarden/ستة عشر
// تريليونا/sechzehn Billionen/١٢٫٥ مليار across every duplicated
// parser (caps kept, أربعة عشر مليارا ونصف neighbor passes); verb
// phrases mit der Lehrerin sprechen/im Geschäft kaufen/die
// Lehrerin fragen/die Tasche suchen/mit den Freunden spielen;
// numerals التسعمائة والخامس عشر/zehntausendster/zwölfeinhalb
// Millionen plus counter forms above; copy نسخة احتياطية/(نسخة
// احتياطية)/[احتياطية]/{احتياطية}/«احتياطية»/(backup copy)/
// النسخة الاحتياطية/- نسخة احتياطية; dictation sprechen/kaufen/
// fragen/suchen/spielen phrase twins; grammar اختر الجواب المناسب
// من بين الاختيارات/اختر الإجابة الصحيحة لإكمال الجملة/Wähle die
// passende Lösung/Ergänze die Lücke mit der korrekten Form/Fill in
// the blank with the right form.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round71Teaching20261221.test.ts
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

check('deadline: يُغلق تسليم الواجب في/موعد تسليم الواجب النهائي/Homework due date', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R70.
  assert.equal(parseHomeworkDateMs('ينتهي استلام الواجب يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Hausaufgabe bitte bis spätestens 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Homework submission closes 21.12.2026 23:59'), pm);
  for (const s of [
    'يُغلق تسليم الواجب في 21.12.2026 23:59',
    'موعد تسليم الواجب النهائي 21.12.2026 23:59',
    'Abgabeschluss für die Hausaufgabe: 21.12.2026 23:59',
    'Homework due date: 21.12.2026 23:59',
    'يُغلق باب استلام الواجب في 21.12.2026 23:59',
    'Submission deadline for homework is 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('يُغلق تسليم الواجب في 21.12.2026'), '2026-12-21',
    "'يُغلق تسليم الواجب في …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('يُغلق تسليم الواجب في 31.02.2026 23:59')),
    'impossible يُغلق تسليم الواجب في date rolled over');
});

check('game: ستة وأربعون إجابة/ثمانون/sechsundvierzig/achtzig/Super, du hast bestanden', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('سبعون إجابة صحيحة')?.score, 70);
  assert.equal(score('ستة وأربعون إجابة صحيحة')?.score, 46,
    "'ستة وأربعون إجابة صحيحة' score zeroed");
  assert.equal(score('سبعة وأربعون إجابة صحيحة')?.score, 47);
  assert.equal(score('ثمانية وأربعون إجابة صحيحة')?.score, 48);
  assert.equal(score('ثمانون إجابة صحيحة')?.score, 80);
  assert.equal(score('أجبت عن ثمانين سؤالا')?.score, 80);
  assert.equal(score('sechsundvierzig richtige Antworten')?.score, 46);
  assert.equal(score('siebenundvierzig richtige Antworten')?.score, 47);
  assert.equal(score('achtundvierzig richtige Antworten')?.score, 48);
  assert.equal(score('achtzig richtige Antworten')?.score, 80);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ثلاثة وعشرون دقيقة'), 1380);
  assert.equal(dur('خمسة وعشرون دقيقة'), 1500);
  assert.equal(dur('ستة وعشرون دقيقة'), 1560);
  for (const p of ['Super, du hast bestanden', 'Toll, du hast gewonnen', 'Congratulations, you won']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح بعد', 'you have not won', 'لم تفز بعد', 'du hast noch nicht gewonnen', 'you have not passed yet']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Super, du hast bestanden' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: ستة عشر مليارا ونصف/ستة عشر تريليونا/sechzehn Billionen/١٢٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['أربعة عشر مليارا ونصف', 14500000000],
    ['ستة عشر مليارا ونصف', 16500000000], ['sechzehneinhalb Milliarden', 16500000000],
    ['ستة عشر تريليونا', 16000000000000], ['sechzehn Billionen', 16000000000000],
    ['١٢٫٥ مليار', 12500000000],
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

check('verbs: mit der Lehrerin sprechen/im Geschäft kaufen/mit den Freunden spielen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('mit dem Lehrer sprechen')?.infinitive, 'sprechen');
  assert.equal(getVerbByInfinitive('den Schlüssel suchen')?.infinitive, 'suchen');
  for (const [v, want] of [
    ['mit der Lehrerin sprechen', 'sprechen'],
    ['im Geschäft kaufen', 'kaufen'],
    ['die Lehrerin fragen', 'fragen'],
    ['die Tasche suchen', 'suchen'],
    ['mit den Freunden spielen', 'spielen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('mit der Lehrerin sprechen')?.ich, 'spreche');
  assert.equal(conjugateGermanVerb('im Geschäft kaufen')?.ich, 'kaufe');
  assert.equal(conjugateGermanVerb('die Lehrerin fragen')?.ich, 'frage');
  assert.equal(conjugateGermanVerb('die Tasche suchen')?.ich, 'suche');
  assert.equal(conjugateGermanVerb('mit den Freunden spielen')?.ich, 'spiele');
  assert.ok(searchVerbs('mit der Lehrerin sprechen').some((v) => v.infinitive === 'sprechen'),
    "search 'mit der Lehrerin sprechen' empty");
  assert.ok(searchVerbs('mit den Freunden spielen').some((v) => v.infinitive === 'spielen'),
    "search 'mit den Freunden spielen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والخامس عشر/zehntausendster/zwölfeinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والرابع عشر'), '914');
  assert.equal(num('elfeinhalb Millionen'), '11500000');
  assert.equal(num('التسعمائة والخامس عشر'), '915', "'التسعمائة والخامس عشر' got no badge");
  assert.equal(num('zehntausendster'), '10000.');
  assert.equal(num('zwölfeinhalb Millionen'), '12500000');
  assert.equal(num('ستة عشر مليارا ونصف'), '16500000000');
  assert.equal(num('sechzehneinhalb Milliarden'), '16500000000');
  assert.equal(num('ستة عشر تريليونا'), '16000000000000');
  assert.equal(num('sechzehn Billionen'), '16000000000000');
  assert.equal(num('١٢٫٥ مليار'), '12500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة احتياطية/(نسخة احتياطية)/[احتياطية]/{احتياطية}/«احتياطية»/(backup copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة تجريبية'), 'Set');
  assert.equal(stripCopySuffix('Set [تجريبية]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة احتياطية'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة احتياطية)'), 'Set');
  assert.equal(stripCopySuffix('Set [احتياطية]'), 'Set');
  assert.equal(stripCopySuffix('Set {احتياطية}'), 'Set');
  assert.equal(stripCopySuffix('Set «احتياطية»'), 'Set');
  assert.equal(stripCopySuffix('Set (backup copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الاحتياطية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة احتياطية'), 'Set');
  assert.equal(stripCopySuffix('Backup Copy lernen'), 'Backup Copy lernen');
});

check('dictation deck: sprechen/kaufen/fragen/suchen/spielen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'sprechen', arabic: 'يتكلم' },
    { id: '2', german: 'mit der Lehrerin sprechen', arabic: 'يتكلم مع المعلمة' },
    { id: '3', german: 'kaufen', arabic: 'يشتري' },
    { id: '4', german: 'im Geschäft kaufen', arabic: 'يشتري في المحل' },
    { id: '5', german: 'fragen', arabic: 'يسأل' },
    { id: '6', german: 'die Lehrerin fragen', arabic: 'يسأل المعلمة' },
    { id: '7', german: 'suchen', arabic: 'يبحث' },
    { id: '8', german: 'die Tasche suchen', arabic: 'يبحث عن الحقيبة' },
    { id: '9', german: 'spielen', arabic: 'يلعب' },
    { id: '10', german: 'mit den Freunden spielen', arabic: 'يلعب مع الأصدقاء' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['sprechen', 'kaufen', 'fragen', 'suchen', 'spielen'],
    'same word dealt again Lehrerin/Geschäft/Tasche/Freunden form');
});

check('grammar types: اختر الجواب المناسب من بين الاختيارات/Wähle die passende Lösung/Ergänze die Lücke mit der korrekten Form', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب المناسب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der passenden Form'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب المناسب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الصحيحة لإكمال الجملة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passende Lösung'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der korrekten Form'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the right form'), 'fill_blank');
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
