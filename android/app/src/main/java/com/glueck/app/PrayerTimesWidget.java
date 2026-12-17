package com.glueck.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import org.json.JSONObject;

/**
 * Prayer-times home-screen widget (er4 idea 6). Data is written by
 * the web layer into CapacitorStorage prefs key "worship_widget_data"
 * as JSON {nextName,nextTime,countdown,city,hijri,updatedAt}.
 */
public class PrayerTimesWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) update(context, manager, id);
    }

    static void update(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer_times);
        SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        String raw = prefs.getString("worship_widget_data", "{}");
        try {
            JSONObject obj = new JSONObject(raw);
            long updatedAt = obj.optLong("updatedAt", 0);
            boolean stale = updatedAt <= 0 || System.currentTimeMillis() - updatedAt > 36L * 60 * 60 * 1000;
            if (stale) {
                views.setTextViewText(R.id.prayer_next_name, "مواقيت الصلاة");
                views.setTextViewText(R.id.prayer_next_time, "افتح البرنامج للتحديث");
                views.setTextViewText(R.id.prayer_countdown, "");
                views.setTextViewText(R.id.prayer_city_hijri, "");
            } else {
                views.setTextViewText(R.id.prayer_next_name, obj.optString("nextName", "الصلاة الجاية"));
                views.setTextViewText(R.id.prayer_next_time, obj.optString("nextTime", ""));
                views.setTextViewText(R.id.prayer_countdown, obj.optString("countdown", ""));
                String city = obj.optString("city", "");
                String hijri = obj.optString("hijri", "");
                views.setTextViewText(R.id.prayer_city_hijri,
                        city.isEmpty() ? hijri : (hijri.isEmpty() ? city : city + " · " + hijri));
            }
        } catch (Exception e) {
            views.setTextViewText(R.id.prayer_next_name, "مواقيت الصلاة");
            views.setTextViewText(R.id.prayer_next_time, "افتح البرنامج للتحديث");
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("ags19://action/worship"), context, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(context, 990601, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.prayer_widget_container, pi);
        manager.updateAppWidget(appWidgetId, views);
    }
}
