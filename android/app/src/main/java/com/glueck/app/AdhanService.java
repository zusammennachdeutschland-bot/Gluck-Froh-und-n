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
    private static final String CHANNEL_ID = "adhan_full_v1";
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
        // Adhan screen (best effort; Android 10+ may block background
        // activity starts, the notification remains the control).
        try {
            Intent screen = new Intent(this, AdhanActivity.class);
            screen.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            screen.putExtra("prayerName", prayerName);
            startActivity(screen);
        } catch (Throwable ignored) { }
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
            channel.setSound(null, null);
            nm.createNotificationChannel(channel);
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
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setOngoing(true)
                .setContentIntent(openPi)
                .addAction(android.R.drawable.ic_media_pause, "إيقاف الأذان", stopPi)
                .build();
    }
}
