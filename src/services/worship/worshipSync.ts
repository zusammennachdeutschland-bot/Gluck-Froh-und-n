import {
  ADHAN_PRAYERS, PRAYER_LABELS_AR, addDaysToDateStr, cairoDateStr,
  computePrayerTimes, formatCountdown, formatPrayerTimeAr, getCityById,
  getHijriDate, getNextPrayer,
} from './prayerTimes';
import {
  getWorshipSettings, subscribeWorshipSettings, type WorshipSettings,
} from './worshipSettings';
import {
  cancelWorshipNotificationsResult, rescheduleWorshipNotifications,
} from './worshipNotifications';
import {
  cancelFullAdhanAlarms, checkExactAdhanPermission,
  isWorshipNativeAvailable, nativeAlarmScheduleCovers,
  nativeAlarmScheduleGeneration, pushPrayerWidgetData,
  scheduleFullAdhanAlarms, type PrayerWidgetData,
} from './adhanNative';

/**
 * One entry point the app calls on start/foreground and whenever
 * worship settings change: local notifications (ideas 2/7/8/9),
 * native full-adhan alarms (idea 5, APK only — when on AND exact
 * alarms are granted, the adhan notification is skipped so it does
 * not double-ring), and the prayer widget data (idea 6).
 *
 * Review20 fixes here:
 *  - P1-1: suppress the Capacitor adhan only when native alarms are
 *    EXACT (inexact alarms cannot start the adhan foreground service
 *    on Android 12+ and used to crash the receiver in silence).
 *  - P1-2: native horizon is 7 days, and initWorshipSync resyncs on
 *    foreground/focus + every 6h, so a process kept alive in recents
 *    for days no longer lets every schedule quietly expire. Reboot
 *    is covered natively by AdhanBootReceiver.
 *  - P2-7: the master notification switch governs worship too.
 *  - P3-19: a failed reschedule retries once after a minute.
 */

/** Native full-adhan horizon (Capacitor reminders stay 3 days). */
export const FULL_ADHAN_HORIZON_DAYS = 7;

// --- master switch (review20 P2-7) -----------------------------------------
// The master toggle lives in AppContext/notificationService. Two paths
// keep worship honest: notificationService calls syncWorshipSchedules
// after every rebuild (and cancels worship directly on master-off),
// and this reader checks the persisted mirror so a settings-change
// resync can never resurrect worship alerts while master is off.
// Core team may also call setWorshipMasterEnabled() from AppContext
// for an immediate, storage-independent signal.
let masterOverride: boolean | null = null;

// R23 R29: masterEnabled persisted/synced as 'false'/'off'/0 read as
// ON (only literal false counted), resurrecting every worship alert
// after the master switch was turned off.
const masterFlag = (v: unknown): boolean | null => {
  if (v === true || v === 1) return true;
  if (v === false || v === 0) return false;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
    if (['true', 'yes', 'on', '1'].includes(t)) return true;
    if (['false', 'no', 'off', '0'].includes(t)) return false;
  }
  return null;
};

// R23 R30: accepts the raw persisted/synced value (boolean | 'false' |
// 'off' | 0 | undefined) — callers must not pre-coerce with `!== false`.
export function setWorshipMasterEnabled(enabled: unknown): void {
  const parsed: boolean | null =
    enabled === null || enabled === undefined
      ? null
      : masterFlag(enabled) ?? Boolean(enabled);
  // Pass2 P3: App calls this on mount with the current value while
  // initWorshipSync also syncs — a no-change signal must not trigger
  // a second full cancel+schedule.
  const effectiveBefore = isWorshipMasterEnabled();
  masterOverride = parsed;
  if (parsed === null || parsed !== effectiveBefore) {
    void syncWorshipSchedules();
  }
}

export function isWorshipMasterEnabled(): boolean {
  if (masterOverride !== null) return masterOverride;
  try {
    if (typeof localStorage === 'undefined') return true;
    const raw = localStorage.getItem('dl_notification_settings');
    if (!raw) return true;
    const parsed = JSON.parse(raw);
    return masterFlag(parsed?.masterEnabled) ?? true;
  } catch {
    return true;
  }
}

/** Widget payload with rollover data (review20 P2-4). Shared by
 * worshipSync and PrayerHomeCard so the card can no longer wipe the
 * city / freeze the countdown. */
export function buildPrayerWidgetData(
  settings: WorshipSettings = getWorshipSettings(),
  nowArg: Date = new Date(),
): PrayerWidgetData {
  // Review23 R8: null settings crashed; an invalid `now` produced a
  // widget with an empty upcoming list (every `at > NaN` is false).
  const safeSettings =
    settings && typeof settings === 'object' ? settings : getWorshipSettings();
  const now =
    nowArg instanceof Date && Number.isFinite(nowArg.getTime()) ? nowArg : new Date();
  const opts = { cityId: safeSettings.cityId, asrMethod: safeSettings.asrMethod };
  const next = getNextPrayer(now, { ...opts, includeSunrise: false });
  const upcoming: Array<{ name: string; time: string; at: number }> = [];
  const today = cairoDateStr(now);
  for (let d = 0; d < 3 && upcoming.length < 8; d++) {
    const day = computePrayerTimes(addDaysToDateStr(today, d), opts);
    for (const name of ADHAN_PRAYERS) {
      const at = day.times[name].getTime();
      if (at > now.getTime() && upcoming.length < 8) {
        upcoming.push({
          name: PRAYER_LABELS_AR[name],
          time: formatPrayerTimeAr(day.times[name]),
          at,
        });
      }
    }
  }
  return {
    nextName: next.labelAr,
    nextTime: formatPrayerTimeAr(next.time),
    countdown: `بعد ${formatCountdown(next.msUntil, true)}`,
    city: getCityById(safeSettings.cityId).nameAr,
    hijri: getHijriDate(now).formattedAr,
    nextAt: next.time.getTime(),
    upcoming,
  };
}

let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;

/**
 * Pass3 P2-2: retry policy for a failed reschedule. A permission
 * denial ("Notifications not enabled…") is permanent until the user
 * grants it — retrying every 60s forever only churned the scheduler
 * (granting re-syncs via the settings page / foreground). Any other
 * error gets at most 3 retries with growing backoff, then stops
 * until the next explicit sync. Returns delay ms, or null = no retry.
 */
export function worshipRetryDelayMs(
  error: string | undefined, attempt: number,
): number | null {
  if (!error || typeof error !== 'string') return null;
  if (/not enabled|permission|denied|not authorized/i.test(error)) return null;
  const delays = [60000, 300000, 900000];
  // R8: negative/fractional attempts returned undefined, which the
  // caller read as a real delay.
  const idx = Number.isFinite(attempt) ? Math.floor(attempt) : delays.length;
  return idx >= 0 && idx < delays.length ? delays[idx] : null;
}

// Pass3 P2-6: identical native alarm list + exact grant still held
// needs no native churn. The fingerprint itself lives in adhanNative
// (pass4 P1-1) so every cancel path invalidates it.
// Pass2 P3: coalesce — at most one running + one trailing sync, no
// matter how many toggles/foreground events fire. The trailing run
// reads the LATEST settings, so dropping intermediate runs loses
// nothing; previously every rapid toggle queued a full reschedule.
let syncRunning: Promise<void> | null = null;
let syncTrailing: Promise<void> | null = null;

export function syncWorshipSchedules(
  opts: { fromRetry?: boolean } = {},
): Promise<void> {
  // Pass4 P3-2: an explicit sync (settings/foreground/master toggle)
  // refills the retry budget — it used to stay exhausted forever
  // after 3 failures, so no later failure ever retried again. The
  // pending retry timer is superseded by this run. Retry-timer runs
  // pass fromRetry and keep consuming the same budget.
  if (!opts.fromRetry) {
    retryAttempt = 0;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }
  if (!syncRunning) {
    syncRunning = syncWorshipSchedulesInternal()
      .catch(() => undefined)
      .finally(() => { syncRunning = null; });
    return syncRunning;
  }
  if (!syncTrailing) {
    syncTrailing = syncRunning.then(() => {
      syncTrailing = null;
      return syncWorshipSchedules(opts);
    });
  }
  return syncTrailing;
}

async function syncWorshipSchedulesInternal(): Promise<void> {
  const settings = getWorshipSettings();
  const native = isWorshipNativeAvailable();

  if (!isWorshipMasterEnabled()) {
    // Master OFF means off — adhan/before/azkar/sahoor included.
    let cancelError: string | undefined;
    if (native) {
      if (!(await cancelFullAdhanAlarms())) {
        cancelError = 'native adhan cancel failed';
      }
      const cancel = await cancelWorshipNotificationsResult();
      if (cancel.error) cancelError = cancel.error;
    }
    await pushPrayerWidgetData(buildPrayerWidgetData(settings));
    if (cancelError) {
      // Army27 #2: a failed cancel keeps ringing under master-off;
      // arm the same bounded retry instead of clearing it.
      if (!retryTimer) {
        const delay = worshipRetryDelayMs(cancelError, retryAttempt);
        if (delay !== null) {
          retryAttempt += 1;
          retryTimer = setTimeout(() => {
            retryTimer = null;
            void syncWorshipSchedules({ fromRetry: true });
          }, delay);
        }
      }
      return;
    }
    // Pass6 P3-3: a completed sync supersedes any retry timer a
    // previous failed run armed (see success branch below).
    retryAttempt = 0;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    return;
  }

  const fullAdhan = native && settings.fullAdhanEnabled && settings.adhanEnabled;

  // Native alarms first: only suppress the (heads-up) Capacitor adhan
  // when EXACT native alarms actually landed (review20 P1-1).
  let nativeAdhanScheduled = 0;
  let nativeAlarmsWanted = 0;
  if (fullAdhan) {
    const today = cairoDateStr();
    const alarms: Array<{ at: number; prayerName: string }> = [];
    for (let d = 0; d < FULL_ADHAN_HORIZON_DAYS; d++) {
      const day = computePrayerTimes(addDaysToDateStr(today, d), {
        cityId: settings.cityId, asrMethod: settings.asrMethod,
      });
      for (const name of ADHAN_PRAYERS) {
        const at = day.times[name].getTime();
        if (at > Date.now()) alarms.push({ at, prayerName: PRAYER_LABELS_AR[name] });
      }
    }
    nativeAlarmsWanted = alarms.length;
    if (alarms.length > 0) {
      const fingerprint = alarms.map((a) => `${a.at}:${a.prayerName}`).join('|');
      // Pass4 P1-1: skip only if the fingerprint still covers this
      // list AFTER the permission check — a cancel landing during
      // the await invalidates it (generation moves) and must force
      // a real reschedule, never a silent skip.
      const generation = nativeAlarmScheduleGeneration();
      if (nativeAlarmScheduleCovers(fingerprint, alarms.length)
        && (await checkExactAdhanPermission()) === true
        && nativeAlarmScheduleGeneration() === generation
        && nativeAlarmScheduleCovers(fingerprint, alarms.length)) {
        nativeAdhanScheduled = alarms.length;
      } else {
        const res = await scheduleFullAdhanAlarms(alarms, fingerprint);
        nativeAdhanScheduled = res.exactAllowed ? res.scheduled : 0;
      }
    }
  } else if (native) {
    // cancelFullAdhanAlarms invalidates the fingerprint (pass4 P1-1).
    await cancelFullAdhanAlarms();
  }

  // Pass2 P3: suppress the Capacitor adhan only when EVERY native
  // alarm landed. A partial native schedule (one alarm failed inside
  // WorshipPlugin) used to silence the Capacitor adhan for the
  // prayers that never got a native alarm. Keeping it may double-ring
  // the landed ones — better than a silent prayer.
  const nativeCoversAll = fullAdhan && nativeAdhanScheduled > 0
    && nativeAdhanScheduled >= nativeAlarmsWanted;
  const result = await rescheduleWorshipNotifications(
    nativeCoversAll ? { ...settings, adhanEnabled: false } : settings,
  ).catch(() => null);
  if (!result?.error) {
    retryAttempt = 0;
    // Pass6 P3-3: success also clears the retry timer — a failed
    // running sync could arm it while an explicit sync sat in the
    // coalesced trailing slot (its call-time clear already ran),
    // and the trailing success left the timer to fire a redundant
    // full resync a minute later. Same invariant as
    // financeSnapshotService: success supersedes the retry.
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  } else if (!retryTimer) {
    // Review20 P3-19 + pass3 P2-2: bounded, backoff-spaced retries;
    // permission denials never retry (see worshipRetryDelayMs).
    const delay = worshipRetryDelayMs(result.error, retryAttempt);
    if (delay !== null) {
      retryAttempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void syncWorshipSchedules({ fromRetry: true });
      }, delay);
    }
  }

  await pushPrayerWidgetData(buildPrayerWidgetData(settings));
}

let started = false;
let lastForegroundSync = 0;
/** Subscribe once: settings changes + foreground resync everything. */
export function initWorshipSync(): void {
  if (started) return;
  started = true;
  subscribeWorshipSettings(() => {
    void syncWorshipSchedules();
  });
  void syncWorshipSchedules();
  // Review20 P1-2: returning from recents days later must resync even
  // though the page never reloaded (init is once-guarded). Throttled
  // so rapid focus flips don't thrash the scheduler.
  const foreground = () => {
    const now = Date.now();
    if (now - lastForegroundSync < 60000) return;
    lastForegroundSync = now;
    void syncWorshipSchedules();
  };
  try {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') foreground();
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', foreground);
      window.setInterval(() => { void syncWorshipSchedules(); }, 6 * 60 * 60 * 1000);
    }
  } catch { /* non-browser runtime */ }
}
