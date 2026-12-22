// Review23 ROUND81 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R80: deadline موعد التسليم الأخير للتمارين يوم/
// Letzter Termin für die Abgabe der Übungen (+للتمرين/Übung variants);
// results واحد وسبعون/اتنين وسبعون إجابة صحيحة/Super gemacht du hast
// gewonnen (neighbor; !/bestanden variants, negations stay failed,
// victory >=60%); counters ستة وعشرون مليارا ونصف/ستة وعشرون تريليونا/
// sechsundzwanzigeinhalb Milliarden/sechsundzwanzig Billionen/٢٢٫٥ مليار
// across every duplicated parser (caps kept); verbs einen Tee kochen/
// das Fenster öffnen (neighbor) + adjective phrases einen heißen Tee/
// das große Fenster/eine lange Geschichte lesen; numerals
// التسعمائة والثلاثون/vierundzwanzigtausendster plus counter forms;
// copy نسخة وداعية/farewell copy bare (+[وداعية]/{وداعية}/«وداعية»/
// (farewell copy)); dictation kochen/öffnen/lesen new phrase twins
// (einen heißen Tee/das große Fenster/eine lange Geschichte); grammar
// اختر الإجابة الأوضح من بين الاختيارات/Wähle die klarste Antwort.
// ß never folded; matching/true-false stay partials. Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round81Teaching20261221.test.ts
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

check('deadline: موعد التسليم الأخير للتمارين يوم/Letzter Termin für die Abgabe der Übungen', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  // Pass neighbors from R80.
  assert.equal(parseHomeworkDateMs('آخر موعد لتسليم التمارين نهائيا يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم الأخير للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم الأخير للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم الأخير للتمارين 21.12.2026 23:59',
    'Letzter Termin für die Abgabe der Übungen: 21.12.2026 23:59',
    'Letzter Termin für die Abgabe der Übung: 21.12.2026 23:59',
    'Letzter Termin für die Abgabe der Hausaufgaben: 21.12.2026 23:59',
    'Last date for submitting the exercises: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Letzter Termin für die Abgabe der Übungen: 21.12.2026'), '2026-12-21',
    "'Letzter Termin …' prefilled blank — edit would clear the close");
  assert.ok(Number.isNaN(parseHomeworkDateMs('Letzter Termin für die Abgabe der Übungen: 31.02.2026 23:59')),
    'impossible Letzter Termin date rolled over');
});

check('game: واحد وسبعون/اتنين وسبعون إجابة/Super gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  // Pass neighbors.
  assert.equal(score('تسعة وستون إجابة صحيحة')?.score, 69);
  assert.equal(score('سبعون إجابة صحيحة')?.score, 70);
  assert.equal(score('واحد وسبعون إجابة صحيحة')?.score, 71,
    "'واحد وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('اتنين وسبعون إجابة صحيحة')?.score, 72,
    "'اتنين وسبعون إجابة صحيحة' score zeroed");
  assert.equal(score('اثنان وسبعون إجابة صحيحة')?.score, 72);
  assert.equal(score('اثنين وسبعون إجابة صحيحة')?.score, 72);
  assert.equal(score('einundsiebzig richtige Antworten')?.score, 71);
  assert.equal(score('zweiundsiebzig richtige Antworten')?.score, 72);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ستة وأربعون دقيقة'), 2760);
  assert.equal(dur('سبعة وأربعون دقيقة'), 2820);
  assert.equal(dur('ثمانية وأربعون دقيقة'), 2880);
  assert.equal(dur('تسعة وأربعون دقيقة'), 2940);
  for (const p of ['Super gemacht du hast gewonnen', 'Super gemacht! Du hast gewonnen', 'Super gemacht, du hast bestanden', 'Super gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Super gemacht, du hast noch nicht gewonnen', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  // Victory still needs >=60% accuracy even with a passed phrase.
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Super gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Super gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: ستة وعشرون مليارا ونصف/ستة وعشرون تريليونا/٢٢٫٥ مليار survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    // Pass neighbor.
    ['خمسة وعشرون مليارا ونصف', 25500000000],
    ['ستة وعشرون مليارا ونصف', 26500000000], ['sechsundzwanzigeinhalb Milliarden', 26500000000],
    ['ستة وعشرون تريليونا', 26000000000000], ['sechsundzwanzig Billionen', 26000000000000],
    ['٢٢٫٥ مليار', 22500000000],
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

check('verbs: einen Tee kochen/das Fenster öffnen neighbor, adjective phrases new', () => {
  // Pass neighbors.
  assert.equal(getVerbByInfinitive('einen frischen Salat machen')?.infinitive, 'machen');
  assert.equal(getVerbByInfinitive('das Fenster öffnen')?.infinitive, 'öffnen');
  for (const [v, want] of [
    ['einen Tee kochen', 'kochen'],
    ['einen heißen Tee kochen', 'kochen'],
    ['das große Fenster öffnen', 'öffnen'],
    ['eine lange Geschichte lesen', 'lesen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('einen heißen Tee kochen')?.ich, 'koche');
  assert.equal(conjugateGermanVerb('das große Fenster öffnen')?.ich, 'öffne');
  assert.equal(conjugateGermanVerb('eine lange Geschichte lesen')?.ich, 'lese');
  assert.ok(searchVerbs('einen Tee kochen').some((v) => v.infinitive === 'kochen'),
    "search 'einen Tee kochen' empty");
  assert.ok(searchVerbs('das große Fenster öffnen').some((v) => v.infinitive === 'öffnen'),
    "search 'das große Fenster öffnen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثلاثون/vierundzwanzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  // Pass neighbors.
  assert.equal(num('التسعمائة والتاسع والعشرون'), '929');
  assert.equal(num('dreiundzwanzigtausendster'), '23000.');
  assert.equal(num('التسعمائة والثلاثون'), '930', "'التسعمائة والثلاثون' got no badge");
  assert.equal(num('التسعمائة والحادي والثلاثون'), '931');
  assert.equal(num('vierundzwanzigtausendster'), '24000.');
  assert.equal(num('ستة وعشرون مليارا ونصف'), '26500000000');
  assert.equal(num('sechsundzwanzigeinhalb Milliarden'), '26500000000');
  assert.equal(num('ستة وعشرون تريليونا'), '26000000000000');
  assert.equal(num('sechsundzwanzig Billionen'), '26000000000000');
  assert.equal(num('٢٢٫٥ مليار'), '22500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة ختامية neighbor, نسخة وداعية/farewell copy bare new', () => {
  // Pass neighbors.
  assert.equal(stripCopySuffix('Set نسخة ختامية'), 'Set');
  assert.equal(stripCopySuffix('Set closing copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة وداعية'), 'Set');
  assert.equal(stripCopySuffix('Set farewell copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة وداعية)'), 'Set');
  assert.equal(stripCopySuffix('Set [وداعية]'), 'Set');
  assert.equal(stripCopySuffix('Set {وداعية}'), 'Set');
  assert.equal(stripCopySuffix('Set «وداعية»'), 'Set');
  assert.equal(stripCopySuffix('Set (farewell copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الوداعية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة وداعية'), 'Set');
  assert.equal(stripCopySuffix('Farewell Copy lernen'), 'Farewell Copy lernen');
});

check('dictation deck: kochen/öffnen/lesen new phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'kochen', arabic: 'يطبخ' },
    { id: '2', german: 'einen heißen Tee kochen', arabic: 'يحضر شايا ساخنا' },
    { id: '3', german: 'öffnen', arabic: 'يفتح' },
    { id: '4', german: 'das große Fenster öffnen', arabic: 'يفتح النافذة الكبيرة' },
    { id: '5', german: 'lesen', arabic: 'يقرأ' },
    { id: '6', german: 'eine lange Geschichte lesen', arabic: 'يقرأ قصة طويلة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['kochen', 'öffnen', 'lesen'],
    'same word dealt again Tee/Fenster/Geschichte form');
});

check('grammar types: اختر الإجابة الأوضح من بين الاختيارات/Wähle die klarste Antwort', () => {
  // Pass neighbors.
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأدق من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die präziseste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die klarste Antwort'), 'multiple_choice');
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
