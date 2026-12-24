import assert from 'node:assert/strict';
import {
  buildOutboundDelta,
  calculatePendingOutbox,
  isRecordSendableToPeer,
  preloadSyncDeltaModules
} from '../services/sync/deltaBuilder.js';
await preloadSyncDeltaModules(); // Bundle E: grain/merge chunks on demand

// N9-S9: a record with no originRevision and no timestamp can never sync,
// yet shows as permanently "pending" in the outbox (the outbox used its own
// rule with a `|| Date.now()` fallback, so `originRev === 0 && timeNewer`
// was always true for it).

console.log('--- Running Ninth-Pass S9 Unit Tests (N9-S9) ---');

const localDevice = { id: 'dev_a', name: 'Phone' };
// A legacy-imported record: no originRevision, no updatedAt/createdAt.
const unstamped: any = { id: 'st_legacy', name: 'Legacy Student', groupId: 'g1' };
const stamped: any = {
  id: 'st_new',
  name: 'New Student',
  groupId: 'g1',
  originDeviceId: 'dev_a',
  originRevision: 2,
  updatedAt: 1000
};
const peerNeverSynced: any = { deviceId: 'peer_b', lastSyncedTimestamp: 0 };
const peerSyncedAt5000: any = { deviceId: 'peer_b', lastSyncedTimestamp: 5000 };

// --- 1. first contact: an unstamped record IS sent (it used to match none
// of the delta builder's conditions and could never sync) ---
assert.equal(
  isRecordSendableToPeer(unstamped, {
    watermarkTable: {},
    targetPeerId: 'peer_b',
    localDeviceId: 'dev_a',
    peerLastSynced: 0
  }),
  true,
  'N9-S9: unstamped record is sendable on first contact'
);
const firstDelta = buildOutboundDelta(
  'peer_b',
  {},
  { students: [unstamped] } as any,
  localDevice,
  { peerLastSynced: 0 }
);
assert.ok(
  ((firstDelta.records as any).students || []).some((r: any) => r.id === 'st_legacy'),
  'N9-S9: buildOutboundDelta includes the unstamped record on first contact'
);

// --- 2. after a successful sync, the SAME unstamped record is neither
// sent nor listed as pending (the old outbox listed it forever) ---
assert.equal(
  isRecordSendableToPeer(unstamped, {
    watermarkTable: {},
    targetPeerId: 'peer_b',
    localDeviceId: 'dev_a',
    peerLastSynced: 5000
  }),
  false,
  'N9-S9: unstamped record is not re-sent after the peer synced'
);
const syncedDelta = buildOutboundDelta(
  'peer_b',
  {},
  { students: [unstamped] } as any,
  localDevice,
  { peerLastSynced: 5000 }
);
assert.equal(
  ((syncedDelta.records as any).students || []).length,
  0,
  'N9-S9: delta builder excludes the unstamped record after first contact'
);
const outboxAfterSync = calculatePendingOutbox(
  {},
  { students: [unstamped] } as any,
  [peerSyncedAt5000]
);
assert.equal(
  outboxAfterSync.totalCount,
  0,
  'N9-S9: outbox does NOT list the unstamped record as pending after a sync (was permanently pending)'
);
assert.deepEqual(
  outboxAfterSync.items.map((i) => i.id),
  [],
  'N9-S9: outbox items agree with the delta builder — no disagreement possible'
);

// --- 3. the outbox and the delta builder still agree on normal records ---
const outboxUnseen = calculatePendingOutbox(
  {},
  { students: [stamped] } as any,
  [peerSyncedAt5000]
);
assert.equal(
  outboxUnseen.totalCount,
  1,
  'a stamped record the peer has not seen IS pending in the outbox'
);
const deltaUnseen = buildOutboundDelta(
  'peer_b',
  {},
  { students: [stamped] } as any,
  localDevice,
  { peerLastSynced: 5000 }
);
assert.equal(
  ((deltaUnseen.records as any).students || []).length,
  1,
  'the same stamped record IS sent by the delta builder'
);

const seenWatermarks = { peer_b: { dev_a: 2 } };
const outboxSeen = calculatePendingOutbox(
  seenWatermarks,
  { students: [stamped] } as any,
  [peerSyncedAt5000]
);
assert.equal(
  outboxSeen.totalCount,
  0,
  'a stamped record the peer already saw is NOT pending'
);
const deltaSeen = buildOutboundDelta(
  'peer_b',
  seenWatermarks,
  { students: [stamped] } as any,
  localDevice,
  { peerLastSynced: 5000 }
);
assert.equal(
  ((deltaSeen.records as any).students || []).length,
  0,
  'the same stamped record is NOT re-sent'
);

console.log('All Ninth-Pass S9 tests passed.');
