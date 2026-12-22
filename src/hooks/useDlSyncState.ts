import { useState, useEffect, useCallback, useRef } from 'react';
import { storage } from '../services/storageService';
import { SyncStateMetadata } from '../types';

export type DlSyncStatus = 'online' | 'syncing' | 'offline' | 'error';

/** Round16: a junk persisted status must never leak into the badge. */
export function resolveDlSyncStatus(isOnline: boolean, storedStatus: unknown): DlSyncStatus {
  if (!isOnline) return 'offline';
  return storedStatus === 'syncing' || storedStatus === 'error' || storedStatus === 'offline'
    ? storedStatus
    : 'online';
}

export function useDlSyncState() {
  const [syncState, setSyncState] = useState<SyncStateMetadata | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const reloadSeqRef = useRef(0);
  const reloadSyncState = useCallback(async () => {
    // S8-107: sequence guard (a slow older read must not overwrite a
    // newer one) and clear on missing state (a deleted dl_sync_state
    // used to leave the stale state on screen forever).
    const seq = ++reloadSeqRef.current;
    try {
      const state = await storage.getItem<SyncStateMetadata>('dl_sync_state');
      if (seq !== reloadSeqRef.current) return;
      // Perf 2026-12-22: this polls every 3s while visible and used
      // to set a fresh object each time, re-rendering the header sync
      // button forever. Keep the old identity only when the metadata
      // is wholly unchanged — consumers also read peer details,
      // localDeviceName and last-sync times and spread syncState into
      // updates, so a status/count-only compare went stale. A missing
      // state (next=null) still clears the stale one (S8-107).
      setSyncState((prev) => {
        const next = state || null;
        if (!prev || !next) return prev === next ? prev : next;
        return JSON.stringify(prev) === JSON.stringify(next) ? prev : next;
      });
    } catch (e) {
      console.warn('Failed to load dl_sync_state from storage:', e);
    }
  }, []);

  useEffect(() => {
    reloadSyncState();

    const handleStorageChange = (e: StorageEvent | CustomEvent) => {
      if ('key' in e && e.key !== 'dl_sync_state' && e.key !== null) return;
      reloadSyncState();
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('storage', handleStorageChange as EventListener);
    window.addEventListener('dl_sync_state_changed', handleStorageChange as EventListener);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Poll IndexedDB every 3s only while the tab is visible; when hidden,
    // the storage + dl_sync_state_changed listeners above are enough, and
    // a fresh reload runs as soon as the tab becomes visible again.
    let interval: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (interval !== null) return;
      interval = setInterval(reloadSyncState, 3000);
    };
    const stopPolling = () => {
      if (interval !== null) {
        clearInterval(interval);
        interval = null;
      }
    };
    const handleVisibility = () => {
      if (document.hidden) {
        stopPolling();
      } else {
        reloadSyncState();
        startPolling();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    if (!document.hidden) startPolling();

    return () => {
      window.removeEventListener('storage', handleStorageChange as EventListener);
      window.removeEventListener('dl_sync_state_changed', handleStorageChange as EventListener);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      stopPolling();
    };
  }, [reloadSyncState]);

  // Determine effective sync status pulling from dl_sync_state
  const effectiveStatus = resolveDlSyncStatus(isOnline, syncState?.status);

  return {
    syncState,
    status: effectiveStatus,
    isOnline,
    reloadSyncState
  };
}
