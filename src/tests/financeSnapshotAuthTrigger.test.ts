/**
 * Finance snapshot auth-trigger tests (N15 fix, 2026-12-07).
 *
 * The bug: the AppContext snapshot effect read the owner uid once with
 * getCurrentHomeworkOwnerUid() and its deps never included auth state,
 * so when Firebase Auth restored the session after boot settled the
 * effect never re-ran and no snapshot was ever published.
 *
 * The fix under test: the uid is kept in state, fed by the real
 * subscribeTeacherAuth subscription, and the snapshot effect depends on
 * that state. AppContext itself is too big to mount here, so the test
 * drives the EXACT pieces the effect is built from, through the real
 * mechanism — no invented shapes:
 *
 * - the real subscribeTeacherAuth + __setHomeworkAuthUserForTests
 *   (from homeworkStorageSync, as the existing homework tests do);
 * - maybeScheduleFinanceSnapshot, the pure decision function the
 *   AppContext effect calls (same function, same arguments);
 * - a harness that faithfully mimics React for the trigger: a uid
 *   state setter that only re-runs the effect body when the uid
 *   actually changes (React bails out on identical state), and an
 *   effect body that runs the decision function with bootSettled=true.
 *
 * Proves: nothing is scheduled while the uid is null; exactly one
 * publish is scheduled with the uid once auth becomes available after
 * an initially-null state; sign-out schedules nothing; a later
 * sign-in schedules exactly once more with the new uid; unsubscribing
 * stops all further scheduling. The only part NOT covered here is the
 * effect's deps array in AppContext listing homeworkOwnerUid — that is
 * verified by code inspection (see the helper module header).
 *
 * Run: tsx src/tests/financeSnapshotAuthTrigger.test.ts
 */
import assert from 'node:assert/strict';
import {
  subscribeTeacherAuth,
  __setHomeworkAuthUserForTests
} from '../shared/homeworkStorageSync';
import { maybeScheduleFinanceSnapshot } from '../services/financeSnapshotAuthTrigger';
import type { FinanceSnapshot } from '../services/financeSnapshotService';
import type { FinanceAccount, FinanceTransaction } from '../types';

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

const UID_A = 'owner_trigger_A';
const UID_B = 'owner_trigger_B';

async function main(): Promise<void> {
  const log: string[] = [];
  const accounts: FinanceAccount[] = [
    account({ id: 'acc_main', name: 'Main Cash', initialBalance: 1000, currentBalance: 1400 })
  ];
  const transactions: FinanceTransaction[] = [
    {
      id: 'tx1',
      type: 'income',
      amount: 400,
      accountId: 'acc_main',
      date: '2026-12-01',
      createdAt: '2026-12-01T00:00:00.000Z'
    } as FinanceTransaction
  ];

  // --- Decision function, direct unit checks ------------------------------
  const directScheduled: FinanceSnapshot[] = [];
  assert.equal(
    maybeScheduleFinanceSnapshot(false, UID_A, accounts, transactions, (s) => {
      directScheduled.push(s);
    }),
    false,
    'boot not settled: no schedule even with a uid'
  );
  assert.equal(directScheduled.length, 0, 'boot not settled: nothing scheduled');
  assert.equal(
    maybeScheduleFinanceSnapshot(true, null, accounts, transactions, (s) => {
      directScheduled.push(s);
    }),
    false,
    'boot settled but uid null: no schedule'
  );
  assert.equal(directScheduled.length, 0, 'uid null: nothing scheduled');
  assert.equal(
    maybeScheduleFinanceSnapshot(true, UID_A, accounts, transactions, (s) => {
      directScheduled.push(s);
    }),
    true,
    'boot settled + uid: schedules'
  );
  assert.equal(directScheduled.length, 1, 'boot settled + uid: exactly one schedule');
  assert.equal(directScheduled[0].ownerUid, UID_A, 'scheduled snapshot carries the uid');
  assert.equal(
    directScheduled[0].accounts[0]?.computedBalance,
    1400,
    'scheduled snapshot carries the built finance data'
  );
  log.push('[PASS] decision: skips when boot unsettled or uid null, schedules once with the uid');

  // --- Trigger through the real auth subscription -------------------------
  // Start with the test auth user null — the app-start shape where
  // Firebase Auth has not restored the session yet.
  __setHomeworkAuthUserForTests(null);

  const scheduled: FinanceSnapshot[] = [];
  // Harness mimicking the AppContext effect: uid state + effect body
  // that re-runs only when the uid state actually changes.
  let currentUid: string | null = null;
  const runEffect = (): void => {
    maybeScheduleFinanceSnapshot(true, currentUid, accounts, transactions, (s) => {
      scheduled.push(s);
    });
  };
  const setUid = (next: string | null): void => {
    if (next === currentUid) return; // React bails out on identical state
    currentUid = next;
    runEffect();
  };

  // Same subscription the AppContext effect relies on (the existing
  // subscribeTeacherAuth subscription): callback maps user -> uid.
  const unsubscribe = subscribeTeacherAuth((u) => {
    setUid(u?.uid ?? null);
  });
  // subscribeTeacherAuth fires immediately with the current (null) user.
  assert.equal(currentUid, null, 'initial auth state is null');
  assert.equal(scheduled.length, 0, 'nothing scheduled while the uid is null');
  log.push('[PASS] trigger: nothing scheduled while auth is null (initial state)');

  // Auth restores after boot: null -> uid. This is the transition the
  // old effect missed entirely.
  __setHomeworkAuthUserForTests({ uid: UID_A, email: 'teacher@test.de' });
  assert.equal(currentUid, UID_A, 'subscription delivered the restored uid');
  assert.equal(scheduled.length, 1, 'exactly one publish scheduled once the uid arrives');
  assert.equal(scheduled[0].ownerUid, UID_A, 'scheduled snapshot carries the restored uid');
  assert.equal(
    scheduled[0].accounts[0]?.computedBalance,
    1400,
    'scheduled snapshot carries the finance data'
  );
  log.push('[PASS] trigger: publish scheduled exactly once when auth becomes available (null -> uid)');

  // Sign-out: uid -> null must schedule nothing.
  __setHomeworkAuthUserForTests(null);
  assert.equal(currentUid, null, 'subscription delivered the sign-out (null)');
  assert.equal(scheduled.length, 1, 'sign-out schedules nothing');
  log.push('[PASS] trigger: sign-out (uid -> null) schedules nothing');

  // Sign back in as a different teacher: schedules exactly once more,
  // with the new uid (no stale-uid publish).
  __setHomeworkAuthUserForTests({ uid: UID_B, email: 'teacher2@test.de' });
  assert.equal(currentUid, UID_B, 'subscription delivered the new uid');
  assert.equal(scheduled.length, 2, 're-auth schedules exactly one more publish');
  assert.equal(scheduled[1].ownerUid, UID_B, 'second publish carries the new uid');
  log.push('[PASS] trigger: re-auth schedules exactly once with the new uid');

  // Unsubscribe (unmount cleanup): further auth changes schedule nothing.
  unsubscribe();
  __setHomeworkAuthUserForTests({ uid: UID_A, email: 'teacher@test.de' });
  assert.equal(currentUid, UID_B, 'unsubscribed callback no longer receives auth changes');
  assert.equal(scheduled.length, 2, 'no publish scheduled after unsubscribe');
  log.push('[PASS] trigger: unsubscribe stops all further scheduling');

  // Restore real auth for any test sharing this process.
  __setHomeworkAuthUserForTests(undefined);

  log.forEach((line) => console.log(line));
  console.log('\nAll finance snapshot auth-trigger checks passed.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
