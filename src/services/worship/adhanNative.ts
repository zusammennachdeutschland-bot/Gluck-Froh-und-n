import { registerPlugin, Capacitor } from '@capacitor/core';
import LiveTimer from '../liveTimerPlugin';

/**
 * Native worship bridge (er4 ideas 5+6): exact alarms for the full
 * adhan and prayer-widget data. Web/Vercel is a no-op — the browser
 * cannot ring a closed tab; prayer notifications there are the
 * in-app card only.
 */
export interface WorshipNativePlugin {
  scheduleAdhanAlarms(options: {
    alarms: Array<{ at: number; prayerName: string }>;
  }): Promise<{ scheduled: number }>;
  cancelAdhanAlarms(): Promise<void>;
  stopAdhan(): Promise<void>;
  updatePrayerWidget(options: { json: string }): Promise<void>;
}

const WorshipNative = registerPlugin<WorshipNativePlugin>('Worship', {
  web: {
    scheduleAdhanAlarms: async () => ({ scheduled: 0 }),
    cancelAdhanAlarms: async () => {},
    stopAdhan: async () => {},
    updatePrayerWidget: async () => {},
  },
});

export function isWorshipNativeAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

export async function scheduleFullAdhanAlarms(
  alarms: Array<{ at: number; prayerName: string }>,
): Promise<number> {
  if (!Capacitor.isNativePlatform()) return 0;
  try {
    const res = await WorshipNative.scheduleAdhanAlarms({ alarms });
    return res?.scheduled ?? 0;
  } catch {
    return 0;
  }
}

export async function cancelFullAdhanAlarms(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await WorshipNative.cancelAdhanAlarms();
  } catch {
    /* best effort */
  }
}

export async function pushPrayerWidgetData(data: {
  nextName: string;
  nextTime: string;
  countdown: string;
  city: string;
  hijri: string;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await WorshipNative.updatePrayerWidget({
      json: JSON.stringify({ ...data, updatedAt: Date.now() }),
    });
  } catch {
    /* best effort */
  }
}

/**
 * "Draw over other apps" (SYSTEM_ALERT_WINDOW) for the adhan screen.
 * Reuses the existing LiveTimer native bridge (checkOverlayPermission /
 * openOverlaySettings -> Settings.ACTION_MANAGE_OVERLAY_PERMISSION).
 * The permission must be declared in AndroidManifest (it is), so this
 * only takes effect in an APK built with that declaration; on web it
 * is a no-op reporting granted so no row is shown there.
 */
export async function checkAdhanOverlayPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await LiveTimer.checkOverlayPermission();
    return !!res?.granted;
  } catch {
    return false;
  }
}

export async function openAdhanOverlaySettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LiveTimer.openOverlaySettings();
  } catch {
    /* best effort */
  }
}
