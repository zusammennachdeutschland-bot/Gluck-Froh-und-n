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
 *
 * Content-based InstaPay (2026-12-11, CIB fix): there is NO sender
 * named "InstaPay" on the teacher's phone — every InstaPay notice
 * arrives from his bank (CIB), so a sender-ID whitelist can never
 * match InstaPay. The bridge gate is therefore content-based too: a
 * message crosses when its sender is a known bank/wallet sender OR
 * its body matches the strict instant-transfer wording («تحويل لحظي»
 * + «إلى حسابك», or the English equivalent). The JS parsers still
 * require the full strict shape (amount + sender name + reference),
 * so a bank OTP/ad/promo can never parse as a transfer.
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
    // Cap on MATCHING messages returned (review16 #12). The old code
    // put LIMIT 500 on the raw inbox query BEFORE the sender/content
    // filter, so 500 newer non-transfer SMS silently pushed older
    // transfers out of the scan. Now the filter runs while scanning
    // and only matches count toward the cap; MAX_SCANNED bounds the
    // total rows walked so a huge inbox cannot stall the scan.
    private static final int MAX_MESSAGES = 500;
    private static final int MAX_SCANNED = 5000;

    private static boolean isWhitelistedSender(String address) {
        if (address == null) return false;
        String normalized = address.trim().toLowerCase().replaceAll("[\\s_-]+", " ");
        if (normalized.contains("instapay") || normalized.contains("ipay")) return true;
        // Vodafone Cash (Phase 1.5): VODAFONECASH / VFCASH / VF-CASH /
        // VODAFONE — see the class comment; on-device verification owed.
        if (normalized.contains("vodafonecash")
                || normalized.contains("vfcash")
                || normalized.contains("vf cash")
                || normalized.contains("vodafone")) return true;
        // Bank senders (CIB fix): InstaPay notices arrive from the bank,
        // not from an InstaPay sender — Egyptian bank sender IDs.
        return normalized.contains("cib")
                || normalized.contains("nbe")
                || normalized.contains("banque misr")
                || normalized.contains("qnb")
                || normalized.contains("hsbc")
                || normalized.contains("aaib")
                || normalized.contains("fab")
                || normalized.contains("adib")
                || normalized.contains("egbank")
                || normalized.contains("saib");
    }

    /**
     * Content gate for InstaPay: a message from ANY sender (a bank, a
     * short code, a number) crosses the bridge when its body carries the
     * strict instant-transfer wording — Arabic «تحويل لحظي» + «إلى حسابك»
     * or the English equivalent. This is what lets CIB-sent InstaPay
     * notices through; the JS layer still requires the full shape
     * (amount + sender name + reference), so non-transfer bank mail
     * (OTP, ads) can never parse as a transfer.
     */
    private static boolean isInstaPayTransferBody(String body) {
        if (body == null) return false;
        String text = body.toLowerCase();
        if (text.contains("تحويل لحظي") && text.contains("إلى حسابك")) return true;
        return text.contains("instant transfer")
                && text.contains("to your account")
                && text.contains("reference");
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
        // No LIMIT here: filtering happens row-by-row below, and a
        // pre-filter limit dropped older transfers (review16 #12).
        String sortOrder = Telephony.Sms.DATE + " DESC";
        try (Cursor cursor = getContext().getContentResolver().query(
                inbox, projection, selection, selectionArgs, sortOrder)) {
            if (cursor != null) {
                int addressIdx = cursor.getColumnIndex(Telephony.Sms.ADDRESS);
                int bodyIdx = cursor.getColumnIndex(Telephony.Sms.BODY);
                int dateIdx = cursor.getColumnIndex(Telephony.Sms.DATE);
                int scanned = 0;
                while (cursor.moveToNext()) {
                    if (messages.length() >= MAX_MESSAGES) break;
                    if (++scanned > MAX_SCANNED) break;
                    String address = addressIdx >= 0 ? cursor.getString(addressIdx) : null;
                    String body = bodyIdx >= 0 ? cursor.getString(bodyIdx) : null;
                    if (body == null || body.trim().isEmpty()) continue;
                    // Bridge gate: known transfer sender OR strict
                    // InstaPay transfer wording in the body (CIB fix —
                    // InstaPay notices arrive from the bank). Everything
                    // else is dropped here and never reaches the WebView.
                    if (!isWhitelistedSender(address) && !isInstaPayTransferBody(body)) continue;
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
