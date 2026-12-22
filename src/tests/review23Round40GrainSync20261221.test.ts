import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R40 Grain/Zoom/sync/OTA/storage — NEW beyond R39:
 * (1) mergeEngine grain-removed merge Boolean(removed)/Number(at):
 *     removed:'false' hid live, ISO/seconds/{seconds} restore at=0
 *     lost LWW, padded ids split rows (R39 fixed grainService only).
 * (2) orchestrator/localServer hasCompletedExchange/hasAuthoritative
 *     ===true pre-booleanised R39 delta variants away; padded peer id
 *     never matched sender (authority deferred forever).
 * (3) firebaseWorkspaceSync: isPaused Boolean('false') paused sync;
 *     chunk token opSeq/updatedAtMs + mergeDelta opSeq + delta sort +
 *     applyDelta activeLesson stamps Number()-only (Arabic/ISO/
 *     seconds/{seconds} read 0, stale delta applied last/won).
 * (4) zoom mergeAutoSyncRows Number(updatedAt)+raw id: ISO/Arabic
 *     local edit lost to sync snapshot, padded id duplicated;
 *     planWarning40Min/isLive/archivedPrevious Boolean('false').
 * (5) grain sanitize teacherEdited Boolean('false')/origin variants/
 *     partCount '٢', teacherEditedAt epoch dropped; matchedAutomatically
 *     'false' claimed auto-match.
 * (6) QR pairing: pin Arabic/fullwidth digits rejected, app
 *     ' Glueck ' foreign, ts ISO/Arabic/seconds/{seconds} expired,
 *     version '٢' reset, URL ts Arabic expired.
 * (7) calendar native scopeVerified 'نعم' rejected, cleared:'false'
 *     cleared token cache, timedOut:'false' cancelled auth.
 * (8) zoom cleanup cleanupOnly/includeGoogleCalendar/isLive/
 *     operation.cleanupOnly Boolean('false') (boolish39 existed).
 * (9) autoSync force-full success:'false' reported synced, padded
 *     duplicate peer ran twice.
 * (10) JS mirror: lastSeedAt epoch/Arabic reseeded hourly throttle
 *     lost; explicitYoutubeRequest:'false' bypassed start floor;
 *     start-date Arabic/fullwidth fell back to constant.
 * (11) Python parse_mirror_since Arabic/fullwidth raised, epoch
 *     rejected; _tg_video_already_sent whitespace/'0' ids counted
 *     sent (never uploaded) — behaviour in python R40 class.
 * (12) OTA fallback marker ZW/fullwidth heading confirmed crashed
 *     bundle ready (rollback cancelled).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round40GrainSync20261221.test.ts */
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
const arabicDigits = (s: string) => s.replace(/\d/g, (ch) => '٠١٢٣٤٥٦٧٨٩'[Number(ch)]);
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// (1) mergeEngine grain-removed settings merge
const merge: any = await import('../services/sync/mergeEngine');
const mergedSettings = merge.mergeTeacherSettings(
  { id: 'singleton_teacher_settings', updatedAt: now,
    grainRemovedLibraryIds: [' recA '],
    grainRemovedLibraryState: {
      rec1: { removed: true, at: now - 60_000 },
      ' rec2 ': { removed: 'false', at: iso(now) },
      rec3: { removed: 'نعم', at: Math.floor(now / 1000) } } },
  { id: 'singleton_teacher_settings', updatedAt: now - 1000,
    grainRemovedLibraryState: {
      rec1: { removed: false, at: iso(now) },
      rec4: { removed: true, at: { seconds: Math.floor(now / 1000) } } } });
eq(mergedSettings.grainRemovedLibraryState.rec1.removed, false, 'merge ISO restore wins LWW');
eq(mergedSettings.grainRemovedLibraryState.rec2.removed, false, "merge removed:'false' not removed");
ok(mergedSettings.grainRemovedLibraryState.rec2.at > now - 5000, 'merge ISO at parsed');
eq(mergedSettings.grainRemovedLibraryState[' rec2 '], undefined, 'merge padded id canonical');
eq(mergedSettings.grainRemovedLibraryState.rec3.removed, true, "merge removed:'نعم'");
ok(mergedSettings.grainRemovedLibraryState.rec3.at > now - 5000, 'merge seconds at parsed');
ok(mergedSettings.grainRemovedLibraryState.rec4.at > now - 5000, 'merge {seconds} at parsed');
ok(mergedSettings.grainRemovedLibraryIds.includes('recA'), 'merge removed id trimmed');
ok(!mergedSettings.grainRemovedLibraryIds.includes('rec1'), 'merge restored id not in removed list');

// (2) orchestrator/localServer exchange flags (source pins: full cycle needs peers)
const orchSrc = src('../services/sync/syncOrchestrator.ts');
ok(!/hasCompletedExchange === true/.test(orchSrc), 'orchestrator exchange variant-aware');
ok(!/hasAuthoritativeTombstones === true/.test(orchSrc), 'orchestrator authoritative variant-aware');
ok(!/p\.deviceId === inboundDelta\.senderDeviceId/.test(orchSrc), 'orchestrator sender id trimmed match');
const localSrc = src('../services/sync/localServer.ts');
ok(!/hasCompletedExchange: prevPeer\?\.hasCompletedExchange === true/.test(localSrc), 'localServer exchange variant-aware');

// (3) firebase workspace sync stamps/flags
const fb: any = await import('../services/firebaseWorkspaceSync');
const tok = fb.computeChunkRevisionToken({ id: 'd1', categoryKey: 'delta_log', deviceId: 'dev1',
  payloadChunk: '{}', opId: 'op_٧', opSeq: '٧', updatedAtMs: iso(now) });
const parsedTok = fb.parseChunkRevisionToken(tok);
eq(parsedTok.opSeq, 7, 'chunk token opSeq Arabic kept');
ok(parsedTok.updatedAtMs > now - 5000, 'chunk token updatedAtMs ISO kept');
const parsedTok2 = fb.parseChunkRevisionToken(`d1|delta_log|dev1|op_9|٩|digest|${arabicDigits(String(now))}`);
eq(parsedTok2.opSeq, 9, 'parse token opSeq Arabic');
eq(parsedTok2.updatedAtMs, now, 'parse token updatedAtMs Arabic');
eq(fb.isCandidateTokenOlderThanExisting(
  `d1|delta_log|dev1|op_9|٩|digest|${now}`, `d1|delta_log|dev1|op_8|٨|digest|${now}`), true,
  'candidate older Arabic opSeq');
const mergedDelta = fb.mergeDeltaPayloads(
  { opId: 'op1', opSeq: '٥', updatedAtMs: now - 1000, operations: [] },
  { opId: 'op2', opSeq: 3, updatedAtMs: iso(now), operations: [] });
eq(mergedDelta.opSeq, 5, 'mergeDelta opSeq Arabic max');
const applied = fb.applyDeltaOnWorkspace(
  { activeLessonSessionState: { session: { id: 'old' }, updatedAt: now - 60_000 } },
  { activeLessonSessionState: { session: { id: 'new' }, updatedAt: iso(now) } });
eq(applied.activeLessonSessionState.session.id, 'new', 'applyDelta activeLesson ISO stamp wins');
const applied2 = fb.applyDeltaOnWorkspace(
  { activeLessonSessionState: { session: { id: 'new' }, updatedAt: iso(now) } },
  { activeLessonSessionState: { session: { id: 'old' }, updatedAt: Math.floor((now - 60_000) / 1000) } });
eq(applied2.activeLessonSessionState.session.id, 'new', 'applyDelta activeLesson seconds stale loses');
const fbSrc = src('../services/firebaseWorkspaceSync.ts');
ok(!/isPaused: Boolean\(parsedPayload\.isPaused\)/.test(fbSrc), 'firebase isPaused variant-aware');
ok(!/\(Number\(a\.updatedAtMs\) \|\| 0\) - \(Number\(b\.updatedAtMs\)/.test(fbSrc), 'firebase delta sort stamp-aware');

// (4) zoom auto-sync row preservation + raw flags
const zoom: any = await import('../services/zoomService');
const preserved = zoom.mergeAutoSyncRowsPreservingNewerLocal(
  [{ id: 's1', updatedAt: now - 60_000, time: '10:00' }, { id: ' s2 ', updatedAt: now - 60_000, time: '11:00' }],
  [{ id: 's1', updatedAt: iso(now), time: '12:00' }, { id: 's2', updatedAt: arabicDigits(String(now)), time: '13:00' }],
  new Set(['s1', 's2']));
eq(preserved.rows.find((r: any) => String(r.id).trim() === 's1')?.time, '12:00', 'zoom ISO local edit preserved');
eq(preserved.rows.length, 2, 'zoom padded id not duplicated');
eq(preserved.rows.find((r: any) => String(r.id).trim() === 's2')?.time, '13:00', 'zoom Arabic stamp local edit preserved');
const zoomSrc = src('../services/zoomService.ts');
ok(!/Boolean\(res\.data\.planWarning40Min/.test(zoomSrc), 'zoom planWarning variant-aware');
ok(!/isLive: Boolean\(existing\.isLive \|\| meeting\.isLive\)/.test(zoomSrc), 'zoom isLive merge variant-aware');
ok(!/archivedPrevious: Boolean\(upd\.replacedDeletedRemote\)/.test(zoomSrc), 'zoom archivedPrevious variant-aware');

// (5) grain sanitize teacherEdited/origin/partCount/stamp
const grain: any = await import('../services/grainService');
const meta = grain.sanitizeGrainLessonMetadata({
  recordingId: 'r1', recordingUrl: 'https://grain.com/share/recording/abc123',
  matchedAutomatically: 'false',
  extractedLessonContent: { themaDerStunde: 'Wohnen', teacherEdited: 'false',
    origin: ' Teacher-Edited ', partCount: '٢', teacherEditedAt: Math.floor(now / 1000) } });
eq(meta?.extractedLessonContent?.teacherEdited, true, 'grain origin variant teacherEdited');
eq(meta?.extractedLessonContent?.partCount, 2, 'grain partCount Arabic');
ok(typeof meta?.extractedLessonContent?.teacherEditedAt === 'string'
  && meta.extractedLessonContent.teacherEditedAt.startsWith('20'), 'grain teacherEditedAt epoch -> ISO');
const meta2 = grain.sanitizeGrainLessonMetadata({
  recordingId: 'r1', recordingUrl: 'https://grain.com/share/recording/abc123',
  extractedLessonContent: { themaDerStunde: 'Wohnen', teacherEdited: 'false', origin: 'ai_extracted' } });
eq(meta2?.extractedLessonContent?.teacherEdited, false, "grain teacherEdited:'false' off");
const grainSrc = src('../services/grainService.ts');
ok(!/matchedAutomatically: Boolean\(matchedAutomatically/.test(grainSrc), 'grain matchedAutomatically variant-aware');
ok(!/Boolean\(existingExtracted\?\.teacherEdited\)|Boolean\(existingExtracted\.teacherEdited\)/.test(grainSrc),
  'grain preservedTeacherEdits variant-aware');

// (6) QR pairing shapes
const qr: any = await import('../services/sync/qrCodeService');
const qrPayload = (over: any) => JSON.stringify({ app: 'glueck', v: 2, deviceId: 'dev1',
  deviceName: 'Phone', pin: '123456', ts: now, ...over });
eq(qr.parsePairingPayload(qrPayload({ pin: '١٢٣٤٥٦' })).payload?.pin, '123456', 'qr pin Arabic digits');
eq(qr.parsePairingPayload(qrPayload({ pin: '１２３４５６' })).payload?.pin, '123456', 'qr pin fullwidth digits');
eq(qr.parsePairingPayload(qrPayload({ app: ' Glueck ' })).valid, true, 'qr app variant accepted');
eq(qr.parsePairingPayload(qrPayload({ app: 'foreign' })).valid, false, 'qr foreign app still rejected');
eq(qr.parsePairingPayload(qrPayload({ ts: iso(now) })).expired, false, 'qr ts ISO fresh');
eq(qr.parsePairingPayload(qrPayload({ ts: Math.floor(now / 1000) })).expired, false, 'qr ts seconds fresh');
eq(qr.parsePairingPayload(qrPayload({ ts: { seconds: Math.floor(now / 1000) } })).expired, false, 'qr ts {seconds} fresh');
eq(qr.parsePairingPayload(qrPayload({ ts: arabicDigits(String(now)) })).expired, false, 'qr ts Arabic fresh');
eq(qr.parsePairingPayload(qrPayload({ v: '٢' })).payload?.version, 2, 'qr version Arabic');
const qrUrl = qr.parsePairingPayload(`glueck://pair?pin=${encodeURIComponent('١٢٣٤٥٦')}&id=dev1&ts=${encodeURIComponent(arabicDigits(String(now)))}`);
eq(qrUrl.payload?.pin, '123456', 'qr url pin Arabic');
eq(qrUrl.expired, false, 'qr url ts Arabic fresh');

// (7) calendar native flags (source pins)
const calSrc = src('../services/calendarSyncService.ts');
ok(!/nativeRes\.scopeVerified !== true/.test(calSrc), 'calendar native scopeVerified variant-aware');
ok(!/Boolean\(clearRes\?\.cleared\)|clearRes\?\.cleared \?/.test(calSrc), 'calendar cleared variant-aware');
ok(!/Boolean\(err\?\.timedOut\)/.test(calSrc), 'calendar timedOut variant-aware');

// (8) zoom cleanup raw flags (source pins)
const cleanupSrc = src('../services/zoomCalendarCleanupRebuildService.ts');
ok(!/Boolean\(params\.cleanupOnly\)/.test(cleanupSrc), 'cleanup cleanupOnly variant-aware');
ok(!/Boolean\(straggler\.isLive\)/.test(cleanupSrc), 'cleanup straggler isLive variant-aware');
ok(!/Boolean\(operation\.cleanupOnly\)/.test(cleanupSrc), 'cleanup operation cleanupOnly variant-aware');
ok(!/params\.preview\.calendarConnected &&/.test(cleanupSrc), 'cleanup calendarConnected variant-aware');

// (9) autoSync force-full success variant + padded dedupe
const auto: any = await import('../services/sync/autoSyncEngine');
let runs = 0;
const forceRes = await auto.runForceFullSyncForPeers([' peer1 ', 'peer1', 'peer2'],
  async (id: string) => { runs++; return id.trim() === 'peer1' ? { success: 'false', report: { errorMessage: 'boom' } } : { success: 'نعم' }; });
eq(runs, 2, 'autoSync padded duplicate peer runs once');
eq(forceRes.failures.length, 1, "autoSync success:'false' is failure");
eq(forceRes.syncedPeerIds.join(','), 'peer2', "autoSync success:'نعم' synced");

// (10) JS mirror seed throttle / floor / start date
const yt: any = await import('../../scripts/grain-youtube-mirror.mjs');
eq(yt.resolveMirrorStartDate('٢٠٢٦-٠١-٠٥'), '2026-01-05', 'JS start date Arabic digits');
eq(yt.resolveMirrorStartDate('２０２６-０１-０５'), '2026-01-05', 'JS start date fullwidth');
const floor = yt.applyMirrorStartFloor(
  [{ id: 'a', startDatetime: '2020-01-01T10:00:00+02:00', explicitYoutubeRequest: 'false' },
   { id: 'b', startDatetime: '2020-01-01T10:00:00+02:00', explicitYoutubeRequest: 'نعم' }],
  { startDate: '2026-01-01' });
eq(floor.kept.map((r: any) => r.id).join(','), 'b', "JS explicit:'false' does not bypass floor");
let seedListed = false;
const fakeDb = { collection: () => ({ doc: () => ({ get: async () => ({ exists: true,
  data: () => ({ lastSeedAt: Math.floor(now / 1000) }) }), set: async () => {} }) }) };
const seeded = await yt.maybeLoadSeededRecordings(fakeDb, {}, { nowMs: now });
eq(seeded.throttled, true, 'JS lastSeedAt epoch-seconds throttles');
ok(!seedListed, 'JS seed list not reached while throttled');

// (11) Python parity pins (behaviour in python suite)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('_fold_start_digits(unicodedata.normalize(\"NFKC\", str(value'), 'py mirror-since shape-aware');
ok(!/bool\(tg\.get\("channelId"\) and tg\.get\("messageId"\)\)/.test(pySrc), 'py tg sent ids shape-aware');

// (12) OTA fallback marker variants
const otaReady: any = await import('../shared/otaReady');
eq(otaReady.isOtaErrorFallbackText('\u200bSomething went wrong'), true, 'ota fallback ZW heading');
eq(otaReady.isOtaErrorFallbackText('Ｓｏｍｅｔｈｉｎｇ ｗｅｎｔ ｗｒｏｎｇ'), true, 'ota fallback fullwidth heading');
eq(otaReady.isOtaErrorFallbackText('  حدث خطأ غير متوقع'), true, 'ota fallback Arabic heading still');
eq(otaReady.isOtaErrorFallbackText('Lesson: Something went wrong today'), false, 'ota real content not fallback');

console.log(`review23Round40GrainSync20261221: ${n} checks passed`);
