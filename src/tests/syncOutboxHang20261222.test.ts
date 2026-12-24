/**
 * Hang investigation 2026-12-22 (badge 4506, long-standing per Abdo —
 * NOT presented as the hang cause; these tests pin the cost/semantics
 * fixes around queue processing):
 * 1. calculatePendingOutbox summaryOnly: identical counts, no items.
 * 2. requiresRePairing peers excluded when a reachable peer exists;
 *    all-dead peers keep the honest no-peer count (nothing dropped).
 * 3. Duplicate ids counted once, matching buildOutboundDelta dedupe.
 * 4. isAutoSyncEligiblePeer never dials requiresRePairing peers.
 * 5. Revision counter coalescer: one publish per burst, flush/cancel.
 * 6. Unstamped synthetic records (updatedAt 0, originRevision 1) are
 *    pending on first contact only, not forever.
 *
 * NOT wired into package.json (other teams editing it 2026-12-22) —
 * integrator: add `tsx src/tests/syncOutboxHang20261222.test.ts`.
 */
import assert from 'node:assert/strict';
import {
  calculatePendingOutbox,
  buildOutboundDelta,
  isPeerRePairingRequired,
  preloadSyncDeltaModules,
} from '../services/sync/deltaBuilder';
await preloadSyncDeltaModules(); // Bundle E: grain/merge chunks on demand
import { isAutoSyncEligiblePeer } from '../services/sync/autoSyncEngine';
import { createRevisionCounterCoalescer } from '../services/sync/revisionCounterCoalescer';

const now = Date.now();
const rec = (id: string, rev: number, updatedAt = now - 3600000) => ({
  id, name: `Record ${id}`, originDeviceId: 'phone', originRevision: rev, updatedAt,
}) as any;
const localData: any = {
  lessons: [rec('l1', 10), rec('l2', 11), rec('l3', 12)],
  students: [rec('s1', 13)],
};
const syncedPeer: any = { deviceId: 'pc', deviceName: 'PC', lastSyncedTimestamp: now - 60000, isOnline: true };
const deadPeer: any = {
  deviceId: 'pc_old', deviceName: 'Old PC', lastSyncedTimestamp: 0,
  isOnline: false, requiresRePairing: true, lastErrorCode: 'UNAUTHORIZED_DEVICE',
};
const wm = { pc: { phone: 999 } };

// 1. summaryOnly: same counts, no items/titles/sort.
const full = calculatePendingOutbox({}, localData, [], 'phone');
const summary = calculatePendingOutbox({}, localData, [], 'phone', { summaryOnly: true });
assert.equal(full.totalCount, 4);
assert.equal(summary.totalCount, full.totalCount);
assert.deepEqual(summary.byEntity, full.byEntity);
assert.equal(summary.oldestPendingTimestamp, full.oldestPendingTimestamp);
assert.deepEqual(summary.items, []);
assert.equal(full.items.length, 4);

// 2a. Synced reachable peer + dead peer: dead peer must not make
// everything pending forever (its lastSynced stays 0).
const withDead = calculatePendingOutbox(wm, localData, [syncedPeer, deadPeer], 'phone', { summaryOnly: true });
assert.equal(withDead.totalCount, 0, 'dead requiresRePairing peer inflates outbox');
// 2b. Only dead peers: honest count — nothing synced anywhere.
const onlyDead = calculatePendingOutbox({}, localData, [deadPeer], 'phone', { summaryOnly: true });
assert.equal(onlyDead.totalCount, 4, 'all-dead peers must keep the no-peer count');
// 2c. A reachable peer that never synced still counts everything
// (first contact), dead or not.
const freshPeer: any = { ...syncedPeer, lastSyncedTimestamp: 0 };
assert.equal(
  calculatePendingOutbox({}, localData, [freshPeer, deadPeer], 'phone', { summaryOnly: true }).totalCount,
  4
);
// 2d. Stringly-typed flag shapes from imports.
assert.equal(isPeerRePairingRequired({ requiresRePairing: 'true' }), true);
assert.equal(isPeerRePairingRequired({ requiresRePairing: 'false' }), false);
assert.equal(isPeerRePairingRequired(null), false);
assert.equal(isPeerRePairingRequired(syncedPeer), false);

// 3. Duplicate ids: counted once, agreeing with the delta builder.
const dupData: any = { lessons: [rec('l1', 10), rec('l1', 10), rec('l2', 11)] };
assert.equal(calculatePendingOutbox({}, dupData, [], 'phone', { summaryOnly: true }).totalCount, 2);
const delta = buildOutboundDelta('pc_old', {}, dupData, { id: 'phone', name: 'Phone' }, { peerLastSynced: 0 });
assert.equal(delta.metadata.totalEntitiesCount, 2);
// Any-copy-sendable: older copy unseen, newer copy seen -> still 1.
const mixedDup: any = { lessons: [rec('l1', 5000, now - 7200000), rec('l1', 10, now - 3600000)] };
assert.equal(
  calculatePendingOutbox(wm, mixedDup, [syncedPeer], 'phone', { summaryOnly: true }).totalCount,
  1
);

// 4. Auto-sync eligibility.
assert.equal(isAutoSyncEligiblePeer(syncedPeer, { isOnline: true }, false), true);
assert.equal(isAutoSyncEligiblePeer(deadPeer, { isOnline: true }, false), false);
assert.equal(isAutoSyncEligiblePeer(syncedPeer, { isOnline: false }, false), false);
assert.equal(isAutoSyncEligiblePeer(syncedPeer, undefined, false), false);
assert.equal(isAutoSyncEligiblePeer(syncedPeer, { isOnline: true }, true), false);
assert.equal(isAutoSyncEligiblePeer(null, { isOnline: true }, false), false);

// 5. Coalescer: burst publishes once; flush publishes now; cancel drops.
{
  let publishes = 0;
  let scheduled: (() => void) | null = null;
  const timers = {
    setTimeout: (fn: () => void) => { scheduled = fn; return 1; },
    clearTimeout: () => { scheduled = null; },
  };
  const c = createRevisionCounterCoalescer(() => { publishes++; }, 250, timers);
  for (let i = 0; i < 4506; i++) c.bump();
  assert.equal(publishes, 0);
  assert.equal(c.isPending(), true);
  scheduled!();
  assert.equal(publishes, 1, '4506 bumps must publish once');
  assert.equal(c.isPending(), false);
  c.bump(); c.flush();
  assert.equal(publishes, 2);
  c.bump(); c.cancel();
  assert.equal(c.isPending(), false);
  c.flush();
  assert.equal(publishes, 2, 'cancelled flush must not publish');
}

// 6. Unstamped synthetic record: first contact sends, then covered.
const unstamped: any = {
  homeworkAssignments: [{ id: 'hw1', title: 'HW', originDeviceId: 'phone', originRevision: 1, updatedAt: 0 }],
};
assert.equal(
  calculatePendingOutbox({}, unstamped, [freshPeer], 'phone', { summaryOnly: true }).totalCount,
  1,
  'first contact must still send unstamped records'
);
assert.equal(
  calculatePendingOutbox(wm, unstamped, [syncedPeer], 'phone', { summaryOnly: true }).totalCount,
  0,
  'unstamped record must not stay pending forever'
);

console.log('syncOutboxHang20261222: all checks passed');
