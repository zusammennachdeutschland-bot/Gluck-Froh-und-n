package com.glueck.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/**
 * Direct WhatsApp image share (Abdo 2026-12-10: report card opened a
 * random share sheet instead of the parent chat).
 *
 * Root cause of the fallback: Capacitor Filesystem returns a file://
 * URI; passing it raw in ACTION_SEND throws FileUriExposedException /
 * is unreadable by WhatsApp, so startActivity failed, JS caught the
 * reject and opened the generic share sheet. Fix: convert to a
 * content:// URI via our FileProvider and grant read permission to
 * the target WhatsApp package explicitly.
 *
 * With a phone: "jid" extra names the recipient chat. Without one
 * (group report — invite link cannot yield a group jid xxx@g.us):
 * intent is still targeted at WhatsApp only, so WhatsApp's own chat
 * picker opens (choose the group) instead of the random app sheet.
 */
@CapacitorPlugin(name = "WhatsAppDirectShare")
public class WhatsAppDirectSharePlugin extends Plugin {

    private static final String[] PACKAGES = {"com.whatsapp.w4b", "com.whatsapp"};

    private Uri toContentUri(String fileUri) throws Exception {
        Uri uri = Uri.parse(fileUri.trim());
        if ("content".equals(uri.getScheme())) return uri;
        String path = uri.getPath();
        if (path == null || path.isEmpty()) throw new Exception("No file path in URI");
        File file = new File(path);
        if (!file.exists()) throw new Exception("File not found: " + path);
        return FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            file
        );
    }

    @PluginMethod
    public void shareImageToChat(PluginCall call) {
        String fileUri = call.getString("fileUri", "");
        String phone = call.getString("phone", "");
        String caption = call.getString("caption", "");
        if (fileUri == null || fileUri.trim().isEmpty()) {
            call.reject("fileUri is required");
            return;
        }
        String digits = phone == null ? "" : phone.replaceAll("[^0-9]", "");
        if (digits.startsWith("00")) digits = digits.substring(2);
        Uri uri;
        try {
            uri = toContentUri(fileUri);
        } catch (Exception e) {
            call.reject("Cannot share file: " + e.getMessage());
            return;
        }
        PackageManager pm = getContext().getPackageManager();
        String lastError = "WhatsApp not installed";
        for (String pkg : PACKAGES) {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("image/png");
            intent.setPackage(pkg);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            if (caption != null && !caption.isEmpty()) {
                intent.putExtra(Intent.EXTRA_TEXT, caption);
            }
            if (digits.length() >= 7) {
                intent.putExtra("jid", digits + "@s.whatsapp.net");
            }
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.setClipData(ClipData.newRawUri("", uri));
            if (intent.resolveActivity(pm) == null) {
                lastError = pkg + " cannot resolve ACTION_SEND image";
                continue;
            }
            try {
                getContext().grantUriPermission(pkg, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("package", pkg);
                ret.put("direct", digits.length() >= 7);
                call.resolve(ret);
                return;
            } catch (Exception e) {
                lastError = pkg + ": " + e.getMessage();
            }
        }
        call.reject("WhatsApp direct share failed: " + lastError);
    }
}
