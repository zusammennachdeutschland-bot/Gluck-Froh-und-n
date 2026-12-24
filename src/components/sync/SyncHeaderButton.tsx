import React, { useEffect, useMemo, useState } from 'react';
import { Cloud, CloudOff, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { useDlSyncState } from '../../hooks/useDlSyncState';
// Bundle team E: homeworkStorageSync + firebaseCloudSync load on
// mount (idle header badge), not in the entry chunk. Until they
// land the badge reads online/0/signed-out, then refreshes exactly.
type HomeworkStorageSyncModule = typeof import('../../shared/homeworkStorageSync');
let homeworkModule: HomeworkStorageSyncModule | null = null;
let homeworkPromise: Promise<HomeworkStorageSyncModule> | null = null;
const loadHomeworkModule = (): Promise<HomeworkStorageSyncModule> => {
  if (!homeworkPromise) {
    homeworkPromise = import('../../shared/homeworkStorageSync')
      .then((m) => { homeworkModule = m; return m; })
      .catch((err) => { homeworkPromise = null; throw err; });
  }
  return homeworkPromise;
};
const getPendingHomeworkSyncCount = (): number =>
  homeworkModule ? homeworkModule.getPendingHomeworkSyncCount() : 0;
const isFirestoreReadQuotaExhausted = (): boolean =>
  homeworkModule ? homeworkModule.isFirestoreReadQuotaExhausted() : false;

export interface SyncHeaderButtonProps {
  status?: 'offline' | 'online' | 'connected' | 'syncing' | 'error';
  connectedCount?: number;
  onClick: () => void;
  isOpen?: boolean;
}

export const SyncHeaderButton: React.FC<SyncHeaderButtonProps> = ({
  status: propStatus,
  connectedCount = 0,
  onClick,
  isOpen = false,
}) => {
  const { _t, getPendingOutbox } = useApp();
  const { status: storageStatus, syncState } = useDlSyncState();
  // Honest pairing state: "ready" with zero paired devices was a lie.
  const pairedDeviceCount = syncState?.pairedPeers?.length || 0;
  const [hwCloudOnline, setHwCloudOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine && !isFirestoreReadQuotaExhausted() : !isFirestoreReadQuotaExhausted()
  );
  const [pendingHwCount, setPendingHwCount] = useState<number>(() => getPendingHomeworkSyncCount());
  // Live-browser 2026-12-22: tooltip said "homework cloud connected"
  // while signed out (it only checked navigator.onLine) and the panel
  // said disconnected. Same auth source as GoogleCloudSyncCard now.
  const [hwSignedIn, setHwSignedIn] = useState<boolean>(false);
  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | null = null;
    void Promise.all([
      loadHomeworkModule(),
      import('../../shared/firebaseCloudSync'),
    ]).then(([, firebase]) => {
      if (cancelled) return;
      unsub = firebase.subscribeTeacherAuth((u) => setHwSignedIn(!!u));
      setHwCloudOnline(
        typeof navigator !== 'undefined' ? navigator.onLine && !isFirestoreReadQuotaExhausted() : !isFirestoreReadQuotaExhausted()
      );
      setPendingHwCount(getPendingHomeworkSyncCount());
    }).catch(() => undefined);
    return () => { cancelled = true; if (unsub) unsub(); };
  }, []);

  useEffect(() => {
    const refreshStatus = () => {
      setHwCloudOnline(
        typeof navigator !== 'undefined' ? navigator.onLine && !isFirestoreReadQuotaExhausted() : !isFirestoreReadQuotaExhausted()
      );
      setPendingHwCount(getPendingHomeworkSyncCount());
    };
    window.addEventListener('online', refreshStatus);
    window.addEventListener('offline', refreshStatus);
    window.addEventListener('glueck-homework-sync-updated', refreshStatus);
    return () => {
      window.removeEventListener('online', refreshStatus);
      window.removeEventListener('offline', refreshStatus);
      window.removeEventListener('glueck-homework-sync-updated', refreshStatus);
    };
  }, []);

  const effectiveStatus = propStatus || storageStatus || 'online';
  const isSyncing = effectiveStatus === 'syncing';
  const isP2PConnected = connectedCount > 0 || effectiveStatus === 'connected';
  // Perf (2026-12-22): getPendingOutbox() scans EVERY local record
  // (getLocalData + sendability per record per peer) — it ran on
  // every render, including the 3 s dl_sync_state poll in
  // useDlSyncState, so the header re-scanned thousands of records
  // forever while idle. Memoize on the inputs that can change the
  // count: getPendingOutbox identity (new syncState / new local
  // data via syncDataSource), the homework pending count (homework
  // records ride the same outbox), and opening the panel.
  const pendingP2PChanges = useMemo(
    // summaryOnly: badge needs the count, not thousands of titles.
    () => (getPendingOutbox ? getPendingOutbox(true).totalCount : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [getPendingOutbox, pendingHwCount, isOpen]
  );

  const p2pLabel = isSyncing
    ? _t('جاري المزامنة...', 'Synchronizing...', 'Synchronisation läuft')
    : isP2PConnected
    ? _t('P2P متصل', 'P2P Connected', 'P2P Verbunden')
    : pairedDeviceCount === 0
    ? _t('مفيش أجهزة مقترنة', 'No devices paired', 'Keine Geräte gekoppelt')
    : pendingP2PChanges > 0
    ? _t(`P2P (${pendingP2PChanges} معلق)`, `Pending local changes (${pendingP2PChanges})`, `Ausstehende Änderungen (${pendingP2PChanges})`)
    : _t('P2P غير متصل', 'P2P not connected', 'P2P nicht verbunden');

  const hwCloudLabel = !hwSignedIn
    ? _t('سحابة الواجبات غير متصلة (سجّل الدخول)', 'Homework cloud unavailable (Sign in)', 'Hausaufgaben-Cloud getrennt')
    : hwCloudOnline
    ? pendingHwCount > 0
      ? _t(`سحابة الواجبات (${pendingHwCount} معلق)`, `Pending homework uploads (${pendingHwCount})`, `Hausaufgaben-Uploads (${pendingHwCount})`)
      : _t('سحابة الواجبات متصلة', 'Homework cloud connected', 'Hausaufgaben-Cloud verbunden')
    : _t('سحابة الواجبات غير متاحة', 'Homework cloud unavailable', 'Hausaufgaben-Cloud nicht verfügbar');

  const badgeStyles = isSyncing
    ? 'bg-primary-soft text-primary border-primary-border'
    : isP2PConnected
    ? 'bg-primary-soft text-primary border-primary-border'
    : 'bg-surface-hover text-text-muted border-surface-border';

  const dotStyles = isSyncing
    ? 'bg-primary animate-pulse'
    : isP2PConnected
    ? 'bg-primary shadow-xs'
    : 'bg-text-muted/50';

  return (
    <motion.button
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: 'spring', stiffness: 400, damping: 17 }}
      onClick={onClick}
      className={`relative min-w-9 min-h-9 h-9 justify-center px-2 py-0 rounded-full border transition-all cursor-pointer flex items-center gap-1 before:content-[''] before:absolute before:-inset-1 shrink-0 ${
        isOpen
          ? 'bg-primary text-white border-primary shadow-xs'
          : `${badgeStyles} hover:opacity-90`
      }`}
      aria-label={`Sync: ${p2pLabel}`}
      title={`${p2pLabel} • ${hwCloudLabel}`}
    >
      {/* Indicator Dot / Spinner */}
      <div className="relative flex items-center justify-center shrink-0">
        {isSyncing ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
        ) : (
          <span className={`w-2 h-2 rounded-full ${isOpen ? 'bg-white' : dotStyles}`} />
        )}
      </div>

      {/* Wifi / Cloud Icon */}
      {isSyncing ? null : isP2PConnected ? (
        <Wifi className={`w-3 h-3 ${isOpen ? 'text-white' : 'text-primary'}`} />
      ) : (
        <Cloud className={`w-3 h-3 ${isOpen ? 'text-white/80' : 'text-text-muted'}`} />
      )}

      {/* Combined pending changes or connected count badge */}
      {(pendingP2PChanges > 0 || pendingHwCount > 0) && (
        <span className="bg-primary text-primary-fg font-black text-[9px] px-1 py-0.2 rounded-full font-mono shrink-0">
          {pendingP2PChanges + pendingHwCount}
        </span>
      )}

      {connectedCount > 0 && (
        <span className="bg-primary text-primary-fg font-black text-[9px] px-1 py-0.2 rounded-full font-mono shrink-0">
          {connectedCount}
        </span>
      )}
    </motion.button>
  );
};

