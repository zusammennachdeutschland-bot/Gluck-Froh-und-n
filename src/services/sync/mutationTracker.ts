import { Capacitor } from '@capacitor/core';
import { isDeletedSyncRecord } from './mergeEngine'; // Round33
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
const saneVersion = (v: unknown): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
const saneRevision = (v: unknown, fallback: unknown): number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : saneVersion(fallback);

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

