/**
 * Review 2026-12-15 OTA/storage/sync batch (P1-4, P2-24..P2-33,
 * P3-42, P3-43). Pure + structural pins; device-only paths (Capgo
 * list/set, WebRTC ICE) are pinned by source assertions.
 * Run: tsx src/tests/review11c20261215.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

(globalThis as any).__TEST_ENV__ = true;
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
  location: { origin: 'https://glueck.example.com' },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};

import {
  isOtaDowngrade, isOtaChecksumError, pickReadyBundleFromDevice
} from '../shared/otaUpdate';
import { shouldWaitForWifi } from '../shared/appUpdateInstallerPlugin';
import {
  storage, isHeavyStorageKey, safeLocalStorageSetItem,
  __setSimulatePrimaryDbForTests, __getSimulatedPrimaryDbValueForTests
} from '../services/storageService';
import { computeWorkspaceDelta, seedWatermarksFromData } from '../services/firebaseWorkspaceSync';
import { handleInboundExchange } from '../services/sync/syncOrchestrator';
import { unpinPresenceKey, PRESENCE_PIN_STALE_MS } from '../services/sync/presenceRoom';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn(); passed += 1; console.log(`  ✓ ${name}`);
}

async function main() {
  // P1-4: restore point is heavy; never mirrored, even on primary failure.
  await check('P1-4 restore-point snapshot never goes to localStorage', async () => {
    assert.equal(isHeavyStorageKey('dl_restore_point_snapshot'), true);
    memStorage.set('dl_restore_point_snapshot', '{"old":true}');
    assert.equal(safeLocalStorageSetItem('dl_restore_point_snapshot', '{"big":1}', true), true);
    assert.equal(memStorage.has('dl_restore_point_snapshot'), false, 'legacy mirror evicted');
    assert.equal(safeLocalStorageSetItem('dl_restore_point_snapshot', '{"big":1}', false), false,
      'primary failure surfaces instead of quota-filling mirror');
    assert.equal(memStorage.has('dl_restore_point_snapshot'), false);
    assert.ok(!src('src/components/SmartBackupCenter.tsx').includes("localStorage.setItem('dl_restore_point_snapshot'"),
      'no direct localStorage mirror in SmartBackupCenter');
  });

  // P2-26: manifest built before the running bundle = downgrade.
  await check('P2-26 APK newer than manifest is a downgrade', () => {
    const apkBuilt = Date.parse('2026-12-15T10:00:00Z');
    assert.equal(isOtaDowngrade(
      { version: 'oldsha', builtAt: '2026-12-14T10:00:00Z' }, 'github', null, apkBuilt), true);
    assert.equal(isOtaDowngrade(
      { version: 'newsha', builtAt: '2026-12-15T11:00:00Z' }, 'github', null, apkBuilt), false);
    assert.equal(isOtaDowngrade(
      { version: 'newsha', builtAt: '2026-12-15T11:00:00Z' }, 'github', null, null), false);
    assert.ok(src('src/shared/otaUpdate.ts').includes('runningBundleBuiltAtMs()'),
      'running build floor wired into check + apply');
  });

  // P2-24/P2-25: unverified/discarded bundle handling.
  await check('P2-24/25 unverified + discarded bundles cannot loop', () => {
    const bundles = [
      { id: 'a', version: 'discarded-sha', status: 'pending', downloaded: '2026-12-15T05:00:00Z' },
      { id: 'b', version: 'other-sha', status: 'pending', downloaded: '2026-12-15T04:00:00Z' }
    ];
    assert.equal(pickReadyBundleFromDevice(bundles, 'run', null, ['discarded-sha'])?.id, 'b',
      'discarded version never re-parked by reconcile');
    // R19-20: excluded wins even when expected (100% timers reconcile
    // seconds after exclusion); a rollback publish un-excludes at
    // download start and re-parks after re-download instead.
    assert.equal(pickReadyBundleFromDevice(bundles, 'run', 'discarded-sha', ['discarded-sha'])?.id, undefined,
      'excluded version never re-parked by reconcile timers');
    const ota = src('src/shared/otaUpdate.ts');
    assert.ok(ota.includes('if (parkedReady?.verified)'), 'only verified bundle short-circuits check');
    assert.ok(ota.includes('fetched.manifest.version !== pending.version'),
      'unverified apply requires manifest naming exactly this version');
    assert.ok(ota.includes('otaDiscardEpoch'), 'in-flight reconcile cannot resurrect discarded bundle');
    assert.ok(ota.includes('rememberDiscardedVersion(pending.version)'), 'discard is remembered');
    // Dec 15 ready/apply invariants stay:
    assert.ok(ota.includes('let pendingMemory'), 'in-memory ready record kept');
    assert.ok(ota.includes("return 'awaiting-approval';\n    }\n    if (shouldWaitForWifi"),
      'verified ready gate still returns before Wi-Fi/download path');
  });

  // P3-42: checksum mismatch is not a connection failure.
  await check('P3-42 checksum error recognised, no cooldown', () => {
    assert.equal(isOtaChecksumError(new Error('Checksum mismatch')), true);
    assert.equal(isOtaChecksumError(new Error('network down')), false);
    assert.ok(src('src/shared/otaUpdate.ts').includes('if (!isOtaChecksumError(lastErr))'),
      'publish-window mismatch does not arm download cooldown');
  });

  // P3-43: wifi-only blocks other/unknown; resume re-checks status.
  await check('P3-43 wifi-only blocks other/unknown, resume re-checks', () => {
    assert.equal(shouldWaitForWifi(true, 'other'), true);
    assert.equal(shouldWaitForWifi(true, 'unknown'), true);
    assert.equal(shouldWaitForWifi(true, 'cellular'), true);
    assert.equal(shouldWaitForWifi(true, 'wifi'), false);
    assert.equal(shouldWaitForWifi(true, 'ethernet'), false);
    assert.equal(shouldWaitForWifi(false, 'cellular'), false);
    const plugin = src('src/shared/appUpdateInstallerPlugin.ts');
    const resume = plugin.slice(plugin.indexOf('export async function onWifiConnected'));
    assert.ok(resume.includes('Network.getStatus()'), 'missed transition re-checked after registering');
  });

  // P2-27: remove/clear order against writes.
  await check('P2-27 remove/clear do not resurrect written keys', async () => {
    __setSimulatePrimaryDbForTests(true);
    const setP = storage.setItem('p227_key', { v: 1 }); // debounced, not flushed
    await storage.removeItem('p227_key');
    await setP;
    assert.equal(await storage.getItem('p227_key'), null, 'removed after pending write flushed');
    assert.equal(__getSimulatedPrimaryDbValueForTests('p227_key'), undefined);
    const setP2 = storage.setItem('p227_key2', { v: 2 });
    await storage.clear();
    await setP2;
    assert.equal(await storage.getItem('p227_key2'), null, 'cleared after pending write flushed');
    const svc = src('src/services/storageService.ts');
    assert.ok(svc.includes('keyWriteChains[key] = removal.catch'), 'removal chained after in-flight writes');
    assert.ok(svc.includes('storageClearBarrier'), 'clear barrier orders in-flight + later writes');
    __setSimulatePrimaryDbForTests(false);
  });

  // P2-28: dead-but-open connection eviction pins.
  await check('P2-28 dead-but-open P2P connection is evicted', () => {
    const peer = src('src/services/sync/peerNetwork.ts');
    assert.ok(peer.includes('isConnectionUsable(existingConn)'), 'reuse checks ICE/connection state');
    assert.ok(peer.includes("state44 === 'disconnected' || state44 === 'closed'"), 'ICE disconnect evicts from reuse map');
    const timeoutBlock = peer.slice(peer.indexOf('const timeout = setTimeout'));
    assert.ok(timeoutBlock.slice(0, 600).includes('evictConnection(targetId, connection)'),
      'request timeout evicts the dead connection');
  });

  // P2-29: local edit during merge (previous key save) survives.
  await check('P2-29 merge re-reads fresh local data per key', async () => {
    const store: Record<string, any[]> = {
      students: [{ id: 's1', updatedAt: 1000 }],
      groups: [{ id: 'g1', updatedAt: 1000 }]
    };
    let state: any = {
      localDeviceId: 'me', localDeviceName: 'Me', localRevisionCounter: 1,
      peerWatermarkTable: {}, protocolVersion: 1,
      pairedPeers: [{ deviceId: 'peer-a', deviceName: 'A', pairingToken: 'tok', lastSyncedTimestamp: 1, isOnline: true, lastHeartbeat: 1, hasCompletedExchange: true }]
    };
    const ds: any = {
      // Mimic AppContext: snapshot copy, array refs shared until replaced.
      getLocalData: () => ({ ...store }),
      getSyncState: () => state,
      saveMergedData: async (key: string, data: any[]) => {
        store[key] = data;
        if (key === 'students') {
          // Local edit landing while the merge loop is between keys.
          store.groups = [...store.groups, { id: 'g-local-edit', updatedAt: 5000 }];
        }
      },
      updateSyncState: async (next: any) => { state = next; }
    };
    await handleInboundExchange({
      senderDeviceId: 'peer-a', senderDeviceName: 'A',
      records: {
        students: [{ id: 's2', updatedAt: 2000 }],
        groups: [{ id: 'g2', updatedAt: 2000 }]
      },
      purgedRecords: [], hasAuthoritativeTombstones: true, peerWatermarks: {}
    } as any, ds, { authenticatedPeerDeviceId: 'peer-a' });
    const groupIds = store.groups.map((g: any) => g.id);
    assert.ok(groupIds.includes('g-local-edit'), `local edit during merge survives (got ${groupIds})`);
    assert.ok(groupIds.includes('g2'), 'incoming group merged');
  });

  // P2-30: partial download honesty pins.
  await check('P2-30 partial workspace download is not presented as valid', () => {
    const ws = src('src/services/firebaseWorkspaceSync.ts');
    assert.ok(ws.includes('isPartial: true'), 'partial flag returned');
    assert.ok(ws.includes('incompleteCategories.length > 0'), 'incomplete categories gate validity');
    assert.ok(ws.includes('missingCategories'), 'missing baseline categories count as partial');
  });

  // P2-31: tombstone watermark stabilizes; save failure surfaces.
  await check('P2-31 tombstone watermark stabilizes, save failure surfaces', () => {
    const uid = 'p231-user';
    memStorage.clear();
    seedWatermarksFromData(uid, { students: [{ id: 's1', name: 'A' }] });
    const first = computeWorkspaceDelta(uid, { students: [] });
    assert.ok(first.changedEntities.students?.some((r: any) => r.id === 's1' && r.deleted),
      'first compute emits the tombstone');
    // Persist next watermarks the way upload does, then recompute later.
    memStorage.set(`gluck_cloud_watermarks_v2_${uid}`, JSON.stringify(first.nextWatermarks));
    const second = computeWorkspaceDelta(uid, { students: [] });
    assert.equal(second.totalChangedCount, 0, 'tombstone does not re-upload forever');
    assert.equal(second.nextWatermarks['e:students:s1'], first.nextWatermarks['e:students:s1'],
      'watermark identical across computes');
    const ws = src('src/services/firebaseWorkspaceSync.ts');
    assert.ok(ws.includes('if (!accSaved || !wmSaved)'), 'watermark save failure returned, not silent');
    assert.ok(ws.includes('if (!seedWatermarksFromData(uid, parsedData)) return false'),
      'ack surfaces watermark seed failure');
  });

  // P2-32: server-only teacher-command re-read.
  await check('P2-32 teacher-command re-read is server-only', () => {
    const listener = src('src/services/teacherCommandListener.ts');
    assert.ok(listener.includes('getDocFromServer'), 're-read bypasses persistent cache');
    assert.ok(!/\bgetDoc\(/.test(listener), 'no cache-serving getDoc left');
  });

  // P2-33: unpin exists + wired to unpair; stale pin can re-pin.
  await check('P2-33 presence pin can be forgotten / goes stale', () => {
    assert.equal(typeof unpinPresenceKey, 'function');
    assert.ok(PRESENCE_PIN_STALE_MS > 0);
    unpinPresenceKey('no-such-device'); // no throw
    assert.ok(src('src/context/AppContext.tsx').includes('unpinPresenceKey(peerId)'),
      'unpair forgets the pin');
    assert.ok(src('src/services/sync/presenceRoom.ts').includes('repinStale'),
      'stale unseen pin yields to a validly-signed new key');
  });

  console.log(`review11c20261215: all ${passed} checks passed`);
}

main().catch((err) => { console.error(err); process.exit(1); });
