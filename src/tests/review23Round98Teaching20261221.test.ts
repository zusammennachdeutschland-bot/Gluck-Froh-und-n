// Review23 ROUND98 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R97: deadline adjective stack + المدهش/erstaunliche
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وخمسة/مائة وستة إجابة صحيحة (105-106) + German/durations/
// Herrlich gemacht du hast gewonnen (negations stay failed, victory
// >=60%); counters تلاتة وأربعين/ثلاثة وأربعون مليارا ونصف 43.5B/
// تريليونا + German/Arabic-Indic decimal across every duplicated
// parser (caps kept); verbs two-adjective objects das schöne neue
// Lied singen/das bunte schöne Bild malen/den leckeren süßen Kuchen
// backen verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والثالث والستون (+964)/einundvierzigtausendster badges;
// copy نسخة موسيقية/musical copy bare+bracketed stripped, leading
// untouched; dictation twins singen/malen/backen once; grammar
// اختر الجواب الأنسب kin/Wähle die passendste Antwort kin ->
// multiple_choice, matching/true-false stay partials (null). Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round98Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + المدهش/erstaunliche permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي المدهش للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي مدهش لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Erstaunliche allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte erstaunliche Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige erstaunliche Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … erstaunliche Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible erstaunliche date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش للتمارين يوم 31.02.2026 23:59')),
    'impossible المدهش stack date rolled over');
});

check('game: مائة وخمسة/مائة وستة إجابة/Herrlich gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وأربعة إجابة صحيحة')?.score, 104);
  assert.equal(score('مائة وخمسة إجابة صحيحة')?.score, 105,
    "'مائة وخمسة إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وخمس إجابة صحيحة')?.score, 105);
  assert.equal(score('مائة وستة إجابة صحيحة')?.score, 106);
  assert.equal(score('مائة وست إجابة صحيحة')?.score, 106);
  assert.equal(score('einhundertvier richtige Antworten')?.score, 104);
  assert.equal(score('einhundertfünf richtige Antworten')?.score, 105);
  assert.equal(score('einhundertsechs richtige Antworten')?.score, 106);
  assert.equal(score('hundertundfünf richtige Antworten')?.score, 105);
  assert.equal(score('hundertundsechs richtige Antworten')?.score, 106);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('ستة وتسعين دقيقة'), 5760);
  assert.equal(dur('سبعة وتسعين دقيقة'), 5820);
  assert.equal(dur('سبعة وتسعون دقيقة'), 5820);
  assert.equal(dur('تمانية وتسعين دقيقة'), 5880);
  assert.equal(dur('ثمانية وتسعون دقيقة'), 5880);
  assert.equal(dur('تسعة وتسعين دقيقة'), 5940);
  assert.equal(dur('تسعة وتسعون دقيقة'), 5940);
  assert.equal(dur('siebenundneunzig Minuten'), 5820);
  assert.equal(dur('achtundneunzig Minuten'), 5880);
  assert.equal(dur('neunundneunzig Minuten'), 5940);
  for (const p of ['Herrlich gemacht du hast gewonnen', 'Herrlich gemacht! Du hast gewonnen', 'Herrlich gemacht, du hast bestanden', 'Herrlich gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Herrlich gemacht, du hast noch nicht gewonnen', 'Herrlich gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Herrlich gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Herrlich gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: تلاتة وأربعين/ثلاثة وأربعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['اتنين وأربعين مليارا ونصف', 42500000000],
    ['تلاتة وأربعين مليارا ونصف', 43500000000],
    ['تلاتة وأربعون مليارا ونصف', 43500000000],
    ['ثلاثة وأربعون مليارا ونصف', 43500000000],
    ['dreiundvierzigeinhalb Milliarden', 43500000000],
    ['تلاتة وأربعين تريليونا', 43000000000000],
    ['ثلاثة وأربعون تريليونا', 43000000000000],
    ['dreiundvierzig Billionen', 43000000000000],
    ['٤٢٫٥ مليار', 42500000000],
    ['٤٣٫٥ مليار', 43500000000],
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

check('verbs: das schöne neue Lied singen/das bunte schöne Bild malen/den leckeren süßen Kuchen backen', () => {
  assert.equal(getVerbByInfinitive('das lange spannende Buch lesen')?.infinitive, 'lesen');
  for (const [v, want] of [
    ['das schöne neue Lied singen', 'singen'],
    ['ein lustiges altes Lied singen', 'singen'],
    ['das bunte schöne Bild malen', 'malen'],
    ['ein großes buntes Bild malen', 'malen'],
    ['den leckeren süßen Kuchen backen', 'backen'],
    ['einen leckeren warmen Kuchen backen', 'backen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('das schöne neue Lied singen')?.ich, 'singe');
  assert.equal(conjugateGermanVerb('das bunte schöne Bild malen')?.ich, 'male');
  assert.equal(conjugateGermanVerb('den leckeren süßen Kuchen backen')?.ich, 'backe');
  assert.ok(searchVerbs('das schöne neue Lied singen').some((v) => v.infinitive === 'singen'),
    "search 'das schöne neue Lied singen' empty");
  assert.ok(searchVerbs('das bunte schöne Bild malen').some((v) => v.infinitive === 'malen'),
    "search 'das bunte schöne Bild malen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والثالث والستون (+964)/einundvierzigtausendster', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثاني والستون'), '962');
  assert.equal(num('vierzigtausendster'), '40000.');
  assert.equal(num('التسعمائة والثالث والستون'), '963', "'التسعمائة والثالث والستون' got no badge");
  assert.equal(num('التسعمائة والرابع والستون'), '964');
  assert.equal(num('einundvierzigtausendster'), '41000.');
  assert.equal(num('تلاتة وأربعين مليارا ونصف'), '43500000000');
  assert.equal(num('ثلاثة وأربعون مليارا ونصف'), '43500000000');
  assert.equal(num('dreiundvierzigeinhalb Milliarden'), '43500000000');
  assert.equal(num('تلاتة وأربعين تريليونا'), '43000000000000');
  assert.equal(num('dreiundvierzig Billionen'), '43000000000000');
  assert.equal(num('٤٢٫٥ مليار'), '42500000000');
  assert.equal(num('٤٣٫٥ مليار'), '43500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة شعرية neighbor, نسخة موسيقية/musical copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة شعرية'), 'Set');
  assert.equal(stripCopySuffix('Set poetic copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة موسيقية'), 'Set');
  assert.equal(stripCopySuffix('Set musical copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة موسيقية)'), 'Set');
  assert.equal(stripCopySuffix('Set [موسيقية]'), 'Set');
  assert.equal(stripCopySuffix('Set {موسيقية}'), 'Set');
  assert.equal(stripCopySuffix('Set «موسيقية»'), 'Set');
  assert.equal(stripCopySuffix('Set (musical copy)'), 'Set');
  assert.equal(stripCopySuffix('Set النسخة الموسيقية'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة موسيقية'), 'Set');
  assert.equal(stripCopySuffix('Musical Copy lernen'), 'Musical Copy lernen');
  assert.equal(stripCopySuffix('نسخة موسيقية Set'), 'نسخة موسيقية Set');
});

check('dictation deck: singen/malen/backen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'singen', arabic: 'يغني' },
    { id: '2', german: 'das neue Lied singen', arabic: 'يغني الأغنية الجديدة' },
    { id: '3', german: 'das schöne neue Lied singen', arabic: 'يغني الأغنية الجميلة الجديدة' },
    { id: '4', german: 'malen', arabic: 'يرسم' },
    { id: '5', german: 'das bunte schöne Bild malen', arabic: 'يرسم الصورة الملونة الجميلة' },
    { id: '6', german: 'backen', arabic: 'يخبز' },
    { id: '7', german: 'den leckeren süßen Kuchen backen', arabic: 'يخبز الكعكة اللذيذة الحلوة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['singen', 'malen', 'backen'],
    'same word dealt again Lied/Bild/Kuchen form');
});

check('grammar types: اختر الجواب الأنسب/Wähle die passendste Antwort', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأجمل'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die schönste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنسب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأنسب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنسب'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأنسب من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort aus'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die passendste Antwort aus den Optionen'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die passendste Antwort'), 'multiple_choice');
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
