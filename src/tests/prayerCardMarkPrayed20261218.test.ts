import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  RACE_PRAYER_INDEX, emptyRaceDay, loadRaceStore, patchRaceDay,
  raceDayScore, raceMask, saveRaceStore, toggleRacePrayer,
  type RaceStore,
} from '../services/worship/raceTracker';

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
  assert.match(card, /import \{ Check, ChevronDown, MoonStar \} from 'lucide-react'/);
  assert.match(card, /<Check className="h-4 w-4" strokeWidth=\{3\.5\} \/>/);
  // Filled circle + primary check; text-[var(--primary)] because
  // index.css forces .bg-primary .text-primary to --primary-fg
  // !important (white check on white circle would be invisible).
  assert.match(card, /'border-primary-fg bg-primary-fg text-\[var\(--primary\)\]'/);
  assert.doesNotMatch(card, /bg-primary-fg text-primary'/);
  assert.match(card, /'صليتها', 'Prayed', 'Gebetet'/);
  assert.match(card, /prayedState === 2/, 'late state from tracker is shown');
  assert.match(card, /min-h-\[44px\]/, '44px tap target');
});

check('card: same store + save + race-board push as WorshipView.applyRace', () => {
  assert.match(card, /toggleRacePrayer\(loadRaceStore\(\), cairoDateKey\(\), prayerName\)/);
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

check('card: theme tokens only, no hardcoded colour (light/dark + accents)', () => {
  assert.doesNotMatch(card, /#[0-9a-fA-F]{3,8}\b|rgba?\(|emerald|green-|teal-|lime-|amber-|yellow-|gold/i);
  assert.match(card, /bg-primary text-primary-fg/);
});

console.log(`\n${n} checks passed`);
