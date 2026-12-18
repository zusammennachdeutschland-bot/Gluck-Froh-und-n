package com.glueck.app;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.UserManager;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Worship native bridge (er4 ideas 5+6): exact alarms for the full
 * adhan and prayer-widget data. Alarm request codes live in a fixed
 * 990700..990799 range so rescheduling can cancel the whole set.
 *
 * Review20 P1-1: alarms are EXACT-ONLY. The previous inexact
 * fallback (setAndAllowWhileIdle when exact alarms are denied)
 * fired AdhanReceiver, whose startForegroundService() throws
 * ForegroundServiceStartNotAllowedException on Android 12+ without
 * the exact-alarm exemption — a crash and total silence, while JS
 * had suppressed the Capacitor adhan. Now: no grant = schedule 0,
 * report exactAllowed=false, JS keeps the Capacitor adhan alert,
 * and settings shows the grant row. The alarm list is still
 * persisted so granting later + reboot/app-open restores it.
 *
 * Review20 P1-2: the alarm list persists in prefs; AdhanBootReceiver
 * reschedules it after reboot / package replace / time change.
 */
@CapacitorPlugin(name = "Worship")
public class WorshipPlugin extends Plugin {
    static final int ALARM_CODE_BASE = 990700;
    static final int ALARM_CODE_COUNT = 100;
    static final String PREFS = "CapacitorStorage";
    static final String KEY_ALARMS = "worship_adhan_alarms";
    static final String KEY_WIDGET = "worship_widget_data";
    // Fix165 K (team18 P2): DE migration-done marker. Key ABSENCE
    // was the migration trigger, so cancel/wipe (which removes
    // both DE keys) re-copied the never-deleted CE originals on
    // the next prefs() call and resurrected wiped adhan alarms.
    static final String KEY_MIGRATED = "worship_de_migrated_v1";

    /**
     * Army29 directBootAware: alarm/widget prefs live in
     * device-protected storage so the boot receiver, exact alarms
     * and the widget work before first unlock after a reboot
     * (credential-encrypted prefs are unreadable then, so a locked
     * reboot used to lose Fajr). One-time copy from the old
     * CapacitorStorage (CE) location when DE is still empty.
     */
    static SharedPreferences prefs(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            Context de = context.createDeviceProtectedStorageContext();
            SharedPreferences dePrefs =
                    de.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            // CE is unreadable before first unlock: never migrate
            // or mark then (an empty CE read would mark done and
            // lose the copy). DE data already there still works
            // for the boot receiver/widget while locked.
            if (!userUnlocked(context)) return dePrefs;
            try {
                SharedPreferences ce = context.getSharedPreferences(
                        PREFS, Context.MODE_PRIVATE);
                if (!dePrefs.getBoolean(KEY_MIGRATED, false)) {
                    SharedPreferences.Editor copy = dePrefs.edit();
                    // Only fill DE gaps: a device that already
                    // migrated (DE keys present, no marker yet)
                    // keeps its newer DE values.
                    if (!dePrefs.contains(KEY_ALARMS)) {
                        String alarms = ce.getString(KEY_ALARMS, null);
                        if (alarms != null) copy.putString(KEY_ALARMS, alarms);
                    }
                    if (!dePrefs.contains(KEY_WIDGET)) {
                        String widget = ce.getString(KEY_WIDGET, null);
                        if (widget != null) copy.putString(KEY_WIDGET, widget);
                    }
                    copy.putBoolean(KEY_MIGRATED, true);
                    copy.commit();
                }
                // Delete the CE originals so no later absence can
                // resurrect them (also self-heals a crash between
                // the marker commit and this delete).
                if (ce.contains(KEY_ALARMS) || ce.contains(KEY_WIDGET)) {
                    ce.edit().remove(KEY_ALARMS).remove(KEY_WIDGET).commit();
                }
            } catch (Throwable ignored) { }
            return dePrefs;
        }
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static boolean userUnlocked(Context context) {
        try {
            UserManager um =
                    (UserManager) context.getSystemService(Context.USER_SERVICE);
            return um == null || um.isUserUnlocked();
        } catch (Throwable ignored) {
            return true;
        }
    }

    /** Belt-and-braces for cancel/clear: remove the CE copy too. */
    private static void removeCeKey(Context context, String key) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return;
        if (!userUnlocked(context)) return;
        try {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().remove(key).commit();
        } catch (Throwable ignored) { }
    }

    static boolean exactAllowed(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    /**
     * Schedule a persisted/fresh alarm list exact-only. Returns count.
     * Army29 reschedule cancel-first: the old code cancelled every
     * alarm first, so a failure mid-schedule (exact grant revoked
     * between check and set, OEM refusal) left NO adhan alarms.
     * Now new alarms land first (same request codes replace in
     * place), stale higher codes cancel only after; a mid-loop
     * failure keeps the not-yet-replaced old alarms armed.
     */
    static int scheduleAlarms(Context context, JSONArray alarms) {
        if (alarms == null || !exactAllowed(context)) {
            // No exact grant: JS keeps the Capacitor adhan, so the
            // native set must not also ring — cancel is correct here.
            cancelAllAlarms(context);
            return 0;
        }
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0;
        long now = System.currentTimeMillis();
        int scheduled = 0;
        boolean failed = false;
        for (int i = 0; i < alarms.length() && scheduled < ALARM_CODE_COUNT; i++) {
            try {
                JSONObject item = alarms.getJSONObject(i);
                long at = item.optLong("at", 0);
                // Army27 #1: a resync crossing the prayer minute
                // must not eat the due adhan — an alarm up to 2 min
                // past is scheduled anyway and fires immediately
                // (slightly late beats silent).
                if (at <= now - 120000L) continue;
                String prayerName = item.optString("prayerName", "الصلاة");
                Intent intent = new Intent(context, AdhanReceiver.class)
                        .putExtra("prayerName", prayerName);
                PendingIntent pi = PendingIntent.getBroadcast(context,
                        ALARM_CODE_BASE + scheduled, intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } else {
                    am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
                }
                scheduled++;
            } catch (Exception ignored) {
                // Keep going: one refused alarm must not lose the rest.
                failed = true;
            }
        }
        // Fix165 K (team18 P3): on ANY mid-loop failure skip the
        // stale-cancel entirely. If setExact refused every
        // remaining item (grant revoked mid-sync, OEM refusal),
        // cancelling codes scheduled..99 destroyed the old,
        // not-yet-replaced alarms the cancel-first redesign meant
        // to preserve — native adhan fully disarmed while JS had
        // suppressed the Capacitor adhan. A leftover stale alarm
        // is the lesser evil; the next successful schedule
        // overwrites/cancels it.
        if (failed) return scheduled;
        // Cancel only codes the new list no longer uses.
        for (int i = scheduled; i < ALARM_CODE_COUNT; i++) {
            Intent intent = new Intent(context, AdhanReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(context,
                    ALARM_CODE_BASE + i, intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
        return scheduled;
    }

    static void cancelAllAlarms(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int i = 0; i < ALARM_CODE_COUNT; i++) {
            Intent intent = new Intent(context, AdhanReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(context,
                    ALARM_CODE_BASE + i, intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
    }

    /** Boot/time-change path: reschedule persisted future alarms. */
    static int reschedulePersistedAlarms(Context context) {
        try {
            String raw = prefs(context).getString(KEY_ALARMS, "[]");
            return scheduleAlarms(context, new JSONArray(raw == null ? "[]" : raw));
        } catch (Exception e) {
            return 0;
        }
    }

    @PluginMethod
    public void scheduleAdhanAlarms(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        JSONArray list = alarms != null ? alarms : new JSONArray();
        // Persist even when exact is denied: after the user grants
        // "Alarms & reminders", boot/open restores without JS math.
        // commit(), not apply(): a kill/reboot before the async
        // flush lost the list (or resurrected a cancelled one).
        prefs(getContext()).edit().putString(KEY_ALARMS, list.toString()).commit();
        int scheduled = scheduleAlarms(getContext(), list);
        JSObject ret = new JSObject();
        ret.put("scheduled", scheduled);
        ret.put("exactAllowed", exactAllowed(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAdhanAlarms(PluginCall call) {
        cancelAllAlarms(getContext());
        prefs(getContext()).edit().remove(KEY_ALARMS).commit();
        removeCeKey(getContext(), KEY_ALARMS);
        call.resolve();
    }

    @PluginMethod
    public void canScheduleExactAlarms(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", exactAllowed(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        boolean opened = false;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                opened = true;
            } else {
                opened = true; // pre-S: exact alarms need no grant
            }
        } catch (Throwable ignored) {
            opened = openAppDetailsSettings();
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    /** Army29 #6 fallback when a special-access screen is missing. */
    private boolean openAppDetailsSettings() {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    // Review20 pass3 P2-1: Android 14+ (targetSdk 35) only
    // auto-grants USE_FULL_SCREEN_INTENT to calling/alarm apps;
    // everyone else needs the manual Special-app-access grant or
    // setFullScreenIntent degrades to a heads-up over the lock
    // screen. Surface the state + the grant screen to JS.
    static boolean fullScreenIntentAllowed(Context context) {
        if (Build.VERSION.SDK_INT < 34) return true;
        NotificationManager nm = (NotificationManager)
                context.getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.canUseFullScreenIntent();
    }

    @PluginMethod
    public void canUseFullScreenIntent(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("granted", fullScreenIntentAllowed(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void openFullScreenIntentSettings(PluginCall call) {
        boolean opened = false;
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= 34) {
                intent = new Intent(
                        Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                        Uri.parse("package:" + getContext().getPackageName()));
            } else {
                // Pre-14 the permission is install-time; land on the
                // app notification settings as the closest screen.
                intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE,
                                getContext().getPackageName());
            }
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            opened = true;
        } catch (Throwable ignored) {
            opened = openAppDetailsSettings();
        }
        JSObject ret = new JSObject();
        ret.put("opened", opened);
        call.resolve(ret);
    }

    @PluginMethod
    public void stopAdhan(PluginCall call) {
        Intent stop = new Intent(getContext(), AdhanService.class).setAction(AdhanService.ACTION_STOP);
        try { getContext().startService(stop); } catch (Throwable ignored) { }
        call.resolve();
    }

    @PluginMethod
    public void updatePrayerWidget(PluginCall call) {
        String json = call.getString("json", "{}");
        prefs(getContext()).edit().putString(KEY_WIDGET, json).commit();
        refreshWidgets(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearPrayerWidget(PluginCall call) {
        prefs(getContext()).edit().remove(KEY_WIDGET).commit();
        removeCeKey(getContext(), KEY_WIDGET);
        refreshWidgets(getContext());
        call.resolve();
    }

    static void refreshWidgets(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, PrayerTimesWidget.class));
            for (int id : ids) PrayerTimesWidget.update(context, manager, id);
        } catch (Throwable ignored) { }
    }
}
