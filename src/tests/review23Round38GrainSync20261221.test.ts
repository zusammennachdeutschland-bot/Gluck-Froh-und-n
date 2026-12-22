import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R38 Grain/Zoom/sync/OTA/storage. Previous attempt's 6
 * candidate groups, verified fail-before:
 * (1) portal publisher hook raw deleted/archived/revoked variants —
 *     deleted:'false' (truthy) swept a LIVE student's link,
 *     archived:'نعم'/status:'مؤرشف' kept publishing an archived one,
 *     token revoked:'false'/'نعم' docs normalized to null (invisible).
 * (2) expressApp DTO allowReplay:'false'/'لا'/0 served true (replay
 *     reopened); deadline/dueDate epoch/{seconds} shapes dropped from
 *     DTO (player saw no close); manualReopenedAt string/{seconds}/
 *     seconds dropped or raw (player read closed).
 * (3) homeworkDeadline manualReopenedAt {seconds}/seconds-epoch
 *     ignored — reopened assignment stayed closed.
 * (4) syncEventQueue stored timestamp shapes (ISO/numeric-string/
 *     seconds/{seconds}) dropped on load; type spellings
 *     ('Session-Cancelled', fullwidth, US canceled) never deduped and
 *     the peer orchestrator never applied them.
 * (5) otaUpdate bundle status/version raw — status:' Pending ' never
 *     parked ready, status:'Deleted' counted usable, version case/
 *     padding mismatch redownloaded / offered running as update.
 * (6) zoomService deleted!=='false' — deleted:'false'/'لا'/0 claimed
 *     deleted:true (false success, meeting still live).
 * Fresh sweep: grain/zoom boolishFlag only knew true/false strings
 * (enabled:'لا' stayed enabled, connected:'نعم' read disconnected);
 * zoom evaluateRemoteZoomMeetingMatch occurrence status:'Deleted'
 * counted live (R37 fixed only the reschedule picker).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round38GrainSync20261221.test.ts */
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
const past = now - 60_000;

// (1) portal gone/revoked variants
const tok: any = await import('../shared/parentPortalToken');
for (const s of [{ deleted: 'نعم' }, { deleted: 'true' }, { deleted: 1 }, { isDeleted: 'yes' },
  { status: 'archived' }, { status: ' Archived ' }, { status: 'مؤرشف' }, { status: 'is-archived' },
  { status: 'archiviert' }, { status: 'محذوف' }, { archived: 'نعم' }, { archived: 'true' }, { isArchived: 1 }])
  eq(tok.isPortalStudentGoneRecord(s), true, `gone ${JSON.stringify(s)}`);
for (const s of [{}, { status: 'active' }, { deleted: 'false' }, { deleted: 'لا' }, { deleted: 0 },
  { archived: 'false' }, { status: 'active', deletedAt: past }])
  eq(tok.isPortalStudentGoneRecord(s), false, `live ${JSON.stringify(s)}`);
const hookSrc = readFileSync(new URL('../hooks/useParentPortalSnapshotPublisher.ts', import.meta.url), 'utf8');
ok(hookSrc.includes('isPortalStudentGoneRecord(student)'), 'hook sweep uses gone helper');
ok(hookSrc.includes('isPortalStudentGoneRecord(currentStudent)'), 'hook pre-write recheck uses gone helper');
ok(!/student\.deleted \|\| student\.status/.test(hookSrc), 'hook no raw deleted/status compare');
ok(!/!d\.revoked/.test(hookSrc), 'hook no raw !d.revoked');
const tokenDoc = (revoked: any) => tok.normalizeParentPortalTokenDoc(
  { token: 'AbC234xYz789', studentId: 's1', ownerUid: 't1', createdAt: '2026-12-01T00:00:00Z', revoked });
eq(tokenDoc('false')?.revoked, false, 'revoked false-string doc live');
eq(tokenDoc('لا')?.revoked, false, 'revoked لا doc live');
eq(tokenDoc(0)?.revoked, false, 'revoked 0 doc live');
eq(tokenDoc('نعم')?.revoked, true, 'revoked نعم doc revoked');
eq(tokenDoc('true')?.revoked, true, 'revoked true-string doc revoked');
eq(tokenDoc(1)?.revoked, true, 'revoked 1 doc revoked');
eq(tokenDoc('maybe'), null, 'revoked junk doc still rejected');
eq(tok.isRevokedPortalTokenDoc({ revoked: 'نعم' }), true, 'revoked helper نعم');
eq(tok.isRevokedPortalTokenDoc({ revoked: 'false' }), false, 'revoked helper false-string');

// (3) homeworkDeadline manualReopenedAt shapes (before DTO: same rule)
const hd: any = await import('../shared/homeworkDeadline');
const closedHw = { deadline: new Date(past).toISOString() };
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: now }, now), false, 'reopen ms open');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: Math.floor(now / 1000) }, now), false, 'reopen seconds-epoch open');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: String(Math.floor(now / 1000)) }, now), false, 'reopen seconds-string open');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: { seconds: Math.floor(now / 1000) } }, now), false, 'reopen {seconds} open');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: { _seconds: String(Math.floor(now / 1000)) } }, now), false, 'reopen {_seconds:string} open');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: new Date(now).toISOString() }, now), false, 'reopen ISO open');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: { seconds: Math.floor((past - 120_000) / 1000) } }, now), true, 'reopen before close stays closed');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: Math.floor((now + 3_600_000) / 1000) }, now), true, 'future reopen seconds stays closed');
eq(hd.isHomeworkClosedByDate({ ...closedHw, manualReopenedAt: 'junk' }, now), true, 'junk reopen stays closed');
// fresh within (3): toISOString() deadline (fractional seconds) never
// closed — foldDeadlineDate turned '.' into '-'.
eq(hd.isHomeworkClosedByDate(closedHw, now), true, 'ISO millis deadline closes');
eq(hd.homeworkDeadlineToCairoDateInput(new Date(past).toISOString()).length, 10, 'ISO millis deadline prefills date input');

// (2) expressApp DTO
const api: any = await import('../api/expressApp');
const dtoBase = { id: 'a1', title: 'HW', audienceMode: 'open', isActive: true, setSnapshot: { id: 's', title: 'S', items: [] } };
for (const v of [false, 'false', 'لا', 0, '0', 'no', 'ｆａｌｓｅ'])
  eq(api.toPublicAssignmentDto({ ...dtoBase, allowReplay: v }).allowReplay, false, `allowReplay ${JSON.stringify(v)} off`);
for (const v of [true, 'true', 'نعم', 1, undefined])
  eq(api.toPublicAssignmentDto({ ...dtoBase, allowReplay: v }).allowReplay, true, `allowReplay ${JSON.stringify(v)} on/default`);
const dlSec = Math.floor(past / 1000);
for (const [label, deadline] of [['epoch-ms', past], ['seconds', dlSec], ['{seconds}', { seconds: dlSec }], ['numeric-string', String(past)]] as const) {
  const dto = api.toPublicAssignmentDto({ ...dtoBase, deadline });
  ok(dto.deadline, `deadline ${label} carried`);
  eq(hd.isHomeworkClosedByDate(dto, now), true, `deadline ${label} closes in player rule`);
}
const dueDto = api.toPublicAssignmentDto({ ...dtoBase, dueDate: { seconds: dlSec } });
ok(dueDto.dueDate, 'dueDate {seconds} carried');
for (const [label, manualReopenedAt] of [['seconds', Math.floor(now / 1000)], ['string', String(now)],
  ['{seconds}', { seconds: Math.floor(now / 1000) }], ['ISO', new Date(now).toISOString()]] as const) {
  const dto = api.toPublicAssignmentDto({ ...dtoBase, deadline: new Date(past).toISOString(), manualReopenedAt });
  eq(typeof dto.manualReopenedAt, 'number', `manualReopenedAt ${label} canonical ms`);
  eq(hd.isHomeworkClosedByDate(dto, now), false, `manualReopenedAt ${label} open in player rule`);
}
eq(api.toPublicAssignmentDto({ ...dtoBase, manualReopenedAt: 'junk' }).manualReopenedAt, undefined, 'junk manualReopenedAt dropped');
// fresh: server open rule status/flag variants parity with firebaseAdmin R37
for (const extra of [{ status: 'مغلق' }, { status: 'Ｃｌｏｓｅｄ' }, { status: 'geschlossen' },
  { deleted: '١' }, { deleted: 'أيوه' }, { isActive: '٠' }, { archived: 'نعم' }, { status: 'gelöscht' }])
  eq(api.__isServerAssignmentOpenForTesting({ ...dtoBase, ...extra }), false, `server closed ${JSON.stringify(extra)}`);
eq(api.__isServerAssignmentOpenForTesting({ ...dtoBase, deleted: 'false', isActive: 'نعم', status: 'open' }), true, 'server live spellings open');

// (4) syncEventQueue shapes + type spellings
const q: any = await import('../services/sync/syncEventQueue');
eq(q.normalizeSyncEventType(' Session-Cancelled '), 'session_cancelled', 'type hyphen/case');
eq(q.normalizeSyncEventType('ｓｅｓｓｉｏｎ_cancelled'), 'session_cancelled', 'type fullwidth');
eq(q.normalizeSyncEventType('session_canceled'), 'session_cancelled', 'type US canceled');
eq(q.normalizeSyncEventType('lesson updated'), 'lesson_updated', 'type space');
eq(q.parseSyncEventTimestampMs(Math.floor(now / 1000)), Math.floor(now / 1000) * 1000, 'ts seconds');
eq(q.parseSyncEventTimestampMs(String(now)), now, 'ts numeric-string');
eq(q.parseSyncEventTimestampMs({ seconds: Math.floor(now / 1000) }), Math.floor(now / 1000) * 1000, 'ts {seconds}');
ok(Math.abs(q.parseSyncEventTimestampMs(new Date(now).toISOString()) - now) < 1000, 'ts ISO');
mem.set('dl_sync_outgoing_events', JSON.stringify([
  { id: ' e1 ', type: 'Session-Cancelled', payload: { lessonId: ' l1 ' }, timestamp: new Date(now).toISOString(), deviceId: 'd1' },
  { id: 'e2', type: 'session_canceled', payload: { lessonId: 'l2' }, timestamp: String(now), deviceId: 'd1' },
  { id: 'e3', type: 'lesson_updated', payload: { lessonId: 'l3' }, timestamp: { seconds: Math.floor(now / 1000) }, deviceId: 'd1' },
  { id: 'e4', type: 'session_cancelled', payload: { lessonId: 'l4' }, timestamp: Math.floor(now / 1000), deviceId: 'd1' },
  { id: 'e5', type: 'session_cancelled', payload: { lessonId: 'l5' }, timestamp: 'junk', deviceId: 'd1' },
]));
q.__resetSyncEventQueueForTests();
const pending = await q.syncEventQueue.getPendingEvents();
eq(pending.length, 4, 'stored shape events survive load, junk dropped');
eq(pending[0].id, 'e1', 'stored id trimmed');
eq(pending[0].type, 'session_cancelled', 'stored type canonical');
eq(pending[0].payload.lessonId, 'l1', 'stored lessonId trimmed');
ok(pending.every((e: any) => typeof e.timestamp === 'number' && e.timestamp > now - 120_000), 'stored timestamps canonical ms');
// enqueue variant dedupes against stored canonical cancel for same lesson
await q.syncEventQueue.enqueue('SESSION-CANCELLED', { lessonId: 'l1' }, 'd1');
const pending2 = await q.syncEventQueue.getPendingEvents();
eq(pending2.filter((e: any) => e.type === 'session_cancelled' && e.payload.lessonId === 'l1').length, 1, 'variant enqueue dedupes');
const orchSrc = readFileSync(new URL('../services/sync/syncOrchestrator.ts', import.meta.url), 'utf8');
ok((orchSrc.match(/normalizeSyncEventType\(evt\.type\)/g) || []).length >= 2, 'orchestrator inbound type canonical both loops');
ok(!/Number\(evt\.payload\?\.timestamp/.test(orchSrc), 'orchestrator no raw Number(timestamp)');

// (5) otaUpdate status/version raw
const ota: any = await import('../shared/otaUpdate');
const bundle = (over: any) => ({ id: 'b1', version: 'abc123', status: 'pending', downloaded: new Date(now).toISOString(), ...over });
eq(ota.pickReadyBundleFromDevice([bundle({ status: ' Pending ' })], 'running1')?.version, 'abc123', 'ota status padded pending parks');
eq(ota.pickReadyBundleFromDevice([bundle({ status: 'ＰＥＮＤＩＮＧ' })], 'running1')?.id, 'b1', 'ota status fullwidth pending parks');
eq(ota.pickReadyBundleFromDevice([bundle({ version: ' abc123 ' })], 'running1', 'abc123')?.version, 'abc123', 'ota version padded matches expected');
eq(ota.pickReadyBundleFromDevice([bundle({ version: 'ABC123' })], 'abc123'), null, 'ota version case = running, not update');
eq(ota.pickReadyBundleFromDevice([bundle({ id: ' builtin ' })], 'running1'), null, 'ota builtin padded excluded');
eq(ota.pickReadyBundleFromDevice([bundle({ status: 'Deleted' })], 'running1'), null, 'ota Deleted not ready');
eq(ota.isOtaProgressForVersion({ bundle: { version: ' ABC123 ' } }, 'abc123'), true, 'ota progress version variant counts');
eq(ota.shouldApplyOta({ version: 'ABC123', checksum: 'a'.repeat(64) }, 'abc123', null), false, 'ota manifest case = running no apply');
eq(ota.shouldApplyOta({ version: ' abc123 ', checksum: 'a'.repeat(64) }, 'running1', null), true, 'ota manifest padded version shape-valid');
eq(ota.shouldApplyOta({ version: 'ｂｃｄ234', checksum: 'a'.repeat(64) }, 'running1', null), true, 'ota manifest fullwidth version shape-valid');
eq(ota.shouldApplyOta({ version: 'bcd234', checksum: 'a'.repeat(64) }, 'running1', ' BCD234 '), false, 'ota failed version variant blocks');
eq(ota.isPendingOtaStale('ABC123', 'abc123', null), true, 'ota pending case = running stale');
eq(ota.isPendingOtaStale('abc123', 'running1', ' ABC123 '), false, 'ota pending = manifest variant keep');

// (6) zoom deleted false-success + fresh boolish/occurrence
const zoom: any = await import('../services/zoomService');
for (const deleted of ['false', 'لا', 0, 'no', false]) {
  zoom.__setZoomProxyFetchForTesting(async () => ({ ok: true, status: 200,
    json: async () => ({ deleted }), headers: { get: () => null } }));
  const r = await zoom.deleteZoomMeetingSeriesRemote('123456789', { maxRetries: 0, retryDelayMs: 0 });
  eq(r.ok, false, `zoom deleted ${JSON.stringify(deleted)} not success`);
  eq(r.deleted, false, `zoom deleted ${JSON.stringify(deleted)} deleted:false`);
}
for (const deleted of [true, 'true', 'نعم', 1, undefined]) {
  zoom.__setZoomProxyFetchForTesting(async () => ({ ok: true, status: 200,
    json: async () => ({ deleted }), headers: { get: () => null } }));
  const r = await zoom.deleteZoomMeetingSeriesRemote('123456789', { maxRetries: 0, retryDelayMs: 0 });
  eq(r.ok, true, `zoom deleted ${JSON.stringify(deleted)} success`);
}
zoom.__setZoomProxyFetchForTesting(null);
// fresh: occurrence Deleted variant not live in match evaluation
const occMatch = zoom.evaluateRemoteZoomMeetingMatch(
  { weekday: 1, weekdayName: 'Monday', startTime: '18:00', recurrence: 'weekly', timezone: 'Africa/Cairo', standardizedTitle: 'Klasse 5' },
  { zoomMeetingId: '123456789', topic: 'Klasse 5', type: 8, timezone: 'Africa/Cairo', duration: 60,
    joinUrl: 'https://zoom.us/j/123456789',
    occurrences: [{ occurrenceId: 'o1', startTime: '2026-12-21T16:00:00Z', status: 'Deleted', duration: 60 }] });
ok(!occMatch.reasons?.some((r: string) => /occurrence/i.test(r)) || occMatch.verdict !== 'verified_strong',
  'zoom Deleted occurrence not verified live');
// fresh: grain/zoom boolish meta variants via storage readers
const grain: any = await import('../services/grainService');
mem.set('glueck_grain_integration_meta_v1', JSON.stringify({ enabled: 'لا', connected: 'نعم', hasToken: '١' }));
const gs = grain.loadGrainIntegrationMeta();
eq(gs.enabled, false, 'grain enabled لا off');
eq(gs.connected, true, 'grain connected نعم on');
eq(gs.hasToken, true, 'grain hasToken ١ on');
mem.set('glueck_zoom_ui_meta_v1', JSON.stringify({ connected: 'نعم', hasCredentials: 'لا', isBasicPlan: 1 }));
const zm = zoom.loadZoomUiMeta();
eq(zm.connected, true, 'zoom connected نعم on');
eq(zm.hasCredentials, false, 'zoom hasCredentials لا off');
eq(zm.isBasicPlan, true, 'zoom isBasicPlan 1 on');


// ---- Fresh sweep beyond previous attempt (fail-before verified) ----
// (7) removed-flag parity: grainService knew نعم/١/fullwidth, mirror
// core/status/JS/Py did not — removed:'نعم' mirror re-uploaded.
const core: any = await import('../shared/recordingMirrorCore');
const yt = { youtube: { status: 'complete', videoId: 'abcdefghijk', url: 'https://www.youtube.com/watch?v=abcdefghijk' } };
for (const removed of ['نعم', '١', 'on', 'y', 'ｔｒｕｅ', 'أيوه'])
  eq(core.parseRecordingMirrorDoc('g1', { removed, providers: yt }), null, `mirror removed ${removed} retracted`);
ok(core.parseRecordingMirrorDoc('g1', { removed: 'لا', providers: yt }), 'mirror removed لا live');
// (8) mirror status token fullwidth/ZW/Arabic parity (complete re-upload)
for (const status of ['Ｃｏｍｐｌｅｔｅ', 'complete\u200b', 'مكتملة', ' Complete '])
  ok(core.parseRecordingMirrorDoc('g1', { providers: { youtube: { ...yt.youtube, status } } })?.providers?.youtube,
    `mirror status ${status} complete`);
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
eq(common.isRemovedFlag('نعم'), true, 'JS removed نعم');
eq(common.isRemovedFlag('لا'), false, 'JS removed لا live');
eq(common.normStatusToken('Ｃｏｍｐｌｅｔｅ'), 'complete', 'JS status fullwidth');
eq(common.normStatusToken('مكتملة'), 'complete', 'JS status Arabic complete');
eq(common.normStatusToken('متجاهل'), 'ignored', 'JS status Arabic ignored');
// (9) removed-library restore: removed:'false' Boolean() kept removed
mem.set('glueck_grain_removed_library_ids_v1', JSON.stringify({ r1: { removed: 'false', at: now }, r2: { removed: 'نعم', at: now } }));
eq(grain.loadRemovedGrainLibraryIds().join(','), 'r2', 'removed-library false-string restored, نعم removed');
// (10) Grain share flags + include flags variants
const gurl = 'https://grain.com/share/recording/abc123';
eq(grain.classifyGrainRecordingShareAccess({ url: gurl, is_public: 'false' } as any).classification, 'restricted', 'is_public false-string restricted');
eq(grain.classifyGrainRecordingShareAccess({ url: gurl, is_public: 'نعم' } as any).classification, 'public_access_verified', 'is_public نعم public');
eq(grain.classifyGrainRecordingShareAccess({ url: gurl, teacherVerifiedPublic: 'true' } as any).classification, 'public_access_verified', 'teacherVerified true-string public');
eq(grain.classifyGrainRecordingShareAccess({ url: gurl, is_public: 'لا', share_state: 'public' } as any).classification, 'restricted', 'is_public لا beats public state');
const incBody = grain.buildCanonicalGrainRequestBody('list_recordings', { include: { highlights: 'true', ai_summary: 'نعم', ai_template_sections: 'true' } });
eq(incBody.bodyObject?.include?.highlights, true, 'client include highlights true-string');
eq(incBody.bodyObject?.include?.ai_summary, true, 'client include ai_summary نعم');
ok(incBody.bodyObject?.include?.ai_template_sections, 'client include ai_template true-string');
const grainProxy: any = await import('../server/grainServerProxy');
const sinc = grainProxy.sanitizeGrainRecordingInclude({ highlights: 'true', ai_summary: 1, ai_template_sections: 'نعم' });
eq(sinc?.highlights, true, 'server include highlights true-string');
eq(sinc?.ai_summary, true, 'server include ai_summary 1');
ok(sinc?.ai_template_sections, 'server include ai_template نعم');
// (11) recording start fullwidth punctuation / comma frac / NBSP parity TS+JS
const rst: any = await import('../shared/recordingStartTime');
const expectMs = Date.UTC(2026, 11, 21, 18, 0, 0);
for (const raw of ['２０２６-１２-２１Ｔ１８：００：００Ｚ', '2026-12-21T18:00:00,000Z', '2026-12-21\u00a018:00:00Z']) {
  eq(rst.parseRecordingStartMs(raw, now + 86400000), expectMs, `TS start ${JSON.stringify(raw)}`);
  eq(common.parseRecordingStartMs(raw, now + 86400000), expectMs, `JS start ${JSON.stringify(raw)}`);
}
// (12) grain card cache shapes: complete/cachedAtMs Arabic/source/primary pad
const card: any = await import('../services/grainCardCache');
mem.set(card.GRAIN_CARD_CACHE_STORAGE_KEY, JSON.stringify([{ lessonId: 'L1', recordingIds: [' r1 '],
  primaryRecordingId: ' r1 ', complete: 'نعم', cachedAtMs: String(now), source: ' Transcript-Analysis ',
  title: 'T', explainedAr: 'E', titlesDe: ['Wohnen'], homeworkOptionsAr: [] }]));
card.__resetGrainCardCacheMemoryForTesting();
const hit = card.getCachedGrainCard('L1', ['r1'], now);
ok(hit, 'card Arabic/numeric-string shapes hydrate');
eq(hit?.complete, true, 'card complete نعم');
eq(hit?.source, 'transcript_analysis', 'card source variant canonical');
eq(hit?.primaryRecordingId, 'r1', 'card primary id trimmed');
// (13) OTA counted/verified variants
mem.set('dl_ota_ready_bundle', JSON.stringify({ id: 'b9', version: 'zzz999', verified: 'نعم', builtAt: new Date(now).toISOString() }));
eq(ota.getPendingOta()?.verified, true, 'ota verified نعم');
const otaSrc = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
ok(!/counted: parsed\.counted === true/.test(otaSrc), 'ota counted variant-aware');
// (14) zoom/calendar/server raw-flag source pins (bridge/vault shapes)
const zoomSrc = readFileSync(new URL('../services/zoomService.ts', import.meta.url), 'utf8');
ok(!/waitingRoom: bodyObj\.waitingRoom === true/.test(zoomSrc), 'zoom waitingRoom variant-aware');
ok(!/Boolean\(d\.isBasicPlan\)/.test(zoomSrc), 'zoom isBasicPlan variant-aware');
const zoomProxySrc = readFileSync(new URL('../server/zoomServerProxy.ts', import.meta.url), 'utf8');
ok(!/waiting_room: req\.body\?\.waitingRoom === true/.test(zoomProxySrc), 'server waiting_room variant-aware');
ok(!/Boolean\(entry\.isBasicPlan\)|Boolean\(finalCreds\.isBasicPlan\)|Boolean\(creds\.isBasicPlan/.test(zoomProxySrc), 'server isBasicPlan variant-aware');
const calSrc = readFileSync(new URL('../services/calendarSyncService.ts', import.meta.url), 'utf8');
ok(!/normStatusTok\(parsed\.scopeVerified\) === 'true'/.test(calSrc), 'calendar scopeVerified variant-aware');
ok(/normalize\('NFKC'\)/.test(calSrc.slice(0, 3000)), 'calendar status token NFKC');
// (15) Python parity + summaryPosted + DM published variants (source pins;
// behaviour run separately against scripts/test_telegram_mirror.py)
const pySrc = readFileSync(new URL('../../scripts/telegram-mirror.py', import.meta.url), 'utf8');
ok(pySrc.includes('"نعم"') && pySrc.includes('unicodedata.normalize'), 'py removed/start parity helpers');
ok(!/bool\(tg\.get\("summaryPosted"\)\)/.test(pySrc), 'py summaryPosted variant-aware');
const dmSrc = readFileSync(new URL('../../scripts/dailymotionMirror.mjs', import.meta.url), 'utf8');
ok(!/data\.published === true \|\| data\.status === 'published'/.test(dmSrc), 'DM published variant-aware');

console.log(`review23Round38GrainSync20261221: ${n} checks passed`);
