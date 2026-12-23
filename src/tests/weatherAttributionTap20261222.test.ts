/**
 * Device bug 2026-12-22 21:23 Cairo: «بيهنج و بيفتح دا» — Abdo was
 * ejected to open-meteo.com in Chrome. Cause: the expanded prayer
 * card's weather row carried a live external attribution link
 * (target=_blank); a tap near it — queued during a hang — opened
 * the browser. Fix: attribution is plain visible text on the card
 * (CC BY 4.0 naming kept); the deliberate link lives in
 * Settings → About only. Weather fetch itself is async with an 8s
 * abort, 30-min cache and an in-flight guard, so it cannot block
 * the main thread.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const card = read('../components/PrayerHomeCard.tsx');
const settings = read('../components/SettingsView.tsx');
const weather = read('../services/worship/weather.ts');

// Card: attribution text visible, no external link anywhere in card.
assert.ok(card.includes('OPEN_METEO_ATTRIBUTION.label'), 'attribution text on card');
assert.ok(!card.includes('OPEN_METEO_ATTRIBUTION.url'), 'no attribution URL on card');
assert.ok(!card.includes('target="_blank"'), 'no external-open target in prayer card');
assert.ok(!card.includes('href='), 'no href at all in prayer card');

// About: deliberate attribution link with license.
assert.ok(settings.includes('OPEN_METEO_ATTRIBUTION.url'), 'attribution link in About');
assert.ok(settings.includes('OPEN_METEO_ATTRIBUTION.license'), 'license shown in About');

// Fetch cannot hang the UI: abort timeout + cache + refresh interval.
assert.ok(weather.includes('controller.abort()'), 'weather fetch aborts');
assert.ok(weather.includes('8000'), 'weather fetch 8s timeout');
assert.ok(card.includes('inFlight'), 'weather refresh in-flight guard');
assert.ok(card.includes('WEATHER_REFRESH_MS'), 'weather refresh on 30-min interval');

console.log('weather attribution tap ok');
