package com.glueck.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.KeyEvent;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Full-screen adhan page; volume keys or the button stop playback. */
public class AdhanActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String prayerName = getIntent() != null ? getIntent().getStringExtra("prayerName") : null;
        if (prayerName == null || prayerName.isEmpty()) prayerName = "الصلاة";

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#0B3D2E"));
        int pad = (int) (32 * getResources().getDisplayMetrics().density);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("حان وقت صلاة " + prayerName);
        title.setTextColor(Color.WHITE);
        title.setTextSize(32);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("الله أكبر، الله أكبر");
        sub.setTextColor(Color.parseColor("#CDE7D8"));
        sub.setTextSize(20);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, pad / 2, 0, pad);
        root.addView(sub);

        Button stop = new Button(this);
        stop.setText("إيقاف الأذان");
        stop.setTextSize(18);
        stop.setOnClickListener(v -> stopAdhan());
        root.addView(stop);

        setContentView(root);
    }

    private void stopAdhan() {
        Intent stop = new Intent(this, AdhanService.class).setAction(AdhanService.ACTION_STOP);
        startService(stop);
        finish();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (event.getAction() == KeyEvent.ACTION_DOWN
                && (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN)) {
            stopAdhan();
            return true;
        }
        return super.dispatchKeyEvent(event);
    }
}
