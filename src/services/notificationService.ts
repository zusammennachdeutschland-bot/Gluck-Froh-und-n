import { Capacitor } from '@capacitor/core';
import { LocalNotifications, Importance } from '@capacitor/local-notifications';
import LiveTimer from './liveTimerPlugin';
import { 
  NotificationSettings, Lesson, Group, Student, PaymentRecord, 
  ScheduledNotificationItem, NotificationPriority, NotificationSound 
} from '../types';
import { formatLocalDate } from '../utils/timeUtils';
import { getSchoolSettings, calculatePeriodsTimings } from '../utils/schoolUtils';
import { safeLocalStorageSetItem } from './storageService';
import { getProjectedLessonsForRange } from '../utils/scheduleUtils';

// Helper to construct Date object for Africa/Cairo wall clock times
export function getCairoDateWithTime(dateStr: string, timeStr: string): Date {
  const localDateStr = `${dateStr}T${timeStr.padStart(5, '0')}:00`;
  const targetDate = new Date(localDateStr);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      hour12: false
    });
    const parts = formatter.formatToParts(targetDate);
    const cairoParts: Record<string, number> = {};
    parts.forEach(p => {
      if (p.type !== 'literal') {
        cairoParts[p.type] = parseInt(p.value, 10);
      }
    });
    const cairoDate = new Date(
      cairoParts.year,
      cairoParts.month - 1,
      cairoParts.day,
      cairoParts.hour === 24 ? 0 : cairoParts.hour,
      cairoParts.minute,
      cairoParts.second || 0
    );
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hrs, mins] = timeStr.split(':').map(Number);
    const desiredDate = new Date(y, m - 1, d, hrs, mins, 0);
    const diffMs = desiredDate.getTime() - cairoDate.getTime();
    return new Date(targetDate.getTime() + diffMs);
  } catch (err) {
    return targetDate;
  }
}

/** Today's date (YYYY-MM-DD) in Africa/Cairo, whatever the phone zone. */
export function getCairoDateStr(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
  } catch {
    return formatLocalDate(now);
  }
}

/** dateStr + n days (pure calendar arithmetic on the date string). */
export function addDaysToDateStr(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export interface NotificationActionHandler {
  onEndLesson?: () => void;
  onOpenLesson?: () => void;
  onCancelLesson?: () => void;
}

let activeNotification: any = null;
let isChannelCreated = false;

// Helper to convert priority level to Android Importance enum/value
const getImportanceFromPriority = (priority: NotificationPriority): Importance => {
  switch (priority) {
    case 'low': return 2 as Importance;
    case 'normal': return 3 as Importance;
    case 'high': return 4 as Importance;
    case 'max': return 5 as Importance;
    default: return 3 as Importance;
  }
};

// Helper to convert sound option to sound filename or default.
// Returning undefined instructs Android to use the device's default system sound reliably.
const getSoundFilename = (_sound: NotificationSound): string | undefined => {
  return undefined;
};

let activeChannelSettings: NotificationSettings | undefined;
let lastChannelSettingsSignature: string | null = null;

export const getNotificationChannelSettingsSignature = (settings?: NotificationSettings): string => {
  if (!settings) return 'default';
  return [
    `alarm:${settings.alarmModeEnabled !== false ? '1' : '0'}`,
    `rem:${settings.lessonReminder?.priority || 'high'}:${settings.lessonReminder?.sound || 'default'}`,
    `start:${settings.lessonStart?.priority || 'high'}:${settings.lessonStart?.sound || 'default'}`,
    `pay:${settings.paymentDue?.priority || 'default'}:${settings.paymentDue?.sound || 'default'}`,
    `sum:${settings.dailySummary?.priority || 'default'}:${settings.dailySummary?.sound || 'default'}`,
    `att:${settings.attendanceReminder?.priority || 'default'}:${settings.attendanceReminder?.sound || 'default'}`
  ].join('|');
};

export const resolveNotificationChannelId = (
  baseChannelId: string,
  settings?: NotificationSettings
): string => {
  const eff = settings || activeChannelSettings;
  if (!eff) return baseChannelId;

  switch (baseChannelId) {
    case 'lesson_alarm':
      return `lesson_alarm_v_${eff.alarmModeEnabled !== false ? 'max' : (eff.lessonReminder?.priority || 'high')}_${eff.lessonReminder?.sound || 'default'}`;
    case 'lessons_reminders':
      return `lessons_reminders_v_${eff.lessonReminder?.priority || 'high'}_${eff.lessonReminder?.sound || 'default'}`;
    case 'lesson_start':
      return `lesson_start_v_${eff.lessonStart?.priority || 'high'}_${eff.lessonStart?.sound || 'default'}`;
    case 'payment_due':
      return `payment_due_v_${eff.paymentDue?.priority || 'default'}_${eff.paymentDue?.sound || 'default'}`;
    case 'daily_summary':
      return `daily_summary_v_${eff.dailySummary?.priority || 'default'}_${eff.dailySummary?.sound || 'default'}`;
    case 'attendance_reminder':
      return `attendance_reminder_v_${eff.attendanceReminder?.priority || 'default'}_${eff.attendanceReminder?.sound || 'default'}`;
    default:
      return baseChannelId;
  }
};

// Initialize Notification Channels for Android 8.0+
export const initNotificationChannels = async (settings?: NotificationSettings) => {
  if (settings) {
    activeChannelSettings = settings;
  }
  const currentSignature = getNotificationChannelSettingsSignature(settings || activeChannelSettings);
  if (lastChannelSettingsSignature !== currentSignature) {
    isChannelCreated = false;
  }

  if (Capacitor.isNativePlatform() && !isChannelCreated) {
    try {
      const eff = settings || activeChannelSettings;
      // 0. High-Priority Pre-Lesson Alarm Channel (Heads-up banner outside app + Lock screen)
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lesson_alarm', eff),
        name: 'منبه مواعيد الحصص المسبقة (Lesson Alarms)',
        description: 'منبهات بارزة ورنين عالي لمواعيد الحصص القادمة تظهر فوق التطبيقات وعلى شاشة القفل',
        importance: (eff && eff.alarmModeEnabled === false ? getImportanceFromPriority(eff.lessonReminder.priority) : 5) as Importance,
        visibility: 1 as any, // VISIBILITY_PUBLIC -> On lock screen
        vibration: true,
        lights: true,
        lightColor: '#EF4444',
        sound: eff ? getSoundFilename(eff.lessonReminder.sound) : undefined
      });

      // 1. Lesson Reminders Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lessons_reminders', eff),
        name: 'Lesson Reminders & Active Timers',
        description: 'Notifications for class reminders and running lesson timer',
        importance: (eff ? getImportanceFromPriority(eff.lessonReminder.priority) : 5) as Importance,
        visibility: 1 as any,
        vibration: true,
        lights: true,
        lightColor: '#3B82F6',
        sound: eff ? getSoundFilename(eff.lessonReminder.sound) : undefined
      });

      // 2. Lesson Start Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lesson_start', eff),
        name: 'Lesson Start Alerts',
        description: 'Notifications when a lesson time arrives',
        importance: (eff ? getImportanceFromPriority(eff.lessonStart.priority) : 5) as Importance,
        visibility: 1 as any,
        vibration: true,
        lights: true,
        lightColor: '#10B981',
        sound: eff ? getSoundFilename(eff.lessonStart.sound) : undefined
      });

      // 3. Payment Due Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('payment_due', eff),
        name: 'Payment Due Reminders',
        description: 'Notifications for student pending payments and package renewals',
        importance: eff ? getImportanceFromPriority(eff.paymentDue.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.paymentDue.sound) : undefined
      });

      // 4. Daily Summary Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('daily_summary', eff),
        name: 'Daily Summary Reports',
        description: 'Notifications for daily teacher schedule and earnings summary',
        importance: eff ? getImportanceFromPriority(eff.dailySummary.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.dailySummary.sound) : undefined
      });

      // 5. Attendance Reminder Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('attendance_reminder', eff),
        name: 'Attendance Reminders',
        description: 'Reminders to log student attendance after class',
        importance: eff ? getImportanceFromPriority(eff.attendanceReminder.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.attendanceReminder.sound) : undefined
      });

      // Register interactive action buttons for notifications appearing outside the app
      try {
        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: 'LESSON_ALARM_ACTIONS',
              actions: [
                {
                  id: 'START_LESSON',
                  title: '▶️ بدء الحصة',
                  foreground: true,
                },
                {
                  id: 'SNOOZE_ALARM',
                  title: '⏰ غفوة 5 د',
                  foreground: false,
                },
                {
                  id: 'DISMISS_ALARM',
                  title: '✖️ إيقاف',
                  destructive: true,
                  foreground: false,
                }
              ]
            }
          ]
        });
      } catch (e) {
        console.warn('registerActionTypes notice:', e);
      }

      isChannelCreated = true;
      lastChannelSettingsSignature = currentSignature;
    } catch (err) {
      console.warn('Failed to create notification channels:', err);
    }
  }
};

/**
 * Checks if exact alarm permission is granted on Android (for reliable alarms outside the app).
 */
export const checkExactAlarmPermission = async (): Promise<boolean> => {
  if (Capacitor.isNativePlatform() && typeof (LocalNotifications as any).checkExactNotificationSetting === 'function') {
    try {
      const res = await (LocalNotifications as any).checkExactNotificationSetting();
      return res?.exact_alarm === 'granted';
    } catch {
      return true;
    }
  }
  return true;
};

/**
 * Opens the Android system settings screen to allow setting exact alarms.
 */
export const openExactAlarmSettings = async () => {
  if (Capacitor.isNativePlatform() && typeof (LocalNotifications as any).changeExactNotificationSetting === 'function') {
    try {
      await (LocalNotifications as any).changeExactNotificationSetting();
    } catch (err) {
      console.warn('Failed to open exact alarm settings:', err);
    }
  }
};

export const isNotificationSupported = (): boolean => {
  if (Capacitor.isNativePlatform()) return true;
  try {
    return typeof window !== 'undefined' && 'Notification' in window && !!window.Notification;
  } catch {
    return false;
  }
};

export const getNotificationPermission = async (): Promise<string> => {
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      return status.display; // 'granted' | 'denied' | 'prompt'
    } catch {
      return 'denied';
    }
  }

  try {
    if (!isNotificationSupported()) return 'denied';
    return Notification.permission;
  } catch {
    return 'denied';
  }
};

export const requestNotificationPermission = async (): Promise<boolean> => {
  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      const status = await LocalNotifications.requestPermissions();
      return status.display === 'granted';
    } catch (err) {
      console.warn('Failed to request native notification permissions:', err);
      return false;
    }
  }

  try {
    if (!isNotificationSupported()) return false;
    if (Notification.permission === 'granted') {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
      return true;
    }
    if (Notification.permission === 'denied') return false;

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const result = await Notification.requestPermission();
    return result === 'granted';
  } catch (err) {
    console.warn('Failed to request notification permission:', err);
    return false;
  }
};

export const openAndroidNotificationSettings = async () => {
  if (Capacitor.isNativePlatform()) {
    try {
      if (typeof (LocalNotifications as any).changeExactNotificationSetting === 'function') {
        await (LocalNotifications as any).changeExactNotificationSetting();
      } else {
        await LocalNotifications.requestPermissions();
      }
    } catch (e) {
      console.warn('Could not open Android settings:', e);
    }
  }
};

/**
 * Checks if "Display over other apps" (SYSTEM_ALERT_WINDOW) is granted on Android
 */
export const checkOverlayPermission = async (): Promise<boolean> => {
  return true;
};

export const openOverlayPermissionSettings = async () => {
  // Overlay permissions disabled per user request
};

const clearMediaSession = () => {
  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none';
    } catch {}
  }
};

export const clearActiveLessonNotification = async () => {
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.cancel({ notifications: [{ id: 9999 }] });
    } catch {}
  } else {
    try {
      if (activeNotification) {
        try {
          activeNotification.close();
        } catch {}
        activeNotification = null;
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => {
          reg.getNotifications({ tag: 'active-lesson-timer' }).then(notifs => {
            notifs.forEach(n => n.close());
          }).catch(() => {});
        }).catch(() => {});
      }
    } catch {}
  }

  clearMediaSession();
};

/**
 * System notification helpers for alerts and reminders
 */
export const computeSystemNotificationIdentity = (
  tag: string = 'general',
  title: string = '',
  body: string = '',
  extra?: Record<string, any>
): { notifId: number; uniqueTag: string } => {
  const baseTag = (tag || 'general').trim() || 'general';
  const entityId =
    extra?.lessonId ||
    extra?.paymentId ||
    extra?.studentId ||
    extra?.id ||
    '';
  const discriminator = entityId
    ? String(entityId)
    : `${title.trim()}|${body.trim()}`;
  const compositeKey = discriminator ? `${baseTag}::${discriminator}` : baseTag;
  const notifId = generateDeterministicId(compositeKey, 5000);
  const uniqueTag = entityId
    ? `${baseTag}_${String(entityId)}`
    : `${baseTag}_${notifId}`;
  return { notifId, uniqueTag };
};

export const sendSystemNotification = async (
  title: string, 
  body: string, 
  tag: string = 'general',
  extra?: Record<string, any>,
  actionTypeId?: string
): Promise<boolean> => {
  const identity = computeSystemNotificationIdentity(tag, title, body, extra);
  // S8-29: callers may pin the SAME id the scheduled reminder uses, so
  // an immediate catch-up replaces it instead of duplicating it.
  const notifId =
    typeof extra?.notificationId === 'number' && extra.notificationId > 0
      ? extra.notificationId
      : identity.notifId;
  const uniqueTag = identity.uniqueTag;

  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      
      let baseChannelId = 'lessons_reminders';
      if (tag === 'payment') baseChannelId = 'payment_due';
      if (tag === 'lessonStart') baseChannelId = 'lesson_start';
      if (tag === 'attendance') baseChannelId = 'attendance_reminder';
      if (tag.startsWith('upcoming-') || tag === 'lesson_alarm') baseChannelId = 'lesson_alarm';
      const channelId = resolveNotificationChannelId(baseChannelId);
      
      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title,
            body,
            channelId,
            smallIcon: 'ic_stat_glueck',
            largeIcon: 'ic_notif_large',
            iconColor: '#D4AF37',
            schedule: { at: new Date(Date.now() + 100) },
            actionTypeId: actionTypeId || (tag.startsWith('upcoming-') || tag === 'lesson_alarm' ? 'LESSON_ALARM_ACTIONS' : undefined),
            extra: extra || {},
            autoCancel: true,
            ongoing: false
          }
        ]
      });
      return true;
    } catch (err) {
      console.warn('Native sendSystemNotification failed:', err);
      return false;
    }
  } else {
    try {
      let perm = await getNotificationPermission();
      if (perm !== 'granted') {
        const granted = await requestNotificationPermission();
        if (!granted) return false;
        perm = 'granted';
      }

      // Check for ServiceWorker showNotification to present system-level OS banner outside browser tab
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          let reg = await navigator.serviceWorker.getRegistration();
          if (!reg) {
            reg = await navigator.serviceWorker.ready;
          }
          if (reg && reg.showNotification) {
            const isAlarm = tag.startsWith('upcoming-') || tag === 'lesson_alarm';
            const swOptions: any = {
              body,
              tag: uniqueTag,
              icon: '/icon.png',
              badge: '/notification-badge.png',
              requireInteraction: true, // Crucial: forces notification to stay on screen outside browser
              silent: false,
              renotify: true,
              vibrate: [500, 200, 500, 200, 500, 200, 800],
              data: { ...extra, lessonId: extra?.lessonId, url: window.location.href, tag, uniqueTag },
              actions: isAlarm ? [
                { action: 'start', title: '▶️ بدء الحصة' },
                { action: 'snooze', title: '⏰ غفوة 5 دقائق' },
                { action: 'dismiss', title: '✖️ إيقاف' }
              ] : undefined
            };
            await reg.showNotification(title, swOptions);
            return true;
          }
        } catch (swErr) {
          console.warn('ServiceWorker showNotification failed, trying fallback:', swErr);
        }
      }

      let dispatched = false;
      if (typeof Notification !== 'undefined') {
        try {
          const notif = new Notification(title, {
            body,
            tag: uniqueTag,
            icon: '/icon.png',
            badge: '/notification-badge.png',
            requireInteraction: true
          });

          notif.onclick = () => {
            try {
              window.focus();
              notif.close();
            } catch {}
          };
          dispatched = true;
        } catch (notifErr) {
          console.warn('Direct Notification constructor failed:', notifErr);
        }
      }

      if (dispatched && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([500, 200, 500, 200, 500]);
        } catch {}
      }
      return dispatched;
    } catch (err) {
      console.warn('Browser notification error:', err);
      return false;
    }
  }
};

/**
 * Integrates MediaSession API so lockscreen / audio bar displays running lesson
 */
const updateMediaSessionLockscreen = (
  title: string, 
  body: string, 
  handlers?: NotificationActionHandler
) => {
  try {
    if (
      typeof window === 'undefined' || 
      !('mediaSession' in navigator) || 
      !('MediaMetadata' in window) ||
      !window.MediaMetadata
    ) {
      return;
    }

    // @ts-ignore
    navigator.mediaSession.metadata = new window.MediaMetadata({
      title,
      artist: body,
      album: 'Glück fröhlich und froh',
      artwork: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }
      ]
    });

    navigator.mediaSession.setActionHandler('pause', () => {
      try {
        if (handlers?.onEndLesson) handlers.onEndLesson();
      } catch {}
    });
    navigator.mediaSession.setActionHandler('stop', () => {
      try {
        if (handlers?.onEndLesson) handlers.onEndLesson();
      } catch {}
    });
  } catch (e) {
    console.warn('MediaSession update failed:', e);
  }
};

// Deterministic numeric ID generator from string.
// Review16 #8: each purpose (offset) gets a DISJOINT 1,000,000-wide
// band starting at 1,000,000, so a reminder/start/attendance/school/
// snooze/system id can never collide with another purpose's id, nor
// with the fixed ids below 1,000,000 (active timer 9999, payment
// 40001, daily summary 50001, app-update 777001, OTA 987001) — the
// old `hash % 800000 + 100000 + offset` ranges overlapped almost
// completely, so one purpose could replace/cancel another's
// notification. Same key + purpose still yields the same stable id.
// Existing callers pass offsets 5000/10000/20000/30000/40000/60000.
const generateDeterministicId = (str: string, offset: number = 0): number => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const band = Math.max(1, Math.round(offset / 5000));
  return band * 1000000 + ((hash >>> 0) % 900000);
};

/** S8-29: the one id for a lesson's reminder, scheduled or immediate. */
export const lessonReminderNotificationId = (lessonId: string): number =>
  generateDeterministicId(`rem_${lessonId}`, 10000);

/**
 * S8-28: remove already-delivered lesson alarm notifications (the
 * scheduled ones previously had no autoCancel, so Snooze/Dismiss left
 * them sitting in the shade). Matches by lessonId when given.
 */
export const cancelDeliveredLessonNotifications = async (lessonId?: string): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const matches = (delivered.notifications || []).filter((n: any) => {
      const extra = n?.extra || {};
      const isLessonAlarm =
        extra.category === 'lessonReminder' ||
        extra.category === 'lessonStart' ||
        extra.isAlarm === true ||
        n?.actionTypeId === 'LESSON_ALARM_ACTIONS';
      if (!isLessonAlarm) return false;
      return !lessonId || String(extra.lessonId || '') === String(lessonId);
    });
    if (matches.length > 0) {
      await LocalNotifications.removeDeliveredNotifications({ notifications: matches as any });
    }
  } catch (err) {
    console.warn('cancelDeliveredLessonNotifications failed:', err);
  }
};

/**
 * S8-28: actually reschedule a snoozed lesson alarm. Previously snooze
 * only wrote an in-memory map nothing read, so it never re-fired.
 */
export const scheduleSnoozedLessonAlarm = async (params: {
  lessonId: string;
  title: string;
  body: string;
  minutes: number;
}): Promise<boolean> => {
  const delayMs = Math.max(1, params.minutes) * 60 * 1000;
  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      await LocalNotifications.schedule({
        notifications: [
          {
            // Distinct from the original reminder id so the rebuild
            // cancelling scheduled reminders does not eat the snooze…
            // (rebuild cancels by pending list; see note in AppContext).
            id: generateDeterministicId(`snooze_${params.lessonId}`, 60000),
            title: params.title,
            body: params.body,
            channelId: resolveNotificationChannelId('lesson_alarm'),
            smallIcon: 'ic_stat_glueck',
            largeIcon: 'ic_notif_large',
            iconColor: '#D4AF37',
            schedule: { at: new Date(Date.now() + delayMs) },
            actionTypeId: 'LESSON_ALARM_ACTIONS',
            extra: { lessonId: params.lessonId, isAlarm: true, category: 'lessonReminder', snoozed: true },
            autoCancel: true,
            ongoing: false
          }
        ]
      });
      return true;
    } catch (err) {
      console.warn('scheduleSnoozedLessonAlarm failed:', err);
      return false;
    }
  }
  // Web: no scheduled-notification API — re-fire while the page lives.
  setTimeout(() => {
    void sendSystemNotification(params.title, params.body, `upcoming-${params.lessonId}`, {
      lessonId: params.lessonId,
      isAlarm: true
    }, 'LESSON_ALARM_ACTIONS');
  }, delayMs);
  return true;
};

// Key for web fallback scheduled notifications
const WEB_SCHEDULED_NOTIFS_KEY = 'dl_web_scheduled_notifications';

/**
 * Get all pending scheduled local notifications
 */
export const getPendingScheduledNotifications = async (): Promise<ScheduledNotificationItem[]> => {
  if (Capacitor.isNativePlatform()) {
    try {
      const pending = await LocalNotifications.getPending();
      const seenIds = new Set<number>();
      const result: ScheduledNotificationItem[] = [];
      for (const n of pending.notifications) {
        if (n.id !== 9999 && !seenIds.has(n.id)) {
          seenIds.add(n.id);
          result.push({
            id: n.id,
            title: n.title || 'تنبيه مجدول',
            body: n.body || '',
            scheduledAt: n.schedule?.at ? new Date(n.schedule.at).toLocaleString('ar-EG') : 'قريباً',
            category: n.extra?.category || 'general',
            extra: n.extra
          });
        }
      }
      return result;
    } catch (err) {
      console.warn('Failed to fetch pending native notifications:', err);
      return [];
    }
  }

  try {
    const raw = localStorage.getItem(WEB_SCHEDULED_NOTIFS_KEY);
    if (!raw) return [];
    const items: ScheduledNotificationItem[] = JSON.parse(raw);
    const now = Date.now();
    const seenIds = new Set<number>();
    const result: ScheduledNotificationItem[] = [];
    // Filter out past items and deduplicate by ID
    for (const item of items) {
      if (new Date(item.extra?.atEpoch || 0).getTime() > now && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        result.push(item);
      }
    }
    return result;
  } catch {
    return [];
  }
};

/**
 * Cancel a specific scheduled notification by ID
 */
export const cancelScheduledNotification = async (id: number): Promise<boolean> => {
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.cancel({ notifications: [{ id }] });
    } catch (err) {
      console.warn('Failed to cancel native notification:', err);
    }
  }

  try {
    const raw = localStorage.getItem(WEB_SCHEDULED_NOTIFS_KEY);
    if (raw) {
      const items: ScheduledNotificationItem[] = JSON.parse(raw);
      const filtered = items.filter(item => item.id !== id);
      safeLocalStorageSetItem(WEB_SCHEDULED_NOTIFS_KEY, JSON.stringify(filtered));
    }
    return true;
  } catch {
    return false;
  }
};

/**
 * Cancel all pending scheduled notifications (excluding running active timer #9999)
 */
export const cancelAllScheduledNotifications = async (
  options?: { includeSnoozed?: boolean }
): Promise<boolean> => {
  let nativeOk = true;
  if (Capacitor.isNativePlatform()) {
    try {
      const pending = await LocalNotifications.getPending();
      // S8-28: a pending snooze survives schedule rebuilds (which run
      // on app open / foreground / data change); only an explicit
      // cancel-all from settings includes it.
      const toCancel = pending.notifications
        .filter(n => n.id !== 9999 && (options?.includeSnoozed === true || !(n as any).extra?.snoozed))
        .map(n => ({ id: n.id }));
      if (toCancel.length > 0) {
        await LocalNotifications.cancel({ notifications: toCancel });
      }
    } catch (err) {
      console.warn('Failed to cancel all native notifications:', err);
      nativeOk = false;
    }
  }

  try {
    localStorage.removeItem(WEB_SCHEDULED_NOTIFS_KEY);
    return nativeOk;
  } catch {
    return false;
  }
};

/**
 * Rebuilds all notification schedules based on current notification settings and app data.
 * Guarantees no duplicates, persists schedules across reboots/restarts, and respects all toggles.
 */
export const MAX_SCHEDULED_NOTIFICATIONS = 100;
export const LESSON_NOTIFICATION_WINDOW_DAYS = 14;
export const RESERVED_DAILY_SUMMARY_SLOTS = 7;
export const RESERVED_PAYMENT_DUE_SLOTS = 7;
/** R14-47: daily summary + payment reminders are scheduled this many
 * days ahead, so they keep firing if the app is not opened. */
export const RECURRING_NOTIFICATION_DAYS = 7;

/**
 * Selects up to `maxLimit` notifications while guaranteeing reserved slots
 * for `dailySummary` and `paymentDue` so lesson notifications never crowd them out.
 */
export const selectPrioritizedNotificationBatch = <T>(
  items: T[],
  getEpoch: (item: T) => number,
  getCategory: (item: T) => string | undefined,
  maxLimit: number = MAX_SCHEDULED_NOTIFICATIONS
): T[] => {
  const sortedAll = [...items].sort((a, b) => getEpoch(a) - getEpoch(b));
  if (sortedAll.length <= maxLimit) {
    return sortedAll;
  }

  const dailySummaryItems = sortedAll
    .filter(item => getCategory(item) === 'dailySummary')
    .slice(0, RESERVED_DAILY_SUMMARY_SLOTS);
  const paymentDueItems = sortedAll
    .filter(item => getCategory(item) === 'paymentDue')
    .slice(0, RESERVED_PAYMENT_DUE_SLOTS);

  const reservedSet = new Set<T>([...dailySummaryItems, ...paymentDueItems]);
  const remainingSlots = Math.max(0, maxLimit - reservedSet.size);
  const otherItems = sortedAll
    .filter(item => !reservedSet.has(item))
    .slice(0, remainingSlots);

  return [...reservedSet, ...otherItems].sort((a, b) => getEpoch(a) - getEpoch(b));
};

let rebuildScheduleQueue: Promise<{ count: number; nextScheduledTime: string | null; error?: string }> = Promise.resolve({
  count: 0,
  nextScheduledTime: null
});

/**
 * Rebuilds all notification schedules based on current notification settings and app data.
 * Guarantees no duplicates, serializes concurrent calls, uses a 14-day rolling window,
 * and caps scheduled alarms at MAX_SCHEDULED_NOTIFICATIONS (100).
 */
export const rebuildAllNotificationSchedules = (
  settings: NotificationSettings,
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  payments: PaymentRecord[],
  profile?: any,
  language?: string
): Promise<{ count: number; nextScheduledTime: string | null; error?: string }> => {
  const nextTask = rebuildScheduleQueue
    .catch(() => ({ count: 0, nextScheduledTime: null }))
    .then(() =>
      rebuildAllNotificationSchedulesInternal(
        settings,
        lessons,
        groups,
        students,
        payments,
        profile,
        language
      )
    );
  rebuildScheduleQueue = nextTask;
  return nextTask;
};

const rebuildAllNotificationSchedulesInternal = async (
  settings: NotificationSettings,
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  payments: PaymentRecord[],
  profile?: any,
  language?: string
): Promise<{ count: number; nextScheduledTime: string | null; error?: string }> => {
  // R14-16: build the new batch FIRST. The old order cancelled every
  // pending reminder up front, then swallowed a schedule failure and
  // reported the web batch size as success — reminders gone, report fine.
  if (!settings || !settings.masterEnabled) {
    await cancelAllScheduledNotifications();
    return { count: 0, nextScheduledTime: null };
  }

  // 3. Re-init native channels with configured priority & sound
  await initNotificationChannels(settings);

  const nativeNotifsToSchedule: any[] = [];
  const webNotifsStore: ScheduledNotificationItem[] = [];
  const scheduledIds = new Set<number>();
  const now = Date.now();
  const maxHorizonEpoch = now + LESSON_NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  let earliestEpoch: number | null = null;

  // Helper to register a notification
  const addNotification = (
    id: number,
    title: string,
    body: string,
    scheduleDate: Date,
    channelId: string,
    category: 'lessonReminder' | 'lessonStart' | 'paymentDue' | 'dailySummary' | 'attendanceReminder' | 'schoolLessonReminder',
    extraData: Record<string, any> = {},
    actionTypeId?: string
  ) => {
    const atEpoch = scheduleDate.getTime();
    if (atEpoch <= now) return; // Ignore past dates

    if (earliestEpoch === null || atEpoch < earliestEpoch) {
      earliestEpoch = atEpoch;
    }

    let uniqueId = id;
    while (scheduledIds.has(uniqueId)) {
      uniqueId += 1;
    }
    scheduledIds.add(uniqueId);

    nativeNotifsToSchedule.push({
      id: uniqueId,
      title,
      body,
      channelId: resolveNotificationChannelId(channelId, settings),
      smallIcon: 'ic_stat_glueck',
      largeIcon: 'ic_notif_large',
      iconColor: '#D4AF37',
      schedule: { at: scheduleDate },
      actionTypeId,
      extra: { ...extraData, category, atEpoch },
      // S8-28: tapping / acting on the notification dismisses it.
      autoCancel: true,
      ongoing: false
    });

    const notifLocale = language === 'ar' ? 'ar-EG' : language === 'de' ? 'de-DE' : 'en-US';
    webNotifsStore.push({
      id: uniqueId,
      title,
      body,
      scheduledAt: scheduleDate.toLocaleString(notifLocale, {
        weekday: 'short',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      category,
      extra: { ...extraData, atEpoch }
    });
  };

  const lang = language || 'en';
  const isAr = lang === 'ar';
  const isDe = lang === 'de';

  // -------------------------------------------------------------
  // A. LESSON REMINDERS, LESSON START & ATTENDANCE REMINDERS
  // -------------------------------------------------------------
  // R14-18: projected weekly lessons remind too — only stored lessons
  // were scheduled, so a group whose next lessons exist only as weekly
  // projections got no native reminder until a lesson row materialized.
  let projectedLessons: Lesson[] = [];
  try {
    const rangeStart = addDaysToDateStr(getCairoDateStr(new Date(now)), -1);
    const rangeEnd = addDaysToDateStr(getCairoDateStr(new Date(now)), LESSON_NOTIFICATION_WINDOW_DAYS);
    projectedLessons = getProjectedLessonsForRange(rangeStart, rangeEnd, groups || [], lessons || [])
      .filter(l => typeof l.id === 'string' && l.id.startsWith('l_auto_'));
  } catch { projectedLessons = []; }
  const upcomingLessons = [...lessons, ...projectedLessons]
    .filter(l => (l.status === 'scheduled' || l.status === 'in_progress') && !l.deleted);
  const seenLessonSlotKeys = new Set<string>();

  for (const lesson of upcomingLessons) {
    if (!lesson.date || !lesson.time) continue;

    // Parse lesson date & time (e.g. "2026-08-11" & "15:00")
    const cleanTime = lesson.time.includes(':') ? lesson.time : `${lesson.time}:00`;
    // R14-17: lesson wall time is Africa/Cairo, not the phone zone.
    const lessonStartEpoch = getCairoDateWithTime(lesson.date, cleanTime).getTime();

    if (isNaN(lessonStartEpoch)) continue;
    // Rolling 14-day window check so 365-day lessons don't flood storage or exceed OS alarm limits (#11)
    if (lessonStartEpoch > maxHorizonEpoch || lessonStartEpoch < now - 4 * 60 * 60 * 1000) continue;

    // Deduplicate lessons occupying the exact same target + date + time (#10)
    const slotTarget = lesson.groupId || lesson.studentId || lesson.studentName || lesson.id;
    const lessonSlotKey = `${slotTarget}_${lesson.date}_${cleanTime.padStart(5, '0')}`;
    if (seenLessonSlotKeys.has(lessonSlotKey)) continue;
    seenLessonSlotKeys.add(lessonSlotKey);

    const lessonDisplayName = lesson.studentName || (lesson.groupName && lesson.groupName !== 'Quick Lesson' ? lesson.groupName : '') || lesson.title || (isAr ? 'الحصّة' : isDe ? 'Lektion' : 'Lesson');

    // 1. Lesson Reminder (X minutes before)
    if (settings.lessonReminder.enabled) {
      const minutesBefore = settings.lessonReminderMinutesBefore || 15;
      const reminderEpoch = lessonStartEpoch - minutesBefore * 60 * 1000;
      if (reminderEpoch > now) {
        const isAlarm = settings.alarmModeEnabled !== false;
        const title = isAlarm
          ? (isAr ? `⏰ منبه موعد الحصّة: ${lessonDisplayName}` : isDe ? `⏰ Alarm für Lektion: ${lessonDisplayName}` : `⏰ Lesson Alarm: ${lessonDisplayName}`)
          : (isAr ? `⏰ تذكير بموعد الحصّة: ${lessonDisplayName}` : isDe ? `⏰ Erinnerung an Lektion: ${lessonDisplayName}` : `⏰ Lesson Reminder: ${lessonDisplayName}`);
        const body = isAr
          ? `حصّة ${lessonDisplayName} تبدأ بعد ${minutesBefore} دقيقة (الساعة ${lesson.time})`
          : isDe
          ? `Lektion ${lessonDisplayName} beginnt in ${minutesBefore} Minuten (${lesson.time} Uhr)`
          : `Lesson ${lessonDisplayName} starts in ${minutesBefore} mins (at ${lesson.time})`;

        addNotification(
          generateDeterministicId(`rem_${lesson.id}`, 10000),
          title,
          body,
          new Date(reminderEpoch),
          isAlarm ? 'lesson_alarm' : 'lessons_reminders',
          'lessonReminder',
          { lessonId: lesson.id, groupName: lessonDisplayName, isAlarm },
          'LESSON_ALARM_ACTIONS'
        );
      }
    }

    // 2. Lesson Start Alert
    if (settings.lessonStart.enabled) {
      if (lessonStartEpoch > now) {
        const startTitle = isAr
          ? `🔔 حان موعد حصّة: ${lessonDisplayName}`
          : isDe
          ? `🔔 Zeit für Lektion: ${lessonDisplayName}`
          : `🔔 Time for Lesson: ${lessonDisplayName}`;
        const startBody = isAr
          ? `بدأت الآن حصّة ${lessonDisplayName} (الساعة ${lesson.time})`
          : isDe
          ? `Lektion ${lessonDisplayName} startet jetzt (${lesson.time} Uhr)`
          : `Lesson ${lessonDisplayName} is starting now (at ${lesson.time})`;

        addNotification(
          generateDeterministicId(`start_${lesson.id}`, 20000),
          startTitle,
          startBody,
          new Date(lessonStartEpoch),
          'lesson_start',
          'lessonStart',
          { lessonId: lesson.id, groupName: lessonDisplayName },
          'LESSON_ALARM_ACTIONS'
        );
      }
    }

    // 3. Attendance Logging Reminder
    if (settings.attendanceReminder.enabled) {
      const duration = lesson.durationMinutes || 60;
      const attendanceRemEpoch = lessonStartEpoch + duration * 60 * 1000;
      if (attendanceRemEpoch > now) {
        const attTitle = isAr
          ? `📝 تذكير بتسجيل الحضور والغياب: ${lessonDisplayName}`
          : isDe
          ? `📝 Anwesenheit erfassen: ${lessonDisplayName}`
          : `📝 Log Attendance: ${lessonDisplayName}`;
        const attBody = isAr
          ? `لا تنسَ تسجيل حضور وغياب الطلاب لحصّة ${lessonDisplayName}`
          : isDe
          ? `Vergessen Sie nicht, die Anwesenheit für ${lessonDisplayName} einzutragen.`
          : `Don't forget to mark student attendance for ${lessonDisplayName}.`;

        addNotification(
          generateDeterministicId(`att_${lesson.id}`, 30000),
          attTitle,
          attBody,
          new Date(attendanceRemEpoch),
          'attendance_reminder',
          'attendanceReminder',
          { lessonId: lesson.id, groupName: lessonDisplayName }
        );
      }
    }
  }

  // -------------------------------------------------------------
  // B. PAYMENT DUE REMINDERS (R14-47: 7 days ahead, Cairo 10:00)
  // -------------------------------------------------------------
  if (settings.paymentDue.enabled) {
    const pendingStudents = students.filter(s =>
      s.status !== 'archived' &&
      (s.paymentStatus === 'pending' || (s.packageProgress ?? 0) >= (s.totalLessonsCount ?? 8))
    );
    if (pendingStudents.length > 0) {
      const payTitle = isAr
        ? `💰 تذكير بالمدفوعات المستحقة (${pendingStudents.length} طلاب)`
        : isDe
        ? `💰 Fällige Zahlungen (${pendingStudents.length} Schüler)`
        : `💰 Pending Payments Due (${pendingStudents.length} students)`;
      const payBody = isAr
        ? `توجد مدفوعات وتجديدات اشتراك مستحقة لـ ${pendingStudents.length} من الطلاب.`
        : isDe
        ? `Es gibt fällige Zahlungen und Paket-Verlängerungen für ${pendingStudents.length} Schüler.`
        : `There are pending fees and renewals due for ${pendingStudents.length} students.`;
      const todayCairo = getCairoDateStr(new Date(now));
      for (let day = 0; day < RECURRING_NOTIFICATION_DAYS; day++) {
        const slot = getCairoDateWithTime(addDaysToDateStr(todayCairo, day), '10:00');
        if (slot.getTime() <= now) continue;
        addNotification(40001 + day, payTitle, payBody, slot, 'payment_due', 'paymentDue',
          { studentCount: pendingStudents.length });
      }
    }
  }

  // -------------------------------------------------------------
  // C. DAILY SUMMARY (R14-47: 7 days ahead, Cairo wall time)
  // -------------------------------------------------------------
  if (settings.dailySummary.enabled) {
    const timeStr = settings.dailySummaryTime || '20:00';
    const [rawHrs, rawMins] = timeStr.split(':').map(Number);
    const hrs = Number.isFinite(rawHrs) ? rawHrs : 20;
    const mins = Number.isFinite(rawMins) ? rawMins : 0;
    const summaryTime = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    const todayCairo = getCairoDateStr(new Date(now));
    const pendingCount = students.filter(s => s.paymentStatus === 'pending').length;
    const sumTitle = isAr ? `📊 الملخص اليومي للمعلم` : isDe ? `📊 Tägliche Lehrerübersicht` : `📊 Teacher's Daily Summary`;
    for (let day = 0; day < RECURRING_NOTIFICATION_DAYS; day++) {
      const summaryDateStr = addDaysToDateStr(todayCairo, day);
      const summaryDate = getCairoDateWithTime(summaryDateStr, summaryTime);
      if (summaryDate.getTime() <= now) continue;
      // Count that day's lessons incl. projected weekly ones.
      const dayLessons = [...lessons, ...projectedLessons].filter(
        l => l.date === summaryDateStr && !l.deleted && l.status !== 'cancelled'
      );
      const seenSlots = new Set<string>();
      const summaryLessonCount = dayLessons.filter(l => {
        const key = `${l.groupId || l.studentId || l.id}_${l.time}`;
        if (seenSlots.has(key)) return false;
        seenSlots.add(key);
        return true;
      }).length;
      let summaryText = isAr ? 'ملخص اليوم: ' : isDe ? 'Tagesübersicht: ' : 'Daily Summary: ';
      const parts: string[] = [];
      if (settings.dailySummaryIncludeLessons) {
        parts.push(isAr ? `${summaryLessonCount} حصص` : isDe ? `${summaryLessonCount} Lektionen` : `${summaryLessonCount} lessons`);
      }
      if (settings.dailySummaryIncludePendingPayments) {
        parts.push(isAr ? `${pendingCount} مدفوعات معلقة` : isDe ? `${pendingCount} offene Zahlungen` : `${pendingCount} pending payments`);
      }
      summaryText += parts.join(' • ') || (isAr ? 'تأكد من مراجعة جدول الغد' : isDe ? 'Morgigen Zeitplan prüfen' : 'Check tomorrow’s schedule');
      addNotification(50001 + day, sumTitle, summaryText, summaryDate, 'daily_summary', 'dailySummary');
    }
  }

  // -------------------------------------------------------------
  // D. SCHOOL LESSON REMINDERS (5 MINUTES BEFORE)
  // -------------------------------------------------------------
  const schoolConfig = settings.schoolLessonReminder || { enabled: true, sound: 'beep', priority: 'high' };
  if (schoolConfig.enabled && profile) {
    const schoolSettings = getSchoolSettings(profile);
    const periods = calculatePeriodsTimings(schoolSettings.periodSettings);
    
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const futureDate = new Date(now + dayOffset * 24 * 60 * 60 * 1000);
      const dayKey = String(futureDate.getDay());
      const isDayActive = schoolSettings.presence[dayKey]?.active;
      const todayRecords = schoolSettings.schedule[dayKey] || [];
      const scheduledRecords = todayRecords.filter(r => r.subjectName || r.className);
      
      if (isDayActive && scheduledRecords.length > 0) {
        const dateStr = formatLocalDate(futureDate); // YYYY-MM-DD
        
        for (const record of scheduledRecords) {
          const period = periods.find(p => p.periodNumber === record.periodNumber);
          if (!period) continue;
          
          const startTime = period.startTime; // "HH:MM"
          const cleanTime = startTime.includes(':') ? startTime : `${startTime}:00`;
          const lessonStartDate = getCairoDateWithTime(dateStr, cleanTime);
          
          // Reminder should be 5 minutes before start
          const reminderDate = new Date(lessonStartDate.getTime() - 5 * 60 * 1000);
          
          if (reminderDate.getTime() > now) {
            const labelSubject = record.subjectName || '';
            const labelClass = record.className || '';
            const displayTitle = language === 'ar' 
              ? `🏫 الحصة القادمة بعد 5 دقائق` 
              : (language === 'de' ? `🏫 Nächste Stunde in 5 Min.` : `🏫 Next Lesson in 5 mins`);
            const displayBody = `${labelClass}${labelSubject ? ` · ${labelSubject}` : ''}\n${period.startTime} - ${period.endTime}`;
            
            addNotification(
              generateDeterministicId(`school_rem_${dayKey}_${record.periodNumber}_${dateStr}`, 40000),
              displayTitle,
              displayBody,
              reminderDate,
              'lessons_reminders',
              'schoolLessonReminder',
              { className: labelClass, subjectName: labelSubject }
            );
          }
        }
      }
    }
  }

  // -------------------------------------------------------------
  // SCHEDULE NATIVELY OR SAVE TO WEB STORAGE (WITH RESERVED SLOTS)
  // -------------------------------------------------------------
  const sortedNativeBatch = selectPrioritizedNotificationBatch(
    nativeNotifsToSchedule,
    item => (item.schedule?.at ? new Date(item.schedule.at).getTime() : 0),
    item => item.extra?.category,
    MAX_SCHEDULED_NOTIFICATIONS
  );

  const sortedWebBatch = selectPrioritizedNotificationBatch(
    webNotifsStore,
    item => item.extra?.atEpoch || 0,
    item => item.category,
    MAX_SCHEDULED_NOTIFICATIONS
  );

  // R14-16: swap old for new only now that the batch is built. If the
  // native schedule fails, restore the previous pending set and report
  // the failure — never a success count for reminders that do not exist.
  let scheduleError: string | null = null;
  let scheduledCount = sortedWebBatch.length;
  if (Capacitor.isNativePlatform()) {
    let previousPending: any[] = [];
    try {
      const pending = await LocalNotifications.getPending();
      previousPending = (pending.notifications || []).filter(
        (n: any) => n.id !== 9999 && !n.extra?.snoozed
      );
    } catch { previousPending = []; }
    await cancelAllScheduledNotifications();
    if (sortedNativeBatch.length > 0) {
      try {
        await LocalNotifications.schedule({ notifications: sortedNativeBatch });
        scheduledCount = sortedNativeBatch.length;
      } catch (err) {
        console.warn('Native LocalNotifications.schedule error:', err);
        scheduleError = String((err as Error)?.message || err);
        scheduledCount = 0;
        const restorable = previousPending.filter(
          (n: any) => n.schedule?.at && new Date(n.schedule.at).getTime() > Date.now()
        );
        if (restorable.length > 0) {
          try {
            await LocalNotifications.schedule({ notifications: restorable });
            scheduledCount = restorable.length;
          } catch { /* both failed: count stays 0, error reported */ }
        }
      }
    } else {
      scheduledCount = 0;
    }
  } else {
    await cancelAllScheduledNotifications();
  }

  if (!scheduleError) {
    try {
      safeLocalStorageSetItem(WEB_SCHEDULED_NOTIFS_KEY, JSON.stringify(sortedWebBatch));
    } catch (err) {
      console.warn('Failed to save web scheduled notifications:', err);
    }
  }

  const nextScheduledTimeStr = !scheduleError && earliestEpoch
    ? new Date(earliestEpoch).toLocaleString('ar-EG', {
        weekday: 'short',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : null;

  return {
    count: scheduledCount,
    nextScheduledTime: nextScheduledTimeStr,
    ...(scheduleError ? { error: scheduleError } : {})
  };
};

/**
 * Setup listeners for notification clicks and action buttons when user interacts from outside the app
 */
export const setupNotificationActionListener = (
  onAction: (action: { actionId: string; lessonId?: string; extra?: any }) => void
) => {
  const cleanups: (() => void)[] = [];

  if (Capacitor.isNativePlatform()) {
    try {
      const perfSub = LocalNotifications.addListener('localNotificationActionPerformed', (notificationAction) => {
        const actionId = notificationAction.actionId; // 'tap', 'START_LESSON', 'SNOOZE_ALARM', 'DISMISS_ALARM'
        const extra = notificationAction.notification.extra || {};
        const lessonId = extra.lessonId;
        onAction({ actionId, lessonId, extra });
      });

      const recSub = LocalNotifications.addListener('localNotificationReceived', (notification) => {
        const extra = notification.extra || {};
        // If an alarm notification is received
        if (extra.isAlarm || notification.channelId === 'lesson_alarm') {
          onAction({ actionId: 'ALARM_RECEIVED', lessonId: extra.lessonId, extra });
        }
      });

      cleanups.push(() => {
        perfSub.then(sub => sub.remove()).catch(() => {});
        recSub.then(sub => sub.remove()).catch(() => {});
      });
    } catch (e) {
      console.warn('Failed to register notification action listener:', e);
    }
  }

  // Web / PWA Service Worker message listener for outside-the-app clicks
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const messageHandler = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NOTIFICATION_ACTION') {
        const actionMap: Record<string, string> = {
          start: 'START_LESSON',
          snooze: 'SNOOZE_ALARM',
          dismiss: 'DISMISS_ALARM'
        };
        const mappedAction = actionMap[event.data.action] || event.data.action || 'tap';
        onAction({
          actionId: mappedAction,
          lessonId: event.data.lessonId,
          extra: event.data.extra
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', messageHandler);
    cleanups.push(() => {
      navigator.serviceWorker.removeEventListener('message', messageHandler);
    });
  }

  return () => {
    cleanups.forEach(fn => fn());
  };
};

/**
 * Triggers a test notification designed to pop up outside the app (Heads-Up Banner + Sound + Actions)
 */
export const sendTestOutsideNotification = async (language?: string) => {
  const isAr = language === 'ar';
  const isDe = language === 'de';
  const title = isAr
    ? '⏰ تجربة منبه موعد الحصة خارج البرنامج'
    : isDe
    ? '⏰ Test-Alarm für Lektion außerhalb der App'
    : '⏰ Test Lesson Alarm Outside App';
  const body = isAr
    ? 'هكذا يظهر منبه الحصة في أعلى الشاشة وعلى شاشة القفل عند تصغير التطبيق أو قفل الهاتف.'
    : isDe
    ? 'So erscheint der Lektionsalarm am oberen Bildschirmrand und auf dem Sperrbildschirm.'
    : 'This is how the lesson alarm appears at the top banner and lock screen when minimized.';

  await sendSystemNotification(
    title,
    body,
    'lesson_alarm',
    { isTest: true },
    'LESSON_ALARM_ACTIONS'
  );
};

