package com.glueck.app;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

public class ScheduleDayWidgetFactory implements RemoteViewsService.RemoteViewsFactory {
    private Context context;
    private int widgetId;
    private List<LessonItem> lessonItems = new ArrayList<>();

    public ScheduleDayWidgetFactory(Context context, Intent intent) {
        this.context = context;
        this.widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
    }

    @Override
    public void onCreate() {
        loadData();
    }

    @Override
    public void onDataSetChanged() {
        loadData();
    }

    private void loadData() {
        lessonItems.clear();
        SharedPreferences prefs = context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE);
        int offset = ScheduleDayWidget.resolveDayOffset(context, widgetId);
        String targetDate = ScheduleDayWidget.getTargetDateString(offset);

        String data = prefs.getString("widget_all_schedule_lessons", "[]");
        try {
            JSONArray array = new JSONArray(data);
            for (int i = 0; i < array.length(); i++) {
                JSONObject obj = array.getJSONObject(i);
                String lessonDate = obj.optString("date");
                // S8-33: cancelled lessons never show on the widget.
                if (targetDate.equals(lessonDate) && !"cancelled".equals(obj.optString("status"))) {
                    LessonItem item = new LessonItem();
                    item.id = obj.optString("id");
                    item.time = obj.optString("time");
                    item.title = obj.optString("title");
                    item.status = obj.optString("status");
                    item.rawTime = obj.optString("rawTime", item.time);
                    item.details = obj.optString("details", "");
                    lessonItems.add(item);
                }
            }

            // R19-21: sort chronologically, not as text — with
            // 12-hour times ("10:00 AM", "3:00 PM") string order
            // put the afternoon lesson first. Stored data written
            // before the canonical-24h rawTime may still be 12h.
            Collections.sort(lessonItems, new Comparator<LessonItem>() {
                @Override
                public int compare(LessonItem a, LessonItem b) {
                    return Integer.compare(
                            parseTimeToMinutes(a.rawTime),
                            parseTimeToMinutes(b.rawTime));
                }
            });
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    @Override
    public void onDestroy() {
        lessonItems.clear();
    }

    @Override
    public int getCount() {
        return lessonItems.size();
    }

    @Override
    public RemoteViews getViewAt(int position) {
        if (position >= lessonItems.size()) return null;
        LessonItem item = lessonItems.get(position);

        RemoteViews rv = new RemoteViews(context.getPackageName(), R.layout.widget_schedule_item);
        
        rv.setTextViewText(R.id.item_schedule_time, item.time);
        rv.setTextViewText(R.id.item_schedule_title, item.title);
        rv.setTextViewText(R.id.item_schedule_details, item.details != null && !item.details.isEmpty() ? item.details : "حصة مجدولة");

        if ("completed".equals(item.status)) {
            rv.setTextViewText(R.id.item_schedule_status_icon, "✅");
            rv.setTextColor(R.id.item_schedule_title, 0xFF888888);
            rv.setTextColor(R.id.item_schedule_time, 0xFF888888);
        } else if ("cancelled".equals(item.status)) {
            rv.setTextViewText(R.id.item_schedule_status_icon, "❌");
            rv.setTextColor(R.id.item_schedule_title, 0xFF888888);
            rv.setTextColor(R.id.item_schedule_time, 0xFF888888);
        } else if ("in_progress".equals(item.status)) {
            rv.setTextViewText(R.id.item_schedule_status_icon, "🔴 LIVE");
            rv.setTextColor(R.id.item_schedule_title, 0xFFFFFFFF);
            rv.setTextColor(R.id.item_schedule_time, 0xFFFF4444);
        } else {
            rv.setTextViewText(R.id.item_schedule_status_icon, "🕒");
            rv.setTextColor(R.id.item_schedule_title, 0xFFFFFFFF);
            rv.setTextColor(R.id.item_schedule_time, 0xFF38BDF8);
        }

        Intent fillInIntent = new Intent();
        fillInIntent.setData(android.net.Uri.parse("ags19://lesson/" + item.id));
        rv.setOnClickFillInIntent(R.id.item_schedule_container, fillInIntent);

        return rv;
    }

    @Override
    public RemoteViews getLoadingView() { return null; }

    @Override
    public int getViewTypeCount() { return 1; }

    @Override
    public long getItemId(int position) { return position; }

    @Override
    public boolean hasStableIds() { return true; }

    /**
     * R19-21: minutes since midnight for a stored time string,
     * honouring 12-hour suffixes (AM/PM, ص/م, صباح/مساء) and
     * Arabic-Indic digits — mirroring parseTime in timeUtils.ts.
     * Unparseable values sort as midnight rather than crashing.
     */
    static int parseTimeToMinutes(String raw) {
        if (raw == null) return 0;
        String s = raw.trim();
        StringBuilder normalized = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c >= '٠' && c <= '٩') {
                normalized.append((char) ('0' + (c - '٠')));
            } else if (c >= '۰' && c <= '۹') {
                normalized.append((char) ('0' + (c - '۰')));
            } else {
                normalized.append(c);
            }
        }
        s = normalized.toString().trim();
        String lower = s.toLowerCase(java.util.Locale.ROOT);
        boolean isPm = lower.endsWith("pm") || lower.endsWith("p.m.")
                || s.endsWith("م") || s.contains("مساء");
        boolean isAm = lower.endsWith("am") || lower.endsWith("a.m.")
                || s.endsWith("ص") || s.contains("صباح");
        String digits = s.replaceAll("[^0-9:]", "");
        String[] parts = digits.split(":");
        int hour = 0;
        int minute = 0;
        try {
            if (parts.length > 0 && !parts[0].isEmpty()) {
                hour = Integer.parseInt(parts[0]);
            }
            if (parts.length > 1 && !parts[1].isEmpty()) {
                minute = Integer.parseInt(parts[1]);
            }
        } catch (NumberFormatException e) {
            return 0;
        }
        minute = Math.max(0, Math.min(59, minute));
        if ((isPm || isAm) && hour <= 12) {
            if (isPm && hour < 12) hour += 12;
            if (isAm && hour == 12) hour = 0;
        }
        hour = Math.max(0, Math.min(23, hour));
        return hour * 60 + minute;
    }

    public static class LessonItem {
        public String id;
        public String time;
        public String rawTime;
        public String title;
        public String status;
        public String details;
    }
}
