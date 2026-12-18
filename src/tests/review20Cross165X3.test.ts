import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// CROSS165 X3 — neighbours of FIX165-E/F (sync/backup/data-health/
// OTA/auth). Behavioural for the pure engine helpers; source pins for
// React wiring that needs a device/browser. Not registered in
// package.json (integrator wires it, per task rules).

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`  ✓ ${name}`);
}

async function run() {
  const { isManualSyncTrigger, runForceFullSyncForPeers } =
    await import('../services/sync/autoSyncEngine');

  // X3-2: Force Full / Repair are explicit teacher actions — quarantine
  // must neither block them nor be fed by their failures (E 07-5 missed
  // these triggers; only 'Manual Sync' was exempt).
  await check('X3-2 manual triggers include Force Full + Repair, not auto/background', () => {
    assert.equal(isManualSyncTrigger('Manual Sync'), true);
    assert.equal(isManualSyncTrigger('Force Full Sync'), true);
    assert.equal(isManualSyncTrigger('Repair Sync'), true);
    assert.equal(isManualSyncTrigger('Auto Sync'), false);
    assert.equal(isManualSyncTrigger('Background Sync'), false);
    assert.equal(isManualSyncTrigger('Initial Pairing'), false);
    const engine = read('src/services/sync/autoSyncEngine.ts');
    assert.ok(!engine.includes("trigger !== 'Manual Sync'"),
      'no remaining Manual-Sync-only quarantine checks');
    assert.equal((engine.match(/!isManualSyncTrigger\(trigger\)/g) || []).length, 3,
      'quarantine gate + both failure-recording paths use the helper');
  });

  // X3-1: all-devices force full sync runs each peer sequentially,
  // treats resolved {success:false} as failure, keeps going after a
  // failure, and never calls the runner with an empty/undefined id.
  await check('X3-1 runForceFullSyncForPeers: sequential, failures collected', async () => {
    const calls: string[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const res = await runForceFullSyncForPeers(['peer-a', '', 'peer-b', 'peer-c'], async (peerId) => {
      calls.push(peerId);
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      if (peerId === 'peer-b') return { success: false, report: { errorMessage: 'peer offline' } };
      if (peerId === 'peer-c') throw new Error('boom');
      return { success: true, report: {} };
    });
    assert.deepEqual(calls, ['peer-a', 'peer-b', 'peer-c'], 'every real peer, no empty id');
    assert.equal(maxInFlight, 1, 'sequential — parallel would busy-fail on the sync lock');
    assert.deepEqual(res.syncedPeerIds, ['peer-a']);
    assert.deepEqual(res.failures, [
      { peerId: 'peer-b', error: 'peer offline' },
      { peerId: 'peer-c', error: 'boom' },
    ]);
  });

  await check('X3-1 SyncCenter recovery runner passes real peer ids + throws on partial', () => {
    const modal = read('src/components/sync/SyncCenterModal.tsx');
    assert.ok(modal.includes('runForceFullSyncForPeers(peerIds, onForceFullSync)'));
    assert.ok(!modal.includes('await onForceFullSync();'),
      'no-arg per-peer force sync (peer "undefined") is gone');
    assert.ok(modal.includes('peerIds.length === 0'), 'no paired devices is an error, not success');
    assert.ok(modal.includes('failures.length > 0'), 'partial failure throws, never success toast');
    // X3-3: no-op recalculate/clear must not report success.
    assert.ok(modal.includes('if (!syncState) {'), 'recalculate without sync state throws');
    assert.ok(modal.includes('if (!onClearSyncHistory) {'), 'clear without handler throws');
    // X3-3: per-peer force sync success:false surfaces.
    assert.ok(modal.includes('res.success === false'), 'per-peer failure is not ignored');
  });

  await check('X3-3 recovery + linked-devices failures are visible (role=alert)', () => {
    const recovery = read('src/components/sync/RecoveryTools.tsx');
    assert.ok(recovery.includes('role="alert"') && recovery.includes('setErrorMessage(_t('),
      'RecoveryTools shows the failure, not console-only');
    const hub = read('src/components/sync/LinkedDevicesHub.tsx');
    assert.ok(hub.includes('role="alert"') && hub.includes('setSyncError(_t('),
      'LinkedDevicesHub shows the failure, not just a stopped spinner');
  });

  console.log(`review20Cross165X3: ${passed}/4 pass`);
}

run().catch((err) => { console.error(err); process.exit(1); });
