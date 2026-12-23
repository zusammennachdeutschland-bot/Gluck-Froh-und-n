/**
 * Team 7/12 (2026-12-22) — SYNC/STORAGE/BACKUP/OTA real scenarios.
 * Abdo's localStorage is essentially full; some WebView stores drop
 * writes SILENTLY (no throw) — the same failure backupLocalState
 * Round8 and dexieCacheDb safeLocalStorageWrite already guard.
 * Every "saved" claim on that store must be read-back verified, a
 * pairing response from the wrong device must not burn a second
 * attempt on the consumed single-use PIN, and a backup rollback
 * must not claim success over a write that never landed.
 * Unwired (not in package.json test chain).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  safeLocalStorageSetItem, storage,
  __setSimulatePrimaryDbForTests, __getSimulatedPrimaryDbValueForTests,
  __markPrimaryUnreadableForTests, __clearMemoryStoreOnlyForTests,
} from '../services/storageService';
import { countTrashItems } from '../services/sync/trashCount';
import { executeAtomicBackupCommit } from '../utils/backupEngine';
import { pairWithPeer } from '../services/sync/syncClient';
import { peerNetwork } from '../services/sync/peerNetwork';

let n = 0;
const ok = (name: string) => { n++; console.log(`[PASS] ${name}`); };

// --- Storage: silently-dropped sole-copy write is not "saved" -----
{
  const backing = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    // Blocked/full WebView store: accepts the call, stores nothing.
    setItem: (_k: string, _v: string) => {},
    removeItem: (k: string) => { backing.delete(k); },
    key: (i: number) => [...backing.keys()][i] ?? null,
    get length() { return backing.size; },
  };
  // Primary DB failed too (savedInPrimaryDb=false): this localStorage
  // copy would be the sole durable copy of the edit.
  assert.equal(safeLocalStorageSetItem('dl_lessons_note', '"حصة جودي الجمعة"', false), false);
  ok('storage: silently-dropped sole-copy write reported as failure');

  // A store that really writes still succeeds.
  (globalThis as any).localStorage.setItem = (k: string, v: string) => { backing.set(k, v); };
  assert.equal(safeLocalStorageSetItem('dl_lessons_note', '"حصة جودي الجمعة"', false), true);
  assert.equal(backing.get('dl_lessons_note'), '"حصة جودي الجمعة"');
  ok('storage: verified write still succeeds');
  delete (globalThis as any).localStorage;
}

// --- Pairing: wrong-device responder, PIN already consumed --------
async function pairingScenario() {
  let fetches = 0;
  const original = (peerNetwork as any).fetch;
  (peerNetwork as any).fetch = async () => {
    fetches++;
    // The device holding the PIN paired us (and consumed the PIN),
    // but it is not the device Abdo selected in the nearby list.
    return { ok: true, deviceId: 'phone-9', deviceName: 'Honor', authToken: 'tok-123' };
  };
  try {
    const res = await pairWithPeer('pc-1', '483920', { deviceId: 'pc-2', deviceName: 'PC' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'UNAUTHORIZED_DEVICE');
    // Retrying the same consumed PIN only replaces the real reason
    // with PIN_EXPIRED and leaves the other device thinking it
    // paired. One attempt, honest message.
    assert.equal(fetches, 1);
    assert.match(String(res.message), /new code/i);
    ok('pairing: wrong-device response not retried on consumed PIN');
  } finally {
    (peerNetwork as any).fetch = original;
  }
}

// --- Backup: rollback write that never lands is not "rolled back" -
async function backupRollbackScenario() {
  const store = new Map<string, unknown>([['students', ['old']], ['lessons', ['old']]]);
  let rollbackDrops = true;
  const adapter = {
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: unknown) => {
      // Restore writes land; the rollback write for students is
      // silently dropped (full store), leaving the new value.
      if (rollbackDrops && k === 'students' && JSON.stringify(v) === '["old"]') return;
      store.set(k, v);
    },
    removeItem: async (k: string) => { store.delete(k); },
    verifyDurableReadBackValue: async (k: string, expected: unknown) =>
      JSON.stringify(store.get(k)) === JSON.stringify(expected),
  };
  let caught: any = null;
  try {
    await executeAtomicBackupCommit([
      { key: 'students', nextValue: ['new'], prevStateValue: ['old'] },
      {
        key: 'lessons', nextValue: ['new'], prevStateValue: ['old'],
        persist: async () => { throw new Error('quota'); },
      },
    ], { storageAdapter: adapter as any });
  } catch (e) { caught = e; }
  assert.ok(caught, 'commit must fail');
  assert.match(String(caught.message), /rollback/i);
  assert.ok(!caught.rolledBackKeys.includes('students'),
    'students rollback never landed but was claimed rolled back');
  ok('backup: unverified rollback reported as rollback error, not success');
  rollbackDrops = false;
}

// --- OTA + dispatched markers: silent-drop guards present ---------
{
  const ota = fs.readFileSync(new URL('../shared/otaUpdate.ts', import.meta.url), 'utf8');
  const storageSet = ota.slice(ota.indexOf('function storageSet'), ota.indexOf('/** Downloaded bundle'));
  assert.match(storageSet, /getItem\(key\) === value/,
    'OTA ready-record write must be read-back verified (silent drop = redownload loop)');
  ok('ota: ready-record storageSet verifies read-back before trusting it');

  const sbc = fs.readFileSync(new URL('../components/SmartBackupCenter.tsx', import.meta.url), 'utf8');
  const dispatched = sbc.slice(sbc.indexOf('restorePickerAndDispatchedExact'), sbc.indexOf('saveRestorePointSnapshot'));
  assert.match(dispatched, /getItem\(k\) !== v|getItem\(k\) === v/,
    'dispatched-sent marker restore must verify writes (silent drop = messages re-sent)');
  ok('backup: dispatched-sent marker restore verifies each write');
}

// --- Live finding: trash badge 9 vs dialog 11 ---------------------
{
  const entry = (id: string) => ({ item: { id }, deletedAt: 1 });
  const trash = {
    students: [entry('s1'), entry('s2'), entry('s3')],
    groups: [entry('g1'), entry('g2')],
    lessons: [entry('l1'), entry('l2'), entry('l3'), entry('l4')],
    payments: [entry('p1')],
    sets: [entry('set1')],
    purgedRecords: [{ id: 'x1', type: 'lesson' }],
  };
  // Old badge: 3+2+4 = 9. Dialog: + payments + sets = 11.
  assert.equal(countTrashItems(trash), 11);
  // Duplicates/corrupt entries count once/never, like the dialog.
  assert.equal(countTrashItems({
    students: [entry('s1'), entry(' s1 '), { item: {} }, null],
    groups: [], lessons: [], payments: [], sets: [],
  }), 1);
  assert.equal(countTrashItems(null), 0);
  const header = fs.readFileSync(new URL('../components/Header.tsx', import.meta.url), 'utf8');
  assert.match(header, /countTrashItems\(recentlyDeleted\)/);
  ok('trash: badge count == dialog count (payments/sets included, deduped)');
}

// --- Live finding: unreadable primary != empty hydration ----------
async function unreadableHydrationScenario() {
  __setSimulatePrimaryDbForTests(true);
  try {
    await storage.setItem('dl_notifications', [{ id: 'n1', read: false }, { id: 'n2', read: false }]);
    await storage.flushPendingWrites();
    // Boot read timed out: hydration saw [] while 2 pending
    // notifications sit in the primary DB. The persistence effect
    // writing [] back must NOT wipe them.
    __clearMemoryStoreOnlyForTests();
    __markPrimaryUnreadableForTests('dl_notifications');
    await assert.rejects(
      () => storage.setItem('dl_notifications', []),
      /unreadable storage key/,
    );
    assert.equal(__getSimulatedPrimaryDbValueForTests('dl_notifications').length, 2);
    ok('hydration: empty write over unreadable primary refused, pending notifications preserved');

    // Explicit clear (user intent) still works, then [] is fine.
    await storage.removeItem('dl_notifications');
    await storage.setItem('dl_notifications', []);
    await storage.flushPendingWrites();
    assert.deepEqual(__getSimulatedPrimaryDbValueForTests('dl_notifications'), []);
    ok('hydration: explicit removeItem clears the guard');
  } finally {
    __setSimulatePrimaryDbForTests(false);
    __clearMemoryStoreOnlyForTests();
  }
}

await pairingScenario();
await backupRollbackScenario();
await unreadableHydrationScenario();
console.log(`\nteam7SyncStorageOta20261222: ${n} scenarios passed`);
