import assert from 'node:assert/strict';

/** Review23 round9 settings/backup/supervision+MCP/security.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round9SettingsBackupSupervision20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).window = globalThis;

let passed = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<void> | void) {
  try { await fn(); passed++; console.log(`ok - ${name}`); }
  catch (e: any) { failures.push(name); console.log(`FAIL - ${name}: ${e?.message || e}`); }
}

async function run() {
  const storageMod = await import('../services/storageService');
  storageMod.__setSimulatePrimaryDbForTests(true);
  const { storage } = storageMod;
  const mcp = await import('../api/mcpServer');
  const { mergeComplaintSources } = await import('../utils/complaintMerge');
  const { mergeHodVisitMigration } = await import('../utils/hodVisitMigration');
  const snaps = await import('../services/autoBackupSnapshots');
  const { restoreBackupLocalStateExact } = await import('../services/backupLocalState');
  const { pickNewerRestorePoint } = await import('../utils/restorePointUtils');
  const backup = await import('../utils/backupEngine');

  // 1) Named partial: MCP rate-limit self-eviction. At bucket-map cap,
  // the oldest-inserted (active, at-limit) IP evicted ITSELF and its
  // counter reset — limit bypass by map pressure.
  await check('MCP rate limit: at-cap map does not evict the caller bucket', async () => {
    const prev = process.env.MCP_TOKEN_MUSE;
    delete process.env.MCP_TOKEN_MUSE;
    const call = async (ip: string) => {
      let status = 0;
      const res: any = {
        headersSent: false,
        status(c: number) { status = c; return this; },
        json() { return this; }, send() { return this; },
        setHeader() {}, end() {},
      };
      await mcp.handleMcpRequest(
        { method: 'POST', url: '/api/mcp', ip, headers: {}, body: {} }, res);
      return status;
    };
    try {
      mcp.__setMcpRateLimitForTesting(2, 60000);
      mcp.__setMcpRateLimitBucketCapForTesting(2);
      assert.equal(await call('10.0.0.1'), 401);
      assert.equal(await call('10.0.0.1'), 401); // A at limit
      assert.equal(await call('10.0.0.2'), 401); // map now at cap {A,B}
      assert.equal(await call('10.0.0.1'), 429, 'A still limited, not self-evicted');
      assert.equal(mcp.__getMcpRateLimitBucketCountForTesting(), 2);
    } finally {
      mcp.__resetMcpRateLimitForTesting();
      if (prev === undefined) delete process.env.MCP_TOKEN_MUSE;
      else process.env.MCP_TOKEN_MUSE = prev;
    }
  });

  // 2) Named partial: complaint stored-wins freshness. Profile copy
  // with a NEWER updatedAt/HLC lost every field to the stale stored
  // copy (spread order), resurrecting old reason/status.
  await check('complaint merge: newer copy wins fields, sent/deleted monotonic', () => {
    const merged = mergeComplaintSources(
      [{ id: 'c1', reason: 'old', status: 'pending', updatedAt: 1000, weeklyReportSent: false }] as any,
      [{ id: 'c1', reason: 'new', status: 'resolved', updatedAt: 2000, weeklyReportSent: true, weeklyReportDate: '2026-12-20' }] as any,
    );
    assert.equal(merged.length, 1);
    assert.equal((merged[0] as any).reason, 'new');
    assert.equal((merged[0] as any).status, 'resolved');
    assert.equal(merged[0].weeklyReportSent, true);
    // Reverse: stored newer still wins; HLC orders over wall clock.
    const m2 = mergeComplaintSources(
      [{ id: 'c2', reason: 'stored-new', hlc: { pt: 3000, c: 1, nodeId: 'a' }, updatedAt: 1000 }] as any,
      [{ id: 'c2', reason: 'profile-old', hlc: { pt: 3000, c: 0, nodeId: 'a' }, updatedAt: 9999 }] as any,
    );
    assert.equal((m2[0] as any).reason, 'stored-new');
    // Unstamped legacy copies keep stored-wins.
    const m3 = mergeComplaintSources(
      [{ id: 'c3', reason: 'stored' }] as any,
      [{ id: 'c3', reason: 'profile' }] as any,
    );
    assert.equal((m3[0] as any).reason, 'stored');
  });

  // 3) Named partial: auto-backup older-than-retention prune success.
  // Saving a snapshot that pruning immediately drops (future-dated
  // entries + retention 1) reported success and deleted the payload —
  // the hook marked the day backed up with nothing retained.
  await check('auto-backup: pruned-on-save snapshot is a failure, prior state intact', async () => {
    const future = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
    const today = new Date().toISOString().slice(0, 10);
    await storage.setItem(snaps.AUTO_BACKUP_HISTORY_INDEX_KEY,
      JSON.stringify([{ date: future, timestamp: 't', byteSize: 20 }]));
    await storage.setItem(snaps.autoBackupSnapshotKey(future), '{"students":[]}');
    await storage.flushPendingWrites();
    await assert.rejects(
      () => snaps.saveAutoBackupSnapshot({
        date: today, timestamp: 't2', data: '{"groups":[]}', retentionCount: 1,
      }),
      /retention|prun/i);
    const metas = await snaps.readAutoBackupSnapshotIndex();
    assert.deepEqual(metas.map((m) => m.date), [future], 'index untouched');
    assert.equal(await snaps.readAutoBackupSnapshotData(future), '{"students":[]}');
  });

  // 4) MCP free-text redaction: PEM private-key blocks and URL
  // userinfo credentials in a note leaked whole.
  await check('MCP redaction: PEM block + URL userinfo + webhook URL', () => {
    const pem = '-----BEGIN PRIVATE KEY-----\nMIIBsecretbodyline\n-----END PRIVATE KEY-----';
    const out = mcp.__redactLiveLinksFromTextForTesting(
      `note ${pem} db postgres://user:s3cr3tpw@db.example.com:5432/app ` +
      'hook https://discord.com/api/webhooks/123456/abcdefSECRET end');
    assert.ok(!out.includes('MIIBsecretbodyline'), 'PEM body redacted');
    assert.ok(!out.includes('s3cr3tpw'), 'URL password redacted');
    assert.ok(!out.includes('abcdefSECRET'), 'webhook token redacted');
    const stripped: any = mcp.__stripCredentialKeysForTesting({
      webhookUrl: 'https://example.com/hook?x=1', keepMe: 'visible',
    });
    assert.equal(stripped.webhookUrl, undefined, 'webhookUrl key stripped');
    assert.equal(stripped.keepMe, 'visible');
  });

  // 5) Visit migration: a legacy tombstone for an existing live visit
  // was skipped by id — the deleted visit stayed live after migration.
  await check('visit migration: legacy tombstone deletes existing live visit', () => {
    const merged = mergeHodVisitMigration(
      [{ id: 'v1', teacherName: 'A' }, { id: 'v2', teacherName: 'B' }] as any,
      [{ id: 'v1', teacherName: 'A', deleted: true }] as any,
    );
    assert.equal((merged.find((v: any) => v.id === 'v1') as any).deleted, true);
    assert.equal((merged.find((v: any) => v.id === 'v2') as any).deleted, undefined);
  });

  // 6) Exact localState rollback: a removeItem that silently does
  // nothing (blocked store) was reported as a successful removal.
  await check('exact localState restore verifies removals', () => {
    const store = new Map<string, string>([['gluck_assistant_soul', 'restored']]);
    const fake: any = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: () => { /* silently blocked */ },
    };
    const failuresList = restoreBackupLocalStateExact(
      { gluck_assistant_soul: null }, fake);
    assert.deepEqual(failuresList, ['gluck_assistant_soul']);
  });

  // 7) Restore point: a far-future corrupt local timestamp won over
  // the real IndexedDB point forever; numeric epoch stamps ignored.
  await check('restore point: far-future timestamp does not win', () => {
    const idb: any = { timestamp: new Date().toISOString(), students: [{ id: 'real' }] };
    const local: any = { timestamp: '2999-01-01T00:00:00.000Z', students: [{ id: 'corrupt' }] };
    assert.equal(pickNewerRestorePoint(idb, local), idb);
    const numeric: any = { timestamp: Date.now() + 60_000, students: [] };
    assert.equal(pickNewerRestorePoint(idb, numeric), numeric, 'numeric epoch stamp honoured');
  });

  // 8) Backup stats/avatar cap: bogus category ids counted toward
  // Full/coverage; uppercase DATA: avatars escaped the size cap.
  await check('backup stats: unknown categories do not make a Full backup', () => {
    const all = backup.ALL_BACKUP_CATEGORIES.map((c) => c.id);
    const state: any = {
      students: [], groups: [], lessons: [], payments: [],
      notifications: [], profile: {},
    };
    const bogus = [...all.slice(1), 'bogus_category'] as any;
    const stats = backup.calculateBackupStats(bogus, state);
    assert.equal(stats.isFull, false);
    assert.ok(stats.coveragePercentage < 100, `coverage ${stats.coveragePercentage}`);
    assert.equal(backup.calculateBackupStats(all as any, state).isFull, true);
  });
  await check('avatar cap: uppercase DATA: counted', () => {
    const big = 'DATA:image/png;base64,' + 'A'.repeat(5000);
    const out = backup.capInlineAvatars(
      [{ id: 's1', avatarUrl: big }, { id: 's2', avatarUrl: 'https://x/y.png' }] as any, 1000);
    assert.equal((out[0] as any).avatarUrl, undefined);
    assert.equal((out[1] as any).avatarUrl, 'https://x/y.png');
  });

  // 9) School ICS export: Persian digits (۰-۹) in a period time were
  // not normalized (only Arabic-Indic ٠-٩), producing a midnight event.
  await check('ICS time: Persian digits normalized', async () => {
    const { icsTimeHhMmSs } = await import('../utils/schoolScheduleIcsUtils');
    assert.equal(icsTimeHhMmSs('۷:۳۰'), '073000');
    assert.equal(icsTimeHhMmSs('٧:٣٠'), '073000');
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

run().catch((e) => { console.error(e); process.exit(1); });
