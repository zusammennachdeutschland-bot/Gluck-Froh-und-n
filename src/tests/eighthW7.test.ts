/**
 * Eighth-review W7 (settings/security + Android/UI): S8-72, S8-73,
 * S8-138..S8-146, S8-6, S8-7, S8-27..S8-33, S8-112. (S8-42 SKIP —
 * not in this brief, untouched.)
 * Run: ./node_modules/.bin/tsx src/tests/eighthW7.test.ts
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// localStorage mock so the web notification rebuild store is readable.
const lsStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => lsStore.get(k) ?? null,
  setItem: (k: string, v: string) => void lsStore.set(k, String(v)),
  removeItem: (k: string) => void lsStore.delete(k)
};

// --- S8-72: firestore list rules provable from query filters/path
await check('S8-72 lernstudio_sets get/list split, list branches filter-provable', () => {
  const rules = read('firestore.rules');
  assert.ok(!rules.includes('match /lernstudio_sets/{setId} {\n      allow get, list:'), 'no combined get,list');
  assert.ok(rules.includes('allow list: if isTeacher();'), 'R15-5 raw set list is teacher-only');
  assert.ok(!rules.includes('allow list: if isSignedIn() && resource.data.published == true;'), 'R15-5 published no longer grants raw list');
  assert.ok(!rules.includes('allow list: if isSignedIn() && resource.data.createdByUid == request.auth.uid;'), 'FIX165-J/F: own-draft list removed, teacher-only');
  assert.ok(rules.includes('allow get: if isSignedIn() && isValidId(setId)'), 'get keeps id check');
});
await check('S8-72 user_workspaces list proved by owner path only', () => {
  const rules = read('firestore.rules');
  const block = rules.slice(rules.indexOf('match /user_workspaces/{uid}/categories/{docId}'));
  assert.ok(block.includes('allow list: if isOwner(uid) && isTeacher();'), 'FIX165-J: workspace list teacher-pinned');
  assert.ok(!block.slice(0, 600).includes('allow get, list:'), 'no combined get,list');
});

// --- S8-73 + S8-142: Electron navigation/IPC/external schemes, basic_text
await check('S8-73 electron pinned to dist/index.html + scheme allowlist', () => {
  const main = read('electron/main.cjs');
  assert.ok(main.includes('function isAppFileUrl'), 'app file url helper');
  assert.ok(main.includes("path.resolve(__dirname, '../dist/index.html')"));
  assert.ok(main.includes("new Set(['https:', 'http:', 'mailto:', 'tel:'])"), 'external scheme allowlist');
  assert.ok(!main.includes("frameUrl.startsWith('file://')"), 'any-file IPC check gone');
  assert.ok(!main.includes("parsed.protocol === 'file:' ||"), 'any-file navigation gone');
  // Pass3 P3-4 helper re-validates the scheme itself before opening
  // (round2 gates): raw url/rawUrl never reach shell.openExternal.
  assert.ok(!/shell\.openExternal\((url|rawUrl)\)/.test(main), 'no unfiltered openExternal');
  assert.ok(main.includes('shell.openExternal(validatedUrl)'), 'helper opens only validated URL');
  assert.ok(main.includes("parsed.protocol !== 'whatsapp:'"), 'helper scheme re-validation');
});
await check('S8-142 basic_text safeStorage backend refused', () => {
  const main = read('electron/main.cjs');
  assert.ok(main.includes('getSelectedStorageBackend'));
  assert.ok(main.includes("backend === 'basic_text'"));
});

// --- S8-138: CSP allows the YouTube nocookie embed host
await check('S8-138 vercel CSP frame-src includes youtube-nocookie', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const csp = vercel.headers.flatMap((b: any) => b.headers).find((h: any) => h.key === 'Content-Security-Policy')?.value;
  assert.ok(csp, 'CSP header present in vercel.json');
  const frameSrc = csp.split(';').find((d: string) => d.trim().startsWith('frame-src'));
  assert.ok(frameSrc.includes('https://www.youtube-nocookie.com'), frameSrc);
  assert.ok(read('src/shared/recordingMirrorCore.ts').includes('https://www.youtube-nocookie.com/embed/'));
});

// --- S8-139: JWT kid fetch cooldown + token cap (behavioural)
const expressMod: any = await import('../api/expressApp.js');
await check('S8-139 unknown kid refreshes certs at most once per cooldown', async () => {
  const realFetch = globalThis.fetch;
  let fetchCount = 0;
  (globalThis as any).fetch = async () => {
    fetchCount += 1;
    return {
      ok: true,
      json: async () => ({ known_kid: 'cert' }),
      headers: { get: () => 'max-age=3600' }
    };
  };
  try {
    expressMod.resetGooglePublicCertsCacheForTesting();
    expressMod.setGooglePublicCertsCacheForTesting({ known_kid: 'cert' }, Date.now() + 3600_000);
    await expressMod.getGooglePublicCerts('forged_kid_1');
    await expressMod.getGooglePublicCerts('forged_kid_2');
    await expressMod.getGooglePublicCerts('forged_kid_3');
    assert.equal(fetchCount, 1, 'three forged kids => one cert fetch');
  } finally {
    (globalThis as any).fetch = realFetch;
    expressMod.resetGooglePublicCertsCacheForTesting();
  }
});
await check('S8-139 oversized token rejected before parsing', async () => {
  const res = await expressMod.verifyFirebaseIdToken('a'.repeat(20000));
  assert.equal(res.isValid, false);
  assert.match(res.error, /too large/i);
  const src = read('src/api/expressApp.ts');
  assert.ok(src.includes('AbortSignal.timeout(GOOGLE_CERTS_FETCH_TIMEOUT_MS)'), 'cert fetch time-boxed');
});

// --- S8-140: vault durability declared, no fake saved:true
const grainProxy: any = await import('../server/grainServerProxy.js');
const zoomProxy: any = await import('../server/zoomServerProxy.js');
await check('S8-140 vault storage not durable on Vercel', () => {
  const prev = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    assert.equal(grainProxy.isGrainVaultStorageDurable(), false);
    assert.equal(zoomProxy.isZoomVaultStorageDurable(), false);
  } finally {
    if (prev === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prev;
  }
  assert.equal(grainProxy.isGrainVaultStorageDurable(), true, 'local disk durable');
  for (const f of ['src/server/grainServerProxy.ts', 'src/server/zoomServerProxy.ts']) {
    const src = read(f);
    assert.ok(src.includes('VAULT_STORAGE_EPHEMERAL'), `${f} declares ephemeral`);
    assert.ok(src.includes('if (!persist'), `${f} checks persist result before saved:true`);
  }
  assert.ok(!read('src/server/zoomServerProxy.ts').includes(
    'return res.status(200).json({ saved: true, defaultTimezone });\n    }\n    const creds'),
    'zoom settings no-entry fake save gone');
});

// --- S8-141: server Zoom POST not retried after ambiguous failure
await check('S8-141 performZoomFetch F26 logic ported to server', () => {
  const src = read('src/server/zoomServerProxy.ts');
  assert.ok(src.includes('allowAmbiguousRetry'));
  assert.ok(src.includes("method !== 'POST'"), 'POST excluded from ambiguous retry');
  assert.ok(src.includes('{ allowAmbiguousRetry: true }'), 'OAuth mint opts in');
});

// --- S8-143: payloadJson size cap with 413 (behavioural)
const adminMod: any = await import('../server/firebaseAdmin.js');
await check('S8-143 oversized payloadJson throws 413, normal passes', () => {
  assert.equal(adminMod.assertServerPayloadJsonSize('{"a":1}', 'Assignment'), '{"a":1}');
  assert.throws(
    () => adminMod.assertServerPayloadJsonSize('x'.repeat(adminMod.MAX_SERVER_PAYLOAD_JSON_BYTES + 1), 'Assignment'),
    (err: any) => err.status === 413 && err.code === 'PAYLOAD_TOO_LARGE'
  );
  const src = read('src/server/firebaseAdmin.ts');
  for (const label of ['Assignment', 'Submission', 'Short link', 'Learning set']) {
    assert.ok(src.includes(`assertServerPayloadJsonSize(JSON.stringify(`) && src.includes(`'${label}'`), label);
  }
});

// --- S8-144 / S8-146: dead handler + stale bun.lock deleted
await check('S8-144 dead unauthenticated src/api/index.ts deleted', () => {
  assert.equal(existsSync(join(root, 'src/api/index.ts')), false);
  assert.ok(read('api/index.ts').includes('expressApp'), 'real api entry untouched');
});
await check('S8-146 stale bun.lock deleted (engines: package.json edit barred by brief)', () => {
  assert.equal(existsSync(join(root, 'bun.lock')), false);
});

// --- S8-145: server.ts host/port/headers/production detection
await check('S8-145 server.ts loopback default, PORT env, security headers', () => {
  const src = read('server.ts');
  assert.ok(src.includes("process.env.HOST") && src.includes("'127.0.0.1'"));
  assert.ok(!src.includes("app.listen(PORT, '0.0.0.0'"), 'no all-interfaces bind');
  assert.ok(src.includes('process.env.PORT'));
  assert.ok(src.includes('Content-Security-Policy') && src.includes('X-Content-Type-Options'));
  assert.ok(src.includes("endsWith('server.cjs')"), 'bundled start is production without NODE_ENV');
});

// --- S8-6: contacts permission alias shape (behavioural)
const contacts: any = await import('../services/contactsSyncService.js');
await check('S8-6 contacts permission reads res.contacts alias', () => {
  assert.deepEqual(contacts.parseContactsPermissionResult({ contacts: 'granted' }),
    { granted: true, read: true, write: true });
  assert.deepEqual(contacts.parseContactsPermissionResult({ contacts: 'denied' }),
    { granted: false, read: false, write: false });
  assert.deepEqual(contacts.parseContactsPermissionResult({ granted: true, read: true, write: false }),
    { granted: true, read: true, write: true }, 'legacy shape still honoured');
});

// --- S8-7: CAMERA declared for QR scanning
await check('S8-7 AndroidManifest declares CAMERA (not required feature)', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('<uses-permission android:name="android.permission.CAMERA" />'));
  assert.ok(manifest.includes('android.hardware.camera" android:required="false"'));
});

// --- S8-27: LiveTimer pause/resume
await check('S8-27 LiveTimer ACTION_PAUSE/RESUME handled, no reset fall-through', () => {
  const java = read('android/app/src/main/java/com/glueck/app/LiveTimerService.java');
  assert.ok(java.includes('ACTION_RESUME'));
  assert.ok(java.includes('if (ACTION_PAUSE.equals(action))'));
  assert.ok(java.includes('pausedElapsedMillis'));
  assert.ok(java.includes('paused ? ACTION_RESUME : ACTION_PAUSE'), 'button toggles');
});

// --- S8-28/29/31: notifications
const notif: any = await import('../services/notificationService.js');
const { DEFAULT_NOTIFICATION_SETTINGS } = await import('../data/initialData.js');
await check('S8-28 snooze reschedules + delivered cleared + autoCancel', () => {
  const src = read('src/services/notificationService.ts');
  assert.ok(src.includes('scheduleSnoozedLessonAlarm'));
  assert.ok(src.includes('cancelDeliveredLessonNotifications'));
  assert.ok(src.includes('removeDeliveredNotifications'));
  assert.ok(/schedule: \{ at: scheduleDate \},[\s\S]{0,200}autoCancel: true/.test(src),
    'scheduled rebuild notifications autoCancel');
  const ctx = read('src/context/AppContext.tsx');
  assert.ok(ctx.includes('snoozeLessonAlarm = useCallback((minutes: number = 5, lessonId?: string)'));
  assert.ok(read('src/App.tsx').includes('snoozeLessonAlarm(5, lessonId)'));
});
await check('S8-29 scheduled reminder id stable; instant has own band (R18-34); hook respects flags', () => {
  assert.equal(notif.lessonReminderNotificationId('l1'), notif.lessonReminderNotificationId('l1'));
  assert.notEqual(notif.lessonReminderNotificationId('l1'), notif.lessonReminderNotificationId('l2'));
  const hook = read('src/hooks/useLessonReminders.ts');
  assert.ok(hook.includes('lessonReminderEnabled'));
  // R18-34 superseded the shared id: the instant catch-up reminder
  // must NOT consume/replace the pending scheduled notification.
  assert.ok(hook.includes('notificationId: instantLessonReminderNotificationId(upcoming.id)'));
  assert.notEqual(notif.instantLessonReminderNotificationId('l1'), notif.lessonReminderNotificationId('l1'));
});
await check('S8-31 payment reminder fixed 10:00 slot, stable across rebuilds', async () => {
  const settings = {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    masterEnabled: true,
    lessonReminder: { ...DEFAULT_NOTIFICATION_SETTINGS.lessonReminder, enabled: false },
    lessonStart: { ...DEFAULT_NOTIFICATION_SETTINGS.lessonStart, enabled: false },
    attendanceReminder: { ...DEFAULT_NOTIFICATION_SETTINGS.attendanceReminder, enabled: false },
    paymentDue: { ...DEFAULT_NOTIFICATION_SETTINGS.paymentDue, enabled: true },
    dailySummary: { ...DEFAULT_NOTIFICATION_SETTINGS.dailySummary, enabled: false },
    schoolLessonReminder: { enabled: false, sound: 'beep' as const, priority: 'high' as const }
  };
  const students = [{ id: 's1', name: 'S', status: 'active', paymentStatus: 'pending' }] as any;
  const readSlot = () => {
    const items = JSON.parse(lsStore.get('dl_web_scheduled_notifications') || '[]');
    const pay = items.find((i: any) => i.category === 'paymentDue');
    assert.ok(pay, 'payment reminder scheduled');
    return pay.extra.atEpoch as number;
  };
  await notif.rebuildAllNotificationSchedules(settings, [], [], students, []);
  const first = readSlot();
  await notif.rebuildAllNotificationSchedules(settings, [], [], students, []);
  const second = readSlot();
  assert.equal(second, first, 'rebuild does not push payment reminder another day');
  const slot = new Date(first);
  // R14-17: 10:00 Africa/Cairo wall time, whatever the device zone.
  const cairoHour = Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo', hour: 'numeric', hour12: false
  }).format(slot));
  assert.equal(cairoHour % 24, 10);
  assert.equal(slot.getMinutes(), 0);
  assert.ok(first > Date.now(), 'slot in future');
  assert.ok(first - Date.now() <= 24 * 3600_000, 'slot within a day (today or tomorrow 10:00)');
});
await check('S8-31 daily summary text uses scheduled date', () => {
  const src = read('src/services/notificationService.ts');
  // R14-17/47: summary date is the Cairo date it is scheduled for.
  assert.ok(src.includes('const summaryDateStr = addDaysToDateStr(todayCairo, day);'));
  assert.ok(!src.includes('const todayLessons = lessons.filter(l => l.date === todayStr);'));
});

// --- S8-30: updater tag binding + byte check
await check('S8-30 downloaded APK bound to tag; native rejects truncated', () => {
  const card = read('src/components/AppUpdateCard.tsx');
  assert.ok(card.includes('downloadedTag === latest.tag'));
  assert.ok(card.includes('downloadApkFile(latest.downloadUrl, expectedBytes'));
  const java = read('android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java');
  assert.ok(java.includes('bytes != total'));
  assert.ok(java.includes('bytes != expectedBytes'));
  assert.ok(java.includes('DOWNLOAD_INCOMPLETE'));
});

// --- S8-32 + S8-112: widget deep links implemented, handler anchored/confirming
await check('S8-32 active_lesson/message/todos-complete handled', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes("case 'active_lesson':"));
  assert.ok(app.includes("case 'message':"));
  assert.ok(app.includes("actionSegments[1]?.toLowerCase() === 'complete'"));
});
await check('S8-112 deep links anchored to our schemes; todo completion confirms', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes('/^(?:glueck|ags19):\\/\\/([^?#]*)/i'), 'anchored scheme parse');
  assert.ok(!app.includes("url.includes('glueck://lesson/')"), 'substring matching gone');
  assert.ok(app.includes('inAppConfirm('), 'state-changing action confirms');
  assert.ok(app.includes('Unknown action: ignore (allowlist, S8-112)'));
});

// --- S8-33: widget staleness
await check('S8-33 widget sync date-stamps + drops cancelled/deleted; native filters', () => {
  const svc = read('src/services/widgetService.ts');
  assert.ok(svc.includes('date: todayStr'), 'date stamp written');
  // Pin updated: tok34() normalises status (Arabic/case variants) — stronger.
  assert.ok((svc.match(/tok34\(l\.status\) !== 'cancelled'/g) || []).length >= 3, 'cancelled excluded in syncs');
  const j = (f: string) => read(`android/app/src/main/java/com/glueck/app/${f}`);
  assert.ok(j('TodayLessonsWidgetFactory.java').includes('today.equals(obj.optString("date"))'));
  assert.ok(j('ContactReminderWidgetFactory.java').includes('today.equals(obj.optString("date"))'));
  assert.ok(j('UpcomingLessonsWidgetFactory.java').includes('compareTo(today) < 0'));
  assert.ok(j('ScheduleDayWidgetFactory.java').includes('!"cancelled".equals(obj.optString("status"))'));
  assert.ok(j('CurrentLessonWidget.java').includes('12L * 60 * 60 * 1000'), 'stale active session dropped');
});

await check('FIX165-F review26: missing control doc get allowed, manual reactivation on permission-denied', () => {
  const rules = read('firestore.rules');
  const block = rules.slice(rules.indexOf('match /user_workspaces/{uid}/categories/{docId}'));
  assert.ok(block.includes('(resource == null || existing().ownerUid == uid)'), 'missing-doc get returns exists()==false, not denied');
  const sync = read('src/services/firebaseWorkspaceSync.ts');
  assert.ok(sync.includes('isPermissionDenied'), 'control state surfaces permission-denied');
  assert.ok(sync.includes('(!controlState.isError || controlState.isPermissionDenied)'), 'manual upload can reactivate a fresh workspace');
});

console.log(`eighthW7: ${passed} checks passed`);
