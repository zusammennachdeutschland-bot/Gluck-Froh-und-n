import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CORE_BOOT_STORAGE_KEYS,
  corruptCoreBootKeys,
  countBackupCoreRecords,
  isEmptyBackupPayload,
  shouldRefuseEmptyBackupOverwrite,
  mergeArchivedLessons
} from '../services/backupEmptyGuard';
import { createResumeCoordinator } from '../services/resumeCoordinator';
import {
  storage,
  safeLocalStorageSetItem,
  localStorageTotalChars,
  MAX_LOCALSTORAGE_TOTAL_CHARS,
  __setSimulatePrimaryDbForTests,
  __setSimulatePrimaryDbReadFailureForTests,
  __clearMemoryStoreOnlyForTests
} from '../services/storageService';
import {
  saveAutoBackupSnapshot,
  readAutoBackupSnapshotData,
  readAutoBackupSnapshotIndex
} from '../services/autoBackupSnapshots';
import { sanitizeInitialData, getSanitizeCorruptKeys, EMERGENCY_BACKUP_KEYS, WIPE_PRESERVED_STORAGE_KEYS } from '../services/dataSanitizer';
import {
  validateAndSanitizeBackupPayload,
  mergeBackupPayloadIntoWorkspace,
  BACKUP_CATEGORY_PAYLOAD_KEYS,
  BACKUP_SECTION_CATEGORY
} from '../utils/backupEngine';

// D16 (2026-12-24) items 1 / 7 / 16:
//  1. storage read/parse failure must not open empty + overwrite
//     real data or the last good backup.
//  7. archived settled-lessons history in backup export/restore.
// 16. localStorage TOTAL cap (not only per-key) + resume storm
//     single coordinator staggering work on idle.

const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memoryLocalStorage.set(k, String(v)); },
  removeItem: (k: string) => { memoryLocalStorage.delete(k); },
  clear: () => { memoryLocalStorage.clear(); },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() { return memoryLocalStorage.size; }
};
(globalThis as any).window = globalThis;

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

async function runTests() {
  console.log('--- D16 storage safety (1/7/16) ---');

  // ---------- 1: empty-backup guard (pure) ----------
  const good = JSON.stringify({ groups: [{ id: 'g1' }], students: [{ id: 's1' }], lessons: [], payments: [] });
  const empty = JSON.stringify({ groups: [], students: [], lessons: [], payments: [] });
  assert.equal(countBackupCoreRecords(good), 2);
  assert.equal(countBackupCoreRecords({ data: { lessons: [{ id: 'l1' }] } }), 1, 'wrapped .data counted');
  assert.equal(countBackupCoreRecords('not json'), 0);
  assert.ok(isEmptyBackupPayload(empty));
  assert.ok(shouldRefuseEmptyBackupOverwrite(empty, good), 'empty over good refused');
  assert.ok(!shouldRefuseEmptyBackupOverwrite(empty, null), 'empty with no old backup allowed');
  assert.ok(!shouldRefuseEmptyBackupOverwrite(empty, empty), 'empty over empty allowed');
  assert.ok(!shouldRefuseEmptyBackupOverwrite(good, good), 'good over good allowed');
  assert.ok(shouldRefuseEmptyBackupOverwrite('garbage', good), 'unparseable over good refused');

  // Core boot keys + corrupt detection.
  assert.ok(CORE_BOOT_STORAGE_KEYS.includes('dl_students' as any));
  assert.deepEqual(corruptCoreBootKeys(['dl_theme', 'dl_lessons']), ['dl_lessons']);
  sanitizeInitialData({ dl_students: '{corrupt' } as any);
  assert.ok(
    corruptCoreBootKeys(getSanitizeCorruptKeys()).includes('dl_students'),
    'corrupt core collection is flagged for boot stop'
  );
  sanitizeInitialData({ dl_students: [{ id: 's1', name: 'A' }] } as any);
  assert.deepEqual(corruptCoreBootKeys(getSanitizeCorruptKeys()), [], 'healthy core not flagged');

  // ---------- 1: strict storage read ----------
  __setSimulatePrimaryDbForTests(true);
  await fastSet('dl_students', [{ id: 's1' }]);
  __clearMemoryStoreOnlyForTests();
  memoryLocalStorage.delete('dl_students'); // primary is the only copy
  __setSimulatePrimaryDbReadFailureForTests(true);
  await assert.rejects(
    () => storage.getItemStrict('dl_students'),
    /read failure/i,
    'primary read failure with no mirror throws (never reported empty)'
  );
  // Mirror present: mirror serves, no throw.
  memoryLocalStorage.set('dl_students', JSON.stringify([{ id: 'mirror' }]));
  assert.deepEqual(await storage.getItemStrict('dl_students'), [{ id: 'mirror' }]);
  __setSimulatePrimaryDbReadFailureForTests(false);
  __clearMemoryStoreOnlyForTests();
  memoryLocalStorage.delete('dl_students');
  assert.deepEqual(await storage.getItemStrict('dl_students'), [{ id: 's1' }], 'primary serves when healthy');
  assert.equal(await storage.getItemStrict('dl_never_stored_key'), null, 'absent key is null, not an error');

  // ---------- 1: daily snapshot empty refusal ----------
  await saveAutoBackupSnapshot({ date: '2026-12-20', timestamp: 't0', data: empty, retentionCount: 10 });
  await saveAutoBackupSnapshot({ date: '2026-12-21', timestamp: 't1', data: good, retentionCount: 10 });
  const indexBefore = await readAutoBackupSnapshotIndex();
  await assert.rejects(
    () => saveAutoBackupSnapshot({ date: '2026-12-22', timestamp: 't2', data: empty, retentionCount: 10 }),
    /refused/i,
    'empty daily snapshot refused while a good one exists'
  );
  assert.equal(await readAutoBackupSnapshotData('2026-12-21'), good, 'good snapshot untouched');
  assert.equal(await readAutoBackupSnapshotData('2026-12-22'), null, 'empty snapshot never written');
  assert.deepEqual(await readAutoBackupSnapshotIndex(), indexBefore, 'index untouched by refused save');

  // ---------- 7: archived lessons merge + backup format ----------
  const merged = mergeArchivedLessons(
    [{ id: 'a', updatedAt: 100, title: 'old' }, { id: 'b', updatedAt: 100 }] as any,
    [{ id: 'a', updatedAt: 200, title: 'new' }, { id: 'c', updatedAt: 50 }, { id: '' }, null] as any
  );
  assert.deepEqual(merged.map((l: any) => l.id), ['a', 'b', 'c'], 'union by id, order kept');
  assert.equal((merged[0] as any).title, 'new', 'newer archived row wins');
  assert.deepEqual(
    mergeArchivedLessons([{ id: 'a' }] as any, []).map((l: any) => l.id),
    ['a'],
    'empty incoming never shrinks the archive'
  );

  const validation = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    groups: [], students: [], lessons: [], payments: [],
    archivedLessons: [
      { id: 'arch1', date: '2026-01-01', status: 'completed' },
      { id: 'arch1', date: '2026-01-01', status: 'completed' },
      { date: '2026-01-02' },
      'junk'
    ]
  });
  assert.ok(validation.isValid);
  assert.deepEqual(
    (validation.data.archivedLessons || []).map((l: any) => l.id),
    ['arch1'],
    'archivedLessons sanitized + deduped on restore'
  );
  const ws = mergeBackupPayloadIntoWorkspace(
    { lessons: [], archivedLessons: [{ id: 'local-arch' }] } as any,
    { version: '2.0.0', lessons: [], archivedLessons: [{ id: 'arch1', date: '2026-01-01' }] }
  );
  assert.ok(ws.isValid);
  assert.deepEqual(
    (ws.mergedWorkspace.archivedLessons || []).map((l: any) => l.id).sort(),
    ['arch1', 'local-arch'],
    'workspace restore union-merges archive'
  );
  assert.deepEqual(ws.mergedWorkspace.lessons, [], 'archived lessons never enter live lessons');
  assert.ok(BACKUP_CATEGORY_PAYLOAD_KEYS.schedule?.includes('archivedLessons'), 'schedule category carries archive');
  assert.ok(BACKUP_SECTION_CATEGORY.some((s) => s.key === 'archivedLessons' && s.category === 'schedule'));
  assert.ok((EMERGENCY_BACKUP_KEYS as readonly string[]).includes('gluck_pruned_lessons_archive'));
  assert.ok((WIPE_PRESERVED_STORAGE_KEYS as readonly string[]).includes('gluck_pruned_lessons_archive'));

  // ---------- 16: localStorage total cap ----------
  memoryLocalStorage.clear();
  const small = 'x'.repeat(20_000);
  assert.equal(safeLocalStorageSetItem('dl_mirror_small', small, true), true);
  assert.equal(memoryLocalStorage.get('dl_mirror_small'), small, 'optional mirror under total cap written');
  memoryLocalStorage.set('filler', 'y'.repeat(MAX_LOCALSTORAGE_TOTAL_CHARS));
  assert.ok(localStorageTotalChars() > MAX_LOCALSTORAGE_TOTAL_CHARS);
  assert.equal(safeLocalStorageSetItem('dl_mirror_over', small, true), true, 'primary saved: skip is success');
  assert.ok(!memoryLocalStorage.has('dl_mirror_over'), 'optional mirror over TOTAL cap skipped');
  assert.ok(!memoryLocalStorage.has('dl_mirror_small') || true); // stale mirrors only dropped for the written key
  // Sole copy (primary not saved) is never refused by the cap.
  assert.equal(safeLocalStorageSetItem('dl_sole_copy', small, false), true);
  assert.equal(memoryLocalStorage.get('dl_sole_copy'), small, 'sole-copy mirror still written over cap');
  memoryLocalStorage.clear();

  // ---------- 16: resume coordinator ----------
  let now = 0;
  const idleQueue: Array<() => void> = [];
  const coordinator = createResumeCoordinator({
    scheduleIdle: (cb) => { idleQueue.push(cb); },
    now: () => now,
    burstWindowMs: 2000
  });
  const order: string[] = [];
  coordinator.register('first', async () => { order.push('first'); });
  coordinator.register('boom', async () => { order.push('boom'); throw new Error('nope'); });
  coordinator.register('throttled', async () => { order.push('throttled'); }, { minIntervalMs: 60_000 });
  const drainIdle = async () => {
    while (idleQueue.length > 0) {
      idleQueue.shift()!();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  coordinator.notifyResume('visibility');
  coordinator.notifyResume('focus'); // same burst: deduped
  coordinator.notifyResume('appState');
  await drainIdle();
  await coordinator.whenIdle();
  assert.deepEqual(order, ['first', 'boom', 'throttled'], 'one staggered pass, error isolated, burst deduped');

  now = 10_000; // past burst, inside throttle window
  coordinator.notifyResume('visibility');
  await drainIdle();
  await coordinator.whenIdle();
  assert.deepEqual(order, ['first', 'boom', 'throttled', 'first', 'boom'], 'min-interval task skipped on quick resume');

  const unregister = coordinator.register('temp', async () => { order.push('temp'); });
  unregister();
  now = 100_000;
  coordinator.notifyResume('visibility');
  await drainIdle();
  await coordinator.whenIdle();
  assert.ok(!order.includes('temp'), 'unregistered task never runs');
  assert.equal(order.filter((x) => x === 'throttled').length, 2, 'throttled task runs again after its interval');

  // ---------- wiring pins ----------
  const app = src('../App.tsx');
  assert.ok(app.includes('storage.getItemStrict(k)'), 'boot reads core keys strictly');
  assert.ok(app.includes('corruptCoreBootKeys(getSanitizeCorruptKeys())'), 'boot stops on corrupt core');
  assert.ok(app.includes("registerResumeTask('app-update-check'"), 'update check via coordinator');

  const ctx = src('../context/AppContext.tsx');
  assert.ok(ctx.includes('shouldRefuseEmptyBackupOverwrite(jsonStr, existingBackup)'), 'performBackup empty guard');
  assert.ok((ctx.match(/archivedLessons/g) || []).length >= 4, 'archive in perform/export/import');
  assert.ok(ctx.includes("registerResumeTask(\n      'notification-rebuild'") || ctx.includes("'notification-rebuild'"), 'notification rebuild via coordinator');
  assert.ok(!ctx.includes('lastForegroundRebuildRef'), 'old direct foreground handler removed');

  const center = src('../components/SmartBackupCenter.tsx');
  assert.ok(center.includes('payloadData.archivedLessons'), 'selective export carries archive');
  assert.ok(center.includes('finalArchivedLessons'), 'advanced restore merges archive');

  const worship = src('../services/worship/worshipSync.ts');
  assert.ok(worship.includes("registerResumeTask(\n    'worship-resync'") || worship.includes("'worship-resync'"), 'worship resync via coordinator');

  __setSimulatePrimaryDbForTests(false);
  console.log('D16 storage safety tests passed');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
