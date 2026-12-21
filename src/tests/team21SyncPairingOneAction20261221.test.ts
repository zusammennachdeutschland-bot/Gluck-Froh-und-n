import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

import { CURRENT_SYNC_PROTOCOL_VERSION, SyncStateMetadata, SyncableRecord } from '../types';
import {
  __resetPeerNetworkForTests,
  __setPeerConstructorForTests,
  peerNetwork
} from '../services/sync/peerNetwork';
import {
  __resetPinLockoutForTests,
  getLocalHostStatus,
  regeneratePairingPin,
  startLocalServer,
  stopLocalServer
} from '../services/sync/localServer';
import { pairWithPeer } from '../services/sync/syncClient';
import { sanitizeSyncStateForStorage } from '../services/sync/syncMigration';
import { SyncDataSource } from '../services/sync/syncOrchestrator';

// Minimal in-memory PeerJS broker (destroy closes connections).
class MockConn {
  public open = false;
  public peerConnection: any = { getStats: async () => new Map() };
  public remote: MockConn | null = null;
  private listeners = new Map<string, Set<(...a: any[]) => void>>();
  constructor(public peer: string) {}
  on(e: string, fn: (...a: any[]) => void) {
    if (!this.listeners.has(e)) this.listeners.set(e, new Set());
    this.listeners.get(e)!.add(fn);
  }
  emit(e: string, ...a: any[]) { for (const fn of Array.from(this.listeners.get(e) || [])) fn(...a); }
  send(data: any) {
    if (!this.open || !this.remote?.open) throw new Error('closed');
    const copy = JSON.parse(JSON.stringify(data));
    const t = this.remote;
    setTimeout(() => { if (t.open) t.emit('data', copy); }, 1);
  }
  close() {
    const was = this.open; this.open = false;
    if (was) this.emit('close');
    if (this.remote?.open) { this.remote.open = false; this.remote.emit('close'); }
  }
}
const broker = { peers: new Map<string, MockPeer>() };
class MockPeer {
  public open = false; public destroyed = false; public disconnected = false;
  private listeners = new Map<string, Set<(...a: any[]) => void>>();
  private conns = new Set<MockConn>();
  constructor(public id: string) {
    setTimeout(() => {
      if (this.destroyed) return;
      if (broker.peers.has(this.id)) { this.emit('error', { type: 'unavailable-id', message: 'in use' }); return; }
      this.open = true; broker.peers.set(this.id, this); this.emit('open', this.id);
    }, 2);
  }
  on(e: string, fn: (...a: any[]) => void) {
    if (!this.listeners.has(e)) this.listeners.set(e, new Set());
    this.listeners.get(e)!.add(fn);
  }
  emit(e: string, ...a: any[]) { for (const fn of Array.from(this.listeners.get(e) || [])) fn(...a); }
  connect(targetId: string) {
    const client = new MockConn(targetId); this.conns.add(client);
    setTimeout(() => {
      if (this.destroyed) return;
      const target = broker.peers.get(targetId);
      if (!target || target.destroyed || !target.open) {
        this.emit('error', { type: 'peer-unavailable', message: 'unavailable' }); return;
      }
      const server = new MockConn(this.id);
      client.remote = server; server.remote = client;
      target.conns.add(server); target.emit('connection', server);
      setTimeout(() => {
        if (this.destroyed || target.destroyed) return;
        client.open = true; server.open = true;
        server.emit('open'); client.emit('open');
      }, 2);
    }, 2);
    return client;
  }
  reconnect() { this.disconnected = false; this.open = true; broker.peers.set(this.id, this); this.emit('open', this.id); }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true; this.open = false;
    if (broker.peers.get(this.id) === this) broker.peers.delete(this.id);
    for (const c of Array.from(this.conns)) c.close();
    this.conns.clear(); this.emit('close');
  }
}

function memoryDs(deviceId: string, deviceName: string): SyncDataSource {
  const store: Record<string, SyncableRecord[]> = {};
  let state: SyncStateMetadata = {
    localDeviceId: deviceId, localDeviceName: deviceName,
    localRevisionCounter: 1, peerWatermarkTable: {},
    protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION, pairedPeers: []
  };
  return {
    getLocalData: () => store,
    getSyncState: () => state,
    saveMergedData: async (k, d) => { store[k] = JSON.parse(JSON.stringify(d)); },
    updateSyncState: async (next) => { state = JSON.parse(JSON.stringify(sanitizeSyncStateForStorage(next))); }
  };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

async function run() {
  stopLocalServer();
  __resetPeerNetworkForTests({ brokerConnectTimeoutMs: 500, unavailableIdRetryDelaysMs: [10, 10, 10] });
  __resetPinLockoutForTests();
  broker.peers.clear();
  __setPeerConstructorForTests(MockPeer as any);

  const ds = memoryDs('host21', 'Teacher PC');
  const start = await startLocalServer('Teacher PC', 'host21', ds.getSyncState(), ds);
  assert.equal(start.brokerConnected, true);
  assert.match(start.pin, /^\d{6}$/);
  assert.equal(getLocalHostStatus().pin, start.pin);
  console.log('[PASS] 1. host auto-starts with a live PIN (no generate tap)');

  // Short-TTL PIN auto-renews on expiry: a fresh live code appears
  // with no "New Code" tap, and pairing with it completes in the
  // single enter-the-code action.
  const short = await regeneratePairingPin(1200, ds);
  assert.match(short.pin, /^\d{6}$/);
  await sleep(1900);
  const renewed = getLocalHostStatus();
  assert.match(renewed.pin, /^\d{6}$/, 'expired PIN must auto-renew, not strand on New Code');
  assert.notEqual(renewed.pin, short.pin);
  assert.ok(renewed.pinExpiresAt > Date.now());
  assert.equal(peerNetwork.validatePairingPin(renewed.pin).ok, true);
  const pair = await pairWithPeer('', renewed.pin, { deviceId: 'phone21', deviceName: 'Phone' });
  assert.equal(pair.ok, true, `pair with auto-renewed PIN: ${pair.message}`);
  console.log('[PASS] 2. expired PIN auto-renews; renewed code pairs in one action');

  // Cached host status must never resurrect a dead PIN / broker.
  peerNetwork.disablePairingPin();
  (peerNetwork as any).brokerConnected = false;
  const stale = getLocalHostStatus();
  assert.equal(stale.pin, '', 'dead PIN must not be shown as valid');
  assert.equal(stale.brokerConnected, false);
  assert.equal(stale.listening, false);
  console.log('[PASS] 3. getLocalHostStatus reconciles against live peer state');

  // One-action UI guards (source-level, same style as repo tests).
  const wizard = src('../components/sync/PairingWizard.tsx');
  assert.match(wizard, /nextPin\.length < 6[\s\S]{0,300}handleConnect\(targetDeviceId, nextPin\)/,
    '6th digit auto-connects');
  assert.match(wizard, /pairingInFlightRef/, 'auto-submit cannot double-fire');
  assert.match(wizard, /pinInputRef\.current\?\.focus\(\)/, 'discovered select focuses code entry');
  const center = src('../components/sync/SyncCenterModal.tsx');
  assert.match(center, /!st\.brokerConnected \|\| !st\.pin/, 'SyncCenter revives a dead PIN on open');
  assert.match(center, /roomStatus === 'connecting'/, 'discovery connecting is not blamed on other device');
  for (const p of ['../components/Header.tsx', '../components/desktop/DesktopSidebar.tsx', '../components/desktop/DesktopTopBar.tsx']) {
    const s = src(p);
    assert.doesNotMatch(s, /if \(!syncState\) return;\s*\n\s*const localDevice/,
      `${p}: onPair must not silently resolve as paired`);
  }
  // No Firestore in the P2P pairing/discovery path.
  for (const p of ['../services/sync/localServer.ts', '../services/sync/discoveryService.ts',
    '../services/sync/presenceRoom.ts', '../services/sync/syncClient.ts', '../services/sync/peerNetwork.ts']) {
    assert.doesNotMatch(src(p), /from 'firebase|collection\(|onSnapshot|setDoc/,
      `${p}: no Firestore sync`);
  }
  console.log('[PASS] 4. one-action UI + no-Firestore guards');

  stopLocalServer();
  console.log('team21SyncPairingOneAction20261221: all passed');
}
run().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
