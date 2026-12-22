import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R43 Grain/Zoom/sync/OTA/storage — NEW beyond R42:
 * (1) zoom SERVER inspect: type/duration/recurrence/occurrence
 *     string/Arabic dropped (client drift check blind), error code
 *     string dropped, meetingId Arabic digits stripped to a
 *     different/empty id on PATCH/GET/DELETE + list, autoRecording
 *     ' Cloud ' missed (no cloud recording -> no Grain).
 * (2) calendar cleanup Zoom ids: Arabic/fullwidth digits in event
 *     text/private prop/session/target/live sets stripped — dead
 *     event never cleaned, live guard failed to protect.
 * (3) calendar Retry-After HTTP-date/Arabic read 0 (hammering),
 *     auth timeout Arabic ignored / bool -> 25ms instant fail.
 * (4) presence proof: ts string/Arabic, pub/sig padded, platform
 *     variant rejected/dropped although signature is over the
 *     canonical numeric ts + 'android'.
 * (5) HLC stamp pt/c string/Arabic ignored everywhere (persisted,
 *     durable, setState, update, toHlc) — clock rolled back, newer
 *     edit lost; storage wipe preserved fractional pt verbatim.
 * (6) storage durable equality: RegExp/Error vs {}, Uint8Array vs
 *     plain object verified as equal; Dexie row updatedAtMs
 *     ISO/Arabic vs tombstone compared raw (old row resurrects).
 * (7) grain part2-pending durations/start/now raw Number():
 *     bool durations ruled part2 out, Arabic/negative/Infinity
 *     pending forever; gap minutes negative/string persisted.
 * (8) mirror JS: telegram messageId string/Arabic = no artifact
 *     (re-upload / retraction skipped), upload attempts string
 *     reset retry cap, DM expires_in string/Arabic/bool, DM
 *     playlist padded name duplicate created.
 * (9) grain server filter/include/operation variants dropped
 *     (attendance ' Hosted ', format ' JSON ', op case/padded),
 *     content-length Arabic bypassed declared-size cap.
 * (10) firebase workspace: recentlyDeleted 'false'/[]/bool claimed
 *     complete+authoritative tombstones; legacy-ignored counter
 *     Arabic/bool reset/invented.
 * (11) OTA bundle env 'false' flags ran the publisher; update card
 *     build Arabic parseInt NaN -> build 0, progress percent
 *     string/Arabic raw.
 * (12) Python: flood seconds string/Arabic missed (hammering) /
 *     bool invented, t.me link trailing-slash/query/http/host-case/
 *     Arabic-digit rejected (complete mirror clobbered),
 *     same-peer/folder/importer ids bool/float/string mishandled.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round43GrainSync20261221.test.ts */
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

// (1) zoom server inspect / meetingId / autoRecording (source pins: routes)
const zoomSrv = src('../server/zoomServerProxy.ts');
ok(!/typeof rawRecurrence\.type === 'number'/.test(zoomSrv), 'zoom srv recurrence type shape-aware');
ok(!/typeof occ\?\.duration === 'number'/.test(zoomSrv), 'zoom srv occurrence duration shape-aware');
ok(!/typeof m\.type === 'number'/.test(zoomSrv), 'zoom srv type shape-aware');
ok(!/typeof m\.duration === 'number'/.test(zoomSrv), 'zoom srv duration shape-aware');
ok(!/typeof errObj\.code === 'number'/.test(zoomSrv), 'zoom srv error code shape-aware');
ok(zoomSrv.includes('zoomMeetingId43(req.params?.meetingId)')
  && !/String\(req\.params\?\.meetingId/.test(zoomSrv), 'zoom srv meetingId digit-folded not stripped');
ok(!/autoRecording === 'cloud'/.test(zoomSrv), 'zoom srv autoRecording variant-aware');

// (2) calendar cleanup zoom ids
const cal: any = await import('../services/calendarSyncService');
const evt = (id: string, zids: string[]) => ({ id, summary: 'x', conferenceJoinUrls: [],
  privateExtendedProperties: {}, extractedZoomMeetingIds: zids, extractedZoomJoinUrls: [] });
const matched = cal.matchGoogleCalendarEventsToZoomCleanup({
  calendarEvents: [evt('e1', [ar('12345678901')])],
  targetZoomMeetingIds: new Set(['12345678901']), targetZoomJoinUrls: new Set(), sessions: [] });
eq(matched.matchedToDelete.length, 1, 'cleanup Arabic extracted id matches target');
const live = cal.matchGoogleCalendarEventsToZoomCleanup({
  calendarEvents: [evt('e2', ['12345678901'])],
  targetZoomMeetingIds: new Set(['12345678901']), targetZoomJoinUrls: new Set(), sessions: [],
  liveZoomMeetingIds: new Set([ar('12345678901')]) });
eq(live.matchedToDelete.length, 0, 'cleanup Arabic live id protects event');
eq(live.ambiguousEvents.length, 1, 'cleanup live event ambiguous not deleted');
const calSrc = src('../services/calendarSyncService.ts');
ok(!/privateExtendedProperties\.zoomMeetingId\.replace\(\/\[\^0-9\]\/g/.test(calSrc),
  'cleanup private-prop zoom id digit-folded');
ok(calSrc.includes('foldCalDigits43'), 'cleanup text extraction digit-folded');

// (3) calendar retry-after + timeout shapes
eq(typeof cal.parseCalendarRetryAfterMs43, 'function', 'retry-after helper exported');
eq(cal.parseCalendarRetryAfterMs43('٢'), 2000, 'retry-after Arabic seconds');
eq(cal.parseCalendarRetryAfterMs43(new Date(now + 3000).toUTCString(), now) >= 2000, true,
  'retry-after HTTP-date');
eq(cal.parseCalendarRetryAfterMs43(true), 0, 'retry-after bool not 1s');
eq(cal.parseCalendarRetryAfterMs43('-5'), 0, 'retry-after negative zero');
ok(!/Number\(retryAfterHeader\)/.test(calSrc), 'retry-after sites shape-aware');
ok(!/Number\(timeoutMs\)/.test(calSrc) && !/Number\(calendarAuthTimeouts\.verifyFetchMs\)/.test(calSrc),
  'calendar timeout shape-aware');

// (4) presence proof shapes
const pres: any = await import('../services/sync/presenceRoom');
pres.__resetPresenceSigningForTests();
const dev = { deviceId: 'dev-r43', deviceName: 'Phone', permanentPeerId: 'peer-r43', platform: 'android' };
const proof = await pres.signPresenceAnnounce(dev);
ok(proof, 'presence proof signed');
const members = await pres.filterVerifiedPresenceMembers([
  { ...dev, lastSeen: now, ts: ar(String(proof.ts)), pub: ` ${proof.pub} `, sig: ` ${proof.sig} ` }],
  'self-r43');
eq(members.length, 1, 'presence Arabic ts + padded pub/sig verifies');
eq(pres.isValidPresenceMessage({ type: 'announce', device: dev, ts: String(proof.ts),
  pub: proof.pub, sig: proof.sig }), true, 'presence message string ts valid');
eq(pres.isValidPresenceMessage({ type: 'announce', device: dev, ts: true,
  pub: proof.pub, sig: proof.sig }), false, 'presence message bool ts invalid');
const presSrc = src('../services/sync/presenceRoom.ts');
ok(!/typeof rawDev\.ts === 'number'/.test(presSrc), 'presence hasProof shape-aware');
ok(!/typeof msg\.ts === 'number'/.test(presSrc), 'presence holder proof store shape-aware');

// (5) HLC stamp shapes
const hlc: any = await import('../services/sync/hlcClock');
const pt = now - 1000;
eq(hlc.HybridLogicalClock.compare(
  { hlc: { pt: ar(String(pt + 5000)), c: '٣', nodeId: 'a' } },
  { hlc: { pt, c: 99, nodeId: 'b' } }), 1, 'hlc Arabic pt/c orders newer');
eq(hlc.HybridLogicalClock.compare(
  { pt: String(pt), c: '٥', nodeId: 'a' }, { pt, c: 3, nodeId: 'b' }), 1,
  'hlc bare string pt/c counter orders');
eq(hlc.HybridLogicalClock.compare(
  { hlc: { pt: true, c: true }, updatedAt: pt }, { pt: pt - 1000, c: 0 }), 1,
  'hlc bool stamp falls back to updatedAt not pt=1');
const clock = new hlc.HybridLogicalClock('r43node');
clock.setState({ pt: ar(String(pt + 60_000)), c: '٧' });
eq(clock.getState().pt, pt + 60_000, 'hlc setState Arabic pt adopted');
eq(clock.getState().c, 7, 'hlc setState Arabic c adopted');
const upd = clock.update({ pt: String(pt + 120_000), c: '٢', nodeId: 'x' });
eq(upd.pt, pt + 120_000, 'hlc update string pt adopted');
const storSrc = src('../services/storageService.ts');
ok(storSrc.includes('Number.isSafeInteger(pt42)'), 'storage wipe fractional hlc pt rejected');

// (6) storage equality + dexie row stamp
const stor: any = await import('../services/storageService');
stor.__setSimulatePrimaryDbForTests(true);
await stor.storage.setItem('r43_re', /abc/gi);
eq(await stor.storage.verifyDurableReadBackValue('r43_re', {}), false, 'regexp not equal {}');
eq(await stor.storage.verifyDurableReadBackValue('r43_re', /abc/gi), true, 'regexp equal regexp');
await stor.storage.setItem('r43_ta', new Uint8Array([1, 2]));
eq(await stor.storage.verifyDurableReadBackValue('r43_ta', { 0: 1, 1: 2 }), false,
  'typed array not equal plain object');
eq(await stor.storage.verifyDurableReadBackValue('r43_ta', new Uint8Array([1, 2])), true,
  'typed array equal typed array');
await stor.storage.setItem('r43_err', new Error('boom'));
eq(await stor.storage.verifyDurableReadBackValue('r43_err', {}), false, 'error not equal {}');
const dexSrc = src('../services/dexieCacheDb.ts');
ok(!/rowUpdatedAtMs = \(await database\?\.cache\.get\(key\)\)\?\.updatedAtMs \?\? 0/.test(dexSrc),
  'dexie row stamp shape-aware vs tombstone');

// (7) grain part2 pending + gap
const picker: any = await import('../components/GrainTitlePicker');
eq(picker.isGrainPart2PossiblyPending({ lessonDurationMinutes: true as any,
  recordingDurationMinutes: true as any, part2Known: false }), true,
  'part2 bool durations unknown not ruled out');
eq(picker.isGrainPart2PossiblyPending({ lessonDurationMinutes: ar('30') as any,
  recordingDurationMinutes: ar('20') as any, part2Known: false }), false,
  'part2 Arabic short durations ruled out');
eq(picker.isGrainPart2PossiblyPending({ lessonDurationMinutes: -60,
  recordingDurationMinutes: -1, part2Known: false }), true,
  'part2 negative durations unknown');
eq(picker.isGrainPart2PossiblyPending({ lessonDurationMinutes: 60,
  recordingDurationMinutes: 44, part2Known: false,
  lessonStartMs: ar(String(now - 10 * 3600_000)) as any, nowMs: now }), false,
  'part2 Arabic start stamp time cap applies');
const grainSrc = src('../services/grainService.ts');
ok(!/typeof computedGapMinutes === 'number'/.test(grainSrc), 'grain gap string/Arabic kept');
ok(grainSrc.includes('part2StartGapMinutes: Math.max(0,'), 'grain gap negative clamped in sanitize');

// (8) mirror JS artifacts / attempts / DM token+playlist
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
eq(common.hasMirrorProviderArtifact({ providers: { telegram: { messageId: ar('45') } } }), true,
  'mirror telegram Arabic messageId artifact');
eq(common.hasMirrorProviderArtifact({ providers: { telegram: { messageId: '0' } } }), false,
  'mirror telegram zero messageId no artifact');
eq(common.hasMirrorProviderArtifact({ providers: { telegram: { messageId: true } } }), false,
  'mirror telegram bool messageId no artifact');
let attemptDoc: any = null;
await common.recordYoutubeUploadRequestAttempt(
  { collection: () => ({ doc: () => ({ set: async (d: any) => { attemptDoc = d; } }) }) },
  { serverTimestamp: () => 'ts' }, 'g1', ar('4'));
eq(attemptDoc.attempts, 4, 'mirror attempts Arabic kept not reset');
const ytSrc = src('../../scripts/grain-youtube-mirror.mjs');
ok(!/typeof entry\.messageId === 'number'/.test(ytSrc), 'mirror provider artifact shape-aware');
const dm: any = await import('../../scripts/dailymotionMirror.mjs');
const dmSrc = src('../../scripts/dailymotionMirror.mjs');
ok(!/typeof data\.expires_in === 'number'/.test(dmSrc), 'dm expires_in shape-aware');
const playlist = await dm.resolveDmPlaylistId(
  { fetchImpl: async () => ({ ok: true, status: 200,
    json: async () => ({ list: [{ id: 'pl1', name: ' Group A ' }], has_more: false }) }),
    getToken: async () => 'tok' }, 'profile1', 'Group A', new Map());
eq(playlist, 'pl1', 'dm playlist padded name found not duplicated');

// (9) grain server filter/include/operation + content-length
const grainSrv: any = await import('../server/grainServerProxy');
const filt = grainSrv.sanitizeGrainRecordingFilter({ attendance: ' Hosted ',
  participant_scope: 'ｉｎｔｅｒｎａｌ' });
eq(filt?.attendance, 'hosted', 'grain srv attendance variant');
eq(filt?.participant_scope, 'internal', 'grain srv scope fullwidth');
const inc = grainSrv.sanitizeGrainRecordingInclude(
  { ai_template_sections: { format: ' JSON ', allowed_sections: [' summary ', 'summary'] } });
eq(inc?.ai_template_sections?.format, 'json', 'grain srv include format variant');
eq(inc?.ai_template_sections?.allowed_sections?.length, 1, 'grain srv sections deduped');
const target = grainSrv.buildWhitelistedGrainTarget({ operation: ' List_Recordings ',
  bodyPayload: {} });
eq(target.valid, true, 'grain srv operation variant accepted');
const bounded = await grainSrv.readBoundedUpstreamText(
  { headers: { get: () => ar('6000000') }, text: async () => 'x' }, 1024);
eq(bounded, null, 'grain srv content-length Arabic cap enforced');

// (10) firebase workspace authority + counter
const fb: any = await import('../services/firebaseWorkspaceSync');
const reassembled = fb.reassembleWorkspaceSnapshot(new Map([['profile_settings', [{
  chunkIndex: 0, totalChunks: 1, updatedAtMs: now,
  payloadChunk: JSON.stringify(
    { recentlyDeleted: 'false', _legacyFirestoreTeacherSetsIgnored: ar('5') }) }]]]), {});
eq(reassembled.hasCompleteProfileSettings, false,
  "firebase recentlyDeleted 'false' not complete");
eq(reassembled.hasAuthoritativeTombstones, false,
  "firebase recentlyDeleted 'false' not authoritative");
const fbSrc = src('../services/firebaseWorkspaceSync.ts');
ok(!/Number\(baseObj\._legacyFirestoreTeacherSetsIgnored\)/.test(fbSrc)
  && !/Number\(reassembled\._legacyFirestoreTeacherSetsIgnored\)/.test(fbSrc),
  'firebase legacy counter shape-aware');
ok(!/if \(parsedDelta\.recentlyDeleted\)/.test(fbSrc), 'firebase delta authority shape-aware');

// (11) OTA bundle env + update card shapes (source pins)
const bundleSrc = src('../../scripts/make-ota-bundle.mjs');
ok(bundleSrc.includes('envFlag43'), 'ota bundle env false flags honoured');
const cardSrc = src('../components/AppUpdateCard.tsx');
ok(!/Number\.parseInt\(build, 10\)/.test(cardSrc), 'update card build digit-folded');
ok(!/downloadProgress\.percent >= 0/.test(cardSrc), 'update card percent shape-aware');

// (12) Python parity pins (behaviour in python suite)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('def _flood_seconds43'), 'py flood seconds helper');
ok(!/isinstance\(seconds, \(int, float\)\)/.test(pySrc), 'py flood sites shape-aware');
ok(pySrc.includes('def _same_peer_id43'), 'py same-peer id helper');

console.log(`review23Round43GrainSync20261221: ${n} checks passed`);
