package com.glueck.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationCompat;

/**
 * Full adhan playback (er4 idea 5). Foreground service so playback
 * survives the app being closed; stop from the notification, the
 * adhan screen, or a volume key on that screen. The audio resource
 * is looked up by name so the app still compiles before
 * res/raw/adhan_full.* is added (falls back to the bell — Review21:
 * it fell back to notif_chime, but the agreed sound until a licensed
 * adhan file lands is the bell, same as the adhan channel).
 */
public class AdhanService extends Service {
    public static final String ACTION_START = "com.glueck.app.ADHAN_START";
    public static final String ACTION_STOP = "com.glueck.app.ADHAN_STOP";
    // Pass3 P2-3: broadcast on every stop path so AdhanActivity
    // finishes instead of lingering over the lock screen.
    public static final String ACTION_ADHAN_FINISHED =
            "com.glueck.app.ADHAN_FINISHED";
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
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private AudioManager.OnAudioFocusChangeListener focusListener;
    private boolean pausedForFocus;
    private boolean duckedForFocus;
    private boolean prepared;
    private String currentPrayerName = "الصلاة";
    // Pass3 P2-4: generation guard — a superseded focus listener
    // must never act on the current playback.
    private int focusGeneration;
    // Pass4 P2-1: service-side playback state. ACTION_ADHAN_FINISHED
    // is a one-shot non-sticky broadcast; with the short fallback
    // chime the service can finish BEFORE AdhanActivity's onCreate
    // registers its receiver (slow full-screen launch on a locked
    // phone), and the screen then sat over the lock screen until
    // its 15-minute safety timeout. The activity now checks this
    // state on create/resume instead of trusting the broadcast.
    // Army29 MediaPlayer guard + adhan watchdog: callbacks from a
    // superseded/released player must not act on the current one,
    // and playback that never completes (prepare stalls, focus
    // pause forever, corrupt file loops) must not hold the
    // foreground service + wake lock indefinitely.
    private int playbackGeneration;
    private final Handler watchdogHandler = new Handler(Looper.getMainLooper());
    private Runnable watchdog;
    private static final long WATCHDOG_MS = 12 * 60 * 1000L;
    private static final long PREPARE_TIMEOUT_MS = 30 * 1000L;
    private static volatile boolean playbackActive;
    private static volatile long playbackFinishedAtMs;

    public static boolean isPlaybackActive() { return playbackActive; }
    public static long playbackFinishedAtMs() { return playbackFinishedAtMs; }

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
        currentPrayerName = prayerName;
        // Mark active BEFORE startForeground posts the full-screen
        // intent, so an activity created from it never sees a
        // stale "finished" state for this playback.
        playbackActive = true;
        try {
            startForeground(NOTIFICATION_ID, buildNotification(prayerName));
        } catch (Throwable refused) {
            // Review20 pass2 P1-2: startForeground itself refused. The
            // receiver fallback does NOT cover this (the service start
            // succeeded, so the receiver never re-runs) and JS already
            // suppressed the Capacitor adhan — post the fallback HERE
            // or the prayer passes in complete silence.
            postFallbackNotification(prayerName);
            disarmWatchdog();
            playbackActive = false;
            playbackFinishedAtMs = System.currentTimeMillis();
            stopSelf();
            return START_NOT_STICKY;
        }
        armWatchdog(WATCHDOG_MS);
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
        final int generation = ++playbackGeneration;
        stopPlayerOnly();
        int resId = getResources().getIdentifier("adhan_full", "raw", getPackageName());
        if (resId == 0) resId = getResources().getIdentifier("notif_bell", "raw", getPackageName());
        if (resId == 0) { stopPlaybackWithFallback(); return; }
        Uri uri = Uri.parse("android.resource://" + getPackageName() + "/" + resId);
        prepared = false;
        pausedForFocus = false;
        duckedForFocus = false;
        // Review20 pass2 P2-5: a denied focus request (e.g. a call is
        // up) must not blast the adhan over it — notify instead.
        if (!requestAudioFocus()) { stopPlaybackWithFallback(); return; }
        player = new MediaPlayer();
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            player.setAudioAttributes(attrs);
            // Review20 P3-18: keep the CPU awake for the (multi-minute,
            // once the file lands) adhan with the screen off.
            player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            player.setDataSource(this, uri);
            player.setOnCompletionListener(mp -> {
                if (generation == playbackGeneration && mp == player) stopPlayback();
            });
            player.setOnErrorListener((mp, what, extra) -> {
                if (generation == playbackGeneration && mp == player) {
                    stopPlaybackWithFallback();
                }
                return true;
            });
            // Async prepare: synchronous prepare() blocked the main thread.
            player.setOnPreparedListener(mp -> {
                if (generation != playbackGeneration || mp != player) return;
                prepared = true;
                // Pass4 P3-1: a CAN_DUCK callback that arrived before
                // the player existed set the flag but its setVolume
                // never landed — apply the duck (or full volume)
                // here, before starting.
                try {
                    float v = duckedForFocus ? 0.2f : 1f;
                    mp.setVolume(v, v);
                } catch (Throwable ignored) { }
                // Focus lost during prepare: stay paused; the GAIN
                // callback starts us. Starting here rang over calls.
                if (pausedForFocus) return;
                try { mp.start(); } catch (Throwable e) { stopPlaybackWithFallback(); }
            });
            player.prepareAsync();
            // Prepare watchdog: no onPrepared/onError within 30s =
            // stalled decoder; fall back to the heads-up instead of
            // a silent foreground service.
            watchdogHandler.postDelayed(() -> {
                if (generation == playbackGeneration && !prepared) {
                    stopPlaybackWithFallback();
                }
            }, PREPARE_TIMEOUT_MS);
        } catch (Exception e) {
            stopPlaybackWithFallback();
        }
    }

    // Review20 P3-18 + pass2 P2-5: audio focus so the adhan ducks/
    // pauses other audio instead of blasting over calls/music, and
    // restores after. Returns false when focus is DENIED.
    private boolean requestAudioFocus() {
        try {
            audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (audioManager == null) return true;
            // Pass3 P2-4: abandon the previous request before
            // replacing its fields (a restart used to orphan it).
            abandonAudioFocus();
            final int generation = ++focusGeneration;
            focusListener = change -> {
                if (generation != focusGeneration) return;
                if (change == AudioManager.AUDIOFOCUS_LOSS) {
                    // Pass3 P2-4: permanent loss (incoming call /
                    // another app takes audio) used to stop in
                    // total silence — leave the heads-up fallback
                    // like every other failure path.
                    stopPlaybackWithFallback();
                } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                    // Even before prepare finishes: remember, so
                    // onPrepared does not start into the call.
                    pausedForFocus = true;
                    try {
                        if (player != null && prepared && player.isPlaying()) player.pause();
                    } catch (Throwable ignored) { }
                } else if (change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
                    // Duck, don't pause: lower volume, restore on gain.
                    duckedForFocus = true;
                    try { if (player != null && prepared) player.setVolume(0.2f, 0.2f); }
                    catch (Throwable ignored) { }
                } else if (change == AudioManager.AUDIOFOCUS_GAIN) {
                    if (duckedForFocus) {
                        duckedForFocus = false;
                        try { if (player != null) player.setVolume(1f, 1f); }
                        catch (Throwable ignored) { }
                    }
                    if (pausedForFocus) {
                        pausedForFocus = false;
                        try {
                            if (player != null && prepared && !player.isPlaying()) player.start();
                        } catch (Throwable ignored) { }
                    }
                }
            };
            int result;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                        .setAudioAttributes(new AudioAttributes.Builder()
                                .setUsage(AudioAttributes.USAGE_ALARM)
                                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                                .build())
                        .setOnAudioFocusChangeListener(focusListener)
                        .build();
                result = audioManager.requestAudioFocus(focusRequest);
            } else {
                result = audioManager.requestAudioFocus(focusListener,
                        AudioManager.STREAM_ALARM,
                        AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
            }
            return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        } catch (Throwable ignored) {
            return true; // focus machinery broken: ring rather than silence
        }
    }

    private void abandonAudioFocus() {
        focusGeneration++;
        try {
            if (audioManager != null && focusRequest != null
                    && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioManager.abandonAudioFocusRequest(focusRequest);
            } else if (audioManager != null && focusListener != null) {
                // Pre-Android-8 path (pass2 P2-5: never abandoned before).
                audioManager.abandonAudioFocus(focusListener);
            }
        } catch (Throwable ignored) { }
        focusRequest = null;
        focusListener = null;
        pausedForFocus = false;
        duckedForFocus = false;
    }

    /** Stop, but leave a heads-up adhan notification behind — used on
     * every failure path so a prayer never passes in silence. */
    private void stopPlaybackWithFallback() {
        postFallbackNotification(currentPrayerName);
        stopPlayback();
    }

    private void postFallbackNotification(String prayerName) {
        try {
            NotificationManager nm = (NotificationManager)
                    getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            // Same v3 channel + full spec as AdhanReceiver / JS.
            String channelId = "worship_adhan_v3";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && nm.getNotificationChannel(channelId) == null) {
                NotificationChannel channel = new NotificationChannel(
                        channelId, "الأذان (Adhan)", NotificationManager.IMPORTANCE_MAX);
                channel.setDescription("تنبيه عند دخول وقت كل صلاة");
                int bellId = getResources().getIdentifier(
                        "notif_bell", "raw", getPackageName());
                if (bellId != 0) {
                    channel.setSound(
                            Uri.parse("android.resource://" + getPackageName() + "/" + bellId),
                            new AudioAttributes.Builder()
                                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                                    .build());
                }
                channel.enableVibration(true);
                channel.enableLights(true);
                channel.setLightColor(0xFFD4AF37);
                channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
                nm.createNotificationChannel(channel);
            }
            Intent open = new Intent(Intent.ACTION_VIEW,
                    Uri.parse("ags19://action/worship"), this, MainActivity.class);
            PendingIntent openPi = PendingIntent.getActivity(this, 990504, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            Notification notification = new NotificationCompat.Builder(this, channelId)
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

    private void armWatchdog(long ms) {
        disarmWatchdog();
        watchdog = () -> {
            // Still active after the whole adhan window: stop with
            // the fallback notification rather than ringing/holding
            // the wake lock forever.
            if (playbackActive) stopPlaybackWithFallback();
        };
        watchdogHandler.postDelayed(watchdog, ms);
    }

    private void disarmWatchdog() {
        if (watchdog != null) {
            watchdogHandler.removeCallbacks(watchdog);
            watchdog = null;
        }
    }

    private void stopPlayerOnly() {
        if (player != null) {
            // Army29 #5: clear listeners before release so no queued
            // callback from the superseded player can fire.
            try {
                player.setOnPreparedListener(null);
                player.setOnCompletionListener(null);
                player.setOnErrorListener(null);
            } catch (Throwable ignored) { }
            try { if (player.isPlaying()) player.stop(); } catch (Throwable ignored) { }
            try { player.release(); } catch (Throwable ignored) { }
            player = null;
        }
    }

    private void stopPlayback() {
        playbackGeneration++;
        disarmWatchdog();
        // Pass4 P2-1: record finished state BEFORE the broadcast, so
        // an activity created after it was sent still sees it.
        playbackActive = false;
        playbackFinishedAtMs = System.currentTimeMillis();
        stopPlayerOnly();
        abandonAudioFocus();
        try { stopForeground(true); } catch (Throwable ignored) { }
        // Pass3 P2-3: close the adhan screen (completion, stop
        // action, focus loss, error — every path lands here).
        try {
            sendBroadcast(new Intent(ACTION_ADHAN_FINISHED)
                    .setPackage(getPackageName()));
        } catch (Throwable ignored) { }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        playbackGeneration++;
        disarmWatchdog();
        playbackActive = false;
        playbackFinishedAtMs = System.currentTimeMillis();
        stopPlayerOnly();
        abandonAudioFocus();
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
