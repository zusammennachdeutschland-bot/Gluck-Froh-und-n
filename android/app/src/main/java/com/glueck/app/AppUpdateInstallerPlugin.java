package com.glueck.app;

import android.app.Activity;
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
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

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
    // R19-23: downloads land in a temp file and only replace the
    // ready APK after size+hash verification. Writing straight
    // over app-release.apk meant a failed/cancelled re-download
    // destroyed the previously ready, installable APK.
    private static final String APK_TEMP_FILE_NAME = "app-release.apk.part";
    private static final String ALLOWED_URL_PREFIX =
            "https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/";
    private static final String APK_MIME_TYPE = "application/vnd.android.package-archive";
    // X-P2-10 (2026-12-01): live download progress % + cancel. The download
    // runs on a background thread; these fields are the only shared state
    // between it and cancelDownload (called from the JS thread). Only one
    // download runs at a time — a second downloadApk while one is in
    // progress is rejected.
    private static final long PROGRESS_EMIT_INTERVAL_MS = 250;
    // R14-13: hard streaming cap. The APK is ~9 MB; anything past this
    // is not our APK and must not fill the cache dir before the
    // post-download size check gets a chance to run.
    private static final long MAX_APK_BYTES = 100L * 1024 * 1024;

    private static String sha256Hex(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(file)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) digest.update(buffer, 0, read);
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) hex.append(String.format("%02x", b));
        return hex.toString();
    }
    // R16-33: per-download state object. The old shared fields raced
    // across downloads: the finishing thread's finally cleared the
    // in-progress flag BEFORE cancelled/completed/connection, so a
    // new download could start in between and the old cleanup then
    // wiped the NEW download's cancel flag and connection — a cancel
    // of the new download was silently undone. Now each download
    // owns its state; claiming/releasing the slot is one atomic
    // compareAndSet on the reference, and a thread only ever touches
    // its own state object.
    private static final class DownloadState {
        final AtomicBoolean cancelled = new AtomicBoolean(false);
        // P2-9: set the moment the read loop has written the last
        // chunk, so a cancel pressed after the download finished
        // cannot delete the complete APK.
        volatile boolean completed = false;
        volatile HttpURLConnection connection = null;
    }
    private final java.util.concurrent.atomic.AtomicReference<DownloadState> activeDownload =
            new java.util.concurrent.atomic.AtomicReference<>(null);

    /**
     * Emit a downloadProgress event to JS ({ bytes, total, percent }).
     * percent is -1 when the server did not send a Content-Length.
     * Dispatched on the UI thread — notifyListeners must run there.
     */
    private void emitDownloadProgress(long bytes, long total) {
        // P2-9 (review 2026-12-02): capture the Activity ONCE. The old code
        // checked getActivity() == null and then called getActivity() again
        // for runOnUiThread — if the Activity was destroyed in between, the
        // second call threw NPE on the download thread and the outer catch
        // turned a healthy download into DOWNLOAD_FAILED + deleted file.
        Activity activity = getActivity();
        if (activity == null) return;
        JSObject data = new JSObject();
        data.put("bytes", bytes);
        data.put("total", total);
        data.put("percent", total > 0 ? (int) Math.min(100, bytes * 100 / total) : -1);
        activity.runOnUiThread(() -> notifyListeners("downloadProgress", data));
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        // S8-30: expected size from the release metadata (0 = unknown).
        long expectedBytes = call.getData().optLong("expectedBytes", 0L);
        String expectedSha256 = call.getString("expectedSha256");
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
        // X-P2-10: one download at a time — a second tap while downloading
        // is rejected instead of racing the same cache file.
        // R16-33: claim the slot with this download's own state object.
        final DownloadState state = new DownloadState();
        if (!activeDownload.compareAndSet(null, state)) {
            call.reject("DOWNLOAD_IN_PROGRESS",
                    "An APK download is already running.");
            return;
        }

        // Network on a background thread — never on the main thread.
        new Thread(() -> {
            File outFile = new File(getContext().getCacheDir(), APK_FILE_NAME);
            File tempFile = new File(getContext().getCacheDir(), APK_TEMP_FILE_NAME);
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(url).openConnection();
                state.connection = conn;
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(60000);
                conn.setInstanceFollowRedirects(true);
                // X-P2-10 (2026-12-01, progress-bar fix): ask for the
                // bytes as-is. Without this, Android's HttpURLConnection
                // transparently advertises gzip and decompresses the
                // response — and then getContentLengthLong() returns -1,
                // so the UI never learns the total and the progress bar
                // never appears (Abdo's screenshot: "8.4 MB · 17 s" with
                // no bar and no total). The APK is already compressed;
                // identity costs nothing and keeps Content-Length.
                conn.setRequestProperty("Accept-Encoding", "identity");
                conn.connect();
                if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    // R19-23: a failed re-download must not destroy
                    // the ready APK — only the temp file is dropped.
                    // (The ready file is bound to its release by the
                    // size/hash check in installApk, so keeping it
                    // cannot install a wrong version silently.)
                    if (tempFile.exists()) tempFile.delete();
                    call.reject("DOWNLOAD_FAILED",
                            "Server returned HTTP " + conn.getResponseCode());
                    return;
                }
                // X-P2-10: total bytes for the progress % (-1 when the
                // server sends no Content-Length; the UI then shows bytes).
                long total = conn.getContentLengthLong();
                long capBytes = Math.min(MAX_APK_BYTES,
                        expectedBytes > 0 ? expectedBytes : MAX_APK_BYTES);
                if (total > capBytes || expectedBytes > MAX_APK_BYTES) {
                    if (tempFile.exists()) tempFile.delete();
                    call.reject("DOWNLOAD_TOO_LARGE",
                            "APK is larger than expected (" + total + " bytes).");
                    return;
                }
                if (tempFile.exists()) tempFile.delete();
                long bytes = 0;
                long lastEmitMs = 0;
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(tempFile)) {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = in.read(buffer)) != -1) {
                        // X-P2-10: cancel is checked every chunk — a tap on
                        // "Cancel" aborts the download mid-stream instead
                        // of waiting for the whole file.
                        if (state.cancelled.get()) {
                            out.close();
                            tempFile.delete();
                            call.reject("DOWNLOAD_CANCELLED",
                                    "Download cancelled by the user.");
                            return;
                        }
                        bytes += read;
                        if (bytes > capBytes) {
                            out.close();
                            tempFile.delete();
                            call.reject("DOWNLOAD_TOO_LARGE",
                                    "APK download exceeded the size cap.");
                            return;
                        }
                        out.write(buffer, 0, read);
                        long nowMs = System.currentTimeMillis();
                        if (nowMs - lastEmitMs >= PROGRESS_EMIT_INTERVAL_MS) {
                            lastEmitMs = nowMs;
                            emitDownloadProgress(bytes, total);
                        }
                    }
                }
                // P2-9 (review 2026-12-02): the read loop finished — mark
                // the download complete BEFORE looking at the cancel flag.
                // A cancel pressed DURING the read was already handled by
                // the in-loop check above (partial file deleted,
                // DOWNLOAD_CANCELLED). A cancel landing after the last chunk
                // must NOT delete the finished APK: it is ignored and the
                // download reports success. (The old code deleted the
                // complete file and reported "cancelled" for that race.)
                // S8-30: a truncated stream must never reach the
                // installer — byte count must match Content-Length
                // (when sent) and the release asset size (when known).
                if ((total > 0 && bytes != total)
                        || (expectedBytes > 0 && bytes != expectedBytes)) {
                    tempFile.delete();
                    call.reject("DOWNLOAD_INCOMPLETE",
                            "Downloaded " + bytes + " bytes, expected "
                                    + (expectedBytes > 0 ? expectedBytes : total) + ".");
                    return;
                }
                // R14-42: bind the file to the release hash when GitHub
                // reported one — a swapped/truncated file never installs.
                String actualSha256 = sha256Hex(tempFile);
                if (expectedSha256 != null && !expectedSha256.isEmpty()
                        && !expectedSha256.equalsIgnoreCase(actualSha256)) {
                    tempFile.delete();
                    call.reject("DOWNLOAD_CHECKSUM_MISMATCH",
                            "Downloaded APK does not match the release hash.");
                    return;
                }
                if (bytes <= 0 || !tempFile.exists()) {
                    tempFile.delete();
                    call.reject("DOWNLOAD_FAILED", "Downloaded file is empty.");
                    return;
                }
                // R19-23: verified — now replace the ready APK.
                // Same-directory rename replaces atomically on
                // Android; the delete-then-rename fallback runs
                // only if the atomic rename refused.
                if (!tempFile.renameTo(outFile)) {
                    if (outFile.exists()) outFile.delete();
                    if (!tempFile.renameTo(outFile)) {
                        tempFile.delete();
                        call.reject("DOWNLOAD_FAILED",
                                "Could not store the downloaded APK.");
                        return;
                    }
                }
                state.completed = true;
                if (state.cancelled.get()) {
                    Log.i(TAG, "Download finished before late cancel; ignoring cancel.");
                }
                // Final 100% event — the throttled loop may not have
                // emitted the last chunk.
                emitDownloadProgress(bytes, total);
                JSObject result = new JSObject();
                result.put("fileName", APK_FILE_NAME);
                result.put("bytes", bytes);
                result.put("sha256", actualSha256);
                call.resolve(result);
            } catch (Exception e) {
                Log.e(TAG, "APK download failed", e);
                // R19-23: never delete the ready APK on failure —
                // only the partial temp file (a finished download
                // already replaced the ready file atomically).
                if (!state.completed) tempFile.delete();
                // X-P2-10: a disconnect() from cancelDownload aborts a
                // blocked read with an IOException — report that as a
                // cancellation, not a failure.
                if (state.cancelled.get()) {
                    call.reject("DOWNLOAD_CANCELLED",
                            "Download cancelled by the user.");
                } else {
                    call.reject("DOWNLOAD_FAILED", e.getMessage());
                }
            } finally {
                if (conn != null) conn.disconnect();
                // R16-33: release ONLY our own slot. If a newer
                // download somehow holds it, its state is untouched.
                activeDownload.compareAndSet(state, null);
            }
        }).start();
    }

    /**
     * X-P2-10 (2026-12-01): cancel the in-progress APK download, if any.
     * Sets the flag (the read loop checks it every chunk) and disconnects
     * the connection so a blocked read aborts immediately. Resolves at
     * once with { cancelled } — the original downloadApk call then rejects
     * with DOWNLOAD_CANCELLED and the partial file is deleted. Calling it
     * with no download running is a harmless no-op ({ cancelled: false }).
     */
    @PluginMethod
    public void cancelDownload(PluginCall call) {
        // R16-33: cancel the download that is active NOW, via its own
        // state object — never a shared flag a finishing thread resets.
        DownloadState state = activeDownload.get();
        if (state == null) {
            JSObject result = new JSObject();
            result.put("cancelled", false);
            call.resolve(result);
            return;
        }
        state.cancelled.set(true);
        HttpURLConnection conn = state.connection;
        if (conn != null) conn.disconnect();
        JSObject result = new JSObject();
        result.put("cancelled", true);
        call.resolve(result);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String fileName = call.getString("fileName");
        if (!APK_FILE_NAME.equals(fileName)) {
            call.reject("INVALID_FILE", "Unexpected file name.");
            return;
        }
        // R19-23: never install while a download is running — the
        // ready file is about to be replaced under the installer.
        if (activeDownload.get() != null) {
            call.reject("DOWNLOAD_IN_PROGRESS",
                    "An APK download is still running. Wait for it to finish, then install.");
            return;
        }
        File apkFile = new File(getContext().getCacheDir(), APK_FILE_NAME);
        if (!apkFile.exists() || apkFile.length() <= 0) {
            call.reject("FILE_MISSING", "Downloaded APK not found. Download it first.");
            return;
        }
        // R14-42: install only the exact file that was downloaded for
        // this release — size and (when known) sha256 must still match.
        long expectedBytes = call.getData().optLong("expectedBytes", 0L);
        String expectedSha256 = call.getString("expectedSha256");
        if (expectedBytes > 0 && apkFile.length() != expectedBytes) {
            call.reject("FILE_MISMATCH", "Downloaded APK size changed. Download it again.");
            return;
        }
        if (expectedSha256 != null && !expectedSha256.isEmpty()) {
            try {
                if (!expectedSha256.equalsIgnoreCase(sha256Hex(apkFile))) {
                    call.reject("FILE_MISMATCH", "Downloaded APK hash changed. Download it again.");
                    return;
                }
            } catch (Exception e) {
                call.reject("FILE_MISMATCH", "Could not verify the downloaded APK.");
                return;
            }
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
