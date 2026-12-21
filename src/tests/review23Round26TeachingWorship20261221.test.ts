// Review23 ROUND26 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-25 deduped): worship-settings 'false'-string
// toggles re-enabling adhan + padded asr/city patch + string
// quietUntil, azkar padded stored date wiping counts + string count
// set, tasbih cased phrase / string target setters, race score/mask
// ignoring the '1'/true bits its own sanitizer accepts + padded day
// key dropped, weather padded/cased is_day + padded cityId + string
// coords falling back to Cairo, checkpoint 'false' isCorrect
// inflating score, series-id/builtin canonicalisation, homework
// epoch/Arabic-digit deadline + ISO reopen stamp, certificate
// junk-text crash.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round26TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { normalizeWorshipSettings, updateWorshipSettings } from '../services/worship/worshipSettings';
import { normalizeAzkarProgress, setAzkarCount, azkarCount } from '../services/worship/azkarProgress';
import { getAzkar } from '../services/worship/azkarData';
import { emptyTasbih, setTasbihPhrase, setTasbihTarget, tasbihPhrase } from '../services/worship/tasbih';
import { normalizeRaceStore, raceDayScore, raceMask } from '../services/worship/raceTracker';
import { buildWeatherUrl, parseWeather, weatherKind } from '../services/worship/weather';
import { buildInProgressCheckpointSubmission } from '../shared/homeworkCheckpointSync';
import { getSetSeriesKey, isSeriesId } from '../shared/seriesMeta';
import { getHomeworkCloseAtMs, isHomeworkClosedByDate } from '../shared/homeworkDeadline';
import { nonEmptyCertText } from '../utils/certificateExportUtils';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('worship settings: false-string toggles, padded asr, string quietUntil', () => {
  const s = normalizeWorshipSettings({
    adhanEnabled: 'false', azkarEnabled: 'true', sahoorEnabled: ' FALSE ',
    asrMethod: ' Hanafi ', quietUntil: String(Date.now() + 3600000),
  } as any);
  assert.equal(s.adhanEnabled, false, "'false' adhan re-enabled by default fallback");
  assert.equal(s.azkarEnabled, true);
  assert.equal(s.sahoorEnabled, false);
  assert.equal(s.asrMethod, 'hanafi', 'padded asr fell back to shafi');
  assert.ok(s.quietUntil > Date.now(), 'string quietUntil dropped');
  const patched = updateWorshipSettings({ cityId: ' Alexandria ', asrMethod: ' Hanafi ' } as any);
  assert.equal(patched.cityId, 'alexandria', 'padded city patch ignored');
  assert.equal(patched.asrMethod, 'hanafi');
  const toggled = updateWorshipSettings({ adhanEnabled: 'false' } as any);
  assert.equal(toggled.adhanEnabled, false, "'false' patch ignored");
});

check('azkar: padded stored date keeps counts; string count sets', () => {
  const first = getAzkar('morning')[0];
  const p = normalizeAzkarProgress(
    { date: ' 2026-12-21 ', morning: { [first.id]: 1 }, evening: {} }, '2026-12-21',
  );
  assert.equal(azkarCount(p, 'morning', first.id), 1, 'padded date wiped azkar counts');
  const set = setAzkarCount(p, 'morning', first.id, '2' as any);
  assert.equal(azkarCount(set, 'morning', first.id), Math.min(2, first.repeat));
});

check('tasbih: cased phrase / string target in setters and empty', () => {
  const base = emptyTasbih('2026-12-21', ' Alhamdulillah ', '100' as any);
  assert.equal(base.phraseId, 'alhamdulillah');
  assert.equal(base.target, 100);
  assert.equal(setTasbihPhrase(base, 'ALLAHU-AKBAR').phraseId, 'allahu-akbar');
  assert.equal(setTasbihTarget(base, '0' as any).target, 0);
  assert.equal(tasbihPhrase({ ...base, phraseId: ' Salawat ' } as any).id, 'salawat');
});

check('race: score/mask accept sanitizer bits; padded day key kept', () => {
  const day: any = { p: ['1', true, 2, 0, 'false'], a: '3', q: '1', t: true, k: 0, f: 0 };
  assert.equal(raceDayScore(day, '2026-12-21'), 3 + 2 + 2, 'string/true bits unscored');
  assert.equal(raceMask(day), 0b111100111);
  const store = normalizeRaceStore({ ' 2026-12-21 ': { p: [1, 0, 0, 0, 0], a: 0, q: 0, t: 0, k: 0, f: 0 } });
  assert.equal(raceDayScore(store['2026-12-21'], '2026-12-21'), 1, 'padded race day dropped');
});

check('weather: padded is_day/cityId, string coords', () => {
  assert.equal(weatherKind(0, ' TRUE ' as any), 'clear-day');
  const parsed = parseWeather({
    current: { temperature_2m: 20, apparent_temperature: 19, relative_humidity_2m: 50, wind_speed_10m: 5, weather_code: 0, is_day: ' True ' },
    daily: { temperature_2m_max: [25], temperature_2m_min: [15] },
  }, ' alexandria ');
  assert.equal(parsed?.isDay, true, 'padded is_day read as night');
  assert.equal(parsed?.cityId, 'alexandria', 'padded cityId stored verbatim (cache miss)');
  const url = buildWeatherUrl({ id: 'x', latitude: '31.2', longitude: '29.9' } as any);
  assert.ok(url.includes('latitude=31.2'), `string coords fell back to Cairo: ${url}`);
});

check('checkpoint: false-string isCorrect does not inflate score', () => {
  const built: any = buildInProgressCheckpointSubmission({
    id: 's1', totalQuestions: 4,
    responses: [
      { questionId: 'q1', isCorrect: 'false' },
      { questionId: 'q2', isCorrect: 'true' },
      { questionId: 'q3', isCorrect: true },
      { questionId: 'q4', isCorrect: false },
    ],
  } as any);
  assert.equal(built.correctAnswersCount, 2);
  assert.equal(built.scorePercentage, 50);
});

check('sets: series id / builtin origin canonicalisation', () => {
  assert.equal(isSeriesId(' Schritte '), true);
  assert.equal(getSetSeriesKey({ id: 'CURRIC_x' } as any), 'general');
  assert.equal(getSetSeriesKey({ contentOrigin: 'built-in' } as any), 'general');
  assert.equal(getSetSeriesKey({ contentOrigin: 'built_in' } as any), 'general');
});

check('homework deadline: epoch, Arabic digits, ISO reopen', () => {
  const epoch = Date.parse('2026-12-20T10:00:00Z');
  assert.equal(getHomeworkCloseAtMs({ deadline: epoch } as any), epoch, 'epoch deadline ignored (never closes)');
  assert.ok(getHomeworkCloseAtMs({ deadline: '٢٠٢٦-١٢-٢٠' } as any), 'Arabic-digit deadline ignored');
  const now = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(isHomeworkClosedByDate(
    { deadline: '2026-12-20', manualReopenedAt: '2026-12-21T10:00:00Z' } as any, now,
  ), false, 'ISO reopen stamp ignored, homework stayed closed');
});

check('certificates: junk text does not crash', () => {
  assert.equal(nonEmptyCertText(42 as any, 'fallback'), 'fallback');
  assert.equal(nonEmptyCertText({} as any, 'fallback'), 'fallback');
  assert.equal(nonEmptyCertText('  Ali  ', 'fallback'), 'Ali');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
if (failed) { console.log(`${failed}/${checks.length} failed`); process.exit(1); }
console.log(`all ${checks.length} checks passed`);
