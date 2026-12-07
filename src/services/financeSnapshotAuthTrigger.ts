/**
 * Finance snapshot auth trigger (N15 fix, 2026-12-07).
 *
 * The bug: the AppContext snapshot effect read the owner uid with
 * getCurrentHomeworkOwnerUid() — i.e. auth.currentUser?.uid — and its
 * deps were [financeAccounts, financeTransactions, bootSettled]. Firebase
 * Auth restores the session AFTER boot settles, so when bootSettled
 * flipped the effect saw a null uid, returned, and NEVER re-ran:
 * nothing in its deps depends on auth state, so the snapshot was never
 * published and finance_snapshots/{ownerUid} never appeared.
 *
 * The fix: AppContext keeps the uid in state, updated by the existing
 * subscribeTeacherAuth subscription, and the snapshot effect depends on
 * that state — so it re-runs on the null -> uid transition and schedules
 * the publish once the session restores. On sign-out (uid -> null) the
 * publish is skipped.
 *
 * The publish decision itself lives here as a pure function so tests can
 * drive the exact decision the effect makes — through the real
 * subscribeTeacherAuth + __setHomeworkAuthUserForTests mechanism —
 * without mounting the giant AppContext. The only part verified by code
 * inspection (not by test) is the effect's deps array listing the uid
 * state; everything else — subscription notification, null-skip,
 * schedule-on-uid, unsubscribe — is covered by
 * src/tests/financeSnapshotAuthTrigger.test.ts.
 */
import { buildFinanceSnapshot, type FinanceSnapshot } from './financeSnapshotService';
import type { FinanceAccount, FinanceTransaction } from '../types';

/**
 * The publish decision the AppContext snapshot effect makes. Returns
 * true when a publish was scheduled, false when it was skipped (boot
 * not settled yet, or no signed-in owner — including the sign-out
 * transition, uid -> null). Still only schedules (debounced,
 * best-effort, inside the scheduler) — never blocks the UI.
 */
export function maybeScheduleFinanceSnapshot(
  bootSettled: boolean,
  ownerUid: string | null,
  accounts: FinanceAccount[],
  transactions: FinanceTransaction[],
  schedule: (snapshot: FinanceSnapshot) => void
): boolean {
  if (!bootSettled || !ownerUid) return false;
  schedule(
    buildFinanceSnapshot(ownerUid, accounts, transactions, (acc) => acc.currentBalance)
  );
  return true;
}
