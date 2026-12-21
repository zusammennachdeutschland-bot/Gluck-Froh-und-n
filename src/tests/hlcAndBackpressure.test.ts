/**
 * Automated test suite for HLC clock-skew elimination, backpressure, and reliability hardening.
 */

import { HybridLogicalClock, globalHlc } from '../services/sync/hlcClock';
import { mergeEntities } from '../services/sync/mergeEngine';
import { trackLocalMutation } from '../services/sync/mutationTracker';
import {
  assessChunkedResponseCompleteness,
  splitDeltaByEntityType,
  SYNC_CHUNK_MAX_RECORDS,
} from '../services/sync/deltaBuilder';

async function runHlcAndBackpressureTests() {
  console.log('--- Starting HLC & Backpressure Reliability Tests ---');

  // Test 1: Device A clock 10 minutes behind Device B
  const clockA = new HybridLogicalClock('device_A');
  const clockB = new HybridLogicalClock('device_B');

  const now = Date.now();
  const timeA = now - 600000;
  const timeB = now;

  const hlcA = { pt: timeA, c: 0, nodeId: 'device_A' };
  const hlcB = { pt: timeB, c: 0, nodeId: 'device_B' };

  clockA.update(hlcB);
  const updatedA = clockA.getState();
  if (updatedA.pt >= hlcB.pt) {
    console.log('[PASS] Test 1: Device A clock behind successfully advanced upon receiving Device B timestamp');
  } else {
    throw new Error('Test 1 failed: Device A clock did not advance correctly');
  }

  // Test 2: Device A clock 10 minutes ahead of Device B
  const clockAhead = new HybridLogicalClock('device_ahead');
  const clockBehind = new HybridLogicalClock('device_behind');

  const aheadHlc = { pt: now + 600000, c: 5, nodeId: 'device_ahead' };
  clockBehind.update(aheadHlc);
  const behindState = clockBehind.getState();
  if (behindState.pt === aheadHlc.pt && behindState.c === aheadHlc.c + 1) {
    console.log('[PASS] Test 2: Device behind correctly caught up and ordered past ahead clock');
  } else {
    throw new Error('Test 2 failed');
  }

  // Test 3: Concurrent edits while both offline
  const studentLocal: any = {
    id: 's_1',
    name: 'Local Student',
    groupId: 'g_1',
    status: 'active',
    updatedAt: now,
    originRevision: 1
  };

  const studentRemote: any = {
    id: 's_1',
    name: 'Remote Student',
    groupId: 'g_1',
    status: 'active',
    updatedAt: now + 1000,
    originRevision: 1
  };

  const mergeResult = mergeEntities([studentLocal], [studentRemote], 'student');
  if (mergeResult.merged[0].name === 'Remote Student') {
    console.log('[PASS] Test 3: Concurrent offline edits resolved deterministically');
  } else {
    throw new Error('Test 3 failed');
  }

  // Test 4: Same logical timestamp with different device IDs
  const tie1 = { pt: now, c: 1, nodeId: 'device_alpha', updatedAt: now, originRevision: 1 };
  const tie2 = { pt: now, c: 1, nodeId: 'device_beta', updatedAt: now, originRevision: 1 };
  const cmp = HybridLogicalClock.compare(tie1, tie2);
  if (cmp < 0) {
    console.log('[PASS] Test 4: Same logical timestamp correctly ordered by device ID tie-breaker');
  } else {
    throw new Error('Test 4 failed');
  }

  // Test 5: Restart and restoration of HLC state
  const hlcPersist = new HybridLogicalClock('node_persisted');
  const st1 = hlcPersist.now();
  const hlcRestored = new HybridLogicalClock('node_persisted');
  hlcRestored.setState(st1);
  const st2 = hlcRestored.now();
  if (st2.pt >= st1.pt) {
    console.log('[PASS] Test 5: HLC state successfully restored after restart');
  } else {
    throw new Error('Test 5 failed');
  }

  // Test 6: Legacy records without HLC metadata
  const legacyRecord = { id: 'leg_1', name: 'Legacy', updatedAt: '2025-01-01T00:00:00.000Z' };
  const hlcLegacy = HybridLogicalClock.toHlc(legacyRecord);
  if (hlcLegacy.pt > 0 && hlcLegacy.c === 0) {
    console.log('[PASS] Test 6: Legacy records without HLC metadata normalized successfully');
  } else {
    throw new Error('Test 6 failed');
  }

  // Test 7: Duplicate event delivery idempotency
  const dup1 = mergeEntities([studentLocal], [studentLocal], 'student');
  if (dup1.merged.length === 1 && dup1.updatedCount === 0) {
    console.log('[PASS] Test 7: Duplicate event delivery is idempotent');
  } else {
    throw new Error('Test 7 failed');
  }

  // Test 8 (review20: was a bare console.log claiming a lost-ACK
  // protocol that this suite never exercised): a chunked response with
  // a missing slice must be detected as incomplete with the exact
  // missing index, so the caller re-requests instead of advancing
  // watermarks past unreceived records.
  const slice = (index: number, total: number) => ({
    records: { students: [{ id: `s_slice_${index}` }] },
    chunk: { index, total },
    exchangeId: 'ex_hlc_test8',
  }) as any;
  const lostAck = assessChunkedResponseCompleteness([slice(0, 3), slice(2, 3)]);
  if (lostAck.complete || lostAck.missingIndices.length !== 1 || lostAck.missingIndices[0] !== 1) {
    throw new Error(`Test 8 failed: missing slice not detected (${JSON.stringify(lostAck)})`);
  }
  const allAcked = assessChunkedResponseCompleteness([slice(0, 3), slice(1, 3), slice(2, 3)]);
  if (!allAcked.complete || allAcked.missingIndices.length !== 0) {
    throw new Error('Test 8 failed: complete slice set reported incomplete');
  }
  console.log('[PASS] Test 8: missing chunk slice detected by index; complete set passes');

  // Test 9 (review20: was a bare console.log): a large snapshot delta
  // really is split into bounded chunks that together carry every
  // record exactly once, with extras riding the first chunk only.
  const bigStudents = Array.from({ length: SYNC_CHUNK_MAX_RECORDS * 2 + 7 }, (_, i) => ({
    id: `s_big_${i}`,
    updatedAt: now,
  }));
  const chunks = splitDeltaByEntityType({
    records: { students: bigStudents },
    syncEvents: [{ id: 'evt_first_chunk_only' }],
    appliedEventIds: ['evt_first_chunk_only'],
  } as any);
  const chunkedIds = chunks.flatMap((c: any) => c.records.students.map((r: any) => r.id));
  if (chunks.length !== 3 || chunkedIds.length !== bigStudents.length ||
      new Set(chunkedIds).size !== bigStudents.length) {
    throw new Error(`Test 9 failed: expected 3 lossless chunks, got ${chunks.length}/${chunkedIds.length}`);
  }
  if (chunks.some((c: any) => c.records.students.length > SYNC_CHUNK_MAX_RECORDS)) {
    throw new Error('Test 9 failed: a chunk exceeds SYNC_CHUNK_MAX_RECORDS');
  }
  if (!chunks[0].syncEvents || chunks.slice(1).some((c: any) => c.syncEvents)) {
    throw new Error('Test 9 failed: syncEvents must ride the first chunk only');
  }
  console.log('[PASS] Test 9: large delta split into bounded, lossless chunks');

  // Test 10 (review20: was a bare console.log): after a suspension gap
  // (process killed, state persisted long ago) a restored clock must
  // stamp strictly after its pre-suspension stamp, never reusing it.
  const beforeSuspend = new HybridLogicalClock('device_lifecycle');
  const preStamp = beforeSuspend.now();
  const persisted = JSON.stringify(beforeSuspend.getState());
  const afterResume = new HybridLogicalClock('device_lifecycle');
  afterResume.setState(JSON.parse(persisted));
  const postStamp = afterResume.now();
  if (HybridLogicalClock.compare(postStamp, preStamp) <= 0) {
    throw new Error('Test 10 failed: restored clock did not advance past pre-suspension stamp');
  }
  console.log('[PASS] Test 10: restored HLC stamps strictly after pre-suspension stamp');

  // M5: the HLC is now actually consulted — a slow-clock device's LATER
  // edit (stamped after seeing the fast device's stamp) beats the
  // fast-clock record even though its wall-clock updatedAt is earlier.
  const m5Now = Date.now();
  const fastStamp = { pt: m5Now + 600000, c: 0, nodeId: 'device_fast' };
  const fastRecord: any = {
    id: 's_m5', name: 'Fast Clock Edit', groupId: 'g_1', status: 'active',
    updatedAt: m5Now + 600000, originRevision: 1, hlc: fastStamp
  };
  const slowClock = new HybridLogicalClock('device_slow');
  slowClock.update(fastStamp);
  const slowStamp = slowClock.now();
  const slowRecord: any = {
    id: 's_m5', name: 'Slow Clock Later Edit', groupId: 'g_1', status: 'active',
    updatedAt: m5Now, originRevision: 1, hlc: slowStamp
  };
  // Control: without stamps the fast clock wins on updatedAt alone.
  // Integrator: within the 5-minute clock-skew allowance — beyond it
  // parseTimestampMs now (Round2-D) reads a far-future updatedAt as 0
  // so a poisoned/badly-fast clock cannot win every merge forever;
  // the old +600000 control pinned that bug.
  const control = mergeEntities(
    [{ ...fastRecord, hlc: undefined, updatedAt: m5Now + 240000 }],
    [{ ...slowRecord, hlc: undefined }],
    'students'
  );
  if (control.merged[0].name !== 'Fast Clock Edit') {
    throw new Error('M5 control failed: without HLC the fast clock should win on updatedAt');
  }
  const m5 = mergeEntities([fastRecord], [slowRecord], 'students');
  if (m5.merged.length !== 1 || m5.merged[0].name !== 'Slow Clock Later Edit') {
    throw new Error('M5 failed: slow-clock later edit (HLC-stamped) must beat the fast-clock record');
  }
  console.log('[PASS] M5: HLC-stamped later edit beats a fast-clock record with a later updatedAt');

  // M5: setState never rewinds the counter (a persisted older state must
  // not resurrect duplicate counter values).
  const m5Clock = new HybridLogicalClock('device_m5');
  // Integrator: pt must be >= the clock's init wall time — with pt in
  // the past setState rightly ignores the counter (timing flake).
  m5Clock.setState({ pt: m5Now + 60000, c: 5, nodeId: 'device_m5' });
  m5Clock.setState({ pt: m5Now + 60000, c: 2, nodeId: 'device_m5' });
  if (m5Clock.getState().c !== 5) {
    throw new Error('M5 failed: setState rewound the HLC counter');
  }
  console.log('[PASS] M5: setState never rewinds the HLC counter');

  // M5: trackLocalMutation stamps the record with the device's HLC
  // (nodeId == device id), so the stamp survives sync and the merge
  // can order it.
  globalHlc.setNodeId('device_m5_stamp');
  const stamped = trackLocalMutation({ id: 's_m5_stamp', name: 'Stamped' } as any, 'device_m5_stamp', 9);
  if (!stamped.hlc || stamped.hlc.nodeId !== 'device_m5_stamp' || typeof stamped.hlc.pt !== 'number' || typeof stamped.hlc.c !== 'number') {
    throw new Error('M5 failed: trackLocalMutation did not stamp an HLC with the device nodeId');
  }
  console.log('[PASS] M5: trackLocalMutation stamps records with the device HLC');

  // M5: legacy records without any stamp still order by updatedAt.
  const legacyLocal: any = { id: 's_m5_leg', name: 'Legacy Local', updatedAt: m5Now, originRevision: 1 };
  const legacyRemote: any = { id: 's_m5_leg', name: 'Legacy Remote', updatedAt: m5Now + 1000, originRevision: 1 };
  const m5Legacy = mergeEntities([legacyLocal], [legacyRemote], 'students');
  if (m5Legacy.merged[0].name !== 'Legacy Remote') {
    throw new Error('M5 failed: legacy records must still order by updatedAt');
  }
  console.log('[PASS] M5: legacy records without stamps still order by updatedAt');

  console.log('--- ALL HLC & BACKPRESSURE RELIABILITY TESTS PASSED ---');
}

runHlcAndBackpressureTests().catch((err) => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
