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
 *   { ownerUid, accounts: [{ id, name, initialBalance, openingBalance,
 *     transactionSum, transactionCount, computedBalance, displayedBalance,
 *     balanceCheck }], updatedAt }
 *
 * The balances per account:
 * - `computedBalance` = initialBalance + signed sum of the account's
 *   transactions, recomputed here with the SAME sign rules as
 *   computeAccountBalance in financeService.ts (the ledger is the single
 *   source of truth).
 * - `displayedBalance` = the value the app actually shows the teacher
 *   (account.currentBalance, maintained by recalculateAllAccountBalances
 *   on every finance mutation) — passed in through a getter, NEVER
 *   recomputed here.
 * - `balanceCheck` = the N15 verdict (P1, fifth-pass 2026-12-07). The
 *   old flag (displayed != computed) could never catch a legacy doubled
 *   balance: both sides derive from the same initialBalance, and the
 *   N15/M24 corruption lives IN initialBalance itself (it was seeded
 *   from a currentBalance that already included all transactions). So
 *   the check runs against the TRUE opening balance
 *   (account.openingBalance) when one is recorded — displayed vs
 *   openingBalance + transactions — and is `inconclusive` (never clean)
 *   when no true opening is on file, which is the case for essentially
 *   every real account.
 *
 * Best-effort throughout: publish never throws to the caller and never
 * blocks the UI. Writes go through executeSafeFirestoreWrite, the same
 * quota-guarded helper the parent-portal publisher uses.
 */
import { doc, setDoc } from 'firebase/firestore';
// Bundle team E: firebaseCloudSync loads on publish, not in entry.
import type { FinanceAccount, FinanceTransaction } from '../types';
import { getSignedTransactionAmount, parseFinanceTransactionAmount } from './financeService';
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
  // Review21: coerce like computeAccountBalance (army12 #7) — a
  // string baseline from a legacy restore concatenated with the
  // transaction sum ('1000' + 500) instead of adding.
  // R23R17: Number() also booked true as 1 and 'Infinity' as
  // Infinity (Firestore rejects the whole doc). The strict finance
  // amount parser is the reader; junk falls through to the opening.
  const initial = parseFinanceTransactionAmount(account?.initialBalance);
  if (Number.isFinite(initial)) return initial;
  const opening = parseFinanceTransactionAmount(account?.openingBalance);
  return Number.isFinite(opening) ? opening : 0;
}

/**
 * P1 (fifth-pass 2026-12-07): the TRUE opening balance — the value
 * recorded as `account.openingBalance`, and ONLY that. `null` when the
 * account carries no true opening, which is the case for essentially
 * every real account (creation and the modal use initialBalance).
 * Unlike resolveSnapshotOpeningBalance above, this never falls back to
 * initialBalance: the N15 corruption lives in initialBalance itself,
 * so a check built on it can never see a doubled account.
 */
export function resolveSnapshotTrueOpeningBalance(account: FinanceAccount): number | null {
  if (account?.openingBalance === undefined || account?.openingBalance === null) return null;
  const num = parseFinanceTransactionAmount(account.openingBalance);
  return Number.isFinite(num) ? num : null;
}

/** P1: N15 verdict for one account against its true opening (null = cannot check). */
export function checkBalanceAgainstTrueOpening(
  displayedBalance: number,
  trueOpeningBalance: number | null,
  transactionSum: number
): 'clean' | 'mismatch' | 'inconclusive' {
  if (trueOpeningBalance === null) return 'inconclusive';
  return displayedBalance !== round2(trueOpeningBalance + transactionSum) ? 'mismatch' : 'clean';
}

/**
 * Signed effect of one transaction on one account — S8-57: the shared
 * getSignedTransactionAmount, WITH the account type, so a credit
 * account's snapshot mirrors movements exactly like
 * computeAccountBalance (the old local copy had no type and computed
 * credit debt with the opposite sign).
 */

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
  const rawAccounts = Array.isArray(accounts) ? accounts : [];
  const rawTxs = Array.isArray(transactions) ? transactions : [];
  // R23R17: mirror computeAccountBalance's dedupe (round6) — a sync
  // echo of the same transaction row summed twice here, so the MCP
  // computed balance disagreed with the displayed ledger balance.
  // Duplicate account rows likewise listed (and summed) twice.
  const seenTxIds = new Set<string>();
  const safeTxs = rawTxs.filter((tx) => {
    if (!tx || tx.deleted || !tx.id) return true;
    if (seenTxIds.has(tx.id)) return false;
    seenTxIds.add(tx.id);
    return true;
  });
  const seenAccountIds = new Set<string>();
  const safeAccounts = rawAccounts.filter((acc) => {
    if (!acc || acc.deleted || typeof acc.id !== 'string' || !acc.id.trim()) return false;
    if (seenAccountIds.has(acc.id)) return false;
    seenAccountIds.add(acc.id);
    return true;
  });
  return {
    ownerUid,
    accounts: safeAccounts
      .map((acc) => {
        // P1: publish the stored baseline AND the true opening as
        // separate fields. `computedBalance` stays initialBalance +
        // transactions (the ledger recomputed from the stored baseline);
        // the N15 verdict runs against the true opening only, and is
        // 'inconclusive' — never clean — when no true opening is on file.
        const initialBalance = resolveSnapshotOpeningBalance(acc);
        const openingBalance = resolveSnapshotTrueOpeningBalance(acc);
        let transactionSum = 0;
        let transactionCount = 0;
        // Review16 #1: same generated period minted on two devices
        // counts once (mirrors computeAccountBalance).
        const seenPeriodKeys = new Set<string>();
        for (const tx of safeTxs) {
          if (!touchesAccount(tx, acc.id)) continue;
          if (tx.investmentPeriodKey) {
            if (seenPeriodKeys.has(tx.investmentPeriodKey)) continue;
            seenPeriodKeys.add(tx.investmentPeriodKey);
          }
          transactionCount += 1;
          transactionSum += getSignedTransactionAmount(tx, acc.id, acc.type);
        }
        transactionSum = Number.isFinite(transactionSum) ? round2(transactionSum) : 0;
        const computedRaw = round2(initialBalance + transactionSum);
        const computedBalance = Number.isFinite(computedRaw) ? computedRaw : 0;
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
          // R23R17: junk-typed fields from a restore published as
          // objects/numbers and corrupted the MCP read shape.
          name: typeof acc.name === 'string' ? acc.name : '',
          // Review16 #25: type + currency travel with the amounts.
          type: typeof acc.type === 'string' && acc.type.trim() ? acc.type : 'bank',
          currency: typeof acc.currency === 'string' && acc.currency.trim() ? acc.currency : 'EGP',
          initialBalance,
          openingBalance,
          transactionSum,
          transactionCount,
          computedBalance,
          displayedBalance,
          balanceCheck: checkBalanceAgainstTrueOpening(displayedBalance, openingBalance, transactionSum)
        };
      }),
    updatedAt: new Date().toISOString()
  };
}

/** Default Firestore write: setDoc(finance_snapshots/{ownerUid}, snapshot). */
async function defaultWriteSnapshot(snapshot: FinanceSnapshot): Promise<void> {
  const { db } = await import('../shared/firebaseCloudSync');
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
    const { executeSafeFirestoreWrite } = await import('../shared/firebaseCloudSync');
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
 * P15 (fifth-pass 2026-12-07): slow background re-attempt after the
 * bounded retries above are exhausted — one attempt per hour, so a
 * persistent publish failure (rules never deployed, offline at boot)
 * is retried within the session instead of silently never publishing
 * again. Each slow attempt runs the same bounded retry chain if it
 * fails, so the worst case is one small burst per hour — never a tight
 * loop. Exported so tests can pass a short delay.
 */
export const FINANCE_SNAPSHOT_SLOW_RETRY_MS = 60 * 60 * 1000;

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
 *   — P15 (fifth-pass 2026-12-07) — logs the terminal give-up distinctly
 *   (not as another transient failure) and arms ONE slow background
 *   re-attempt (`slowRetryDelayMs`, default 1h) that publishes the
 *   latest snapshot; if that fails too, the chain re-arms hourly. A
 *   persistent failure is therefore retried within the session instead
 *   of silently never publishing again, and the MCP stops answering
 *   `snapshotMissing: true` indefinitely.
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
  retryDelaysMs: readonly number[] = FINANCE_SNAPSHOT_RETRY_DELAYS_MS,
  slowRetryDelayMs: number = FINANCE_SNAPSHOT_SLOW_RETRY_MS
): FinanceSnapshotScheduler {
  // R23R17: junk delays (Infinity/NaN) fired immediately or never.
  const safeDelayMs = Number.isFinite(delayMs)
    ? Math.min(60_000, Math.max(0, delayMs))
    : FINANCE_SNAPSHOT_DEBOUNCE_MS;
  const safeRetryDelaysMs = (Array.isArray(retryDelaysMs) ? retryDelaysMs : [])
    .filter((d) => Number.isFinite(d) && d >= 0)
    .map((d) => Math.min(10 * 60_000, d));
  const safeSlowRetryDelayMs = Number.isFinite(slowRetryDelayMs) && slowRetryDelayMs >= 0
    ? Math.min(24 * 60 * 60_000, slowRetryDelayMs)
    : FINANCE_SNAPSHOT_SLOW_RETRY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: FinanceSnapshot | null = null;
  let lastPublishedKey: string | null = null;
  // R23R17: bumped by every schedule()/cancel(). An attempt that
  // started before the bump must not clear a newer retry or arm a
  // retry of its own stale content once it settles.
  let epoch = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retrySnapshot: FinanceSnapshot | null = null;
  let slowRetryTimer: ReturnType<typeof setTimeout> | null = null;
  // Review19 #8: publishes are SERIALIZED through this chain. A slow
  // older write used to finish after a newer one and overwrite it in
  // Firestore (both reported success), so the MCP read stale balances.
  // Chaining attempts makes writes land in attempt order — the newest
  // snapshot always writes last.
  let publishChain: Promise<unknown> = Promise.resolve();
  const enqueuePublish = <T>(run: () => Promise<T>): Promise<T> => {
    const result = publishChain.then(run, run);
    publishChain = result.then(() => undefined, () => undefined);
    return result;
  };

  const clearSlowRetry = (): void => {
    if (slowRetryTimer) clearTimeout(slowRetryTimer);
    slowRetryTimer = null;
  };

  const clearRetry = (): void => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    retrySnapshot = null;
    // A newer schedule / success / cancel also moots a pending slow re-attempt.
    clearSlowRetry();
  };

  /**
   * One publish attempt. Marks the content published ONLY on success.
   * On failure schedules the next bounded retry (if any remain and no
   * newer snapshot is already pending — the pending debounced publish
   * supersedes the retry and starts its own chain if it fails).
   */
  const attemptPublishNow = async (
    snapshot: FinanceSnapshot,
    attempt: number,
    attemptEpoch: number
  ): Promise<boolean> => {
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
      // A success makes any retry for older content moot — unless a
      // newer schedule/cancel landed while this attempt was in
      // flight, whose retry state is not this attempt's to clear.
      if (attemptEpoch === epoch) clearRetry();
      return true;
    }
    if (attemptEpoch !== epoch) {
      // Superseded or cancelled while in flight: never re-arm a
      // retry of stale content behind the newer state.
      return false;
    }
    if (attempt < safeRetryDelaysMs.length && latest === null) {
      if (retryTimer) clearTimeout(retryTimer);
      retrySnapshot = snapshot;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        // Publish the newest content, not the stale snapshot that
        // failed: a newer schedule() supersedes the pending retry.
        const toPublish = latest ?? retrySnapshot;
        latest = null;
        retrySnapshot = null;
        if (toPublish) void attemptPublish(toPublish, attempt + 1);
      }, safeRetryDelaysMs[attempt]);
    } else if (latest === null) {
      // P15: terminal give-up — all bounded retries exhausted and no
      // newer snapshot is pending. Log it distinctly from a transient
      // failure (this is the line that tells the teacher/MCP why the
      // snapshot is missing), and arm one slow background re-attempt
      // with the latest content so a persistent failure gets retried
      // within the session. A failed slow attempt re-arms hourly via
      // this same branch.
      retrySnapshot = null;
      console.warn(
        '[finance-snapshot] publish failed after all retries — giving up for now; ' +
          `will retry in the background in ${Math.round(safeSlowRetryDelayMs / 1000)}s. ` +
          'If this repeats, the snapshot publish is failing persistently (e.g. finance_snapshots rules not deployed, or offline at boot) — the MCP will keep answering snapshotMissing:true until a retry lands.'
      );
      const toPublish = snapshot;
      if (slowRetryTimer) clearTimeout(slowRetryTimer);
      slowRetryTimer = setTimeout(() => {
        slowRetryTimer = null;
        // Publish the newest content, not the stale snapshot that failed.
        const latestNow = latest ?? toPublish;
        latest = null;
        if (latestNow) void attemptPublish(latestNow, 0);
      }, safeSlowRetryDelayMs);
    } else {
      retrySnapshot = null;
    }
    return false;
  };

  // Every attempt (initial, retry, slow retry) goes through the
  // serial chain (#8) — retry timers inside attemptPublishNow call
  // this wrapper, never the raw attempt.
  const attemptPublish = (snapshot: FinanceSnapshot, attempt: number): Promise<boolean> => {
    const attemptEpoch = epoch;
    return enqueuePublish(() => attemptPublishNow(snapshot, attempt, attemptEpoch));
  };

  const publishNow = (snapshot: FinanceSnapshot): Promise<boolean> => attemptPublish(snapshot, 0);

  return {
    schedule(snapshot: FinanceSnapshot): void {
      if (!snapshot?.ownerUid) return;
      epoch += 1;
      if (snapshotContentKey(snapshot) === lastPublishedKey) {
        // R23R17: finance reverted to the published content while a
        // different snapshot was still pending — the pending stale
        // snapshot must be dropped, not published over the revert.
        if (timer) clearTimeout(timer);
        timer = null;
        latest = null;
        clearRetry();
        return;
      }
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
      }, safeDelayMs);
    },
    cancel(): void {
      epoch += 1;
      if (timer) clearTimeout(timer);
      timer = null;
      latest = null;
      clearRetry();
    },
    async flush(): Promise<boolean> {
      epoch += 1;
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
