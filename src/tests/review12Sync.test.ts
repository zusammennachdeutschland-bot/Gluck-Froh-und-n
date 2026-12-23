import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review-12 problems 10-13 (OTA/storage/sync/backup):
// 10 restore-history quota write rolled back / misreported a successful
//    restore (SmartBackupCenter) — best-effort, never throws.
// 11 daily backup orphaned all snapshots on a corrupt index and deleted
//    dropped snapshots before writing the new index
//    (useAutomatedDailyBackup) — refuse on corrupt, index first.
// 12 P2P connection opening after the connect timeout still sent the
//    request and clobbered the live connection registration
//    (peerNetwork) — late open aborts/closes, never sends.
// 13 stale Vercel manifest pruned the downloaded (unverified) OTA
//    bundle before the anti-downgrade guard ran — redownload loop
//    (otaUpdate) — guard order + Vercel never condemns a bundle.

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
// NOTE: no window stub — connectivityEngine (peerNetwork chain) treats
// a defined window as a browser and then requires document.

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

async function run() {
  // ---------- 10: restore history is best-effort (source: the component
  // is not importable in Node — AppContext/DOM chain) ----------
  const sbc = read('src/components/SmartBackupCenter.tsx');
  const helperStart = sbc.indexOf('export function persistRestoreHistoryBestEffort');
  assert.ok(helperStart >= 0, '10: best-effort history helper exists');
  const helperEnd = sbc.indexOf('export const SmartBackupCenter', helperStart);
  const helper = sbc.slice(helperStart, helperEnd);
  // The only throws are the internal silent-drop signals, each inside
  // a try whose catch falls through to the shrink/evict ladder and
  // finally returns false — nothing propagates to the restore caller.
  assert.ok(!/\bthrow\b/.test(helper.replaceAll("throw new Error('restore history silently dropped')", '')),
    '10: history helper never throws out (no rollback of a successful restore)');
  assert.ok(helper.includes('firestore_clients_'), '10: evicts dead Firestore keys and retries (OTA ready-record pattern)');
  assert.ok(helper.includes('logs.slice(0, 1)'), '10: shrinks the log newest-first until it fits');
  assert.ok(helper.includes('return false'), '10: reports failure as a value, not an exception');
  // Every dl_restore_history write lives inside the helper.
  const writes = [...sbc.matchAll(/localStorage\.setItem\('dl_restore_history'/g)].map((m) => m.index!);
  assert.ok(writes.length > 0 && writes.every((i) => i > helperStart && i < helperEnd),
    '10: no bare dl_restore_history setItem outside the best-effort helper');
  // All three post-success sites (simple / advanced / undo) use it.
  assert.equal((sbc.match(/logRestoreHistory\(updatedLogs/g) || []).length, 3,
    '10: simple + advanced + undo all log history best-effort');
  assert.ok(sbc.includes('The operation succeeded, but its history entry could not be saved'),
    '10: honest addendum instead of a false failure message');
  console.log('✓ 10 restore-history quota write cannot roll back or misreport a restore');

  // ---------- 11: corrupt index refusal + index-before-delete ----------
  // R20-fix3 (broad-sync #7): the locked save lives in the service;
  // the hook must delegate to it (no bare index RMW in the hook).
  const hook = read('src/hooks/useAutomatedDailyBackup.ts');
  assert.ok(hook.includes('await saveAutoBackupSnapshot({'), '11: hook delegates to locked save');
  assert.ok(!hook.includes('JSON.stringify(keptMetas)'), '11: no unlocked index write in hook');
  const svc = read('src/services/autoBackupSnapshots.ts');
  const saveBody = svc.slice(svc.indexOf('export async function saveAutoBackupSnapshot'));
  const detailedAt = saveBody.indexOf('readAutoBackupSnapshotIndexDetailedUnlocked()');
  const corruptThrowAt = saveBody.indexOf('index is corrupt — refusing to overwrite');
  const dataWriteAt = saveBody.indexOf('await storage.setItem(autoBackupSnapshotKey(params.date), params.data)');
  const indexWriteAt = saveBody.indexOf('await storage.setItem(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(keptMetas))');
  const deleteDroppedAt = saveBody.indexOf('await storage.removeItem(autoBackupSnapshotKey(dropped.date))');
  assert.ok(detailedAt >= 0 && corruptThrowAt > detailedAt, '11: detailed index read + corrupt refusal');
  assert.ok(corruptThrowAt < dataWriteAt, '11: corrupt index refuses BEFORE writing anything (no orphans)');
  assert.ok(dataWriteAt < indexWriteAt, '11: snapshot data written before the index points at it');
  assert.ok(indexWriteAt >= 0 && deleteDroppedAt > indexWriteAt,
    '11: new index written BEFORE dropped snapshots are deleted');
  console.log('✓ 11 corrupt index orphans nothing; index write precedes snapshot deletion');

  // ---------- 13: stale manifest never prunes a downloaded bundle ----------
  const ota = await import('../shared/otaUpdate');
  assert.equal(ota.isPendingOtaStale('newer1', 'running0', 'older0', 'vercel'), false,
    '13: lagging Vercel manifest naming another version cannot condemn a downloaded bundle');
  assert.equal(ota.isPendingOtaStale('newer1', 'running0', 'running0', 'vercel'), false,
    '13: Vercel naming the running version cannot condemn it either');
  assert.equal(ota.isPendingOtaStale('old1', 'running0', 'newer2', 'github'), true,
    '13: GitHub manifest still supersedes a parked bundle');
  assert.equal(ota.isPendingOtaStale('old1', 'running0', 'running0', 'github'), true,
    '13: GitHub naming running as latest still prunes the pre-APK bundle');
  assert.equal(ota.isPendingOtaStale('newer1', 'running0', 'newer1', 'vercel'), false,
    '13: pending is the manifest version — keep');
  const knownNewest = Date.parse('2026-12-16T00:00:00Z');
  assert.equal(
    ota.isOtaDowngrade({ version: 'older0', builtAt: '2026-12-15T00:00:00Z' }, 'vercel', knownNewest, null),
    true, '13: stale Vercel manifest is a downgrade (guard verdict the prune must wait for)');
  const otaSrc = read('src/shared/otaUpdate.ts');
  const inner = otaSrc.slice(otaSrc.indexOf('async function initOtaUpdatesInner'));
  const guardAt = inner.indexOf('const manifestIsDowngrade = isOtaDowngrade(');
  const pruneAt = inner.indexOf('pruneStalePendingOta(manifest.version, fetched.source)');
  assert.ok(guardAt >= 0 && pruneAt > guardAt, '13: downgrade guard runs BEFORE the manifest prune');
  assert.ok(inner.slice(guardAt, pruneAt).includes('if (!manifestIsDowngrade)'),
    '13: prune is gated on the manifest not being a downgrade');
  console.log('✓ 13 stale/older manifest never prunes a ready/downloaded bundle');

  // ---------- 12: late P2P open after connect timeout ----------
  const { peerNetwork, __setPeerConstructorForTests, __resetPeerNetworkForTests } =
    await import('../services/sync/peerNetwork');

  class FakeConn {
    peer: string;
    open = false;
    closed = false;
    sent: any[] = [];
    peerConnection: any = undefined;
    private listeners = new Map<string, Set<(...args: any[]) => void>>();
    constructor(peer: string) { this.peer = peer; }
    on(event: string, fn: (...args: any[]) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(fn);
    }
    emit(event: string, ...args: any[]) {
      for (const fn of Array.from(this.listeners.get(event) || [])) fn(...args);
    }
    send(data: any) { this.sent.push(data); }
    close() {
      this.closed = true;
      const wasOpen = this.open;
      this.open = false;
      if (wasOpen) this.emit('close');
    }
    openNow() { this.open = true; this.emit('open'); }
  }
  class FakePeer {
    id: string;
    open = false;
    destroyed = false;
    disconnected = false;
    conns: FakeConn[] = [];
    private listeners = new Map<string, Set<(...args: any[]) => void>>();
    constructor(id: string) {
      this.id = id;
      queueMicrotask(() => { this.open = true; this.emit('open', id); });
    }
    on(event: string, fn: (...args: any[]) => void) {
      if (!this.listeners.has(event)) this.listeners.set(event, new Set());
      this.listeners.get(event)!.add(fn);
    }
    emit(event: string, ...args: any[]) {
      for (const fn of Array.from(this.listeners.get(event) || [])) fn(...args);
    }
    connect(targetId: string) {
      const conn = new FakeConn(targetId);
      this.conns.push(conn);
      return conn;
    }
    destroy() { this.destroyed = true; }
  }

  __resetPeerNetworkForTests();
  __setPeerConstructorForTests(FakePeer as any);
  const host = await peerNetwork.startHost('me-device');
  assert.equal(host.brokerConnected, true, '12: fake host connected');
  const fakePeer = (peerNetwork as any).peer as FakePeer;

  // Attempt 1: never opens -> connect timeout.
  await assert.rejects(
    peerNetwork.fetch('peer1', '/api/sync/ping', {}, 30),
    (err: any) => err?.code === 'TIMEOUT' || /timed out/i.test(String(err?.message || err)),
    '12: first attempt times out with TIMEOUT (not masked as PEER_OFFLINE)'
  );
  const lateConn = fakePeer.conns[0];
  assert.equal(lateConn.sent.length, 0, '12: timed-out attempt sent nothing');

  // Attempt 2: opens normally and answers — becomes the live connection.
  const second = peerNetwork.fetch('peer1', '/api/sync/ping', {}, 1000);
  const liveConn = fakePeer.conns[1];
  liveConn.openNow();
  assert.equal(liveConn.sent.length, 1, '12: live attempt sent its request');
  liveConn.emit('data', { type: 'response', id: liveConn.sent[0].id, data: { ok: 1 } });
  assert.deepEqual(await second, { ok: 1 }, '12: live attempt resolved');

  // The timed-out connection finally opens late: must abort/close,
  // never send, and never clobber the live registration.
  lateConn.openNow();
  assert.equal(lateConn.sent.length, 0, '12: late open does NOT send the stale request');
  assert.equal(lateConn.closed, true, '12: late open connection is closed');

  // A third request must reuse the LIVE connection, proving the late
  // open did not replace its registration.
  const third = peerNetwork.fetch('peer1', '/api/sync/ping', {}, 1000);
  assert.equal(fakePeer.conns.length, 2, '12: no new connection opened — live one reused');
  assert.equal(liveConn.sent.length, 2, '12: third request went over the live connection');
  liveConn.emit('data', { type: 'response', id: liveConn.sent[1].id, data: { ok: 2 } });
  assert.deepEqual(await third, { ok: 2 }, '12: third request resolved over live connection');

  __resetPeerNetworkForTests();
  __setPeerConstructorForTests(null);
  console.log('✓ 12 late P2P open aborts without sending or clobbering the live connection');

  console.log('review12Sync: all passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
