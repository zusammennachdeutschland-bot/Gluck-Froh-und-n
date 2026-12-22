import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R45 Grain/Zoom/sync/OTA/storage — NEW beyond R44:
 * (1) grain library: numeric zoomMeetingId crashed build, Arabic id
 *     missed, matchTier/matchedFromHistory variants, mergeParts
 *     'false' merged, Arabic scheduled duration hid pending part2,
 *     stats/filter lifecycle+segmentCount variants.
 * (2) zoom standardizer: Arabic-digit id/topic, weekday '01', time
 *     مساءً/p.m., offline-reconcile ' Online ' minted offline session,
 *     resolve weekday/group/isOnline shapes, record basic/duration.
 * (3) QR pairing create: Arabic PIN stripped to empty, version/ts
 *     shapes raw, expiry shapes expired, GLUECK:// rejected, svg size.
 * (4) connectivity/auto-sync/discovery: protocol/host variants,
 *     'false' setters, Arabic count, manual-trigger variants,
 *     numeric peer id crashed force-sync, numeric discovery id.
 * (5) OTA: throttle/stage shapes, padded checksum, Arabic builtAt,
 *     source ' Vercel ', padded bundle URL, cache-bust/timeout/error.
 * (6) storage: heavy-key variants mirrored, quota string/Arabic,
 *     savedInPrimary 'false' deleted sole copy, diagnostics leaked
 *     colon/JSON/object secrets; Dexie error-name variants.
 * (7) grain card cache: numeric recording ids dropped, Arabic nowMs,
 *     entry-to-draft stamp/source/recordingId shapes.
 * (8) sync history: Arabic status read success, numeric peer/id,
 *     legacy null row crashed load, trigger object reached UI.
 * (9) mirror JS: whitespace/numeric videoId artifact, reason variant,
 *     sanitize colon/JSON secrets, playlist-mode fullwidth, budget.
 * (10) Python: slug Arabic-digit collision, German/PM slot, caption
 *     duration/part shapes, providers-list crash, name folding.
 * (11) benchmark grade + OTA-ready fallback case/tatweel shapes.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round45GrainSync20261221.test.ts */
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
const ar = (s: string) => s.replace(/\d/g, (ch) => '٠١٢٣٤٥٦٧٨٩'[Number(ch)]);
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// (1) grain library shapes
const gl: any = await import('../services/grainRecordingStatus');
const rec = (over: any = {}) => ({ id: 'r1', title: 'Monday - 19:00 - G',
  startDatetime: new Date(now - 3600_000).toISOString(),
  recordingUrl: 'https://grain.com/x', matchStatus: 'automatically_matched',
  durationMinutes: 40, participantNames: 'Solo Name', ...over });
const lesson = { id: 'l1', groupId: 'g1', status: 'scheduled', durationMinutes: ar('60') };
const entries = gl.buildGrainLibraryEntries({ recordings: [rec({
  zoomMeetingId: 12345678901, matchTier: ' Zoom-Meeting-ID ',
  evidence: { matchedFromHistory: 'false' }, confirmedLessonId: ' l1 ' })],
  lessons: [lesson], groups: [{ id: 'g1', name: 'G' }] });
eq(entries[0]?.zoomMeetingId, '12345678901', 'grain numeric zoom id no crash');
eq(entries[0]?.recognition?.source, 'active_zoom_id', 'grain matchTier variant + history false');
eq(entries[0]?.lifecycleStatus, 'pending_part2', 'grain Arabic scheduled duration pending part2');
eq(entries[0]?.participantNames?.length, 1, 'grain participant string not chars');
const arEntries = gl.buildGrainLibraryEntries({ recordings: [rec({ zoomMeetingId: ar('12345678901') })],
  lessons: [], groups: [] });
eq(arEntries[0]?.zoomMeetingId, '12345678901', 'grain Arabic zoom id folded');
const p1 = rec({ id: 'p1', detectedPartSlot: 'part1', pairedRecordingId: 'p2', confirmedLessonId: 'l1' });
const p2 = rec({ id: 'p2', detectedPartSlot: 'part2', confirmedLessonId: 'l1',
  startDatetime: new Date(now - 3600_000 + 45 * 60_000).toISOString() });
eq(gl.buildGrainLibraryEntries({ recordings: [p1, p2], lessons: [lesson],
  groups: [{ id: 'g1', name: 'G' }], mergeParts: 'false' }).length, 2,
  "grain mergeParts 'false' keeps separate rows");
const stats = gl.computeGrainLibraryStats([{ segmentCount: '٢',
  lifecycleStatus: ' Lesson-Extraction-Completed ' }]);
eq(stats.completed, 1, 'grain stats lifecycle variant');
eq(stats.twoSegment, 1, 'grain stats Arabic segmentCount');
eq(gl.reconcileGrainSyncCounts(ar('10'), '4').mergedPart2Sessions, 6,
  'grain reconcile Arabic/string counts');
eq(gl.filterGrainLibraryEntries([{ id: 'e1', title: 'T', startDatetime: new Date(now).toISOString(),
  dateYmd: '2026-12-21', lifecycleStatus: ' Review-Required ', segments: [],
  participantNames: [], recognition: { group: { id: ' g1 ' } } }],
  { statusFilter: ' Review Required ', groupFilter: ' g1 ', dateFilter: ar('2026-12-21') }).length, 1,
  'grain filter status/group/date variants');

// (2) zoom standardizer shapes
const z: any = await import('../services/zoomSessionStandardizer');
eq(z.extractNumericZoomMeetingId(ar('12345678901')), '12345678901', 'zoom Arabic bare id');
eq(z.extractNumericZoomMeetingId(`https://zoom.us/j/${ar('12345678901')}`), '12345678901',
  'zoom Arabic url id');
eq(z.extractNumericZoomMeetingId(`https://zoom.us/?confno=${ar('12345678901')}`), '12345678901',
  'zoom Arabic confno');
eq(z.parseStandardizedZoomTopic(`Monday - ${ar('19:00')} - Grade 8`)?.startTime, '19:00',
  'zoom topic Arabic time');
eq(z.normalizeWeekdayIndex('01'), 1, "zoom weekday '01'");
eq(z.normalizeWeekdayIndex(true), -1, 'zoom weekday bool invalid');
eq(z.normalize24HourTime('7:30 مساءً', ''), '19:30', 'zoom time مساءً');
eq(z.normalize24HourTime('7:30 p.m.', ''), '19:30', 'zoom time p.m.');
eq(z.normalize24HourTime('7:30 صباحاً', ''), '07:30', 'zoom time صباحاً');
const offlineRec = z.reconcileOfflineGroupsWeeklySessions({ groups: [{ id: 'g1', name: 'G',
  type: ' Online ', scheduleSlots: [{ day: 'Monday', time: '19:00' }] }], existingSessions: [] });
eq(offlineRec.sessions.length, 0, "zoom offline reconcile skips ' Online ' group");
const sess = { id: 's1', groupId: 'g1', weekday: ar('1'), startTime: '19:00',
  sessionMode: 'online', meetingSource: 'zoom_api', syncState: 'synced',
  zoomMeetingId: ar('12345678901'), zoomJoinUrl: 'https://zoom.us/j/12345678901',
  updatedAt: ar(String(now)) };
eq(z.resolveActiveWeeklySessionForLesson({ groupId: ' g1 ', targetDay: 'Monday',
  targetTime: '19:00', groupWeeklySessions: [sess] })?.id, 's1',
  'zoom resolve Arabic weekday + padded group');
eq(z.resolveCanonicalZoomLinkStatus({ isOnline: 'false', group: { id: 'g1', type: 'online' },
  groupWeeklySessions: [sess] }).status, 'offline', "zoom isOnline 'false' honoured");
const zmr = z.buildZoomMeetingRecordFromSession(
  { ...sess, weekday: '1', durationMinutes: ar('60'), standardizedTitle: 'Monday - 19:00 - G' },
  { zoomMeetingId: ` ${ar('12345678901')} `, joinUrl: 'https://zoom.us/j/12345678901?zak=secret&pwd=abc',
    isBasicPlan: 'false', nowMs: ar(String(now)) });
eq(zmr.zoomMeetingId, '12345678901', 'zoom record Arabic meeting id folded');
eq(zmr.planWarning40Min, false, "zoom record isBasicPlan 'false'");
eq(zmr.durationMinutes, 60, 'zoom record Arabic duration');
ok(!String(zmr.joinUrl).includes('zak='), 'zoom record joinUrl zak stripped');
eq(zmr.updatedAt, now, 'zoom record Arabic nowMs');

// (3) QR pairing shapes
const qr: any = await import('../services/sync/qrCodeService');
const payload = JSON.parse(qr.createPairingPayload(' dev ', ' Name ', ar('123456'), '٢', ar(String(now))));
eq(payload.pin, '123456', 'qr create Arabic PIN folded not stripped');
eq(payload.v, 2, 'qr create Arabic version');
eq(payload.ts, now, 'qr create Arabic issuedAt');
eq(qr.isPairingTimestampExpired(ar(String(now)), ar('600000'), String(now)), false,
  'qr expiry Arabic/string shapes');
eq(qr.parsePairingPayload(`GLUECK://pair?pin=123456&ts=${now}`).valid, true,
  'qr GLUECK scheme case');
ok(qr.generateQrSvg('x', ar('300')).includes('viewBox="0 0 300 300"'), 'qr svg Arabic size');

// (4) connectivity / auto-sync / discovery shapes
const conn: any = await import('../services/sync/connectivityEngine');
eq(conn.isLocalBundleOrigin(' Capacitor: ', 'localhost'), true, 'conn protocol variant');
eq(conn.isLocalBundleOrigin('https:', ar('127.0.0.1')), true, 'conn Arabic loopback');
eq(conn.isLocalBundleOrigin('https:', 'ｌｏｃａｌｈｏｓｔ'), true, 'conn fullwidth localhost');
conn.connectivityEngine.setBrokerStatus('false', ' id_in_use ');
eq(conn.connectivityEngine.getDetails().brokerConnected, false, "conn broker 'false'");
eq(conn.connectivityEngine.getStatusSummary().code, 'id_in_use', 'conn error code variant');
conn.connectivityEngine.setSyncing('false'); conn.connectivityEngine.setPeersReady('نعم');
eq(conn.connectivityEngine.getDetails().isSyncing, false, "conn syncing 'false'");
eq(conn.connectivityEngine.getDetails().hasPeersReady, true, "conn peersReady 'نعم'");
conn.connectivityEngine.setDiscoveredCount(ar('3'));
eq(conn.connectivityEngine.getDetails().discoveredCount, 3, 'conn Arabic discovered count');
const auto: any = await import('../services/sync/autoSyncEngine');
eq(auto.isManualSyncTrigger(' manual sync '), true, 'auto manual trigger padded');
eq(auto.isManualSyncTrigger('MANUAL_SYNC'), true, 'auto manual trigger token');
const forced = await auto.runForceFullSyncForPeers([123, ' peer ', 'peer'],
  async () => ({ success: true }));
eq(forced.syncedPeerIds.join(','), '123,peer', 'auto numeric peer id no crash deduped');
const failedForced = await auto.runForceFullSyncForPeers(['p9'],
  async () => ({ status: ' Failed ' }));
eq(failedForced.failures.length, 1, 'auto status-failed counted failure');
const disc: any = await import('../services/sync/discoveryService');
ok(disc.resolvePeerP2pTarget({ deviceId: 12345, lastKnownIp: ' P2P ', port: '٠' })?.includes('12345'),
  'discovery numeric device id');

// (5) OTA shapes
const ota: any = await import('../shared/otaUpdate');
eq(ota.shouldThrottleOtaCheck('false', ar(String(now - 1000)), String(now)), true,
  'ota throttle shapes');
eq(ota.shouldThrottleOtaCheck('نعم', now - 1000, now), false, "ota manual 'نعم'");
eq(ota.otaProgressStage(ar('80')), 'unpacking', 'ota stage Arabic percent');
eq(ota.isOtaManifestShapeValid({ version: 'abc123', checksum: ` ${'a'.repeat(64)} ` }), true,
  'ota manifest padded checksum');
eq(ota.parseOtaBuiltAt(ar(new Date(now).toISOString())), now,
  'ota builtAt Arabic digits');
eq(ota.isOtaDowngrade({ version: 'x' }, ' Vercel ', null), true, 'ota source variant');
eq(ota.isValidOtaBundleUrl(
  ' https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/bundle-abc.zip '),
  true, 'ota bundle url padded');
ok(ota.otaManifestCacheBustUrl('https://x/m.json', ar(String(now))).includes(`t=${now}`),
  'ota cache-bust Arabic now');
eq(ota.isOtaChecksumError({ code: 'checksum_mismatch' }), true, 'ota checksum error code');
eq(ota.isOtaWifiLostError(new Error('OTA WIFI LOST DURING DOWNLOAD')), true,
  'ota wifi error case');
const otaSrc = src('../shared/otaUpdate.ts');
ok(!/Number\.isFinite\(ms\) && ms > 0 \? Math\.min\(ms/.test(otaSrc),
  'ota timeout ms shape-aware');

// (6) storage shapes
const stor: any = await import('../services/storageService');
eq(stor.isHeavyStorageKey(' dl_local_backup_data '), true, 'storage heavy padded key');
eq(stor.isHeavyStorageKey('DL_AUTO_BACKUP_SNAPSHOT_x'), true, 'storage heavy case key');
eq(stor.isQuotaExceededError('QuotaExceededError'), true, 'storage quota string error');
eq(stor.isQuotaExceededError({ message: 'مساحة التخزين ممتلئة' }), true,
  'storage quota Arabic message');
eq(stor.isQuotaExceededError({ message: 'ｑｕｏｔａ exceeded' }), true,
  'storage quota fullwidth message');
mem.set('dl_local_backup_data', 'sole-copy');
stor.safeLocalStorageSetItem('dl_local_backup_data', 'new', 'false');
eq(mem.get('dl_local_backup_data'), 'sole-copy',
  "storage savedInPrimary 'false' keeps sole copy");
stor.__resetStoragePersistenceDiagnosticsForTesting();
stor.recordStoragePersistenceFailure('k token=abc12345',
  { message: 'password: hunter2 api key: xyz123 {"token":"tok12345"}' }, 'ctx secret=zzz12345');
const diag = stor.getStoragePersistenceDiagnostics()[0];
ok(!JSON.stringify(diag).includes('abc12345') && !JSON.stringify(diag).includes('hunter2')
  && !JSON.stringify(diag).includes('xyz123') && !JSON.stringify(diag).includes('tok12345')
  && !JSON.stringify(diag).includes('zzz12345'), 'storage diagnostics secrets redacted');
const dexSrc = src('../services/dexieCacheDb.ts');
ok(!/name === 'VersionError'/.test(dexSrc), 'dexie error name variant-aware');

// (7) grain card cache shapes
const card: any = await import('../services/grainCardCache');
card.__resetGrainCardCacheMemoryForTesting();
const put = card.putCachedGrainCard({ lessonId: ' l1 ', recordingIds: [123, 456],
  draft: { recordingId: 123, source: ' Transcript-Analysis ',
    composedSummary: { title: 't', explainedAr: 'e', titlesDe: ['Die Schule'],
      homeworkOptionsAr: [] } }, complete: 'نعم', nowMs: ar(String(now)) });
eq(put?.recordingIds?.join(','), '123,456', 'card numeric recording ids kept');
eq(card.getCachedGrainCard('l1', ['123', '456'], now)?.complete, true,
  "card complete 'نعم' + Arabic nowMs");
const draft = card.grainCardCacheEntryToDraft({ primaryRecordingId: 123,
  cachedAtMs: ar(String(now)), source: ' Transcript-Analysis ', explainedAr: 'e',
  title: 't', titlesDe: [], homeworkOptionsAr: [] });
eq(draft.recordingId, '123', 'card draft numeric recording id');
eq(draft.source, 'transcript_analysis', 'card draft source variant');
eq(draft.generatedAt, new Date(now).toISOString(), 'card draft Arabic cachedAt');

// (8) sync history shapes (source pins: singleton + storage)
const histSrc = src('../services/sync/syncHistoryService.ts');
ok(!/t === 'failed' \|\| t === 'partial'/.test(histSrc), 'history Arabic status');
ok(histSrc.includes('histId45'), 'history numeric id/peer + legacy guard');

// (9) mirror JS shapes
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
eq(common.hasMirrorProviderArtifact({ providers: { youtube: { videoId: '  ' } } }), false,
  'mirror whitespace videoId no artifact');
eq(common.hasMirrorProviderArtifact({ providers: { youtube: { videoId: 123 } } }), true,
  'mirror numeric videoId artifact');
const sanitized = common.sanitizeLogText(
  'password: hunter2 api_key: xyz123 {"token":"tok12345"} Bearer: bear12345');
ok(!sanitized.includes('hunter2') && !sanitized.includes('xyz123')
  && !sanitized.includes('tok12345') && !sanitized.includes('bear12345'),
  'mirror sanitize colon/JSON secrets');
const yt: any = await import('../../scripts/grain-youtube-mirror.mjs');
eq(yt.isCompleteMirror({ providers: { youtube: { status: 'complete', videoId: 123 } } }), true,
  'yt complete numeric videoId');
eq(yt.resolvePlaylistMode('ｇｒｏｕｐ'), 'group', 'yt playlist mode fullwidth');
eq(yt.dailyBudgetRemaining({ usedToday: ar('3'), budget: '10' }), 7,
  'yt budget Arabic/string shapes');
const ytSrc = src('../../scripts/grain-youtube-mirror.mjs');
ok(!/entry\.reason !== 'nonstandard-title'/.test(ytSrc), 'yt ignored reason variant');
ok(!/typeof entry\.videoId === 'string' && !!entry\.videoId/.test(ytSrc),
  'yt artifact videoId shape-aware');

// (10) Python parity pins (behaviour in python suite)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('def _fold_name_digits45'), 'py slug/name digit folding');
ok(pySrc.includes('def _slot_weekday45'), 'py German slot weekday');
ok(!/minutes = round\(\(recording\.duration_seconds or 0\) \/ 60\)/.test(pySrc),
  'py caption duration shape-aware');

// (11) benchmark + OTA-ready shapes
const bench: any = await import('../services/sync/benchmarkSync');
eq(bench.gradeSyncBenchmark(ar('10'), '20', 30), 'OPTIMAL', 'bench Arabic/string times');
eq(bench.gradeSyncBenchmark(true, 10, 10), 'DEGRADED', 'bench bool time degraded');
const ready: any = await import('../shared/otaReady');
eq(ready.isOtaErrorFallbackText('something went wrong'), true, 'ota-ready fallback case');
eq(ready.isOtaErrorFallbackText('حــدث خطأ غير متوقع'), true, 'ota-ready fallback tatweel');
eq(ready.isOtaRootReady({ childElementCount: '0', textContent: '',
  querySelector: () => null }), false, 'ota-ready string child count');

console.log(`review23Round45GrainSync20261221: ${n} checks passed`);
