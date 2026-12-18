package com.glueck.app;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Full-screen adhan page; volume keys or the button stop playback.
 *
 * Review20 pass3 P2-3: the page used to outlive the adhan — nothing
 * finished it on completion/stop-from-notification, and a second
 * adhan stacked a second copy over the stale one. Now: singleTop +
 * onNewIntent retitles in place, AdhanService broadcasts
 * ACTION_ADHAN_FINISHED on every stop path and this page finishes,
 * and a safety timeout closes it even if that broadcast is lost.
 * Pass4 P2-1: the broadcast is non-sticky — if playback finished
 * before onCreate registered the receiver, it was lost and the
 * page sat for 15 minutes. onCreate/onResume/onNewIntent now also
 * check AdhanService.isPlaybackActive() and finish immediately
 * when nothing is playing. Pass4 P3-1: Back stops the adhan
 * (the instinctive lock-screen stop gesture), like volume keys.
 * Pass5 P3-3: that covered only the Back BUTTON (KEYCODE_BACK).
 * Gesture navigation delivers no key event — it goes through the
 * back dispatcher, whose default finished the page while the
 * adhan kept playing. onBackPressed (pre-opt-in path) AND an
 * OnBackInvokedCallback (API 33+ predictive-back path) now both
 * stop the adhan; exactly one of the three paths fires per press
 * and stopAdhan is idempotent. Java uncompiled — APK/device
 * confirmation owed (named partial).
 */
public class AdhanActivity extends Activity {
    private static final long SAFETY_TIMEOUT_MS = 15 * 60 * 1000L;
    private TextView titleView;
    // OnBackInvokedCallback (API 33+), held as Object so this class
    // still loads on older runtimes; cast only inside SDK guards.
    private Object backInvokedCallback;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable safetyFinish = this::finish;
    private final BroadcastReceiver finishedReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            finish();
        }
    };

    private static String prayerNameOf(Intent intent) {
        String name = intent != null ? intent.getStringExtra("prayerName") : null;
        return (name == null || name.isEmpty()) ? "الصلاة" : name;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String prayerName = prayerNameOf(getIntent());
        IntentFilter filter = new IntentFilter(AdhanService.ACTION_ADHAN_FINISHED);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(finishedReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(finishedReceiver, filter);
        }
        handler.postDelayed(safetyFinish, SAFETY_TIMEOUT_MS);
        // Pass5 P3-3: gesture back (predictive-back dispatcher).
        // Registered before the playback check so no back press can
        // slip through the default finish-only path; when the app
        // has not opted into the dispatcher this never fires and
        // onBackPressed below covers the press instead.
        if (Build.VERSION.SDK_INT >= 33) {
            android.window.OnBackInvokedCallback callback = this::stopAdhan;
            backInvokedCallback = callback;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                callback);
        }
        // Pass4 P2-1: playback already finished before we existed
        // (missed broadcast) — do not sit over the lock screen.
        if (!AdhanService.isPlaybackActive()) {
            finish();
            return;
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0B3D2E"));
        int pad = (int) (32 * getResources().getDisplayMetrics().density);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        titleView = title;
        title.setText("حان وقت صلاة " + prayerName);
        title.setTextColor(Color.WHITE);
        title.setTextSize(32);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("الله أكبر، الله أكبر");
        sub.setTextColor(Color.parseColor("#CDE7D8"));
        sub.setTextSize(20);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, pad / 2, 0, pad);
        root.addView(sub);

        Button stop = new Button(this);
        stop.setText("إيقاف الأذان");
        stop.setTextSize(18);
        stop.setOnClickListener(v -> stopAdhan());
        root.addView(stop);

        setContentView(root);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // Pass4 P2-1: belt for a finished broadcast missed while
        // paused — returning to a silent adhan screen closes it.
        if (!AdhanService.isPlaybackActive()) finish();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (!AdhanService.isPlaybackActive()) {
            finish();
            return;
        }
        if (titleView != null) {
            titleView.setText("حان وقت صلاة " + prayerNameOf(intent));
        }
        // A fresh adhan restarts the safety window.
        handler.removeCallbacks(safetyFinish);
        handler.postDelayed(safetyFinish, SAFETY_TIMEOUT_MS);
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backInvokedCallback != null) {
            try {
                getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(
                    (android.window.OnBackInvokedCallback) backInvokedCallback);
            } catch (Throwable ignored) { }
            backInvokedCallback = null;
        }
        handler.removeCallbacks(safetyFinish);
        try { unregisterReceiver(finishedReceiver); } catch (Throwable ignored) { }
        super.onDestroy();
    }

    private void stopAdhan() {
        Intent stop = new Intent(this, AdhanService.class).setAction(AdhanService.ACTION_STOP);
        startService(stop);
        finish();
    }

    /** Pass5 P3-3: gesture/button Back via the dispatcher compat
     * path stops the adhan, exactly like KEYCODE_BACK below. */
    @Override
    public void onBackPressed() {
        stopAdhan();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (event.getAction() == KeyEvent.ACTION_DOWN
                && (code == KeyEvent.KEYCODE_VOLUME_UP
                    || code == KeyEvent.KEYCODE_VOLUME_DOWN
                    // Pass4 P3-1: Back used to finish only the page
                    // while audio kept playing with no way back.
                    || code == KeyEvent.KEYCODE_BACK)) {
            stopAdhan();
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
}
