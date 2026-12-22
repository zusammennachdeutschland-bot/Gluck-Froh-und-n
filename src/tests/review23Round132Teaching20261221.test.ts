// Review23 ROUND132 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R131 (dedup vs R130+R131): deadline adjective stack +
// المنضم/beitretende permutations (+Übung/Hausaufgaben, impossible NaN);
// results مائة وثلاثة وسبعين/مائة وأربعة وسبعين إجابة صحيحة (173-174) +
// German/durations 198-200/Beitretend gemacht du hast gewonnen
// (negations stay failed, victory >=60%); counters سبعة وسبعين
// مليارا ونصف 77.5B/تريليونا + German/Arabic-Indic decimal across
// every duplicated parser (caps kept); verbs two-adjective objects
// die neuen schwierigen Wörter erlernen/die alten schwierigen
// Wörter begreifen/die neuen schwierigen Fragen beherrschen
// verbEngine/worksheet/dictation twins (bare erlernen/begreifen/
// beherrschen already work; aneignen probed, no bare entry — swapped
// to begreifen), ß not folded; numerals الألف وواحدة وثلاثون (1031
// feminine)/الألف والاثنان والثلاثون (1032) definite-swap (1031
// masculine definite + 1032 indefinite/الثاني neighbours already
// work)/siebenundsiebzigtausendstes neighbour already works; copy
// نسخة خاصة/private copy bare+bracketed+definite new (نسخة شخصية/
// personal copy already work), leading untouched; grammar اختر
// الجواب الأبسط/الأعقد من بين الخيارات kin/Wähle die hellste Antwort
// aus den Wahlmöglichkeiten kin -> multiple_choice (الأسهل/الأصعب/
// feuchteste/kälteste neighbours already work; kälteste probed,
// already R126 — swapped to hellste), matching/true-false stay
// partials (null), ä/ö not folded.
// Max A2.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round132Teaching20261221.test.ts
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

const AR_STACK = 'الأوحد الوحيد الفريد المتفرد الاستثنائي المميز الرائع المدهش المذهل المبهر الساحر الجذاب الآسر الفاتن الباهر الأخاذ البديع الخلاب الفتان المغري المشوق المثير الممتع المسلي المبهج المفرح المسعد المطرب المنعش المنشط المحفز الملهم المشجع الداعم المساند المؤازر المعاون المساعد المساهم المشارك المنخرط';
const AR_BARE = 'أوحد وحيد فريد متفرد استثنائي مميز رائع مدهش مذهل مبهر ساحر جذاب آسر فاتن باهر أخاذ بديع خلاب فتان مغري مشوق مثير ممتع مسلي مبهج مفرح مسعد مطرب منعش منشط محفز ملهم مشجع داعم مساند مؤازر معاون مساعد مساهم مشارك منخرط';
const DE_STACK = 'Einzige allerletzte einzige einzigartige außergewöhnliche besondere wunderbare erstaunliche verblüffende faszinierende bezaubernde anziehende fesselnde betörende betäubende hinreißende entzückende berückende verführerische verlockende spannende aufregende unterhaltsame vergnügliche erheiternde erfreuliche beglückende beseligende erfrischende belebende motivierende inspirierende ermutigende unterstützende fördernde helfende beistehende assistierende mitwirkende teilnehmende beteiligte';

check('deadline: موعد التسليم النهائي adjective stack + المنضم/beitretende permutations', () => {
  const pm = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} للتمارين يوم 21.12.2026 23:59`), pm);
  assert.equal(parseHomeworkDateMs(`${DE_STACK} Abgabefrist für die Übungen: 21.12.2026 23:59`), pm);
  for (const s of [
    `موعد التسليم النهائي ${AR_STACK} المنضم للتمارين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنضم للتمرين يوم 21.12.2026 23:59`,
    `موعد التسليم النهائي ${AR_STACK} المنضم للتمارين 21.12.2026 23:59`,
    'موعد التسليم النهائي المنضم للتمارين يوم 21.12.2026 23:59',
    `آخر موعد نهائي ${AR_BARE} منضم لتسليم التمارين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منضم لتسليم التمرين يوم 21.12.2026 23:59`,
    `آخر موعد نهائي ${AR_BARE} منضم لتسليم التمارين 21.12.2026 23:59`,
    'آخر موعد نهائي منضم لتسليم التمارين يوم 21.12.2026 23:59',
    `${DE_STACK} beitretende Abgabefrist für die Übungen: 21.12.2026 23:59`,
    `${DE_STACK} beitretende Abgabefrist für die Übung: 21.12.2026 23:59`,
    `${DE_STACK} beitretende Abgabefrist für die Hausaufgaben: 21.12.2026 23:59`,
    'Beitretende allerletzte Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Allerletzte beitretende Abgabefrist für die Übungen: 21.12.2026 23:59',
    'Einzige beitretende Abgabefrist für die Übungen: 21.12.2026 23:59',
  ]) assert.equal(parseHomeworkDateMs(s), pm, `'${s}' never closed`);
  assert.equal(homeworkDeadlineToCairoDateInput(`${DE_STACK} beitretende Abgabefrist für die Übungen: 21.12.2026`), '2026-12-21',
    "'Einzige allerletzte … beitretende Abgabefrist …' prefilled blank — edit would clear the close");
  assert.equal(homeworkDeadlineToCairoDateInput(`موعد التسليم النهائي ${AR_STACK} المنضم للتمارين يوم 21.12.2026`), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`${DE_STACK} beitretende Abgabefrist für die Übungen: 31.02.2026 23:59`)),
    'impossible beitretende date rolled over');
  assert.ok(Number.isNaN(parseHomeworkDateMs(`موعد التسليم النهائي ${AR_STACK} المنضم للتمارين يوم 31.02.2026 23:59`)),
    'impossible المنضم stack date rolled over');
});

check('game: مائة وثلاثة وسبعين/مائة وأربعة وسبعين إجابة/Beitretend gemacht du hast gewonnen', () => {
  const base = { id: 'g', setId: 's', accuracy: 80, passed: true, playedAt: Date.now() };
  const score = (s: unknown) => sanitizeLernstudioGameResult({ ...base, score: s } as any);
  assert.equal(score('مائة وواحد وسبعين إجابة صحيحة')?.score, 171);
  assert.equal(score('مائة واثنين وسبعين إجابة صحيحة')?.score, 172);
  assert.equal(score('مائة وثلاثة وسبعين إجابة صحيحة')?.score, 173,
    "'مائة وثلاثة وسبعين إجابة صحيحة' score zeroed");
  assert.equal(score('مائة وثلاثة وسبعون إجابة صحيحة')?.score, 173);
  assert.equal(score('مائة وأربعة وسبعين إجابة صحيحة')?.score, 174);
  assert.equal(score('مائة وأربعة وسبعون إجابة صحيحة')?.score, 174);
  assert.equal(score('einhunderteinundsiebzig richtige Antworten')?.score, 171);
  assert.equal(score('einhundertdreiundsiebzig richtige Antworten')?.score, 173);
  assert.equal(score('einhundertvierundsiebzig richtige Antworten')?.score, 174);
  assert.equal(score('hundertunddreiundsiebzig richtige Antworten')?.score, 173);
  assert.equal(score('hundertundvierundsiebzig richtige Antworten')?.score, 174);
  const dur = (d: unknown) => sanitizeLernstudioGameResult(
    { ...base, score: 8, durationSeconds: d } as any)?.durationSeconds;
  assert.equal(dur('مائة وسبعة وتسعين دقيقة'), 11820);
  assert.equal(dur('مائة وثمانية وتسعين دقيقة'), 11880);
  assert.equal(dur('مائة وثمانية وتسعون دقيقة'), 11880);
  assert.equal(dur('مائة وتسعة وتسعين دقيقة'), 11940);
  assert.equal(dur('مائة وتسعة وتسعون دقيقة'), 11940);
  assert.equal(dur('مائتان دقيقة'), 12000);
  assert.equal(dur('مائتين دقيقة'), 12000);
  assert.equal(dur('einhundertsiebenundneunzig Minuten'), 11820);
  assert.equal(dur('einhundertachtundneunzig Minuten'), 11880);
  assert.equal(dur('einhundertneunundneunzig Minuten'), 11940);
  assert.equal(dur('zweihundert Minuten'), 12000);
  for (const p of ['Beitretend gemacht du hast gewonnen', 'Beitretend gemacht! Du hast gewonnen', 'Beitretend gemacht, du hast bestanden', 'Beitretend gemacht du hast bestanden']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, true, `'${p}' read as failed`);
  }
  for (const p of ['nicht bestanden', 'du hast noch nicht gewonnen', 'Beitretend gemacht, du hast noch nicht gewonnen', 'Beitretend gemacht, du hast nicht bestanden', 'you have not won yet', 'لم تفز بعد', 'لم تنجح بعد']) {
    assert.equal(sanitizeLernstudioGameResult(
      { ...base, score: 8, passed: p } as any)?.passed, false, `'${p}' read as passed`);
  }
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 50, passed: 'Beitretend gemacht du hast gewonnen' } as any)?.passed,
    false, 'passed phrase overrode <60% accuracy');
  assert.equal(sanitizeLernstudioGameResult(
    { ...base, score: 8, accuracy: 60, passed: 'Beitretend gemacht du hast gewonnen' } as any)?.passed,
    true, '60% boundary victory rejected');
});

check('counters: سبعة وسبعين/سبعة وسبعون مليارا ونصف/تريليونا/Arabic-Indic decimal survive every parser (caps kept)', () => {
  const forms: Array<[string, number]> = [
    ['ستة وسبعين مليارا ونصف', 76500000000],
    ['سبعة وسبعين مليارا ونصف', 77500000000],
    ['سبعة وسبعون مليارا ونصف', 77500000000],
    ['siebenundsiebzigeinhalb Milliarden', 77500000000],
    ['سبعة وسبعين تريليونا', 77000000000000],
    ['سبعة وسبعون تريليونا', 77000000000000],
    ['siebenundsiebzig Billionen', 77000000000000],
    ['٧٦٫٥ مليار', 76500000000],
    ['٧٧٫٥ مليار', 77500000000],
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

check('verbs: die neuen schwierigen Wörter erlernen/die alten schwierigen Wörter begreifen/die neuen schwierigen Fragen beherrschen (bare already work)', () => {
  assert.equal(getVerbByInfinitive('erlernen')?.infinitive, 'erlernen');
  assert.equal(getVerbByInfinitive('begreifen')?.infinitive, 'begreifen');
  assert.equal(getVerbByInfinitive('beherrschen')?.infinitive, 'beherrschen');
  for (const [v, want] of [
    ['die neuen schwierigen Wörter erlernen', 'erlernen'],
    ['eine neue schwierige Sprache erlernen', 'erlernen'],
    ['die alten schwierigen Wörter begreifen', 'begreifen'],
    ['die alte schwierige Frage begreifen', 'begreifen'],
    ['eine alte schwierige Frage begreifen', 'begreifen'],
    ['die neuen schwierigen Fragen beherrschen', 'beherrschen'],
    ['die neue schwierige Sprache beherrschen', 'beherrschen'],
    ['eine neue schwierige Sprache beherrschen', 'beherrschen'],
  ] as const) assert.equal(getVerbByInfinitive(v)?.infinitive, want,
    `'${v}' found nothing`);
  assert.equal(conjugateGermanVerb('die neuen schwierigen Wörter erlernen')?.ich, 'erlerne');
  assert.equal(conjugateGermanVerb('die alten schwierigen Wörter begreifen')?.ich, 'begreife');
  assert.equal(conjugateGermanVerb('die neuen schwierigen Fragen beherrschen')?.ich, 'beherrsche');
  assert.ok(searchVerbs('die neuen schwierigen Wörter erlernen').some((v) => v.infinitive === 'erlernen'),
    "search 'die neuen schwierigen Wörter erlernen' empty");
  assert.ok(searchVerbs('die neuen schwierigen Fragen beherrschen').some((v) => v.infinitive === 'beherrschen'),
    "search 'die neuen schwierigen Fragen beherrschen' empty");
  assert.notEqual(getVerbByInfinitive('schliessen')?.infinitive, 'schließen', 'ß folded to ss');
  assert.equal(getVerbByInfinitive('schließen')?.infinitive, 'schließen');
});

check('worksheet numeral: الألف وواحدة وثلاثون (1031 feminine)/الألف والاثنان والثلاثون (1032) definite-swap/siebenundsiebzigtausendstes neighbour', () => {
  const num = (german: string, arabic = '') =>
    extractNumeralForItem({ german, arabic } as any);
  assert.equal(num('الألف والتسعة والعشرون'), '1029');
  assert.equal(num('الألف وثلاثون'), '1030');
  assert.equal(num('الألف وواحد وثلاثون'), '1031');
  assert.equal(num('الألف والواحد والثلاثون'), '1031');
  assert.equal(num('الألف والحادي والثلاثون'), '1031');
  assert.equal(num('الألف واثنان وثلاثون'), '1032');
  assert.equal(num('الألف والثاني والثلاثون'), '1032');
  assert.equal(num('siebenundsiebzigtausendstes'), '77000.');
  assert.equal(num('الألف وواحدة وثلاثون'), '1031', "'الألف وواحدة وثلاثون' got no badge");
  assert.equal(num('الألف وواحدة وثلاثين'), '1031');
  assert.equal(num('الألف والواحدة والثلاثون'), '1031');
  assert.equal(num('الألف والواحدة والثلاثين'), '1031');
  assert.equal(num('الألف والاثنان والثلاثون'), '1032', "'الألف والاثنان والثلاثون' got no badge");
  assert.equal(num('الألف والاثنين والثلاثين'), '1032');
  assert.equal(num('الألف واثنتان وثلاثون'), '1032');
  assert.equal(num('الألف واثنتين وثلاثين'), '1032');
  assert.equal(num('الألف والاثنتان والثلاثون'), '1032');
  assert.equal(num('الألف والاثنتين والثلاثين'), '1032');
  assert.equal(num('siebenundsiebzigtausendster'), '77000.');
  assert.equal(num('siebenundsiebzigtausendsten'), '77000.');
  assert.equal(num('siebenundsiebzigtausendstem'), '77000.');
  assert.equal(num('siebenundsiebzigtausendstes'), '77000.');
  assert.equal(num('سبعة وسبعين مليارا ونصف'), '77500000000');
  assert.equal(num('سبعة وسبعون مليارا ونصف'), '77500000000');
  assert.equal(num('siebenundsiebzigeinhalb Milliarden'), '77500000000');
  assert.equal(num('سبعة وسبعين تريليونا'), '77000000000000');
  assert.equal(num('siebenundsiebzig Billionen'), '77000000000000');
  assert.equal(num('٧٧٫٥ مليار'), '77500000000');
  assert.equal(num('Hund', 'كلب'), undefined);
});

check('worksheet title: Set نسخة شخصية/personal copy neighbours, نسخة خاصة/private copy new', () => {
  assert.equal(stripCopySuffix('Set نسخة إدارية'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة شخصية'), 'Set');
  assert.equal(stripCopySuffix('Set administrative copy'), 'Set');
  assert.equal(stripCopySuffix('Set personal copy'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة خاصة'), 'Set');
  assert.equal(stripCopySuffix('Set private copy'), 'Set');
  assert.equal(stripCopySuffix('Set (نسخة خاصة)'), 'Set');
  assert.equal(stripCopySuffix('Set [خاصة]'), 'Set');
  assert.equal(stripCopySuffix('Set {خاصة}'), 'Set');
  assert.equal(stripCopySuffix('Set «خاصة»'), 'Set');
  assert.equal(stripCopySuffix('Set (private copy)'), 'Set');
  assert.equal(stripCopySuffix('Set نسخة الخاصة'), 'Set');
  assert.equal(stripCopySuffix('Set - نسخة خاصة'), 'Set');
  assert.equal(stripCopySuffix('Set - private copy'), 'Set');
  assert.equal(stripCopySuffix('Private Copy lernen'), 'Private Copy lernen');
  assert.equal(stripCopySuffix('نسخة خاصة Set'), 'نسخة خاصة Set');
});

check('dictation deck: erlernen/begreifen/beherrschen two-adjective phrase twins dealt once', () => {
  const deck = buildDictationDeck([
    { id: '1', german: 'erlernen', arabic: 'يتعلم' },
    { id: '2', german: 'die schwierigen Wörter erlernen', arabic: 'يتعلم الكلمات الصعبة' },
    { id: '3', german: 'die neuen schwierigen Wörter erlernen', arabic: 'يتعلم الكلمات الجديدة الصعبة' },
    { id: '4', german: 'begreifen', arabic: 'يفهم' },
    { id: '5', german: 'die alten schwierigen Wörter begreifen', arabic: 'يفهم الكلمات القديمة الصعبة' },
    { id: '6', german: 'beherrschen', arabic: 'يتقن' },
    { id: '7', german: 'die neuen schwierigen Fragen beherrschen', arabic: 'يتقن الأسئلة الجديدة الصعبة' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german),
    ['erlernen', 'begreifen', 'beherrschen'],
    'same word dealt again Wörter/Fragen form');
});

check('grammar types: اختر الجواب الأبسط/الأعقد من بين الخيارات/Wähle die hellste Antwort aus den Wahlmöglichkeiten (الأسهل/الأصعب/feuchteste/kälteste neighbours already work)', () => {
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأسهل من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأصعب من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الاختيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأبسط من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبسط من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأبسط من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الجواب الأعقد من بين الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('اختر الإجابة الأعقد من الخيارات'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die feuchteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die kälteste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Wähle die hellste Antwort aus den Wahlmöglichkeiten'), 'multiple_choice');
  assert.equal(canonicalGrammarExerciseType('Waehle die hellste Antwort aus den Wahlmoeglichkeiten'), 'multiple_choice',
    'ä/ö folded to ae/oe: superseded by R164 folded alias');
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
