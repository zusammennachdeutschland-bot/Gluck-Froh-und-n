package com.glueck.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * Review20 P1-2/P2-3: after reboot / package replace / clock or
 * timezone change, (1) reschedule the persisted exact adhan alarms
 * (plain AlarmManager alarms do not survive reboot, and Capacitor's
 * restore receiver knows nothing about them), (2) refresh the
 * prayer widget, and (3) prune STALE worship Capacitor notifications
 * so Capacitor's restore receiver does not flood the shade with
 * yesterday's azkar/prayer alerts at boot+15s.
 *
 * Prune logic: worship ids are 20,000,000–20,999,999 in Capacitor's
 * NOTIFICATION_STORE prefs. Entries whose schedule.at is already
 * past are removed from the store and their AlarmManager
 * PendingIntent cancelled. If Capacitor's receiver ran first, it
 * rewrote every past-due entry to the same boot+15s instant — a
 * batch of >=4 worship notifications sharing one instant within
 * 2 minutes is that stale batch, so it is cancelled the same way
 * (a genuine single azkar due in that window survives).
 */
public class AdhanBootReceiver extends BroadcastReceiver {
    private static final int WORSHIP_ID_BASE = 20000000;
    private static final int WORSHIP_ID_MAX = 20999999;

    @Override
    public void onReceive(Context context, Intent intent) {
        try { pruneStaleWorshipNotifications(context); } catch (Throwable ignored) { }
        try { WorshipPlugin.reschedulePersistedAlarms(context); } catch (Throwable ignored) { }
        try { WorshipPlugin.refreshWidgets(context); } catch (Throwable ignored) { }
    }

    private void pruneStaleWorshipNotifications(Context context) {
        SharedPreferences store = context.getSharedPreferences(
                "NOTIFICATION_STORE", Context.MODE_PRIVATE);
        Map<String, ?> all = store.getAll();
        if (all == null || all.isEmpty()) return;
        long now = System.currentTimeMillis();

        // First pass: collect worship entries and their instants.
        Map<Long, List<Integer>> byInstant = new HashMap<>();
        Map<Integer, Long> atById = new HashMap<>();
        for (Map.Entry<String, ?> entry : all.entrySet()) {
            int id;
            try { id = Integer.parseInt(entry.getKey()); } catch (Exception e) { continue; }
            if (id < WORSHIP_ID_BASE || id > WORSHIP_ID_MAX) continue;
            if (!(entry.getValue() instanceof String)) continue;
            long at = parseScheduleAt((String) entry.getValue());
            if (at <= 0) continue;
            atById.put(id, at);
            List<Integer> group = byInstant.get(at);
            if (group == null) { group = new ArrayList<>(); byInstant.put(at, group); }
            group.add(id);
        }

        List<Integer> stale = new ArrayList<>();
        for (Map.Entry<Integer, Long> e : atById.entrySet()) {
            long at = e.getValue();
            if (at < now - 60000L) {
                stale.add(e.getKey()); // past-due: restore would fire it now
            } else if (at - now < 120000L) {
                List<Integer> group = byInstant.get(at);
                if (group != null && group.size() >= 4) stale.add(e.getKey());
            }
        }
        if (stale.isEmpty()) return;

        SharedPreferences.Editor editor = store.edit();
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        for (int id : stale) {
            editor.remove(String.valueOf(id));
            if (am != null) {
                Intent publisher = new Intent();
                publisher.setClassName(context.getPackageName(),
                        "com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher");
                PendingIntent pi = PendingIntent.getBroadcast(context, id, publisher,
                        PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            }
        }
        editor.apply();
    }

    /** schedule.at is an ISO-8601 UTC string in Capacitor's store. */
    private long parseScheduleAt(String json) {
        try {
            JSONObject obj = new JSONObject(json);
            JSONObject schedule = obj.optJSONObject("schedule");
            if (schedule == null) return 0;
            String at = schedule.optString("at", "");
            if (at.isEmpty()) return 0;
            SimpleDateFormat fmt = new SimpleDateFormat(
                    "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date parsed = fmt.parse(at);
            return parsed != null ? parsed.getTime() : 0;
        } catch (Exception e) {
            return 0;
        }
    }
}
