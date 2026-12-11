package com.glueck.app;

import android.Manifest;
import android.database.Cursor;
import android.net.Uri;
import android.provider.Telephony;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * SmsReaderPlugin — Auto Payment Detection, Phase 1 + 1.5 (2026-12-11).
 *
 * Reads inbound transfer SMS from the Telephony inbox for the manual
 * "scan transfer messages" button in Finance. Privacy rules (plan §7):
 * - Only rows whose sender address is a whitelisted transfer sender ID
 *   ever cross the bridge — every other SMS (OTP, family, ads) is
 *   dropped in Java and never reaches the WebView.
 * - Only the last 7 days are queried (caller passes sinceMs).
 * - READ_SMS is declared in the manifest but requested at RUNTIME, in
 *   context from the scan button — never at install.
 * - No RECEIVE_SMS listener in Phase 1 (no automatic capture).
 *
 * Phase 1.5: Vodafone Cash senders join the whitelist. The sender IDs
 * (VODAFONECASH / VFCASH / VF-CASH / VODAFONE) are documented by the
 * independent Masareef tracker, NOT by Vodafone itself — the exact
 * sender ID on the teacher's phone is still owed an on-device check.
 * The bare "vodafone" entry is kept because it is documented, but the
 * parsers still require the exact VF Cash message shape, so a generic
 * Vodafone promo from that sender can never parse as a transfer.
 */
@CapacitorPlugin(
    name = "SmsReader",
    permissions = {
        @Permission(
            alias = "sms",
            strings = {
                Manifest.permission.READ_SMS
            }
        )
    }
)
public class SmsReaderPlugin extends Plugin {
    private static final String TAG = "SmsReaderPlugin";
    private static final int MAX_MESSAGES = 500;

    private static boolean isWhitelistedSender(String address) {
        if (address == null) return false;
        String normalized = address.trim().toLowerCase().replaceAll("[\\s_-]+", " ");
        if (normalized.contains("instapay") || normalized.contains("ipay")) return true;
        // Vodafone Cash (Phase 1.5): VODAFONECASH / VFCASH / VF-CASH /
        // VODAFONE — see the class comment; on-device verification owed.
        return normalized.contains("vodafonecash")
                || normalized.contains("vfcash")
                || normalized.contains("vf cash")
                || normalized.contains("vodafone");
    }

    /**
     * Lists whitelisted transfer SMS received since `sinceMs`
     * (epoch millis). Returns { messages: [{ sender, body, receivedAtMs }] }.
     */
    @PluginMethod
    public void listMessages(PluginCall call) {
        long sinceMs = 0;
        try {
            Double sinceDouble = call.getDouble("sinceMs");
            if (sinceDouble != null) sinceMs = sinceDouble.longValue();
        } catch (Exception ignored) {
        }
        JSArray messages = new JSArray();
        Uri inbox = Telephony.Sms.Inbox.CONTENT_URI;
        String[] projection = new String[] {
            Telephony.Sms.ADDRESS,
            Telephony.Sms.BODY,
            Telephony.Sms.DATE
        };
        String selection = Telephony.Sms.DATE + " >= ?";
        String[] selectionArgs = new String[] { String.valueOf(sinceMs) };
        String sortOrder = Telephony.Sms.DATE + " DESC LIMIT " + MAX_MESSAGES;
        try (Cursor cursor = getContext().getContentResolver().query(
                inbox, projection, selection, selectionArgs, sortOrder)) {
            if (cursor != null) {
                int addressIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS);
                int bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY);
                int dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE);
                while (cursor.moveToNext()) {
                    String address = addressIdx >= 0 ? cursor.getString(addressIdx) : null;
                    // Whitelist enforced here, before anything crosses the bridge.
                    if (!isWhitelistedSender(address)) continue;
                    String body = bodyIdx >= 0 ? cursor.getString(bodyIdx) : null;
                    if (body == null || body.trim().isEmpty()) continue;
                    JSObject msg = new JSObject();
                    msg.put("sender", address);
                    msg.put("body", body);
                    msg.put("receivedAtMs", dateIdx >= 0 ? cursor.getLong(dateIdx) : 0);
                    messages.put(msg);
                }
            }
        } catch (SecurityException e) {
            Log.e(TAG, "READ_SMS not granted", e);
            call.reject("SMS permission not granted");
            return;
        } catch (Exception e) {
            Log.e(TAG, "Failed to read SMS inbox", e);
            call.reject("Failed to read SMS inbox: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("messages", messages);
        call.resolve(ret);
    }
}
