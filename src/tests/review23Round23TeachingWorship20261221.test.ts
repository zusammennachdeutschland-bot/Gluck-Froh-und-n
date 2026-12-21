// Review23 ROUND23 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-22 deduped): wrong-article/wrong-case missing-
// letter masks in the GAME adapter (R22 fixed import+worksheet),
// dictation digit folding past 20, KG1/KG2 + '5. Klasse' import
// grades, grammar-normalize duplicate options (editor text was R15),
// capitalized country nouns conjugated as verbs on worksheets,
// weather parse/fetch canonicalisation, editor-save duplicate ids
// (import remints, editor did not), certificate attendance string
// archived/deleted flags.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round23TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { isValidMissingLetterMask, buildDynamicQuestionPool } from '../shared/lernstudioQuestionAdapter';
import { judgeDictationAttempt } from '../shared/germanDictation';
import { sanitizeImportedSetGrade } from '../shared/lernstudioAiUtils';
import { normalizeGrammarExercise } from '../shared/grammarEngine';
import {
  buildWorksheetData,
  conjugateGermanVerb,
  detectWordType
} from '../shared/lernstudioWorksheetBuilder';
import { parseWeather, fetchWeather } from '../services/worship/weather';
import {
  partitionSaveableGrammarExercises,
  partitionSaveableSetItems
} from '../shared/lernstudioVocabularyAdapter';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';

let passed = 0;
const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => {
  checks.push([name, fn]);
};

check('missing letter: game adapter never prints wrong-article or wrong-case mask', () => {
  // R22 closed import + worksheet; the game pool / GameRunner path
  // still validated 'der Ka_ze' for 'die Katze' and printed it.
  assert.equal(isValidMissingLetterMask('die Katze', 'der Ka_ze'), false);
  assert.equal(isValidMissingLetterMask('die Katze', 'die Ka_ze'), true);
  assert.equal(isValidMissingLetterMask('Katze', 'Ka_ze'), true);
  // A mask that lowercases the noun teaches wrong capitalization.
  assert.equal(isValidMissingLetterMask('die Katze', 'die ka_ze'), false);
  assert.equal(isValidMissingLetterMask('spielen', 'spie_en'), true);
  const pool = buildDynamicQuestionPool(
    {
      id: 's', title: 'T', level: 'A1',
      items: [
        { id: '1', german: 'die Katze', arabic: 'قطة', article: 'die', missingLetterWord: 'der Ka_ze' },
        { id: '2', german: 'der Hund', arabic: 'كلب', article: 'der', missingLetterWord: 'der Hu_d' },
        { id: '3', german: 'das Buch', arabic: 'كتاب', article: 'das' },
        { id: '4', german: 'die Schule', arabic: 'مدرسة', article: 'die' }
      ]
    } as any,
    'ar',
    { seed: 'r23' }
  );
  const masks = pool.filter((q) => q.type === 'missing_letter').map((q) => q.missingLetterWord);
  assert.ok(!masks.includes('der Ka_ze'), `wrong-article mask dealt: ${masks}`);
  assert.ok(masks.includes('der Hu_d'));
});

check('dictation: recognizer digits past 20 match German number words', () => {
  // R22 folded 0-20; A2 numbers run to 1000+ and de-DE recognizers
  // return digits for all of them.
  for (const [word, digits] of [
    ['einundzwanzig', '21'],
    ['dreißig', '30'],
    ['zweiunddreißig', '32'],
    ['neunundneunzig', '99'],
    ['hundert', '100'],
    ['einhundert', '100'],
    ['einhunderteins', '101'],
    ['hunderteinundzwanzig', '121'],
    ['zweihundert', '200'],
    ['tausend', '1000'],
    ['eintausend', '1000'],
    ['zweitausendsechsundzwanzig', '2026']
  ] as const) {
    assert.equal(judgeDictationAttempt(word, digits).verdict, 'exact', `${word} vs ${digits}`);
    assert.equal(judgeDictationAttempt(digits, word).verdict, 'exact', `${digits} vs ${word}`);
  }
  // A different number is still a miss, not a free exact.
  assert.notEqual(judgeDictationAttempt('einundzwanzig', '22').verdict, 'exact');
  assert.notEqual(judgeDictationAttempt('hundert', '1000').verdict, 'exact');
});

check('import grade: KG1/KG2 and German Klasse format are real grades', () => {
  // KG1/KG2 are recognised everywhere else (classNormalizer sorts
  // them before grade 1); import dropped them and the set lost its
  // preschool folder.
  assert.equal(sanitizeImportedSetGrade('KG1'), 'KG1');
  assert.equal(sanitizeImportedSetGrade('KG2'), 'KG2');
  assert.equal(sanitizeImportedSetGrade('Grade KG2'), 'Grade KG2');
  assert.equal(sanitizeImportedSetGrade('5. Klasse'), '5. Klasse');
  assert.equal(sanitizeImportedSetGrade('KG9'), undefined);
  assert.equal(sanitizeImportedSetGrade('13. Klasse'), undefined);
});

check('grammar normalize: NFD/spacing/punctuation duplicate options collapse', () => {
  // R15 fixed the editor text parser; the import/sync normalize path
  // still dealt 'schön' + NFD 'schön' as two options (both grade
  // correct) and kept an NFD accepted variant as a distractor.
  const ex = normalizeGrammarExercise({
    question: 'Q',
    correctAnswer: 'schön',
    options: ['schön', 'scho\u0308n', 'schon', ' schön. ']
  });
  assert.deepEqual(ex?.options, ['schön', 'schon']);
  const ex2 = normalizeGrammarExercise({
    question: 'Q',
    correctAnswer: 'im Park',
    options: ['im Park', 'im  Park', 'am Park'],
    acceptedAnswers: ['am  Park']
  });
  assert.deepEqual(ex2?.options, ['im Park']);
});

check('worksheet: capitalized country nouns are not conjugated as verbs', () => {
  // Builtin Europe set printed 'Konjugiere das Verb: (Spanien) —
  // ich spanie, du spanist'. German nouns are capitalized; a
  // capitalized -en word that is not a known verb is a noun.
  for (const country of ['Spanien', 'Italien', 'Polen', 'Ägypten', 'Garten', 'Mädchen']) {
    assert.equal(detectWordType({ german: country } as any), 'noun', country);
    assert.equal(conjugateGermanVerb(country), null, country);
  }
  // Title-case known verbs still conjugate (imported verb sets).
  assert.equal(detectWordType({ german: 'Spielen' } as any), 'verb');
  assert.equal(conjugateGermanVerb('Spielen')?.ich, 'spiele');
  assert.equal(conjugateGermanVerb('spielen')?.ich, 'spiele');
  const ws: any = buildWorksheetData({
    id: 's', title: 'Länder', level: 'A1',
    items: [
      { id: '1', german: 'Spanien', arabic: 'إسبانيا' },
      { id: '2', german: 'Italien', arabic: 'إيطاليا' },
      { id: '3', german: 'Polen', arabic: 'بولندا' },
      { id: '4', german: 'Frankreich', arabic: 'فرنسا' }
    ]
  } as any);
  const grammarText = JSON.stringify(ws.grammar || []);
  assert.ok(!/spanie|italie|Konjugiere/.test(grammarText), grammarText);
});

check('weather: parse/fetch canonicalise is_day, code and junk city', async () => {
  const payload = (code: unknown, isDay: unknown) => ({
    current: {
      temperature_2m: 20, apparent_temperature: 20,
      relative_humidity_2m: 50, wind_speed_10m: 10,
      weather_code: code, is_day: isDay
    },
    daily: { temperature_2m_max: [25], temperature_2m_min: [15] }
  });
  // String is_day read as night at noon; a fractional WMO code
  // rounded into a different condition instead of being rejected.
  assert.equal(parseWeather(payload(0, '1'), 'cairo')?.isDay, true);
  assert.equal(parseWeather(payload(0, '1'), 'cairo')?.kind, 'clear-day');
  assert.equal(parseWeather(payload(0, '0'), 'cairo')?.isDay, false);
  assert.equal(parseWeather(payload(0.6, 1), 'cairo'), null);
  // buildWeatherUrl already falls back to Cairo for a junk city;
  // fetchWeather then threw reading city.id.
  let seenUrl = '';
  const fakeFetch = async (url: string) => {
    seenUrl = url;
    return { ok: true, json: async () => payload(0, 1) };
  };
  const got = await fetchWeather(null as any, fakeFetch as any);
  assert.equal(got.cityId, 'cairo');
  assert.ok(seenUrl.includes('latitude=30.0444'), seenUrl);
});

check('editor save: duplicate item/exercise ids are reminted, content kept', () => {
  // Import remints duplicate ids (S7-57); a synced set edited and
  // saved in the editor kept them, so homework/gamification judged
  // two different questions as one processed id.
  const { validItems, droppedCount } = partitionSaveableSetItems([
    { id: 'x', german: 'die Katze', arabic: 'قطة' },
    { id: 'x', german: 'der Hund', arabic: 'كلب' },
    { id: 'x-2', german: 'das Buch', arabic: 'كتاب' }
  ] as any);
  assert.equal(droppedCount, 0);
  assert.equal(validItems.length, 3);
  assert.equal(new Set(validItems.map((i) => i.id)).size, 3);
  assert.equal(validItems[0].id, 'x');
  const { validExercises } = partitionSaveableGrammarExercises([
    { id: 'g', type: 'multiple_choice', question: 'Q1', correctAnswer: 'der', options: ['der', 'die'] },
    { id: 'g', type: 'multiple_choice', question: 'Q2', correctAnswer: 'die', options: ['der', 'die'] }
  ] as any);
  assert.equal(validExercises.length, 2);
  assert.equal(new Set(validExercises.map((e) => e.id)).size, 2);
});

check('certificate attendance: string archived/deleted lesson flags excluded', () => {
  const lesson = (id: string, status: string, extra: Record<string, unknown>) => ({
    id, status: 'completed', studentId: 'st1',
    report: { attendanceStatus: status, studentAttendance: { st1: status } },
    ...extra
  });
  const counts = countStudentAttendanceForCertificate(
    [
      lesson('a', 'present', {}),
      // Archived (string flag) absent lesson must not count…
      lesson('b', 'absent', { archived: 'true' }),
      lesson('c', 'absent', { deleted: 'true' }),
      // …and a 'false' string flag must not erase a real lesson.
      lesson('d', 'present', { archived: 'false', deleted: 'false' })
    ] as any,
    'st1', undefined, undefined, undefined
  );
  assert.deepEqual(counts, { presentCount: 2, lateCount: 0, absentCount: 0 });
});

for (const [name, fn] of checks) {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}
console.log(`\n${passed} checks passed`);
