package com.glueck.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;
import java.util.Calendar;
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
 * Review21: 30-min re-render alone left a PASSED prayer shown as
 * "next" for up to half an hour — update() now arms a one-shot
 * refresh alarm at the next prayer instant (+1s) so the widget
 * rolls over on time even if the app is never opened.
 * Review22/21 partial (code side; APK + device check still owed):
 * the countdown text itself also froze between 30-min renders
 * ("بعد ساعتين و٣٠ دقيقة" for half an hour), so the one-shot alarm
 * is capped at 15 minutes — each render re-arms it, the countdown
 * stays honest, and the prayer rollover still fires on time.
 * Corrupt/far-future payload instants are rejected (the web layer
 * only ever sends the next ~8 prayers, under 48h) instead of
 * rendering a countdown of thousands of hours.
 * Tap opens ags19://action/worship (App.tsx routes it to the
 * worship tab).
 */
public class PrayerTimesWidget extends AppWidgetProvider {
    private static final int ROLLOVER_REQUEST_CODE = 990602;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        for (int id : appWidgetIds) update(context, manager, id);
    }

    @Override
    public void onDisabled(Context context) {
        // Last widget removed: no rollover alarm left behind.
        scheduleRollover(context, 0);
    }

    /** One-shot refresh at the next prayer instant; at<=0 cancels. */
    private static void scheduleRollover(Context context, long at) {
        try {
            AlarmManager am = (AlarmManager)
                    context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            int[] ids = manager.getAppWidgetIds(
                    new android.content.ComponentName(context, PrayerTimesWidget.class));
            Intent intent = new Intent(context, PrayerTimesWidget.class)
                    .setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
                    .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            PendingIntent pi = PendingIntent.getBroadcast(context,
                    ROLLOVER_REQUEST_CODE, intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            if (at <= System.currentTimeMillis() || ids.length == 0) {
                am.cancel(pi);
                return;
            }
            boolean exactArmed = false;
            if (WorshipPlugin.exactAllowed(context)
                    && android.os.Build.VERSION.SDK_INT
                            >= android.os.Build.VERSION_CODES.M) {
                try {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                    exactArmed = true;
                } catch (SecurityException revoked) {
                    // CrossD: grant revoked between check and set (or
                    // OEM refusal) — fall through to inexact instead
                    // of losing the rollover until the 30-min update.
                }
            }
            if (!exactArmed) {
                // Inexact needs no grant; may slip in doze, but the
                // 30-min periodic update remains the backstop.
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Throwable ignored) { }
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
            String city = cap(obj.optString("city", ""));
            // Army29 widget Hijri: the stored string froze at the
            // last app open (wrong date for days). Compute today's
            // Cairo Hijri at render; stored value is only a fallback
            // for runtimes without IslamicCalendar.
            String hijri = cairoHijriToday();
            if (hijri.isEmpty()) hijri = cap(obj.optString("hijri", ""));
            views.setTextViewText(R.id.prayer_city_hijri,
                    city.isEmpty() ? hijri : (hijri.isEmpty() ? city : city + " · " + hijri));

            String name = null;
            String time = null;
            long at = 0;
            // Plausibility bound: buildPrayerWidgetData sends the next
            // 8 prayers (<48h). Anything further is corrupt/clock-skew
            // data — showing it would render an absurd countdown and
            // arm the rollover alarm days out.
            long horizon = now + 48L * 60 * 60 * 1000;
            JSONArray upcoming = obj.optJSONArray("upcoming");
            if (upcoming != null) {
                for (int i = 0; i < upcoming.length(); i++) {
                    JSONObject item = upcoming.optJSONObject(i);
                    if (item == null) continue;
                    long itemAt = item.optLong("at", 0);
                    if (itemAt > now && itemAt <= horizon) {
                        name = cap(item.optString("name", ""));
                        time = cap(item.optString("time", ""));
                        at = itemAt;
                        break;
                    }
                }
            }
            if (name == null) {
                // Legacy payload without upcoming: honour nextAt.
                long nextAt = obj.optLong("nextAt", 0);
                long updatedAt = obj.optLong("updatedAt", 0);
                if (nextAt > now && nextAt <= horizon) {
                    name = cap(obj.optString("nextName", "الصلاة الجاية"));
                    time = cap(obj.optString("nextTime", ""));
                    at = nextAt;
                } else if (nextAt == 0 && updatedAt > 0
                        && now - updatedAt <= 36L * 60 * 60 * 1000) {
                    name = cap(obj.optString("nextName", "الصلاة الجاية"));
                    time = cap(obj.optString("nextTime", ""));
                    // at stays 0: no stored countdown is shown for
                    // this branch (it froze at write time).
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
                        at > now ? "بعد " + formatCountdown(at - now) : "");
            }
            // Review21 rollover + countdown freshness: refresh just
            // after this prayer so it stops being "next" on time,
            // and at least every 15 min so the countdown text never
            // sits frozen for the 30-min periodic window.
            scheduleRollover(context, at > now
                    ? Math.min(at + 1000, now + 15L * 60 * 1000) : 0);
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
            android.icu.util.IslamicCalendar cal = new android.icu.util.IslamicCalendar();
            cal.setTimeZone(android.icu.util.TimeZone.getTimeZone("Africa/Cairo"));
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

    /** Payload strings are app-written, but cap them anyway: a corrupt
     * prefs value must not push a kilobyte into RemoteViews. */
    private static String cap(String s) {
        if (s == null) return "";
        String t = s.trim();
        return t.length() > 40 ? t.substring(0, 40) : t;
    }

    private static String formatCountdown(long ms) {
        long totalMinutes = Math.max(0, ms / 60000L);
        long hours = totalMinutes / 60;
        long minutes = totalMinutes % 60;
        // Arabic count agreement: ساعة/ساعتين/ساعات, دقيقة/دقيقتين/دقائق.
        String h = hours == 1 ? "ساعة"
                : hours == 2 ? "ساعتين"
                : hours + (hours <= 10 ? " ساعات" : " ساعة");
        String m = minutes == 1 ? "دقيقة"
                : minutes == 2 ? "دقيقتين"
                : minutes + (minutes <= 10 ? " دقائق" : " دقيقة");
        if (hours > 0 && minutes > 0) return h + " و" + m;
        if (hours > 0) return h;
        if (minutes > 0) return m;
        return "أقل من دقيقة";
    }
}
