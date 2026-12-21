import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __setStorageFailureHookForTests
} from '../services/storageService';
import {
  addPrunedLessonIds,
  getPrunedLessonIds,
  analyzeLessonCleanup,
  executeLessonCleanup,
  isLessonFullySettled,
  repairFutureAutoLessonTombstones,
  repairFutureAutoLessonTombstonesFromStorage,
  FUTURE_TOMBSTONE_REPAIR_FLAG_KEY,
  FUTURE_TOMBSTONE_REPAIR_REPORT_KEY,
  PRUNED_LESSON_IDS_STORAGE_KEY
} from '../services/lessonCleanupService';
import {
  sanitizeInitialData,
  saveEmergencyBackup,
  restoreEmergencyBackup,
  clearAllLocalDataAndReset,
  EMERGENCY_BACKUP_KEY_PREFIX
} from '../services/dataSanitizer';
import { findMissingStandingLessons } from '../utils/missingStandingLessons';
import { buildRestorePointSnapshot } from '../utils/restorePointUtils';

// Team 40/40 (2026-12-21): data health / cleanup / trash / restore guards.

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
__setSimulatePrimaryDbForTests(true);

async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}
async function withFastFlush<T>(fn: () => Promise<T>): Promise<T> {
  let done = false;
  let result: T | undefined;
  let error: unknown = null;
  const p = fn().then((v) => { result = v; done = true; }).catch((e) => { error = e; done = true; });
  while (!done) {
    try { await storage.flushPendingWrites(); } catch {}
    await new Promise((r) => setTimeout(r, 5));
  }
  await p;
  if (error) throw error;
  return result as T;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  // --- Finding 2: add before hydration must not shrink the stored set.
  await fastSet(PRUNED_LESSON_IDS_STORAGE_KEY, ['l_old_tombstone']);
  addPrunedLessonIds(['l_new_tombstone']);
  await sleep(30);
  await storage.flushPendingWrites();
  await sleep(30);
  await storage.flushPendingWrites();
  const storedTombstones = await storage.getItem<string[]>(PRUNED_LESSON_IDS_STORAGE_KEY);
  assert.ok(storedTombstones?.includes('l_old_tombstone'), '2: stored tombstone survives pre-hydration add');
  assert.ok(storedTombstones?.includes('l_new_tombstone'), '2: new tombstone stored');
  assert.ok(getPrunedLessonIds().has('l_old_tombstone'), '2: hydration unions into memory');
  console.log('✓ 2 pruned-tombstone hydration union');

  // --- Finding 3a: repair aborts when an evidence store fails to read.
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'get' && key === 'dl_recently_deleted') throw new Error('simulated read failure');
  });
  try {
    const aborted = await withFastFlush(() =>
      repairFutureAutoLessonTombstonesFromStorage({ storedLessons: [], todayStr: '2026-12-21', forceRun: true }));
    assert.equal(aborted.aborted, true, '3: repair aborts on evidence-read failure');
    assert.equal(aborted.removedCount, 0, '3: nothing un-tombstoned on abort');
  } finally {
    __setStorageFailureHookForTests(null);
  }
  // --- Finding 3b: cached repair report from another day is not served.
  memoryLocalStorage.set(FUTURE_TOMBSTONE_REPAIR_FLAG_KEY, 'true');
  memoryLocalStorage.set(FUTURE_TOMBSTONE_REPAIR_REPORT_KEY, JSON.stringify({
    repairedAt: 'x', todayStr: '2026-12-20', removedCount: 99, keptCount: 0,
    removedIds: [], keptFutureIds: [], keptDeletedOrCancelledIds: [],
    uncertainReviewIds: [], keptHistoricalIdsCount: 0
  }));
  const rerun = repairFutureAutoLessonTombstones({ storedLessons: [], todayStr: '2026-12-21' });
  assert.equal(rerun.todayStr, '2026-12-21', '3: stale-day cached report re-runs');
  assert.notEqual(rerun.removedCount, 99, '3: cached verdict not reused across days');
  memoryLocalStorage.delete(FUTURE_TOMBSTONE_REPAIR_FLAG_KEY);
  memoryLocalStorage.delete(FUTURE_TOMBSTONE_REPAIR_REPORT_KEY);
  console.log('✓ 3 tombstone repair abort + daily cache');

  // --- Finding 7: numeric purge ids kept; trash buckets validated/deduped.
  const sanitized = sanitizeInitialData({
    dl_recently_deleted: {
      students: [
        { item: { id: 42, name: 'Numeric' }, deletedAt: 'not-a-date' },
        { item: { id: '42', name: 'Dupe' }, deletedAt: '2026-12-01T00:00:00Z' },
        { item: null, deletedAt: '2026-12-01T00:00:00Z' },
        'garbage'
      ],
      groups: 'corrupt',
      lessons: [],
      purgedRecords: [
        { id: 777, type: 'lesson', purgedAt: '2026-12-01T00:00:00Z', updatedAt: 1 },
        { id: '', type: 'lesson' },
        null
      ],
      payments: [{ item: { id: 'p1' }, deletedAt: '2026-12-01T00:00:00Z' }],
      sets: []
    }
  });
  const trash = sanitized['dl_recently_deleted'];
  assert.equal(trash.students.length, 1, '7: trash deduped + invalid dropped');
  assert.equal(trash.students[0].item.id, '42', '7: numeric trash id stringified');
  assert.ok(!Number.isNaN(Date.parse(trash.students[0].deletedAt)), '7: invalid deletedAt normalized');
  assert.deepEqual(trash.groups, [], '7: corrupt bucket becomes empty array');
  assert.equal(trash.purgedRecords.length, 1, '7: only valid purge tombstones kept');
  assert.equal(trash.purgedRecords[0].id, '777', '7: numeric purge id kept + stringified');
  console.log('✓ 7 sanitizer trash validation');

  // --- Findings 4+5: whitelist, empty-collection clear, partial honesty.
  await fastSet('dl_groups', [{ id: 'g1' }]);
  await fastSet('dl_students', [{ id: 's1' }]);
  const saved = await withFastFlush(() => saveEmergencyBackup());
  assert.equal(saved.saved, true, '5: backup saves');
  assert.ok(saved.emptyKeys.includes('dl_lessons'), '5: empty collection recorded');
  // Simulate records appearing after the backup in an empty-at-backup collection.
  await fastSet('dl_lessons', [{ id: 'l_resurrected' }]);
  await fastSet('dl_groups', [{ id: 'gChanged' }]);
  const restored = await withFastFlush(() => restoreEmergencyBackup(saved.timestamp!));
  assert.equal(restored.complete, true, '4: full restore is complete');
  assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'g1' }], '4: groups restored');
  assert.equal(await storage.getItem('dl_lessons'), null, '5: empty-at-backup collection cleared');
  assert.ok(restored.clearedKeys.includes('dl_lessons'), '5: cleared keys reported');

  // Legacy blob naming a non-whitelisted key must not overwrite it.
  await fastSet('dl_pruned_lesson_ids', ['l_keep_me']);
  const legacyTs = '1700000000099';
  memoryLocalStorage.set(`${EMERGENCY_BACKUP_KEY_PREFIX}${legacyTs}`, JSON.stringify({
    dl_groups: [{ id: 'gLegacy' }],
    dl_pruned_lesson_ids: ['l_stale'],
    dl_recently_deleted: { students: [], groups: [], lessons: [], purgedRecords: [] }
  }));
  await fastSet('dl_recently_deleted', {
    students: [], groups: [], lessons: [],
    purgedRecords: [{ id: 'l_deliberate', type: 'lesson', purgedAt: '2026-12-20T00:00:00Z', updatedAt: 2 }]
  });
  const legacy = await withFastFlush(() => restoreEmergencyBackup(legacyTs));
  assert.deepEqual(await storage.getItem('dl_pruned_lesson_ids'), ['l_keep_me'],
    '4: non-whitelisted key never overwritten by backup payload');
  assert.ok(legacy.missingKeys.includes('dl_pruned_lesson_ids'), '4: rejected key reported');
  assert.equal(legacy.complete, false, '4: partial restore is not complete');
  assert.equal(legacy.restored, false, '4: partial restore does not claim restored');
  const trashAfter = await storage.getItem<any>('dl_recently_deleted');
  assert.ok(trashAfter.purgedRecords.some((r: any) => r.id === 'l_deliberate'),
    '4: live purge tombstones survive emergency restore (union)');
  console.log('✓ 4+5 emergency whitelist / empty clear / partial honesty');

  // --- Finding 6: wipe gated on backup.saved.
  await fastSet('dl_groups', [{ id: 'gLive' }]);
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'set' && key.startsWith('dl_emergency_backup_') && key !== 'dl_emergency_backup_index') {
      throw new Error('simulated backup quota');
    }
  });
  try {
    const wipe = await withFastFlush(() => clearAllLocalDataAndReset());
    assert.equal(wipe.wiped, false, '6: wipe aborted when backup failed');
    assert.equal(wipe.backupSaved, false, '6: backup failure reported');
  } finally {
    __setStorageFailureHookForTests(null);
  }
  assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'gLive' }], '6: live data intact after aborted wipe');
  console.log('✓ 6 wipe gated on backup');

  // --- Findings 12+13+14: cleanup revalidation, duplicate ids, settled.
  const ref = new Date(2026, 11, 21, 10, 0, 0);
  const oldLesson: any = {
    id: 'l_old', groupId: 'g1', groupName: 'G', title: 'L', date: '2026-10-01',
    time: '17:00', status: 'completed', paymentStatus: 'paid', amountDue: 100, amountPaid: 100
  };
  const group: any = { id: 'g1', name: 'G', status: 'active', type: 'online', pricePerSession: 100 };
  const student: any = { id: 's1', name: 'S', groupId: 'g1', status: 'active' };

  // 14: studentPayments 'paid' label with due>paid is NOT settled.
  assert.equal(isLessonFullySettled(
    { ...oldLesson, paymentStatus: undefined, amountDue: undefined, amountPaid: undefined,
      studentPayments: { s1: { status: 'paid', amountDue: 100, amountPaid: 40 } } }, [group], []),
    false, '14: paid label does not override due>paid in studentPayments');
  // 14: historical lesson carrying studentPayments is protected from pruning.
  const withSp = { ...oldLesson, id: 'l_sp', studentPayments: { s1: { status: 'paid', amountDue: 100, amountPaid: 100 } } };
  const spAnalysis = analyzeLessonCleanup([withSp], [group], [student], [], [], ref);
  assert.equal(spAnalysis.totalToPrune, 0, '14: studentPayments evidence protected from historical prune');

  // 13: duplicate ids — protected twin protects the id; totals count rows.
  const dupPrunable = { ...oldLesson, id: 'l_dup' };
  const dupProtected = { ...oldLesson, id: 'l_dup', report: { attendanceStatus: 'present' } };
  const dupAnalysis = analyzeLessonCleanup([dupPrunable, dupProtected], [group], [student], [], [], ref);
  assert.equal(dupAnalysis.totalToPrune, 0, '13: protected twin protects duplicate id');
  assert.equal(dupAnalysis.totalRemaining, 2, '13: both duplicate rows remain');
  const dupBoth = analyzeLessonCleanup([dupPrunable, { ...dupPrunable }], [group], [student], [], [], ref);
  assert.equal(dupBoth.totalToPrune, 2, '13: totalToPrune counts rows execution removes');
  assert.equal(dupBoth.historicalEligibleToPrune.length, 1, '13: eligible list deduped by id');
  assert.equal(dupBoth.totalToPrune + dupBoth.totalRemaining, dupBoth.totalLessons, '13: totals add up');

  // 12: stale analysis — lesson gained a report after analysis.
  const staleAnalysis = analyzeLessonCleanup([oldLesson], [group], [student], [], [], ref);
  assert.equal(staleAnalysis.totalToPrune, 1, '12: lesson prunable at analysis time');
  const gainedReport = { ...oldLesson, report: { attendanceStatus: 'present' } };
  const execRes = await withFastFlush(() => executeLessonCleanup([gainedReport], staleAnalysis));
  assert.equal(execRes.prunedCount, 0, '12: execute revalidates current rows, report lesson kept');
  assert.equal(execRes.cleanedLessons.length, 1, '12: kept lesson remains');
  console.log('✓ 12+13+14 cleanup revalidation / duplicates / settled');

  // --- Finding 8: cancelled duplicate + purged slot-encoding id block heal.
  const today = '2026-12-19'; // Saturday
  const standingGroup: any = {
    id: 'g1', name: 'G', status: 'active',
    schedules: [{ day: 'Saturday', time: '17:00' }], scheduleDays: ['Saturday'], scheduleTime: '17:00'
  };
  const slotId = 'l_auto_g1_2026-12-19_1700';
  const deletedScheduled: any = { id: slotId, groupId: 'g1', date: today, time: '17:00', status: 'scheduled', deleted: true };
  const deletedCancelled: any = { id: 'l_other', groupId: 'g1', date: today, time: '17:00', status: 'cancelled', deleted: true };
  assert.equal(
    findMissingStandingLessons([standingGroup], [deletedScheduled, deletedCancelled], { today, horizonDays: 0 }).length,
    0, '8: deleted-cancelled duplicate blocks restore of scheduled duplicate');
  assert.equal(
    findMissingStandingLessons([standingGroup], [], {
      today, horizonDays: 0,
      automaticDeletedIds: new Set([slotId]),
      purgedLessonIds: new Set([`${slotId}__slot_tombstone`])
    }).length,
    0, '8: purged slot-tombstone variant blocks regeneration');
  console.log('✓ 8 standing heal guards');

  // --- Finding 16: restore point omits unprovided optional sections.
  const snap = buildRestorePointSnapshot({
    students: [], groups: [], lessons: [], payments: [], notifications: [],
    certificates: [], profile: null, notificationSettings: {} as any,
    inspirationSettings: {} as any, inspirationMessages: [], todos: [],
    hodStudents: [], hodComplaints: [], hodActionPlans: [], hodVisits: [],
    schoolNotes: [], lernstudioSets: [], financeAccounts: [], financeCategories: [],
    financeTransactions: [], financeRecurring: [], financeInstallments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] }
  });
  assert.ok(!('homeworkAssignments' in snap), '16: unprovided section omitted, not undefined');
  assert.ok(!('prunedLessonIds' in snap), '16: pruned ids omitted when not provided');
  const snapFull = buildRestorePointSnapshot({ ...(snap as any), homeworkAssignments: [] });
  assert.ok('homeworkAssignments' in snapFull, '16: provided empty section kept');
  console.log('✓ 16 restore-point snapshot sections');

  // --- Source pins: DataHealth (1,9,10,11), trash UI (15), smart card (18).
  const dh = readFileSync('src/components/DataHealthCenterModal.tsx', 'utf8');
  assert.ok(dh.includes('recordPurged') && dh.includes('teacher-data-health-cleanup')
    && dh.includes('addPrunedLessonIds(removedLessons'), '1: cleanup leaves purge/pruned/audit tombstones');
  // Pins updated (R33): variant-spelling helpers isLiveActiveRecord/
  // isDeletedRecord + trimId33 id compare are stronger than the exact
  // status/deleted/id checks pinned before — archived/deleted variants
  // are also never purgeable and padded ids still match single-delete.
  assert.ok(dh.includes("isLiveActiveRecord(st) && isOrphan(st.groupId)")
    && dh.includes("!isDeletedRecord(l) && isOrphan(l.groupId) && (!singleItemId")
    && dh.includes("trimId33(st.id) === trimId33(singleItemId)"),
    '9: single delete revalidates orphan/deleted/category');
  assert.ok(dh.indexOf("target === 'attendance'") < dh.indexOf("target === 'sessions'"),
    '10: report stripping runs before lesson deletion (honest breakdown)');
  assert.ok(dh.includes("students.filter(s => isLiveActiveRecord(s))") && dh.includes('profileStudents'),
    '11: archived/deleted excluded from scan + profile counts');
  const trashUi = readFileSync('src/components/RecentlyDeletedModal.tsx', 'utf8');
  assert.ok(trashUi.includes('runTrashAction') && trashUi.includes('validBucket')
    && trashUi.includes('formatDeletedAt'), '15: trash actions guarded, buckets validated, dates safe');
  const smart = readFileSync('src/components/SmartDataCleanupCard.tsx', 'utf8');
  assert.ok(smart.includes('getHistoricalLessons') && smart.includes('fullLessons ?? lessons'),
    '18: smart-cleanup preview uses full storage like execution');
  console.log('✓ 1+9+10+11+15+18 source pins');

  console.log('team40DataHealth20261221: all checks passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
