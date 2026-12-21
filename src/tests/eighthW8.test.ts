/**
 * Eighth-pass review, W8 portal/MCP + sync/backup.
 * Run: ./node_modules/.bin/tsx src/tests/eighthW8.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

(globalThis as any).__TEST_ENV__ = true;
const mem = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; }
};

import {
  getInMemoryAdminFirestore,
  getParentPortalSnapshot,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import {
  isSameParentPaymentNoticeScope,
  parentPaymentNoticeId
} from '../api/expressApp';
import {
  getLocalParentPortalToken,
  setLocalParentPortalToken,
  syncLocalParentPortalTokens
} from '../shared/parentPortalService';
import { TeacherCommandInbox } from '../services/teacherCommandListener';
import { buildOutboundDelta, splitDeltaByEntityType } from '../services/sync/deltaBuilder';
import { mergeConcurrentEntityFields, mergeTeacherSettings } from '../services/sync/mergeEngine';
import { HybridLogicalClock, HLC_STORAGE_KEY } from '../services/sync/hlcClock';
import { handleInboundExchange, runSyncMergeExclusive } from '../services/sync/syncOrchestrator';
import {
  isBackupPayloadCompleteForCategories,
  validateAndSanitizeBackupPayload
} from '../utils/backupEngine';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const src = (p: string) => readFileSync(join(root, p), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

await check('S8-5 snapshot served only to token owner', async () => {
  const db = getInMemoryAdminFirestore();
  db.clear();
  setAdminFirestoreOverrideForTesting(db as any);
  db.getPortalSnapshotsMap().set('stu1', {
    studentId: 'stu1', ownerUid: 'teacherA', student: { name: 'X' }
  });
  assert.ok(await getParentPortalSnapshot('stu1', 'teacherA'));
  assert.equal(await getParentPortalSnapshot('stu1', 'attacker'), null);
  const express = src('src/api/expressApp.ts');
  assert.ok(express.includes('getParentPortalSnapshot(id, resolved.doc.ownerUid)'));
  assert.ok(express.includes('getParentPortalSnapshot(targetStudentId, resolved.doc.ownerUid)'));
  assert.ok(express.includes('getParentPortalSnapshot(studentId, ownerUid)'));
});

await check('S8-21/109 family detach + token map cleanup/newest', () => {
  const svc = src('src/shared/parentPortalService.ts');
  assert.ok(svc.includes('detachStudentFromPortalTokens'));
  // Integrator: Team30 replaced the plan/action detach with a
  // transactional detachFromOtherTokenDocs (siblings keep the link).
  assert.ok(svc.includes('detachFromOtherTokenDocs('));
  setLocalParentPortalToken('gone', 'ABCDEFGHJKLM');
  setLocalParentPortalToken('keep', 'ABCDEFGHJKLM');
  syncLocalParentPortalTokens([
    { token: 'ABCDEFGHJKLM', studentId: 'keep', ownerUid: 'u', createdAt: '2026-01-01T00:00:00Z', revoked: false, lastSnapshotAt: null },
    { token: 'NPQRSTUVWX' + 'YZ', studentId: 'keep', ownerUid: 'u', createdAt: '2026-02-01T00:00:00Z', revoked: false, lastSnapshotAt: null }
  ] as any);
  assert.equal(getLocalParentPortalToken('gone'), null, 'uncovered entry dropped');
  assert.equal(getLocalParentPortalToken('keep'), 'NPQRSTUVWXYZ', 'newest wins');
});

await check('S8-22/23 MCP publish token fallback + full lessons + certificates', () => {
  const exec = src('src/services/teacherCommandExecutors.ts');
  assert.ok(exec.includes("import('../shared/parentPortalService')).getLocalParentPortalToken"));
  assert.ok(exec.includes('ctx.getFullLessonsSnapshot?.() ?? ctx.lessons'));
  assert.ok(exec.includes('ctx.certificates'));
  const mgmt = src('src/pages/ParentPortalManagementPage.tsx');
  assert.ok(!mgmt.includes('        lessons || [],'), 'manual publish uses full lessons');
});

await check('S8-24 approve claims busy, revalidates live, executes live copy', async () => {
  const now = Date.now();
  const base: any = {
    id: 'cmd1', type: 'publish_portal_snapshot', payload: { studentId: 's1' },
    status: 'pending', createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 3600_000).toISOString(),
    createdBy: 'muse', ownerUid: 'teacher-uid-1'
  };
  let resolveGet: (v: any) => void = () => {};
  const writes: any[] = [];
  let executedPayload: any = null;
  const store: any = {
    subscribe: () => () => {},
    updateStatus: async (id: string, status: string, result: any) => { writes.push({ id, status, result }); },
    getCommand: () => new Promise((r) => { resolveGet = r; })
  };
  const inbox = new TeacherCommandInbox({} as any, {
    store,
    executor: async (cmd: any) => { executedPayload = cmd.payload; return { ok: true, message: 'ok' }; }
  });
  (inbox as any).queue = [base];
  const approving = inbox.approve();
  await inbox.reject(); // must be a no-op while approve re-reads
  resolveGet({ ...base });
  // second getCommand (write-back re-read) resolves via same promise var
  await new Promise((r) => setTimeout(r, 0));
  resolveGet({ ...base });
  await approving;
  assert.equal(executedPayload.studentId, 's1');
  assert.ok(!writes.some((w) => w.status === 'rejected'));

  // Integrator: Team38 — a payload changed after the card was shown
  // must NOT execute (the teacher never saw that command); it is
  // refused and written back failed. The old test pinned executing
  // the changed live copy.
  let changedRan = false;
  const changedWrites: any[] = [];
  const storeChanged: any = {
    subscribe: () => () => {},
    updateStatus: async (id: string, status: string, result: any) => { changedWrites.push({ id, status, result }); },
    getCommand: async () => ({ ...base, id: 'cmd-changed', payload: { studentId: 'live' } })
  };
  const inboxChanged = new TeacherCommandInbox({} as any, {
    store: storeChanged,
    executor: async () => { changedRan = true; return { ok: true, message: 'x' }; }
  });
  (inboxChanged as any).queue = [{ ...base, id: 'cmd-changed' }];
  await inboxChanged.approve();
  assert.equal(changedRan, false, 'changed payload never executes');
  assert.ok(changedWrites.some((w) => w.status === 'failed'), 'changed payload written back failed');

  // Expired live doc never executes.
  let ran = false;
  const store2: any = {
    subscribe: () => () => {},
    updateStatus: async () => {},
    getCommand: async () => ({ ...base, expiresAt: new Date(now - 1000).toISOString() })
  };
  const inbox2 = new TeacherCommandInbox({} as any, {
    store: store2, executor: async () => { ran = true; return { ok: true, message: 'x' }; }
  });
  (inbox2 as any).queue = [base];
  await inbox2.approve();
  assert.equal(ran, false);
});

await check('S8-25 resolve sequence + pinned confirm student', () => {
  const page = src('src/pages/ParentPortalPage.tsx');
  assert.ok(page.includes('resolveSeqRef'));
  assert.ok(page.includes('pinnedStudentId'));
});

await check('S8-26 notice dedupe scoped by amount/cycle, deterministic id', () => {
  const old = { amountDue: 300, paymentStatus: 'pending', cycleCurrent: 4, cycleTotal: 4 };
  assert.ok(isSameParentPaymentNoticeScope(old, { ...old }));
  assert.ok(!isSameParentPaymentNoticeScope(old, { ...old, cycleCurrent: 8 }));
  assert.ok(!isSameParentPaymentNoticeScope(old, { ...old, amountDue: 400 }));
  const a = parentPaymentNoticeId({ ownerUid: 'u', studentId: 's', ...old, snapshotUpdatedAt: 't1' });
  const b = parentPaymentNoticeId({ ownerUid: 'u', studentId: 's', ...old, snapshotUpdatedAt: 't1' });
  const c = parentPaymentNoticeId({ ownerUid: 'u', studentId: 's', ...old, snapshotUpdatedAt: 't2' });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.ok(src('src/api/expressApp.ts').includes('.create(notice)'));
});

await check('S8-110/111 MCP reads bounded + ordered export', () => {
  const mcp = src('src/api/mcpServer.ts');
  // Review17 #28 superseded the S8-110 pin: expiry is filtered in the
  // query (expiresAt > now) before limit(200), so >200 expired docs
  // cannot hide live commands. Owner/status scoping + bound unchanged.
  assert.ok(mcp.includes(".where('ownerUid', '==', ownerUid)\n    .where('status', '==', 'pending')\n    .where('expiresAt', '>', new Date(now).toISOString())\n    .limit(200)"));
  assert.ok(mcp.includes(".orderBy('createdAt', 'desc')"));
  // Review18 #26 superseded the literal .limit(500) pin: the token
  // list probes one past its 500 cap so truncation is reported.
  assert.ok(src('src/server/firebaseAdmin.ts').includes('export const PORTAL_TOKEN_LIST_CAP = 500;'));
  assert.ok(src('src/server/firebaseAdmin.ts').includes('.limit(PORTAL_TOKEN_LIST_CAP + 1)'));
  assert.ok(src('firestore.indexes.json').includes('teacher_commands'));
});

await check('S8-8 merge queue serializes both directions', async () => {
  const order: string[] = [];
  const slow = runSyncMergeExclusive(async () => {
    await new Promise((r) => setTimeout(r, 20));
    order.push('first');
  });
  const fast = runSyncMergeExclusive(async () => { order.push('second'); });
  await Promise.all([slow, fast]);
  assert.deepEqual(order, ['first', 'second']);
  assert.ok(src('src/services/sync/syncOrchestrator.ts').includes('acquireSyncMergeLock'));
});

await check('S8-34 pairing stamps are not tombstone authority', () => {
  const delta = buildOutboundDelta('peer1', {}, { settings: [] } as any, { id: 'me', name: 'Me' }, {
    peerLastSynced: Date.now(), peerLastHeartbeat: Date.now()
  });
  assert.equal(delta.hasAuthoritativeTombstones, false);
  const delta2 = buildOutboundDelta('peer1', {}, { settings: [] } as any, { id: 'me', name: 'Me' }, {
    peerHasCompletedExchange: true
  });
  assert.equal(delta2.hasAuthoritativeTombstones, true);
  assert.ok(src('src/services/sync/syncClient.ts').includes('lastSyncedTimestamp: 0'));
});

await check('S8-35 HLC persists; settings merge carries winner stamp', () => {
  mem.delete(HLC_STORAGE_KEY);
  const clock = new HybridLogicalClock('dev1');
  const stamp = clock.now();
  clock.now();
  const saved = JSON.parse(mem.get(HLC_STORAGE_KEY)!);
  // Persisted seed is monotonic vs the first stamp. (c>=1 was a
  // ms-boundary flake: when pt advances, c legitimately resets to 0.)
  assert.ok(saved.pt > stamp.pt || (saved.pt === stamp.pt && saved.c >= stamp.c));
  const restored = new HybridLogicalClock('dev1');
  assert.ok(restored.getState().pt >= saved.pt);
  const local: any = { id: 'singleton_teacher_settings', profile: {}, updatedAt: 1000, hlc: { pt: 1000, c: 1, nodeId: 'a' }, version: 3 };
  const incoming: any = { id: 'singleton_teacher_settings', profile: {}, updatedAt: 2000, hlc: { pt: 2000, c: 5, nodeId: 'b' }, version: 7 };
  const merged: any = mergeTeacherSettings(local, incoming);
  assert.deepEqual(merged.hlc, incoming.hlc);
  assert.equal(merged.version, 7);
});

await check('S8-36 hybrid field merge is stamped for propagation', () => {
  const local: any = {
    id: 'l1', name: 'Local', note: 'keep-me', updatedAt: 1000, version: 2,
    _fieldUpdatedAt: { name: 1000, note: 900 }
  };
  const incoming: any = {
    id: 'l1', name: 'Remote', note: '', updatedAt: 2000, version: 3,
    _fieldUpdatedAt: { name: 2000, note: 100 }
  };
  const { merged, usedFieldMerge } = mergeConcurrentEntityFields(local, incoming, 'remote');
  assert.ok(usedFieldMerge);
  assert.equal((merged as any).note, 'keep-me');
  assert.ok(Number((merged as any).updatedAt) > 2000);
  assert.equal((merged as any).version, 4);
  assert.ok((merged as any).hlc);
});

await check('S8-37 force-full answered with full delta', async () => {
  const state: any = {
    localDeviceId: 'me', localDeviceName: 'Me', localRevisionCounter: 1,
    peerWatermarkTable: { peer1: { peer1: 99 } },
    pairedPeers: [{ deviceId: 'peer1', deviceName: 'P', lastKnownIp: '', port: 0, lastSyncedTimestamp: Date.now(), isOnline: true, hasCompletedExchange: true }]
  };
  const data: any = {
    students: [{ id: 's-old', name: 'Old', updatedAt: 1, originRevision: 1, originDeviceId: 'me' }],
    settings: []
  };
  const ds: any = {
    getLocalData: () => data,
    getSyncState: () => state,
    saveMergedData: async () => {},
    updateSyncState: async () => {}
  };
  const out = await handleInboundExchange({
    senderDeviceId: 'peer1', senderDeviceName: 'P', peerWatermarks: {},
    records: {}, requestFullSync: true
  } as any, ds, { authenticatedPeerDeviceId: 'peer1' });
  assert.equal((out.records as any).students?.length, 1, 'old record included in full response');
});

await check('S8-38 chunking caps within a type', () => {
  const items = Array.from({ length: 600 }, (_, i) => ({ id: `l${i}`, blob: 'x'.repeat(100) }));
  const chunks = splitDeltaByEntityType({
    senderDeviceId: 'me', senderDeviceName: 'Me', peerWatermarks: {},
    records: { lessons: items }, requestFullSync: true
  } as any);
  assert.ok(chunks.length >= 3);
  assert.ok(chunks.every((c) => ((c.records as any).lessons?.length || 0) <= 250));
  assert.equal(chunks[0].requestFullSync, true);
  assert.equal(chunks[1].requestFullSync, undefined);
});

await check('S8-39 full export completeness requires every section', () => {
  assert.equal(isBackupPayloadCompleteForCategories({ meetingLinks: {} }, ['meeting_links']), false);
  const center = src('src/components/SmartBackupCenter.tsx');
  assert.ok(center.includes('buildFullExportPayload'));
  assert.ok(center.includes('await buildFullExportPayload()'));
});

await check('S8-40 sanitize keeps sets/payments trash + tombstone types', () => {
  const res = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      students: [], groups: [], lessons: [], payments: [], notifications: [],
      recentlyDeleted: {
        students: [], groups: [], lessons: [],
        sets: [{ item: { id: 'set1', title: 'T' }, deletedAt: '2026-01-01T00:00:00Z' }],
        payments: [{ item: { id: 'pay1' }, deletedAt: '2026-01-01T00:00:00Z' }],
        purgedRecords: [
          { id: 'set2', type: 'lernstudioSet', purgedAt: '2026-01-01T00:00:00Z', updatedAt: 1, originRevision: 1 },
          { id: 'pay2', type: 'payment', purgedAt: '2026-01-01T00:00:00Z', updatedAt: 1, originRevision: 1 },
          { id: 'zz1', type: 'mystery', purgedAt: '2026-01-01T00:00:00Z', updatedAt: 1, originRevision: 1 }
        ]
      }
    }
  });
  const rd = (res.data as any).recentlyDeleted;
  assert.equal(rd.sets.length, 1);
  assert.equal(rd.payments.length, 1);
  const types = Object.fromEntries(rd.purgedRecords.map((p: any) => [p.id, p.type]));
  assert.equal(types.set2, 'lernstudioSet');
  assert.equal(types.pay2, 'payment');
  assert.equal(types.zz1, 'mystery');
});

await check('S8-113 presence identity guard + stale filter', () => {
  const room = src('src/services/sync/presenceRoom.ts');
  assert.ok(room.includes('holderConnections.get(connDeviceId) !== conn'));
  assert.ok(room.includes('ROOM_STALE_TIMEOUT_MS'));
});

await check('S8-114 oversized auto snapshot refused at creation', () => {
  const hook = src('src/hooks/useAutomatedDailyBackup.ts');
  assert.ok(hook.includes('AUTO_BACKUP_MAX_SNAPSHOT_BYTES'));
  assert.ok(hook.includes('snapshotBytes > AUTO_BACKUP_MAX_SNAPSHOT_BYTES'));
});

console.log(`\neighthW8: ${passed} checks passed`);
