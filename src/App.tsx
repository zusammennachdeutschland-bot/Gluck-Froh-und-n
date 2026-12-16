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
import { ScheduleView } from './components/ScheduleView';
import { StudentsView } from './components/StudentsView';
import { DesktopSidebar } from './components/desktop/DesktopSidebar';
import { DesktopTopBar } from './components/desktop/DesktopTopBar';
import { DesktopDashboard } from './components/desktop/DesktopDashboard';
import { useDesktopShortcuts } from './hooks/useDesktopShortcuts';
import { useParentPortalSnapshotPublisher } from './hooks/useParentPortalSnapshotPublisher';
import { useTeacherCommands } from './services/teacherCommandListener';
import { TeacherCommandConfirmModal } from './components/TeacherCommandConfirmModal';
import type { TeacherCommandContext } from './shared/teacherCommands';
import { ParentPortalManagementPage } from './pages/ParentPortalManagementPage';

import { FinanceView } from './components/finance/FinanceView';
// Code-split heavy screens out of the first bundle: they load on demand
// behind the existing <React.Suspense> boundaries below.
const ReportsView = React.lazy(() => import('./components/ReportsView').then(m => ({ default: m.ReportsView })));
const HodHubView = React.lazy(() => import('./components/HodHubView').then(m => ({ default: m.HodHubView })));
const LernstudioView = React.lazy(() => import('./shared/components/LernstudioView').then(m => ({ default: m.LernstudioView })));
const GrainRecordingsLibraryView = React.lazy(() => import('./components/GrainRecordingsLibraryView').then(m => ({ default: m.GrainRecordingsLibraryView })));
import { SessionHistoryView } from './components/SessionHistoryView';
import { SettingsView } from './components/SettingsView';
import { FreeTimeSlotsView } from './components/FreeTimeSlotsView';
import { CertificateCenter } from './components/certificates/CertificateCenter';
import { SchoolScheduleView } from './components/SchoolScheduleView';
import { BackupModal } from './components/BackupModal';
import { AddFinanceTransactionModal } from './components/finance/modals/AddFinanceTransactionModal';

import { AnimatePresence, motion } from 'motion/react';
import { BottomNav } from './components/BottomNav';
import { LessonControlModal } from './components/LessonControlModal';
import { AddLessonModal } from './components/AddLessonModal';
import { AddQuickLessonModal } from './components/AddQuickLessonModal';
import { AddStudentModal } from './components/AddStudentModal';
import { AddGroupModal } from './components/AddGroupModal';
import { StartLessonNowModal } from './components/StartLessonNowModal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { RecentlyDeletedModal } from './components/RecentlyDeletedModal';
import { SetupWizard } from './components/SetupWizard';
import { FloatingNetworkMonitor } from './components/FloatingNetworkMonitor';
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
import {
  handleCalendarOAuthDeepLinkCallback,
  processPendingWebCalendarRedirectResult,
  verifyOrSilentlyReauthorizeGoogleCalendar
} from './services/calendarSyncService';
import { subscribeNativeCalendarAuthProcessRestored } from './shared/googleCredentialAuthPlugin';
import { requestBackStep, getDismissableOverlays, getTopmostDismissableOverlay } from './shared/backNavigation';
import { isSwipeBack } from './utils/dockGestures';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { OtaApprovalBanner } from './components/OtaApprovalBanner';
import { checkForAppUpdate } from './shared/appUpdate';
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
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  useLessonReminders();
  useAutomatedDailyBackup();
  useDesktopShortcuts();
  useParentPortalSnapshotPublisher();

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
    updateTodo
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
    app: appContextValue,
  }), [appContextValue]);
  const {
    pending: pendingTeacherCommand,
    approve: approveTeacherCommand,
    reject: rejectTeacherCommand,
    queueCount: teacherCommandQueueCount,
  } = useTeacherCommands(teacherCommandContext);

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
          // 'error' (offline / GitHub unreachable): leave pending as-is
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
            if (extra?.openUpdater) {
              requestOpenUpdater();
              setActiveTab('settings');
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

  // Ensure notification channels and system permissions are properly configured for outside-the-app alerts
  useEffect(() => {
    const timer = setTimeout(() => {
      const initAlarmPermissions = async () => {
        try {
          await initNotificationChannels(notificationSettings);
          const perm = await getNotificationPermission();
          if (notificationSettings?.masterEnabled !== false && (perm === 'prompt' || perm === 'default')) {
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
  const [pendingLessonId, setPendingLessonId] = useState<string | null>(null);
  const pendingLessonAtRef = useRef(0);

  const openSettingsIntegrations = useCallback(() => {
    try {
      (window as any).__glueckPendingSettingsCategory = 'grain';
    } catch {}
    setActiveTab('settings');
    try {
      window.dispatchEvent(new CustomEvent('glueck:open-integrations'));
    } catch {}
  }, [setActiveTab]);

  // Process pending Web Firebase Calendar OAuth redirect results exactly once on startup,
  // and recover gracefully if Android recreated the process while native Google consent was open.
  useEffect(() => {
    let active = true;
    processPendingWebCalendarRedirectResult()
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
        verifyOrSilentlyReauthorizeGoogleCalendar({ forceSilentCheck: true })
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
    const calendarCallback = handleCalendarOAuthDeepLinkCallback(url);
    if (calendarCallback.matched) {
      if (calendarCallback.shouldOpenIntegrations) {
        openSettingsIntegrations();
      }
      if (!calendarCallback.alreadyHandled && calendarCallback.message) {
        triggerToast(calendarCallback.message);
      }
      return;
    }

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
          openLessonControl(targetLesson);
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
        setActiveTab('payments');
        break;
      case 'quick_income':
        setQuickTransactionType('income');
        break;
      case 'quick_expense':
        setQuickTransactionType('expense');
        break;
      case 'quick_transfer':
        setQuickTransactionType('transfer');
        break;
      case 'schedule':
        setActiveTab('schedule');
        break;
      case 'students':
      // S8-32: QuickActions widget "Nachricht" button.
      case 'message':
      case 'messages':
        setActiveTab('students');
        break;
      case 'history':
        setActiveTab('history');
        break;
      case 'reports':
        setActiveTab('reports');
        break;
      case 'settings':
        setActiveTab('settings');
        break;
      case 'integrations':
        openSettingsIntegrations();
        break;
      case 'freetime':
      case 'free_time':
        setActiveTab('freeTime');
        break;
      case 'home':
      case 'dashboard':
        setActiveTab('home');
        break;
      // S8-32: CurrentLesson widget — open the running lesson, else
      // the schedule so the teacher can start one.
      case 'active_lesson': {
        const running = lessons.find(l => l.status === 'in_progress' && !l.deleted);
        if (running) {
          openLessonControl(running);
        } else {
          setActiveTab('schedule');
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
        setActiveTab('home');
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
        setIsAddQuickLessonModalOpen(true);
        break;
      case 'add_lesson':
        setIsAddLessonModalOpen(true);
        break;
      case 'add_student':
        setIsAddStudentModalOpen(true);
        break;
      case 'add_group':
        setIsAddGroupModalOpen(true);
        break;
      case 'start_lesson':
        setIsStartLessonNowModalOpen(true);
        break;
      default:
        // Unknown action: ignore (allowlist, S8-112).
        break;
    }
  }, [lessons, todos, updateTodo, language, openLessonControl, openSettingsIntegrations, triggerToast, setActiveTab, setIsAddLessonModalOpen, setIsAddQuickLessonModalOpen, setIsAddStudentModalOpen, setIsAddGroupModalOpen, setIsStartLessonNowModalOpen]);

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
        openLessonControl(target);
        setPendingLessonId(null);
        return;
      }
    }
    const timer = setTimeout(() => setPendingLessonId(null), expiresIn);
    return () => clearTimeout(timer);
  }, [pendingLessonId, lessons, openLessonControl]);

  // Handle outside-the-app notification actions and clicks (Start lesson, Snooze, Dismiss)
  useEffect(() => {
    const unsub = setupNotificationActionListener(({ actionId, lessonId }) => {
      if (actionId === 'START_LESSON' || actionId === 'tap') {
        dismissLessonAlarm(lessonId);
        if (lessonId) {
          const target = lessons.find(l => l.id === lessonId);
          if (target) {
            openLessonControl(target);
          }
        }
      } else if (actionId === 'SNOOZE_ALARM') {
        snoozeLessonAlarm(5, lessonId);
      } else if (actionId === 'DISMISS_ALARM') {
        dismissLessonAlarm(lessonId);
      }
    });

    return () => {
      unsub();
    };
  }, [lessons, openLessonControl, dismissLessonAlarm, snoozeLessonAlarm]);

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

  // One back chain for the hardware button AND swipe-back-from-anywhere
  // (2026-12-16): alarm -> nested overlay -> known modals -> topmost
  // overlay -> inner view step -> Home -> (hardware only) double-tap exit.
  const performBack = useCallback((allowExit: boolean) => {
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
            cb.dismissLessonAlarm();
            return;
          }

          // A nested overlay (e.g. the parent-report share window on top of
          // the lesson report) must close on its own — closing the whole
          // lesson control modal would throw away the report underneath.
          // More than one fixed overlay means a nested one is open: dismiss
          // only the topmost and stay where we are.
          if (getDismissableOverlays(document).length > 1) {
            if (dismissTopmostOverlay()) {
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
            } else if (!allowExit) {
              // Swipe-back on Home does nothing — never exits the app.
              return;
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
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const backButtonListener = CapacitorApp.addListener('backButton', () => performBack(true));
    return () => {
      backButtonListener.then((listener) => listener.remove()).catch(() => {});
    };
  }, [performBack]);

  // Swipe back from anywhere (Abdo, 2026-12-16): a deliberate horizontal
  // swipe anywhere on the mobile shell steps back exactly like the
  // hardware button, minus exiting. Guards keep it out of inputs,
  // sliders, horizontal scrollers, canvases/games and the dock itself.
  useEffect(() => {
    if (isDesktopLayout) return;
    let start: { x: number; y: number; t: number } | null = null;
    const shell = () => document.querySelector<HTMLElement>('[data-app-shell]');
    const clearDrag = () => {
      const el = shell();
      if (el && !document.documentElement.classList.contains('drawer-push-open')) {
        el.style.transform = '';
        el.style.transition = '';
      }
    };
    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1) return;
      if (stateRef.current.activeTab === 'lernstudio') return;
      const target = e.target as HTMLElement | null;
      if (!target?.closest) return;
      if (target.closest('input, textarea, select, [contenteditable="true"], canvas, [data-no-swipe-back]')) return;
      // Inside a horizontal scroller the swipe belongs to the scroller.
      let el: HTMLElement | null = target;
      while (el && el !== document.body) {
        if (el.scrollWidth > el.clientWidth + 4) {
          const ox = getComputedStyle(el).overflowX;
          if (ox === 'auto' || ox === 'scroll') return;
        }
        el = el.parentElement;
      }
      const t0 = e.touches[0];
      start = { x: t0.clientX, y: t0.clientY, t: Date.now() };
    };
    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 1) return;
      if (document.documentElement.classList.contains('drawer-push-open')) return;
      const rtl = document.documentElement.dir === 'rtl';
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      const toward = rtl ? -dx : dx;
      const el = shell();
      if (!el) return;
      if (toward > 24 && Math.abs(dy) < toward * 0.6) {
        const shift = Math.min(56, toward * 0.35) * (rtl ? -1 : 1);
        el.style.transition = 'none';
        el.style.transform = `translateX(${shift}px)`;
      } else if (el.style.transform) {
        clearDrag();
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (!start) return;
      const t0 = e.changedTouches[0];
      const sample = {
        dx: t0.clientX - start.x,
        dy: t0.clientY - start.y,
        durationMs: Date.now() - start.t,
        rtl: document.documentElement.dir === 'rtl',
      };
      start = null;
      clearDrag();
      if (isSwipeBack(sample)) performBack(false);
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      clearDrag();
    };
  }, [isDesktopLayout, performBack]);



  return (
    <div className="min-h-[100dvh] bg-background text-text-main font-sans antialiased overflow-hidden">
      {/* ================= MOBILE EXPERIENCE (Preserved 100%) ================= */}
      {!isDesktopLayout && (
      <div data-app-shell className="max-w-lg mx-auto bg-background h-[100dvh] shadow-2xl relative flex flex-col border-x border-surface-border/80 dark:border-surface-border">
        <Header />

        {/* Tab View Content Area with Pull-to-Refresh & Full Multi-Device Sync */}
        <PullToRefresh
          disabled={activeTab !== 'home' || isControlModalOpen || isAddLessonModalOpen || isAddQuickLessonModalOpen || isStartLessonNowModalOpen || isAddStudentModalOpen || isAddGroupModalOpen || isBackupModalOpen || !!quickTransactionType}
          onRefresh={async () => {
            refreshCalendarAndDashboard();
            try {
              await syncAllPeers();
            } catch (err) {
              console.warn('[PullToRefresh] Sync error:', err);
            }
          }}
          pullText={language === 'ar' ? 'اسحب للأسفل للتحديث والمزامنة...' : language === 'de' ? 'Zum Aktualisieren & Synchronisieren nach unten ziehen...' : 'Pull down to refresh & sync...'}
          releaseText={language === 'ar' ? 'اترك للتحديث والمزامنة الشاملة الآن' : language === 'de' ? 'Loslassen zum Aktualisieren & Synchronisieren' : 'Release to refresh & sync all'}
          refreshingText={language === 'ar' ? 'جارٍ تحديث ومزامنة البيانات مع الأجهزة...' : language === 'de' ? 'Daten werden aktualisiert & synchronisiert...' : 'Refreshing & syncing all devices...'}
          className="flex-1 px-2.5 py-2.5 sm:p-3 md:p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] overflow-x-hidden"
        >
          <div
            key={`mobile-${activeTab}`}
            className="space-y-2.5 sm:space-y-3 animate-tab-switch"
          >
            {activeTab === 'home' && <OtaApprovalBanner />}
            <React.Suspense fallback={<LoadingScreen />}>
              {activeTab === 'home' && (
                <>
                  {/* Daily Inspiration & Gratitude Card */}
                  <InspirationCardWidget />

                  {/* School Today Card */}
                  <SchoolTodayCard />

                  {/* Homework Follow-up Reminder Card */}
                  <HomeworkFollowUpWidget />

                  {/* New-version alert banner (local, teacher-only) */}
                  <AppUpdateBanner />

                  {/* Morning confirm icon lives in the timeline header
                      (TodaysProgressTimeline), not as a bar here. */}

                  {/* Today's Progress Timeline */}
                  <TodaysProgressTimeline />

                  {/* Compact Collapsible To-Do Widget */}
                  <QuickTodoWidget />

                  {/* Tomorrow's Lessons Compact Widget */}
                  <TomorrowsLessonsWidget />
                  <AvailableTodayWidget />

                  {/* Weekly & Monthly Statistics */}
                  <DailyStats />

                  {/* Payment Alerts */}
                  <PaymentAlertsCard />

                  {/* Smart Daily Summary Widget at bottom of Dashboard */}
                  <SmartDailySummaryWidget />
                </>
              )}

              {activeTab === 'schedule' && <ScheduleView />}
              {activeTab === 'students' && <StudentsView />}
              {activeTab === 'parentPortal' && <ParentPortalManagementPage />}
              {activeTab === 'history' && <SessionHistoryView />}
              {activeTab === 'payments' && <FinanceView />}
              {activeTab === 'reports' && <ReportsView />}
              {activeTab === 'settings' && <SettingsView />}
              {activeTab === 'freeTime' && <FreeTimeSlotsView />}
              {activeTab === 'certificates' && <CertificateCenter />}
              {activeTab === 'schoolSchedule' && <SchoolScheduleView />}
              {activeTab === 'hod' && <HodHubView />}
              {activeTab === 'lernstudio' && (
                <LernstudioView
                  sets={lernstudioSets || []}
                  groups={groups || []}
                  schoolName={profile?.displayNameAr || profile?.displayName || 'Glück'}
                  teacherName={profile?.displayNameAr || profile?.nameAr || profile?.displayName || profile?.displayNameEn}
                  onSaveSet={saveLernstudioSet}
                  onDeleteSet={deleteLernstudioSet}
                  language={language}
                />
              )}
              {activeTab === 'grainRecordings' && <GrainRecordingsLibraryView />}
            </React.Suspense>

            {/* Generous Clearance Spacer for Floating BottomNav */}
            <div className="h-16 sm:h-20 w-full pointer-events-none shrink-0" aria-hidden="true" />
          </div>
        </PullToRefresh>

        {/* Bottom Navigation */}
        <BottomNav />
      </div>
      )}

      {/* ================= DESKTOP WORKSPACE (Professional & Full Space) ================= */}
      {isDesktopLayout && (
      <div className="flex h-[100dvh] w-full bg-background overflow-hidden">
        {/* Desktop Sidebar (Left in LTR, Right in RTL) */}
        <DesktopSidebar />

        {/* Main Content Pane */}
        <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden bg-background">
          {/* Top Bar with Search, Actions & Profile */}
          <DesktopTopBar />

          {/* Desktop Content Canvas */}
          <main className="flex-1 p-4 md:p-6 overflow-y-auto overflow-x-hidden bg-slate-50/40 dark:bg-background">
            <div className="max-w-7xl mx-auto w-full">
              <AnimatePresence mode="wait">
                <motion.div
                  key={`desktop-${activeTab}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                >
                  <React.Suspense fallback={<LoadingScreen />}>
                    {activeTab === 'home' && <DesktopDashboard />}
                    {activeTab === 'schedule' && <ScheduleView />}
                    {activeTab === 'students' && <StudentsView />}
                    {activeTab === 'parentPortal' && <ParentPortalManagementPage />}
                    {activeTab === 'history' && <SessionHistoryView />}
                    {activeTab === 'payments' && <FinanceView />}
                    {activeTab === 'reports' && <ReportsView />}
                    {activeTab === 'settings' && <SettingsView />}
                    {activeTab === 'freeTime' && <FreeTimeSlotsView />}
                    {activeTab === 'certificates' && <CertificateCenter />}
                    {activeTab === 'schoolSchedule' && <SchoolScheduleView />}
                    {activeTab === 'hod' && <HodHubView />}
                    {activeTab === 'lernstudio' && (
                      <LernstudioView
                        sets={lernstudioSets || []}
                        groups={groups || []}
                        schoolName={profile?.displayNameAr || profile?.displayName || 'Glück'}
                        teacherName={profile?.displayNameAr || profile?.nameAr || profile?.displayName || profile?.displayNameEn}
                        onSaveSet={saveLernstudioSet}
                        onDeleteSet={deleteLernstudioSet}
                        language={language}
                      />
                    )}
                    {activeTab === 'grainRecordings' && <GrainRecordingsLibraryView />}
                  </React.Suspense>
                </motion.div>
              </AnimatePresence>
            </div>
          </main>
        </div>
      </div>
      )}

      {/* ================= SHARED GLOBAL MODALS & DIALOGS ================= */}
      <React.Suspense fallback={null}>
        <FloatingNetworkMonitor />
        {isControlModalOpen && <LessonControlModal />}
        {isAddLessonModalOpen && <AddLessonModal onClose={() => setIsAddLessonModalOpen(false)} />}
        {isAddQuickLessonModalOpen && <AddQuickLessonModal onClose={() => setIsAddQuickLessonModalOpen(false)} />}
        {isStartLessonNowModalOpen && <StartLessonNowModal onClose={() => setIsStartLessonNowModalOpen(false)} />}
        {isAddStudentModalOpen && <AddStudentModal onClose={() => setIsAddStudentModalOpen(false)} />}
        {isAddGroupModalOpen && <AddGroupModal onClose={() => setIsAddGroupModalOpen(false)} />}
        {isBackupModalOpen && <BackupModal onClose={() => setIsBackupModalOpen(false)} />}
        <GlobalSearchModal />
        <RecentlyDeletedModal />
        <TeacherCommandConfirmModal
          command={pendingTeacherCommand}
          onApprove={() => void approveTeacherCommand()}
          onReject={() => void rejectTeacherCommand()}
          ctx={teacherCommandContext}
          queueCount={teacherCommandQueueCount}
        />
        <SetupWizard />
        {quickTransactionType && (
          <AddFinanceTransactionModal
            type={quickTransactionType}
            onClose={() => setQuickTransactionType(null)}
          />
        )}
      </React.Suspense>
    </div>
  );
}


import { migrateFromLocalStorageToIndexedDB } from './services/migrationService';
import { storage } from './services/storageService';
import { sanitizeInitialData, clearAllLocalDataAndReset, saveEmergencyBackup, ZOOM_STORAGE_KEYS } from './services/dataSanitizer';
import { mergeHodVisitMigration } from './utils/hodVisitMigration';
import { HomeworkPlayerPage } from './pages/HomeworkPlayerPage';
import { ParentPortalPage } from './pages/ParentPortalPage';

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
      window.dispatchEvent(escapeEvent);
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
      // Boot-speed (2026-12-16): never hold the skeleton on migration.
      // storage.getItem falls back to the localStorage mirror, so the
      // data load below is correct before the copy finishes; migration
      // only moves copies into IndexedDB and runs in the background.
      void migrateFromLocalStorageToIndexedDB().catch((migErr) => {
        console.warn('Migration non-fatal notice:', migErr);
      });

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
      if (!rawDict[hodVisitMigrationKey]) {
        const migratedVisits = mergeHodVisitMigration(
          Array.isArray(rawDict['hod_visit_records']) ? rawDict['hod_visit_records'] : [],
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
    return <HomeworkPlayerPage />;
  }

  if (isPortalRoute) {
    return <ParentPortalPage />;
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
                clearAllLocalDataAndReset();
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
    <AppProvider initialData={initialData}>
      <MainApp />
    </AppProvider>
  );
}
