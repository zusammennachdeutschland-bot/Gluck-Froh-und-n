import { App as CapacitorApp } from '@capacitor/app';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { PullToRefresh } from './components/PullToRefresh';
import { TodaysProgressTimeline } from './components/TodaysProgressTimeline';
import { DailyStats } from './components/DailyStats';
import { PaymentAlertsCard } from './components/PaymentAlertsCard';
import { HomeworkFollowUpWidget } from './components/HomeworkFollowUpWidget';
import { TomorrowsLessonsWidget } from './components/TomorrowsLessonsWidget';
import { AvailableTodayWidget } from './components/AvailableTodayWidget';

import { SmartDailySummaryWidget } from './components/SmartDailySummaryWidget';
import { QuickTodoWidget } from './components/QuickTodoWidget';
import { InspirationCardWidget } from './components/InspirationCardWidget';
import { SchoolTodayCard } from './components/SchoolTodayCard';
import { PrayerHomeCard } from './components/PrayerHomeCard';
import { initWorshipSync, isWorshipMasterEnabled, setWorshipMasterEnabled } from './services/worship/worshipSync';
const ScheduleView = React.lazy(() => import('./components/ScheduleView').then(m => ({ default: m.ScheduleView })));
const StudentsView = React.lazy(() => import('./components/StudentsView').then(m => ({ default: m.StudentsView })));
// Bundle D (2026-12-23): desktop chrome only renders at desktop
// widths — lazy it so phones never parse it (DesktopTopBar alone
// carried a 32 KB status-token table).
const DesktopSidebar = React.lazy(() => import('./components/desktop/DesktopSidebar').then(m => ({ default: m.DesktopSidebar })));
const DesktopTopBar = React.lazy(() => import('./components/desktop/DesktopTopBar').then(m => ({ default: m.DesktopTopBar })));
const DesktopDashboard = React.lazy(() => import('./components/desktop/DesktopDashboard').then(m => ({ default: m.DesktopDashboard })));
import { useDesktopShortcuts } from './hooks/useDesktopShortcuts';
import { useParentPortalSnapshotPublisher } from './hooks/useParentPortalSnapshotPublisher';
// Bundle D: MCP inbox host lazy-loads after first paint (see
// TeacherCommandHost) instead of sitting in the entry chunk.
const TeacherCommandHost = React.lazy(() => import('./components/TeacherCommandHost').then(m => ({ default: m.TeacherCommandHost })));
import type { TeacherCommandContext } from './shared/teacherCommands';
const ParentPortalManagementPage = React.lazy(() => import('./pages/ParentPortalManagementPage').then(m => ({ default: m.ParentPortalManagementPage })));

const FinanceView = React.lazy(() => import('./components/finance/FinanceView').then(m => ({ default: m.FinanceView })));
// Code-split heavy screens out of the first bundle: they load on demand
// behind the existing <React.Suspense> boundaries below.
const ReportsView = React.lazy(() => import('./components/ReportsView').then(m => ({ default: m.ReportsView })));
const HodHubView = React.lazy(() => import('./components/HodHubView').then(m => ({ default: m.HodHubView })));
const LernstudioView = React.lazy(() => import('./shared/components/LernstudioView').then(m => ({ default: m.LernstudioView })));
const GrainRecordingsLibraryView = React.lazy(() => import('./components/GrainRecordingsLibraryView').then(m => ({ default: m.GrainRecordingsLibraryView })));
const WorshipView = React.lazy(() => import('./components/WorshipView').then(m => ({ default: m.WorshipView })));
const AiAssistantView = React.lazy(() => import('./components/AiAssistantView').then(m => ({ default: m.AiAssistantView })));
const NotificationsModal = React.lazy(() => import('./components/NotificationsModal').then(m => ({ default: m.NotificationsModal })));
const SessionHistoryView = React.lazy(() => import('./components/SessionHistoryView').then(m => ({ default: m.SessionHistoryView })));
const SettingsView = React.lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
const FreeTimeSlotsView = React.lazy(() => import('./components/FreeTimeSlotsView').then(m => ({ default: m.FreeTimeSlotsView })));
const CertificateCenter = React.lazy(() => import('./components/certificates/CertificateCenter').then(m => ({ default: m.CertificateCenter })));
const SchoolScheduleView = React.lazy(() => import('./components/SchoolScheduleView').then(m => ({ default: m.SchoolScheduleView })));
const BackupModal = React.lazy(() => import('./components/BackupModal').then(m => ({ default: m.BackupModal })));
const AddFinanceTransactionModal = React.lazy(() => import('./components/finance/modals/AddFinanceTransactionModal').then(m => ({ default: m.AddFinanceTransactionModal })));

import { MotionConfig } from 'motion/react';
import { BottomNav, UiMountBoundary } from './components/BottomNav';
const LessonControlModal = React.lazy(() => import('./components/LessonControlModal').then(m => ({ default: m.LessonControlModal })));
const AddLessonModal = React.lazy(() => import('./components/AddLessonModal').then(m => ({ default: m.AddLessonModal })));
const AddQuickLessonModal = React.lazy(() => import('./components/AddQuickLessonModal').then(m => ({ default: m.AddQuickLessonModal })));
const AddStudentModal = React.lazy(() => import('./components/AddStudentModal').then(m => ({ default: m.AddStudentModal })));
const AddGroupModal = React.lazy(() => import('./components/AddGroupModal').then(m => ({ default: m.AddGroupModal })));
const StartLessonNowModal = React.lazy(() => import('./components/StartLessonNowModal').then(m => ({ default: m.StartLessonNowModal })));
const GlobalSearchModal = React.lazy(() => import('./components/GlobalSearchModal').then(m => ({ default: m.GlobalSearchModal })));
const RecentlyDeletedModal = React.lazy(() => import('./components/RecentlyDeletedModal').then(m => ({ default: m.RecentlyDeletedModal })));
const SetupWizard = React.lazy(() => import('./components/SetupWizard').then(m => ({ default: m.SetupWizard })));
const FloatingNetworkMonitor = React.lazy(() => import('./components/FloatingNetworkMonitor').then(m => ({ default: m.FloatingNetworkMonitor })));
import { LoadingScreen } from './components/LoadingScreen';

import { useLessonReminders } from './hooks/useLessonReminders';
import { useAutomatedDailyBackup } from './hooks/useAutomatedDailyBackup';
import { 
  setupNotificationActionListener, 
  initNotificationChannels, 
  getNotificationPermission, 
  requestNotificationPermission 
} from './services/notificationService';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Toast } from '@capacitor/toast';
// Bundle team E: calendarSyncService loads on demand (OAuth redirect
// check / deep-link callback / native auth restore), not in entry.
import { subscribeNativeCalendarAuthProcessRestored } from './shared/googleCredentialAuthPlugin';
import { requestBackStep, getDismissableOverlays, getTopmostDismissableOverlay, overlayInHiddenBranch } from './shared/backNavigation';
import {
  initialKeptAliveTabs,
  updateKeptAliveTabs,
  silenceHiddenTabMedia,
  restoreShownTabMedia,
} from './shared/tabKeepAlive';
import {
  deferUntilPagesClosed,
  holdDeferredSingleton,
  releaseDeferredSingleton,
  goToTabWhenPagesClosed as deferTabSwitch,
} from './shared/deferredTabSwitch';
import { AppUpdateBanner } from './components/AppUpdateBanner';
// Bundle D: the banner was the ONLY static importer of otaUpdate
// (259 KB source incl. a 142 KB regex line); main.tsx already
// dynamic-imports otaUpdate for init. Lazy banner = otaUpdate leaves
// the entry chunk and loads with the same async chunk as init.
const OtaApprovalBanner = React.lazy(() => import('./components/OtaApprovalBanner').then(m => ({ default: m.OtaApprovalBanner })));
// Bundle D: checkForAppUpdate dynamic-imported in runCheck below (appUpdate leaves entry).
import { getRuntimeAppInfo } from './shared/appVersion';
import {
  fireAppUpdateNotification,
  isUpdateAlertDismissed,
  markUpdateCheckErrored,
  markUpdateCheckRan,
  requestOpenUpdater,
  setPendingUpdateAlert,
  shouldRunUpdateCheck
} from './shared/appUpdateAlert';
import { inAppConfirm } from './shared/inAppDialog';
import { LocalNotifications } from '@capacitor/local-notifications';

/** Tabs App.tsx can render (keep-alive candidates). Legacy
 * 'finance'/'assistant' activeTab values render nothing, as before. */
const KNOWN_TAB_IDS: readonly string[] = [
  'home', 'schedule', 'students', 'parentPortal', 'history', 'payments',
  'reports', 'settings', 'worship', 'freeTime', 'certificates',
  'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings',
];

function MainApp() {
  // S8-15: mount ONE layout tree chosen by matchMedia — both trees used
  // to mount (CSS hid one), doubling effects and letting the hidden
  // SettingsView consume the deep-link category.
  const [isDesktopLayout, setIsDesktopLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktopLayout(e.matches);
    setIsDesktopLayout(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  useLessonReminders();
  useAutomatedDailyBackup();
  useDesktopShortcuts();
  useParentPortalSnapshotPublisher();
  // Hang hunt 2026-12-22: Boody's chunk is ~1.6 MB (aiAssistant +
  // GSAP). Mounting it in the first commit made the WebView parse it
  // while Abdo's first taps queued behind it. Mount on idle (3 s
  // cap) instead: the peek appears moments after boot, first taps
  // stay responsive, background checks/badge start then as before.
  // Home-overlap hunt 2026-12-23: idle can fire in the first gap
  // right after the home commit — i.e. mid tab-switch entrance,
  // while the whole scroll content is one transformed layer — and
  // the chunk parse then stalls that layer's repaint (first video
  // frame: stats/monthly cards painted over the prayer-card area,
  // settling once the layer repaints / on scroll). Hold a 700 ms
  // floor so the entrance and first paint finish before Boody's
  // chunk is even requested; idle still decides after that.
  const [boodyMounted, setBoodyMounted] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const mount = () => { if (!cancelled) setBoodyMounted(true); };
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    let idleId: number | undefined;
    let timer: number | undefined;
    // Home long-task fix 2026-12-23 + hang hunt 2026-12-24: the old
    // 3 s idle cap FORCED Boody's ~1.25 MB chunk parse+mount at
    // ~3.7 s even mid-navigation (idle callbacks only wait while
    // busy — exactly when a parse hurts). Hang raised the cap to
    // 10 s; shrink raised it further: wait for real idle, 30 s cap
    // only so the peek/badge eventually appear on a busy page. When
    // idle he mounts immediately as before.
    timer = window.setTimeout(() => {
      if (cancelled) return;
      if (typeof ric === 'function') idleId = ric(mount, { timeout: 30000 });
      else timer = window.setTimeout(mount, 500);
    }, 700);
    return () => {
      cancelled = true;
      if (idleId !== undefined) (window as any).cancelIdleCallback?.(idleId);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  const { 
    activeTab, setActiveTab, 
    lessons, openLessonControl,
    isControlModalOpen, closeLessonControl,
    isAddLessonModalOpen, setIsAddLessonModalOpen,
    isAddQuickLessonModalOpen, setIsAddQuickLessonModalOpen,
    isStartLessonNowModalOpen, setIsStartLessonNowModalOpen,
    isAddStudentModalOpen, setIsAddStudentModalOpen,
    isAddGroupModalOpen, setIsAddGroupModalOpen,
    isBackupModalOpen, setIsBackupModalOpen,
    isGlobalSearchOpen, setIsGlobalSearchOpen,
    isRecentlyDeletedModalOpen, setIsRecentlyDeletedModalOpen,
    refreshCalendarAndDashboard,
    syncAllPeers,
    t,
    language,
    activeAlarmLesson,
    dismissLessonAlarm,
    snoozeLessonAlarm,
    notificationSettings,
    theme,
    lernstudioSets,
    saveLernstudioSet,
    deleteLernstudioSet,
    groups,
    profile,
    triggerToast,
    todos,
    updateTodo,
    activeLessonSession
  } = useApp();

  // Teacher command inbox (MCP write path): subscribes to the teacher's
  // pending commands in Firestore and shows ONE confirmation card at a
  // time. Nothing executes without the teacher tapping approve in the
  // card — see src/services/teacherCommandListener.ts.
  const appContextValue = useApp();
  const teacherCommandContext = useMemo<TeacherCommandContext>(() => ({
    students: appContextValue.students,
    groups: appContextValue.groups,
    lessons: appContextValue.lessons,
    payments: appContextValue.payments,
    addStudent: appContextValue.addStudent,
    updateStudent: appContextValue.updateStudent,
    moveStudent: appContextValue.moveStudent,
    addGroup: appContextValue.addGroup,
    updateGroup: appContextValue.updateGroup,
    addLesson: appContextValue.addLesson,
    updateLesson: appContextValue.updateLesson,
    cancelLesson: appContextValue.cancelLesson,
    deleteLesson: appContextValue.deleteLesson,
    getFullLessonsSnapshot: appContextValue.getFullLessonsSnapshot,
    certificates: appContextValue.certificates,
    deleteFutureGroupLessons: appContextValue.deleteFutureGroupLessons,
    generateGroupScheduleLessons: appContextValue.generateGroupScheduleLessons,
    recordPayment: appContextValue.recordPayment,
    addPaymentRecord: appContextValue.addPaymentRecord,
    markCyclePaymentPaid: appContextValue.markCyclePaymentPaid,
    updateFullPaymentsStorage: appContextValue.updateFullPaymentsStorage,
    addCertificate: appContextValue.addCertificate,
    setLessonSessionNumberAnchor: appContextValue.setLessonSessionNumberAnchor,
    app: appContextValue,
  }), [appContextValue]);

  // Review20 pass2 P3 + pass4 P2-2/P3-3: a notification/widget tap
  // must not switch the tab UNDER an open drill-in page. Shared
  // one-observer/latest-slot mechanism (also used by Alt+1..8 and
  // global search) in src/shared/deferredTabSwitch.ts.
  const goToTabWhenPagesClosed = useCallback((tab: string) => {
    deferTabSwitch(tab, setActiveTab as (t: string) => void);
  }, [setActiveTab]);

  // Mobile12 shell P2 (army30 #1): all tabs share ONE scroll container,
  // so switching tabs carried the previous tab's scroll depth into the
  // new tab (dock/drawer/sidebar alike) and returning landed wherever
  // the other tab left off. Every tab change now lands at the top —
  // the same rule the Android-Back-to-Home path already applied.
  // First mount is exempt (nothing to reset; boot restore untouched).
  const prevActiveTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevActiveTabRef.current === activeTab) return;
    prevActiveTabRef.current = activeTab;
    scrollMainToTop();
  }, [activeTab]);

  // Tab keep-alive (2026-12-23, Abdo: every page loads separately
  // long every entry): visited tabs stay mounted under
  // <Activity mode="hidden"> instead of unmounting on switch, so
  // re-entry reuses state + memoised dues/projections/lists instead
  // of remounting and recomputing the whole page. Bounded LRU with
  // Home pinned — see src/shared/tabKeepAlive.ts. Adjust-state-
  // during-render so a first-visited tab mounts in the same commit
  // that shows it (no blank frame, no extra render pass visible).
  const [keptAliveTabs, setKeptAliveTabs] = useState(() =>
    initialKeptAliveTabs(KNOWN_TAB_IDS.includes(activeTab) ? activeTab : 'home'));
  const nextKeptAliveTabs = updateKeptAliveTabs(keptAliveTabs, activeTab, KNOWN_TAB_IDS);
  if (nextKeptAliveTabs !== keptAliveTabs) setKeptAliveTabs(nextKeptAliveTabs);

  // display:none does not pause media: silence <video>/<audio> and
  // blank embed iframes (Grain YouTube player) in hidden kept tabs,
  // restore the embed when its tab shows again. Parity with the old
  // unmount, which killed both.
  const prevMediaTabRef = useRef<string | null>(null);
  useEffect(() => {
    try {
      // Hang hunt 2026-12-24: this scanned EVERY kept-alive tree
      // (up to 5 full pages) with querySelectorAll('video, audio') +
      // ('iframe') on every tab switch. Only the tab that just hid
      // and the tab that just showed can change media state.
      const prev = prevMediaTabRef.current;
      prevMediaTabRef.current = activeTab;
      if (prev && prev !== activeTab) {
        const prevEl = document.querySelector(`[data-kept-alive-tab="${prev}"]`);
        if (prevEl) silenceHiddenTabMedia(prevEl);
      }
      const activeEl = document.querySelector(`[data-kept-alive-tab="${activeTab}"]`);
      if (activeEl) restoreShownTabMedia(activeEl);
    } catch { /* best-effort: never break a tab switch */ }
  }, [activeTab, keptAliveTabs]);

  // Review20 pass8 P2-1: an EXTERNAL open (lesson notification tap,
  // widget glueck://lesson/… / active_lesson / quick_*, add-*
  // deep links) mounts inside #root. While a body-portal page
  // (dispatch queue / homework follow-up) is open, #root is the
  // hidden background branch — the lesson/quick-transaction mounted
  // invisibly, stole focus/Tab into the hidden branch, and the
  // first Android Back closed the unseen page instead of the
  // visible one. Route every external open through the same
  // defer-until-pages-closed slot as tab switches: it opens
  // visibly the moment the last page closes, and Back meanwhile
  // steps the visible page. Internal opens (tapping a lesson in a
  // list) are untouched — they stack visibly over their origin.
  const openLessonWhenPagesClosed = useCallback(
    (lesson: Parameters<typeof openLessonControl>[0]) => {
      // Pass11 P3-1: selectedLesson is a singleton — a second
      // distinct lesson tap waits until the first lesson closes.
      deferUntilPagesClosed(() => openLessonControl(lesson),
        { kind: `lesson:${lesson.id}`, singleton: 'lesson' });
    },
    [openLessonControl],
  );

  // Pass11 P3-1: hold the 'lesson' singleton while ANY lesson
  // control is open (queued tap or opened by hand, so a queued
  // tap never overwrites it); closing reveals the next queued tap.
  useEffect(() => {
    if (isControlModalOpen) holdDeferredSingleton('lesson');
    else releaseDeferredSingleton('lesson');
  }, [isControlModalOpen]);

  // App-update alert (2026-12-01, Abdo: "عايز البرنامج يبعت اشعار لو في
  // تحديث") — LOCAL teacher-only alert, reusing the existing
  // checkForAppUpdate (GitHub releases). Runs on app start and whenever
  // the app returns to the foreground, throttled to at most once every
  // 5 minutes (2026-12-02: check on every app open). When a
  // newer build exists it shows the Home banner (AppUpdateBanner) + a
  // Settings badge and fires one Android local notification per version.
  // Tapping the notification opens Settings → About & Version. Never
  // throws, never blocks the app.
  useEffect(() => {
    let cancelled = false;
    // P2-10 (review 2026-12-02): no parallel checks — two quick foreground
    // returns before the first getRuntimeAppInfo() finishes used to run
    // two checks at once. The in-flight call's result still applies, so
    // skipping the second loses nothing.
    let checkInFlight = false;
    let stateListener: any = null;
    let notifListener: any = null;

    const runCheck = async () => {
      if (checkInFlight) return;
      checkInFlight = true;
      try {
        const info = await getRuntimeAppInfo();
        if (cancelled || !info.isNative) return;
        const currentBuild = Number.parseInt(info.build, 10);
        if (!Number.isFinite(currentBuild)) return;
        if (!shouldRunUpdateCheck()) return;
        const { checkForAppUpdate } = await import('./shared/appUpdate');
        const result = await checkForAppUpdate(currentBuild);
        if (cancelled) return;
        if (result.status === 'update-available') {
          // P2-10: the 5-minute throttle is consumed ONLY by a successful
          // check — marking it ran BEFORE the check meant a failed
          // (offline) check burned the whole window.
          markUpdateCheckRan();
          const latest = result.latest;
          if (!isUpdateAlertDismissed(latest.versionCode)) {
            setPendingUpdateAlert(latest);
            await fireAppUpdateNotification(latest);
          }
        } else if (result.status === 'up-to-date') {
          markUpdateCheckRan();
          // He updated (or nothing new): clear any stale pending alert.
          setPendingUpdateAlert(null);
        } else {
          // 'error' / 'check-incomplete' (offline, GitHub unreachable,
          // or page cap hit without proof): leave pending as-is
          // and do NOT mark the check ran — the next check retries after
          // minutes.
          markUpdateCheckErrored();
        }
      } catch (err) {
        // A thrown check is a failed check too: same short retry, no
        // throttle burn.
        try {
          markUpdateCheckErrored();
        } catch {}
        console.warn('App-update background check notice:', err);
      } finally {
        checkInFlight = false;
      }
    };

    void runCheck();

    const setup = async () => {
      try {
        stateListener = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
          if (isActive) void runCheck();
        });
      } catch {}
      try {
        notifListener = await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          (action) => {
            const extra: any = action?.notification?.extra;
            // DISMISS_WORSHIP only silences the alert — it must never
            // navigate (extra.worship below would open the worship tab).
            if ((action as any)?.actionId === 'DISMISS_WORSHIP') return;
            if (extra?.openUpdater) {
              requestOpenUpdater();
              goToTabWhenPagesClosed('settings');
            }
            if (extra?.worship) {
              goToTabWhenPagesClosed('worship');
            }
          }
        );
      } catch {}
    };
    void setup();

    return () => {
      cancelled = true;
      try {
        if (stateListener && typeof stateListener.remove === 'function') stateListener.remove();
      } catch {}
      try {
        if (notifListener && typeof notifListener.then === 'function') {
          notifListener.then((l: any) => l.remove()).catch(() => {});
        } else if (notifListener && typeof notifListener.remove === 'function') {
          notifListener.remove();
        }
      } catch {}
    };
  }, []);

  useEffect(() => { initWorshipSync(); }, []);

  // Master notification switch governs worship too: give worshipSync the
  // immediate, storage-independent signal on every toggle. R23 R30: pass
  // the RAW value — `!== false` coerced a persisted/synced 'false'/'off'/0
  // to true before worshipSync's parser ever saw it, resurrecting adhan/
  // azkar alerts; undefined becomes null so the stored value decides.
  useEffect(() => {
    setWorshipMasterEnabled(notificationSettings?.masterEnabled ?? null);
  }, [notificationSettings?.masterEnabled]);

  // Ensure notification channels and system permissions are properly configured for outside-the-app alerts
  useEffect(() => {
    const timer = setTimeout(() => {
      const initAlarmPermissions = async () => {
        try {
          await initNotificationChannels(notificationSettings);
          const perm = await getNotificationPermission();
          // R23 R31: `!== false` read a persisted 'false'/'off'/0
          // master switch as ON and requested permission anyway.
          if (isWorshipMasterEnabled() && (perm === 'prompt' || perm === 'default')) {
            await requestNotificationPermission();
          }
        } catch (err) {
          console.warn('Initial notification permissions setup notice:', err);
        }
      };
      initAlarmPermissions();
    }, 1200);

    return () => clearTimeout(timer);
  }, [notificationSettings?.masterEnabled]);

  const [quickTransactionType, setQuickTransactionType] = useState<'income' | 'expense' | 'transfer' | null>(null);
  // Global notifications opener (Boody open_modal notifications): the
  // real notifications modal, not a home-tab landing.
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  useEffect(() => {
    const open = () => setIsNotificationsOpen(true);
    window.addEventListener('gluck-open-notifications', open);
    return () => window.removeEventListener('gluck-open-notifications', open);
  }, []);
  const [pendingLessonId, setPendingLessonId] = useState<string | null>(null);
  const pendingLessonAtRef = useRef(0);

  const openSettingsIntegrations = useCallback(() => {
    try {
      // Calendar OAuth return: integrations category, Zoom tab. ('grain'
      // pending now means the Grain tab — Recordings deep-link.)
      (window as any).__glueckPendingSettingsCategory = 'zoom';
    } catch {}
    // Pass3 P3-1: defer under an open drill-in page like worship.
    goToTabWhenPagesClosed('settings');
    try {
      window.dispatchEvent(new CustomEvent('glueck:open-integrations'));
    } catch {}
  }, [goToTabWhenPagesClosed]);

  // Process pending Web Firebase Calendar OAuth redirect results exactly once on startup,
  // and recover gracefully if Android recreated the process while native Google consent was open.
  useEffect(() => {
    let active = true;
    import('./services/calendarSyncService')
      .then((m) => m.processPendingWebCalendarRedirectResult())
      .then((res) => {
        if (!active || !res.handled) return;
        if (res.shouldOpenIntegrations) {
          openSettingsIntegrations();
        }
        if (res.message) {
          triggerToast(res.message);
        }
      })
      .catch(() => {});

    const unsubRestored = subscribeNativeCalendarAuthProcessRestored((evt) => {
      if (!active) return;
      openSettingsIntegrations();
      if (evt.status === 'approved') {
        import('./services/calendarSyncService')
          .then((m) => m.verifyOrSilentlyReauthorizeGoogleCalendar({ forceSilentCheck: true }))
          .then((res) => {
            if (!active) return;
            triggerToast(
              res.ok
                ? res.accountEmail
                  ? `Google Calendar connected (${res.accountEmail}).`
                  : 'Google Calendar connected.'
                : res.error || 'Please tap Reconnect Google Calendar to finish verification.'
            );
          })
          .catch(() => {});
      } else if (evt.status === 'cancelled') {
        triggerToast('Google Calendar authorization was cancelled.');
      } else {
        triggerToast(evt.reason || 'Google Calendar authorization did not finish. Please reconnect.');
      }
    });

    return () => {
      active = false;
      unsubRestored();
    };
  }, [openSettingsIntegrations, triggerToast]);

  // Deep Link handler
  // S8-112: glueck:// / ags19:// are BROWSABLE (the calendar OAuth
  // callback needs it), so ANY app/site can invoke them. The handler
  // therefore only (a) parses URLs anchored to our schemes — a foreign
  // URL merely containing "glueck://lesson/…" no longer matches —
  // (b) navigates / opens modals the teacher still has to act in, and
  // (c) asks for confirmation before the one state-changing action
  // (completing a todo from the widget).
  const handleDeepLink = useCallback((url: string) => {
    if (!url) return;
    // Never log query strings or fragments that could contain OAuth codes or tokens
    const safeUrlForLog = url.split('?')[0].split('#')[0];
    console.log('Handling deep link route:', safeUrlForLog);

    // Handle Google Calendar OAuth callbacks and Integrations deep links first (single-shot)
    // Bundle E: exact route pre-filter (mirrors calendarSyncService)
    // so only calendar/integrations links load that chunk; every
    // other deep link keeps its synchronous path below.
    try {
      const parsedDeepLink = new URL(url);
      const scheme = parsedDeepLink.protocol.replace(/:$/, '').toLowerCase();
      const normalizedRoute = `${parsedDeepLink.host}${parsedDeepLink.pathname}`.replace(/\/+$/, '').toLowerCase();
      if ((scheme === 'glueck' || scheme === 'ags19')
        && ['oauth/calendar/callback', 'oauth/google/callback', 'calendar/callback', 'integrations', 'settings/integrations'].includes(normalizedRoute)) {
        void import('./services/calendarSyncService')
          .then((m) => {
            const calendarCallback = m.handleCalendarOAuthDeepLinkCallback(url);
            if (calendarCallback.matched) {
              if (calendarCallback.shouldOpenIntegrations) {
                openSettingsIntegrations();
              }
              if (!calendarCallback.alreadyHandled && calendarCallback.message) {
                triggerToast(calendarCallback.message);
              }
            }
          })
          .catch(() => undefined);
        return;
      }
    } catch { /* not a URL — fall through to the handlers below */ }

    // 0. Homework links only from real http(s) URLs, never embedded in
    // a foreign scheme's payload.
    if (/^https?:\/\//i.test(url)) {
      const shortMatch = url.match(/(\/Herr-Abdul-rahman\/[^/?#]+(?:\?[^#]*)?)/i);
      if (shortMatch && shortMatch[1]) {
        window.location.href = shortMatch[1];
        return;
      }
      const longHwMatch = url.match(/(\/homework\/[^/?#]+(?:\?[^#]*)?)/i);
      if (longHwMatch && longHwMatch[1]) {
        window.location.href = longHwMatch[1];
        return;
      }
      return;
    }

    const schemeMatch = url.match(/^(?:glueck|ags19):\/\/([^?#]*)/i);
    if (!schemeMatch) return;
    const segments = schemeMatch[1].split('/').filter(Boolean).map((seg) => {
      try { return decodeURIComponent(seg); } catch { return seg; }
    });
    if (segments.length === 0) return;

    // 1. Lesson: glueck://lesson/{id}
    if (segments[0].toLowerCase() === 'lesson') {
      const lessonId = segments[1] || '';
      if (lessonId && lessonId !== 'null') {
        const targetLesson = lessons.find(l => l.id === lessonId);
        if (targetLesson) {
          openLessonWhenPagesClosed(targetLesson);
        } else {
          // R14-52: arm with a timestamp — a lesson that only appears
          // much later (sync/restore) must not pop open unexpectedly.
          pendingLessonAtRef.current = Date.now();
          setPendingLessonId(lessonId);
        }
      }
      return;
    }

    // 2. Actions: glueck://action/{action}[/...] or glueck://{action}
    const actionSegments =
      segments[0].toLowerCase() === 'action' ? segments.slice(1) : segments;
    const action = (actionSegments[0] || '').toLowerCase();
    if (!action) return;

    switch (action) {
      case 'payments':
      case 'quick_payment':
      case 'quick_student_payment':
        goToTabWhenPagesClosed('payments');
        break;
      case 'quick_income':
        deferUntilPagesClosed(() => setQuickTransactionType('income'), { kind: 'quick:income', singleton: 'quick' });
        break;
      case 'quick_expense':
        deferUntilPagesClosed(() => setQuickTransactionType('expense'), { kind: 'quick:expense', singleton: 'quick' });
        break;
      case 'quick_transfer':
        deferUntilPagesClosed(() => setQuickTransactionType('transfer'), { kind: 'quick:transfer', singleton: 'quick' });
        break;
      case 'schedule':
        goToTabWhenPagesClosed('schedule');
        break;
      case 'students':
      // S8-32: QuickActions widget "Nachricht" button.
      case 'message':
      case 'messages':
        goToTabWhenPagesClosed('students');
        break;
      case 'history':
        goToTabWhenPagesClosed('history');
        break;
      case 'reports':
        goToTabWhenPagesClosed('reports');
        break;
      case 'settings':
        goToTabWhenPagesClosed('settings');
        break;
      case 'worship':
        goToTabWhenPagesClosed('worship');
        break;
      case 'integrations':
        openSettingsIntegrations();
        break;
      case 'freetime':
      case 'free_time':
        goToTabWhenPagesClosed('freeTime');
        break;
      case 'home':
      case 'dashboard':
        goToTabWhenPagesClosed('home');
        break;
      // S8-32: CurrentLesson widget — open the running lesson, else
      // the schedule so the teacher can start one.
      case 'active_lesson': {
        const running = lessons.find(l => l.status === 'in_progress' && !l.deleted);
        if (running) {
          openLessonWhenPagesClosed(running);
        } else {
          goToTabWhenPagesClosed('schedule');
        }
        break;
      }
      case 'todos':
      case 'todo':
      case 'tasks': {
        // S8-32: Todo widget row = todos/complete/{id}. Completing is
        // state-changing and the link is externally invocable
        // (S8-112), so confirm first; plain todos just navigates.
        const todoId =
          actionSegments[1]?.toLowerCase() === 'complete' ? actionSegments[2] : '';
        const todo = todoId ? (todos || []).find(td => td.id === todoId && !td.deleted) : null;
        goToTabWhenPagesClosed('home');
        if (todo && !todo.completed) {
          void inAppConfirm(
            language === 'ar'
              ? `إكمال المهمة «${todo.text}»؟`
              : language === 'de'
                ? `Aufgabe „${todo.text}“ erledigen?`
                : `Complete task "${todo.text}"?`
          ).then((ok) => {
            if (ok) updateTodo(todo.id, { completed: true });
          });
        }
        break;
      }
      case 'quick_lesson':
      case 'add_quick_lesson':
        deferUntilPagesClosed(() => setIsAddQuickLessonModalOpen(true), { kind: 'add-quick-lesson' });
        break;
      case 'add_lesson':
        deferUntilPagesClosed(() => setIsAddLessonModalOpen(true), { kind: 'add-lesson' });
        break;
      case 'add_student':
        deferUntilPagesClosed(() => setIsAddStudentModalOpen(true), { kind: 'add-student' });
        break;
      case 'add_group':
        deferUntilPagesClosed(() => setIsAddGroupModalOpen(true), { kind: 'add-group' });
        break;
      case 'start_lesson':
        deferUntilPagesClosed(() => setIsStartLessonNowModalOpen(true), { kind: 'start-lesson' });
        break;
      default:
        // Unknown action: ignore (allowlist, S8-112).
        break;
    }
  }, [lessons, todos, updateTodo, language, openLessonWhenPagesClosed, openSettingsIntegrations, triggerToast, goToTabWhenPagesClosed, setIsAddLessonModalOpen, setIsAddQuickLessonModalOpen, setIsAddStudentModalOpen, setIsAddGroupModalOpen, setIsStartLessonNowModalOpen]);

  const handleDeepLinkRef = useRef(handleDeepLink);
  useEffect(() => {
    handleDeepLinkRef.current = handleDeepLink;
  }, [handleDeepLink]);

  // Check pending lesson once lessons load (R14-52: expires after 60s)
  useEffect(() => {
    if (!pendingLessonId) return;
    const expiresIn = 60000 - (Date.now() - pendingLessonAtRef.current);
    if (expiresIn <= 0) {
      setPendingLessonId(null);
      return;
    }
    if (lessons.length > 0) {
      const target = lessons.find(l => l.id === pendingLessonId);
      if (target) {
        openLessonWhenPagesClosed(target);
        setPendingLessonId(null);
        return;
      }
    }
    const timer = setTimeout(() => setPendingLessonId(null), expiresIn);
    return () => clearTimeout(timer);
  }, [pendingLessonId, lessons, openLessonWhenPagesClosed]);

  // Handle outside-the-app notification actions and clicks (Start lesson, Snooze, Dismiss)
  useEffect(() => {
    const unsub = setupNotificationActionListener(({ actionId, lessonId }) => {
      // Worship dismiss action: silence only, no navigation/lesson logic.
      if (actionId === 'DISMISS_WORSHIP') return;
      if (actionId === 'START_LESSON' || actionId === 'tap') {
        // R17-30: only a lesson notification dismisses a lesson alarm.
        // dismissLessonAlarm(undefined) cleared EVERY delivered lesson
        // alarm, so tapping an update/payment/daily-summary
        // notification wiped unread lesson alarms from the shade.
        if (lessonId) dismissLessonAlarm(lessonId);
        if (lessonId) {
          const target = lessons.find(l => l.id === lessonId);
          if (target) {
            openLessonWhenPagesClosed(target);
          }
        }
      } else if (actionId === 'SNOOZE_ALARM') {
        snoozeLessonAlarm(5, lessonId);
      } else if (actionId === 'DISMISS_ALARM') {
        if (lessonId) dismissLessonAlarm(lessonId); // R17-30: see above
      }
    });

    return () => {
      unsub();
    };
  }, [lessons, openLessonWhenPagesClosed, dismissLessonAlarm, snoozeLessonAlarm]);

  // Native Widget Deep-Link Router & Cold Start listener
  useEffect(() => {
    let urlListener: any = null;

    // Check cold-start launch URL
    CapacitorApp.getLaunchUrl()
      .then(launchUrl => {
        if (launchUrl && launchUrl.url) {
          handleDeepLinkRef.current(launchUrl.url);
        }
      })
      .catch(() => {});

    // Listen for runtime deep-links
    const setupUrlListener = async () => {
      urlListener = await CapacitorApp.addListener('appUrlOpen', (data: { url: string }) => {
        if (data?.url) {
          handleDeepLinkRef.current(data.url);
        }
      });
    };

    setupUrlListener();

    return () => {
      if (urlListener && typeof urlListener.then === 'function') {
        urlListener.then((l: any) => l.remove()).catch(() => {});
      } else if (urlListener && typeof urlListener.remove === 'function') {
        urlListener.remove();
      }
    };
  }, []);

  const appMountTimeRef = useRef<number>(Date.now());
  const lastBackPressRef = useRef<number>(0);

  const stateRef = useRef({
    activeTab,
    isGlobalSearchOpen,
    isRecentlyDeletedModalOpen,
    isControlModalOpen,
    isAddLessonModalOpen,
    isAddQuickLessonModalOpen,
    isStartLessonNowModalOpen,
    isAddStudentModalOpen,
    isAddGroupModalOpen,
    isBackupModalOpen,
    activeAlarmLesson
  });

  // Keep state reference up to date for back button handler to avoid stale closures
  useEffect(() => {
    stateRef.current = {
      activeTab,
      isGlobalSearchOpen,
      isRecentlyDeletedModalOpen,
      isControlModalOpen,
      isAddLessonModalOpen,
      isAddQuickLessonModalOpen,
      isStartLessonNowModalOpen,
      isAddStudentModalOpen,
      isAddGroupModalOpen,
      isBackupModalOpen,
      activeAlarmLesson
    };
  }, [
    activeTab,
    isGlobalSearchOpen,
    isRecentlyDeletedModalOpen,
    isControlModalOpen,
    isAddLessonModalOpen,
    isAddQuickLessonModalOpen,
    isStartLessonNowModalOpen,
    isAddStudentModalOpen,
    isAddGroupModalOpen,
    isBackupModalOpen,
    activeAlarmLesson
  ]);

  const callbacksRef = useRef({
    dismissLessonAlarm,
    closeLessonControl,
    setActiveTab,
    setIsGlobalSearchOpen,
    setIsRecentlyDeletedModalOpen,
    setIsAddLessonModalOpen,
    setIsAddQuickLessonModalOpen,
    setIsStartLessonNowModalOpen,
    setIsAddStudentModalOpen,
    setIsAddGroupModalOpen,
    setIsBackupModalOpen,
    language
  });

  useEffect(() => {
    callbacksRef.current = {
      dismissLessonAlarm,
      closeLessonControl,
      setActiveTab,
      setIsGlobalSearchOpen,
      setIsRecentlyDeletedModalOpen,
      setIsAddLessonModalOpen,
      setIsAddQuickLessonModalOpen,
      setIsStartLessonNowModalOpen,
      setIsAddStudentModalOpen,
      setIsAddGroupModalOpen,
      setIsBackupModalOpen,
      language
    };
  }, [
    dismissLessonAlarm,
    closeLessonControl,
    setActiveTab,
    setIsGlobalSearchOpen,
    setIsRecentlyDeletedModalOpen,
    setIsAddLessonModalOpen,
    setIsAddQuickLessonModalOpen,
    setIsStartLessonNowModalOpen,
    setIsAddStudentModalOpen,
    setIsAddGroupModalOpen,
    setIsBackupModalOpen,
    language
  ]);

  // Synchronize System Status Bar (Capacitor Android & Web Meta) with app theme
  useEffect(() => {
    const isDark = theme === 'dark' || theme === 'amoled';
    const bgColor = isDark ? '#000000' : '#FFFFFF';
    // Capacitor Style.Light = Dark text/icons for light backgrounds
    // Capacitor Style.Dark  = Light text/icons for dark backgrounds
    const targetStyle = isDark ? Style.Dark : Style.Light;

    if (Capacitor.isNativePlatform()) {
      try {
        StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
        StatusBar.setStyle({ style: targetStyle }).catch(() => {});
        StatusBar.setBackgroundColor({ color: bgColor }).catch(() => {});
      } catch (err) {
        console.warn('Capacitor StatusBar sync failed:', err);
      }
    }

    // Dynamic web meta tag sync
    try {
      const metas = document.querySelectorAll('meta[name="theme-color"]');
      if (metas.length > 0) {
        metas.forEach(meta => meta.setAttribute('content', bgColor));
      } else {
        const meta = document.createElement('meta');
        meta.name = 'theme-color';
        meta.id = 'theme-color-meta';
        meta.content = bgColor;
        document.head.appendChild(meta);
      }
      const metaApple = document.getElementById('status-bar-style-meta') || document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
      if (metaApple) {
        metaApple.setAttribute('content', isDark ? 'black-translucent' : 'default');
      }
    } catch {}
  }, [theme]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      const backButtonListener = CapacitorApp.addListener('backButton', () => {
        try {
          const now = Date.now();
          // S7-76: no blanket startup ignore — back must close modals /
          // step back immediately. Only the exit path below keeps a
          // short guard against synthetic launch events.

          const {
            activeTab: currentActiveTab,
            isGlobalSearchOpen: searchOpen,
            isRecentlyDeletedModalOpen: deletedOpen,
            isControlModalOpen: controlOpen,
            isAddLessonModalOpen: addLessonOpen,
            isAddQuickLessonModalOpen: addQuickOpen,
            isStartLessonNowModalOpen: startNowOpen,
            isAddStudentModalOpen: addStudentOpen,
            isAddGroupModalOpen: addGroupOpen,
            isBackupModalOpen: backupOpen,
            activeAlarmLesson: alarmActive
          } = stateRef.current;

          const cb = callbacksRef.current;

          if (alarmActive) {
            // R17-30: dismiss THIS alarm only, not every delivered one.
            cb.dismissLessonAlarm(alarmActive.id);
            return;
          }

          // A nested overlay (e.g. the parent-report share window on top of
          // the lesson report) must close on its own — closing the whole
          // lesson control modal would throw away the report underneath.
          // More than one fixed overlay means a nested one is open: dismiss
          // only the topmost and stay where we are.
          const dismissableOverlays = getDismissableOverlays(document);
          if (dismissableOverlays.length > 1) {
            if (dismissTopmostOverlay()) {
              return;
            }
          }

          // Drill-in pages (cards-to-pages): a modal inside the top page
          // (or a global dialog over it) dismisses first; otherwise the
          // top page itself steps back to its origin — before the named
          // globals below, so e.g. the parent-report page over the lesson
          // page closes alone instead of closeLessonControl() taking both.
          // The one overlay that does NOT pre-empt the page is an ancestor
          // STAY modal containing it (AI import page inside Add Group):
          // the page steps back into that modal first.
          // Keep-alive: a drill-in page inside a hidden kept tab is
          // not the visible top layer — Back must not step it (its
          // registration effect is already unmounted by <Activity>).
          const drillInPages = Array.from(
            document.querySelectorAll('[data-drill-in-page]'),
          ).filter((el) => !overlayInHiddenBranch(el));
          if (drillInPages.length > 0) {
            const topPage = drillInPages[drillInPages.length - 1];
            const soleOverlay = dismissableOverlays.length === 1 ? dismissableOverlays[0] : null;
            if (soleOverlay && !soleOverlay.contains(topPage)) {
              if (dismissTopmostOverlay()) {
                return;
              }
            }
            if (requestBackStep()) {
              return;
            }
          }

          if (searchOpen) {
            cb.setIsGlobalSearchOpen(false);
          } else if (deletedOpen) {
            cb.setIsRecentlyDeletedModalOpen(false);
          } else if (controlOpen) {
            cb.closeLessonControl();
          } else if (addLessonOpen) {
            cb.setIsAddLessonModalOpen(false);
          } else if (addQuickOpen) {
            cb.setIsAddQuickLessonModalOpen(false);
          } else if (startNowOpen) {
            cb.setIsStartLessonNowModalOpen(false);
          } else if (addStudentOpen) {
            cb.setIsAddStudentModalOpen(false);
          } else if (addGroupOpen) {
            cb.setIsAddGroupModalOpen(false);
          } else if (backupOpen) {
            cb.setIsBackupModalOpen(false);
          } else {
            // S7-69: a rendered modal/dialog overlay is topmost — close
            // it before stepping back inside the view underneath, or the
            // press navigates under a floating confirm. Overlays with no
            // dismiss path are excluded by getDismissableOverlays, so
            // this cannot swallow the press (F-P2-17).
            if (dismissTopmostOverlay()) {
              return;
            }

            // Inner screens (teach page, game modes, Settings category)
            // step back inside their own view — see backNavigation.ts.
            // If a view handled the press, do nothing more.
            if (requestBackStep()) {
              return;
            }

            if (currentActiveTab !== 'home') {
              cb.setActiveTab('home');
              // Land at the top of Home, not at the previous tab's scroll depth.
              scrollMainToTop();
            } else if (now - appMountTimeRef.current < 2000) {
              // Synthetic launch-event guard, exit path only (S7-76).
              return;
            } else {
              // Double tap within 2500ms (and minimum 400ms apart to filter instantaneous synthetic bursts) to minimize
              const delta = now - lastBackPressRef.current;
              if (delta >= 400 && delta < 2500) {
                lastBackPressRef.current = 0;
                CapacitorApp.minimizeApp().catch(() => {});
              } else {
                lastBackPressRef.current = now;
                Toast.show({
                  text: cb.language === 'ar' ? 'اضغط مرة أخرى للخروج من التطبيق' : cb.language === 'de' ? 'Erneut tippen zum Beenden' : 'Press back again to exit',
                  duration: 'short',
                  position: 'bottom'
                }).catch(() => {});
              }
            }
          }
        } catch (err) {
          console.warn('[Android BackButton Handler Error]:', err);
        }
      });

      return () => {
        backButtonListener.then((listener) => listener.remove()).catch(() => {});
      };
    }
  }, []);



  // One tab's content. Kept-alive tabs render through this once and
  // then stay mounted hidden (see keptAliveTabs above); only the
  // active tab is visible/interactive.
  const renderTabContent = (tab: string): React.ReactNode => {
    switch (tab) {
      case 'home':
        return isDesktopLayout ? <DesktopDashboard /> : (
          <>
            <UiMountBoundary label="prayer-card"><PrayerHomeCard /></UiMountBoundary>
            <InspirationCardWidget />
            <SchoolTodayCard />
            <HomeworkFollowUpWidget />
            <AppUpdateBanner />
            <TodaysProgressTimeline />
            <QuickTodoWidget />
            <TomorrowsLessonsWidget />
            <AvailableTodayWidget />
            <DailyStats />
            <PaymentAlertsCard />
            <SmartDailySummaryWidget />
          </>
        );
      case 'schedule': return <ScheduleView />;
      case 'students': return <StudentsView />;
      case 'parentPortal': return <ParentPortalManagementPage />;
      case 'history': return <SessionHistoryView />;
      case 'payments': return <FinanceView />;
      case 'reports': return <ReportsView />;
      case 'settings': return <SettingsView />;
      case 'worship': return <WorshipView />;
      case 'freeTime': return <FreeTimeSlotsView />;
      case 'certificates': return <CertificateCenter />;
      case 'schoolSchedule': return <SchoolScheduleView />;
      case 'hod': return <HodHubView />;
      case 'lernstudio':
        return (
          <LernstudioView
            sets={lernstudioSets || []}
            groups={groups || []}
            schoolName={profile?.displayNameAr || profile?.displayName || 'Glück'}
            teacherName={profile?.displayNameAr || profile?.nameAr || profile?.displayName || profile?.displayNameEn}
            onSaveSet={saveLernstudioSet}
            onDeleteSet={deleteLernstudioSet}
            language={language}
          />
        );
      case 'grainRecordings': return <GrainRecordingsLibraryView />;
      default: return null;
    }
  };

  return (
    <div className="min-h-[100dvh] bg-background text-text-main font-sans antialiased overflow-hidden">
      {/* ONE shell for both layouts: crossing the 768px breakpoint
          (rotate / resize / split-screen) only restyles the chrome —
          the tab view below keeps its tree position and key, so its
          local state (unsaved Settings edits, open profiles, filters,
          scroll) survives instead of remounting fresh. Home is the one
          exception: mobile widgets vs DesktopDashboard are different
          components by design. */}
      <div className={isDesktopLayout
        ? 'flex h-[100dvh] w-full bg-background overflow-hidden'
        : 'max-w-lg mx-auto bg-background h-[100dvh] shadow-2xl relative flex flex-col border-x border-surface-border/80 dark:border-surface-border'}>
        {isDesktopLayout ? <React.Suspense fallback={null}><DesktopSidebar /></React.Suspense> : <Header />}

        <div className="flex-1 flex flex-col h-full min-w-0 min-h-0 overflow-hidden bg-background">
          {isDesktopLayout ? <React.Suspense fallback={null}><DesktopTopBar /></React.Suspense> : null}

          <PullToRefresh
            disabled={isDesktopLayout || isControlModalOpen || isAddLessonModalOpen || isAddQuickLessonModalOpen || isStartLessonNowModalOpen || isAddStudentModalOpen || isAddGroupModalOpen || isBackupModalOpen || !!quickTransactionType}
            onRefresh={async () => {
              // Refresh EVERYTHING: lessons/dashboard, P2P sync+discovery,
              // homework cloud, OTA check; broadcast for portal snapshots,
              // recordings/Grain, finance and worship times to re-read.
              refreshCalendarAndDashboard();
              window.dispatchEvent(new CustomEvent('glueck-refresh-all'));
              window.dispatchEvent(new CustomEvent('glueck-homework-sync-updated'));
              const results = await Promise.allSettled([
                syncAllPeers(),
                import('./shared/homeworkStorageSync').then((m) => m.flushPendingHomeworkCloudWrites()),
                import('./shared/otaUpdate').then((m) => m.initOtaUpdates(true)),
              ]);
              refreshCalendarAndDashboard();
              window.dispatchEvent(new CustomEvent('glueck-refresh-all'));
              if (results.every((r) => r.status === 'rejected')) throw new Error('refresh failed');
            }}
            pullText={language === 'ar' ? 'اسحب للأسفل للتحديث والمزامنة...' : language === 'de' ? 'Zum Aktualisieren & Synchronisieren nach unten ziehen...' : 'Pull down to refresh & sync...'}
            releaseText={language === 'ar' ? 'اترك للتحديث والمزامنة الشاملة الآن' : language === 'de' ? 'Loslassen zum Aktualisieren & Synchronisieren' : 'Release to refresh & sync all'}
            refreshingText={language === 'ar' ? 'جارٍ تحديث ومزامنة البيانات مع الأجهزة...' : language === 'de' ? 'Daten werden aktualisiert & synchronisiert...' : 'Refreshing & syncing all devices...'}
            className={isDesktopLayout
              ? 'flex-1 p-4 md:p-6 overflow-x-hidden bg-slate-50/40 dark:bg-background'
              : 'flex-1 px-2.5 py-2.5 sm:p-3 md:p-4 pb-[calc(9rem+env(safe-area-inset-bottom,0px))] overflow-x-hidden'}
          >
            {/* Home-overlap hunt 2026-12-23: this wrapper used to run
                TWO transform+opacity entrances at once on the whole
                (multi-thousand-px) scroll content — motion fadeRise
                (JS spring, inline transform) AND .animate-tab-switch
                (CSS keyframes). CSS animations override the inline
                transform while they run, then end at 250 ms and hand
                the layer back to the spring mid-flight; on a hung
                main thread the spring stalls at hidden while the
                compositor finishes the CSS pass, so the layer
                repaints in pieces — first frame showed the
                stats/monthly cards over the prayer-card area, then
                it settled and scroll repainted it clean. ONE
                entrance now: the CSS one (compositor-driven, ends
                cleanly during a hang, reduced-motion kill-listed,
                no forwards fill — see index.css). The fixed OTA
                banner also moved OUT of this space-y wrapper: as a
                first child mounting async it gave the prayer card a
                space-y margin-top (10 px shift), and inside a
                transformed ancestor its `fixed` box was relative
                to the tall tab page during the entrance. */}
            {/* Tab keep-alive (2026-12-23): visited tabs stay mounted
                hidden under <Activity> (state + memoised computes
                survive, effects stop while hidden) instead of the old
                keyed remount-every-entry. The entrance class
                is applied only to the tab becoming active, so the CSS
                entrance replays on show without remounting anything.
                Hidden wrappers are inert + aria-hidden, which also
                makes overlayInHiddenBranch() exclude their modals /
                drill-in pages from Back/Escape/deferred-switch logic.
                Per-tab Suspense: a hidden tab still loading its chunk
                can no longer blank the visible one. */}
            <div className={isDesktopLayout ? 'max-w-[100rem] mx-auto w-full' : undefined}>
              {keptAliveTabs.mounted.map((tab) => {
                const isActiveTab = tab === activeTab;
                return (
                  <div
                    key={tab}
                    data-kept-alive-tab={tab}
                    hidden={!isActiveTab}
                    aria-hidden={!isActiveTab || undefined}
                    inert={!isActiveTab}
                    className={isActiveTab
                      ? 'space-y-2.5 sm:space-y-3 animate-tab-switch'
                      : 'space-y-2.5 sm:space-y-3'}
                  >
                    <React.Activity mode={isActiveTab ? 'visible' : 'hidden'}>
                      <React.Suspense fallback={<LoadingScreen />}>
                        {renderTabContent(tab)}
                      </React.Suspense>
                    </React.Activity>
                  </div>
                );
              })}
            </div>

            {/* Clearance spacer for the floating BottomNav (mobile) */}
            <div className={isDesktopLayout ? 'h-0 w-full pointer-events-none shrink-0' : 'h-2 mt-2.5 sm:mt-3 w-full pointer-events-none shrink-0'} aria-hidden="true" />
          </PullToRefresh>
          {/* OTA banner on BOTH layouts: wide native screens
              (tablet/landscape) never saw the pending update.
              Fixed — kept outside the animated space-y tab wrapper
              (see home-overlap note above). */}
          {activeTab === 'home' && <React.Suspense fallback={null}><OtaApprovalBanner /></React.Suspense>}
        </div>

        {boodyMounted && <UiMountBoundary label="boody"><React.Suspense fallback={null}><AiAssistantView /></React.Suspense></UiMountBoundary>}
        {isNotificationsOpen && <UiMountBoundary label="notifications"><React.Suspense fallback={null}><NotificationsModal onClose={() => setIsNotificationsOpen(false)} /></React.Suspense></UiMountBoundary>}
        {isDesktopLayout ? null : <UiMountBoundary label="bottom-nav"><BottomNav /></UiMountBoundary>}
      </div>

      {/* ================= SHARED GLOBAL MODALS & DIALOGS ================= */}
      <React.Suspense fallback={null}>
        {/* Hang hunt 2026-12-22: these lazy chunks parsed at boot
            although closed/inactive (GlobalSearch ~574 KB). Mount
            only when actually needed, like the other modals below;
            first open pays the chunk load, startup taps do not. */}
        {activeLessonSession && <FloatingNetworkMonitor />}
        {isControlModalOpen && <LessonControlModal />}
        {isAddLessonModalOpen && <AddLessonModal onClose={() => setIsAddLessonModalOpen(false)} />}
        {isAddQuickLessonModalOpen && <AddQuickLessonModal onClose={() => setIsAddQuickLessonModalOpen(false)} />}
        {isStartLessonNowModalOpen && <StartLessonNowModal onClose={() => setIsStartLessonNowModalOpen(false)} />}
        {isAddStudentModalOpen && <AddStudentModal onClose={() => setIsAddStudentModalOpen(false)} />}
        {isAddGroupModalOpen && <AddGroupModal onClose={() => setIsAddGroupModalOpen(false)} />}
        {isBackupModalOpen && <BackupModal onClose={() => setIsBackupModalOpen(false)} />}
        {isGlobalSearchOpen && <GlobalSearchModal />}
        {isRecentlyDeletedModalOpen && <RecentlyDeletedModal />}
        <TeacherCommandHost ctx={teacherCommandContext} />
        <SetupWizard />
        {quickTransactionType && (
          <AddFinanceTransactionModal
            type={quickTransactionType}
            onClose={() => {
              setQuickTransactionType(null);
              // Pass11 P3-1: reveal the next queued quick tap.
              releaseDeferredSingleton('quick');
            }}
          />
        )}
      </React.Suspense>
    </div>
  );
}


// Bundle D: migrationService dynamic-imported at idle below.
import { storage } from './services/storageService';
import { sanitizeInitialData, clearAllLocalDataAndReset, saveEmergencyBackup, ZOOM_STORAGE_KEYS } from './services/dataSanitizer';
import { mergeHodVisitMigration } from './utils/hodVisitMigration';
const HomeworkPlayerPage = React.lazy(() => import('./pages/HomeworkPlayerPage').then(m => ({ default: m.HomeworkPlayerPage })));
const ParentPortalPage = React.lazy(() => import('./pages/ParentPortalPage').then(m => ({ default: m.ParentPortalPage })));

function isHomeworkLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname || '/';
  const hash = (window.location.hash || '').replace(/^#/, '');
  const search = window.location.search || '';
  if (
    pathname.startsWith('/homework/') ||
    /(?:^|\/)Herr-Abdul-rahman(\/|$)/i.test(pathname) ||
    hash.startsWith('/homework/') ||
    /(?:^|\/)Herr-Abdul-rahman(\/|$)/i.test(hash)
  ) {
    return true;
  }
  if (search) {
    try {
      const params = new URLSearchParams(search);
      if (params.get('shortId')?.trim()) return true;
    } catch {
      // Ignore
    }
  }
  return false;
}

/**
 * Parent portal route: the token lives in the URL hash fragment
 * (#/parent/<token>) so it is never sent to the server in a request line.
 * A /parent/<token> pathname is accepted too, for completeness.
 */
function isParentPortalLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname || '/';
  const hash = (window.location.hash || '').replace(/^#/, '');
  if (hash.startsWith('/parent/') || pathname.startsWith('/parent/')) {
    return true;
  }
  return false;
}

// Dismiss only the topmost fixed overlay (the last dismissable `.fixed.inset-0`
// in DOM order) by clicking ITS OWN close button. S7-70: the old version
// also broadcast a synthetic Escape to window/document first — every
// stacked overlay with an Escape handler (e.g. group profile + student
// profile on top of it) closed on ONE back press. Escape is now sent
// only when the topmost overlay has no close button (the data-dismissable
// opt-in for Escape-only overlays; see backNavigation.ts). Returns true
// when a dismissable overlay was present. Loading screens are NOT counted
// (2026-11-30 P1-9 — counting one swallowed the press silently).
function dismissTopmostOverlay(): boolean {
  try {
    const topModal = getTopmostDismissableOverlay(document);
    if (!topModal) return false;
    const closeBtn = topModal.querySelector('button:has(svg.lucide-x), button[aria-label="Close"], button[title*="Close"], button[title*="Schließen"]') as HTMLButtonElement | null;
    if (closeBtn) {
      closeBtn.click();
    } else {
      const escapeEvent = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      // Review20 pass2 P1-1: dispatch on document, not window — the
      // inAppConfirm listener is on document (capture), and an event
      // dispatched on window never reaches document, so Back was
      // swallowed forever in front of a guarded page's confirm.
      // Bubbling still delivers it to window listeners afterwards.
      document.dispatchEvent(escapeEvent);
    }
    return true;
  } catch {
    return false;
  }
}

// The mobile tab content (PullToRefresh container) and the desktop <main>
// share one scroll container per layout whose scrollTop survives tab
// switches — going back to Home must land at the top of the page, not at
// the previous tab's scroll depth.
function scrollMainToTop(): void {
  try {
    window.scrollTo(0, 0);
    document.querySelectorAll('main, [data-app-scroll-container]').forEach((el) => {
      (el as HTMLElement).scrollTop = 0;
    });
  } catch {
    // Scroll reset is best-effort; never break back navigation.
  }
}

export default function App() {
  const [isHwRoute, setIsHwRoute] = useState<boolean>(() => isHomeworkLocation());
  const [isPortalRoute, setIsPortalRoute] = useState<boolean>(() => isParentPortalLocation());
  const [initialData, setInitialData] = useState<any>(null);
  const [loadError, setLoadError] = useState(false);
  const [errorDetails, setErrorDetails] = useState('');

  useEffect(() => {
    const syncRoute = () => {
      setIsHwRoute(isHomeworkLocation());
      setIsPortalRoute(isParentPortalLocation());
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('glueck-route-change', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('glueck-route-change', syncRoute);
    };
  }, []);

  const runDataLoader = useCallback(async (isMounted: boolean) => {
    try {
      // Area 9 (2026-12-22): ErrorBoundary repair hand-off. The
      // boundary already took an emergency backup; mount clean data
      // ONCE (same as the load-error screen's repair) instead of
      // re-loading the data that just crashed rendering. The flag
      // is consumed before mounting so it can never become a
      // permanent empty-data mode.
      let repairOnce = false;
      try {
        repairOnce = sessionStorage.getItem('dl_repair_empty_once_v1') === '1';
        if (repairOnce) sessionStorage.removeItem('dl_repair_empty_once_v1');
      } catch { repairOnce = false; }
      if (repairOnce) {
        if (isMounted) {
          setInitialData(sanitizeInitialData({}));
          setLoadError(false);
        }
        return;
      }
      // Boot-speed (2026-12-16): never hold the skeleton on migration.
      // storage.getItem falls back to the localStorage mirror, so the
      // data load below is correct before the copy finishes; migration
      // only moves copies into IndexedDB and runs in the background.
      // Hang hunt 2026-12-22: "background" still started in the same
      // tick as the 45-key boot load — its dynamic sent-marker scan
      // (hundreds of keys, an IndexedDB read each) competed with
      // hydration and Abdo's first taps. Run it on idle (5 s cap);
      // nothing at boot depends on the copies landing sooner.
      const runMigration = () => {
        void import('./services/migrationService')
          .then((m) => m.migrateFromLocalStorageToIndexedDB())
          .catch((migErr) => {
          console.warn('Migration non-fatal notice:', migErr);
        });
      };
      const ric = (window as any).requestIdleCallback as
        | ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
      if (typeof ric === 'function') ric(runMigration, { timeout: 5000 });
      else window.setTimeout(runMigration, 2500);

      const keys = [
        'dl_theme', 'dl_accent_color', 'dl_quick_todos', 'dl_language', 'dl_report_language', 'dl_profile',
        'dl_mobile_bottom_nav_order', 'dl_mobile_bottom_nav_count', 'dl_sidebar_nav_order', 'dl_settings_updated_at',
        'dl_groups', 'dl_students', 'dl_lessons', 'dl_payments', 'dl_certificates', 'dl_custom_ai_backgrounds',
        'dl_notifications', 'dl_notification_settings', 'dl_inspiration_settings', 'dl_inspiration_messages',
        'dl_last_backup_time', 'dl_dismissed_dashboard_lessons', 'dl_recently_deleted',
        'dl_active_lesson_session', 'dl_active_lesson_session_updated_at', 'dl_notified_lesson_alerts',
        // NOTE: 'dl_local_backup_data' intentionally NOT loaded at boot: it is a
        // full second copy of the database and is only read directly via
        // storage.getItem() on demand (see storageService/backup flows).
        'hod_german_students', 'hod_complaints', 'hod_student_action_plans', 'hod_visit_records', 'hod_visit_records_migrated_v1',
        'dl_school_notes', 'dl_finance_accounts', 'dl_finance_categories', 'dl_finance_transactions',
        'dl_finance_recurring', 'dl_finance_installments', 'dl_finance_notifications',
        'dl_lernstudio_sets', 'dl_lernstudio_game_results',
        'dl_settings', 'dl_sync_state',
        ...ZOOM_STORAGE_KEYS
      ];
      
      const values = await Promise.all(keys.map(async (k) => {
        try {
          return await storage.getItem(k);
        } catch {
          return null;
        }
      }));

      const rawDict: any = {};
      keys.forEach((key, idx) => {
        rawDict[key] = values[idx];
      });

      // Import legacy profile visits once, before AppProvider initializes its state.
      // Await durable writes so a restart cannot replay the legacy source after a deletion.
      const hodVisitMigrationKey = 'hod_visit_records_migrated_v1';
      // FIX165-E (24-5): a present-but-corrupt hod_visit_records
      // (unparseable string / wrong shape) must never be overwritten
      // by []/legacy-only before sanitizeInitialData can flag it for
      // quarantine — those raw bytes are the only recoverable copy.
      // Skip the write AND the migrated flag; sanitize flags the key
      // corrupt and persistUnlessCorrupt keeps storage untouched.
      const rawHodVisits = rawDict['hod_visit_records'];
      let parsedHodVisits: any[] | null = null;
      if (Array.isArray(rawHodVisits)) parsedHodVisits = rawHodVisits;
      else if (typeof rawHodVisits === 'string') {
        try { const p = JSON.parse(rawHodVisits); if (Array.isArray(p)) parsedHodVisits = p; } catch {}
      }
      const hodVisitsCorrupt = rawHodVisits !== null && rawHodVisits !== undefined && parsedHodVisits === null;
      if (hodVisitsCorrupt) {
        console.warn('HOD visit records present but corrupt; leaving stored bytes untouched for recovery.');
      } else if (!rawDict[hodVisitMigrationKey]) {
        const migratedVisits = mergeHodVisitMigration(
          parsedHodVisits || [],
          Array.isArray(rawDict['dl_profile']?.schoolSettings?.visitRecords)
            ? rawDict['dl_profile'].schoolSettings.visitRecords
            : [],
          false
        );
        rawDict['hod_visit_records'] = migratedVisits;
        try {
          await storage.setItem('hod_visit_records', migratedVisits);
          await storage.setItem(hodVisitMigrationKey, true);
          rawDict[hodVisitMigrationKey] = true;
        } catch (migrationError) {
          // Keep the migrated rows available in this session; retry on the next
          // startup rather than failing the entire app initialization.
          console.warn('HOD visit migration could not be persisted yet:', migrationError);
          rawDict[hodVisitMigrationKey] = false;
        }
      }

      // Self-healing: Sanitize all collections, arrays, and objects
      const safeData = sanitizeInitialData(rawDict);

      if (isMounted) {
        setInitialData(safeData);
        setLoadError(false);
      }
    } catch (err: any) {
      console.error('Error during loadData initialization:', err);
      // P0-3: NEVER auto-mount the app on empty fallback data — the provider's
      // persistence effects would write [] over the real stored collections.
      // Show the error screen instead: the teacher can Retry (re-runs the
      // loader), Repair (mounts empty data only after an emergency backup
      // snapshot is taken), or Reset (which already takes its own backup).
      if (isMounted) {
        setErrorDetails(err?.message || String(err));
        setLoadError(true);
      }
    }
  }, []);

  // S7-75: portal/homework are Arabic RTL surfaces but never mount
  // AppProvider (which sets lang/dir for the teacher app), so they kept
  // index.html's lang="de" and screen readers pronounced Arabic as German.
  useEffect(() => {
    if (isHwRoute || isPortalRoute) {
      document.documentElement.setAttribute('lang', 'ar');
      document.documentElement.setAttribute('dir', 'rtl');
    }
  }, [isHwRoute, isPortalRoute]);

  useEffect(() => {
    if (isHwRoute || isPortalRoute) return;
    let isMounted = true;
    runDataLoader(isMounted);
    return () => {
      isMounted = false;
    };
  }, [runDataLoader, isHwRoute, isPortalRoute]);

  if (isHwRoute) {
    return <React.Suspense fallback={<LoadingScreen />}><HomeworkPlayerPage /></React.Suspense>;
  }

  if (isPortalRoute) {
    return <React.Suspense fallback={<LoadingScreen />}><ParentPortalPage /></React.Suspense>;
  }

  if (loadError) {
    return (
      <div className="h-[100dvh] w-screen flex flex-col items-center justify-center bg-slate-900 text-white p-6 text-center space-y-5 select-none font-sans">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 text-2xl font-bold">
          ⚠️
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-100">تم اكتشاف خطأ في قراءة البيانات القديمة</h2>
          <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
            حدث تعارض في صيغة البيانات المحفوظة محلياً. تم إيقاف الإغلاق المفاجئ للتطبيق ويمكنك حل المشكلة بنقرة واحدة أدناه.
          </p>
        </div>

        {errorDetails && (
          <div className="p-3 bg-slate-800/80 border border-slate-700/60 rounded-xl text-[11px] font-mono text-rose-300 max-w-sm overflow-x-auto text-left w-full max-h-24">
            {errorDetails}
          </div>
        )}

        <div className="flex flex-col gap-3 w-full max-w-xs pt-2">
          <button
            onClick={async () => {
              // P0-3: the "repair" path mounts the app on empty data, so take
              // an emergency snapshot FIRST — without it, a failed boot could
              // silently destroy the real stored data. H5: saveEmergencyBackup
              // writes one IndexedDB key per collection (the old single
              // localStorage blob routinely exceeded quota and was lost).
              const backup = await saveEmergencyBackup();
              if (!backup.saved) {
                // S8-14: no emergency snapshot = no repair. Continuing on
                // empty data would let the first save overwrite the real
                // stored data with nothing to recover from.
                console.error('Failed to write emergency backup snapshot before repair.');
                setErrorDetails('تعذّر حفظ نسخة الطوارئ الاحتياطية — تم إيقاف الإصلاح حتى لا تضيع البيانات. حاول مرة أخرى.');
                return;
              }
              setLoadError(false);
              const fallback = sanitizeInitialData({});
              setInitialData(fallback);
            }}
            className="w-full py-3 px-4 rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg active:scale-95 transition-all"
          >
            <span>إصلاح وترميم البيانات والمتابعة</span>
          </button>

          <button
            onClick={() => runDataLoader(true)}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
          >
            <span>إعادة المحاولة</span>
          </button>

          <button
            onClick={async () => {
              if (await inAppConfirm('هل تريد تصفير البيانات القديمة التالفة والبدء من جديد مع الاحتفاظ بنسخة طوارئ احتياطية؟')) {
                const wipeRes = await clearAllLocalDataAndReset();
                if (!wipeRes.wiped) {
                  setErrorDetails('تعذّر حفظ نسخة الطوارئ الاحتياطية — تم إيقاف التصفير حتى لا تضيع البيانات. حرّر مساحة ثم حاول مرة أخرى.');
                }
              }
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-medium text-xs flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
          >
            <span>تصفير البيانات التالفة وبدء جديد</span>
          </button>
        </div>
      </div>
    );
  }

  if (!initialData) {
    return <LoadingScreen message="جاري تحميل البيانات..." fullScreen />;
  }

  return (
    <MotionConfig reducedMotion="user">
      <AppProvider initialData={initialData}>
        <MainApp />
      </AppProvider>
    </MotionConfig>
  );
}
