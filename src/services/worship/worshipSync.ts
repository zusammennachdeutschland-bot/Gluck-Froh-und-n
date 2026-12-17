import {
  ADHAN_PRAYERS, PRAYER_LABELS_AR, addDaysToDateStr, cairoDateStr,
  computePrayerTimes, formatCountdown, formatPrayerTimeAr, getCityById,
  getHijriDate, getNextPrayer,
} from './prayerTimes';
import { getWorshipSettings, subscribeWorshipSettings } from './worshipSettings';
import { rescheduleWorshipNotifications } from './worshipNotifications';
import {
  cancelFullAdhanAlarms, isWorshipNativeAvailable, pushPrayerWidgetData,
  scheduleFullAdhanAlarms,
} from './adhanNative';

/**
 * One entry point the app calls on start/foreground and whenever
 * worship settings change: local notifications (ideas 2/7/8/9),
 * native full-adhan alarms (idea 5, APK only — when on, the adhan
 * notification is skipped so it does not double-ring), and the
 * prayer widget data (idea 6).
 */
export async function syncWorshipSchedules(): Promise<void> {
  const settings = getWorshipSettings();
  const native = isWorshipNativeAvailable();
  const fullAdhan = native && settings.fullAdhanEnabled && settings.adhanEnabled;

  // Native alarms first (2026-12-17 heads-up fix): the Capacitor
  // adhan notification used to be suppressed unconditionally when
  // full-adhan was on, so if the native side scheduled nothing —
  // old APK without WorshipPlugin receiving this JS over OTA, or
  // exact-alarm permission denied — there was NO adhan alert at
  // all, floating or otherwise. Only suppress the (heads-up)
  // Capacitor adhan when native alarms actually landed.
  let nativeAdhanScheduled = 0;
  if (fullAdhan) {
    const today = cairoDateStr();
    const alarms: Array<{ at: number; prayerName: string }> = [];
    for (let d = 0; d < 3; d++) {
      const day = computePrayerTimes(addDaysToDateStr(today, d), {
        cityId: settings.cityId, asrMethod: settings.asrMethod,
      });
      for (const name of ADHAN_PRAYERS) {
        const at = day.times[name].getTime();
        if (at > Date.now()) alarms.push({ at, prayerName: PRAYER_LABELS_AR[name] });
      }
    }
    nativeAdhanScheduled = alarms.length > 0
      ? await scheduleFullAdhanAlarms(alarms)
      : 0;
  } else if (native) {
    await cancelFullAdhanAlarms();
  }

  await rescheduleWorshipNotifications(
    fullAdhan && nativeAdhanScheduled > 0
      ? { ...settings, adhanEnabled: false }
      : settings,
  ).catch(() => undefined);

  const next = getNextPrayer(new Date(), {
    cityId: settings.cityId, asrMethod: settings.asrMethod, includeSunrise: false,
  });
  await pushPrayerWidgetData({
    nextName: next.labelAr,
    nextTime: formatPrayerTimeAr(next.time),
    countdown: `بعد ${formatCountdown(next.msUntil, true)}`,
    city: getCityById(settings.cityId).nameAr,
    hijri: getHijriDate().formattedAr,
  });
}

let started = false;
/** Subscribe once: settings changes resync everything. */
export function initWorshipSync(): void {
  if (started) return;
  started = true;
  subscribeWorshipSettings(() => {
    void syncWorshipSchedules();
  });
  void syncWorshipSchedules();
}
