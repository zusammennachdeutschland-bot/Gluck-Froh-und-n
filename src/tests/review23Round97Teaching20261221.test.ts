// Review23 ROUND97 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R96: deadline adjective stack + الرائع/wunderbare
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وتلاتة/مائة وأربعة إجابة صحيحة (103-104) + German/durations/
// Großartig gemacht du hast gewonnen (negations stay failed, victory
// >=60%); counters اتنين وأربعين/اتنين وأربعون مليارا ونصف 42.5B/
// تريليونا + German/Arabic-Indic decimal across every duplicated
// parser (caps kept); verbs two-adjective objects das lange spannende
// Buch lesen/den schönen alten Film sehen/das leckere warme Essen
// kochen verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والواحد والستون (+962)/vierzigtausendster badges; copy
// نسخة شعرية/poetic copy bare+bracketed stripped, leading untouched;
// dictation twins lesen/sehen/kochen once; grammar اختر الجواب الأجمل
// kin/Wähle die schönste Antwort kin -> multiple_choice,
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round97Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الرائع/wunderbare permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الرائع للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي رائع لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Wunderbare allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte wunderbare Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige wunderbare Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … wunderbare Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible wunderbare date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع للتمارين يوم 31.02.2026 23:59')),
    'impossible الرائع stack date rolled over');
});

check('game: مائة وتلاتة/مائة وأربعة إجابة/Großartig gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة واتنين إجابة صحيحة')?.score, 102);
  assert.equal(score('مائة وتلاتة إجابة صحيحة')?.score, 103,
    "'مائة وتلاتة إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة إجابة صحيحة')?.score, 103);
  assert.equal(score('مائة وأربعة إجابة صحيحة')?.score, 104);
  assert.equal(score('مائة واربعة إجابة صحيحة')?.score, 104);
  assert.equal(score('einhundertzwei richtige Antworten')?.score, 102);
  assert.equal(score('einhundertdrei richtige Antworten')?.score, 103);
  assert.equal(score('einhundertvier richtige Antworten')?.score, 104);
  assert.equal(score('hundertunddrei richtige Antworten')?.score, 103);
  assert.equal(score('hundertundvier richtige Antworten')?.score, 104);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تلاتة وتسعين دقيقة'), 5580);
  assert.equal(dur('أربعة وتسعين دقيقة'), 5640);
  assert.equal(dur('أربعة وتسعون دقيقة'), 5640);
  assert.equal(dur('خمسة وتسعين دقيقة'), 5700);
  assert.equal(dur('خمسة وتسعون دقيقة'), 5700);
  assert.equal(dur('ستة وتسعين دقيقة'), 5760);
  assert.equal(dur('ستة وتسعون دقيقة'), 5760);
  assert.equal(dur('vierundneunzig Minuten'), 5640);
  assert.equal(dur('fünfundneunzig Minuten'), 5700);
  assert.equal(dur('sechsundneunzig Minuten'), 5760);
  for (const p of ['Großartig gemacht du hast gewonnen', 'Großartig gemacht! Du hast gewonnen', 'Großartig gemacht, du hast bestanden', 'Großartig gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Großartig gemacht, du hast noch nicht gewonnen', 'Großartig gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Großartig gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Großartig gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: اتنين وأربعين/اتنين وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['واحد وأربعين مليارا ونصف', 41500000000],
    ['اتنين وأربعين مليارا ونصف', 42500000000],
    ['اتنين وأربعون مليارا ونصف', 42500000000],
    ['اثنان وأربعون مليارا ونصف', 42500000000],
    ['zweiundvierzigeinhalb Milliarden', 42500000000],
    ['اتنين وأربعين تريليونا', 42000000000000],
    ['اتنين وأربعون تريليونا', 42000000000000],
    ['zweiundvierzig Billionen', 42000000000000],
    ['٤١٫٥ مليار', 41500000000],
    ['٤٢٫٥ مليار', 42500000000],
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

check('verbs: das lange spannende Buch lesen/den schönen alten Film sehen/das leckere warme Essen kochen', () => {
  assert.equal(getVerbByInfinitive('die schöne leise Musik hören')?.infinitive, 'hören');
  for (const [v, want] of [
    ['das lange spannende Buch lesen', 'lesen'],
    ['ein neues interessantes Buch lesen', 'lesen'],
    ['den schönen alten Film sehen', 'sehen'],
    ['einen lustigen neuen Film sehen', 'sehen'],
    ['das leckere warme Essen kochen', 'kochen'],
    ['eine leckere warme Suppe kochen', 'kochen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das lange spannende Buch lesen')?.ich, 'lese');
  assert.equal(conjugateGermanVerb('den schönen alten Film sehen')?.ich, 'sehe');
  assert.equal(conjugateGermanVerb('das leckere warme Essen kochen')?.ich, 'koche');
  assert.ok(searchVerbs('das lange spannende Buch lesen').some((v) => v.infinitive === 'lesen'),
    "search 'das lange spannende Buch lesen' empty");
  assert.ok(searchVerbs('den schönen alten Film sehen').some((v) => v.infinitive === 'sehen'),
    "search 'den schönen alten Film sehen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والواحد والستون (+962)/vierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والستون'), '960');
  assert.equal(num('neununddreißigtausendster'), '39000.');
  assert.equal(num('التسعمائة والواحد والستون'), '961', "'التسعمائة والواحد والستون' got no badge");
  assert.equal(num('التسعمائة والثاني والستون'), '962');
  assert.equal(num('vierzigtausendster'), '40000.');
  assert.equal(num('اتنين وأربعين مليارا ونصف'), '42500000000');
  assert.equal(num('اتنين وأربعون مليارا ونصف'), '42500000000');
  assert.equal(num('zweiundvierzigeinhalb Milliarden'), '42500000000');
  assert.equal(num('اتنين وأربعين تريليونا'), '42000000000000');
  assert.equal(num('zweiundvierzig Billionen'), '42000000000000');
  assert.equal(num('٤١٫٥ مليار'), '41500000000');
  assert.equal(num('٤٢٫٥ مليار'), '42500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة أدبية neighbor, نسخة شعرية/poetic copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة أدبية'), 'Set');
  assert.equal(stripCopySuffix('Set literary copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شعرية'), 'Set');
  assert.equal(stripCopySuffix('Set poetic copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة شعرية)'), 'Set');
  assert.equal(stripCopySuffix('Set [شعرية]'), 'Set');
  assert.equal(stripCopySuffix('Set {شعرية}'), 'Set');
  assert.equal(stripCopySuffix('Set «شعرية»'), 'Set');
  assert.equal(stripCopySuffix('Set (poetic copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الشعرية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة شعرية'), 'Set');
  assert.equal(stripCopySuffix('Poetic Copy lernen'), 'Poetic Copy lernen');
  assert.equal(stripCopySuffix('نسخة شعرية Set'), 'نسخة شعرية Set');
});

check('dictation deck: lesen/sehen/kochen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'lesen', arabic: 'يقرأ' },
    { id: '2', german: 'das spannende Buch lesen', arabic: 'يقرأ الكتاب المشوق' },
    { id: '3', german: 'das lange spannende Buch lesen', arabic: 'يقرأ الكتاب الطويل المشوق' },
    { id: '4', german: 'sehen', arabic: 'يرى' },
    { id: '5', german: 'den schönen alten Film sehen', arabic: 'يرى الفيلم الجميل القديم' },
    { id: '6', german: 'kochen', arabic: 'يطبخ' },
    { id: '7', german: 'das leckere warme Essen kochen', arabic: 'يطبخ الطعام اللذيذ الدافئ' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['lesen', 'sehen', 'kochen'],
    'same word dealt again Buch/Film/Essen form');
});

check('grammar types: اختر الجواب الأجمل/Wähle die schönste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأطول'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die längste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأجمل من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأجمل'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأجمل'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأجمل من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schönste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schönste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schönste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die schoenste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Fill in the blank with the correct answer'), 'fill_blank');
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
