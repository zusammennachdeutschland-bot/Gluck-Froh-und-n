import assert from 'node:assert/strict';
import { exchangeDeltas } from '../services/sync/syncClient';
import { peerNetwork } from '../services/sync/peerNetwork';
import { computePeerAuthProof } from '../services/sync/peerAuth';
import {
  countDeltaRecords,
  mergeResponseDeltas,
  splitDeltaByEntityType,
  SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD,
} from '../services/sync/deltaBuilder';
import type { PairedPeer, SyncDeltaPayload } from '../types';

// F24 (fourth pass): force-full sync paginated by entity type —
// chunked exchange with per-chunk acks and resume from the last
// acknowledged chunk.
// Run with:
//   NODE_OPTIONS=--max-old-space-size=2048 ./node_modules/.bin/tsx src/tests/fourthPassW4Sync.test.ts

console.log('--- Running Fourth-Pass W4 Sync (F24) Unit Tests ---');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}

function makeDelta(
  records: SyncDeltaPayload['records'],
  extras?: Partial<SyncDeltaPayload>,
): SyncDeltaPayload {
  return {
    senderDeviceId: 'dev_A',
    senderDeviceName: 'Device A',
    peerWatermarks: {},
    records,
    ...extras,
  } as SyncDeltaPayload;
}

function makeLesson(id: string): any {
  return { id, groupId: 'g1', date: '2026-12-04', time: '15:00', status: 'scheduled', updatedAt: 1000 };
}

function makeStudent(id: string): any {
  return { id, name: `Student ${id}`, groupId: 'g1', updatedAt: 1000 };
}

const peer = { deviceId: 'dev_B', deviceName: 'Device B', pairingToken: 'tok_test' } as PairedPeer;

// P1-3: exchangeDeltas challenges the responder first; mocks answer it
// with a genuine proof and only record the exchange calls.
async function answerAuthChallenge(route: string, data: any): Promise<any | null> {
  if (route !== '/api/sync/auth-challenge') return null;
  const proof = await computePeerAuthProof({
    pairingToken: 'tok_test',
    nonce: data.nonce,
    responderDeviceId: 'dev_B',
    initiatorDeviceId: data.deviceId
  });
  return { ok: true, deviceId: 'dev_B', proof };
}
(peerNetwork as any).markConnectionAuthenticated = () => true;

await check('F24: splitDeltaByEntityType splits one chunk per entity type, settings first', () => {
  const delta = makeDelta(
    {
      lessons: [makeLesson('l1'), makeLesson('l2')],
      students: [makeStudent('s1')],
      settings: [{ id: 'singleton_teacher_settings', updatedAt: 1 }],
    } as any,
    { syncEvents: [{ id: 'e1', type: 'session_cancelled', payload: {}, timestamp: 1, deviceId: 'dev_A' }] },
  );
  const chunks = splitDeltaByEntityType(delta);
  assert.equal(chunks.length, 3);
  assert.deepEqual(Object.keys(chunks[0].records), ['settings']);
  assert.deepEqual(Object.keys(chunks[1].records), ['lessons']);
  assert.deepEqual(Object.keys(chunks[2].records), ['students']);
  assert.deepEqual(chunks[0].chunk, { index: 0, total: 3 });
  assert.deepEqual(chunks[2].chunk, { index: 2, total: 3 });
  // H15 extras ride on the first chunk only.
  assert.equal((chunks[0] as any).syncEvents?.length, 1);
  assert.equal((chunks[1] as any).syncEvents, undefined);
  assert.equal((chunks[2] as any).syncEvents, undefined);
  // Each chunk keeps its own records only.
  assert.equal((chunks[1].records as any).lessons.length, 2);
  assert.equal(countDeltaRecords(delta), 4);
});

await check('F24: mergeResponseDeltas unions records by id, later chunk wins', () => {
  const a = makeDelta({ lessons: [makeLesson('l1'), { ...makeLesson('l2'), status: 'completed' }] } as any, {
    appliedEventIds: ['e1'],
  });
  const b = makeDelta({ lessons: [{ ...makeLesson('l2'), status: 'cancelled' }], students: [makeStudent('s1')] } as any, {
    appliedEventIds: ['e2'],
    deferredRecordIds: ['d1'],
  });
  const merged = mergeResponseDeltas([a, b]);
  assert.equal((merged.records as any).lessons.length, 2);
  assert.equal((merged.records as any).lessons.find((l: any) => l.id === 'l2').status, 'cancelled');
  assert.equal((merged.records as any).students.length, 1);
  assert.deepEqual(merged.appliedEventIds, ['e1', 'e2']);
  assert.deepEqual(merged.deferredRecordIds, ['d1']);
  assert.equal((merged as any).chunk, undefined);
});

await check('F24: exchangeDeltas sends a large delta as one exchange per entity type and merges the responses', async () => {
  const lessons = Array.from({ length: 300 }, (_, i) => makeLesson(`l_${i}`));
  const students = Array.from({ length: 10 }, (_, i) => makeStudent(`s_${i}`));
  const outbound = makeDelta({ lessons, students } as any);
  assert.ok(countDeltaRecords(outbound) > SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD);

  const calls: Array<{ route: string; data: any }> = [];
  const origFetch = peerNetwork.fetch;
  (peerNetwork as any).fetch = async (_target: string, route: string, data: any, _timeout: number) => {
    const auth = await answerAuthChallenge(route, data);
    if (auth) return auth;
    calls.push({ route, data });
    const key = Object.keys(data.delta.records)[0];
    // The peer answers each chunk with one record of that same type.
    return { delta: makeDelta({ [key]: [{ id: `peer_${key}_1`, updatedAt: 2000 }] } as any) };
  };
  try {
    const res = await exchangeDeltas(peer, outbound);
    assert.equal(res.ok, true);
    // S8-38: 300 lessons exceed the 250-record chunk cap -> 2 lesson
    // chunks + 1 student chunk.
    assert.equal(calls.length, 3, 'capped chunks within a type = three requests');
    assert.deepEqual(Object.keys(calls[0].data.delta.records), ['lessons']);
    assert.deepEqual(Object.keys(calls[2].data.delta.records), ['students']);
    assert.deepEqual(calls[0].data.delta.chunk, { index: 0, total: 3 });
    assert.deepEqual(calls[2].data.delta.chunk, { index: 2, total: 3 });
    // Both per-chunk responses merged into one delta.
    assert.equal((res.delta!.records as any).lessons.length, 1);
    assert.equal((res.delta!.records as any).lessons[0].id, 'peer_lessons_1');
    assert.equal((res.delta!.records as any).students.length, 1);
    assert.equal((res.delta!.records as any).students[0].id, 'peer_students_1');
  } finally {
    (peerNetwork as any).fetch = origFetch;
  }
});

await check('F24: exchangeDeltas keeps a small delta on the single-request path', async () => {
  const outbound = makeDelta({ lessons: [makeLesson('l1')], students: [makeStudent('s1')] } as any);
  assert.ok(countDeltaRecords(outbound) <= SYNC_EXCHANGE_CHUNK_RECORD_THRESHOLD);
  const calls: Array<{ data: any }> = [];
  const origFetch = peerNetwork.fetch;
  (peerNetwork as any).fetch = async (_t: string, _r: string, data: any, _to: number) => {
    const auth = await answerAuthChallenge(_r, data);
    if (auth) return auth;
    calls.push({ data });
    return { delta: makeDelta({ lessons: [makeLesson('peer_l1')] } as any) };
  };
  try {
    const res = await exchangeDeltas(peer, outbound);
    assert.equal(res.ok, true);
    assert.equal(calls.length, 1);
    assert.equal((calls[0].data.delta.chunk as any), undefined, 'no chunk marker on the single-request path');
    assert.equal((res.delta!.records as any).lessons[0].id, 'peer_l1');
  } finally {
    (peerNetwork as any).fetch = origFetch;
  }
});

await check('F24: exchangeDeltas retries a failed chunk once and resumes from the last acked chunk', async () => {
  const lessons = Array.from({ length: 300 }, (_, i) => makeLesson(`l_${i}`));
  const students = Array.from({ length: 10 }, (_, i) => makeStudent(`s_${i}`));
  const outbound = makeDelta({ lessons, students } as any);
  const calls: Array<{ data: any }> = [];
  const origFetch = peerNetwork.fetch;
  let studentsAttempts = 0;
  (peerNetwork as any).fetch = async (_t: string, _r: string, data: any, _to: number) => {
    const auth = await answerAuthChallenge(_r, data);
    if (auth) return auth;
    calls.push({ data });
    const key = Object.keys(data.delta.records)[0];
    if (key === 'students') {
      studentsAttempts++;
      if (studentsAttempts === 1) throw new Error('transient network drop');
    }
    return { delta: makeDelta({ [key]: [{ id: `peer_${key}_1`, updatedAt: 2000 }] } as any) };
  };
  try {
    const res = await exchangeDeltas(peer, outbound);
    assert.equal(res.ok, true);
    // S8-38: lessons in 2 capped chunks + students twice (failed,
    // retried) — acked chunks are NOT re-sent.
    assert.equal(calls.length, 4);
    assert.deepEqual(Object.keys(calls[0].data.delta.records), ['lessons']);
    assert.deepEqual(Object.keys(calls[2].data.delta.records), ['students']);
    assert.deepEqual(Object.keys(calls[3].data.delta.records), ['students']);
    assert.equal((res.delta!.records as any).lessons[0].id, 'peer_lessons_1');
    assert.equal((res.delta!.records as any).students[0].id, 'peer_students_1');
  } finally {
    (peerNetwork as any).fetch = origFetch;
  }
});

await check('F24: exchangeDeltas reports failure naming the failed chunk when the retry also fails', async () => {
  const lessons = Array.from({ length: 300 }, (_, i) => makeLesson(`l_${i}`));
  const students = Array.from({ length: 10 }, (_, i) => makeStudent(`s_${i}`));
  const outbound = makeDelta({ lessons, students } as any);
  const calls: Array<{ data: any }> = [];
  const origFetch = peerNetwork.fetch;
  (peerNetwork as any).fetch = async (_t: string, _r: string, data: any, _to: number) => {
    const auth = await answerAuthChallenge(_r, data);
    if (auth) return auth;
    calls.push({ data });
    const key = Object.keys(data.delta.records)[0];
    if (key === 'students') throw new Error('peer unreachable');
    return { delta: makeDelta({ [key]: [{ id: `peer_${key}_1`, updatedAt: 2000 }] } as any) };
  };
  try {
    const res = await exchangeDeltas(peer, outbound);
    assert.equal(res.ok, false);
    assert.match(res.message || '', /chunk 3\/3/); // S8-38 capped lesson chunks
    assert.equal(calls.length, 4, 'lessons in 2 capped chunks + students twice (attempt + retry)');
  } finally {
    (peerNetwork as any).fetch = origFetch;
  }
});

console.log(`✅ All Fourth-Pass W4 Sync (F24) Unit Tests Passed! (${passed} checks)`);
