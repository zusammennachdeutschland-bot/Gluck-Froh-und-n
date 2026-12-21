/**
 * Review23 worship logic (team 8/10, 2026-12-21): settings patch
 * sanitization, real-date keys, save-time normalization, tasbih
 * total invariant, weather cache sanity, race prev-name cleanup.
 * Run: npx tsx src/tests/review23WorshipLogic20261221.test.ts
 * (unwired — integrator adds to package.json)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  getWorshipSettings, updateWorshipSettings,
} from '../services/worship/worshipSettings';
import { computePrayerTimes, cairoDateStr } from '../services/worship/prayerTimes';
import {
  loadRaceStore, normalizeRaceStore, saveRaceStore,
} from '../services/worship/raceTracker';
import { loadTasbih, normalizeTasbih, saveTasbih } from '../services/worship/tasbih';
import { loadAzkarProgress, saveAzkarProgress } from '../services/worship/azkarProgress';
import {
  loadQuranReadingState, saveQuranReadingState,
} from '../services/worship/quranService';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
};
const read = (path: string) => readFileSync(path, 'utf8');
const fakeStorage = () => {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
};

check('settings patch: undefined/invalid keeps current, never defaults', () => {
  updateWorshipSettings({ cityId: 'luxor', adhanEnabled: false, asrMethod: 'hanafi' });
  const after = updateWorshipSettings({
    cityId: undefined, adhanEnabled: undefined, asrMethod: undefined,
  } as never);
  assert.equal(after.cityId, 'luxor');
  assert.equal(after.adhanEnabled, false);
  assert.equal(after.asrMethod, 'hanafi');
  const invalid = updateWorshipSettings({
    cityId: 'الأقصر', adhanEnabled: 'maybe', beforePrayerMinutes: NaN,
  } as never);
  assert.equal(invalid.cityId, 'luxor');
  assert.equal(invalid.adhanEnabled, false);
  assert.equal(invalid.beforePrayerMinutes, getWorshipSettings().beforePrayerMinutes);
  // R23 R28: 'yes' is a valid true spelling, not junk.
  assert.equal(updateWorshipSettings({ adhanEnabled: 'yes' } as never).adhanEnabled, true);
  assert.equal(updateWorshipSettings({ adhanEnabled: false }).adhanEnabled, false);
  // A valid patch still applies.
  assert.equal(updateWorshipSettings({ cityId: 'giza' }).cityId, 'giza');
});

check('prayer times: impossible date falls back, never rolls over', () => {
  assert.equal(computePrayerTimes('2026-02-31').dateStr, cairoDateStr());
  assert.equal(computePrayerTimes('2026-13-01').dateStr, cairoDateStr());
  assert.equal(computePrayerTimes('2026-02-28').dateStr, '2026-02-28');
});

check('race store: impossible day keys dropped, save normalizes', () => {
  const store = normalizeRaceStore({
    '2026-02-31': { p: [1, 1, 1, 1, 1], a: 3, q: 1, t: 1, k: 1, f: 0 },
    '2026-02-28': { p: [1, 9, 2, 0, 0], a: 7, q: 5, t: 0, k: 0, f: 0 },
  });
  assert.deepEqual(Object.keys(store), ['2026-02-28']);
  assert.deepEqual(store['2026-02-28'].p, [1, 0, 2, 0, 0]);
  const storage = fakeStorage();
  saveRaceStore({ '2026-02-31': { p: [1], a: 0, q: 0, t: 0, k: 0, f: 0 } } as never, storage);
  assert.deepEqual(loadRaceStore(storage), {});
});

check('tasbih: total never below round count; save normalizes', () => {
  const today = normalizeTasbih(null).date;
  const state = normalizeTasbih(
    { date: today, phraseId: 'subhanallah', target: 33, count: 33, total: 5 }, today);
  assert.equal(state.total, 33);
  const storage = fakeStorage();
  saveTasbih({ date: today, phraseId: 'bogus', target: 33, count: 40, total: 2 } as never, storage);
  const loaded = loadTasbih(storage, today);
  assert.equal(loaded.phraseId, 'subhanallah');
  assert.equal(loaded.total, 40);
});

check('azkar/quran save: junk clamped before persist + cache', () => {
  const azStorage = fakeStorage();
  const today = loadAzkarProgress(azStorage).date;
  saveAzkarProgress(
    { date: today, morning: { 'm-ayat-al-kursi': 99, bogus: 3 }, evening: {} } as never,
    azStorage);
  assert.deepEqual(loadAzkarProgress(azStorage).morning, { 'm-ayat-al-kursi': 1 });

  const qStorage = fakeStorage();
  saveQuranReadingState(
    { version: 1, lastReadGlobal: 99999, khatmas: -2, daily: { date: '2000-01-01', count: 50 }, updatedAt: null } as never,
    qStorage);
  const reading = loadQuranReadingState(qStorage);
  assert.equal(reading.lastReadGlobal, 6236);
  assert.equal(reading.khatmas, 0);
  assert.equal(reading.daily.count, 0);
});

check('weather cache: future fetchedAt rejected; card shows stale Dexie copy offline', () => {
  const weather = read('src/services/worship/weather.ts');
  assert.match(weather, /parsed\.fetchedAt > Date\.now\(\) \+ 5 \* 60 \* 1000/);
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.match(card, /hydrateCachedWeather\(city\.id\)/);
  assert.match(card, /prev\.fetchedAt >= cached\.fetchedAt \? prev : cached/);
});

check('race: rejoining with same name clears owed prev debt', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.match(view, /prevs\.length === 0 && prevNamesRef\.current\.length > 0/);
  assert.match(view, /saveRacePrevNames\(\[\]\)/);
});

console.log(`review23WorshipLogic: ${passed} passed`);
