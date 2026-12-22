import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R42 Grain/Zoom/sync/OTA/storage — NEW beyond R41:
 * (1) grain maxPages typeof-number only: '٣'/fullwidth reset to full
 *     cap (quota burn); transcript utterance start/end string/Arabic
 *     dropped (timing lost), bool invented.
 * (2) zoom drift: weeklyDays Arabic/fullwidth unread, remote
 *     duration/type/recurrence type+interval string/Arabic skipped
 *     drift checks (wrong series verified), inspect detail same.
 * (3) zoom weekly-session read-back comparator raw: persisted
 *     weekday/duration Arabic, padded ids/times read unverified.
 * (4) backup-restore revision scan typeof-number: Arabic/string
 *     originRevision + counter ignored (counter rolls back, stale
 *     delta wins after restore).
 * (5) mutation tracker version/revision typeof-number: version '٥'
 *     next mutation stamps 1 (merge order regresses), revision
 *     string falls back.
 * (6) protocol negotiator: version '٢' read LEGACY v1 (settings/
 *     todos stripped), bool legacy too; capabilities padded/case/
 *     fullwidth dropped; findAuthenticatedPeer requiresRePairing
 *     'false' blocked auth; adapt requestFullSync 'false' -> true,
 *     hasAuthoritativeTombstones 'false' passed truthy.
 * (7) sync migration peer port Number(): Arabic -> 0 (LAN peer
 *     re-pair), bool -> port 1; extractTimestamp Arabic/ISO/
 *     {seconds}/epoch-sec createdAt read 0 -> migrated now.
 * (8) orchestrator cancel-event stamps typeof-number: event
 *     ISO/Arabic ignored, newer restored lesson (ISO/Arabic stamp)
 *     cancelled by stale event; page-image manifest sizeBytes
 *     string/Arabic bypassed size cap, width/height dropped,
 *     peer port string -> 0.
 * (9) delta chunk assess: total/index string/Arabic read
 *     inconsistent (chunked exchange always fails); syncClient
 *     fetched/wanted slice raw equality.
 * (10) presence pin lastSeen string/Arabic/ISO ignored (re-pin
 *     window wrong), platform fullwidth dropped; merge settings
 *     revision Arabic -> 1, purge originRevision Arabic ignored,
 *     winner status stamp string/ISO dropped.
 * (11) OTA/APK installer: ready record bytes/versionCode string/
 *     Arabic rejected (redownload), release sizeBytes string
 *     mismatch ignored (truncated APK ready), asset size/name
 *     variants, wifi-only stored 'false '/'لا'/'0' read ON,
 *     connection 'Wi-Fi'/fullwidth read other (blocked on Wi-Fi),
 *     percent/total string, cancelled code padded/lower.
 * (12) Python: accessHash bool/'false' registered bogus hash 1 /
 *     dropped, dialog candidate string id never matched (hash
 *     recovery dead), created id bool.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round42GrainSync20261221.test.ts */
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

// (1) grain maxPages + transcript times
const grain: any = await import('../services/grainService');
eq(grain.resolveGrainSyncMaxPages(false, '٣'), 3, 'grain maxPages Arabic');
eq(grain.resolveGrainSyncMaxPages(false, '３'), 3, 'grain maxPages fullwidth');
eq(grain.resolveGrainSyncMaxPages(false, true), grain.resolveGrainSyncMaxPages(false, undefined),
  'grain maxPages bool default');
const tr = grain.parseGrainTranscriptPayload([
  { speaker: 'A', text: 'hi', start_ms: '١٥٠٠', end_ms: '2500' },
  { speaker: 'B', text: 'yo', start: '٣.٥', end: true }]);
eq(tr.utterances[0]?.startMs, 1500, 'transcript start_ms Arabic');
eq(tr.utterances[0]?.endMs, 2500, 'transcript end_ms string');
eq(tr.utterances[1]?.startMs, 3500, 'transcript start sec Arabic');
eq(tr.utterances[1]?.endMs, undefined, 'transcript end bool not invented');

// (2) zoom drift shapes
const zoom: any = await import('../services/zoomService');
const session: any = { id: 's1', groupId: 'g1', weekday: 1, weekdayName: 'Monday',
  startTime: '17:00', durationMinutes: 60, recurrence: 'weekly',
  standardizedTitle: 'Monday - 17:00 - Group A', timezone: 'Africa/Cairo',
  zoomMeetingId: '12345678901', meetingSource: 'zoom_api' };
const remote: any = { zoomMeetingId: '12345678901', topic: 'Renamed',
  joinUrl: 'https://zoom.us/j/12345678901', type: '٨', duration: '٦٠',
  timezone: 'Africa/Cairo', startTime: '2026-12-07T17:00:00',
  recurrence: { type: '٢', repeatInterval: '١', weeklyDays: '٢' } };
eq(zoom.evaluateRemoteZoomMeetingMatch(session, remote).matchConfidence, 'verified_strong',
  'zoom drift Arabic shapes verified');
const drift = zoom.evaluateRemoteZoomMeetingMatch(session,
  { ...remote, duration: '٤٥', recurrence: { type: '١', repeatInterval: '٢', weeklyDays: '٢' } });
ok(drift.matchConfidence !== 'verified_strong', 'zoom Arabic drift not verified');
ok(drift.reasons.some((r: string) => /Duration mismatch/.test(r)), 'zoom Arabic duration drift seen');
const zoomSrc = src('../services/zoomService.ts');
ok(!/typeof rawRec\.type === 'number'/.test(zoomSrc), 'zoom inspect recurrence type shape-aware');
ok(!/typeof o\?\.duration === 'number'/.test(zoomSrc), 'zoom inspect occurrence duration shape-aware');
ok(!/typeof res\.data\.type === 'number'/.test(zoomSrc), 'zoom inspect type shape-aware');

// (3) zoom read-back comparator (source pins: needs storage stack)
ok(!/Number\(persisted\.durationMinutes/.test(zoomSrc), 'zoom readback duration shape-aware');
ok(!/persisted\.weekday !== exp\.weekday/.test(zoomSrc), 'zoom readback weekday shape-aware');
ok(!/persisted\.groupId !== exp\.groupId/.test(zoomSrc), 'zoom readback groupId padded-aware');

// (4) backup-restore revision scan
const backup: any = await import('../services/sync/backupSafetyService');
const rec = backup.reconcileSyncStateAfterRestore(
  { lessons: [{ id: 'l1', originRevision: '٤١' }, { id: 'l2', originRevision: true }] },
  { localRevisionCounter: '١٠' });
eq(rec.nextRevisionCounter, 141, 'backup Arabic revision+counter advance');
eq(backup.reconcileSyncStateAfterRestore({ lessons: [{ originRevision: true }] },
  { localRevisionCounter: true }).nextRevisionCounter, 100, 'backup bool never revision 1');

// (5) mutation tracker version/revision
const mut: any = await import('../services/sync/mutationTracker');
const stamped = mut.trackLocalMutation(
  { id: 'l1', version: '٥', originRevision: '٧' }, 'dev1', '٩');
eq(stamped.version, 6, 'mutation version Arabic increments');
eq(stamped.originRevision, 9, 'mutation revision Arabic kept');
eq(mut.trackLocalMutation({ id: 'l1', version: true }, 'dev1', true).version, 1,
  'mutation bool version not 2');

// (6) protocol negotiator + adapt + auth peer
const proto: any = await import('../services/sync/protocolNegotiator');
const neg = proto.negotiateProtocol({ protocolVersion: '٢', minSupportedVersion: '١',
  capabilities: [' Core_Entities ', 'SETTINGS_SYNC', 'ｔｏｄｏｓ＿ｓｙｎｃ'] });
eq(neg.status, 'compatible', 'protocol Arabic version compatible');
eq(neg.negotiatedVersion, 2, 'protocol Arabic version not legacy');
eq(neg.isLegacy, false, 'protocol Arabic not legacy flag');
ok(neg.agreedCapabilities.includes('settings_sync'), 'capability case variant agreed');
ok(neg.agreedCapabilities.includes('todos_sync'), 'capability fullwidth agreed');
eq(proto.negotiateProtocol({ protocolVersion: true }).status, 'incompatible',
  'protocol bool version refused not legacy');
eq(proto.negotiateProtocol(undefined).isLegacy, true, 'protocol absent still legacy');
const authPeer = proto.findAuthenticatedPeer(
  [{ deviceId: ' dev1 ', pairingToken: 'tok', requiresRePairing: 'false' }], 'dev1');
eq(authPeer?.deviceId?.trim(), 'dev1', "auth peer requiresRePairing 'false' not blocked");
const adapted = proto.adaptOutboundPayloadForPeer(
  { senderDeviceId: 'd1', records: {}, requestFullSync: 'false',
    hasAuthoritativeTombstones: 'false' }, 2, ['core_entities']);
ok(!adapted.requestFullSync, "adapt requestFullSync 'false' stays off");
eq(adapted.hasAuthoritativeTombstones, false, "adapt tombstone authority 'false' false");

// (7) sync migration port + timestamps
const mig: any = await import('../services/sync/syncMigration');
const cleanState = mig.sanitizeSyncStateForStorage({ pairedPeers: [
  { deviceId: 'p1', port: '٨٠٨٠' }, { deviceId: 'p2', port: true }] });
eq(cleanState.pairedPeers.find((p: any) => p.deviceId === 'p1')?.port, 8080, 'peer port Arabic');
eq(cleanState.pairedPeers.find((p: any) => p.deviceId === 'p2')?.port, 0, 'peer port bool not 1');
const migSrc = src('../services/sync/syncMigration.ts');
ok(!/const n = Number\(value\);/.test(migSrc), 'peer port shape-aware source');
ok(!/if \(typeof item\.updatedAt === 'number'\) return sane/.test(migSrc),
  'migration extractTimestamp shape-aware source');

// (8) orchestrator cancel stamps + page-image caps
const orch: any = await import('../services/sync/syncOrchestrator');
const cancelled = orch.applySessionCancelledEvent(
  [{ id: 'l1', status: 'scheduled', updatedAt: now - 60_000 }], 'l1', iso(now - 1000));
eq(cancelled?.[0]?.status, 'cancelled', 'cancel event ISO stamp applies');
const restoredKept = orch.applySessionCancelledEvent(
  [{ id: 'l1', status: 'scheduled', updatedAt: iso(now - 1000),
     _fieldUpdatedAt: { status: ar(String(now - 1000)) } }], 'l1', now - 60_000);
eq(restoredKept, null, 'stale cancel does not beat newer ISO/Arabic restore stamp');
const orchSrc = src('../services/sync/syncOrchestrator.ts');
ok(!/typeof meta\.sizeBytes === 'number'/.test(orchSrc), 'page-image size cap shape-aware');
ok(!/typeof rec\.width === 'number'/.test(orchSrc), 'page-image width shape-aware');
ok(!/typeof params\.peer\.port === 'number'/.test(orchSrc), 'page-image peer port shape-aware');

// (9) delta chunk assess
const delta: any = await import('../services/sync/deltaBuilder');
const chunked = delta.assessChunkedResponseCompleteness([
  { chunk: { index: '٠', total: '٢' }, exchangeId: 'e1' },
  { chunk: { index: '1', total: 2 }, exchangeId: 'e1' }]);
eq(chunked.complete, true, 'chunk Arabic/string index+total complete');
eq(chunked.total, 2, 'chunk total Arabic parsed');
eq(delta.assessChunkedResponseCompleteness([
  { chunk: { index: true, total: 1 } }]).inconsistent, true, 'chunk bool index inconsistent');
const clientSrc = src('../services/sync/syncClient.ts');
ok(!/filter\(i => typeof i === 'number'\)/.test(clientSrc), 'syncClient fetched chunk shape-aware');
ok(!/r\.delta\.chunk\.index === idx/.test(clientSrc), 'syncClient wanted slice shape-aware');
ok(!/res\.ok === true/.test(clientSrc), 'syncClient auth ok variant-aware');

// (10) presence pins + merge revisions/stamps
const presSrc = src('../services/sync/presenceRoom.ts');
ok(!/typeof parsed\[deviceId\] === 'number'/.test(presSrc), 'presence pin lastSeen shape-aware');
const merge: any = await import('../services/sync/mergeEngine');
const settings = merge.mergeTeacherSettings(
  { id: 'singleton_teacher_settings', updatedAt: now - 1000, originRevision: '٤١', profile: {} },
  { id: 'singleton_teacher_settings', updatedAt: now, originRevision: '٤٢', profile: {} });
ok(settings.originRevision >= 41, 'settings Arabic revision not reset to 1');
const mergeSrc = src('../services/sync/mergeEngine.ts');
ok(!/typeof p\.originRevision === 'number'/.test(mergeSrc), 'purge originRevision shape-aware');
ok(!/typeof winnerStatusStamp === 'number'/.test(mergeSrc), 'winner status stamp shape-aware');
const storSrc = src('../services/storageService.ts');
ok(!/typeof parsed\.pt === 'number'/.test(storSrc), 'storage HLC preserve shape-aware');

// (11) OTA/APK installer shapes
const inst: any = await import('../shared/appUpdateInstallerPlugin');
const readyStore = new Map<string, string>([[inst.READY_APK_STORAGE_KEY,
  JSON.stringify({ tag: ' apk-697 ', versionCode: '٩٩٧', bytes: '١١٨٤٨٩٢٨',
    sha256: ' ' + 'A'.repeat(64) + ' ' })]]);
const readyStorage = { getItem: (k: string) => readyStore.get(k) ?? null,
  setItem: (k: string, v: string) => { readyStore.set(k, v); },
  removeItem: (k: string) => { readyStore.delete(k); } };
const ready = inst.readReadyApkRecord(readyStorage);
eq(ready?.bytes, 11848928, 'ready apk bytes Arabic');
eq(ready?.versionCode, 997, 'ready apk versionCode Arabic');
eq(inst.isReadyApkForRelease({ tag: 'apk-697', bytes: 100, versionCode: 997, sha256: null },
  { tag: 'apk-697', sizeBytes: '٢٠٠' }), false, 'ready apk string size mismatch seen');
eq(inst.resolveDownloadTotal('٥٠٠', null), 500, 'download total Arabic');
eq(inst.computeDownloadPercent('٥٠', '٢٠٠'), 25, 'download percent Arabic');
eq(inst.computeDownloadPercent(true, 200), null, 'download percent bool null');
eq(inst.isDownloadCancelledError({ code: ' download_cancelled ' }), true,
  'download cancelled code variant');
eq(inst.getUpdateConnectionType({ connection: { type: 'Wi-Fi' } }), 'wifi',
  'connection Wi-Fi variant');
eq(inst.getUpdateConnectionType({ connection: { type: 'ｗｉｆｉ' } }), 'wifi',
  'connection fullwidth wifi');
eq(inst.getUpdateConnectionType({ connection: { type: ' cellular ' } }), 'cellular',
  'connection padded cellular');
for (const off of ['false ', 'لا', '0', 'off', 'FALSE']) {
  const s = { getItem: () => off };
  eq(inst.readWifiOnlyUpdateSetting(s), false, `wifi-only stored ${JSON.stringify(off)} off`);
}
const assetSize = await inst.fetchApkAssetSize('apk-697', async () => ({
  ok: true, json: async () => ({ tag_name: 'apk-697',
    assets: [{ name: ' app-release.apk ', size: '١٢٣٤' }] }) }));
eq(assetSize, 1234, 'apk asset size Arabic + padded name');

// (12) Python parity pins (behaviour in python suite)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('def _access_hash42'), 'py access hash helper');
ok(!/int\(access_hash\)/.test(pySrc), 'py accessHash shape-aware everywhere');
ok(!/candidate == target/.test(pySrc), 'py dialog candidate id shape-aware');

console.log(`review23Round42GrainSync20261221: ${n} checks passed`);
