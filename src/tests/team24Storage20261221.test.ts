import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Team 24/40 storage (2026-12-21): localStorage/Dexie/full guards.
 * AST audit of src (non-test): 132 setItem / 153 getItem / 70
 * removeItem guarded, exactly 3 unguarded (SmartBackupCenter mount
 * getItem, AppContext wipe removeItem, AppContext cleanup-gate
 * getItem) — all fixed below. Plus: Dexie migration ignored delete
 * tombstones (cancelled notifications / deleted Grain rules
 * resurrected when a removal failed), verified rewrites never
 * cleared tombstones, auxiliary IndexedDBs + Cache Storage survived
 * wipes, lesson-reminder sessionStorage getItem aborted every tick
 * when blocked, and storage.clear() restored preserved OTA keys
 * fire-and-forget.
 */

const lsStore = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (lsStore.has(k) ? lsStore.get(k)! : null),
  setItem: (k: string, v: string) => { lsStore.set(k, String(v)); },
  removeItem: (k: string) => { lsStore.delete(k); },
  clear: () => lsStore.clear(),
  key: (i: number) => [...lsStore.keys()][i] ?? null,
  get length() { return lsStore.size; },
};

async function main(): Promise<void> {
  const dexie = await import('../services/dexieCacheDb');
  const idb = new Map<string, unknown>();
  dexie.__setDexieCacheTestStore(idb);

  // 1. Tombstone vs leftover legacy copy: delete whose localStorage
  // removal failed must NOT resurrect via migration.
  await dexie.dexieCachePutVerified('notifs', [{ id: 1 }]);
  await dexie.dexieCacheDeleteWithTombstone('notifs');
  lsStore.set('notifs', JSON.stringify([{ id: 1 }])); // removal had failed
  const tomb = await dexie.migrateLocalStorageJsonToDexie('notifs');
  assert.equal(tomb.result, 'tombstoned');
  assert.equal(tomb.value, null);
  assert.equal(lsStore.has('notifs'), false, 'leftover legacy copy removed');
  assert.equal(idb.has('notifs'), false);

  // 2. Tombstone vs Dexie row whose delete failed: row is eaten too.
  idb.set('rules', [{ id: 'r1' }]);
  await dexie.dexieCacheTombstone('rules');
  const tomb2 = await dexie.migrateLocalStorageJsonToDexie('rules');
  assert.equal(tomb2.result, 'tombstoned');
  assert.equal(idb.has('rules'), false, 'pre-delete Dexie row removed');

  // 3. Verified rewrite after delete clears the tombstone and wins.
  assert.equal(await dexie.dexieCachePutVerified('notifs', [{ id: 2 }]), true);
  assert.equal(await dexie.dexieCacheTombstoneAtMs('notifs'), 0, 'rewrite clears tombstone');
  const alive = await dexie.migrateLocalStorageJsonToDexie('notifs');
  assert.equal(alive.result, 'already-in-dexie');
  assert.deepEqual(alive.value, [{ id: 2 }]);

  // 4. Fallback-writer contract: clear tombstone after local write,
  // then migration imports the newer legacy copy instead of eating it.
  await dexie.dexieCacheDeleteWithTombstone('notifs');
  lsStore.set('notifs', JSON.stringify([{ id: 3 }]));
  await dexie.dexieCacheClearTombstone('notifs');
  const imported = await dexie.migrateLocalStorageJsonToDexie('notifs');
  assert.equal(imported.result, 'migrated');
  assert.deepEqual(imported.value, [{ id: 3 }]);

  // 5. Uncloneable values degrade, never throw (test-store parity
  // with real IndexedDB failure handling).
  assert.equal(await dexie.dexieCachePut('fn', () => 1), false);
  idb.set('fn2', () => 1);
  assert.equal(await dexie.dexieCacheGet('fn2'), null);

  // 6. Auxiliary DB list covers both non-storage.clear() databases.
  assert.deepEqual([...dexie.AUXILIARY_INDEXED_DB_NAMES],
    ['glueck_lernstudio_page_images_v1', 'gluck-worship-quran']);
  assert.deepEqual(await dexie.deleteAuxiliaryIndexedDbs(), [],
    'no IndexedDB in node: nothing to delete, no throw');
  dexie.__setDexieCacheTestStore(null);

  // 7. Structural pins for the guarded call sites + wipe completeness.
  const smart = readFileSync('src/components/SmartBackupCenter.tsx', 'utf8');
  assert.match(smart, /try \{ rp = localStorage\.getItem\('dl_restore_point_snapshot'\); \} catch/);
  const app = readFileSync('src/context/AppContext.tsx', 'utf8');
  assert.match(app, /try \{ localStorage\.removeItem\('dl_setup_completed'\); \} catch/);
  assert.match(app, /try \{ lastCleanDate = localStorage\.getItem\(LAST_CLEANUP_DATE_KEY\); \} catch/);
  assert.match(app, /deleteAuxiliaryIndexedDbs\(\)/);
  assert.doesNotMatch(app, /^\s+localStorage\.removeItem\('dl_setup_completed'\);$/m);
  const reminders = readFileSync('src/hooks/useLessonReminders.ts', 'utf8');
  assert.doesNotMatch(reminders, /const isNotified = sessionStorage\.getItem/);
  assert.match(reminders, /memoryClaimedRef/);
  const cloud = readFileSync('src/shared/firebaseCloudSync.ts', 'utf8');
  assert.match(cloud, /'glueck_lernstudio_page_images_v1', 'gluck-worship-quran'/);
  assert.match(cloud, /caches\.keys\(\)/);
  const notif = readFileSync('src/services/notificationService.ts', 'utf8');
  assert.match(notif, /dexieCacheClearTombstone\(WEB_SCHEDULED_NOTIFS_KEY\)/);
  const grain = readFileSync('src/services/grainService.ts', 'utf8');
  assert.match(grain, /dexieCacheClearTombstone\(GRAIN_GROUP_LEARNING_STORAGE_KEY\)/);
  const storage = readFileSync('src/services/storageService.ts', 'utf8');
  assert.match(storage, /preservedRestoreFailures/);
  assert.match(storage, /if \(localStorage\.getItem\(k\) !== v\) preservedRestoreFailures\.push\(k\)/);

  console.log('team24Storage20261221: all checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
