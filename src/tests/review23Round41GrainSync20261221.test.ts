import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R41 Grain/Zoom/sync/OTA/storage — NEW beyond R40:
 * (1) grain part2 config + sanitize meta durations Number()/typeof-
 *     number only: Arabic config reset to defaults, string part2/gap
 *     dropped, boolean duration invented 1.
 * (2) grain discovered sidecar/tombstone/envelope stamps Number()
 *     only: Arabic/ISO/seconds/{seconds} read 0 — disconnect
 *     tombstone lost, stale Dexie envelope beat newer fallback.
 * (3) zoom standardizer: weekday '٣'/fullwidth -> Monday, time
 *     fullwidth digits/colon -> 17:00, group/existing duration
 *     Arabic -> 60/default (lesson moved/resized).
 * (4) zoom client/server numeric body/inventory: duration/weeklyDay/
 *     repeatInterval/page_size/type/pageCount Arabic reset; native
 *     ok/httpStatus/retryAfter variants; server user.type '١' basic
 *     plan missed (no 40-min warning), expires_in Arabic -> 3600.
 * (5) calendar ICS SEQUENCE updatedAt ISO/Arabic + version Arabic
 *     read 0 (stale event wins in calendar clients); duration
 *     Arabic -> 60.
 * (6) sync PIN lockout failures/lockedUntil typeof-number only:
 *     string/Arabic reset lockout (restart brute-force); pairing
 *     PIN Arabic digits + expiry ISO/{seconds} regenerated (code
 *     shown to teacher died); responseChunkIndex string ignored.
 * (7) dexie tombstone deletedAtMs typeof-number only: string/
 *     Arabic/ISO/{seconds} tombstone invisible — deleted cache
 *     resurrects, mid-put delete undone.
 * (8) downloaded-files P2P merge: padded id duplicated local file,
 *     category/format/action variants cast to defaults, fileSize/
 *     originRevision Arabic dropped, createdAt epoch/{seconds}
 *     sorted oldest; toSyncMeta same shapes.
 * (9) OTA/APK: clampPercent Arabic/fullwidth -> null, manifest
 *     size Arabic/bool, apk tag Arabic/fullwidth digits missed,
 *     draft:'true' offered, asset name variant missed, size
 *     Arabic dropped, published_at epoch/{seconds} dropped;
 *     update-alert flag 'true'/dismissedAt+check stamps Arabic/
 *     ISO/seconds read never-dismissed/never-checked (nagging +
 *     throttle lost).
 * (10) mirror provider fullwidth/ZW/Arabic reset to youtube;
 *      JS budget/timeout env Arabic/fullwidth threw (runner died),
 *      YouTube error status Arabic read NaN.
 * (11) Python: summaryMessageId '0'/'false' counted posted (id
 *      never backfilled, retraction blind), channelId 'false'
 *      crashed pending-summary int(), _positive_part float/full-
 *      width, slot time fullwidth colon + weekday variants held.
 * (12) firebase stored opSeq Arabic reset to 1 (opId reuse, stale
 *      delta wins); page-image chunkIndex Arabic rejected;
 *      connectivity connected/connectionType variants offline.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round41GrainSync20261221.test.ts */
const mem = new Map<string, string>();
const ls = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
(globalThis as any).localStorage = ls;
(globalThis as any).window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' } };
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
let n = 0; const ok = (c: any, m: string) => { assert.ok(c, m); n++; };
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const now = Date.now();
const iso = (ms: number) => new Date(ms).toISOString();
const ar = (s: string) => s.replace(/\d/g, (ch) => '٠١٢٣٤٥٦٧٨٩'[Number(ch)]);
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// (1) grain part2 config + meta durations
const grain: any = await import('../services/grainService');
const cfg = grain.normalizePart2DetectionConfig(
  { expectedGapMinutes: '٤٥', minGapMinutes: '٣٥', maxGapMinutes: '٥٥' });
eq(cfg.expectedGapMinutes, 45, 'part2 expected Arabic');
eq(cfg.minGapMinutes, 35, 'part2 min Arabic');
eq(cfg.maxGapMinutes, 55, 'part2 max Arabic');
eq(grain.normalizePart2DetectionConfig({ expectedGapMinutes: true }).expectedGapMinutes, 40,
  'part2 bool never invents');
const meta = grain.sanitizeGrainLessonMetadata({
  recordingId: 'r1', recordingUrl: 'https://grain.com/share/recording/abc123',
  durationMinutes: '٤٥', durationMinutesPart2: '٣٠', part2StartGapMinutes: '٤٠' });
eq(meta?.durationMinutes, 45, 'meta duration Arabic');
eq(meta?.durationMinutesPart2, 30, 'meta part2 duration string kept');
eq(meta?.part2StartGapMinutes, 40, 'meta gap string kept');
const metaBool = grain.sanitizeGrainLessonMetadata({
  recordingId: 'r1', recordingUrl: 'https://grain.com/share/recording/abc123',
  durationMinutes: true });
eq(metaBool?.durationMinutes, 0, 'meta bool duration not 1');

// (2) grain storage stamps (source pins: hydration needs Dexie)
const grainSrc = src('../services/grainService.ts');
ok(!/const value = Number\(localStorage\.getItem\(key\)\)/.test(grainSrc), 'grain sidecar stamp shape-aware');
ok(!/Number\(\(tombstoneRaw as/.test(grainSrc), 'grain tombstone stamp shape-aware');
ok(!/Number\(envelope\?\.savedAtMs\)/.test(grainSrc), 'grain envelope stamp shape-aware');
ok(!/\.map\(\(v\) => Number\(v\)\)/.test(grainSrc), 'grain matcher lesson duration shape-aware');

// (3) zoom standardizer weekday/time/duration
const std: any = await import('../services/zoomSessionStandardizer');
eq(std.normalizeWeekdayIndex('٣'), 3, 'weekday Arabic digit');
eq(std.normalizeWeekdayIndex('３'), 3, 'weekday fullwidth digit');
eq(std.normalizeWeekdayIndex(' 3 '), 3, 'weekday padded');
eq(std.normalize24HourTime('１８：３０'), '18:30', 'time fullwidth digits+colon');
eq(std.normalize24HourTime('١٨:٣٠'), '18:30', 'time Arabic still');
const stdSrc = src('../services/zoomSessionStandardizer.ts');
ok(!/Number\(group\.lessonDurationMinutes \|\| group\.duration/.test(stdSrc), 'group duration shape-aware');
ok(!/Number\(existing\.durationMinutes \|\| durationMinutes\)/.test(stdSrc), 'existing duration shape-aware');

// (4) zoom client/server numeric shapes (source pins + exported expiry)
const zoomSrc = src('../services/zoomService.ts');
ok(!/duration: Number\(bodyObj\.duration\)/.test(zoomSrc), 'zoom bridge duration shape-aware');
ok(!/Number\(sp\.get\('page_size'\)\)/.test(zoomSrc), 'zoom bridge page_size shape-aware');
ok(!/const typeNum = Number\(raw\.type\)/.test(zoomSrc), 'zoom inventory type shape-aware');
ok(!/Number\(res\.data\.pageCount/.test(zoomSrc), 'zoom pageCount shape-aware');
ok(!/typeof nativeRes\.httpStatus === 'number'/.test(zoomSrc), 'zoom native httpStatus shape-aware');
const zoomSrv: any = await import('../server/zoomServerProxy');
eq(zoomSrv.parseZoomTokenExpiresInSec('١٨٠٠'), 1800, 'zoom expires_in Arabic');
eq(zoomSrv.parseZoomTokenExpiresInSec(true), 3600, 'zoom expires_in bool default');
const zoomSrvSrc = src('../server/zoomServerProxy.ts');
ok(!/const userType = Number\(u\.type\)/.test(zoomSrvSrc), 'zoom server user type shape-aware');
ok(!/Number\(req\.body\?\.duration\)/.test(zoomSrvSrc), 'zoom server duration shape-aware');
ok(!/Number\(req\.query\?\.page_size/.test(zoomSrvSrc), 'zoom server page_size shape-aware');

// (5) calendar ICS SEQUENCE + duration
const cal: any = await import('../services/calendarSyncService');
const ics = cal.generateSessionsIcsContent([{
  id: 's1', groupId: 'g1', groupNameSnapshot: 'Group', weekday: 1, weekdayName: 'Monday',
  startTime: '18:00', durationMinutes: '٤٥', timezone: 'Africa/Cairo',
  standardizedTitle: 'Group – Monday – 18:00', recurrence: 'weekly',
  updatedAt: iso(now), version: '٣' }]);
ok(ics.includes(`SEQUENCE:${Math.floor(now / 1000)}`), 'ics SEQUENCE ISO updatedAt');
ok(!ics.includes('SEQUENCE:0'), 'ics SEQUENCE not zero');
const calSrc = src('../services/calendarSyncService.ts');
ok(!/const n = Number\(value\);/.test(calSrc), 'calendar duration shape-aware');

// (6) sync PIN lockout + pairing PIN shapes
const local: any = await import('../services/sync/localServer');
const lock = local.sanitizePinLockoutState(
  { failures: '٤', lockedUntilMs: iso(now + 30_000) }, now);
eq(lock.failures, 4, 'pin lockout failures Arabic');
ok(lock.lockedUntilMs > now, 'pin lockout lockedUntil ISO kept');
const lock2 = local.sanitizePinLockoutState(
  { failures: true, lockedUntilMs: { seconds: Math.floor((now + 30_000) / 1000) } }, now);
eq(lock2.failures, 0, 'pin lockout bool failures not 1');
ok(lock2.lockedUntilMs > now, 'pin lockout lockedUntil {seconds} kept');
const pinRes = await local.getOrEnsureActivePairingPin(
  { pairingPin: '١٢٣٤٥٦', pairingPinExpiresAt: iso(now + 60_000) } as any, undefined, 60_000);
eq(pinRes.pin, '123456', 'pairing pin Arabic digits kept canonical');
ok(pinRes.pinExpiresAt > now, 'pairing pin expiry ISO kept');
const localSrc = src('../services/sync/localServer.ts');
ok(!/typeof inboundDelta\.responseChunkIndex === 'number'/.test(localSrc), 'responseChunkIndex shape-aware');
ok(!/Boolean\(peerNetwork\.brokerConnected\)/.test(localSrc), 'brokerConnected variant-aware');

// (7) dexie tombstone stamp shapes
const dexie: any = await import('../services/dexieCacheDb');
const store = new Map<string, unknown>();
dexie.__setDexieCacheTestStore(store);
store.set('__tombstone__:k1', { deletedAtMs: ar(String(now)), nonce: 'x' });
ok(await dexie.dexieCacheTombstoneAtMs('k1') > now - 5000, 'dexie tombstone Arabic stamp');
store.set('__tombstone__:k2', { deletedAtMs: iso(now), nonce: 'x' });
ok(await dexie.dexieCacheTombstoneAtMs('k2') > now - 5000, 'dexie tombstone ISO stamp');
store.set('__tombstone__:k3', { deletedAtMs: { seconds: Math.floor(now / 1000) }, nonce: 'x' });
ok(await dexie.dexieCacheTombstoneAtMs('k3') > now - 5000, 'dexie tombstone {seconds} stamp');
store.set('__tombstone__:k4', { deletedAtMs: true, nonce: 'x' });
eq(await dexie.dexieCacheTombstoneAtMs('k4'), 0, 'dexie tombstone bool not stamp');
dexie.__setDexieCacheTestStore(null);

// (8) downloaded-files merge shapes
const dl: any = await import('../services/downloadedFilesService');
const mergedDl = dl.mergeDownloadedFilesMetadata(
  [{ id: 'f1', title: 'Local', fileName: 'a.pdf', category: 'certificates', subFolder: 'Certificates',
     fullStoragePath: '/x/a.pdf', actionType: 'download_pdf', format: 'pdf',
     createdAt: iso(now - 1000), dateStr: '2026-12-21' }],
  [{ id: ' f1 ', title: 'Remote dup', fileName: 'a.pdf', category: 'certificates',
     actionType: 'download_pdf', format: 'pdf', createdAt: iso(now), dateStr: '2026-12-21' },
   { id: 'f2', title: 'Remote', fileName: 'b.png', category: ' Certificates ',
     actionType: 'Download-Image', format: ' PNG ', createdAt: Math.floor(now / 1000),
     dateStr: '2026-12-21', fileSizeBytes: '١٢٣٤', originRevision: '٧' }]);
eq(mergedDl.length, 2, 'dl padded id not duplicated');
eq(mergedDl.find((r: any) => r.id === 'f1')?.title, 'Local', 'dl local wins padded dup');
const f2 = mergedDl.find((r: any) => r.id === 'f2');
eq(f2?.category, 'certificates', 'dl category variant');
eq(f2?.format, 'png', 'dl format variant');
eq(f2?.actionType, 'download_image', 'dl action variant');
eq(f2?.fileSizeBytes, 1234, 'dl fileSize Arabic');
eq(f2?.originRevision, 7, 'dl originRevision Arabic');
eq(mergedDl[0]?.id, 'f2', 'dl epoch createdAt sorts newest');
const syncMeta = dl.toDownloadedFileSyncMeta({
  id: ' f3 ', title: 'T', fileName: 'c.pdf', category: 'backups', subFolder: '',
  fullStoragePath: '/x', actionType: 'export_data', format: 'pdf',
  createdAt: { seconds: Math.floor(now / 1000) }, dateStr: '', originRevision: '٩' });
eq(syncMeta?.id, 'f3', 'dl sync meta id trimmed');
eq(syncMeta?.originRevision, 9, 'dl sync meta revision Arabic');
ok(syncMeta?.updatedAt > now - 5000, 'dl sync meta updatedAt {seconds}');

// (9) OTA / APK / update-alert shapes
const ota: any = await import('../shared/otaUpdate');
eq(ota.clampOtaPercent('٥٠'), 50, 'ota percent Arabic');
eq(ota.clampOtaPercent('５０'), 50, 'ota percent fullwidth');
eq(ota.clampOtaPercent(true), null, 'ota percent bool null');
eq(ota.otaManifestSizeBytes('٥٢٤٢٨٨٠'), 5242880, 'ota size Arabic');
eq(ota.otaManifestSizeBytes(true), null, 'ota size bool null');
const appUp: any = await import('../shared/appUpdate');
eq(appUp.parseApkReleaseNumber('apk-٦٩٧'), 697, 'apk tag Arabic digits');
eq(appUp.parseApkReleaseNumber('ａｐｋ-６９７'), 697, 'apk tag fullwidth');
const rel = appUp.findLatestApkRelease([
  { tag_name: 'apk-698', draft: 'true', assets: [{ name: 'app-release.apk',
    browser_download_url: 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-698/app-release.apk' }] },
  { tag_name: 'apk-697', draft: false, published_at: Math.floor(now / 1000),
    assets: [{ name: ' app-release.apk ', size: '١١٨٤٨٩٢٨',
      browser_download_url: 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-697/app-release.apk' }] }]);
eq(rel?.runNumber, 697, "apk draft:'true' not offered");
eq(rel?.sizeBytes, 11848928, 'apk size Arabic');
ok(typeof rel?.publishedAt === 'string' && rel.publishedAt.startsWith('20'), 'apk published epoch -> ISO');
const alert: any = await import('../shared/appUpdateAlert');
const alertStore = new Map<string, string>([
  [alert.updateAlertDismissedKey(697), 'true'],
  [alert.updateAlertDismissedAtKey(697), ar(String(now - 1000))],
  [alert.UPDATE_ALERT_LAST_CHECK_KEY, iso(now - 1000)]]);
const alertStorage = { getItem: (k: string) => alertStore.get(k) ?? null,
  setItem: (k: string, v: string) => { alertStore.set(k, v); },
  removeItem: (k: string) => { alertStore.delete(k); } };
eq(alert.isUpdateAlertDismissed(697, alertStorage, now), true, 'alert dismissed flag/stamp variants');
eq(alert.shouldRunUpdateCheck(now, alertStorage), false, 'alert check throttle ISO stamp');

// (10) mirror provider + JS env/status shapes
const mirrorSet: any = await import('../shared/mirrorSettingsCore');
eq(mirrorSet.parseMirrorSettings({ provider: 'ｂｏｔｈ' }).provider, 'both', 'mirror provider fullwidth');
eq(mirrorSet.parseMirrorSettings({ provider: 'يوتيوب' }).provider, 'youtube', 'mirror provider Arabic youtube');
eq(mirrorSet.parseMirrorSettings({ provider: 'دايلي موشن' }).provider, 'dailymotion', 'mirror provider Arabic dm');
const yt: any = await import('../../scripts/grain-youtube-mirror.mjs');
eq(yt.parseDailyBudget('١٤'), 14, 'JS daily budget Arabic');
eq(yt.parseDailyBudget('１４'), 14, 'JS daily budget fullwidth');
eq(yt.parseProcessTimeoutMs('٣٠'), 30 * 60_000, 'JS timeout Arabic');
ok(yt.describeYouTubeError({ code: '٤٠٣' }).includes('status=403'), 'JS yt error status Arabic');

// (11) Python parity pins (behaviour in python suite)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('def _usable_tg_id41'), 'py usable tg id helper');
ok(!/tg\.get\("summaryMessageId"\)/.test(pySrc.replace(/_(?:usable_tg_id41|tg_id_int41)\(tg\.get\("summaryMessageId"\)\)/g, '')),
  'py summaryMessageId shape-aware everywhere');
ok(!/int\(channel_id\)/.test(pySrc), 'py channel int shape-aware');

// (12) firebase opSeq / chunkIndex / connectivity
mem.set('gluck_cloud_op_seq_v2_uid1_dev1', '٤١');
const fb: any = await import('../services/firebaseWorkspaceSync');
eq(fb.nextDeviceOperationMetadata('uid1', 'dev1', now).opSeq, 42, 'firebase stored opSeq Arabic');
const orchSrc = src('../services/sync/syncOrchestrator.ts');
ok(!/const chunkIdx = Number\(params\.chunkIndex\)/.test(orchSrc), 'page-image chunkIndex shape-aware');
const connSrc = src('../services/sync/connectivityEngine.ts');
ok(!/status\.connected === true/.test(connSrc), 'connectivity connected variant-aware');

console.log(`review23Round41GrainSync20261221: ${n} checks passed`);
