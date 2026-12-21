/**
 * Worship local notifications (worship core, 2026-12-17):
 * adhan + before-prayer reminders (3-day horizon), periodic azkar
 * (next 24h, quiet-mode aware) and a Ramadan sahoor alarm.
 *
 * Follows notificationService.ts patterns: own versioned channels
 * with the bundled raw sounds (notif_* / alarm_*), smallIcon
 * ic_stat_glueck, extra payload, registerActionTypes.
 * Native Android only — on web every entry point is a no-op
 * (planning still works, for UI/tests).
 *
 * ID band: notificationService uses 1,000,000-wide bands
 * (1,2,4,6,8,12,14 million) plus fixed ids < 1,000,000.
 * Worship owns 20,000,000–20,999,999, disjoint from all of those.
 *
 * INTEGRATION NOTE: rebuildAllNotificationSchedules cancels every
 * pending notification except snoozed/reserved ones, so it would eat
 * worship notifications too. Whoever wires this in must either exempt
 * ids in this band / extra.worship === true in
 * shouldCancelPendingNotification, or call
 * rescheduleWorshipNotifications() after each rebuild. Rescheduling
 * is idempotent (deterministic ids, cancel-then-schedule), so calling
 * it on app open / foreground / settings change is always safe.
 * Notification permission is NOT requested here — the UI toggle
 * should use the existing requestNotificationPermission() first.
 */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { Importance, LocalNotificationSchema } from '@capacitor/local-notifications';
import {
  ADHAN_PRAYERS,
  PRAYER_LABELS_AR,
  PrayerName,
  addDaysToDateStr,
  cairoDateStr,
  cairoInstant,
  cairoMinutesOfDay,
  computePrayerTimes,
  formatPrayerTimeAr,
  getCityById,
  isRamadanDateStr,
  isRealDateStr,
} from './prayerTimes';
import { WorshipSettings, getWorshipSettings, normalizeWorshipSettings } from './worshipSettings';

export const WORSHIP_NOTIFICATION_ID_BASE = 20000000;
export const WORSHIP_NOTIFICATION_ID_MAX = 20999999;

// R23 R28: Arabic-Indic digits in dates/slots/ids fell back to
// today/slot 0 or read as outside the worship band.
const asciiDigits = (v: string): string =>
  v.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
   .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0));
const notifNumber = (v: unknown): number =>
  typeof v === 'number' ? v
  : typeof v === 'string' && v.trim() ? Number(asciiDigits(v.trim())) : NaN;
const instantMs = (v: unknown): number => {
  if (v instanceof Date) return v.getTime();
  const n = notifNumber(v);
  if (Number.isFinite(n) && n > 0) return n;
  return typeof v === 'string' ? Date.parse(asciiDigits(v.trim())) : NaN;
};

export function isWorshipNotificationId(id: number): boolean {
  const n = notifNumber(id);
  return Number.isInteger(n)
    && n >= WORSHIP_NOTIFICATION_ID_BASE
    && n <= WORSHIP_NOTIFICATION_ID_MAX;
}

export type WorshipNotificationKind = 'adhan' | 'beforePrayer' | 'sahoor' | 'azkar';

/**
 * Channel ids are v2 (2026-12-17 heads-up fix, "مش بتظهر عائمة"):
 * Android freezes a channel's importance/sound/vibration at first
 * creation — re-creating a v1 id with new values is silently
 * ignored, and a v1 channel the user/OEM demoted stays demoted.
 * The v1 azkar channel was IMPORTANCE_DEFAULT (3) with vibration
 * off, which NEVER peeks/heads-up by design; fresh v2 ids are the
 * only way to guarantee every worship kind floats. Legacy v1 ids
 * are deleted in initWorshipNotificationChannels so Android
 * settings shows only the live channels.
 */
export const WORSHIP_CHANNELS: Record<WorshipNotificationKind, string> = {
  adhan: 'worship_adhan_v3',
  beforePrayer: 'worship_reminder_v2',
  sahoor: 'worship_sahoor_v2',
  azkar: 'worship_azkar_v2',
};

export const LEGACY_WORSHIP_CHANNEL_IDS: readonly string[] = [
  // v2 adhan may have been created soundless by the native fallback
  // before the app ever opened (pass2 P2-1) — frozen silent, delete it.
  'worship_adhan_v2',
  'worship_adhan_v1',
  'worship_reminder_v1',
  'worship_sahoor_v1',
  'worship_azkar_v1',
];

export interface WorshipChannelSpec {
  kind: WorshipNotificationKind;
  id: string;
  name: string;
  description: string;
  /** Android importance: heads-up/peek requires >= 4 (HIGH). */
  importance: Importance;
  sound: string;
  vibration: boolean;
}

/**
 * Every worship channel is HIGH-or-above with a sound AND
 * vibration: importance >= 4 is what makes Android float the
 * notification (heads-up) instead of only filing it in the shade,
 * and sound/vibration is the alert that accompanies the peek.
 * (Capacitor hardcodes PRIORITY_DEFAULT on the notification
 * itself, so on Android 8+ the channel is the only lever.)
 */
export const WORSHIP_CHANNEL_SPECS: readonly WorshipChannelSpec[] = [
  {
    kind: 'adhan', id: WORSHIP_CHANNELS.adhan,
    name: 'الأذان (Adhan)', description: 'تنبيه عند دخول وقت كل صلاة',
    importance: 5 as Importance, sound: 'notif_bell', vibration: true,
  },
  {
    kind: 'beforePrayer', id: WORSHIP_CHANNELS.beforePrayer,
    name: 'التذكير قبل الصلاة (Before Prayer)',
    description: 'تذكير قبل وقت الصلاة بعدد دقائق تختاره',
    importance: 4 as Importance, sound: 'notif_chime', vibration: true,
  },
  {
    kind: 'sahoor', id: WORSHIP_CHANNELS.sahoor,
    name: 'منبه السحور (Sahoor)', description: 'منبه السحور قبل الفجر في رمضان',
    importance: 5 as Importance, sound: 'alarm_gentle_chime', vibration: true,
  },
  {
    kind: 'azkar', id: WORSHIP_CHANNELS.azkar,
    name: 'الأذكار الدورية (Azkar)', description: 'تذكير دوري بالأذكار والأدعية',
    // Was importance 3 + vibration false: shade-only, never floating.
    importance: 4 as Importance, sound: 'notif_gentle', vibration: true,
  },
];

export const WORSHIP_ACTION_TYPE_ID = 'WORSHIP_ACTIONS';

/** Adhan/before/sahoor horizon: today + the next two Cairo days. */
export const WORSHIP_HORIZON_DAYS = 3;
/** Azkar horizon: the next 24 hours, hard-capped. */
export const AZKAR_HORIZON_HOURS = 24;
// Pass2 P3: 120 capped 5-minute azkar at 10h of the 24h horizon.
// 288 = a full day at the fastest interval (id stride is 288/day).
export const MAX_AZKAR_NOTIFICATIONS = 288;

export interface PlannedWorshipNotification {
  id: number;
  kind: WorshipNotificationKind;
  title: string;
  body: string;
  at: Date;
  channelId: string;
  prayer?: PrayerName;
  dateStr: string;
  extra: { worship: true; kind: WorshipNotificationKind; prayer?: PrayerName; dateStr: string };
}

/** Small built-in rotation: salawat, istighfar, short duas. */
export const AZKAR_TEXTS: readonly { title: string; body: string }[] = [
  { title: 'صلِّ على النبي ﷺ', body: 'اللهم صلِّ وسلم وبارك على سيدنا محمد' },
  { title: 'استغفر الله', body: 'أستغفر الله العظيم الذي لا إله إلا هو الحي القيوم وأتوب إليه' },
  { title: 'سبحان الله وبحمده', body: 'سبحان الله وبحمده، سبحان الله العظيم' },
  { title: 'لا إله إلا الله', body: 'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير' },
  { title: 'الحمد لله', body: 'الحمد لله على كل حال، ونعوذ بالله من حال أهل النار' },
  { title: 'الله أكبر', body: 'الله أكبر كبيرًا، والحمد لله كثيرًا، وسبحان الله بكرةً وأصيلًا' },
  { title: 'لا حول ولا قوة إلا بالله', body: 'لا حول ولا قوة إلا بالله العلي العظيم — كنز من كنوز الجنة' },
  { title: 'دعاء', body: 'اللهم إني أسألك العفو والعافية في الدنيا والآخرة' },
  { title: 'دعاء', body: 'ربنا آتنا في الدنيا حسنة وفي الآخرة حسنة وقنا عذاب النار' },
  { title: 'يا مقلب القلوب', body: 'يا مقلب القلوب ثبت قلبي على دينك' },
  { title: 'حسبنا الله', body: 'حسبنا الله ونعم الوكيل' },
  { title: 'اللهم أعني', body: 'اللهم أعني على ذكرك وشكرك وحسن عبادتك' },
];

const KIND_ID_OFFSET: Record<WorshipNotificationKind, number> = {
  adhan: 0,
  beforePrayer: 200000,
  sahoor: 400000,
  azkar: 600000,
};

function dayNumber(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

/**
 * Deterministic id inside the worship band: same kind+date+slot
 * always yields the same id, so rescheduling replaces, never dupes.
 * slot: prayer index (adhan/before), 0 (sahoor), or the Cairo
 * minute-of-day (azkar).
 */
export function worshipNotificationId(
  kind: WorshipNotificationKind,
  dateStr: string,
  slot: number,
): number {
  // Team36: junk date gave a NaN id; an out-of-range slot escaped
  // the worship band (cancel-by-band then missed it, and it could
  // collide with another kind/day — azkar minute 1440 == next
  // day minute 0). Always land inside the band.
  // R23 R25: a junk kind gave a NaN id outside the worship band, a
  // string slot collapsed to slot 0 (colliding ids), and a padded
  // date fell back to today.
  const kindKey = typeof kind === 'string'
    ? kind.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
  const safeKind: WorshipNotificationKind =
    kindKey === 'azkar' ? 'azkar'
    : kindKey === 'sahoor' ? 'sahoor'
    : kindKey === 'beforeprayer' ? 'beforePrayer'
    : 'adhan';
  const cleanDate = typeof dateStr === 'string' ? asciiDigits(dateStr.trim()) : '';
  const safeDate = isRealDateStr(cleanDate) ? cleanDate : cairoDateStr();
  const slotNum = notifNumber(slot);
  const safeSlot = Number.isFinite(slotNum) ? Math.floor(slotNum) : 0;
  if (safeKind === 'azkar') {
    // minute-of-day slot needs a wider stride; 1000-day cycle is far
    // beyond the 24h horizon and cancel-by-band cleans up old ids.
    const minute = Math.min(1439, Math.max(0, safeSlot));
    // Review23 R6: pre-1970 dates give a negative dayNumber and JS
    // % keeps the sign, escaping the worship band below BASE
    // (cancel-by-band then missed the id). Positive modulo.
    return WORSHIP_NOTIFICATION_ID_BASE + KIND_ID_OFFSET.azkar
      + (((dayNumber(safeDate) % 1000) + 1000) % 1000) * 288 + Math.floor(minute / 5);
  }
  const bounded = Math.min(15, Math.max(0, safeSlot));
  return WORSHIP_NOTIFICATION_ID_BASE + KIND_ID_OFFSET[safeKind]
    + (((dayNumber(safeDate) % 9000) + 9000) % 9000) * 16 + bounded;
}

function isAzkarHour(hour: number, startHour: number, endHour: number): boolean {
  if (startHour === endHour) return true; // all day
  if (startHour < endHour) return hour >= startHour && hour < endHour;
  return hour >= startHour || hour < endHour; // wraps past midnight
}

/**
 * Pure planner: everything that should be pending from `now`,
 * given settings. Quiet mode suppresses azkar slots before
 * quietUntil only — adhan, before-prayer and sahoor always plan.
 * Sahoor plans only on Ramadan dates.
 */
export function planWorshipNotifications(
  settingsInput: Partial<WorshipSettings> | WorshipSettings,
  now: Date = new Date(),
): PlannedWorshipNotification[] {
  // Team36: an invalid `now` planned NOTHING (every comparison
  // against NaN false) — a reschedule would cancel all worship
  // alerts and schedule none.
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  const settings = normalizeWorshipSettings(settingsInput);
  const city = getCityById(settings.cityId);
  const planned: PlannedWorshipNotification[] = [];
  const todayStr = cairoDateStr(now);

  for (let offset = 0; offset < WORSHIP_HORIZON_DAYS; offset += 1) {
    const dateStr = addDaysToDateStr(todayStr, offset);
    const day = computePrayerTimes(dateStr, {
      cityId: settings.cityId, asrMethod: settings.asrMethod,
    });

    ADHAN_PRAYERS.forEach((prayer, prayerIndex) => {
      const time = day.times[prayer];
      const label = PRAYER_LABELS_AR[prayer];
      if (settings.adhanEnabled && time.getTime() > now.getTime()) {
        planned.push({
          id: worshipNotificationId('adhan', dateStr, prayerIndex),
          kind: 'adhan',
          title: `🕌 حان وقت صلاة ${label}`,
          body: `صلاة ${label} الآن (${formatPrayerTimeAr(time)}) — ${city.nameAr}`,
          at: time,
          channelId: WORSHIP_CHANNELS.adhan,
          prayer, dateStr,
          extra: { worship: true, kind: 'adhan', prayer, dateStr },
        });
      }
      if (settings.beforePrayerEnabled) {
        const at = new Date(time.getTime() - settings.beforePrayerMinutes * 60000);
        if (at.getTime() > now.getTime()) {
          planned.push({
            id: worshipNotificationId('beforePrayer', dateStr, prayerIndex),
            kind: 'beforePrayer',
            title: `اقترب وقت صلاة ${label}`,
            body: `صلاة ${label} بعد ${settings.beforePrayerMinutes} دقيقة (${formatPrayerTimeAr(time)})`,
            at,
            channelId: WORSHIP_CHANNELS.beforePrayer,
            prayer, dateStr,
            extra: { worship: true, kind: 'beforePrayer', prayer, dateStr },
          });
        }
      }
    });

    if (settings.sahoorEnabled && isRamadanDateStr(dateStr)) {
      const at = new Date(
        day.times.fajr.getTime() - settings.sahoorMinutesBeforeFajr * 60000,
      );
      if (at.getTime() > now.getTime()) {
        planned.push({
          id: worshipNotificationId('sahoor', dateStr, 0),
          kind: 'sahoor',
          title: '🌙 وقت السحور',
          body: `الفجر بعد ${settings.sahoorMinutesBeforeFajr} دقيقة (${formatPrayerTimeAr(day.times.fajr)}) — تسحّروا فإن في السحور بركة`,
          at,
          channelId: WORSHIP_CHANNELS.sahoor,
          prayer: 'fajr', dateStr,
          extra: { worship: true, kind: 'sahoor', prayer: 'fajr', dateStr },
        });
      }
    }
  }

  if (settings.azkarEnabled) {
    const interval = settings.azkarIntervalMinutes;
    const horizonEnd = now.getTime() + AZKAR_HORIZON_HOURS * 3600000;
    // Slots align to Cairo wall-clock interval boundaries so the
    // cadence (and text rotation) is stable across reschedules.
    let dateStr = todayStr;
    let minute = Math.floor(cairoMinutesOfDay(now) / interval) * interval + interval;
    let azkarCount = 0;
    // Review20 P3-13: DST-start day 00:xx wall minutes don't exist and
    // cairoInstant maps them onto 01:xx, duplicating those instants.
    const seenInstants = new Set<number>();
    // At most ~2 days of slots are examined; the cap bounds the rest.
    for (let guard = 0; guard < 900 && azkarCount < MAX_AZKAR_NOTIFICATIONS; guard += 1) {
      if (minute >= 1440) {
        minute -= 1440;
        dateStr = addDaysToDateStr(dateStr, 1);
      }
      const at = cairoInstant(dateStr, minute);
      if (at.getTime() > horizonEnd) break;
      const hour = Math.floor(minute / 60);
      const quiet = settings.quietUntil > at.getTime();
      if (at.getTime() > now.getTime()
        && !seenInstants.has(at.getTime())
        && isAzkarHour(hour, settings.azkarStartHour, settings.azkarEndHour)
        && !quiet) {
        seenInstants.add(at.getTime());
        const slotNumber = Math.floor(at.getTime() / (interval * 60000));
        const text = AZKAR_TEXTS[((slotNumber % AZKAR_TEXTS.length) + AZKAR_TEXTS.length) % AZKAR_TEXTS.length];
        planned.push({
          id: worshipNotificationId('azkar', dateStr, minute),
          kind: 'azkar',
          title: text.title,
          body: text.body,
          at,
          channelId: WORSHIP_CHANNELS.azkar,
          dateStr,
          extra: { worship: true, kind: 'azkar', dateStr },
        });
        azkarCount += 1;
      }
      minute += interval;
    }
  }

  const byId = new Map<number, PlannedWorshipNotification>();
  for (const item of planned) byId.set(item.id, item);
  return Array.from(byId.values()).sort((a, b) => a.at.getTime() - b.at.getTime());
}

// ---------------------------------------------------------------- native side

let channelsCreated = false;
// Army27 #6: action-types registration tracked separately — one
// throw used to latch channelsCreated and lose Open/Dismiss actions
// for the whole session.
let actionTypesRegistered = false;

export async function initWorshipNotificationChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform()
    || (channelsCreated && actionTypesRegistered)) return;
  try {
    for (const spec of WORSHIP_CHANNEL_SPECS) {
      await LocalNotifications.createChannel({
        id: spec.id,
        name: spec.name,
        description: spec.description,
        importance: spec.importance,
        visibility: 1 as any, // VISIBILITY_PUBLIC
        vibration: spec.vibration,
        lights: true,
        lightColor: '#D4AF37',
        sound: spec.sound,
      });
    }
    // One-time migration cleanup: drop the frozen v1 channels so
    // they cannot be mistaken for the live ones in Android
    // settings (and their shade entries go with them). Best
    // effort — a missing legacy channel is not an error.
    for (const legacyId of LEGACY_WORSHIP_CHANNEL_IDS) {
      try {
        await LocalNotifications.deleteChannel({ id: legacyId });
      } catch { /* already gone */ }
    }
    try {
      if (!actionTypesRegistered) await LocalNotifications.registerActionTypes({
        types: [{
          id: WORSHIP_ACTION_TYPE_ID,
          actions: [
            { id: 'OPEN_WORSHIP', title: '🕌 فتح', foreground: true },
            { id: 'DISMISS_WORSHIP', title: '✖️ إيقاف', destructive: true, foreground: false },
          ],
        }],
      });
      actionTypesRegistered = true;
    } catch (e) {
      console.warn('worship registerActionTypes notice:', e);
    }
    channelsCreated = true;
  } catch (err) {
    console.warn('Failed to create worship notification channels:', err);
  }
}

/** Cancel every pending worship notification (native only). */
export interface WorshipCancelResult { cancelled: number; error?: string }

/** Army27 #2: cancel failure must be distinguishable from "nothing
 * pending" so worshipSync's bounded retry can run — a swallowed
 * failure left alerts armed after toggles/master went off. */
export async function cancelWorshipNotificationsResult(): Promise<WorshipCancelResult> {
  if (!Capacitor.isNativePlatform()) return { cancelled: 0 };
  try {
    const pending = await LocalNotifications.getPending();
    const ids = (pending.notifications || [])
      .filter((n) => isWorshipNotificationId(n.id) || (n as { extra?: { worship?: boolean } }).extra?.worship === true)
      .map((n) => ({ id: n.id }));
    if (ids.length > 0) {
      await LocalNotifications.cancel({ notifications: ids });
    }
    return { cancelled: ids.length };
  } catch (err) {
    console.warn('cancelWorshipNotifications failed:', err);
    return { cancelled: 0, error: String((err as Error)?.message || err) };
  }
}

export async function cancelWorshipNotifications(): Promise<number> {
  return (await cancelWorshipNotificationsResult()).cancelled;
}

export interface WorshipScheduleResult {
  /** Notifications handed to the OS (0 on web). */
  scheduled: number;
  /** Notifications in the plan (also on web, for UI display). */
  planned: number;
  native: boolean;
  error?: string;
}

/**
 * Pass3 P2-6: does the OS pending set already equal the plan
 * (same ids at the same instants)? Then a foreground resync must
 * not cancel+reschedule hundreds of notifications — the cancel
 * window could swallow an alert due that very minute.
 */
export function worshipPlanMatchesPending(
  plan: ReadonlyArray<{
    id: number; at: Date; channelId?: string; title?: string; body?: string;
  }>,
  pending: ReadonlyArray<{
    id: number; schedule?: { at?: string | Date };
    channelId?: string; title?: string; body?: string;
  }>,
): boolean {
  if (!Array.isArray(plan) || !Array.isArray(pending)) return false;
  if (plan.length !== pending.length) return false;
  const byId = new Map<number, (typeof pending)[number]>();
  for (const n of pending) {
    if (!n || typeof n !== 'object') return false;
    // R23 R28: a string id / epoch-string instant never matched, so
    // every foreground resync cancelled and rescheduled everything.
    const at = instantMs(n.schedule?.at);
    const id = notifNumber(n.id);
    if (!Number.isFinite(at) || !Number.isFinite(id) || byId.has(id)) return false;
    byId.set(id, n);
  }
  // Army-worship P2-1: id+instant alone defeated the v3 channel
  // migration — pre-update pending matched, so v3 was never created
  // and legacy never deleted. Channel/title/body must match too
  // (when the pending entry carries them).
  return plan.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const n = byId.get(notifNumber(item.id));
    if (!n) return false;
    if (instantMs(n.schedule!.at!) !== instantMs(item.at)) return false;
    if (item.channelId && n.channelId && n.channelId !== item.channelId) return false;
    if (item.title && n.title && n.title !== item.title) return false;
    if (item.body && n.body && n.body !== item.body) return false;
    return true;
  });
}

/**
 * Schedule-then-cancel-stale the full plan (pass3 P2-6: the old
 * cancel-first order left a window where a due alert was already
 * cancelled and not yet rescheduled). Idempotent; safe to call on
 * app open/foreground and after every settings change. Web: no-op.
 */
export async function rescheduleWorshipNotifications(
  settings: Partial<WorshipSettings> | WorshipSettings = getWorshipSettings(),
  now: Date = new Date(),
): Promise<WorshipScheduleResult> {
  const plan = planWorshipNotifications(settings, now);
  if (!Capacitor.isNativePlatform()) {
    return { scheduled: 0, planned: plan.length, native: false };
  }
  // Review20 P3-19: snapshot the pending worship set BEFORE cancelling
  // so a mid-schedule failure can restore it instead of leaving zero.
  let previousPending: LocalNotificationSchema[] = [];
  try {
    const pending = await LocalNotifications.getPending();
    // Army27 #4: past-due store entries (rejected during chunked
    // scheduling, never fired) must join the stale-cancel set —
    // filtering to future-only let them accumulate until reboot.
    previousPending = ((pending.notifications || [])
      .filter((n) => isWorshipNotificationId(n.id)
        || (n as { extra?: { worship?: boolean } }).extra?.worship === true)
      ) as LocalNotificationSchema[];
  } catch { /* snapshot is best-effort */ }
  // Army-worship P2-1: channel migration runs even on identical
  // plan (v3 creation + legacy deletion must not be skipped).
  await initWorshipNotificationChannels();
  // Identical plan already pending: touch nothing.
  if (plan.length > 0 && worshipPlanMatchesPending(plan, previousPending)) {
    return { scheduled: plan.length, planned: plan.length, native: true };
  }
  const scheduledIds = new Set<number>();
  try {
    if (plan.length === 0) {
      const cancel = await cancelWorshipNotificationsResult();
      return {
        scheduled: 0, planned: 0, native: true,
        ...(cancel.error ? { error: cancel.error } : {}),
      };
    }
    const notifications: LocalNotificationSchema[] = plan.map((item) => ({
      id: item.id,
      title: item.title,
      body: item.body,
      channelId: item.channelId,
      smallIcon: 'ic_stat_glueck',
      largeIcon: 'ic_notif_large',
      iconColor: '#D4AF37',
      schedule: { at: item.at, allowWhileIdle: true },
      actionTypeId: item.kind === 'adhan' || item.kind === 'sahoor'
        ? WORSHIP_ACTION_TYPE_ID : undefined,
      extra: item.extra,
      autoCancel: true,
      ongoing: false,
    }));
    // Chunked so one oversized batch cannot fail the whole schedule.
    // Same-id schedule replaces the pending entry in place, so due
    // alerts stay armed throughout; stale ids cancel only after.
    for (let i = 0; i < notifications.length; i += 64) {
      const chunk = notifications.slice(i, i + 64);
      await LocalNotifications.schedule({ notifications: chunk });
      chunk.forEach((n) => scheduledIds.add(n.id));
    }
    const staleIds = previousPending
      .filter((n) => !scheduledIds.has(n.id))
      .map((n) => ({ id: n.id }));
    if (staleIds.length > 0) {
      await LocalNotifications.cancel({ notifications: staleIds })
        .catch(() => undefined);
    }
    return { scheduled: notifications.length, planned: plan.length, native: true };
  } catch (err) {
    console.warn('rescheduleWorshipNotifications failed:', err);
    // Restore the previous pending set (future items only) so a failed
    // chunk does not silently leave no worship notifications at all.
    let restored = 0;
    // Pass2 P2-7: restore only still-enabled kinds that did not
    // already land in a successful chunk.
    const restorable = filterRestorableWorshipPending(
      previousPending, settings, scheduledIds,
    );
    if (restorable.length > 0) {
      try {
        for (let i = 0; i < restorable.length; i += 64) {
          await LocalNotifications.schedule({
            notifications: restorable.slice(i, i + 64),
          });
        }
        restored = restorable.length;
      } catch { /* restore is best-effort; error still reported */ }
    }
    return {
      scheduled: scheduledIds.size + restored, planned: plan.length, native: true,
      error: String((err as Error)?.message || err),
    };
  }
}

/**
 * Pass2 P2-7: which previous pending items may be restored after a
 * mid-schedule failure. Never resurrect a kind the user just turned
 * OFF in the change that failed, and never overwrite an item from a
 * chunk that already landed. Kind comes from extra.kind, falling
 * back to the id band offset.
 */
export function filterRestorableWorshipPending<T extends { id: number; extra?: unknown }>(
  previous: readonly T[],
  settingsInput: Partial<WorshipSettings> | WorshipSettings,
  alreadyScheduledIds: ReadonlySet<number> = new Set(),
): T[] {
  const settings = normalizeWorshipSettings(settingsInput);
  const enabled: Record<WorshipNotificationKind, boolean> = {
    adhan: settings.adhanEnabled,
    beforePrayer: settings.beforePrayerEnabled,
    sahoor: settings.sahoorEnabled,
    azkar: settings.azkarEnabled,
  };
  const kindOf = (n: T): WorshipNotificationKind | null => {
    const rawKind = (n.extra as { kind?: unknown } | undefined)?.kind;
    const kindKey = typeof rawKind === 'string'
      ? rawKind.trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
    // R23 R28: a padded/variant kind fell through to the id band and
    // a legacy-id entry was dropped even though its kind was enabled.
    if (kindKey === 'adhan') return 'adhan';
    if (kindKey === 'beforeprayer') return 'beforePrayer';
    if (kindKey === 'sahoor') return 'sahoor';
    if (kindKey === 'azkar') return 'azkar';
    const offset = notifNumber(n.id) - WORSHIP_NOTIFICATION_ID_BASE;
    if (offset < 0) return null;
    if (offset >= KIND_ID_OFFSET.azkar) return 'azkar';
    if (offset >= KIND_ID_OFFSET.sahoor) return 'sahoor';
    if (offset >= KIND_ID_OFFSET.beforePrayer) return 'beforePrayer';
    return 'adhan';
  };
  const scheduled = new Set(
    [...(alreadyScheduledIds || [])].map((id) => notifNumber(id)));
  return (Array.isArray(previous) ? previous : []).filter((n) => {
    if (!n || typeof n !== 'object') return false;
    if (scheduled.has(notifNumber(n.id))) return false;
    const at = (n as { schedule?: { at?: string | Date } }).schedule?.at;
    // R23 R28: a junk instant read as not-past and was resurrected.
    if (at !== undefined && at !== null && at !== '') {
      const atMs = instantMs(at);
      if (!Number.isFinite(atMs) || atMs <= Date.now()) return false;
    }
    const kind = kindOf(n);
    return kind !== null && enabled[kind];
  });
}

/** Convenience: reschedule from the stored settings. */
export async function refreshWorshipNotifications(
  now: Date = new Date(),
): Promise<WorshipScheduleResult> {
  return rescheduleWorshipNotifications(getWorshipSettings(), now);
}
