import assert from 'node:assert/strict';
import { HybridLogicalClock, HLC_MAX_PT_MS, HLC_MAX_COUNTER, isValidHlcStamp } from '../services/sync/hlcClock';
import { computePeerAuthProof, verifyPeerAuthProof } from '../services/sync/peerAuth';
import { validateApkDownloadUrl, parseApkReleaseNumber, isUpdateAvailable, findLatestApkRelease } from '../shared/appUpdate';
import { classifyGrainRecordingShareAccess, formatGrainIso8601Timestamp, grainFetchTimeoutSignal } from '../services/grainService';
import { normalizeGrainIso8601Timestamp } from '../server/grainServerProxy';
import { clampOtaPercent, otaProgressStage, nextOtaRollbackState, isValidOtaBundleUrl, withOtaTimeout, getOtaDownloadState } from '../shared/otaUpdate';
import { deriveDeterministicGoogleEventId, generateStableCalendarUid, getAlternatingWeekFromYmdUtc, computeNextSessionStartWallTime, computeSessionSeriesStartWallTime } from '../services/zoomSessionStandardizer';
import { connectivityEngine } from '../services/sync/connectivityEngine';
import { PresenceService } from '../services/sync/presenceService';
import { buildYoutubeUploadRequestPayload, requestYoutubeUpload, loadPendingYoutubeUploadRequestIds } from '../shared/mirrorUploadRequests';
import { storage } from '../services/storageService';
import { saveZoomUiMeta, loadZoomUiMeta } from '../services/zoomService';

async function main() {
  // 1) HLC: fractional stamps invalid; cap saturates instead of
  // minting pt=MAX+1; poisoned in-memory state heals in update();
  // object nodeId never rides into compare.
  assert.equal(isValidHlcStamp({ pt: 1.5, c: 0 }), false);
  assert.equal(isValidHlcStamp({ pt: 100, c: 2.5 }), false);
  const h = new HybridLogicalClock('n');
  h.setState({ pt: HLC_MAX_PT_MS, c: HLC_MAX_COUNTER });
  const capped = h.update({ pt: HLC_MAX_PT_MS, c: HLC_MAX_COUNTER });
  assert.ok(isValidHlcStamp(capped), `cap stamp valid: ${JSON.stringify(capped)}`);
  assert.ok(isValidHlcStamp(h.now()));
  const poisoned = new HybridLogicalClock('n');
  (poisoned as any).state = { pt: Infinity, c: 0, nodeId: 'n' };
  assert.ok(isValidHlcStamp(poisoned.update({ pt: Date.now(), c: 0 })), 'update heals poison');
  assert.equal(typeof HybridLogicalClock.toHlc({ pt: 100, c: 1, nodeId: { x: 1 } as any }).nodeId, 'string');

  // 2) Peer auth: ':' in device ids made the proof message ambiguous
  // (transplant across pairs); such ids are refused, real ids verify.
  const nonce = 'a'.repeat(64);
  await assert.rejects(computePeerAuthProof({
    pairingToken: 'tok', nonce, responderDeviceId: 'a:b', initiatorDeviceId: 'c',
  }));
  const proof = await computePeerAuthProof({
    pairingToken: 'tok', nonce, responderDeviceId: 'dev-1', initiatorDeviceId: 'dev-2',
  });
  assert.equal(await verifyPeerAuthProof({
    pairingToken: 'tok', nonce, responderDeviceId: 'dev-1', initiatorDeviceId: 'dev-2', proof,
  }), true);
  assert.equal(await verifyPeerAuthProof({
    pairingToken: 'tok', nonce, responderDeviceId: 'dev-1:x', initiatorDeviceId: 'dev-2', proof,
  }), false);

  // 3) APK update: non-default port is not GitHub's endpoint; absurd
  // run numbers / fractional builds never count as updates.
  const apkBase = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download';
  assert.equal(validateApkDownloadUrl(`${apkBase}/apk-9/app-release.apk`), true);
  assert.equal(validateApkDownloadUrl('https://github.com:8443/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-9/app-release.apk'), false);
  assert.equal(parseApkReleaseNumber('apk-9007199254740991'), null);
  assert.equal(parseApkReleaseNumber('apk-697'), 697);
  assert.equal(isUpdateAvailable(999, 999.5), false);
  assert.equal(isUpdateAvailable(997, 999), true);
  const rel = findLatestApkRelease([{
    tag_name: 'apk-999', published_at: 'not-a-date',
    assets: [{ name: 'app-release.apk', browser_download_url: `${apkBase}/apk-999/app-release.apk`, size: 1000 }],
  }]);
  assert.equal(rel?.publishedAt, null);

  // 4) Grain: restrictive share_state outranks is_public booleans;
  // loose/rolled-over timestamps are not filter bounds; NaN timeout
  // does not throw.
  assert.equal(classifyGrainRecordingShareAccess({
    url: 'https://grain.com/share/x', share_state: 'private', is_public: true,
  }).classification, 'restricted');
  assert.equal(classifyGrainRecordingShareAccess({
    url: 'https://grain.com/share/x', share_state: 'workspace', public_access: true,
  }).classification, 'workspace_only');
  assert.equal(classifyGrainRecordingShareAccess({
    url: 'https://grain.com/share/x', share_state: 'public',
  }).classification, 'public_access_verified');
  assert.equal(formatGrainIso8601Timestamp('2026-02-31T10:00:00Z'), undefined);
  assert.equal(formatGrainIso8601Timestamp('Jan 5 2026'), undefined);
  assert.equal(normalizeGrainIso8601Timestamp('2026/01/05'), undefined);
  assert.equal(formatGrainIso8601Timestamp('2026-01-05T10:00:00Z'), '2026-01-05T10:00:00Z');
  assert.ok(grainFetchTimeoutSignal(NaN) instanceof AbortSignal);
  assert.ok(grainFetchTimeoutSignal(Infinity) instanceof AbortSignal);

  // 5) OTA: empty/array percents are unknown, NaN stage is not
  // 'finishing', poisoned rollback count still reaches the cap,
  // '.zip'/control-char bundle names rejected, NaN timeout sane,
  // download state is a copy.
  assert.equal(clampOtaPercent(null), null);
  assert.equal(clampOtaPercent(''), null);
  assert.equal(clampOtaPercent([50]), null);
  assert.equal(clampOtaPercent('50'), 50);
  assert.equal(otaProgressStage(NaN), 'downloading');
  const rb = nextOtaRollbackState({ version: 'v', count: NaN }, 'v', 'run');
  assert.equal(rb.attempts?.count, 1);
  const otaPrefix = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/';
  assert.equal(isValidOtaBundleUrl(`${otaPrefix}.zip`), false);
  assert.equal(isValidOtaBundleUrl(`${otaPrefix}bun\u0001dle.zip`), false);
  assert.equal(isValidOtaBundleUrl(`${otaPrefix}bundle-abc123.zip`), true);
  assert.equal(await withOtaTimeout(Promise.resolve(7), NaN), 7);
  const stateCopy = getOtaDownloadState();
  (stateCopy as any).phase = 'ready';
  assert.notEqual(getOtaDownloadState().phase, 'ready');

  // 6) Zoom/calendar identity: lossy UID sanitization and ambiguous
  // Google event-id encoding collided distinct sessions; invalid
  // biweekly dates / fractional weekdays / far-future anchors sane.
  assert.notEqual(generateStableCalendarUid('a/b'), generateStableCalendarUid('a-b'));
  assert.notEqual(generateStableCalendarUid('جلسة١'), generateStableCalendarUid('جلسة٢'));
  assert.equal(generateStableCalendarUid('sess-1'), 'gluck-session-sess-1@glueck.app');
  assert.notEqual(deriveDeterministicGoogleEventId('\u0100'), deriveDeterministicGoogleEventId('\u0001\u0000'));
  assert.equal(getAlternatingWeekFromYmdUtc('junk'), 'A');
  assert.equal(getAlternatingWeekFromYmdUtc('2026-02-31'), 'A');
  const next = computeNextSessionStartWallTime(1.5, '10:00', 'Africa/Cairo', new Date('invalid'));
  assert.match(next.dateYmd, /^\d{4}-\d{2}-\d{2}$/);
  const series = computeSessionSeriesStartWallTime({
    weekday: 1, startTime: '10:00', createdAt: Infinity,
  });
  assert.ok(series.dateYmd < '2027-01-01', `series anchor sane: ${series.dateYmd}`);

  // 7) Connectivity/presence: Infinity discovered count, throwing
  // subscriber, snapshot mutation, NaN latency.
  connectivityEngine.setDiscoveredCount(Infinity);
  assert.equal(connectivityEngine.getDetails().discoveredCount, 0);
  connectivityEngine.setDiscoveredCount(3);
  assert.equal(connectivityEngine.getDetails().discoveredCount, 3);
  const unsub = connectivityEngine.subscribe(() => { throw new Error('boom'); });
  unsub();
  const ps = new PresenceService();
  ps.updatePresenceManually('d1', true, NaN);
  assert.equal(ps.getDevicePresence('d1')?.latencyMs, undefined);
  const snap = ps.getPresences();
  snap.get('d1')!.isOnline = false;
  assert.equal(ps.getDevicePresence('d1')?.isOnline, true, 'snapshot mutation must not rewrite service state');
  ps.updatePresenceManually('   ', true);
  assert.equal(ps.getPresences().size, 1);

  // 8) Mirror queue: duration capped, ids trimmed, rules-invalid id
  // fails loudly instead of a silent Firestore denial.
  const payload = buildYoutubeUploadRequestPayload({
    grainRecordingId: ' rec1 ', ownerUid: ' uid1 ', title: 't',
    startDatetime: 's', durationSeconds: 1e308, requestedAt: 1,
  });
  assert.equal(payload.grainRecordingId, 'rec1');
  assert.equal(payload.ownerUid, 'uid1');
  assert.ok(payload.durationSeconds <= 24 * 60 * 60);
  await assert.rejects(requestYoutubeUpload(
    { grainRecordingId: 'bad id!', title: 'Monday - 10:00 - Group', startDatetime: 's', durationSeconds: 60 },
    { ownerUid: 'uid1', requestedAt: 1, writeDoc: async () => {} },
  ));
  const pending = await loadPendingYoutubeUploadRequestIds(['bad id!', 'rec1'], {
    readDoc: async (id) => (id === 'rec1' ? { provider: 'youtube', status: 'pending' } : null),
  });
  assert.deepEqual([...pending], ['rec1']);

  // 9) Storage read-back: Map/Set/NaN/__proto__ loss must not verify.
  await storage.setItem('r7_map', new Map([['a', 1]]));
  assert.equal(await storage.verifyDurableReadBackValue('r7_map', {} as any), false);
  assert.equal(await storage.verifyDurableReadBackValue('r7_map', new Map([['a', 1]])), true);
  await storage.setItem('r7_nan', NaN);
  assert.equal(await storage.verifyDurableReadBackValue('r7_nan', null as any), false);
  const protoObj = JSON.parse('{"__proto__": {"x": 1}, "a": 1}');
  await storage.setItem('r7_proto', protoObj);
  assert.equal(await storage.verifyDurableReadBackValue('r7_proto', { a: 1 } as any), false);
  assert.equal(await storage.verifyDurableReadBackValue('r7_proto', JSON.parse('{"__proto__": {"x": 1}, "a": 1}')), true);

  // 10) Zoom meta save sanitizes like load (bogus zone, Infinity
  // minutes, unredacted masked id never reach fallback/return).
  const saved = saveZoomUiMeta({
    defaultTimezone: 'Not/AZone', maxMeetingMinutes: Infinity,
    maskedAccountId: 'zak=supersecretvalue', connected: true,
  } as any);
  assert.equal(saved.defaultTimezone, 'Africa/Cairo');
  assert.equal(saved.maxMeetingMinutes, null);
  assert.ok(!String(saved.maskedAccountId).includes('supersecretvalue'));
  assert.equal(loadZoomUiMeta().defaultTimezone, 'Africa/Cairo');

  console.log('review23Round7GrainZoomSyncOtaStorage: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
