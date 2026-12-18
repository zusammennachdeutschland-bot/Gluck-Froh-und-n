import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review20 fix team SYNC/BACKUP/OTA (partitions 15 P2P + 16 backup +
// 17 OTA + broad sync dedupe). Behavioural where importable in Node;
// source assertions for wiring that needs a device/browser.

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
let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

async function run() {
  const storageMod = await import('../services/storageService');
  const { storage } = storageMod;
  storageMod.__setSimulatePrimaryDbForTests(true);

  // ---- P2: flushPendingWrites must not false-resolve ----
  await check('flush rejects when a pending write fails; other keys still flush', async () => {
    const bad = storage.setItem('r20_bad_key', { v: 1 });
    bad.catch(() => {});
    const good = storage.setItem('r20_good_key', { v: 2 });
    storageMod.__setStorageFailureHookForTests((op: string, key: string) => {
      if (op === 'set' && key === 'r20_bad_key') throw new Error('disk full');
    });
    await assert.rejects(() => storage.flushPendingWrites(), /disk full/);
    storageMod.__setStorageFailureHookForTests(null);
    await good;
    assert.equal(storageMod.__getSimulatedPrimaryDbValueForTests('r20_good_key')?.v, 2);
    // verify* keeps its boolean contract instead of throwing
    const bad2 = storage.setItem('r20_bad_key2', { v: 3 });
    bad2.catch(() => {});
    storageMod.__setStorageFailureHookForTests((op: string, key: string) => {
      if (op === 'set' && key === 'r20_bad_key2') throw new Error('disk full');
    });
    assert.equal(await storage.verifyDurableReadBack(['r20_good_key']), false);
    storageMod.__setStorageFailureHookForTests(null);
    await storage.flushPendingWrites();
  });

  const merge = await import('../services/sync/mergeEngine');

  await check('parseTimestampMs: numeric-string, seconds-epoch, Firestore, Infinity', () => {
    assert.equal(merge.parseTimestampMs('1735689600000'), 1735689600000);
    assert.equal(merge.parseTimestampMs(1735689600), 1735689600000);
    assert.equal(merge.parseTimestampMs('1735689600'), 1735689600000);
    assert.equal(merge.parseTimestampMs({ seconds: 1735689600, nanoseconds: 500000000 }), 1735689600500);
    assert.equal(merge.parseTimestampMs({ _seconds: 1735689600 }), 1735689600000);
    assert.equal(merge.parseTimestampMs(Infinity), 0);
    assert.equal(merge.parseTimestampMs(NaN), 0);
    assert.equal(merge.parseTimestampMs('2025-01-01T00:00:00.000Z'), 1735689600000);
    assert.equal(merge.parseTimestampMs(null), 0);
  });

  await check('mergeDeletedItems preserves + unions unlinkedStudentIds', () => {
    const merged = merge.mergeDeletedItems(
      [{ item: { id: 'g1', name: 'A' }, deletedAt: '2025-01-02T00:00:00Z', unlinkedStudentIds: ['s1', 's2'] }],
      [{ item: { id: 'g1', name: 'A2' }, deletedAt: '2025-01-01T00:00:00Z', unlinkedStudentIds: ['s2', 's3'] }]
    );
    assert.equal(merged.length, 1);
    assert.deepEqual([...(merged[0].unlinkedStudentIds || [])].sort(), ['s1', 's2', 's3']);
  });

  await check('mergeRecentlyDeleted preserves unknown (newer-version) trash buckets', () => {
    const merged: any = merge.mergeRecentlyDeleted(
      { students: [], groups: [], lessons: [] } as any,
      {
        students: [], groups: [], lessons: [],
        certificates: [{ item: { id: 'c1' }, deletedAt: '2025-01-01T00:00:00Z' }]
      } as any
    );
    assert.equal(merged.certificates?.length, 1);
    assert.equal(merged.certificates[0].item.id, 'c1');
  });

  const backup = await import('../services/autoBackupSnapshots');
  await check('NaN/Infinity byteSize cannot disable the backup size cap', () => {
    const metas = [
      { date: '2025-01-03', timestamp: '', byteSize: NaN },
      { date: '2025-01-02', timestamp: '', byteSize: 15 * 1024 * 1024 },
      { date: '2025-01-01', timestamp: '', byteSize: 15 * 1024 * 1024 }
    ];
    const kept = backup.pruneAutoBackupSnapshotMetas(metas as any, 10, 20 * 1024 * 1024);
    assert.equal(kept.length, 2);
    assert.equal(kept[0].byteSize, 0);
    assert.equal(backup.sanitizeAutoBackupByteSize(Infinity), 0);
    assert.equal(backup.sanitizeAutoBackupByteSize(-5), 0);
    // NaN count/cap inputs fall back safely instead of keeping everything
    assert.equal(backup.pruneAutoBackupSnapshotMetas(metas as any, NaN, NaN).length, 1);
  });

  const safety = await import('../services/sync/backupSafetyService');
  await check('backup restore reconciliation: NaN counter/revision cannot poison', () => {
    const res = safety.reconcileSyncStateAfterRestore(
      { students: [{ id: 's1', originRevision: Infinity }, { id: 's2', originRevision: 7 }] },
      { localRevisionCounter: NaN } as any
    );
    assert.equal(res.nextRevisionCounter, 107);
  });

  const installer = await import('../shared/appUpdateInstallerPlugin');
  await check('fetchApkAssetSize queries by tag (no first-page pagination limit)', async () => {
    let seenUrl = '';
    const size = await installer.fetchApkAssetSize('apk-9999', (async (url: string) => {
      seenUrl = url;
      return {
        ok: true,
        json: async () => ({
          tag_name: 'apk-9999',
          assets: [{ name: 'app-release.apk', size: 123456 }]
        })
      };
    }) as any);
    assert.equal(size, 123456);
    assert.ok(seenUrl.endsWith('/releases/tags/apk-9999'), seenUrl);
    assert.equal(await installer.fetchApkAssetSize('../evil', (async () => { throw new Error('must not fetch'); }) as any), null);
  });

  await check('Wi-Fi-only write evicts dead Firestore keys and retries on quota', () => {
    const store = new Map<string, string>([['firestore_clients_x', 'dead']]);
    let failFirst = true;
    const fake: any = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (failFirst && k === installer.UPDATE_WIFI_ONLY_STORAGE_KEY) {
          failFirst = false;
          throw new Error('quota');
        }
        store.set(k, v);
      },
      removeItem: (k: string) => { store.delete(k); },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; }
    };
    assert.equal(installer.writeWifiOnlyUpdateSetting(true, fake), true);
    assert.equal(store.get(installer.UPDATE_WIFI_ONLY_STORAGE_KEY), 'true');
    assert.equal(store.has('firestore_clients_x'), false);
  });

  await check('ready-APK record: malformed records never read back as ready', () => {
    const store = new Map<string, string>();
    const fake: any = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      get length() { return store.size; }
    };
    installer.writeReadyApkRecord({ tag: 'apk-1', versionCode: NaN, bytes: Infinity, sha256: null } as any, fake);
    assert.equal(installer.readReadyApkRecord(fake), null);
    installer.writeReadyApkRecord({ tag: 'apk-2', versionCode: 987, bytes: 1000, sha256: null }, fake);
    assert.equal(installer.readReadyApkRecord(fake)?.tag, 'apk-2');
    assert.equal(installer.isReadyApkForRelease(
      { tag: 'apk-2', versionCode: 987, bytes: NaN, sha256: null } as any,
      { tag: 'apk-2', sizeBytes: null }
    ), false);
    installer.writeReadyApkRecord(null, fake);
  });

  const orchestrator = await import('../services/sync/syncOrchestrator');
  await check('page-image transfer: concurrent calls for one peer join one run', async () => {
    let manifestCalls = 0;
    const transport = {
      fetchManifest: async () => {
        manifestCalls++;
        await new Promise((r) => setTimeout(r, 30));
        return { availableImages: [] };
      },
      fetchChunk: async () => { throw new Error('no chunks expected'); }
    };
    const dataSource: any = {
      getLocalData: () => ({
        lernstudioSets: [{ id: 'set1', grammarContent: { pageImageRefs: [{ id: 'img-r20-1' }] } }]
      }),
      getSyncState: () => ({ localDeviceId: 'me', pairedPeers: [] }),
      saveMergedData: async () => {},
      updateSyncState: async () => {}
    };
    const [a, b] = await Promise.all([
      orchestrator.syncMissingPageImagesWithPeer({ peer: { deviceId: 'peer-r20' }, dataSource, transport }),
      orchestrator.syncMissingPageImagesWithPeer({ peer: { deviceId: 'peer-r20' }, dataSource, transport })
    ]);
    assert.equal(manifestCalls, 1);
    assert.deepEqual(a, b);
  });

  const localServer = await import('../services/sync/localServer');
  await check('host-start PIN: fresh sync state wins over stale caller snapshot', async () => {
    const fresh: any = {
      localDeviceId: 'me', localDeviceName: 'Me',
      pairedPeers: [{ deviceId: 'new-peer' }],
      peerWatermarkTable: { 'new-peer': { me: 42 } },
      localRevisionCounter: 99,
      pairingPin: '123456', pairingPinExpiresAt: Date.now() + 60000
    };
    const stale: any = {
      ...fresh, pairedPeers: [], peerWatermarkTable: {}, localRevisionCounter: 1,
      pairingPin: '000000', pairingPinExpiresAt: Date.now() - 1000
    };
    let written: any = null;
    const ds: any = {
      getLocalData: () => ({}),
      getSyncState: () => fresh,
      saveMergedData: async () => {},
      updateSyncState: async (s: any) => { written = s; }
    };
    const res = await localServer.getOrEnsureActivePairingPin(stale, ds);
    assert.equal(res.pin, '123456');
    assert.equal(written, null, 'valid fresh PIN must not trigger a stale-base write');
  });

  const dl = await import('../services/downloadedFilesService');
  await check('downloaded-files meta preserves original origin (no re-claim)', () => {
    const meta = dl.toDownloadedFileSyncMeta({
      id: 'f1', title: 't', fileName: 'f.pdf', category: 'parent_reports',
      subFolder: '', actionType: 'download_pdf', format: 'pdf',
      createdAt: '2025-01-01T00:00:00Z', dateStr: '2025-01-01',
      fullStoragePath: '', remoteOnly: true,
      originDeviceId: 'peer-device', originRevision: 5
    } as any);
    assert.equal(meta?.originDeviceId, 'peer-device');
    assert.equal(meta?.originRevision, 5);
    const merged = dl.mergeDownloadedFilesMetadata([], [meta as any]);
    assert.equal(merged[0].originDeviceId, 'peer-device');
  });

  await check('source wiring: authenticated rediscovery, presence liveness/sequencing, stale host guard, unknown collections', () => {
    const discovery = read('src/services/sync/discoveryService.ts');
    assert.ok(discovery.includes('sendHeartbeat(peer)'));
    assert.ok(!discovery.includes('pingPeer(peer.deviceId)'));
    const presence = read('src/services/sync/presenceRoom.ts');
    assert.ok(presence.includes('joinerLivenessTimer'));
    assert.ok(presence.includes('connClosed'));
    assert.ok(presence.includes('membersApplySeq'));
    const peerNet = read('src/services/sync/peerNetwork.ts');
    assert.ok(peerNet.includes('const superseded'));
    const appCtx = read('src/context/AppContext.tsx');
    assert.ok(appCtx.includes('dl_sync_unknown_collections'));
    assert.ok(appCtx.includes('originRevision: meta.originRevision || 1'));
    assert.ok(!appCtx.includes('originRevision: syncRevisionRef.current || 1'));
  });

  console.log(`review20FixSync: ${passed} checks passed`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
