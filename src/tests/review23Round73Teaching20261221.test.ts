// Review23 ROUND73 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R72 (checklist 46): deadline آخر موعد لقبول الواجب/
// يُغلق قبول الواجب في/Abgabe der Hausaufgaben bis/
// Hausaufgabenabgabe bis zum/Deadline für die Hausaufgaben/Please
// hand in homework by/Einsendeschluss für die Hausaufgaben; game
// اثنان وخمسون إجابة صحيحة/ثلاثة وخمسون/zweiundfünfzig richtige
// Antworten/dreiundfünfzig/واحد وثلاثون دقيقة/اثنان وثلاثون/
// Toll, du hast bestanden/Excellent, you won (negations stay
// failed, victory still >=60%); counters ثمانية عشر مليارا ونصف/
// achtzehneinhalb Milliarden/ثمانية عشر تريليونا/achtzehn
// Billionen/١٤٫٥ مليار across every duplicated parser (caps kept,
// سبعة عشر مليارا ونصف neighbor passes); verb phrases den Text
// schreiben/das Lied hören/den Film sehen (+einen Text/ein Lied);
// numerals التسعمائة والسابع عشر/zwölftausendster plus counter
// forms above; copy نسخة مؤقتة/(نسخة مؤقتة)/[مؤقتة]/{مؤقتة}/
// «مؤقتة»/(temporary copy)/النسخة المؤقتة/- نسخة مؤقتة; dictation
// schreiben/hören/sehen phrase twins; grammar اختر الجواب المناسب
// من بين الخيارات/اختر الإجابة المناسبة من بين الخيارات/Ergänze
// die Lücke mit der korrekten Antwort/mit der passenden Antwort/
// Choose the suitable answer to complete the sentence.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round73Teaching20261221.test.ts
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

check('deadline: آخر موعد لقبول الواجب/Abgabe der Hausaufgaben bis/Please hand in homework by', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R72.
  assert.equal(parseHomeworkDateMs('آخر موعد لاستلام الواجب 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Abgabe der Hausaufgabe bis 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Please submit homework by 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد لقبول الواجب 21.12.2026 23:59',
    'يُغلق قبول الواجب في 21.12.2026 23:59',
    'Abgabe der Hausaufgaben bis 21.12.2026 23:59',
    'Hausaufgabenabgabe bis zum 21.12.2026 23:59',
    'Deadline für die Hausaufgaben: 21.12.2026 23:59',
    'Please hand in homework by 21.12.2026 23:59',
    'Einsendeschluss für die Hausaufgaben: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('آخر موعد لقبول الواجب 21.12.2026'), '2026-12-21',
    "'آخر موعد لقبول الواجب …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('آخر موعد لقبول الواجب 31.02.2026 23:59')),
    'impossible آخر موعد لقبول الواجب date rolled over');
});

check('game: اثنان وخمسون إجابة/ثلاثة وخمسون/zweiundfünfzig/Toll, du hast bestanden', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbor.
  assert.equal(score('واحد وخمسون إجابة صحيحة')?.score, 51);
  assert.equal(score('اثنان وخمسون إجابة صحيحة')?.score, 52,
    "'اثنان وخمسون إجابة صحيحة' score zeroed");
  assert.equal(score('ثلاثة وخمسون إجابة صحيحة')?.score, 53);
  assert.equal(score('zweiundfünfzig richtige Antworten')?.score, 52);
  assert.equal(score('dreiundfünfzig richtige Antworten')?.score, 53);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعة وعشرون دقيقة'), 1740);
  assert.equal(dur('ثلاثون دقيقة'), 1800);
  assert.equal(dur('واحد وثلاثون دقيقة'), 1860);
  assert.equal(dur('اثنان وثلاثون دقيقة'), 1920);
  for (const p of ['Prima, du hast bestanden', 'Toll, du hast bestanden', 'Excellent, you won', 'Klasse, du hast bestanden', 'Prima, du hast es geschafft', 'ممتاز، لقد فزت', 'برافو، لقد فزت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Toll, du hast bestanden' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
});

check('counters: ثمانية عشر مليارا ونصف/ثمانية عشر تريليونا/achtzehn Billionen/١٤٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['سبعة عشر مليارا ونصف', 17500000000],
    ['ثمانية عشر مليارا ونصف', 18500000000], ['achtzehneinhalb Milliarden', 18500000000],
    ['ثمانية عشر تريليونا', 18000000000000], ['achtzehn Billionen', 18000000000000],
    ['١٤٫٥ مليار', 14500000000],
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

check('verbs: den Text schreiben/das Lied hören/den Film sehen phrases', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('die Tür schließen')?.infinitive, 'schließen');
  assert.equal(getVerbByInfinitive('einen Film sehen')?.infinitive, 'sehen');
  for (const [v, want] of [
    ['den Text schreiben', 'schreiben'],
    ['einen Text schreiben', 'schreiben'],
    ['das Lied hören', 'hören'],
    ['ein Lied hören', 'hören'],
    ['den Film sehen', 'sehen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den Text schreiben')?.ich, 'schreibe');
  assert.equal(conjugateGermanVerb('das Lied hören')?.ich, 'höre');
  assert.equal(conjugateGermanVerb('den Film sehen')?.ich, 'sehe');
  assert.ok(searchVerbs('den Text schreiben').some((v) => v.infinitive === 'schreiben'),
    "search 'den Text schreiben' empty");
  assert.ok(searchVerbs('den Film sehen').some((v) => v.infinitive === 'sehen'),
    "search 'den Film sehen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
  assert.equal(getVerbByInfinitive('Fußball spielen')?.infinitive, 'spielen');
});

check('worksheet numeral: التسعمائة والسابع عشر/zwölftausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والسادس عشر'), '916');
  assert.equal(num('elftausendster'), '11000.');
  assert.equal(num('التسعمائة والسابع عشر'), '917', "'التسعمائة والسابع عشر' got no badge");
  assert.equal(num('zwölftausendster'), '12000.');
  assert.equal(num('ثمانية عشر مليارا ونصف'), '18500000000');
  assert.equal(num('achtzehneinhalb Milliarden'), '18500000000');
  assert.equal(num('ثمانية عشر تريليونا'), '18000000000000');
  assert.equal(num('achtzehn Billionen'), '18000000000000');
  assert.equal(num('١٤٫٥ مليار'), '14500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مؤقتة/(نسخة مؤقتة)/[مؤقتة]/{مؤقتة}/«مؤقتة»/(temporary copy)', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة إضافية'), 'Set');
  assert.equal(stripCopySuffix('Set [إضافية]'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مؤقتة'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مؤقتة)'), 'Set');
  assert.equal(stripCopySuffix('Set [مؤقتة]'), 'Set');
  assert.equal(stripCopySuffix('Set {مؤقتة}'), 'Set');
  assert.equal(stripCopySuffix('Set «مؤقتة»'), 'Set');
  assert.equal(stripCopySuffix('Set (temporary copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المؤقتة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مؤقتة'), 'Set');
  assert.equal(stripCopySuffix('Temporary Copy lernen'), 'Temporary Copy lernen');
});

check('dictation deck: schreiben/hören/sehen phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schreiben', arabic: 'يكتب' },
    { id: '2', german: 'den Text schreiben', arabic: 'يكتب النص' },
    { id: '3', german: 'hören', arabic: 'يسمع' },
    { id: '4', german: 'das Lied hören', arabic: 'يسمع الأغنية' },
    { id: '5', german: 'sehen', arabic: 'يرى' },
    { id: '6', german: 'den Film sehen', arabic: 'يشاهد الفيلم' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schreiben', 'hören', 'sehen'],
    'same word dealt again Text/Lied/Film form');
});

check('grammar types: اختر الجواب المناسب من بين الخيارات/Ergänze die Lücke mit der korrekten Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit dem korrekten Wort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب المناسب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة المناسبة من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der korrekten Antwort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Ergänze die Lücke mit der passenden Antwort'), 'fill_blank');
  assert.equal(canonicalGrammarExerciseType('Choose the suitable answer to complete the sentence'), 'multiple_choice');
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
