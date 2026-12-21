import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  saveDiscoveredGrainRecordingsAsync,
  loadDiscoveredGrainRecordings,
  __setGrainDiscoveredStoreForTesting,
  __resetGrainDiscoveredMemoryForTesting,
  __flushGrainDiscoveredPersistForTesting
} from '../services/grainService';

/**
 * 2026-12-21 06:24 Cairo screenshot: Grain-Aufzeichnungen red banner
 * «تعذر حفظ التسجيلات على الجهاز (مساحة التخزين ممتلئة)», Alle 81,
 * Zuletzt 2026-12-19 21:48, newest Adam Ramy Teil 1 19. Dez 21:06.
 * Three counts: fetched unknown (sync died at save), persisted = old
 * localStorage list, displayed = 81. First drop fetched->persisted:
 * recordings still saved to essentially-full localStorage while only
 * the AI card cache had moved to Dexie. This test runs the exact
 * near-full-localStorage condition, then a reload, and compares
 * count + newest timestamp across save and read-back.
 */

const KEY = 'glueck_grain_discovered_recordings_v1';
const store = new Map<string, string>();
let localStorageFull = false;
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    if (localStorageFull && k === KEY) {
      const err: any = new Error('quota');
      err.name = 'QuotaExceededError';
      throw err;
    }
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => store.clear()
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class {
  constructor(public type: string) {}
};

function rec(id: string, startDatetime: string): any {
  return {
    id,
    title: `Rec ${id}`,
    startDatetime,
    durationSeconds: 2400,
    recordingUrl: `https://grain.com/share/${id}`,
    matchStatus: 'needs_teacher_confirmation',
    removedFromLibrary: false,
    importedAt: startDatetime
  };
}

async function main(): Promise<void> {
  // Fake IndexedDB (Dexie adapter seam): a Map that survives the
  // simulated restart below, exactly like real IndexedDB would.
  const dexie = new Map<string, unknown>();
  __setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k) => (dexie.has(k) ? dexie.get(k) : null),
    put: async (k, v) => {
      dexie.set(k, JSON.parse(JSON.stringify(v)));
      return true;
    },
    delete: async (k) => dexie.delete(k)
  });

  // Legacy state from the screenshot era: old list in localStorage,
  // newest 2026-12-19 21:06 (Adam Ramy Teil 1).
  const legacy = [
    rec('adam-ramy-1912', '2026-12-19T21:06:00'),
    rec('older-1', '2026-12-18T18:00:00'),
    rec('older-2', '2026-12-17T18:00:00')
  ];
  store.set(KEY, JSON.stringify(legacy));
  localStorageFull = true; // his ~5MB localStorage: every write throws

  // Migration on first load: legacy -> Dexie verified -> legacy freed,
  // even though localStorage writes are quota-blocked.
  __resetGrainDiscoveredMemoryForTesting();
  assert.equal(loadDiscoveredGrainRecordings().length, 3, 'legacy seed paints first');
  await __flushGrainDiscoveredPersistForTesting();
  assert.ok(dexie.has(KEY), 'legacy recordings migrated to Dexie');
  assert.equal(store.has(KEY), false, 'localStorage copy freed only after verified Dexie write');

  // Sync save with fetched additions while localStorage is full:
  // must persist via Dexie and report true (no storage banner).
  const fetched = [
    rec('new-2012', '2026-12-20T21:15:00'),
    rec('new-2012b', '2026-12-20T19:30:00'),
    ...legacy
  ];
  const saved = await saveDiscoveredGrainRecordingsAsync(fetched);
  assert.equal(saved, true, 'save succeeds via Dexie despite full localStorage');
  const envelope: any = dexie.get(KEY);
  assert.equal(envelope.recordings.length, 5, 'persisted count = fetched count');
  // Round31: naive Cairo start canonicalizes to the same instant in Z.
  assert.equal(
    envelope.recordings[0].startDatetime,
    '2026-12-20T19:15:00.000Z',
    'persisted newest = fetched newest'
  );

  // Reload: memory forgotten, localStorage copy gone, Dexie hydration
  // must restore count + newest (displayed tier matches persisted).
  __resetGrainDiscoveredMemoryForTesting();
  loadDiscoveredGrainRecordings();
  await __flushGrainDiscoveredPersistForTesting();
  const afterReload = loadDiscoveredGrainRecordings({ includeRemoved: true });
  assert.equal(afterReload.length, 5, 'after reload count still 5');
  assert.equal(afterReload[0].id, 'new-2012', 'after reload newest still on top');

  // Real failure stays honest: Dexie write fails AND localStorage
  // full -> save resolves false so the sync shows the banner and
  // does not advance lastSuccessfulSyncAt.
  __setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async () => null,
    put: async () => false,
    delete: async () => false
  });
  __resetGrainDiscoveredMemoryForTesting();
  const failed = await saveDiscoveredGrainRecordingsAsync(fetched);
  assert.equal(failed, false, 'double storage failure resolves false, never fake success');

  // No IndexedDB at all: localStorage ladder fallback still works.
  __setGrainDiscoveredStoreForTesting(null);
  localStorageFull = false;
  __resetGrainDiscoveredMemoryForTesting();
  const fallbackSaved = await saveDiscoveredGrainRecordingsAsync(legacy);
  assert.equal(fallbackSaved, true, 'localStorage fallback persists when Dexie unavailable');
  assert.equal(JSON.parse(store.get(KEY)!).length, 3);

  // Code pins: sync awaits the verified save; banner is actionable;
  // disconnect tombstones against hydration resurrection.
  const svc = readFileSync('src/services/grainService.ts', 'utf8');
  assert.ok(
    svc.includes('await saveDiscoveredGrainRecordingsAsync(mergedList)'),
    'sync success only after verified write'
  );
  assert.ok(svc.includes('دوس Sync تاني'), 'banner tells him the next step');
  assert.ok(!svc.includes("lastError: 'تعذر حفظ التسجيلات على الجهاز (مساحة"), 'old dead-end banner gone');
  assert.ok(svc.includes('dexieSavedAtMs > discoveredClearedAtMs'), 'clear tombstone guard');
  assert.ok(
    svc.includes('NEVER persisted to localStorage, IndexedDB'),
    'transcripts still never persisted anywhere'
  );
  const view = readFileSync('src/components/GrainRecordingsLibraryView.tsx', 'utf8');
  assert.ok(
    view.includes('GRAIN_LIBRARY_CHANGED_EVENT, refreshLocalLibrary'),
    'library refreshes when Dexie hydration lands after paint'
  );

  console.log('grainStorageDexie20261221: all assertions passed');
}

void main();
