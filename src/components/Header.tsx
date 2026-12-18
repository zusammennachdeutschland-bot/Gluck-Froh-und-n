import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Lesson } from '../types';
import { formatLocalDate, parseLocalDate } from '../utils/timeUtils';
import { isPendingStatus, pickAuthoritativeLesson, normalizeTime } from '../utils/lessonUtils';
import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence } from '../utils/scheduleUtils';
import { useLocalDateKey } from '../utils/dailyLessonUtils';
import { getDashboardTodaySummary } from '../utils/dashboardStatsUtils';
import { Bell, CheckCircle2, Clock, Trash2, Award, History, BarChart2, Settings, Menu, Sparkles, BookOpen, Layers, X, Users, Gamepad2, Video, SlidersHorizontal, ShieldCheck, MoonStar, ChevronDown } from 'lucide-react';
import { NotificationsModal } from './NotificationsModal';
import { motion, AnimatePresence } from 'motion/react';
import { SyncHeaderButton } from './sync/SyncHeaderButton';
import { SyncCenterModal } from './sync/SyncCenterModal';
import { pairWithPeer } from '../services/sync/syncClient';
import { getCairoHour } from '../utils/greetingUtils';
import { TeacherCrestLogo } from '../shared/components/TeacherCrestLogo';
import { overlayInHiddenBranch } from '../shared/backNavigation';
import { useDialogFocus } from '../shared/useDialogFocus';

export const Header: React.FC = () => {
  const { 
    activeTab,
    setActiveTab,
    profile, 
    notifications, 
    lessons, 
    getFullLessonsSnapshot,
    groups,
    groupWeeklySessions,
    students,
    dismissedDashboardLessonIds = [],
    openLessonControl, 
    refreshCalendarAndDashboard, 
    setIsRecentlyDeletedModalOpen,
    recentlyDeleted,
    t,
    _t,
    language,
    syncState,
    isSyncReady,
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
    setIsReorderBottomNavOpen,
    bottomNavOrder,
    bottomNavTabCount
  } = useApp();
  const [showNotifications, setShowNotifications] = useState(false);
  const [showToast, setShowToast] = useState(false);
  const [showMainMenuDrawer, setShowMainMenuDrawer] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(drawerRef, showMainMenuDrawer, true); // Fix165-L focus/trap/isolate/restore
  // Army30 #8: the bouncing scroll hint rendered unconditionally —
  // even when the whole list fit or was already at the bottom.
  const drawerListRef = useRef<HTMLDivElement | null>(null);
  const [drawerCanScrollDown, setDrawerCanScrollDown] = useState(false);
  const updateDrawerHint = () => {
    const el = drawerListRef.current;
    if (!el) return;
    setDrawerCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  };
  useEffect(() => {
    if (!showMainMenuDrawer) return;
    const raf = requestAnimationFrame(updateDrawerHint);
    window.addEventListener('resize', updateDrawerHint);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', updateDrawerHint); };
  }, [showMainMenuDrawer]);
  useEffect(() => {
    if (!showMainMenuDrawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Pass9 P3-2: drawer hidden behind a drill-in page must not
      // close invisibly on the press that steps the page back.
      if (drawerRef.current && overlayInHiddenBranch(drawerRef.current)) return;
      setShowMainMenuDrawer(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [showMainMenuDrawer]);

  const isRtl = language === 'ar' || (typeof document !== 'undefined' && document.documentElement.dir === 'rtl');

  // Sync State UI
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  useEffect(() => {
    const openSyncCenter = () => setIsSyncModalOpen(true);
    window.addEventListener('glueck:open-sync-center', openSyncCenter);
    return () => window.removeEventListener('glueck:open-sync-center', openSyncCenter);
  }, []);
  const [activityLogs, setActivityLogs] = useState<{ id: string, message: string, time: string }[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);

    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('offline', handleOffline);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
      }
    };
  }, []);

  const unreadCount = notifications.filter(n => !n.read).length;
  const deletedCount = recentlyDeleted.students.length + recentlyDeleted.groups.length + recentlyDeleted.lessons.length;

  // Derived P2P sync values
  const onlineCount = useMemo(() => {
    if (!syncState?.pairedPeers) return 0;
    return syncState.pairedPeers.filter(p => {
      const presence = devicePresences?.get(p.deviceId);
      return presence ? presence.isOnline : false;
    }).length;
  }, [syncState?.pairedPeers, devicePresences]);

  const syncStatus: 'offline' | 'online' | 'connected' | 'syncing' =
    isSyncing || connectionState === 'SYNCING'
      ? 'syncing'
      : onlineCount > 0
      ? 'connected'
      : isBrowserOnline
      ? 'online'
      : 'offline';

  const addLog = (msg: string) => {
    setActivityLogs(prev => [{ id: Date.now().toString(), message: msg, time: new Date().toLocaleTimeString() }, ...prev].slice(0, 50));
  };

  const onPair = async (targetDeviceId: string, pairingPin: string) => {
    if (!syncState) return;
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

  const onForceSync = async (peerId?: string) => {
    if (!syncState) return;
    setIsSyncing(true);
    try {
      if (peerId) {
        const success = await triggerSync(peerId);
        addLog(success ? `Synced with device ${peerId.substring(0,6)}` : `Sync failed for device ${peerId.substring(0,6)}`);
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
      addLog(`Sync error occurred`);
    } finally {
      setIsSyncing(false);
    }
  };

  const onUnpair = async (peerId: string) => {
    await unpairPeer(peerId);
    addLog(`Revoked & unpaired device ${peerId.substring(0, 8)}`);
  };

  const onRenameLocalDevice = async (newName: string) => {
    if (!syncState) return;
    await updateSyncState({ ...syncState, localDeviceName: newName });
    addLog(`Renamed local device to ${newName}`);
  };

  const onRenamePeer = async (peerId: string, newName: string) => {
    if (!syncState) return;
    const updatedPeers = (syncState.pairedPeers || []).map(p => 
      p.deviceId === peerId ? { ...p, deviceName: newName } : p
    );
    await updateSyncState({ ...syncState, pairedPeers: updatedPeers });
    addLog(`Renamed peer to ${newName}`);
  };

  // Extract first name (clearing optional titles like Herr, Mr., أ., د.)
  const teacherFirstName = useMemo(() => {
    let rawName = '';
    if (language === 'ar') {
      rawName = profile?.displayNameAr?.trim() || profile?.nameAr?.trim() || profile?.displayName?.trim() || profile?.displayNameEn?.trim() || profile?.nameEn?.trim() || '';
    } else {
      rawName = profile?.displayNameEn?.trim() || profile?.nameEn?.trim() || profile?.displayName?.trim() || profile?.displayNameAr?.trim() || profile?.nameAr?.trim() || '';
    }

    if (!rawName) return '';

    const parts = rawName.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '';

    const titles = new Set([
      'herr', 'frau', 'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'dr', 'dr.', 'prof', 'prof.',
      'أ.', 'أستاذ', 'أستاذة', 'الاستاذ', 'الأستاذ', 'الأستاذة', 'الاستاذة', 'د.', 'دكتور', 'دكتورة', 'معلم', 'معلمة', 'كابتن', 'سيد', 'سيدة'
    ]);

    const start = parts.length > 1 && titles.has(parts[0].toLowerCase()) ? 1 : 0;
    // Compound first names are one name: عبد الرحمن / عبد الله / أبو بكر
    // (and Abdul Rahman) must not greet as just «عبد!».
    const compoundHeads = new Set(['عبد', 'أبو', 'ابو', 'أم', 'ام', 'abdul', 'abd', 'abu', 'umm']);
    if (parts.length > start + 1 && compoundHeads.has(parts[start].toLowerCase())) {
      return `${parts[start]} ${parts[start + 1]}`;
    }
    return parts[start];
  }, [language, profile?.displayName, profile?.displayNameAr, profile?.displayNameEn, profile?.nameAr, profile?.nameEn]);

  // Review 12 #24: the greeting hour was frozen at first render
  // ("صباح الخير" all afternoon). Recompute on a minute tick and when
  // the app returns to the foreground; state only changes on the hour.
  const [cairoHour, setCairoHour] = useState(getCairoHour);
  useEffect(() => {
    const check = () => setCairoHour((prev) => {
      const next = getCairoHour();
      return next === prev ? prev : next;
    });
    const timer = setInterval(check, 60000);
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  const greetingPrefix = useMemo(() => {
    const hour = cairoHour;
    if (hour < 12) {
      return _t('صباح الخير', 'Good Morning', 'Guten Morgen');
    } else if (hour < 17) {
      return _t('مساء الخير', 'Good Afternoon', 'Guten Tag');
    } else {
      return _t('مساء الخير', 'Good Evening', 'Guten Abend');
    }
  }, [_t, cairoHour]);

  // Dynamically adapt font size to fit screen width and name length up to the buttons without clipping
  const greetingFontSize = useMemo(() => {
    const totalChars = (greetingPrefix + (teacherFirstName ? `, ${teacherFirstName}!` : '')).length;
    if (totalChars > 26) {
      return 'clamp(12.5px, 3.4vw, 15px)';
    }
    if (totalChars > 20) {
      return 'clamp(13.5px, 3.7vw, 16.5px)';
    }
    if (totalChars > 14) {
      return 'clamp(14.5px, 4.2vw, 18px)';
    }
    return 'clamp(16px, 4.8vw, 20px)';
  }, [greetingPrefix, teacherFirstName]);

  const greetingText = useMemo(() => {
    const hour = cairoHour;
    const name = teacherFirstName;
    const enName = name ? `, ${name}!` : '';
    const arName = name ? `، ${name}!` : '';
    const deName = name ? `, ${name}!` : '';

    if (hour < 12) {
      return _t(`صباح الخير${arName} 👋 ✨`, `Good Morning${enName} 👋 ✨`, `Guten Morgen${deName} 👋 ✨`);
    } else if (hour < 17) {
      return _t(`مساء الخير${arName} 👋 ✨`, `Good Afternoon${enName} 👋 ✨`, `Guten Tag${deName} 👋 ✨`);
    } else {
      return _t(`مساء الخير${arName} 👋 ✨`, `Good Evening${enName} 👋 ✨`, `Guten Abend${deName} 👋 ✨`);
    }
  }, [_t, teacherFirstName, cairoHour]);

  // Today's Date String (updates across midnight)
  const todayStr = useLocalDateKey(0);

  // Today's dashboard summary — single source of truth shared identically
  // with SmartDailySummaryWidget (dashboardStatsUtils.getDashboardTodaySummary).
  // Counts exclude cancelled lessons; students count is 0 on a lesson-free
  // day (no fallback to the whole roster); percent counts completed only.
  const todaySummary = useMemo(() => {
    return getDashboardTodaySummary({
      todayStr,
      lessons: getFullLessonsSnapshot(),
      groups,
      groupWeeklySessions,
      students,
      dismissedDashboardLessonIds,
    });
  }, [lessons, getFullLessonsSnapshot, groups, groupWeeklySessions, students, dismissedDashboardLessonIds, todayStr]);

  // Total lessons count (active lessons today, cancelled excluded)
  const lessonsCount = todaySummary.lessonsCount;

  // Unique students scheduled today (0 on a lesson-free day)
  const todayStudentsCount = todaySummary.studentsCount;

  // Completed percent (completed only, over active lessons)
  const percentDone = todaySummary.percentDone;

  return (
    <>
      {/* Uniform Compact Teacher Dashboard Header with Adaptive Android & iOS Safe Top */}
      <header 
        className="bg-surface dark:bg-black border-b border-surface-border/80 px-2.5 pb-1.5 sm:px-4 sm:pb-2 sticky top-0 z-30 transition-colors shadow-2xs shrink-0"
        style={{
          paddingTop: 'calc(0.375rem + env(safe-area-inset-top, 0px))',
        }}
      >
        <div className="flex items-center justify-between gap-2 sm:gap-3.5 max-w-lg mx-auto w-full">
          
          {/* Start: Greeting & Stats (Home) or Tab Title (Other tabs) */}
          <div className="flex items-center min-w-0 flex-1 overflow-hidden">
            <div className="leading-tight min-w-0 flex-1 pr-1 rtl:pr-0 rtl:pl-1">
              {activeTab === 'home' ? (
                <>
                  <h1 
                    style={{ fontSize: greetingFontSize }}
                    className="font-black text-slate-900 dark:text-slate-100 tracking-tight leading-snug truncate whitespace-nowrap"
                  >
                    <span className="font-extrabold text-slate-800 dark:text-slate-200">
                      {greetingPrefix}{teacherFirstName ? (language === 'ar' ? '،' : ',') : ''}
                    </span>
                    {teacherFirstName && (
                      <span className="font-black text-slate-950 dark:text-white">
                        {' '}{teacherFirstName}!
                      </span>
                    )}
                    <span className="inline-block select-none ml-1 rtl:mr-1">👋</span>
                  </h1>
                  <p 
                    style={{ fontSize: 'clamp(10.5px, 2.7vw, 12px)' }}
                    className="font-medium text-text-muted dark:text-slate-400 tracking-tight leading-tight truncate flex items-center gap-1.5 mt-0.5"
                  >
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{lessonsCount} {_t('حصص', 'Lessons', 'Lektionen')}</span>
                    <span className="text-slate-300 dark:text-slate-600 select-none">•</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">{todayStudentsCount} {_t('طلاب', 'Students', 'Schüler')}</span>
                    <span className="text-slate-300 dark:text-slate-600 select-none">•</span>
                    <span className="font-bold text-primary dark:text-primary-hover">{percentDone}% {_t('مكتمل', 'Done', 'Erledigt')}</span>
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[9.5px] sm:text-[10px] font-bold text-text-muted flex items-center gap-1">
                    <span>{_t('القسم الحالي', 'Section', 'Bereich')}</span>
                  </p>
                  <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-slate-100 capitalize leading-snug whitespace-normal break-words truncate">
                    {activeTab === 'schedule' ? (t('nav_schedule') || 'Termine')
                     : activeTab === 'students' ? (t('nav_students') || 'Schüler')
                     : activeTab === 'parentPortal' ? _t('بوابة أولياء الأمور', 'Parent Portal', 'Elternportal')
                     : activeTab === 'history' ? (t('nav_history') || 'Sitzungen')
                     : activeTab === 'payments' ? (t('nav_payments') || 'Zahlungen')
                     : activeTab === 'reports' ? (t('nav_reports') || 'Berichte')
                     : activeTab === 'settings' ? (t('nav_settings') || 'Einstellungen')
                     : activeTab === 'certificates' ? (t('nav_certificates') || 'Zertifikate')
                     : activeTab === 'freeTime' ? (t('nav_free_time') || 'Free Time')
                     : activeTab === 'schoolSchedule' ? _t('المدرسة', 'School', 'Schule')
                     : activeTab === 'hod' ? _t('القسم', 'HOD', 'Fachleiter')
                     : activeTab === 'lernstudio' ? 'Lernstudio 🇩🇪'
                     : activeTab === 'grainRecordings' ? _t('تسجيلات الحصص (Grain)', 'Grain Recordings', 'Grain-Aufzeichnungen')
                     : activeTab === 'worship' ? _t('العبادة', 'Worship', 'Gebet')
                     : activeTab}
                  </h1>
                </>
              )}
            </div>
          </div>

          {/* End Action Toolbar: Notifications, Sync, Settings, 3-Bars Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Notification Bell */}
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 17 }}
              onClick={() => setShowNotifications(true)}
              className={`relative w-9 h-9 min-w-9 min-h-9 p-0 rounded-full before:content-[''] before:absolute before:-inset-1 border transition-colors cursor-pointer flex items-center justify-center shrink-0 ${
                showNotifications
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-background dark:bg-background hover:bg-surface-hover text-text-main border-surface-border/80'
              }`}
              aria-label="Notifications"
              title={t('notifications') || 'Benachrichtigungen'}
            >
              <Bell className={`w-4 h-4 ${showNotifications ? 'text-white' : 'text-primary'}`} />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 bg-red-500 text-white font-black text-[9px] rounded-full flex items-center justify-center ring-2 ring-white dark:ring-black">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </motion.button>

            {/* Peer Sync Button */}
            <SyncHeaderButton 
              status={syncStatus}
              connectedCount={onlineCount}
              onClick={() => setIsSyncModalOpen(true)}
              isOpen={isSyncModalOpen}
            />

            {/* 3-Bars Main Menu Button (Includes Trash / Recently Deleted inside) */}
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 17 }}
              onClick={() => setShowMainMenuDrawer(true)}
              className={`relative w-9 h-9 min-w-9 min-h-9 p-0 rounded-full before:content-[''] before:absolute before:-inset-1 border transition-colors cursor-pointer flex items-center justify-center shrink-0 ${
                showMainMenuDrawer
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-background dark:bg-background hover:bg-surface-hover text-text-main border-surface-border/80'
              }`}
              aria-label={_t('القائمة الرئيسية', 'Main Menu', 'Hauptmenü')}
              title={_t('القائمة الرئيسية', 'Main Menu', 'Hauptmenü')}
            >
              <Menu className={`w-4 h-4 ${showMainMenuDrawer ? 'text-white' : 'text-primary'}`} />
              {deletedCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-blue-500 rounded-full ring-2 ring-white dark:ring-black" />
              )}
            </motion.button>
          </div>
        </div>
      </header>

      {/* Main Menu Side Drawer (Opened by 3-Bars button) */}
      <AnimatePresence>
        {showMainMenuDrawer && (
          <div ref={drawerRef} id="main-menu-drawer" role="dialog" aria-modal="true" aria-label="Main Menu" className="fixed inset-0 z-50 flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setShowMainMenuDrawer(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
            />

            {/* Drawer Panel - Positioned on the trailing edge where the button is */}
            <motion.div
              initial={{ x: isRtl ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '-100%' : '100%' }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`relative z-10 w-72 max-w-[80vw] h-full bg-surface border-surface-border px-3 pt-[calc(0.75rem+env(safe-area-inset-top,24px))] pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex flex-col shadow-2xl ${
                isRtl ? 'mr-auto border-r' : 'ml-auto border-l'
              }`}
            >
              <div className="flex flex-col flex-1 min-h-0 gap-2">
                {/* Header */}
                <div className="flex items-center justify-between gap-3 pb-2 border-b shrink-0 border-surface-border">
                  <div className="flex items-center gap-3 min-w-0">
                    <TeacherCrestLogo size="sm" />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-black text-base tracking-tight text-text-main">Glück OS</h2>
                      <p dir="auto" title={profile.displayName || undefined} className="text-xs text-text-muted truncate text-start">{profile.displayName || 'Deutschlehrer'}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMainMenuDrawer(false)}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
                    aria-label="Close menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Option to Rearrange Bottom Navigation Pages */}
                <button
                  type="button"
                  onClick={() => {
                    setShowMainMenuDrawer(false);
                    setIsReorderBottomNavOpen(true);
                  }}
                  className="w-full min-h-[44px] shrink-0 flex items-center justify-between p-2 rounded-2xl bg-primary/10 border border-primary/20 text-primary hover:bg-primary hover:text-primary-fg transition-all cursor-pointer group shadow-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-primary/20 group-hover:bg-primary-fg/15 flex items-center justify-center shrink-0 transition-colors">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <div className="text-start min-w-0">
                      <span className="block text-xs font-black truncate leading-tight">
                        {_t('ترتيب صفحات الشريط السفلي', 'Reorder Bottom Bar', 'Untere Leiste anpassen')}
                      </span>
                      <span className="block text-[10px] text-text-muted group-hover:text-primary-fg/80 font-medium truncate">
                        {_t('تخصيص أيقونات وترتيب القائمة السفلية', 'Customize bottom navigation icons', 'Symbole & Seiten anordnen')}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-lg bg-primary/15 group-hover:bg-primary-fg/15 shrink-0">
                    {_t('ترتيب', 'Sort', 'Ordnen')}
                  </span>
                </button>

                {/* Navigation Items (Reflects bottomNavOrder) */}
                <div className="relative flex-1 min-h-0 flex flex-col">
                <div ref={drawerListRef} onScroll={updateDrawerHint} className="space-y-0.5 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y pb-12 scroll-fade-b">
                  {(() => {
                    const drawerItemMap: Record<string, { label: string; icon: any }> = {
                      home: { label: t('nav_home') || (language === 'ar' ? 'الرئيسية' : language === 'de' ? 'Startseite' : 'Home'), icon: Sparkles },
                      schedule: { label: t('nav_schedule') || (language === 'ar' ? 'الجدول والمواعيد' : language === 'de' ? 'Termine' : 'Schedule'), icon: Clock },
                      students: { label: t('nav_students') || (language === 'ar' ? 'الطلاب والمجموعات' : language === 'de' ? 'Schüler' : 'Students'), icon: Users },
                      parentPortal: { label: _t('بوابة أولياء الأمور', 'Parent Portal', 'Elternportal'), icon: ShieldCheck },
                      payments: { label: t('nav_payments') || (language === 'ar' ? 'المدفوعات والمالية' : language === 'de' ? 'Zahlungen' : 'Payments'), icon: BarChart2 },
                      lernstudio: { label: 'Glück Lernstudio 🇩🇪', icon: Gamepad2 },
                      grainRecordings: { label: _t('تسجيلات الحصص (Grain)', 'Grain Recordings', 'Grain-Aufzeichnungen'), icon: Video },
                      hod: { label: _t('إدارة القسم (HOD)', 'HOD Hub', 'Fachleiter Hub'), icon: Layers },
                      history: { label: t('nav_history') || (language === 'ar' ? 'سجل الحصص' : language === 'de' ? 'Sitzungen' : 'History'), icon: History },
                      reports: { label: t('nav_reports') || (language === 'ar' ? 'التقارير' : language === 'de' ? 'Berichte' : 'Reports'), icon: BarChart2 },
                      certificates: { label: t('nav_certificates') || (language === 'ar' ? 'الشهادات' : language === 'de' ? 'Zertifikate' : 'Certificates'), icon: Award },
                      freeTime: { label: t('nav_free_time') || (language === 'ar' ? 'أوقات الفراغ' : language === 'de' ? 'Free Time' : 'Free Time'), icon: Clock },
                      schoolSchedule: { label: _t('جدول المدرسة', 'School Schedule', 'Stundenplan'), icon: BookOpen },
                      worship: { label: _t('العبادة — الصلاة والأذكار والقرآن', 'Worship — prayer, azkar, Quran', 'Gebet'), icon: MoonStar },
                      settings: { label: t('nav_settings') || (language === 'ar' ? 'الإعدادات' : language === 'de' ? 'Einstellungen' : 'Settings'), icon: Settings },
                    };

                    const order = bottomNavOrder || Object.keys(drawerItemMap);

                    return order.map((id, index) => {
                      const item = drawerItemMap[id];
                      if (!item) return null;
                      const Icon = item.icon;
                      const isActive = activeTab === id;
                      const isInBottomBar = index < bottomNavTabCount;

                      return (
                        <button
                          key={id}
                          onClick={() => {
                            setActiveTab(id as any);
                            setShowMainMenuDrawer(false);
                          }}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer text-start ${
                            isActive
                              ? 'bg-primary text-white shadow-xs'
                              : 'text-text-main hover:bg-surface-hover dark:hover:bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-primary'}`} />
                            <span className="truncate">{item.label}</span>
                          </div>
                          {isInBottomBar && (
                            <span className={`text-[9px] px-1.5 py-0.5 rounded-md font-medium shrink-0 ${
                              isActive ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary'
                            }`}>
                              {_t('في الشريط', 'In Bar', 'In Leiste')}
                            </span>
                          )}
                        </button>
                      );
                    });
                  })()}
                </div>
                {drawerCanScrollDown && (
                <div aria-hidden="true" className="pointer-events-none absolute bottom-0 inset-x-0 h-10 bg-gradient-to-t from-surface via-surface/80 to-transparent flex items-end justify-center pb-0.5">
                  <span className="w-8 h-8 rounded-full bg-primary text-white shadow-lg flex items-center justify-center animate-bounce motion-reduce:animate-none">
                    <ChevronDown className="w-4 h-4" />
                  </span>
                </div>
                )}
                </div>
              </div>

              {/* Drawer Footer: Trash & Settings */}
              <div className="pt-2 border-t border-surface-border shrink-0">
                <button
                  onClick={() => {
                    setIsRecentlyDeletedModalOpen(true);
                    setShowMainMenuDrawer(false);
                  }}
                  className="w-full min-h-[44px] flex items-center justify-between px-3 py-1.5 rounded-xl text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <Trash2 className="w-4 h-4 text-blue-500" />
                    <span>{t('recently_deleted') || 'Papierkorb'}</span>
                  </div>
                  {deletedCount > 0 && (
                    <span className="px-1.5 py-0.2 bg-blue-500 text-white text-[10px] font-black rounded-full">
                      {deletedCount}
                    </span>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
 
      {/* Refresh Toast Notification */}
      {/* Pass8 P3-2: persistent empty live region; visual toast aria-hidden */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{showToast ? (t('dataRefreshed')) : ''}</div>
      {showToast && (
        <div aria-hidden="true" className="bg-primary text-white text-xs font-bold py-2 px-4 shadow-lg flex items-center justify-center gap-2 animate-scale-up">
          <CheckCircle2 className="w-4 h-4" />
          <span>✓ {t('dataRefreshed')}</span>
        </div>
      )}
 
      {/* Modals */}
      {showNotifications && <NotificationsModal onClose={() => setShowNotifications(false)} />}
      
      {isSyncModalOpen && (
        <SyncCenterModal
          isOpen={isSyncModalOpen}
          onClose={() => setIsSyncModalOpen(false)}
          syncStatus={onlineCount > 0 ? 'connected' : 'offline'}
          lastSyncTime={(() => {
            const peerTimes = (syncState?.pairedPeers || []).map(p => p.lastSyncedTimestamp || 0);
            const lastSyncMs = Math.max(syncState?.lastSyncedTimestamp || 0, ...peerTimes);
            if (!lastSyncMs) return _t('لسه مفيش مزامنة', 'No sync yet', 'Noch keine Sync');
            return new Date(lastSyncMs).toLocaleString();
          })()}
          localDevice={{ name: syncState?.localDeviceName?.trim() || _t('هذا الجهاز', 'This device', 'Dieses Gerät'), id: syncState?.localDeviceId || 'device-local' }}
          onRenameLocalDevice={onRenameLocalDevice}
          pairedPeers={syncState?.pairedPeers || []}
          onPair={onPair}
          onForceSync={onForceSync}
          onUnpair={onUnpair}
          onRenamePeer={onRenamePeer}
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


