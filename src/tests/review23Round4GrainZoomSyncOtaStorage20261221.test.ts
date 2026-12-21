import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  mergeResponseDeltas,
  updateWatermarks,
  resetWatermarksForPeer,
} from '../services/sync/deltaBuilder';
import { foldPeerWatermarkAck } from '../services/sync/syncOrchestrator';
import {
  mergeConcurrentEntityFields,
  stampFieldTimestamps,
} from '../services/sync/mergeEngine';
import { sanitizeEntityForGrainPrivacy } from '../services/grainService';
import {
  isTelegramMessageLink,
  isCompleteProviderMirror,
} from '../shared/recordingMirrorCore';

/**
 * Review23 ROUND4 cross-review: Grain/Zoom + Sync/OTA/Storage.
 * NEW holes only (round1-3 groups re-verified separately).
 * Unwired on purpose (own targeted test, no package.json edit).
 */
const ls = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null),
  setItem: (k: string, v: string) => void ls.set(k, String(v)),
  removeItem: (k: string) => void ls.delete(k),
  clear: () => ls.clear(),
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class { constructor(public type: string) {} };

async function main(): Promise<void> {
  const now = Date.now();
  const FUTURE = now + 10 * 365 * 24 * 3600 * 1000;

  // 1) Prototype pollution via peer watermarks: a crafted delta
  // {peerWatermarks:{__proto__:{polluted:5}}} — mergedWatermarks
  // ['__proto__'] is Object.prototype (truthy, so no fresh bucket was
  // created) and the origin assignment landed on Object.prototype
  // itself, polluting every object in the app. Same two-level shape
  // in updateWatermarks / reset / foldPeerWatermarkAck, plus
  // 'constructor'/'prototype' buckets and dangerous origin ids.
  const evilDelta: any = {
    records: {},
    peerWatermarks: JSON.parse(
      '{"__proto__":{"r23r4polluted":5},"constructor":{"r23r4polluted2":6},' +
      '"peerA":{"__proto__":7,"dev1":3}}'
    ),
  };
  const mergedDelta: any = mergeResponseDeltas([evilDelta]);
  assert.equal(({} as any).r23r4polluted, undefined, 'Object.prototype must not be polluted');
  assert.equal((Object as any).r23r4polluted2, undefined, 'Object constructor must not be polluted');
  assert.equal(mergedDelta.peerWatermarks?.peerA?.dev1, 3, 'legit watermark survives');
  assert.equal(
    Object.prototype.hasOwnProperty.call(mergedDelta.peerWatermarks ?? {}, '__proto__'),
    false, 'no __proto__ bucket carried');

  const upd: any = updateWatermarks({}, '__proto__', [
    { id: 'x', originDeviceId: 'r23r4polluted3', originRevision: 9 } as any,
  ]);
  assert.equal(({} as any).r23r4polluted3, undefined, 'updateWatermarks must not pollute');
  assert.equal(Object.keys(upd).length, 0, 'dangerous target peer gets no bucket');
  const upd2: any = updateWatermarks(
    JSON.parse('{"__proto__":{"devOld":4},"peerA":{"dev1":2}}'), 'peerA',
    [{ id: 'y', originDeviceId: '__proto__', originRevision: 9 } as any,
     { id: 'z', originDeviceId: 'dev2', originRevision: 5 } as any]);
  assert.equal(({} as any).devOld, undefined);
  assert.equal(upd2.peerA.dev1, 2, 'existing legit watermark kept');
  assert.equal(upd2.peerA.dev2, 5, 'legit origin still recorded');
  assert.equal(Object.prototype.hasOwnProperty.call(upd2, '__proto__'), false,
    'pre-poisoned bucket stripped');

  const reset: any = resetWatermarksForPeer({ peerA: { dev1: 2 } } as any, '__proto__');
  assert.equal(Object.prototype.hasOwnProperty.call(reset, '__proto__'), false);
  assert.equal(reset.peerA.dev1, 2, 'reset of dangerous peer leaves others alone');

  const folded: any = foldPeerWatermarkAck({}, '__proto__',
    { myDev: { r23r4polluted4: 5 } } as any, 'myDev');
  assert.equal(({} as any).r23r4polluted4, undefined, 'fold ack must not pollute');
  assert.equal(folded.advanced, false);
  // Fractional / unsafe-integer ack revisions: deltaBuilder floors and
  // rejects unsafe revisions everywhere else; the fold persisted
  // 1e308 / 9.7 verbatim into the watermark table.
  const folded2: any = foldPeerWatermarkAck({}, 'peerA',
    { myDev: { dev1: 9.7, dev2: 1e308, dev3: -4 } } as any, 'myDev');
  assert.equal(folded2.table.peerA?.dev1, 9, 'ack revision floored');
  assert.equal(folded2.table.peerA?.dev2, undefined, 'unsafe ack revision dropped');
  assert.equal(folded2.table.peerA?.dev3, undefined, 'negative ack revision dropped');
  const folded3: any = foldPeerWatermarkAck(
    JSON.parse('{"peerA":{"dev1":9.7,"__proto__":5,"dev2":1e308}}'),
    'peerA', { myDev: { dev9: 1 } } as any, 'myDev');
  assert.equal(folded3.table.peerA.dev1, 9, 'legacy fractional bucket value floored');
  assert.equal(folded3.table.peerA.dev2, undefined, 'legacy unsafe bucket value dropped');
  assert.equal(Object.prototype.hasOwnProperty.call(folded3.table.peerA, '__proto__'), false);

  // The completion-write watermark merge (not exported) had the same
  // two-level assignment; pin the guard at the source.
  const orch = readFileSync('src/services/sync/syncOrchestrator.ts', 'utf8');
  assert.ok(orch.includes('isDangerousWatermarkKey(tablePeerId)'),
    'writeSyncStateAfterExchange guards dangerous peer keys');
  assert.ok(orch.includes('isDangerousWatermarkKey(originId)'),
    'writeSyncStateAfterExchange guards dangerous origin keys');

  // 2) Far-future _fieldUpdatedAt won its field forever: a poisoned /
  // fast-clock stamp (year 2036) beat every real local edit of that
  // field in every later merge, and stampFieldTimestamps minted new
  // far-future stamps from a far-future updatedAt. Beyond the
  // 5-minute skew allowance the stamp is not ordering evidence.
  const fm = mergeConcurrentEntityFields(
    { id: 'x', name: 'local edit', updatedAt: now, _fieldUpdatedAt: { name: now } } as any,
    { id: 'x', name: 'stale future', updatedAt: now, _fieldUpdatedAt: { name: FUTURE } } as any,
    'local');
  assert.equal((fm.merged as any).name, 'local edit',
    'far-future field stamp must not beat a real edit');
  assert.ok((fm.merged as any)._fieldUpdatedAt.name <= now + 5 * 60 * 1000,
    'merged field stamp is not carried far-future');
  // A stamp inside the skew allowance still orders normally.
  const fm2 = mergeConcurrentEntityFields(
    { id: 'x', name: 'local', updatedAt: now, _fieldUpdatedAt: { name: now } } as any,
    { id: 'x', name: 'remote skewed', updatedAt: now, _fieldUpdatedAt: { name: now + 60 * 1000 } } as any,
    'local');
  assert.equal((fm2.merged as any).name, 'remote skewed',
    'within-skew future stamp still wins its field');
  const stamped: any = stampFieldTimestamps(
    { id: 'x', name: 'a' } as any,
    { id: 'x', name: 'b', updatedAt: FUTURE } as any);
  assert.ok(stamped._fieldUpdatedAt.name <= now + 5 * 60 * 1000 + 5000,
    'stampFieldTimestamps must not mint far-future stamps');

  // 3) Grain privacy sanitizer key check was exact-case against a
  // short list: Transcript / ZAK / accessToken / refreshToken /
  // apiKey / client_secret fields on an imported/poisoned record
  // rode the delta (and backup/cloud copies) verbatim. No legit
  // record field carries those names (zoomPasscode stays).
  const clean: any = sanitizeEntityForGrainPrivacy({
    id: 'l1',
    Transcript: 'secret words',
    ZAK: 'host-token',
    accessToken: 'zoom-access',
    refreshToken: 'zoom-refresh',
    apiKey: 'key',
    client_secret: 'secret',
    nested: { Access_Token: 'nested-access', keep: 'yes' },
    zoomPasscode: '123456',
    name: 'Lesson',
  });
  for (const k of ['Transcript', 'ZAK', 'accessToken', 'refreshToken', 'apiKey', 'client_secret']) {
    assert.equal(clean[k], undefined, `${k} must be stripped`);
  }
  assert.equal(clean.nested.Access_Token, undefined, 'nested variant stripped');
  assert.equal(clean.nested.keep, 'yes');
  assert.equal(clean.zoomPasscode, '123456', 'meeting passcode still syncs');
  assert.equal(clean.name, 'Lesson');
  const protoClean: any = sanitizeEntityForGrainPrivacy(
    JSON.parse('{"id":"l2","__proto__":{"r23r4polluted5":1},"name":"x"}'));
  assert.equal(({} as any).r23r4polluted5, undefined);
  assert.equal(Object.getPrototypeOf(protoClean), Object.prototype,
    'sanitized clone keeps a normal prototype');

  // 4) Telegram mirror completeness: t.me/c/0/0 is not a message
  // (channel/message ids start at 1), yet counted as a complete
  // mirror — the dead link replaced the Grain fallback for parents.
  assert.equal(isTelegramMessageLink('https://t.me/c/0/0'), false);
  assert.equal(isTelegramMessageLink('https://t.me/c/1234567/0'), false);
  assert.equal(isTelegramMessageLink('https://t.me/c/0/42'), false);
  assert.equal(isTelegramMessageLink('https://t.me/c/1234567/42'), true);
  assert.equal(
    isCompleteProviderMirror({ status: 'complete', url: 'https://t.me/c/0/0' }, 'telegram'),
    false, 'zero-id telegram link is not a complete mirror');

  console.log('review23Round4GrainZoomSyncOtaStorage: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
