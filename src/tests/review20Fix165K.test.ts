/**
 * Review20 Fix165 team K — final-review teams 16/17/18 (worship
 * prayer/race, Quran/azkar/tasbih, native notifications/widget).
 * Behavioral where possible; native Java asserted structurally
 * (uncompiled here — APK + device confirmation owed).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cairoDateKey, emptyRaceDay, pushRaceBoardMerged, shiftDateKey,
  validateBoardResponse, type RaceStore,
} from '../services/worship/raceTracker';
import {
  QURAN_CACHE_TTL_MS, fetchSurahAyahs, wrapQuranCacheEntry,
} from '../services/worship/quranService';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(rootDir, rel), 'utf8');
let checks = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn).then(() => { checks += 1; console.log(`ok - ${name}`); });

const today = cairoDateKey();
const yesterday = shiftDateKey(today, -1);

// --- team16 P3: seen clamp + days cap -------------------------------------
await check('16-P3 board validation clamps seen, caps days', () => {
  const hugeDays: Record<string, number> = {};
  for (let i = 0; i < 40; i++) hugeDays[shiftDateKey(today, -i)] = 5;
  const board = validateBoardResponse({
    show: true,
    players: [
      { pid: 'a', name: 'بودا', today: 1, week: 1, total: 1, seen: 1e20, days: hugeDays },
      { pid: 'b', name: 'عماد', today: 1, week: 1, total: 1, seen: -5 },
      { pid: 'c', name: 'x', today: 1, week: 1, total: 1, seen: Date.now() + 86400000 },
      { pid: 'd', name: 'y', today: 1, week: 1, total: 1, seen: Date.now() },
    ],
  });
  const byPid = Object.fromEntries(board.players.map((p) => [p.pid, p]));
  assert.equal(byPid.a.seen, 0, 'huge seen -> 0, no RangeError in render');
  assert.equal(byPid.b.seen, 0, 'negative seen -> 0');
  assert.equal(byPid.c.seen, 0, 'far-future seen -> 0');
  assert.ok(byPid.d.seen > 0, 'sane seen kept');
  // cairoDateKey must not throw for any validated seen.
  for (const p of board.players) {
    if (p.seen > 0) assert.ok(cairoDateKey(new Date(p.seen)));
  }
  const kept = Object.keys(byPid.a.days ?? {});
  assert.equal(kept.length, 16, 'days capped to newest 16');
  assert.ok(kept.includes(today) && !kept.includes(shiftDateKey(today, -39)));
});

// --- team16 P2: merged push never lowers the board -------------------------
await check('16-P2 pushRaceBoardMerged pushes superset, adopts merged', async () => {
  const name = 'بودا'; // forced race name (team36 pin fix)
  const posts: Array<Record<string, any>> = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (String(url).includes('board?')) {
      return {
        ok: true,
        json: async () => ({
          show: true,
          players: [{
            pid: 'other-device', name, today: 5, week: 12, total: 12,
            seen: Date.now(), mask: 0b0011111,
            days: { [today]: 5, [yesterday]: 7 },
          }],
        }),
      };
    }
    posts.push(JSON.parse(String(init?.body)));
    return { ok: true, json: async () => ({}) };
  }) as unknown as typeof fetch;
  // Stale PC store: only Fajr today, nothing yesterday.
  const stale: RaceStore = { [today]: { ...emptyRaceDay(), p: [1, 0, 0, 0, 0] } };
  let adopted: RaceStore | null = null;
  const ok = await pushRaceBoardMerged(() => stale, name, {
    fetchFn, onMerged: (m) => { adopted = m; },
  });
  assert.equal(ok, true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].days[today], 5, 'board today score preserved, not zeroed to 1');
  assert.equal(posts[0].days[yesterday], 7, 'board yesterday preserved');
  assert.ok(adopted, 'merged superset adopted locally');
  assert.deepEqual((adopted as unknown as RaceStore)[today].p, [1, 1, 1, 1, 1]);
});

await check('16-P2 board fetch failure skips the push entirely', async () => {
  let posts = 0;
  const fetchFn = (async (url: string) => {
    if (String(url).includes('board?')) throw new Error('offline');
    posts += 1;
    return { ok: true, json: async () => ({}) };
  }) as unknown as typeof fetch;
  const ok = await pushRaceBoardMerged(
    () => ({ [today]: emptyRaceDay() }), 'بودا', { fetchFn });
  assert.equal(ok, false);
  assert.equal(posts, 0, 'no blind push that could lower the board');
});

await check('16-P3 tap during fetch is not regressed (getter re-read)', async () => {
  const name = 'بودا';
  const posts: Array<Record<string, any>> = [];
  let releaseBoard: (() => void) | null = null;
  const fetchFn = (async (url: string, init?: RequestInit) => {
    if (String(url).includes('board?')) {
      await new Promise<void>((r) => { releaseBoard = r; });
      return {
        ok: true,
        json: async () => ({
          show: true,
          players: [{
            pid: 'p', name, today: 1, week: 1, total: 1,
            seen: Date.now(), mask: 0b0000001, days: { [today]: 1 },
          }],
        }),
      };
    }
    posts.push(JSON.parse(String(init?.body)));
    return { ok: true, json: async () => ({}) };
  }) as unknown as typeof fetch;
  // Store at sync/tap start: Fajr only. During the fetch a newer
  // tap adds Dhuhr+Asr (score 3) — the push must carry 3, not 1.
  let latest: RaceStore = { [today]: { ...emptyRaceDay(), p: [1, 0, 0, 0, 0] } };
  const pending = pushRaceBoardMerged(() => latest, name, { fetchFn });
  latest = { [today]: { ...emptyRaceDay(), p: [1, 1, 1, 0, 0] } };
  releaseBoard!();
  assert.equal(await pending, true);
  assert.equal(posts[0].days[today], 3, 'newer tap survives the in-flight sync push');
});

// --- team17 P3-3: malformed 200 falls back to expired cache ----------------
await check('17-P3-3 malformed 200 serves expired cache, not an error', async () => {
  const ayahs = [1, 2, 3, 4].map((n) => ({
    number: 6221 + n, numberInSurah: n, text: `آية ${n}`,
  }));
  const staleEntry = wrapQuranCacheEntry(
    { data: { number: 112, ayahs } }, Date.now() - QURAN_CACHE_TTL_MS - 1000);
  const cache = { get: async () => staleEntry, set: async () => undefined };
  const res = await fetchSurahAyahs(112, {
    cache,
    fetchFn: (async () => ({
      ok: true, json: async () => ({ data: { number: 999, ayahs: 'junk' } }),
    })) as unknown as typeof fetch,
  });
  assert.equal(res.source, 'cache');
  assert.equal(res.ayahs.length, 4);
});

// --- source pins: card/view wiring -----------------------------------------
await check('16/17 wiring: merged push, fresh transitions, no remount, pending audio', () => {
  const card = read('src/components/PrayerHomeCard.tsx');
  assert.ok(card.includes('pushRaceBoardMerged(() => loadRaceStore(), name'),
    'card fetch-merges before push');
  assert.ok(!card.includes('pushRaceBoard(nextStore'),
    'card blind push is back');
  const view = read('src/components/WorshipView.tsx');
  assert.ok(view.includes('pushRaceBoardMerged(() => raceStoreRef.current, name'),
    'applyRace fetch-merges before push');
  assert.ok(view.includes('mergeRaceBoardIntoStore(latest, before'),
    'sync merges into latest store');
  assert.ok(view.includes('pushRaceBoard(storeRef.current, who'),
    'sync pushes latest store at call time');
  // 17 P3-1 fresh transitions + storage listeners.
  for (const pin of [
    'const base = loadAzkarProgress();',
    'tapTasbih(normalizeTasbih(loadTasbih()))',
    'const fresh = loadQuranReadingState();',
    'AZKAR_PROGRESS_STORAGE_KEY', 'TASBIH_STORAGE_KEY',
    'QURAN_READING_STORAGE_KEY',
  ]) assert.ok(view.includes(pin), `missing fresh-transition pin: ${pin}`);
  // 17 P3-2 no midnight remount.
  assert.ok(!/<(Hisn|Quran|Tasbih)Section\s+key=/.test(view), 'midnight remount is back');
  assert.ok((view.match(/todayKey=\{todayKey\}/g) ?? []).length >= 3,
    'sections receive todayKey for counter-only reset');
  // 17 P3-4 pending audio cancel.
  assert.ok(view.includes('audioPending'), 'pending audio state missing');
  assert.ok(view.includes('(playing || audioPending) && playingGlobal === global'),
    'pending play cannot be cancelled');
});

// --- team18 native pins ------------------------------------------------------
await check('18 native: CE resurrection, mid-loop preserve, dead overlay removed', () => {
  const java = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(java.includes('KEY_MIGRATED'), 'DE migration marker missing');
  assert.ok(java.includes('isUserUnlocked'), 'CE read must wait for unlock');
  assert.ok(java.includes('ce.edit().remove(KEY_ALARMS).remove(KEY_WIDGET)'),
    'CE originals must be deleted after migration');
  assert.ok(java.includes('removeCeKey(getContext(), KEY_ALARMS)'),
    'cancel must remove CE copy');
  assert.ok(java.includes('removeCeKey(getContext(), KEY_WIDGET)'),
    'widget clear must remove CE copy');
  assert.ok(java.includes('if (failed) return scheduled;'),
    'mid-loop failure must skip stale-cancel');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(!manifest.includes(
    'uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW"'),
  'dead overlay permission still declared');
  const liveTimer = read('android/app/src/main/java/com/glueck/app/LiveTimerPlugin.java');
  assert.ok(!liveTimer.includes('canDrawOverlays'), 'dead overlay check remains');
  assert.ok(!liveTimer.includes('checkOverlayPermission'));
  const notifSettings = read('src/components/NotificationSettingsSection.tsx');
  assert.ok(!notifSettings.includes('overlayGranted'), 'dead overlay state remains');
  const notifService = read('src/services/notificationService.ts');
  assert.ok(!notifService.includes('checkOverlayPermission'),
    'dead overlay stub remains');
});

console.log(`\nreview20Fix165K: ${checks} checks passed`);
