import { SyncStateMetadata, SyncableRecord } from '../../types';
import { storage } from '../storageService';

// R42: restored revisions/counter round-trip as Arabic/string shapes;
// typeof-number-only rolled the counter back past restored records.
const numShape42 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) =>
      String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};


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
    // R46: singleton collections (settings object, not a list) and
    // fractional revisions (9.7 floors to 9 in deltaBuilder) were
    // unscanned — the counter rolled back past restored records.
    const rows46 = Array.isArray(items) ? items
      : items && typeof items === 'object' ? [items] : [];
    for (const item of rows46) {
      if (!item || typeof item !== 'object') continue;
      totalEntitiesScanned++;
      const rev42 = numShape42((item as SyncableRecord).originRevision);
      const rev46 = rev42 !== null ? Math.floor(rev42) : null;
      if (rev46 !== null && Number.isSafeInteger(rev46) && rev46 > maxFoundRevision) {
        maxFoundRevision = rev46;
      }
    }
  }

  const rawCounter = numShape42(currentSyncState?.localRevisionCounter);
  const currentCounter = rawCounter !== null && Number.isSafeInteger(Math.floor(rawCounter)) && rawCounter > 0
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
