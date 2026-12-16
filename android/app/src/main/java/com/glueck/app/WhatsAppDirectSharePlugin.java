package com.glueck.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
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
 * the image share is routed to the WhatsApp app that handles the
 * group's invite link (Abdo 2026-12-11: the picker opened in the
 * wrong WhatsApp app and made him search for the group). The fixed
 * w4b-first order is only the fallback when the link does not
 * resolve to a WhatsApp app. The report TEXT still opens the group
 * directly through the invite link itself (see the callers).
 */
@CapacitorPlugin(name = "WhatsAppDirectShare")
public class WhatsAppDirectSharePlugin extends Plugin {

    private static final String[] PACKAGES = {"com.whatsapp.w4b", "com.whatsapp"};

    private Uri toContentUri(String fileUri) throws Exception {
        Uri uri = Uri.parse(fileUri.trim());
        // R14-51: only OUR FileProvider URIs may be shared. Accepting any
        // content:// URI let a caller hand WhatsApp a read grant to
        // another app's provider (contacts, media, ...).
        if ("content".equals(uri.getScheme())) {
            String ownAuthority = getContext().getPackageName() + ".fileprovider";
            if (!ownAuthority.equals(uri.getAuthority())) {
                throw new Exception("Only this app's own files can be shared");
            }
            return uri;
        }
        String path = uri.getPath();
        if (path == null || path.isEmpty()) throw new Exception("No file path in URI");
        File file = new File(path).getCanonicalFile();
        if (!file.exists()) throw new Exception("File not found: " + path);
        // File paths must live under this app's own storage roots.
        File[] roots = {
            getContext().getCacheDir(),
            getContext().getFilesDir(),
            getContext().getExternalFilesDir(null),
            getContext().getExternalCacheDir(),
            // Report cards are saved under public Documents/Gluck_Lernstudio.
            new File(android.os.Environment.getExternalStoragePublicDirectory(
                android.os.Environment.DIRECTORY_DOCUMENTS), "Gluck_Lernstudio"),
            new File(android.os.Environment.getExternalStoragePublicDirectory(
                android.os.Environment.DIRECTORY_PICTURES), "Gluck_Lernstudio")
        };
        boolean underOwnRoot = false;
        for (File root : roots) {
            if (root != null && file.getPath().startsWith(root.getCanonicalPath() + File.separator)) {
                underOwnRoot = true;
                break;
            }
        }
        if (!underOwnRoot) throw new Exception("File is outside this app's storage");
        return FileProvider.getUriForFile(
            getContext(),
            getContext().getPackageName() + ".fileprovider",
            file
        );
    }

    /**
     * Which WhatsApp app handles this group's invite link, if any.
     * A group lives in exactly one of the teacher's WhatsApp apps, and
     * the system resolves chat.whatsapp.com links to the app where the
     * user opens them — so the link's handler is the app where the
     * group lives. Returns null when the link is absent, invalid, or
     * resolves to a browser / no default handler, in which case the
     * caller falls back to the fixed package order.
     */
    private String resolveInviteLinkPackage(String inviteLink) {
        if (inviteLink == null || inviteLink.trim().isEmpty()) return null;
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse(inviteLink.trim()));
            ResolveInfo ri = getContext().getPackageManager().resolveActivity(
                view, PackageManager.MATCH_DEFAULT_ONLY);
            if (ri != null && ri.activityInfo != null) {
                String pkg = ri.activityInfo.packageName;
                if ("com.whatsapp".equals(pkg) || "com.whatsapp.w4b".equals(pkg)) return pkg;
            }
        } catch (Exception e) {
            // fall through to the fixed order
        }
        return null;
    }

    @PluginMethod
    public void shareImageToChat(PluginCall call) {
        String fileUri = call.getString("fileUri", "");
        String phone = call.getString("phone", "");
        String caption = call.getString("caption", "");
        String inviteLink = call.getString("inviteLink", "");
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
        // Group send (no jid): try the WhatsApp app that handles the
        // group's invite link first — that is where the group lives.
        // Individual sends keep the fixed order (the jid names the
        // chat in either app).
        java.util.List<String> orderedPackages = new java.util.ArrayList<>();
        String linkPackage = resolveInviteLinkPackage(inviteLink);
        if (linkPackage != null) orderedPackages.add(linkPackage);
        for (String pkg : PACKAGES) {
            if (!orderedPackages.contains(pkg)) orderedPackages.add(pkg);
        }
        for (String pkg : orderedPackages) {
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
                // R14-51: the explicit grant outlives the share — revoke
                // it after WhatsApp has had time to read the image.
                final String grantPkg = pkg;
                final Uri grantUri = uri;
                new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
                    try { getContext().revokeUriPermission(grantPkg, grantUri, Intent.FLAG_GRANT_READ_URI_PERMISSION); }
                    catch (Exception ignored) {}
                }, 5 * 60 * 1000L);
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
