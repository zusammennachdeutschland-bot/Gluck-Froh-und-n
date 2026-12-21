import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Tenth review (2026-12-14) STREAM D: OTA publish workflow + storage
// divergence + downgrade-guard poisoning + check/apply races.

// --- localStorage mock (must exist before storageService import) ---
const lsMap = new Map<string, string>();
let markerQuotaFails = false;
let clearThrows = false;
let localforageNoMethod = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => (lsMap.has(k) ? lsMap.get(k)! : null),
  setItem: (k: string, v: string) => {
    // localforage's localStorage-driver keys are prefixed "name/store/…"
    if (localforageNoMethod && k.includes('/')) throw new Error('No available storage method found.');
    if (markerQuotaFails && k.startsWith('__dl_storage_diverged__')) {
      const e: any = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
    }
    lsMap.set(k, String(v));
  },
  removeItem: (k: string) => { lsMap.delete(k); },
  clear: () => { if (clearThrows) throw new Error('clear blocked'); lsMap.clear(); },
  key: (i: number) => Array.from(lsMap.keys())[i] ?? null,
  get length() { return lsMap.size; },
};
const ota = await import('../shared/otaUpdate');
const storageMod = await import('../services/storageService');
const { storage } = storageMod;

// --- 18: downgrade guard cannot be poisoned by a future builtAt ---
const now = Date.now();
assert.equal(ota.sanitizeKnownNewestBuiltAt(now - 1000, now), now - 1000, 'past builtAt kept');
assert.equal(ota.sanitizeKnownNewestBuiltAt(now + 365 * 24 * 3600 * 1000, now), null, 'future builtAt is poison, ignored');
assert.equal(ota.sanitizeKnownNewestBuiltAt(null, now), null);
assert.equal(ota.sanitizeKnownNewestBuiltAt(0, now), null);
// A poisoned stored bar no longer rejects a real update as downgrade.
const poisoned = ota.sanitizeKnownNewestBuiltAt(now + 10 * 365 * 24 * 3600 * 1000, now);
assert.equal(
  ota.isOtaDowngrade({ version: 'new', builtAt: new Date(now).toISOString() }, 'github', poisoned),
  false,
  'real update not rejected by poisoned guard'
);
console.log('✓ 18 future builtAt cannot poison the downgrade guard');

// --- P2: manifest fetch timeout helper ---
assert.equal(await ota.withOtaTimeout(Promise.resolve(7), 1000), 7);
await assert.rejects(ota.withOtaTimeout(new Promise(() => {}), 20), /timeout/, 'hung fetch times out');
console.log('✓ P2 manifest fetch timeout');

// --- source-level wiring: workflow (15/16/prune), lock, wifi, ready ---
const wf = readFileSync(new URL('../../.github/workflows/publish-ota.yml', import.meta.url), 'utf8');
assert.ok(wf.includes("if: github.ref == 'refs/heads/main'"), '15: only main may publish OTA');
assert.ok(wf.includes('group: publish-ota\n'), '15: single global concurrency group, not per-ref');
assert.ok(wf.includes('cancel-in-progress: false'), '16: publish never cancelled mid-flip');
assert.ok(wf.includes('Refuse to publish over a newer live manifest'), '15: old re-run cannot flip manifest back');
assert.ok(wf.includes('steps.monotonic.outputs.publish'), '15: publish+prune gated on monotonic check');
assert.ok(
  wf.indexOf('bundle-${OTA_SHA}.zip" --clobber') < wf.indexOf('dist/ota/manifest.json --clobber')
    && wf.indexOf('dist/ota/manifest.json --clobber') < wf.indexOf('--notes-file'),
  '16: versioned bundle first, manifest flip, notes last (notes = fallback during clobber gap)'
);
assert.ok(wf.includes('timedelta(days=7)'), 'P2 prune: 7-day age gate, no deleting bundle mid-download');
console.log('✓ 15/16/prune workflow guards');

const otaSrc = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
assert.ok(otaSrc.includes('return enqueueOta(async (): Promise<boolean>'), 'P2 apply runs on the shared OTA queue');
assert.ok(otaSrc.includes('enqueueOta(() => initOtaUpdatesInner(manual, wifiResume))'), 'P2 check/download runs on the same queue (no prune-under-apply)');
assert.ok(otaSrc.includes('initOtaInFlightManual'), 'P2 manual tap not swallowed by throttled/wifi-wait boot check');
assert.ok(
  (otaSrc.match(/shouldWaitForWifi\(readWifiOnlyUpdateSetting\(\)/g) || []).length >= 2,
  'P2 Wi-Fi-only re-checked before every download attempt, not once'
);
assert.ok(otaSrc.includes("fetched.source === 'github' && manifestShapeValid"), '18 bar raised only by checksum-valid GitHub manifest');
assert.ok(otaSrc.includes('connectTimeout: OTA_MANIFEST_TIMEOUT_MS'), 'P2 native manifest fetch has timeouts');
assert.ok(!otaSrc.includes('CapacitorUpdater.set(') || otaSrc.indexOf('CapacitorUpdater.set(') > otaSrc.indexOf('applyPendingOta'), 'never auto-apply: set() only in apply path');
console.log('✓ P2 otaUpdate queue/wifi/timeout wiring');

const readySrc = readFileSync(new URL('../shared/otaReady.ts', import.meta.url), 'utf8');
assert.ok(readySrc.includes('OTA_READY_PAINT_WAIT_MAX_MS'), 'P2 readiness paint wait capped (rAF paused when backgrounded)');
assert.ok(readySrc.includes('document.hidden'), 'P2 hidden app skips rAF wait, good bundle not rolled back');
console.log('✓ P2 otaReady backgrounded fix');

const storageSrc = readFileSync(new URL('../services/storageService.ts', import.meta.url), 'utf8');
assert.ok(storageSrc.includes('performWriteSerialized'), 'P2 per-key write serialization');
assert.ok(storageSrc.includes('round < 20'), 'P2 flush loops until empty (writes queued during apply flush)');
console.log('✓ P2 storage serialization/flush wiring');

// --- 17a: marker write fails on quota -> stale primary deleted, mirror wins ---
storageMod.__setSimulatePrimaryDbForTests(true);
await storage.setItem('d_k', { v: 1 });
await storage.flushPendingWrites();
assert.deepEqual(storageMod.__getSimulatedPrimaryDbValueForTests('d_k'), { v: 1 });
storageMod.__setSimulatePrimaryDbWriteFailureForTests(true);
markerQuotaFails = true;
const divergedWrite = storage.setItem('d_k', { v: 2 });
const divergedAssert = assert.rejects(divergedWrite, 'primary failure still surfaces to caller');
// R20-syncfix: flush rethrows the first write failure instead of
// resolving as if durable.
await assert.rejects(storage.flushPendingWrites(), /Simulated primary DB write failure/);
await divergedAssert;
markerQuotaFails = false;
storageMod.__setSimulatePrimaryDbWriteFailureForTests(false);
assert.equal(lsMap.has('__dl_storage_diverged__d_k'), false, 'marker could not persist');
assert.equal(storageMod.__getSimulatedPrimaryDbValueForTests('d_k'), undefined, '17 stale primary copy deleted when marker cannot persist');
assert.deepEqual(await storage.getItem('d_k'), { v: 2 }, '17 mirror value served, stale value never resurrects');
await storage.removeItem('d_k');
console.log('✓ 17a divergence marker quota failure');

// --- 17b: heal with localforage flipped off keeps the marker ---
storageMod.__setSimulatePrimaryDbForTests(false);
// A localforage write rejecting "No available storage method" flips
// isLocalforageSupported off (the on-device flip being simulated).
localforageNoMethod = true;
await storage.setItem('flip_k', 1);
await storage.flushPendingWrites();
localforageNoMethod = false;
lsMap.set('heal_k', '"mirror"');
lsMap.set('__dl_storage_diverged__heal_k', String(Date.now()));
assert.equal(await storage.getItem('heal_k'), 'mirror', 'mirror served while diverged');
assert.equal(lsMap.has('__dl_storage_diverged__heal_k'), true, '17 marker kept when nothing was healed (primary off)');
lsMap.delete('heal_k'); lsMap.delete('__dl_storage_diverged__heal_k');
console.log('✓ 17b heal without primary keeps marker');

// --- P2: flush catches writes queued during the flush ---
storageMod.__setSimulatePrimaryDbForTests(true);
let queuedDuringFlush = false;
storageMod.__setStorageFailureHookForTests((op, key) => {
  if (op === 'set' && key === 'flush_a' && !queuedDuringFlush) {
    queuedDuringFlush = true;
    void storage.setItem('flush_b', { b: 2 });
  }
});
await storage.setItem('flush_a', { a: 1 });
await storage.flushPendingWrites();
storageMod.__setStorageFailureHookForTests(null);
assert.deepEqual(storageMod.__getSimulatedPrimaryDbValueForTests('flush_b'), { b: 2 }, 'write queued during flush is flushed too');
console.log('✓ P2 flush-until-empty');

// --- P2: clear() preserves OTA state, removes user data, fails loudly ---
lsMap.set('dl_ota_ready_bundle', '{"id":"x","version":"abc"}');
lsMap.set('dl_update_wifi_only', 'false');
lsMap.set('dl_students', '[]');
await storage.setItem('wipe_k', 1);
await storage.flushPendingWrites();
await storage.clear();
assert.equal(lsMap.get('dl_ota_ready_bundle'), '{"id":"x","version":"abc"}', 'clear does not orphan the native OTA bundle');
assert.equal(lsMap.get('dl_update_wifi_only'), 'false', 'clear keeps Wi-Fi-only setting');
assert.equal(lsMap.has('dl_students'), false, 'user data wiped');
assert.equal(await storage.getItem('wipe_k'), null, 'primary wiped');

await storage.setItem('wipe_k2', 2);
await storage.flushPendingWrites();
clearThrows = true;
await assert.rejects(storage.clear(), /clear blocked/, 'clear failure surfaces instead of silent resurrection');
clearThrows = false;
assert.equal(await storage.getItem('wipe_k2'), 2, 'failed clear leaves data readable (caller knows wipe did not land)');
await storage.clear();
console.log('✓ P2 clear preserves OTA keys + throws on failure');

storageMod.__setSimulatePrimaryDbForTests(false);
console.log('tenthOta20261214: all assertions passed');
