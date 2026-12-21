import assert from 'node:assert/strict';
import {
  saveDiscoveredGrainRecordingsAsync,
  loadDiscoveredGrainRecordings,
  disconnectGrainAccount,
  __setGrainDiscoveredStoreForTesting,
  __resetGrainDiscoveredMemoryForTesting,
  __setGrainServiceTestAdapter
} from '../services/grainService';

/**
 * 2026-12-21 discovery (Grain/Zoom/mirror sweep): disconnecting Grain
 * fired a fire-and-forget Dexie delete while a chained recordings
 * persist was still queued/in flight. The put landed after the
 * delete and the whole discovered list resurrected while
 * disconnected (and on next reload). Fix: generation guard +
 * disconnect settles the persist chain/hydration before deleting.
 * Unwired on purpose (own targeted test, not in package.json).
 */

const KEY = 'glueck_grain_discovered_recordings_v1';
const ls = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (ls.has(k) ? ls.get(k)! : null),
  setItem: (k: string, v: string) => void ls.set(k, String(v)),
  removeItem: (k: string) => void ls.delete(k),
  clear: () => ls.clear()
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class {
  constructor(public type: string) {}
};

function rec(id: string): any {
  return {
    id,
    title: `Friday - 07:30 - Group ${id}`,
    startDatetime: '2026-12-18T07:30:00',
    durationSeconds: 2400,
    recordingUrl: `https://grain.com/share/${id}`,
    matchStatus: 'needs_teacher_confirmation',
    removedFromLibrary: false,
    importedAt: '2026-12-18T08:00:00'
  };
}

async function main(): Promise<void> {
  const dexie = new Map<string, unknown>();
  let releasePut: (() => void) | null = null;
  let holdPuts = true;
  __setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k) => (dexie.has(k) ? dexie.get(k) : null),
    put: async (k, v) => {
      if (holdPuts) {
        await new Promise<void>((resolve) => {
          releasePut = resolve;
        });
      }
      dexie.set(k, JSON.parse(JSON.stringify(v)));
      return true;
    },
    delete: async (k) => dexie.delete(k)
  });
  __setGrainServiceTestAdapter({ disconnect: async () => undefined } as any);
  __resetGrainDiscoveredMemoryForTesting();

  // Queue a save whose Dexie put is held in flight, then disconnect.
  const savePromise = saveDiscoveredGrainRecordingsAsync([rec('a'), rec('b')]);
  // Let the chain reach the held put.
  await new Promise((r) => setTimeout(r, 20));
  const disconnectPromise = disconnectGrainAccount();
  await new Promise((r) => setTimeout(r, 20));
  // Now the stale put lands — after disconnect started.
  holdPuts = false;
  releasePut?.();
  const [saved, state] = await Promise.all([savePromise, disconnectPromise]);

  assert.equal(state.vaultCleared, true);
  assert.equal(dexie.has(KEY), false, 'stale persist resurrected the list in Dexie after disconnect');
  assert.equal(ls.has(KEY), false, 'legacy localStorage copy must stay cleared');
  assert.equal(loadDiscoveredGrainRecordings().length, 0, 'library must stay empty after disconnect');
  void saved;

  // A save after reconnect (new generation) still persists normally.
  const ok = await saveDiscoveredGrainRecordingsAsync([rec('c')]);
  assert.equal(ok, true, 'post-disconnect save must still work');
  assert.equal(dexie.has(KEY), true);
  assert.equal(loadDiscoveredGrainRecordings().length, 1);

  __setGrainDiscoveredStoreForTesting(null);
  __setGrainServiceTestAdapter(null);
  console.log('grainDisconnectPersistRace20261221: PASS');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
