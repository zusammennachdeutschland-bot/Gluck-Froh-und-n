import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND32 — Grain/Zoom/Sync/OTA/Storage.
 * Lead: parentPortalService.setRecordingMirrorRemoved passed meta
 * startDatetime/title RAW to the retract endpoint — the server
 * normalized since R31, but the client type lied (seg.startDatetime
 * can be epoch/Firestore/Arabic shapes at runtime) and junk/secret-
 * shaped starts + unbounded titles rode the wire. Normalize client too.
 * Fresh parity, next dirty-shape layer (mirror docs are written by
 * three runners + server + seeded/imported docs):
 *  1) mirror `removed` tombstone variants: TS/JS read ===true only
 *     ('true'/1/'yes' re-uploaded a retracted recording to parents),
 *     Python read truthy ('false' DELETED a live recording's
 *     Telegram artifacts). One flag reader everywhere.
 *  2) mirror status spellings: JS runners normStatusToken since R26,
 *     TS parse + Python tg checks trim/exact only — 'Complete' mirror
 *     invisible to parents/library, 'Uploaded' tg re-uploaded,
 *     'Uploading' marker not fresh (double upload), primary provider
 *     ' Dailymotion ' fell back to YouTube.
 *  3) mirror numeric shapes: durationSeconds/part/processingAttempts/
 *     messageId/channelId numeric-string/Arabic dropped (attempts
 *     reset = re-upload forever, part lost, tg ids lost); boolean
 *     must never invent 1. Grain ingest duration string/Arabic read 0
 *     (matcher duration points + ended check lost) in TS+JS+Python.
 *     uploadStartedAt epoch/Firestore/Arabic marker never fresh.
 *  4) portal linked-recording sanitize accepted ANY https URL —
 *     a Zoom host-start link (zak=) in linkedRecording reached
 *     parents; recordedAt/title/sourcePlatform passed raw.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round32GrainSync20261221.test.ts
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
const YT = 'https://www.youtube.com/watch?v=abc123XYZ_-';

// --- 1) lead: client retract payload normalizes meta ---
const portal: any = await import('../shared/parentPortalService');
eq(typeof portal.buildRecordingMirrorRetractPayload, 'function', 'retract payload builder exported');
assert.deepEqual(
  portal.buildRecordingMirrorRetractPayload(true, { title: '  Sunday - 10:00 - Group  ', startDatetime: T / 1000 }),
  { removed: true, title: 'Sunday - 10:00 - Group', startDatetime: '2026-12-20T08:00:00.000Z' },
  'epoch-s start + padded title normalized client-side');
assert.deepEqual(
  portal.buildRecordingMirrorRetractPayload(true, { title: 'x'.repeat(900), startDatetime: ar('2026-12-20T10:00:00+02:00') }),
  { removed: true, title: 'x'.repeat(512), startDatetime: '2026-12-20T08:00:00.000Z' },
  'arabic offset start normalized, title bounded like server');
assert.deepEqual(
  portal.buildRecordingMirrorRetractPayload(false, { title: '   ', startDatetime: 'zak=HOSTSECRET' }),
  { removed: false },
  'junk/secret start + blank title omitted, never sent raw');
assert.deepEqual(
  portal.buildRecordingMirrorRetractPayload(true, { startDatetime: { seconds: T / 1000 } }),
  { removed: true, startDatetime: '2026-12-20T08:00:00.000Z' },
  'firestore-shape start normalized');
assert.deepEqual(portal.buildRecordingMirrorRetractPayload(true), { removed: true }, 'no meta');
const portalSrc = readFileSync(new URL('../shared/parentPortalService.ts', import.meta.url), 'utf8');
assert.ok(!/startDatetime: meta\.startDatetime/.test(portalSrc), 'no raw meta start on the wire');
assert.ok(!/title: meta\.title/.test(portalSrc), 'no raw meta title on the wire');

// --- 2) mirror removed tombstone + status parity (TS core) ---
const core: any = await import('../shared/recordingMirrorCore');
for (const v of [true, 1, 'true', ' True ', 'yes', '1']) {
  eq(core.isRemovedRecordingMirrorDoc({ removed: v }), true, `removed ${JSON.stringify(v)} is retracted`);
  eq(core.parseRecordingMirrorDoc('r1', { removed: v, status: 'complete', youtubeUrl: YT }), null,
    `removed ${JSON.stringify(v)} mirror never parses for parents`);
}
for (const v of [false, 0, 'false', ' False ', 'no', '0', '', undefined, null]) {
  eq(core.isRemovedRecordingMirrorDoc({ removed: v }), false, `removed ${JSON.stringify(v)} is live`);
}
eq(core.parseRecordingMirrorDoc('r1', { removed: 'false', status: 'complete', youtubeUrl: YT })?.youtubeUrl,
  YT, "removed:'false' live mirror still parses");
// status spellings
for (const s of ['complete', 'Complete', ' COMPLETE ', 'complete ']) {
  eq(core.isCompleteRecordingMirror({ status: s, youtubeUrl: YT }), true, `flat status ${JSON.stringify(s)} complete`);
  eq(core.parseRecordingMirrorDoc('r1', {
    providers: { youtube: { status: s, url: YT, videoId: 'abc123XYZ_-' } },
  })?.youtubeUrl, YT, `provider status ${JSON.stringify(s)} complete`);
}
const held = core.parseRecordingMirrorDoc('r1', {
  providers: { telegram: { status: ' Held ', reason: 'session unconfirmed' } },
});
eq(held?.telegramStatus?.status, 'held', "tg status ' Held ' canonicalized");
const failed = core.parseRecordingMirrorDoc('r1', {
  status: ' Failed ', reason: 'boom',
});
eq(failed?.youtubeStatus?.status, 'failed', "flat status ' Failed ' canonicalized");
eq(core.resolveMirrorPrimaryProvider(' Dailymotion '), 'dailymotion', 'primary provider padded/cased');
eq(core.resolveMirrorPrimaryProvider('DAILYMOTION'), 'dailymotion', 'primary provider upper');
eq(core.resolveMirrorPrimaryProvider('youtube'), 'youtube', 'primary provider youtube');
eq(core.resolveMirrorPrimaryProvider('junk'), 'youtube', 'primary provider junk default');

// --- 3) mirror numeric shapes (TS core) ---
const numeric = core.parseRecordingMirrorDoc('r1', {
  status: 'complete', youtubeUrl: YT,
  durationSeconds: ar('2700'), part: '2',
  providers: {
    youtube: { status: 'complete', url: YT, videoId: 'abc123XYZ_-', processingAttempts: '2' },
    telegram: { status: 'complete', url: 'https://t.me/c/1234567/42', messageId: '42', channelId: '-1001234567' },
  },
});
eq(numeric?.durationSeconds, 2700, 'arabic durationSeconds kept');
eq(numeric?.part, 2, 'string part kept');
eq(numeric?.providers?.telegram?.messageId, 42, 'string messageId kept');
eq(numeric?.providers?.telegram?.channelId, -1001234567, 'string channelId kept');
eq(numeric?.youtubeStatus?.processingAttempts, 2, 'string processingAttempts kept');
const boolNumeric = core.parseRecordingMirrorDoc('r1', {
  status: 'complete', youtubeUrl: YT, durationSeconds: true, part: true,
  providers: { telegram: { status: 'complete', url: 'https://t.me/c/1234567/42', messageId: true } },
});
eq(boolNumeric?.durationSeconds, undefined, 'boolean duration never invents 1s');
eq(boolNumeric?.part, undefined, 'boolean part never invents part 1');
eq(boolNumeric?.providers?.telegram?.messageId, undefined, 'boolean messageId dropped');

// --- 4) JS runner parity ---
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
for (const v of [true, 1, 'true', 'yes']) {
  eq(common.isRemovedMirrorDoc({ removed: v }), true, `runner removed ${JSON.stringify(v)}`);
}
for (const v of [false, 0, 'false', 'no', '']) {
  eq(common.isRemovedMirrorDoc({ removed: v }), false, `runner removed ${JSON.stringify(v)} live`);
}
eq(common.normalizeRecording({ id: 'r1', duration_seconds: '2700' }).durationSeconds, 2700,
  'runner string duration');
eq(common.normalizeRecording({ id: 'r1', duration_ms: ar('2700000') }).durationSeconds, 2700,
  'runner arabic duration_ms');
eq(common.normalizeRecording({ id: 'r1', duration_seconds: true, duration: 1800 }).durationSeconds, 1800,
  'runner boolean duration never shadows real duration');
eq(common.isRecordingEnded({ startDatetime: '2026-12-20T08:00:00Z', durationSeconds: '2700' }, T + 3600000),
  true, 'runner ended check string duration');
eq(common.nextProcessingFailureState({ processingAttempts: '2' }).processingAttempts, 3,
  'runner string attempts reach terminal cap, not reset');
eq(common.nextProcessingFailureState({ processingAttempts: ar('1') }).processingAttempts, 2,
  'runner arabic attempts');
eq(common.isFreshUploadingMarker({ status: ' Uploading ', uploadStartedAt: new Date(T).toISOString() }, T + 60000),
  true, 'runner uploading marker status variant fresh');
eq(common.isFreshUploadingMarker({ status: 'uploading', uploadStartedAt: T / 1000 }, T + 60000),
  true, 'runner uploading marker epoch-s stamp fresh');
eq(common.isFreshUploadingMarker({ status: 'uploading', uploadStartedAt: { seconds: T / 1000 } }, T + 60000),
  true, 'runner uploading marker firestore stamp fresh');
eq(common.isFreshUploadingMarker({ status: 'uploading', uploadStartedAt: ar(new Date(T).toISOString()) }, T + 60000),
  true, 'runner uploading marker arabic stamp fresh');
eq(common.isFreshUploadingMarker({ status: 'uploading', uploadStartedAt: '2099-01-01T08:00:00Z' }, T),
  false, 'runner far-future marker not fresh forever');

// --- 5) Grain ingest duration shapes (TS) ---
const grainSrc = readFileSync(new URL('../services/grainService.ts', import.meta.url), 'utf8');
assert.ok(!/typeof raw\.duration_ms === 'number'/.test(grainSrc),
  'grain ingest: duration_ms not number-only');
assert.ok(!/typeof raw\.duration_seconds === 'number'/.test(grainSrc),
  'grain ingest: duration_seconds not number-only');

// --- 6) portal linked recording: zak never parents ---
const api: any = await import('../api/expressApp.js');
eq(api.sanitizePortalLinkedRecording({ url: 'https://zoom.us/s/123456789?zak=HOSTSECRET' }), undefined,
  'zoom host-start zak link never reaches parents');
eq(api.sanitizePortalLinkedRecording({ url: 'https://zoom.us/j/123456789?pwd=abc' }), undefined,
  'zoom join link is not a recording for parents');
eq(api.sanitizePortalLinkedRecording({ url: 'https://example.com/watch?zak=HOSTSECRET' }), undefined,
  'any zak-bearing url rejected for parents');
const linked = api.sanitizePortalLinkedRecording({
  id: ' r1 ', url: YT, title: `  ${'t'.repeat(900)}  `,
  recordedAt: T / 1000, sourcePlatform: ' YouTube ',
});
eq(linked?.id, 'r1', 'linked recording id trimmed');
eq(linked?.title?.length, 512, 'linked recording title bounded');
eq(linked?.recordedAt, '2026-12-20T08:00:00.000Z', 'linked recordedAt epoch-s normalized');
eq(linked?.sourcePlatform, 'youtube', 'linked sourcePlatform canonical');
eq(api.sanitizePortalLinkedRecording({ url: YT, recordedAt: 'zak=HOSTSECRET' })?.recordedAt, undefined,
  'linked junk recordedAt dropped');

const uploadReq: any = await import('../shared/mirrorUploadRequests');
eq(uploadReq.buildYoutubeUploadRequestPayload({
  grainRecordingId: 'r1', ownerUid: 'u1', title: 'Sunday - 10:00 - Group',
  startDatetime: '2026-12-20T08:00:00Z', durationSeconds: ar('2700'), requestedAt: 'now',
}).durationSeconds, 2700, 'upload request arabic duration kept');
eq(uploadReq.buildYoutubeUploadRequestPayload({
  grainRecordingId: 'r1', ownerUid: 'u1', title: 'Sunday - 10:00 - Group',
  startDatetime: '2026-12-20T08:00:00Z', durationSeconds: true, requestedAt: 'now',
}).durationSeconds, 0, 'upload request boolean duration never invents 1');

// --- 7) Python runner parity ---
const py = execFileSync('python3', ['-c', `
import importlib.util, sys, json
spec = importlib.util.spec_from_file_location("telegram_mirror", "scripts/telegram-mirror.py")
tm = importlib.util.module_from_spec(spec); sys.modules["telegram_mirror"] = tm
spec.loader.exec_module(tm)
out = {}
out["removed"] = {repr(v): tm._mirror_removed({"removed": v}) for v in [True, 1, "true", "yes", False, 0, "false", "no", ""]}
out["tg_sent_complete_variant"] = tm._tg_video_already_sent({"status": " Complete ", "url": "https://t.me/c/1234567/42"})
out["duration_string"] = tm.normalize_recording({"id": "r1", "duration_seconds": "2700"}).duration_seconds
out["duration_arabic_ms"] = tm.normalize_recording({"id": "r1", "duration_ms": "٢٧٠٠٠٠٠"}).duration_seconds
out["duration_bool_shadow"] = tm.normalize_recording({"id": "r1", "duration_seconds": True, "duration": 1800}).duration_seconds
print(json.dumps(out))
`], { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' });
const pyOut = JSON.parse(py.trim().split('\n').pop()!);
for (const v of ['True', '1', "'true'", "'yes'"]) eq(pyOut.removed[v], true, `python removed ${v}`);
for (const v of ['False', '0', "'false'", "'no'", "''"]) eq(pyOut.removed[v], false, `python removed ${v} live`);
eq(pyOut.tg_sent_complete_variant, true, "python tg status ' Complete ' already sent");
eq(pyOut.duration_string, 2700, 'python string duration');
eq(pyOut.duration_arabic_ms, 2700, 'python arabic duration_ms');
eq(pyOut.duration_bool_shadow, 1800, 'python boolean duration never shadows');
const pySrc = readFileSync(new URL('../../scripts/telegram-mirror.py', import.meta.url), 'utf8');
eq((pySrc.match(/\.get\("removed"\)/g) || []).length, 1,
  'python: only _mirror_removed reads the raw removed flag');

console.log('review23Round32GrainSync20261221: all checks passed');
