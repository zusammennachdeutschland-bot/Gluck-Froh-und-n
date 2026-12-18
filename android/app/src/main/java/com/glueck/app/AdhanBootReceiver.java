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
        // Army29 exported receiver: manifest is exported=false now
        // (system protected broadcasts still deliver), and the
        // action whitelist is belt-and-braces so no explicit intent
        // from another app can trigger the prune/reschedule.
        String action = intent != null ? intent.getAction() : null;
        if (!Intent.ACTION_BOOT_COMPLETED.equals(action)
                && !"android.intent.action.LOCKED_BOOT_COMPLETED".equals(action)
                && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                && !Intent.ACTION_TIME_CHANGED.equals(action)
                && !Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                && !"android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action)
                && !"android.intent.action.QUICKBOOT_POWERON".equals(action)
                && !"com.htc.intent.action.QUICKBOOT_POWERON".equals(action)) {
            return;
        }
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
        Map<Integer, Long> atById = new HashMap<>();
        for (Map.Entry<String, ?> entry : all.entrySet()) {
            int id;
            try { id = Integer.parseInt(entry.getKey()); } catch (Exception e) { continue; }
            if (!(entry.getValue() instanceof String)) continue;
            // Band ids, plus any entry flagged extra.worship (older
            // builds / id drift) — both flood the shade at boot.
            if ((id < WORSHIP_ID_BASE || id > WORSHIP_ID_MAX)
                    && !isWorshipExtra((String) entry.getValue())) continue;
            long at = parseScheduleAt((String) entry.getValue());
            if (at <= 0) continue;
            atById.put(id, at);
        }

        // Army27 #4 / army29 #4: the old ">=4 same instant" branch
        // was dead (Capacitor restore never rewrites the stored
        // schedule.at) and only risked deleting a genuine batch on
        // TIME_SET. Prune every past-due worship entry, no 60s grace
        // (entries past by <60s fired stale at boot+15s).
        List<Integer> stale = new ArrayList<>();
        for (Map.Entry<Integer, Long> e : atById.entrySet()) {
            if (e.getValue() <= now) stale.add(e.getKey());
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
        // commit(): the prune must be durable before Capacitor's
        // restore receiver reads the store (apply() raced it and
        // the stale batch could still flood the shade).
        editor.commit();
    }

    private boolean isWorshipExtra(String json) {
        try {
            JSONObject extra = new JSONObject(json).optJSONObject("extra");
            return extra != null && extra.optBoolean("worship", false);
        } catch (Exception e) {
            return false;
        }
    }

    /** schedule.at is an ISO-8601 UTC string in Capacitor's store. */
    private long parseScheduleAt(String json) {
        try {
            JSONObject obj = new JSONObject(json);
            JSONObject schedule = obj.optJSONObject("schedule");
            if (schedule == null) return 0;
            String at = schedule.optString("at", "");
            if (at.isEmpty()) return 0;
            // Army29 boot prune: Capacitor versions serialize `at`
            // with/without millis and with offsets; the single
            // SSS'Z' pattern silently skipped those entries and
            // the stale flood survived the prune.
            String[] patterns = {
                "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
                "yyyy-MM-dd'T'HH:mm:ss'Z'",
                "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
                "yyyy-MM-dd'T'HH:mm:ssXXX",
            };
            for (String pattern : patterns) {
                try {
                    SimpleDateFormat fmt = new SimpleDateFormat(pattern, Locale.US);
                    fmt.setTimeZone(TimeZone.getTimeZone("UTC"));
                    Date parsed = fmt.parse(at);
                    if (parsed != null) return parsed.getTime();
                } catch (Exception ignored) { }
            }
            return 0;
        } catch (Exception e) {
            return 0;
        }
    }
}
