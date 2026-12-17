package com.glueck.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/**
 * Exact-alarm receiver for the full adhan. exported=false in the
 * manifest: only this app's own alarms can trigger it (the er4
 * open-receiver hole is deliberately not copied).
 */
public class AdhanReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Intent service = new Intent(context, AdhanService.class)
                .setAction(AdhanService.ACTION_START)
                .putExtra("prayerName", intent != null ? intent.getStringExtra("prayerName") : null);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(service);
        } else {
            context.startService(service);
        }
    }
}
