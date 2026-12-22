// Review23 ROUND77 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R76: deadline موعد تسليم التمارين النهائي يوم/
// Letzter Abgabetermin für die Übungen (+الموعد النهائي لتسليم/
// Abgabetermin/Letzte Abgabefrist/final deadline); results ستون/
// واحد وستون إجابة صحيحة/Glückwunsch du hast gewonnen (no comma, !,
// bestanden; negations stay failed, victory >=60%); counters
// اثنان وعشرون مليارا ونصف/اثنان وعشرون تريليونا/
// zweiundzwanzigeinhalb Milliarden/zweiundzwanzig Billionen/١٨٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Brief
// schreiben/die Musik hören neighbors, den Brief schreiben/eine Musik
// hören/den Text lesen new; numerals التسعمائة والحادي والعشرون
// neighbor, التسعمائة والثاني والعشرون/siebzehntausendster plus
// counter forms above; copy نسخة محدثة/updated copy bare neighbors,
// [محدثة]/{محدثة}/«محدثة»/(updated copy) new; dictation
// schreiben/hören/lesen new phrase twins (den Brief/eine Musik/
// den Text); grammar اختر الإجابة الأصح من بين الاختيارات/Wähle die
// passendste Antwort. ß never folded; matching/true-false stay
// partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round77Teaching20261221.test.ts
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

check('deadline: موعد تسليم التمارين النهائي يوم/Letzter Abgabetermin für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R76.
  assert.equal(parseHomeworkDateMs('آخر موعد لتسليم التمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einsendeschluss für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد تسليم التمارين النهائي يوم 21.12.2026 23:59',
    'موعد تسليم التمارين النهائي 21.12.2026 23:59',
    'الموعد النهائي لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي لتسليم التمارين يوم 21.12.2026 23:59',
    'موعد تسليم التمرين النهائي يوم 21.12.2026 23:59',
    'Letzter Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Letzter Abgabetermin für die Übung: 21.12.2026 23:59',
    'Abgabetermin für die Übungen: 21.12.2026 23:59',
    'Letzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Final deadline for the exercises: 21.12.2026 23:59',
    'Last submission deadline for the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('موعد تسليم التمارين النهائي يوم 21.12.2026'), '2026-12-21',
    "'موعد تسليم التمارين النهائي يوم …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد تسليم التمارين النهائي يوم 31.02.2026 23:59')),
    'impossible موعد تسليم التمارين النهائي يوم date rolled over');
});

check('game: ستون/واحد وستون إجابة/Glückwunsch du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('تسعة وخمسون إجابة صحيحة')?.score, 59);
  assert.equal(score('ستون إجابة صحيحة')?.score, 60);
  assert.equal(score('واحد وستون إجابة صحيحة')?.score, 61,
    "'واحد وستون إجابة صحيحة' score zeroed");
  assert.equal(score('اثنان وستون إجابة صحيحة')?.score, 62);
  assert.equal(score('sechzig richtige Antworten')?.score, 60);
  assert.equal(score('einundsechzig richtige Antworten')?.score, 61);
  assert.equal(score('zweiundsechzig richtige Antworten')?.score, 62);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ثمانية وثلاثون دقيقة'), 2280);
  assert.equal(dur('تسعة وثلاثون دقيقة'), 2340);
  assert.equal(dur('أربعون دقيقة'), 2400);
  assert.equal(dur('واحد وأربعون دقيقة'), 2460);
  for (const p of ['Glückwunsch, du hast gewonnen', 'Glückwunsch du hast gewonnen', 'Glückwunsch! Du hast gewonnen', 'Glückwunsch du hast bestanden', 'Herzlichen Glückwunsch du hast gewonnen', 'مبروك لقد فزت', 'تهانينا لقد فزت']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Glückwunsch, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Glückwunsch du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Glückwunsch du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اثنان وعشرون مليارا ونصف/اثنان وعشرون تريليونا/١٨٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['واحد وعشرون مليارا ونصف', 21500000000],
    ['اثنان وعشرون مليارا ونصف', 22500000000], ['zweiundzwanzigeinhalb Milliarden', 22500000000],
    ['اثنان وعشرون تريليونا', 22000000000000], ['zweiundzwanzig Billionen', 22000000000000],
    ['١٨٫٥ مليار', 18500000000],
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

check('verbs: einen Brief schreiben/die Musik hören neighbors, den Brief/eine Musik/den Text new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen Brief schreiben')?.infinitive, 'schreiben');
  assert.equal(getVerbByInfinitive('die Musik hören')?.infinitive, 'hören');
  for (const [v, want] of [
    ['den Brief schreiben', 'schreiben'],
    ['eine Musik hören', 'hören'],
    ['den Text lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('den Brief schreiben')?.ich, 'schreibe');
  assert.equal(conjugateGermanVerb('eine Musik hören')?.ich, 'höre');
  assert.equal(conjugateGermanVerb('den Text lesen')?.ich, 'lese');
  assert.ok(searchVerbs('den Brief schreiben').some((v) => v.infinitive === 'schreiben'),
    "search 'den Brief schreiben' empty");
  assert.ok(searchVerbs('eine Musik hören').some((v) => v.infinitive === 'hören'),
    "search 'eine Musik hören' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثاني والعشرون/siebzehntausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والحادي والعشرون'), '921');
  assert.equal(num('sechzehntausendster'), '16000.');
  assert.equal(num('التسعمائة والثاني والعشرون'), '922', "'التسعمائة والثاني والعشرون' got no badge");
  assert.equal(num('التسعمائة والثالث والعشرون'), '923');
  assert.equal(num('siebzehntausendster'), '17000.');
  assert.equal(num('achtzehntausendster'), '18000.');
  assert.equal(num('اثنان وعشرون مليارا ونصف'), '22500000000');
  assert.equal(num('zweiundzwanzigeinhalb Milliarden'), '22500000000');
  assert.equal(num('اثنان وعشرون تريليونا'), '22000000000000');
  assert.equal(num('zweiundzwanzig Billionen'), '22000000000000');
  assert.equal(num('١٨٫٥ مليار'), '18500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة محدثة/updated copy bare neighbors, [محدثة]/{محدثة}/«محدثة»/(updated copy) new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة محدثة'), 'Set');
  assert.equal(stripCopySuffix('Set updated copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة محدثة)'), 'Set');
  assert.equal(stripCopySuffix('Set [محدثة]'), 'Set');
  assert.equal(stripCopySuffix('Set {محدثة}'), 'Set');
  assert.equal(stripCopySuffix('Set «محدثة»'), 'Set');
  assert.equal(stripCopySuffix('Set (updated copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المحدثة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة محدثة'), 'Set');
  assert.equal(stripCopySuffix('Updated Copy lernen'), 'Updated Copy lernen');
});

check('dictation deck: schreiben/hören/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'schreiben', arabic: 'يكتب' },
    { id: '2', german: 'den Brief schreiben', arabic: 'يكتب الخطاب' },
    { id: '3', german: 'hören', arabic: 'يسمع' },
    { id: '4', german: 'eine Musik hören', arabic: 'يسمع موسيقى' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'den Text lesen', arabic: 'يقرأ النص' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['schreiben', 'hören', 'lesen'],
    'same word dealt again Brief/Musik/Text form');
});

check('grammar types: اختر الإجابة الأصح من بين الاختيارات/Wähle die passendste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الصحيح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأصح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Select the most correct answer from the options'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Choose the most appropriate answer'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the correct answer'), 'fill_blank');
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
