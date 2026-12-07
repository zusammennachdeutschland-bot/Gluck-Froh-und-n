import assert from 'node:assert/strict';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __setStorageFailureHookForTests
} from '../services/storageService';

// M12 (review 2026-12-06): the 250 ms debounced writes could resolve as
// "saved" without ever reaching disk — a setItem followed within the window
// by removeItem()/clear() had its pending write cancelled (resolved!) while
// the value was never written, and getItem masked it by returning the
// pending in-memory value. removeItem/clear now flush first.

const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryLocalStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryLocalStorage.delete(k);
  },
  clear: () => {
    memoryLocalStorage.clear();
  },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() {
    return memoryLocalStorage.size;
  }
};
(globalThis as any).window = globalThis;

__setSimulatePrimaryDbForTests(true);

async function runTests() {
  console.log('--- Running Storage Debounce (M12) Tests ---');

  // M12-01: setItem followed by removeItem — the write MUST reach disk
  // before the removal (the setItem promise resolves truthfully).
  const sets: string[] = [];
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'set') sets.push(key);
  });
  const p1 = storage.setItem('m12_k1', { a: 1 });
  await storage.removeItem('m12_k1');
  await p1;
  assert.ok(sets.includes('m12_k1'), 'M12-01: removeItem must flush the pending write first (set op observed)');
  assert.equal(
    await storage.verifyDurableRemoved('m12_k1'),
    true,
    'M12-01: the key is durably removed afterwards'
  );
  console.log('✓ M12-01 setItem + removeItem flushes the write before removing');

  // M12-02: setItem followed by clear() — same guarantee.
  sets.length = 0;
  const p2 = storage.setItem('m12_k2', { b: 2 });
  await storage.clear();
  await p2;
  assert.ok(sets.includes('m12_k2'), 'M12-02: clear() must flush pending writes first (set op observed)');
  assert.equal(
    await storage.verifyDurableRemoved('m12_k2'),
    true,
    'M12-02: the key is durably gone after clear()'
  );
  console.log('✓ M12-02 setItem + clear() flushes the write before clearing');

  // M12-03: same-key coalescing still works — both callers resolve and the
  // newest value wins (the debounce itself is unchanged).
  const pA = storage.setItem('m12_k3', 1);
  const pB = storage.setItem('m12_k3', 2);
  await Promise.all([pA, pB]);
  assert.equal(await storage.getItem('m12_k3'), 2, 'M12-03: coalesced writes resolve with the newest value');
  console.log('✓ M12-03 same-key coalescing still resolves with the newest value');

  // M12-04: read-your-writes still holds during the debounce window.
  const p4 = storage.setItem('m12_k4', { x: 9 });
  assert.deepEqual(await storage.getItem('m12_k4'), { x: 9 }, 'M12-04: getItem returns the pending value before flush');
  await p4;
  assert.deepEqual(await storage.getItem('m12_k4'), { x: 9 }, 'M12-04: the value is still there after the flush');
  console.log('✓ M12-04 read-your-writes preserved during the debounce window');

  __setStorageFailureHookForTests(null);
  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Storage Debounce (M12) Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
