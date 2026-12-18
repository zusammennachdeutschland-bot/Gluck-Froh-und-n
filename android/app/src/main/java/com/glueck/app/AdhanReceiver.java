package com.glueck.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;

/**
 * Exact-alarm receiver for the full adhan. exported=false in the
 * manifest: only this app's own alarms can trigger it (the er4
 * open-receiver hole is deliberately not copied).
 *
 * Review20 P1-1: startForegroundService is wrapped — if Android
 * refuses the background FGS start (no exact-alarm exemption, OEM
 * tightening), the receiver must not crash in silence; it posts a
 * heads-up adhan notification instead.
 */
public class AdhanReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String prayerName = intent != null ? intent.getStringExtra("prayerName") : null;
        if (prayerName == null || prayerName.isEmpty()) prayerName = "الصلاة";
        Intent service = new Intent(context, AdhanService.class)
                .setAction(AdhanService.ACTION_START)
                .putExtra("prayerName", prayerName);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(service);
            } else {
                context.startService(service);
            }
        } catch (Throwable refused) {
            postFallbackNotification(context, prayerName);
        }
    }

    private void postFallbackNotification(Context context, String prayerName) {
        try {
            NotificationManager nm = (NotificationManager)
                    context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            // Review20 pass2 P2-1: v3, created with the FULL spec JS
            // uses (importance 5/MAX + notif_bell + vibration). The old
            // code created worship_adhan_v2 soundless at HIGH; channel
            // behaviour freezes at first creation, so a fallback firing
            // before the app's first open poisoned the adhan channel
            // silent forever. JS now uses v3 too and deletes v2.
            String channelId = "worship_adhan_v3";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && nm.getNotificationChannel(channelId) == null) {
                NotificationChannel channel = new NotificationChannel(
                        channelId, "الأذان (Adhan)", NotificationManager.IMPORTANCE_MAX);
                channel.setDescription("تنبيه عند دخول وقت كل صلاة");
                int bellId = context.getResources().getIdentifier(
                        "notif_bell", "raw", context.getPackageName());
                if (bellId != 0) {
                    channel.setSound(
                            Uri.parse("android.resource://" + context.getPackageName() + "/" + bellId),
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build());
                }
                channel.enableVibration(true);
                channel.setVibrationPattern(new long[]{0, 400, 200, 400});
                channel.enableLights(true);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(channel);
            }
            Intent open = new Intent(Intent.ACTION_VIEW,
                    Uri.parse("ags19://action/worship"), context, MainActivity.class);
            PendingIntent openPi = PendingIntent.getActivity(context, 990504, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification notification = new NotificationCompat.Builder(context, channelId)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle("حان وقت صلاة " + prayerName)
                    .setContentText("صلاة " + prayerName + " الآن")
                    .setPriority(NotificationCompat.PRIORITY_MAX)
                    .setCategory(NotificationCompat.CATEGORY_ALARM)
                    .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                    .setAutoCancel(true)
                    .setContentIntent(openPi)
                    .build();
            nm.notify(990504, notification);
        } catch (Throwable ignored) { }
    }
}
