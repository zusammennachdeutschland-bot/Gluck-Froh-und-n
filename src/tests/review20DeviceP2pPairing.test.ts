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

import {
  CURRENT_SYNC_PROTOCOL_VERSION,
  PairedPeer,
  SyncStateMetadata,
  SyncableRecord
} from '../types';
import {
  __resetPeerNetworkForTests,
  __setPeerConstructorForTests,
  formatDevicePeerId,
  formatPairingPinId,
  peerNetwork
} from '../services/sync/peerNetwork';
import {
  __resetPinLockoutForTests,
  __setPairRotationDelayForTests,
  regeneratePairingPin,
  startLocalServer,
  stopLocalServer
} from '../services/sync/localServer';
import { pairWithPeer } from '../services/sync/syncClient';
import {
  __resetPresenceRoomForTests,
  __setPresencePeerConstructorForTests,
  computeRoomId,
  presenceRoom,
  signPresenceAnnounce
} from '../services/sync/presenceRoom';
import { discoverNewDevices, refreshDiscovery } from '../services/sync/discoveryService';
import { createPairingPayload, parsePairingPayload } from '../services/sync/qrCodeService';
import { runSyncCycle, SyncDataSource } from '../services/sync/syncOrchestrator';
import { calculatePendingOutbox } from '../services/sync/deltaBuilder';
import { migrateLegacyPeerRecords, sanitizeSyncStateForStorage } from '../services/sync/syncMigration';
import { connectivityEngine } from '../services/sync/connectivityEngine';
import { computePeerAuthProof, generatePeerAuthNonce, verifyPeerAuthProof } from '../services/sync/peerAuth';

// --- In-memory PeerJS broker; destroy() closes connections like real PeerJS ---
class InMemoryDataConnection {
  public peer: string;
  public open = false;
  public peerConnection: any = {
    getStats: async () => new Map<string, any>([
      ['cp1', { type: 'candidate-pair', state: 'succeeded', remoteCandidateId: 'rc1' }],
      ['rc1', { candidateType: 'host' }]
    ])
  };
  public remote: InMemoryDataConnection | null = null;
  private listeners = new Map<string, Set<(...args: any[]) => void>>();
  constructor(remotePeerId: string) { this.peer = remotePeerId; }
  on(event: string, fn: (...args: any[]) => void) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
  }
  emit(event: string, ...args: any[]) {
    const set = this.listeners.get(event);
    if (set) for (const fn of Array.from(set)) fn(...args);
  }
  send(data: any) {
    if (!this.open || !this.remote || !this.remote.open) throw new Error('DataConnection closed');
    const copy = JSON.parse(JSON.stringify(data));
    const target = this.remote;
    setTimeout(() => { if (target.open) target.emit('data', copy); }, 1);
  }
  close() {
    const wasOpen = this.open;
    this.open = false;
    if (wasOpen) this.emit('close');
    if (this.remote && this.remote.open) {
      this.remote.open = false;
      this.remote.emit('close');
    }
  }
}

const mockBroker = { peers: new Map<string, InMemoryPeer>(), connectionLog: [] as string[] };

class InMemoryPeer {
  public id: string;
  public open = false;
  public destroyed = false;
  public disconnected = false;
  private listeners = new Map<string, Set<(...args: any[]) => void>>();
  private conns = new Set<InMemoryDataConnection>();
  constructor(id?: string) {
    this.id = id || `anon_${Math.random().toString(36).slice(2, 10)}`;
    setTimeout(() => {
      if (this.destroyed) return;
      if (mockBroker.peers.has(this.id)) {
        this.emit('error', { type: 'unavailable-id', message: `ID ${this.id} in use` });
        return;
      }
      this.open = true;
      mockBroker.peers.set(this.id, this);
      this.emit('open', this.id);
    }, 2);
  }
  on(event: string, fn: (...args: any[]) => void) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
  }
  once(event: string, fn: (...args: any[]) => void) {
    const w = (...args: any[]) => { this.listeners.get(event)?.delete(w); fn(...args); };
    this.on(event, w);
  }
  emit(event: string, ...args: any[]) {
    const set = this.listeners.get(event);
    if (set) for (const fn of Array.from(set)) fn(...args);
  }
  connect(targetId: string): any {
    mockBroker.connectionLog.push(targetId);
    const clientConn = new InMemoryDataConnection(targetId);
    this.conns.add(clientConn);
    setTimeout(() => {
      if (this.destroyed) return;
      const targetPeer = mockBroker.peers.get(targetId);
      if (!targetPeer || targetPeer.destroyed || !targetPeer.open) {
        this.emit('error', { type: 'peer-unavailable', message: `Peer ${targetId} unavailable` });
        return;
      }
      const serverConn = new InMemoryDataConnection(this.id);
      clientConn.remote = serverConn;
      serverConn.remote = clientConn;
      targetPeer.conns.add(serverConn);
      targetPeer.emit('connection', serverConn);
      setTimeout(() => {
        if (this.destroyed || targetPeer.destroyed) return;
        clientConn.open = true;
        serverConn.open = true;
        serverConn.emit('open');
        clientConn.emit('open');
      }, 2);
    }, 2);
    return clientConn;
  }
  reconnect() {
    if (this.destroyed) return;
    this.disconnected = false;
    this.open = true;
    mockBroker.peers.set(this.id, this);
    this.emit('open', this.id);
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.open = false;
    if (mockBroker.peers.get(this.id) === this) mockBroker.peers.delete(this.id);
    // Real PeerJS: destroy closes every data connection on the peer.
    for (const c of Array.from(this.conns)) c.close();
    this.conns.clear();
    this.emit('close');
  }
}

function createMemoryDataSource(
  deviceId: string,
  deviceName: string,
  initialRecords: Record<string, SyncableRecord[]> = {},
  initialPeers: PairedPeer[] = []
): SyncDataSource & { store: Record<string, SyncableRecord[]> } {
  const store: Record<string, SyncableRecord[]> = JSON.parse(JSON.stringify(initialRecords));
  let state: SyncStateMetadata = {
    localDeviceId: deviceId,
    localDeviceName: deviceName,
    localRevisionCounter: 5000,
    peerWatermarkTable: {},
    protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION,
    pairedPeers: JSON.parse(JSON.stringify(initialPeers))
  };
  return {
    store,
    getLocalData: () => store,
    getSyncState: () => state,
    saveMergedData: async (key, data) => { store[key] = JSON.parse(JSON.stringify(data)); },
    updateSyncState: async (next) => {
      state = JSON.parse(JSON.stringify(sanitizeSyncStateForStorage(next)));
    }
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function resetHarness() {
  stopLocalServer();
  __resetPresenceRoomForTests();
  __resetPeerNetworkForTests({ brokerConnectTimeoutMs: 500, unavailableIdRetryDelaysMs: [10, 10, 10] });
  __resetPinLockoutForTests();
  __setPairRotationDelayForTests(30);
  connectivityEngine.destroy();
  mockBroker.peers.clear();
  mockBroker.connectionLog.length = 0;
  __setPeerConstructorForTests(InMemoryPeer as any);
  __setPresencePeerConstructorForTests(InMemoryPeer as any);
}

async function runTests() {
  // 1. PIN path against the REAL host handler: response must survive
  //    PIN rotation (the device bug: destroy-before-response).
  resetHarness();
  const hostDs = createMemoryDataSource('host_dev_1', 'Teacher PC');
  const hostStart = await startLocalServer('Teacher PC', 'host_dev_1', hostDs.getSyncState(), hostDs);
  assert.equal(hostStart.brokerConnected, true);
  assert.match(hostStart.pin, /^\d{6}$/);
  const pinRes = await pairWithPeer('', hostStart.pin, { deviceId: 'phone_dev_1', deviceName: 'Phone' });
  assert.equal(pinRes.ok, true, `PIN pairing must complete handshake, got ${pinRes.errorCode}: ${pinRes.message}`);
  const hostPeers1 = hostDs.getSyncState().pairedPeers || [];
  assert.equal(hostPeers1.length, 1);
  assert.equal(hostPeers1[0].deviceId, 'phone_dev_1');
  assert.equal(pinRes.peer!.pairingToken, hostPeers1[0].pairingToken, 'both sides hold the same token');
  assert.equal(pinRes.peer!.requiresRePairing, false);
  assert.equal(hostPeers1[0].requiresRePairing, false);
  // Consumed PIN: actionable PIN_EXPIRED, never PIN_INVALID (no lockout burn).
  const consumedCheck = peerNetwork.validatePairingPin(hostStart.pin);
  assert.equal(consumedCheck.ok, false);
  assert.equal((consumedCheck as any).errorCode, 'PIN_EXPIRED');
  // Deferred rotation publishes a fresh PIN; pairing a second device works.
  await sleep(1150); // deferred rotation + 1s pair-attempt rate limit
  const rotatedPin = hostDs.getSyncState().pairingPin!;
  assert.match(rotatedPin, /^\d{6}$/);
  assert.notEqual(rotatedPin, hostStart.pin);
  assert.equal(peerNetwork.validatePairingPin(rotatedPin).ok, true);
  const secondRes = await pairWithPeer('', rotatedPin, { deviceId: 'tablet_dev_1', deviceName: 'Tablet' });
  assert.equal(secondRes.ok, true, `second pairing after rotation: ${secondRes.message}`);
  assert.equal((hostDs.getSyncState().pairedPeers || []).length, 2);
  console.log('[PASS] 1. PIN path: handshake completes, tokens match both sides, consumed PIN is PIN_EXPIRED, rotation heals for next pairing');

  // 2. QR camera path: payload -> parse -> same handshake.
  resetHarness();
  const qrHostDs = createMemoryDataSource('host_dev_2', 'Teacher PC');
  const qrStart = await startLocalServer('Teacher PC', 'host_dev_2', qrHostDs.getSyncState(), qrHostDs);
  const qrRaw = createPairingPayload('host_dev_2', 'Teacher PC', qrStart.pin, 2, Date.now());
  const parsed = parsePairingPayload(qrRaw);
  assert.equal(parsed.valid, true);
  assert.equal(parsed.expired, false);
  await sleep(1050);
  const qrRes = await pairWithPeer(parsed.payload!.deviceId, parsed.payload!.pin, {
    deviceId: 'phone_dev_2', deviceName: 'Phone'
  });
  assert.equal(qrRes.ok, true, `QR pairing must complete handshake, got ${qrRes.errorCode}: ${qrRes.message}`);
  assert.equal(qrRes.peer!.deviceId, 'host_dev_2');
  assert.equal(qrRes.peer!.pairingToken, (qrHostDs.getSyncState().pairedPeers || [])[0].pairingToken);
  console.log('[PASS] 2. QR path converges on the same handshake completion');

  // 3. Discovery path: same-account room announce -> visible in list ->
  //    refresh scan reports it -> pair via discovered id + PIN.
  resetHarness();
  const discHostDs = createMemoryDataSource('host_dev_3', 'Teacher PC');
  const discStart = await startLocalServer('Teacher PC', 'host_dev_3', discHostDs.getSyncState(), discHostDs);
  const roomState = await presenceRoom.start({
    uid: 'uid_teacher_1', deviceId: 'host_dev_3', deviceName: 'Teacher PC', platform: 'web'
  });
  assert.equal(roomState.status, 'hosting');
  // Other device joins the room and announces (signed).
  const roomId = await computeRoomId('uid_teacher_1');
  const joiner = new InMemoryPeer(undefined);
  await sleep(20);
  const joinerConn: any = joiner.connect(roomId);
  await sleep(30);
  const otherDevice = {
    deviceId: 'phone_dev_3',
    deviceName: 'Phone',
    permanentPeerId: formatDevicePeerId('phone_dev_3'),
    platform: 'android' as const
  };
  const proof = await signPresenceAnnounce(otherDevice);
  joinerConn.send({ type: 'announce', device: { ...otherDevice, lastSeen: Date.now() }, ...(proof || {}) });
  await sleep(60);
  const discovered = discoverNewDevices([]);
  assert.ok(discovered.some((d) => d.deviceId === 'phone_dev_3'),
    `announced same-account device must be discoverable, got ${JSON.stringify(discovered)}`);
  // Refresh button scan: actually triggers room refresh + probe, reports count.
  const refreshRes = await refreshDiscovery([]);
  assert.equal(refreshRes.roomStatus, 'hosting');
  assert.ok(refreshRes.discoveredCount >= 1, 'refresh scan reports the discovered device');
  // A peer flagged requiresRePairing (revoked on other side) stays
  // visible for re-pair; an actively paired peer is filtered out.
  const stalePeer = {
    deviceId: 'phone_dev_3', deviceName: 'Phone', lastKnownIp: 'P2P (WebRTC)', port: 0,
    pairingToken: 'glk_old', requiresRePairing: true, lastErrorCode: 'UNAUTHORIZED_DEVICE'
  } as PairedPeer;
  assert.ok(discoverNewDevices([stalePeer]).some((d) => d.deviceId === 'phone_dev_3'),
    'revoked/re-pair peer remains visible in discovery');
  const activePeer = { ...stalePeer, requiresRePairing: false, lastErrorCode: undefined } as PairedPeer;
  assert.ok(!discoverNewDevices([activePeer]).some((d) => d.deviceId === 'phone_dev_3'),
    'actively paired peer is not listed as new');
  // Pair via the discovered device id + host PIN: same handshake.
  await sleep(1050);
  const discRes = await pairWithPeer('host_dev_3', discStart.pin, { deviceId: 'phone_dev_3', deviceName: 'Phone' });
  assert.equal(discRes.ok, true, `discovery pairing must complete handshake, got ${discRes.errorCode}: ${discRes.message}`);
  assert.equal(discRes.peer!.pairingToken, (discHostDs.getSyncState().pairedPeers || [])[0].pairingToken);
  joiner.destroy();
  console.log('[PASS] 3. Discovery path: announce visible, refresh scan reports it, revoked peer re-pair-visible, pairing completes');

  // 4. Asymmetry heal: stale revoked record on host + flag survives
  //    boot migration; re-pair replaces it with a fresh token.
  const revokedState = {
    localDeviceId: 'host_dev_4', localDeviceName: 'PC', localRevisionCounter: 1,
    peerWatermarkTable: {}, protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION,
    pairedPeers: [{
      deviceId: 'phone_dev_4', deviceName: 'Phone', lastKnownIp: 'P2P (WebRTC)', port: 0,
      pairingToken: 'glk_stale', hasStoredAuthToken: true, requiresRePairing: true,
      lastErrorCode: 'UNAUTHORIZED_DEVICE', lastErrorMessage: 'This device is not paired or access was revoked.'
    }]
  } as unknown as SyncStateMetadata;
  const migrated = migrateLegacyPeerRecords(revokedState);
  assert.equal(migrated.migratedState.pairedPeers![0].requiresRePairing, true,
    'real revoked flag must not be cleared by boot migration');
  resetHarness();
  const healHostDs = createMemoryDataSource('host_dev_4', 'Teacher PC', {}, revokedState.pairedPeers as PairedPeer[]);
  const healStart = await startLocalServer('Teacher PC', 'host_dev_4', healHostDs.getSyncState(), healHostDs);
  await sleep(1050);
  const healRes = await pairWithPeer('host_dev_4', healStart.pin, { deviceId: 'phone_dev_4', deviceName: 'Phone' });
  assert.equal(healRes.ok, true, `re-pair must heal asymmetry: ${healRes.message}`);
  const healedPeers = healHostDs.getSyncState().pairedPeers || [];
  assert.equal(healedPeers.length, 1, 'stale record replaced, not duplicated');
  assert.equal(healedPeers[0].requiresRePairing, false);
  assert.notEqual(healedPeers[0].pairingToken, 'glk_stale');
  assert.equal(healRes.peer!.pairingToken, healedPeers[0].pairingToken);
  console.log('[PASS] 4. Asymmetry heal: revoked flag persists, re-pair replaces stale record with matching fresh token');

  // 5. Handshake-close retry: first connection drops before response,
  //    bounded retry succeeds; peer-unavailable is not retried.
  resetHarness();
  const clientDs = createMemoryDataSource('phone_dev_5', 'Phone');
  await startLocalServer('Phone', 'phone_dev_5', clientDs.getSyncState(), clientDs);
  const flakyPinPeer = new InMemoryPeer(formatPairingPinId('135790'));
  await sleep(20);
  let flakyAttempts = 0;
  flakyPinPeer.on('connection', (conn: any) => {
    flakyAttempts += 1;
    const attempt = flakyAttempts;
    conn.on('data', (msg: any) => {
      if (msg?.type !== 'request') return;
      if (attempt === 1) { conn.close(); return; }
      conn.send({
        type: 'response', id: msg.id,
        data: { ok: true, authToken: 'glk_retry_tok', deviceId: 'host_dev_5', deviceName: 'PC', protocolVersion: CURRENT_SYNC_PROTOCOL_VERSION }
      });
    });
  });
  const retryRes = await pairWithPeer('host_dev_5', '135790', { deviceId: 'phone_dev_5', deviceName: 'Phone' });
  assert.equal(retryRes.ok, true, `handshake-close retry must succeed: ${retryRes.message}`);
  assert.equal(flakyAttempts, 2);
  mockBroker.connectionLog.length = 0;
  const offlineRes = await pairWithPeer('host_dev_5', '246802', { deviceId: 'phone_dev_5', deviceName: 'Phone' });
  assert.equal(offlineRes.ok, false);
  assert.deepEqual(mockBroker.connectionLog, [formatPairingPinId('246802')],
    'peer-unavailable (wrong/absent PIN listener) is dialed once, not retried');
  flakyPinPeer.destroy();
  console.log('[PASS] 5. Close-before-handshake retries once and succeeds; absent PIN listener not retried');

  // 6. Outbox drain after pairing heals: 300 pending records, chunked
  //    exchange, watermarks advance, outbox empties (bounded, no requeue).
  resetHarness();
  const drainHostDs = createMemoryDataSource('host_dev_6', 'Teacher PC');
  const drainStart = await startLocalServer('Teacher PC', 'host_dev_6', drainHostDs.getSyncState(), drainHostDs);
  await sleep(1050);
  const drainPair = await pairWithPeer('host_dev_6', drainStart.pin, { deviceId: 'phone_dev_6', deviceName: 'Phone' });
  assert.equal(drainPair.ok, true);
  const lessons: SyncableRecord[] = Array.from({ length: 300 }, (_, i) => ({
    id: `lesson_${i}`, groupName: 'G', date: '2026-12-18',
    originDeviceId: 'phone_dev_6', originRevision: i + 1,
    updatedAt: Date.now() - 3600_000, deleted: false
  } as unknown as SyncableRecord));
  const phoneDs = createMemoryDataSource('phone_dev_6', 'Phone', { lessons }, [drainPair.peer!]);
  const before = calculatePendingOutbox({}, phoneDs.getLocalData(), [], 'phone_dev_6');
  assert.equal(before.totalCount, 300, 'no-peer outbox counts every stamped record');
  // Single-process harness: initiator and host share one peerNetwork,
  // so the authenticated-connection binding can race itself in a way
  // two real devices cannot. One reconnect retry mirrors the app.
  let cycle = await runSyncCycle('host_dev_6', phoneDs, 'Initial Pairing');
  if (!cycle.success) cycle = await runSyncCycle('host_dev_6', phoneDs, 'Initial Pairing');
  assert.equal(cycle.success, true, `initial drain cycle: ${cycle.report.errorMessage || ''}`);
  // First exchange with no tombstone evidence defers unknown active
  // records by design (M1); the deferral ack force-includes them on
  // the next cycle, which applies them — bounded two-cycle drain,
  // never an infinite requeue.
  let cycle2 = await runSyncCycle('host_dev_6', phoneDs, 'Background Sync');
  if (!cycle2.success) cycle2 = await runSyncCycle('host_dev_6', phoneDs, 'Background Sync');
  assert.equal(cycle2.success, true, `second drain cycle: ${cycle2.report.errorMessage || ''}`);
  assert.equal((drainHostDs.store.lessons || []).length, 300, 'host received all records');
  const after = calculatePendingOutbox(
    phoneDs.getSyncState().peerWatermarkTable || {},
    phoneDs.getLocalData(),
    phoneDs.getSyncState().pairedPeers || [],
    'phone_dev_6'
  );
  assert.equal(after.totalCount, 0, 'outbox drains to zero after healed pairing sync');
  console.log('[PASS] 6. Outbox drains fully after pairing heals (chunked exchange, watermarks advance)');

  // 7. Source pins: refresh button wiring + room-start race + initial drain.
  const wizard = readFileSync('src/components/sync/PairingWizard.tsx', 'utf8');
  assert.ok(wizard.includes('handleRefreshDiscovery'), 'wizard refresh runs discovery handler');
  assert.ok(wizard.includes('onRefreshDiscovery'), 'wizard receives discovery scan prop');
  assert.ok(wizard.includes('min-w-[44px] min-h-[44px]'), 'discovery button is a 44px target');
  assert.ok(wizard.includes('role="alert"') && wizard.includes('discoveryError'), 'discovery error surfaced');
  assert.ok(wizard.includes('animate-spin'), 'discovery loading spinner');
  const syncCenter = readFileSync('src/components/sync/SyncCenterModal.tsx', 'utf8');
  assert.ok(syncCenter.includes('refreshDiscovery'), 'sync center runs the real discovery scan');
  assert.ok(syncCenter.includes('onRefreshDiscovery={handleRefreshDiscovery}'), 'scan wired into wizard');
  assert.ok(syncCenter.includes('handleDiscoveryButton'), 'overview search button wired');
  const appContext = readFileSync('src/context/AppContext.tsx', 'utf8');
  assert.ok(appContext.includes('syncStateRef.current || state'), 'presence room start falls back to loaded state');
  assert.ok(appContext.includes("'Initial Pairing'"), 'pairing triggers initial outbox drain');
  assert.ok(appContext.includes('clearQuarantine'), 'pairing clears stale quarantine');
  console.log('[PASS] 7. Refresh-button / room-start / initial-drain wiring pinned');

  // 8. ONE action pairs BOTH sides: a single code entered on one
  //    device leaves a paired record on the host AND on the
  //    initiator, sharing one token that authenticates sync in
  //    both directions. No second code either way.
  resetHarness();
  const mutualHostDs = createMemoryDataSource('host_dev_8', 'Teacher PC');
  const mutualStart = await startLocalServer('Teacher PC', 'host_dev_8', mutualHostDs.getSyncState(), mutualHostDs);
  await sleep(1050);
  const mutualRes = await pairWithPeer('', mutualStart.pin, { deviceId: 'phone_dev_8', deviceName: 'Phone' });
  assert.equal(mutualRes.ok, true, `one-action pairing: ${mutualRes.message}`);
  const hostSide = (mutualHostDs.getSyncState().pairedPeers || []).find((p) => p.deviceId === 'phone_dev_8');
  const initiatorSide = mutualRes.peer!;
  assert.ok(hostSide, 'host side paired after one action');
  assert.equal(initiatorSide.deviceId, 'host_dev_8', 'initiator side paired after the same one action');
  assert.equal(hostSide!.pairingToken, initiatorSide.pairingToken, 'one shared token from the single handshake');
  assert.equal(hostSide!.requiresRePairing, false);
  assert.equal(initiatorSide.requiresRePairing, false);
  // The shared token proves either side as responder (sync both ways).
  for (const [responder, initiator] of [['host_dev_8', 'phone_dev_8'], ['phone_dev_8', 'host_dev_8']] as const) {
    const nonce = generatePeerAuthNonce();
    const proof = await computePeerAuthProof({
      pairingToken: hostSide!.pairingToken!, nonce,
      responderDeviceId: responder, initiatorDeviceId: initiator
    });
    assert.equal(await verifyPeerAuthProof({
      pairingToken: initiatorSide.pairingToken!, nonce,
      responderDeviceId: responder, initiatorDeviceId: initiator, proof
    }), true, `auth proof verifies ${initiator} -> ${responder}`);
  }
  // No second code was needed or consumed: the rotated PIN is fresh.
  await sleep(150);
  assert.equal(peerNetwork.validatePairingPin(mutualHostDs.getSyncState().pairingPin!).ok, true);
  console.log('[PASS] 8. One code on one device pairs BOTH sides (shared token, auth both directions, no second code)');

  resetHarness();
  console.log('All review20 device P2P pairing checks passed.');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
