// Review23 ROUND109 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R108: deadline adjective stack + الفتان/verführerische
// permutations (+Übung/Hausaufgaben, impossible NaN); results
// مائة وسبعة وعشرين/مائة وتمنية وعشرين إجابة صحيحة (127-128) +
// German/durations 129-131/Himmlisch gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters أربعة وخمسين
// مليارا ونصف 54.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die lange schwere Rechnung bezahlen/die schöne lange Geschichte
// erzählen/den neuen großen Computer benutzen
// verbEngine/worksheet/dictation, ß not folded; numerals
// التسعمائة والخامس والثمانون (+986)/zweiundfünfzigtausendsten
// neighbour; copy نسخة ممسوحة/scanned copy bare+bracketed stripped,
// leading untouched; dictation twins bezahlen/erzählen/benutzen
// once; grammar اختر الجواب الأخلص/الأبر من بين الخيارات kin/Wähle
// die ergebenste/frömmste Antwort aus den Wahlmöglichkeiten kin ->
// multiple_choice, matching/true-false stay partials (null).
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round109Teaching20261221.test.ts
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

check('deadline: موعد التسليم النهائي adjective stack + الفتان/verführerische permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب للتمارين يوم 21.12.2026 23:59'), pm);
  assert.equal(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende Abgabefrist für die Übungen: 21.12.2026 23:59'), pm);
  for (const s of [
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان للتمارين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان للتمرين يوم 21.12.2026 23:59',
    'موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان للتمارين 21.12.2026 23:59',
    'موعد التسليم النهائي الفتان للتمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان لتسليم التمارين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان لتسليم التمرين يوم 21.12.2026 23:59',
    'آخر موعد نهائي أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان لتسليم التمارين 21.12.2026 23:59',
    'آخر موعد نهائي فتان لتسليم التمارين يوم 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische Abgabefrist für die Übung: 21.12.2026 23:59',
    'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische Abgabefrist für die Hausaufgaben: 21.12.2026 23:59',
    'Verführerische allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte verführerische Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige verführerische Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische Abgabefrist für die Übungen: 21.12.2026'), '2026-12-21',
    "'Einzige allerletzte … verführerische Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان للتمارين يوم 21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische Abgabefrist für die Übungen: 31.02.2026 23:59')),
    'impossible verführerische date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs('موعد التسليم النهائي الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان للتمارين يوم 31.02.2026 23:59')),
    'impossible الفتان stack date rolled over');
});

check('game: مائة وسبعة وعشرين/مائة وتمنية وعشرين إجابة/Himmlisch gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وستة وعشرين إجابة صحيحة')?.score, 126);
  assert.equal(score('مائة وسبعة وعشرين إجابة صحيحة')?.score, 127,
    "'مائة وسبعة وعشرين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وسبعة وعشرون إجابة صحيحة')?.score, 127);
  assert.equal(score('مائة وتمنية وعشرين إجابة صحيحة')?.score, 128);
  assert.equal(score('مائة وثمانية وعشرين إجابة صحيحة')?.score, 128);
  assert.equal(score('مائة وثمانية وعشرون إجابة صحيحة')?.score, 128);
  assert.equal(score('einhundertsechsundzwanzig richtige Antworten')?.score, 126);
  assert.equal(score('einhundertsiebenundzwanzig richtige Antworten')?.score, 127);
  assert.equal(score('einhundertachtundzwanzig richtige Antworten')?.score, 128);
  assert.equal(score('hundertundsiebenundzwanzig richtige Antworten')?.score, 127);
  assert.equal(score('hundertundachtundzwanzig richtige Antworten')?.score, 128);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وتمنية وعشرين دقيقة'), 7680);
  assert.equal(dur('مائة وتسعة وعشرين دقيقة'), 7740);
  assert.equal(dur('مائة وتسعة وعشرون دقيقة'), 7740);
  assert.equal(dur('مائة وتلاتين دقيقة'), 7800);
  assert.equal(dur('مائة وثلاثين دقيقة'), 7800);
  assert.equal(dur('مائة وثلاثون دقيقة'), 7800);
  assert.equal(dur('مائة وواحد وتلاتين دقيقة'), 7860);
  assert.equal(dur('مائة وواحد وثلاثين دقيقة'), 7860);
  assert.equal(dur('مائة وواحد وثلاثون دقيقة'), 7860);
  assert.equal(dur('einhundertachtundzwanzig Minuten'), 7680);
  assert.equal(dur('einhundertneunundzwanzig Minuten'), 7740);
  assert.equal(dur('einhundertdreißig Minuten'), 7800);
  assert.equal(dur('einhunderteinunddreißig Minuten'), 7860);
  for (const p of ['Himmlisch gemacht du hast gewonnen', 'Himmlisch gemacht! Du hast gewonnen', 'Himmlisch gemacht, du hast bestanden', 'Himmlisch gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Himmlisch gemacht, du hast noch nicht gewonnen', 'Himmlisch gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Himmlisch gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Himmlisch gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: أربعة وخمسين/أربعة وخمسون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['تلاتة وخمسين مليارا ونصف', 53500000000],
    ['أربعة وخمسين مليارا ونصف', 54500000000],
    ['أربعة وخمسون مليارا ونصف', 54500000000],
    ['vierundfünfzigeinhalb Milliarden', 54500000000],
    ['أربعة وخمسين تريليونا', 54000000000000],
    ['أربعة وخمسون تريليونا', 54000000000000],
    ['vierundfünfzig Billionen', 54000000000000],
    ['٥٣٫٥ مليار', 53500000000],
    ['٥٤٫٥ مليار', 54500000000],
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

check('verbs: die lange schwere Rechnung bezahlen/die schöne lange Geschichte erzählen/den neuen großen Computer benutzen', () => {
  assert.equal(getVerbByInfinitive('die lange spannende Reise buchen')?.infinitive, 'buchen');
  for (const [v, want] of [
    ['die lange schwere Rechnung bezahlen', 'bezahlen'],
    ['eine lange schwere Rechnung bezahlen', 'bezahlen'],
    ['die schöne lange Geschichte erzählen', 'erzählen'],
    ['eine schöne lange Geschichte erzählen', 'erzählen'],
    ['den neuen großen Computer benutzen', 'benutzen'],
    ['einen neuen großen Computer benutzen', 'benutzen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die lange schwere Rechnung bezahlen')?.ich, 'bezahle');
  assert.equal(conjugateGermanVerb('die schöne lange Geschichte erzählen')?.ich, 'erzähle');
  assert.equal(conjugateGermanVerb('den neuen großen Computer benutzen')?.ich, 'benutze');
  assert.ok(searchVerbs('die lange schwere Rechnung bezahlen').some((v) => v.infinitive === 'bezahlen'),
    "search 'die lange schwere Rechnung bezahlen' empty");
  assert.ok(searchVerbs('den neuen großen Computer benutzen').some((v) => v.infinitive === 'benutzen'),
    "search 'den neuen großen Computer benutzen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: التسعمائة والخامس والثمانون (+986)/zweiundfünfzigtausendsten neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('التسعمائة والثالث والثمانون'), '983');
  assert.equal(num('einundfünfzigtausendsten'), '51000.');
  assert.equal(num('التسعمائة والخامس والثمانون'), '985', "'التسعمائة والخامس والثمانون' got no badge");
  assert.equal(num('التسعمائة والسادس والثمانون'), '986');
  assert.equal(num('zweiundfünfzigtausendster'), '52000.');
  assert.equal(num('zweiundfünfzigtausendsten'), '52000.');
  assert.equal(num('zweiundfünfzigtausendstem'), '52000.');
  assert.equal(num('أربعة وخمسين مليارا ونصف'), '54500000000');
  assert.equal(num('أربعة وخمسون مليارا ونصف'), '54500000000');
  assert.equal(num('vierundfünfzigeinhalb Milliarden'), '54500000000');
  assert.equal(num('أربعة وخمسين تريليونا'), '54000000000000');
  assert.equal(num('vierundfünfzig Billionen'), '54000000000000');
  assert.equal(num('٥٣٫٥ مليار'), '53500000000');
  assert.equal(num('٥٤٫٥ مليار'), '54500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة مصورة neighbor, نسخة ممسوحة/scanned copy bare+bracketed new', () => {
  assert.equal(stripCopySuffix('Set نسخة مصورة'), 'Set');
  assert.equal(stripCopySuffix('Set photocopied copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة ممسوحة'), 'Set');
  assert.equal(stripCopySuffix('Set scanned copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة ممسوحة)'), 'Set');
  assert.equal(stripCopySuffix('Set [ممسوحة]'), 'Set');
  assert.equal(stripCopySuffix('Set {ممسوحة}'), 'Set');
  assert.equal(stripCopySuffix('Set «ممسوحة»'), 'Set');
  assert.equal(stripCopySuffix('Set (scanned copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الممسوحة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة ممسوحة'), 'Set');
  assert.equal(stripCopySuffix('Scanned Copy lernen'), 'Scanned Copy lernen');
  assert.equal(stripCopySuffix('نسخة ممسوحة Set'), 'نسخة ممسوحة Set');
});

check('dictation deck: bezahlen/erzählen/benutzen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'bezahlen', arabic: 'يدفع' },
    { id: '2', german: 'die schwere Rechnung bezahlen', arabic: 'يدفع الفاتورة الثقيلة' },
    { id: '3', german: 'die lange schwere Rechnung bezahlen', arabic: 'يدفع الفاتورة الطويلة الثقيلة' },
    { id: '4', german: 'erzählen', arabic: 'يحكي' },
    { id: '5', german: 'die schöne lange Geschichte erzählen', arabic: 'يحكي القصة الجميلة الطويلة' },
    { id: '6', german: 'benutzen', arabic: 'يستخدم' },
    { id: '7', german: 'den neuen großen Computer benutzen', arabic: 'يستخدم الكمبيوتر الجديد الكبير' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['bezahlen', 'erzählen', 'benutzen'],
    'same word dealt again Rechnung/Geschichte/Computer form');
});

check('grammar types: اختر الجواب الأخلص/الأبر من بين الخيارات/Wähle die ergebenste Antwort aus den Wahlmöglichkeiten', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصدق من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخلص من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخلص من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأخلص من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأخلص من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأخلص من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبر من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبر من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die ergebenste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die ergebenste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die frömmste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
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
