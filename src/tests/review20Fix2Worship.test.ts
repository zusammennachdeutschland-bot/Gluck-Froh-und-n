/**
 * Review20 FIX2 worship — crossC findings (2 P2 + 10 P3).
 * Army27/28/29/broad items were already covered by the fix-worship
 * batch (diffed item-by-item); this file pins the crossC fixes.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cairoDateKey, emptyRaceDay, mergeRaceBoardIntoStore, normalizeRaceStore,
  raceNameStorageHealthy, raceStorageHealthy, retryPersistRaceStore,
  saveRaceName, saveRaceStore, toggleRacePrayer, validateBoardResponse,
} from '../services/worship/raceTracker';
import {
  emptyAzkarProgress, incrementAzkar, loadAzkarProgress, saveAzkarProgress,
} from '../services/worship/azkarProgress';
import { AZKAR_BY_PERIOD } from '../services/worship/azkarData';
import { emptyTasbih, loadTasbih, saveTasbih } from '../services/worship/tasbih';
import {
  emptyQuranReadingState, loadQuranReadingState, markAyahRead,
  saveQuranReadingState,
} from '../services/worship/quranService';
import { normalizeWorshipSettings } from '../services/worship/worshipSettings';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
let checks = 0;
const check = (name: string, fn: () => void) => {
  fn(); checks += 1; console.log(`ok - ${name}`);
};
const today = cairoDateKey();
const boardWith = (mask: number, days?: Record<string, number>) =>
  validateBoardResponse({
    show: true, me: 'pid1',
    players: [{
      pid: 'pid1', name: 'بودا', today: 9, week: 9, total: 9, seen: 1,
      mask, ...(days ? { days } : {}),
    }],
  });

// P2-2: prayer unmark tombstone survives board mask merge + days fill.
check('P2-2 unmark tombstone: board merge cannot resurrect prayers/azkar/kahf', () => {
  let store = { [today]: { ...emptyRaceDay(), p: [1, 1, 0, 0, 0], a: 3 } };
  store = toggleRacePrayer(store, today, 'fajr')!;
  assert.equal(store[today].p[0], 0);
  assert.ok((store[today].s ?? 0) & 1, 'fajr tombstoned');
  const merged = mergeRaceBoardIntoStore(
    store, boardWith(0b111111111, { [today]: 10 }), 'بودا', today);
  assert.equal(merged[today].p[0], 0, 'mask merge respects tombstone');
  assert.equal(merged[today].p[1], 1);
  // Re-mark clears the tombstone.
  const remarked = toggleRacePrayer(merged, today, 'fajr')!;
  assert.equal(remarked[today].p[0], 1);
  assert.equal((remarked[today].s ?? 0) & 1, 0);
  // Past-day fill skips every tombstoned bit incl. Kahf (bit 9).
  const past = '2026-12-11'; // Friday
  const tomb = {
    [past]: { ...emptyRaceDay(), s: 0b1111111111 },
  };
  const filled = mergeRaceBoardIntoStore(
    tomb, boardWith(0, { [past]: 10 }), 'بودا', today);
  assert.deepEqual(filled[past].p, [0, 0, 0, 0, 0]);
  assert.equal(filled[past].a, 0);
  assert.equal(filled[past].k, 0);
  // Sanitize keeps bits 0-9, drops beyond.
  const norm = normalizeRaceStore({
    [today]: { ...emptyRaceDay(), s: 0b111111111111 },
  });
  assert.equal(norm[today].s, 0b1111111111);
});

// P2-1: Hisn tap never clears; only explicit reset does (+tombstone).
check('P2-1 hisn reset is an explicit event, taps only auto-fill', () => {
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('event?.resetPeriod'), 'reset signal from HisnSection');
  assert.ok(view.includes("{ resetPeriod: period }"));
  assert.ok(view.includes('completedPeriod: period'), 're-complete clears tombstone');
  assert.ok(!view.includes('cur.a & (morning ? 3 : 2)'),
    'old every-tap level-clear removed');
  assert.ok(view.includes('a: d.a & ~bit, s: (d.s ?? 0) | sBit'),
    'reset clears only its bit and tombstones it');
});

// P3-2: split health flags + recovery re-persist.
check('P3-2 name save cannot hide store warning; retry re-persists', () => {
  const mem = new Map<string, string>();
  let quota = true;
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (quota && k.includes('raceTrack')) throw new Error('quota');
      mem.set(k, v);
    },
  };
  const store = { [today]: { ...emptyRaceDay(), p: [1, 0, 0, 0, 0] } };
  assert.equal(saveRaceStore(store, storage), false);
  assert.equal(raceStorageHealthy(), false);
  saveRaceName('بودا', storage); // succeeds — must NOT clear store warning
  assert.equal(raceNameStorageHealthy(), true);
  assert.equal(raceStorageHealthy(), false, 'store still unpersisted');
  assert.equal(retryPersistRaceStore(storage), false, 'still quota');
  quota = false; // user freed space
  assert.equal(retryPersistRaceStore(storage), true, 'recovery re-persists');
  assert.equal(raceStorageHealthy(), true);
  assert.ok(mem.get('gluck.worship.raceTrack.v1')?.includes(today));
});

// P3-5: azkar/tasbih/Quran session caches survive quota + remount.
check('P3-5 quota-failed azkar/tasbih/quran counts survive section switch', () => {
  const quotaStorage = {
    getItem: () => null,
    setItem: () => { throw new Error('quota'); },
  };
  const zikr = AZKAR_BY_PERIOD.morning[0];
  let az = emptyAzkarProgress(today);
  az = incrementAzkar(az, 'morning', zikr.id);
  assert.equal(saveAzkarProgress(az, quotaStorage), false);
  assert.equal(loadAzkarProgress(quotaStorage).morning[zikr.id], 1,
    'azkar session cache');
  const tb = { ...emptyTasbih(today), count: 20, total: 20 };
  assert.equal(saveTasbih(tb, quotaStorage), false);
  assert.equal(loadTasbih(quotaStorage, today).total, 20, 'tasbih session cache');
  const qr = markAyahRead(emptyQuranReadingState());
  assert.equal(saveQuranReadingState(qr, quotaStorage), false);
  assert.equal(loadQuranReadingState(quotaStorage).lastReadGlobal,
    qr.lastReadGlobal, 'quran session cache');
  // External write (raw changed) still wins over the cache.
  const mem = new Map<string, string>();
  const ext = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  saveTasbih({ ...emptyTasbih(today), total: 5 }, ext);
  mem.set('gluck.worship.tasbih.v1',
    JSON.stringify({ ...emptyTasbih(today), total: 9 }));
  assert.equal(loadTasbih(ext, today).total, 9, 'external write wins');
});

// P3-7a: settings snap to UI option lists.
check('P3-7a minute settings snap to select options', () => {
  const n = normalizeWorshipSettings({
    beforePrayerMinutes: 7, azkarIntervalMinutes: 12,
    sahoorMinutesBeforeFajr: 100,
  });
  assert.equal(n.beforePrayerMinutes, 5);
  assert.equal(n.azkarIntervalMinutes, 10);
  assert.equal(n.sahoorMinutesBeforeFajr, 90);
  const exact = normalizeWorshipSettings({
    beforePrayerMinutes: 20, azkarIntervalMinutes: 30,
    sahoorMinutesBeforeFajr: 120,
  });
  assert.deepEqual(
    [exact.beforePrayerMinutes, exact.azkarIntervalMinutes,
      exact.sahoorMinutesBeforeFajr],
    [20, 30, 120]);
});

// Remaining crossC P3s are UI-structural; pin them in source.
check('P3-1/3/4/6/8/9/10 structural fixes present', () => {
  const view = read('src/components/WorshipView.tsx');
  const card = read('src/components/PrayerHomeCard.tsx');
  // P3-1 banners seeded from health; card logic-only seed + retry.
  assert.ok(view.includes('useState(\n    () => !retryPersistRaceStore())'));
  assert.ok(view.includes('() => !worshipSettingsStorageHealthy()'));
  assert.ok(card.includes('retryPersistRaceStore() ?'));
  assert.ok(card.includes('if (expanded && retryPersistRaceStore())'));
  // P3-3 speakingId cleared on category switch.
  assert.ok(view.includes('setSpeakingId(null);\n  }, [categoryId]);'));
  // P3-4 session staleness captured before assignment.
  assert.ok(view.includes('const sessionStale = sessionDayRef.current !== today;'));
  assert.ok(view.includes('sessionStale ? 0 : (sessionCounts[id] ?? 0)'));
  // P3-6 rank column grows past 99; truncated name has title.
  assert.ok(view.includes('min-w-[24px]'));
  assert.ok(view.includes('<span title={p.name}'));
  // P3-8 eight chips, no tracker midnight remount, selection kept.
  assert.ok(view.includes('Array.from({ length: 8 }'));
  assert.ok(!view.includes('<TrackerSection\n          key={todayKey}'));
  assert.ok(view.includes('prevTodayRef'));
  // P3-9 mark-read blocked without a displayed verse.
  assert.ok(view.includes('if (!verse) return;'));
  assert.ok(!view.includes('if (!verse && !verseError) return;'));
  // P3-10 tasbih reset hint + race Enter/confirm-clear.
  assert.ok(view.includes('تغيير الذكر أو الهدف بيبدأ عدّ الجولة من صفر'));
  // Team36: editable race-name field is gone (forced «بودا»);
  // exit copy is the honest local-exit confirm.
  assert.ok(view.includes('اسمك في اللوحة (ثابت)'));
  assert.ok(view.includes('اخرج من السباق'));
  // P3-7b/c settings neighbours.
  const settings = read('src/services/worship/worshipSettings.ts');
  assert.ok(settings.includes('snapToOptions'));
  assert.ok(settings.includes('corrupt stored settings silently became'));
  assert.ok(settings.includes("event.newValue !== null"));
});

console.log(`review20Fix2Worship: ${checks} checks passed`);
