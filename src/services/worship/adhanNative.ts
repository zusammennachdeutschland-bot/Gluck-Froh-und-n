import { registerPlugin, Capacitor } from '@capacitor/core';

/**
 * Native worship bridge (er4 ideas 5+6): exact alarms for the full
 * adhan and prayer-widget data. Web/Vercel is a no-op — the browser
 * cannot ring a closed tab; prayer notifications there are the
 * in-app card only.
 */
export interface WorshipNativePlugin {
  scheduleAdhanAlarms(options: {
    alarms: Array<{ at: number; prayerName: string }>;
  }): Promise<{ scheduled: number; exactAllowed?: boolean }>;
  cancelAdhanAlarms(): Promise<void>;
  stopAdhan(): Promise<void>;
  updatePrayerWidget(options: { json: string }): Promise<void>;
  clearPrayerWidget(): Promise<void>;
  canScheduleExactAlarms(): Promise<{ granted: boolean }>;
  openExactAlarmSettings(): Promise<{ opened?: boolean }>;
  canUseFullScreenIntent(): Promise<{ granted: boolean }>;
  openFullScreenIntentSettings(): Promise<{ opened?: boolean }>;
}

// R23 R39: variant native flags (opened:'لا' claimed settings opened,
// exactAllowed/granted:'نعم' read inexact/unknown) — one reader.
// null = flag absent (old APK), callers keep their unknown handling.
const nativeFlag = (v: unknown): boolean | null =>
  v === true || v === 1 ? true
  : v === false || v === 0 ? false
  : typeof v === 'string'
    ? (['true', '1', '١', 'yes', 'on', 'نعم', 'أيوه', 'ايوه']
        .includes(v.normalize('NFKC').trim().toLowerCase()) ? true
      : ['false', '0', '٠', 'no', 'off', 'لا']
        .includes(v.normalize('NFKC').trim().toLowerCase()) ? false : null)
    : null;

const WorshipNative = registerPlugin<WorshipNativePlugin>('Worship', {
  web: {
    scheduleAdhanAlarms: async () => ({ scheduled: 0, exactAllowed: false }),
    cancelAdhanAlarms: async () => {},
    stopAdhan: async () => {},
    updatePrayerWidget: async () => {},
    clearPrayerWidget: async () => {},
    canScheduleExactAlarms: async () => ({ granted: true }),
    openExactAlarmSettings: async () => ({ opened: true }),
    canUseFullScreenIntent: async () => ({ granted: true }),
    openFullScreenIntentSettings: async () => ({ opened: true }),
  },
});

export function isWorshipNativeAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export interface FullAdhanScheduleResult {
  scheduled: number;
  /** False when Android denied exact alarms: native alarms were NOT
   * scheduled (an inexact alarm cannot start the adhan FGS on
   * Android 12+ and crashes the receiver — review20 P1-1), so the
   * Capacitor adhan notification must stay as the alert. */
  exactAllowed: boolean;
}

// --- native-alarm fingerprint (pass3 P2-6 skip, pass4 P1-1 fix) -----------
// The fingerprint of the alarm list last scheduled EXACT lives HERE, next
// to cancelFullAdhanAlarms, so EVERY cancel path invalidates it — master
// off in worshipSync, cancel-all/wipe and master-off rebuild in
// notificationService, full-adhan off. When it lived in worshipSync, the
// external cancels left it set: master off→on within one inter-prayer
// window skipped native scheduling (alarms were cancelled) yet still
// suppressed the Capacitor adhan = total adhan silence.
let nativeAlarmFingerprint = '';
let nativeAlarmScheduledCount = 0;
// Bumped on every invalidation so a schedule/check that was in flight
// while a cancel landed cannot resurrect the fingerprint afterwards.
let nativeAlarmGeneration = 0;

export function rememberNativeAlarmSchedule(
  fingerprint: string, scheduled: number,
): void {
  nativeAlarmFingerprint = fingerprint;
  nativeAlarmScheduledCount =
    Number.isFinite(scheduled) && scheduled > 0 ? Math.floor(scheduled) : 0;
}

/** True only when this exact alarm list is still natively scheduled. */
export function nativeAlarmScheduleCovers(
  fingerprint: string, wanted: number,
): boolean {
  // R23 R12: wanted 0/negative was trivially "covered" by any count.
  return fingerprint !== ''
    && fingerprint === nativeAlarmFingerprint
    && Number.isFinite(wanted) && wanted > 0
    && nativeAlarmScheduledCount >= wanted;
}

export function nativeAlarmScheduleGeneration(): number {
  return nativeAlarmGeneration;
}

export function invalidateNativeAlarmSchedule(): void {
  nativeAlarmFingerprint = '';
  nativeAlarmScheduledCount = 0;
  nativeAlarmGeneration += 1;
}

export async function scheduleFullAdhanAlarms(
  alarms: Array<{ at: number; prayerName: string }>,
  fingerprint = '',
): Promise<FullAdhanScheduleResult> {
  if (!Capacitor.isNativePlatform()) return { scheduled: 0, exactAllowed: false };
  const generation = nativeAlarmGeneration;
  try {
    const res = await WorshipNative.scheduleAdhanAlarms({ alarms });
    const scheduled = res?.scheduled ?? 0;
    // Old APKs (pre-exactAllowed) scheduled inexact fallbacks; treat
    // a missing flag as not-exact so the Capacitor adhan is kept.
    const exactAllowed = nativeFlag(res?.exactAllowed) === true;
    if (generation !== nativeAlarmGeneration) {
      // A cancel landed while scheduling: the cancel is the latest
      // intent. Undo whatever just landed and report nothing
      // scheduled, so the Capacitor adhan is NOT suppressed.
      await cancelFullAdhanAlarms();
      return { scheduled: 0, exactAllowed: false };
    }
    if (exactAllowed && scheduled >= alarms.length && fingerprint) {
      rememberNativeAlarmSchedule(fingerprint, scheduled);
    } else {
      invalidateNativeAlarmSchedule();
    }
    return { scheduled, exactAllowed };
  } catch {
    if (generation === nativeAlarmGeneration) invalidateNativeAlarmSchedule();
    return { scheduled: 0, exactAllowed: false };
  }
}

/** Exact-alarm grant state; null = unknown (old APK without the method). */
export async function checkExactAdhanPermission(): Promise<boolean | null> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await WorshipNative.canScheduleExactAlarms();
    return nativeFlag(res?.granted);
  } catch {
    return null;
  }
}

export async function openExactAdhanSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await WorshipNative.openExactAlarmSettings();
    return nativeFlag(res?.opened) !== false;
  } catch { return false; }
}

/**
 * Full-screen-intent grant (review20 pass3 P2-1): Android 14+ does
 * NOT auto-grant USE_FULL_SCREEN_INTENT to non-call/alarm apps, and
 * the overlay grant is not a substitute — without it the adhan
 * screen never opens over the lock screen, only a heads-up shows.
 * null = unknown (old APK without the method): show no row rather
 * than a false warning.
 */
export async function checkFullScreenAdhanPermission(): Promise<boolean | null> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await WorshipNative.canUseFullScreenIntent();
    return nativeFlag(res?.granted);
  } catch {
    return null;
  }
}

export async function openFullScreenAdhanSettings(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await WorshipNative.openFullScreenIntentSettings();
    return nativeFlag(res?.opened) !== false;
  } catch { return false; }
}

export async function cancelFullAdhanAlarms(): Promise<boolean> {
  // Pass4 P1-1: invalidation point for every cancel caller, first —
  // even if the native call below fails or this is web, the next sync
  // must reschedule instead of trusting a stale fingerprint.
  // Army27 #2: returns success so callers can retry a failed cancel
  // instead of leaving exact alarms ringing under master-off.
  invalidateNativeAlarmSchedule();
  if (!Capacitor.isNativePlatform()) return true;
  try {
    await WorshipNative.cancelAdhanAlarms();
    return true;
  } catch {
    return false;
  }
}

export interface PrayerWidgetData {
  nextName: string;
  nextTime: string;
  countdown: string;
  city: string;
  hijri: string;
  /** Epoch ms of the next prayer; widget recomputes/skips stale. */
  nextAt?: number;
  /** Next prayers (today+tomorrow) so the widget rolls over by
   * itself without the app being opened (review20 P2-4). */
  upcoming?: Array<{ name: string; time: string; at: number }>;
}

export async function pushPrayerWidgetData(data: PrayerWidgetData): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await WorshipNative.updatePrayerWidget({
      json: JSON.stringify({ ...data, updatedAt: Date.now() }),
    });
  } catch {
    /* best effort */
  }
}

/** Wipe/cancel-all: drop widget data so no stale prayer stays shown. */
export async function clearPrayerWidgetData(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await WorshipNative.clearPrayerWidget();
  } catch { /* old APK: best effort */ }
}

