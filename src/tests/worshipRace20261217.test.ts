import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  cairoDateKey, emptyRaceDay, fetchRaceBoard, isFridayKey, normalizeRaceStore,
  patchRaceDay, pushRaceBoard, raceBoardDays, raceDayMax, raceDayScore,
  raceMask, shiftDateKey,
} from '../services/worship/raceTracker';

let n = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn).then(() => { n += 1; console.log(`ok ${n} - ${name}`); });

const full = { p: [1, 1, 2, 1, 1], a: 3, q: 1, t: 1, k: 1, f: 1 };
// 2026-12-18 is a Friday, 2026-12-17 a Thursday.
const FRI = '2026-12-18';
const THU = '2026-12-17';

await check('er4 scoring: 9 normal, 10 Friday, fasting 0, late counts', () => {
  assert.equal(isFridayKey(FRI), true);
  assert.equal(raceDayScore(full, THU), 9);
  assert.equal(raceDayScore(full, FRI), 10);
  assert.equal(raceDayScore({ ...emptyRaceDay(), f: 1 }, FRI), 0);
  assert.equal(raceDayMax(THU), 9);
  assert.equal(raceDayMax(FRI), 10);
});

await check('mask bit order matches er4 board (5 prayers, azkar, quran, tasbih)', () => {
  assert.equal(raceMask(full), 0b111111111);
  assert.equal(raceMask({ ...emptyRaceDay(), p: [1, 0, 0, 0, 0], a: 2 }), (1 << 0) | (1 << 6));
  assert.equal(raceMask(undefined), 0);
});

await check('board days = last 8 Cairo days with Friday kahf only', () => {
  const store = { [FRI]: full, [THU]: full };
  const days = raceBoardDays(store, FRI);
  assert.equal(Object.keys(days).length, 8);
  assert.equal(days[FRI], 10);
  assert.equal(days[THU], 9);
  assert.equal(days[shiftDateKey(FRI, -7)], 0);
});

await check('store sanitizes garbage and patches purely', () => {
  const store = normalizeRaceStore({ [THU]: { p: [9, 1, 'x'], a: 7, q: 5 }, junk: {}, '2026-13-99x': {} });
  assert.deepEqual(store[THU].p, [0, 1, 0, 0, 0]);
  assert.equal(store[THU].a, 3);
  const next = patchRaceDay(store, THU, (d) => ({ ...d, t: 1 }));
  assert.equal(next[THU].t, 1);
  assert.equal(store[THU].t, 0);
});

await check('cairo date key is Cairo, not UTC', () => {
  // 2026-12-17T22:30Z = 2026-12-18 00:30 in Cairo (UTC+2).
  assert.equal(cairoDateKey(new Date('2026-12-17T22:30:00Z')), '2026-12-18');
});

await check('push uses er4 board protocol, no owner, deduped', async () => {
  const calls: Array<{ url: string; body?: string }> = [];
  const fakeFetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), body: init?.body as string });
    return { ok: true, json: async () => ({ players: [], show: true }) } as Response;
  }) as typeof fetch;
  const store = { [cairoDateKey()]: full };
  assert.equal(await pushRaceBoard(store, 'بودا', '', fakeFetch), true);
  assert.equal(await pushRaceBoard(store, 'بودا', '', fakeFetch), true);
  assert.equal(calls.length, 1, 'second identical push deduped');
  const body = JSON.parse(calls[0].body!);
  assert.match(calls[0].url, /er4-race\.er4-mgr\.workers\.dev\/put$/);
  assert.equal(body.name, 'بودا');
  assert.equal(Object.keys(body.days).length, 8);
  assert.equal(body.mask, 0b111111111);
  assert.equal('owner' in body, false);
  assert.ok(body.pid);
  const board = await fetchRaceBoard('بودا', fakeFetch);
  assert.equal(board.show, true);
  assert.match(calls[1].url, /\/board\?pid=/);
});

await check('race lives inside worship page + CSP allows board + widget wired', () => {
  const view = readFileSync('src/components/WorshipView.tsx', 'utf8');
  assert.match(view, /id: 'race'/);
  assert.match(view, /RaceSection/);
  assert.match(view, /سباق العبادة/);
  const vercel = readFileSync('vercel.json', 'utf8');
  assert.match(vercel, /connect-src[^"]*https:\/\/er4-race\.er4-mgr\.workers\.dev/);
  // Idea 6 home widget: native receiver + provider info + data push.
  const manifest = readFileSync('android/app/src/main/AndroidManifest.xml', 'utf8');
  assert.match(manifest, /PrayerTimesWidget/);
  assert.match(manifest, /prayer_times_widget_info/);
  const card = readFileSync('src/components/PrayerHomeCard.tsx', 'utf8');
  assert.match(card, /pushPrayerWidgetData/);
  // No private race key anywhere in the race client.
  const svc = readFileSync('src/services/worship/raceTracker.ts', 'utf8');
  assert.doesNotMatch(svc, /er4-portal|Bearer|RACE_KEY/);
});

console.log(`worshipRace20261217: ${n} checks passed`);
