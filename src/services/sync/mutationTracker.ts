import { Capacitor } from '@capacitor/core';
// Bundle team E: mergeEngine on demand (see deltaBuilder).
type MergeEngineModule = typeof import('./mergeEngine');
let mergeEngineModule: MergeEngineModule | null = null;
let mergeEnginePromise: Promise<MergeEngineModule> | null = null;
/** Bundle E: async entry points (and tests) await this so the
 * mergeEngine-backed checks delegate exactly. */
export const preloadMutationTrackerModules = async (): Promise<void> => {
  if (!mergeEnginePromise) {
    mergeEnginePromise = import('./mergeEngine')
      .then((m) => { mergeEngineModule = m; return m; })
      .catch((err) => { mergeEnginePromise = null; throw err; });
  }
  await mergeEnginePromise;
};
const isDeletedSyncRecord = (item: any): boolean => {
  if (mergeEngineModule) return mergeEngineModule.isDeletedSyncRecord(item);
  if (!mergeEnginePromise) {
    mergeEnginePromise = import('./mergeEngine')
      .then((m) => { mergeEngineModule = m; return m; })
      .catch((err) => { mergeEnginePromise = null; throw err; });
    void mergeEnginePromise.catch(() => undefined);
  }
  if (!item || typeof item !== 'object') return false;
  const status = typeof item.status === 'string' ? item.status.trim().toLowerCase() : '';
  return item.deleted === true || item.isDeleted === true || item.deletedFlag === true
    || status === 'deleted' || status === 'archived';
};
import { SyncableRecord } from '../../types';
import { globalHlc } from './hlcClock';

export function detectLocalOriginPlatform(localDeviceId?: string): 'android' | 'web' {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      return 'android';
    }
    if (typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '')) {
      return 'android';
    }
    if (localDeviceId && /android/i.test(localDeviceId)) {
      return 'android';
    }
  } catch {
    // ignore environment detection errors
  }
  return 'web';
}

// Review23 round6: fractional/huge versions and NaN/Infinity
// revisions were stamped verbatim and poisoned merge ordering.
// R42: synced version/revision '٥' read typeof-number-only as 0, so
// the next local mutation stamped version 1 and regressed merge order.
const numShape42 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) =>
      String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const saneVersion = (v: unknown): number => {
  const n = numShape42(v);
  return n !== null && Number.isSafeInteger(n) && n >= 0 ? n : 0;
};
const saneRevision = (v: unknown, fallback: unknown): number => {
  const n = numShape42(v);
  return n !== null && Number.isSafeInteger(n) && n >= 0 ? n : saneVersion(fallback);
};

export function trackLocalMutation<T extends SyncableRecord>(
  record: T,
  localDeviceId: string,
  newLocalRevision: number,
  explicitOriginPlatform?: 'android' | 'web'
): T {
  // R22: MAX_SAFE+1 is unsafe and the NEXT mutation reset version to 1,
  // regressing merge order. Saturate instead.
  const nextVersion = Math.min(Number.MAX_SAFE_INTEGER, saneVersion(record.version) + 1);
  // M5: stamp the Hybrid Logical Clock on every local mutation. The stamp
  // is what lets the merge order this edit after any remote stamp this
  // device has seen, even when this device's wall clock runs slow.
  globalHlc.setNodeId(localDeviceId);
  const hlc = globalHlc.now();
  return {
    ...record,
    updatedAt: Date.now(),
    updatedByDeviceId: localDeviceId,
    originDeviceId: localDeviceId,
    originPlatform: explicitOriginPlatform || record.originPlatform || detectLocalOriginPlatform(localDeviceId),
    originRevision: saneRevision(newLocalRevision, record.originRevision),
    version: nextVersion,
    hlc,
  };
}

export function trackLocalDeletion<T extends SyncableRecord>(
  record: T,
  localDeviceId: string,
  newLocalRevision: number,
  explicitOriginPlatform?: 'android' | 'web'
): T {
  // R22: MAX_SAFE+1 is unsafe and the NEXT mutation reset version to 1,
  // regressing merge order. Saturate instead.
  const nextVersion = Math.min(Number.MAX_SAFE_INTEGER, saneVersion(record.version) + 1);
  // M5: same HLC stamp as trackLocalMutation — a deletion is a mutation
  // and must order causally too.
  globalHlc.setNodeId(localDeviceId);
  const hlc = globalHlc.now();
  return {
    ...record,
    updatedAt: Date.now(),
    updatedByDeviceId: localDeviceId,
    originDeviceId: localDeviceId,
    originPlatform: explicitOriginPlatform || record.originPlatform || detectLocalOriginPlatform(localDeviceId),
    originRevision: saneRevision(newLocalRevision, record.originRevision),
    version: nextVersion,
    deleted: true,
    hlc,
  };
}

export function getActiveRecords<T extends SyncableRecord>(records: T[]): T[] {
  // R23 R11: status:'deleted' is the Zoom-meeting tombstone shape —
  // it rode the active lists (activeZoomMeetingRecords) as live.
  // Archived stays: archived lists are built from this same list.
  return (Array.isArray(records) ? records : []).filter(
    (record) => record && !isDeletedSyncRecord(record) // Round33 variant tombstone
  );
}

