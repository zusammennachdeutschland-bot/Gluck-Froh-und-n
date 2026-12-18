/**
 * Worship heads-up fix (2026-12-17, "مش بتظهر عائمة" — worship
 * notifications never float):
 *  - azkar channel was importance 3 (DEFAULT) + vibration off:
 *    shade-only by design, never peeks. All worship channels are
 *    now HIGH-or-above (>=4) with sound + vibration, on fresh v2
 *    ids because Android freezes channel behaviour at first
 *    creation (re-creating v1 with new values is ignored, and a
 *    demoted v1 stays demoted); v1 ids are deleted on init.
 *    Review20: adhan alone bumped v2->v3 — the native fallback
 *    could create worship_adhan_v2 soundless before the app ever
 *    opened, freezing it silent; v2 joins the legacy delete list.
 *    Reminder/sahoor/azkar stay v2 (never poisoned).
 *  - native full-adhan notification was a silent (sound=null),
 *    vibration-less, full-screen-intent-less FGS notification:
 *    non-interruptive, shade-only; the direct startActivity for
 *    the adhan screen is blocked from background on Android 10+.
 *    Now: v2 channel + vibration + setFullScreenIntent +
 *    USE_FULL_SCREEN_INTENT in the manifest.
 *  - WorshipPlugin exact alarms threw SecurityException when
 *    exact-alarm permission was denied and scheduled 0 silently,
 *    while worshipSync had already suppressed the Capacitor
 *    adhan — no adhan alert at all. Now: inexact fallback in the
 *    plugin, and JS suppresses the Capacitor adhan only when
 *    native alarms actually landed.
 * Run: TZ=Africa/Cairo npx tsx src/tests/worshipHeadsUp20261217.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cairoInstant } from '../services/worship/prayerTimes';
import { DEFAULT_WORSHIP_SETTINGS } from '../services/worship/worshipSettings';
import {
  LEGACY_WORSHIP_CHANNEL_IDS,
  WORSHIP_CHANNELS,
  WORSHIP_CHANNEL_SPECS,
  planWorshipNotifications,
} from '../services/worship/worshipNotifications';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

check('every worship channel floats: importance >= 4, sound + vibration', () => {
  assert.equal(WORSHIP_CHANNEL_SPECS.length, 4);
  for (const spec of WORSHIP_CHANNEL_SPECS) {
    assert.ok(spec.importance >= 4,
      `${spec.kind} importance ${spec.importance} < 4 never heads-up`);
    assert.equal(spec.vibration, true, `${spec.kind} vibration off`);
    assert.ok(spec.sound, `${spec.kind} has no channel sound`);
    // Channel sound must be a bundled raw resource, else silent.
    assert.ok(fs.existsSync(path.join(
      process.cwd(), 'android/app/src/main/res/raw', `${spec.sound}.wav`)),
    `${spec.kind} sound ${spec.sound}.wav missing from res/raw`);
    assert.equal(spec.id, WORSHIP_CHANNELS[spec.kind]);
  }
  const azkar = WORSHIP_CHANNEL_SPECS.find((s) => s.kind === 'azkar')!;
  assert.ok(azkar.importance >= 4 && azkar.vibration,
    'azkar was the shade-only channel (importance 3, no vibration)');
});

check('fresh channel ids (adhan v3, rest v2), legacy ids disjoint + deleted', () => {
  assert.equal(WORSHIP_CHANNELS.adhan, 'worship_adhan_v3',
    'adhan not bumped past the possibly-soundless v2');
  for (const [kind, id] of Object.entries(WORSHIP_CHANNELS)) {
    if (kind !== 'adhan') {
      assert.ok(id.endsWith('_v2'), `${id} is not a fresh v2 id`);
    }
    assert.ok(!LEGACY_WORSHIP_CHANNEL_IDS.includes(id));
  }
  assert.deepEqual([...LEGACY_WORSHIP_CHANNEL_IDS].sort(), [
    'worship_adhan_v1', 'worship_adhan_v2', 'worship_azkar_v1',
    'worship_reminder_v1', 'worship_sahoor_v1',
  ]);
  const src = read('src/services/worship/worshipNotifications.ts');
  assert.ok(src.includes('deleteChannel'), 'legacy channels not cleaned up');
  assert.ok(src.includes('LEGACY_WORSHIP_CHANNEL_IDS'));
  assert.ok(!/importance:\s*3/.test(src), 'a worship channel is back at importance 3');
  assert.ok(!/vibration:\s*false/.test(src), 'a worship channel lost vibration');
});

check('plan posts every kind to its channel (adhan v3, rest v2)', () => {
  // Ramadan morning: adhan + before-prayer + sahoor + azkar all plan.
  const now = cairoInstant('2026-03-01', 30);
  const plan = planWorshipNotifications({
    ...DEFAULT_WORSHIP_SETTINGS,
    azkarEnabled: true, azkarIntervalMinutes: 30,
    azkarStartHour: 0, azkarEndHour: 0,
  }, now);
  const kinds = new Set(plan.map((p) => p.kind));
  assert.deepEqual([...kinds].sort(),
    ['adhan', 'azkar', 'beforePrayer', 'sahoor']);
  for (const item of plan) {
    assert.equal(item.channelId, WORSHIP_CHANNELS[item.kind],
      `${item.kind} planned on ${item.channelId}`);
    assert.ok(item.channelId.endsWith(item.kind === 'adhan' ? '_v3' : '_v2'),
      `${item.kind} on ${item.channelId}`);
  }
});

check('native adhan: v2 channel, vibration, full-screen intent, no bg startActivity', () => {
  const svc = read('android/app/src/main/java/com/glueck/app/AdhanService.java');
  assert.ok(svc.includes('"adhan_full_v2"'), 'adhan channel not bumped to v2');
  assert.ok(svc.includes('deleteNotificationChannel(LEGACY_CHANNEL_ID)'),
    'legacy adhan_full_v1 not deleted');
  assert.ok(svc.includes('IMPORTANCE_HIGH'));
  assert.ok(svc.includes('enableVibration(true)'),
    'silent + vibration-less HIGH channel does not peek');
  assert.ok(svc.includes('setFullScreenIntent(openPi, true)'),
    'no full-screen intent: locked screen never shows adhan screen');
  assert.ok(svc.includes('VISIBILITY_PUBLIC'));
  assert.ok(!svc.includes('startActivity(screen)'),
    'background startActivity is blocked on Android 10+');
});

check('manifest declares full-screen intent + exact alarm + notifications', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('android.permission.USE_FULL_SCREEN_INTENT'));
  assert.ok(manifest.includes('android.permission.SCHEDULE_EXACT_ALARM'));
  assert.ok(manifest.includes('android.permission.POST_NOTIFICATIONS'));
});

check('exact-alarm denial: exact-only native alarms, heads-up fallback (R20 P1-1)', () => {
  const plugin = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(plugin.includes('canScheduleExactAlarms()'),
    'plugin never checks exact-alarm permission');
  // The inexact fallback crashed the FGS receiver; denial now schedules
  // zero native alarms and JS keeps the Capacitor heads-up adhan.
  assert.ok(!plugin.includes('am.setAndAllowWhileIdle'),
    'inexact fallback is back: it crashed the foreground-service receiver');
  assert.ok(plugin.includes('setExactAndAllowWhileIdle'));
  assert.ok(plugin.includes('exactAllowed'));
});

check('Capacitor adhan suppressed only when native alarms landed', () => {
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('nativeAdhanScheduled > 0'),
    'adhan notification suppressed unconditionally again');
  assert.ok(sync.indexOf('scheduleFullAdhanAlarms(alarms)')
    < sync.indexOf('rescheduleWorshipNotifications('),
  'native scheduling must be known before suppressing Capacitor adhan');
});

check('lesson notification channels untouched', () => {
  const svc = read('src/services/notificationService.ts');
  assert.ok(svc.includes("lesson_alarm_v2_"), 'lesson alarm channel changed');
  assert.ok(!svc.includes('worship_adhan_v2'),
    'worship channels leaked into lesson service');
  assert.ok(svc.includes("channelId.startsWith('worship_')"),
    'in-app sound guard no longer excludes worship channels');
});

console.log(`\nworshipHeadsUp20261217: ${passed} checks passed`);
