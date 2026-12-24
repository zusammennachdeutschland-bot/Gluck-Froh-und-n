import { lookupAr34RecordedToken } from '../shared/recordedTokenSynonyms';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications, Importance } from '@capacitor/local-notifications';
import LiveTimer from './liveTimerPlugin';
import { 
  NotificationSettings, Lesson, Group, Student, PaymentRecord, 
  ScheduledNotificationItem, NotificationPriority, NotificationSound 
} from '../types';
import { formatLocalDate, parseTime, formatTime, normalizeDateToISO, isValidTimeString, parseHumanNumber } from '../utils/timeUtils';
import { isGoneLessonRow, isGoneEntityRow } from '../utils/lessonUtils';
// R34: Arabic/variant tokens + gone spellings + human money —
// مجدولة lessons got no reminder, ملغاة counted in the summary,
// مؤرشف students nagged for payment, deleted:'false' hid live rows.
// Bundle team C: AR34 subset now lives in shared/recordedTokenSynonyms
// (lookupAr34RecordedToken); only this consumer's delta stays here.
const AR34_DELTA: Record<string, string> = { "قيد_التنفيذ": "in_progress", "مؤرشف": "archived", "محذوف": "deleted", "حاضر": "present", "غائب": "absent", "متأخر": "late", "أونلاين": "online", "حضوري": "offline", "نشط": "active", "نشطة": "active", "إعفاء": "exemption", "اعفاء": "exemption", "مقدم": "advance_payment", "canceled": "cancelled" };
const tok34 = (v: unknown): string => {
  const t = String(v ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return lookupAr34RecordedToken(t, AR34_DELTA) || t;
};
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const money34 = (v: unknown): number => { const n = parseHumanNumber(v); return Number.isFinite(n) ? n : 0; };
import { normalizeDigits } from '../utils/phoneUtils';
import { getSchoolSettings, calculatePeriodsTimings } from '../utils/schoolUtils';
import {
  dexieCacheAvailable, dexieCacheClearTombstone, dexieCacheDeleteWithTombstone, dexieCachePutVerified,
  migrateLocalStorageJsonToDexie, safeLocalStorageRemove,
} from './dexieCacheDb';
import { getProjectedLessonsForRange, isPhantomLesson } from '../utils/scheduleUtils';
import { alarmAudioService } from './alarmAudioService';
// Review20 P2-7 (worship parts): master-off / cancel-all / wipe must
// also stop worship alerts, and a master-on rebuild must resync them.
import { cancelWorshipNotifications } from './worship/worshipNotifications';
import { cancelFullAdhanAlarms, clearPrayerWidgetData } from './worship/adhanNative';
import { syncWorshipSchedules } from './worship/worshipSync';

// Helper to construct Date object for Africa/Cairo wall clock times
export function getCairoDateWithTime(dateStr: string, timeStr: string): Date {
  // R17-12: stored times may be 12-hour / Arabic-numeral ("5:00 PM",
  // "٥:٠٠ م") and dates Arabic-numeral — interpolating them raw built
  // an Invalid Date, so no reminder was ever scheduled for the lesson.
  // Normalise both to canonical YYYY-MM-DD / HH:MM first.
  const isoDate = normalizeDateToISO(normalizeDigits(String(dateStr || '').trim())) || String(dateStr || '');
  // Team37: corrupt wall times/dates must not silently roll or clamp
  // into a real alarm ("25:99" rang at 23:59, "2026-02-31" on Mar 3).
  // parseTime clamps by design for sorting/display; scheduling needs
  // a real time on a real calendar day, else no reminder at all.
  if (!isValidTimeString(String(timeStr || '').trim())) return new Date(NaN);
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!dateParts) return new Date(NaN);
  const checkDay = new Date(Date.UTC(+dateParts[1], +dateParts[2] - 1, +dateParts[3]));
  if (checkDay.getUTCFullYear() !== +dateParts[1]
    || checkDay.getUTCMonth() !== +dateParts[2] - 1
    || checkDay.getUTCDate() !== +dateParts[3]) return new Date(NaN);
  const cleanTime = formatTime(parseTime(String(timeStr || '00:00')));
  dateStr = isoDate;
  timeStr = cleanTime;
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

/** R18-34: today + minutes-since-midnight in Africa/Cairo. The
 * instant lesson reminder used the DEVICE zone, so a phone abroad
 * rang at the wrong hour (lesson times are Cairo wall time). */
export function getCairoNowParts(now: Date = new Date()): { dateStr: string; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const hour = Number(get('hour')) % 24;
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      minutes: hour * 60 + Number(get('minute'))
    };
  } catch {
    return { dateStr: formatLocalDate(now), minutes: now.getHours() * 60 + now.getMinutes() };
  }
}

/** dateStr + n days (pure calendar arithmetic on the date string). */
export function addDaysToDateStr(dateStr: string, days: number): string {
  // Team37: garbage input threw RangeError (toISOString on Invalid
  // Date) and "2026-02-31" rolled into March. '' = no usable date;
  // downstream Cairo conversion of '' is Invalid and schedules nothing.
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!parts || !Number.isFinite(days)) return '';
  const [y, m, d] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const base = new Date(Date.UTC(y, m - 1, d));
  if (base.getUTCFullYear() !== y || base.getUTCMonth() !== m - 1 || base.getUTCDate() !== d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(days)));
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

let activeChannelSettings: NotificationSettings | undefined;

// R18-33: sound choices were dead settings — every channel was
// created with sound: undefined (Android default) whatever Abdo
// picked. Map each choice to its bundled raw resource name
// (android/app/src/main/res/raw/<name>.wav); 'default' stays
// undefined so Android uses the device default. A missing resource
// also falls back to the default sound, never silence.
export const getSoundFilename = (sound: NotificationSound): string | undefined => {
  switch (sound) {
    case 'beep': return 'notif_beep';
    case 'chime': return 'notif_chime';
    case 'bell': return 'notif_bell';
    case 'gentle': return 'notif_gentle';
    default: return undefined;
  }
};

/** R18-33: alarm-tone choice -> bundled raw resource for the
 * lesson-alarm channel (the tone used to play only in the preview). */
export const getAlarmToneFilename = (tone: string | undefined): string => {
  switch (tone) {
    case 'loud_bell': return 'alarm_loud_bell';
    case 'radar': return 'alarm_radar';
    case 'gentle_chime': return 'alarm_gentle_chime';
    default: return 'alarm_digital';
  }
};

/** R18-33: in-app playback mapping — when a notification is
 * delivered while the app is alive, ring the CHOSEN sound/tone via
 * the synthesizer instead of relying on the one-shot system sound. */
export const notificationSoundToAlarmTone = (
  sound: NotificationSound | undefined
): 'digital' | 'loud_bell' | 'gentle_chime' | null => {
  switch (sound) {
    case 'beep': return 'digital';
    case 'bell': return 'loud_bell';
    case 'chime': return 'gentle_chime';
    case 'gentle': return 'gentle_chime';
    default: return null;
  }
};

/**
 * Spontaneous-alarm guard (2026-12-17, "صوت منبه بيشتغل مرة لوحده"):
 * Capacitor's LocalNotifications plugin fires
 * localNotificationReceived with retainUntilConsumed=true, so a
 * notification delivered while no JS listener was registered (app
 * starting, listener re-registering) is REPLAYED to the next
 * listener — and this in-app ring then played the alarm on app
 * open, long after the notification itself. The old fallback also
 * mapped every unknown channel (worship adhan/before-prayer/azkar,
 * app-update, OTA's channel-less notification, generic system
 * notifications on the reminders channel) to the lesson-reminder
 * sound, so those rang the digital alarm in-app on top of their
 * own channel sound. Only a FRESH delivery on a known lesson
 * channel may ring in-app now; channel sounds and the native
 * full-adhan exact alarm are untouched.
 */
export const IN_APP_NOTIFICATION_SOUND_FRESH_MS = 180000;

const IN_APP_SOUND_CHANNEL_PREFIXES = [
  'lesson_alarm',
  'lessons_reminders',
  'lesson_start',
  'payment_due',
  'daily_summary',
  'attendance_reminder'
] as const;

export interface InAppNotificationSoundInput {
  id?: number;
  title?: string;
  body?: string;
  channelId?: string;
  extra?: Record<string, any>;
  schedule?: { at?: string | number | Date };
}

function notificationScheduledAtMs(
  notification: InAppNotificationSoundInput
): number {
  const raw = notification.extra?.atEpoch ?? notification.schedule?.at;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string' && raw) return new Date(raw).getTime();
  return NaN;
}

export function shouldPlayInAppNotificationSound(
  notification: InAppNotificationSoundInput | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!notification) return false;
  const channelId = String(notification.channelId || '');
  const extra = notification.extra || {};
  // Worship rings through its own channels / the native adhan
  // alarm — never through the lesson-alarm synthesizer.
  if (extra.worship === true || channelId.startsWith('worship_')) return false;
  if (typeof notification.id === 'number'
    && ((notification.id >= 20000000 && notification.id <= 20999999)
      // Reserved update/timer ids (RESERVED_NOTIFICATION_IDS below).
      || notification.id === 9999
      || notification.id === 777001
      || notification.id === 987001)) {
    return false;
  }
  if (!IN_APP_SOUND_CHANNEL_PREFIXES.some(prefix => channelId.startsWith(prefix))) {
    return false;
  }
  // Generic system notifications (daily inspiration, past-pending
  // lessons) ride the lessons_reminders channel but are not lesson
  // reminders — their short channel sound is enough, no alarm tone.
  if (channelId.startsWith('lessons_reminders')
    && !extra.category && !extra.lessonId && !extra.isAlarm) {
    return false;
  }
  // Retained/stale replay: the notification already rang at its
  // scheduled time; opening the app must not ring it again.
  const atMs = notificationScheduledAtMs(notification);
  // Team37: no usable delivery timestamp = cannot prove freshness.
  // The old code rang anyway, so a retained replay of an instant /
  // snoozed alarm (extras carried no atEpoch) rang on app open hours
  // later. Channel sound already rang at delivery; in-app ring is
  // only for provably fresh deliveries. All current schedulers now
  // stamp extra.atEpoch.
  if (!Number.isFinite(atMs) || !Number.isFinite(nowMs)) return false;
  if (nowMs - atMs > IN_APP_NOTIFICATION_SOUND_FRESH_MS
    || atMs - nowMs > 60000) {
    return false;
  }
  return true;
}

const claimedInAppSoundAt = new Map<string, number>();

/** shouldPlay + one ring per delivery (duplicate listeners from
 * effect re-registration used to restart the alarm). */
export function claimInAppNotificationSound(
  notification: InAppNotificationSoundInput | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!shouldPlayInAppNotificationSound(notification, nowMs)) return false;
  const n = notification as InAppNotificationSoundInput;
  const atMs = notificationScheduledAtMs(n);
  const key = [
    typeof n.id === 'number' ? n.id : `${n.title || ''}|${n.body || ''}`,
    Number.isFinite(atMs) ? atMs : '',
    String(n.channelId || '')
  ].join('|');
  for (const [claimedKey, claimedAt] of Array.from(claimedInAppSoundAt.entries())) {
    if (nowMs - claimedAt > IN_APP_NOTIFICATION_SOUND_FRESH_MS) claimedInAppSoundAt.delete(claimedKey);
  }
  const lastClaimedAt = claimedInAppSoundAt.get(key);
  // Team37: 5s dedupe let the same retained delivery ring again on
  // a listener re-register 10s later. One delivery (same id+atEpoch)
  // rings once inside the whole freshness window; a genuinely new
  // delivery carries a new atEpoch and a different key.
  if (lastClaimedAt !== undefined
    && nowMs - lastClaimedAt < IN_APP_NOTIFICATION_SOUND_FRESH_MS) return false;
  claimedInAppSoundAt.set(key, nowMs);
  return true;
}

export function playChosenNotificationSound(channelId: string, isAlarm: boolean): void {
  const eff = activeChannelSettings;
  if (!eff || eff.masterEnabled === false) return;
  // Defense in depth (see guard above): unknown/worship/update
  // channels never fall back to the lesson-reminder alarm tone.
  if (!IN_APP_SOUND_CHANNEL_PREFIXES.some(prefix => channelId.startsWith(prefix))) return;
  try {
    if (isAlarm || channelId.startsWith('lesson_alarm')) {
      // Team37: a stale pending alarm delivered after the reminder
      // category was switched off must not ring in-app either.
      if (eff.lessonReminder?.enabled === false) return;
      if (eff.alarmModeEnabled === false) {
        const tone = notificationSoundToAlarmTone(eff.lessonReminder?.sound);
        if (tone) alarmAudioService.startAlarm(tone, 5);
        return;
      }
      alarmAudioService.startAlarm(
        eff.alarmTone || 'digital',
        eff.alarmDurationSeconds || 60
      );
      return;
    }
    const category = channelId.startsWith('lesson_start') ? eff.lessonStart
      : channelId.startsWith('payment_due') ? eff.paymentDue
      : channelId.startsWith('daily_summary') ? eff.dailySummary
      : channelId.startsWith('attendance_reminder') ? eff.attendanceReminder
      : eff.lessonReminder;
    if (category?.enabled === false) return;
    const tone = notificationSoundToAlarmTone(category?.sound);
    if (tone) alarmAudioService.startAlarm(tone, 5);
  } catch { /* audio is best-effort */ }
}

let lastChannelSettingsSignature: string | null = null;

export const getNotificationChannelSettingsSignature = (settings?: NotificationSettings): string => {
  if (!settings) return 'default';
  return [
    `alarm:${settings.alarmModeEnabled !== false ? '1' : '0'}:${settings.alarmTone || 'digital'}`,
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
      return `lesson_alarm_v2_${eff.alarmModeEnabled !== false ? 'max' : (eff.lessonReminder?.priority || 'high')}_${eff.alarmModeEnabled !== false ? (eff.alarmTone || 'digital') : (eff.lessonReminder?.sound || 'default')}`;
    case 'lessons_reminders':
      return `lessons_reminders_v2_${eff.lessonReminder?.priority || 'high'}_${eff.lessonReminder?.sound || 'default'}`;
    case 'lesson_start':
      return `lesson_start_v2_${eff.lessonStart?.priority || 'high'}_${eff.lessonStart?.sound || 'default'}`;
    case 'payment_due':
      return `payment_due_v2_${eff.paymentDue?.priority || 'default'}_${eff.paymentDue?.sound || 'default'}`;
    case 'daily_summary':
      return `daily_summary_v2_${eff.dailySummary?.priority || 'default'}_${eff.dailySummary?.sound || 'default'}`;
    case 'attendance_reminder':
      return `attendance_reminder_v2_${eff.attendanceReminder?.priority || 'default'}_${eff.attendanceReminder?.sound || 'default'}`;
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
        importance: (eff && eff.alarmModeEnabled === false ? getImportanceFromPriority(eff.lessonReminder?.priority) : 5) as Importance,
        visibility: 1 as any, // VISIBILITY_PUBLIC -> On lock screen
        vibration: true,
        lights: true,
        lightColor: '#EF4444',
        // R18-33: alarm mode rings the chosen alarm tone, not default.
        sound: eff
          ? (eff.alarmModeEnabled !== false
              ? getAlarmToneFilename(eff.alarmTone)
              : getSoundFilename(eff.lessonReminder?.sound))
          : undefined
      });

      // 1. Lesson Reminders Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lessons_reminders', eff),
        name: 'Lesson Reminders & Active Timers',
        description: 'Notifications for class reminders and running lesson timer',
        importance: (eff ? getImportanceFromPriority(eff.lessonReminder?.priority) : 5) as Importance,
        visibility: 1 as any,
        vibration: true,
        lights: true,
        lightColor: '#3B82F6',
        sound: eff ? getSoundFilename(eff.lessonReminder?.sound) : undefined
      });

      // 2. Lesson Start Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lesson_start', eff),
        name: 'Lesson Start Alerts',
        description: 'Notifications when a lesson time arrives',
        importance: (eff ? getImportanceFromPriority(eff.lessonStart?.priority) : 5) as Importance,
        visibility: 1 as any,
        vibration: true,
        lights: true,
        lightColor: '#10B981',
        sound: eff ? getSoundFilename(eff.lessonStart?.sound) : undefined
      });

      // 3. Payment Due Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('payment_due', eff),
        name: 'Payment Due Reminders',
        description: 'Notifications for student pending payments and package renewals',
        importance: eff ? getImportanceFromPriority(eff.paymentDue?.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.paymentDue?.sound) : undefined
      });

      // 4. Daily Summary Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('daily_summary', eff),
        name: 'Daily Summary Reports',
        description: 'Notifications for daily teacher schedule and earnings summary',
        importance: eff ? getImportanceFromPriority(eff.dailySummary?.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.dailySummary?.sound) : undefined
      });

      // 5. Attendance Reminder Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('attendance_reminder', eff),
        name: 'Attendance Reminders',
        description: 'Reminders to log student attendance after class',
        importance: eff ? getImportanceFromPriority(eff.attendanceReminder?.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.attendanceReminder?.sound) : undefined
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

// Fix165 K (team18 P3): overlay permission stubs removed with the
// manifest permission — no overlay window exists to grant for.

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

/** Team37: master/category switches gate immediate system alerts
 * too, not only the scheduled rebuild. addAppNotification mirrors
 * inspiration / cycle-payment / 30-min lesson alerts through here,
 * so master OFF (or paymentDue OFF) still rang the phone. Settings
 * come from the last rebuild/init; before the first rebuild, fall
 * back to the stored settings (same read worshipSync uses). The
 * explicit settings test notification (extra.isTest) always fires. */
export const isSystemNotificationAllowed = (
  tag: string,
  extra?: Record<string, any>,
  settings?: NotificationSettings | null
): boolean => {
  if (extra?.isTest === true) return true;
  let eff: any = settings ?? activeChannelSettings;
  if (!eff) {
    try {
      const raw = typeof localStorage !== 'undefined'
        ? localStorage.getItem('dl_notification_settings') : null;
      if (raw) eff = JSON.parse(raw);
    } catch { eff = undefined; }
  }
  if (!eff || typeof eff !== 'object') return true;
  if (eff.masterEnabled === false) return false;
  const t = typeof tag === 'string' ? tag : '';
  const category = t === 'payment' ? eff.paymentDue
    : t === 'lessonStart' ? eff.lessonStart
    : t === 'attendance' ? eff.attendanceReminder
    : (t.startsWith('upcoming-') || t === 'lesson_alarm') ? eff.lessonReminder
    : undefined;
  return category?.enabled !== false;
};

export const sendSystemNotification = async (
  title: string, 
  body: string, 
  tag: string = 'general',
  extra?: Record<string, any>,
  actionTypeId?: string
): Promise<boolean> => {
  const safeTag = typeof tag === 'string' && tag ? tag : 'general';
  if (!isSystemNotificationAllowed(safeTag, extra)) return false;
  const identity = computeSystemNotificationIdentity(safeTag, String(title ?? ''), String(body ?? ''), extra);
  // S8-29: callers may pin the SAME id the scheduled reminder uses, so
  // an immediate catch-up replaces it instead of duplicating it.
  // Team37: a pinned id must never land on a reserved update/timer
  // id or in the worship band (it would replace that alert), and
  // must be a positive integer Capacitor can schedule.
  const pinnedId = extra?.notificationId;
  const notifId =
    typeof pinnedId === 'number' && Number.isInteger(pinnedId) && pinnedId > 0
      && !RESERVED_NOTIFICATION_IDS.has(pinnedId)
      && !(pinnedId >= 20000000 && pinnedId <= 20999999)
      ? pinnedId
      : identity.notifId;
  // Team37: stamp delivery time so a retained replay hours later is
  // provably stale and does not ring the in-app alarm on app open.
  const stampedExtra = { ...(extra || {}), atEpoch: Date.now() };
  const uniqueTag = identity.uniqueTag;

  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      
      let baseChannelId = 'lessons_reminders';
      if (safeTag === 'payment') baseChannelId = 'payment_due';
      if (safeTag === 'lessonStart') baseChannelId = 'lesson_start';
      if (safeTag === 'attendance') baseChannelId = 'attendance_reminder';
      if (safeTag.startsWith('upcoming-') || safeTag === 'lesson_alarm') baseChannelId = 'lesson_alarm';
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
            actionTypeId: actionTypeId || (safeTag.startsWith('upcoming-') || safeTag === 'lesson_alarm' ? 'LESSON_ALARM_ACTIONS' : undefined),
            extra: stampedExtra,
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
            const isAlarm = safeTag.startsWith('upcoming-') || safeTag === 'lesson_alarm';
            const swOptions: any = {
              body,
              tag: uniqueTag,
              icon: '/icon.png',
              badge: '/notification-badge.png',
              requireInteraction: true, // Crucial: forces notification to stay on screen outside browser
              silent: false,
              renotify: true,
              vibrate: [500, 200, 500, 200, 500, 200, 800],
              data: { ...stampedExtra, lessonId: extra?.lessonId, url: window.location.href, tag: safeTag, uniqueTag },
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

/** R18-34: the INSTANT (in-app catch-up) reminder gets its OWN id
 * band. Sharing the scheduled reminder's id meant the instant one
 * replaced/cancelled the pending scheduled notification, which then
 * never rang at its correct time. */
export const instantLessonReminderNotificationId = (lessonId: string): number =>
  generateDeterministicId(`rem_instant_${lessonId}`, 70000);

/** R15-32: the one id for a lesson's snoozed alarm. */
export const snoozedLessonAlarmId = (lessonId: string): number =>
  generateDeterministicId(`snooze_${lessonId}`, 60000);

// R15-32: web snoozes are plain timers — track them so turning
// notifications off / cancelling the lesson can actually stop them
// (previously the timer was untracked and always fired).
const webSnoozeTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function __hasWebSnoozeTimerForTests(lessonId: string): boolean {
  return webSnoozeTimers.has(lessonId);
}

/** R15-32: cancel pending snoozed alarms. With lessonIds, only
 * those lessons'; without, all of them. Native: by pending extra
 * (and deterministic id when lessonIds are known, in case the
 * extra was lost). Web: clear the tracked timers. */
export const cancelSnoozedLessonAlarms = async (
  lessonIds?: string[] | null
): Promise<boolean> => {
  const wanted = lessonIds ? new Set(lessonIds.map(String)) : null;
  for (const [lessonId, timer] of Array.from(webSnoozeTimers.entries())) {
    if (!wanted || wanted.has(lessonId)) {
      clearTimeout(timer);
      webSnoozeTimers.delete(lessonId);
    }
  }
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const pending = await LocalNotifications.getPending();
    const ids = new Set<number>();
    for (const n of pending.notifications || []) {
      const extra: any = (n as any).extra || {};
      if (!extra.snoozed) continue;
      if (wanted && !wanted.has(String(extra.lessonId || ''))) continue;
      ids.add(n.id);
    }
    if (wanted) {
      for (const lessonId of wanted) ids.add(snoozedLessonAlarmId(lessonId));
    }
    if (ids.size > 0) {
      await LocalNotifications.cancel({
        notifications: Array.from(ids).map((id) => ({ id }))
      });
    }
    return true;
  } catch (err) {
    console.warn('cancelSnoozedLessonAlarms failed:', err);
    return false;
  }
};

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
 * R15-32: cancel snoozed alarms whose lesson is no longer active
 * (cancelled / deleted / completed / gone). Active = scheduled or
 * in-progress in the current rebuild's lesson set.
 */
export const pruneStaleSnoozedAlarms = async (
  activeLessonIds: Set<string>
): Promise<void> => {
  const staleWebIds = Array.from(webSnoozeTimers.keys())
    .filter((lessonId) => !activeLessonIds.has(lessonId));
  if (staleWebIds.length > 0) {
    await cancelSnoozedLessonAlarms(staleWebIds);
  }
  if (!Capacitor.isNativePlatform()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const staleIds = (pending.notifications || [])
      .filter((n: any) => n.extra?.snoozed && !activeLessonIds.has(String(n.extra?.lessonId || '')))
      .map((n: any) => ({ id: n.id }));
    if (staleIds.length > 0) {
      await LocalNotifications.cancel({ notifications: staleIds });
    }
  } catch (err) {
    console.warn('pruneStaleSnoozedAlarms failed:', err);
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
  // Team37: NaN minutes scheduled at an Invalid Date natively and
  // fired in 1ms on web (setTimeout NaN/overflow) — an instant alarm
  // instead of a snooze. Huge values overflowed the web timer the
  // same way. Master OFF means off, snoozes included (R15-32).
  if (!params?.lessonId || !Number.isFinite(params.minutes)) return false;
  if (activeChannelSettings?.masterEnabled === false) return false;
  const delayMs = Math.min(120, Math.max(1, Math.round(params.minutes))) * 60 * 1000;
  const atEpoch = Date.now() + delayMs;
  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      await LocalNotifications.schedule({
        notifications: [
          {
            // Distinct from the original reminder id so the rebuild
            // cancelling scheduled reminders does not eat the snooze…
            // (rebuild cancels by pending list; see note in AppContext).
            id: snoozedLessonAlarmId(params.lessonId),
            title: params.title,
            body: params.body,
            channelId: resolveNotificationChannelId('lesson_alarm'),
            smallIcon: 'ic_stat_glueck',
            largeIcon: 'ic_notif_large',
            iconColor: '#D4AF37',
            schedule: { at: new Date(Date.now() + delayMs) },
            actionTypeId: 'LESSON_ALARM_ACTIONS',
            extra: { lessonId: params.lessonId, isAlarm: true, category: 'lessonReminder', snoozed: true, atEpoch },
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
  const existing = webSnoozeTimers.get(params.lessonId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    webSnoozeTimers.delete(params.lessonId);
    void sendSystemNotification(params.title, params.body, `upcoming-${params.lessonId}`, {
      lessonId: params.lessonId,
      isAlarm: true
    }, 'LESSON_ALARM_ACTIONS');
  }, delayMs);
  webSnoozeTimers.set(params.lessonId, timer);
  return true;
};

// Key for web fallback scheduled notifications
const WEB_SCHEDULED_NOTIFS_KEY = 'dl_web_scheduled_notifications';

// Team 2 (2026-12-21): the web scheduled-notification list (up to
// 100 items, rewritten on every schedule rebuild) moved to Dexie;
// localStorage is essentially full and this was a hot write. Legacy
// copies migrate with read-back verification before the localStorage
// copy is dropped; when IndexedDB is unavailable the guarded
// localStorage write remains the fallback. The generation counter +
// tombstone stop a cancel-all that lands mid-write from being undone
// by the in-flight save resurrecting the cancelled list.
let webNotifsGeneration = 0;
// Serialize load/save/clear: two overlapping saves used to let the
// older one's generation-mismatch cleanup delete the newer list.
let webNotifsQueue: Promise<unknown> = Promise.resolve();
function enqueueWebNotifsOp<T>(fn: () => Promise<T>): Promise<T> {
  const run = webNotifsQueue.then(fn, fn);
  webNotifsQueue = run.catch(() => {});
  return run;
}

function loadWebScheduledNotifications(): Promise<ScheduledNotificationItem[]> {
  return enqueueWebNotifsOp(async () => {
  try {
    const { value } = await migrateLocalStorageJsonToDexie(WEB_SCHEDULED_NOTIFS_KEY);
    return Array.isArray(value) ? (value as ScheduledNotificationItem[]) : [];
  } catch {
    return [];
  }
  });
}

function saveWebScheduledNotifications(items: ScheduledNotificationItem[]): Promise<boolean> {
  return enqueueWebNotifsOp(async () => {
  const generation = ++webNotifsGeneration;
  if (await dexieCachePutVerified(WEB_SCHEDULED_NOTIFS_KEY, items)) {
    if (generation !== webNotifsGeneration) {
      // A cancel landed while this save was in flight: the cancelled
      // state wins, never resurrect the list.
      await dexieCacheDeleteWithTombstone(WEB_SCHEDULED_NOTIFS_KEY);
      safeLocalStorageRemove(WEB_SCHEDULED_NOTIFS_KEY);
      return false;
    }
    safeLocalStorageRemove(WEB_SCHEDULED_NOTIFS_KEY);
    return true;
  }
  // Team24: a successful fallback write is a post-delete rewrite —
  // clear any tombstone or the next migration eats this newer list.
  // TEST-FIX4: write localStorage directly here, NOT via
  // safeLocalStorageSetItem — R46 made this key "heavy", so the
  // guarded writer refuses it outright (returns savedInPrimaryDb=
  // false) and, with Dexie unavailable, every web reminder was lost
  // behind a "Failed to save" error. This fallback is the sole copy
  // in that case, not a mirror; quota failure still reports false.
  let fallbackSaved = false;
  try {
    if (typeof localStorage !== 'undefined') {
      const serialized = JSON.stringify(items);
      localStorage.setItem(WEB_SCHEDULED_NOTIFS_KEY, serialized);
      fallbackSaved = localStorage.getItem(WEB_SCHEDULED_NOTIFS_KEY) === serialized;
    }
  } catch { fallbackSaved = false; }
  if (fallbackSaved) await dexieCacheClearTombstone(WEB_SCHEDULED_NOTIFS_KEY).catch(() => false);
  return fallbackSaved;
  });
}

function clearWebScheduledNotifications(): Promise<boolean> {
  return enqueueWebNotifsOp(async () => {
  webNotifsGeneration++;
  const dexieOk = dexieCacheAvailable()
    ? await dexieCacheDeleteWithTombstone(WEB_SCHEDULED_NOTIFS_KEY)
    : true; // no IndexedDB: nothing to clear there
  const localOk = safeLocalStorageRemove(WEB_SCHEDULED_NOTIFS_KEY)
    || typeof localStorage === 'undefined';
  return dexieOk && localOk;
  });
}


/**
 * Pass3 P3-5: the settings queue lists lesson/general alerts only.
 * Worship owns up to ~330 pending (azkar every few minutes) and
 * buried the lesson alerts + inflated the counter; deleting one
 * there also resurrected on the next worship sync. Worship is
 * managed from worship settings; reserved update/timer alerts are
 * not user-deletable either.
 */
export const isDisplayableScheduledNotification = (
  n: { id: number; extra?: any },
): boolean => {
  if (n.id === 9999 || n.id === 777001 || n.id === 987001) return false;
  if (n.id >= 20000000 && n.id <= 20999999) return false;
  if (n.extra?.worship) return false;
  return true;
};

/**
 * Get all pending scheduled local notifications (display scope:
 * lesson/general — see isDisplayableScheduledNotification)
 */
export const getPendingScheduledNotifications = async (): Promise<ScheduledNotificationItem[]> => {
  if (Capacitor.isNativePlatform()) {
    try {
      const pending = await LocalNotifications.getPending();
      const seenIds = new Set<number>();
      const result: ScheduledNotificationItem[] = [];
      for (const n of pending.notifications) {
        if (isDisplayableScheduledNotification(n as any) && !seenIds.has(n.id)) {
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
      // Team37: OS pending order is arbitrary — the queue UI showed
      // alerts out of chronological order.
      return result.sort((a, b) =>
        (Number((a.extra as any)?.atEpoch) || 0) - (Number((b.extra as any)?.atEpoch) || 0));
    } catch (err) {
      console.warn('Failed to fetch pending native notifications:', err);
      return [];
    }
  }

  try {
    const items = await loadWebScheduledNotifications();
    const now = Date.now();
    const seenIds = new Set<number>();
    const result: ScheduledNotificationItem[] = [];
    // Filter out past items and deduplicate by ID. Team37: one
    // corrupt/null entry used to throw and hide the whole queue,
    // and legacy items without extra.atEpoch (only a scheduledAt
    // string) were invisible and uncancellable from the list.
    for (const item of items) {
      if (!item || typeof item !== 'object' || !Number.isFinite(item.id)) continue;
      const atMs = Number(item.extra?.atEpoch)
        || new Date(item.scheduledAt || 0).getTime();
      if (isDisplayableScheduledNotification(item)
        && atMs > now && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        result.push(item);
      }
    }
    return result.sort((a, b) =>
      (Number(a.extra?.atEpoch) || new Date(a.scheduledAt || 0).getTime() || 0)
      - (Number(b.extra?.atEpoch) || new Date(b.scheduledAt || 0).getTime() || 0));
  } catch {
    return [];
  }
};

/**
 * Cancel a specific scheduled notification by ID
 */
export const cancelScheduledNotification = async (id: number): Promise<boolean> => {
  // Team37: the queue lists lesson/general alerts only; cancelling a
  // reserved update/timer or worship id by number must not succeed
  // through this path, and a failed native cancel must not report
  // success (Boody told Abdo the alert was cancelled while it rang).
  if (!Number.isInteger(id) || id <= 0) return false;
  if (RESERVED_NOTIFICATION_IDS.has(id) || (id >= 20000000 && id <= 20999999)) return false;
  let nativeOk = true;
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.cancel({ notifications: [{ id }] });
    } catch (err) {
      console.warn('Failed to cancel native notification:', err);
      nativeOk = false;
    }
  }

  try {
    const items = await loadWebScheduledNotifications();
    let webOk = true;
    if (items.length > 0) {
      webOk = await saveWebScheduledNotifications(items.filter(item => item?.id !== id));
    }
    return Capacitor.isNativePlatform() ? nativeOk : webOk;
  } catch {
    return false;
  }
};

/**
 * R16-29: notifications owned by other subsystems, scheduled to fire
 * ~immediately (APK update 777001, OTA update 987001, active-lesson
 * timer 9999). A schedule rebuild landing in that sub-second window
 * used to cancel them before delivery — and the APK alert's
 * once-per-version flag was already set, so it never re-fired.
 * Rebuilds preserve them; only an explicit cancel-all / wipe
 * (includeReserved) removes them.
 */
export const RESERVED_NOTIFICATION_IDS: ReadonlySet<number> = new Set([9999, 777001, 987001]);

export const shouldCancelPendingNotification = (
  n: { id: number; extra?: any },
  options?: { includeSnoozed?: boolean; includeReserved?: boolean }
): boolean => {
  if (RESERVED_NOTIFICATION_IDS.has(n.id) && options?.includeReserved !== true) return false;
  // Worship (prayer/azkar) notifications own the 20M id band and are
  // rescheduled by worshipSync; lesson rebuilds must not eat them.
  if (n.id >= 20000000 && n.id <= 20999999 && options?.includeReserved !== true) return false;
  if ((n as any).extra?.worship && options?.includeReserved !== true) return false;
  if ((n as any).extra?.snoozed && options?.includeSnoozed !== true) return false;
  return true;
};

/**
 * Cancel all pending scheduled notifications (excluding reserved
 * update/timer notifications and snoozes, unless explicitly included)
 */
export const cancelAllScheduledNotifications = async (
  options?: { includeSnoozed?: boolean; includeReserved?: boolean }
): Promise<boolean> => {
  // R15-32: an explicit cancel-all (settings / wipe / master off)
  // must also stop web snooze timers, not only native pending ones.
  let snoozeOk = true;
  if (options?.includeSnoozed === true) {
    snoozeOk = await cancelSnoozedLessonAlarms();
  }
  let nativeOk = true;
  if (Capacitor.isNativePlatform()) {
    try {
      const pending = await LocalNotifications.getPending();
      // S8-28: a pending snooze survives schedule rebuilds (which run
      // on app open / foreground / data change); only an explicit
      // cancel-all from settings includes it. R16-29: same for the
      // reserved update/timer notifications.
      const toCancel = pending.notifications
        .filter(n => shouldCancelPendingNotification(n as any, options))
        .map(n => ({ id: n.id }));
      if (toCancel.length > 0) {
        await LocalNotifications.cancel({ notifications: toCancel });
      }
    } catch (err) {
      console.warn('Failed to cancel all native notifications:', err);
      nativeOk = false;
    }
  }

  // Review20 P2-7: explicit cancel-all/wipe (includeReserved) also
  // cancels the native full-adhan alarms (not Capacitor notifications,
  // so the pending-cancel above never touched them) and clears the
  // prayer widget data. Ordinary rebuilds must NOT do this.
  if (options?.includeReserved === true && Capacitor.isNativePlatform()) {
    await cancelFullAdhanAlarms();
    await clearPrayerWidgetData();
  }

  const webOk = await clearWebScheduledNotifications().catch(() => false);
  // R19-22: report the failure that matters on this platform —
  // a web-store cleanup failure on native must not read as a
  // failed native cancel (and vice versa).
  return snoozeOk && (Capacitor.isNativePlatform() ? nativeOk : webOk);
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
  // Team37: a limit below the reserved-slot count (or NaN/negative)
  // returned MORE than the cap — the OS alarm limit this exists for.
  const limit = Number.isFinite(maxLimit) ? Math.max(0, Math.floor(maxLimit)) : MAX_SCHEDULED_NOTIFICATIONS;
  const sortedAll = [...items].sort((a, b) =>
    (Number.isFinite(getEpoch(a)) ? getEpoch(a) : 0)
    - (Number.isFinite(getEpoch(b)) ? getEpoch(b) : 0));
  if (sortedAll.length <= limit) {
    return sortedAll;
  }
  if (limit === 0) return [];

  const dailySummaryItems = sortedAll
    .filter(item => getCategory(item) === 'dailySummary')
    .slice(0, RESERVED_DAILY_SUMMARY_SLOTS);
  const paymentDueItems = sortedAll
    .filter(item => getCategory(item) === 'paymentDue')
    .slice(0, RESERVED_PAYMENT_DUE_SLOTS);

  const reservedSet = new Set<T>(
    [...dailySummaryItems, ...paymentDueItems]
      .sort((a, b) => getEpoch(a) - getEpoch(b))
      .slice(0, limit)
  );
  const remainingSlots = Math.max(0, limit - reservedSet.size);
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
    // Team37: record the OFF settings — activeChannelSettings kept
    // the previous ON copy, so immediate alerts and the in-app ring
    // still fired after master was switched off.
    if (settings) activeChannelSettings = settings;
    // R15-32: master OFF means off — a snoozed alarm used to survive
    // this rebuild (cancel-all excluded snoozed by default) and ring
    // anyway minutes later.
    const cancelled = await cancelAllScheduledNotifications({ includeSnoozed: true });
    // Review20 P2-7: master OFF also stops worship (adhan/before/
    // azkar/sahoor + native full-adhan alarms), which the lesson
    // cancel above deliberately exempts.
    if (Capacitor.isNativePlatform()) {
      await cancelWorshipNotifications();
      await cancelFullAdhanAlarms();
    }
    // R19-22: master OFF with a failed cancel means old reminders
    // may still ring — report it, never a clean "off".
    return cancelled
      ? { count: 0, nextScheduledTime: null }
      : { count: 0, nextScheduledTime: null, error: 'Failed to cancel existing notifications; some reminders may still fire.' };
  }

  // Team37: settings/collections arrive from storage, sync and
  // backup restore — a missing category or null collection used to
  // throw here, rejecting the rebuild and leaving the previous
  // (stale) schedule armed. Missing category = its default (on);
  // only an explicit enabled:false silences a category.
  const safeLessons = (Array.isArray(lessons) ? lessons : []).filter(l => l && typeof l === 'object');
  const safeGroups = (Array.isArray(groups) ? groups : []).filter(g => g && typeof g === 'object');
  const safeStudents = (Array.isArray(students) ? students : []).filter(st => st && typeof st === 'object');
  const catOn = (c: any) => c?.enabled !== false;
  const minutesBefore = Number.isFinite(settings.lessonReminderMinutesBefore)
    ? Math.min(720, Math.max(1, Math.round(settings.lessonReminderMinutesBefore)))
    : 15;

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
    if (!Number.isFinite(atEpoch) || atEpoch <= now) return; // past/invalid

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
    projectedLessons = getProjectedLessonsForRange(rangeStart, rangeEnd, safeGroups, safeLessons)
      .filter(l => typeof l.id === 'string' && l.id.startsWith('l_auto_'));
  } catch { projectedLessons = []; }
  const upcomingLessons = [...safeLessons, ...projectedLessons]
    .filter(l => l && (tok34(l.status) === 'scheduled' || tok34(l.status) === 'in_progress') && !isGoneLessonRow(l)) // R34
    // CROSS165-X1 (neighbour of FIX165-A 21-P2): native reminders
    // still rang for an archived student's phantom lesson (and an
    // archived group's unstarted lessons) — students/groups were
    // already parameters here, just never consulted in this section.
    .filter(l => !isPhantomLesson(l, safeStudents, safeGroups));
  // R15-32: a snooze for a lesson that has since been cancelled,
  // deleted or completed must not ring. Rebuilds run on data change
  // (debounced) and on foreground, well inside the 5-minute snooze.
  await pruneStaleSnoozedAlarms(new Set(upcomingLessons.map(l => String(l.id))));
  const seenLessonSlotKeys = new Set<string>();

  for (const lesson of upcomingLessons) {
    if (!lesson.date || !lesson.time) continue;

    // Parse lesson date & time (e.g. "2026-08-11" & "15:00")
    const cleanTime = formatTime(parseTime(lesson.time)); // R17-12 canonical HH:MM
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
    if (catOn(settings.lessonReminder)) {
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
    if (catOn(settings.lessonStart)) {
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
    if (catOn(settings.attendanceReminder)) {
      // Team37: corrupt duration rang attendance before the lesson
      // (negative) or years later, eating a cap slot (huge).
      const duration = Number.isFinite(lesson.durationMinutes) && lesson.durationMinutes > 0
        ? Math.min(720, lesson.durationMinutes) : 60;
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
  if (catOn(settings.paymentDue)) {
    const pendingStudents = safeStudents.filter(s =>
      // Team37: deleted students still counted, and a zero
      // totalLessonsCount made progress>=0 true forever (daily
      // payment alert for a student who owes nothing).
      !isGoneEntityRow(s) && // R34
      (tok34(s.paymentStatus) === 'pending' // R34 معلق
        || (money34(s.totalLessonsCount ?? 8) > 0 // R34 Arabic counts
          && money34(s.packageProgress) >= money34(s.totalLessonsCount ?? 8)))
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
  if (catOn(settings.dailySummary)) {
    const timeStr = settings.dailySummaryTime || '20:00';
    // R17-12: "8:00 PM" / Arabic numerals must not collapse to 08:00/NaN.
    // Team37: "25:99" clamped to a 23:59 nightly summary — invalid
    // times fall back to the 20:00 default instead.
    const summaryTime = isValidTimeString(String(timeStr).trim())
      ? formatTime(parseTime(String(timeStr)))
      : '20:00';
    const todayCairo = getCairoDateStr(new Date(now));
    // R17-37: archived students are gone — the payment-due section above
    // already excludes them; the daily summary count must too.
    const pendingCount = new Set(safeStudents.filter(s => !isGoneEntityRow(s) && tok34(s.paymentStatus) === 'pending').map(s => trimId34(s.id) || s)).size; // R34 dup/padded
    const sumTitle = isAr ? `📊 الملخص اليومي للمعلم` : isDe ? `📊 Tägliche Lehrerübersicht` : `📊 Teacher's Daily Summary`;
    for (let day = 0; day < RECURRING_NOTIFICATION_DAYS; day++) {
      const summaryDateStr = addDaysToDateStr(todayCairo, day);
      const summaryDate = getCairoDateWithTime(summaryDateStr, summaryTime);
      if (summaryDate.getTime() <= now) continue;
      // Count that day's lessons incl. projected weekly ones.
      const dayLessons = [...safeLessons, ...projectedLessons].filter(
        // Team37: archived/phantom lessons inflated the count, and
        // "5:00 PM" vs "17:00" duplicates counted twice.
        l => l && normalizeDateToISO(l.date || '') === summaryDateStr && !isGoneLessonRow(l) && tok34(l.status) !== 'cancelled' // R34
          && !isPhantomLesson(l, safeStudents, safeGroups)
      );
      const seenSlots = new Set<string>();
      const summaryLessonCount = dayLessons.filter(l => {
        const key = `${l.groupId || l.studentId || l.id}_${formatTime(parseTime(String(l.time || '')))}`;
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
  // Team37: corrupt school settings threw out of the whole rebuild,
  // leaving every lesson reminder on the stale previous schedule.
  try {
  if (schoolConfig.enabled !== false && profile) {
    const schoolSettings = getSchoolSettings(profile);
    const periods = calculatePeriodsTimings(schoolSettings.periodSettings);
    
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      // R17-33: the school day is a Cairo day. Deriving the weekday /
      // date from the phone zone picked the wrong school day near
      // midnight on a phone set to another zone, then scheduled that
      // wrong day at Cairo wall time.
      const dateStr = addDaysToDateStr(getCairoDateStr(new Date(now)), dayOffset);
      const [cy, cm, cd] = dateStr.split('-').map(Number);
      const dayKey = String(new Date(Date.UTC(cy, cm - 1, cd)).getUTCDay());
      const isDayActive = schoolSettings.presence[dayKey]?.active;
      const todayRecords = schoolSettings.schedule[dayKey] || [];
      const scheduledRecords = todayRecords.filter(r => r.subjectName || r.className);
      
      if (isDayActive && scheduledRecords.length > 0) {

        for (const record of scheduledRecords) {
          const period = periods.find(p => p.periodNumber === record.periodNumber);
          if (!period) continue;
          
          const startTime = period.startTime; // "HH:MM"
          const cleanTime = formatTime(parseTime(startTime)); // R17-12 canonical HH:MM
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
  } catch (err) {
    console.warn('School lesson reminders skipped:', err);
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
        (n: any) => shouldCancelPendingNotification(n)
      );
    } catch { previousPending = []; }
    const cancelledOld = await cancelAllScheduledNotifications();
    if (!cancelledOld) {
      // R19-22: scheduling the new batch over a failed cancel
      // left cancelled/rescheduled lessons' old reminders in the
      // OS queue to ring later, beside the new set. Keep the old
      // set (still mostly valid), schedule nothing, report it.
      return {
        count: 0,
        nextScheduledTime: null,
        error: 'Failed to cancel existing notifications; new schedule was not applied.'
      };
    }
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
    const cancelledOld = await cancelAllScheduledNotifications();
    if (!cancelledOld) {
      scheduleError = 'Failed to cancel existing notifications; new schedule was not applied.';
      scheduledCount = 0;
    }
  }

  if (!scheduleError) {
    try {
      const savedWeb = await saveWebScheduledNotifications(sortedWebBatch);
      // Team37: on web the store IS the schedule — a failed save
      // after cancelling the old list reported a success count for
      // reminders that do not exist. Native count comes from the OS.
      if (!savedWeb && !Capacitor.isNativePlatform()
        && (typeof localStorage !== 'undefined' || dexieCacheAvailable())) {
        scheduleError = 'Failed to save scheduled notifications; reminders were not applied.';
        scheduledCount = 0;
      }
    } catch (err) {
      console.warn('Failed to save web scheduled notifications:', err);
      if (!Capacitor.isNativePlatform()
        && (typeof localStorage !== 'undefined' || dexieCacheAvailable())) {
        scheduleError = 'Failed to save scheduled notifications; reminders were not applied.';
        scheduledCount = 0;
      }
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

  // Review20 P2-7: master back ON (or any rebuild) resyncs worship
  // schedules too — turning master on used to leave worship dead
  // until the next app start/settings change. Fire-and-forget: the
  // lesson result must not wait on the worship scheduler.
  void syncWorshipSchedules().catch(() => undefined);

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
        const channelId = String(notification.channelId || '');
        // R18-33: ring the chosen sound/alarm tone in-app — but only
        // for a fresh lesson-channel delivery. Capacitor retains
        // this event until a listener registers, so an unguarded
        // ring replayed the alarm spontaneously on app open, and
        // worship/update notifications rang the lesson alarm too.
        if (claimInAppNotificationSound(notification as any)) {
          playChosenNotificationSound(channelId, Boolean(extra.isAlarm));
        }
        // If an alarm notification is received
        if (extra.isAlarm || channelId.startsWith('lesson_alarm')) {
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

