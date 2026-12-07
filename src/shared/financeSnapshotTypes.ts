/**
 * Finance snapshot shape (MCP finance read, 2026-12-07).
 *
 * Pure types + collection name only — NO imports, so both the teacher-app
 * publisher (src/services/financeSnapshotService.ts, which pulls in the
 * browser Firestore client) and the MCP server (src/api/mcpServer.ts,
 * Vercel serverless, which must never statically import the browser
 * firebaseCloudSync — see the TS2835 note in recordingMirrors.ts) can
 * share the one definition.
 *
 * Snapshot shape (one doc per teacher, keyed by ownerUid):
 *   { ownerUid, accounts: [{ id, name, openingBalance, transactionSum,
 *     transactionCount, computedBalance, displayedBalance }], updatedAt }
 * - `computedBalance` = openingBalance + signed sum of the account's
 *   transactions (the ledger is the single source of truth).
 * - `displayedBalance` = the value the app actually shows the teacher
 *   (account.currentBalance). When the two disagree, the account's stored
 *   balance is suspect (e.g. a legacy doubled balance, N15).
 */

/** Firestore collection for the per-teacher finance snapshot doc. */
export const FINANCE_SNAPSHOTS_COLLECTION = 'finance_snapshots';

export interface FinanceAccountSnapshot {
  id: string;
  name: string;
  openingBalance: number;
  transactionSum: number;
  transactionCount: number;
  computedBalance: number;
  displayedBalance: number;
}

export interface FinanceSnapshot {
  ownerUid: string;
  accounts: FinanceAccountSnapshot[];
  updatedAt: string;
}
