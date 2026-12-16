/**
 * Seventh-pass review 2026-12-09, W5 sync/backup (S7-41..S7-50).
 * Run: ./node_modules/.bin/tsx src/tests/seventhW5Sync.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

(globalThis as any).__TEST_ENV__ = true;
const memStorage = new Map<string, string>();
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
    setItem: (k: string, v: string) => { memStorage.set(k, String(v)); },
    removeItem: (k: string) => { memStorage.delete(k); },
    clear: () => memStorage.clear(),
    key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
    get length() { return memStorage.size; }
  };
}

import { encryptBackupData, decryptBackupData } from '../utils/backupEngine';
import {
  __resetPeerNetworkForTests, __setPeerConstructorForTests, peerNetwork, formatPairingPinId
} from '../services/sync/peerNetwork';
import {
  __resetPresenceRoomForTests, __setPresencePeerConstructorForTests, presenceRoom
} from '../services/sync/presenceRoom';
import { autoSyncEngine } from '../services/sync/autoSyncEngine';
import { presenceService } from '../services/sync/presenceService';
import { pairWithPeer } from '../services/sync/syncClient';
import { regeneratePairingPin, stopLocalServer } from '../services/sync/localServer';
import { handleInboundExchange, runSyncCycle } from '../services/sync/syncOrchestrator';
import { mergeEntities, mergeTeacherSettings } from '../services/sync/mergeEngine';
import { mergeResponseDeltas } from '../services/sync/deltaBuilder';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// --- Fake PeerJS -----------------------------------------------------------
class FakeConn {
  public open = false;
  public sent: any[] = [];
  private listeners = new Map<string, Set<(...a: any[]) => void>>();
  constructor(public peer: string) {}
  on(ev: string, fn: (...a: any[]) => void) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev)!.add(fn);
  }
  emit(ev: string, ...args: any[]) {
    for (const fn of Array.from(this.listeners.get(ev) || [])) fn(...args);
  }
  send(data: any) { this.sent.push(data); }
  close() {
    this.open = false;
    // Real PeerJS close events are not synchronous with close().
    queueMicrotask(() => this.emit('close'));
  }
}
class FakePeer {
  public id: string;
  public open = false;
  public destroyed = false;
  public disconnected = false;
  public conns: FakeConn[] = [];
  private listeners = new Map<string, Set<(...a: any[]) => void>>();
  static instances: FakePeer[] = [];
  static behavior: ((p: FakePeer) => void) | null = null;
  constructor(id?: string) {
    this.id = id || `anon_${Math.random().toString(36).slice(2, 10)}`;
    FakePeer.instances.push(this);
    setTimeout(() => { if (!this.destroyed) FakePeer.behavior?.(this); }, 1);
  }
  on(ev: string, fn: (...a: any[]) => void) {
    if (!this.listeners.has(ev)) this.listeners.set(ev, new Set());
    this.listeners.get(ev)!.add(fn);
  }
  emit(ev: string, ...args: any[]) {
    for (const fn of Array.from(this.listeners.get(ev) || [])) fn(...args);
  }
  openNow() { this.open = true; this.emit('open', this.id); }
  connect(targetId: string): any {
    const conn = new FakeConn(targetId);
    this.conns.push(conn);
    return conn;
  }
  reconnect() {}
  destroy() { this.destroyed = true; this.open = false; }
}
function resetFakes() {
  FakePeer.instances = [];
  FakePeer.behavior = null;
}

function makeDataSource(peerIds: string[], hooks: { onSave?: () => void } = {}) {
  const store: Record<string, any[]> = {};
  let state: any = {
    localDeviceId: 'me-device',
    localDeviceName: 'Me',
    localRevisionCounter: 1,
    peerWatermarkTable: {},
    protocolVersion: 1,
    pairedPeers: peerIds.map((id) => ({
      deviceId: id, deviceName: id, lastKnownIp: 'P2P (WebRTC)', port: 0,
      pairingToken: 'tok-' + id, lastSyncedTimestamp: 1, isOnline: true, lastHeartbeat: 1
    }))
  };
  const ds: any = {
    getLocalData: () => store,
    getSyncState: () => state,
    saveMergedData: async (key: string, data: any[]) => { store[key] = data; hooks.onSave?.(); },
    updateSyncState: async (next: any) => { state = next; }
  };
  return { ds, store, getState: () => state, setState: (s: any) => { state = s; } };
}

async function main() {
  // S7-41: chunked base64 — large encrypted backup round-trips, format stays
  // plain base64 (salt|iv|ciphertext) so existing backups still decrypt.
  await check('S7-41 large encrypted backup round-trips', async () => {
    const payload = { blob: 'x'.repeat(400_000), n: 7 };
    const encrypted = await encryptBackupData(payload, 'pw-123');
    assert.match(encrypted, /^[A-Za-z0-9+/]+={0,2}$/);
    assert.deepEqual(await decryptBackupData(encrypted, 'pw-123'), payload);
    const small = await encryptBackupData({ a: 1 }, 'pw-123');
    assert.deepEqual(await decryptBackupData(small, 'pw-123'), { a: 1 });
  });

  // S7-42a: holder claim failure schedules a retry instead of sticking.
  await check('S7-42 presence room retries after holder failure', async () => {
    resetFakes();
    __resetPresenceRoomForTests();
    presenceRoom.__setFailoverJitterForTests(5, 5);
    (presenceRoom as any).__setWatchdogForTests?.(30);
    __setPresencePeerConstructorForTests(FakePeer as any);
    let roomAttempts = 0;
    FakePeer.behavior = (p) => {
      if (p.id.startsWith('glueck-room-')) {
        roomAttempts += 1;
        if (roomAttempts === 1) p.emit('error', { type: 'network', message: 'broker down' });
        else p.openNow();
      }
    };
    await presenceRoom.start({ uid: 'uid-1', deviceId: 'dev-1', deviceName: 'Phone' });
    await sleep(80);
    assert.equal(presenceRoom.getState().status, 'hosting');
    assert.ok(roomAttempts >= 2, `expected retry, got ${roomAttempts} attempts`);
    presenceRoom.stop('idle');
    __setPresencePeerConstructorForTests(null);
  });

  // S7-42b: joiner that never opens is watchdogged into a new election.
  await check('S7-42 joiner watchdog re-elects', async () => {
    resetFakes();
    __resetPresenceRoomForTests();
    presenceRoom.__setFailoverJitterForTests(5, 5);
    (presenceRoom as any).__setWatchdogForTests?.(30);
    __setPresencePeerConstructorForTests(FakePeer as any);
    let roomAttempts = 0;
    FakePeer.behavior = (p) => {
      if (p.id.startsWith('glueck-room-')) {
        roomAttempts += 1;
        if (roomAttempts === 1) p.emit('error', { type: 'unavailable-id', message: 'taken' });
        else p.openNow();
      }
      // anonymous joiner peer: never opens
    };
    await presenceRoom.start({ uid: 'uid-1', deviceId: 'dev-1', deviceName: 'Phone' });
    await sleep(120);
    assert.equal(presenceRoom.getState().status, 'hosting');
    presenceRoom.stop('idle');
    __setPresencePeerConstructorForTests(null);
  });

  // S7-43: lock heartbeat renewal by owner only + executeSync renews.
  await check('S7-43 sync lock renews for owner only', async () => {
    autoSyncEngine.destroy();
    assert.equal(autoSyncEngine.acquireLock('owner-1'), true);
    assert.equal(typeof (autoSyncEngine as any).renewLock, 'function');
    assert.equal((autoSyncEngine as any).renewLock('owner-1'), true);
    assert.equal((autoSyncEngine as any).renewLock('someone-else'), false);
    assert.equal(autoSyncEngine.isLocked(), true);
    autoSyncEngine.releaseLock('owner-1');
    const src = readFileSync(join(root, 'src/services/sync/autoSyncEngine.ts'), 'utf8');
    assert.match(src, /renewLock\(lockKey\)/);
  });

  // S7-44: background sync visits every online peer sequentially.
  await check('S7-44 background sync is sequential over all peers', async () => {
    const { ds } = makeDataSource(['peer-a', 'peer-b']);
    autoSyncEngine.init(ds);
    presenceService.updatePresenceManually('peer-a', true);
    presenceService.updatePresenceManually('peer-b', true);
    const order: string[] = [];
    (autoSyncEngine as any).executeSync = async (peerId: string) => {
      order.push(peerId + ':start');
      await sleep(peerId === 'peer-a' ? 30 : 1);
      order.push(peerId + ':end');
      return { success: true, report: {} };
    };
    try {
      assert.equal(typeof (autoSyncEngine as any).runBackgroundSyncOnce, 'function');
      await (autoSyncEngine as any).runBackgroundSyncOnce();
      assert.deepEqual(order, ['peer-a:start', 'peer-a:end', 'peer-b:start', 'peer-b:end']);
    } finally {
      delete (autoSyncEngine as any).executeSync;
      autoSyncEngine.destroy();
    }
  });

  // S7-45a: unpairing during a sync cycle is not resurrected by completion.
  await check('S7-45 runSyncCycle completion keeps concurrent unpair', async () => {
    const ctx = makeDataSource(['peer-a', 'peer-b']);
    const res = await runSyncCycle('peer-a', ctx.ds, 'Manual Sync', async () => {
      const s = ctx.getState();
      ctx.setState({
        ...s,
        localDeviceName: 'Renamed',
        pairedPeers: s.pairedPeers.filter((p: any) => p.deviceId !== 'peer-a')
      });
      return {
        senderDeviceId: 'peer-a', senderDeviceName: 'A', records: {},
        purgedRecords: [], hasAuthoritativeTombstones: true, peerWatermarks: {}
      } as any;
    });
    assert.equal(res.success, true);
    assert.deepEqual(ctx.getState().pairedPeers.map((p: any) => p.deviceId), ['peer-b']);
    assert.equal(ctx.getState().localDeviceName, 'Renamed');
  });

  // S7-45b: same for the inbound-exchange completion write.
  await check('S7-45 handleInboundExchange keeps concurrent unpair', async () => {
    let ctx: any;
    ctx = makeDataSource(['peer-a', 'peer-b'], {
      onSave: () => {
        const s = ctx.getState();
        if (s.pairedPeers.some((p: any) => p.deviceId === 'peer-a')) {
          ctx.setState({ ...s, pairedPeers: s.pairedPeers.filter((p: any) => p.deviceId !== 'peer-a') });
        }
      }
    });
    await handleInboundExchange({
      senderDeviceId: 'peer-a', senderDeviceName: 'A',
      records: { students: [{ id: 's1', updatedAt: 1000 }] },
      purgedRecords: [], hasAuthoritativeTombstones: true, peerWatermarks: {}
    } as any, ctx.ds, { authenticatedPeerDeviceId: 'peer-a' });
    assert.deepEqual(ctx.getState().pairedPeers.map((p: any) => p.deviceId), ['peer-b']);
  });

  // S7-46a/b: PIN listener failure is reported, never faked as active.
  await check('S7-46 enablePairingPin fails on unavailable-id and timeout', async () => {
    resetFakes();
    __resetPeerNetworkForTests({ brokerConnectTimeoutMs: 40, unavailableIdRetryDelaysMs: [1] });
    __setPeerConstructorForTests(FakePeer as any);
    FakePeer.behavior = (p) => {
      if (p.id.startsWith('glueck-dev-')) p.openNow();
      else if (p.id === formatPairingPinId('123456')) p.emit('error', { type: 'unavailable-id', message: 'taken' });
      // derived id for 654321: never opens -> timeout
    };
    const host = await peerNetwork.startHost('me-device');
    assert.equal(host.brokerConnected, true);
    const taken = await peerNetwork.enablePairingPin('123456', 60000);
    assert.equal(taken.ok, false);
    assert.equal(taken.errorCode, 'ID_IN_USE');
    assert.equal(peerNetwork.currentPairingPin, null);
    const timedOut = await peerNetwork.enablePairingPin('654321', 60000);
    assert.equal(timedOut.ok, false);
    assert.equal(peerNetwork.currentPairingPin, null);
    __resetPeerNetworkForTests();
    __setPeerConstructorForTests(null);
  });

  // S7-46c: ID_IN_USE renews to a fresh PIN that actually opens.
  await check('S7-46 regeneratePairingPin renews on ID_IN_USE', async () => {
    resetFakes();
    __resetPeerNetworkForTests({ brokerConnectTimeoutMs: 200, unavailableIdRetryDelaysMs: [1] });
    __setPeerConstructorForTests(FakePeer as any);
    const ctx = makeDataSource([]);
    let pinPeers = 0;
    FakePeer.behavior = (p) => {
      if (p.id.startsWith('glueck-dev-')) { p.openNow(); return; }
      pinPeers += 1;
      if (pinPeers === 1) p.emit('error', { type: 'unavailable-id', message: 'taken' });
      else p.openNow();
    };
    await peerNetwork.startHost('me-device');
    const status = await regeneratePairingPin(60000, ctx.ds);
    assert.equal(status.listening, true);
    assert.match(status.pin, /^\d{6}$/);
    const openPinPeer = FakePeer.instances.find((p) => p.id === formatPairingPinId(status.pin));
    assert.ok(openPinPeer && openPinPeer.open, 'shown PIN must have an open listener');
    assert.equal(ctx.getState().pairingPin, status.pin);
    stopLocalServer();
    __resetPeerNetworkForTests();
    __setPeerConstructorForTests(null);
  });

  // S7-46d: pairing verifies the expected deviceId.
  await check('S7-46 pairWithPeer rejects deviceId mismatch', async () => {
    (peerNetwork as any).fetch = async () => ({
      ok: true, deviceId: 'someone-else', deviceName: 'X', authToken: 'tok'
    });
    try {
      const res = await pairWithPeer('expected-device', '123456', { deviceId: 'me', deviceName: 'Me' });
      assert.equal(res.ok, false);
      assert.equal(res.peer, undefined);
    } finally {
      delete (peerNetwork as any).fetch;
    }
  });

  // S7-47: settings array deletions on the newer side are not resurrected;
  // a genuinely newer item from the older side still survives.
  await check('S7-47 settings arrays: deletion wins, newer addition kept', async () => {
    const T = 1_700_000_000_000;
    const local: any = {
      id: 'singleton_teacher_settings', updatedAt: T,
      profile: { schoolSettings: { teachers: [{ id: 't1' }] } },
      inspirationMessages: [{ id: 'm1', text: 'a', isFavorite: false }],
      grainGroupLearningRecords: [{ id: 'g1' }]
    };
    const incoming: any = {
      id: 'singleton_teacher_settings', updatedAt: T - 10000,
      profile: { schoolSettings: { teachers: [{ id: 't1' }, { id: 't2' }] } },
      inspirationMessages: [
        { id: 'm1', text: 'a', isFavorite: false },
        { id: 'm2', text: 'deleted', isFavorite: false, createdAt: new Date(T - 20000).toISOString() },
        { id: 'm3', text: 'new', isFavorite: false, createdAt: new Date(T + 5000).toISOString() }
      ],
      grainGroupLearningRecords: [{ id: 'g1' }, { id: 'g2' }]
    };
    const merged: any = mergeTeacherSettings(local, incoming);
    assert.deepEqual(merged.profile.schoolSettings.teachers.map((t: any) => t.id), ['t1']);
    assert.deepEqual(merged.inspirationMessages.map((m: any) => m.id), ['m1', 'm3']);
    assert.deepEqual(merged.grainGroupLearningRecords.map((g: any) => g.id), ['g1']);
  });

  // S7-48a: closing a replaced connection does not evict the live one.
  await check('S7-48 stale connection close keeps live connection', async () => {
    resetFakes();
    __resetPeerNetworkForTests({ brokerConnectTimeoutMs: 200, unavailableIdRetryDelaysMs: [1] });
    __setPeerConstructorForTests(FakePeer as any);
    FakePeer.behavior = (p) => { if (p.id.startsWith('glueck-dev-')) p.openNow(); };
    await peerNetwork.startHost('me-device');
    const hostPeer = FakePeer.instances.find((p) => p.id === 'glueck-dev-me-device')!;
    const connA = new FakeConn('glueck-dev-peer1');
    hostPeer.emit('connection', connA);
    connA.open = true; connA.emit('open');
    const connB = new FakeConn('glueck-dev-peer1');
    hostPeer.emit('connection', connB);
    connB.open = true; connB.emit('open');
    connA.emit('close');
    const fetchPromise = peerNetwork.fetch('peer1', '/api/sync/ping', {}, 1000);
    await sleep(10);
    assert.equal(hostPeer.conns.length, 0, 'fetch must reuse the live connection');
    assert.equal(connB.sent.length, 1);
    connB.emit('data', { type: 'response', id: connB.sent[0].id, data: { ok: true } });
    assert.deepEqual(await fetchPromise, { ok: true });
    __resetPeerNetworkForTests();
    __setPeerConstructorForTests(null);
  });

  // S7-48b: two pending connects to one target both settle on peer-unavailable.
  await check('S7-48 pending connects settle independently', async () => {
    resetFakes();
    __resetPeerNetworkForTests({ brokerConnectTimeoutMs: 200, unavailableIdRetryDelaysMs: [1] });
    __setPeerConstructorForTests(FakePeer as any);
    FakePeer.behavior = (p) => { if (p.id.startsWith('glueck-dev-')) p.openNow(); };
    await peerNetwork.startHost('me-device');
    const hostPeer = FakePeer.instances.find((p) => p.id === 'glueck-dev-me-device')!;
    const settle = (p: Promise<any>) => p.then(
      () => 'resolved',
      (e: any) => e?.errorCode || 'error'
    );
    const first = settle(peerNetwork.fetch('peer9', '/api/sync/ping', {}, 400));
    const second = settle(peerNetwork.fetch('peer9', '/api/sync/ping', {}, 400));
    await sleep(10);
    hostPeer.emit('error', { type: 'peer-unavailable', message: 'Peer glueck-dev-peer9 unavailable' });
    assert.equal(await first, 'PEER_OFFLINE');
    assert.equal(await second, 'PEER_OFFLINE');
    __resetPeerNetworkForTests();
    __setPeerConstructorForTests(null);
  });

  // S7-49a: ghost presences are pruned on pulse.
  await check('S7-49 presence ghosts pruned', async () => {
    presenceService.stop();
    presenceService.updatePresenceManually('ghost-peer', true);
    presenceService.start(() => []);
    await sleep(20);
    assert.equal(presenceService.getPresences().has('ghost-peer'), false);
    presenceService.stop();
  });

  // S7-49b/c: stop() and overlapping pulses cannot resurrect stale results.
  await check('S7-49 stale heartbeat results discarded', async () => {
    const peer: any = {
      deviceId: 'peer-hb', deviceName: 'HB', lastKnownIp: 'P2P (WebRTC)', port: 0,
      pairingToken: 'tok'
    };
    peerNetwork.myDeviceId = 'me-device';
    const deferreds: Array<{ resolve: (v: any) => void; reject: (e: any) => void }> = [];
    (peerNetwork as any).fetch = () => new Promise((resolve, reject) => {
      deferreds.push({ resolve, reject });
    });
    try {
      presenceService.stop();
      presenceService.start(() => [peer]);
      await sleep(10);
      assert.equal(deferreds.length, 1);
      presenceService.stop();
      deferreds[0].resolve({ ok: true });
      await sleep(10);
      assert.notEqual(presenceService.getDevicePresence('peer-hb')?.isOnline, true);

      deferreds.length = 0;
      presenceService.start(() => [peer]);
      await sleep(10);
      presenceService.pulseHeartbeats();
      await sleep(10);
      // R14-49: overlapping pulse is skipped while one is in flight, so the
      // slow heartbeat's result is applied instead of always superseded.
      assert.equal(deferreds.length, 1);
      deferreds[0].reject(new Error('offline'));
      await sleep(10);
      assert.equal(presenceService.getDevicePresence('peer-hb')?.isOnline, false);
      presenceService.stop();
    } finally {
      delete (peerNetwork as any).fetch;
      presenceService.stop();
    }
  });

  // S7-50a: chunked response merge unions tombstones/events/acks.
  await check('S7-50 mergeResponseDeltas unions chunk extras', async () => {
    const merged: any = mergeResponseDeltas([
      {
        senderDeviceId: 'peer-a', records: { students: [{ id: 's1' }] },
        purgedRecords: [{ id: 'x1', type: 'student', purgedAt: '2026-12-01T00:00:00Z' }],
        syncEvents: [{ id: 'e1', type: 'session_cancelled', payload: {}, timestamp: 1, deviceId: 'peer-a' }],
        hasAuthoritativeTombstones: false,
        peerWatermarks: { 'me-device': { 'peer-a': 3 } }
      },
      {
        senderDeviceId: 'peer-a', records: { lessons: [{ id: 'l1' }] },
        purgedRecords: [
          { id: 'x1', type: 'student', purgedAt: '2026-12-01T00:00:00Z' },
          { id: 'x2', type: 'lesson', purgedAt: '2026-12-02T00:00:00Z' }
        ],
        syncEvents: [{ id: 'e2', type: 'session_cancelled', payload: {}, timestamp: 2, deviceId: 'peer-a' }],
        hasAuthoritativeTombstones: true,
        peerWatermarks: { 'me-device': { 'peer-a': 5, 'peer-b': 2 } }
      }
    ] as any);
    assert.deepEqual(merged.purgedRecords.map((p: any) => p.id).sort(), ['x1', 'x2']);
    assert.deepEqual(merged.syncEvents.map((e: any) => e.id).sort(), ['e1', 'e2']);
    assert.equal(merged.hasAuthoritativeTombstones, true);
    assert.equal(merged.peerWatermarks['me-device']['peer-a'], 5);
    assert.equal(merged.peerWatermarks['me-device']['peer-b'], 2);
  });

  // S7-50b: unknown Lernstudio set insert applies owner/origin checks.
  await check('S7-50 unknown set insert checks owner/origin', async () => {
    const opts: any = {
      entityTypeName: 'lernstudioSets',
      authenticatedPeerDeviceId: 'peer-a',
      knownPeerDeviceIds: ['peer-a', 'me-device']
    };
    const stranger = mergeEntities([], [{
      id: 'set-stranger', createdByUid: 'uid-x', lastModifiedBy: 'uid-x',
      originDeviceId: 'stranger-device', updatedByDeviceId: 'stranger-device', updatedAt: 1000
    }] as any, opts);
    assert.equal(stranger.merged.length, 0);
    const nonOwnerEdit = mergeEntities([], [{
      id: 'set-forged', createdByUid: 'uid-owner', lastModifiedBy: 'uid-other',
      originDeviceId: 'peer-a', updatedByDeviceId: 'peer-a', updatedAt: 1000
    }] as any, opts);
    assert.equal(nonOwnerEdit.merged.length, 0);
    const trusted = mergeEntities([], [{
      id: 'set-ok', createdByUid: 'uid-owner', lastModifiedBy: 'uid-owner',
      originDeviceId: 'peer-a', updatedByDeviceId: 'peer-a', updatedAt: 1000
    }] as any, opts);
    assert.equal(trusted.merged.length, 1);
  });

  console.log(`\nseventhW5Sync: ${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => { console.error(err); process.exit(1); }
);
