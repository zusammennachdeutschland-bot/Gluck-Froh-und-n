import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Team 37/40 (2026-12-21): notifications / alert scheduling / quiet
// hours. Corrupt times clamped into real night alarms, stale retained
// deliveries re-rang on app open, master/category switches did not
// gate immediate alerts, corrupt settings rejected the rebuild
// (stale schedule stayed armed), snooze NaN/huge fired instantly,
// the batch cap could be exceeded, deleted/zero-total students
// triggered daily payment alerts, and the non-urgent past-pending
// alert rang at 03:00.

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
  location: { reload: () => {}, href: 'http://localhost/' }
};
(globalThis as any).document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  hidden: false,
  visibilityState: 'visible'
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const n = await import('../services/notificationService');

await check('corrupt wall date/time never rolls or clamps into an alarm', () => {
  for (const [d, t] of [
    ['2026-02-31', '10:00'], ['2026-13-01', '10:00'], ['garbage', '10:00'],
    ['2026-12-21', '24:00'], ['2026-12-21', '25:99'], ['2026-12-21', '9:99'],
    ['2026-12-21', '13:00 PM'], ['2026-12-21', '']
  ] as const) {
    assert.ok(Number.isNaN(n.getCairoDateWithTime(d, t).getTime()), `${d} ${t}`);
  }
  // Real forms still schedule: 24h, 12h, Arabic numerals.
  assert.equal(n.getCairoDateWithTime('2026-12-21', '17:00').toISOString(), '2026-12-21T15:00:00.000Z');
  assert.equal(n.getCairoDateWithTime('2026-12-21', '5:00 PM').toISOString(), '2026-12-21T15:00:00.000Z');
  assert.equal(n.addDaysToDateStr('garbage', 1), '');
  assert.equal(n.addDaysToDateStr('2026-02-31', 1), '');
  assert.equal(n.addDaysToDateStr('2026-12-31', 1), '2027-01-01');
});

await check('batch cap respected for small/NaN/negative limits', () => {
  const items = Array.from({ length: 150 }, (_, i) => ({
    i, cat: i < 10 ? 'dailySummary' : i < 20 ? 'paymentDue' : 'lessonReminder'
  }));
  const sel = (limit: number) =>
    n.selectPrioritizedNotificationBatch(items, (x: any) => x.i, (x: any) => x.cat, limit);
  assert.equal(sel(5).length, 5);
  assert.equal(sel(0).length, 0);
  assert.equal(sel(-1).length, 0);
  assert.equal(sel(NaN).length, 100);
  assert.equal(sel(100).length, 100);
});

await check('stale replay without timestamp does not ring; same delivery rings once', () => {
  const now = Date.now();
  assert.equal(n.shouldPlayInAppNotificationSound({
    id: 123, channelId: 'lesson_alarm_v2_max_digital',
    extra: { lessonId: 'l1', isAlarm: true }
  }, now), false);
  const delivery = {
    id: 456, channelId: 'lesson_alarm_v2_max_digital',
    extra: { lessonId: 'l2', isAlarm: true, atEpoch: now }
  };
  assert.equal(n.claimInAppNotificationSound(delivery, now), true);
  assert.equal(n.claimInAppNotificationSound(delivery, now + 10000), false);
  // A genuinely new delivery (new atEpoch) still rings.
  assert.equal(n.claimInAppNotificationSound(
    { ...delivery, extra: { ...delivery.extra, atEpoch: now + 120000 } }, now + 120000), true);
});

await check('master/category switches gate immediate system alerts', () => {
  const off = { masterEnabled: false } as any;
  assert.equal(n.isSystemNotificationAllowed('general', {}, off), false);
  assert.equal(n.isSystemNotificationAllowed('payment', {}, off), false);
  assert.equal(n.isSystemNotificationAllowed('lesson_alarm', { isTest: true }, off), true);
  const on = {
    masterEnabled: true,
    paymentDue: { enabled: false }, lessonReminder: { enabled: true }
  } as any;
  assert.equal(n.isSystemNotificationAllowed('payment', {}, on), false);
  assert.equal(n.isSystemNotificationAllowed('upcoming-l1', {}, on), true);
  assert.equal(n.isSystemNotificationAllowed('general', {}, on), true);
});

const baseSettings = (): any => ({
  masterEnabled: true,
  lessonReminder: { enabled: true, sound: 'beep', priority: 'high' },
  lessonStart: { enabled: true, sound: 'default', priority: 'max' },
  paymentDue: { enabled: true, sound: 'default', priority: 'normal' },
  dailySummary: { enabled: true, sound: 'gentle', priority: 'normal' },
  attendanceReminder: { enabled: true, sound: 'chime', priority: 'normal' },
  lessonReminderMinutesBefore: 15,
  alarmModeEnabled: true,
  dailySummaryTime: '20:00',
  dailySummaryIncludeLessons: true,
  dailySummaryIncludePendingPayments: true
});
const futureDate = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);

await check('rebuild clamps corrupt minutes/duration and invalid summary time', async () => {
  const settings = baseSettings();
  settings.lessonReminderMinutesBefore = -30;
  settings.dailySummaryTime = '25:99';
  const lesson = {
    id: 'lneg', date: futureDate, time: '10:00', status: 'scheduled',
    studentName: 'X', durationMinutes: -120
  };
  const res = await n.rebuildAllNotificationSchedules(
    settings, [lesson] as any, [], [], [], null, 'en');
  assert.equal(res.error, undefined);
  const pending = await n.getPendingScheduledNotifications();
  const at = (cat: string) => pending.find(p => p.category === cat)?.extra?.atEpoch;
  const start = at('lessonStart');
  assert.ok(start, 'lesson start scheduled');
  assert.equal(at('lessonReminder'), start - 60000, 'reminder 1m before, not 30m after');
  assert.equal(at('attendanceReminder'), start + 3600000, 'attendance at +60m default');
  const summary = pending.find(p => p.category === 'dailySummary');
  assert.ok(summary?.extra?.atEpoch, 'summary scheduled');
  // 20:00 Cairo fallback, never 23:59.
  const cairoHour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false
  }).format(new Date(summary!.extra!.atEpoch));
  assert.equal(cairoHour, '20');
});

await check('rebuild survives missing categories and null collections', async () => {
  const res = await n.rebuildAllNotificationSchedules(
    { masterEnabled: true } as any, null as any, null as any, null as any, [], null, 'en');
  assert.equal(res.error, undefined);
  assert.ok(res.count > 0, 'daily summary defaults still schedule');
});

await check('deleted / zero-total students trigger no payment alert; real pending does', async () => {
  const students = [
    { id: 's1', deleted: true, paymentStatus: 'pending' },
    { id: 's2', status: 'active', paymentStatus: 'paid', packageProgress: 0, totalLessonsCount: 0 },
    { id: 's3', status: 'archived', paymentStatus: 'pending' }
  ];
  await n.rebuildAllNotificationSchedules(baseSettings(), [], [], students as any, [], null, 'en');
  let pending = await n.getPendingScheduledNotifications();
  assert.equal(pending.some(p => p.category === 'paymentDue'), false);
  const summary = pending.find(p => p.category === 'dailySummary');
  assert.match(summary?.body || '', /0 pending payments/);
  await n.rebuildAllNotificationSchedules(
    baseSettings(), [], [],
    [...students, { id: 's4', status: 'active', paymentStatus: 'pending' }] as any,
    [], null, 'en');
  pending = await n.getPendingScheduledNotifications();
  assert.equal(pending.some(p => p.category === 'paymentDue'), true);
});

await check('snooze NaN never fires instantly; huge clamps; master off blocks', async () => {
  assert.equal(await n.scheduleSnoozedLessonAlarm(
    { lessonId: 'x1', title: 't', body: 'b', minutes: NaN }), false);
  assert.equal(n.__hasWebSnoozeTimerForTests('x1'), false);
  assert.equal(await n.scheduleSnoozedLessonAlarm(
    { lessonId: 'x2', title: 't', body: 'b', minutes: 1e9 }), true);
  assert.equal(n.__hasWebSnoozeTimerForTests('x2'), true);
  await n.cancelSnoozedLessonAlarms();
  const off = baseSettings(); off.masterEnabled = false;
  await n.rebuildAllNotificationSchedules(off, [], [], [], [], null, 'en');
  assert.equal(await n.scheduleSnoozedLessonAlarm(
    { lessonId: 'x3', title: 't', body: 'b', minutes: 5 }), false);
  assert.equal(await n.sendSystemNotification('t', 'b', 'general'), false);
  await n.rebuildAllNotificationSchedules(baseSettings(), [], [], [], [], null, 'en');
});

await check('cancel-single refuses reserved/worship ids, removes real ones', async () => {
  assert.equal(await n.cancelScheduledNotification(9999), false);
  assert.equal(await n.cancelScheduledNotification(777001), false);
  assert.equal(await n.cancelScheduledNotification(20000001), false);
  assert.equal(await n.cancelScheduledNotification(NaN), false);
  const pending = await n.getPendingScheduledNotifications();
  assert.ok(pending.length > 0);
  assert.equal(await n.cancelScheduledNotification(pending[0].id), true);
  const after = await n.getPendingScheduledNotifications();
  assert.equal(after.some(p => p.id === pending[0].id), false);
});

await check('pending list tolerates corrupt entries and legacy items, sorted', async () => {
  const future = Date.now() + 3600000;
  memStorage.set('dl_web_scheduled_notifications', JSON.stringify([
    null, 'junk', { id: 'x' },
    { id: 111, title: 'legacy', body: '', scheduledAt: new Date(future + 60000).toISOString(), category: 'general', extra: {} },
    { id: 222, title: 'past', body: '', scheduledAt: new Date(Date.now() - 60000).toISOString(), category: 'general', extra: {} },
    { id: 333, title: 'soon', body: '', scheduledAt: '', category: 'general', extra: { atEpoch: future } }
  ]));
  const pending = await n.getPendingScheduledNotifications();
  assert.deepEqual(pending.map(p => p.id), [333, 111]);
});

await check('hook: clamp, cross-midnight scan, past-pending quiet hours (structural)', () => {
  const hook = read('src/hooks/useLessonReminders.ts');
  assert.match(hook, /Math\.min\(720, Math\.max\(1, Math\.round\(rawMinutesBefore\)\)\)/);
  assert.match(hook, /nowMins \+ minutesBefore >= 1440/);
  assert.match(hook, /isValidTimeString\(l\.time\.trim\(\)\)/);
  assert.match(hook, /const inQuietHours = nowMins < 390 \|\| nowMins >= 1290/);
  const svc = read('src/services/notificationService.ts');
  assert.match(svc, /stampedExtra = \{ \.\.\.\(extra \|\| \{\}\), atEpoch: Date\.now\(\) \}/);
  assert.match(svc, /snoozed: true, atEpoch/);
  const alarm = read('src/services/alarmAudioService.ts');
  assert.match(alarm, /\['digital', 'loud_bell', 'radar', 'gentle_chime'\]\.includes\(tone\)/);
  assert.match(alarm, /Math\.min\(180, Math\.max\(1, maxDurationSeconds\)\)/);
});

console.log(`team37NotificationsQuiet20261221: ${passed} checks passed`);
