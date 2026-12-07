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
  return {
    ...record,
    updatedAt: Date.now(),
    updatedByDeviceId: localDeviceId,
    originDeviceId: localDeviceId,
    originPlatform: explicitOriginPlatform || record.originPlatform || detectLocalOriginPlatform(localDeviceId),
    originRevision: newLocalRevision,
    version: nextVersion,
    deleted: true,
    hlc,
  };
}

export function getActiveRecords<T extends SyncableRecord>(records: T[]): T[] {
  return records.filter((record) => record.deleted !== true);
}

