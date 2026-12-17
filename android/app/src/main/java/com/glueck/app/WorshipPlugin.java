package com.glueck.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Worship native bridge (er4 ideas 5+6): exact alarms for the full
 * adhan and prayer-widget data. Alarm request codes live in a fixed
 * 990700..990799 range so rescheduling can cancel the whole set.
 */
@CapacitorPlugin(name = "Worship")
public class WorshipPlugin extends Plugin {
    private static final int ALARM_CODE_BASE = 990700;
    private static final int ALARM_CODE_COUNT = 100;

    @PluginMethod
    public void scheduleAdhanAlarms(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        cancelAllAlarms();
        int scheduled = 0;
        if (alarms != null) {
            AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            long now = System.currentTimeMillis();
            for (int i = 0; i < alarms.length() && scheduled < ALARM_CODE_COUNT; i++) {
                try {
                    JSONObject item = alarms.getJSONObject(i);
                    long at = item.optLong("at", 0);
                    if (at <= now) continue;
                    String prayerName = item.optString("prayerName", "الصلاة");
                    Intent intent = new Intent(getContext(), AdhanReceiver.class)
                            .putExtra("prayerName", prayerName);
                    PendingIntent pi = PendingIntent.getBroadcast(getContext(),
                            ALARM_CODE_BASE + scheduled, intent,
                            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                    if (am != null) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                        } else {
                            am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
                        }
                        scheduled++;
                    }
                } catch (Exception ignored) { }
            }
        }
        JSObject ret = new JSObject();
        ret.put("scheduled", scheduled);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAdhanAlarms(PluginCall call) {
        cancelAllAlarms();
        call.resolve();
    }

    private void cancelAllAlarms() {
        AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int i = 0; i < ALARM_CODE_COUNT; i++) {
            Intent intent = new Intent(getContext(), AdhanReceiver.class);
            PendingIntent pi = PendingIntent.getBroadcast(getContext(),
                    ALARM_CODE_BASE + i, intent,
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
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
        SharedPreferences prefs = getContext().getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        prefs.edit().putString("worship_widget_data", json).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        int[] ids = manager.getAppWidgetIds(new ComponentName(getContext(), PrayerTimesWidget.class));
        for (int id : ids) PrayerTimesWidget.update(getContext(), manager, id);
        call.resolve();
    }
}
