/**
 * Finance snapshot shape (MCP finance read, 2026-12-07; P1 rework 2026-12-07).
 *
 * Pure types + collection name only — NO imports, so both the teacher-app
 * publisher (src/services/financeSnapshotService.ts, which pulls in the
 * browser Firestore client) and the MCP server (src/api/mcpServer.ts,
 * Vercel serverless, which must never statically import the browser
 * firebaseCloudSync — see the TS2835 note in recordingMirrors.ts) can
 * share the one definition.
 *
 * Snapshot shape (one doc per teacher, keyed by ownerUid):
 *   { ownerUid, accounts: [{ id, name, initialBalance, openingBalance,
 *     transactionSum, transactionCount, computedBalance, displayedBalance,
 *     balanceCheck }], updatedAt }
 * - `initialBalance` = the stored baseline the app's own balance math
 *   uses (account.initialBalance ?? account.openingBalance ?? 0 — the
 *   same rule as computeAccountBalance).
 * - `openingBalance` = the TRUE opening balance, published ONLY when the
 *   account actually records one (account.openingBalance); `null` when
 *   no true opening is on file — which is the case for essentially every
 *   real account (account creation and the modal use initialBalance).
 * - `computedBalance` = initialBalance + signed sum of the account's
 *   transactions (the ledger recomputed from the stored baseline).
 * - `displayedBalance` = the value the app actually shows the teacher
 *   (account.currentBalance).
 * - `balanceCheck` = the N15 verdict, computed against the TRUE opening,
 *   never against initialBalance (P1, fifth-pass 2026-12-07):
 *   `mismatch` when a true opening is recorded and displayed !=
 *   openingBalance + transactions (the legacy doubled-balance shape);
 *   `clean` when they agree; `inconclusive` when no true opening is
 *   recorded — the check cannot run, and the account must NOT be
 *   reported as clean. The old flag (displayed != computed) could never
 *   fire on a doubled account, because both sides derive from the same
 *   corrupted initialBalance.
 */

/** Firestore collection for the per-teacher finance snapshot doc. */
export const FINANCE_SNAPSHOTS_COLLECTION = 'finance_snapshots';

/** N15 verdict for one account: 'inconclusive' means "cannot check", never "clean". */
export type FinanceBalanceCheck = 'clean' | 'mismatch' | 'inconclusive';

export interface FinanceAccountSnapshot {
  id: string;
  name: string;
  /** Review16 #25: account type — a credit balance is DEBT owed, not an
   * asset; without this the MCP read it as money owned. */
  type: string;
  /** Review16 #25: ISO currency of every amount below — a USD balance
   * must never be read as EGP. */
  currency: string;
  /** Stored baseline the app's balance math uses (initialBalance ?? openingBalance ?? 0). */
  initialBalance: number;
  /** True opening balance when recorded on the account; null when no true opening is on file. */
  openingBalance: number | null;
  transactionSum: number;
  transactionCount: number;
  computedBalance: number;
  displayedBalance: number;
  /** N15 check against the true opening (see header). */
  balanceCheck: FinanceBalanceCheck;
}

export interface FinanceSnapshot {
  ownerUid: string;
  accounts: FinanceAccountSnapshot[];
  updatedAt: string;
}
