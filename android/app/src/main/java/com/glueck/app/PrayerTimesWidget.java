package com.glueck.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Prayer-times home-screen widget (er4 idea 6). Data is written by
 * the web layer into CapacitorStorage prefs key "worship_widget_data"
 * as JSON {nextName,nextTime,countdown,city,hijri,updatedAt,nextAt,
 * upcoming:[{name,time,at}]}.
 *
 * Review20 P2-4: the widget used to render that snapshot verbatim —
 * a passed prayer stayed "next" with a frozen countdown for up to
 * 36h. Now it picks the first upcoming prayer still in the future
 * and computes the countdown at render time (updatePeriodMillis
 * re-renders every 30 min; boot also refreshes via AdhanBootReceiver).
 * Tap opens ags19://action/worship (App.tsx must route it — see
 * review20 fix report; widget side already sends it).
 */
public class PrayerTimesWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) update(context, manager, id);
    }

    static void update(Context context, AppWidgetManager manager, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_prayer_times);
        // Device-protected prefs (directBootAware): readable before
        // first unlock; WorshipPlugin.prefs migrates the old copy.
        SharedPreferences prefs = WorshipPlugin.prefs(context);
        String raw = prefs.getString("worship_widget_data", "{}");
        long now = System.currentTimeMillis();
        try {
            JSONObject obj = new JSONObject(raw == null ? "{}" : raw);
            String city = obj.optString("city", "");
            // Army29 widget Hijri: the stored string froze at the
            // last app open (wrong date for days). Compute today's
            // Cairo Hijri at render; stored value is only a fallback
            // for runtimes without IslamicCalendar.
            String hijri = cairoHijriToday();
            if (hijri.isEmpty()) hijri = obj.optString("hijri", "");
            views.setTextViewText(R.id.prayer_city_hijri,
                    city.isEmpty() ? hijri : (hijri.isEmpty() ? city : city + " · " + hijri));

            String name = null;
            String time = null;
            long at = 0;
            JSONArray upcoming = obj.optJSONArray("upcoming");
            if (upcoming != null) {
                for (int i = 0; i < upcoming.length(); i++) {
                    JSONObject item = upcoming.optJSONObject(i);
                    if (item == null) continue;
                    long itemAt = item.optLong("at", 0);
                    if (itemAt > now) {
                        name = item.optString("name", "");
                        time = item.optString("time", "");
                        at = itemAt;
                        break;
                    }
                }
            }
            if (name == null) {
                // Legacy payload without upcoming: honour nextAt.
                long nextAt = obj.optLong("nextAt", 0);
                long updatedAt = obj.optLong("updatedAt", 0);
                if (nextAt > now) {
                    name = obj.optString("nextName", "الصلاة الجاية");
                    time = obj.optString("nextTime", "");
                    at = nextAt;
                } else if (nextAt == 0 && updatedAt > 0
                        && now - updatedAt <= 36L * 60 * 60 * 1000) {
                    name = obj.optString("nextName", "الصلاة الجاية");
                    time = obj.optString("nextTime", "");
                }
            }
            if (name == null || name.isEmpty()) {
                views.setTextViewText(R.id.prayer_next_name, "مواقيت الصلاة");
                views.setTextViewText(R.id.prayer_next_time, "افتح البرنامج للتحديث");
                views.setTextViewText(R.id.prayer_countdown, "");
            } else {
                views.setTextViewText(R.id.prayer_next_name, name);
                views.setTextViewText(R.id.prayer_next_time, time == null ? "" : time);
                views.setTextViewText(R.id.prayer_countdown,
                        at > now ? "بعد " + formatCountdown(at - now)
                                : obj.optString("countdown", ""));
            }
        } catch (Exception e) {
            views.setTextViewText(R.id.prayer_next_name, "مواقيت الصلاة");
            views.setTextViewText(R.id.prayer_next_time, "افتح البرنامج للتحديث");
            views.setTextViewText(R.id.prayer_countdown, "");
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("ags19://action/worship"), context, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(context, 990601, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.prayer_widget_container, pi);
        manager.updateAppWidget(appWidgetId, views);
    }

    private static final String[] HIJRI_MONTHS_AR = {
        "محرم", "صفر", "ربيع الأول", "ربيع الآخر", "جمادى الأولى",
        "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال",
        "ذو القعدة", "ذو الحجة"
    };

    /** Today's Hijri date in Africa/Cairo, Arabic digits, or "". */
    private static String cairoHijriToday() {
        try {
            if (android.os.Build.VERSION.SDK_INT < 24) return "";
            android.icu.util.IslamicCalendar cal = new android.icu.util.IslamicCalendar(
                    TimeZone.getTimeZone("Africa/Cairo"), Locale.US);
            cal.setTimeInMillis(System.currentTimeMillis());
            int day = cal.get(Calendar.DAY_OF_MONTH);
            int month = cal.get(Calendar.MONTH); // 0-based
            int year = cal.get(Calendar.YEAR);
            if (month < 0 || month >= HIJRI_MONTHS_AR.length) return "";
            return arabicDigits(day) + " " + HIJRI_MONTHS_AR[month]
                    + " " + arabicDigits(year) + " هـ";
        } catch (Throwable ignored) {
            return "";
        }
    }

    private static String arabicDigits(int n) {
        String digits = "٠١٢٣٤٥٦٧٨٩";
        String raw = String.valueOf(n);
        StringBuilder out = new StringBuilder();
        for (int i = 0; i < raw.length(); i++) {
            char c = raw.charAt(i);
            out.append(c >= '0' && c <= '9' ? digits.charAt(c - '0') : c);
        }
        return out.toString();
    }

    private static String formatCountdown(long ms) {
        long totalMinutes = Math.max(0, ms / 60000L);
        long hours = totalMinutes / 60;
        long minutes = totalMinutes % 60;
        if (hours > 0 && minutes > 0) return hours + " ساعة و" + minutes + " دقيقة";
        if (hours > 0) return hours + " ساعة";
        if (minutes > 0) return minutes + " دقيقة";
        return "أقل من دقيقة";
    }
}
