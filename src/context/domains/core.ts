/**
 * core domain — extracted from src/context/AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Core / appearance / profile / UI state: theme, language, todos, certificates, notifications, inspiration, modals and nav order.
 *
 * Each function takes the shared `ctx` store as its first argument;
 * `ctx.<name>` is exactly what the original code read as `<name>`.
 * Behaviour-preserving: bodies are the original bodies, only renamed.
 */

import type { AppCtx } from './ctx';
import { AICertificateBackground, AccentColor, ActiveLessonSession, AppLanguage, AttendanceStatus, BackupData, BackupIntegrityReport, CertificateRecord, Complaint, DEFAULT_AUTO_BACKUP_PREFS, FinanceAccount, FinanceCategory, FinanceInstallment, FinanceNotification, FinanceRecurring, FinanceTransaction, GrainRecordingMatch, Group, GroupWeeklySession, HodGermanStudent, HomeworkStatus, InspirationDisplayMethod, InspirationFrequency, InspirationMessage, InspirationSettings, InspirationSource, Lesson, LessonReport, LessonStatus, NotificationItem, NotificationSettings, P2pHostStartResult, PaymentPlanType, PaymentRecord, PaymentStatus, PendingOutboxSummary, PresenceRoomState, PurgedRecordTombstone, RecentlyDeletedData, ScheduledNotificationItem, SchoolNote, Student, StudentActionPlan, StudentDocument, StudentPaymentDetail, SyncCycleReport, SyncHistoryEntry, SyncStatus, TeacherProfile, TeacherSettingsRecord, TodoItem, VisitRecord, ZoomMeetingHistory, ZoomMeetingRecord, type AutoBackupPrefs } from '../../types';
import { Capacitor } from '@capacitor/core';
import { DEFAULT_NOTIFICATION_SETTINGS, INITIAL_CERTIFICATES, INITIAL_FINANCE_ACCOUNTS, INITIAL_FINANCE_INSTALLMENTS, INITIAL_FINANCE_NOTIFICATIONS, INITIAL_FINANCE_RECURRING, INITIAL_FINANCE_TRANSACTIONS, INITIAL_GROUPS, INITIAL_HOD_ACTION_PLANS, INITIAL_HOD_COMPLAINTS, INITIAL_HOD_STUDENTS, INITIAL_HOD_VISITS, INITIAL_INSPIRATION_MESSAGES, INITIAL_INSPIRATION_SETTINGS, INITIAL_LESSONS, INITIAL_NOTIFICATIONS, INITIAL_PAYMENT_RECORDS, INITIAL_SCHOOL_NOTES, INITIAL_STUDENTS, INITIAL_TEACHER_PROFILE, INITIAL_TODOS } from '../../data/initialData';
import { TranslationKey, translations } from '../../i18n/translations';
import { alarmAudioService } from '../../services/alarmAudioService';
import { applyAccentToDocument } from '../../utils/colorUtils';
import { autoSyncEngine } from '../../services/sync/autoSyncEngine';
import { cancelAllScheduledNotifications, cancelDeliveredLessonNotifications, cancelScheduledNotification, clearActiveLessonNotification, getPendingScheduledNotifications, rebuildAllNotificationSchedules, scheduleSnoozedLessonAlarm, sendSystemNotification } from '../../services/notificationService';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO, parseLocalDate } from '../../utils/timeUtils';
import { detectLocalOriginPlatform, getActiveRecords, trackLocalDeletion, trackLocalMutation } from '../../services/sync/mutationTracker';
import { LERNSTUDIO_GAME_RESULTS_STORAGE_KEY, loadLernstudioGameResults, mergeLernstudioGameResults } from '../../shared/lernstudioGameResults';
import { ZoomPersistenceVerificationResult, autoSyncPendingZoomSessions, loadZoomUiMeta, persistZoomWorkspaceDurably, sanitizeZoomRecordForStorage } from '../../services/zoomService';
import { recordStoragePersistenceFailure, storage } from '../../services/storageService';
import { writeAutoBackupPrefsToStorage } from './sync';
export const DEFAULT_BOTTOM_NAV_ORDER = [
  'home',
  'schedule',
  'students',
  'grainRecordings',
  'lernstudio',
  'parentPortal',
  'payments',
  'hod',
  'history',
  'reports',
  'certificates',
  'freeTime',
  'schoolSchedule',
  'settings'
];

export function bumpSettingsTimestampImpl(ctx: AppCtx, explicitTs?: number) {const nextTs = typeof explicitTs === 'number' && Number.isFinite(explicitTs) ? explicitTs : Date.now();
    ctx.settingsUpdatedAtRef.current = nextTs;
    storage.setItem('dl_settings_updated_at', nextTs);
    return nextTs;
}


export function setThemeImpl(ctx: AppCtx, t: 'light' | 'dark' | 'amoled' | 'tinted') {ctx.setThemeState(t);
    storage.setItem('dl_theme', t);
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function toggleThemeImpl(ctx: AppCtx) {ctx.setThemeState(prev => {
      const next = prev === 'light' ? 'dark' : (prev === 'dark' ? 'amoled' : (prev === 'amoled' ? 'tinted' : 'light'));
      storage.setItem('dl_theme', next);
      return next;
    });
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function setAccentColorImpl(ctx: AppCtx, color: AccentColor) {ctx.setAccentColorState(color);
    storage.setItem('dl_accent_color', color);
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function effectL943Impl(ctx: AppCtx) {applyAccentToDocument(ctx.accentColor);
}


export function setActiveTabImpl(ctx: AppCtx, tab: 'home' | 'schedule' | 'students' | 'parentPortal' | 'history' | 'payments' | 'finance' | 'reports' | 'settings' | 'freeTime' | 'certificates' | 'schoolSchedule' | 'hod' | 'lernstudio' | 'grainRecordings') {const validTabs = ['home', 'schedule', 'students', 'parentPortal', 'history', 'payments', 'finance', 'reports', 'settings', 'freeTime', 'certificates', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings'];
    if (validTabs.includes(tab)) {
      ctx.setActiveTabState(tab);
    } else {
      ctx.setActiveTabState('home');
    }
}


export function setLanguageImpl(ctx: AppCtx, lang: AppLanguage) {ctx.setLanguageState(lang);
    storage.setItem('dl_language', lang);
    ctx.setProfile(prev => {
      const updated = { ...prev, language: lang };
      storage.setItem('dl_profile', updated);
      return updated;
    });
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function effectL1353Impl(ctx: AppCtx) {document.documentElement.setAttribute('dir', ctx.language === 'ar' ? 'rtl' : 'ltr');
    document.documentElement.setAttribute('lang', ctx.language);
}


export function tImpl(ctx: AppCtx, key: TranslationKey) {const val = translations[ctx.language]?.[key] || translations['de']?.[key] || translations['en']?.[key] || translations['ar']?.[key];
    if (val !== undefined && val !== null && val !== '') return val;
    return '';
}


export function _tImpl(ctx: AppCtx, ar: string, en: string, de?: string) {return ctx.language === 'ar' ? ar : ctx.language === 'de' ? (de || en) : en;
}


export function setReportLanguageImpl(ctx: AppCtx, lang: AppLanguage) {ctx.setReportLanguageState(lang);
    storage.setItem('dl_report_language', lang);
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function reportTImpl(ctx: AppCtx, ar: string, en: string, de?: string) {return ctx.reportLanguage === 'ar' ? ar : ctx.reportLanguage === 'de' ? (de || en) : en;
}


export function effectL1398Impl(ctx: AppCtx) {ctx.lernstudioGameResultsRef.current = ctx.lernstudioGameResults;
}


export function effectL1401Impl(ctx: AppCtx) {let cancelled = false;
    loadLernstudioGameResults()
      .then((res) => { if (!cancelled) ctx.setLernstudioGameResults(res); })
      .catch(() => {});
    const handler = (evt: Event) => {
      const next = (evt as CustomEvent)?.detail?.results;
      if (Array.isArray(next)) {
        ctx.setLernstudioGameResults(next);
        autoSyncEngine.notifyMutation('lernstudioGameResults', 'local_game_result');
      }
    };
    window.addEventListener('gluck-lernstudio-game-results-updated', handler);
    return () => {
      cancelled = true;
      window.removeEventListener('gluck-lernstudio-game-results-updated', handler);
    };
}


export function setShowAbsentNamesInGroupReportImpl(ctx: AppCtx, show: boolean) {ctx.setShowAbsentNamesInGroupReportState(show);
    try {
      localStorage.setItem('dl_show_absent_names_in_group_report', String(show));
    } catch {}
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function setAutoBackupPrefsImpl(ctx: AppCtx, prefs: AutoBackupPrefs) {const next: AutoBackupPrefs = {
      ...DEFAULT_AUTO_BACKUP_PREFS,
      ...prefs,
      retention: Math.max(1, Math.floor(Number(prefs?.retention) || DEFAULT_AUTO_BACKUP_PREFS.retention))
    };
    ctx.setAutoBackupPrefsState(next);
    writeAutoBackupPrefsToStorage(next);
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function effectL2248Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('hod_german_students', ctx.hodStudents);
}


export function effectL2253Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('hod_complaints', ctx.hodComplaints);
}


export function effectL2258Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('hod_student_action_plans', ctx.hodActionPlans);
}


export function effectL2263Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('hod_visit_records', ctx.hodVisits);

    // Keep profile.schoolSettings.visitRecords synchronized with hodVisits while respecting purge tombstones
    const purgedVisitIds = new Set<string>(
      (ctx.recentlyDeletedRef.current?.purgedRecords || [])
        .filter((p) => p && p.id)
        .map((p) => p.id.trim())
    );
    ctx.setProfile(prev => {
      const existingSettings = (prev?.schoolSettings as any) || {};
      const existingVisits = (existingSettings.visitRecords || []).filter(
        (v: any) => v?.id && !purgedVisitIds.has(String(v.id).trim())
      );
      const map = new Map<string, VisitRecord>();
      existingVisits.forEach((v: any) => v?.id && map.set(v.id, v));
      (ctx.hodVisits || []).forEach(v => {
        if (!v?.id || purgedVisitIds.has(String(v.id).trim())) return;
        // S8-100: a deleted visit removes the profile copy too — skipping
        // it left the stale copy in place and resurrected the visit.
        if (v.deleted) {
          map.delete(v.id);
        } else {
          map.set(v.id, v);
        }
      });
      const merged = Array.from(map.values());

      // S8-100: compare CONTENT, not just count/order — an edit to an
      // existing visit (same ids, same order) must reach the profile copy.
      if (JSON.stringify(existingSettings.visitRecords || []) === JSON.stringify(merged)) {
        return prev;
      }

      const updated = {
        ...prev,
        schoolSettings: {
          ...existingSettings,
          visitRecords: merged
        } as any
      };
      storage.setItem('dl_profile', updated);
      return updated;
    });
    // P0-3: re-run once after boot settles — the mount run is skipped while
    // isInitializedRef is false, and this sync must still happen once.
}


export function triggerToastImpl(ctx: AppCtx, msg: string) {if (!msg) return;
    ctx.setGlobalToastMsg(msg);
    setTimeout(() => {
      ctx.setGlobalToastMsg(prev => (prev === msg ? null : prev));
    }, 3200);
}


export function effectL2877Impl(ctx: AppCtx) {const corrupt = ctx.corruptLernstudioSetsRef.current;
    if (!corrupt) return;
    ctx.corruptLernstudioSetsRef.current = null;
    const quarantineKey = `dl_lernstudio_sets_corrupt_${Date.now()}`;
    storage.setItem(quarantineKey, corrupt.raw as any).catch(() => {});
    storage
      .setItem('dl_lernstudio_sets_corrupt_detected', {
        key: quarantineKey,
        at: new Date().toISOString()
      })
      .catch(() => {});
    ctx.triggerToast(
      ctx._t(
        '⚠ بيانات مجموعات Lernstudio كانت تالفة — رجّعنا المجموعات الافتراضية مؤقتاً وحفظنا نسخة من البيانات التالفة للمراجعة، ولم نمسحها.',
        '⚠ Your Lernstudio sets data was corrupted — defaults were restored for now and a copy of the damaged data was kept for review, not deleted.'
      )
    );
}


export async function refreshPendingScheduledNotificationsImpl(ctx: AppCtx) {const items = await getPendingScheduledNotifications();
    ctx.setPendingScheduledNotifications(items);
}


export async function updateNotificationSettingsImpl(ctx: AppCtx, updates: Partial<NotificationSettings>) {const newSettings = { ...ctx.notificationSettings, ...updates };
    ctx.setNotificationSettings(newSettings);
    storage.setItem('dl_notification_settings', newSettings);

    // Rebuild schedule with updated settings
    await rebuildAllNotificationSchedules(newSettings, ctx.lessons, ctx.groups, ctx.students, ctx.payments, ctx.profile, ctx.language);
    await ctx.refreshPendingScheduledNotifications();
}


export async function cancelSingleScheduledNotificationImpl(ctx: AppCtx, id: number) {await cancelScheduledNotification(id);
    await ctx.refreshPendingScheduledNotifications();
}


export async function cancelAllPendingScheduledNotificationsImpl(ctx: AppCtx) {await cancelAllScheduledNotifications({ includeSnoozed: true });
    await ctx.refreshPendingScheduledNotifications();
}


export async function rebuildNotificationSchedulesImpl(ctx: AppCtx) {const res = await rebuildAllNotificationSchedules(ctx.notificationSettings, ctx.lessons, ctx.groups, ctx.students, ctx.payments, ctx.profile, ctx.language);
    await ctx.refreshPendingScheduledNotifications();
    return res;
}


export function triggerLessonAlarmImpl(ctx: AppCtx, _lesson: Lesson) {// In-app modal alarm disabled per user request; reminders are delivered via device notifications only
}


export function dismissLessonAlarmImpl(ctx: AppCtx, lessonId?: string) {alarmAudioService.stopAlarm();
    ctx.setActiveAlarmLesson(null);
    // S8-28: clear the delivered notification too, not just in-app state.
    void cancelDeliveredLessonNotifications(lessonId);
}


export function snoozeLessonAlarmImpl(ctx: AppCtx, minutes: number = 5, lessonId?: string) {alarmAudioService.stopAlarm();
    // S8-28: the notification action carries the lessonId, but
    // activeAlarmLesson is never set by the (disabled) in-app alarm —
    // snooze used to do nothing. Use the passed id, and actually
    // reschedule the alarm instead of only writing an unread map.
    const targetId = lessonId || ctx.activeAlarmLesson?.id;
    if (targetId) {
      const snoozeUntil = Date.now() + minutes * 60 * 1000;
      ctx.setSnoozedLessonAlarmMap(prev => ({ ...prev, [targetId]: snoozeUntil }));
      const lesson = ctx.lessons.find(l => l.id === targetId) || ctx.activeAlarmLesson;
      const displayName =
        lesson?.groupName || lesson?.studentName || lesson?.title ||
        (ctx.language === 'ar' ? 'الحصة' : ctx.language === 'de' ? 'Lektion' : 'Lesson');
      void cancelDeliveredLessonNotifications(targetId);
      void scheduleSnoozedLessonAlarm({
        lessonId: targetId,
        title: ctx.language === 'ar'
          ? `⏰ منبه موعد الحصّة: ${displayName}`
          : ctx.language === 'de'
            ? `⏰ Alarm für Lektion: ${displayName}`
            : `⏰ Lesson Alarm: ${displayName}`,
        body: ctx.language === 'ar'
          ? `حصّة ${displayName} ${lesson?.time ? `الساعة ${lesson.time}` : 'قريباً'}`
          : ctx.language === 'de'
            ? `Lektion ${displayName}${lesson?.time ? ` um ${lesson.time} Uhr` : ''}`
            : `Lesson ${displayName}${lesson?.time ? ` at ${lesson.time}` : ''}`,
        minutes
      });
    }
    ctx.setActiveAlarmLesson(null);
}


export function effectL3008Impl(ctx: AppCtx) {const runRebuild = () => {
      rebuildAllNotificationSchedules(ctx.notificationSettings, ctx.lessons, ctx.groups, ctx.students, ctx.payments, ctx.profile, ctx.language)
        .then(() => getPendingScheduledNotifications().then(ctx.setPendingScheduledNotifications))
        .catch(err => console.warn('Auto notification schedule rebuild error:', err));
    };

    if (!ctx.hasRebuiltOnOpenRef.current) {
      ctx.hasRebuiltOnOpenRef.current = true;
      runRebuild();
      return;
    }

    const timer = setTimeout(runRebuild, 5000);
    return () => clearTimeout(timer);
}


export function effectL3080Impl(ctx: AppCtx) {ctx.selectedLessonRef.current = ctx.selectedLesson;
}


export function dismissLessonFromDashboardImpl(ctx: AppCtx, lessonId: string) {ctx.setDismissedDashboardLessonIds(prev => {
      if (prev.includes(lessonId)) return prev;
      const updated = [...prev, lessonId];
      storage.setItem('dl_dismissed_dashboard_lessons', updated);
      return updated;
    });
    ctx.bumpSyncRevision();
}


export function setBottomNavOrderImpl(ctx: AppCtx, newOrder: string[]) {const filtered = (newOrder || []).filter(id => DEFAULT_BOTTOM_NAV_ORDER.includes(id));
    const missing = DEFAULT_BOTTOM_NAV_ORDER.filter(id => !filtered.includes(id));
    const sanitizedOrder = [...filtered, ...missing];
    ctx.setBottomNavOrderState(sanitizedOrder);
    try {
      localStorage.setItem('dl_mobile_bottom_nav_order', JSON.stringify(sanitizedOrder));
    } catch {}
    // Dock-order reset (2026-12-11): the order used to live in localStorage
    // ONLY, so any loss of that mirror (sanitizer purge, quota eviction)
    // reset the dock on the next cold boot / app update. Dual-write to
    // storage (IndexedDB) — the boot loader reads it into initialData, so
    // the custom order now survives even if the localStorage copy is gone.
    try {
      void storage.setItem('dl_mobile_bottom_nav_order', sanitizedOrder);
    } catch {}
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function resetBottomNavOrderImpl(ctx: AppCtx) {ctx.setBottomNavOrder(DEFAULT_BOTTOM_NAV_ORDER);
}


export function setSidebarNavOrderImpl(ctx: AppCtx, newOrder: string[]) {const sanitizedOrder = (newOrder || []).filter((id): id is string => typeof id === 'string');
    ctx.setSidebarNavOrderState(sanitizedOrder);
    try {
      localStorage.setItem('dl_sidebar_nav_order', JSON.stringify(sanitizedOrder));
      window.dispatchEvent(new CustomEvent('gluck-sidebar-nav-synced', { detail: { order: sanitizedOrder } }));
    } catch {}
    // Same dual-write as setBottomNavOrder (dock-order reset 2026-12-11):
    // the sidebar order had the same localStorage-only fragility.
    try {
      void storage.setItem('dl_sidebar_nav_order', sanitizedOrder);
    } catch {}
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function effectL3274Impl(ctx: AppCtx) {const handleOnline = () => {
      
    };
    const handleOffline = () => {
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
}


export function effectL3291Impl(ctx: AppCtx) {const isDark = ctx.theme === 'dark' || ctx.theme === 'amoled';
    const isAmoled = ctx.theme === 'amoled';
    const isTinted = ctx.theme === 'tinted';
    const bgColor = isDark ? '#000000' : '#FFFFFF';

    if (isDark) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.style.colorScheme = 'dark';
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-theme', isTinted ? 'tinted' : 'light');
      document.documentElement.style.colorScheme = 'light';
    }

    if (isAmoled) {
      document.documentElement.classList.add('amoled');
      document.documentElement.setAttribute('data-amoled', 'true');
    } else {
      document.documentElement.classList.remove('amoled');
      document.documentElement.removeAttribute('data-amoled');
    }

    if (isTinted) {
      document.documentElement.classList.add('tinted');
      document.documentElement.setAttribute('data-tinted', 'true');
    } else {
      document.documentElement.classList.remove('tinted');
      document.documentElement.removeAttribute('data-tinted');
    }

    // Re-apply accent variables immediately after dark/amoled class updates
    applyAccentToDocument(ctx.accentColor);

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
}


export function effectL3440Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_inspiration_settings', ctx.inspirationSettings);
}


export function effectL3445Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_inspiration_messages', ctx.inspirationMessages);
}


export function effectL3450Impl(ctx: AppCtx) {if (!ctx.isInitializedRef.current) return;
    storage.setItem('dl_certificates', ctx.certificates);
}


export function updateInspirationSettingsImpl(ctx: AppCtx, updates: Partial<InspirationSettings>) {ctx.setInspirationSettings(prev => {
      const updated = { ...prev, ...updates };
      storage.setItem('dl_inspiration_settings', updated);
      return updated;
    });
}


export function addInspirationMessageImpl(ctx: AppCtx, text: string) {const newMessage: InspirationMessage = {
      id: `custom_insp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      text: text.trim(),
      isFavorite: false,
      isCustom: true,
      createdAt: new Date().toISOString()
    };
    ctx.setInspirationMessages(prev => [newMessage, ...prev]);
    return newMessage;
}


export function updateInspirationMessageImpl(ctx: AppCtx, id: string, text: string) {ctx.setInspirationMessages(prev => prev.map(m => m.id === id ? { ...m, text: text.trim() } : m));
}


export function deleteInspirationMessageImpl(ctx: AppCtx, id: string) {ctx.setInspirationMessages(prev => prev.filter(m => m.id !== id));
    if (ctx.activeInspirationCard?.id === id) {
      ctx.setActiveInspirationCard(null);
    }
}


export function toggleFavoriteInspirationMessageImpl(ctx: AppCtx, id: string) {ctx.setInspirationMessages(prev => prev.map(m => m.id === id ? { ...m, isFavorite: !m.isFavorite } : m));
}


export function restoreDefaultInspirationMessagesImpl(ctx: AppCtx) {ctx.setInspirationMessages(prev => {
      const customMessages = prev.filter(m => m.isCustom);
      const restoredDefaults = INITIAL_INSPIRATION_MESSAGES.map(def => {
        const existing = prev.find(p => p.id === def.id || p.text === def.text);
        return existing || def;
      });
      return [...restoredDefaults, ...customMessages];
    });
    ctx.setInspirationSettings(prev => ({
      ...prev,
      frequency: prev.frequency || 'daily',
      displayMethod: prev.displayMethod || 'both',
      source: prev.source || 'all'
    }));
    /* confetti removed */
}


export function dismissInspirationCardImpl(ctx: AppCtx) {ctx.setActiveInspirationCard(null);
    ctx.setIsInspirationDismissedToday(true);
}


export function checkAndTriggerInspirationReminderImpl(ctx: AppCtx, triggerType: 'manual' | 'app_load' | 'before_lesson' = 'app_load') {if (ctx.inspirationSettings.frequency === 'disabled' && triggerType !== 'manual') {
      return;
    }

    const todayStr = formatLocalDate();

    if (triggerType !== 'manual') {
      // Check if already shown today
      if (ctx.inspirationSettings.lastShownDate === todayStr) {
        // If already shown today and displayMethod includes in_app card, load the active card if not dismissed
        if (!ctx.isInspirationDismissedToday && ctx.inspirationSettings.lastShownMessageId && (ctx.inspirationSettings.displayMethod === 'in_app' || ctx.inspirationSettings.displayMethod === 'both')) {
          const shownMsg = ctx.inspirationMessages.find(m => m.id === ctx.inspirationSettings.lastShownMessageId);
          if (shownMsg && !ctx.activeInspirationCard) {
            ctx.setActiveInspirationCard(shownMsg);
          }
        }
        return;
      }

      // Check specific frequency rules
      if (ctx.inspirationSettings.frequency === 'before_first_lesson' && triggerType !== 'before_lesson') {
        const todaysLessons = ctx.lessons.filter(l => l.date === todayStr && l.status !== 'cancelled');
        if (todaysLessons.length === 0) {
          return; // No lessons today yet
        }
      }
    }

    // Candidate pool selection
    let candidates = ctx.inspirationMessages;
    if (ctx.inspirationSettings.source === 'favorites_only') {
      const favs = ctx.inspirationMessages.filter(m => m.isFavorite);
      if (favs.length > 0) {
        candidates = favs;
      }
    }

    if (candidates.length === 0) return;

    // Pick a message
    const randomIndex = Math.floor(Math.random() * candidates.length);
    const selectedMsg = candidates[randomIndex];

    // Update settings with lastShownDate & lastShownMessageId
    ctx.setInspirationSettings(prev => ({
      ...prev,
      lastShownDate: todayStr,
      lastShownMessageId: selectedMsg.id
    }));

    // Trigger display
    const method = ctx.inspirationSettings.displayMethod;
    if (method === 'in_app' || method === 'both') {
      ctx.setActiveInspirationCard(selectedMsg);
    }

    if (method === 'notification' || method === 'both') {
      const appNotifTitle = ctx._t('💡 إلهام وامتنان اليوم', '💡 Today\'s Inspiration', '💡 Heutige Inspiration');
      ctx.addAppNotification(appNotifTitle, selectedMsg.text, 'system', { tag: `inspiration_${todayStr}` });
    }
}


export function effectL3579Impl(ctx: AppCtx) {if (ctx.hasTriggeredInspirationLoadRef.current) return;
    ctx.hasTriggeredInspirationLoadRef.current = true;
    ctx.checkAndTriggerInspirationReminder('app_load');
}


export function effectL3592Impl(ctx: AppCtx) {ctx.notifiedLessonAlertsRef.current = ctx.notifiedLessonAlerts;
    storage.setItem('dl_notified_lesson_alerts', ctx.notifiedLessonAlerts);
}


export function effectL3597Impl(ctx: AppCtx) {if (ctx.profile.enableLessonAlerts === false && ctx.profile.enableBrowserPush === false) return;

    const checkUpcomingLessonsAlerts = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const now = new Date();
      const todayStr = formatLocalDate(now);
      const nowMins = now.getHours() * 60 + now.getMinutes();

      ctx.lessons.forEach((lesson) => {
        if (lesson.deleted || lesson.date !== todayStr || lesson.status !== 'scheduled') return;

        const timeParts = lesson.time.split(':').map(n => parseInt(n, 10));
        if (timeParts.length < 2 || isNaN(timeParts[0]) || isNaN(timeParts[1])) return;

        const lessonMins = timeParts[0] * 60 + timeParts[1];
        const diffMins = lessonMins - nowMins;

        const slotKey = lesson.groupId || lesson.studentId || lesson.id;
        const alertKey = `${slotKey}_${lesson.date}_${lesson.time}_30m`;
        if (diffMins >= 0 && diffMins <= 30 && !ctx.notifiedLessonAlertsRef.current[alertKey] && !ctx.notifiedLessonAlertsRef.current[`${lesson.id}_${lesson.date}_30m`]) {
          ctx.notifiedLessonAlertsRef.current = {
            ...ctx.notifiedLessonAlertsRef.current,
            [alertKey]: true,
            [`${lesson.id}_${lesson.date}_30m`]: true
          };
          ctx.setNotifiedLessonAlerts(prev => ({
            ...prev,
            [alertKey]: true,
            [`${lesson.id}_${lesson.date}_30m`]: true
          }));
          // S8 (sixth pass): the alerts map is in the synced settings
          // record — a newly fired alert must re-stamp it, or the peer
          // never learns this lesson was already alerted and fires too.
          ctx.bumpSettingsTimestamp();
          ctx.bumpSyncRevision();

          const studentOrGroupName = lesson.studentName || (lesson.groupName && lesson.groupName !== 'Quick Lesson' ? lesson.groupName : '') || lesson.title || ctx._t('الحصّة', 'Lesson', 'Lektion');
          const titleText = ctx.language === 'ar'
            ? `⏰ تذكير: حصّة قادمة (${diffMins === 0 ? 'الآن' : `بعد ${diffMins} دقيقة`})`
            : ctx.language === 'de'
            ? `⏰ Lektion in Kürze (${diffMins === 0 ? 'Jetzt' : `${diffMins} Min`})`
            : `⏰ Upcoming Lesson (${diffMins === 0 ? 'Now' : `in ${diffMins} mins`})`;
          const bodyText = ctx.language === 'ar'
            ? `حصّة "${studentOrGroupName}" تبدأ ${diffMins === 0 ? 'الآن' : `بعد ${diffMins} دقيقة`} في تمام الساعة ${lesson.time}!`
            : ctx.language === 'de'
            ? `Die Lektion "${studentOrGroupName}" beginnt ${diffMins === 0 ? 'jetzt' : `in ${diffMins} Minuten`} um ${lesson.time} Uhr!`
            : `Lesson "${studentOrGroupName}" starts ${diffMins === 0 ? 'now' : `in ${diffMins} mins`} at ${lesson.time}!`;

          // Avoid duplicate OS notification on native when scheduled LocalNotifications are already active (#10)
          const nativeScheduledActive = Capacitor.isNativePlatform() && ctx.notificationSettings.masterEnabled && ctx.notificationSettings.lessonReminder.enabled;

          if (ctx.profile.enableLessonAlerts !== false) {
            ctx.addAppNotification(titleText, bodyText, 'reminder', {
              lessonId: lesson.id,
              tag: `upcoming-${alertKey}`,
              skipSystemNotification: nativeScheduledActive || ctx.profile.enableBrowserPush === false
            });
          } else if (ctx.profile.enableBrowserPush && !nativeScheduledActive) {
            sendSystemNotification(titleText, bodyText, `upcoming-${alertKey}`, { lessonId: lesson.id }).catch(err => {
              console.error('Error firing push notification:', err);
            });
          }
        }
      });
    };

    checkUpcomingLessonsAlerts();
    const interval = setInterval(checkUpcomingLessonsAlerts, 20000);
    return () => clearInterval(interval);
}


export function updateProfileImpl(ctx: AppCtx, updates: Partial<TeacherProfile>) {if (updates.schoolSettings?.visitRecords && Array.isArray(updates.schoolSettings.visitRecords)) {
      ctx.setHodVisits(updates.schoolSettings.visitRecords);
    }
    ctx.setProfile(prev => {
      const updated = { ...prev, ...updates };
      storage.setItem('dl_profile', updated);
      return updated;
    });
    ctx.bumpSettingsTimestamp();
    ctx.bumpSyncRevision();
}


export function addAppNotificationImpl(ctx: AppCtx, title: string, message: string, type: 'system' | 'reminder' | 'payment', extraFields?: any) {const { skipSystemNotification, tag, ...restExtra } = extraFields || {};
    const newNotif: NotificationItem = {
      id: `notif_${type}_${Date.now()}`,
      title,
      message,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      type,
      read: false,
      ...restExtra
    };

    ctx.setNotifications(prev => [newNotif, ...prev.slice(0, 49)]);

    if (!skipSystemNotification) {
      // Mirror to native device main notification tray using deterministic tag (#10)
      sendSystemNotification(title, message, tag || type, restExtra).catch(err => {
        console.warn('Failed to dispatch native system notification:', err);
      });
    }
}


export function updateStudentCertificateNameImpl(ctx: AppCtx, studentId: string, certName: string) {ctx.setStudents(prev => prev.map(s => (s.id === studentId ? ctx.wrapMutation({ ...s, certificateName: certName } as Student) : s)));
}


export function updateStudentCertificateNamesBulkImpl(ctx: AppCtx, updates: { studentId: string; certificateName: string }[]) {const updateMap = new Map(updates.map(u => [u.studentId, u.certificateName]));
    ctx.setStudents(prev => {
      const nextList = (prev || []).map(st => {
        if (updateMap.has(st.id)) {
          return ctx.wrapMutation({ ...st, certificateName: updateMap.get(st.id)! } as Student);
        }
        return st;
      });
      return nextList;
    });
}


export function addCertificateImpl(ctx: AppCtx, cert: Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string }) {const newCert: CertificateRecord = {
      ...cert,
      id: cert.id || `cert_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: Date.now(),
      originDeviceId: ctx.syncStateRef.current?.localDeviceId || 'local',
      originRevision: ctx.syncRevisionRef.current + 1,
      deleted: false,
    };
    const tracked = ctx.wrapMutation(newCert);
    ctx.setCertificates(prev => [tracked, ...(prev || [])]);
    return tracked;
}


export function addCertificatesBulkImpl(ctx: AppCtx, certsList: (Omit<CertificateRecord, 'id' | 'createdAt'> & { id?: string })[]) {const createdList: CertificateRecord[] = certsList.map(c => {
      const newCert: CertificateRecord = {
        ...c,
        id: c.id || `cert_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        createdAt: Date.now(),
        originDeviceId: ctx.syncStateRef.current?.localDeviceId || 'local',
        originRevision: ctx.syncRevisionRef.current + 1,
        deleted: false,
      };
      return ctx.wrapMutation(newCert);
    });

    ctx.setCertificates(prev => [...createdList, ...(prev || [])]);
    return createdList;
}


export function updateCertificateImpl(ctx: AppCtx, id: string, updates: Partial<CertificateRecord>) {ctx.setCertificates(prev => (prev || []).map(c => (c.id === id ? ctx.wrapMutation({ ...c, ...updates, updatedAt: Date.now() } as CertificateRecord) : c)));
}


export function addTodoImpl(ctx: AppCtx, text: string, options?: { completed?: boolean; dueDate?: string; category?: string }) {const trimmed = text.trim();
    const newTodo: TodoItem = {
      id: `todo_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      text: trimmed,
      completed: !!options?.completed,
      dueDate: options?.dueDate,
      category: options?.category,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      version: 1,
      deleted: false,
      originDeviceId: ctx.syncStateRef.current?.localDeviceId || 'local',
      originRevision: (ctx.syncRevisionRef.current || 0) + 1
    };
    const tracked = ctx.wrapMutation(newTodo);
    ctx.setTodos(prev => [tracked, ...(prev || [])]);
    return tracked;
}


export function updateTodoImpl(ctx: AppCtx, id: string, updates: Partial<TodoItem>) {ctx.setTodos(prev => (prev || []).map(todo => {
      if (todo.id === id) {
        const updated: TodoItem = {
          ...todo,
          ...updates,
          updatedAt: Date.now(),
          version: (todo.version || 1) + 1
        };
        return ctx.wrapMutation(updated);
      }
      return todo;
    }));
}


export function toggleTodoImpl(ctx: AppCtx, id: string) {ctx.setTodos(prev => (prev || []).map(todo => {
      if (todo.id === id) {
        const updated: TodoItem = {
          ...todo,
          completed: !todo.completed,
          updatedAt: Date.now(),
          version: (todo.version || 1) + 1
        };
        return ctx.wrapMutation(updated);
      }
      return todo;
    }));
}


export function deleteTodoImpl(ctx: AppCtx, id: string) {ctx.setTodos(prev => (prev || []).map(todo => (todo.id === id ? ctx.wrapDeletion(todo) : todo)));
}


export function addSchoolNoteImpl(ctx: AppCtx, noteData: Omit<SchoolNote, 'id' | 'createdAt' | 'updatedAt' | 'originRevision' | 'originDeviceId' | 'updatedByDeviceId' | 'deleted'>) {const newNote: SchoolNote = {
      id: `snote_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      version: 1,
      ...noteData,
    };
    const tracked = ctx.wrapMutation(newNote);
    ctx.setSchoolNotes(prev => [tracked, ...(prev || [])]);
    return tracked;
}


export function updateSchoolNoteImpl(ctx: AppCtx, id: string, updates: Partial<SchoolNote>) {ctx.setSchoolNotes(prev => (prev || []).map(note => {
      if (note.id === id) {
        const updated: SchoolNote = {
          ...note,
          ...updates,
          updatedAt: Date.now(),
          version: (note.version || 1) + 1,
        };
        return ctx.wrapMutation(updated);
      }
      return note;
    }));
}


export function deleteSchoolNoteImpl(ctx: AppCtx, id: string) {ctx.setSchoolNotes(prev => (prev || []).map(note => {
      if (note.id === id) {
        return ctx.wrapDeletion(note);
      }
      return note;
    }));
}


export function getNotesForClassImpl(ctx: AppCtx, className?: string, classId?: string) {const active = getActiveRecords<SchoolNote>(ctx.schoolNotes || []);
    if (!className && !classId) return [];
    return active.filter(n => {
      if (classId && n.classId === classId) return true;
      if (className && n.className && n.className.trim().toLowerCase() === className.trim().toLowerCase()) return true;
      return false;
    });
}


export function getNotesForStudentImpl(ctx: AppCtx, studentId: string) {const active = getActiveRecords<SchoolNote>(ctx.schoolNotes || []);
    if (!studentId) return [];
    return active.filter(n => n.studentId === studentId);
}


export function getNotesForLessonImpl(ctx: AppCtx, params: { date?: string; periodNumber?: number; className?: string; lessonId?: string }) {const active = getActiveRecords<SchoolNote>(ctx.schoolNotes || []);
    return active.filter(n => {
      if (params.lessonId && n.lessonId === params.lessonId) return true;
      if (params.date && params.periodNumber !== undefined && params.className) {
        if (n.date === params.date && n.periodNumber === params.periodNumber && n.className?.trim().toLowerCase() === params.className.trim().toLowerCase()) {
          return true;
        }
      }
      return false;
    });
}


export function deleteCertificateImpl(ctx: AppCtx, id: string) {ctx.setCertificates(prev => (prev || []).map(c => (c.id === id ? ctx.wrapDeletion(c) : c)));
    if (id) {
      ctx.applyCascadePurgeTombstonesToAppState([
        {
          id: id.trim(),
          type: 'certificates',
          purgedAt: new Date().toISOString(),
          updatedAt: Date.now(),
          originRevision: (ctx.syncRevisionRef.current || 1) + 1
        }
      ]);
    }
}


export function markNotificationReadImpl(ctx: AppCtx, id: string) {ctx.setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
}


export function markAllNotificationsReadImpl(ctx: AppCtx) {ctx.setNotifications(prev => prev.map(n => ({ ...n, read: true })));
}


export function clearAllNotificationsImpl(ctx: AppCtx) {ctx.setNotifications([]);
}


export function effectL11870Impl(ctx: AppCtx) {ctx.localDataRef.current = { 
      groups: ctx.groups, 
      students: ctx.students, 
      lessons: (ctx.fullLessonsRef.current && ctx.fullLessonsRef.current.length > 0) ? ctx.fullLessonsRef.current : ctx.lessons, 
      payments: (ctx.fullPaymentsRef.current && ctx.fullPaymentsRef.current.length > 0) ? ctx.fullPaymentsRef.current : ctx.payments, 
      notifications: ctx.notifications, 
      todos: ctx.todos, 
      certificates: ctx.certificates, 
      customAiBackgrounds: ctx.customAiBackgrounds,
      settings: [ctx.teacherSettingsRecord],
      hodStudents: ctx.hodStudents,
      hodComplaints: ctx.hodComplaints,
      hodActionPlans: ctx.hodActionPlans,
      hodVisits: ctx.hodVisits,
      schoolNotes: ctx.schoolNotes,
      financeAccounts: ctx.financeAccounts,
      financeCategories: ctx.financeCategories,
      financeTransactions: ctx.financeTransactions,
      financeRecurring: ctx.financeRecurring,
      financeInstallments: ctx.financeInstallments,
      financeNotifications: ctx.financeNotifications,
      lernstudioSets: ctx.lernstudioSets,
      groupWeeklySessions: ctx.groupWeeklySessions.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingRecords: ctx.zoomMeetingRecords.map((x) => sanitizeZoomRecordForStorage(x)),
      zoomMeetingHistory: ctx.zoomMeetingHistory.map((x) => sanitizeZoomRecordForStorage(x)),
      grainRecordingMatches: ctx.grainRecordingMatches.map((x) => sanitizeZoomRecordForStorage(x))
    };
}


export function effectL11901Impl(ctx: AppCtx) {if (typeof window === 'undefined') return;
    const handleHomeworkMutated = (evt: Event) => {
      const detail = (evt as CustomEvent)?.detail;
      if (!detail || detail.assignmentsChanged) {
        autoSyncEngine.notifyMutation('homeworkAssignments', 'local_hw_update');
      }
      if (detail?.submissionsChanged) {
        autoSyncEngine.notifyMutation('homeworkSubmissions', 'local_hw_sub_update');
      }
    };
    const handleHomeworkDeleted = () => {
      autoSyncEngine.notifyMutation('homeworkAssignments', 'local_hw_delete');
      // S2 (sixth-pass 2026-12-07): a delete also changes the settings
      // record (deletedHomeworkIds / revokedShortIds tombstones) — bump
      // it so the tombstones travel in the next delta, not just the
      // (already absent) assignment list.
      ctx.setHomeworkDeletedVersion(v => v + 1);
      ctx.bumpSettingsTimestamp();
      ctx.bumpSyncRevision();
    };
    window.addEventListener('glueck-homework-sync-updated', handleHomeworkMutated);
    window.addEventListener('gluck-homework-deleted', handleHomeworkDeleted);
    return () => {
      window.removeEventListener('glueck-homework-sync-updated', handleHomeworkMutated);
      window.removeEventListener('gluck-homework-deleted', handleHomeworkDeleted);
    };
}


export function activeCertificatesImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.certificates || []));
}


export function activeNotificationsImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.notifications));
}


export function activeTodosImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.todos || []));
}


export function activeSchoolNotesImpl(ctx: AppCtx) {
  return (getActiveRecords(ctx.schoolNotes || []));
}
