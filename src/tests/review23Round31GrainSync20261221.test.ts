import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND31 — Grain/Zoom/Sync/OTA/Storage.
 * Lead: raw startDatetime shapes in Grain recording sort/pairing.
 * Recordings arrive from Grain API, Dexie/localStorage, P2P/backup
 * grainMeta, Firestore mirror docs and the mirror runners — every
 * reader used raw Date.parse / localeCompare / slice(0,10), so:
 *  - epoch s/ms (number or numeric/Arabic string) and Firestore
 *    {seconds} starts read NaN: part-2 pairing never fired, sort
 *    sank them to 1970, library date/time showed blank/raw epoch,
 *    mirror floor/ended checks deferred forever;
 *  - Arabic-digit ISO, space separator, +0200 offset, lowercase z
 *    variants parsed inconsistently (or not at all);
 *  - impossible ISO (2026-02-31) rolled over to Mar 3 and paired /
 *    filtered under a day that never existed;
 *  - far-future poison (2099) sorted newest forever, evicted real
 *    recordings at the 200 cap and filled the mirror seed window;
 *  - ingest kept only string start_datetime (numeric/object became
 *    '' = undated), stored non-string starts crashed .slice readers,
 *    and mirror payloads carried the raw string verbatim (any junk /
 *    secret-shaped text rode into Firestore + runner logs).
 * Fresh parity: padded/duplicate recording ids + paired/confirmed
 * ids, removedFromLibrary:'false' hiding live recordings, part-slot
 * spelling variants, mirror cluster padded dup ids (JS+Python).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round31GrainSync20261221.test.ts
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
// A real past instant: 2026-12-20 10:00 Cairo = 08:00Z.
const T = Date.parse('2026-12-20T08:00:00Z');
const T2 = T + 45 * 60000;

// --- 1) shared parser: every shape, one instant ---
const { parseRecordingStartMs, normalizeRecordingStartDatetime } =
  await import('../shared/recordingStartTime');
for (const [raw, want, label] of [
  ['2026-12-20T08:00:00Z', T, 'iso z'],
  ['2026-12-20T08:00:00.000Z', T, 'iso ms'],
  ['2026-12-20t08:00:00z', T, 'lowercase t/z'],
  ['2026-12-20 08:00:00Z', T, 'space separator'],
  ['2026-12-20T10:00:00+02:00', T, 'offset colon'],
  ['2026-12-20T10:00:00+0200', T, 'offset compact'],
  ['2026-12-20T10:00:00+02', T, 'offset hour'],
  [ar('2026-12-20T08:00:00Z'), T, 'arabic-digit iso'],
  [T, T, 'epoch ms number'],
  [T / 1000, T, 'epoch s number'],
  [String(T), T, 'epoch ms string'],
  [String(T / 1000), T, 'epoch s string'],
  [ar(String(T / 1000)), T, 'arabic epoch s string'],
  [{ seconds: T / 1000, nanoseconds: 0 }, T, 'firestore seconds'],
  [{ _seconds: String(T / 1000), _nanoseconds: '0' }, T, 'firestore _seconds string'],
  [new Date(T), T, 'Date object'],
  [' 2026-12-20T08:00:00Z ', T, 'padded iso'],
  // invalid / poison -> 0, never a rolled-over or invented instant
  ['2026-02-31T08:00:00Z', 0, 'impossible date'],
  ['2026-12-20T25:00:00Z', 0, 'impossible hour'],
  ['2026-13-01T08:00:00Z', 0, 'impossible month'],
  ['2099-01-01T08:00:00Z', 0, 'far-future poison'],
  [Date.parse('2099-01-01T08:00:00Z'), 0, 'far-future epoch'],
  ['Dec 20 2026', 0, 'loose locale string'],
  ['12/20/2026 08:00', 0, 'slash string'],
  [true, 0, 'boolean'],
  [null, 0, 'null'],
  ['', 0, 'empty'],
  ['zak=HOSTSECRET', 0, 'secret-shaped junk'],
  [Number.NaN, 0, 'NaN'],
  [Number.POSITIVE_INFINITY, 0, 'Infinity'],
] as const) {
  eq(parseRecordingStartMs(raw as any), want, `parseRecordingStartMs ${label}`);
}
eq(normalizeRecordingStartDatetime(T / 1000), '2026-12-20T08:00:00.000Z', 'normalize epoch s');
eq(normalizeRecordingStartDatetime(ar('2026-12-20T10:00:00+02:00')), '2026-12-20T08:00:00.000Z', 'normalize arabic offset');
eq(normalizeRecordingStartDatetime('2099-01-01T08:00:00Z'), '', 'normalize far-future dropped');
eq(normalizeRecordingStartDatetime('zak=HOSTSECRET'), '', 'normalize secret junk dropped');

// --- 2) library entries: sort + pairing + date/time across shapes ---
const { buildGrainLibraryEntries, filterGrainLibraryEntries } =
  await import('../services/grainRecordingStatus');
const rec = (id: string, start: any, extra: any = {}): any => ({
  id, title: 'Sunday - 10:00 - Group', startDatetime: start,
  recordingUrl: `https://grain.com/share/${id}`, matchStatus: 'automatically_matched',
  matchReasons: [], ...extra,
});
const lesson = { id: 'lesson-a', groupId: 'g1', status: 'completed' } as any;
const group = { id: 'g1', name: 'A' } as any;
// Part 2 in epoch-seconds pairs with ISO part 1 (45m gap).
const paired = buildGrainLibraryEntries({
  recordings: [
    rec('r1', '2026-12-20T08:00:00Z', { confirmedLessonId: 'lesson-a', pairedRecordingId: ' r2 ' }),
    rec(' r2 ', T2 / 1000, { confirmedLessonId: ' lesson-a ' }),
  ],
  lessons: [lesson], groups: [group],
});
eq(paired.length, 1, 'epoch-s part2 + padded ids pair into one entry');
eq(paired[0].segmentCount, 2, 'paired entry has 2 segments');
eq(paired[0].dateYmd, '2026-12-20', 'entry dateYmd Cairo');
eq(paired[0].startTimeHm, '10:00', 'entry startTimeHm Cairo');
// Sort newest-first across shapes; far-future poison sinks, not tops.
const sorted = buildGrainLibraryEntries({
  recordings: [
    rec('old', '2026-12-18T08:00:00Z'),
    rec('new', { seconds: T / 1000 }),
    rec('poison', '2099-01-01T08:00:00Z'),
    rec('mid', ar(String((T - 86400000) / 1000))),
  ],
  lessons: [], groups: [],
});
assert.deepEqual(sorted.map((e) => e.id.trim()), ['new', 'mid', 'old', 'poison'],
  'sort across shapes, poison last');
// Date filter: epoch entry carries a real dateYmd (not raw slice).
const filtered = filterGrainLibraryEntries(sorted as any, { dateFilter: '2026-12-20' } as any);
assert.deepEqual(filtered.map((e: any) => e.id.trim()), ['new'], 'date filter matches epoch-start entry');

// --- 3) picker pairing across shapes + padded ids/slot variants ---
const { findAllPairedGrainRecordings, findTrustedGrainRecordingForLesson } =
  await import('../components/GrainTitlePicker');
const p1 = rec('p1', '2026-12-20T08:00:00Z', { confirmedLessonId: 'lesson-a', detectedPartSlot: 'part1' });
const p2 = rec('p2', String(T2 / 1000), {
  confirmedLessonId: 'lesson-a', detectedPartSlot: ' Part_2 ', pairedRecordingId: ' p1 ',
});
const parts = findAllPairedGrainRecordings([p1, p2], p1,
  { id: 'lesson-a', groupId: 'g1', date: '2026-12-20', time: '10:00' });
assert.deepEqual(parts.map((r) => r.id), ['p2'], 'picker pairs epoch-s part2');
const trusted = findTrustedGrainRecordingForLesson(
  [rec('s1', T, {
    matchedGroupId: 'g1', matchedSessionId: 'ws1', matchStatus: 'automatically_matched',
  })],
  { id: 'lesson-a', groupId: 'g1', date: '2026-12-20', time: '10:00' });
eq(trusted?.id, 's1', 'standardized-session trust accepts epoch-ms start');

// --- 4) stored recordings: hydration normalizes, false-string removal ---
const grain = await import('../services/grainService');
grain.saveDiscoveredGrainRecordings([
  rec(' a1 ', T / 1000, { removedFromLibrary: 'false' }),
  rec('a1', '2026-12-19T08:00:00Z'), // padded dup of a1
  rec('a2', '2099-01-01T08:00:00Z'),
  rec(123 as any, '2026-12-19T08:00:00Z'),
] as any);
const loaded = grain.loadDiscoveredGrainRecordings({ includeRemoved: true });
const a1 = loaded.find((r) => r.id === 'a1');
assert.ok(a1, 'padded id trimmed on save/load');
eq(a1!.startDatetime, '2026-12-20T08:00:00.000Z', 'stored epoch-s start normalized to ISO');
eq(loaded.filter((r) => r.id === 'a1').length, 1, 'padded duplicate deduped');
eq(loaded.find((r) => r.id === 'a2')?.startDatetime, '', 'far-future start dropped, recording kept');
assert.ok(grain.loadDiscoveredGrainRecordings().some((r) => r.id === 'a1'),
  "removedFromLibrary:'false' does not hide a live recording");

// --- 5) mirror boundaries: payload + doc parse normalize start ---
const { buildYoutubeUploadRequestPayload } = await import('../shared/mirrorUploadRequests');
const payload = buildYoutubeUploadRequestPayload({
  grainRecordingId: 'r1', ownerUid: 'u1', title: 'Sunday - 10:00 - Group',
  startDatetime: ar(String(T / 1000)) as any, durationSeconds: 2400, requestedAt: 'x',
});
eq(payload.startDatetime, '2026-12-20T08:00:00.000Z', 'upload-request start normalized');
const secretPayload = buildYoutubeUploadRequestPayload({
  grainRecordingId: 'r1', ownerUid: 'u1', title: 'Sunday - 10:00 - Group',
  startDatetime: 'https://zoom.us/j/1?zak=HOSTSECRET' as any, durationSeconds: 60, requestedAt: 'x',
});
eq(secretPayload.startDatetime, '', 'secret-shaped start never enters mirror queue doc');

const { parseRecordingMirrorDoc } = await import('../shared/recordingMirrorCore');
const mirror = parseRecordingMirrorDoc('r1', {
  status: 'complete', youtubeUrl: 'https://www.youtube.com/watch?v=abc123XYZ_-',
  title: 'Sunday - 10:00 - Group', startDatetime: T / 1000,
});
eq(mirror?.startDatetime, '2026-12-20T08:00:00.000Z', 'mirror doc epoch-s start normalized');
const mirrorJunk = parseRecordingMirrorDoc('r1', {
  status: 'complete', youtubeUrl: 'https://www.youtube.com/watch?v=abc123XYZ_-',
  startDatetime: 'zak=HOSTSECRET',
});
eq(mirrorJunk?.startDatetime, undefined, 'mirror doc junk start dropped');

// --- 6) JS mirror runner parity ---
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const norm = common.normalizeRecording({
  id: ' r1 ', title: 'Sunday - 10:00 - Group', start_datetime: T / 1000,
  end_datetime: { seconds: (T + 2400000) / 1000 }, duration_seconds: 2400,
});
eq(norm.startDatetime, '2026-12-20T08:00:00.000Z', 'runner ingest epoch-s start');
eq(norm.endDatetime, '2026-12-20T08:40:00.000Z', 'runner ingest firestore end');
eq(common.cairoDateString(String(T / 1000)), '2026-12-20', 'runner cairo date epoch-s');
eq(common.cairoMinutesOfDay(ar('2026-12-20T08:00:00Z')), 600, 'runner cairo minutes arabic iso');
eq(common.isRecordingEnded(
  { startDatetime: String(T / 1000), durationSeconds: 2400 }, T + 3600000), true,
  'runner ended check epoch-s');
eq(common.isRecordingEnded(
  { startDatetime: '2099-01-01T08:00:00Z', durationSeconds: 2400 }, T), false,
  'runner future start not ended');
const cluster = common.clusterSiblings(
  { id: 'r1', title: 'Sunday - 10:00 - Group', startDatetime: '2026-12-20T08:00:00Z' },
  [
    { id: ' r1 ', title: 'Sunday - 10:00 - Group', startDatetime: '2026-12-20T08:00:00Z' },
    { id: 'r2', title: 'Sunday - 10:00 - Group', startDatetime: T2 / 1000 },
  ]);
assert.deepEqual(cluster.map((r: any) => r.id.trim()), ['r2'],
  'runner cluster: padded dup dropped, epoch-s sibling clustered');
eq(common.detectPart(
  { id: 'r2', title: 'Sunday - 10:00 - Group', startDatetime: T2 },
  [{ id: 'r1', title: 'Sunday - 10:00 - Group', startDatetime: '2026-12-20T08:00:00Z' }]),
  2, 'runner detectPart epoch-ms part2');

// --- 7) source pins: no raw startDatetime Date.parse/localeCompare left
// in the owned sort/pairing readers ---
for (const file of [
  '../services/grainRecordingStatus.ts',
  '../components/GrainTitlePicker.tsx',
  '../components/GrainLessonMatcherPanel.tsx',
]) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8');
  assert.ok(!/Date\.parse\([^)]*startDatetime/.test(src), `${file}: raw Date.parse(startDatetime) left`);
  assert.ok(!/startDatetime[^)]*localeCompare|localeCompare\([^)]*startDatetime/.test(src),
    `${file}: raw startDatetime localeCompare left`);
}
const grainSrc = readFileSync(new URL('../services/grainService.ts', import.meta.url), 'utf8');
assert.ok(!/Date\.parse\([^)]*startDatetime/.test(grainSrc), 'grainService: raw Date.parse(startDatetime) left');
assert.ok(!/startDatetime[^)]*localeCompare/.test(grainSrc), 'grainService: raw startDatetime localeCompare left');

console.log('review23Round31GrainSync20261221: all checks passed');
