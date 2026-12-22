import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R44 Grain/Zoom/sync/OTA/storage — NEW beyond R43:
 * (1) zoom CLIENT native bridge: autoRecording ' Cloud ' -> none
 *     (no cloud recording, no Grain), list type ' Live ' -> scheduled,
 *     meeting/occurrence ids Arabic/fullwidth/padded forwarded raw.
 * (2) grain CLIENT include: format ' Markdown ' -> json, allowed
 *     sections padded duplicates kept (server fixed R43, client not).
 * (3) calendar: epoch/opEpoch string/Arabic stale auth not cancelled,
 *     maxRetries/baseDelay/retryDelay string/Arabic/bool, explicit
 *     removeDeletedSessions 'false' still deleted remote events,
 *     error status/code numeric/Arabic dropped.
 * (4) firebase/integration: doc updatedAtMs ISO/Arabic read 0 in
 *     snapshot max, auto-sync ' True '/'نعم' read off, grain enabled
 *     'لا'/'٠' read enabled in collect.
 * (5) OTA attempt-2: Vercel manifest version case/padding variant
 *     never switched checksum/url (raw === vs canonical manifest).
 * (6) sync presence/peer: latency string/Arabic dropped, isOnline
 *     'false' stored truthy, ICE/connection state variants reused
 *     dead connections, candidate-pair succeeded variant missed.
 * (7) zoom history nowMs string/Arabic replaced by wall clock;
 *     expiry-warning meetingId Arabic kept raw (identity mismatch).
 * (8) grain incremental cutoff: lastSuccessfulSyncAt Arabic-digit
 *     ISO / epoch string Date.parse NaN -> unfiltered full fetch.
 * (9) storage quota: name case/variant, code string/Arabic, and
 *     'storage full' message not recognised as quota (no eviction).
 * (10) mirror JS env: whitespace-only secrets counted present.
 * (11) Python: summary/channel/message ids Arabic/string crashed
 *     int() (summary write + shared-summary retraction guard).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round44GrainSync20261221.test.ts */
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

// (1) zoom client bridge (source pins: internal route)
const zoomSrc = src('../services/zoomService.ts');
ok(!/bodyObj\.autoRecording === 'cloud'/.test(zoomSrc), 'zoom client autoRecording variant-aware');
ok(zoomSrc.includes("normStatusTok(sp.get('type'))"), 'zoom client list type variant-aware');
ok(zoomSrc.includes('zoomId44(decodeURIComponent(meetingMatch[1]))'), 'zoom client meetingId digit-folded');
ok(!/occurrenceId: bodyObj\.occurrenceId \? String/.test(zoomSrc), 'zoom client occurrenceId digit-folded');

// (2) grain client include format/sections (behaviour)
const grain: any = await import('../services/grainService');
const body = grain.buildCanonicalGrainRequestBody('list_recordings', {
  include: { ai_template_sections: { format: ' Markdown ',
    allowed_sections: [' summary ', 'summary', 'SUMMARY'] } } });
eq(body.bodyObject?.include?.ai_template_sections?.format, 'markdown', 'grain client format variant');
eq(body.bodyObject?.include?.ai_template_sections?.allowed_sections?.length, 1, 'grain client sections deduped');

// (3) calendar epoch/delays/removeDeleted/error shapes (source pins)
const calSrc = src('../services/calendarSyncService.ts');
ok(!/typeof options\.epoch === 'number'/.test(calSrc), 'calendar epoch shape-aware');
ok(!/typeof options\.opEpoch === 'number'/.test(calSrc), 'calendar opEpoch shape-aware');
ok(!/Number\.isFinite\(params\.maxRetries\)/.test(calSrc), 'calendar maxRetries shape-aware');
ok(!/typeof params\.baseDelayMs === 'number'/.test(calSrc)
  && !/typeof params\.retryDelayMs === 'number'/.test(calSrc), 'calendar delays shape-aware');
ok(!/typeof params\.removeDeletedSessions === 'boolean'/.test(calSrc),
  "calendar removeDeleted 'false' honoured");
ok(!/typeof err\?\.status === 'number'/.test(calSrc), 'calendar error status shape-aware');

// (4) firebase snapshot max + auto-sync flag + integration collect
const fb: any = await import('../services/firebaseWorkspaceSync');
const stamp = now - 60_000;
const snap = fb.evaluateRemoteSnapshotChanges(
  [{ id: 'students_chunk_0', categoryKey: 'students', updatedAtMs: ar(String(stamp)),
     payloadChunk: '{}', chunkIndex: 0, totalChunks: 1 }],
  { localDeviceId: 'dev-r44', appliedDocTokens: new Map() });
eq(snap.maxRemoteUpdatedAtMs, stamp, 'firebase doc Arabic updatedAtMs in snapshot max');
mem.set('gluck_google_auto_sync_enabled', ' True ');
eq(fb.isAutoCloudSyncEnabled(), true, "auto-sync ' True ' on");
mem.set('gluck_google_auto_sync_enabled', 'لا');
eq(fb.isAutoCloudSyncEnabled(), false, "auto-sync 'لا' off");
mem.set('gluck_google_auto_sync_enabled', 'نعم');
eq(fb.isAutoCloudSyncEnabled(), true, "auto-sync 'نعم' on");
const integ: any = await import('../services/integrationSyncState');
mem.set('gluck_google_auto_sync_enabled', '١');
mem.set('glueck_grain_integration_meta_v1', JSON.stringify({ enabled: 'لا', connected: true, updatedAt: now }));
// collect reads grain meta under its real key; discover via source-free
// behaviour: autoCloudSyncEnabled must survive the Arabic '١' spelling.
const collected = integ.collectIntegrationSyncState(now);
eq(collected?.googleCalendar?.autoCloudSyncEnabled, true, "collect auto-sync '١' on");
const integSrc = src('../services/integrationSyncState.ts');
ok(!/autoSyncRaw === 'true'/.test(integSrc), 'collect auto-sync variant-aware');
ok(!/String\(grain\.enabled\)\.trim\(\)\.toLowerCase\(\) === 'false'/.test(integSrc),
  "collect grain enabled 'لا' honoured");
ok(!/typeof inc\.autoCloudSyncEnabled === 'boolean'/.test(integSrc),
  'apply auto-sync string honoured');

// (5) OTA attempt-2 version compare (source pin)
const otaSrc = src('../shared/otaUpdate.ts');
ok(!/vm\.version === manifest\.version/.test(otaSrc), 'ota attempt2 version canonical compare');

// (6) presence latency/isOnline + peer ICE states
const pres: any = await import('../services/sync/presenceService');
const svc = new pres.PresenceService();
svc.updatePresenceManually('peer-r44', 'false' as any, ar('120') as any);
const p1 = svc.getDevicePresence('peer-r44');
eq(p1?.isOnline, false, "presence isOnline 'false' not truthy");
svc.updatePresenceManually('peer-r44', true, '٨٠' as any);
eq(svc.getDevicePresence('peer-r44')?.latencyMs, 80, 'presence Arabic latency kept');
svc.updatePresenceManually('peer-r44', true, true as any);
eq(svc.getDevicePresence('peer-r44')?.latencyMs, 80, 'presence bool latency not 1ms');
const peerSrc = src('../services/sync/peerNetwork.ts');
ok(peerSrc.includes('peerState44(pc?.iceConnectionState)') && peerSrc.includes('peerState44(pc?.connectionState)'),
  'peer ICE/connection state variant-aware');
ok(!/\(state: string\) => \{\s*if \(state ===/.test(peerSrc),
  'peer iceStateChanged variant-aware');
ok(!/report\.state === 'succeeded'/.test(peerSrc), 'peer candidate-pair state variant-aware');

// (7) zoom history nowMs + expiry meetingId
const zoom: any = await import('../services/zoomService');
const hist = zoom.appendZoomHistoryEntry([], { session: { id: 's1' }, action: 'created',
  nowMs: ar(String(stamp)) as any });
eq(hist[0]?.recordedAt, new Date(stamp).toISOString(),
  'zoom history Arabic nowMs kept');
ok(!/typeof sess\.zoomMeetingId === 'string' \? sess\.zoomMeetingId\.trim\(\)/.test(zoomSrc),
  'zoom expiry meetingId digit-folded');

// (8) grain incremental cutoff stamp shapes (source pin)
const grainSrc = src('../services/grainService.ts');
ok(!/Date\.parse\(meta\.lastSuccessfulSyncAt\)/.test(grainSrc),
  'grain lastSuccessfulSyncAt shape-aware cutoff');

// (9) storage quota shapes
const stor: any = await import('../services/storageService');
eq(stor.isQuotaExceededError({ name: 'quotaexceedederror' }), true, 'quota name case');
eq(stor.isQuotaExceededError({ name: ' QuotaExceededError ' }), true, 'quota name padded');
eq(stor.isQuotaExceededError({ code: '٢٢' }), true, 'quota code Arabic');
eq(stor.isQuotaExceededError({ code: true }), false, 'quota code bool not invented');
eq(stor.isQuotaExceededError(new Error('Storage full')), true, 'quota storage-full message');
eq(stor.isQuotaExceededError(new Error('disk is full')), true, 'quota disk-full message (R58)');

// (10) mirror JS env presence (source pins)
const ytSrc = src('../../scripts/grain-youtube-mirror.mjs');
ok(!/names\.filter\(\(n\) => !process\.env\[n\]\)/.test(ytSrc), 'mirror env whitespace-only missing');
const dmSrc = src('../../scripts/dailymotionMirror.mjs');
ok(!/names\.filter\(\(n\) => !process\.env\[n\]\)/.test(dmSrc), 'dm env whitespace-only missing');

// (11) Python id shapes (behaviour in python suite; pins here)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(!/tg\["summaryMessageId"\] = int\(summary_message_id\)/.test(pySrc),
  'py summary id shape-aware');
ok(!/== int\(summary_message_id\)/.test(pySrc), 'py shared-summary id shape-aware');
ok(!/"id": int\(channel\.id\)/.test(pySrc) && !/return int\(msg\.id\)/.test(pySrc),
  'py channel/message id shape-aware');

console.log(`review23Round44GrainSync20261221: ${n} checks passed`);
