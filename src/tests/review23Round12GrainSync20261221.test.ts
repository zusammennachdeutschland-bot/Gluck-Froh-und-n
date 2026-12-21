import assert from 'node:assert/strict';

/**
 * Review23 ROUND12 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-11 deduped): untouched modules
 * (peerNetwork error codes, localServer response slices,
 * firestoreReadFreshness, mirrorSettings wrapper, appUpdateInstaller
 * ready record, dataSanitizer emergency backups, syncHistoryService
 * load-failure retention, lessonPersistenceEngine merge,
 * zoomCalendarCleanup blocking selection, backupSafetyService).
 * Unwired on purpose: run directly with
 * `TZ=Africa/Cairo tsx src/tests/review23Round12GrainSync20261221.test.ts`.
 */
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost' },
};
(globalThis as any).document = { addEventListener: () => {}, hidden: false, visibilityState: 'visible' };
(globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };

let passed = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

async function main(): Promise<void> {
  const now = Date.now();

  // Seed freshness BEFORE first read (memory cache starts empty):
  // mirror stamp is 1h in the future (malformed/stale), portal fresh.
  mem.set('dl_last_firestore_read_mirror', String(now + 60 * 60 * 1000));
  mem.set('dl_last_firestore_read_portal', String(now - 10 * 60 * 1000));
  mem.set('dl_mirror_provider', 'both');

  await check('sync history: entry added during load failure is retained + merged', async () => {
    const { storage, __setStorageFailureHookForTests } = await import('../services/storageService');
    const { syncHistoryService } = await import('../services/sync/syncHistoryService');
    await storage.setItem('dl_sync_history_v2', [{
      id: 'hist-stored', timestamp: now - 1000, trigger: 'Manual Sync',
      peerId: 'peer-1', peerName: 'Phone', durationMs: 10,
      uploadedCount: 1, downloadedCount: 2, conflictCount: 0,
      status: 'success', summary: 'stored', transferredCount: 3,
    }] as any);
    await storage.flushPendingWrites();
    __setStorageFailureHookForTests((op, key) => {
      if (op === 'get' && key === 'dl_sync_history_v2') throw new Error('read outage');
    });
    try {
      const added = await syncHistoryService.addEntry({
        id: 'report-new', timestamp: now, peerId: 'peer-1', peerName: 'Phone',
        direction: 'bidirectional', status: 'success', entities: {},
        totalRecordsTransferred: 5, conflictsResolved: 0, durationMs: 20,
      } as any);
      assert.equal(added.id, 'report-new');
    } finally {
      __setStorageFailureHookForTests(null);
    }
    const hist = await syncHistoryService.getHistory();
    assert.deepEqual(hist.map((h) => h.id).sort(), ['hist-stored', 'report-new'],
      'load-failure entry must not vanish on the next successful load');
    await storage.flushPendingWrites();
    const persisted = await storage.getItem<any[]>('dl_sync_history_v2');
    assert.deepEqual((persisted || []).map((h: any) => h.id).sort(),
      ['hist-stored', 'report-new'], 'merged history persisted');
    // A far-future report timestamp must not be pruned into oblivion
    // while addEntry reports success.
    const future = await syncHistoryService.addEntry({
      id: 'report-future', timestamp: now + 365 * 24 * 3600 * 1000,
      peerId: 'peer-1', peerName: 'Phone', direction: 'bidirectional',
      status: 'success', entities: {}, totalRecordsTransferred: 1,
      conflictsResolved: 0, durationMs: 5,
    } as any);
    const hist2 = await syncHistoryService.getHistory();
    assert.ok(hist2.some((h) => h.id === future.id),
      'future-stamped entry actually in history');
    await syncHistoryService.clearHistory();
  });

  await check('peer error codes: device/service are not ICE; unknown code ignored', async () => {
    const { getP2pErrorCode } = await import('../services/sync/peerNetwork');
    assert.equal(getP2pErrorCode(new Error('device id missing')), 'DEVICE_ID_MISSING');
    assert.equal(getP2pErrorCode(new Error('service unavailable')), 'PEER_OFFLINE');
    assert.equal(getP2pErrorCode(new Error('ICE connection failed')), 'ICE_FAILED');
    assert.equal(getP2pErrorCode({ errorCode: 'HACKED', message: 'timed out' }), 'TIMEOUT');
    assert.equal(getP2pErrorCode({ errorCode: 'PIN_LOCKED', message: 'x' }), 'PIN_LOCKED');
  });

  await check('response slices: fractional/NaN index + cache-key collision', async () => {
    const ls = await import('../services/sync/localServer');
    ls.__clearResponseSliceCacheForTests();
    const mkDelta = (n: number, prefix: string): any => ({
      senderDeviceId: 'responder', senderDeviceName: 'Tablet', peerWatermarks: {},
      records: {
        lessons: Array.from({ length: n }, (_, i) => ({
          id: `${prefix}${i}`, updatedAt: i, originRevision: i + 1, originDeviceId: 'responder',
        })),
      },
    });
    const big = mkDelta(600, 'L');
    const s0 = ls.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: big, wantedIndex: 0, isContinuation: false,
    });
    assert.ok(s0?.chunk && s0.chunk.total > 1);
    assert.equal(ls.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: big, wantedIndex: 1.5, isContinuation: true,
    }), null, 'fractional continuation index is not a slice');
    assert.equal(ls.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: big, wantedIndex: NaN, isContinuation: true,
    }), null, 'NaN continuation must not re-serve slice 0');
    const s1 = ls.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: mkDelta(10, 'X'), wantedIndex: 1, isContinuation: true,
    });
    assert.equal(s1?.chunk?.index, 1, 'cache intact after bad indexes');
    // Newline key injection: ('a\nb','c') vs ('a','b\nc') are distinct.
    ls.__clearResponseSliceCacheForTests();
    ls.resolveResponseSlice({
      peerId: 'a\nb', exchangeId: 'c', outboundDelta: big, wantedIndex: 0, isContinuation: false,
    });
    assert.equal(ls.resolveResponseSlice({
      peerId: 'a', exchangeId: 'b\nc', outboundDelta: mkDelta(10, 'X'),
      wantedIndex: 1, isContinuation: true,
    }), null, 'foreign exchange must not read another peer/exchange slices');
    ls.__clearResponseSliceCacheForTests();
  });

  await check('firestore freshness: future mirror stamp is stalest, not hidden', async () => {
    const { getMirrorPortalFreshness } = await import('../shared/firestoreReadFreshness');
    const f = getMirrorPortalFreshness(now);
    assert.equal(f.mirror.isStale, true);
    assert.equal(f.portal.isStale, false);
    assert.equal(f.stalest.scope, 'mirror',
      'stalest must surface the malformed/stale scope, not the fresh one');
  });

  await check('mirror provider: malformed doc falls back to cached choice', async () => {
    const { loadMirrorProvider } = await import('../shared/mirrorSettings');
    const bogus = await loadMirrorProvider(async () => ({
      provider: 'bogus', dailymotionPlayerId: 'player1',
    }));
    assert.equal(bogus.provider, 'both', 'cached P2P choice survives a malformed doc');
    assert.equal(bogus.dailymotionPlayerId, 'player1');
    const empty = await loadMirrorProvider(async () => ({}));
    assert.equal(empty.provider, 'both');
    const valid = await loadMirrorProvider(async () => ({ provider: 'youtube' }));
    assert.equal(valid.provider, 'youtube', 'valid Firestore choice stays authoritative');
  });

  await check('ready APK record: fractional/invalid fields normalized, copy out', async () => {
    const { writeReadyApkRecord, readReadyApkRecord } =
      await import('../shared/appUpdateInstallerPlugin');
    const store = new Map<string, string>();
    const fake: any = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; },
    };
    assert.equal(writeReadyApkRecord(
      { tag: ' apk-9 ', versionCode: 9.9, bytes: 123.9, sha256: 'ZZZ' } as any, fake), true);
    const read = readReadyApkRecord(fake);
    assert.deepEqual(read, { tag: 'apk-9', versionCode: 9, bytes: 123, sha256: null });
    read!.bytes = 999;
    assert.equal(readReadyApkRecord(fake)?.bytes, 123,
      'mutating the returned record must not corrupt session truth');
    writeReadyApkRecord(null, fake);
  });

  await check('lesson merge: newer record lacking payments/grain keeps incoming', async () => {
    const { mergeLessonRecordMonotonically, normalizeStudentPaymentsForLesson } =
      await import('../services/lessonPersistenceEngine');
    const existing: any = {
      id: 'l1', groupId: 'g1', date: '2026-12-21', time: '19:00',
      status: 'scheduled', updatedAt: 2000,
      studentPayments: undefined, grainMeta: undefined,
    };
    const incoming: any = {
      id: 'l1', groupId: 'g1', date: '2026-12-21', time: '19:00',
      status: 'scheduled', updatedAt: 1000,
      studentPayments: { s1: { studentId: 's1', studentName: 'A', paymentStatus: 'paid', amountPaid: 150, amountDue: 150 } },
      grainMeta: { recordingId: 'rec-1' },
    };
    const merged: any = mergeLessonRecordMonotonically(existing, incoming, 'cloud_sync');
    assert.equal(merged.studentPayments?.s1?.amountPaid, 150,
      'undefined on newer side must not erase payment map');
    assert.equal(merged.grainMeta?.recordingId, 'rec-1');
    const norm = normalizeStudentPaymentsForLesson(
      { s1: { studentId: 'OTHER', paymentStatus: 'bogus', amountPaid: -50, amountDue: NaN } } as any,
      [{ id: 's1', name: 'Judy' }] as any, NaN);
    assert.deepEqual(norm?.s1, {
      studentId: 's1', studentName: 'Judy', paymentStatus: 'pending',
      amountPaid: 0, amountDue: 0,
    });
    assert.equal(normalizeStudentPaymentsForLesson([] as any, []), undefined);
  });

  await check('zoom cleanup: duplicate checkpoint cannot hide a planned deletion', async () => {
    const { selectBlockingRemainingZoomMeetings } =
      await import('../services/zoomCalendarCleanupRebuildService');
    const planned: any = {
      meetingId: 'm1', topic: 'T', type: 8, isRecurring: true, joinUrl: '',
      isLive: false, status: 'pending', attempts: 0,
      associatedGroupId: 'g1', associationSource: 'active_session',
    };
    const kept: any = { ...planned, status: 'skipped_kept', associationSource: 'unreferenced_external_or_manual' };
    assert.equal(selectBlockingRemainingZoomMeetings([{ id: 'm1' }], [planned, kept]).length, 1);
    assert.equal(selectBlockingRemainingZoomMeetings([{ id: 'm1' }], [kept, planned]).length, 1);
    assert.equal(selectBlockingRemainingZoomMeetings([{ id: 'm1' }], [kept]).length, 0);
  });

  await check('backup safety: null/corrupt restored data never crashes reconcile', async () => {
    const { reconcileSyncStateAfterRestore } =
      await import('../services/sync/backupSafetyService');
    assert.deepEqual(reconcileSyncStateAfterRestore(null as any,
      { localRevisionCounter: 5 } as any),
      { nextRevisionCounter: 105, totalEntitiesScanned: 0, reconciledWatermarks: {} });
    const r = reconcileSyncStateAfterRestore(
      { x: 'nope', y: [null, { originRevision: 7 }] } as any, null);
    assert.equal(r.nextRevisionCounter, 107);
    assert.equal(r.totalEntitiesScanned, 1);
  });

  await check('emergency backups: absurd timestamp + keys/emptyKeys overlap', async () => {
    const { storage } = await import('../services/storageService');
    const { listEmergencyBackups, restoreEmergencyBackup, sanitizeInitialData } =
      await import('../services/dataSanitizer');
    const ts = String(now - 5000);
    await storage.setItem('dl_emergency_backup_index', [
      { timestamp: '99999999999999999999', keys: ['dl_students'] },
      { timestamp: ts, createdAt: new Date(now - 5000).toISOString(),
        keys: ['dl_students'], emptyKeys: ['dl_students'] },
    ] as any);
    await storage.setItem(`dl_emergency_backup_${ts}_dl_students`, [{ id: 's1', name: 'Judy' }]);
    await storage.setItem('dl_students', []);
    await storage.flushPendingWrites();
    const list = await listEmergencyBackups();
    assert.deepEqual(list.map((e) => e.timestamp), [ts],
      'absurd timestamp skipped, valid backup still listed');
    const restored = await restoreEmergencyBackup(ts);
    assert.ok(restored.restoredKeys.includes('dl_students'));
    assert.ok(!restored.clearedKeys.includes('dl_students'),
      'a saved collection must not also be cleared by emptyKeys overlap');
    await storage.flushPendingWrites();
    assert.deepEqual(await storage.getItem('dl_students'), [{ id: 's1', name: 'Judy' }]);
    // Numeric dismissed ids stringify + dedupe like every other id.
    const sanitized = sanitizeInitialData({
      dl_dismissed_dashboard_lessons: [123, 'abc', 123, null, ''],
    } as any);
    assert.deepEqual(sanitized['dl_dismissed_dashboard_lessons'], ['123', 'abc']);
  });

  console.log(`\nreview23Round12GrainSync: ${passed} checks passed`);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
