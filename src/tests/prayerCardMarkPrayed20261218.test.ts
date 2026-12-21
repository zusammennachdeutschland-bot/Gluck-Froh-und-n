import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  RACE_PRAYER_INDEX, emptyRaceDay, loadRaceStore, patchRaceDay,
  raceDayScore, raceMask, saveRaceStore, toggleRacePrayer,
  type RaceStore,
} from '../services/worship/raceTracker';
import { weatherSceneFor, WEATHER_SCENE_MAX_AGE_MS } from '../components/PrayerHomeCard';
import type { WeatherNow } from '../services/worship/weather';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn(); n += 1; console.log(`ok ${n} - ${name}`);
};

const DAY = '2026-12-18'; // Friday
const card = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
const view = readFileSync('src/components/WorshipView.tsx', 'utf8');

// --- mapping: exactly the 5 tracked prayers, tracker order -----------------
check('mapping: fajr/dhuhr/asr/maghrib/isha -> p[0..4], sunrise absent', () => {
  assert.deepEqual({ ...RACE_PRAYER_INDEX }, {
    fajr: 0, dhuhr: 1, asr: 2, maghrib: 3, isha: 4,
  });
  assert.equal(RACE_PRAYER_INDEX.sunrise, undefined);
});

// --- toggle semantics on the shared store ----------------------------------
check('tap marks prayed (1 = on time), retap unmarks (0)', () => {
  const marked = toggleRacePrayer({}, DAY, 'fajr')!;
  assert.deepEqual(marked[DAY].p, [1, 0, 0, 0, 0]);
  const unmarked = toggleRacePrayer(marked, DAY, 'fajr')!;
  assert.deepEqual(unmarked[DAY].p, [0, 0, 0, 0, 0]);
});

check('retap also unmarks a tracker-set late (2), never cycles to late', () => {
  const late: RaceStore = { [DAY]: { ...emptyRaceDay(), p: [0, 2, 0, 0, 0] } };
  assert.deepEqual(toggleRacePrayer(late, DAY, 'dhuhr')![DAY].p, [0, 0, 0, 0, 0]);
  // Card marking is a toggle, not the tracker 0->1->2 cycle:
  const once = toggleRacePrayer({}, DAY, 'asr')!;
  assert.equal(once[DAY].p[2], 1);
  assert.equal(toggleRacePrayer(once, DAY, 'asr')![DAY].p[2], 0);
});

check('sunrise / unknown names are not markable (null, store untouched)', () => {
  const store: RaceStore = { [DAY]: emptyRaceDay() };
  assert.equal(toggleRacePrayer(store, DAY, 'sunrise'), null);
  assert.equal(toggleRacePrayer(store, DAY, 'nope'), null);
  assert.deepEqual(store[DAY].p, [0, 0, 0, 0, 0]);
});

check('marking one prayer leaves other prayers and race bits intact', () => {
  const store: RaceStore = {
    [DAY]: { p: [1, 0, 0, 0, 0], a: 1, q: 1, t: 0, k: 1, f: 1 },
    '2026-12-17': { ...emptyRaceDay(), p: [1, 1, 1, 1, 1] },
  };
  const next = toggleRacePrayer(store, DAY, 'maghrib')!;
  assert.deepEqual(next[DAY], { p: [1, 0, 0, 1, 0], a: 1, q: 1, t: 0, k: 1, f: 1 });
  assert.deepEqual(next['2026-12-17'].p, [1, 1, 1, 1, 1], 'other days untouched');
  assert.deepEqual(store[DAY].p, [1, 0, 0, 0, 0], 'input store not mutated');
});

// --- race points: same scoring the tracker/race use ------------------------
check('card mark moves race score + board mask; unmark moves them back', () => {
  const before: RaceStore = { [DAY]: emptyRaceDay() };
  assert.equal(raceDayScore(before[DAY], DAY), 0);
  assert.equal(raceMask(before[DAY]), 0);
  const marked = toggleRacePrayer(before, DAY, 'isha')!;
  assert.equal(raceDayScore(marked[DAY], DAY), 1, '+1 race point');
  assert.equal(raceMask(marked[DAY]), 1 << 4, 'isha board bit');
  const unmarked = toggleRacePrayer(marked, DAY, 'isha')!;
  assert.equal(raceDayScore(unmarked[DAY], DAY), 0);
  assert.equal(raceMask(unmarked[DAY]), 0);
});

check('future prayer: no time guard, same as today tracker checklist', () => {
  // The tracker DayChecklist toggles any of today\'s 5 prayers at any
  // hour (no prayer-time check in WorshipView); the card helper takes
  // no clock at all, so a not-yet-due prayer marks exactly like there.
  assert.doesNotMatch(view, /toggleItem[\s\S]{0,400}Date\.now|getNextPrayer[\s\S]{0,200}toggleItem/);
  const marked = toggleRacePrayer({}, DAY, 'isha')!;
  assert.equal(marked[DAY].p[4], 1);
});

// --- persistence round-trip through the one shared storage -----------------
check('save/load round-trip: tracker reads exactly what the card wrote', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  // Card path: fresh load -> toggle -> save.
  const next = toggleRacePrayer(loadRaceStore(storage), DAY, 'dhuhr')!;
  assert.equal(saveRaceStore(next, storage), true);
  // Tracker path: same key, same shape — dhuhr shows prayed there.
  const trackerStore = loadRaceStore(storage);
  assert.deepEqual(trackerStore[DAY].p, [0, 1, 0, 0, 0]);
  // And a tracker-side patch (cycle to late) is what the card then reads.
  const late = patchRaceDay(trackerStore, DAY, (d) => {
    const p = [...d.p]; p[1] = ((p[1] ?? 0) + 1) % 3; return { ...d, p };
  });
  saveRaceStore(late, storage);
  assert.equal(loadRaceStore(storage)[DAY].p[1], 2);
});

// --- card wiring (source pins, same style as prayerCardPattern test) -------
check('card: rows are real toggle buttons with pressed state + check', () => {
  assert.match(card, /aria-pressed=\{prayed\}/);
  assert.match(card, /onClick=\{\(\) => togglePrayed\(p\.name\)\}/);
  assert.match(card, /import \{ Check, ChevronDown \} from 'lucide-react'/);
  assert.match(card, /<Check className="h-4 w-4" strokeWidth=\{3\.5\} \/>/);
  // Filled white circle + dark theme-shade check. NOT --primary-fg
  // (white on most accents = white-on-white, invisible) and not the
  // old fixed red: 55% primary mixed toward black stays a theme shade
  // and reads >= ~5.8:1 on white for every preset accent (worst lime;
  // a white dark-theme primary still gives a mid-grey check).
  assert.match(card, /'border-white bg-white'/);
  assert.match(card, /color: 'color-mix\(in srgb, var\(--primary\) 55%, black\)'/);
  assert.doesNotMatch(card, /text-\[color:var\(--primary-fg/);
  assert.match(card, /'صليتها', 'Prayed', 'Gebetet'/);
  assert.match(card, /prayedState === 2/, 'late state from tracker is shown');
  assert.match(card, /min-h-\[44px\]/, '44px tap target');
});

check('card: same store + save + race-board push as WorshipView.applyRace', () => {
  // Integrator: Team36 pins ONE now/dayKey across check+toggle (the
  // old double cairoDateKey() marked the new day across midnight).
  assert.match(card, /toggleRacePrayer\(\s*loadRaceStore\(\), dayKey, prayerName, \{ now, options: opts \}\)/);
  assert.match(card, /saveRaceStore\(nextStore\)/);
  assert.match(card, /pushRaceBoardMerged\(\(\) => loadRaceStore\(\), name/); // Fix165 K: fetch-merge, no stale overwrite
  assert.match(card, /raceStorageHealthy\(\)/, 'quota failure surfaced, not faked');
  assert.match(card, /const raceDay = loadRaceStore\(\)\[raceDayKey\]/,
    'reads fresh store each render (tracker marks show without remount)');
  assert.match(card, /const raceDayKey = cairoDateKey\(now\)/,
    'Cairo tracker day, not device-local day');
  // No second/duplicated prayed-state storage in the card.
  assert.doesNotMatch(card, /localStorage|sessionStorage/);
});

check('card: sunrise + tomorrow rows stay static (no button, no mark)', () => {
  assert.match(card, /if \(raceIndex === undefined\) \{/);
  assert.match(card, /Tomorrow's Fajr is not today's tracker day: static/);
  // Bounded to the tomorrow <li> itself (the open-worship-page button
  // after it is a separate, deliberate affordance).
  const tAt = card.indexOf('{next.isTomorrow && (');
  const tomorrowBlock = card.slice(tAt, card.indexOf('</li>', tAt));
  assert.doesNotMatch(tomorrowBlock, /<button|togglePrayed/);
});

check('card: v2 sky scene, gradients in CSS not TSX hex', () => {
  assert.doesNotMatch(card, /#[0-9a-fA-F]{3,8}\b|emerald|green-|teal-|lime-/i);
  assert.match(card, /data-weather-scene=\{scene\}/);
  assert.match(card, /text-white rounded-\[22px\]/);
});

// --- stale cached weather must not pick the wrong day/night scene ---------
check('weather scene: day/night from current Cairo time, cache ages out >1h', () => {
  const base: WeatherNow = {
    cityId: 'cairo', temperature: 20, apparentTemperature: 20, humidity: 50,
    windKmh: 5, weatherCode: 0, isDay: true, kind: 'clear-day',
    todayMax: 25, todayMin: 15, fetchedAt: 0,
  };
  const at = (iso: string, w: Partial<WeatherNow>) => {
    const now = new Date(iso);
    return weatherSceneFor({ ...base, fetchedAt: now.getTime() - 10 * 60_000, ...w }, now);
  };
  // Fresh clear-day cache read at 20:30 Cairo -> night, not sunny.
  assert.equal(at('2026-12-20T20:30:00+02:00', {}).scene, 'night');
  // Fresh clear-night cache read at 10:00 Cairo -> day.
  assert.equal(at('2026-12-20T10:00:00+02:00', { kind: 'clear-night', isDay: false }).scene, 'day');
  // Partly-cloudy follows the clock, not the cached isDay flag.
  assert.equal(at('2026-12-20T21:00:00+02:00', { kind: 'partly-cloudy', isDay: true }).scene, 'night');
  assert.equal(at('2026-12-20T09:00:00+02:00', { kind: 'partly-cloudy', isDay: false }).scene, 'day');
  // Cloudy/fog at night: night sky (crescent+stars over clouds), not a
  // flat dark slab (device 2026-12-20 21:05, card read solid green).
  assert.equal(at('2026-12-20T21:05:00+02:00', { kind: 'cloudy', isDay: false }).scene, 'night');
  assert.equal(at('2026-12-20T10:00:00+02:00', { kind: 'cloudy', isDay: true }).scene, 'cloudy');
  // Afternoon clear still gets the sunny scene.
  assert.equal(at('2026-12-20T16:00:00+02:00', {}).scene, 'sunny');
  // Older than 1h: condition no longer drives the scene at all.
  const now = new Date('2026-12-20T12:00:00+02:00');
  const stale = weatherSceneFor(
    { ...base, kind: 'rain', fetchedAt: now.getTime() - WEATHER_SCENE_MAX_AGE_MS - 1 }, now);
  assert.deepEqual(stale, { scene: 'day', kind: null });
  const freshRain = weatherSceneFor(
    { ...base, kind: 'rain', fetchedAt: now.getTime() - WEATHER_SCENE_MAX_AGE_MS + 1 }, now);
  assert.equal(freshRain.scene, 'rain');
});

// --- pale sky corners: no white/cream mixes, scrim over clouds ------------
check('sky: light day/snow/sunny stops darkened, scrim strong + over clouds', () => {
  const css = readFileSync('src/index.css', 'utf8');
  for (const scene of ['sunny', 'day', 'snow']) {
    const line = css.split('\n').find((l) => l.includes(`.wx-scene-${scene} { background:`) && !l.includes('.dark'));
    assert.ok(line, `${scene} light gradient exists`);
    assert.doesNotMatch(line!, /#fff\b|#ffd9a0|#ffb27a|#dfe9f2/,
      `${scene} must not mix toward white/cream (white text was ~1.6-2.7:1)`);
    assert.match(line!, /color-mix\(in srgb, var\(--primary\)/, `${scene} stays theme-shade`);
  }
  assert.match(css, /\.wx-scene-sky::after \{[^}]*z-index: 1;[^}]*rgba\(0,0,0,\.28\)[^}]*rgba\(0,0,0,\.22\)/,
    'scrim above the cloud layers but light enough that sky/clouds stay visible (2026-12-20 restore)');
  assert.match(card, /absolute inset-0 z-0 overflow-hidden/,
    'scene stacking context keeps the scrim under the card text');
});

// --- race name FORCED exact «بودا», 44px targets, widget corners -------
check('race name forced بودا (no editable field), nav targets 44px, widget rounded', () => {
  assert.match(view, /saveRaceName\(RACE_NAME\)/,
    'join uses the forced board name, no typed name');
  assert.doesNotMatch(view, /placeholder="بودا"/,
    'no editable race-name field remains');
  const bottomNav = readFileSync('src/components/BottomNav.tsx', 'utf8');
  assert.match(bottomNav, /w-full min-h-\[44px\] flex items-center gap-2\.5/,
    'dock long-press menu items are 44px targets');
  assert.doesNotMatch(bottomNav, /w-full h-10 flex items-center gap-2\.5/);
  const header = readFileSync('src/components/Header.tsx', 'utf8');
  assert.equal((header.match(/w-full min-h-\[44px\] flex items-center justify-between/g) || []).length, 2,
    'drawer nav rows + trash row are 44px (drawer list scrolls)');
  assert.doesNotMatch(header, /w-full h-8 flex items-center justify-between/);
  const widget = readFileSync('android/app/src/main/res/layout/widget_prayer_times.xml', 'utf8');
  assert.match(widget, /android:background="@drawable\/widget_prayer_bg"/);
  assert.doesNotMatch(widget, /android:background="#2A0A0A"/, 'no square hardcoded background');
  const bg = readFileSync('android/app/src/main/res/drawable/widget_prayer_bg.xml', 'utf8');
  assert.match(bg, /<corners android:radius="16dp" \/>/);
  assert.match(bg, /<solid android:color="#2A0A0A" \/>/, 'prayer tint preserved');
});

console.log(`\n${n} checks passed`);
