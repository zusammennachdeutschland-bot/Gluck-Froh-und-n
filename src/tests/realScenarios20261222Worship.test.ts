/**
 * REAL scenario testing 2026-12-22 — Area 7: worship/prayer/race.
 * Only situations Abdo actually hits: a normal Cairo day, the Isha→
 * Fajr rollover, Egypt's real DST (UTC+3 in summer since 2023 — NOT
 * DST-free), tapping prayers on the card, Friday Kahf, the «بودا»
 * race merge between phone/PC, azkar counters across midnight,
 * weather cache/offline, backup/restore of worship progress, the
 * cloudy-night card scene in summer vs winter, adhan planning.
 * Unwired (not in npm test). Run:
 *   TZ=Africa/Cairo npx tsx src/tests/realScenarios20261222Worship.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  EGYPTIAN_CITIES, cairoInstant, cairoUtcOffsetHours, computePrayerTimes,
  formatPrayerTime24, getCurrentPrayer, getHijriDate, getNextPrayer,
  isRamadanDateStr,
} from '../services/worship/prayerTimes';
import {
  WEATHER_REFRESH_MS, fetchWeather, parseWeather, readCachedWeather,
  weatherIsStale,
} from '../services/worship/weather';
import { getCityById } from '../services/worship/prayerTimes';
import {
  RACE_NAME, canMarkRacePrayer, emptyRaceDay, forceRaceName,
  mergeRaceBoardIntoStore, normalizeRaceStore, raceBoardDays,
  raceDayMax, raceDayScore, toggleRacePrayer, type RaceStore,
} from '../services/worship/raceTracker';
import {
  azkarCompletion, azkarCount, completeZikr, emptyAzkarProgress,
  incrementAzkar, loadAzkarProgress, saveAzkarProgress,
} from '../services/worship/azkarProgress';
import { getAzkar } from '../services/worship/azkarData';
import {
  isWorshipNotificationId, planWorshipNotifications,
} from '../services/worship/worshipNotifications';
import { DEFAULT_WORSHIP_SETTINGS } from '../services/worship/worshipSettings';
import { buildPrayerWidgetData } from '../services/worship/worshipSync';
import {
  collectBackupLocalState, restoreBackupLocalState,
} from '../services/backupLocalState';
import { weatherSceneFor } from '../components/PrayerHomeCard';
import type { WeatherNow } from '../services/worship/weather';

let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn(); passed += 1; console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ✗ ${name}\n    ${(e as Error).message.split('\n')[0]}`);
  }
};
const cairo = (dateStr: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return cairoInstant(dateStr, h * 60 + m);
};

// ---------------------------------------------------------- prayer times
await check('Cairo 2026-12-22 times are the real Egyptian-method day, in order', () => {
  const day = computePrayerTimes('2026-12-22');
  assert.deepEqual(day.list.map((x) => formatPrayerTime24(x.time)),
    ['05:14', '06:47', '11:55', '14:41', '17:00', '18:23']);
  for (let i = 1; i < day.list.length; i++) {
    assert.ok(day.list[i].time > day.list[i - 1].time);
  }
});

await check('every Egyptian city, weekly through 2026: strict prayer order', () => {
  for (const city of EGYPTIAN_CITIES) {
    for (let w = 0; w < 52; w++) {
      const dateStr = new Date(Date.UTC(2026, 0, 1 + w * 7)).toISOString().slice(0, 10);
      const t = computePrayerTimes(dateStr, { cityId: city.id }).list.map((x) => x.time.getTime());
      for (let i = 1; i < 6; i++) {
        assert.ok(t[i] > t[i - 1], `${city.id} ${dateStr} step ${i}`);
      }
    }
  }
});

await check('east prays before west; Hanafi Asr later, other times identical', () => {
  const arish = computePrayerTimes('2026-12-22', { cityId: 'arish' });
  const matrouh = computePrayerTimes('2026-12-22', { cityId: 'marsa-matrouh' });
  assert.ok(arish.times.maghrib < matrouh.times.maghrib);
  const shafi = computePrayerTimes('2026-12-22');
  const hanafi = computePrayerTimes('2026-12-22', { asrMethod: 'hanafi' });
  assert.ok(hanafi.times.asr > shafi.times.asr);
  for (const n of ['fajr', 'sunrise', 'dhuhr', 'maghrib', 'isha'] as const) {
    assert.equal(hanafi.times[n].getTime(), shafi.times[n].getTime(), n);
  }
});

await check('Egypt DST is real: UTC+2 winter, UTC+3 summer, wall clock jumps', () => {
  assert.equal(cairoUtcOffsetHours('2026-01-15'), 2);
  assert.equal(cairoUtcOffsetHours('2026-07-15'), 3);
  // Spring forward Fri 2026-04-24, fall back Fri 2026-10-30.
  assert.equal(cairoUtcOffsetHours('2026-04-23'), 2);
  assert.equal(cairoUtcOffsetHours('2026-04-24'), 3);
  assert.equal(cairoUtcOffsetHours('2026-10-29'), 3);
  assert.equal(cairoUtcOffsetHours('2026-10-30'), 2);
  // Absolute Fajr-to-Fajr stays ~24h across both jumps (no lost hour).
  const spring = computePrayerTimes('2026-04-24').times.fajr.getTime()
    - computePrayerTimes('2026-04-23').times.fajr.getTime();
  const autumn = computePrayerTimes('2026-10-30').times.fajr.getTime()
    - computePrayerTimes('2026-10-29').times.fajr.getTime();
  assert.ok(Math.abs(spring - 24 * 3600e3) < 10 * 60e3, `spring ${spring / 3600e3}h`);
  assert.ok(Math.abs(autumn - 24 * 3600e3) < 10 * 60e3, `autumn ${autumn / 3600e3}h`);
});

// ---------------------------------------------------------- next / current
await check('after Isha the next prayer is tomorrow Fajr; current stays Isha', () => {
  const now = cairo('2026-12-22', '19:30');
  const next = getNextPrayer(now, { includeSunrise: false });
  assert.equal(next.name, 'fajr');
  assert.equal(next.isTomorrow, true);
  assert.equal(next.dateStr, '2026-12-23');
  assert.ok(next.msUntil > 9 * 3600e3 && next.msUntil < 10 * 3600e3);
  assert.equal(getCurrentPrayer(now).name, 'isha');
});

await check('exactly at Isha: current=Isha, next=tomorrow Fajr (no zero countdown)', () => {
  const isha = computePrayerTimes('2026-12-22').times.isha;
  assert.equal(getCurrentPrayer(isha).name, 'isha');
  const next = getNextPrayer(isha, { includeSunrise: false });
  assert.equal(next.name, 'fajr');
  assert.ok(next.msUntil > 0);
});

await check('before Fajr: next is today Fajr, current is yesterday Isha', () => {
  const now = cairo('2026-12-22', '04:00');
  const next = getNextPrayer(now, { includeSunrise: false });
  assert.equal(next.name, 'fajr');
  assert.equal(next.isTomorrow, false);
  const cur = getCurrentPrayer(now, { includeSunrise: false });
  assert.equal(cur.name, 'isha');
  assert.equal(cur.dateStr, '2026-12-21');
});

await check('midday sequence: Dhuhr→Asr, sunrise only when included', () => {
  const afterFajr = cairo('2026-12-22', '05:30');
  assert.equal(getNextPrayer(afterFajr).name, 'sunrise');
  assert.equal(getNextPrayer(afterFajr, { includeSunrise: false }).name, 'dhuhr');
  assert.equal(getNextPrayer(cairo('2026-12-22', '13:00'), { includeSunrise: false }).name, 'asr');
});

// ---------------------------------------------------------- Hijri
await check('Hijri: 2026-12-22 is 13 Rajab 1448; Cairo day boundary, Ramadan window', () => {
  const h = getHijriDate(cairo('2026-12-22', '12:00'));
  assert.deepEqual([h.day, h.month, h.year], [13, 7, 1448]);
  assert.equal(h.formattedAr, '١٣ رجب ١٤٤٨ هـ');
  // 22:30Z is already 00:30 next day in Cairo — Hijri must roll with Cairo.
  assert.equal(getHijriDate(new Date('2026-12-22T22:30:00Z')).day, 14);
  assert.equal(isRamadanDateStr('2026-12-22'), false);
  assert.equal(isRamadanDateStr('2027-02-18'), true);
  // Consecutive days advance by one (no skipped/repeated Hijri day).
  let prev = getHijriDate(cairo('2026-12-01', '12:00'));
  for (let d = 2; d <= 31; d++) {
    const cur = getHijriDate(cairo(`2026-12-${String(d).padStart(2, '0')}`, '12:00'));
    const advanced = cur.day === prev.day + 1
      || (cur.day === 1 && cur.month === prev.month + 1);
    assert.ok(advanced, `Dec ${d}: ${prev.day}/${prev.month} -> ${cur.day}/${cur.month}`);
    prev = cur;
  }
});

// ---------------------------------------------------------- tap to mark
await check('tap marks prayed today, retap unmarks, late(2) unmarks, sunrise never', () => {
  const now = cairo('2026-12-22', '18:00'); // after Maghrib, before Isha
  let store: RaceStore = {};
  store = toggleRacePrayer(store, '2026-12-22', 'maghrib', { now })!;
  assert.equal(store['2026-12-22'].p[3], 1);
  store = toggleRacePrayer(store, '2026-12-22', 'maghrib', { now })!;
  assert.equal(store['2026-12-22'].p[3], 0);
  const late: RaceStore = { '2026-12-22': { ...emptyRaceDay(), p: [2, 0, 0, 0, 0] } };
  assert.equal(toggleRacePrayer(late, '2026-12-22', 'fajr', { now })!['2026-12-22'].p[0], 0);
  assert.equal(toggleRacePrayer({}, '2026-12-22', 'sunrise', { now }), null);
});

await check('not-yet-due prayer cannot be marked; tomorrow Fajr cannot either', () => {
  const noon = cairo('2026-12-22', '12:30');
  assert.equal(canMarkRacePrayer('2026-12-22', 4, noon), false); // Isha
  assert.equal(toggleRacePrayer({}, '2026-12-22', 'isha', { now: noon }), null);
  assert.equal(toggleRacePrayer({}, '2026-12-23', 'fajr', { now: noon }), null);
  // Yesterday stays backfillable (forgot to tap last night).
  assert.equal(canMarkRacePrayer('2026-12-21', 4, noon), true);
  assert.ok(toggleRacePrayer({}, '2026-12-21', 'isha', { now: noon }));
});

await check('long-press on card opens worship page; tap only expands (source)', () => {
  const card = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
  assert.match(card, /setTimeout\(\(\) => \{\s*longPressed\.current = true;\s*openWorshipPage\(\);/);
  assert.match(card, /\}, 500\);/);
  assert.match(card, /if \(longPressed\.current\) \{ longPressed\.current = false; return; \}/);
});

// ---------------------------------------------------------- azkar counters
await check('azkar counter taps clamp at repeat; morning/evening independent', () => {
  const zikr = getAzkar('morning').find((z) => z.repeat === 3)!;
  let p = emptyAzkarProgress('2026-12-22');
  for (let i = 0; i < 5; i++) p = incrementAzkar(p, 'morning', zikr.id);
  assert.equal(azkarCount(p, 'morning', zikr.id), 3);
  assert.equal(azkarCount(p, 'evening', zikr.id), 0);
  const done = completeZikr(p, 'evening', getAzkar('evening')[0].id);
  assert.equal(azkarCompletion(done, 'evening').done, 1);
  assert.ok(azkarCompletion(done, 'evening').percent > 0);
});

await check('azkar progress survives save/load same day, resets next Cairo day', () => {
  const backing = new Map<string, string>();
  const storage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => { backing.set(k, v); },
  };
  const zikr = getAzkar('morning')[1];
  let p = emptyAzkarProgress('2026-12-22');
  p = incrementAzkar(incrementAzkar(p, 'morning', zikr.id), 'morning', zikr.id);
  assert.equal(saveAzkarProgress(p, storage), true);
  const loaded = loadAzkarProgress(storage, cairo('2026-12-22', '23:59'));
  assert.equal(azkarCount(loaded, 'morning', zikr.id), 2);
  const nextDay = loadAzkarProgress(storage, cairo('2026-12-23', '00:01'));
  assert.equal(azkarCount(nextDay, 'morning', zikr.id), 0);
  assert.equal(nextDay.date, '2026-12-23');
});

// ---------------------------------------------------------- Friday Kahf + race
await check('Friday Kahf scores only on Friday; max 10 Fri / 9 other days', () => {
  const full = { p: [1, 1, 1, 1, 1], a: 3, q: 1, t: 1, k: 1, f: 0 };
  assert.equal(raceDayScore(full, '2026-12-25'), 10); // Friday
  assert.equal(raceDayScore(full, '2026-12-24'), 9); // Thursday: Kahf ignored
  assert.equal(raceDayMax('2026-12-25'), 10);
  assert.equal(raceDayMax('2026-12-24'), 9);
  const board = raceBoardDays({ '2026-12-25': full }, '2026-12-25');
  assert.equal(board['2026-12-25'], 10);
  assert.equal(Object.keys(board).length, 8);
});

await check('race name is exactly «بودا» at every boundary', () => {
  assert.equal(RACE_NAME, 'بودا');
  assert.equal(forceRaceName('بودا'), 'بودا');
  assert.equal(forceRaceName('Abdo'), 'بودا');
  assert.equal(forceRaceName(''), '');
});

const boardWith = (today: number, mask: number, days?: Record<string, number>) => ({
  show: true,
  players: [{ pid: 'me', name: 'بودا', today, week: today, total: today, seen: 0, mask, days }],
});

await check('race merge never lowers: stale board cannot erase local points', () => {
  const local: RaceStore = {
    '2026-12-22': { p: [1, 1, 1, 1, 0], a: 3, q: 1, t: 1, k: 0, f: 0 }, // 8
  };
  const merged = mergeRaceBoardIntoStore(local, boardWith(3, 0b111), 'بودا', '2026-12-22');
  assert.equal(raceDayScore(merged['2026-12-22'], '2026-12-22'), 8);
});

await check('race merge raises a fresh device to the board score (phone→PC)', () => {
  const merged = mergeRaceBoardIntoStore({}, boardWith(6, 0b111111), 'بودا', '2026-12-22');
  assert.equal(raceDayScore(merged['2026-12-22'], '2026-12-22'), 6);
  // Friday Kahf-only top-up: mask has no Kahf bit, today score carries it.
  const fri = mergeRaceBoardIntoStore({}, boardWith(10, 0b111111111), 'بودا', '2026-12-25');
  assert.equal(raceDayScore(fri['2026-12-25'], '2026-12-25'), 10);
  assert.equal(fri['2026-12-25'].k, 1);
});

await check('race merge ignores a stranger row and an exited (empty) name', () => {
  const stranger = {
    show: true,
    players: [{ pid: 'x', name: 'Emad', today: 9, week: 9, total: 9, seen: 0, mask: 0b111111111 }],
  };
  assert.deepEqual(mergeRaceBoardIntoStore({}, stranger, 'بودا', '2026-12-22'), {});
  assert.deepEqual(mergeRaceBoardIntoStore({}, boardWith(9, 511), '', '2026-12-22'), {});
});

// ---------------------------------------------------------- weather
await check('weather cache: fresh 30min, stale after; offline keeps last good', async () => {
  assert.equal(WEATHER_REFRESH_MS, 30 * 60 * 1000);
  const payload = {
    current: {
      temperature_2m: 18, apparent_temperature: 17, relative_humidity_2m: 55,
      wind_speed_10m: 12, weather_code: 3, is_day: 0,
    },
    daily: { temperature_2m_max: [22], temperature_2m_min: [11] },
  };
  const okFetch = (async () => ({ ok: true, json: async () => payload })) as unknown as typeof fetch;
  const got = await fetchWeather(getCityById('cairo'), okFetch);
  assert.equal(got.kind, 'cloudy');
  assert.equal(weatherIsStale(got, got.fetchedAt + 29 * 60e3), false);
  assert.equal(weatherIsStale(got, got.fetchedAt + 31 * 60e3), true);
  const deadFetch = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
  await assert.rejects(fetchWeather(getCityById('cairo'), deadFetch));
  // Offline fallback: the cached reading is still served.
  assert.equal(readCachedWeather('cairo')?.temperature, 18);
  assert.equal(parseWeather({ current: { temperature_2m: null } }, 'cairo'), null);
});

// ---------------------------------------------------------- cloudy-night scene
const wx = (kind: WeatherNow['kind'], now: Date): WeatherNow => ({
  cityId: 'cairo', temperature: 20, apparentTemperature: 20, humidity: 50,
  windKmh: 5, weatherCode: 3, isDay: false, kind,
  todayMax: 25, todayMin: 15, fetchedAt: now.getTime() - 5 * 60e3,
});

await check('cloudy/foggy night shows night sky (crescent+stars), winter evening', () => {
  const night = cairo('2026-12-22', '21:05');
  assert.equal(weatherSceneFor(wx('cloudy', night), night).scene, 'night');
  assert.equal(weatherSceneFor(wx('fog', night), night).scene, 'night');
  const noon = cairo('2026-12-22', '12:00');
  assert.equal(weatherSceneFor(wx('cloudy', noon), noon).scene, 'cloudy');
});

await check('scene follows real sunset: dark 17:30 in Dec, daylight 19:00 in Jun', () => {
  // Cairo Maghrib 2026-12-21 ≈ 16:59 — 17:30 is night, not a day sky.
  const decEvening = cairo('2026-12-21', '17:30');
  assert.equal(weatherSceneFor(wx('cloudy', decEvening), decEvening).scene, 'night');
  assert.equal(weatherSceneFor(wx('clear-night', decEvening), decEvening).scene, 'night');
  // Cairo Maghrib 2026-06-21 ≈ 19:59 — 19:00 is still daylight.
  const junEvening = cairo('2026-06-21', '19:00');
  assert.notEqual(weatherSceneFor(wx('cloudy', junEvening), junEvening).scene, 'night');
  assert.notEqual(weatherSceneFor(wx('clear-day', junEvening), junEvening).scene, 'night');
  // Summer sunrise ≈ 05:54 — 05:30 is still night.
  const junDawn = cairo('2026-06-21', '05:30');
  assert.equal(weatherSceneFor(wx('clear-night', junDawn), junDawn).scene, 'night');
});

// ---------------------------------------------------------- adhan planning
await check('adhan plan: future-only, exact prayer instants, unique in-band ids', () => {
  const now = cairo('2026-12-22', '12:30');
  const plan = planWorshipNotifications(
    { ...DEFAULT_WORSHIP_SETTINGS, azkarEnabled: false }, now);
  assert.ok(plan.length > 0);
  const ids = new Set(plan.map((p) => p.id));
  assert.equal(ids.size, plan.length);
  for (const p of plan) {
    assert.ok(p.at.getTime() > now.getTime(), `${p.kind} ${p.dateStr} in past`);
    assert.ok(isWorshipNotificationId(p.id));
  }
  const sorted = [...plan].sort((a, b) => a.at.getTime() - b.at.getTime());
  assert.deepEqual(plan.map((p) => p.id), sorted.map((p) => p.id));
  const maghrib = plan.find((p) => p.kind === 'adhan' && p.prayer === 'maghrib'
    && p.dateStr === '2026-12-22')!;
  assert.equal(maghrib.at.getTime(),
    computePrayerTimes('2026-12-22').times.maghrib.getTime());
  const before = plan.find((p) => p.kind === 'beforePrayer' && p.prayer === 'maghrib'
    && p.dateStr === '2026-12-22')!;
  assert.equal(maghrib.at.getTime() - before.at.getTime(), 10 * 60e3);
  // Dhuhr already passed at 12:30 — no adhan for it today, tomorrow's exists.
  assert.ok(!plan.some((p) => p.kind === 'adhan' && p.prayer === 'dhuhr'
    && p.dateStr === '2026-12-22'));
  assert.ok(plan.some((p) => p.kind === 'adhan' && p.prayer === 'dhuhr'
    && p.dateStr === '2026-12-23'));
});

await check('adhan off removes only adhan; sahoor only in Ramadan, before Fajr', () => {
  const now = cairo('2026-12-22', '12:30');
  const off = planWorshipNotifications(
    { ...DEFAULT_WORSHIP_SETTINGS, adhanEnabled: false, azkarEnabled: false }, now);
  assert.ok(!off.some((p) => p.kind === 'adhan'));
  assert.ok(off.some((p) => p.kind === 'beforePrayer'));
  assert.ok(!off.some((p) => p.kind === 'sahoor')); // Rajab, not Ramadan
  const ramadanNow = cairo('2027-02-18', '12:00');
  const ramadan = planWorshipNotifications(
    { ...DEFAULT_WORSHIP_SETTINGS, azkarEnabled: false }, ramadanNow);
  const sahoor = ramadan.filter((p) => p.kind === 'sahoor');
  assert.ok(sahoor.length >= 2);
  for (const s of sahoor) {
    const fajr = computePrayerTimes(s.dateStr).times.fajr;
    assert.equal(fajr.getTime() - s.at.getTime(),
      DEFAULT_WORSHIP_SETTINGS.sahoorMinutesBeforeFajr * 60e3);
  }
});

await check('widget data after Isha rolls to tomorrow Fajr with 8 upcoming', () => {
  const now = cairo('2026-12-22', '20:00');
  const w = buildPrayerWidgetData(DEFAULT_WORSHIP_SETTINGS, now);
  assert.equal(w.nextName, 'الفجر');
  assert.equal(w.nextAt, computePrayerTimes('2026-12-23').times.fajr.getTime());
  assert.equal(w.upcoming.length, 8);
  assert.ok(w.upcoming.every((u) => u.at > now.getTime()));
});

// ---------------------------------------------------------- backup / restore
await check('worship progress backup→restore roundtrip; race pid never backed up', () => {
  const race: RaceStore = {
    '2026-12-22': { p: [1, 1, 1, 1, 0], a: 3, q: 1, t: 0, k: 0, f: 0 },
    '2026-12-25': { p: [1, 1, 1, 1, 1], a: 3, q: 1, t: 1, k: 1, f: 0 },
  };
  const azkar = incrementAzkar(emptyAzkarProgress('2026-12-22'),
    'morning', getAzkar('morning')[1].id);
  const source = new Map<string, string>([
    ['gluck.worship.raceTrack.v1', JSON.stringify(race)],
    ['gluck.worship.raceName.v1', 'بودا'],
    ['gluck.worship.azkarProgress.v1', JSON.stringify(azkar)],
    ['gluck.worship.tasbih.v1', JSON.stringify({ count: 33 })],
    ['dl_worship_settings_v1', JSON.stringify({ cityId: 'manial-shiha' })],
    ['gluck.worship.racePid.v1', 'device-secret-pid'],
  ]);
  const storeOf = (m: Map<string, string>) => ({
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
  });
  const backup = collectBackupLocalState(storeOf(source));
  assert.ok(!('gluck.worship.racePid.v1' in backup));
  const target = new Map<string, string>();
  const written = restoreBackupLocalState(backup, storeOf(target));
  assert.equal(written.length, 5);
  const restored = normalizeRaceStore(
    JSON.parse(target.get('gluck.worship.raceTrack.v1')!));
  assert.equal(raceDayScore(restored['2026-12-22'], '2026-12-22'), 7);
  assert.equal(raceDayScore(restored['2026-12-25'], '2026-12-25'), 10);
  assert.equal(target.get('gluck.worship.raceName.v1'), 'بودا');
});

console.log(`\nrealScenarios20261222Worship: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
