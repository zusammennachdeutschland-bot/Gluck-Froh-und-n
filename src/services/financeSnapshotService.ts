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
 * Debounced scheduler for change-triggered publishes. A snapshot whose
 * content is identical to the last published one is never scheduled (the
 * AppContext effect re-runs on state identity changes that carry no real
 * finance change, e.g. a balance recalc that changed nothing). `publish`
 * defaults to publishFinanceSnapshot; tests pass a stub.
 */
export function createFinanceSnapshotScheduler(
  publish: (snapshot: FinanceSnapshot) => Promise<boolean> = publishFinanceSnapshot,
  delayMs: number = FINANCE_SNAPSHOT_DEBOUNCE_MS
): FinanceSnapshotScheduler {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: FinanceSnapshot | null = null;
  let lastPublishedKey: string | null = null;

  const publishNow = async (snapshot: FinanceSnapshot): Promise<boolean> => {
    lastPublishedKey = snapshotContentKey(snapshot);
    return publish(snapshot);
  };

  return {
    schedule(snapshot: FinanceSnapshot): void {
      if (!snapshot?.ownerUid) return;
      if (snapshotContentKey(snapshot) === lastPublishedKey) return;
      latest = snapshot;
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
    },
    async flush(): Promise<boolean> {
      if (timer) clearTimeout(timer);
      timer = null;
      const pending = latest;
      latest = null;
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
