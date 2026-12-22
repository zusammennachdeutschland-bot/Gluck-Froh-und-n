// Review23 ROUND40 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R39 (+ its weather-cache Arabic-digit partial):
// weather cache Arabic/fullwidth fetchedAt + numeric fields, azkar
// tatweel/diacritic/صباحاً periods, verb fullwidth infinitive/search/
// group id + tatweel Arabic search, DMY deadline WITH time, worksheet
// Arabic/German/fullwidth wordType + digit numeral badge + fullwidth
// copy suffix, certificate Arabic/fullwidth createdAt latest-pick,
// prayer countdown fullwidth ms, grammar ignoreTrailingPunctuation
// لا/off/fullwidth + allowAnswerless نعم. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round40Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { readCachedWeather } from '../services/worship/weather';
import { getAzkar } from '../services/worship/azkarData';
import { azkarCount, emptyAzkarProgress, setAzkarCount } from '../services/worship/azkarProgress';
import { getVerbByInfinitive, searchVerbs, resolveVerbsFromSelection, getBuiltinVerbGroups } from '../shared/verbEngine';
import { parseHomeworkDateMs } from '../shared/homeworkDeadline';
import { detectWordType, extractNumeralForItem, normalizeDisplayEmoji, stripCopySuffix } from '../shared/lernstudioWorksheetBuilder';
import { pickLatestStudentCertificate } from '../utils/certificateUtils';
import { formatCountdown, formatCountdownMinutes } from '../services/worship/prayerTimes';
import { evaluateNormalizedGrammarAnswer, normalizeGrammarExercise, isPureGrammarSet } from '../shared/grammarEngine';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };
const arabicDigits = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const fullwidth = (s: string) => s.replace(/[a-z0-9]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0));

check('weather cache: Arabic/fullwidth fetchedAt + fields read back (R39 partial)', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  try {
    const now = Date.now();
    store.set('dl_worship_weather_v1_giza', JSON.stringify({
      cityId: 'giza', temperature: '٢٥', apparentTemperature: '２４',
      humidity: '٤٠', windKmh: '١٠', weatherCode: '٠', isDay: 'نعم',
      kind: 'cloudy', todayMax: '٢٨', todayMin: '١٨',
      fetchedAt: arabicDigits(now),
    }));
    const got = readCachedWeather('giza');
    assert.ok(got, 'Arabic-digit cached weather rejected outright');
    assert.equal(got?.temperature, 25);
    assert.equal(got?.apparentTemperature, 24);
    assert.equal(got?.fetchedAt, now);
    assert.equal(got?.kind, 'clear-day');
    store.set('dl_worship_weather_v1_mansoura', JSON.stringify({
      cityId: 'mansoura', temperature: 20, apparentTemperature: 19,
      humidity: 50, windKmh: 5, weatherCode: 2, isDay: true,
      kind: 'partly-cloudy', todayMax: 25, todayMin: 15,
      fetchedAt: fullwidth(String(now)),
    }));
    assert.ok(readCachedWeather('mansoura'), 'fullwidth fetchedAt cache rejected');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

check('azkar: tatweel/diacritic/صباحاً periods resolve + count', () => {
  for (const p of ['أذكار الصبـاح', 'أَذْكَار الصَّبَاح', 'صباحاً', 'صبـاح']) {
    assert.ok(getAzkar(p as any).length > 0, `period ${p} found no azkar`);
  }
  for (const p of ['أذكار المسـاء', 'مساءً', 'مسـاء']) {
    assert.ok(getAzkar(p as any).length > 0, `period ${p} found no azkar`);
  }
  const prog = { ...emptyAzkarProgress('2026-12-21'), morning: { 'm-al-ikhlas': 2 } };
  assert.equal(azkarCount(prog as any, 'صبـاح' as any, 'm-al-ikhlas'), 2,
    'tatweel period count read 0');
  const next = setAzkarCount(prog as any, 'صباحاً' as any, 'm-al-ikhlas', 3);
  assert.equal(next.morning['m-al-ikhlas'], 3, 'صباحاً tap was a no-op');
});

check('verbs: fullwidth infinitive/search/group, tatweel Arabic search', () => {
  assert.equal(getVerbByInfinitive('ｇｅｈｅｎ')?.infinitive, 'gehen',
    'fullwidth infinitive found nothing');
  assert.ok(searchVerbs('ｇｅｈ').some((v) => v.infinitive === 'gehen'),
    'fullwidth verb search empty');
  assert.ok(searchVerbs('يذهـب').some((v) => v.infinitive === 'gehen'),
    'tatweel Arabic verb search empty');
  const gid = String(getBuiltinVerbGroups()[0].id);
  assert.ok(resolveVerbsFromSelection({ groupIds: [fullwidth(gid)] } as any).length > 0,
    'fullwidth verb-group id selected nothing');
});

check('homework deadline: DMY date WITH time closes', () => {
  const iso = parseHomeworkDateMs('2026-12-21T23:59');
  assert.equal(parseHomeworkDateMs('21.12.2026 23:59'), iso, 'DMY datetime never closed');
  assert.equal(parseHomeworkDateMs('٢١.١٢.٢٠٢٦ ٢٣:٥٩'), iso, 'Arabic DMY datetime never closed');
  assert.equal(parseHomeworkDateMs('21/12/2026 23:59'), iso);
  assert.ok(Number.isNaN(parseHomeworkDateMs('31.02.2026 23:59')), 'impossible DMY datetime rolled over');
});

check('worksheet: Arabic/German/fullwidth wordType, digit numeral, copy suffix', () => {
  const wt = (wordType: string) => detectWordType({ german: 'Hund', wordType } as any);
  assert.equal(wt('اسم'), 'noun'); assert.equal(wt('اسـم'), 'noun');
  assert.equal(wt('فعل'), 'verb'); assert.equal(wt('صفة'), 'adjective');
  assert.equal(wt('عبارة'), 'phrase'); assert.equal(wt('ｎｏｕｎ'), 'noun');
  assert.equal(wt('Nomen'), 'noun'); assert.equal(wt('Verb'), 'verb');
  assert.equal(wt('adjektiv'), 'adjective');
  assert.equal(extractNumeralForItem({ german: '10', arabic: 'عشرة' } as any), '10',
    'plain-digit german item got no numeral badge');
  assert.equal(extractNumeralForItem({ german: '١٠', arabic: 'عشرة' } as any), '10');
  assert.equal(extractNumeralForItem({ german: '１０', arabic: 'عشرة' } as any), '10');
  assert.equal(normalizeDisplayEmoji('２０').isNumberBadge, true, 'fullwidth badge not a number');
  assert.equal(stripCopySuffix('Wortschatz （２）'), 'Wortschatz', 'fullwidth copy suffix kept');
  assert.equal(stripCopySuffix('Wortschatz （Ｃｏｐｙ）'), 'Wortschatz');
});

check('certificates: Arabic/fullwidth createdAt is latest, not oldest', () => {
  const now = Date.now();
  const older = { id: 'old', studentId: 's1', createdAt: now - 86400000 };
  assert.equal(pickLatestStudentCertificate(
    [{ id: 'new', studentId: 's1', createdAt: arabicDigits(now) } as any, older as any], 's1')?.id,
    'new', 'Arabic-digit createdAt sorted oldest — stale cert shared');
  assert.equal(pickLatestStudentCertificate(
    [{ id: 'new', studentId: 's1', createdAt: fullwidth(String(now)) } as any, older as any], 's1')?.id,
    'new', 'fullwidth createdAt sorted oldest');
});

check('prayer countdown: fullwidth ms string renders', () => {
  assert.equal(formatCountdown('９００００' as any), '00:01:30');
  assert.equal(formatCountdownMinutes('５４０００００' as any), '01:30');
});

check('grammar: ignoreTrailingPunctuation لا/off/fullwidth keeps punctuation', () => {
  for (const flag of ['لا', 'off', 'ｆａｌｓｅ', '٠', 'nein']) {
    assert.equal(evaluateNormalizedGrammarAnswer('Hund.',
      { correctAnswer: 'Hund', ignoreTrailingPunctuation: flag } as any), false,
      `ignoreTrailingPunctuation:${flag} still stripped punctuation`);
  }
  assert.equal(evaluateNormalizedGrammarAnswer('Hund.',
    { correctAnswer: 'Hund', ignoreTrailingPunctuation: 'نعم' } as any), true);
  // allowAnswerless نعم/١ keeps an answerless exercise (synced flag).
  const ex: any = normalizeGrammarExercise(
    { type: 'short_answer', question: 'Wie heißt du?' } as any,
    0, 'original' as any, { allowAnswerless: 'نعم' } as any);
  assert.ok(ex, "allowAnswerless:'نعم' dropped the exercise");
  // Tombstoned grammar items: feminine/tatweel status + '١' flag
  // read as live vocab rows, so the set stopped being pure grammar.
  for (const item of [{ status: 'محذوفة' }, { status: 'مؤرشـفة' }, { archived: '١' }]) {
    assert.equal(isPureGrammarSet({ setKind: 'grammar', items: [item] } as any), true,
      `${JSON.stringify(item)} grammar item read live`);
  }
});

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
