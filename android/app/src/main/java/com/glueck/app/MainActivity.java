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
            // If it's a fatal main thread exception, defer to default handler only if strictly needed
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
        } catch (Throwable ignored) {}

        try {
            registerPlugin(WidgetManagerPlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(LiveTimerPlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(ContactsManagerPlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(GoogleCredentialAuthPlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(GrainSecureBridgePlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(ZoomSecureBridgePlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(AppUpdateInstallerPlugin.class);
        } catch (Throwable ignored) {}

        try {
            registerPlugin(WhatsAppDirectSharePlugin.class);
        } catch (Throwable ignored) {}

        try {
            // Auto Payment Detection (2026-12-11): SmsReaderPlugin is a
            // LOCAL plugin, not an npm package, so Capacitor's
            // capacitor.plugins.json auto-load never sees it — without
            // this line the plugin is never instantiated and every JS
            // call throws Unimplemented, which the TS side swallows as
            // "permission not granted" and no system dialog ever appears.
            registerPlugin(SmsReaderPlugin.class);
        } catch (Throwable ignored) {}

        super.onCreate(savedInstanceState);

        // No pinch/double-tap zoom (Abdo 2026-12-12): this is an app,
        // not a web page. System font scaling (textZoom) is left
        // untouched so Android accessibility font size still works.
        try {
            android.webkit.WebSettings settings = getBridge().getWebView().getSettings();
            settings.setSupportZoom(false);
            settings.setBuiltInZoomControls(false);
            settings.setDisplayZoomControls(false);
        } catch (Throwable ignored) {}
    }
}

