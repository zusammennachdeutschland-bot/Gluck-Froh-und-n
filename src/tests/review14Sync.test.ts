import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __setStorageFailureHookForTests
} from '../services/storageService';
import {
  readAutoBackupSnapshotIndex,
  readAutoBackupSnapshotData,
  AUTO_BACKUP_HISTORY_INDEX_KEY
} from '../services/autoBackupSnapshots';
import { isOtaRootReady } from '../shared/otaReady';
import {
  shouldThrottleOtaCheck,
  withOtaTimeout,
  isOtaDownloadTimeoutError,
  OTA_DOWNLOAD_TIMEOUT_MS
} from '../shared/otaUpdate';
import {
  shouldRunUpdateCheck,
  isUpdateAlertDismissed,
  markUpdateAlertNotified,
  pruneUpdateAlertKeys,
  updateAlertNotifiedKey,
  UPDATE_ALERT_LAST_CHECK_KEY
} from '../shared/appUpdateAlert';
import { findLatestApkRelease, parseAssetSha256 } from '../shared/appUpdate';
import {
  readReadyApkRecord,
  writeReadyApkRecord,
  isReadyApkForRelease
} from '../shared/appUpdateInstallerPlugin';
import {
  getCairoDateWithTime,
  getCairoDateStr,
  addDaysToDateStr,
  rebuildAllNotificationSchedules,
  RECURRING_NOTIFICATION_DAYS
} from '../services/notificationService';
import {
  importPageImagesBundle,
  MAX_PAGE_IMAGES_PER_BUNDLE,
  MAX_PAGE_IMAGE_BASE64_CHARS
} from '../shared/lernstudioPageImageStore';
import {
  saveDownloadedFilesRegistry,
  hydrateDownloadedFilesRegistry,
  deleteDownloadedFileRecord,
  type DownloadedFileRecord
} from '../services/downloadedFilesService';
import { isLocalBundleOrigin } from '../services/sync/connectivityEngine';
import {
  shouldChunkDelta,
  estimateDeltaBytes,
  splitDeltaByEntityType,
  SYNC_CHUNK_MAX_BYTES
} from '../services/sync/deltaBuilder';
import { DEFAULT_NOTIFICATION_SETTINGS } from '../data/initialData';

const read = (p: string) => readFileSync(p, 'utf8');

const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; }
};
(globalThis as any).window = globalThis;
(globalThis as any).dispatchEvent = () => true;
(globalThis as any).addEventListener = () => {};
__setSimulatePrimaryDbForTests(true);

async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

async function runTests() {
  console.log('--- review14 stream C (backup/OTA/storage/notifications/Android) ---');

  // 1: legacy migration failure must not destroy the only copy.
  await fastSet(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify([
    { date: '2026-12-01', timestamp: 't1', data: 'DATA-ONE' },
    { date: '2026-12-02', timestamp: 't2', data: 'DATA-TWO' }
  ]));
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'set' && key === 'dl_auto_backup_snapshot_2026-12-02') {
      throw new Error('simulated snapshot write failure');
    }
  });
  const metasAfterFail = await readAutoBackupSnapshotIndex();
  __setStorageFailureHookForTests(null);
  assert.equal(metasAfterFail.length, 2, 'R14-1: metas still listed');
  const rawIndex = await storage.getItem(AUTO_BACKUP_HISTORY_INDEX_KEY);
  assert.ok(String(rawIndex).includes('DATA-TWO'),
    'R14-1: legacy blob intact after a failed payload split');
  // Retry with storage healthy: migration completes, payloads readable.
  await readAutoBackupSnapshotIndex();
  assert.equal(await readAutoBackupSnapshotData('2026-12-01'), 'DATA-ONE');
  assert.equal(await readAutoBackupSnapshotData('2026-12-02'), 'DATA-TWO');
  const rawIndex2 = String(await storage.getItem(AUTO_BACKUP_HISTORY_INDEX_KEY));
  assert.ok(!rawIndex2.includes('DATA-ONE'), 'R14-1: index metadata-only after success');
  console.log('✓ 1 backup migration');

  // 10: no self-destroying PWA worker overwriting notification sw.js
  const vite = read('vite.config.ts');
  assert.ok(!vite.includes('vite-plugin-pwa') && !vite.includes('selfDestroying:'), 'R14-10');
  assert.ok(read('public/sw.js').includes('notificationclick'), 'R14-10: notification SW present');
  console.log('✓ 10 service worker');

  // 11: download timeout helper
  assert.ok(OTA_DOWNLOAD_TIMEOUT_MS > 0);
  await assert.rejects(
    withOtaTimeout(new Promise(() => {}), 10, 'ota download timeout'),
    (e: any) => isOtaDownloadTimeoutError(e)
  );
  assert.ok(read('src/shared/otaUpdate.ts').includes('CapacitorUpdater.download({'),
    'R14-11 download wrapped');
  console.log('✓ 11 OTA download timeout');

  // 12: skeleton-only root is not ready
  const skeletonRoot = {
    childElementCount: 1, textContent: '',
    querySelector: (sel: string) => (sel.includes('data-loading-screen') ? {} : null)
  };
  assert.equal(isOtaRootReady(skeletonRoot as any), false, 'R14-12 skeleton not ready');
  assert.equal(isOtaRootReady({ childElementCount: 1, textContent: 'الرئيسية', querySelector: () => null } as any), true);
  assert.equal(isOtaRootReady({ childElementCount: 0, textContent: '', querySelector: () => null } as any), false);
  console.log('✓ 12 OTA ready gate');

  // 13/42/43: APK cap + hash binding + wifi watch (source + pure record)
  const installerJava = read('android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java');
  assert.ok(installerJava.includes('MAX_APK_BYTES') && installerJava.includes('bytes > capBytes'), 'R14-13 streaming cap');
  assert.ok(installerJava.includes('DOWNLOAD_CHECKSUM_MISMATCH') && installerJava.includes('FILE_MISMATCH'), 'R14-42 hash verify');
  const card = read('src/components/AppUpdateCard.tsx');
  assert.ok(card.includes('watchWifiOnlyDuringDownload') && card.includes('wifiViolationRef'), 'R14-43 wifi during download');
  const sha = 'a'.repeat(64);
  assert.equal(parseAssetSha256(`sha256:${sha}`), sha);
  assert.equal(parseAssetSha256('md5:x'), null);
  const rel = findLatestApkRelease([{
    tag_name: 'apk-900',
    assets: [{
      name: 'app-release.apk',
      browser_download_url: 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-900/app-release.apk',
      size: 12345, digest: `sha256:${sha}`
    }]
  }]);
  assert.equal(rel?.sizeBytes, 12345);
  assert.equal(rel?.sha256, sha);
  writeReadyApkRecord({ tag: 'apk-900', versionCode: 1200, bytes: 12345, sha256: sha });
  const ready = readReadyApkRecord();
  assert.ok(isReadyApkForRelease(ready, rel!), 'R14-42 ready record matches release');
  assert.ok(!isReadyApkForRelease(ready, { tag: 'apk-901', sizeBytes: 12345, sha256: sha }), 'R14-42 other tag rejected');
  assert.ok(!isReadyApkForRelease(ready, { tag: 'apk-900', sizeBytes: 999, sha256: sha }), 'R14-42 size mismatch rejected');
  writeReadyApkRecord(null);
  console.log('✓ 13/42/43 APK');

  // 14/45: page-image import caps + failed save not counted (memory store here)
  await assert.rejects(
    importPageImagesBundle({ images: Array.from({ length: MAX_PAGE_IMAGES_PER_BUNDLE + 1 }, (_, i) => ({ id: `x${i}`, base64Data: 'AAAA' })) }),
    /too many/
  );
  const big = await importPageImagesBundle({ images: [{ id: 'big1', base64Data: 'A'.repeat(MAX_PAGE_IMAGE_BASE64_CHARS + 1) }] });
  assert.equal(big.importedCount, 0);
  assert.equal(big.invalidCount, 1, 'R14-45 oversized image invalid');
  const storeSrc = read('src/shared/lernstudioPageImageStore.ts');
  assert.ok(storeSrc.includes('tx.onabort') && storeSrc.includes('could not be opened'), 'R14-14 honest save failure');
  console.log('✓ 14/45 page images');

  // 15/44: registry hydration + queue — truncated mirror cannot overwrite full
  const mk = (id: string): DownloadedFileRecord => ({
    id, title: id, fileName: `${id}.pdf`, category: 'parent_reports', subFolder: 'Reports',
    fullStoragePath: `x/${id}.pdf`, actionType: 'download_pdf', format: 'pdf',
    createdAt: '2026-12-16T10:00:00.000Z', dateStr: '2026-12-16'
  } as DownloadedFileRecord);
  await saveDownloadedFilesRegistry([mk('r14_a'), mk('r14_b'), mk('r14_c')]);
  // Simulate a truncated localStorage mirror holding only one record.
  mem.set('gluck_downloaded_files_registry_v1', JSON.stringify([mk('r14_a')]));
  const [delRes, saveRes] = await Promise.all([
    deleteDownloadedFileRecord('r14_b'),
    saveDownloadedFilesRegistry([mk('r14_d')])
  ]);
  assert.equal(delRes.recordRemoved, true);
  assert.equal(saveRes.saved, true);
  const full = await hydrateDownloadedFilesRegistry();
  const ids = full.map(r => r.id);
  assert.ok(ids.includes('r14_a') && ids.includes('r14_c') && ids.includes('r14_d'),
    `R14-15/44 full registry survives truncated mirror + concurrent ops: ${ids}`);
  assert.ok(!ids.includes('r14_b'), 'R14-44 delete not resurrected');
  console.log('✓ 15/44 downloaded-files registry');

  // 16/17/18/47: notification rebuild — Cairo, projected, 7-day recurring
  assert.equal(getCairoDateWithTime('2026-01-15', '15:00').toISOString(), '2026-01-15T13:00:00.000Z', 'R14-17 winter Cairo UTC+2');
  assert.equal(getCairoDateWithTime('2026-07-15', '15:00').toISOString(), '2026-07-15T12:00:00.000Z', 'R14-17 summer Cairo UTC+3');
  assert.equal(addDaysToDateStr('2026-12-31', 1), '2027-01-01');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(getCairoDateStr()));
  const settings: any = {
    ...DEFAULT_NOTIFICATION_SETTINGS,
    masterEnabled: true,
    lessonReminder: { ...DEFAULT_NOTIFICATION_SETTINGS.lessonReminder, enabled: true },
    lessonStart: { ...DEFAULT_NOTIFICATION_SETTINGS.lessonStart, enabled: false },
    attendanceReminder: { ...DEFAULT_NOTIFICATION_SETTINGS.attendanceReminder, enabled: false },
    paymentDue: { ...DEFAULT_NOTIFICATION_SETTINGS.paymentDue, enabled: true },
    dailySummary: { ...DEFAULT_NOTIFICATION_SETTINGS.dailySummary, enabled: true },
    schoolLessonReminder: { enabled: false, sound: 'beep', priority: 'high' }
  };
  // A group with a weekly slot tomorrow (Cairo) and NO stored lesson row.
  const tomorrowCairo = addDaysToDateStr(getCairoDateStr(), 1);
  const tomorrowWeekday = new Date(`${tomorrowCairo}T12:00:00Z`).getUTCDay();
  const group: any = {
    id: 'g_r14', name: 'R14 Group', status: 'active', type: 'online',
    schedules: [{ day: String(tomorrowWeekday), time: '18:00' }],
    scheduleDays: [String(tomorrowWeekday)],
    scheduleTime: '18:00', lessonDurationMinutes: 60, sessionCount: 4
  };
  const student: any = { id: 's_r14', status: 'active', paymentStatus: 'pending' };
  const res = await rebuildAllNotificationSchedules(settings, [], [group], [student], [], null, 'ar');
  const webQueue = JSON.parse(mem.get('dl_web_scheduled_notifications') || '[]');
  const cats = webQueue.map((n: any) => n.category);
  assert.ok(cats.includes('lessonReminder'), `R14-18 projected lesson reminder scheduled: ${cats}`);
  // R14-47: today + 6 more days at 20:00 Cairo; once today's slot has
  // passed it is skipped (past notifications never schedule), so the
  // count is 7 before 20:00 Cairo and 6 after — not a regression.
  const todaySummaryAt = getCairoDateWithTime(getCairoDateStr(), '20:00').getTime();
  const expectedDailySummaries = todaySummaryAt > Date.now()
    ? RECURRING_NOTIFICATION_DAYS
    : RECURRING_NOTIFICATION_DAYS - 1;
  assert.equal(cats.filter((c: string) => c === 'dailySummary').length, expectedDailySummaries,
    'R14-47 daily summary 7 days (6 once today 20:00 Cairo has passed)');
  assert.ok(cats.filter((c: string) => c === 'paymentDue').length >= RECURRING_NOTIFICATION_DAYS - 1,
    'R14-47 payment reminder multi-day');
  assert.equal(res.count, webQueue.length, 'R14-16 honest count');
  const notifSrc = read('src/services/notificationService.ts');
  assert.ok(notifSrc.includes('previousPending') && notifSrc.includes('scheduleError'), 'R14-16 restore on failure');
  console.log('✓ 16/17/18/47 notifications');

  // 19: wipe cancels notifications + refreshes widgets
  assert.ok(read('src/context/AppContext.tsx').includes('Cancelling notifications during wipe'));
  assert.ok(read('src/services/widgetService.ts').includes('WidgetManager.updateWidget()'), 'R14-19 widget refresh');
  console.log('✓ 19 wipe');

  // 20: contacts single raw contact + honest result
  const contactsJava = read('android/app/src/main/java/com/glueck/app/ContactsManagerPlugin.java');
  assert.ok(contactsJava.includes('Data.RAW_CONTACT_ID') && contactsJava.includes('results[0].count'), 'R14-20');
  assert.ok(!contactsJava.includes('Data.CONTACT_ID + " = ? AND " + Data.MIMETYPE'), 'R14-20 no all-raw update');
  console.log('✓ 20 contacts');

  // 41/46: future clock + alert key pruning
  const now = Date.now();
  assert.equal(shouldThrottleOtaCheck(false, now + 86400000, now), false, 'R14-41 OTA throttle future stamp');
  mem.set(UPDATE_ALERT_LAST_CHECK_KEY, String(now + 86400000));
  assert.equal(shouldRunUpdateCheck(now), true, 'R14-41 APK check future stamp');
  mem.set('gluck_update_alert_dismissed_111', '1');
  mem.set('gluck_update_alert_dismissed_at_111', String(now + 86400000));
  assert.equal(isUpdateAlertDismissed(111, undefined, now), false, 'R14-41 future dismiss expired');
  mem.set(updateAlertNotifiedKey(100), '1');
  mem.set(updateAlertNotifiedKey(101), '1');
  markUpdateAlertNotified(102);
  assert.equal(mem.has(updateAlertNotifiedKey(100)), false, 'R14-46 old keys pruned');
  assert.equal(mem.has(updateAlertNotifiedKey(102)), true);
  pruneUpdateAlertKeys(102);
  console.log('✓ 41/46 clock + keys');

  // 48: local bundle origin
  assert.equal(isLocalBundleOrigin('capacitor:', 'localhost'), true);
  assert.equal(isLocalBundleOrigin('https:', 'localhost'), true);
  assert.equal(isLocalBundleOrigin('https:', 'gluck.example.com'), false);
  console.log('✓ 48 connectivity probe');

  // 49: presence overlap guard (source; service is timer-driven)
  const presenceSrc = read('src/services/sync/presenceService.ts');
  assert.ok(presenceSrc.includes('pulseInFlight'), 'R14-49');
  console.log('✓ 49 presence');

  // 50: chunk by size + response slices
  const hugeDelta: any = {
    senderDeviceId: 'a', records: { lessons: [{ id: 'l1', blob: 'x'.repeat(SYNC_CHUNK_MAX_BYTES + 10) }, { id: 'l2' }] },
    purgedRecords: [{ id: 'p1' }]
  };
  assert.ok(estimateDeltaBytes(hugeDelta) > SYNC_CHUNK_MAX_BYTES);
  assert.equal(shouldChunkDelta(hugeDelta), true, 'R14-50 size triggers chunking');
  assert.equal(shouldChunkDelta({ senderDeviceId: 'a', records: { lessons: [{ id: 'l1' }] } } as any), false);
  const slices = splitDeltaByEntityType(hugeDelta);
  assert.ok(slices.length >= 2, 'R14-50 huge record sliced apart');
  assert.equal((slices[1].purgedRecords || []).length, 0, 'R14-50 tombstones first slice only');
  assert.ok(read('src/services/sync/localServer.ts').includes('responseChunkIndex'), 'R14-50 response chunked');
  assert.ok(read('src/services/sync/syncClient.ts').includes('fetchRemainingResponseSlices'), 'R14-50 fetch slices');
  console.log('✓ 50 delta chunking');

  // 51/52/53/54/55: Android + deep link source checks
  const wa = read('android/app/src/main/java/com/glueck/app/WhatsAppDirectSharePlugin.java');
  assert.ok(wa.includes('ownAuthority') && wa.includes('revokeUriPermission'), 'R14-51');
  assert.ok(read('src/App.tsx').includes('pendingLessonAtRef'), 'R14-52 deep-link expiry');
  const widget = read('android/app/src/main/java/com/glueck/app/ScheduleDayWidget.java');
  assert.ok(widget.includes('resolveDayOffset') && widget.includes('MAX_DAY_OFFSET') && widget.includes('getAppWidgetInfo'), 'R14-53');
  const backupRules = read('android/app/src/main/res/xml/backup_rules.xml');
  assert.ok(!backupRules.includes('<include'), 'R14-54 no latent includes');
  assert.ok(!read('android/app/src/main/res/xml/data_extraction_rules.xml').includes('<include'), 'R14-54 extraction');
  const main = read('android/app/src/main/java/com/glueck/app/MainActivity.java');
  assert.ok(main.includes('Plugin registration failed') && main.includes('last_background_crash'), 'R14-55');
  console.log('✓ 51/52/53/54/55');

  console.log('✅ review14Sync all passed');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
