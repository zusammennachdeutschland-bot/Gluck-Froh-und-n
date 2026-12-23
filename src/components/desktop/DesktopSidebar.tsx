import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { isRedundantScreenHidden } from '../../utils/boodyFeatureRegistry';
import { 
  Home, Calendar, Users, Wallet, BarChart2, Settings, 
  History, Award, Clock, Plus, Zap, UserPlus, Layers,
  Search, Moon, Sun, BookOpen, Sparkles, Gamepad2, Video,
  PanelLeftClose, PanelLeftOpen, SlidersHorizontal, ArrowUp, ArrowDown, RotateCcw, X, ShieldCheck, MoonStar
} from 'lucide-react';
import { AvatarImage } from '../AvatarImage';
import { SyncHeaderButton } from '../sync/SyncHeaderButton';
import { SyncCenterModal } from '../sync/SyncCenterModal';
import { pairWithPeer } from '../../services/sync/syncClient';
import { countTrashItems } from '../../services/sync/trashCount';
import { calculateDuePaymentCycles, normalizeRecordedToken } from '../../utils/paymentUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../../utils/timeUtils';
import { TeacherCrestLogo } from '../../shared/components/TeacherCrestLogo';
import { usePendingUpdateAlert } from '../../shared/appUpdateAlert';

interface DesktopSidebarProps {
  onOpenSyncModal?: () => void;
}

// R32: raw .deleted/status/archived reads hid live deleted:'false'
// rows and counted isDeleted/archivedAt/Arabic-status tombstones.
const flag32 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp32 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
const isGone32 = (x: any): boolean => !!x && (flag32(x.deleted) || flag32(x.isDeleted)
  || stamp32(x.deletedAt) || stamp32(x.archivedAt)
  || ['deleted', 'archived'].includes(normalizeRecordedToken(x.status)) // R39 لغيتها/ملغاة. raw list
  || flag32(x.archived) || flag32(x.isArchived));
const countLive32 = (rows: any[]): number => {
  const seen = new Set<string>(); let count = 0;
  for (const r of rows || []) {
    if (!r || isGone32(r)) continue;
    const id = typeof r.id === 'string' ? r.id.trim() : r.id == null ? '' : String(r.id).trim();
    if (id) { if (seen.has(id)) continue; seen.add(id); }
    count++;
  }
  return count;
};

// R35: badge counted ملغاة/archived/deleted/duplicates and missed
// variant dates ('21/12/2026') via raw date/status compares.
export function countScheduleBadgeLessons(lessons: any[], todayStr: string): number {
  const today = normalizeDateToISO(todayStr) || todayStr;
  const seen = new Set<string>(); let count = 0;
  for (const l of lessons || []) {
    if (!l || isGone32(l)) continue;
    if (normalizeRecordedToken(l.status) === 'cancelled') continue; // R37+R38+R39 لغيتها/ملغاة.
    if ((normalizeDateToISO(typeof l.date === 'string' ? l.date : '') || '') !== today) continue;
    const id = typeof l.id === 'string' ? l.id.trim() : l.id == null ? '' : String(l.id).trim();
    if (id) { if (seen.has(id)) continue; seen.add(id); }
    count++;
  }
  return count;
}

export const ALL_NAV_IDS = [
  'home', 'schedule', 'students', 'parentPortal', 'payments', 'history',
  'reports', 'certificates', 'freeTime', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings', 'settings', 'worship'
];

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({ onOpenSyncModal }) => {
  const {
    activeTab,
    setActiveTab,
    profile,
    theme,
    toggleTheme,
    notifications,
    recentlyDeleted,
    isSyncReady,
    syncState,
    devicePresences,
    connectionState,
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
    setIsGlobalSearchOpen,
    setIsAddLessonModalOpen,
    setIsAddQuickLessonModalOpen,
    setIsAddStudentModalOpen,
    setIsAddGroupModalOpen,
    setIsStartLessonNowModalOpen,
    students,
    groups,
    lessons,
    payments,
    t,
    language,
    _t
  } = useApp();

  const [internalSyncOpen, setInternalSyncOpen] = useState(false);
  const [isCustomizeModalOpen, setIsCustomizeModalOpen] = useState(false);
  const [activityLogs, setActivityLogs] = useState<{ id: string; message: string; time: string }[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  // Army30 #2: track WHICH due cycles were seen (dock Review12 #23),
  // not how many — a count baseline hid a new cycle when one was paid
  // and another became due, returning the count to/below baseline.
  const [seenDueIds, setSeenDueIds] = useState<ReadonlySet<string>>(() => new Set());

  const [isMinimized, setIsMinimized] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dl_sidebar_minimized') === 'true';
    } catch {
      return false;
    }
  });

  const [navOrder, setNavOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('dl_sidebar_nav_order');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          // Ensure all current IDs are present
          const missing = ALL_NAV_IDS.filter(id => !parsed.includes(id));
          return [...new Set(parsed.filter(id => ALL_NAV_IDS.includes(id))), ...missing]; // Fix165-L dedupe
        }
      }
    } catch {}
    return ALL_NAV_IDS;
  });

  const saveNavOrder = (newOrder: string[]) => {
    const missing = ALL_NAV_IDS.filter(id => !(newOrder || []).includes(id));
    const sanitized = [...new Set((newOrder || []).filter(id => ALL_NAV_IDS.includes(id))), ...missing]; // Fix165-L dedupe
    setNavOrder(sanitized);
    try {
      localStorage.setItem('dl_sidebar_nav_order', JSON.stringify(sanitized));
      window.dispatchEvent(new CustomEvent('gluck-sidebar-nav-updated', { detail: { order: sanitized } }));
    } catch {}
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSyncedOrder = (evt: Event) => {
      const incomingOrder = (evt as CustomEvent)?.detail?.order;
      if (!Array.isArray(incomingOrder)) return;
      const missing = ALL_NAV_IDS.filter(id => !incomingOrder.includes(id));
      setNavOrder([...new Set(incomingOrder.filter((id: string) => ALL_NAV_IDS.includes(id))), ...missing]); // Fix165-L dedupe
    };
    window.addEventListener('gluck-sidebar-nav-synced', handleSyncedOrder);
    return () => window.removeEventListener('gluck-sidebar-nav-synced', handleSyncedOrder);
  }, []);

  const moveNavItem = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= navOrder.length) return;
    const updated = [...navOrder];
    const temp = updated[index];
    updated[index] = updated[targetIndex];
    updated[targetIndex] = temp;
    saveNavOrder(updated);
  };

  const resetNavOrder = () => {
    saveNavOrder(ALL_NAV_IDS);
  };

  // Army30 #7: customize modal Escape (shell Escape only closes
  // add-modals, so this one was dead to keyboard).
  useEffect(() => {
    if (!isCustomizeModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setIsCustomizeModalOpen(false); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [isCustomizeModalOpen]);

  const toggleMinimize = () => {
    const next = !isMinimized;
    setIsMinimized(next);
    try {
      localStorage.setItem('dl_sidebar_minimized', String(next));
    } catch {}
  };

  const unreadCount = notifications.filter(n => !n.read).length;
  const deletedCount = countTrashItems(recentlyDeleted); // Team7: badge == dialog (incl. payments/sets, deduped)
  const activeStudentsCount = countLive32(students); // R32
  const activeGroupsCount = countLive32(groups); // R32

  // Memoized like BottomNav: full due-cycle computation on every
  // context render (toasts/sync/timers) stuttered the always-mounted
  // sidebar.
  const dueCycles = useMemo(
    () => calculateDuePaymentCycles(students, groups, lessons, payments),
    [students, groups, lessons, payments]
  );

  const dueIdsKey = [...new Set(dueCycles.filter(c => parseHumanNumber(c.amountDue) > 0).map(c => String(c.id ?? '').trim()).filter(Boolean))].join('|'); // R37
  useEffect(() => {
    const ids = dueIdsKey ? dueIdsKey.split('|') : [];
    if (activeTab === 'payments' || activeTab === 'finance') {
      setSeenDueIds(prev =>
        prev.size === ids.length && ids.every(id => prev.has(id)) ? prev : new Set(ids));
    } else {
      setSeenDueIds(prev => {
        if (prev.size === 0) return prev;
        const current = new Set(ids);
        const next = new Set([...prev].filter(id => current.has(id)));
        return next.size === prev.size ? prev : next;
      });
    }
  }, [activeTab, dueIdsKey]);

  const unreadDueCount = (activeTab === 'payments' || activeTab === 'finance')
    ? 0
    : [...new Set(dueCycles.filter(c => parseHumanNumber(c.amountDue) > 0).map(c => String(c.id ?? '').trim()).filter(Boolean))].filter(id => !seenDueIds.has(id)).length; // R37 dup ids

  // App-update alert (2026-12-01): a pending newer build puts a badge on
  // the Settings entry so he sees it without opening About & Version.
  const pendingUpdate = usePendingUpdateAlert();

  const onlineCount = syncState?.pairedPeers
    ? syncState.pairedPeers.filter(p => {
        const presence = devicePresences?.get(p.deviceId);
        return presence ? presence.isOnline : false;
      }).length
    : 0;

  const handleOpenSync = () => {
    if (onOpenSyncModal) {
      onOpenSyncModal();
    } else {
      setInternalSyncOpen(true);
    }
  };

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

  const navItemMap: Record<string, { label: string; icon: React.ElementType; badge: any; attention?: boolean }> = {
    home: { label: t('nav_home') || _t('الرئيسية', 'Home', 'Startseite'), icon: Home, badge: null },
    schedule: { label: t('nav_schedule') || _t('المواعيد', 'Schedule', 'Termine'), icon: Calendar, badge: countScheduleBadgeLessons(lessons, formatLocalDate()) || null },
    students: { label: t('nav_students') || _t('الطلاب', 'Students', 'Schüler'), icon: Users, badge: activeStudentsCount > 0 ? `${activeStudentsCount}` : null },
    parentPortal: { label: _t('بوابة أولياء الأمور', 'Parent Portal', 'Elternportal'), icon: ShieldCheck, badge: null },
    payments: { label: t('nav_payments') || _t('المالية', 'Payments', 'Zahlungen'), icon: Wallet, badge: unreadDueCount > 0 ? `${unreadDueCount}` : null, attention: unreadDueCount > 0 },
    history: { label: t('nav_history') || _t('السجل', 'History', 'Verlauf'), icon: History, badge: null },
    reports: { label: t('nav_reports') || _t('التقارير', 'Reports', 'Berichte'), icon: BarChart2, badge: null },
    certificates: { label: t('nav_certificates') || _t('الشهادات', 'Certificates', 'Zertifikate'), icon: Award, badge: null },
    freeTime: { label: t('nav_free_time') || _t('الفراغ', 'Free Time', 'Freie Termine'), icon: Clock, badge: null },
    schoolSchedule: { label: _t('جدول المدرسة', 'School Schedule', 'Stundenplan'), icon: BookOpen, badge: null },
    hod: { label: _t('إدارة القسم (HOD Hub)', 'HOD Hub', 'Fachleiter Hub'), icon: Layers, badge: null },
    lernstudio: { label: 'Glück Lernstudio 🇩🇪', icon: Gamepad2, badge: _t('جديد', 'NEW', 'NEU') },
    grainRecordings: { label: _t('تسجيلات الحصص (Grain)', 'Grain Recordings', 'Grain-Aufzeichnungen'), icon: Video, badge: null },
    worship: { label: _t('العبادة', 'Worship', 'Gebet'), icon: MoonStar, badge: null },
    settings: { label: t('nav_settings') || _t('الإعدادات', 'Settings', 'Einstellungen'), icon: Settings, badge: pendingUpdate ? '1' : null, attention: !!pendingUpdate },
  };

  const sortedNavItems = navOrder.filter(id => id !== 'freeTime' || !isRedundantScreenHidden('free_time')).map(id => ({ id, ...(navItemMap[id] || navItemMap['home']) }));

  return (
    <>
      <aside className={`h-full bg-surface dark:bg-background border-e border-surface-border/70 dark:border-surface-border flex flex-col justify-between select-none shrink-0 z-30 transition-all duration-300 ease-in-out ${isMinimized ? 'w-20' : 'w-64 xl:w-72'} min-h-0`}>
        {/* Brand Header */}
        <div className={`p-4 border-b border-surface-border/60 shrink-0 ${isMinimized ? 'flex flex-col items-center gap-3' : ''}`}>
          <div className={`flex items-center ${isMinimized ? 'flex-col gap-2 w-full justify-center' : 'justify-between gap-3'}`}>
            <div className="flex items-center gap-3 min-w-0">
              <TeacherCrestLogo size="sm" />
              {!isMinimized && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-black text-base tracking-tight text-text-main">Glück</span>
                    <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-primary/10 text-primary dark:bg-primary-soft">
                      OS
                    </span>
                  </div>
                  <p className="text-[11px] text-text-muted truncate font-medium">
                    {_t('لوحة مدرس الألماني', 'German Teacher Cockpit', 'Deutschlehrer Cockpit')}
                  </p>
                </div>
              )}
            </div>

            {/* Minimize Toggle Button */}
            <button
              onClick={toggleMinimize}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer shrink-0"
              aria-label={isMinimized ? _t('توسيع القائمة الجانبية', 'Expand Sidebar', 'Sidebar erweitern') : _t('تصغير القائمة الجانبية', 'Minimize Sidebar', 'Sidebar minimieren')}
              title={isMinimized ? _t('توسيع القائمة الجانبية', 'Expand Sidebar', 'Sidebar erweitern') : _t('تصغير القائمة الجانبية', 'Minimize Sidebar', 'Sidebar minimieren')}
            >
              {isMinimized ? <PanelLeftOpen className="w-4 h-4 text-primary" /> : <PanelLeftClose className="w-4 h-4 text-text-muted" />}
            </button>
          </div>

          {/* Teacher Profile Card */}
          {!isMinimized && (
            <div className="mt-3 p-2.5 rounded-xl bg-surface-hover/60 dark:bg-surface-border/30 border border-surface-border/50 flex items-center gap-2.5">
              <div className="relative shrink-0">
                <AvatarImage
                  name={profile.displayName}
                  avatarUrl={profile.avatarUrl || undefined}
                  alt={profile.displayName}
                  className="w-9 h-9 rounded-full object-cover ring-1 ring-surface-border"
                />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-surface" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-text-main truncate">
                  {profile.displayName || 'Deutschlehrer'}
                </p>
                <p className="text-[10px] text-text-muted truncate">
                  {profile.email || _t('بدون بريد', 'No email', 'Keine E-Mail')}
                </p>
              </div>
            </div>
          )}

          {isMinimized && (
            <div className="mt-2 relative">
              <AvatarImage
                name={profile.displayName}
                avatarUrl={profile.avatarUrl || undefined}
                alt={profile.displayName}
                className="w-10 h-10 rounded-full object-cover ring-2 ring-primary/40 mx-auto"
              />
              <span className="absolute bottom-0 right-3 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-surface" />
            </div>
          )}
        </div>

        {/* Navigation Menu */}
        <nav aria-label={_t('التنقل الرئيسي', 'Main navigation', 'Hauptnavigation')} className={`flex-1 min-h-0 py-3 overflow-y-auto space-y-1 ${isMinimized ? 'px-2' : 'px-3'}`}>
          {!isMinimized && (
            <div className="flex items-center justify-between px-3 py-1 mb-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-text-muted">
                {_t('القائمة الرئيسية', 'Main Menu', 'Hauptmenü')}
              </span>
              <button
                onClick={() => setIsCustomizeModalOpen(true)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center -my-2 rounded-lg text-text-muted hover:text-primary hover:bg-surface-hover transition-all cursor-pointer"
                aria-label={_t('ترتيب الأيقونات والصفحات', 'Rearrange Pages & Icons', 'Seiten & Icons anordnen')}
                title={_t('ترتيب الأيقونات والصفحات', 'Rearrange Pages & Icons', 'Seiten & Icons anordnen')}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {sortedNavItems.map(item => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as any)}
                aria-label={item.attention && item.badge ? `${item.label} (${item.badge})` : item.label}
                aria-current={isActive ? 'page' : undefined}
                title={item.label}
                className={`w-full flex items-center rounded-xl text-xs font-bold transition-all cursor-pointer relative group min-h-[44px] ${
                  isMinimized ? 'justify-center p-3' : 'justify-between px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-primary text-white shadow-xs shadow-primary/20'
                    : 'text-text-muted hover:text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40'
                }`}
              >
                <div className={`flex items-center min-w-0 flex-1 ${isMinimized ? 'justify-center' : 'gap-2.5'}`}>
                  <Icon className={`w-4 h-4 shrink-0 transition-colors ${isActive ? 'text-white' : 'text-primary'}`} />
                  {!isMinimized && <span className="min-w-0 flex-1 leading-tight break-words">{item.label}</span>}
                  {item.badge && !isMinimized && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : item.attention
                            ? 'bg-red-500 text-white'
                            : 'bg-surface-hover text-text-muted dark:bg-surface-border/80'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>

                {item.attention && isMinimized && (
                  <span aria-hidden="true" className={`absolute top-1 end-1 w-2.5 h-2.5 rounded-full ring-2 ring-surface ${isActive ? 'bg-white' : 'bg-red-500'}`} />
                )}
              </button>
            );
          })}

        </nav>

        {/* Footer Controls */}
        <div className={`p-3 border-t border-surface-border/60 bg-surface-hover/30 space-y-2 min-h-0 overflow-y-auto ${isMinimized ? 'flex flex-col items-center' : ''}`}>
          {/* Quick actions: always visible (live-browser 2026-12-22:
              buried at the end of the scrolling nav, cut at 959px). */}
          {!isMinimized && (
            <>
              <div className="text-[10px] uppercase font-bold tracking-wider text-text-muted px-1">
                {_t('إجراءات سريعة', 'Quick Actions', 'Schnellaktionen')}
              </div>

              <div className="grid grid-cols-2 gap-1">
                <button
                  onClick={() => setIsStartLessonNowModalOpen(true)}
                  className="min-h-[44px] flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-bold bg-primary-soft text-primary border border-primary-border/60 hover:bg-primary-soft/80 transition-all cursor-pointer text-start"
                >
                  <Zap className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="leading-tight break-words min-w-0">{t('start_lesson_now') || _t('ابدأ حصة الآن', 'Start lesson now', 'Blitz-Start')}</span>
                </button>

                <button
                  onClick={() => setIsAddQuickLessonModalOpen(true)}
                  className="min-h-[44px] flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-bold text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer text-start"
                >
                  <Plus className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="leading-tight break-words min-w-0">{t('add_quick_lesson') || _t('حصة سريعة', 'Quick lesson', 'Schnell-Lektion')}</span>
                </button>

                <button
                  onClick={() => setIsAddStudentModalOpen(true)}
                  className="min-h-[44px] flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-bold text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer text-start"
                >
                  <UserPlus className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="leading-tight break-words min-w-0">{t('students_add_student') || _t('إضافة طالب', 'Add student', 'Schüler anlegen')}</span>
                </button>

                <button
                  onClick={() => setIsAddGroupModalOpen(true)}
                  className="min-h-[44px] flex items-center gap-1.5 px-2 py-1.5 rounded-xl text-[11px] font-bold text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer text-start"
                >
                  <Layers className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="leading-tight break-words min-w-0">{t('students_add_group') || _t('إضافة مجموعة', 'Add group', 'Gruppe anlegen')}</span>
                </button>
              </div>
            </>
          )}
          {isMinimized && (
            <div className="flex flex-col gap-1 w-full" aria-label={_t('إجراءات سريعة', 'Quick Actions', 'Schnellaktionen')}>
              <button onClick={() => setIsStartLessonNowModalOpen(true)} aria-label={t('start_lesson_now') || _t('ابدأ حصة الآن', 'Start lesson now', 'Blitz-Start')} title={t('start_lesson_now') || _t('ابدأ حصة الآن', 'Start lesson now', 'Blitz-Start')} className="min-h-[44px] w-full flex items-center justify-center rounded-xl bg-primary-soft text-primary border border-primary-border/60 hover:bg-primary-soft/80 transition-all cursor-pointer"><Zap className="w-4 h-4" /></button>
              <button onClick={() => setIsAddQuickLessonModalOpen(true)} aria-label={t('add_quick_lesson') || _t('حصة سريعة', 'Quick lesson', 'Schnell-Lektion')} title={t('add_quick_lesson') || _t('حصة سريعة', 'Quick lesson', 'Schnell-Lektion')} className="min-h-[44px] w-full flex items-center justify-center rounded-xl text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer"><Plus className="w-4 h-4 text-primary" /></button>
              <button onClick={() => setIsAddStudentModalOpen(true)} aria-label={t('students_add_student') || _t('إضافة طالب', 'Add student', 'Schüler anlegen')} title={t('students_add_student') || _t('إضافة طالب', 'Add student', 'Schüler anlegen')} className="min-h-[44px] w-full flex items-center justify-center rounded-xl text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer"><UserPlus className="w-4 h-4 text-primary" /></button>
              <button onClick={() => setIsAddGroupModalOpen(true)} aria-label={t('students_add_group') || _t('إضافة مجموعة', 'Add group', 'Gruppe anlegen')} title={t('students_add_group') || _t('إضافة مجموعة', 'Add group', 'Gruppe anlegen')} className="min-h-[44px] w-full flex items-center justify-center rounded-xl text-text-main hover:bg-surface-hover/80 dark:hover:bg-surface-border/40 transition-all cursor-pointer"><Layers className="w-4 h-4 text-primary" /></button>
            </div>
          )}
          {/* Search button with Ctrl+K shortcut badge */}
          {!isRedundantScreenHidden('global_search') && (
          <button
            onClick={() => setIsGlobalSearchOpen(true)}
            aria-label={t('search') || _t('بحث', 'Search', 'Suchen')}
            title={isMinimized ? (t('search') || _t('بحث…', 'Search…', 'Suchen…')) : undefined}
            className={`flex items-center rounded-xl text-xs font-medium text-text-muted bg-surface dark:bg-background border border-surface-border/80 hover:border-primary/40 transition-all cursor-pointer ${
              isMinimized ? 'min-h-[44px] p-2.5 justify-center w-full' : 'min-h-[44px] w-full justify-between px-3 py-2'
            }`}
          >
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-text-muted shrink-0" />
              {!isMinimized && <span>{t('search') || _t('بحث…', 'Search…', 'Suchen…')}</span>}
            </div>
            {!isMinimized && (
              <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-surface-border/50 text-text-muted">
                ⌘K
              </kbd>
            )}
          </button>
          )}

          {/* Bottom utility row */}
          <div className={`flex items-center pt-1 ${isMinimized ? 'flex-col gap-2 w-full justify-center' : 'justify-between'}`}>
            {isSyncReady && syncState && (
              <SyncHeaderButton
                status={onlineCount > 0 ? 'online' : 'offline'}
                connectedCount={onlineCount}
                onClick={handleOpenSync}
              />
            )}

            <button
              onClick={toggleTheme}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-2 rounded-xl hover:bg-surface-hover text-text-muted hover:text-text-main transition-colors cursor-pointer"
              aria-label={_t('تبديل المظهر', 'Toggle theme', 'Design wechseln')}
              title={theme === 'amoled' ? 'AMOLED' : theme === 'dark' ? _t('داكن', 'Dark', 'Dunkel') : theme === 'tinted' ? _t('ملوّن', 'Tinted', 'Getönt') : _t('فاتح', 'Light', 'Hell')}
            >
              {theme === 'amoled' ? (
                <Zap className="w-4 h-4 text-primary animate-pulse" />
              ) : theme === 'dark' ? (
                <Moon className="w-4 h-4 text-primary" />
              ) : theme === 'tinted' ? (
                <Sparkles className="w-4 h-4 text-primary" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Customize Navigation Order Modal */}
      {isCustomizeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs" onClick={() => setIsCustomizeModalOpen(false)}>
          <div role="dialog" aria-modal="true" aria-label={_t('ترتيب القائمة والصفحات', 'Rearrange Menu & Pages', 'Menü & Seiten anordnen')} onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-surface dark:bg-background border border-surface-border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]">
            <div className="p-4 border-b border-surface-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-primary" />
                <h3 className="text-sm font-black text-text-main">
                  {_t('ترتيب القائمة والصفحات', 'Rearrange Menu & Pages', 'Menü & Seiten anordnen')}
                </h3>
              </div>
              <button
                onClick={() => setIsCustomizeModalOpen(false)}
                aria-label={_t('إغلاق', 'Close', 'Schließen')}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center -my-2 rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              <p className="text-xs text-text-muted mb-3">
                {_t('استخدم أزرار السهم لنقل الصفحات لأعلى أو لأسفل حسب تفضيلك الشخصي.', 'Use the up and down arrows to rearrange pages according to your workflow.', 'Verwende die Pfeiltasten, um Seiten nach deinen Wünschen anzuordnen.')}
              </p>

              {navOrder.map((id, index) => {
                const item = navItemMap[id];
                if (!item) return null;
                const Icon = item.icon;
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-surface-hover/50 border border-surface-border/60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-[11px] font-mono text-text-muted text-center">{index + 1}</span>
                      <Icon className="w-4 h-4 text-primary shrink-0" />
                      <span className="text-xs font-bold text-text-main truncate">{item.label}</span>
                    </div>

                    <div className="flex items-center gap-1">
                      {/* Pass7 P3-2: aria-disabled + moveNavItem edge guard
                          (never `disabled` — moving to an edge disabled the
                          focused arrow and dropped focus); 44px targets. */}
                      <button
                        type="button"
                        onClick={() => moveNavItem(index, 'up')}
                        aria-disabled={index === 0}
                        aria-label={_t('نقل لأعلى', 'Move up', 'Nach oben')}
                        className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-surface border border-surface-border text-text-muted hover:text-text-main transition-all ${index === 0 ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                        title={_t('نقل لأعلى', 'Move up', 'Nach oben')}
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveNavItem(index, 'down')}
                        aria-disabled={index === navOrder.length - 1}
                        aria-label={_t('نقل لأسفل', 'Move down', 'Nach unten')}
                        className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-surface border border-surface-border text-text-muted hover:text-text-main transition-all ${index === navOrder.length - 1 ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                        title={_t('نقل لأسفل', 'Move down', 'Nach unten')}
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-4 border-t border-surface-border flex items-center justify-between bg-surface-hover/30">
              <button
                onClick={resetNavOrder}
                className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface-hover transition-all cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{_t('إعادة ضبط الافتراضي', 'Reset Default', 'Standard zurücksetzen')}</span>
              </button>
              <button
                onClick={() => setIsCustomizeModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-primary text-white shadow-md shadow-primary/20 hover:bg-primary-hover transition-all cursor-pointer"
              >
                {_t('تم', 'Done', 'Fertig')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Internal Sync Center Modal if opened via sidebar */}
      {!onOpenSyncModal && internalSyncOpen && isSyncReady && syncState && (
        <SyncCenterModal
          isOpen={internalSyncOpen}
          onClose={() => setInternalSyncOpen(false)}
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
