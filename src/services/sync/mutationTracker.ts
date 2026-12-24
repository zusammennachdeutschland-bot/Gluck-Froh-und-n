import { Capacitor } from '@capacitor/core';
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

export function trackLocalMutation<T extends SyncableRecord>(
  record: T,
  localDeviceId: string,
  newLocalRevision: number,
  explicitOriginPlatform?: 'android' | 'web'
): T {
  const nextVersion = (typeof record.version === 'number' && Number.isFinite(record.version) ? record.version : 0) + 1;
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
    originRevision: newLocalRevision,
    version: nextVersion,
    hlc,
    // D16: a live mutation (incl. an explicit restore, which stamps
    // restoredAt) clears the deletion stamp so the record no longer
    // travels as a tombstone. A mutation OF a still-deleted record
    // keeps its stamp.
    ...(record.deleted ? {} : { deletedAt: undefined }),
  };
}

export function trackLocalDeletion<T extends SyncableRecord>(
  record: T,
  localDeviceId: string,
  newLocalRevision: number,
  explicitOriginPlatform?: 'android' | 'web'
): T {
  const nextVersion = (typeof record.version === 'number' && Number.isFinite(record.version) ? record.version : 0) + 1;
  // M5: same HLC stamp as trackLocalMutation — a deletion is a mutation
  // and must order causally too.
  globalHlc.setNodeId(localDeviceId);
  const hlc = globalHlc.now();
  const now = Date.now();
  return {
    ...record,
    updatedAt: now,
    updatedByDeviceId: localDeviceId,
    originDeviceId: localDeviceId,
    originPlatform: explicitOriginPlatform || record.originPlatform || detectLocalOriginPlatform(localDeviceId),
    originRevision: newLocalRevision,
    version: nextVersion,
    deleted: true,
    // D16: the tombstone stamp travels ON the record in the sync delta
    // (deletedAt), so the receiving merge can tell a deliberate delete
    // from a stale active copy even when that copy was touched later.
    deletedAt: now,
    hlc,
  };
}

export function getActiveRecords<T extends SyncableRecord>(records: T[]): T[] {
  return records.filter((record) => record.deleted !== true);
}

