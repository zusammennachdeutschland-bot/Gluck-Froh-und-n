/**
 * Slice D (2026-12-25) — Muse findings 4/5/8/9:
 * 4. wrapMutation/wrapDeletion publish through the revision
 *    coalescer (no per-record setSyncState/write), publish write
 *    caught + banner/retry.
 * 5. Boot save wave skipped once per heavy key; unchanged boot
 *    updateFull* passes do not re-save; light keys never skip.
 * 8. OTA throttle stamp written only after a manifest fetch
 *    succeeds, never before it.
 * 9. Native ethernet maps to 'ethernet' (Wi-Fi-only allows it),
 *    in getStatus and the change listener alike.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createBootPersistSkipper, HEAVY_BOOT_PERSIST_KEYS,
} from '../shared/bootPersistSkip';
import {
  mapNativeConnectionType, shouldWaitForWifi,
} from '../shared/appUpdateInstallerPlugin';

const app = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');
const ota = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../shared/appUpdateInstallerPlugin.ts', import.meta.url), 'utf8');

// --- 5: skipper behaviour -------------------------------------------
{
  const skip = createBootPersistSkipper();
  for (const key of ['dl_lessons', 'dl_payments', 'dl_students', 'dl_groups',
    'dl_notifications', 'dl_certificates', 'dl_recently_deleted',
    'dl_finance_transactions', 'glueck_zoom_meeting_records_v1',
    'glueck_grain_recording_matches_v1']) {
    assert.ok(HEAVY_BOOT_PERSIST_KEYS.has(key), `${key} is a heavy boot key`);
    assert.equal(skip.shouldSkipBootSave(key), true, `${key} boot wave skipped`);
    assert.equal(skip.shouldSkipBootSave(key), false, `${key} first real change persists`);
    assert.equal(skip.shouldSkipBootSave(key), false, `${key} later saves persist`);
  }
  for (const key of ['dl_theme', 'dl_profile', 'dl_quick_todos', 'dl_finance_accounts']) {
    assert.equal(skip.shouldSkipBootSave(key), false, `${key} light key never skips`);
    assert.equal(skip.shouldSkipBootSave(key), false, `${key} light key never skips (2nd)`);
  }
  // Independent instances (fresh mount) skip again.
  assert.equal(createBootPersistSkipper().shouldSkipBootSave('dl_lessons'), true);
}

// --- 5: wiring pins ---------------------------------------------------
assert.ok(app.includes("if (shouldSkipBootSave(key, value)) return Promise.resolve();"),
  'persistUnlessCorrupt skips heavy boot wave');
assert.ok(app.includes("if (shouldSkipBootSave('dl_lessons', lessons)) return;"),
  'lessons effect consumes boot skip');
assert.ok(app.includes("if (shouldSkipBootSave('dl_payments', payments)) return;"),
  'payments effect consumes boot skip');
for (const key of ['glueck_group_weekly_sessions_v1', 'glueck_zoom_meeting_records_v1',
  'glueck_zoom_meeting_history_v1', 'glueck_grain_recording_matches_v1']) {
  assert.ok(app.includes(`if (shouldSkipBootSave('${key}',`),
    `${key} direct effect skips boot wave`);
}
// Corrupt keys must not skip: the skip sits inside the non-corrupt branch.
{
  const fn = app.slice(app.indexOf('const persistUnlessCorrupt'));
  const corruptBranch = fn.indexOf('if (!corruptBootKeysRef.current.has(key))');
  const skipAt = fn.indexOf('shouldSkipBootSave(key, value)');
  assert.ok(corruptBranch >= 0 && skipAt > corruptBranch,
    'boot skip only inside non-corrupt branch');
}
// Unchanged boot updateFull* passes do not re-save.
assert.ok(app.includes('if (!bootUnchanged) await persistDurably(\'dl_lessons\', deduped);'),
  'unchanged boot lessons heal does not re-save');
assert.ok(app.includes('if (!bootUnchanged) await persistDurably(\'dl_payments\', deduped);'),
  'unchanged boot payments reconciliation does not re-save');
assert.ok(app.includes('if (!(opts?.fromBoot && updated === beforeStudents))'),
  'unchanged boot students pass does not re-save');
// The skip only counts post-settle (explicit boot heals still land).
assert.ok(app.includes('isInitializedRef.current && bootPersistSkipperRef.current!.shouldSkipBootSave(key, value)'),
  'boot skip gated on settled');

// --- 4: wrapMutation/wrapDeletion through coalescer + catch ----------
{
  const wrap = app.slice(app.indexOf('const wrapMutation'), app.indexOf('// Judy 2026-12-18'));
  assert.ok(wrap.includes('revisionPublishCoalescerRef.current?.bump();'),
    'wrapMutation/wrapDeletion bump the coalescer');
  assert.equal(wrap.split('revisionPublishCoalescerRef.current?.bump();').length - 1, 2,
    'both wrapMutation and wrapDeletion bump');
  assert.ok(!wrap.includes('setSyncState'), 'no per-record setSyncState in wrap*');
  assert.ok(!wrap.includes("storage.setItem('dl_sync_state'"), 'no per-record dl_sync_state write in wrap*');
  assert.ok(wrap.includes('syncRevisionRef.current = nextRev;'),
    'counter still advances synchronously (stamps unchanged)');
  // Exactly one coalescer definition in the file.
  assert.equal(app.split('createRevisionCounterCoalescer(() => {').length - 1, 1,
    'single coalescer instance');
  // Coalescer defined before wrapMutation (no TDZ reliance).
  assert.ok(app.indexOf('createRevisionCounterCoalescer(() => {') < app.indexOf('const wrapMutation'),
    'coalescer defined above wrapMutation');
  // Publish write caught + surfaced with retry, success clears banner.
  const publish = app.slice(app.indexOf('createRevisionCounterCoalescer(() => {'),
    app.indexOf('const wrapMutation'));
  assert.ok(publish.includes(".then(() => clearPersistFailure('dl_sync_state'))"),
    'publish success clears persist banner');
  assert.ok(publish.includes("reportPersistFailure('dl_sync_state', err,"),
    'publish failure surfaces via banner + retry');
  assert.ok(publish.includes('}, 1000, undefined, 3000);'),
    'coalescer keeps 1s trailing / 3s max-wait');
  // bumpSyncRevision still uses the same coalescer.
  const bump = app.slice(app.indexOf('const bumpSyncRevision'));
  assert.ok(bump.slice(0, 400).includes('revisionPublishCoalescerRef.current?.bump();'),
    'bumpSyncRevision shares the coalescer');
}

// --- 8: OTA throttle stamp after successful fetch ---------------------
{
  const inner = ota.slice(ota.indexOf('async function initOtaUpdatesInner'));
  const fetchAt = inner.indexOf('const fetched = await fetchOtaManifest();');
  const failAt = inner.indexOf("if (!fetched) { setOtaState({ phase: 'error' })");
  const stampAt = inner.indexOf("storageSet(LAST_CHECK_KEY, String(Date.now()));");
  assert.ok(fetchAt >= 0 && failAt > fetchAt, 'manifest fetch + failure return present');
  assert.ok(stampAt > failAt, 'throttle stamp only after fetch succeeds');
  assert.equal(ota.split('storageSet(LAST_CHECK_KEY').length - 1, 1,
    'exactly one throttle stamp site');
}

// --- 9: ethernet --------------------------------------------------------
assert.equal(mapNativeConnectionType(true, 'ethernet'), 'ethernet');
assert.equal(mapNativeConnectionType(true, 'Ethernet'), 'ethernet');
assert.equal(mapNativeConnectionType(true, 'wifi'), 'wifi');
assert.equal(mapNativeConnectionType(true, 'cellular'), 'cellular');
assert.equal(mapNativeConnectionType(false, 'ethernet'), 'unknown');
assert.equal(mapNativeConnectionType(true, 'none'), 'unknown');
assert.equal(mapNativeConnectionType(true, 'unknown'), 'unknown');
assert.equal(mapNativeConnectionType(true, ''), 'unknown');
assert.equal(mapNativeConnectionType(true, undefined), 'unknown');
assert.equal(mapNativeConnectionType(true, 'bluetooth'), 'other');
// Wi-Fi-only allows ethernet, still blocks cellular/unknown/other.
assert.equal(shouldWaitForWifi(true, mapNativeConnectionType(true, 'ethernet')), false,
  'ethernet not blocked by Wi-Fi-only');
assert.equal(shouldWaitForWifi(true, mapNativeConnectionType(true, 'cellular')), true);
assert.equal(shouldWaitForWifi(true, mapNativeConnectionType(true, 'unknown')), true);
assert.equal(shouldWaitForWifi(false, mapNativeConnectionType(true, 'cellular')), false);
// Both native read paths use the one mapper.
assert.ok(plugin.includes('return mapNativeConnectionType(status.connected, status.connectionType);'),
  'getNativeConnectionType uses mapper');
assert.ok(plugin.includes('checkType(mapNativeConnectionType(status.connected, status.connectionType));'),
  'download watcher listener uses mapper');

console.log('sliceD20261225: all assertions passed');
