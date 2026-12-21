import assert from 'node:assert/strict';
import {
  storage,
  __setSimulatePrimaryDbForTests
} from '../services/storageService';
import {
  readAutoBackupSnapshotIndex,
  readAutoBackupSnapshotData,
  listAutoBackupSnapshots,
  deleteAutoBackupSnapshot,
  pruneAutoBackupSnapshotMetas,
  AUTO_BACKUP_MAX_TOTAL_BYTES,
  AUTO_BACKUP_HISTORY_INDEX_KEY,
  autoBackupSnapshotKey
} from '../services/autoBackupSnapshots';

// H1 (review 2026-12-06): automatic daily backups were write-only — up to
// 10 snapshots in ONE JSON string under one key, with no screen, button or
// code path that could ever read them back. Snapshots now live under one
// IndexedDB key EACH; the history key is only a metadata index.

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

/** setItem + immediate flush (the 250 ms debounce would otherwise make seeding slow). */
async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

async function runTests() {
  console.log('--- Running Auto Backup Snapshots (H1) Tests ---');

  // H1-01: the legacy single-blob format migrates on read — each snapshot
  // is split out into its own per-date key and the index becomes metadata-only.
  await fastSet(
    AUTO_BACKUP_HISTORY_INDEX_KEY,
    JSON.stringify([
      { date: '2026-12-01', timestamp: '2026-12-01T08:00:00.000Z', data: '{"version":"2.0.0","groups":[]}' },
      { date: '2026-12-02', timestamp: '2026-12-02T08:00:00.000Z', data: '{"version":"2.0.0","groups":[{"id":"g1"}]}' }
    ])
  );
  const metas = await readAutoBackupSnapshotIndex();
  assert.equal(metas.length, 2, 'H1-01: legacy blob migrates to 2 metadata entries');
  // Team25: the legacy fixture is oldest-first; the index read
  // sorts newest-first (prune/save assume it), so 12-02 leads.
  assert.equal(metas[0].date, '2026-12-02', 'H1-01: newest-first order kept');
  assert.ok(metas[0].byteSize > 0, 'H1-01: byteSize computed from the payload');
  assert.equal(
    await readAutoBackupSnapshotData('2026-12-01'),
    '{"version":"2.0.0","groups":[]}',
    'H1-01: the 2026-12-01 snapshot is readable from its own key after migration'
  );
  assert.equal(
    await readAutoBackupSnapshotData('2026-12-02'),
    '{"version":"2.0.0","groups":[{"id":"g1"}]}',
    'H1-01: the 2026-12-02 snapshot is readable from its own key after migration'
  );
  const indexRaw = await storage.getItem<string>(AUTO_BACKUP_HISTORY_INDEX_KEY);
  assert.ok(typeof indexRaw === 'string' && !indexRaw.includes('"data"'), 'H1-01: the index is metadata-only after migration (no payloads in it)');
  console.log('✓ H1-01 legacy single-blob migration splits snapshots into per-date keys');

  // H1-02: metadata pruning — count cap and size cap.
  const many = Array.from({ length: 11 }, (_, i) => ({
    date: `2026-11-${String(i + 1).padStart(2, '0')}`,
    timestamp: `2026-11-${String(i + 1).padStart(2, '0')}T08:00:00.000Z`,
    byteSize: 100
  }));
  const keptByCount = pruneAutoBackupSnapshotMetas(many, 10);
  assert.equal(keptByCount.length, 10, 'H1-02: count cap keeps 10');
  // Team25: fixture is oldest-first; sorted newest-first the
  // count cap drops 2026-11-01 (oldest), keeping 11-11..11-02.
  assert.equal(keptByCount[0].date, '2026-11-11', 'H1-02: newest snapshot kept');
  assert.equal(keptByCount[9].date, '2026-11-02', 'H1-02: the oldest snapshot drops first');
  const big = [
    { date: '2026-12-02', timestamp: '2026-12-02T08:00:00.000Z', byteSize: 15 * 1024 * 1024 },
    { date: '2026-12-01', timestamp: '2026-12-01T08:00:00.000Z', byteSize: 15 * 1024 * 1024 }
  ];
  const keptBySize = pruneAutoBackupSnapshotMetas(big, 10, AUTO_BACKUP_MAX_TOTAL_BYTES);
  assert.equal(keptBySize.length, 1, 'H1-02: 20 MB total cap drops the older snapshot');
  assert.equal(keptBySize[0].date, '2026-12-02', 'H1-02: the newest snapshot survives the size cap');
  console.log('✓ H1-02 metadata pruning enforces count and size caps');

  // H1-03: deleting one snapshot removes its data key and its index entry.
  await deleteAutoBackupSnapshot('2026-12-02');
  assert.equal(await readAutoBackupSnapshotData('2026-12-02'), null, 'H1-03: deleted snapshot data is gone');
  assert.equal(
    await readAutoBackupSnapshotData('2026-12-01'),
    '{"version":"2.0.0","groups":[]}',
    'H1-03: deleting one snapshot leaves the other untouched'
  );
  const remaining = await listAutoBackupSnapshots();
  assert.deepEqual(
    remaining.map((m) => m.date),
    ['2026-12-01'],
    'H1-03: the index no longer lists the deleted snapshot'
  );
  console.log('✓ H1-03 delete removes one snapshot without touching the others');

  // H1-04: a corrupt index never throws — it reads as "no snapshots".
  await fastSet(AUTO_BACKUP_HISTORY_INDEX_KEY, '{not json');
  assert.deepEqual(await readAutoBackupSnapshotIndex(), [], 'H1-04: corrupt index reads as empty');
  console.log('✓ H1-04 corrupt index fails safe to an empty list');

  // H1-05: per-key isolation — one unreadable snapshot key costs only that
  // snapshot (the old single blob lost all 10 on one corrupt write).
  await fastSet(
    AUTO_BACKUP_HISTORY_INDEX_KEY,
    JSON.stringify([
      { date: '2026-12-03', timestamp: '2026-12-03T08:00:00.000Z', byteSize: 20 },
      { date: '2026-12-04', timestamp: '2026-12-04T08:00:00.000Z', byteSize: 20 }
    ])
  );
  await fastSet(autoBackupSnapshotKey('2026-12-03'), '{"version":"2.0.0","groups":[]}');
  await fastSet(autoBackupSnapshotKey('2026-12-04'), 'garbage-not-a-backup');
  assert.equal(
    await readAutoBackupSnapshotData('2026-12-03'),
    '{"version":"2.0.0","groups":[]}',
    'H1-05: a corrupt sibling snapshot does not take the good one down'
  );
  // Team25: the corrupt payload stays in the index (accounting)
  // but no longer LISTS as a restorable snapshot.
  assert.deepEqual(
    (await readAutoBackupSnapshotIndex()).map((m) => m.date).sort(),
    ['2026-12-03', '2026-12-04'],
    'H1-05: the index still records both snapshots'
  );
  assert.deepEqual(
    (await listAutoBackupSnapshots()).map((m) => m.date),
    ['2026-12-03'],
    'H1-05: only the usable snapshot lists as restorable'
  );
  console.log('✓ H1-05 per-key storage isolates a corrupt snapshot from the rest');

  __setSimulatePrimaryDbForTests(false);
  console.log('✅ All Auto Backup Snapshots (H1) Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
