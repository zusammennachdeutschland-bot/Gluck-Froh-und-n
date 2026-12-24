import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  storage,
  __setSimulatePrimaryDbForTests
} from '../services/storageService';
import {
  migrateFromLocalStorageToIndexedDB,
  quarantineKeyFor,
  MIGRATION_FAILED_KEYS_KEY
} from '../services/migrationService';

// M14 (review 2026-12-06): migration silently dropped corrupted data and
// never retried (JSON parse failure -> console.warn + skip, then
// dl_migrated_v2 = true), and only 17 keys were migrated — certificates,
// finance collections, HOD records, notification settings and lernstudio
// sets stayed localStorage-only.

const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryLocalStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryLocalStorage.delete(k);
  },
  clear: () => {
    memoryLocalStorage.clear();
  },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() {
    return memoryLocalStorage.size;
  }
};
(globalThis as any).window = globalThis;

__setSimulatePrimaryDbForTests(true);

/**
 * migrate() awaits each debounced storage.setItem (250 ms each) — run it
 * with a background flusher so the test does not take ~8 s per run.
 */
async function runMigrationFast(): Promise<void> {
  let done = false;
  let error: unknown = null;
  const p = migrateFromLocalStorageToIndexedDB()
    .then(() => {
      done = true;
    })
    .catch((e) => {
      error = e;
      done = true;
    });
  while (!done) {
    await storage.flushPendingWrites();
    await new Promise((r) => setTimeout(r, 5));
  }
  await p;
  if (error) throw error;
}

async function runTests() {
  console.log('--- Running Migration Service (M14) Tests ---');

  // Seed: one corrupt value + the previously-unmigrated collections.
  memoryLocalStorage.set('dl_groups', JSON.stringify([{ id: 'g1', name: 'Group 1' }]));
  memoryLocalStorage.set('dl_payments', '{bad json — corrupted');
  memoryLocalStorage.set('dl_certificates', JSON.stringify([{ id: 'c1' }]));
  memoryLocalStorage.set('dl_finance_transactions', JSON.stringify([{ id: 'tx1', amount: 100 }]));
  memoryLocalStorage.set('hod_german_students', JSON.stringify([{ id: 'h1' }]));
  memoryLocalStorage.set('dl_notification_settings', JSON.stringify({ masterEnabled: true }));
  memoryLocalStorage.set('dl_lernstudio_sets', JSON.stringify([{ id: 'set1' }]));

  // M14-01: corrupt value is quarantined (raw bytes kept), migration is NOT
  // marked complete, and the failed key is recorded for retry.
  await runMigrationFast();
  assert.equal(
    await storage.getItem(quarantineKeyFor('dl_payments')),
    '{bad json — corrupted',
    'M14-01: the corrupted raw value is preserved under a quarantine key'
  );
  assert.equal(
    await storage.getItem('dl_migrated_v2'),
    null,
    'M14-01: migration is NOT marked complete while a key failed'
  );
  assert.deepEqual(
    await storage.getItem(MIGRATION_FAILED_KEYS_KEY),
    ['dl_payments'],
    'M14-01: the failed key is recorded'
  );
  assert.deepEqual(
    await storage.getItem('dl_groups'),
    [{ id: 'g1', name: 'Group 1' }],
    'M14-01: clean keys still migrate'
  );
  console.log('✓ M14-01 corrupt value quarantined, migration left incomplete for retry');

  // M14-02: the previously-unmigrated collections now migrate.
  assert.deepEqual(
    await storage.getItem('dl_certificates'),
    [{ id: 'c1' }],
    'M14-02: certificates migrate'
  );
  assert.deepEqual(
    await storage.getItem('dl_finance_transactions'),
    [{ id: 'tx1', amount: 100 }],
    'M14-02: finance collections migrate'
  );
  assert.deepEqual(
    await storage.getItem('hod_german_students'),
    [{ id: 'h1' }],
    'M14-02: HOD records migrate'
  );
  assert.deepEqual(
    await storage.getItem('dl_notification_settings'),
    { masterEnabled: true },
    'M14-02: notification settings migrate'
  );
  assert.deepEqual(
    await storage.getItem('dl_lernstudio_sets'),
    [{ id: 'set1' }],
    'M14-02: lernstudio sets migrate'
  );
  console.log('✓ M14-02 certificates / finance / HOD / notification settings / lernstudio sets migrate');

  // M14-03: fixing the corrupt value and re-running completes the migration.
  memoryLocalStorage.set('dl_payments', JSON.stringify([{ id: 'p1', status: 'paid' }]));
  await runMigrationFast();
  assert.deepEqual(
    await storage.getItem('dl_payments'),
    [{ id: 'p1', status: 'paid' }],
    'M14-03: the fixed key migrates on retry'
  );
  assert.equal(
    await storage.getItem('dl_migrated_v2'),
    true,
    'M14-03: migration completes once every key succeeded'
  );
  console.log('✓ M14-03 retry after fixing the corrupt value completes the migration');

  // Boot-speed (2026-12-16): the skeleton must not wait on migration —
  // dynamic sent markers copy in parallel and boot load is non-blocking.
  const here = dirname(fileURLToPath(import.meta.url));
  const migrationSrc = readFileSync(join(here, '../services/migrationService.ts'), 'utf8');
  const appSrc = readFileSync(join(here, '../App.tsx'), 'utf8');
  assert.ok(migrationSrc.includes('Promise.all(dynamicSentKeys.map'), 'sent markers migrate in parallel');
  assert.ok(appSrc.includes("void import('./services/migrationService')") && appSrc.includes('.then((m) => m.migrateFromLocalStorageToIndexedDB())'), 'boot does not await migration');
  assert.ok(!appSrc.includes('await migrateFromLocalStorageToIndexedDB()'), 'skeleton not held by migration');
  console.log('✓ boot skeleton not held by storage migration');

  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Migration Service (M14) Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
