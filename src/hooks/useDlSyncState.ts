import { useState, useEffect, useCallback, useRef } from 'react';
import { storage } from '../services/storageService';
import { SyncStateMetadata } from '../types';

// Hang fix 2026-12-24: dl_sync_state_changed carries the new state
// in `detail`, so the poll is only a 15s safety net (was a 3s
// IndexedDB re-read per mounted consumer).
export const DL_SYNC_STATE_POLL_MS = 15000;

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
      setSyncState(state || null);
    } catch (e) {
      console.warn('Failed to load dl_sync_state from storage:', e);
    }
  }, []);

  useEffect(() => {
    reloadSyncState();

    const handleStorageChange = (e: StorageEvent | CustomEvent) => {
      if ('key' in e && e.key !== 'dl_sync_state' && e.key !== null) return;
      // dl_sync_state_changed carries the sanitized state in detail:
      // apply it directly instead of re-reading IndexedDB, and
      // invalidate any slower in-flight read so it cannot overwrite.
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail === 'object') {
        reloadSeqRef.current += 1;
        setSyncState(detail as SyncStateMetadata);
        return;
      }
      reloadSyncState();
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('storage', handleStorageChange as EventListener);
    window.addEventListener('dl_sync_state_changed', handleStorageChange as EventListener);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Safety-net poll only (15s) while the tab is visible; the
    // storage + dl_sync_state_changed listeners above carry live
    // updates, and a fresh reload runs when the tab becomes visible.
    let interval: ReturnType<typeof setInterval> | null = null;
    const startPolling = () => {
      if (interval !== null) return;
      interval = setInterval(reloadSyncState, DL_SYNC_STATE_POLL_MS);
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
  const effectiveStatus: 'online' | 'syncing' | 'offline' | 'error' = !isOnline
    ? 'offline'
    : (syncState?.status || 'online');

  return {
    syncState,
    status: effectiveStatus,
    isOnline,
    reloadSyncState
  };
}
