package com.glueck.app;

import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Direct WhatsApp image share to a specific chat (Abdo 2026-12-10:
 * report card opened a random share sheet instead of the parent chat).
 * ACTION_SEND image/png targeted at WhatsApp Business first, then
 * WhatsApp, with the "jid" extra naming the recipient chat and the
 * report text as EXTRA_TEXT caption. Rejects when neither app is
 * installed / the intent cannot resolve, so JS falls back to the
 * generic share sheet. Group chats have no phone jid (invite link
 * only), so they keep the fallback.
 */
@CapacitorPlugin(name = "WhatsAppDirectShare")
public class WhatsAppDirectSharePlugin extends Plugin {

    private static final String[] PACKAGES = {"com.whatsapp.w4b", "com.whatsapp"};

    @PluginMethod
    public void shareImageToChat(PluginCall call) {
        String fileUri = call.getString("fileUri", "");
        String phone = call.getString("phone", "");
        String caption = call.getString("caption", "");
        if (fileUri == null || fileUri.trim().isEmpty() || phone == null || phone.trim().isEmpty()) {
            call.reject("fileUri and phone are required");
            return;
        }
        String digits = phone.replaceAll("[^0-9]", "");
        if (digits.startsWith("00")) digits = digits.substring(2);
        if (digits.length() < 7) {
            call.reject("Invalid phone for WhatsApp jid");
            return;
        }
        Uri uri = Uri.parse(fileUri.trim());
        PackageManager pm = getContext().getPackageManager();
        for (String pkg : PACKAGES) {
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("image/png");
            intent.setPackage(pkg);
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            if (caption != null && !caption.isEmpty()) {
                intent.putExtra(Intent.EXTRA_TEXT, caption);
            }
            intent.putExtra("jid", digits + "@s.whatsapp.net");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.setClipData(ClipData.newRawUri("", uri));
            if (intent.resolveActivity(pm) != null) {
                try {
                    getActivity().startActivity(intent);
                    JSObject ret = new JSObject();
                    ret.put("package", pkg);
                    call.resolve(ret);
                    return;
                } catch (Exception e) {
                    // Try the next WhatsApp flavour, then reject for fallback.
                }
            }
        }
        call.reject("WhatsApp not available for direct share");
    }
}
