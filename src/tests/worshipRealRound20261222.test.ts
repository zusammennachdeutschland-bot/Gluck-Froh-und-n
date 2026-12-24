/**
 * REAL worship round 2026-12-22 (team 8/12): only situations Abdo
 * actually hits — scrolling the home page starting on the prayer
 * card, a clear June afternoon, weather fetched before Cairo
 * midnight read after it, opening حصن المسلم at 13:00 / 01:00,
 * Boody's next-prayer answer after Fajr, and the worship prayer
 * list after Isha.
 * Run: TZ=Africa/Cairo npx tsx src/tests/worshipRealRound20261222.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cairoInstant, computePrayerTimes, getNextPrayer,
} from '../services/worship/prayerTimes';
import {
  parseWeather, weatherRangeIsToday,
} from '../services/worship/weather';
import { weatherSceneFor } from '../components/PrayerHomeCard';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
};
const read = (path: string) => readFileSync(path, 'utf8');
const cairo = (dateStr: string, hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return cairoInstant(dateStr, h * 60 + m);
};

check('scroll starting on the card cannot long-press into worship (source)', () => {
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.match(card, /onPointerMove=/);
  assert.match(card, /Math\.hypot\(e\.clientX - start\.x, e\.clientY - start\.y\) > 10/);
  // Tap-expand and the 500ms long-press themselves are unchanged.
  assert.match(card, /setExpanded\(\(v\) => !v\)/);
  assert.match(card, /openWorshipPage\(\);\s*\}, 500\)/);
});

check('clear June 15:00 is a day sky, not sunset; Dec 15:00 glows', () => {
  const june = cairo('2026-06-21', '15:00');
  const juneWeather = parseWeather({
    current: {
      temperature_2m: 36, apparent_temperature: 38,
      relative_humidity_2m: 30, wind_speed_10m: 10,
      weather_code: 0, is_day: 1,
    },
    daily: { temperature_2m_max: [39], temperature_2m_min: [25] },
  }, 'cairo', june.getTime());
  assert.ok(juneWeather);
  // Maghrib ~19:59 in June: 15:00 is mid-afternoon.
  assert.equal(weatherSceneFor(juneWeather, june, 'cairo').scene, 'day');
  // 18:30 in June is inside the sunset-glow window.
  const juneEvening = cairo('2026-06-21', '18:30');
  const eveningWeather = { ...juneWeather, fetchedAt: juneEvening.getTime() };
  assert.equal(weatherSceneFor(eveningWeather, juneEvening, 'cairo').scene, 'sunny');
  // December Maghrib ~17:00: 15:00 already glows, 17:30 is night.
  const dec = cairo('2026-12-22', '15:00');
  const decWeather = { ...juneWeather, fetchedAt: dec.getTime() };
  assert.equal(weatherSceneFor(decWeather, dec, 'cairo').scene, 'sunny');
  const decNight = cairo('2026-12-22', '17:30');
  const cloudyNight = {
    ...decWeather, kind: 'cloudy' as const, weatherCode: 3,
    isDay: false, fetchedAt: decNight.getTime(),
  };
  assert.equal(weatherSceneFor(cloudyNight, decNight, 'cairo').scene, 'night');
});

check('weather range fetched 23:50 is not "today" at 00:10', () => {
  const fetched = cairo('2026-12-22', '23:50');
  const weather = parseWeather({
    current: {
      temperature_2m: 13, apparent_temperature: 12,
      relative_humidity_2m: 60, wind_speed_10m: 8,
      weather_code: 2, is_day: 0,
    },
    daily: { temperature_2m_max: [21], temperature_2m_min: [11] },
  }, 'cairo', fetched.getTime());
  assert.ok(weather);
  assert.equal(weatherRangeIsToday(weather, cairo('2026-12-22', '23:55')), true);
  assert.equal(weatherRangeIsToday(weather, cairo('2026-12-23', '00:10')), false);
  assert.equal(weatherRangeIsToday(null, cairo('2026-12-23', '00:10')), false);
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.match(card, /weatherRangeIsToday\(weather, now\)/);
});

check('حصن المسلم default period follows Asr/Fajr, not noon (source)', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.doesNotMatch(view, /hour >= 12 \? 'evening' : 'morning'/);
  assert.match(view, /now\.getTime\(\) >= today\.times\.asr\.getTime\(\)/);
  assert.match(view, /now\.getTime\(\) < today\.times\.fajr\.getTime\(\)/);
  // The real instants behind it: 13:00 Dec is before Asr, 01:00 is
  // before Fajr, 15:30 Dec is after Asr.
  const day = computePrayerTimes('2026-12-22', { cityId: 'cairo' });
  assert.ok(cairo('2026-12-22', '13:00') < day.times.asr);
  assert.ok(cairo('2026-12-22', '01:00') < day.times.fajr);
  assert.ok(cairo('2026-12-22', '15:30') >= day.times.asr);
});

check('Boody next prayer after Fajr is Dhuhr, never sunrise', () => {
  const afterFajr = cairo('2026-12-22', '06:00');
  assert.equal(
    getNextPrayer(afterFajr, { cityId: 'cairo', includeSunrise: false }).name,
    'dhuhr',
  );
  for (const path of ['src/components/AiAssistantView.tsx', 'src/utils/aiAssistantCore.ts']) {
    assert.match(read(path), /getNextPrayer\(now,\s*\{[^}]*includeSunrise:\s*false/);
  }
});

check('worship prayer list shows tomorrow Fajr after Isha (source)', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.match(view, /next\.isTomorrow && \(/);
  assert.match(view, /\{next\.labelAr\} \(بكرة\)/);
  // And the state is real: 20:00 in Dec is after Isha, next is
  // tomorrow's Fajr.
  const next = getNextPrayer(cairo('2026-12-22', '20:00'), {
    cityId: 'cairo', includeSunrise: false,
  });
  assert.equal(next.name, 'fajr');
  assert.equal(next.isTomorrow, true);
});

console.log(`\nworshipRealRound20261222: ${passed} passed`);
