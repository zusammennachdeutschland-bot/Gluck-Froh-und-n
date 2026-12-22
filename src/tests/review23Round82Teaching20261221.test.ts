// Review23 ROUND82 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R81: deadline آخر موعد نهائي لتسليم التمارين نهائيا يوم/
// Endgültigste Abgabefrist für die Übungen (+للتمرين/Übung variants);
// results تلاتة/أربعة وسبعون إجابة صحيحة/Klasse gemacht du hast
// gewonnen (neighbors; !/bestanden variants, negations stay failed,
// victory >=60%); counters سبعة وعشرون مليارا ونصف/سبعة وعشرون تريليونا/
// siebenundzwanzigeinhalb Milliarden/siebenundzwanzig Billionen/٢٣٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Brief öffnen/
// die Tür schließen (neighbor) + adjective phrases einen langen Brief/
// die große Tür/einen langen Brief lesen; numerals
// التسعمائة والثاني والثلاثون/fünfundzwanzigtausendster plus counter
// forms; copy نسخة تذكارية/souvenir copy bare (+[تذكارية]/{تذكارية}/
// «تذكارية»/(souvenir copy)); dictation öffnen/schließen/lesen new
// phrase twins (einen langen Brief/die große Tür/einen langen Brief);
// grammar اختر الجواب الأوضح من بين الاختيارات (neighbor)/Wähle die
// deutlichste Antwort. ß never folded; matching/true-false stay
// partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round82Teaching20261221.test.ts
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

check('deadline: آخر موعد نهائي لتسليم التمارين نهائيا يوم/Endgültigste Abgabefrist für die Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R81.
  assert.equal(parseHomeworkDateMs('موعد التسليم الأخير للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Letzter Termin für die Abgabe der Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'آخر موعد نهائي لتسليم التمارين نهائيا يوم 21.12.2026 23:59',
    'آخر موعد نهائي لتسليم التمرين نهائيا يوم 21.12.2026 23:59',
    'آخر موعد نهائي لتسليم التمارين نهائيا 21.12.2026 23:59',
    'Endgültigste Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Endgültigste Abgabefrist für die Übung: 21.12.2026 23:59',
    'Endgültigste Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Final deadline for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Endgültigste Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Endgültigste Abgabefrist …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Endgültigste Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible Endgültigste date rolled over');
});

check('game: تلاتة/أربعة وسبعون إجابة/Klasse gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('واحد وسبعون إجابة صحيحة')?.score, 71);
  assert.equal(score('اتنين وسبعون إجابة صحيحة')?.score, 72);
  assert.equal(score('تلاتة وسبعون إجابة صحيحة')?.score, 73,
    "'تلاتة وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('ثلاثة وسبعون إجابة صحيحة')?.score, 73);
  assert.equal(score('أربعة وسبعون إجابة صحيحة')?.score, 74,
    "'أربعة وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('اربعة وسبعون إجابة صحيحة')?.score, 74);
  assert.equal(score('dreiundsiebzig richtige Antworten')?.score, 73);
  assert.equal(score('vierundsiebzig richtige Antworten')?.score, 74);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعة وأربعون دقيقة'), 2940);
  assert.equal(dur('خمسون دقيقة'), 3000);
  assert.equal(dur('واحد وخمسون دقيقة'), 3060);
  assert.equal(dur('اتنين وخمسون دقيقة'), 3120);
  for (const p of ['Klasse gemacht du hast gewonnen', 'Klasse gemacht! Du hast gewonnen', 'Klasse gemacht, du hast bestanden', 'Klasse gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Klasse gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Klasse gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Klasse gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وعشرون مليارا ونصف/سبعة وعشرون تريليونا/٢٣٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['ستة وعشرون مليارا ونصف', 26500000000],
    ['سبعة وعشرون مليارا ونصف', 27500000000], ['siebenundzwanzigeinhalb Milliarden', 27500000000],
    ['سبعة وعشرون تريليونا', 27000000000000], ['siebenundzwanzig Billionen', 27000000000000],
    ['٢٣٫٥ مليار', 23500000000],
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

check('verbs: einen Brief öffnen/die Tür schließen neighbor, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen heißen Tee kochen')?.infinitive, 'kochen');
  assert.equal(getVerbByInfinitive('die Tür schließen')?.infinitive, 'schließen');
  for (const [v, want] of [
    ['einen Brief öffnen', 'öffnen'],
    ['einen langen Brief öffnen', 'öffnen'],
    ['die große Tür schließen', 'schließen'],
    ['einen langen Brief lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen langen Brief öffnen')?.ich, 'öffne');
  assert.equal(conjugateGermanVerb('die große Tür schließen')?.ich, 'schließe');
  assert.equal(conjugateGermanVerb('einen langen Brief lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen Brief öffnen').some((v) => v.infinitive === 'öffnen'),
    "search 'einen Brief öffnen' empty");
  assert.ok(searchVerbs('die große Tür schließen').some((v) => v.infinitive === 'schließen'),
    "search 'die große Tür schließen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثاني والثلاثون/fünfundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والحادي والثلاثون'), '931');
  assert.equal(num('vierundzwanzigtausendster'), '24000.');
  assert.equal(num('التسعمائة والثاني والثلاثون'), '932', "'التسعمائة والثاني والثلاثون' got no badge");
  assert.equal(num('التسعمائة والثالث والثلاثون'), '933');
  assert.equal(num('fünfundzwanzigtausendster'), '25000.');
  assert.equal(num('سبعة وعشرون مليارا ونصف'), '27500000000');
  assert.equal(num('siebenundzwanzigeinhalb Milliarden'), '27500000000');
  assert.equal(num('سبعة وعشرون تريليونا'), '27000000000000');
  assert.equal(num('siebenundzwanzig Billionen'), '27000000000000');
  assert.equal(num('٢٣٫٥ مليار'), '23500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة وداعية neighbor, نسخة تذكارية/souvenir copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة وداعية'), 'Set');
  assert.equal(stripCopySuffix('Set farewell copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة تذكارية'), 'Set');
  assert.equal(stripCopySuffix('Set souvenir copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة تذكارية)'), 'Set');
  assert.equal(stripCopySuffix('Set [تذكارية]'), 'Set');
  assert.equal(stripCopySuffix('Set {تذكارية}'), 'Set');
  assert.equal(stripCopySuffix('Set «تذكارية»'), 'Set');
  assert.equal(stripCopySuffix('Set (souvenir copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة التذكارية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة تذكارية'), 'Set');
  assert.equal(stripCopySuffix('Souvenir Copy lernen'), 'Souvenir Copy lernen');
});

check('dictation deck: öffnen/schließen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'öffnen', arabic: 'يفتح' },
    { id: '2', german: 'einen langen Brief öffnen', arabic: 'يفتح خطابا طويلا' },
    { id: '3', german: 'schließen', arabic: 'يغلق' },
    { id: '4', german: 'die große Tür schließen', arabic: 'يغلق الباب الكبير' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'einen langen Brief lesen', arabic: 'يقرأ خطابا طويلا' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['öffnen', 'schließen', 'lesen'],
    'same word dealt again Brief/Tür form');
});

check('grammar types: اختر الجواب الأوضح من بين الاختيارات neighbor/Wähle die deutlichste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die deutlichste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die deutlichste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die deutlichste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die deutlichste Antwort'), 'multiple_choice');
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
