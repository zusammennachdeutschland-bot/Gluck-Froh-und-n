import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R39 Grain/Zoom/sync/OTA/storage — NEW beyond R38:
 * (1) integrationSyncState bool only knew true/false strings + num()
 *     dropped ISO stamps: connected:'لا'+tombstone lost the disconnect
 *     (identity resurrects), connected:'نعم'/1 read unknown.
 * (2) deltaBuilder merge: hasAuthoritativeTombstones:'نعم' dropped,
 *     applied/deferred ids padded never matched, syncEvent padded id
 *     duplicated, purged type variants duplicated; build peerHas-
 *     CompletedExchange:'نعم' claimed no authority.
 * (3) grain removed-library `at` Number() only: ISO/seconds/{seconds}/
 *     Arabic stamps read 0/tiny — restore lost LWW to older removal.
 * (4) grain save-meta verbatim: enabled/connected/hasToken 'false'
 *     stored truthy; disconnect body disconnected:'false' claimed
 *     vault cleared (token remains).
 * (5) zoom save-meta Boolean(): connected/vaultCleared 'false' true,
 *     planType ' Basic '/fullwidth lost, maxMeetingMinutes '٤٠' and
 *     lastTestedAt epoch/{seconds} dropped; status hasCredentials:
 *     'false' connected; connect saved:'false' / test connected:'false'
 *     false success.
 * (6) OTA rollback version raw: counted attempt ' ABC123 ' recounted
 *     (good bundle deleted), prev variant reset cap (crashing bundle
 *     re-offered), pending=running variant counted; pending record
 *     padded id/version + Arabic sizeBytes + builtAt epoch dropped;
 *     pickReady downloaded epoch/fullwidth sorted oldest (stale parks).
 * (7) syncMigration peer flags raw: requiresRePairing:'false' legacy,
 *     hasStoredAuthToken:'false' claimed token / 'نعم' tokenless,
 *     legacyMigratedFrom ' p2p ' not P2P, dedupe stamp ISO/seconds
 *     picked stale peer, deviceId padded kept.
 * (8) calendar meta: status 'متصل' disconnected, padded email/calendar
 *     id kept, lastVerifiedAtIso epoch/{seconds} dropped.
 * (9) grainRecordingStatus hasAiSummary/teacherEdited 'false' true,
 *     pendingUpdatedExtraction:'نعم' false.
 * (10) JS mirror: fresh-uploading marker only uploadStartedAt (seeded
 *     updatedAt-only double-uploaded); isCompleteMirror whitespace
 *     videoId/url counted complete (never re-uploads, no video).
 * (11) Python blockedUntil/uploading updatedAt epoch/{seconds}/
 *     fullwidth raised ValueError -> retry while blocked / duplicate
 *     upload (behaviour in scripts/test_telegram_mirror.py R39 class).
 * (12) zoom cleanup selectBlocking: meeting/entry id padded missed,
 *     isLive:'false' blocked, status ' Skipped-Live ' missed.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round39GrainSync20261221.test.ts */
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

// (8) calendar first: module reads persisted meta at import
mem.set('glueck_google_calendar_connection_meta_v1', JSON.stringify({
  status: 'متصل', accountEmail: '  Teacher@Example.com ', calendarId: ' cal-1 ',
  calendarSummary: ' Main ', scopeVerified: 'نعم',
  lastVerifiedAtIso: { seconds: Math.floor(now / 1000) } }));
const cal: any = await import('../services/calendarSyncService');
const calState = cal.getGoogleCalendarConnectionState();
eq(calState.status, 'needs_verification', 'calendar متصل downgrades to needs_verification');
eq(calState.accountEmail, 'Teacher@Example.com', 'calendar email trimmed');
eq(calState.calendarId, 'cal-1', 'calendar id trimmed');
eq(calState.scopeVerified, true, 'calendar scopeVerified نعم');
ok(typeof calState.lastVerifiedAtIso === 'string' && calState.lastVerifiedAtIso.startsWith('20'),
  'calendar lastVerifiedAt {seconds} normalized to ISO');

// (1) integration sync sanitizer parity
const integ: any = await import('../services/integrationSyncState');
const disc = integ.sanitizeIntegrationSyncState({ zoom: {
  connected: 'لا', hasCredentials: 'لا', maskedAccountId: 'abc••••••••wxyz',
  hostEmail: 'h@example.com', disconnectedAt: iso(now), updatedAt: iso(now) } });
eq(disc?.zoom?.connected, false, 'integration disconnect لا kept');
eq(disc?.zoom?.hasCredentials, false, 'integration tombstone creds cleared');
eq(disc?.zoom?.hostEmail, undefined, 'integration tombstone identity cleared');
ok(disc?.zoom?.disconnectedAt > now - 5000, 'integration disconnectedAt ISO parsed');
const conn = integ.sanitizeIntegrationSyncState({
  grain: { enabled: 'نعم', connected: 1, hasToken: '١', updatedAt: String(now) },
  zoom: { connected: 'ｔｒｕｅ', hasCredentials: 'yes', planType: ' Ｂａｓｉｃ ', updatedAt: now },
  googleCalendar: { connected: 'نعم', autoCloudSyncEnabled: 'لا', updatedAt: { seconds: Math.floor(now / 1000) } } });
eq(conn?.grain?.enabled, true, 'integration grain enabled نعم');
eq(conn?.grain?.connected, true, 'integration grain connected 1');
eq(conn?.grain?.hasToken, true, 'integration grain hasToken ١');
eq(conn?.zoom?.connected, true, 'integration zoom connected fullwidth');
eq(conn?.zoom?.planType, 'basic', 'integration planType fullwidth basic');
eq(conn?.googleCalendar?.connected, true, 'integration calendar connected نعم');
eq(conn?.googleCalendar?.autoCloudSyncEnabled, false, 'integration autoCloud لا off');

// (2) delta merge/build parity
const delta: any = await import('../services/sync/deltaBuilder');
const merged = delta.mergeResponseDeltas([
  { records: {}, hasAuthoritativeTombstones: 'نعم', appliedEventIds: [' e1 ', 'e1'],
    deferredRecordIds: [' r1 '], syncEvents: [{ id: ' ev1 ', type: 'lesson_updated' }],
    purgedRecords: [{ id: 'p1', type: ' Lesson ', purgedAt: now }] },
  { records: {}, hasAuthoritativeTombstones: 'false', appliedEventIds: ['e2'],
    syncEvents: [{ id: 'ev1', type: 'lesson_updated' }],
    purgedRecords: [{ id: 'p1', type: 'lesson', purgedAt: now - 1000 }] }]);
eq(merged.hasAuthoritativeTombstones, true, 'delta authoritative نعم kept');
eq(merged.appliedEventIds.join(','), 'e1,e2', 'delta applied ids trimmed+deduped');
eq(merged.deferredRecordIds.join(','), 'r1', 'delta deferred ids trimmed');
eq(merged.syncEvents.length, 1, 'delta syncEvent padded id deduped');
eq(merged.syncEvents[0].id, 'ev1', 'delta syncEvent id trimmed');
eq(merged.purgedRecords.length, 1, 'delta purged type variant deduped');
const built = delta.buildOutboundDelta('peer1', {}, {}, { id: 'dev1', name: 'PC' },
  { peerHasCompletedExchange: 'نعم' });
eq(built.hasAuthoritativeTombstones, true, 'delta peerHasCompletedExchange نعم authority');
const builtNo = delta.buildOutboundDelta('peer1', {}, {}, { id: 'dev1', name: 'PC' },
  { peerHasCompletedExchange: 'لا' });
eq(builtNo.hasAuthoritativeTombstones, false, 'delta peerHasCompletedExchange لا no authority');

// (3) grain removed-library stamp shapes
const grain: any = await import('../services/grainService');
mem.set('glueck_grain_removed_library_ids_v1', JSON.stringify({
  a: { removed: true, at: iso(now) },
  b: { removed: 'نعم', at: Math.floor(now / 1000) },
  c: { removed: true, at: { seconds: Math.floor(now / 1000) } },
  d: { removed: true, at: String(now).replace(/\d/g, (ch) => '٠١٢٣٤٥٦٧٨٩'[Number(ch)]) } }));
const removedState = grain.loadGrainRemovedLibraryState();
for (const id of ['a', 'b', 'c', 'd'])
  ok(removedState[id]?.at > now - 5000, `removed-library at shape ${id} parsed`);
mem.set('glueck_grain_removed_library_ids_v1', JSON.stringify([123, ' r9 ']));
eq(grain.loadRemovedGrainLibraryIds().join(','), '123,r9', 'removed-library numeric id kept');
// restore with ISO stamp beats older removal via apply
mem.set('glueck_grain_removed_library_ids_v1', JSON.stringify({ x: { removed: true, at: now - 60_000 } }));
eq(grain.applyGrainRemovedLibraryState({ x: { removed: false, at: iso(now) } } as any), true,
  'removed-library ISO restore applies');
eq(grain.loadRemovedGrainLibraryIds().includes('x'), false, 'removed-library ISO restore wins');

// (4) grain save-meta variants + disconnect pin
const savedMeta = grain.saveGrainIntegrationMeta({
  enabled: 'false', connected: 'لا', hasToken: 0, secureStorageAvailable: 'false',
  lastSuccessfulSyncAt: Math.floor(now / 1000), lastProbeRecordingsCount: '٤٢' } as any);
eq(savedMeta.enabled, false, 'grain save enabled false-string off');
eq(savedMeta.connected, false, 'grain save connected لا off');
eq(savedMeta.hasToken, false, 'grain save hasToken 0 off');
eq(savedMeta.secureStorageAvailable, false, 'grain save secureStorage false-string off');
ok(typeof savedMeta.lastSuccessfulSyncAt === 'string', 'grain save sync stamp seconds -> ISO');
eq(savedMeta.lastProbeRecordingsCount, 42, 'grain save probe count Arabic');
const savedMeta2 = grain.saveGrainIntegrationMeta({ enabled: 'نعم', connected: 'true', hasToken: 1 } as any);
eq(savedMeta2.enabled, true, 'grain save enabled نعم on');
eq(savedMeta2.connected, true, 'grain save connected true-string on');
const grainSrc = readFileSync(new URL('../services/grainService.ts', import.meta.url), 'utf8');
ok(!/body\?\.disconnected !== false/.test(grainSrc), 'grain disconnect variant-aware');
ok(!/Boolean\(st\?\.hasToken\)|Boolean\(data\?\.hasToken\)|Boolean\(saved\?\.hasToken\)/.test(grainSrc),
  'grain status/save hasToken variant-aware');

// (5) zoom save-meta + status/connect/test false-success
const zoom: any = await import('../services/zoomService');
const zm = zoom.saveZoomUiMeta({ connected: 'false', hasCredentials: 'لا', isBasicPlan: 'نعم',
  vaultCleared: 'false', planType: ' Ｂａｓｉｃ ', maxMeetingMinutes: '٤٠',
  lastTestedAt: Math.floor(now / 1000), lastMigrationAt: { seconds: Math.floor(now / 1000) } } as any);
eq(zm.connected, false, 'zoom save connected false-string off');
eq(zm.hasCredentials, false, 'zoom save hasCredentials لا off');
eq(zm.isBasicPlan, true, 'zoom save isBasicPlan نعم on');
eq(zm.vaultCleared, false, 'zoom save vaultCleared false-string off');
eq(zm.planType, 'basic', 'zoom save planType fullwidth basic');
eq(zm.maxMeetingMinutes, 40, 'zoom save maxMinutes Arabic');
ok(typeof zm.lastTestedAt === 'string' && zm.lastTestedAt.startsWith('20'), 'zoom save lastTestedAt seconds -> ISO');
ok(typeof zm.lastMigrationAt === 'string' && zm.lastMigrationAt.startsWith('20'), 'zoom save lastMigrationAt {seconds} -> ISO');
const proxyReply = (data: any) => async () => ({ ok: true, status: 200,
  json: async () => data, headers: { get: () => null } });
zoom.saveZoomUiMeta({ connected: true, lastTestedAt: iso(now) });
zoom.__setZoomProxyFetchForTesting(proxyReply({ hasCredentials: 'false', isBasicPlan: 'لا', maxMeetingMinutes: '٤٠' }));
const zStatus = await zoom.getZoomConnectionStatus();
eq(zStatus.hasCredentials, false, 'zoom status hasCredentials false-string off');
eq(zStatus.connected, false, 'zoom status not connected without creds');
eq(zStatus.maxMeetingMinutes, 40, 'zoom status maxMinutes Arabic');
zoom.__setZoomProxyFetchForTesting(proxyReply({ saved: 'false', error: 'nope' }));
const zConn = await zoom.connectZoomAccount({ accountId: 'acc123', clientId: 'cid123', clientSecret: 'secret123' });
eq(zConn.ok, false, 'zoom connect saved false-string not success');
eq(zConn.state.connected, false, 'zoom connect saved false-string disconnected');
zoom.__setZoomProxyFetchForTesting(proxyReply({ connected: 'false', error: 'bad creds' }));
const zTest = await zoom.testZoomConnection();
eq(zTest.ok, false, 'zoom test connected false-string not success');
zoom.__setZoomProxyFetchForTesting(null);

// (6) OTA rollback/pending/downloaded shapes
const ota: any = await import('../shared/otaUpdate');
eq(ota.shouldCountOtaRollback({ version: ' ABC123 ', id: 'b1', counted: true }, 'abc123'), false,
  'ota counted attempt variant not recounted');
eq(ota.shouldCountOtaRollback({ version: 'abc123', id: 'b1', counted: 'نعم' }, ' ABC123 '), false,
  'ota counted نعم variant not recounted');
const rb = ota.nextOtaRollbackState({ version: ' ABC123 ', count: '١' }, 'abc123', 'running1');
eq(rb.failedVersion, 'abc123', 'ota rollback prev variant+Arabic count reaches cap');
const rbRunning = ota.nextOtaRollbackState(null, ' ABC123 ', 'abc123');
eq(rbRunning.rolledBack, false, 'ota pending variant = running no rollback');
const pick = ota.pickReadyBundleFromDevice([
  { id: 'old', version: 'aaa111', status: 'pending', downloaded: iso(now - 3600_000) },
  { id: 'new', version: 'bbb222', status: 'pending', downloaded: Math.floor(now / 1000) }], 'running1');
eq(pick?.id, 'new', 'ota downloaded epoch-seconds sorts newest');
const pickFw = ota.pickReadyBundleFromDevice([
  { id: 'old', version: 'aaa111', status: 'pending', downloaded: iso(now - 3600_000) },
  { id: 'new', version: 'bbb222', status: 'pending',
    downloaded: iso(now).replace(/[0-9]/g, (ch) => String.fromCharCode(0xff10 + Number(ch))) }], 'running1');
eq(pickFw?.id, 'new', 'ota downloaded fullwidth sorts newest');
mem.set('dl_ota_ready_bundle', JSON.stringify({ id: ' b9 ', version: ' ZZZ999 ',
  sizeBytes: '٥٠٠٠', builtAt: Math.floor(now / 1000) }));
const pending = ota.getPendingOta();
eq(pending?.id, 'b9', 'ota pending id trimmed');
eq(pending?.version, 'zzz999', 'ota pending version canonical');
eq(pending?.sizeBytes, 5000, 'ota pending sizeBytes Arabic');
ok(typeof pending?.builtAt === 'string' && pending.builtAt.startsWith('20'), 'ota pending builtAt epoch -> ISO');
eq(pending?.verified, true, 'ota pending legacy builtAt epoch verified');

// (7) syncMigration peer flags/stamps/ids
const mig: any = await import('../services/sync/syncMigration');
const peer = (over: any) => ({ deviceId: 'dev1', deviceName: 'Phone', lastKnownIp: 'P2P (WebRTC)',
  port: 0, pairingToken: 'tok123', ...over });
eq(mig.isLegacyLanOnlyPeer(peer({ requiresRePairing: 'false' })), false, 'peer requiresRePairing false-string P2P');
eq(mig.isLegacyLanOnlyPeer(peer({ requiresRePairing: 'نعم' })), true, 'peer requiresRePairing نعم legacy');
eq(mig.isLegacyLanOnlyPeer(peer({ lastKnownIp: ' p2p ' })), false, 'peer ip padded p2p');
const sanitized = mig.sanitizeSyncStateForStorage({ pairedPeers: [
  peer({ deviceId: ' devA ', pairingToken: undefined, hasStoredAuthToken: 'false' }),
  peer({ deviceId: 'devB', pairingToken: undefined, hasStoredAuthToken: 'نعم' })] });
eq(sanitized.pairedPeers[0].deviceId, 'devA', 'peer deviceId trimmed');
eq(sanitized.pairedPeers[0].hasStoredAuthToken, false, 'peer hasStoredAuthToken false-string off');
eq(sanitized.pairedPeers[1].hasStoredAuthToken, true, 'peer hasStoredAuthToken نعم on');
const migrated = mig.migrateLegacyPeerRecords({ pairedPeers: [
  peer({ deviceId: 'devC', pairingToken: undefined, hasStoredAuthToken: 'نعم', requiresRePairing: 'false' }),
  peer({ deviceId: 'devD', lastKnownIp: '', legacyMigratedFrom: ' p2p ', requiresRePairing: 'لا' })] });
const mc = migrated.migratedState.pairedPeers.find((p: any) => p.deviceId === 'devC');
eq(mc?.requiresRePairing ?? false, false, 'migrate token نعم + repair لا stays paired');
const md = migrated.migratedState.pairedPeers.find((p: any) => p.deviceId === 'devD');
eq(md?.lastKnownIp, 'P2P (WebRTC)', 'migrate legacyMigratedFrom padded p2p restored');
const deduped = mig.sanitizeSyncStateForStorage({ pairedPeers: [
  peer({ deviceId: 'devE', deviceName: 'newer', lastSyncedTimestamp: iso(now) }),
  peer({ deviceId: ' devE ', deviceName: 'older', lastSyncedTimestamp: now - 3600_000 })] });
eq(deduped.pairedPeers.length, 1, 'peer dedupe padded id one row');
eq(deduped.pairedPeers[0].deviceName, 'newer', 'peer dedupe ISO stamp wins');

// (9) grainRecordingStatus raw flags
const grs: any = await import('../services/grainRecordingStatus');
const entries = grs.buildGrainLibraryEntries({
  recordings: [{ id: 'r1', title: 'Klasse 5', startDatetime: iso(now - 3600_000),
    recordingUrl: 'https://grain.com/share/recording/abc', matchStatus: 'already_linked',
    confirmedLessonId: ' l1 ', hasAiSummary: 'false' }],
  lessons: [{ id: 'l1', groupId: 'g1', status: 'completed', date: iso(now - 3600_000).slice(0, 10),
    grainMeta: { recordingId: 'r1', extractedLessonContent: {
      teacherEdited: 'false', pendingUpdatedExtraction: 'نعم', themaDerStunde: 'Wohnen' } } }],
  groups: [{ id: 'g1', name: 'Klasse 5' }], mergeParts: false });
eq(entries.length, 1, 'library entry built');
eq(entries[0].grain.aiNotesAvailable, false, 'hasAiSummary false-string no AI notes');
eq(entries[0].segments[0].hasAiNotes, false, 'segment hasAiSummary false-string off');
eq(entries[0].extraction.teacherEdited, false, 'teacherEdited false-string off');
eq(entries[0].extraction.hasPendingUpdatedExtraction, true, 'pendingUpdatedExtraction نعم on');

// (10) JS mirror marker/complete shapes
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
eq(common.isFreshUploadingMarker({ status: 'uploading', updatedAt: iso(now - 60_000) }, now), true,
  'JS fresh marker updatedAt-only');
eq(common.isFreshUploadingMarker({ status: 'جاري الرفع', updatedAt: Math.floor((now - 60_000) / 1000) }, now), true,
  'JS fresh marker Arabic status + epoch updatedAt');
eq(common.isFreshUploadingMarker({ status: 'uploading', updatedAt: iso(now - 3600_000) }, now), false,
  'JS stale marker updatedAt old');
const ytMirror: any = await import('../../scripts/grain-youtube-mirror.mjs');
eq(ytMirror.isCompleteMirror({ providers: { youtube: { status: 'complete', videoId: '   ', url: '  ' } } }), false,
  'YT whitespace videoId/url not complete');
eq(ytMirror.isCompleteMirror({ status: 'complete', youtubeVideoId: '   ' }), false,
  'YT legacy whitespace videoId not complete');
eq(ytMirror.isCompleteMirror({ providers: { youtube: { status: 'complete', videoId: ' abcdefghijk ' } } }), true,
  'YT padded real videoId complete');

// (11) Python parity pins (behaviour in python suite)
const pySrc = readFileSync(new URL('../../scripts/telegram-mirror.py', import.meta.url), 'utf8');
ok(pySrc.includes('def _mirror_stamp_ms'), 'py mirror stamp helper exists');
ok(!/datetime\.fromisoformat\(str\(tg\["blockedUntil"\]\)/.test(pySrc), 'py blockedUntil shape-aware');
ok(!/datetime\.fromisoformat\(str\(updated\)/.test(pySrc), 'py uploading updatedAt shape-aware');

// (12) zoom cleanup blocking selection shapes
const cleanup: any = await import('../services/zoomCalendarCleanupRebuildService');
const blocking = cleanup.selectBlockingRemainingZoomMeetings(
  [{ id: ' m1 ', isLive: 'نعم' }, { id: 'm2', isLive: 'false' }, { id: 'm3', isLive: true }],
  [{ meetingId: 'm1', status: ' Skipped-Live ', isLive: 'false', associatedGroupId: 'g1' },
   { meetingId: ' m2 ', status: 'skipped_live', isLive: 'لا', associatedGroupId: 'g1' },
   { meetingId: 'm3', status: 'planned' }]);
eq(blocking.map((m: any) => String(m.id).trim()).join(','), 'm1,m3',
  'cleanup blocking padded ids/status, isLive variants');

console.log(`review23Round39GrainSync20261221: ${n} checks passed`);
