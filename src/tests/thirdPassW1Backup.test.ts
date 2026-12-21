import assert from 'node:assert/strict';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __setStorageFailureHookForTests,
  __clearMemoryStoreOnlyForTests
} from '../services/storageService';
import {
  EMERGENCY_BACKUP_KEYS,
  EMERGENCY_BACKUP_INDEX_KEY,
  emergencyBackupStorageKey,
  saveEmergencyBackup,
  listEmergencyBackups,
  restoreEmergencyBackup,
  captureWipePreservedBackups,
  WIPE_PRESERVED_STORAGE_KEYS
} from '../services/dataSanitizer';
import {
  migrateFromLocalStorageToIndexedDB,
  getMigrationFailedKeys,
  getQuarantinedRawValue,
  MIGRATION_FAILED_KEYS_KEY
} from '../services/migrationService';
import {
  getPrunedLessonIds,
  addPrunedLessonIds,
  setPrunedLessonIds,
  PRUNED_LESSON_IDS_STORAGE_KEY
} from '../services/lessonCleanupService';
import {
  saveToPhoneSubfolderAndRegister,
  getDownloadedFilesRegistry,
  reshareRegisteredFileToWhatsApp,
  DownloadedFileRecord
} from '../services/downloadedFilesService';

// Third-pass review 2026-12-07, W1 backup/restore batch:
// N1 (emergency backup covers finance/certs/notes/HOD + wipe preserves
// every on-device backup), N10 (emergency restore uses the index entry's
// saved keys), N24 (migration retries only failed keys + quarantine
// readers), N25 (emergency index cap prunes per-key entries; index-write
// failure returns saved:false), N26 (pruned tombstones through the
// storage service), N27 (downloaded-files registry through the storage
// service, cap surfaced, text-only re-share refused).

const memoryLocalStorage = new Map<string, string>();
const mockLocalStorage = {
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
(globalThis as any).localStorage = mockLocalStorage;

const eventListeners = new Map<string, Array<(e: any) => void>>();
const windowOpenCalls: any[][] = [];
(globalThis as any).window = {
  localStorage: mockLocalStorage,
  addEventListener: (type: string, fn: (e: any) => void) => {
    const list = eventListeners.get(type) || [];
    list.push(fn);
    eventListeners.set(type, list);
  },
  dispatchEvent: (e: any) => {
    for (const fn of eventListeners.get(e.type) || []) fn(e);
    return true;
  },
  open: (...args: any[]) => {
    windowOpenCalls.push(args);
    return null;
  }
};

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
    // R20-syncfix: flush rethrows the first write failure; the harness
    // asserts on fn's own result/error, so don't let the pump throw.
    try { await storage.flushPendingWrites(); } catch { /* asserted via fn */ }
    await new Promise((r) => setTimeout(r, 5));
  }
  await p;
  if (error) throw error;
  return result as T;
}

async function runMigrationFast(): Promise<void> {
  await withFastFlush(() => migrateFromLocalStorageToIndexedDB());
}

function resetStores(): void {
  __setSimulatePrimaryDbForTests(false);
  __setSimulatePrimaryDbForTests(true);
  __clearMemoryStoreOnlyForTests();
  memoryLocalStorage.clear();
  eventListeners.clear();
  windowOpenCalls.length = 0;
}

async function runTests() {
  console.log('--- Running Third-Pass W1 Backup/Restore Tests (N1/N10/N24/N25/N26/N27) ---');

  // N1: the emergency backup now covers finance, certificates, school
  // notes, notifications and HOD collections — not just the old 7.
  for (const key of [
    'dl_finance_accounts',
    'dl_finance_categories',
    'dl_finance_transactions',
    'dl_finance_recurring',
    'dl_finance_installments',
    'dl_finance_notifications',
    'dl_certificates',
    'dl_school_notes',
    'dl_notifications',
    'hod_german_students',
    'hod_complaints',
    'hod_student_action_plans',
    'hod_visit_records'
  ]) {
    assert.ok(
      (EMERGENCY_BACKUP_KEYS as readonly string[]).includes(key),
      `N1: EMERGENCY_BACKUP_KEYS must include ${key}`
    );
  }
  await fastSet('dl_finance_transactions', [{ id: 'tx1', amount: 100 }]);
  await fastSet('dl_certificates', [{ id: 'c1' }]);
  const n1saved = await withFastFlush(() => saveEmergencyBackup());
  assert.equal(n1saved.saved, true, 'N1: emergency backup saves');
  assert.ok(n1saved.savedKeys.includes('dl_finance_transactions'), 'N1: finance transactions snapshotted');
  assert.ok(n1saved.savedKeys.includes('dl_certificates'), 'N1: certificates snapshotted');
  assert.equal(n1saved.indexSaved, true, 'N1: index write reported saved');
  console.log('✓ N1 emergency backup covers finance / certificates / notes / notifications / HOD');

  // N10: a collection that was legitimately empty at save time is NOT
  // reported missing — the restore uses the index entry's saved keys.
  resetStores();
  await fastSet('dl_groups', [{ id: 'g1' }]);
  const n10saved = await withFastFlush(() => saveEmergencyBackup());
  assert.deepEqual(n10saved.savedKeys, ['dl_groups'], 'N10: only the stored collection was snapshotted');
  await storage.removeItem('dl_groups');
  const n10restored = await withFastFlush(() => restoreEmergencyBackup(n10saved.timestamp!));
  assert.equal(n10restored.restored, true, 'N10: emergency backup restores');
  assert.deepEqual(n10restored.restoredKeys, ['dl_groups'], 'N10: only the saved key is restored');
  assert.deepEqual(n10restored.missingKeys, [], 'N10: no false "missing sections" for collections that were empty at save time');
  assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'g1' }], 'N10: groups come back');

  // N10 fallback: no index entry for the timestamp -> full key list.
  resetStores();
  const orphanTs = '1700000000001';
  await fastSet(emergencyBackupStorageKey(orphanTs, 'dl_groups'), [{ id: 'gOrphan' }]);
  const n10fallback = await withFastFlush(() => restoreEmergencyBackup(orphanTs));
  // Team40: partial restore reports complete/restored=false but the
  // orphaned per-key entry still comes back.
  assert.equal(n10fallback.complete, false, 'N10 fallback: partial restore is not complete');
  assert.ok(n10fallback.restoredKeys.includes('dl_groups'), 'N10 fallback: orphaned per-key entry still restores');
  assert.ok(n10fallback.missingKeys.length > 0, 'N10 fallback: without an index entry the full list is the candidate set');
  console.log('✓ N10 emergency restore uses the index entry keys (full list only as fallback)');

  // N25: the index keeps 5 entries; per-key entries of dropped backups
  // are deleted instead of accumulating unlisted forever.
  resetStores();
  const seededTimestamps = ['1000000000001', '1000000000002', '1000000000003', '1000000000004', '1000000000005', '1000000000006'];
  const seededIndex = seededTimestamps.map((timestamp) => ({
    timestamp,
    createdAt: new Date(Number(timestamp)).toISOString(),
    keys: ['dl_groups']
  }));
  await fastSet(EMERGENCY_BACKUP_INDEX_KEY, seededIndex);
  for (const ts of seededTimestamps) {
    await fastSet(emergencyBackupStorageKey(ts, 'dl_groups'), [{ id: `g-${ts}` }]);
  }
  await fastSet('dl_groups', [{ id: 'gNew' }]);
  const n25saved = await withFastFlush(() => saveEmergencyBackup());
  assert.equal(n25saved.saved, true, 'N25: new backup saves');
  const n25index = await listEmergencyBackups();
  assert.equal(n25index.length, 5, 'N25: index stays capped at 5');
  assert.equal(
    await storage.getItem(emergencyBackupStorageKey('1000000000001', 'dl_groups')),
    null,
    'N25: oldest dropped backup per-key entries are deleted'
  );
  assert.equal(
    await storage.getItem(emergencyBackupStorageKey('1000000000002', 'dl_groups')),
    null,
    'N25: second-oldest dropped backup per-key entries are deleted'
  );
  assert.ok(
    (await storage.getItem(emergencyBackupStorageKey('1000000000003', 'dl_groups'))) !== null,
    'N25: kept backups keep their per-key entries'
  );

  // N25: an index-write failure returns saved:false (no more
  // "saved-but-unlistable" backup).
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'set' && key === EMERGENCY_BACKUP_INDEX_KEY) {
      throw new Error('Simulated index quota failure');
    }
  });
  try {
    const n25failed = await withFastFlush(() => saveEmergencyBackup());
    assert.equal(n25failed.saved, false, 'N25: index-write failure returns saved:false');
    assert.equal(n25failed.indexSaved, false, 'N25: indexSaved flag is false');
    assert.equal(n25failed.timestamp, null, 'N25: timestamp is null when the backup is not saved');
  } finally {
    __setStorageFailureHookForTests(null);
  }
  console.log('✓ N25 emergency index cap prunes orphaned entries; index failure returns saved:false');

  // N24: the retry re-writes ONLY the failed keys — a newer IndexedDB
  // value must never be clobbered by a stale localStorage mirror.
  resetStores();
  memoryLocalStorage.set('dl_groups', JSON.stringify([{ id: 'gStale' }]));
  memoryLocalStorage.set('dl_payments', '{bad json — corrupted');
  await runMigrationFast();
  assert.deepEqual(
    await getMigrationFailedKeys(),
    ['dl_payments'],
    'N24: the failed key is recorded for retry'
  );
  assert.equal(
    await getQuarantinedRawValue('dl_payments'),
    '{bad json — corrupted',
    'N24: the quarantined raw value is readable'
  );
  assert.equal(await storage.getItem('dl_migrated_v2'), null, 'N24: migration incomplete while a key failed');
  // Simulate user activity after the first run: IndexedDB holds a NEWER
  // groups value than the stale localStorage mirror.
  await fastSet('dl_groups', [{ id: 'gNewer' }]);
  memoryLocalStorage.set('dl_payments', JSON.stringify([{ id: 'p1', status: 'paid' }]));
  await runMigrationFast();
  assert.deepEqual(
    await storage.getItem('dl_groups'),
    [{ id: 'gNewer' }],
    'N24: retry does NOT clobber the newer IndexedDB value with the stale localStorage mirror'
  );
  assert.deepEqual(
    await storage.getItem('dl_payments'),
    [{ id: 'p1', status: 'paid' }],
    'N24: the previously-failed key migrates on retry'
  );
  assert.equal(await storage.getItem('dl_migrated_v2'), true, 'N24: migration completes once every key succeeded');
  assert.deepEqual(await getMigrationFailedKeys(), [], 'N24: failed-keys list is cleared on completion');
  console.log('✓ N24 migration retries only failed keys; quarantine has readers');

  // N26: pruned tombstones go through the storage service — cleanup
  // writes and backup reads can no longer diverge.
  resetStores();
  assert.ok(
    (WIPE_PRESERVED_STORAGE_KEYS as readonly string[]).includes('dl_pruned_lesson_ids'),
    'N26: the tombstone key survives a danger-zone wipe'
  );
  await withFastFlush(async () => {
    addPrunedLessonIds(['l_pruned_1']);
    await storage.flushPendingWrites();
  });
  assert.deepEqual(
    await storage.getItem(PRUNED_LESSON_IDS_STORAGE_KEY),
    ['l_pruned_1'],
    'N26: addPrunedLessonIds writes the storage-service (IndexedDB) copy'
  );
  assert.ok(getPrunedLessonIds().has('l_pruned_1'), 'N26: synchronous readers still see the tombstone');
  // Legacy localStorage-only tombstones are still honoured (union read).
  memoryLocalStorage.set('gluck_pruned_lesson_ids', JSON.stringify(['l_legacy_1']));
  memoryLocalStorage.set(PRUNED_LESSON_IDS_STORAGE_KEY, JSON.stringify(['l_pruned_1']));
  assert.ok(getPrunedLessonIds().has('l_legacy_1'), 'N26: legacy-key tombstones are still read');
  assert.ok(getPrunedLessonIds().has('l_pruned_1'), 'N26: storage-key tombstones are still read');
  setPrunedLessonIds(['l_set_1', 'l_set_2']);
  await storage.flushPendingWrites();
  assert.deepEqual(
    JSON.parse(memoryLocalStorage.get(PRUNED_LESSON_IDS_STORAGE_KEY)!).sort(),
    ['l_set_1', 'l_set_2'],
    'N26: setPrunedLessonIds writes the storage-service mirror'
  );
  assert.deepEqual(
    JSON.parse(memoryLocalStorage.get('gluck_pruned_lesson_ids')!).sort(),
    ['l_set_1', 'l_set_2'],
    'N26: setPrunedLessonIds keeps the legacy mirror in sync'
  );
  // Wipe preservation captures the tombstones.
  const n26captured = await withFastFlush(() => captureWipePreservedBackups());
  assert.ok(
    PRUNED_LESSON_IDS_STORAGE_KEY in n26captured.storageValues,
    'N26: wipe capture includes the tombstone set'
  );
  console.log('✓ N26 pruned tombstones go through the storage service + wipe preservation');

  // N27: the registry is written through the storage service (IndexedDB),
  // the 350 cap is surfaced on the update event, and a text-only re-share
  // with no file and no content is refused.
  resetStores();
  const seedRecords: DownloadedFileRecord[] = Array.from({ length: 350 }, (_, i) => ({
    id: `seed_${i}`,
    title: `Seed ${i}`,
    fileName: `seed_${i}.pdf`,
    category: 'certificates',
    subFolder: 'Certificates',
    fullStoragePath: `Documents/Gluck_Lernstudio/Certificates/seed_${i}.pdf`,
    actionType: 'download_pdf',
    format: 'pdf',
    createdAt: new Date().toISOString(),
    dateStr: '2026-12-07'
  }));
  memoryLocalStorage.set('gluck_downloaded_files_registry_v1', JSON.stringify(seedRecords));
  let lastEventDetail: any = null;
  eventListeners.set('gluck_downloaded_files_updated', [
    (e: any) => {
      lastEventDetail = e.detail;
    }
  ]);
  await withFastFlush(() =>
    saveToPhoneSubfolderAndRegister({
      title: 'شهادة جديدة',
      fileName: 'Zertifikat_New.pdf',
      category: 'certificates',
      actionType: 'download_pdf',
      format: 'pdf',
      textContent: 'تهانينا'
    })
  );
  const n27registry = getDownloadedFilesRegistry();
  assert.equal(n27registry.length, 350, 'N27: registry stays capped at 350');
  assert.equal(n27registry[0].title, 'شهادة جديدة', 'N27: newest record is first');
  assert.equal(lastEventDetail?.droppedCount, 1, 'N27: the cap drop is surfaced on the update event');
  assert.equal(lastEventDetail?.saved, true, 'N27: the registry save is reported saved');
  const n27durable = await storage.getItem<DownloadedFileRecord[]>('gluck_downloaded_files_registry_v1');
  assert.ok(
    Array.isArray(n27durable) && n27durable.length === 350,
    'N27: the registry lives in IndexedDB through the storage service'
  );

  // N27: re-share with no file and no text content is refused — no
  // title-only WhatsApp text share (reported bug #1 pattern).
  windowOpenCalls.length = 0;
  const refused = await reshareRegisteredFileToWhatsApp({
    id: 'no_file',
    title: 'تقرير بلا ملف',
    fileName: 'NoFile.pdf',
    category: 'parent_reports',
    subFolder: 'Parent_Reports',
    fullStoragePath: 'Documents/Gluck_Lernstudio/Parent_Reports/NoFile.pdf',
    actionType: 'whatsapp',
    format: 'pdf',
    createdAt: new Date().toISOString(),
    dateStr: '2026-12-07'
  });
  assert.equal(refused, false, 'N27: text-only re-share with no file is refused');
  assert.equal(windowOpenCalls.length, 0, 'N27: no WhatsApp window is opened for the refused re-share');
  // ...while a record carrying real text content still shares its text.
  const allowed = await reshareRegisteredFileToWhatsApp({
    id: 'with_text',
    title: 'تقرير الحصة',
    fileName: 'Report.txt',
    category: 'parent_reports',
    subFolder: 'Parent_Reports',
    fullStoragePath: 'Documents/Gluck_Lernstudio/Parent_Reports/Report.txt',
    actionType: 'whatsapp',
    format: 'txt',
    createdAt: new Date().toISOString(),
    dateStr: '2026-12-07',
    textContent: 'تقرير الحصة: تم شرح الدرس الأول.'
  });
  assert.equal(allowed, true, 'N27: a record with real text content still shares');
  assert.equal(windowOpenCalls.length, 1, 'N27: the text share opens WhatsApp once');
  console.log('✓ N27 registry in the storage service, cap surfaced, text-only re-share refused');

  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Third-Pass W1 Backup/Restore Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
