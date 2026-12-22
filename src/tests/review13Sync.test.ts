import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review-13 sync/storage/backup/OTA stream: problems 16-24, 46-54.
// Behavioural where importable in Node; source assertions for the
// component/AppContext paths (same precedent as review12Sync).

const memStorage = new Map<string, string>();
let lsSetCount = 0;
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => { lsSetCount++; memStorage.set(k, String(v)); },
  removeItem: (k: string) => { memStorage.delete(k); },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() { return memStorage.size; }
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { reload: () => {} }
};
(globalThis as any).document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  hidden: false,
  visibilityState: 'visible'
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

async function run() {
  const storageMod = await import('../services/storageService');
  const { storage } = storageMod;
  storageMod.__setSimulatePrimaryDbForTests(true);
  const fastSet = async (key: string, value: unknown) => {
    const p = storage.setItem(key, value);
    await storage.flushPendingWrites();
    await p;
  };
  const withFastFlush = async <T>(fn: () => Promise<T>): Promise<T> => {
    // R20-syncfix: flush rethrows write failures; fn's result is asserted.
    const timer = setInterval(() => { void storage.flushPendingWrites().catch(() => {}); }, 5);
    try { return await fn(); } finally { clearInterval(timer); try { await storage.flushPendingWrites(); } catch { /* asserted via fn */ } }
  };

  // ---------- 16: id-keyed list deletions propagate ----------
  const merge = await import('../services/sync/mergeEngine');
  const baseSet: any = {
    id: 'set1', updatedAt: 1000, version: 1,
    items: [{ id: 'w1', word: 'Hund' }, { id: 'w2', word: 'Katze' }],
    _fieldUpdatedAt: { items: 1000 }
  };
  const deletedWord: any = {
    ...baseSet, updatedAt: 2000, version: 2,
    items: [{ id: 'w1', word: 'Hund' }],
    _fieldUpdatedAt: { items: 2000 }
  };
  const m16 = merge.mergeConcurrentEntityFields(baseSet, deletedWord, 'remote');
  assert.deepEqual(m16.merged.items.map((i: any) => i.id), ['w1'],
    '16: winner-deleted word stays deleted (no _baseSnapshot needed)');
  const emptied: any = { ...baseSet, updatedAt: 3000, version: 3, items: [], _fieldUpdatedAt: { items: 3000 } };
  const m16b = merge.mergeConcurrentEntityFields(baseSet, emptied, 'remote');
  assert.deepEqual(m16b.merged.items, [], '16: emptying the whole list propagates');
  // Loser of the record merge but newer array stamp owns membership.
  const localNewerRecord: any = { ...baseSet, title: 'neu', updatedAt: 4000, _fieldUpdatedAt: { items: 1000, title: 4000 } };
  const m16c = merge.mergeConcurrentEntityFields(localNewerRecord, deletedWord, 'local');
  assert.deepEqual(m16c.merged.items.map((i: any) => i.id), ['w1'],
    '16: newer array stamp wins membership even when its record loses');
  // Legacy unstamped records keep the union (concurrent add safety).
  const legacyA: any = { id: 's', updatedAt: 1, items: [{ id: 'w1' }] };
  const legacyB: any = { id: 's', updatedAt: 2, items: [{ id: 'w1' }, { id: 'w2' }] };
  const m16d = merge.mergeConcurrentEntityFields(legacyA, legacyB, 'local');
  assert.equal(m16d.merged.items.length, 2, '16: unstamped legacy union preserved');
  console.log('✓ 16 id-keyed deletions + emptying propagate via array field stamps');

  // ---------- 24: symmetric archive guard ----------
  const activeNewer: any = { id: 'st1', status: 'active', updatedAt: 5000, version: 5 };
  const archivedOlder: any = { id: 'st1', status: 'archived', updatedAt: 1000, version: 1 };
  const m24 = merge.mergeEntities([activeNewer], [archivedOlder], { entityTypeName: 'student' });
  assert.equal((m24.merged[0] as any).status, 'archived',
    '24: incoming unstamped archive beats newer local edit (no silent un-archive)');
  const m24b = merge.mergeEntities([archivedOlder], [{ ...activeNewer }], { entityTypeName: 'student' });
  assert.equal((m24b.merged[0] as any).status, 'archived', '24: local archive still stands');
  const unarchived: any = {
    id: 'st1', status: 'active', updatedAt: 6000, version: 6,
    _fieldUpdatedAt: { status: 6000 }
  };
  const archivedStamped: any = {
    id: 'st1', status: 'archived', updatedAt: 1000, version: 1,
    _fieldUpdatedAt: { status: 1000 }
  };
  const m24c = merge.mergeEntities([archivedStamped], [unarchived], { entityTypeName: 'student' });
  assert.equal((m24c.merged[0] as any).status, 'active',
    '24: deliberate stamped un-archive still wins');
  console.log('✓ 24 archive guard symmetric, stamped un-archive honoured');

  // ---------- 54: tombstones keyed type+id ----------
  const tombs = merge.mergePurgedTombstones(
    [{ id: 'x1', type: 'student', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1 } as any],
    [{ id: 'x1', type: 'group', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1 } as any]
  );
  assert.equal(tombs.length, 2, '54: same-id student+group tombstones both kept');
  const rec = merge.mergeRecentlyDeleted(
    {
      students: [], lessons: [], sets: [], payments: [],
      groups: [{ item: { id: 'x1' } as any, deletedAt: '2026-12-01T00:00:00Z' }],
      purgedRecords: [{ id: 'x1', type: 'student', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1 } as any]
    } as any,
    null
  );
  assert.equal(rec.groups.length, 1, '54: student tombstone does not drop trashed group with same id');
  const lessonSameId: any = { id: 'x1', groupId: 'g9', date: '2026-12-20', time: '10:00', status: 'scheduled', updatedAt: 10 };
  const m54 = merge.mergeEntities([lessonSameId], [], {
    entityTypeName: 'lesson',
    purgedRecords: [{ id: 'x1', type: 'student', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1 } as any]
  });
  assert.equal(m54.merged.length, 1, '54: student tombstone does not purge lesson with same id');
  const m54b = merge.mergeEntities([{ id: 'x1', updatedAt: 10 } as any], [], {
    entityTypeName: 'student',
    purgedRecords: [{ id: 'x1', type: 'student', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1 } as any]
  });
  assert.equal(m54b.merged.length, 0, '54: matching-kind tombstone still purges');
  console.log('✓ 54 tombstones type+id keyed everywhere');

  // ---------- 17/18: emergency restore atomicity + wipe preserves OTA ----------
  const sanitizer = await import('../services/dataSanitizer');
  await fastSet('dl_groups', [{ id: 'gOld' }]);
  await fastSet('dl_students', [{ id: 'sOld' }]);
  const saved = await withFastFlush(() => sanitizer.saveEmergencyBackup());
  assert.equal(saved.saved, true, '17: emergency backup saves');
  await fastSet('dl_groups', [{ id: 'gLive' }]);
  await fastSet('dl_students', [{ id: 'sLive' }]);
  storageMod.__setStorageFailureHookForTests((op, key) => {
    if (op === 'set' && key === 'dl_students') throw new Error('simulated write failure');
  });
  const failedRestore = await withFastFlush(() => sanitizer.restoreEmergencyBackup(saved.timestamp!));
  storageMod.__setStorageFailureHookForTests(null);
  assert.equal(failedRestore.restored, false, '17: failed emergency restore reports not restored');
  assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'gLive' }],
    '17: already-written keys rolled back — no half-overwritten mix');
  const sbc = read('src/components/SmartBackupCenter.tsx');
  const emergAt = sbc.indexOf('handleRestoreEmergencyBackupLocked');
  assert.ok(sbc.indexOf('saveRestorePointBeforeAutoRestore', emergAt) > emergAt &&
    sbc.indexOf('saveRestorePointBeforeAutoRestore', emergAt) < sbc.indexOf('restoreEmergencyBackup(timestamp)', emergAt),
    '17: restore point taken before emergency restore, abort if it fails');
  const ds = read('src/services/dataSanitizer.ts');
  assert.ok(!ds.includes('window.localStorage.clear()'),
    '18: repair wipe no longer bare-clears localStorage after storage.clear()');
  memStorage.set('dl_ota_ready_bundle', '{"id":"b1","version":"v2"}');
  memStorage.set('dl_update_wifi_only', 'true');
  memStorage.set('dl_hlc_state_v1', '{"pt":123,"c":4}');
  memStorage.set('dl_groups', '[]');
  await storage.clear();
  assert.equal(memStorage.get('dl_ota_ready_bundle'), '{"id":"b1","version":"v2"}', '18: OTA bundle record survives wipe');
  assert.equal(memStorage.get('dl_update_wifi_only'), 'true', '18: Wi-Fi-only setting survives wipe');
  // R16-34: wipe preserves the MAX HLC across both stores — the
  // durable copy written by the merge tests above (pt=now) beats the
  // stale pt=123 seed; the clock must never rewind.
  const hlcAfterWipe = JSON.parse(memStorage.get('dl_hlc_state_v1') || 'null');
  assert.ok(hlcAfterWipe && hlcAfterWipe.pt >= 123, '53: HLC state survives wipe (max wins, no rewind)');
  assert.equal(memStorage.has('dl_groups'), false, '18: user data still wiped');
  console.log('✓ 17 emergency restore atomic + restore point; 18 wipe preserves OTA state');

  // ---------- 19: pruned ids from wrapped backup ----------
  const backupEngine = await import('../utils/backupEngine');
  const validation = backupEngine.validateAndSanitizeBackupPayload({
    app: 'TeacherAssistant', version: '2.5.0',
    data: { students: [], groups: [], lessons: [], prunedLessonIds: ['l_pruned_1'] }
  });
  assert.equal(validation.isValid, true, '19: wrapped backup validates');
  assert.deepEqual((validation.data as any).prunedLessonIds, ['l_pruned_1'],
    '19: validated data carries prunedLessonIds (the level restores must read)');
  assert.ok(sbc.includes("(data as any).prunedLessonIds") && !sbc.includes("(parsed as any).prunedLessonIds"),
    '19: advanced restore reads pruned ids from .data');
  const appCtx = read('src/context/AppContext.tsx');
  assert.ok(appCtx.includes("hasBackupSection(parsed, 'prunedLessonIds') && Array.isArray((data as any).prunedLessonIds)"),
    '19: importBackupFile reads pruned ids from .data too');
  console.log('✓ 19 trimmed-lesson markers survive wrapped-backup restore');

  // ---------- 20: restore/undo inside merge lock ----------
  const orchestrator = await import('../services/sync/syncOrchestrator');
  const order: string[] = [];
  await Promise.all([
    orchestrator.runSyncMergeExclusive(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push('restore');
    }),
    orchestrator.runSyncMergeExclusive(async () => { order.push('sync'); })
  ]);
  assert.deepEqual(order, ['restore', 'sync'], '20: merge queue serializes restore vs sync');
  for (const name of ['handleRestoreAutoSnapshot', 'handleRestoreEmergencyBackup', 'handleUndoLastRestore']) {
    assert.ok(sbc.includes(`runSyncMergeExclusive(() => ${name}Locked`),
      `20: ${name} runs inside the sync merge lock`);
  }
  // Fix10 worship: selective restore gained a synchronous busy guard
  // (aria-disabled double-tap protection); the locked call is now an
  // async wrapper that clears the guard in finally — still inside
  // runSyncMergeExclusive, never outside it.
  assert.ok(sbc.includes('void runSyncMergeExclusive(async () => {\n      try {\n        await triggerExecuteRestoreLocked();\n      } finally {\n        selectiveRestoreBusyRef.current = false;'),
    '20: triggerExecuteRestore runs inside the sync merge lock');
  assert.ok(appCtx.includes('runSyncMergeExclusive(runImport)'),
    '20: importBackupFile runs inside the sync merge lock');
  assert.equal((sbc.match(/alreadyLocked: true/g) || []).length, 2,
    '20: nested Backup Center calls skip re-locking (queue is not reentrant — no deadlock)');
  console.log('✓ 20 restore/undo/import serialized with sync merges');

  // ---------- 21: late-added keys migrate despite dl_migrated_v2 ----------
  storageMod.__setSimulatePrimaryDbForTests(true);
  await fastSet('dl_migrated_v2', true);
  memStorage.set('dl_mobile_bottom_nav_order', JSON.stringify(['home', 'students']));
  memStorage.set('dl_pruned_lesson_ids', JSON.stringify(['stale_mirror_id']));
  await fastSet('dl_pruned_lesson_ids', ['idb_newer_id']);
  memStorage.set('gluck_downloaded_files_registry_v1', JSON.stringify([{ id: 'f1' }]));
  const migration = await import('../services/migrationService');
  await withFastFlush(() => migration.migrateFromLocalStorageToIndexedDB());
  assert.deepEqual(await storage.getItem('dl_mobile_bottom_nav_order'), ['home', 'students'],
    '21: dock order migrates even though dl_migrated_v2 was already set');
  assert.deepEqual(await storage.getItem('gluck_downloaded_files_registry_v1'), [{ id: 'f1' }],
    '21: downloaded-files registry migrates');
  assert.deepEqual(await storage.getItem('dl_pruned_lesson_ids'), ['idb_newer_id'],
    '21: stale localStorage mirror never clobbers newer IndexedDB value');
  console.log('✓ 21 late-added storage keys migrate, no stale-mirror clobber');

  // ---------- 22: missing localDeviceId keeps identity/peers ----------
  const syncMigration = await import('../services/sync/syncMigration');
  await fastSet('dl_groups', [{ id: 'g1', originDeviceId: 'dev_original', updatedAt: 5 }]);
  await fastSet('dl_backup_premigration_snapshot', '{"dl_groups":[]}');
  await fastSet('dl_sync_state', {
    localDeviceName: 'Phone', localRevisionCounter: 42,
    pairedPeers: [{ deviceId: 'peer1', deviceName: 'Tablet', lastKnownIp: 'P2P (WebRTC)', port: 0, pairingToken: 'tok' }],
    peerWatermarkTable: { peer1: { students: 7 } },
    pairingPin: '123456', protocolVersion: 1
  });
  await withFastFlush(() => syncMigration.runSyncMigration());
  const state22: any = await storage.getItem('dl_sync_state');
  assert.ok(typeof state22.localDeviceId === 'string' && state22.localDeviceId.length > 0,
    '22: missing localDeviceId minted');
  assert.equal(state22.pairedPeers?.length, 1, '22: paired peers preserved (not unpaired)');
  assert.equal(state22.localRevisionCounter, 42, '22: revision counter preserved');
  assert.deepEqual((await storage.getItem<any[]>('dl_groups'))?.[0]?.originDeviceId, 'dev_original',
    '22: records not re-stamped to a new identity');
  assert.equal(await storage.getItem('dl_backup_premigration_snapshot'), null,
    '22: pre-migration snapshot deleted after migration');
  console.log('✓ 22 corrupt/missing device id repaired in place, snapshot cleaned');

  // ---------- 23: empty settings lists applied ----------
  assert.ok(!appCtx.includes('incoming.inspirationMessages.length > 0'),
    '23: empty inspirationMessages applied (delete-all propagates)');
  assert.ok(!appCtx.includes('incoming.mobileBottomNavOrder.length > 0') &&
    !appCtx.includes('incoming.sidebarNavOrder.length > 0') &&
    !appCtx.includes('incoming.grainGroupLearningRecords.length > 0'),
    '23: empty nav orders / grain records applied');
  const settingsMerged = merge.mergeTeacherSettings(
    { id: 'singleton_teacher_settings', updatedAt: 1000, inspirationMessages: [{ id: 'm1' }] } as any,
    { id: 'singleton_teacher_settings', updatedAt: 2000, inspirationMessages: [] } as any
  );
  assert.deepEqual(settingsMerged.inspirationMessages, [],
    '23: winner delete-all merges to empty list for the apply side');
  console.log('✓ 23 empty settings lists no longer resurrect deletions');

  // ---------- 46: OTA failed-version memory ----------
  const ota = await import('../shared/otaUpdate');
  let rb = ota.nextOtaRollbackState(null, 'vBad', 'vOld');
  assert.equal(rb.failedVersion, null, '46: first rollback tolerated (transient)');
  rb = ota.nextOtaRollbackState(rb.attempts, 'vBad', 'vOld');
  assert.equal(rb.failedVersion, 'vbad', '46: second rollback marks version failed (canonical lowercase SHA key, R38)');
  assert.equal(ota.shouldApplyOta(
    { version: 'vBad', checksum: 'a'.repeat(64), url: 'x' } as any, 'vOld', rb.failedVersion), false,
    '46: failed version not re-offered');
  assert.equal(ota.nextOtaRollbackState(rb.attempts, 'vBad', 'vBad').attempts, null,
    '46: confirmed-running version clears rollback memory');
  const otaSrc = read('src/shared/otaUpdate.ts');
  assert.ok(otaSrc.includes('storageSet(FAILED_KEY, rollback.failedVersion)'),
    '46: FAILED_KEY actually written now');
  assert.ok(otaSrc.indexOf('noteOtaRollbackIfAny(running, manual)') < otaSrc.indexOf('const parkedReady = getPendingOta()'),
    '46: rollback counted before parked-ready short-circuit re-offers it');
  console.log('✓ 46 crash-on-open bundle marked failed after 2 rollbacks');

  // ---------- 47: heavy-key guard keeps sole copy ----------
  memStorage.set('dl_restore_point_snapshot', '{"only":"copy"}');
  const heavyResult = storageMod.safeLocalStorageSetItem('dl_restore_point_snapshot', '{"new":1}', false);
  assert.equal(heavyResult, false, '47: heavy write without primary reports failure');
  assert.equal(memStorage.get('dl_restore_point_snapshot'), '{"only":"copy"}',
    '47: sole localStorage copy NOT deleted when primary unavailable');
  const heavyOk = storageMod.safeLocalStorageSetItem('dl_restore_point_snapshot', '{"new":1}', true);
  assert.equal(heavyOk, true, '47: heavy write with primary confirmed succeeds');
  assert.equal(memStorage.has('dl_restore_point_snapshot'), false,
    '47: mirror dropped only once primary holds it');
  console.log('✓ 47 heavy-key guard never deletes the only copy');

  // ---------- 48: stale read guard + mirror removal failure ----------
  const storageSrc = read('src/services/storageService.ts');
  assert.ok(storageSrc.includes('supersededByNewerWrite()'),
    '48: getItem refuses stale primary value after a newer write lands mid-read');
  await fastSet('dl_race_key', 'v1');
  const originalRemove = (globalThis as any).localStorage.removeItem;
  (globalThis as any).localStorage.removeItem = (k: string) => {
    if (k === 'dl_race_key') throw new Error('mirror stuck');
    return originalRemove(k);
  };
  await assert.rejects(() => storage.removeItem('dl_race_key'),
    '48: surviving mirror surfaces as remove failure instead of resurrecting');
  (globalThis as any).localStorage.removeItem = originalRemove;
  console.log('✓ 48 read/write race guarded; stale mirror cannot resurrect silently');

  // ---------- 49: undo confirm + disarm ----------
  assert.ok(sbc.includes('await inAppConfirm('), '49: undo asks for confirmation (in-app dialog, no native confirm)');
  const undoAt = sbc.indexOf('handleUndoLastRestoreLocked');
  const disarmAt = sbc.indexOf("storage.removeItem('dl_restore_point_snapshot')", undoAt);
  const successAt = sbc.indexOf("auto_rollback_successful_restore", undoAt);
  assert.ok(disarmAt > undoAt && disarmAt < successAt, '49: successful undo consumes the restore point');
  assert.ok(sbc.includes('setHasRestorePoint(false)'), '49: undo button disarms after use');
  console.log('✓ 49 undo confirmed once and disarmed after success');

  // ---------- 50: export honesty + unique names ----------
  const name1 = backupEngine.generateBackupFilename(true, new Date(2026, 11, 16, 10, 30, 5, 100));
  const name2 = backupEngine.generateBackupFilename(true, new Date(2026, 11, 16, 10, 30, 5, 200));
  assert.notEqual(name1, name2, '50: same-minute exports get distinct filenames');
  assert.ok(sbc.includes('saveBackupFileHonestly'), '50: single honest export-save path');
  assert.ok(sbc.includes("throw new Error('Backup file could not be saved"),
    '50: export throws when neither Documents nor download landed');
  assert.ok(!sbc.includes('nativeSaved = true'), '50: cache write no longer counts as saved');
  console.log('✓ 50 export success/failure honest, filenames unique');

  // ---------- 51: pairing PIN single-flight ----------
  const localServerSrc = read('src/services/sync/localServer.ts');
  const claimAt = localServerSrc.indexOf('pairAttemptInFlight = true');
  const handleAt = localServerSrc.indexOf('await handlePairRoute');
  assert.ok(claimAt >= 0 && handleAt > claimAt,
    '51: pairing claim taken synchronously before any await');
  assert.ok(localServerSrc.includes('getCurrentDataSourceState()'),
    '51: pair handler reads fresh state inside the claim');
  console.log('✓ 51 two simultaneous pairings cannot both consume one PIN');

  // ---------- 52: sync event queue load race ----------
  const { syncEventQueue } = await import('../services/sync/syncEventQueue');
  const [e1, e2] = await Promise.all([
    syncEventQueue.enqueue('session_cancelled', { lessonId: 'l1' }, 'dev'),
    syncEventQueue.enqueue('session_cancelled', { lessonId: 'l2' }, 'dev')
  ]);
  let pending = await syncEventQueue.getPendingEvents();
  assert.ok(pending.some((e) => e.id === e1.id) && pending.some((e) => e.id === e2.id),
    '52: concurrent first enqueues both survive the load');
  const [, e3] = await Promise.all([
    syncEventQueue.clearEvents([e1.id]),
    syncEventQueue.enqueue('session_cancelled', { lessonId: 'l3' }, 'dev')
  ]);
  pending = await syncEventQueue.getPendingEvents();
  assert.ok(!pending.some((e) => e.id === e1.id), '52: cleared event stays cleared');
  assert.ok(pending.some((e) => e.id === e3.id), '52: enqueue racing clear is not lost');
  console.log('✓ 52 event queue serialized — lesson-cancel cannot be lost to load race');

  // ---------- 53: HLC throttled + durable ----------
  const hlc = await import('../services/sync/hlcClock');
  const clock = new hlc.HybridLogicalClock('test_node');
  lsSetCount = 0;
  for (let i = 0; i < 20; i++) clock.update({ pt: Date.now() + 60000, c: i, nodeId: 'peer' });
  assert.ok(lsSetCount <= 2, `53: per-record merge writes throttled (saw ${lsSetCount} LS writes for 20 updates)`);
  hlc.globalHlc.update({ pt: Date.now() + 120000, c: 7, nodeId: 'peer' });
  await new Promise((r) => setTimeout(r, 50));
  await storage.flushPendingWrites();
  const durableHlc: any = await storage.getItem(hlc.HLC_STORAGE_KEY);
  assert.ok(durableHlc && durableHlc.pt >= Date.now() + 60000,
    '53: global HLC persisted to IndexedDB, not only localStorage');
  console.log('✓ 53 HLC durable in IndexedDB, localStorage writes throttled');

  console.log('\nAll review13 sync/storage tests passed.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
