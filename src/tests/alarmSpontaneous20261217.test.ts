import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Spontaneous alarm (2026-12-17, "صوت منبه بيشتغل مرة لوحده"):
// Capacitor retains localNotificationReceived until a JS listener
// registers, so a notification delivered before the listener was
// ready replayed on app open and rang the in-app alarm synthesizer
// long after the notification itself. The in-app ring also fell
// back to the lesson-reminder sound for EVERY unknown channel
// (worship adhan/before-prayer/azkar, app-update, OTA, generic
// system notifications), ringing the digital alarm on top of
// their own channel sound. Guard: only a fresh delivery on a
// known lesson channel rings in-app, once per delivery. Channel
// sounds and the native full-adhan exact alarm are untouched.

const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memStorage.set(k, String(v)); },
  removeItem: (k: string) => { memStorage.delete(k); },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() { return memStorage.size; }
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { reload: () => {} }
};
(globalThis as any).document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  hidden: false,
  visibilityState: 'visible'
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const notif = await import('../services/notificationService');
const {
  shouldPlayInAppNotificationSound,
  claimInAppNotificationSound,
  IN_APP_NOTIFICATION_SOUND_FRESH_MS
} = notif;

// 2026-12-17 19:45 Africa/Cairo (UTC+2) as epoch ms.
const NOW = Date.UTC(2026, 11, 17, 17, 45, 0);
const alarmChannel = 'lesson_alarm_v2_max_digital';
const remindersChannel = 'lessons_reminders_v2_high_beep';

check('fresh lesson alarm still rings in-app (scheduled + instant + snooze shapes)', () => {
  // Rebuild-scheduled reminder: extra.atEpoch = delivery time.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 2000123, channelId: alarmChannel,
    extra: { category: 'lessonReminder', lessonId: 'l1', isAlarm: true, atEpoch: NOW - 1000 },
    schedule: { at: new Date(NOW - 1000).toISOString() }
  }, NOW), true);
  // Instant catch-up reminder: schedule.at ~100ms after send.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 14000123, channelId: alarmChannel,
    extra: { lessonId: 'l1', isAlarm: true },
    schedule: { at: new Date(NOW - 100).toISOString() }
  }, NOW), true);
  // Snoozed alarm delivered at its snooze time.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 12000123, channelId: alarmChannel,
    extra: { category: 'lessonReminder', lessonId: 'l1', isAlarm: true, snoozed: true },
    schedule: { at: new Date(NOW).toISOString() }
  }, NOW), true);
  // Settings test notification (extra.isTest, alarm channel).
  assert.equal(shouldPlayInAppNotificationSound({
    id: 5000123, channelId: alarmChannel,
    extra: { isTest: true },
    schedule: { at: new Date(NOW - 100).toISOString() }
  }, NOW), true);
});

check('retained/stale replay on app open does NOT ring again', () => {
  const staleAt = NOW - IN_APP_NOTIFICATION_SOUND_FRESH_MS - 60000;
  assert.equal(shouldPlayInAppNotificationSound({
    id: 2000123, channelId: alarmChannel,
    extra: { category: 'lessonReminder', lessonId: 'l1', isAlarm: true, atEpoch: staleAt },
    schedule: { at: new Date(staleAt).toISOString() }
  }, NOW), false);
  // Hours-old daily summary replayed by the retained event.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 50001, channelId: 'daily_summary_v2_normal_gentle',
    extra: { category: 'dailySummary', atEpoch: NOW - 3 * 3600000 },
    schedule: { at: new Date(NOW - 3 * 3600000).toISOString() }
  }, NOW), false);
  // Future-dated replay (clock moved / wrong schedule) also silent.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 2000124, channelId: alarmChannel,
    extra: { category: 'lessonReminder', lessonId: 'l2', isAlarm: true, atEpoch: NOW + 3600000 }
  }, NOW), false);
});

check('worship notifications never ring the lesson alarm in-app', () => {
  for (const [channelId, kind] of [
    ['worship_adhan_v1', 'adhan'],
    ['worship_reminder_v1', 'beforePrayer'],
    ['worship_sahoor_v1', 'sahoor'],
    ['worship_azkar_v1', 'azkar']
  ] as const) {
    assert.equal(shouldPlayInAppNotificationSound({
      id: 20000001, channelId,
      extra: { worship: true, kind, dateStr: '2026-12-17' },
      schedule: { at: new Date(NOW).toISOString() }
    }, NOW), false, channelId);
  }
  // Worship id band alone (extra lost) is still excluded.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 20999999, channelId: remindersChannel,
    extra: { category: 'lessonReminder', lessonId: 'x', atEpoch: NOW }
  }, NOW), false);
});

check('update / OTA / unknown channels do not fall back to the lesson beep', () => {
  // APK update alert channel.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 777001, channelId: 'app_updates',
    extra: { openUpdater: true },
    schedule: { at: new Date(NOW).toISOString() }
  }, NOW), false);
  // OTA notification: no channelId at all (Capacitor "default").
  assert.equal(shouldPlayInAppNotificationSound({
    id: 987001, channelId: '',
    extra: {},
    schedule: { at: new Date(NOW).toISOString() }
  }, NOW), false);
  assert.equal(shouldPlayInAppNotificationSound({
    id: 987001, channelId: 'default', extra: {},
    schedule: { at: new Date(NOW).toISOString() }
  }, NOW), false);
  // Live-timer foreground channel / anything unrecognised.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 9001, channelId: 'live_timer_channel', extra: {},
    schedule: { at: new Date(NOW).toISOString() }
  }, NOW), false);
  assert.equal(shouldPlayInAppNotificationSound(null, NOW), false);
  assert.equal(shouldPlayInAppNotificationSound(undefined, NOW), false);
});

check('generic system notifications on the reminders channel stay short', () => {
  // Past-pending generic notification: no category, no lessonId.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 1000123, channelId: remindersChannel, extra: {},
    schedule: { at: new Date(NOW).toISOString() }
  }, NOW), false);
  // A real scheduled school/lesson reminder on the same channel rings.
  assert.equal(shouldPlayInAppNotificationSound({
    id: 8000123, channelId: remindersChannel,
    extra: { category: 'schoolLessonReminder', atEpoch: NOW }
  }, NOW), true);
});

check('known fresh categories keep their chosen in-app sound', () => {
  for (const [channelId, category] of [
    ['lesson_start_v2_max_default', 'lessonStart'],
    ['payment_due_v2_normal_default', 'paymentDue'],
    ['daily_summary_v2_normal_gentle', 'dailySummary'],
    ['attendance_reminder_v2_normal_chime', 'attendanceReminder']
  ] as const) {
    assert.equal(shouldPlayInAppNotificationSound({
      id: 3000123, channelId,
      extra: { category, atEpoch: NOW - 500 }
    }, NOW), true, channelId);
  }
});

check('one ring per delivery: duplicate listeners cannot restart the alarm', () => {
  const delivery = {
    id: 2000999, channelId: alarmChannel,
    extra: { category: 'lessonReminder', lessonId: 'l9', isAlarm: true, atEpoch: NOW }
  };
  assert.equal(claimInAppNotificationSound(delivery, NOW), true);
  assert.equal(claimInAppNotificationSound(delivery, NOW + 10), false);
  assert.equal(claimInAppNotificationSound(delivery, NOW + 4999), false);
  // A different lesson alarm at the same moment still rings.
  assert.equal(claimInAppNotificationSound({
    ...delivery, id: 2001000,
    extra: { ...delivery.extra, lessonId: 'l10' }
  }, NOW + 10), true);
});

check('listener is guarded; adhan/native paths untouched', () => {
  const svc = read('src/services/notificationService.ts');
  assert.ok(svc.includes('claimInAppNotificationSound(notification as any)'));
  assert.ok(svc.includes('playChosenNotificationSound(channelId, Boolean(extra.isAlarm))'));
  // Worship scheduling + native exact adhan alarm unchanged.
  const worship = read('src/services/worship/worshipNotifications.ts');
  assert.ok(worship.includes("sound: 'notif_bell'"));
  assert.ok(worship.includes('allowWhileIdle: true'));
  const sync = read('src/services/worship/worshipSync.ts');
  assert.ok(sync.includes('scheduleFullAdhanAlarms'));
  const plugin = read('android/app/src/main/java/com/glueck/app/WorshipPlugin.java');
  assert.ok(plugin.includes('setExactAndAllowWhileIdle'));
  assert.ok(plugin.includes('if (at <= now - 120000L) continue;'), 'army27 #1: 2-min late adhan still fires');
});

console.log(`alarmSpontaneous20261217: ${passed} checks passed`);
