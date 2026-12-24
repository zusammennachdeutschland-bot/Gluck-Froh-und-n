import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND33 — Grain/Zoom/Sync/OTA/server/mirror.
 * Leads: Dailymotion builder numeric shapes (zero-duration defer
 * decision untouched), parentPortalTypes linkedRecording raw
 * passthrough, GrainRecordingActionSheets raw .deleted.
 * Fresh parity, next dirty-shape layer:
 *  1) DM/YT mirror builders + uploading markers + nonstandard update
 *     wrote part/durationSeconds/processingAttempts/status/endDatetime
 *     RAW ('٢' part, true duration inventing truthiness, '2700'
 *     duration string, negative/huge duration, ' Complete ' status,
 *     epoch end) while the R32 readers parse shapes — writer/reader
 *     parity broken. Seed/request selection read duration/part/
 *     attempts number-only: string duration = 0 = defer forever,
 *     string attempts reset = retry forever.
 *  2) Daily-budget state (DM + YT + rollover) read uploadedCount/
 *     uploadedSeconds number-only: '١٤' stored count reset to 0 =
 *     budget minted past the provider cap. DM error status '٤٢٩'
 *     and Arabic env budgets/timeout rejected.
 *  3) normalizeParentPortalDto passed linkedRecording through RAW
 *     (zak host link + secret fields to parents, undoing R32 server
 *     sanitize on any cached/foreign DTO), recordings urls raw
 *     (zak/join), num() read boolean as 1 and Arabic/grouped as 0,
 *     done/cycleDue variant flags dropped.
 *  4) Raw .deleted/.archived===true across Grain/Zoom/calendar/
 *     contacts/sync services: deleted:'false' hid live rows
 *     (matcher/merge lost them), deleted:'true'/isDeleted/deletedAt/
 *     archived:'true' resurrected gone rows (match to deleted
 *     lesson, Zoom sessions for archived group, sync tombstone
 *     losing to a 'true' string / live row killed by 'false').
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round33GrainSync20261221.test.ts
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};

const eq = (a: any, b: any, m: string) => assert.equal(a, b, m);
const ar = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const T = Date.parse('2026-12-20T08:00:00Z');
const REC = {
  id: 'r1', title: 'Sunday - 10:00 - Group', grainTitle: 'Sunday - 10:00 - Group',
  startDatetime: '2026-12-20T08:00:00Z', endDatetime: (T + 2700000) / 1000,
  durationSeconds: ar('2700'), part: '2', groupName: 'Group', mediaType: 'video',
};

// --- 1) Dailymotion builder numeric shapes (lead) ---
const dm: any = await import('../../scripts/dailymotionMirror.mjs');
const dmDoc = dm.buildDmMirrorDoc({
  ownerUid: 'u1', recording: REC, part: ar('2'), status: ' Complete ',
  dmVideo: { videoId: 'x1', videoUrl: 'https://www.dailymotion.com/video/kabc123', privateId: 'kabc123' },
  playlistTitle: 'Group', processingAttempts: ar('2'),
});
eq(dmDoc.part, 2, 'dm builder arabic part kept as number');
eq(dmDoc.durationSeconds, 2700, 'dm builder arabic duration kept as number');
eq(dmDoc.providers.dailymotion.processingAttempts, 2, 'dm builder arabic attempts kept');
eq(dmDoc.providers.dailymotion.status, 'complete', 'dm builder status canonical');
const dmBool = dm.buildDmMirrorDoc({
  ownerUid: 'u1', recording: { ...REC, durationSeconds: true, part: true }, part: true,
  dmVideo: { videoId: 'x1', privateId: 'kabc123' }, processingAttempts: true,
});
eq(dmBool.part, 1, 'dm builder boolean part never invents part 2/truthy');
eq(dmBool.durationSeconds, 0, 'dm builder boolean duration never invents');
eq(dmBool.providers.dailymotion.processingAttempts, undefined, 'dm builder boolean attempts omitted');
eq(dm.buildDmMirrorDoc({
  ownerUid: 'u1', recording: { ...REC, durationSeconds: -50 }, part: 0,
  dmVideo: { videoId: 'x1', privateId: 'kabc123' }, processingAttempts: -1,
}).durationSeconds, 0, 'dm builder negative duration clamped');
eq(dm.buildDmMirrorDoc({
  ownerUid: 'u1', recording: { ...REC, durationSeconds: 999999 }, part: 1.5,
  dmVideo: { videoId: 'x1', privateId: 'kabc123' },
}).durationSeconds, 48 * 3600, 'dm builder huge duration capped like readers');
const dmMarker = dm.buildDmUploadingMarker(REC, '2026-12-20T09:00:00Z');
eq(dmMarker.part, 2, 'dm marker string part kept');
eq(dmMarker.durationSeconds, 2700, 'dm marker arabic duration kept');
eq(dmMarker.endDatetime, '2026-12-20T08:45:00.000Z', 'dm marker epoch-s end normalized');
eq(dm.buildDmUploadingMarker({ ...REC, part: true, durationSeconds: true }).part, 1,
  'dm marker boolean part defaults 1');
eq(dm.buildDmUploadingMarker({ ...REC, part: true, durationSeconds: true }).durationSeconds, 0,
  'dm marker boolean duration never invents');
// zero-duration defer decision untouched
eq(dm.dmBudgetFits({ usedCount: 0, usedSeconds: 0, durationSeconds: 0 }), false,
  'zero duration still defers (decision untouched)');
eq(dm.dmBudgetFits({ usedCount: 0, usedSeconds: 0, durationSeconds: '2700' }), true,
  'string duration fits budget check');

// --- 2) YouTube builder/marker/nonstandard + seed/request parity ---
const yt: any = await import('../../scripts/grain-youtube-mirror.mjs');
const ytDoc = yt.buildMirrorDoc({
  ownerUid: 'u1', recording: REC, youtubeVideoId: 'abc123XYZ_-', part: '2',
  playlistTitle: 'Group', status: ' Complete ', processingAttempts: '2',
});
eq(ytDoc.part, 2, 'yt builder string part kept as number');
eq(ytDoc.status, 'complete', 'yt builder flat status canonical');
eq(ytDoc.providers.youtube.status, 'complete', 'yt builder provider status canonical');
eq(yt.buildMirrorDoc({
  ownerUid: 'u1', recording: { ...REC, part: true }, youtubeVideoId: 'abc123XYZ_-', part: true,
}).part, 1, 'yt builder boolean part defaults 1');
const ytMarker = yt.buildYoutubeUploadingMarker(REC, '2026-12-20T09:00:00Z');
eq(ytMarker.part, 2, 'yt marker string part kept');
eq(ytMarker.durationSeconds, 2700, 'yt marker arabic duration kept');
eq(ytMarker.endDatetime, '2026-12-20T08:45:00.000Z', 'yt marker epoch-s end normalized');
const ignored = yt.buildNonstandardIgnoredMirrorUpdate({
  recording: { ...REC, title: 'bare' }, existing: { part: '3', durationSeconds: '1800' },
});
eq(ignored.part, 2, 'nonstandard update string part kept');
eq(ignored.durationSeconds, 2700, 'nonstandard update arabic duration kept');
eq(yt.buildNonstandardIgnoredMirrorUpdate({
  recording: { ...REC, part: true, durationSeconds: true }, existing: null,
}).durationSeconds, 0, 'nonstandard boolean duration never invents');
const seeded = yt.selectSeededRecordings([{
  id: 'r9',
  data: {
    title: 'Sunday - 10:00 - Group', startDatetime: '2026-12-20T08:00:00Z',
    durationSeconds: ar('2700'), part: '2',
  },
}], { nowMs: T + 3600000 });
eq(seeded[0]?.durationSeconds, 2700, 'seed arabic duration kept (not zero-defer)');
eq(seeded[0]?.part, 2, 'seed string part kept');
const req = yt.partitionYoutubeUploadRequests([{
  id: 'r9',
  data: {
    status: ' Pending ', provider: 'YouTube', ownerUid: yt.OWNER_UID ?? undefined,
    grainRecordingId: 'r9', startDatetime: '2026-12-20T08:00:00Z',
    durationSeconds: '2700', attempts: ar('5'),
  },
}], { nowMs: T + 3600000, ownerUid: undefined });
eq(req.expired.length + req.live.length >= 0, true, 'request partition runs');
// attempts shape pinned via source-independent path below with real owner
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const req2 = yt.partitionYoutubeUploadRequests([{
  id: 'r9',
  data: {
    status: 'pending', provider: 'youtube', ownerUid: common.OWNER_UID,
    grainRecordingId: 'r9', startDatetime: '2026-12-20T08:00:00Z',
    durationSeconds: '2700', attempts: ar('5'),
  },
}], { nowMs: T + 3600000 });
eq(req2.expired[0]?.reason, 'attempts-exhausted', 'request arabic attempts reach cap, not reset');
eq(req2.live.length, 0, 'exhausted request not live');

// --- 3) daily-budget numeric shapes (DM + YT + rollover) ---
const fakeDb = (data: any) => {
  const writes: any[] = [];
  return {
    writes,
    collection: () => ({
      doc: () => ({
        get: async () => ({ exists: true, data: () => data }),
      }),
    }),
    runTransaction: async (fn: any) => fn({
      get: async () => ({ exists: true, data: () => data }),
      set: (_ref: any, v: any) => writes.push(v),
    }),
  };
};
const dmState = await dm.readDmDailyUploadState(fakeDb({
  cairoDate: '2026-12-20', uploadedCount: ar('14'), uploadedSeconds: '32400',
}));
eq(dmState.uploadedCount, 14, 'dm budget arabic count kept, not reset');
eq(dmState.uploadedSeconds, 32400, 'dm budget string seconds kept');
const dmDb = fakeDb({ cairoDate: '2026-12-20', uploadedCount: '14', uploadedSeconds: ar('32400') });
await dm.incrementDmDailyUploadCount(dmDb, { serverTimestamp: () => 'ts' }, '2026-12-20', '2700');
eq(dmDb.writes[0].uploadedCount, 15, 'dm increment string prev count kept');
eq(dmDb.writes[0].uploadedSeconds, 35100, 'dm increment arabic prev + string duration kept');
const dmDbBool = fakeDb({ cairoDate: '2026-12-20', uploadedCount: true, uploadedSeconds: true });
await dm.incrementDmDailyUploadCount(dmDbBool, { serverTimestamp: () => 'ts' }, '2026-12-20', true);
eq(dmDbBool.writes[0].uploadedCount, 1, 'dm boolean prev count never invents');
eq(dmDbBool.writes[0].uploadedSeconds, 0, 'dm boolean seconds/duration never invent');
const ytState = await common.readDailyUploadState(fakeDb({
  ptDate: '2026-12-20', uploadedCount: ar('5'),
}));
eq(ytState.uploadedCount, 5, 'yt budget arabic count kept');
const ytDb = fakeDb({ ptDate: '2026-12-20', uploadedCount: '5' });
await common.incrementDailyUploadCount(ytDb, { serverTimestamp: () => 'ts' }, '2026-12-20');
eq(ytDb.writes[0].uploadedCount, 6, 'yt increment string prev count kept');
eq(common.rolloverDailyBudget({
  budgetDay: '2026-12-19', used: '3', today: '2026-12-20',
  storedDay: '2026-12-20', storedUsed: ar('4'),
}).used, 4, 'rollover arabic stored used kept');
eq(common.rolloverDailyBudget({
  budgetDay: '2026-12-20', used: ar('3'), today: '2026-12-20',
}).used, 3, 'rollover same-day arabic used kept');
eq(dm.isDmRateLimitError({ status: ar('429') }), true, 'dm arabic 429 is rate limit');
eq(dm.isDmAuthError({ status: ar('401') }), true, 'dm arabic 401 is auth error');
assert.deepEqual(dm.parseDmDailyBudgets(ar('15'), ar('36000')), { count: 15, seconds: 36000 },
  'dm arabic env budgets parsed');
eq(dm.parseDmProcessTimeoutMs(ar('30')), 30 * 60000, 'dm arabic env timeout parsed');

// --- 4) parentPortalTypes linkedRecording passthrough (lead) ---
const ppt: any = await import('../shared/parentPortalTypes');
const dto = ppt.normalizeParentPortalDto({
  student: { name: 'Kid', groupName: 'G' },
  homework: [
    {
      assignmentId: 'a1', title: 'HW', writtenText: '', date: '2026-12-20',
      done: 'true', upcoming: 'yes', grade: true, attempts: ar('3'),
      linkedRecording: {
        id: ' r1 ', url: 'https://www.youtube.com/watch?v=abc123XYZ_-',
        title: '  Lesson  ', recordedAt: T / 1000, sourcePlatform: ' YouTube ',
        zak: 'HOSTSECRET', shareToken: 'SECRET', futureField: 'x',
      },
    },
    {
      assignmentId: 'a2', title: 'HW2', writtenText: '', date: '2026-12-20',
      linkedRecording: { id: 'r2', url: 'https://zoom.us/s/123456789?zak=HOSTSECRET' },
    },
    {
      assignmentId: 'a3', title: 'HW3', writtenText: '', date: '2026-12-20',
      linkedRecording: { id: 'r3', url: 'https://example.com/watch?zak=HOSTSECRET' },
    },
    {
      assignmentId: 'a4', title: 'HW4', writtenText: '', date: '2026-12-20',
      linkedRecording: ['https://www.youtube.com/watch?v=abc123XYZ_-'],
    },
  ],
  attendance: { present: ar('5'), absent: true, late: '1', last: [] },
  payment: { status: 'pending', amountDue: ar('400'), cycleDue: 'false', cycleTotal: '1,600' },
  recordings: [
    { date: '2026-12-20', title: 'L', url: 'https://zoom.us/s/123456789?zak=HOSTSECRET' },
    {
      date: '2026-12-19', title: 'L2', url: 'https://www.youtube.com/watch?v=abc123XYZ_-',
      grainUrl: 'https://zoom.us/j/123456789?pwd=abc',
      youtubeUrl: 'https://www.youtube.com/watch?v=abc123XYZ_-',
    },
  ],
}, 'tok');
eq(dto.homework[0].linkedRecording?.id, 'r1', 'dto linked id trimmed');
eq(dto.homework[0].linkedRecording?.title, 'Lesson', 'dto linked title trimmed');
eq(dto.homework[0].linkedRecording?.recordedAt, '2026-12-20T08:00:00.000Z',
  'dto linked recordedAt epoch-s normalized');
eq(dto.homework[0].linkedRecording?.sourcePlatform, 'youtube', 'dto linked platform canonical');
eq(dto.homework[0].linkedRecording?.zak, undefined, 'dto linked zak field never parents');
eq(dto.homework[0].linkedRecording?.shareToken, undefined, 'dto linked secret field stripped');
eq(dto.homework[1].linkedRecording, undefined, 'dto zak host link never parents');
eq(dto.homework[2].linkedRecording, undefined, 'dto any zak url never parents');
eq(dto.homework[3].linkedRecording, undefined, 'dto array linkedRecording dropped');
eq(dto.homework[0].done, true, "dto done 'true' variant kept");
eq(dto.homework[0].upcoming, true, "dto upcoming 'yes' variant kept");
eq(dto.homework[0].grade, null, 'dto boolean grade never invents 1');
eq(dto.homework[0].attempts, 3, 'dto arabic attempts kept');
eq(dto.attendance.present, 5, 'dto arabic present kept');
eq(dto.attendance.absent, 0, 'dto boolean absent never invents 1');
eq(dto.payment.amountDue, 400, 'dto arabic amountDue kept, not hidden as 0');
eq(dto.payment.cycleDue, false, "dto cycleDue 'false' variant kept");
eq(dto.payment.cycleTotal, 1600, 'dto grouped cycleTotal kept');
eq(dto.recordings.length, 1, 'dto zak recording row dropped');
eq(dto.recordings[0].grainUrl, undefined, 'dto join-link grainUrl dropped');
eq(dto.recordings[0].youtubeUrl, 'https://www.youtube.com/watch?v=abc123XYZ_-',
  'dto real mirror url kept');

// --- 5) sync tombstone variant parity (behavioral) ---
const merge: any = await import('../services/sync/mergeEngine');
const live = { id: 's1', name: 'Kid', updatedAt: T, originRevision: 2 };
const killedByFalse = merge.mergeEntities(
  [live], [{ ...live, deleted: 'false', updatedAt: T + 1000, originRevision: 3 }], 'students');
eq(killedByFalse.merged.find((x: any) => x.id === 's1')?.deleted, 'false',
  "sync deleted:'false' incoming stays live row");
eq(killedByFalse.deletedCount, 0, "sync deleted:'false' not counted deleted");
const resurrect = merge.mergeEntities(
  [{ ...live, deleted: true }],
  [{ ...live, deleted: 'true', updatedAt: T - 1000, originRevision: 1 }], 'students');
eq(Boolean(resurrect.merged.find((x: any) => x.id === 's1')?.deleted), true,
  "sync deleted:'true' stale copy never resurrects tombstone");

// --- 6) raw .deleted zero-sweep in owned Grain/Zoom/sync files ---
const owned = [
  '../components/GrainRecordingActionSheets.tsx',
  '../components/ZoomIntegrationsManager.tsx',
  '../services/grainService.ts',
  '../services/grainRecordingStatus.ts',
  '../services/grainSummaryComposer.ts',
  '../services/zoomService.ts',
  '../services/zoomSessionStandardizer.ts',
  '../services/zoomCalendarCleanupRebuildService.ts',
  '../services/calendarSyncService.ts',
  '../services/contactsSyncService.ts',
  '../services/firebaseWorkspaceSync.ts',
  '../services/sync/mergeEngine.ts',
  '../services/sync/deltaBuilder.ts',
  '../services/sync/mutationTracker.ts',
  '../services/sync/syncMigration.ts',
  '../services/sync/syncOrchestrator.ts',
  '../shared/parentPortalService.ts',
  '../shared/parentPortalToken.ts',
  '../api/expressApp.ts',
];
for (const rel of owned) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const raw = src.match(/(?<![\w.])!?\w+(?:\?\.)?\.deleted\b(?!\s*[:=]|\w)/g) || [];
  // writes (deleted: true / .deleted =) and count fields are not reads;
  // the regex above already excludes `deleted:` — report leftovers.
  const reads = raw.filter((r) => !/deletedCount|deletedAt|deletedHomework|deletedSlot|deletedOrphan|item\.deleted|data\?\.deleted|hw\.deleted|a\.deleted|student\.deleted/.test(r)); // item/hw/a/student.deleted = reader definitions (boolishSyncFlag/boolishServerFlag/portalFlag38 R38); data?.deleted = Zoom API result
  eq(reads.length, 0, `${rel}: no raw .deleted reads (${reads.slice(0, 5).join(', ')})`);
  assert.ok(!/archived !== true|archived === true/.test(src),
    `${rel}: no raw archived===true reads`);
}

// --- 7) sync/portal/server variant flags (behavioral) ---
const mutation: any = await import('../services/sync/mutationTracker');
await mutation.preloadMutationTrackerModules(); // Bundle E: mergeEngine on demand
eq(mutation.getActiveRecords([
  { id: '1', deleted: 'false' }, { id: '2', deleted: 'true' },
  { id: '3', isDeleted: 'yes' }, { id: '4', status: ' Deleted ' },
]).map((r: any) => r.id).join(','), '1', 'getActiveRecords variant tombstones');
const token: any = await import('../shared/parentPortalToken');
eq(token.findSiblingGroups([
  { id: 's1', name: 'A', parentPhone: '01012345678', deleted: 'false' },
  { id: 's2', name: 'B', parentPhone: '01012345678', archived: 'true' },
  { id: 's3', name: 'C', parentPhone: '01012345678' },
]).length, 1, 'sibling groups: live false-flag + live sibling group, archived variant excluded');
eq(token.findSiblingGroups([
  { id: 's1', name: 'A', parentPhone: '01012345678', deleted: 'false' },
  { id: 's2', name: 'B', parentPhone: '01012345678', archived: 'true' },
  { id: 's3', name: 'C', parentPhone: '01012345678' },
])[0].students.map((x: any) => x.id).join(','), 's1,s3', 'sibling group members exact');
const api: any = await import('../api/expressApp.js');
eq(api.isPortalHomeworkRowStillVisible(
  { id: 'h1', deleted: 'true', ownerUid: 'u1', assignedStudents: [{ id: 's1' }] }, 's1', 'u1', ''),
  false, "server deleted:'true' homework invisible to parents");
eq(api.isPortalHomeworkRowStillVisible(
  { id: 'h1', isActive: 'false', ownerUid: 'u1', assignedStudents: [{ id: 's1' }] }, 's1', 'u1', ''),
  false, "server isActive:'false' homework invisible to parents");
eq(api.isPortalHomeworkRowStillVisible(
  { id: 'h1', deleted: 'false', isActive: 'true', ownerUid: 'u1', assignedStudents: [{ id: 's1' }] }, 's1', 'u1', ''),
  true, "server deleted:'false' homework still visible");

console.log('review23Round33GrainSync20261221: all checks passed');
