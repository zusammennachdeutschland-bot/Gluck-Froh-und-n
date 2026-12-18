/**
 * Finance snapshot scheduler retry tests (2026-12-07 fix).
 *
 * Regression: publishNow used to mark a snapshot published BEFORE the
 * write finished (and ignored its result), so a failed first attempt —
 * e.g. the 45s quota cooldown from executeSafeFirestoreWrite, a network
 * timeout, or rules not yet propagated — was treated as published and
 * schedule() then skipped the identical content forever.
 *
 * Proves, with the real scheduler factory, a stub publish and short
 * injected retry delays (same real-timer + sleep pattern as
 * financeSnapshot.test.ts):
 * (a) a stub that fails once (throw, quota-cooldown style) then succeeds:
 *     the scheduler retries and the content ends up marked published;
 * (b) a permanently-failing stub: the write is attempted a bounded
 *     number of times (1 initial + 3 retries) and then stops;
 * (c) after a failed publish, scheduling the SAME content again attempts
 *     the write again (not skipped as "already published");
 * (d) a newer snapshot supersedes a pending retry: the retry publishes
 *     the latest content, not the stale snapshot that failed;
 * (e) flush() on a failed publish returns false and does NOT mark the
 *     content published.
 * (f) P15 (fifth-pass 2026-12-07): after the bounded retries exhaust,
 *     the terminal give-up is logged distinctly and a slow background
 *     re-attempt fires; cancel() clears the pending slow re-attempt.
 *
 * Run: ./node_modules/.bin/tsx src/tests/financeSnapshotRetry.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildFinanceSnapshot,
  createFinanceSnapshotScheduler,
  type FinanceSnapshot
} from '../services/financeSnapshotService';
import type { FinanceAccount } from '../types';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// R20-build14: poll until the condition holds (deadline) instead of a
// fixed sleep before asserting — fixed sleeps flaked on a loaded box
// where timers fire late. Negative assertions keep a bounded sleep.
async function waitFor(cond: () => boolean, label: string, deadlineMs = 5000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > deadlineMs) throw new Error(`waitFor timed out: ${label}`);
    await sleep(5);
  }
}

function snapWithAccount(accountId: string, balance: number): FinanceSnapshot {
  const acc = {
    id: accountId,
    name: accountId,
    type: 'cash',
    currency: 'EGP',
    initialBalance: balance,
    currentBalance: balance,
    createdAt: '2026-01-01T00:00:00.000Z'
  } as FinanceAccount;
  return buildFinanceSnapshot('owner_1', [acc], [], (a) => a.currentBalance);
}

async function main(): Promise<void> {
  const log: string[] = [];

  // --- (a) Fail once (throw), then succeed: retry lands, content marked published ---
  {
    let attempts = 0;
    const received: FinanceSnapshot[] = [];
    const scheduler = createFinanceSnapshotScheduler(
      async (s) => {
        attempts += 1;
        received.push(s);
        if (attempts === 1) throw new Error('quota cooldown: write rejected');
        return true;
      },
      10,
      [15, 15, 15]
    );
    const snap = snapWithAccount('acc_a', 100);
    scheduler.schedule(snap);
    await waitFor(() => attempts >= 2, '(a) retry landed');
    assert.equal(attempts, 2, '(a) exactly 2 attempts: initial failure + one retry');
    assert.equal(received[1], snap, '(a) the retry published the scheduled snapshot');
    // Marked published: scheduling the same content again must NOT write again.
    scheduler.schedule(snapWithAccount('acc_a', 100));
    await sleep(60);
    assert.equal(attempts, 2, '(a) same content after success is skipped (marked published)');
    scheduler.cancel();
    log.push('[PASS] (a) fail-once-then-succeed retries and marks content published');
  }

  // --- (b) Permanently failing stub: bounded attempts, then stops ---
  {
    let attempts = 0;
    const scheduler = createFinanceSnapshotScheduler(
      async () => {
        attempts += 1;
        return false;
      },
      10,
      [10, 15, 20]
    );
    scheduler.schedule(snapWithAccount('acc_b', 50));
    await waitFor(() => attempts >= 4, '(b) bounded attempts done');
    assert.equal(attempts, 4, '(b) 1 initial + 3 retries = 4 attempts, no more');
    await sleep(200);
    assert.equal(attempts, 4, '(b) attempts stop after the retries are exhausted (no infinite loop)');
    scheduler.cancel();
    log.push('[PASS] (b) permanent failure attempts exactly 4 times then stops');
  }

  // --- (c) Same content after a failure is attempted again, not skipped ---
  {
    let attempts = 0;
    const scheduler = createFinanceSnapshotScheduler(
      async () => {
        attempts += 1;
        return false;
      },
      10,
      [2000, 2000, 2000]
    );
    const snap = snapWithAccount('acc_c', 70);
    scheduler.schedule(snap);
    await waitFor(() => attempts >= 1, '(c) initial attempt');
    assert.equal(attempts, 1, '(c) one attempt so far, retry still pending');
    // Re-schedule the SAME content: must attempt again, not skip as published.
    scheduler.schedule(snapWithAccount('acc_c', 70));
    await waitFor(() => attempts >= 2, '(c) re-schedule attempt');
    assert.equal(attempts, 2, '(c) re-scheduling identical content after failure attempts the write again');
    scheduler.cancel();
    await sleep(150);
    assert.equal(attempts, 2, '(c) cancel() drops the pending retry');
    log.push('[PASS] (c) failed content re-scheduled is attempted again, never skipped as published');
  }

  // --- (d) Newer snapshot supersedes a pending retry (no stale publish) ---
  {
    const received: FinanceSnapshot[] = [];
    let attempts = 0;
    const scheduler = createFinanceSnapshotScheduler(
      async (s) => {
        attempts += 1;
        received.push(s);
        if (attempts === 1) throw new Error('network timeout');
        return true;
      },
      10,
      [2000, 2000, 2000]
    );
    scheduler.schedule(snapWithAccount('acc_old', 10));
    await waitFor(() => attempts >= 1, '(d) first attempt failed');
    assert.equal(attempts, 1, '(d) first attempt failed, retry pending');
    scheduler.schedule(snapWithAccount('acc_new', 20));
    await waitFor(() => attempts >= 2, '(d) newer snapshot published');
    assert.equal(attempts, 2, '(d) exactly one more attempt after the newer schedule');
    assert.equal(
      received[1].accounts[0]?.id,
      'acc_new',
      '(d) the publish after the failure carried the NEWER snapshot, not the stale one'
    );
    await sleep(80);
    assert.equal(attempts, 2, '(d) no retry of the stale snapshot fired afterwards');
    scheduler.cancel();
    log.push('[PASS] (d) newer snapshot supersedes a pending retry (latest content published)');
  }

  // --- (e) flush() on failure returns false and does not mark published ---
  {
    let attempts = 0;
    const scheduler = createFinanceSnapshotScheduler(
      async () => {
        attempts += 1;
        return false;
      },
      10,
      [200, 200, 200]
    );
    const snap = snapWithAccount('acc_e', 30);
    scheduler.schedule(snap);
    const flushed = await scheduler.flush();
    assert.equal(flushed, false, '(e) flush returns false when the publish fails');
    assert.equal(attempts, 1, '(e) flush attempted the write once');
    // Not marked published: scheduling the same content must attempt again.
    scheduler.schedule(snapWithAccount('acc_e', 30));
    await waitFor(() => attempts >= 2, '(e) re-attempt after failed flush');
    assert.ok(attempts >= 2, '(e) same content after a failed flush is attempted again');
    scheduler.cancel();
    log.push('[PASS] (e) flush() only marks published on success');
  }

  // --- (f) P15: after the bounded retries exhaust, a slow background
  //     re-attempt fires (and the terminal give-up is logged distinctly) ---
  {
    let attempts = 0;
    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (...args: any[]) => {
      warnings.push(args.map(String).join(' '));
    };
    try {
      const scheduler = createFinanceSnapshotScheduler(
        async () => {
          attempts += 1;
          return false;
        },
        10,
        [10, 15, 20],
        40 // slow re-attempt delay (production default is 1h)
      );
      scheduler.schedule(snapWithAccount('acc_f', 60));
      await waitFor(() => attempts >= 5, '(f) slow re-attempt fired');
      assert.ok(attempts >= 5, `(f) slow background re-attempt fired after exhaustion, got ${attempts} attempts`);
      assert.ok(
        warnings.some((w) => w.includes('[finance-snapshot]') && w.includes('giving up for now')),
        '(f) terminal give-up logged distinctly from a transient failure'
      );
      assert.ok(
        warnings.some((w) => w.includes('snapshotMissing')),
        '(f) terminal log says the MCP will keep answering snapshotMissing:true'
      );
      // cancel() clears the pending slow re-attempt: no more attempts.
      const frozen = attempts;
      scheduler.cancel();
      await sleep(200);
      assert.equal(attempts, frozen, '(f) cancel() drops the pending slow re-attempt');
      log.push('[PASS] (f) P15: terminal give-up logged distinctly + slow background re-attempt fires, cancel() clears it');
    } finally {
      console.warn = origWarn;
    }
  }

  log.forEach((line) => console.log(line));
  console.log('\nAll finance snapshot retry checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
