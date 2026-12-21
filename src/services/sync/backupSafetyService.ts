import { SyncStateMetadata, SyncableRecord } from '../../types';
import { storage } from '../storageService';

export interface BackupSyncReconciliationResult {
  nextRevisionCounter: number;
  totalEntitiesScanned: number;
  reconciledWatermarks: Record<string, Record<string, number>>;
}

/**
 * Reconciles the local synchronization state after a backup restore.
 * Ensures revision numbers strictly advance to avoid rollback conflicts,
 * resets stale watermark tables, and prevents entity duplication.
 */
export function reconcileSyncStateAfterRestore(
  restoredData: Record<string, any[]>,
  currentSyncState: SyncStateMetadata | null
): BackupSyncReconciliationResult {
  let maxFoundRevision = 0;
  let totalEntitiesScanned = 0;

  // Review23 round12: a null/corrupt backup payload crashed the
  // restore safeguard instead of reconciling to an empty scan.
  const safeData = restoredData && typeof restoredData === 'object'
    && !Array.isArray(restoredData) ? restoredData : {};
  for (const items of Object.values(safeData)) {
    if (!Array.isArray(items)) continue;

    for (const item of items) {
      if (!item) continue;
      totalEntitiesScanned++;
      const rev = (item as SyncableRecord).originRevision;
      // R20-syncfix: Infinity/NaN revisions must not poison the counter.
      // R21-sync: a huge finite rev (1e308 from a corrupt backup) also
      // poisoned it — +100 was lost in float precision and every later
      // revision compared equal. Only safe-integer revisions count.
      if (typeof rev === 'number' && Number.isSafeInteger(rev) && rev > maxFoundRevision) {
        maxFoundRevision = rev;
      }
    }
  }

  const rawCounter = currentSyncState?.localRevisionCounter;
  const currentCounter = typeof rawCounter === 'number' && Number.isSafeInteger(Math.floor(rawCounter)) && rawCounter > 0
    ? Math.floor(rawCounter)
    : 0;
  // Advance sequence counter safely beyond any restored revision (+100 buffer for safety)
  // CROSS A: at the safe-integer cap, +100 leaves safe range and
  // later increments vanish in float precision.
  const nextRevisionCounter = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.max(currentCounter, maxFoundRevision) + 100
  );

  // Reset peer watermarks to force fresh reconciliatory comparison with peers
  const reconciledWatermarks: Record<string, Record<string, number>> = {};

  return {
    nextRevisionCounter,
    totalEntitiesScanned,
    reconciledWatermarks
  };
}

/**
 * Persists the reconciled sync state safely to local storage.
 */
export async function applyRestoreSyncSafeguards(
  restoredData: Record<string, any[]>,
  currentSyncState: SyncStateMetadata | null
): Promise<SyncStateMetadata | null> {
  if (!currentSyncState) return null;

  const reconciliation = reconcileSyncStateAfterRestore(restoredData, currentSyncState);

  const updatedState: SyncStateMetadata = {
    ...currentSyncState,
    localRevisionCounter: reconciliation.nextRevisionCounter,
    peerWatermarkTable: reconciliation.reconciledWatermarks
  };

  await storage.setItem('dl_sync_state', updatedState);
  return updatedState;
}
