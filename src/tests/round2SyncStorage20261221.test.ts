import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  mergeDeletedItems, mergePurgedTombstones, parseTimestampMs, mergeTeacherSettings,
} from '../services/sync/mergeEngine';
import { estimateDeltaBytes, splitDeltaByEntityType } from '../services/sync/deltaBuilder';
import { applySessionCancelledEvent } from '../services/sync/syncOrchestrator';
import {
  sanitizeIntegrationSyncState, mergeIntegrationSyncState, applyIntegrationSyncState,
  collectIntegrationSyncState,
} from '../services/integrationSyncState';
import {
  captureBackupLocalStateExact, restoreBackupLocalStateExact,
} from '../services/backupLocalState';
import { parseUpdatedAt, dedupeById } from '../utils/backupEngine';
import {
  __setDexieCacheTestStore, dexieCachePutVerified, dexieCacheTombstone,
  dexieCacheGet, migrateLocalStorageJsonToDexie,
} from '../services/dexieCacheDb';

/**
 * Cross-review round 2, Team R2-D (sync/OTA/storage/backup/settings/
 * data-health) — regressions/new problems found re-auditing teams
 * 21,22,23,24,25,39,40. No push, no design.
 */

// 1. Team22 regression: normalizedEntry spread referenced itself (TDZ)
// — whitespace/numeric trash ids crashed the whole merge.
assert.equal(mergeDeletedItems([{ item: { id: ' s1 ' }, deletedAt: '2026-01-01' }] as any, [])[0].item.id, 's1');
assert.equal(mergeDeletedItems([{ item: { id: 42 }, deletedAt: '2026-01-01' }] as any, [])[0].item.id, '42');

// 2. Far-future ordering stamps are poison at record level too, and
// absurd tombstone times crashed new Date(rawTime).
assert.equal(parseTimestampMs('2999-01-01'), 0);
assert.equal(parseTimestampMs(1e20), 0);
assert.equal(parseTimestampMs(4e9), 0, 'future seconds-epoch also guarded');
assert.ok(parseTimestampMs(Date.now() - 1000) > 0);
const tomb = mergePurgedTombstones([{ id: 'x', type: 'student', purgedAt: 1e20, updatedAt: 1e20 }] as any, []);
assert.equal(tomb[0].updatedAt, 1, 'absurd tombstone time does not crash or poison');
assert.equal(parseUpdatedAt('2999-01-01', 123), 123, 'backup future updatedAt falls back');
assert.equal(parseUpdatedAt(1e20, 123), 123);

// 3. Settings unknown-field preservation must not take __proto__.
const settings = mergeTeacherSettings(
  { id: 'singleton_teacher_settings', updatedAt: 1000 } as any,
  JSON.parse('{"id":"singleton_teacher_settings","updatedAt":2000,"__proto__":{"polluted":true},"futureField":7}'),
);
assert.equal((settings as any).futureField, 7, 'unknown field still preserved');
assert.equal(({} as any).polluted, undefined, 'no prototype pollution');
assert.equal(Object.prototype.hasOwnProperty.call(settings, '__proto__'), false);

// 4. Delta byte counting is UTF-8, not UTF-16 code units (Arabic).
const arabic = estimateDeltaBytes({ records: { students: [{ id: '1', name: 'ع'.repeat(1000) }] } } as any);
assert.ok(arabic > 2000, `arabic bytes counted as bytes, got ${arabic}`);
const chunks = splitDeltaByEntityType({
  records: { lessons: Array.from({ length: 300 }, (_, i) => ({ id: String(i), title: 'حصة '.repeat(200) })) },
} as any);
assert.ok(chunks.length >= 2 && chunks.every((c) => estimateDeltaBytes(c) <= 512 * 1024 + 4096));

// 5. Session-cancel event with Infinity/future time applies nothing
// and never stamps Infinity onto the lesson.
assert.equal(applySessionCancelledEvent([{ id: 'l1', status: 'scheduled', updatedAt: 1000 }], 'l1', Infinity), null);
assert.equal(applySessionCancelledEvent([{ id: 'l1', status: 'scheduled', updatedAt: 1000 }], 'l1', Date.now() + 86400000), null);
const cancelled = applySessionCancelledEvent([{ id: 'l1', status: 'scheduled', updatedAt: 1000 }], 'l1', 2000);
assert.equal(cancelled?.[0].status, 'cancelled');
assert.ok(Number.isFinite(cancelled?.[0].updatedAt));

// 6. Integration tombstone carries no identity; reconnect does not
// inherit identity across a tombstone.
const san = sanitizeIntegrationSyncState({
  zoom: { connected: false, disconnectedAt: 100, updatedAt: 200, hostEmail: 'h@x.com', maskedAccountId: 'acc••••1234', hasCredentials: true },
})!;
assert.equal(san.zoom?.hostEmail, undefined);
assert.equal(san.zoom?.maskedAccountId, undefined);
assert.equal(san.zoom?.hasCredentials, false);
const recon = mergeIntegrationSyncState(
  { zoom: { connected: false, disconnectedAt: 100, updatedAt: 100, hostEmail: 'old@x.com' } },
  { zoom: { connected: true, updatedAt: 200 } },
)!;
assert.equal(recon.zoom?.hostEmail, undefined, 'identity does not cross tombstone');
assert.equal(recon.zoom?.hasCredentials, undefined);

// 7. Integration apply on full localStorage: a failed meta write is
// NOT applied/snapshotted, so collect cannot resurrect the stale
// connected identity back to the peer.
{
  const store = new Map<string, string>();
  store.set('glueck_zoom_ui_meta_v1', JSON.stringify({ connected: true, hostEmail: 'h@x.com', hasCredentials: true }));
  let failWrites = false;
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { if (failWrites) throw new Error('QuotaExceededError'); store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  const before = collectIntegrationSyncState(Date.now() - 10000);
  assert.equal(before?.zoom?.connected, true);
  failWrites = true;
  const applied = applyIntegrationSyncState({
    zoom: { connected: false, disconnectedAt: Date.now(), updatedAt: Date.now() },
  });
  assert.deepEqual(applied, [], 'failed write is not claimed applied');
  failWrites = false;
  const after = collectIntegrationSyncState();
  assert.equal(after?.zoom?.updatedAt, before?.zoom?.updatedAt, 'no re-stamp resurrection after failed apply');
  delete (globalThis as any).localStorage;
  delete (globalThis as any).window;
}

// 8. Backup localState exact capture/restore honesty.
{
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => {} };
  const captured = captureBackupLocalStateExact(blocked as any);
  assert.equal(Object.keys(captured).length, 0, 'unreadable keys omitted, not recorded absent');
  const m = new Map([['gluck_assistant_soul', 'keep']]);
  const store = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    removeItem: (k: string) => { m.delete(k); },
  };
  assert.deepEqual(restoreBackupLocalStateExact({ gluck_assistant_soul: 123 }, store as any), ['gluck_assistant_soul'],
    'corrupt snapshot value reported as failed, not silently skipped');
  assert.equal(m.get('gluck_assistant_soul'), 'keep');
  const big = 'x'.repeat(600 * 1024);
  assert.deepEqual(restoreBackupLocalStateExact({ gluck_assistant_soul: big }, store as any), [],
    'exact snapshot above export cap still restores');
  assert.equal(m.get('gluck_assistant_soul'), big);
}

// 9. dedupeById trims whitespace ids.
assert.equal(dedupeById([{ id: ' s1 ', updatedAt: 1000 }, { id: 's1', updatedAt: 2000 }] as any).length, 1);

// 10. Dexie: a tombstone landing during a verified put wins; the put
// does not clear it and the row does not resurrect.
{
  const testStore = new Map<string, unknown>();
  __setDexieCacheTestStore(testStore);
  (globalThis as any).localStorage = {
    getItem: () => null, setItem: () => {}, removeItem: () => {},
  };
  assert.equal(await dexieCachePutVerified('k1', { v: 1 }), true);
  await dexieCacheTombstone('k1');
  // Stale migration with no legacy copy must not resurrect.
  const mig = await migrateLocalStorageJsonToDexie('k1');
  assert.equal(mig.result, 'tombstoned');
  assert.equal(await dexieCacheGet('k1'), null);
  __setDexieCacheTestStore(null);
  delete (globalThis as any).localStorage;
}

// 11. Structural pins: pairing auto-renew retries, storage clear
// clears memory on partial failure, data-health strips stamp.
const localServer = readFileSync(new URL('../services/sync/localServer.ts', import.meta.url), 'utf8');
assert.match(localServer, /Round2-D: broker down at the expiry instant/);
assert.match(localServer, /schedulePairingPinAutoRenew\(pin, Date\.now\(\) \+ 30_000\)/);
const storage = readFileSync(new URL('../services/storageService.ts', import.meta.url), 'utf8');
assert.match(storage, /Round2-D: memory must clear even when a durable store failed/);
assert.match(storage, /pt42 <= Date\.UTC\(2100, 0, 1\)/); // R42 normalized pt, same bound
const dataHealth = readFileSync(new URL('../components/DataHealthCenterModal.tsx', import.meta.url), 'utf8');
assert.equal((dataHealth.match(/report: updatedReport, updatedAt: Date\.now\(\)/g) || []).length, 3,
  'all three report strips stamp updatedAt');
const ota = readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
assert.match(ota, /Round2-D: corrupt count/);
assert.match(ota, /Round2-D: sizeBytes 1e999/);

// 12. Sync-state sanitize/migrate survive null peer entries.
{
  const { sanitizeSyncStateForStorage, migrateLegacyPeerRecords, redactSyncStateForDiagnostics } =
    await import('../services/sync/syncMigration');
  assert.equal(sanitizeSyncStateForStorage({ pairedPeers: [null, { deviceId: 'a', port: Infinity }] } as any).pairedPeers.length, 1);
  assert.equal(migrateLegacyPeerRecords({ pairedPeers: [null] } as any).didChange, true);
  assert.equal(redactSyncStateForDiagnostics({ pairedPeers: [null, { deviceId: 'a', pairingToken: 's' }] } as any).pairedPeers[0].pairingToken, '[REDACTED]');
}

console.log('round2SyncStorage20261221: ALL PASS');
