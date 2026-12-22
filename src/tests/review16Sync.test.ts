import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review-16 sync/storage/OTA/Android stream: problems 8-11, 28-34.
// Behavioural where importable in Node; source pins for AppContext /
// Java paths that cannot run here (same precedent as review13Sync).

const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memStorage.set(k, String(v)); },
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
  const withFastFlush = async <T>(fn: () => Promise<T>): Promise<T> => {
    // R20-syncfix: flush rethrows write failures; fn's result is asserted.
    const timer = setInterval(() => { void storage.flushPendingWrites().catch(() => {}); }, 5);
    try { return await fn(); } finally { clearInterval(timer); try { await storage.flushPendingWrites(); } catch { /* asserted via fn */ } }
  };
  const fastSet = async (key: string, value: unknown) => {
    const p = storage.setItem(key, value);
    await storage.flushPendingWrites();
    await p;
  };

  // ---------- 8: merged-lessons save failure rejects ----------
  const appCtx = read('src/context/AppContext.tsx');
  assert.ok(appCtx.includes('reject(err);'),
    '8: lessons merge failure rejects saveMergedData (sync must not advance)');
  assert.ok(!/Cloud lessons merge error:', err\);\s*resolve\(\);/.test(appCtx),
    '8: the old swallow-and-resolve is gone');
  assert.ok(appCtx.includes('fullLessonsRef.current = existingFull;'),
    '8: failed save restores the ref to what disk holds');
  console.log('✓ 8 merged-lessons save failure propagates, ref restored');

  // ---------- 9: OTA rollback counted per apply attempt ----------
  const ota = await import('../shared/otaUpdate');
  assert.equal(ota.shouldCountOtaRollback(null, 'v2'), true,
    '9: legacy marker (no attempt record) counts once');
  assert.equal(ota.shouldCountOtaRollback({ version: 'v2', id: 'a1', counted: false }, 'v2'), true,
    '9: fresh apply attempt counts its rollback');
  assert.equal(ota.shouldCountOtaRollback({ version: 'v2', id: 'a1', counted: true }, 'v2'), false,
    '9: same attempt deferred across restarts is NOT recounted');
  assert.equal(ota.shouldCountOtaRollback({ version: 'v2', id: 'a1', counted: true }, 'v3'), true,
    '9: a different version is a different attempt');
  assert.equal(ota.shouldCountOtaRollback(null, null), false, '9: no pending marker, no count');
  const otaSrc = read('src/shared/otaUpdate.ts');
  assert.ok(otaSrc.includes('counted: false'),
    '9: apply stamps a fresh uncounted attempt');
  assert.ok(otaSrc.includes('counted: true'),
    '9: counting marks the attempt counted (persisted across boots)');
  console.log('✓ 9 OTA rollback counted once per apply attempt, not per boot');

  // ---------- 10 + 30: widget schedule future-first, open todos only ----------
  const widget = await import('../services/widgetService');
  const mkLesson = (id: string, date: string): any => ({
    id, date, time: '15:00', title: 'حصة', status: 'scheduled', groupId: 'g1'
  });
  const past = Array.from({ length: 250 }, (_, i) =>
    mkLesson(`past${i}`, `2026-11-${String(1 + (i % 28)).padStart(2, '0')}`));
  const future = Array.from({ length: 250 }, (_, i) =>
    mkLesson(`fut${i}`, `2027-01-${String(1 + (i % 28)).padStart(2, '0')}`));
  const selected = widget.selectWidgetScheduleLessons(
    [...past, ...future], '2026-11-01', '2027-01-31', '2026-12-16', 300);
  assert.equal(selected.length, 300, '10: cap still applies');
  assert.equal(selected.filter((l: any) => l.id.startsWith('fut')).length, 250,
    '10: ALL future lessons survive the cap (oldest-first used to drop them)');
  assert.equal(selected.filter((l: any) => l.id.startsWith('past')).length, 50,
    '10: remaining slots fill with the most recent past');
  const dates = selected.map((l: any) => l.date);
  assert.deepEqual(dates, [...dates].sort(), '10: display order stays chronological');
  const underCap = widget.selectWidgetScheduleLessons(
    [mkLesson('a', '2026-12-20'), mkLesson('b', '2026-12-10'), mkLesson('c', '2026-12-16')],
    '2026-11-01', '2027-01-31', '2026-12-16', 300);
  assert.deepEqual(underCap.map((l: any) => l.id), ['b', 'c', 'a'],
    '10: under cap everything in window, chronological');

  const todos = widget.selectWidgetTodos([
    { id: 't1', text: 'open', createdAt: 1 },
    { id: 't2', text: 'done', completed: true, createdAt: 2 },
    { id: 't3', text: 'deleted', deleted: true, createdAt: 3 },
    { id: 't4', text: 'also open', completed: false, createdAt: 4 }
  ] as any);
  assert.deepEqual(todos.map(t => t.id), ['t1', 't4'],
    '30: completed/deleted tasks leave the widget; open ones stay tappable');
  console.log('✓ 10 widget schedule keeps the future; 30 widget todos open-only');

  // ---------- 11: peer page images capped ----------
  const store = await import('../shared/lernstudioPageImageStore');
  const bigAssembler = new store.PageImageChunkAssembler({
    imageId: 'img_big', fileName: 'p.jpg', mimeType: 'image/jpeg',
    sizeBytes: 1024, checksum: 'x', totalChunks: 16
  });
  const oneMb = 'A'.repeat(1024 * 1024);
  let rejectedAt = -1;
  for (let i = 0; i < 16; i++) {
    const res = bigAssembler.addChunk({
      imageId: 'img_big', fileName: 'p.jpg', mimeType: 'image/jpeg',
      sizeBytes: 1024, checksum: 'x', chunkIndex: i, totalChunks: 16, dataChunk: oneMb
    } as any);
    if (!res.accepted) { rejectedAt = i; assert.equal(res.reason, 'IMAGE_TOO_LARGE'); break; }
  }
  assert.equal(rejectedAt, 8, '11: assembler stops at the 8M-char total cap, not 16 MB');
  const declaredHuge = new store.PageImageChunkAssembler({
    imageId: 'img_decl', fileName: 'p.jpg', mimeType: 'image/jpeg',
    sizeBytes: 100 * 1024 * 1024, checksum: 'x', totalChunks: 1
  });
  assert.deepEqual(declaredHuge.finalizeRecord(), { ok: false, error: 'IMAGE_TOO_LARGE' },
    '11: declared size over cap never finalizes');

  const orchestrator = await import('../services/sync/syncOrchestrator');
  const payload = 'B'.repeat(4096);
  const checksum = store.computePageImageChecksum(payload);
  const goodRecord: any = {
    id: 'r16_img_good', fileName: 'seite.jpg', mimeType: 'image/jpeg',
    base64Data: payload, sizeBytes: 3072, createdAt: Date.now(), checksum
  };
  const goodChunks = store.splitPageImageIntoChunks(goodRecord, 2048);
  await store.deletePageImageRecord('r16_img_good');
  const dataSource: any = {
    getLocalData: () => ({
      lernstudioSets: [{
        id: 'set_r16',
        grammarContent: { pageImageRefs: [{ id: 'r16_img_good' }, { id: 'r16_img_huge' }] }
      }]
    }),
    getSyncState: () => ({}),
    saveMergedData: async () => {},
    updateSyncState: async () => {}
  };
  const fetchedChunkIds: string[] = [];
  const transfer = await orchestrator.syncMissingPageImagesWithPeer({
    peer: { deviceId: 'dev_r16' },
    dataSource,
    chunkSizeChars: 2048,
    transport: {
      fetchManifest: async () => ({
        availableImages: [
          { id: 'r16_img_good', fileName: 'seite.jpg', mimeType: 'image/jpeg', sizeBytes: 3072, createdAt: Date.now(), checksum, totalChunks: goodChunks.length },
          // Unreferenced: must be ignored entirely, never fetched/stored.
          { id: 'r16_img_unreferenced', fileName: 'x.jpg', mimeType: 'image/jpeg', sizeBytes: 3072, createdAt: Date.now(), checksum, totalChunks: 2 },
          // Referenced but declared enormous: failed without fetching.
          { id: 'r16_img_huge', fileName: 'y.jpg', mimeType: 'image/jpeg', sizeBytes: 500 * 1024 * 1024, createdAt: Date.now(), checksum, totalChunks: 9999 }
        ]
      }) as any,
      fetchChunk: async ({ imageId, chunkIndex }: any) => {
        fetchedChunkIds.push(imageId);
        return goodChunks[chunkIndex];
      }
    }
  });
  assert.deepEqual(transfer.transferredIds, ['r16_img_good'], '11: requested good image transfers');
  assert.ok(transfer.failedIds.includes('r16_img_huge'), '11: oversized declared image fails');
  assert.ok(!fetchedChunkIds.includes('r16_img_unreferenced'), '11: unreferenced image never fetched');
  assert.ok(!fetchedChunkIds.includes('r16_img_huge'), '11: oversized image never fetched');
  assert.equal(await store.getPageImageRecord('r16_img_unreferenced'), null,
    '11: unreferenced image never stored');
  await store.deletePageImageRecord('r16_img_good');
  console.log('✓ 11 peer page images: requested-only, per-image + total caps');

  // ---------- 28: partial chunked response is not success ----------
  const deltaBuilder = await import('../services/sync/deltaBuilder');
  const slice = (index: number, total: number): any => ({ records: {}, chunk: { index, total } });
  assert.equal(deltaBuilder.assessChunkedResponseCompleteness([slice(0, 2), slice(1, 2)]).complete, true,
    '28: full slice set is complete');
  const missing = deltaBuilder.assessChunkedResponseCompleteness([slice(0, 3), slice(2, 3)]);
  assert.equal(missing.complete, false, '28: missing slice is incomplete');
  assert.deepEqual(missing.missingIndices, [1], '28: missing index named');
  assert.equal(deltaBuilder.assessChunkedResponseCompleteness([slice(0, 201)]).inconsistent, true,
    '28: over-cap total is inconsistent, never truncated to 200');
  assert.equal(deltaBuilder.assessChunkedResponseCompleteness([slice(0, 2), slice(1, 3)]).inconsistent, true,
    '28: disagreeing totals are inconsistent');
  assert.equal(deltaBuilder.assessChunkedResponseCompleteness([slice(5, 3)]).inconsistent, true,
    '28: out-of-range index is inconsistent');
  assert.equal(deltaBuilder.assessChunkedResponseCompleteness([{ records: {} } as any, slice(0, 2)]).inconsistent, true,
    '28: mixed chunked/unchunked is inconsistent');
  assert.equal(deltaBuilder.assessChunkedResponseCompleteness([{ records: {} } as any]).complete, true,
    '28: plain unchunked response stays valid');
  const syncClientSrc = read('src/services/sync/syncClient.ts');
  assert.ok(syncClientSrc.includes('chunkNum42(r.delta.chunk.index) === idx'),
    '28: fetched slice must be the slice asked for');
  assert.ok(!syncClientSrc.includes('Math.min(200, Math.max(0, ...responses'),
    '28: silent 200-truncation removed');
  console.log('✓ 28 chunked response completeness proven before merging');

  // ---------- 29: rebuild preserves update notifications ----------
  const notif = await import('../services/notificationService');
  assert.equal(notif.shouldCancelPendingNotification({ id: 777001 }), false,
    '29: pending APK-update notification survives rebuild');
  assert.equal(notif.shouldCancelPendingNotification({ id: 987001 }), false,
    '29: pending OTA notification survives rebuild');
  assert.equal(notif.shouldCancelPendingNotification({ id: 9999 }), false,
    '29: active-lesson timer still preserved');
  assert.equal(notif.shouldCancelPendingNotification({ id: 777001 }, { includeReserved: true }), true,
    '29: explicit cancel-all/wipe still removes reserved');
  assert.equal(notif.shouldCancelPendingNotification({ id: 12345, extra: { snoozed: true } }), false,
    '29: snooze still survives rebuild');
  assert.equal(notif.shouldCancelPendingNotification({ id: 12345 }), true,
    '29: ordinary reminders still rebuild');
  console.log('✓ 29 notification rebuild preserves OTA/APK notifications');

  // ---------- 31: PIN lockout race + future clamp ----------
  const localServer = await import('../services/sync/localServer');
  const now = 1_700_000_000_000;
  assert.deepEqual(
    localServer.sanitizePinLockoutState({ failures: 5, lockedUntilMs: now + 10 * 365 * 24 * 3600 * 1000 }, now),
    { failures: 5, lockedUntilMs: now + 60 * 1000 },
    '31: far-future lockout clamped to the 60 s design bound');
  assert.deepEqual(
    localServer.sanitizePinLockoutState({ failures: 3, lockedUntilMs: now - 1 }, now),
    { failures: 0, lockedUntilMs: 0 },
    '31: expired lockout discarded with its count');
  assert.deepEqual(
    localServer.sanitizePinLockoutState({ failures: 999, lockedUntilMs: 0 }, now),
    { failures: 5, lockedUntilMs: 0 },
    '31: failure count clamped');
  const localServerSrc = read('src/services/sync/localServer.ts');
  assert.ok(localServerSrc.includes('generationAtStart !== pinLockoutGeneration'),
    '31: stale load/failure after clear cannot revive the lock');
  assert.ok(localServerSrc.includes('pinLockoutLoadInFlight'),
    '31: concurrent callers join the in-flight load');
  console.log('✓ 31 PIN lockout: generation guard + bounded timeout');

  // ---------- 32: sent markers not re-copied every boot, orphans deleted ----------
  const migration = await import('../services/migrationService');
  memStorage.clear();
  const sentKey = 'gluck_date_dispatched_2026-12-16';
  const sentValue = { stu_1: { time: '10:00', timestamp: 2000 } };
  memStorage.set(sentKey, JSON.stringify(sentValue));
  await withFastFlush(() => migration.migrateFromLocalStorageToIndexedDB());
  const firstCopy = storageMod.__getSimulatedPrimaryDbValueForTests(sentKey);
  assert.deepEqual(firstCopy, sentValue, '32: sent marker still migrates once');
  await withFastFlush(() => migration.migrateFromLocalStorageToIndexedDB());
  assert.equal(storageMod.__getSimulatedPrimaryDbValueForTests(sentKey), firstCopy,
    '32: unchanged marker is NOT re-written on the next boot (same object)');
  // Changed marker still copies.
  const sentValue2 = { stu_1: { time: '10:00', timestamp: 2000 }, stu_2: { time: '11:00', timestamp: 3000 } };
  memStorage.set(sentKey, JSON.stringify(sentValue2));
  await withFastFlush(() => migration.migrateFromLocalStorageToIndexedDB());
  assert.deepEqual(storageMod.__getSimulatedPrimaryDbValueForTests(sentKey), sentValue2,
    '32: changed marker re-copies');
  // Orphan: IndexedDB copy whose localStorage original is gone.
  await fastSet('gluck_queue_orphan_r16', { sentStudentIds: ['stu_9'] });
  memStorage.delete('gluck_queue_orphan_r16'); // setItem mirror removed: local original gone
  assert.ok(storageMod.__getSimulatedPrimaryDbValueForTests('gluck_queue_orphan_r16'),
    '32: orphan seeded in primary');
  await withFastFlush(() => migration.migrateFromLocalStorageToIndexedDB());
  assert.equal(storageMod.__getSimulatedPrimaryDbValueForTests('gluck_queue_orphan_r16'), undefined,
    '32: orphaned sent-marker copy deleted');
  assert.deepEqual(storageMod.__getSimulatedPrimaryDbValueForTests(sentKey), sentValue2,
    '32: live marker copy kept during orphan cleanup');
  console.log('✓ 32 sent markers: copy-on-change only, orphans cleaned');

  // ---------- 33: APK download cancel race (Java, source pins) ----------
  const java = read('android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java');
  assert.ok(java.includes('AtomicReference<DownloadState>'), '33: per-download state object');
  assert.ok(java.includes('activeDownload.compareAndSet(state, null)'),
    '33: finishing thread releases only its own slot');
  assert.ok(java.includes('state.cancelled.set(true)'), '33: cancel targets the active state');
  for (const shared of ['downloadInProgress', 'downloadCancelled', 'downloadCompleted', 'activeDownloadConnection']) {
    assert.ok(!java.includes(shared), `33: shared field ${shared} gone`);
  }
  console.log('✓ 33 APK download state is per-download (Java not compiled here)');

  // ---------- 34: wipe preserves HLC from every copy ----------
  memStorage.clear();
  const hlcIdb = { pt: now + 5000, c: 7 };
  await fastSet('dl_hlc_state_v1', hlcIdb);
  memStorage.set('dl_hlc_state_v1', JSON.stringify({ pt: now, c: 1 })); // stale seed
  memStorage.set('dl_groups', JSON.stringify([{ id: 'g1' }]));
  await fastSet('dl_groups', [{ id: 'g1' }]);
  await withFastFlush(() => storage.clear());
  assert.deepEqual(storageMod.__getSimulatedPrimaryDbValueForTests('dl_hlc_state_v1'), hlcIdb,
    '34: HLC restored into primary store at the max value');
  assert.deepEqual(JSON.parse(memStorage.get('dl_hlc_state_v1') || 'null'), hlcIdb,
    '34: localStorage seed restored to the max, not the stale copy');
  assert.equal(storageMod.__getSimulatedPrimaryDbValueForTests('dl_groups'), undefined,
    '34: user data still wiped from primary');
  assert.equal(memStorage.has('dl_groups'), false, '34: user data still wiped from localStorage');
  // HLC only in IndexedDB (seed missing entirely) also survives.
  memStorage.delete('dl_hlc_state_v1');
  await withFastFlush(() => storage.clear());
  assert.deepEqual(storageMod.__getSimulatedPrimaryDbValueForTests('dl_hlc_state_v1'), hlcIdb,
    '34: IDB-only HLC survives wipe');
  assert.deepEqual(JSON.parse(memStorage.get('dl_hlc_state_v1') || 'null'), hlcIdb,
    '34: seed re-created from the IDB copy');
  console.log('✓ 34 wipe preserves HLC clock from both stores (max wins)');

  console.log('✅ review16Sync: all checks passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
