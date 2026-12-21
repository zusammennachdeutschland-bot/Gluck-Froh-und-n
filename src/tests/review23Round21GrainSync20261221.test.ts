import assert from 'node:assert/strict';

/**
 * Review23 ROUND21 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-20 deduped via grep): expressApp early-gate
 * path normalization (case/trailing-slash variants bypassed the
 * pre-parse rate limits + large-body Bearer pre-gate while Express
 * still routed them), future manualReopenedAt clock poison,
 * isActive string variants, bulkPublish null options/items,
 * parent-portal local token map junk overwrite + null report text.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round21GrainSync20261221.test.ts
 */
let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};

async function main(): Promise<void> {
  // --- 1. expressApp gates see the same path Express routes ---
  const mod = await import('../api/expressApp.js');
  const app = (mod as any).default;
  (mod as any).__setHomeworkRateLimitForTesting(2);
  const srv = app.listen(0, '127.0.0.1');
  await new Promise<void>((r) => srv.on('listening', r));
  const port = (srv.address() as any).port;
  const post = async (p: string, headers: Record<string, string> = {}) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, {
      method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{}'
    });
    await r.text();
    return r.status;
  };
  try {
    await check('express: uppercase homework path hits the same rate limit', async () => {
      assert.equal(await post('/api/homework/info'), 404);
      assert.equal(await post('/api/homework/info'), 404);
      assert.equal(await post('/api/homework/info'), 429, 'lowercase exhausted');
      assert.equal(await post('/API/HOMEWORK/INFO'), 429,
        'Express routes case-insensitively, so the limiter must too');
      assert.equal(await post('/Api/Homework/Info/'), 429, 'mixed case + trailing slash');
    });
    await check('express: uppercase large-body path hits Bearer pre-gate + limiter', async () => {
      // Homework bucket already exhausted above: a gated path 429s
      // before parsing; the pre-fix uppercase variant reached the
      // handler (401 with a different message / parsed body first).
      assert.equal(await post('/API/HOMEWORK/SETS'), 429);
    });
    await check('express: trailing-slash tts/boody variants hit early limit + null-origin rule', async () => {
      (mod as any).__setEarlyIpRateLimitForTesting(1);
      const get = async (p: string) => {
        const r = await fetch(`http://127.0.0.1:${port}${p}`);
        await r.text();
        return r.status;
      };
      assert.notEqual(await get('/api/tts'), 429, 'first tts allowed');
      assert.equal(await get('/api/tts/'), 429, 'trailing slash is the same route');
      assert.equal(await get('/API/TTS'), 429, 'uppercase is the same route');
      const boody = await post('/API/BOODY/GROQ/', { origin: 'null' });
      assert.notEqual(boody, 403, 'Electron null-origin allowance applies to the routed variant');
      (mod as any).__setEarlyIpRateLimitForTesting(null);
    });
  } finally {
    srv.close();
  }

  // --- 2. future manualReopenedAt must not hold homework open ---
  const dl = await import('../shared/homeworkDeadline');
  const now = Date.parse('2026-12-21T12:00:00Z');
  await check('deadline: far-future manualReopenedAt is clock poison, not a reopen', () => {
    assert.equal(dl.isHomeworkClosedByDate(
      { deadline: '2020-01-01', manualReopenedAt: now + 10 * 365 * 24 * 3600 * 1000 }, now), true);
    assert.equal(dl.isHomeworkClosedByDate(
      { deadline: '2020-01-01', manualReopenedAt: now - 1000 }, now), false, 'real past reopen still opens');
    assert.equal(dl.isHomeworkClosedByDate(
      { deadline: '2020-01-01', manualReopenedAt: now + 60 * 1000 }, now), true,
      'a reopen stamped in the future has not happened yet');
  });
  const hwSync = await import('../shared/homeworkStorageSync');
  await check('normalize: future manualReopenedAt does not block auto-close', () => {
    const out = hwSync.normalizeHomeworkAssignment({
      id: 'hw1', audienceMode: 'open', deadline: '2020-01-01',
      manualReopenedAt: Date.now() + 10 * 365 * 24 * 3600 * 1000,
      status: 'active', isActive: true
    } as any);
    assert.equal(out.status, 'closed');
    assert.equal(out.isActive, false);
  });
  await check('open-check: isActive string variants close the assignment', () => {
    for (const v of [' False ', 'FALSE', 'false']) {
      assert.equal(hwSync.isHomeworkAssignmentOpenForStudents({ id: 'a', isActive: v } as any, now),
        false, `isActive=${JSON.stringify(v)}`);
    }
    assert.equal(hwSync.isHomeworkAssignmentOpenForStudents({ id: 'a', isActive: 'true' } as any, now), true);
  });

  // --- 3. bulkPublish null/junk containers ---
  const bulk = await import('../shared/bulkPublish');
  await check('bulkPublish: null items/options never crash the publish loop', async () => {
    assert.deepEqual(await bulk.runBulkPublish(null as any, async () => true),
      { done: 0, failed: 0, stoppedEarly: false, firstError: null });
    const r = await bulk.runBulkPublish([1, 2], async () => true, null as any);
    assert.equal(r.done, 2);
    const r2 = await bulk.runBulkPublish([1], async (_i, onError) => {
      onError({ toString() { throw new Error('boom'); } });
      return false;
    }, { pauseMs: 0 });
    assert.equal(r2.failed, 1, 'throwing error object still counts as one failure');
  });

  // --- 4. parent portal local token map + report text ---
  const store = new Map<string, string>();
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); }
  };
  const portal = await import('../shared/parentPortalService');
  await check('portal: junk token never overwrites a stored valid token', () => {
    portal.setLocalParentPortalToken('s1', 'AbC234xYz789');
    assert.equal(portal.getLocalParentPortalToken('s1'), 'AbC234xYz789');
    portal.setLocalParentPortalToken('s1', 'junk');
    assert.equal(portal.getLocalParentPortalToken('s1'), 'AbC234xYz789',
      'invalid write must not destroy the live link');
    portal.setLocalParentPortalToken('s2', '  AbC234xYz79A  ' as any);
    assert.equal(portal.getLocalParentPortalToken('s2'), null, 'untrimmed junk not stored');
  });
  await check('portal: null/undefined report text never crashes link insertion', () => {
    const appended = portal.appendParentPortalLinkLine(null as any, 's1');
    assert.ok(typeof appended === 'string' && appended.includes('/parent/'), appended);
    const inserted = portal.insertParentPortalLinkLineAtStudentData(undefined as any, 's1');
    assert.ok(typeof inserted === 'string' && inserted.includes('/parent/'), inserted);
    assert.equal(portal.appendParentPortalLinkLine(null as any, null), null as any,
      'no student = text unchanged');
  });
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

void main();
