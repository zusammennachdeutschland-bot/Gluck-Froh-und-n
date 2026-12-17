package com.glueck.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

/**
 * Full adhan playback (er4 idea 5). Foreground service so playback
 * survives the app being closed; stop from the notification, the
 * adhan screen, or a volume key on that screen. The audio resource
 * is looked up by name so the app still compiles before
 * res/raw/adhan_full.* is added (falls back to the chime).
 */
public class AdhanService extends Service {
    public static final String ACTION_START = "com.glueck.app.ADHAN_START";
    public static final String ACTION_STOP = "com.glueck.app.ADHAN_STOP";
    // v2 (2026-12-17 heads-up fix): the v1 channel was created
    // IMPORTANCE_HIGH but with sound=null and vibration never
    // enabled, and the notification had no full-screen intent —
    // a silent, non-interruptive foreground-service notification
    // that Android only files in the shade, never floats. Channel
    // behaviour is frozen at first creation, so the fix needs a
    // fresh id; v1 is deleted below.
    private static final String CHANNEL_ID = "adhan_full_v2";
    private static final String LEGACY_CHANNEL_ID = "adhan_full_v1";
    private static final int NOTIFICATION_ID = 990501;
    private MediaPlayer player;

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopPlayback();
            return START_NOT_STICKY;
        }
        String prayerName = intent != null ? intent.getStringExtra("prayerName") : null;
        if (prayerName == null || prayerName.isEmpty()) prayerName = "الصلاة";
        startForeground(NOTIFICATION_ID, buildNotification(prayerName));
        playAdhan();
        // No direct startActivity here: background activity starts
        // are blocked on Android 10+ (and by Honor), which is why
        // the adhan screen never appeared. The notification's
        // full-screen intent is the supported path — locked/off
        // screen it launches AdhanActivity, unlocked it floats as
        // a persistent heads-up with the stop action.
        return START_NOT_STICKY;
    }

    private void playAdhan() {
        stopPlayerOnly();
        int resId = getResources().getIdentifier("adhan_full", "raw", getPackageName());
        if (resId == 0) resId = getResources().getIdentifier("notif_chime", "raw", getPackageName());
        if (resId == 0) { stopPlayback(); return; }
        Uri uri = Uri.parse("android.resource://" + getPackageName() + "/" + resId);
        player = new MediaPlayer();
        try {
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            player.setDataSource(this, uri);
            player.setOnCompletionListener(mp -> stopPlayback());
            player.setOnErrorListener((mp, what, extra) -> { stopPlayback(); return true; });
            player.prepare();
            player.start();
        } catch (Exception e) {
            stopPlayback();
        }
    }

    private void stopPlayerOnly() {
        if (player != null) {
            try { if (player.isPlaying()) player.stop(); } catch (Throwable ignored) { }
            try { player.release(); } catch (Throwable ignored) { }
            player = null;
        }
    }

    private void stopPlayback() {
        stopPlayerOnly();
        stopForeground(true);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        stopPlayerOnly();
        super.onDestroy();
    }

    private Notification buildNotification(String prayerName) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "الأذان", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("الأذان كامل عند دخول وقت كل صلاة");
            // Silent channel on purpose (the adhan audio itself is
            // the sound; a channel ding would double-ring), but
            // vibration MUST be on: a HIGH channel with neither
            // sound nor vibration is not interruptive and does not
            // peek/heads-up.
            channel.setSound(null, null);
            channel.enableVibration(true);
            channel.setVibrationPattern(new long[]{0, 400, 200, 400});
            channel.enableLights(true);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(channel);
            nm.deleteNotificationChannel(LEGACY_CHANNEL_ID);
        }
        Intent stopIntent = new Intent(this, AdhanService.class).setAction(ACTION_STOP);
        PendingIntent stopPi = PendingIntent.getService(this, 990502, stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Intent openIntent = new Intent(this, AdhanActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                .putExtra("prayerName", prayerName);
        PendingIntent openPi = PendingIntent.getActivity(this, 990503, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("حان وقت صلاة " + prayerName)
                .setContentText("الأذان يعمل الآن")
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setContentIntent(openPi)
                // Full-screen intent (needs USE_FULL_SCREEN_INTENT
                // in the manifest; Android 14+ may still require
                // the user grant in Special app access, in which
                // case this degrades to a floating heads-up rather
                // than disappearing into the shade).
                .setFullScreenIntent(openPi, true)
                .addAction(android.R.drawable.ic_media_pause, "إيقاف الأذان", stopPi)
                .build();
    }
}
