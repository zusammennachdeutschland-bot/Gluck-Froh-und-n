import assert from 'node:assert/strict';

/**
 * Review23 ROUND17 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-16 deduped): financeSnapshotService builder/
 * scheduler (never in a round23 test), homeworkCheckpointSync
 * numeric/status/gamification junk (round12 teaching touched only
 * the keepalive serializer), mirrorUploadRequests pending-shape /
 * never-throws loader, downloadedFilesService filename aspects
 * beyond round11's dot/ext/junk-taken rows.
 * Unwired on purpose: run directly with
 * `TZ=Africa/Cairo tsx src/tests/review23Round17GrainSync20261221.test.ts`.
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
(globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    passed += 1;
    console.log(`ok ${passed} - ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`);
  }
};

const acc = (over: any = {}) => ({
  id: 'a1', name: 'Cash', type: 'cash', currency: 'EGP',
  currentBalance: 0, initialBalance: 100, createdAt: '2026-01-01T00:00:00.000Z', ...over,
});
const tx = (over: any = {}) => ({
  id: 't1', type: 'income', amount: 50, accountId: 'a1',
  date: '2026-12-01', createdAt: '2026-12-01T00:00:00.000Z', ...over,
});

async function main(): Promise<void> {
  await check('finance snapshot builder: duplicate tx/account rows count once, junk fields stay Firestore-safe', async () => {
    const f = await import('../services/financeSnapshotService');
    // Same tx row echoed by sync: computeAccountBalance dedupes by id
    // (round6) but the snapshot summed both, so MCP saw a computed
    // balance 50 higher than the ledger/displayed one.
    const snap = f.buildFinanceSnapshot('owner', [acc(), acc()], [tx(), tx()], () => 150);
    assert.equal(snap.accounts.length, 1, 'duplicate account row listed once');
    assert.equal(snap.accounts[0].transactionCount, 1);
    assert.equal(snap.accounts[0].transactionSum, 50);
    assert.equal(snap.accounts[0].computedBalance, 150);
    // Infinity baseline / object name-type-currency reached Firestore
    // (SDK rejects Infinity; object fields corrupt the MCP read).
    const junk = f.buildFinanceSnapshot('owner', [
      acc({ id: 'a2', initialBalance: Number.POSITIVE_INFINITY, name: { x: 1 }, type: 42, currency: null }),
      acc({ id: '', name: 'No id' }),
      acc({ id: 7, name: 'Numeric id' }),
    ], [], () => Number.NaN);
    assert.equal(junk.accounts.length, 1, 'accounts without a string id are not publishable');
    assert.equal(junk.accounts[0].initialBalance, 0);
    assert.equal(junk.accounts[0].computedBalance, 0);
    assert.equal(junk.accounts[0].displayedBalance, 0);
    assert.equal(typeof junk.accounts[0].name, 'string');
    assert.equal(junk.accounts[0].type, 'bank');
    assert.equal(junk.accounts[0].currency, 'EGP');
    assert.equal(f.resolveSnapshotOpeningBalance(acc({ initialBalance: 'Infinity' }) as any), 0);
    assert.equal(f.resolveSnapshotOpeningBalance(acc({ initialBalance: true }) as any), 0,
      'a boolean baseline is junk, not 1 EGP');
  });

  await check('finance scheduler: reverting to the published snapshot cancels the pending stale one', async () => {
    const f = await import('../services/financeSnapshotService');
    const published: number[] = [];
    const sched = f.createFinanceSnapshotScheduler(async (s: any) => {
      published.push(s.accounts[0]?.computedBalance ?? -1);
      return true;
    }, 5, [5], 50);
    const snapA = f.buildFinanceSnapshot('o', [acc({ initialBalance: 100 })], [], () => 100);
    const snapB = f.buildFinanceSnapshot('o', [acc({ initialBalance: 200 })], [], () => 200);
    sched.schedule(snapA);
    await sleep(30);
    assert.deepEqual(published, [100]);
    // Finance changes to B, then reverts to A before the debounce
    // fires. The revert used to early-return as "already published"
    // and leave B pending — the stale B then overwrote A in Firestore.
    sched.schedule(snapB);
    sched.schedule(f.buildFinanceSnapshot('o', [acc({ initialBalance: 100 })], [], () => 100));
    await sleep(40);
    assert.deepEqual(published, [100], 'stale pending snapshot must not publish after a revert');
  });

  await check('finance scheduler: cancel during an in-flight failure does not re-arm retries', async () => {
    const f = await import('../services/financeSnapshotService');
    let attempts = 0;
    let release: (() => void) | null = null;
    const sched = f.createFinanceSnapshotScheduler(async () => {
      attempts += 1;
      await new Promise<void>((r) => { release = r; });
      return false;
    }, 1, [5, 5], 10);
    sched.schedule(f.buildFinanceSnapshot('o', [acc()], [], () => 100));
    await sleep(20);
    assert.equal(attempts, 1, 'first attempt in flight');
    sched.cancel();
    release!();
    await sleep(60);
    assert.equal(attempts, 1, 'a cancelled scheduler must not retry/slow-retry behind the caller');
  });

  await check('homework checkpoint numbers: Infinity interval/total and fractions cannot wedge sync', async () => {
    const h = await import('../shared/homeworkCheckpointSync');
    assert.equal(h.shouldSendProgressCheckpoint({
      answeredCount: 20, totalQuestions: 40, lastSyncedAnsweredCount: 0,
      interval: Number.POSITIVE_INFINITY,
    }), true, 'an Infinity interval silently disabled every progress checkpoint');
    assert.equal(h.shouldSendProgressCheckpoint({
      answeredCount: 10.9, totalQuestions: 40, lastSyncedAnsweredCount: 0.5, interval: 10,
    }), true, 'counts are whole questions');
    assert.equal(h.shouldSendProgressCheckpoint({
      answeredCount: 9, totalQuestions: 40, lastSyncedAnsweredCount: 0, interval: 10,
    }), false);
    const built = h.buildInProgressCheckpointSubmission({
      id: 's1', assignmentId: 'a1', status: 'in_progress',
      totalQuestions: Number.POSITIVE_INFINITY,
      responses: [{ questionId: 'q1', isCorrect: true }, { questionId: 'q2', isCorrect: false }],
    } as any);
    assert.equal(built.totalQuestions, 2, 'Infinity total serialized as null with 0% score');
    assert.equal(built.scorePercentage, 50);
  });

  await check('homework exit checkpoint: completed-status variants and junk gamification', async () => {
    const h = await import('../shared/homeworkCheckpointSync');
    h.resetExitCheckpointDedupeForTesting();
    let fetches = 0;
    (globalThis as any).fetch = async () => { fetches += 1; return { ok: true, status: 200 }; };
    const base = {
      id: 'sub1', assignmentId: 'a1', totalQuestions: 10,
      responses: [{ questionId: 'q1', studentAnswer: 'der', isCorrect: true }],
    };
    // A completed submission (legacy casing/whitespace) must never be
    // downgraded to in_progress by an exit checkpoint.
    for (const status of ['Completed', ' completed ', 'COMPLETED']) {
      assert.equal(await h.sendExitProgressCheckpointKeepalive({ ...base, status } as any), false, status);
    }
    assert.equal(fetches, 0);
    // gamification.appliedBonusRoundIds as a bare string crashed the
    // signature (.join on a string) and lost the exit checkpoint.
    const sent = await h.sendExitProgressCheckpointKeepalive({
      ...base, id: 'sub2', status: 'in_progress',
      gamification: { points: 5, appliedBonusRoundIds: 'bonus1' },
    } as any);
    assert.equal(sent, true);
    assert.equal(fetches, 1);
  });

  await check('mirror upload queue: pending shape variants and never-throws loader junk', async () => {
    const m = await import('../shared/mirrorUploadRequests');
    assert.equal(m.isPendingYoutubeUploadRequest({ provider: 'youtube', status: 'pending' }), true);
    assert.equal(m.isPendingYoutubeUploadRequest({ provider: 'YouTube', status: ' Pending ' }), true,
      'a hand-edited/legacy queue doc still reads as pending, not as "no request" (double queue)');
    assert.equal(m.isPendingYoutubeUploadRequest({ provider: 'youtube', status: 'done' }), false);
    assert.equal(m.isPendingYoutubeUploadRequest({ provider: 'dailymotion', status: 'pending' }), false);
    assert.equal(m.isPendingYoutubeUploadRequest('pending'), false);
    // Documented never-throws: a bare string id list crashed on .map.
    assert.deepEqual(
      [...await m.loadPendingYoutubeUploadRequestIds('abc123' as any, { readDoc: async () => null })],
      [],
    );
    assert.deepEqual(
      [...await m.loadPendingYoutubeUploadRequestIds(null as any, { readDoc: async () => null })],
      [],
    );
    const pending = await m.loadPendingYoutubeUploadRequestIds(['abc123', 42, 'abc123'] as any, {
      readDoc: async () => ({ provider: 'YouTube', status: 'pending' }),
    });
    assert.deepEqual([...pending], ['abc123']);
  });

  await check('downloaded filenames: reserved/trailing/long names stay writable and unique', async () => {
    const d = await import('../services/downloadedFilesService');
    assert.equal(d.sanitizeStorageFileName('Report. ', 'pdf'), 'Report.pdf',
      'trailing dot/space is stripped by Windows/Android filesystems');
    assert.equal(d.sanitizeStorageFileName('CON', 'pdf').toLowerCase().startsWith('con.'), false,
      'CON is a reserved device name on Windows');
    assert.equal(d.sanitizeStorageFileName('aux'), 'aux_');
    const longArabic = d.sanitizeStorageFileName('شهادة'.repeat(80), 'pdf');
    assert.ok(new TextEncoder().encode(longArabic).length <= 255,
      `filename component must fit 255 bytes, got ${new TextEncoder().encode(longArabic).length}`);
    assert.ok(longArabic.endsWith('.pdf'));
    // Taken-name comparison must ignore the trailing dot/space the
    // filesystem strips, or the "unique" name overwrites the old file.
    assert.equal(d.uniqueStorageFileName('Report.pdf', ['Report.pdf ']), 'Report (2).pdf');
    assert.equal(d.uniqueStorageFileName('Report.pdf', 'Report.pdf' as any), 'Report.pdf',
      'a bare string is not a taken-name list (char iteration)');
    assert.equal(d.uniqueStorageFileName(null as any, []), 'File');
  });

  console.log(`\n${passed} checks passed`);
  if (failures.length > 0) throw new Error(`failing checks: ${failures.join('; ')}`);
}

main().then(
  () => process.exit(0),
  (err) => { console.error(err); process.exit(1); },
);
