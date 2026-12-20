/**
 * Worship-card weather (2026-12-19): Open-Meteo source (as in er4),
 * WMO condition groups + animations, Gregorian date, city setting,
 * auto-refresh and CSP. Run: npx tsx src/tests/worshipWeather20261219.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getCityById } from '../services/worship/prayerTimes';
import {
  WEATHER_LABELS, buildWeatherUrl, parseWeather, weatherIsStale, weatherKind,
} from '../services/worship/weather';
import { normalizeWorshipSettings } from '../services/worship/worshipSettings';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
};
const read = (path: string) => readFileSync(path, 'utf8');

check('Open-Meteo URL matches er4 server + Cairo timezone, no key', () => {
  const url = buildWeatherUrl(getCityById('giza'));
  assert.ok(url.startsWith('https://api.open-meteo.com/v1/forecast?'));
  assert.match(url, /latitude=30\.0131/);
  assert.match(url, /current=temperature_2m%2Capparent_temperature/);
  assert.match(url, /timezone=Africa%2FCairo/);
  assert.doesNotMatch(url, /api[_-]?key|token/i);
});

check('every WMO group maps to an animated kind with labels', () => {
  const cases: [number, boolean, string][] = [
    [0, true, 'clear-day'], [0, false, 'clear-night'],
    [1, true, 'clear-day'], [2, true, 'partly-cloudy'], [3, true, 'cloudy'],
    [45, true, 'fog'], [48, true, 'fog'], [51, true, 'drizzle'],
    [61, true, 'rain'], [65, true, 'heavy-rain'], [82, true, 'heavy-rain'],
    [71, true, 'snow'], [86, true, 'snow'], [95, true, 'thunderstorm'],
    [96, true, 'hail'], [99, true, 'hail'],
  ];
  for (const [code, day, kind] of cases) {
    assert.equal(weatherKind(code, day), kind, `code ${code}`);
    assert.ok(WEATHER_LABELS[kind as keyof typeof WEATHER_LABELS].ar);
  }
  const icon = read('src/components/WeatherAnimatedIcon.tsx');
  for (const kind of Object.keys(WEATHER_LABELS)) {
    assert.ok(icon.includes(`'${kind}'`), `icon covers ${kind}`);
  }
  const css = read('src/index.css');
  for (const cls of ['wx-sun', 'wx-moon', 'wx-star', 'wx-cloud-drift', 'wx-drop',
    'wx-flake', 'wx-fog-line', 'wx-bolt', 'wx-static']) {
    assert.ok(css.includes(cls), `css ${cls}`);
  }
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.wx-sun/);
});

check('payload validation rejects implausible data, keeps range', () => {
  const good = parseWeather({
    current: {
      temperature_2m: 14.4, apparent_temperature: 13.1,
      relative_humidity_2m: 55, wind_speed_10m: 12,
      weather_code: 2, is_day: 1,
    },
    daily: { temperature_2m_max: [20], temperature_2m_min: [9] },
  }, 'giza', 123);
  assert.equal(good?.kind, 'partly-cloudy');
  assert.equal(good?.todayMax, 20);
  assert.equal(parseWeather({ current: { temperature_2m: 999 } }, 'giza'), null);
  assert.equal(parseWeather(null, 'giza'), null);
  assert.equal(weatherIsStale(good, 123 + 31 * 60000), true); // 30min cache (small-safe-batch)
  assert.equal(weatherIsStale(good, 123 + 5 * 60000), false);
});

check('city setting covers prayer + weather, Manial Shiha included', () => {
  assert.equal(getCityById('manial-shiha').nameAr, 'منيل شيحة');
  const view = read('src/components/WorshipView.tsx');
  assert.match(view, /المدينة \(الصلاة والطقس\)/);
  assert.match(view, /أنيميشن الطقس/);
  assert.equal(normalizeWorshipSettings({}).weatherAnimationEnabled, true);
  assert.equal(
    normalizeWorshipSettings({ weatherAnimationEnabled: false }).weatherAnimationEnabled,
    false,
  );
});

check('card shows Gregorian date + weather and auto-updates', () => {
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.match(card, /weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'/);
  assert.match(card, /WeatherScene scene=\{scene\}/);
  assert.match(card, /data-weather-scene/);
  assert.match(card, /settings\.weatherAnimationEnabled/);
  assert.match(card, /WEATHER_REFRESH_MS/);
  assert.match(card, /visibilitychange/);
  assert.match(card, /glueck-refresh-all/);
  assert.match(card, /readCachedWeather/);
});

check('CSP allows Open-Meteo in all three configs', () => {
  for (const file of ['vercel.json', 'server.ts', 'vite.config.ts']) {
    assert.match(read(file), /connect-src[^"]*https:\/\/api\.open-meteo\.com/, file);
  }
});

console.log(`worshipWeather20261219: ${passed} checks passed`);
