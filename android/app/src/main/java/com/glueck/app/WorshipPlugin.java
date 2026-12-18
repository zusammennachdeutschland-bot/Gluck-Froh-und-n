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

    static boolean exactAllowed(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        return am != null && am.canScheduleExactAlarms();
    }

    /** Schedule a persisted/fresh alarm list exact-only. Returns count. */
    static int scheduleAlarms(Context context, JSONArray alarms) {
        cancelAllAlarms(context);
        if (alarms == null || !exactAllowed(context)) return 0;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return 0;
        long now = System.currentTimeMillis();
        int scheduled = 0;
        for (int i = 0; i < alarms.length() && scheduled < ALARM_CODE_COUNT; i++) {
            try {
                JSONObject item = alarms.getJSONObject(i);
                long at = item.optLong("at", 0);
                if (at <= now) continue;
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
            } catch (Exception ignored) { }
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
            SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_ALARMS, "[]");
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
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putString(KEY_ALARMS, list.toString()).apply();
        int scheduled = scheduleAlarms(getContext(), list);
        JSObject ret = new JSObject();
        ret.put("scheduled", scheduled);
        ret.put("exactAllowed", exactAllowed(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAdhanAlarms(PluginCall call) {
        cancelAllAlarms(getContext());
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(KEY_ALARMS).apply();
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
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
        } catch (Throwable ignored) { }
        call.resolve();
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
        } catch (Throwable ignored) { }
        call.resolve();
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
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_WIDGET, json).apply();
        refreshWidgets(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearPrayerWidget(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(KEY_WIDGET).apply();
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
