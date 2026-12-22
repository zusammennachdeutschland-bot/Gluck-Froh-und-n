// Review23 ROUND99 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R98: deadline adjective stack + المذهل/verblüffende
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وسبعة/مائة وتمانية إجابة صحيحة (107-108) + German/durations/
// Prächtig gemacht du hast gewonnen (negations stay failed, victory
// >=60%); counters أربعة وأربعين/أربعة وأربعون مليارا ونصف 44.5B/
// تريليونا + German/Arabic-Indic decimal across every duplicated
// parser (caps kept); verbs two-adjective objects die große schwere
// Tür öffnen/die schwere große Tasche tragen/das große schmutzige
// Zimmer putzen verbEngine/worksheet/dictation, ß not folded;
// numerals التسعمائة والخامس والستون (+966)/zweiundvierzigtausendster
// badges; copy نسخة مسرحية/theatrical copy bare+bracketed stripped,
// leading untouched; dictation twins öffnen/tragen/putzen once;
// grammar اختر الجواب الأوضح من بين الخيارات kin/Wähle die klarste
// Antwort aus den Wahlmöglichkeiten kin -> multiple_choice,
// matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round99Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المذهل/verblüffende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المذهل للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي مذهل لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Verblüffende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte verblüffende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige verblüffende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … verblüffende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible verblüffende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل للتمارين يوم 31.02.2026 23:59')),
    'impossible المذهل stack date rolled over');
});

check('game: مائة وسبعة/مائة وتمانية إجابة/Prächtig gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة إجابة صحيحة')?.score, 106);
  assert.equal(score('مائة وسبعة إجابة صحيحة')?.score, 107,
    "'مائة وسبعة إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبع إجابة صحيحة')?.score, 107);
  assert.equal(score('مائة وتمانية إجابة صحيحة')?.score, 108);
  assert.equal(score('مائة وثمانية إجابة صحيحة')?.score, 108);
  assert.equal(score('einhundertsechs richtige Antworten')?.score, 106);
  assert.equal(score('einhundertsieben richtige Antworten')?.score, 107);
  assert.equal(score('einhundertacht richtige Antworten')?.score, 108);
  assert.equal(score('hundertundsieben richtige Antworten')?.score, 107);
  assert.equal(score('hundertundacht richtige Antworten')?.score, 108);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('تسعة وتسعين دقيقة'), 5940);
  assert.equal(dur('مائة دقيقة'), 6000);
  assert.equal(dur('مائة وواحد دقيقة'), 6060);
  assert.equal(dur('مائة وواحدة دقيقة'), 6060);
  assert.equal(dur('مائة واتنين دقيقة'), 6120);
  assert.equal(dur('مائة واثنان دقيقة'), 6120);
  assert.equal(dur('einhundert Minuten'), 6000);
  assert.equal(dur('einhunderteins Minuten'), 6060);
  assert.equal(dur('einhundertzwei Minuten'), 6120);
  for (const p of ['Prächtig gemacht du hast gewonnen', 'Prächtig gemacht! Du hast gewonnen', 'Prächtig gemacht, du hast bestanden', 'Prächtig gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Prächtig gemacht, du hast noch nicht gewonnen', 'Prächtig gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Prächtig gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Prächtig gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وأربعين/أربعة وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تلاتة وأربعين مليارا ونصف', 43500000000],
    ['أربعة وأربعين مليارا ونصف', 44500000000],
    ['أربعة وأربعون مليارا ونصف', 44500000000],
    ['اربعة وأربعون مليارا ونصف', 44500000000],
    ['vierundvierzigeinhalb Milliarden', 44500000000],
    ['أربعة وأربعين تريليونا', 44000000000000],
    ['أربعة وأربعون تريليونا', 44000000000000],
    ['vierundvierzig Billionen', 44000000000000],
    ['٤٣٫٥ مليار', 43500000000],
    ['٤٤٫٥ مليار', 44500000000],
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

check('verbs: die große schwere Tür öffnen/die schwere große Tasche tragen/das große schmutzige Zimmer putzen', () => {
  assert.equal(getVerbByInfinitive('das schöne neue Lied singen')?.infinitive, 'singen');
  for (const [v, want] of [
    ['die große schwere Tür öffnen', 'öffnen'],
    ['eine große schwere Tür öffnen', 'öffnen'],
    ['die schwere große Tasche tragen', 'tragen'],
    ['eine schwere große Tasche tragen', 'tragen'],
    ['das große schmutzige Zimmer putzen', 'putzen'],
    ['ein großes schmutziges Zimmer putzen', 'putzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die große schwere Tür öffnen')?.ich, 'öffne');
  assert.equal(conjugateGermanVerb('die schwere große Tasche tragen')?.ich, 'trage');
  assert.equal(conjugateGermanVerb('das große schmutzige Zimmer putzen')?.ich, 'putze');
  assert.ok(searchVerbs('die große schwere Tür öffnen').some((v) => v.infinitive === 'öffnen'),
    "search 'die große schwere Tür öffnen' empty");
  assert.ok(searchVerbs('das große schmutzige Zimmer putzen').some((v) => v.infinitive === 'putzen'),
    "search 'das große schmutzige Zimmer putzen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والخامس والستون (+966)/zweiundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والرابع والستون'), '964');
  assert.equal(num('einundvierzigtausendster'), '41000.');
  assert.equal(num('التسعمائة والخامس والستون'), '965', "'التسعمائة والخامس والستون' got no badge");
  assert.equal(num('التسعمائة والسادس والستون'), '966');
  assert.equal(num('zweiundvierzigtausendster'), '42000.');
  assert.equal(num('أربعة وأربعين مليارا ونصف'), '44500000000');
  assert.equal(num('أربعة وأربعون مليارا ونصف'), '44500000000');
  assert.equal(num('vierundvierzigeinhalb Milliarden'), '44500000000');
  assert.equal(num('أربعة وأربعين تريليونا'), '44000000000000');
  assert.equal(num('vierundvierzig Billionen'), '44000000000000');
  assert.equal(num('٤٣٫٥ مليار'), '43500000000');
  assert.equal(num('٤٤٫٥ مليار'), '44500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة موسيقية neighbor, نسخة مسرحية/theatrical copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة موسيقية'), 'Set');
  assert.equal(stripCopySuffix('Set musical copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة مسرحية'), 'Set');
  assert.equal(stripCopySuffix('Set theatrical copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة مسرحية)'), 'Set');
  assert.equal(stripCopySuffix('Set [مسرحية]'), 'Set');
  assert.equal(stripCopySuffix('Set {مسرحية}'), 'Set');
  assert.equal(stripCopySuffix('Set «مسرحية»'), 'Set');
  assert.equal(stripCopySuffix('Set (theatrical copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة المسرحية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة مسرحية'), 'Set');
  assert.equal(stripCopySuffix('Theatrical Copy lernen'), 'Theatrical Copy lernen');
  assert.equal(stripCopySuffix('نسخة مسرحية Set'), 'نسخة مسرحية Set');
});

check('dictation deck: öffnen/tragen/putzen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'öffnen', arabic: 'يفتح' },
    { id: '2', german: 'die schwere Tür öffnen', arabic: 'يفتح الباب الثقيل' },
    { id: '3', german: 'die große schwere Tür öffnen', arabic: 'يفتح الباب الكبير الثقيل' },
    { id: '4', german: 'tragen', arabic: 'يحمل' },
    { id: '5', german: 'die schwere große Tasche tragen', arabic: 'يحمل الحقيبة الثقيلة الكبيرة' },
    { id: '6', german: 'putzen', arabic: 'ينظف' },
    { id: '7', german: 'das große schmutzige Zimmer putzen', arabic: 'ينظف الغرفة الكبيرة المتسخة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['öffnen', 'tragen', 'putzen'],
    'same word dealt again Tür/Tasche/Zimmer form');
});

check('grammar types: اختر الجواب الأوضح من بين الخيارات/Wähle die klarste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنسب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأوضح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأوضح من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die klarste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die klarste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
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
