/**
 * Finance snapshot publisher (MCP finance read, 2026-12-07).
 *
 * The app publishes a minimal per-account finance snapshot to Firestore
 * (`finance_snapshots/{ownerUid}`) whenever Finance data changes and once
 * on app start, so the MCP can answer Finance questions — including the
 * N15 check for suspected legacy doubled account balances — without
 * asking Abdo to check on-device.
 *
 * Snapshot shape (one doc per teacher, keyed by ownerUid):
 *   { ownerUid, accounts: [{ id, name, openingBalance, transactionSum,
 *     transactionCount, computedBalance, displayedBalance }], updatedAt }
 *
 * The two balances per account are the whole point of the snapshot:
 * - `computedBalance` = openingBalance + signed sum of the account's
 *   transactions, recomputed here with the SAME sign rules as
 *   computeAccountBalance in financeService.ts (the ledger is the single
 *   source of truth).
 * - `displayedBalance` = the value the app actually shows the teacher
 *   (account.currentBalance, maintained by recalculateAllAccountBalances
 *   on every finance mutation) — passed in through a getter, NEVER
 *   recomputed here. When the two disagree, the account's stored balance
 *   is suspect (e.g. a legacy account whose initialBalance was seeded
 *   from an already-summed currentBalance — the M24 doubling shape).
 *
 * Best-effort throughout: publish never throws to the caller and never
 * blocks the UI. Writes go through executeSafeFirestoreWrite, the same
 * quota-guarded helper the parent-portal publisher uses.
 */
import { doc, setDoc } from 'firebase/firestore';
import { db, executeSafeFirestoreWrite } from '../shared/firebaseCloudSync';
import type { FinanceAccount, FinanceTransaction } from '../types';
import {
  FINANCE_SNAPSHOTS_COLLECTION,
  type FinanceAccountSnapshot,
  type FinanceSnapshot
} from '../shared/financeSnapshotTypes';

export { FINANCE_SNAPSHOTS_COLLECTION };
export type { FinanceAccountSnapshot, FinanceSnapshot };

/** Debounce for change-triggered publishes (AppContext schedules on every finance change). */
export const FINANCE_SNAPSHOT_DEBOUNCE_MS = 2000;

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Baseline opening balance — same rule as computeAccountBalance. */
export function resolveSnapshotOpeningBalance(account: FinanceAccount): number {
  if (account.initialBalance !== undefined) return account.initialBalance;
  if (account.openingBalance !== undefined) return account.openingBalance;
  return 0;
}

/**
 * Signed effect of one transaction on one account — same sign rules as
 * computeAccountBalance in financeService.ts. 0 when the transaction
 * does not touch the account. Deleted transactions never count.
 */
function signedAmountForAccount(tx: FinanceTransaction, accountId: string): number {
  if (!tx || tx.deleted) return 0;
  const amount = tx.amount || 0;
  if (tx.type === 'income' || tx.type === 'investment_return') {
    return tx.accountId === accountId ? amount : 0;
  }
  if (tx.type === 'expense') {
    return tx.accountId === accountId ? -amount : 0;
  }
  if (tx.type === 'adjustment') {
    return tx.accountId === accountId ? amount : 0;
  }
  if (tx.type === 'transfer') {
    let effect = 0;
    if (tx.accountId === accountId) effect -= amount;
    if (tx.toAccountId === accountId) effect += amount;
    return effect;
  }
  return 0;
}

function touchesAccount(tx: FinanceTransaction, accountId: string): boolean {
  if (!tx || tx.deleted) return false;
  return tx.accountId === accountId || tx.toAccountId === accountId;
}

/**
 * Pure builder: one snapshot from the app's finance state.
 * `getDisplayedBalance` MUST return the value the app shows the teacher
 * for the account (account.currentBalance) — the snapshot never derives
 * the displayed value itself.
 *
 * Deleted accounts are excluded: Finance views only ever render live
 * accounts, and the snapshot mirrors what the teacher sees.
 */
export function buildFinanceSnapshot(
  ownerUid: string,
  accounts: FinanceAccount[],
  transactions: FinanceTransaction[],
  getDisplayedBalance: (account: FinanceAccount) => number
): FinanceSnapshot {
  const safeAccounts = Array.isArray(accounts) ? accounts : [];
  const safeTxs = Array.isArray(transactions) ? transactions : [];
  return {
    ownerUid,
    accounts: safeAccounts
      .filter((acc) => acc && !acc.deleted)
      .map((acc) => {
        const openingBalance = resolveSnapshotOpeningBalance(acc);
        let transactionSum = 0;
        let transactionCount = 0;
        for (const tx of safeTxs) {
          if (!touchesAccount(tx, acc.id)) continue;
          transactionCount += 1;
          transactionSum += signedAmountForAccount(tx, acc.id);
        }
        transactionSum = round2(transactionSum);
        const computedBalance = round2(openingBalance + transactionSum);
        const displayedRaw = getDisplayedBalance(acc);
        // Defensive only: in the app the getter always returns the
        // finite currentBalance. A non-finite value must never be written
        // to Firestore (the SDK rejects NaN/Infinity outright), so it
        // falls back to the computed balance instead of failing the doc.
        const displayedBalance = Number.isFinite(displayedRaw)
          ? round2(displayedRaw)
          : computedBalance;
        return {
          id: acc.id,
          name: acc.name || '',
          openingBalance,
          transactionSum,
          transactionCount,
          computedBalance,
          displayedBalance
        };
      }),
    updatedAt: new Date().toISOString()
  };
}

/** Default Firestore write: setDoc(finance_snapshots/{ownerUid}, snapshot). */
function defaultWriteSnapshot(snapshot: FinanceSnapshot): Promise<void> {
  return setDoc(doc(db, FINANCE_SNAPSHOTS_COLLECTION, snapshot.ownerUid), snapshot);
}

/**
 * Publish one snapshot. Best-effort: returns false (never throws) when
 * there is no ownerUid, the write quota is on cooldown, or the write
 * fails — the caller keeps no retry state and the next finance change /
 * app start republishes. `writeSnapshot` is injectable so tests can stub
 * the Firestore write (same pattern as
 * publishParentPortalSnapshotWithWrites).
 */
export async function publishFinanceSnapshot(
  snapshot: FinanceSnapshot,
  writeSnapshot: (snapshot: FinanceSnapshot) => Promise<void> = defaultWriteSnapshot
): Promise<boolean> {
  if (!snapshot?.ownerUid) return false;
  try {
    await executeSafeFirestoreWrite(() => writeSnapshot(snapshot));
    return true;
  } catch (err) {
    console.warn('Finance snapshot publish failed:', err);
    return false;
  }
}

/** Content key for the unchanged-snapshot dedupe (`updatedAt` excluded — it is stamped fresh on every build). */
function snapshotContentKey(snapshot: FinanceSnapshot): string {
  return JSON.stringify({ ...snapshot, updatedAt: undefined });
}

export interface FinanceSnapshotScheduler {
  /** Debounced publish: rapid successive calls collapse into one write of the latest snapshot. */
  schedule: (snapshot: FinanceSnapshot) => void;
  /** Drop any pending publish (e.g. on unmount). */
  cancel: () => void;
  /** Publish the latest pending snapshot immediately (no-op when nothing is pending). */
  flush: () => Promise<boolean>;
}

/**
 * Bounded retry delays after a failed publish (5s / 15s / 45s — total
 * wait ~65s, well under 2 min). The first attempt is NOT a retry, so
 * this list gives 1 initial attempt + 3 retries = 4 attempts max.
 * Exported so tests (and the AppContext trigger) can reason about the
 * schedule; pass a shorter list to the factory to speed tests up.
 */
export const FINANCE_SNAPSHOT_RETRY_DELAYS_MS: readonly number[] = [5000, 15000, 45000];

/**
 * Debounced scheduler for change-triggered publishes. A snapshot whose
 * content is identical to the last published one is never scheduled (the
 * AppContext effect re-runs on state identity changes that carry no real
 * finance change, e.g. a balance recalc that changed nothing). `publish`
 * defaults to publishFinanceSnapshot; tests pass a stub.
 *
 * Retry behaviour (the 2026-12-07 fix — a failed first attempt used to
 * be marked published and the content skipped forever):
 * - `lastPublishedKey` is set ONLY after `publish` returns true, so a
 *   failed publish (quota cooldown, network timeout, rules not yet
 *   propagated) never looks published.
 * - On failure the scheduler retries with bounded backoff
 *   (`retryDelaysMs`, default 5s / 15s / 45s, max 3 retries) and then
 *   stops silently until the next `schedule()` call — never an infinite
 *   loop.
 * - A newer snapshot supersedes a pending retry: scheduling cancels the
 *   pending retry and the debounced publish (or the retry itself, if it
 *   fires first) always publishes the latest snapshot, never stale
 *   content.
 * - Best-effort throughout: retries are fire-and-forget, never throw,
 *   never block the UI.
 */
export function createFinanceSnapshotScheduler(
  publish: (snapshot: FinanceSnapshot) => Promise<boolean> = publishFinanceSnapshot,
  delayMs: number = FINANCE_SNAPSHOT_DEBOUNCE_MS,
  retryDelaysMs: readonly number[] = FINANCE_SNAPSHOT_RETRY_DELAYS_MS
): FinanceSnapshotScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: FinanceSnapshot | null = null;
  let lastPublishedKey: string | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retrySnapshot: FinanceSnapshot | null = null;

  const clearRetry = (): void => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    retrySnapshot = null;
  };

  /**
   * One publish attempt. Marks the content published ONLY on success.
   * On failure schedules the next bounded retry (if any remain and no
   * newer snapshot is already pending — the pending debounced publish
   * supersedes the retry and starts its own chain if it fails).
   */
  const attemptPublish = async (snapshot: FinanceSnapshot, attempt: number): Promise<boolean> => {
    const key = snapshotContentKey(snapshot);
    if (key === lastPublishedKey) return true;
    let ok = false;
    try {
      ok = await publish(snapshot);
    } catch {
      ok = false;
    }
    if (ok) {
      lastPublishedKey = key;
      // A success makes any retry for older content moot.
      clearRetry();
      return true;
    }
    if (attempt < retryDelaysMs.length && latest === null) {
      retrySnapshot = snapshot;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        // Publish the newest content, not the stale snapshot that
        // failed: a newer schedule() supersedes the pending retry.
        const toPublish = latest ?? retrySnapshot;
        latest = null;
        retrySnapshot = null;
        if (toPublish) void attemptPublish(toPublish, attempt + 1);
      }, retryDelaysMs[attempt]);
    } else {
      retrySnapshot = null;
    }
    return false;
  };

  const publishNow = (snapshot: FinanceSnapshot): Promise<boolean> => attemptPublish(snapshot, 0);

  return {
    schedule(snapshot: FinanceSnapshot): void {
      if (!snapshot?.ownerUid) return;
      if (snapshotContentKey(snapshot) === lastPublishedKey) return;
      latest = snapshot;
      // A new schedule supersedes any pending retry of older content:
      // the debounced publish below carries the latest snapshot, and a
      // failure there starts a fresh retry chain.
      clearRetry();
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        const pending = latest;
        latest = null;
        if (pending) void publishNow(pending);
      }, delayMs);
    },
    cancel(): void {
      if (timer) clearTimeout(timer);
      timer = null;
      latest = null;
      clearRetry();
    },
    async flush(): Promise<boolean> {
      if (timer) clearTimeout(timer);
      timer = null;
      // A retry-pending snapshot is pending too: flush publishes it now.
      const pending = latest ?? retrySnapshot;
      latest = null;
      clearRetry();
      if (!pending) return false;
      return publishNow(pending);
    }
  };
}

/**
 * Module-level scheduler bound to the real publish — the single hook
 * point AppContext calls. One scheduler for the whole app: finance
 * changes anywhere collapse into one debounced write.
 */
export const scheduleFinanceSnapshotPublish: FinanceSnapshotScheduler['schedule'] =
  createFinanceSnapshotScheduler().schedule;
