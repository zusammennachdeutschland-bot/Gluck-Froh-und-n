import assert from 'node:assert/strict';

// Team 22/40 (2026-12-21): sync merge / conflicts / tombstones / outbox.
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; }
};
(globalThis as any).window = { localStorage: (globalThis as any).localStorage, addEventListener: () => {}, removeEventListener: () => {} };
(globalThis as any).document = { addEventListener: () => {}, hidden: false, visibilityState: 'visible' };

let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`  ✓ ${name}`);
}

async function run() {
  const M = await import('../services/sync/mergeEngine');
  const D = await import('../services/sync/deltaBuilder');
  await D.preloadSyncDeltaModules(); // Bundle E: grain/merge chunks on demand
  const Q = await import('../services/sync/syncEventQueue');
  const { storage } = await import('../services/storageService');
  const T = 1_700_000_000_000;
  const iso = (t: number) => new Date(t).toISOString();

  await check('clear trash tombstones sets+payments, incl. settings trash copy', () => {
    const trash = {
      students: [], groups: [], lessons: [],
      sets: [{ item: { id: 'set1' }, deletedAt: iso(T) }],
      payments: [{ item: { id: 'pay1' }, deletedAt: iso(T) }],
      certificates: [{ item: { id: 'c1' }, deletedAt: iso(T) }],
      purgedRecords: []
    };
    const ws: any = {
      students: [], groups: [], lessons: [],
      lernstudioSets: [{ id: 'set1', deleted: true }],
      payments: [{ id: 'pay1', deleted: true }],
      settings: [{ id: 'singleton_teacher_settings', recentlyDeleted: trash }],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] }
    };
    const r = M.executeClearRecentlyDeletedOnWorkspace(ws, 5, T + 1000);
    assert.deepEqual(r.addedTombstones.map((t: any) => `${t.type}:${t.id}`).sort(),
      ['lernstudioSet:set1', 'payment:pay1']);
    assert.equal(ws.recentlyDeleted.sets.length, 0);
    assert.equal(ws.recentlyDeleted.payments.length, 0);
    assert.equal(ws.lernstudioSets.length, 0, 'purged set swept');
    // Unknown bucket preserved, not silently dropped.
    assert.equal(ws.recentlyDeleted.certificates.length, 1);
    // Peer trash copy cannot resurrect: merge keeps sets/payments empty.
    const merged = M.mergeRecentlyDeleted(ws.recentlyDeleted, trash as any);
    assert.equal(merged.sets?.length, 0);
    assert.equal(merged.payments?.length, 0);
  });

  await check('permanent delete set/payment parity + sanitized rev/now/empty id', () => {
    const ws: any = {
      students: [], groups: [], lessons: [], lernstudioSets: [{ id: 'set1' }],
      recentlyDeleted: { students: [], groups: [], lessons: [], sets: [{ item: { id: 'set1' }, deletedAt: iso(T) }], purgedRecords: [] }
    };
    const r = M.executePermanentDeleteOnWorkspace(ws, 'set', ' set1 ', Infinity, NaN);
    assert.equal(r.addedTombstones.length, 1);
    assert.equal(r.addedTombstones[0].type, 'lernstudioSet');
    assert.equal(r.addedTombstones[0].originRevision, 1);
    assert.ok(Number.isFinite(r.addedTombstones[0].updatedAt));
    assert.equal(ws.lernstudioSets.length, 0);
    assert.deepEqual(M.executePermanentDeleteOnWorkspace(ws, 'student', '  ', 5, T).addedTombstones, []);
  });

  await check('permanent group delete dedupes cascade tombstones (active+trash)', () => {
    const ws: any = {
      groups: [{ id: 'g1' }], students: [{ id: 's1', groupId: ' g1 ' }],
      lessons: [{ id: 'l1', groupId: 'g1', studentId: 's1' }],
      recentlyDeleted: {
        students: [{ item: { id: 's1', groupId: 'g1' }, deletedAt: iso(T) }],
        groups: [{ item: { id: 'g1' }, deletedAt: iso(T) }],
        lessons: [{ item: { id: 'l1', groupId: 'g1' }, deletedAt: iso(T) }],
        purgedRecords: []
      }
    };
    const r = M.executePermanentDeleteOnWorkspace(ws, 'group', 'g1', 5, T);
    assert.deepEqual(r.addedTombstones.map((t: any) => `${t.type}:${t.id}`),
      ['group:g1', 'student:s1', 'lesson:l1']);
  });

  await check('whitespace id merges into ONE record', () => {
    const r = M.mergeEntities(
      [{ id: 'x', name: 'local', updatedAt: T } as any],
      [{ id: ' x ', name: 'remote', updatedAt: T + 1000 } as any], 'students');
    assert.equal(r.merged.length, 1);
    assert.equal((r.merged[0] as any).name, 'remote');
    assert.equal(r.merged[0].id, 'x');
  });

  await check('numeric id/groupId does not crash the whole merge', () => {
    const r = M.mergeEntities(
      [{ id: 123, updatedAt: T } as any],
      [{ id: 'y', groupId: 42, updatedAt: T } as any], 'students');
    assert.equal(r.merged.length, 2);
    const trash = M.mergeRecentlyDeleted({
      students: [{ item: { id: 's1', groupId: 123 }, deletedAt: iso(T) }],
      groups: [], lessons: [],
      purgedRecords: [{ id: 'g1', type: 'group', purgedAt: iso(T), updatedAt: T, originRevision: 1 }]
    } as any, null);
    assert.equal(trash.students.length, 1);
    const ws: any = { groups: [{ id: 123 }], students: [], lessons: [] };
    M.enforcePurgedTombstonesOnWorkspace(ws);
    assert.equal(ws.groups.length, 1);
  });

  await check('duplicate local ids keep the newer copy (entities + trash)', () => {
    const r = M.mergeEntities([
      { id: 'x', name: 'newer', updatedAt: T + 5000 } as any,
      { id: 'x', name: 'older', updatedAt: T } as any
    ], [], 'students');
    assert.equal((r.merged[0] as any).name, 'newer');
    const trash = M.mergeDeletedItems([
      { item: { id: 'x', name: 'newer' }, deletedAt: iso(T + 5000) },
      { item: { id: 'x', name: 'older' }, deletedAt: iso(T) }
    ] as any, []);
    assert.equal((trash[0].item as any).name, 'newer');
  });

  await check('Infinity field stamp / revision / version never win or persist', () => {
    const fm = M.mergeConcurrentEntityFields(
      { id: 'x', name: 'local', updatedAt: T, version: Infinity, _fieldUpdatedAt: { name: Infinity } } as any,
      { id: 'x', name: 'remote', updatedAt: T + 1000, _fieldUpdatedAt: { name: T + 1000 } } as any,
      'remote');
    assert.equal((fm.merged as any).name, 'remote');
    assert.ok(Number.isFinite((fm.merged as any).version));
    assert.ok(Number.isFinite((fm.merged as any)._fieldUpdatedAt.name));
    const r = M.mergeEntities(
      [{ id: 'x', name: 'local', updatedAt: T, originRevision: 1, originDeviceId: 'a' } as any],
      [{ id: 'x', name: 'remote', updatedAt: T, originRevision: Infinity, originDeviceId: 'a' } as any],
      'students');
    assert.equal((r.merged[0] as any).name, 'local');
    const stamped = M.stampFieldTimestamps({ id: 'x', name: 'a' } as any, { id: 'x', name: 'b' } as any, Infinity);
    assert.ok(Number.isFinite((stamped as any)._fieldUpdatedAt.name));
  });

  await check('settings merge preserves unknown fields; identical replay is no-op', () => {
    const s: any = { id: 'singleton_teacher_settings', profile: {}, updatedAt: T, futureField: { a: 1 } };
    const merged: any = M.mergeTeacherSettings(s, { ...s, updatedAt: T + 1 });
    assert.deepEqual(merged.futureField, { a: 1 });
    const replay = M.mergeEntities([s], [{ ...s }], 'settings');
    assert.equal(replay.updatedCount, 0);
    assert.equal(replay.conflicts.length, 0);
  });

  await check('tombstone type canonicalised by case; numeric id coerced', () => {
    const merged = M.mergePurgedTombstones(
      [{ id: 'x', type: 'Student', purgedAt: iso(T), updatedAt: T, originRevision: 1 } as any],
      [{ id: 'x', type: 'student', purgedAt: iso(T), updatedAt: T, originRevision: 1 },
       { id: 123, type: 'lesson', purgedAt: iso(T), updatedAt: T, originRevision: 1 }] as any);
    assert.equal(merged.length, 2);
    assert.ok(merged.every((t) => t.type === 'student' || t.type === 'lesson'));
    assert.ok(merged.some((t) => t.id === '123'));
  });

  await check('extra trash bucket purged entry dropped; payment lesson cascade', () => {
    const merged = M.mergeRecentlyDeleted({
      students: [], groups: [], lessons: [],
      certificates: [{ item: { id: 'c1' }, deletedAt: iso(T) }],
      payments: [{ item: { id: 'pay1', lessonId: 'l1' }, deletedAt: iso(T) }],
      purgedRecords: [
        { id: 'c1', type: 'certificates', purgedAt: iso(T), updatedAt: T, originRevision: 1 },
        { id: 'l1', type: 'lesson', purgedAt: iso(T), updatedAt: T, originRevision: 1 }
      ]
    } as any, null);
    assert.equal((merged as any).certificates.length, 0);
    assert.equal(merged.payments?.length, 0);
  });

  await check('restore matches whitespace trash id', () => {
    const ws: any = {
      students: [], groups: [], lessons: [],
      recentlyDeleted: { students: [{ item: { id: ' s1 ' }, deletedAt: iso(T) }], groups: [], lessons: [], purgedRecords: [] }
    };
    const r = M.executeRestoreItemOnWorkspace(ws, 'student', 's1');
    assert.equal(r.restored, true);
    assert.equal(ws.students[0].id, 's1');
  });

  await check('outbound delta dedupes records; invalid tombstones give no authority', () => {
    const delta = D.buildOutboundDelta('peer', {}, {
      students: [
        { id: 'x', name: 'old', updatedAt: T, originRevision: 1 } as any,
        { id: ' x ', name: 'new', updatedAt: T + 1, originRevision: 1 } as any
      ],
      settings: [{ id: 'singleton_teacher_settings', recentlyDeleted: { purgedRecords: [{ id: '', type: 'student' }] } } as any]
    }, { id: 'me', name: 'me' });
    assert.equal((delta.records as any).students.length, 1);
    assert.equal((delta.records as any).students[0].name, 'new');
    assert.deepEqual(delta.purgedRecords, []);
    assert.equal(delta.hasAuthoritativeTombstones, false);
    const poisoned = D.buildOutboundDelta('peer', { peer: { me: Infinity } } as any,
      { students: [] }, { id: 'me', name: 'me' });
    assert.equal(poisoned.hasAuthoritativeTombstones, false);
  });

  await check('response merge: deleted wins exact tie; metadata counts merged', () => {
    const merged = D.mergeResponseDeltas([
      { records: { students: [{ id: 'x', deleted: false, updatedAt: T, originRevision: 2 }] }, metadata: { totalEntitiesCount: 1 } } as any,
      { records: { students: [{ id: ' x ', deleted: true, updatedAt: T, originRevision: 2 }, { id: 'y', updatedAt: T }] }, metadata: { totalEntitiesCount: 2 } } as any
    ]);
    const students = (merged.records as any).students;
    assert.equal(students.length, 2);
    assert.equal(students.find((s: any) => String(s.id).trim() === 'x').deleted, true);
    assert.equal(merged.metadata?.totalEntitiesCount, 2);
    const reversed = D.mergeResponseDeltas([
      { records: { students: [{ id: 'x', deleted: true, updatedAt: T, originRevision: 2 }] } } as any,
      { records: { students: [{ id: 'x', deleted: false, updatedAt: T, originRevision: 2 }] } } as any
    ]);
    assert.equal((reversed.records as any).students[0].deleted, true);
  });

  await check('outbox titles survive non-string fields', () => {
    const out = D.calculatePendingOutbox({}, {
      todos: [{ id: 't1', text: 123, originRevision: 1, updatedAt: T } as any],
      students: [{ id: 's1', name: { x: 1 }, originRevision: 1, updatedAt: T } as any]
    }, []);
    assert.equal(out.totalCount, 2);
    assert.ok(out.items.every((i) => typeof i.title === 'string'));
  });

  await check('event queue: malformed stored events dropped, string clear is no-op', async () => {
    await storage.setItem('dl_sync_outgoing_events', [
      { id: 'evt_ok', type: 'session_cancelled', payload: { lessonId: 'l1' }, timestamp: Date.now(), deviceId: 'd1' },
      { id: 'evt_bad', type: 42, payload: {}, timestamp: 'x', deviceId: 'd1' },
      { type: 'session_cancelled', payload: {}, timestamp: Date.now(), deviceId: 'd1' }
    ] as any);
    Q.__resetSyncEventQueueForTests();
    let pending = await Q.syncEventQueue.getPendingEvents();
    assert.deepEqual(pending.map((e) => e.id), ['evt_ok']);
    await Q.syncEventQueue.clearEvents('evt_ok' as any);
    pending = await Q.syncEventQueue.getPendingEvents();
    assert.equal(pending.length, 1, 'bare-string clear must not substring-clear');
    await Q.syncEventQueue.clearEvents(['evt_ok']);
    assert.equal((await Q.syncEventQueue.getPendingEvents()).length, 0);
  });

  await check('event queue: expired events pruned on read', async () => {
    await storage.setItem('dl_sync_outgoing_events', [
      { id: 'evt_old', type: 'session_cancelled', payload: { lessonId: 'l2' }, timestamp: Date.now() - 31 * 24 * 3600 * 1000, deviceId: 'd1' }
    ] as any);
    Q.__resetSyncEventQueueForTests();
    assert.equal((await Q.syncEventQueue.getPendingEvents()).length, 0);
  });

  console.log(`\nteam22SyncMerge20261221: ${passed} checks passed`);
}

run().catch((err) => { console.error(err); process.exit(1); });
