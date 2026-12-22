// Review23 ROUND37 teaching/games/homework/sets/worship — 2026-12-21.
// Fresh variants: homework writers deleted:'false' deleted live work,
// prayer includeSunrise لا/off/fullwidth, game pool verb-exercise flag /
// setKind / mode / lang / playable-type spellings, AI import hasArticles
// 'false' + setKind/difficulty spellings, weather parse is_day + string
// numerics + fullwidth coords, grammar source/origin/difficulty/lang,
// certificate lang ger/fullwidth + numeric studentId + ZW name, firebase
// quota/sanitizeDocId spellings, race board show/isOwner, PDF answer-key
// label. ß never folded. Archived not assignable (unchanged guards).
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round37TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computePrayerTimes, getCurrentPrayer, getNextPrayer } from '../services/worship/prayerTimes';
import { parseWeather, buildWeatherUrl } from '../services/worship/weather';
import { validateBoardResponse } from '../services/worship/raceTracker';
import { buildDynamicQuestionPool, isPlayableDynamicQuestion } from '../shared/lernstudioQuestionAdapter';
import { validateAndParseLernstudioJson, generateLernstudioPrompt } from '../shared/lernstudioAiUtils';
import { normalizeLernstudioSet, getLocalizedGrammarField } from '../shared/grammarEngine';
import { resolveCertificateRecipientName, pickLatestStudentCertificate } from '../utils/certificateUtils';
import { isQuotaErrorLike, sanitizeDocId } from '../shared/firebaseCloudSync';
import { saveLocalAssignment, applyCloudAssignmentsSnapshot, getLocalAssignments } from '../shared/homeworkStorageSync';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('homework writers: deleted false-string never deletes live homework', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = { addEventListener: () => {}, dispatchEvent: () => true };
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    key: (i: number) => [...store.keys()][i] ?? null,
    get length() { return store.size; },
  };
  (globalThis as any).window.localStorage = (globalThis as any).localStorage;
  try {
    const base: any = {
      id: 'hw37', title: 'T', setId: 's1', studentIds: ['st1'], groupId: 'g1',
      isActive: true, status: 'active', createdAt: Date.now(), updatedAt: Date.now(),
    };
    for (const deleted of ['false', 'لا', 'off', 0]) {
      store.clear();
      assert.equal(saveLocalAssignment({ ...base, deleted }, false), true);
      assert.deepEqual(getLocalAssignments().map((a: any) => a.id), ['hw37'],
        `save deleted:${String(deleted)} deleted live homework`);
      applyCloudAssignmentsSnapshot([{ ...base, deleted }]);
      assert.deepEqual(getLocalAssignments().map((a: any) => a.id), ['hw37'],
        `cloud deleted:${String(deleted)} deleted live homework`);
    }
    // A real tombstone spelling still deletes.
    applyCloudAssignmentsSnapshot([{ ...base, deleted: 'نعم' }]);
    assert.deepEqual(getLocalAssignments().map((a: any) => a.id), [],
      "cloud deleted:'نعم' kept deleted homework");
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

check('prayer: includeSunrise لا/off/0/fullwidth/nein excludes sunrise', () => {
  const day = computePrayerTimes('2026-12-21', {});
  const before = new Date(day.times.fajr.getTime() + 60000);
  const afterSunrise = new Date(day.times.sunrise.getTime() + 60000);
  for (const v of ['لا', 'off', '0', 'no', 'ｆａｌｓｅ', 'nein', 0]) {
    assert.notEqual(getNextPrayer(before, { includeSunrise: v } as any).name, 'sunrise',
      `includeSunrise:${String(v)} counted down to sunrise`);
    assert.notEqual(getCurrentPrayer(afterSunrise, { includeSunrise: v } as any).name, 'sunrise',
      `includeSunrise:${String(v)} current=sunrise`);
  }
  assert.equal(getNextPrayer(before, { includeSunrise: 'نعم' } as any).name, 'sunrise');
});

check('game pool: verb flag/setKind/mode/lang/playable spellings', () => {
  const verbSet: any = {
    id: 's1', title: 'Verben', setKind: 'verb_group',
    items: [{ id: 'i1', german: 'gehen', arabic: 'يذهب', wordType: 'verb', verbId: 'gehen' }],
  };
  for (const v of ['false', 'لا', 'off', 0]) {
    const types = buildDynamicQuestionPool(verbSet, 'ar', { includeVerbExercises: v } as any)
      .map((q: any) => q.type);
    assert.ok(!types.includes('verb_conjugation') && !types.includes('verb_sentence'),
      `includeVerbExercises:${String(v)} still dealt verb exercises`);
  }
  for (const kind of ['Verb_Group', 'verb-group', 'verb group']) {
    const pool = buildDynamicQuestionPool(
      { ...verbSet, setKind: kind, items: [{ id: 'i1', german: 'gehen', arabic: 'يذهب' }] },
      'ar', { questionModeFilter: 'verb_conjugation' });
    assert.ok(pool.length > 0, `setKind:${kind} dealt no verb questions`);
  }
  for (const mode of ['Verb_Conjugation', 'verb-conjugation']) {
    const pool = buildDynamicQuestionPool(verbSet, 'ar', { questionModeFilter: mode } as any);
    assert.ok(pool.length > 0 && pool.every((q: any) => q.type === 'verb_conjugation'),
      `mode:${mode} dealt ${pool.map((q: any) => q.type)}`);
  }
  for (const lang of ['ｄｅ', 'ger', 'deutsch']) {
    const prompt = buildDynamicQuestionPool(verbSet, lang, { questionModeFilter: 'verb_conjugation' })[0]?.prompt || '';
    assert.ok(prompt.startsWith('Konjugiere'), `lang:${lang} prompt=${prompt}`);
  }
  assert.equal(isPlayableDynamicQuestion({
    type: 'Sentence-Builder', correctAnswer: 'Ich gehe',
    sentencePieces: ['Ich', 'gehe'], options: ['x', 'x'],
  } as any), true, 'sentence-builder variant unplayable');
  assert.equal(isPlayableDynamicQuestion({
    type: 'grammar_exercise', grammarType: 'Sentence Ordering', correctAnswer: 'Ich gehe',
    sentencePieces: ['Ich', 'gehe'], options: ['x', 'x'],
  } as any), true, 'sentence ordering variant unplayable');
});

check('ai import: hasArticles false-string, setKind/difficulty spellings', () => {
  const mk = (extra: any) => JSON.stringify({
    title: 'T', setKind: 'Verb-Group', difficulty: 'Hard', hasArticles: 'false',
    items: [
      { german: 'der Hund', arabic: 'كلب', article: 'der', wordType: 'noun' },
      { german: 'die Katze', arabic: 'قطة', article: 'die', wordType: 'noun' },
    ], ...extra,
  });
  const r = validateAndParseLernstudioJson(mk({}));
  assert.equal(r.success, true);
  assert.equal((r.data as any)?.hasArticles, false, "hasArticles:'false' enabled article game");
  assert.equal((r.data as any)?.difficulty, 'hard', "difficulty:'Hard' demoted");
  const ar = validateAndParseLernstudioJson(mk({ difficulty: 'صعب', setKind: 'grammar' }));
  assert.equal((ar.data as any)?.difficulty, 'hard', "difficulty:'صعب' demoted");
  const hard = generateLernstudioPrompt({ topic: 'Tiere', difficulty: 'hard' } as any);
  assert.equal(generateLernstudioPrompt({ topic: 'Tiere', difficulty: 'ｈａｒｄ' } as any), hard,
    'fullwidth difficulty prompt differed');
});

check('weather: parse is_day variants, string numerics, fullwidth coords', () => {
  const payload = (is_day: any, temp: any = 25) => ({
    current: {
      temperature_2m: temp, apparent_temperature: '٢٤', relative_humidity_2m: 40,
      wind_speed_10m: 10, weather_code: '0', is_day,
    },
    daily: { temperature_2m_max: ['28'], temperature_2m_min: [15] },
  });
  for (const v of ['نعم', '١', 'ｔｒｕｅ', 'yes']) {
    assert.equal(parseWeather(payload(v), 'cairo')?.isDay, true, `is_day:${v} read as night`);
  }
  const parsed = parseWeather(payload(1, '25'), 'cairo');
  assert.equal(parsed?.temperature, 25, 'string temperature rejected whole payload');
  assert.equal(parsed?.apparentTemperature, 24, 'Arabic-digit apparent rejected');
  assert.equal(parsed?.todayMax, 28, 'string daily max dropped');
  const url = buildWeatherUrl({ id: 'x', nameAr: 'x', latitude: '３０.０４', longitude: '３１.２４' } as any);
  assert.ok(url.includes('latitude=30.04'), `fullwidth coords fell back to Cairo: ${url}`);
});

check('grammar: source/origin/difficulty/lang spellings canonicalise', () => {
  const s: any = normalizeLernstudioSet({
    id: ' curric_x ', title: 'T', difficulty: 'صعب', contentOrigin: ' Builtin ',
    grammarContent: {
      lessonTitle: 'L', grammarTopic: 'G',
      exercises: [{
        id: 'e1', type: 'multiple_choice', question: 'Q?',
        options: ['a', 'b'], correctAnswer: 'a', source: ' Generated ',
      }],
    },
  });
  assert.equal(s.difficulty, 'hard', "difficulty:'صعب' demoted to medium");
  assert.equal(s.contentOrigin, 'builtin', "contentOrigin:' Builtin ' kept raw");
  assert.equal(s.grammarContent?.origin, 'builtin', 'padded curric id not builtin');
  assert.equal(s.grammarContent?.exercises?.[0]?.source, 'generated',
    "source:' Generated ' relabelled original");
  assert.equal(getLocalizedGrammarField({ xDe: 'DE', xAr: 'AR' }, 'x', 'ger'), 'DE');
  assert.equal(getLocalizedGrammarField({ xDe: 'DE', xAr: 'AR' }, 'x', 'ｄｅ'), 'DE');
  assert.equal(getLocalizedGrammarField({ xEn: 'EN', xAr: 'AR' }, 'x', 'eng'), 'EN');
});

check('certificates: lang ger/fullwidth/ZW, numeric id, ZW-only name', () => {
  for (const lang of ['ｄｅ', 'ger', 'd\u200be']) {
    const r = resolveCertificateRecipientName(lang as any, { name: 'عمر', certificateName: '' } as any);
    assert.equal(r.isLatinRequired, true, `lang:${lang} printed Arabic name on German cert`);
    assert.equal(r.isMissing, true);
  }
  const latest = pickLatestStudentCertificate([
    { id: 'a', studentId: 42, createdAt: Date.now() - 1000 },
    { id: 'b', studentId: '42', createdAt: Date.now() - 5000 },
  ] as any, '42' as any);
  assert.equal((latest as any)?.id, 'a', 'numeric studentId certificate skipped as not latest');
  const zw = resolveCertificateRecipientName('ar' as any, { name: '\u200b\u200c' } as any);
  assert.equal(zw.isMissing, true, 'ZW-only name printed as recipient');
});

check('firebase: quota spellings + sanitizeDocId padded/fullwidth/ZW', () => {
  assert.equal(isQuotaErrorLike({ status: '429' }), true, "status:'429' missed");
  assert.equal(isQuotaErrorLike({ code: ' firestore/resource-exhausted ' }), true, 'padded code missed');
  assert.equal(isQuotaErrorLike({ code: 'RESOURCE_EXHAUSTED' }), true, 'underscore code missed');
  assert.equal(isQuotaErrorLike(new Error('quota ٤٢٩')), true, 'Arabic-digit 429 missed');
  assert.equal(isQuotaErrorLike({ status: '4290' }), false, '4290 armed cooldown');
  assert.equal(sanitizeDocId(' hw_1 '), 'hw_1', 'padded id became a different doc');
  assert.equal(sanitizeDocId('ｈｗ_１'), 'hw_1', 'fullwidth id became ____');
  assert.equal(sanitizeDocId('hw\u200b_1'), 'hw_1', 'ZW id split doc identity');
});

check('race board: show/isOwner variant flags honoured, بودا intact', () => {
  const b = validateBoardResponse({
    show: 'نعم', isOwner: 'true', me: 'بودا',
    players: [{ pid: 'p1', name: 'بودا', total: 5 }],
  } as any);
  assert.equal(b.show, true, "show:'نعم' hid the race board");
  assert.equal(b.isOwner, true, "isOwner:'true' lost owner controls");
  assert.equal(b.players[0]?.name, 'بودا');
});

check('pdf: answer-key label never Boolean(false-string)', () => {
  const src = readFileSync('src/shared/lernstudioPdfUtils.ts', 'utf8');
  assert.ok(!src.includes('Boolean(options.includeAnswerKey)'),
    "includeAnswerKey:'false' labelled the student PDF TeacherKey");
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
