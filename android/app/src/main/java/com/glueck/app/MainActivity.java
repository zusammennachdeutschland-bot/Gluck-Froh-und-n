package com.glueck.app;

import android.os.Bundle;
import android.util.Log;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "MainActivity";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 1. Crash Shield: Prevent unhandled background thread/plugin exceptions from killing the app process
        final Thread.UncaughtExceptionHandler defaultHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, throwable) -> {
            Log.e(TAG, "Caught unexpected background exception in thread " + thread.getName(), throwable);
            // R14-55: never swallow silently — persist the last crash so
            // it is diagnosable, and let fatal Errors (OOM etc.) crash.
            try {
                getSharedPreferences("CapacitorStorage", MODE_PRIVATE).edit()
                    .putString("last_background_crash",
                        System.currentTimeMillis() + " " + thread.getName() + ": " + throwable)
                    .apply();
            } catch (Throwable ignored) {}
            if (throwable instanceof Error) {
                if (defaultHandler != null) defaultHandler.uncaughtException(thread, throwable);
                return;
            }
            if (thread.getId() != android.os.Looper.getMainLooper().getThread().getId()) {
                Log.w(TAG, "Suppressed background thread crash to keep UI alive.");
                return;
            }
            if (defaultHandler != null) {
                defaultHandler.uncaughtException(thread, throwable);
            }
        });

        try {
            SplashScreen.installSplashScreen(this);
        } catch (Throwable t) { Log.e(TAG, "SplashScreen install failed", t); }

        try {
            registerPlugin(WidgetManagerPlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: WidgetManagerPlugin\", t); }

        try {
            registerPlugin(LiveTimerPlugin.class);
            registerPlugin(WorshipPlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: LiveTimerPlugin\", t); }

        try {
            registerPlugin(ContactsManagerPlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: ContactsManagerPlugin\", t); }

        try {
            registerPlugin(GoogleCredentialAuthPlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: GoogleCredentialAuthPlugin\", t); }

        try {
            registerPlugin(GrainSecureBridgePlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: GrainSecureBridgePlugin\", t); }

        try {
            registerPlugin(ZoomSecureBridgePlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: ZoomSecureBridgePlugin\", t); }

        try {
            registerPlugin(AppUpdateInstallerPlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: AppUpdateInstallerPlugin\", t); }

        try {
            registerPlugin(WhatsAppDirectSharePlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: WhatsAppDirectSharePlugin\", t); }

        try {
            // Auto Payment Detection (2026-12-11): SmsReaderPlugin is a
            // LOCAL plugin, not an npm package, so Capacitor's
            // capacitor.plugins.json auto-load never sees it — without
            // this line the plugin is never instantiated and every JS
            // call throws Unimplemented, which the TS side swallows as
            // "permission not granted" and no system dialog ever appears.
            registerPlugin(SmsReaderPlugin.class);
        } catch (Throwable t) { Log.e(TAG, \"Plugin registration failed: SmsReaderPlugin\", t); }

        super.onCreate(savedInstanceState);

        // No pinch/double-tap zoom (Abdo 2026-12-12): this is an app,
        // not a web page. System font scaling (textZoom) is left
        // untouched so Android accessibility font size still works.
        try {
            android.webkit.WebSettings settings = getBridge().getWebView().getSettings();
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
        } catch (Throwable t) { Log.e(TAG, "WebView zoom settings failed", t); }
    }
}

