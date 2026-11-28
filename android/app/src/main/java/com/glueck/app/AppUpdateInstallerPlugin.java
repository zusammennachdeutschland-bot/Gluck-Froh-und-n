package com.glueck.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * AppUpdateInstaller — minimal native bridge for the in-app updater.
 *
 * The app is sideloaded from the repo's own GitHub releases (not Google
 * Play), so Play's in-app-update API does not apply. This plugin does only
 * two things:
 *  1. downloadApk — stream the release APK into the app cache dir.
 *  2. installApk — open the Android system install intent for that file.
 *
 * Safety: downloadApk accepts ONLY an https URL on github.com under this
 * repo's releases/download path ending in app-release.apk. Anything else is
 * rejected before any network call.
 *
 * Android behaviour the UI must explain (see AppUpdateCard.tsx): the system
 * ALWAYS shows its own install confirmation, and on first use the
 * "allow installs from this app" screen. A fully silent self-update is
 * impossible for a sideloaded app. On API < 26 there is no per-app toggle
 * (unknown sources is a single global setting), so the install intent is
 * fired directly.
 */
@CapacitorPlugin(name = "AppUpdateInstaller")
public class AppUpdateInstallerPlugin extends Plugin {
    private static final String TAG = "AppUpdateInstaller";
    private static final String APK_FILE_NAME = "app-release.apk";
    private static final String ALLOWED_URL_PREFIX =
            "https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/";
    private static final String APK_MIME_TYPE = "application/vnd.android.package-archive";

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        if (url == null || !url.startsWith(ALLOWED_URL_PREFIX)
                || !url.endsWith("/" + APK_FILE_NAME)) {
            call.reject("INVALID_URL",
                    "Only this repo's GitHub release APK may be downloaded.");
            return;
        }
        if (!APK_FILE_NAME.equals(fileName)) {
            call.reject("INVALID_FILE", "Unexpected file name.");
            return;
        }

        // Network on a background thread — never on the main thread.
        new Thread(() -> {
            File outFile = new File(getContext().getCacheDir(), APK_FILE_NAME);
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(url).openConnection();
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                conn.setInstanceFollowRedirects(true);
                conn.connect();
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    call.reject("DOWNLOAD_FAILED",
                            "Server returned HTTP " + conn.getResponseCode());
                    return;
                }
                if (outFile.exists()) outFile.delete();
                long bytes = 0;
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        bytes += read;
                    }
                }
                if (bytes <= 0 || !outFile.exists()) {
                    outFile.delete();
                    call.reject("DOWNLOAD_FAILED", "Downloaded file is empty.");
                    return;
                }
                JSObject result = new JSObject();
                result.put("fileName", APK_FILE_NAME);
                result.put("bytes", bytes);
                call.resolve(result);
            } catch (Exception e) {
                Log.e(TAG, "APK download failed", e);
                outFile.delete();
                call.reject("DOWNLOAD_FAILED", e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String fileName = call.getString("fileName");
        if (!APK_FILE_NAME.equals(fileName)) {
            call.reject("INVALID_FILE", "Unexpected file name.");
            return;
        }
        File apkFile = new File(getContext().getCacheDir(), APK_FILE_NAME);
        if (!apkFile.exists() || apkFile.length() <= 0) {
            call.reject("FILE_MISSING", "Downloaded APK not found. Download it first.");
            return;
        }

        // API 26+: the user must allow "install unknown apps" for THIS app.
        // The system shows that screen; after allowing, the user taps
        // "install" again and this method runs the intent below.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            JSObject result = new JSObject();
            result.put("started", false);
            result.put("needsUnknownSourcesPermission", true);
            call.resolve(result);
            return;
        }

        try {
            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, APK_MIME_TYPE);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("started", true);
            result.put("needsUnknownSourcesPermission", false);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Could not start install intent", e);
            call.reject("INSTALL_FAILED", e.getMessage());
        }
    }

    @PluginMethod
    public void openUnknownSourcesSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.reject("UNSUPPORTED",
                    "This Android version has no per-app install setting.");
            return;
        }
        try {
            Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("opened", true);
            call.resolve(result);
        } catch (Exception e) {
            Log.e(TAG, "Could not open unknown-sources settings", e);
            call.reject("SETTINGS_FAILED", e.getMessage());
        }
    }
}
