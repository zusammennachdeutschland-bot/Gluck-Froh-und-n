import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Team 2 storage batch (2026-12-21): remaining bulky/hot caches move
 * from the essentially-full (~5 MB) localStorage to Dexie/IndexedDB —
 * weather cache, web scheduled notifications, Grain group-learning
 * records, and the downloaded-files registry mirror. Fixture: a
 * near-full localStorage that throws QuotaExceededError on any new
 * bulky write, exactly Abdo's phone condition. Migration must verify
 * by read-back before dropping the legacy copy, deletes must leave
 * tombstones, and a simulated reload must serve the Dexie copy.
 */

const lsStore = new Map<string, string>();
let quotaBytes = Number.POSITIVE_INFINITY;
const lsSize = () => [...lsStore.entries()].reduce((n, [k, v]) => n + k.length + v.length, 0);
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (lsStore.has(k) ? lsStore.get(k)! : null),
  setItem: (k: string, v: string) => {
    const next = lsSize() - (lsStore.get(k)?.length || 0) + String(v).length;
    if (next > quotaBytes) {
      const err: any = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    }
    lsStore.set(k, String(v));
  },
  removeItem: (k: string) => { lsStore.delete(k); },
  clear: () => lsStore.clear(),
  key: (i: number) => [...lsStore.keys()][i] ?? null,
  get length() { return lsStore.size; },
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class {
  constructor(public type: string, public detail?: unknown) {}
};

async function main(): Promise<void> {
  const dexie = await import('../services/dexieCacheDb');
  const idb = new Map<string, unknown>();
  dexie.__setDexieCacheTestStore(idb);

  // --- 1. Migration: read-back verify before dropping legacy copy ---
  lsStore.set('k1', JSON.stringify({ a: [1, 2, 3] }));
  const migrated = await dexie.migrateLocalStorageJsonToDexie('k1');
  assert.equal(migrated.result, 'migrated');
  assert.deepEqual(idb.get('k1'), { a: [1, 2, 3] });
  assert.equal(lsStore.has('k1'), false, 'legacy copy removed only after verified Dexie copy');

  // Dexie wins when both exist; legacy copy dropped.
  idb.set('k2', { fresh: true });
  lsStore.set('k2', JSON.stringify({ stale: true }));
  const already = await dexie.migrateLocalStorageJsonToDexie('k2');
  assert.equal(already.result, 'already-in-dexie');
  assert.deepEqual(already.value, { fresh: true });
  assert.equal(lsStore.has('k2'), false);

  // Corrupt legacy payload is never destroyed on a guess.
  lsStore.set('k3', '{not json');
  const corrupt = await dexie.migrateLocalStorageJsonToDexie('k3');
  assert.equal(corrupt.result, 'kept-legacy');
  assert.equal(lsStore.get('k3'), '{not json');

  // --- 2. Near-full localStorage: Dexie unavailable => legacy kept ---
  dexie.__setDexieCacheTestStore(null);
  dexie.__resetDexieCacheDbForTesting(); // no indexedDB in node
  lsStore.set('k4', JSON.stringify({ keep: 'me' }));
  quotaBytes = lsSize(); // essentially full: any growth throws
  const kept = await dexie.migrateLocalStorageJsonToDexie('k4');
  assert.equal(kept.result, 'kept-legacy', 'no IndexedDB: legacy copy must stay');
  assert.equal(lsStore.has('k4'), true);
  assert.equal(dexie.safeLocalStorageWrite('k5', 'x'.repeat(10_000)), false, 'full store: guarded write returns false, never throws');
  quotaBytes = Number.POSITIVE_INFINITY;
  dexie.__setDexieCacheTestStore(idb);

  // --- 3. Tombstone delete ---
  await dexie.dexieCachePutVerified('k6', { v: 1 });
  assert.equal(await dexie.dexieCacheDeleteWithTombstone('k6'), true);
  assert.equal(idb.has('k6'), false);
  assert.ok((await dexie.dexieCacheTombstoneAtMs('k6')) > 0, 'tombstone row left behind');

  // --- 4. Weather cache: legacy migrates, reload serves Dexie ---
  const weather = await import('../services/worship/weather');
  const { getCityById } = await import('../services/worship/prayerTimes');
  const city = getCityById('giza');
  const legacyWeather = {
    cityId: city.id, temperature: 21, apparentTemperature: 20, humidity: 40,
    windKmh: 10, weatherCode: 0, isDay: true, kind: 'clear-day',
    todayMax: 25, todayMin: 12, fetchedAt: Date.now(),
  };
  lsStore.set(`dl_worship_weather_v1_${city.id}`, JSON.stringify(legacyWeather));
  quotaBytes = lsSize(); // full: migration must free, not write
  const hydrated = await weather.hydrateCachedWeather(city.id);
  assert.equal(hydrated?.temperature, 21);
  assert.equal(lsStore.has(`dl_worship_weather_v1_${city.id}`), false, 'weather legacy copy freed after migration');
  assert.ok(idb.has(`dl_worship_weather_v1_${city.id}`), 'weather now in Dexie');
  assert.equal(weather.readCachedWeather(city.id)?.temperature, 21);
  quotaBytes = Number.POSITIVE_INFINITY;

  // Fresh fetch writes Dexie only, never localStorage.
  const fresh = await weather.fetchWeather(city, (async () => ({
    ok: true,
    json: async () => ({
      current: { temperature_2m: 30, apparent_temperature: 31, relative_humidity_2m: 30, wind_speed_10m: 5, weather_code: 0, is_day: 1 },
      daily: { temperature_2m_max: [33], temperature_2m_min: [18] },
    }),
  })) as any);
  assert.equal(fresh.temperature, 30);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal((idb.get(`dl_worship_weather_v1_${city.id}`) as any)?.temperature, 30);
  assert.equal(lsStore.has(`dl_worship_weather_v1_${city.id}`), false, 'fetch must not refill localStorage');

  // --- 5. Downloaded-files registry: no localStorage mirror ---
  const storageService = await import('../services/storageService');
  assert.equal(storageService.isHeavyStorageKey('gluck_downloaded_files_registry_v1'), true,
    'registry key is IndexedDB-only heavy (no LS mirror from storage.setItem)');
  const downloaded = await import('../services/downloadedFilesService');
  storageService.__setSimulatePrimaryDbForTests(true);
  const record: any = {
    id: 'file_team2', title: 'T', fileName: 't.pdf', category: 'parent_reports',
    subFolder: 'Parent_Reports', fullStoragePath: 'x/t.pdf', actionType: 'download_pdf',
    format: 'pdf', createdAt: new Date().toISOString(), dateStr: '2026-12-21',
    previewDataUrl: `data:image/png;base64,${'A'.repeat(90_000)}`,
  };
  lsStore.set('gluck_downloaded_files_registry_v1', JSON.stringify([record])); // legacy mirror
  quotaBytes = lsSize();
  const saveResult = await downloaded.saveDownloadedFilesRegistry([record]);
  assert.equal(saveResult.saved, true);
  assert.equal(saveResult.quotaDroppedCount, 0, 'full localStorage must not truncate the registry anymore');
  assert.equal(lsStore.has('gluck_downloaded_files_registry_v1'), false, 'legacy mirror freed');
  assert.equal(downloaded.getDownloadedFilesRegistry()[0]?.previewDataUrl?.length, record.previewDataUrl.length,
    'preview survives in IndexedDB/memory, not stripped for localStorage');
  quotaBytes = Number.POSITIVE_INFINITY;
  storageService.__setSimulatePrimaryDbForTests(false);

  // --- 6. Grain group-learning: save lands in Dexie, not localStorage ---
  const grain = await import('../services/grainService');
  grain.__resetGrainGroupLearningForTesting();
  await new Promise((r) => setTimeout(r, 20));
  const saved = grain.saveGrainGroupLearningRecords([{
    id: 'rule_team2', grainRecordingId: 'rec1', lessonId: 'l1', groupId: 'g1',
    studentIds: ['s1'], recordingDate: '2026-12-19', recordingDayOfWeek: 6,
    lessonWeekday: 6, recordingStartTime: '10:00', lessonScheduledStartTime: '10:00',
    recordingDuration: 3600, normalizedTitle: 'x', participantSignatures: [], matchingEvidence: [],
    teacherConfirmed: true, confirmedAt: new Date().toISOString(), ruleEnabled: true,
  } as any]);
  assert.equal(saved.length, 1);
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(Array.isArray(idb.get('glueck_grain_group_learning_records_v1')),
    'group-learning records persisted to Dexie');
  assert.equal(lsStore.has('glueck_grain_group_learning_records_v1'), false,
    'group-learning must not refill localStorage');
  assert.equal(grain.loadGrainGroupLearningRecords()[0]?.id, 'rule_team2');

  // --- 7. Source pins: migrated call sites + honest partials ---
  const notifSrc = readFileSync('src/services/notificationService.ts', 'utf8');
  assert.match(notifSrc, /saveWebScheduledNotifications\(sortedWebBatch\)/);
  assert.match(notifSrc, /dexieCacheDeleteWithTombstone\(WEB_SCHEDULED_NOTIFS_KEY\)/);
  // Load goes through Dexie migration; the only localStorage
  // read is read-back verification of the no-IndexedDB
  // fallback write (sole copy then, must verify).
  assert.match(notifSrc, /migrateLocalStorageJsonToDexie\(WEB_SCHEDULED_NOTIFS_KEY\)/);
  assert.equal((notifSrc.match(/localStorage\.getItem\(WEB_SCHEDULED_NOTIFS_KEY\)/g) || []).length, 1);
  assert.match(notifSrc, /fallbackSaved = localStorage\.getItem\(WEB_SCHEDULED_NOTIFS_KEY\) === serialized/);
  const weatherSrc = readFileSync('src/services/worship/weather.ts', 'utf8');
  assert.doesNotMatch(weatherSrc, /localStorage\?\.setItem\(CACHE_PREFIX/);
  // Boody soul/memory/tasks stay localStorage until Team 1 adopts the
  // Dexie helpers in AiAssistantView/aiAssistant (file ownership).
  const aiViewSrc = readFileSync('src/components/AiAssistantView.tsx', 'utf8');
  assert.match(aiViewSrc, /gluck_assistant_memory/, 'partial pin: Boody memory not migrated by Team 2');

  dexie.__setDexieCacheTestStore(null);
  console.log('storageDexie20261221: all checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
