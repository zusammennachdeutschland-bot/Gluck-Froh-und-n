import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review21 team 8/12 SYNC/P2P/BACKUP/DATA.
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
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

async function run() {
  const merge = await import('../services/sync/mergeEngine');
  const delta = await import('../services/sync/deltaBuilder');
  await delta.preloadSyncDeltaModules(); // Bundle E
  const safety = await import('../services/sync/backupSafetyService');
  const backup = await import('../utils/backupEngine');
  const { storage } = await import('../services/storageService');
  const autoBackup = await import('../services/autoBackupSnapshots');

  const T = 1_700_000_000_000;
  const tomb = (id: string, type: string, at = T) => ({ id, type, purgedAt: new Date(at).toISOString(), updatedAt: at, originRevision: 5 });

  await check('enforce: cross-kind id collision does not purge student; own-kind does', () => {
    const ws: any = {
      students: [{ id: 'x1', groupId: 'g1' }, { id: 'x2', groupId: 'g1' }],
      groups: [{ id: 'g1' }], lessons: [],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [tomb('x1', 'lesson'), tomb('x2', 'student')] }
    };
    merge.enforcePurgedTombstonesOnWorkspace(ws);
    assert.deepEqual(ws.students.map((s: any) => s.id), ['x1']);
  });

  await check('enforce: restoredAt beats tombstone for student/group/certificate/note/notification', () => {
    const ws: any = {
      students: [{ id: 's1', groupId: 'g1', restoredAt: T + 1000 }],
      groups: [{ id: 'g1', restoredAt: T + 1000 }],
      lessons: [],
      certificates: [{ id: 'c1', restoredAt: T + 1000 }, { id: 'c2' }],
      schoolNotes: [{ id: 'n1' }, { id: 'n2', studentId: 's1' }],
      notifications: [{ id: 'nt1' }, { id: 'nt2', lessonId: 'l9' }],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [
        tomb('s1', 'student'), tomb('g1', 'group'), tomb('c1', 'certificate'), tomb('c2', 'certificate'),
        tomb('n1', 'schoolNotes'), tomb('nt1', 'notifications')] }
    };
    merge.enforcePurgedTombstonesOnWorkspace(ws);
    assert.equal(ws.students.length, 1);
    assert.equal(ws.groups.length, 1);
    assert.deepEqual(ws.certificates.map((c: any) => c.id), ['c1']);
    assert.deepEqual(ws.schoolNotes.map((n: any) => n.id), ['n2'], 'own-purged note swept');
    assert.deepEqual(ws.notifications.map((n: any) => n.id), ['nt2'], 'own-purged notification swept');
  });

  await check('enforce: child restored after parent purge is not re-tombstoned by cascade derivation', () => {
    const ws: any = {
      students: [{ id: 's1', groupId: 'gDead', restoredAt: T + 5000 }],
      groups: [], lessons: [{ id: 'l1', groupId: 'gDead', studentId: 's1', restoredAt: T + 5000 }],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [tomb('gDead', 'group')] }
    };
    merge.enforcePurgedTombstonesOnWorkspace(ws);
    assert.equal(ws.students.length, 1);
    assert.equal(ws.lessons.length, 1);
    const derived = ws.recentlyDeleted.purgedRecords.filter((p: any) => p.id === 's1' || p.id === 'l1');
    assert.equal(derived.length, 0, 'no fresh derived tombstone beating the restore');
  });

  await check('executeRestore stamps restoredAt for student (plain + wrap paths)', () => {
    const mk = (): any => ({
      students: [], groups: [], lessons: [],
      recentlyDeleted: { students: [{ deletedAt: new Date(T).toISOString(), item: { id: 's1', groupId: 'g1' } }], groups: [], lessons: [], purgedRecords: [] }
    });
    const a = merge.executeRestoreItemOnWorkspace(mk(), 'student', 's1');
    assert.equal(a.restored, true);
    assert.ok((a.workspace.students[0] as any).restoredAt > 0);
    const b = merge.executeRestoreItemOnWorkspace(mk(), 'student', 's1', (r: any) => ({ ...r, updatedAt: 1 }));
    assert.ok((b.workspace.students[0] as any).restoredAt > 0, 'wrap path keeps stamp');
  });

  await check('explicit permanent delete beats restoredAt and tombstone outdates the stamp', () => {
    const ws: any = {
      students: [{ id: 's1', groupId: 'g1', restoredAt: T + 999_000 }],
      groups: [{ id: 'g1' }], lessons: [],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] }
    };
    const res = merge.executePermanentDeleteOnWorkspace(ws, 'student', 's1', 9, T);
    assert.equal(ws.students.length, 0);
    assert.ok(res.createdTombstones[0].updatedAt > T + 999_000);
    // stale copy carrying the restore stamp cannot resurrect via enforce
    ws.students = [{ id: 's1', groupId: 'g1', restoredAt: T + 999_000 }];
    merge.enforcePurgedTombstonesOnWorkspace(ws);
    assert.equal(ws.students.length, 0);
  });

  await check('sweepPurgedIdsFromReplace: restoredAt wins, stale copy swept', () => {
    const out = backup.sweepPurgedIdsFromReplace(
      [{ id: 'p1', restoredAt: T + 1 } as any, { id: 'p2' } as any, { id: 'p3', restoredAt: T - 1 } as any],
      [tomb('p1', 'payment'), tomb('p2', 'payment'), tomb('p3', 'payment')] as any
    );
    assert.deepEqual(out.map((x: any) => x.id), ['p1']);
  });

  await check('delta: Infinity revision/watermark sanitized; updateWatermarks never persists Infinity', () => {
    const table: any = { peer1: { dev1: Infinity } };
    const sendable = delta.isRecordSendableToPeer(
      { id: 'r1', originDeviceId: 'dev1', originRevision: 7, updatedAt: T },
      { watermarkTable: table, targetPeerId: 'peer1', peerLastSynced: T + 60_000 }
    );
    assert.equal(sendable, true, 'Infinity watermark no longer blocks revision send');
    const next = delta.updateWatermarks({}, 'peer1', [
      { id: 'a', originDeviceId: 'dev1', originRevision: Infinity } as any,
      { id: 'b', originDeviceId: 'dev1', originRevision: 9.7 } as any,
      { id: 'c', originDeviceId: 'dev1', originRevision: NaN } as any
    ]);
    assert.equal(next.peer1.dev1, 9);
  });

  await check('mergeResponseDeltas: numeric-string tombstone stamp beats older ISO tombstone', () => {
    const older: any = { records: {}, purgedRecords: [tomb('x', 'lesson', T)] };
    const newer: any = { records: {}, purgedRecords: [{ id: 'x', type: 'lesson', purgedAt: String(T + 10_000), updatedAt: String(T + 10_000), originRevision: 6 }] };
    const merged = delta.mergeResponseDeltas([newer, older]);
    assert.equal((merged.purgedRecords as any)[0].originRevision, 6);
  });

  await check('reconcileSyncStateAfterRestore: huge finite revision cannot poison counter', () => {
    const r = safety.reconcileSyncStateAfterRestore(
      { students: [{ id: 's', originRevision: 1e308 }, { id: 't', originRevision: 42 }] },
      { localRevisionCounter: 10 } as any
    );
    assert.equal(r.nextRevisionCounter, 142);
    assert.ok(Number.isSafeInteger(r.nextRevisionCounter));
  });

  await check('auto-backup legacy index: metadata-only entry without data key is not listed', async () => {
    await storage.setItem(autoBackup.AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify([
      { date: '2026-12-18', timestamp: 'x', data: '{"a":1}' },
      { date: '2026-12-17', timestamp: 'x' }
    ]));
    const metas = await autoBackup.readAutoBackupSnapshotIndex();
    assert.deepEqual(metas.map((m) => m.date), ['2026-12-18']);
    assert.equal(await autoBackup.readAutoBackupSnapshotData('2026-12-18'), '{"a":1}');
  });

  await check('sync history: failed load never overwrites stored history; NaN/Infinity pruned (source)', () => {
    const src = read('src/services/sync/syncHistoryService.ts');
    assert.ok(src.includes('private loadFailed = false'));
    assert.ok(src.includes('if (this.loadFailed)'));
    // Stale pin 2026-12-21: histTs maps NaN/Infinity to 0 (stronger:
    // also ISO/epoch-s forms), prune then drops !r.timestamp rows.
    assert.ok(src.includes('timestamp: histTs((r as any).timestamp)'));
    assert.ok(src.includes('if (!r || !r.timestamp'));
  });

  await check('SmartBackupCenter: dispatched-marker restore failure is loud, not swallowed (source)', () => {
    const src = read('src/components/SmartBackupCenter.tsx');
    assert.ok(src.includes('Could not restore ${failures.length} dispatched-sent marker'));
    assert.ok(!src.includes('try { localStorage.setItem(k, v); } catch {}'));
  });

  // --- Review21 CROSS A neighbours ---
  await check('crossA enforce: restored parent keeps unstamped children; restored assignment keeps submission', () => {
    const ws: any = {
      groups: [{ id: 'g1', restoredAt: T + 5000 }],
      students: [{ id: 's1', groupId: 'g1' }],
      lessons: [{ id: 'l1', groupId: 'g1', studentId: 's1' }],
      homeworkAssignments: [{ id: 'h1', groupId: 'g1', restoredAt: T + 5000 }],
      homeworkSubmissions: [{ id: 'sub1', assignmentId: 'h1' }],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [tomb('g1', 'group'), tomb('h1', 'homeworkAssignments')] }
    };
    merge.enforcePurgedTombstonesOnWorkspace(ws);
    assert.deepEqual(ws.students.map((x: any) => x.id), ['s1'], 'student of restored group not cascade-purged');
    assert.deepEqual(ws.lessons.map((x: any) => x.id), ['l1'], 'lesson of restored group not cascade-purged');
    assert.deepEqual(ws.homeworkSubmissions.map((x: any) => x.id), ['sub1'], 'submission of restored assignment kept');
    assert.equal(ws.recentlyDeleted.purgedRecords.filter((x: any) => x.id === 's1' || x.id === 'l1').length, 0, 'no derived tombstones');
  });

  await check('crossA explicit purge/restore are typed; purge dating is per-record', () => {
    const ws: any = {
      students: [{ id: 'x1', groupId: 'g1', restoredAt: T + 999_000 }],
      groups: [{ id: 'g1' }], lessons: [{ id: 'x1', groupId: 'g1', status: 'scheduled' }],
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] }
    };
    const res = merge.executePermanentDeleteOnWorkspace(ws, 'lesson', 'x1', 9, T);
    assert.equal(ws.lessons.length, 0);
    assert.equal(ws.students.length, 1, 'lesson purge does not strip/purge same-id student');
    assert.equal(ws.students[0].restoredAt, T + 999_000, 'student restore stamp untouched');
    assert.ok(res.createdTombstones[0].updatedAt <= T, 'lesson tombstone not future-dated by student stamp');
    const ws2: any = {
      students: [], groups: [], lessons: [],
      recentlyDeleted: { students: [{ deletedAt: new Date(T).toISOString(), item: { id: 's9', groupId: 'g1' } }], groups: [], lessons: [], purgedRecords: [tomb('s9', 'lesson')] }
    };
    assert.equal(merge.executeRestoreItemOnWorkspace(ws2, 'student', 's9').restored, true, 'lesson tombstone does not block student restore');
  });

  await check('crossA delta: huge/fractional revisions cannot poison watermarks; newer chunk record wins', () => {
    const next = delta.updateWatermarks({ peer0: { dev0: Infinity } } as any, 'peer1', [
      { id: 'a', originDeviceId: 'dev1', originRevision: 1e308 } as any,
      { id: 'b', originDeviceId: 'dev1', originRevision: 9.7 } as any,
    ]);
    assert.equal(next.peer1.dev1, 9);
    assert.notEqual((next as any).peer0.dev0, Infinity, 'pre-existing Infinity watermark sanitized');
    assert.equal(delta.isRecordSendableToPeer(
      { id: 'r', originDeviceId: 'dev1', originRevision: 9.7, updatedAt: T },
      { watermarkTable: { peer1: { dev1: 9 } }, targetPeerId: 'peer1', peerLastSynced: T + 60_000 }), false, 'fractional rev floors to watermark');
    const merged = delta.mergeResponseDeltas([
      { records: { lessons: [{ id: 'l1', updatedAt: T + 10_000, status: 'completed' }] } } as any,
      { records: { lessons: [{ id: 'l1', updatedAt: T, status: 'scheduled' }] } } as any,
    ]);
    assert.equal((merged.records as any).lessons[0].status, 'completed', 'older later chunk does not overwrite newer record');
    const r = safety.reconcileSyncStateAfterRestore({ students: [{ id: 's', originRevision: Number.MAX_SAFE_INTEGER }] }, { localRevisionCounter: 10 } as any);
    assert.ok(Number.isSafeInteger(r.nextRevisionCounter), 'counter stays safe-integer at the cap');
  });

  await check('crossA auto-backup: metadata-only index entry without data is not listed', async () => {
    await storage.setItem(autoBackup.AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify([
      { date: '2026-12-18', timestamp: 'x', byteSize: 7 },
      { date: '2026-12-17', timestamp: 'x', byteSize: 7 }
    ]));
    // Integrator: Team25 usable-data rule — payload needs a known
    // backup section to count as restorable.
    await storage.setItem(autoBackup.autoBackupSnapshotKey('2026-12-18'), '{"students":[]}');
    const metas = await autoBackup.listAutoBackupSnapshots();
    assert.deepEqual(metas.map((m) => m.date), ['2026-12-18']);
  });

  await check('crossA sync history + SmartBackup sweep neighbours (source)', () => {
    const hist = read('src/services/sync/syncHistoryService.ts');
    assert.ok(hist.includes('r.timestamp > now +'), 'future timestamps pruned');
    const clearBody = hist.slice(hist.indexOf('clearHistory'));
    assert.ok(clearBody.indexOf('await storage.removeItem') < clearBody.indexOf('this.loadFailed = false'), 'clear is fail-closed');
    const smart = read('src/components/SmartBackupCenter.tsx');
    assert.ok(smart.includes('isExplicitlyRestoredAfterPurge(it'), 'typed replace sweep honours restoredAt');
  });


  console.log(`review21Sync: ${passed} checks passed`);
}
run().catch((e) => { console.error(e); process.exit(1); });
