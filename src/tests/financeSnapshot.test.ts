/**
 * Finance snapshot publisher tests (MCP finance read, 2026-12-07).
 *
 * - Builder: seeded fixture with one doubled-balance account
 *   (displayed != computed) and one clean account; transfer / adjustment
 *   signs, deleted transactions/accounts excluded, opening-balance
 *   fallback (initialBalance ?? openingBalance ?? 0).
 * - Publish: mocked Firestore write (injected, same pattern as
 *   publishParentPortalSnapshotWithWrites) — success returns true and
 *   writes the snapshot; a throwing write returns false and never throws;
 *   an empty ownerUid never writes.
 * - Debounce: rapid successive schedules collapse into one publish of
 *   the latest snapshot; an unchanged snapshot is never re-published.
 *
 * Run: tsx src/tests/financeSnapshot.test.ts
 */
import assert from 'node:assert/strict';
import {
  FINANCE_SNAPSHOTS_COLLECTION,
  buildFinanceSnapshot,
  createFinanceSnapshotScheduler,
  publishFinanceSnapshot,
  type FinanceAccountSnapshot,
  type FinanceSnapshot
} from '../services/financeSnapshotService';
import type { FinanceAccount, FinanceTransaction } from '../types';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function account(over: Partial<FinanceAccount> & { id: string }): FinanceAccount {
  return {
    name: 'Account',
    type: 'cash',
    currency: 'EGP',
    currentBalance: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over
  } as FinanceAccount;
}

function tx(over: Partial<FinanceTransaction> & { id: string }): FinanceTransaction {
  return {
    type: 'income',
    amount: 0,
    accountId: '',
    date: '2026-12-01',
    createdAt: '2026-12-01T00:00:00.000Z',
    ...over
  } as FinanceTransaction;
}

export function runFinanceSnapshotTests(): { passed: boolean; log: string[] } {
  const log: string[] = [];
  let passed = true;

  assert.equal(
    FINANCE_SNAPSHOTS_COLLECTION,
    'finance_snapshots',
    'snapshot collection name is finance_snapshots'
  );
  log.push('[PASS] collection name is finance_snapshots');

  // --- Fixture: one doubled account, one clean account -------------------
  // Doubled (N15 shape): opening 1000, one income +400, but the stored
  // displayed balance counts the transaction twice (1000 + 400 + 400).
  const doubled = account({
    id: 'acc_doubled',
    name: 'Main Cash',
    initialBalance: 1000,
    currentBalance: 1800
  });
  // Clean: opening 200, +100 income, -50 expense, -70 transfer-out,
  // +10 adjustment -> computed 190 == displayed 190.
  const clean = account({
    id: 'acc_clean',
    name: 'Bank',
    type: 'bank',
    openingBalance: 200,
    currentBalance: 190
  });
  // Deleted accounts never appear in the snapshot (Finance never renders them).
  const deleted = account({ id: 'acc_deleted', name: 'Old', deleted: true as never, currentBalance: 999 });
  // No initialBalance/openingBalance at all -> baseline 0.
  const noBaseline = account({ id: 'acc_nobase', name: 'Wallet', type: 'wallet', currentBalance: 70 });

  const transactions: FinanceTransaction[] = [
    tx({ id: 'tx1', type: 'income', amount: 400, accountId: 'acc_doubled' }),
    tx({ id: 'tx2', type: 'income', amount: 100, accountId: 'acc_clean' }),
    tx({ id: 'tx3', type: 'expense', amount: 50, accountId: 'acc_clean' }),
    // Transfer out of clean, into nobase: -70 / +70.
    tx({ id: 'tx4', type: 'transfer', amount: 70, accountId: 'acc_clean', toAccountId: 'acc_nobase' }),
    // Adjustment: +10 on clean.
    tx({ id: 'tx5', type: 'adjustment', amount: 10, accountId: 'acc_clean' }),
    // Deleted transaction: must not count anywhere.
    tx({ id: 'tx6', type: 'income', amount: 9999, accountId: 'acc_doubled', deleted: true as never }),
    // Transaction for the deleted account: must not count anywhere.
    tx({ id: 'tx7', type: 'income', amount: 111, accountId: 'acc_deleted' })
  ];

  const snapshot = buildFinanceSnapshot(
    'owner_1',
    [doubled, clean, deleted, noBaseline],
    transactions,
    (acc) => acc.currentBalance
  );

  assert.equal(snapshot.ownerUid, 'owner_1', 'snapshot carries the ownerUid');
  assert.equal(snapshot.accounts.length, 3, 'deleted account excluded, 3 live accounts kept');
  assert.ok(typeof snapshot.updatedAt === 'string' && snapshot.updatedAt.length > 0, 'updatedAt stamped');

  const byId = new Map<string, FinanceAccountSnapshot>(snapshot.accounts.map((a) => [a.id, a]));

  const d = byId.get('acc_doubled')!;
  assert.equal(d.openingBalance, 1000, 'doubled: openingBalance');
  assert.equal(d.transactionSum, 400, 'doubled: transactionSum counts the single live income only');
  assert.equal(d.transactionCount, 1, 'doubled: deleted tx excluded from count');
  assert.equal(d.computedBalance, 1400, 'doubled: computed = opening + txSum');
  assert.equal(d.displayedBalance, 1800, 'doubled: displayed is the app\'s stored currentBalance, NOT recomputed');
  assert.notEqual(d.displayedBalance, d.computedBalance, 'doubled: displayed != computed exposes the suspect balance');
  log.push('[PASS] builder: doubled account exposes displayed(1800) != computed(1400)');

  const c = byId.get('acc_clean')!;
  assert.equal(c.openingBalance, 200, 'clean: openingBalance falls back to openingBalance field');
  // +100 income -50 expense -70 transfer-out +10 adjustment = -10
  assert.equal(c.transactionSum, -10, 'clean: transfer-out and adjustment signed correctly');
  assert.equal(c.transactionCount, 4, 'clean: 4 live transactions touch the account');
  assert.equal(c.computedBalance, 190, 'clean: computed = 200 - 10');
  assert.equal(c.displayedBalance, 190, 'clean: displayed == computed for a healthy account');
  log.push('[PASS] builder: clean account signs (income/expense/transfer/adjustment) correct');

  const n = byId.get('acc_nobase')!;
  assert.equal(n.openingBalance, 0, 'no-baseline account starts from 0, never invents a balance');
  assert.equal(n.transactionSum, 70, 'transfer-in adds to the destination account');
  assert.equal(n.transactionCount, 1, 'transfer counts once for the destination');
  assert.equal(n.computedBalance, 70, 'no-baseline computed = 0 + 70');
  assert.equal(n.displayedBalance, 70, 'no-baseline displayed == computed for a healthy account');
  log.push('[PASS] builder: transfer-in, deleted-account exclusion, zero baseline');

  assert.equal(byId.has('acc_deleted'), false, 'deleted account absent from snapshot');
  log.push('[PASS] builder: deleted accounts excluded');

  return { passed, log };
}

async function runAsyncTests(log: string[]): Promise<void> {
  // --- Publish with a mocked Firestore write ------------------------------
  const written: FinanceSnapshot[] = [];
  const ok = await publishFinanceSnapshot(
    buildFinanceSnapshot('owner_1', [], [], () => 0),
    async (s) => {
      written.push(s);
    }
  );
  assert.equal(ok, true, 'publish returns true on a successful write');
  assert.equal(written.length, 1, 'publish wrote exactly one snapshot');
  assert.equal(written[0].ownerUid, 'owner_1', 'published snapshot carries the ownerUid');
  log.push('[PASS] publish: mocked write receives the snapshot, returns true');

  let writeCalls = 0;
  const failed = await publishFinanceSnapshot(
    buildFinanceSnapshot('owner_1', [], [], () => 0),
    async () => {
      writeCalls += 1;
      throw new Error('PERMISSION_DENIED');
    }
  );
  assert.equal(failed, false, 'publish returns false (never throws) when the write fails');
  assert.equal(writeCalls, 1, 'failing write was attempted once');
  log.push('[PASS] publish: failed write returns false, never throws');

  const emptyOwner = await publishFinanceSnapshot(
    buildFinanceSnapshot('', [], [], () => 0),
    async () => {
      throw new Error('must not be called');
    }
  );
  assert.equal(emptyOwner, false, 'publish with no ownerUid returns false without writing');
  log.push('[PASS] publish: empty ownerUid never writes');

  // --- Debounce ------------------------------------------------------------
  const published: FinanceSnapshot[] = [];
  const scheduler = createFinanceSnapshotScheduler(
    async (s) => {
      published.push(s);
      return true;
    },
    15
  );
  const snapA = buildFinanceSnapshot('owner_1', [], [], () => 0);
  const snapB = buildFinanceSnapshot('owner_1', [], [], () => 0);
  scheduler.schedule(snapA);
  scheduler.schedule(snapB);
  await sleep(60);
  assert.equal(published.length, 1, 'two rapid schedules collapse into one publish');
  assert.equal(published[0], snapB, 'the debounced publish carries the latest snapshot');
  log.push('[PASS] debounce: rapid schedules collapse to one publish of the latest snapshot');

  // Unchanged content is never re-published.
  scheduler.schedule(buildFinanceSnapshot('owner_1', [], [], () => 0));
  await sleep(60);
  assert.equal(published.length, 1, 'unchanged snapshot is not re-published');
  log.push('[PASS] debounce: unchanged snapshot skipped (content dedupe)');

  // flush() publishes a pending snapshot immediately.
  const snapC = buildFinanceSnapshot(
    'owner_1',
    [account({ id: 'acc_x', name: 'X', initialBalance: 5, currentBalance: 5 })],
    [],
    (acc) => acc.currentBalance
  );
  scheduler.schedule(snapC);
  const flushed = await scheduler.flush();
  assert.equal(flushed, true, 'flush publishes the pending snapshot');
  assert.equal(published.length, 2, 'flush added exactly one publish');
  assert.equal(published[1].accounts[0]?.id, 'acc_x', 'flush published the pending snapshot');
  const flushedAgain = await scheduler.flush();
  assert.equal(flushedAgain, false, 'flush with nothing pending is a no-op');
  log.push('[PASS] debounce: flush() publishes pending immediately, no-op when empty');

  // cancel() drops a pending publish.
  scheduler.schedule(buildFinanceSnapshot('owner_1', [], [], () => 0));
  scheduler.cancel();
  await sleep(60);
  assert.equal(published.length, 2, 'cancelled schedule never publishes');
  log.push('[PASS] debounce: cancel() drops the pending publish');
}

async function main(): Promise<void> {
  const { log } = runFinanceSnapshotTests();
  await runAsyncTests(log);
  log.forEach((line) => console.log(line));
  console.log('\nAll finance snapshot checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
