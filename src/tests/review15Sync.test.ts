/**
 * Fifteenth review 2026-12-16, sync/storage/OTA/Android track:
 * problems 8,9,10,11,12,13,28,29,30,31,32,33.
 * Run: ./node_modules/.bin/tsx src/tests/review15Sync.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __getSimulatedPrimaryDbValueForTests
} from '../services/storageService';
import { migrateFromLocalStorageToIndexedDB } from '../services/migrationService';
import {
  HybridLogicalClock,
  isValidHlcStamp,
  HLC_STORAGE_KEY
} from '../services/sync/hlcClock';
import {
  peerNetwork,
  __resetPeerNetworkForTests,
  __setPeerConstructorForTests,
  formatPairingPinId
} from '../services/sync/peerNetwork';
import {
  presenceRoom,
  __resetPresenceRoomForTests,
  __setPresencePeerConstructorForTests,
  PRESENCE_ROOM_MAX_MEMBERS
} from '../services/sync/presenceRoom';
import {
  isOtaManifestShapeValid,
  shouldPrunePendingOtaForManifest
} from '../shared/otaUpdate';
import { isReadyApkFileGoneError } from '../shared/appUpdateInstallerPlugin';
import {
  scheduleSnoozedLessonAlarm,
  cancelSnoozedLessonAlarms,
  pruneStaleSnoozedAlarms,
  rebuildAllNotificationSchedules,
  __hasWebSnoozeTimerForTests
} from '../services/notificationService';
import {
  syncAllWidgetsToNative,
  clearAllWidgetData,
  WIDGET_PREFERENCE_KEYS
} from '../services/widgetService';
import { Preferences } from '@capacitor/preferences';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../data/initialData';

const read = (p: string) => readFileSync(p, 'utf8');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; }
};
(globalThis as any).window = globalThis;
(globalThis as any).dispatchEvent = () => true;
(globalThis as any).addEventListener = () => {};
__setSimulatePrimaryDbForTests(true);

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
  public closeCalls = 0;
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
    this.closeCalls += 1;
    this.open = false;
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
  openNow() { this.open = true; this.disconnected = false; this.emit('open', this.id); }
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

async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

async function main() {
  // ---- 12: HLC poison -----------------------------------------------------
  await check('R15-12 HLC rejects Infinity/NaN/absurd stamps everywhere', async () => {
    const clock = new HybridLogicalClock('dev-a');
    const before = clock.now();
    for (const bad of [
      { pt: Infinity, c: 0 },
      { pt: NaN, c: 0 },
      { pt: 1e308, c: 0 },
      { pt: Date.now(), c: Infinity },
      { pt: Date.now(), c: NaN },
      { pt: -5, c: 0 }
    ]) {
      const after = clock.update(bad as any);
      assert.ok(isValidHlcStamp(after), `poison adopted: ${JSON.stringify(bad)}`);
      assert.ok(after.pt < before.pt + 60_000, 'clock must stay near wall time');
    }
    clock.setState({ pt: Infinity, c: Infinity } as any);
    assert.ok(isValidHlcStamp(clock.getState()));
    // toHlc falls back instead of returning poison (merge ordering).
    const view = HybridLogicalClock.toHlc({ hlc: { pt: Infinity, c: 0 }, updatedAt: 1234 } as any);
    assert.equal(view.pt, 1234);
    assert.ok(HybridLogicalClock.compare({ pt: Infinity, c: 0 } as any, { pt: 2000, c: 0 }) < 0);
    // Persisted poison (JSON 1e999 -> Infinity) never re-seeds a clock.
    mem.set(HLC_STORAGE_KEY, '{"pt":1e999,"c":0}');
    const reseeded = new HybridLogicalClock('dev-b');
    assert.ok(isValidHlcStamp(reseeded.getState()));
    assert.ok(Math.abs(reseeded.getState().pt - Date.now()) < 60_000);
    mem.delete(HLC_STORAGE_KEY);
  });

  // ---- 9: bad-checksum manifest must not prune ready bundle ---------------
  await check('R15-9 bad-checksum manifest cannot prune the ready bundle', () => {
    const good = { version: 'abc123', checksum: 'a'.repeat(64) };
    assert.equal(isOtaManifestShapeValid(good), true);
    assert.equal(shouldPrunePendingOtaForManifest(good, false), true);
    assert.equal(shouldPrunePendingOtaForManifest(good, true), false, 'downgrade prunes nothing');
    for (const bad of [
      { version: 'abc123', checksum: 'not-a-checksum' },
      { version: 'abc123', checksum: '' },
      { version: 'abc123' },
      { checksum: 'a'.repeat(64) },
      null,
      undefined
    ]) {
      assert.equal(
        shouldPrunePendingOtaForManifest(bad as any, false),
        false,
        `malformed manifest must not prune: ${JSON.stringify(bad)}`
      );
    }
    const src = read('src/shared/otaUpdate.ts');
    const shapeIdx = src.indexOf('const manifestShapeValid = isOtaManifestShapeValid(manifest);');
    const pruneIdx = src.indexOf('await pruneStalePendingOta(manifest.version, fetched.source);');
    assert.ok(shapeIdx > 0 && pruneIdx > shapeIdx, 'shape judged before manifest prune');
  });

  // ---- 10: ready-APK loop --------------------------------------------------
  await check('R15-10 missing/mismatched APK file drops the ready record', () => {
    assert.equal(isReadyApkFileGoneError({ code: 'FILE_MISSING', message: 'x' }), true);
    assert.equal(isReadyApkFileGoneError({ code: 'FILE_MISMATCH', message: 'x' }), true);
    assert.equal(isReadyApkFileGoneError(new Error('Downloaded APK not found. Download it first.')), true);
    assert.equal(isReadyApkFileGoneError(new Error('Downloaded APK size changed. Download it again.')), true);
    assert.equal(isReadyApkFileGoneError({ code: 'INSTALL_FAILED', message: 'no activity' }), false);
    assert.equal(isReadyApkFileGoneError(new Error('network down')), false);
    const card = read('src/components/AppUpdateCard.tsx');
    assert.match(card, /isReadyApkFileGoneError\(err\)/);
    assert.match(card, /writeReadyApkRecord\(null\);\s*\n\s*setDownloadedTag\(null\);/);
    assert.match(card, /setPhase\(latest \? 'update-available' : 'idle'\)/);
  });

  // ---- 11 + 28: shared connection timeout / auth binding ------------------
  await check('R15-11 one request timeout does not close the shared connection', async () => {
    resetFakes();
    __resetPeerNetworkForTests();
    const host = new FakePeer('glueck-dev-me');
    host.open = true;
    (peerNetwork as any).peer = host;
    (peerNetwork as any).myDeviceId = 'me';
    (peerNetwork as any).myId = 'glueck-dev-me';
    peerNetwork.brokerConnected = true;
    const conn = new FakeConn('glueck-dev-peer-x');
    conn.open = true;
    (peerNetwork as any).connections.set('glueck-dev-peer-x', conn);
    (peerNetwork as any).setupConnection(conn);

    const slow = peerNetwork.fetch('peer-x', '/api/sync/ping', {}, 30);
    const exchange = peerNetwork.fetch('peer-x', '/api/sync/exchange', {}, 5000);
    const exchangeReq = conn.sent.find((m) => m.route === '/api/sync/exchange');
    assert.ok(exchangeReq, 'exchange request sent on shared conn');
    await assert.rejects(slow, /timed out/);
    assert.equal(conn.closeCalls, 0, 'shared connection must survive one timeout');
    assert.equal((peerNetwork as any).connections.get('glueck-dev-peer-x'), conn);
    conn.emit('data', { type: 'response', id: exchangeReq.id, data: { ok: true } });
    assert.deepEqual(await exchange, { ok: true });

    // The LAST pending request timing out still evicts the corpse.
    const lone = peerNetwork.fetch('peer-x', '/api/sync/ping', {}, 30);
    await assert.rejects(lone, /timed out/);
    assert.ok(conn.closeCalls >= 1, 'lone timeout evicts dead connection');
  });

  await check('R15-28 auth mark binds the challenged connection only', () => {
    const challenged = new FakeConn('glueck-dev-peer-y');
    challenged.open = true;
    const replacement = new FakeConn('glueck-dev-peer-y');
    replacement.open = true;
    (peerNetwork as any).connections.set('glueck-dev-peer-y', replacement);
    assert.equal(
      peerNetwork.markConnectionAuthenticated('peer-y', challenged),
      false,
      'replacement connection must not inherit the auth mark'
    );
    assert.equal((peerNetwork as any).authenticatedConnections.has('glueck-dev-peer-y'), false);
    assert.equal(peerNetwork.markConnectionAuthenticated('peer-y', replacement), true);
    const client = read('src/services/sync/syncClient.ts');
    assert.match(client, /captureConnection/);
    assert.match(client, /markConnectionAuthenticated\(targetDeviceId, challengedConnection\)/);
    __resetPeerNetworkForTests();
  });

  // ---- 30: concurrent PIN activation --------------------------------------
  await check('R15-30 failed old PIN activation keeps the new PIN timer', async () => {
    resetFakes();
    __resetPeerNetworkForTests();
    __setPeerConstructorForTests(FakePeer as any);
    const host = new FakePeer('glueck-dev-me');
    host.open = true;
    (peerNetwork as any).peer = host;
    (peerNetwork as any).myDeviceId = 'me';
    peerNetwork.brokerConnected = true;
    FakePeer.behavior = (p) => {
      // Second PIN's listener opens; first never does.
      if (p.id === formatPairingPinId('222222')) p.openNow();
    };
    const first = peerNetwork.enablePairingPin('111111', 60_000);
    const second = peerNetwork.enablePairingPin('222222', 80);
    assert.equal((await second).ok, true);
    assert.equal(peerNetwork.currentPairingPin, '222222');
    // The stale first attempt now fails — must not clear pin 2's timer.
    const firstPeer = FakePeer.instances.find((p) => p.id === formatPairingPinId('111111'))!;
    firstPeer.emit('error', { type: 'unavailable-id', message: 'taken' });
    assert.equal((await first).ok, false);
    assert.equal(peerNetwork.currentPairingPin, '222222', 'new PIN survives old failure');
    assert.ok((peerNetwork as any).pairingPinTimer, 'new PIN expiry timer survives');
    await sleep(140);
    assert.equal(peerNetwork.currentPairingPin, null, 'new PIN still expires on its own timer');
    __setPeerConstructorForTests(null);
    __resetPeerNetworkForTests();
  });

  // ---- 8 + 31: presence holder zombie / ghost cap --------------------------
  await check('R15-8 holder re-elects after relay disconnect / room taken', async () => {
    resetFakes();
    __resetPresenceRoomForTests();
    presenceRoom.__setFailoverJitterForTests(5, 5);
    presenceRoom.__setHolderReconnectGraceForTests(20);
    __setPresencePeerConstructorForTests(FakePeer as any);
    let roomAttempts = 0;
    FakePeer.behavior = (p) => {
      if (p.id.startsWith('glueck-room-')) {
        roomAttempts += 1;
        p.openNow();
      }
    };
    await presenceRoom.start({ uid: 'uid-r15', deviceId: 'dev-1', deviceName: 'Phone' });
    assert.equal(presenceRoom.getState().status, 'hosting');
    const holderPeer = FakePeer.instances.find((p) => p.id.startsWith('glueck-room-'))!;
    // Relay drops and never recovers (room taken by another device).
    holderPeer.disconnected = true;
    holderPeer.open = false;
    holderPeer.emit('disconnected');
    await sleep(120);
    assert.ok(roomAttempts >= 2, `expected re-election, got ${roomAttempts} attempts`);
    assert.equal(presenceRoom.getState().status, 'hosting', 'recovered as holder again');
    assert.equal(holderPeer.destroyed, true, 'zombie holder peer torn down');

    // Fatal broker error while hosting also re-elects.
    const attemptsBefore = roomAttempts;
    const holder2 = FakePeer.instances.filter((p) => p.id.startsWith('glueck-room-')).pop()!;
    holder2.emit('error', { type: 'unavailable-id', message: 'taken' });
    await sleep(80);
    assert.ok(roomAttempts > attemptsBefore, 'unavailable-id while hosting re-elects');
    presenceRoom.stop('idle');
    __setPresencePeerConstructorForTests(null);
  });

  await check('R15-31 presence room caps ghost members + coalesces broadcast', async () => {
    resetFakes();
    __resetPresenceRoomForTests();
    presenceRoom.__setFailoverJitterForTests(5, 5);
    __setPresencePeerConstructorForTests(FakePeer as any);
    FakePeer.behavior = (p) => { if (p.id.startsWith('glueck-room-')) p.openNow(); };
    await presenceRoom.start({ uid: 'uid-r15b', deviceId: 'dev-1', deviceName: 'Phone' });
    assert.equal(presenceRoom.getState().status, 'hosting');
    const holderPeer = FakePeer.instances.find((p) => p.id.startsWith('glueck-room-'))!;
    let totalBroadcasts = 0;
    for (let i = 0; i < PRESENCE_ROOM_MAX_MEMBERS + 15; i++) {
      const conn = new FakeConn(`ghost-${i}`);
      conn.open = true;
      const origSend = conn.send.bind(conn);
      conn.send = (data: any) => { totalBroadcasts += 1; origSend(data); };
      holderPeer.emit('connection', conn);
      conn.emit('data', {
        type: 'announce',
        device: { deviceId: `ghost-${i}`, deviceName: `Ghost ${i}`, permanentPeerId: `glueck-dev-ghost-${i}` }
      });
    }
    await sleep(60);
    const members = (presenceRoom as any).membersMap as Map<string, unknown>;
    const holderConns = (presenceRoom as any).holderConnections as Map<string, unknown>;
    assert.ok(members.size <= PRESENCE_ROOM_MAX_MEMBERS, `members capped, got ${members.size}`);
    assert.ok(holderConns.size <= PRESENCE_ROOM_MAX_MEMBERS, `holder conns capped, got ${holderConns.size}`);
    assert.ok(
      totalBroadcasts <= PRESENCE_ROOM_MAX_MEMBERS,
      `announce flood must not amplify 1:1 into broadcasts, got ${totalBroadcasts}`
    );
    presenceRoom.stop('idle');
    __setPresencePeerConstructorForTests(null);
  });

  // ---- 13 + 29: migration vs wipe / divergence heal ------------------------
  await check('R15-13 conditional write refused after wipe; migration cannot resurrect', async () => {
    await storage.clear();
    const gen = storage.clearGeneration();
    await storage.clear();
    assert.equal(await storage.setItemIfClearGeneration('r15_key', { a: 1 }, gen), false);
    assert.equal(await storage.getItem('r15_key'), null);
    assert.equal(
      await storage.setItemIfClearGeneration('r15_key', { a: 2 }, storage.clearGeneration()),
      true,
      'current-generation write still lands'
    );
    assert.deepEqual(await storage.getItem('r15_key'), { a: 2 });

    // Normal migration still copies legacy localStorage into primary.
    await storage.clear();
    mem.set('dl_students', JSON.stringify([{ id: 's1', name: 'Kid' }]));
    await migrateFromLocalStorageToIndexedDB();
    assert.deepEqual(await storage.getItem('dl_students'), [{ id: 's1', name: 'Kid' }]);

    // Wipe during background migration: nothing comes back.
    await storage.clear();
    mem.set('dl_groups', JSON.stringify([{ id: 'g1', name: 'Group' }]));
    mem.set('dl_students', JSON.stringify([{ id: 's1', name: 'Kid' }]));
    const migration = migrateFromLocalStorageToIndexedDB();
    await storage.clear();
    await migration;
    assert.equal(await storage.getItem('dl_groups'), null, 'wiped groups must not resurrect');
    assert.equal(await storage.getItem('dl_students'), null, 'wiped students must not resurrect');
    assert.equal(mem.get('dl_groups') ?? null, null);
    // Boot stays non-blocking (slow-boot fix must not regress).
    const app = read('src/App.tsx');
    assert.match(app, /void import\('\.\/services\/migrationService'\)/);
  });

  await check('R15-29 divergence heal goes through the write chain', async () => {
    await storage.clear();
    await fastSet('r15_diverged', { v: 'old-primary' });
    mem.set('r15_diverged', JSON.stringify({ v: 'newer-mirror' }));
    mem.set('__dl_storage_diverged__r15_diverged', String(Date.now()));
    const healed = await storage.getItem('r15_diverged');
    assert.deepEqual(healed, { v: 'newer-mirror' });
    assert.deepEqual(__getSimulatedPrimaryDbValueForTests('r15_diverged'), { v: 'newer-mirror' });
    assert.equal(mem.get('__dl_storage_diverged__r15_diverged') ?? null, null, 'marker cleared after heal');

    // Heal racing a newer write: the newer value wins, stale mirror
    // never lands over it.
    mem.set('r15_diverged', JSON.stringify({ v: 'stale-mirror' }));
    mem.set('__dl_storage_diverged__r15_diverged', String(Date.now()));
    const racingRead = storage.getItem('r15_diverged');
    const newerWrite = storage.setItem('r15_diverged', { v: 'newest' });
    await storage.flushPendingWrites();
    await newerWrite;
    await racingRead;
    assert.deepEqual(__getSimulatedPrimaryDbValueForTests('r15_diverged'), { v: 'newest' });
    assert.deepEqual(await storage.getItem('r15_diverged'), { v: 'newest' });
  });

  // ---- 32: snoozed alarm ----------------------------------------------------
  await check('R15-32 snooze dies on master-off and on lesson cancel', async () => {
    await scheduleSnoozedLessonAlarm({ lessonId: 'lesson-1', title: 't', body: 'b', minutes: 5 });
    assert.equal(__hasWebSnoozeTimerForTests('lesson-1'), true);
    // Lesson cancelled -> rebuild prune (active set without it).
    await pruneStaleSnoozedAlarms(new Set(['other-lesson']));
    assert.equal(__hasWebSnoozeTimerForTests('lesson-1'), false);

    await scheduleSnoozedLessonAlarm({ lessonId: 'lesson-2', title: 't', body: 'b', minutes: 5 });
    assert.equal(__hasWebSnoozeTimerForTests('lesson-2'), true);
    const offSettings = { ...DEFAULT_NOTIFICATION_SETTINGS, masterEnabled: false };
    const res = await rebuildAllNotificationSchedules(
      offSettings as any, [], [], [], [], undefined, 'en'
    );
    assert.equal(res.count, 0);
    assert.equal(__hasWebSnoozeTimerForTests('lesson-2'), false, 'master off kills snooze');

    await scheduleSnoozedLessonAlarm({ lessonId: 'lesson-3', title: 't', body: 'b', minutes: 5 });
    await cancelSnoozedLessonAlarms(['lesson-3']);
    assert.equal(__hasWebSnoozeTimerForTests('lesson-3'), false);
    const src = read('src/services/notificationService.ts');
    assert.match(src, /masterEnabled\) \{\s*\n(?:.*\n)*?\s*(?:const cancelled = )?await cancelAllScheduledNotifications\(\{ includeSnoozed: true \}\);/);
    assert.match(src, /pruneStaleSnoozedAlarms\(new Set\(upcomingLessons/);
  });

  // ---- 33: widget sync vs wipe ---------------------------------------------
  await check('R15-33 in-flight widget sync cannot restore PII after wipe', async () => {
    const data: any = {
      lessons: [{ id: 'l1', date: new Date().toISOString().slice(0, 10), time: '10:00', status: 'scheduled', studentName: 'Kid Name' }],
      students: [{ id: 's1', name: 'Kid Name', phone: '01000000000' }],
      payments: [],
      todos: [{ id: 't1', text: 'secret todo' }],
      groups: [],
      profile: undefined,
      activeSession: null,
      financeInstallments: [],
      financeRecurring: []
    };
    await clearAllWidgetData();
    const sync = syncAllWidgetsToNative(data);
    const wipe = clearAllWidgetData();
    await Promise.all([sync, wipe]);
    for (const key of WIDGET_PREFERENCE_KEYS) {
      const after = await Preferences.get({ key });
      assert.equal(after.value, null, `widget key ${key} restored after wipe`);
    }
    // A fresh sync AFTER the wipe still works (new generation).
    await syncAllWidgetsToNative(data);
    const fresh = await Preferences.get({ key: 'widget_todos' });
    assert.ok(fresh.value && fresh.value.includes('secret todo'), 'post-wipe sync writes normally');
    await clearAllWidgetData();
    assert.equal((await Preferences.get({ key: 'widget_todos' })).value, null);
  });

  console.log(`--- review15Sync: ${passed} checks passed ---`);
}

main().catch((err) => {
  console.error('review15Sync failed:', err);
  process.exit(1);
});
