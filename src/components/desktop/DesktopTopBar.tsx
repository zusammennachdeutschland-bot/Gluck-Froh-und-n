import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { isRedundantScreenHidden } from '../../utils/boodyFeatureRegistry';
import { useLocalToast } from '../../shared/useLocalToast';
import { 
  Search, RefreshCw, Bell, Trash2, Clock, Plus, Zap,
  CheckCircle2, MonitorSmartphone
} from 'lucide-react';
import { NotificationsModal } from '../NotificationsModal';
import { SyncCenterModal } from '../sync/SyncCenterModal';
import { SyncHeaderButton } from '../sync/SyncHeaderButton';
import { pairWithPeer } from '../../services/sync/syncClient';
import { motion } from 'motion/react';
import { formatLocalDate, normalizeDateToISO } from '../../utils/timeUtils';
import { normalizeTime } from '../../utils/lessonUtils';
import { isDeletedRecord, isArchivedRecord } from '../../utils/studentGroupGuards';

// R23R25: variant cancelled/completed and deleted lessons alerted
// as starting soon, while a real lesson with variant date/time
// ('21/12/2026', '9:30 PM', Arabic digits) never alerted.
export function findUrgentUpcomingLesson<T extends Record<string, any>>(
  lessons: T[] | null | undefined,
  todayStr: string,
  currentMins: number,
): T | undefined {
  const today = normalizeDateToISO(todayStr) || todayStr;
  let best: T | undefined;
  let bestDiff = Infinity;
  for (const l of lessons || []) {
    if (!l || isDeletedRecord(l) || isArchivedRecord(l)) continue; // R35 archived alerted
    const rawStatus35 = typeof l.status === 'string' ? l.status.trim().toLowerCase() : '';
    const status = ({ 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مكتملة': 'completed', canceled: 'cancelled' } as Record<string, string>)[rawStatus35] || rawStatus35; // R35 Arabic cancelled/completed alerted
    if (status === 'completed' || status === 'cancelled') continue;
    if ((normalizeDateToISO(typeof l.date === 'string' ? l.date : '') || '') !== today) continue;
    const time = normalizeTime(typeof l.time === 'string' ? l.time : '');
    if (!time) continue;
    const [h, m] = time.split(':').map(Number);
    const diff = h * 60 + m - currentMins;
    if (diff >= 0 && diff <= 35 && diff < bestDiff) { best = l; bestDiff = diff; }
  }
  return best;
}

interface DesktopTopBarProps {
  onOpenSyncModal?: () => void;
}

export const DesktopTopBar: React.FC<DesktopTopBarProps> = () => {
  const {
    activeTab,
    notifications,
    recentlyDeleted,
    setIsGlobalSearchOpen,
    setIsRecentlyDeletedModalOpen,
    setIsAddLessonModalOpen,
    setIsStartLessonNowModalOpen,
    lessons,
    openLessonControl,
    language,
    t,
    _t,
    isSyncReady,
    syncState,
    connectionState,
    devicePresences,
    autoSyncEnabled,
    setAutoSyncEnabled,
    triggerSync,
    forceSyncPeer,
    getPendingOutbox,
    getSyncHistory,
    clearSyncHistory,
    updateSyncState,
    unpairPeer,
    addPairedPeer,
    startHosting,
    regeneratePin,
    rediscoverPeers,
    roomState,
    refreshCalendarAndDashboard
  } = useApp();

  const [showNotifications, setShowNotifications] = useState(false);
  const { toastMsg, showToast } = useLocalToast(2000); // pass8 P3-2

  // Sync state management
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  // Review20 pass2 P2-1: Settings dispatches glueck:open-sync-center;
  // only the mobile Header listened, so the PC settings button was dead.
  // Review20 pass2 P2-1: Settings dispatches glueck:open-sync-center;
  // only the mobile Header listened, so the PC settings button was dead.
  useEffect(() => {
    const openSyncCenter = () => setIsSyncModalOpen(true);
    window.addEventListener('glueck:open-sync-center', openSyncCenter);
    return () => window.removeEventListener('glueck:open-sync-center', openSyncCenter);
  }, []);
  const [activityLogs, setActivityLogs] = useState<{ id: string; message: string; time: string }[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  const unreadCount = notifications.filter(n => !n.read).length;
  const deletedCount = recentlyDeleted.students.length + recentlyDeleted.groups.length + recentlyDeleted.lessons.length;

  const onlineCount = useMemo(() => {
    if (!syncState?.pairedPeers) return 0;
    return syncState.pairedPeers.filter(p => {
      const presence = devicePresences?.get(p.deviceId);
      return presence ? presence.isOnline : false;
    }).length;
  }, [syncState?.pairedPeers, devicePresences]);

  const syncStatus = isSyncing ? 'syncing' : (onlineCount > 0 ? 'online' : 'offline');

  const addLog = (msg: string) => {
    setActivityLogs(prev => [
      { id: Date.now().toString(), message: msg, time: new Date().toLocaleTimeString() },
      ...prev
    ].slice(0, 50));
  };

  const handlePair = async (
    targetDeviceId: string,
    pairingPin: string
  ) => {
    // Team21: a silent return resolved as success — the wizard
    // showed "paired" and closed with nothing paired.
    if (!syncState) throw new Error('Sync is not initialized yet. Reopen the app and try pairing again.');
    const localDevice = { deviceId: syncState.localDeviceId, deviceName: syncState.localDeviceName };
    const res = await pairWithPeer(targetDeviceId, pairingPin, localDevice);
    if (!res.ok || !res.peer) {
      const msg = res.message || res.errorCode || 'Could not pair with peer device.';
      addLog(`P2P pairing failed: ${msg}`);
      throw new Error(msg);
    }
    const pairedPeer = res.peer;
    // R19-18: merge into fresh state — the syncState closure here
    // predates the pairWithPeer await and would resurrect a peer
    // unpaired (or a PIN regenerated) during the wait.
    await addPairedPeer(pairedPeer);
    addLog(`Paired with ${pairedPeer.deviceName} via P2P (WebRTC)`);
  };

  const handleForceSync = async (peerId?: string) => {
    if (!syncState) return;
    setIsSyncing(true);
    try {
      if (peerId) {
        const success = await triggerSync(peerId);
        addLog(success ? `Synced with device ${peerId.substring(0, 6)}` : `Sync failed for device ${peerId.substring(0, 6)}`);
      } else {
        const peersToSync = syncState.pairedPeers?.filter(p => {
          const presence = devicePresences?.get(p.deviceId);
          return presence ? presence.isOnline : false;
        }) || [];
        for (const peer of peersToSync) {
          await triggerSync(peer.deviceId);
        }
        addLog(`Synced with ${peersToSync.length} device(s)`);
      }
    } catch {
      addLog('Sync error occurred');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleUnpair = async (peerId: string) => {
    await unpairPeer(peerId);
    addLog(`Revoked & unpaired device ${peerId.substring(0, 8)}`);
  };

  const handleRenameLocalDevice = async (newName: string) => {
    if (!syncState) return;
    await updateSyncState({ ...syncState, localDeviceName: newName });
    addLog(`Renamed local device to ${newName}`);
  };

  const handleRenamePeer = async (peerId: string, newName: string) => {
    if (!syncState) return;
    const updatedPeers = (syncState.pairedPeers || []).map(p => 
      p.deviceId === peerId ? { ...p, deviceName: newName } : p
    );
    await updateSyncState({ ...syncState, pairedPeers: updatedPeers });
    addLog(`Renamed peer to ${newName}`);
  };

  const handleRefreshClick = () => {
    refreshCalendarAndDashboard();
    showToast(t('dataRefreshed') || _t('تم تحديث البيانات', 'Data refreshed', 'Daten aktualisiert'));
  };

  // Army30 #4: minute tick — without it the pill never appeared when a
  // lesson entered the window (and never left after it started), and
  // the date went stale across midnight on a PC left open.
  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  // Soonest upcoming lesson within 35 mins (not storage order).
  const urgent30MinLesson = React.useMemo(() => {
    const now = new Date(nowTick);
    return findUrgentUpcomingLesson(lessons, formatLocalDate(), now.getHours() * 60 + now.getMinutes());
  }, [lessons, nowTick]);

  // Current formatted Date
  const currentDateFormatted = React.useMemo(() => {
    const now = new Date(nowTick);
    const locale = language === 'ar' ? 'ar-EG' : language === 'en' ? 'en-GB' : 'de-DE';
    return now.toLocaleDateString(locale, {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }, [language, nowTick]);

  const getTabTitle = () => {
    switch (activeTab) {
      case 'home': return t('nav_home') || 'Startseite & Dashboard';
      case 'schedule': return t('nav_schedule') || 'Terminkalender & Unterricht';
      case 'students': return t('nav_students') || 'Schüler- & Gruppenverwaltung';
      case 'parentPortal': return _t('بوابة أولياء الأمور', 'Parent Portal', 'Elternportal');
      case 'payments': return t('nav_payments') || 'Zahlungsübersicht & Finanzen';
      case 'history': return t('nav_history') || 'Sitzungsprotokolle & Verlauf';
      case 'reports': return t('nav_reports') || 'Leistungsberichte & Statistiken';
      case 'certificates': return t('nav_certificates') || 'Zertifikate- & Urkundenstudio';
      case 'freeTime': return t('nav_free_time') || 'Freie Zeitfenster Finder';
      case 'schoolSchedule': return _t('جدول المدرسة', 'School Schedule', 'Stundenplan');
      case 'hod': return _t('إدارة القسم (HOD Hub)', 'HOD Hub', 'Fachleiter Hub');
      case 'lernstudio': return 'Glück Lernstudio 🇩🇪';
      case 'grainRecordings': return _t('تسجيلات الحصص (Grain)', 'Grain Recordings', 'Grain-Aufzeichnungen');
      case 'worship': return _t('العبادة', 'Worship', 'Gebet');
      case 'assistant': return _t('المساعد الذكي', 'AI Assistant', 'KI-Assistent');
      case 'settings': return t('nav_settings') || _t('الإعدادات', 'Settings', 'Einstellungen');
      default: return 'Glück Cockpit';
    }
  };

  return (
    <>
      <header className="h-16 bg-surface/90 dark:bg-background/90 backdrop-blur-md border-b border-surface-border/70 dark:border-surface-border px-3 lg:px-6 flex items-center justify-between gap-2 lg:gap-4 z-20 shrink-0 select-none min-w-0">
        {/* Left: Section Title & Date */}
        <div className="flex items-center gap-4 min-w-0 flex-1">
          <div className="min-w-0">
            <h1 className="text-base font-black text-text-main tracking-tight truncate">
              {getTabTitle()}
            </h1>
            <p className="text-xs text-text-muted font-medium capitalize truncate">
              {currentDateFormatted}
            </p>
          </div>
        </div>

        {/* Center: Urgent lesson alert badge if any */}
        {urgent30MinLesson && (
          <button
            onClick={() => openLessonControl(urgent30MinLesson)}
            className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15 shrink-0 max-w-[40%] border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/25 transition-all cursor-pointer animate-pulse"
          >
            <Clock className="w-3.5 h-3.5 text-amber-500" />
            <span>
              {t('upcoming_lesson_alert') || 'Gleich beginnt'}: {urgent30MinLesson.time} ({urgent30MinLesson.title || urgent30MinLesson.groupName || urgent30MinLesson.studentName})
            </span>
          </button>
        )}

        {/* Right: Quick Global Search + Actions + Tools */}
        <div className="flex items-center gap-1.5 lg:gap-2.5 shrink-0 min-w-0">
          {/* Quick Search Field */}
          {!isRedundantScreenHidden('global_search') && (
          <button
            onClick={() => setIsGlobalSearchOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-hover/80 dark:bg-surface-border/40 border border-surface-border hover:border-primary/40 text-text-muted text-xs font-medium transition-all cursor-pointer w-36 lg:w-60 xl:w-72 justify-between shrink min-w-0"
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Search className="w-3.5 h-3.5 text-text-muted shrink-0" />
              <span className="truncate">{t('search_placeholder') || 'Suchen...'}</span>
            </div>
            <kbd className="text-[10px] font-mono px-1 py-0.5 rounded bg-surface-border/60 text-text-muted shrink-0 whitespace-nowrap">
              ⌘K
            </kbd>
          </button>
          )}

          {/* Quick Create Buttons */}
          <button
            onClick={() => setIsAddLessonModalOpen(true)}
            className="hidden xl:flex items-center gap-1.5 bg-primary hover:bg-primary-hover text-white text-xs font-bold px-3 py-1.5 rounded-xl transition-all shadow-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t('schedule_add_lesson') || 'Lektion'}</span>
          </button>

          <button
            onClick={() => setIsStartLessonNowModalOpen(true)}
            className="hidden xl:flex items-center gap-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold px-3 py-1.5 rounded-xl transition-all shadow-xs cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{t('start_lesson_now') || 'Blitz-Start'}</span>
          </button>

          {/* Divider */}
          <div className="h-6 w-px bg-surface-border/80 mx-1" />

          {/* Sync Center Button */}
          {isSyncReady && syncState && (
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => setIsSyncModalOpen(true)}
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all cursor-pointer text-xs font-bold ${
                onlineCount > 0
                  ? 'bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : isSyncing
                  ? 'bg-blue-500/10 border-blue-500/30 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20'
                  : 'bg-surface-hover/60 hover:bg-surface-hover text-text-muted hover:text-text-main border-surface-border'
              }`}
              aria-label={_t('مركز المزامنة', 'Sync center', 'Synchronisations-Zentrum')}
              title={
                onlineCount > 0
                  ? _t(`${onlineCount} جهاز متصل ومتزامن`, `${onlineCount} device(s) online & synced`, `${onlineCount} Gerät(e) online & synchronisiert`)
                  : _t('فتح مركز المزامنة', 'Open sync center', 'WLAN Synchronisations-Zentrum öffnen')
              }
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-pulse motion-reduce:animate-none text-blue-500" />
              ) : (
                <MonitorSmartphone className={`w-3.5 h-3.5 ${onlineCount > 0 ? 'text-emerald-500' : 'text-text-muted'}`} />
              )}
              <span className="hidden xl:inline text-[11px]">
                {isSyncing
                  ? _t('جارٍ المزامنة...', 'Syncing...', 'Synchronisiere...')
                  : onlineCount > 0
                  ? `${onlineCount} Online`
                  : 'Sync'}
              </span>
              {onlineCount > 0 && (
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse xl:hidden" />
              )}
            </motion.button>
          )}

          {/* Refresh button */}
          <button
            onClick={handleRefreshClick}
            className="p-2 rounded-xl bg-surface-hover/60 hover:bg-surface-hover text-text-main border border-surface-border transition-colors cursor-pointer"
            aria-label={t('auto_refresh_data') || _t('تحديث البيانات', 'Refresh data', 'Daten aktualisieren')}
            title={t('auto_refresh_data') || _t('تحديث البيانات', 'Refresh data', 'Daten aktualisieren')}
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          {/* Trash button */}
          <button
            onClick={() => setIsRecentlyDeletedModalOpen(true)}
            className="relative p-2 rounded-xl bg-surface-hover/60 hover:bg-surface-hover text-text-main border border-surface-border transition-colors cursor-pointer"
            aria-label={`${t('recently_deleted') || _t('المحذوفات', 'Recently deleted', 'Papierkorb')}${deletedCount ? ` (${deletedCount})` : ''}`}
            title={t('recently_deleted') || _t('المحذوفات', 'Recently deleted', 'Papierkorb')}
          >
            <Trash2 className="w-4 h-4" />
            {deletedCount > 0 && (
              <span aria-hidden="true" className="absolute -top-1 -end-1 min-w-4 h-4 px-1 bg-blue-500 text-white font-bold text-[9px] rounded-full flex items-center justify-center ring-2 ring-surface">
                {deletedCount > 99 ? '99+' : deletedCount}
              </span>
            )}
          </button>

          {/* Notification Bell */}
          <button
            onClick={() => setShowNotifications(true)}
            className="relative p-2 rounded-xl bg-surface-hover/60 hover:bg-surface-hover text-text-main border border-surface-border transition-colors cursor-pointer"
            aria-label={`${t('notifications') || _t('الإشعارات', 'Notifications', 'Benachrichtigungen')}${unreadCount ? ` (${unreadCount})` : ''}`}
            title={t('notifications') || _t('الإشعارات', 'Notifications', 'Benachrichtigungen')}
          >
            <Bell className="w-4 h-4" />
            {unreadCount > 0 && (
              <span aria-hidden="true" className="absolute -top-1 -end-1 min-w-4 h-4 px-1 bg-red-500 text-white font-bold text-[9px] rounded-full flex items-center justify-center ring-2 ring-surface">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Toast Alert */}
      {/* Pass7 P3-1: persistent empty live region; visual toast below is aria-hidden */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{toastMsg ?? ''}</div>
      {toastMsg && (
        <div aria-hidden="true" className="fixed top-18 right-6 z-50 bg-primary text-white text-xs font-bold py-2 px-4 rounded-xl shadow-lg flex items-center gap-2 animate-scale-up">
          <CheckCircle2 className="w-4 h-4" />
          <span>✓ {toastMsg}</span>
        </div>
      )}

      {/* Global Modals */}
      {showNotifications && <NotificationsModal onClose={() => setShowNotifications(false)} />}

      {isSyncReady && syncState && (
        <SyncCenterModal
          isOpen={isSyncModalOpen}
          onClose={() => setIsSyncModalOpen(false)}
          syncStatus={
            isSyncing
              ? 'syncing'
              : syncState.pairedPeers && syncState.pairedPeers.some(p => devicePresences?.get(p.deviceId)?.isOnline)
              ? 'connected'
              : 'offline'
          }
          lastSyncTime={
            syncState.pairedPeers && syncState.pairedPeers.length > 0
              ? new Date(Math.max(...syncState.pairedPeers.map(p => p.lastSyncedTimestamp || 0))).toLocaleTimeString()
              : 'Never'
          }
          nextAutoSyncTime="in 5 mins"
          localDevice={{ name: syncState.localDeviceName, id: syncState.localDeviceId }}
          onRenameLocalDevice={handleRenameLocalDevice}
          pairedPeers={syncState.pairedPeers || []}
          onPair={handlePair}
          onForceSync={handleForceSync}
          onUnpair={handleUnpair}
          onRenamePeer={handleRenamePeer}
          activityLogs={activityLogs}
          onStartHosting={startHosting}
          onRegeneratePin={regeneratePin}
          onRediscoverPeers={rediscoverPeers}
          roomState={roomState}
          connectionState={connectionState}
          devicePresences={devicePresences}
          syncState={syncState}
          autoSyncEnabled={autoSyncEnabled}
          onToggleAutoSync={setAutoSyncEnabled}
          getPendingOutbox={getPendingOutbox}
          getSyncHistory={getSyncHistory}
          onClearSyncHistory={clearSyncHistory}
          onForceFullSync={forceSyncPeer}
        />
      )}
    </>
  );
};
