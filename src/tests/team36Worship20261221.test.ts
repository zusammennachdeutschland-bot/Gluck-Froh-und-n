/**
 * Team 36/40 worship prayer/tracker/race/azkar logic (2026-12-21).
 * Race name stays forced «بودا». Run:
 * npx tsx src/tests/team36Worship20261221.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  addDaysToDateStr, cairoDateStr, cairoInstant, cairoMinutesOfDay,
  computePrayerTimes, formatPrayerTime24, getHijriDate, isRealDateStr,
} from '../services/worship/prayerTimes';
import {
  RACE_NAME, cairoDateKey, emptyRaceDay, forceRaceName, loadRaceName,
  loadRacePrevNames, mergeRaceBoardIntoStore, patchRaceDay, raceBoardDays,
  raceDayScore, raceMask, sanitizeRacePrevNames, saveRacePrevNames,
  shiftDateKey, toggleRacePrayer, validateBoardResponse,
} from '../services/worship/raceTracker';
import {
  azkarCompletion, azkarCount, emptyAzkarProgress, incrementAzkar,
  localDateKey, saveAzkarProgress, setAzkarCount,
} from '../services/worship/azkarProgress';
import {
  emptyTasbih, saveTasbih, setTasbihPhrase, setTasbihTarget, tapTasbih,
} from '../services/worship/tasbih';
import {
  normalizeWorshipSettings, setQuietForMinutes,
} from '../services/worship/worshipSettings';
import {
  isWorshipNotificationId, planWorshipNotifications, worshipNotificationId,
} from '../services/worship/worshipNotifications';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn(); passed += 1; console.log(`  ✓ ${name}`);
};
const fakeStorage = (seed: Record<string, string> = {}) => {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
  };
};
const today = cairoDateKey();

check('prayer date helpers: junk/impossible dates never throw or roll over', () => {
  assert.equal(isRealDateStr('2026-02-31'), false);
  assert.equal(isRealDateStr('2026-02-28'), true);
  assert.equal(addDaysToDateStr('junk', 1), addDaysToDateStr(cairoDateStr(), 1));
  assert.equal(addDaysToDateStr('2026-02-31', 0), cairoDateStr());
  assert.equal(addDaysToDateStr('2026-12-21', NaN), '2026-12-21');
  assert.ok(Number.isFinite(cairoInstant('junk', NaN).getTime()));
  assert.equal(cairoMinutesOfDay(new Date(NaN)), 0);
  assert.equal(formatPrayerTime24(new Date(NaN)), '00:00');
  assert.deepEqual(getHijriDate(new Date(NaN)), getHijriDate());
});

check('prayer times: extreme explicit coords fall back, never Invalid Date', () => {
  const day = computePrayerTimes('2026-06-21', { latitude: 90, longitude: 0 });
  for (const t of Object.values(day.times)) assert.ok(Number.isFinite(t.getTime()));
  assert.equal(day.latitude, day.city.latitude);
});

check('race date/score/mask: corrupt input never crashes a render', () => {
  assert.equal(cairoDateKey(new Date(NaN)), today);
  assert.equal(shiftDateKey('junk', NaN), today);
  assert.equal(shiftDateKey('2026-02-31', 0), today);
  assert.equal(raceDayScore({ p: 'x', a: NaN } as never, today), 0);
  assert.equal(raceMask({ p: null, a: NaN } as never), 0);
  assert.equal(raceDayScore({ ...emptyRaceDay(), p: [3, 1, 2, 0, 0] }, today), 2);
  assert.deepEqual(Object.keys(raceBoardDays({}, 'junk')).length, 8);
});

check('patch/toggle: impossible or future day is not a fake success', () => {
  const store = {};
  assert.equal(patchRaceDay(store, '2026-02-31', (d) => ({ ...d, q: 1 })), store);
  assert.equal(toggleRacePrayer({}, '2026-02-31', 'fajr'), null);
  assert.equal(toggleRacePrayer({}, '2099-01-01', 'fajr'), null);
  // Unmarking a legacy future mark still works.
  const legacy = { '2099-01-01': { ...emptyRaceDay(), p: [1, 0, 0, 0, 0] } };
  assert.equal(toggleRacePrayer(legacy, '2099-01-01', 'fajr')!['2099-01-01'].p[0], 0);
  assert.equal(toggleRacePrayer({}, today, 'sunrise'), null);
});

check('race name forced بودا; prev cleanups sanitized, long legacy kept whole', () => {
  assert.equal(RACE_NAME, 'بودا');
  assert.equal(forceRaceName('anything'), 'بودا');
  assert.equal(forceRaceName('  '), '');
  assert.deepEqual(
    sanitizeRacePrevNames(['', 'بودا', 'بودا', 123, '  old name  ', 'old name']),
    ['بودا', 'old name']);
  const st = fakeStorage();
  saveRacePrevNames(['', 'x', 'x', 7] as never, st);
  assert.deepEqual(loadRacePrevNames(st), ['x']);
  const long = 'A'.repeat(30);
  const st2 = fakeStorage({ 'gluck.worship.raceName.v1': long });
  assert.equal(loadRaceName(st2), 'بودا');
  assert.deepEqual(loadRacePrevNames(st2), [long]);
});

check('board validate: real dates only, dup pid keeps mask/days, my row survives cap', () => {
  const v = validateBoardResponse({
    me: 'a',
    players: [
      { pid: 'a', name: 'بودا', today: 9, week: 9, total: 9, mask: 511, days: { [today]: 9, '2026-02-31': 9 } },
      { pid: 'a', name: 'بودا', today: 0, week: 0, total: 10 },
    ],
  });
  assert.equal(v.players.length, 1);
  assert.equal(v.players[0].today, 9);
  assert.equal(v.players[0].total, 10);
  assert.equal(v.players[0].mask, 511);
  assert.deepEqual(v.players[0].days, { [today]: 9 });
  const crowd = Array.from({ length: 300 }, (_, i) => ({
    pid: `p${i}`, name: `n${i}`, today: 0, week: 0, total: 1000 - i,
  }));
  crowd.push({ pid: 'me1', name: 'بودا', today: 5, week: 5, total: 1 });
  const capped = validateBoardResponse({ me: 'me1', players: crowd });
  assert.ok(capped.players.some((p) => p.pid === 'me1'));
  assert.ok(capped.players.length <= 201);
});

check('board merge: exited merges nothing; board score preserved (F3)', () => {
  const board = {
    show: true, me: 'a',
    players: [{ pid: 'a', name: '', today: 9, week: 9, total: 9, seen: Date.now(), mask: 511 }],
  };
  assert.deepEqual(mergeRaceBoardIntoStore({}, board as never, '', today), {});
  const noon = cairoInstant(today, 12 * 60);
  const merged = mergeRaceBoardIntoStore({}, {
    show: true, me: 'a',
    players: [{ pid: 'a', name: 'بودا', today: 9, week: 9, total: 9, seen: Date.now(), mask: 511 }],
  }, 'بودا', today, { now: noon });
  assert.equal(raceDayScore(merged[today], today), 9);
  // Past day fill is unrestricted.
  const yesterday = shiftDateKey(today, -1);
  const past = mergeRaceBoardIntoStore({}, {
    show: true, me: 'a',
    players: [{ pid: 'a', name: 'بودا', today: 0, week: 9, total: 9, seen: Date.now(), days: { [yesterday]: 9 } }],
  }, 'بودا', today, { now: noon });
  assert.equal(raceDayScore(past[yesterday], yesterday), 9);
});

check('azkar: corrupt counts clamped, NaN set is no-op, impossible save date healed', () => {
  assert.equal(localDateKey(new Date(NaN)), today);
  const corrupt = { date: today, morning: { 'm-ayat-al-kursi': -5 }, evening: {} } as never;
  assert.equal(azkarCount(corrupt, 'morning', 'm-ayat-al-kursi'), 0);
  assert.equal(azkarCompletion(corrupt, 'morning').completedRepeats, 0);
  const base = setAzkarCount(emptyAzkarProgress(today), 'morning', 'm-ayat-al-kursi', 1);
  assert.equal(setAzkarCount(base, 'morning', 'm-ayat-al-kursi', NaN), base);
  const nanCount = { date: today, morning: { 'm-ayat-al-kursi': NaN }, evening: {} } as never;
  assert.equal(azkarCount(incrementAzkar(nanCount, 'morning', 'm-ayat-al-kursi'),
    'morning', 'm-ayat-al-kursi'), 1);
  const st = fakeStorage();
  saveAzkarProgress({ date: '2026-02-31', morning: {}, evening: {} }, st);
  assert.equal(JSON.parse(st.map.get('gluck.worship.azkarProgress.v1')!).date, today);
});

check('tasbih: corrupt tap normalized; unknown phrase/target is a no-op', () => {
  const tapped = tapTasbih({ date: today, phraseId: 'x', target: 7, count: NaN, total: NaN } as never);
  assert.equal(tapped.state.count, 1);
  assert.equal(tapped.state.total, 1);
  const st = { ...emptyTasbih(today, 'salawat', 100), count: 50, total: 50 };
  assert.equal(setTasbihPhrase(st, 'junk'), st);
  assert.equal(setTasbihTarget(st, 7 as never), st);
  const store = fakeStorage();
  saveTasbih({ ...st, date: '2026-02-31' }, store);
  assert.equal(JSON.parse(store.map.get('gluck.worship.tasbih.v1')!).date, today);
});

check('settings: quiet cannot suppress azkar for years', () => {
  const capped = normalizeWorshipSettings({
    quietUntil: Date.now() + 100 * 365 * 86400000,
  }).quietUntil;
  assert.ok(capped <= Date.now() + 7 * 24 * 60 * 60000 + 1000);
  const now = new Date();
  assert.ok(setQuietForMinutes(Infinity, now).quietUntil > now.getTime());
  assert.ok(setQuietForMinutes(999999, now).quietUntil
    <= now.getTime() + 1440 * 60000);
});

check('notifications: ids always in band; invalid now still plans', () => {
  assert.ok(isWorshipNotificationId(worshipNotificationId('adhan', 'junk', 999999)));
  assert.ok(isWorshipNotificationId(worshipNotificationId('azkar', '2026-12-21', 1440)));
  assert.notEqual(
    worshipNotificationId('azkar', '2026-12-21', 1440),
    worshipNotificationId('azkar', '2026-12-22', 0));
  assert.ok(planWorshipNotifications({}, new Date(NaN)).length > 0);
});

check('wiring: card guard, fresh-day credit, Boody guards + tasbih race bit', () => {
  const card = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
  assert.ok(card.includes('{ now, options: opts }'));
  const view = readFileSync('src/components/WorshipView.tsx', 'utf8');
  assert.ok(view.includes('const dayKey = cairoDateKey();'));
  const boody = readFileSync('src/utils/boodyParity.ts', 'utf8');
  assert.ok(boody.includes("a.item === 'kahf' && a.state !== 'off' && !isFridayKey(dayKey)"));
  assert.ok(boody.includes('isRealDateStr(dayKey)'));
  assert.ok(boody.includes('tasbihFeedsRace(st)'));
  assert.ok(boody.includes('EGYPTIAN_CITIES.some(c => c.id === a.cityId)'));
});

console.log(`team36Worship20261221: ${passed} checks passed`);
