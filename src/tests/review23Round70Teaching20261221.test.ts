// Review23 ROUND70 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R69 (checklist 46): deadline ينتهي استلام الواجب
// يوم/موعد إغلاق تسليم الواجب/أرسل الواجب قبل/Hausaufgabe bitte
// bis spätestens/Homework submission closes/Homework submission
// deadline is; game ثلاثة وأربعون إجابة صحيحة/أربعة وأربعون/
// خمسة وأربعون/سبعون/dreiundvierzig richtige Antworten/
// vierundvierzig/fünfundvierzig/siebzig/ثلاثة وعشرون دقيقة/
// برافو، لقد نجحت/Glückwunsch, du hast gewonnen (negations stay
// failed, victory still >=60%); counters أربعة عشر مليارا ونصف/
// vierzehneinhalb Milliarden/خمسة عشر تريليونا/fünfzehn
// Billionen/١١٫٥ مليار across every duplicated parser (caps kept,
// ثلاثة عشر مليارا ونصف neighbor passes); verb phrases mit dem
// Lehrer sprechen/im Supermarkt kaufen/in der Nacht schlafen/den
// Lehrer fragen/den Schlüssel suchen; numerals التسعمائة والرابع
// عشر/neuntausendster/elfeinhalb Millionen plus counter forms
// above; copy نسخة تجريبية/(نسخة تجريبية)/[تجريبية]/{تجريبية}/
// «تجريبية»/(trial version)/النسخة التجريبية/- نسخة تجريبية;
// dictation sprechen/kaufen/schlafen/fragen/suchen phrase twins;
// grammar اختر الجواب المناسب من الخيارات/اختر الكلمة المناسبة
// لإكمال الجملة/Wähle die richtige Lösung/Ergänze die Lücke mit
// der passenden Form/Fill in the blank with the correct form.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round70Teaching20261221.test.ts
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

check('deadline: ينتهي استلام الواجب يوم/موعد إغلاق تسليم الواجب/Homework submission closes', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R69.
  assert.equal(parseHomeworkDateMs('ينتهي تسليم الواجب يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Die Abgabe der Hausaufgabe endet am 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Homework deadline is 21.12.2026 23:59'), pm);
  for (const s of [
    'ينتهي استلام الواجب يوم 21.12.2026 23:59',
    'موعد إغلاق تسليم الواجب 21.12.2026 23:59',
    'أرسل الواجب قبل 21.12.2026 23:59',
    'Hausaufgabe bitte bis spätestens 21.12.2026 23:59',
    'Homework submission closes 21.12.2026 23:59',
    'Homework submission deadline is 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('ينتهي استلام الواجب يوم 21.12.2026'), '2026-12-21',
    "'ينتهي استلام الواجب يوم …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('ينتهي استلام الواجب يوم 31.02.2026 23:59')),
    'impossible ينتهي استلام الواجب يوم date rolled over');
});

check('game: ثلاثة وأربعون إجابة/سبعون/dreiundvierzig/siebzig/برافو، لقد نجحت', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('ستون إجابة صحيحة')?.score, 60);
  assert.equal(score('ثلاثة وأربعون إجابة صحيحة')?.score, 43,
    "'ثلاثة وأربعون إجابة صحيحة' score zeroed");
  assert.equal(score('أربعة وأربعون إجابة صحيحة')?.score, 44);
  assert.equal(score('خمسة وأربعون إجابة صحيحة')?.score, 45);
  assert.equal(score('سبعون إجابة صحيحة')?.score, 70);
  assert.equal(score('أجبت عن سبعين سؤالا')?.score, 70);
  assert.equal(score('dreiundvierzig richtige Antworten')?.score, 43);
  assert.equal(score('vierundvierzig richtige Antworten')?.score, 44);
  assert.equal(score('fünfundvierzig richtige Antworten')?.score, 45);
  assert.equal(score('siebzig richtige Antworten')?.score, 70);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('واحد وعشرون دقيقة'), 1260);
  assert.equal(dur('ثلاثة وعشرون دقيقة'), 1380);
  assert.equal(dur('أربعة وعشرون دقيقة'), 1440);
  for (const p of ['برافو، لقد نجحت', 'Glückwunsch, du hast gewonnen']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'لم تنجح بعد', 'you have not won', 'لم تفز في هذه الجولة', 'du hast nicht gewonnen']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'برافو، لقد نجحت' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: أربعة عشر مليارا ونصف/خمسة عشر تريليونا/fünfzehn Billionen/١١٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['ثلاثة عشر مليارا ونصف', 13500000000],
    ['أربعة عشر مليارا ونصف', 14500000000], ['vierzehneinhalb Milliarden', 14500000000],
    ['خمسة عشر تريليونا', 15000000000000], ['fünfzehn Billionen', 15000000000000],
    ['١١٫٥ مليار', 11500000000],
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

check('verbs: mit dem Lehrer sprechen/im Supermarkt kaufen/in der Nacht schlafen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('im See schwimmen')?.infinitive, 'schwimmen');
  assert.equal(getVerbByInfinitive('am Schreibtisch schreiben')?.infinitive, 'schreiben');
  for (const [v, want] of [
    ['mit dem Lehrer sprechen', 'sprechen'],
    ['im Supermarkt kaufen', 'kaufen'],
    ['in der Nacht schlafen', 'schlafen'],
    ['den Lehrer fragen', 'fragen'],
    ['den Schlüssel suchen', 'suchen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('mit dem Lehrer sprechen')?.ich, 'spreche');
  assert.equal(conjugateGermanVerb('im Supermarkt kaufen')?.ich, 'kaufe');
  assert.equal(conjugateGermanVerb('in der Nacht schlafen')?.ich, 'schlafe');
  assert.equal(conjugateGermanVerb('den Lehrer fragen')?.ich, 'frage');
  assert.equal(conjugateGermanVerb('den Schlüssel suchen')?.ich, 'suche');
  assert.ok(searchVerbs('mit dem Lehrer sprechen').some((v) => v.infinitive === 'sprechen'),
    "search 'mit dem Lehrer sprechen' empty");
  assert.ok(searchVerbs('den Schlüssel suchen').some((v) => v.infinitive === 'suchen'),
    "search 'den Schlüssel suchen' empty");
  assert.notEqual(getVerbByInfinitive('heissen')?.infinitive, 'heißen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('heißen')?.infinitive, 'heißen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والرابع عشر/neuntausendster/elfeinhalb Millionen', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والثالث عشر'), '913');
  assert.equal(num('zehneinhalb Millionen'), '10500000');
  assert.equal(num('التسعمائة والرابع عشر'), '914', "'التسعمائة والرابع عشر' got no badge");
  assert.equal(num('neuntausendster'), '9000.');
  assert.equal(num('elfeinhalb Millionen'), '11500000');
  assert.equal(num('أربعة عشر مليارا ونصف'), '14500000000');
  assert.equal(num('vierzehneinhalb Milliarden'), '14500000000');
  assert.equal(num('خمسة عشر تريليونا'), '15000000000000');
  assert.equal(num('fünfzehn Billionen'), '15000000000000');
  assert.equal(num('١١٫٥ مليار'), '11500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة تجريبية/(نسخة تجريبية)/[تجريبية]/{تجريبية}/«تجريبية»/(trial version)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة رسمية'), 'Set');
  assert.equal(stripCopySuffix('Set [رسمية]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة تجريبية'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة تجريبية)'), 'Set');
  assert.equal(stripCopySuffix('Set [تجريبية]'), 'Set');
  assert.equal(stripCopySuffix('Set {تجريبية}'), 'Set');
  assert.equal(stripCopySuffix('Set «تجريبية»'), 'Set');
  assert.equal(stripCopySuffix('Set (trial version)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة التجريبية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة تجريبية'), 'Set');
  assert.equal(stripCopySuffix('Trial Version lernen'), 'Trial Version lernen');
});

check('dictation deck: sprechen/kaufen/schlafen/fragen/suchen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'sprechen', arabic: 'يتكلم' },
    { id: '2', german: 'mit dem Lehrer sprechen', arabic: 'يتكلم مع المعلم' },
    { id: '3', german: 'kaufen', arabic: 'يشتري' },
    { id: '4', german: 'im Supermarkt kaufen', arabic: 'يشتري في السوبر ماركت' },
    { id: '5', german: 'schlafen', arabic: 'ينام' },
    { id: '6', german: 'in der Nacht schlafen', arabic: 'ينام في الليل' },
    { id: '7', german: 'fragen', arabic: 'يسأل' },
    { id: '8', german: 'den Lehrer fragen', arabic: 'يسأل المعلم' },
    { id: '9', german: 'suchen', arabic: 'يبحث' },
    { id: '10', german: 'den Schlüssel suchen', arabic: 'يبحث عن المفتاح' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['sprechen', 'kaufen', 'schlafen', 'fragen', 'suchen'],
    'same word dealt again Lehrer/Supermarkt/Nacht/Schlüssel form');
});

check('grammar types: اختر الجواب المناسب من الخيارات/Wähle die richtige Lösung/Ergänze die Lücke mit der passenden Form', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der richtigen Form'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب المناسب من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الكلمة المناسبة لإكمال الجملة'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die richtige Lösung'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der passenden Form'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the correct form'), 'fill_blank');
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
