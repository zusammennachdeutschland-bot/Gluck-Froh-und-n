import assert from 'node:assert/strict';

/**
 * Review23 ROUND6 cross-review: Grain/Zoom + Sync/OTA/Storage.
 * NEW holes only (rounds 1-5 re-verified separately).
 * Unwired on purpose (own targeted test, no package.json edit).
 */
const mem = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost' },
};
(globalThis as any).document = { addEventListener: () => {}, hidden: false, visibilityState: 'visible' };
(globalThis as any).CustomEvent = class { constructor(public type: string) {} };

async function main(): Promise<void> {
  // 1) APK update: asset URL must name its own release tag; no
  // userinfo/query/fragment; Infinity size never binds.
  const { findLatestApkRelease, validateApkDownloadUrl } = await import('../shared/appUpdate');
  const rel = (tag: string, url: string, size?: number) => ({
    tag_name: tag,
    assets: [{ name: 'app-release.apk', browser_download_url: url, size }],
  });
  const base = 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download';
  assert.equal(findLatestApkRelease([rel('apk-999', `${base}/apk-1/app-release.apk`)]), null,
    'apk-999 tag with apk-1 asset URL must not offer a downgrade as build 999');
  assert.equal(findLatestApkRelease([rel('apk-999', `${base}/apk-999/app-release.apk`, Infinity)])?.sizeBytes, null);
  assert.equal(findLatestApkRelease([rel('apk-999', `${base}/apk-999/app-release.apk`, 123.9)])?.sizeBytes, 123);
  assert.equal(validateApkDownloadUrl(`https://user:pass@github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/apk-9/app-release.apk`), false);
  assert.equal(validateApkDownloadUrl(`${base}/apk-9/app-release.apk?x=1`), false);
  assert.equal(validateApkDownloadUrl(`${base}/apk-9/app-release.apk`), true);

  // 2) OTA: absurd manifest size + non-string diagnostic status.
  const { otaManifestSizeBytes, getOtaDiagnostic } = await import('../shared/otaUpdate');
  assert.equal(otaManifestSizeBytes(1e308), null);
  assert.equal(otaManifestSizeBytes(5 * 1024 * 1024), 5 * 1024 * 1024);
  mem.set('dl_ota_status', JSON.stringify({ status: { evil: 1 }, at: { evil: 2 } }));
  const diag = getOtaDiagnostic();
  assert.equal(typeof diag.status, 'string');
  assert.equal(diag.at, null);
  mem.delete('dl_ota_status');

  // 3) Storage: '__proto__'/'constructor' keys store values, never
  // touch prototypes or read inherited members.
  const { storage } = await import('../services/storageService');
  await storage.setItem('__proto__', { pollutedR23R6: 1 } as any);
  await storage.flushPendingWrites();
  assert.equal(({} as any).pollutedR23R6, undefined, 'Object.prototype untouched');
  assert.deepEqual(await storage.getItem('__proto__'), { pollutedR23R6: 1 });
  await storage.removeItem('__proto__');
  assert.equal(await storage.getItem('constructor'), null, 'no inherited constructor value');

  // 4) Grain/Zoom redaction: JSON/header/bare-zak shapes.
  const { redactGrainSecrets, buildGrainSummaryCacheKey } = await import('../services/grainService');
  const { redactZoomSecrets, computeZoomSeriesExpiresAt, loadZoomUiMeta } = await import('../services/zoomService');
  for (const [clean, leak] of [
    [redactGrainSecrets('{"access_token": "GRAINSECRET1"}'), 'GRAINSECRET1'],
    [redactGrainSecrets('Authorization: Basic R1JBSU5TRUNSRVQ='), 'R1JBSU5TRUNSRVQ'],
    [redactZoomSecrets('start failed zak=ZOOMSECRET1 retry'), 'ZOOMSECRET1'],
    [redactZoomSecrets('{"refresh_token":"ZOOMSECRET2"}'), 'ZOOMSECRET2'],
    [redactZoomSecrets('Bearer abcDEF123+/=ghi'), 'abcDEF123'],
  ] as const) {
    assert.ok(!clean.includes(leak), `leaked ${leak}: ${clean}`);
  }
  // Summary cache key: separator collisions must differ.
  const keyArgs = { aiSummary: 's', transcript: 't', templateSections: [], participants: [] as string[], evaluations: [] as any[] };
  assert.notEqual(
    buildGrainSummaryCacheKey({ ...keyArgs, recordingIds: ['a+b'] }),
    buildGrainSummaryCacheKey({ ...keyArgs, recordingIds: ['a', 'b'] }));
  assert.notEqual(
    buildGrainSummaryCacheKey({ ...keyArgs, recordingIds: ['r1'], participants: ['a|b'] }),
    buildGrainSummaryCacheKey({ ...keyArgs, recordingIds: ['r1'], participants: ['a', 'b'] }));

  // 5) Zoom series expiry: impossible wall dates never roll over.
  assert.equal(computeZoomSeriesExpiresAt('2026-13-01T10:00', 1, 50, 'Africa/Cairo'), undefined);
  assert.equal(computeZoomSeriesExpiresAt('2026-02-31T10:00', 1, 50, 'Africa/Cairo'), undefined);
  assert.equal(computeZoomSeriesExpiresAt('2026-01-01T99:00', 1, 50, 'Africa/Cairo'), undefined);
  assert.equal(computeZoomSeriesExpiresAt('2026-01-01T10:00JUNK', 1, 50, 'Africa/Cairo'), undefined);
  assert.ok(computeZoomSeriesExpiresAt('2026-01-01T10:00', 1, 2, 'Africa/Cairo')?.startsWith('2026-01-08'));
  // Zoom meta load: Infinity minutes / bogus zone never load.
  mem.set('glueck_zoom_ui_meta_v1', JSON.stringify({
    defaultTimezone: 'Not/AZone', maxMeetingMinutes: 1e999, connected: true,
  }));
  const meta = loadZoomUiMeta();
  assert.equal(meta.maxMeetingMinutes, null);
  assert.equal(meta.defaultTimezone, 'Africa/Cairo');
  mem.delete('glueck_zoom_ui_meta_v1');

  // 6) Grain card cache: untrimmed clear works; put returns a copy.
  const card = await import('../services/grainCardCache');
  card.__resetGrainCardCacheMemoryForTesting();
  const draft: any = {
    recordingId: 'rec1', source: 'grain_ai_summary',
    composedSummary: { title: 'T', explainedAr: 'E', titlesDe: ['Wohnen'], homeworkOptionsAr: ['واجب'] },
    lectureTitleOptionsDe: ['Wohnen'], lectureHomeworkOptionsAr: ['واجب'],
  };
  const put = card.putCachedGrainCard({ lessonId: ' lesson-1 ', recordingIds: ['rec1'], draft, complete: true });
  assert.ok(put);
  put!.titlesDe.push('MUTATED');
  assert.deepEqual(card.getCachedGrainCard('lesson-1', ['rec1'])?.titlesDe, ['Wohnen'],
    'mutating the put return must not corrupt the cache');
  card.clearGrainCardCache('  lesson-1  ');
  assert.equal(card.getCachedGrainCard('lesson-1', ['rec1']), null, 'untrimmed clear must clear');

  // 7) Sync history: non-array stored value is empty, not fatal;
  // corrupt row fields sanitize.
  const { syncHistoryService } = await import('../services/sync/syncHistoryService');
  const { readFileSync } = await import('node:fs');
  assert.ok(readFileSync('src/services/sync/syncHistoryService.ts', 'utf8')
    .includes('if (!Array.isArray(records)) records = [];'),
    'non-array stored history is empty, not a permanent load failure');
  await storage.setItem('dl_sync_history_v2', [{
    id: { x: 1 }, timestamp: Date.now(), trigger: 'Manual Sync',
    peerId: { x: 1 }, peerName: { x: 1 }, summary: { x: 1 }, status: 'weird',
    durationMs: NaN, uploadedCount: Infinity, downloadedCount: -3,
    conflictCount: 1.9, transferredCount: 'x',
  }] as any);
  await storage.flushPendingWrites();
  const hist = await syncHistoryService.getHistory();
  assert.equal(hist.length, 1);
  assert.equal(typeof hist[0].peerName, 'string');
  assert.equal(typeof hist[0].summary, 'string');
  assert.equal(hist[0].status, 'success');
  assert.equal(hist[0].uploadedCount, 0);
  assert.equal(hist[0].conflictCount, 1);
  await syncHistoryService.clearHistory();

  // 8) Discovery dedupe + loopback origin shapes.
  const { rediscoverPairedPeers } = await import('../services/sync/discoveryService');
  const dup = await rediscoverPairedPeers([
    { deviceId: 'dev-dup-r23r6', lastKnownIp: 'P2P' }, { deviceId: 'dev-dup-r23r6', lastKnownIp: 'P2P' },
  ] as any);
  assert.equal(dup.checkedCount, 1, 'duplicate peer probed once');
  const { isLocalBundleOrigin } = await import('../services/sync/connectivityEngine');
  for (const host of ['LOCALHOST', 'localhost.', '::1', '[::1]', '127.0.0.2']) {
    assert.equal(isLocalBundleOrigin('https:', host), true, host);
  }
  assert.equal(isLocalBundleOrigin('https:', 'example.com'), false);
  assert.equal(isLocalBundleOrigin('https:', '127.example.com'), false);

  // 9) QR pairing: object ids, unbounded names, NaN TTL.
  const { parsePairingPayload, isPairingTimestampExpired } = await import('../services/sync/qrCodeService');
  const now = Date.now();
  const qr = parsePairingPayload(JSON.stringify({
    app: 'glueck', pin: '123456', deviceId: { x: 1 },
    deviceName: 'N'.repeat(500), v: 1e21, ts: now,
  }));
  assert.equal(qr.valid, true);
  assert.equal(qr.payload?.deviceId, '');
  assert.ok((qr.payload?.deviceName.length || 0) <= 80);
  assert.equal(qr.payload?.version, 2);
  assert.equal(isPairingTimestampExpired(now - 1000, NaN, now), true, 'NaN TTL is expired, not immortal');
  assert.equal(isPairingTimestampExpired(now - 1000, 60_000, now), false);

  // 10) Mutation tracker: poisoned version/revision never stamp.
  const { trackLocalMutation, getActiveRecords } = await import('../services/sync/mutationTracker');
  const mutated: any = trackLocalMutation(
    { id: 'r1', version: 1e21, originRevision: 7 } as any, 'dev1', NaN);
  assert.equal(mutated.version, 1);
  assert.equal(mutated.originRevision, 7, 'invalid revision keeps the record revision');
  assert.deepEqual(getActiveRecords(null as any), []);
  assert.deepEqual(getActiveRecords([null, { id: 'a' }, { id: 'b', deleted: true }] as any).map((r: any) => r.id), ['a']);

  // 11) Calendar: distinct deep-link states are not duplicates;
  // ICS UID/URL newline injection + duplicate UID + SEQUENCE int.
  const cal = await import('../services/calendarSyncService');
  const link = (state: string) => `glueck://oauth/calendar/callback?status=success&state=${state}`;
  assert.equal(cal.handleCalendarOAuthDeepLinkCallback(link('aaaa1111')).alreadyHandled, false);
  assert.equal(cal.handleCalendarOAuthDeepLinkCallback(link('bbbb2222')).alreadyHandled, false,
    'same-length different state is a new callback');
  assert.equal(cal.handleCalendarOAuthDeepLinkCallback(link('aaaa1111')).alreadyHandled, true,
    'exact repeat is a duplicate');
  const sess = (id: string, uid: string) => ({
    id, weekday: 1, startTime: '17:00', standardizedTitle: 'Lesson',
    timezone: 'Africa/Cairo', durationMinutes: 60, calendarEventUid: uid,
    zoomJoinUrl: 'https://zoom.us/j/123\nBEGIN:VEVENT', version: 1.5,
    updatedAt: 1e15, groupNameSnapshot: 'G', sessionCode: 'S1',
  }) as any;
  const ics = cal.generateSessionsIcsContent(
    [sess('s1', 'uid1\r\nBEGIN:VEVENT'), sess('s1', 'uid1 BEGIN:VEVENT')],
    { referenceDate: new Date('junk') });
  assert.equal((ics.match(/^BEGIN:VEVENT$/gm) || []).length, 1, 'no injected/duplicate events');
  assert.ok(!/^SEQUENCE:\d*\./m.test(ics), 'SEQUENCE is an integer');
  assert.ok(/^DTSTAMP:\d{8}T\d{6}Z$/m.test(ics), 'invalid referenceDate falls back to now');

  // 12) Workspace sync: poisoned owner fields fail closed without
  // crashing; chunk split honours a sane cap; op seq/time sane.
  const ws = await import('../services/firebaseWorkspaceSync');
  assert.equal(ws.verifyWorkspaceOwnership(null, { ownerEmail: { x: 1 } as any }), false);
  const chunks = ws.splitStringIntoChunks('ع'.repeat(1000), NaN);
  assert.equal(chunks.join(''), 'ع'.repeat(1000));
  const small = ws.splitStringIntoChunks('ع'.repeat(100), 10);
  assert.ok(small.every((c) => ws.utf8ByteLength(c) <= 10), 'every chunk within byte cap');
  assert.equal(small.join(''), 'ع'.repeat(100));
  mem.set('gluck_cloud_op_seq_v2_uid1_dev1', '999999999999999999999');
  const op = ws.nextDeviceOperationMetadata('uid1', 'dev1', NaN);
  assert.ok(Number.isSafeInteger(op.opSeq));
  assert.ok(Number.isFinite(op.timestampMs) && op.timestampMs > 0);

  console.log('review23Round6GrainZoomSyncOtaStorage: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
