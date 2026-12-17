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

  await rescheduleWorshipNotifications(
    fullAdhan ? { ...settings, adhanEnabled: false } : settings,
  ).catch(() => undefined);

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
    await scheduleFullAdhanAlarms(alarms);
  } else if (native) {
    await cancelFullAdhanAlarms();
  }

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
