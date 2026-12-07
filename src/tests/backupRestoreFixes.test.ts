import assert from 'node:assert/strict';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __clearMemoryStoreOnlyForTests
} from '../services/storageService';
import {
  loadRestorePointSnapshot,
  buildRestorePointSnapshot,
  replaceRestoreCollection,
  createRollbackFailureTracker,
  formatPartialRollbackMessage,
  RestorePointSnapshotInput
} from '../utils/restorePointUtils';
import {
  saveEmergencyBackup,
  listEmergencyBackups,
  restoreEmergencyBackup,
  captureWipePreservedBackups,
  restoreWipePreservedBackups,
  EMERGENCY_BACKUP_KEY_PREFIX
} from '../services/dataSanitizer';
import {
  AUTO_BACKUP_HISTORY_INDEX_KEY,
  autoBackupSnapshotKey
} from '../services/autoBackupSnapshots';

// H3/H6/M9/M10 + H2/H5 (review 2026-12-06): restore points, simple-restore
// replace semantics, rollback failure reporting, emergency backups, and
// wipe preservation.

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

async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

/** Runs an async fn that internally awaits debounced setItems, flushing as fast as writes appear. */
async function withFastFlush<T>(fn: () => Promise<T>): Promise<T> {
  let done = false;
  let result: T | undefined;
  let error: unknown = null;
  const p = fn()
    .then((v) => {
      result = v;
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
  return result as T;
}

function minimalSnapshotInput(overrides: Partial<RestorePointSnapshotInput> = {}): RestorePointSnapshotInput {
  return {
    students: [],
    groups: [],
    lessons: [],
    payments: [],
    notifications: [],
    certificates: [],
    profile: null,
    notificationSettings: {} as any,
    inspirationSettings: {} as any,
    inspirationMessages: [],
    todos: [],
    hodStudents: [],
    hodComplaints: [],
    hodActionPlans: [],
    hodVisits: [],
    schoolNotes: [],
    lernstudioSets: [],
    financeAccounts: [],
    financeCategories: [],
    financeTransactions: [],
    financeRecurring: [],
    financeInstallments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
    ...overrides
  };
}

async function runTests() {
  console.log('--- Running Backup/Restore Fixes (H2/H3/H5/H6/M9/M10) Tests ---');

  // H3: the restore point is read from IndexedDB FIRST — a stale
  // localStorage copy must never win over the authoritative one.
  const freshPoint = { timestamp: '2026-12-06T12:00:00.000Z', students: [{ id: 'fresh' }] };
  const stalePoint = { timestamp: '2026-12-01T12:00:00.000Z', students: [{ id: 'stale' }] };
  await fastSet('dl_restore_point_snapshot', freshPoint);
  memoryLocalStorage.set('dl_restore_point_snapshot', JSON.stringify(stalePoint));
  const loaded = await loadRestorePointSnapshot();
  assert.equal((loaded as any)?.students?.[0]?.id, 'fresh', 'H3: IndexedDB copy wins over the stale localStorage copy');
  // Drop only the IndexedDB copy (storage.removeItem would also drop the
  // localStorage mirror) — the stale localStorage copy must then serve.
  __setSimulatePrimaryDbForTests(false); // clears the simulated IndexedDB
  __setSimulatePrimaryDbForTests(true);
  const fallback = await loadRestorePointSnapshot();
  assert.equal((fallback as any)?.students?.[0]?.id, 'stale', 'H3: localStorage is still the fallback when IndexedDB has nothing');
  memoryLocalStorage.delete('dl_restore_point_snapshot');
  __clearMemoryStoreOnlyForTests();
  assert.equal(await loadRestorePointSnapshot(), null, 'H3: no copy anywhere reads as null');
  console.log('✓ H3 restore point prefers IndexedDB over stale localStorage');

  // M9: the shared snapshot builder always includes the delete tombstones.
  const built = buildRestorePointSnapshot(
    minimalSnapshotInput({
      students: [{ id: 's1' } as any],
      recentlyDeleted: {
        students: [],
        groups: [],
        lessons: [],
        purgedRecords: [{ id: 'p1', type: 'student' } as any]
      }
    })
  );
  assert.equal(
    built.recentlyDeleted.purgedRecords?.length,
    1,
    'M9: the restore point carries the delete tombstones'
  );
  assert.ok(!Number.isNaN(Date.parse(built.timestamp)), 'M9: the restore point is timestamped');
  assert.deepEqual(built.students, [{ id: 's1' }], 'M9: the builder passes collections through');
  console.log('✓ M9 restore-point builder includes recentlyDeleted tombstones');

  // H6: simple restore is a REPLACE — the backup's collection IS the
  // collection; records absent from the backup are dropped, not kept.
  const backupLessons = [{ id: 'l1' }];
  const replaced = replaceRestoreCollection(backupLessons);
  assert.deepEqual(replaced, [{ id: 'l1' }], 'H6: replace returns exactly the backup collection');
  assert.notEqual(replaced, backupLessons, 'H6: replace returns a copy, not the input array');
  assert.deepEqual(replaceRestoreCollection(undefined), [], 'H6: missing section replaces with empty');
  console.log('✓ H6 simple-restore replace semantics (absent records drop)');

  // M10: the rollback tracker records failed sections instead of swallowing
  // them, and the message names them.
  const tracker = createRollbackFailureTracker();
  await tracker.attempt('payments', async () => {
    throw new Error('disk full');
  });
  await tracker.attempt('students', async () => {});
  assert.deepEqual(tracker.failedSections, ['payments'], 'M10: only the failed section is recorded');
  const msg = formatPartialRollbackMessage(['payments', 'lessons']);
  assert.ok(msg.includes('payments') && msg.includes('lessons'), 'M10: the message names the failed sections');
  console.log('✓ M10 rollback failures are recorded and reported by section');

  // H5: emergency backups are one IndexedDB key per collection, listed,
  // and restorable — including the legacy single-blob format.
  await fastSet('dl_groups', [{ id: 'g1' }]);
  await fastSet('dl_students', [{ id: 's1' }]);
  const saved = await withFastFlush(() => saveEmergencyBackup());
  assert.equal(saved.saved, true, 'H5: emergency backup saves');
  assert.ok(saved.savedKeys.includes('dl_groups') && saved.savedKeys.includes('dl_students'), 'H5: both collections snapshotted');
  assert.ok(saved.timestamp, 'H5: the backup is timestamped');
  const listed = await listEmergencyBackups();
  assert.equal(listed.length, 1, 'H5: the backup is listed');
  assert.equal(listed[0].timestamp, saved.timestamp, 'H5: the listed entry matches the saved one');

  // Wipe the live keys, then restore from the emergency backup.
  await storage.removeItem('dl_groups');
  await storage.removeItem('dl_students');
  const restored = await withFastFlush(() => restoreEmergencyBackup(saved.timestamp!));
  assert.equal(restored.restored, true, 'H5: emergency backup restores');
  assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'g1' }], 'H5: groups come back');
  assert.deepEqual(await storage.getItem('dl_students'), [{ id: 's1' }], 'H5: students come back');

  // Legacy single-blob backup (pre-H5 format) is still listed + restorable.
  const legacyTs = '1700000000000';
  memoryLocalStorage.set(
    `${EMERGENCY_BACKUP_KEY_PREFIX}${legacyTs}`,
    JSON.stringify({ dl_groups: [{ id: 'gLegacy' }] })
  );
  const listedWithLegacy = await listEmergencyBackups();
  const legacyEntry = listedWithLegacy.find((e) => e.timestamp === legacyTs);
  assert.ok(legacyEntry?.legacy, 'H5: the legacy blob is listed as legacy');
  const legacyRestored = await withFastFlush(() => restoreEmergencyBackup(legacyTs));
  assert.equal(legacyRestored.restored, true, 'H5: the legacy blob restores');
  assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'gLegacy' }], 'H5: the legacy blob payload is applied');
  console.log('✓ H5 emergency backup: per-key save, list, restore, legacy-blob restore');

  // H2: the danger-zone wipe preserves every on-device backup.
  await fastSet('dl_local_backup_data', '{"version":"2.0.0"}');
  await fastSet(
    AUTO_BACKUP_HISTORY_INDEX_KEY,
    JSON.stringify([{ date: '2026-12-05', timestamp: '2026-12-05T08:00:00.000Z', byteSize: 18 }])
  );
  await fastSet(autoBackupSnapshotKey('2026-12-05'), '{"version":"2.0.0"}');
  await fastSet('dl_restore_point_snapshot', { timestamp: '2026-12-06T12:00:00.000Z', students: [] });
  const captured = await withFastFlush(() => captureWipePreservedBackups());
  assert.ok('dl_local_backup_data' in captured.storageValues, 'H2: local backup captured');
  assert.ok(autoBackupSnapshotKey('2026-12-05') in captured.storageValues, 'H2: auto snapshot captured');
  assert.ok('dl_restore_point_snapshot' in captured.storageValues, 'H2: restore point captured');
  assert.ok(captured.emergency.index.length >= 1, 'H2: emergency backups captured');
  assert.ok(`${EMERGENCY_BACKUP_KEY_PREFIX}${legacyTs}` in captured.emergency.legacyBlobs, 'H2: legacy emergency blob captured');

  // Simulate the wipe: clear the simulated DB + localStorage.
  __setSimulatePrimaryDbForTests(false);
  __setSimulatePrimaryDbForTests(true);
  memoryLocalStorage.clear();
  await withFastFlush(() => restoreWipePreservedBackups(captured));
  assert.equal(await storage.getItem('dl_local_backup_data'), '{"version":"2.0.0"}', 'H2: local backup survives the wipe');
  assert.equal(
    await storage.getItem(autoBackupSnapshotKey('2026-12-05')),
    '{"version":"2.0.0"}',
    'H2: auto snapshot survives the wipe'
  );
  assert.ok(
    (await storage.getItem<any>('dl_restore_point_snapshot'))?.timestamp === '2026-12-06T12:00:00.000Z',
    'H2: restore point survives the wipe'
  );
  assert.ok((await listEmergencyBackups()).length >= 1, 'H2: emergency backup index survives the wipe');
  assert.ok(
    memoryLocalStorage.has(`${EMERGENCY_BACKUP_KEY_PREFIX}${legacyTs}`),
    'H2: legacy emergency blob survives the wipe'
  );
  console.log('✓ H2 wipe preserves local backup, auto snapshots, restore point, emergency backups');

  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Backup/Restore Fixes (H2/H3/H5/H6/M9/M10) Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
