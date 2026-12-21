// Fourth-pass review 2026-12-07 — regression/pin tests for worker W2:
// F1 (Full backups omit homework), F7 (restores skip sections),
// F8 (registry quota fallback), F9 (filename collisions),
// F19 (auto-snapshot delete order), F20 (stale redownload).
//
// Run: ./node_modules/.bin/tsx src/tests/fourthPassW2Backup.test.ts
import assert from 'node:assert/strict';
import { formatLocalTimeCompact } from '../utils/timeUtils';
import {
  isBackupPayloadCompleteForCategories,
  listSkippedBackupSections,
  ALL_BACKUP_CATEGORIES,
  type BackupCategory
} from '../utils/backupEngine';
import { buildRestorePointSnapshot } from '../utils/restorePointUtils';
import {
  storage,
  __setSimulatePrimaryDbForTests,
  __setSimulatePrimaryDbWriteFailureForTests,
  __setStorageFailureHookForTests
} from '../services/storageService';
import {
  readAutoBackupSnapshotIndex,
  readAutoBackupSnapshotData,
  deleteAutoBackupSnapshot,
  AUTO_BACKUP_HISTORY_INDEX_KEY,
  autoBackupSnapshotKey
} from '../services/autoBackupSnapshots';
import {
  saveDownloadedFilesRegistry,
  getDownloadedFilesRegistry,
  redownloadRegisteredFile,
  type DownloadedFileRecord
} from '../services/downloadedFilesService';

// --- Mocks (same pattern as autoBackupSnapshots.test.ts / downloadedFiles.test.ts) ---

// Quota-limited localStorage: setItem throws a QuotaExceededError once
// the value exceeds quotaLimitBytes (Infinity = no quota). The backing
// store is reachable directly so tests can seed values that bypass quota.
const lsStore: Record<string, string> = {};
let quotaLimitBytes = Infinity;
(globalThis as any).localStorage = {
  getItem: (k: string) => (k in lsStore ? lsStore[k] : null),
  setItem: (k: string, v: string) => {
    const s = String(v);
    if (s.length > quotaLimitBytes) {
      const e: any = new Error('QuotaExceededError: storage quota exceeded');
      e.name = 'QuotaExceededError';
      throw e;
    }
    lsStore[k] = s;
  },
  removeItem: (k: string) => {
    delete lsStore[k];
  },
  clear: () => {
    for (const k of Object.keys(lsStore)) delete lsStore[k];
  },
  key: (i: number) => Object.keys(lsStore)[i] ?? null,
  get length() {
    return Object.keys(lsStore).length;
  }
};

// Minimal window/CustomEvent so the registry's broadcast event can be captured.
const capturedEvents: any[] = [];
(globalThis as any).CustomEvent = class {
  type: string;
  detail: any;
  constructor(type: string, init?: any) {
    this.type = type;
    this.detail = init?.detail;
  }
};
(globalThis as any).window = {
  dispatchEvent: (e: any) => {
    capturedEvents.push(e);
    return true;
  },
  addEventListener: () => {}
};

__setSimulatePrimaryDbForTests(true);

/** setItem + immediate flush (the 250 ms debounce would otherwise make seeding slow). */
async function fastSet(key: string, value: unknown): Promise<void> {
  const p = storage.setItem(key, value);
  await storage.flushPendingWrites();
  await p;
}

const REGISTRY_KEY = 'gluck_downloaded_files_registry_v1';

function makeRegistryRecord(i: number, previewChars: number): DownloadedFileRecord {
  return {
    id: `file_${i}`,
    title: `File ${i}`,
    fileName: `file_${i}.png`,
    category: 'certificates',
    subFolder: 'Certificates',
    fullStoragePath: `Gluck_Lernstudio/Certificates/file_${i}.png`,
    actionType: 'download_pdf',
    format: 'png',
    createdAt: '2026-12-07T10:00:00.000Z',
    dateStr: '2026-12-07',
    previewDataUrl: previewChars > 0 ? 'data:image/png;base64,' + 'A'.repeat(previewChars) : undefined,
    fileSizeBytes: 1000
  };
}

async function runTests() {
  console.log('--- Running Fourth-Pass W2 Backup Tests (F1/F7/F8/F9/F19/F20) ---');

  // --- F9: formatLocalTimeCompact ---
  assert.match(formatLocalTimeCompact(), /^\d{6}$/, 'F9: compact time must be 6 digits');
  assert.equal(
    formatLocalTimeCompact(new Date(2026, 11, 7, 9, 5, 3)),
    '090503',
    'F9: fixed date must format as HHmmss'
  );
  assert.equal(
    formatLocalTimeCompact(new Date(2026, 11, 7, 23, 59, 59)),
    '235959',
    'F9: late-night time must format as HHmmss'
  );
  console.log('✅ F9: formatLocalTimeCompact');

  // --- F1: isBackupPayloadCompleteForCategories ---
  const partialHomework = { students: [], homeworkAssignments: [{ id: 'a1' }] };
  assert.equal(
    isBackupPayloadCompleteForCategories(partialHomework, ['homework']),
    false,
    'S8-39: a category is complete only when EVERY section key is present'
  );
  assert.equal(
    isBackupPayloadCompleteForCategories({ students: [] }, ['homework']),
    false,
    'F1: homework category with none of its keys present is empty, not complete'
  );
  const fullHomework = {
    students: [],
    homeworkAssignments: [{ id: 'a1' }],
    homeworkSubmissions: [{ id: 's1' }]
  };
  assert.equal(
    isBackupPayloadCompleteForCategories(fullHomework, ['homework']),
    true,
    'F1: homework category with both keys is complete'
  );
  assert.equal(
    isBackupPayloadCompleteForCategories({}, ['attendance', 'exams']),
    true,
    'F1: stats-only categories with no payload keys are ignored, not "incomplete"'
  );
  console.log('✅ F1: isBackupPayloadCompleteForCategories');

  // --- F7: listSkippedBackupSections ---
  const filePayload = {
    data: {
      students: [{ id: 's1' }],
      homeworkAssignments: [{ id: 'a1' }],
      zoomMeetingRecords: [{ id: 'z1' }]
    }
  };
  const skipped = listSkippedBackupSections(filePayload, ['students']);
  assert.ok(skipped.includes('Homework assignments'), 'F7: unselected homework section must be listed');
  assert.ok(skipped.includes('Zoom meeting records'), 'F7: unselected Zoom section must be listed');
  assert.ok(!skipped.includes('Students'), 'F7: selected students section must not be listed');
  const allCategories = ALL_BACKUP_CATEGORIES.map((c) => c.id) as BackupCategory[];
  assert.deepEqual(
    listSkippedBackupSections(filePayload, allCategories),
    [],
    'F7: nothing is skipped when every category is selected'
  );
  console.log('✅ F7: listSkippedBackupSections');

  // --- F7: restore point carries the full BackupData field set ---
  const rp = buildRestorePointSnapshot({
    students: [],
    groups: [],
    lessons: [],
    payments: [],
    notifications: [],
    certificates: [],
    profile: null,
    notificationSettings: {},
    inspirationSettings: {},
    inspirationMessages: [],
    todos: [],
    hodStudents: [],
    hodComplaints: [],
    hodActionPlans: [],
    hodVisits: [],
    schoolNotes: [],
    lernstudioSets: [],
    financeAccounts: [],
    financeCategories: [],
    financeTransactions: [],
    financeRecurring: [],
    financeInstallments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
    homeworkAssignments: [{ id: 'a1' }],
    homeworkSubmissions: [{ id: 's1' }],
    financeNotifications: [{ id: 'n1' }],
    zoomMeetingRecords: [{ id: 'z1' }],
    zoomMeetingHistory: [{ id: 'h1' }],
    grainRecordingMatches: [{ id: 'g1' }],
    groupWeeklySessions: [{ id: 'w1' }],
    grainGroupLearningRecords: [{ id: 'l1' }],
    dismissedDashboardLessons: ['lesson-1'],
    prunedLessonIds: ['lesson-2'],
    customAiBackgrounds: [{ id: 'b1' }],
    theme: 'dark',
    accentColor: '#ff0000',
    reportLanguage: 'en',
    mobileBottomNavOrder: ['nav-1'],
    sidebarNavOrder: ['nav-2'],
    activeLessonSessionState: { session: { lessonId: 'lesson-1' }, updatedAt: 123 }
  } as any);
  assert.equal(rp.homeworkAssignments?.length, 1, 'F7: restore point must carry homework assignments');
  assert.equal(rp.homeworkSubmissions?.length, 1, 'F7: restore point must carry homework submissions');
  assert.equal(rp.financeNotifications?.length, 1, 'F7: restore point must carry finance notifications');
  assert.equal(rp.zoomMeetingRecords?.length, 1, 'F7: restore point must carry Zoom records');
  assert.equal(rp.grainGroupLearningRecords?.length, 1, 'F7: restore point must carry Grain learning records');
  assert.deepEqual(rp.dismissedDashboardLessons, ['lesson-1'], 'F7: restore point must carry dismissed lessons');
  assert.deepEqual(rp.prunedLessonIds, ['lesson-2'], 'F7: restore point must carry pruned lesson ids');
  assert.equal(rp.theme, 'dark', 'F7: restore point must carry theme');
  assert.equal(rp.accentColor, '#ff0000', 'F7: restore point must carry accent color');
  assert.equal(rp.reportLanguage, 'en', 'F7: restore point must carry report language');
  assert.deepEqual(rp.sidebarNavOrder, ['nav-2'], 'F7: restore point must carry sidebar nav order');
  assert.equal(rp.activeLessonSessionState?.updatedAt, 123, 'F7: restore point must carry active session state');
  console.log('✅ F7: buildRestorePointSnapshot carries the new sections');

  // --- F19: deleteAutoBackupSnapshot ---
  const meta1 = { date: '2026-12-01', timestamp: '2026-12-01T08:00:00.000Z', byteSize: 6 };
  const meta2 = { date: '2026-12-02', timestamp: '2026-12-02T08:00:00.000Z', byteSize: 6 };
  async function seedTwoSnapshots() {
    quotaLimitBytes = Infinity;
    await fastSet(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify([meta1, meta2]));
    await fastSet(autoBackupSnapshotKey('2026-12-01'), 'DATA-1');
    await fastSet(autoBackupSnapshotKey('2026-12-02'), 'DATA-2');
  }

  // F19-1: happy path — index rewritten first, then the data key is gone.
  await seedTwoSnapshots();
  await deleteAutoBackupSnapshot('2026-12-01');
  assert.deepEqual(
    (await readAutoBackupSnapshotIndex()).map((m) => m.date),
    ['2026-12-02'],
    'F19: index must drop the deleted date'
  );
  assert.equal(await readAutoBackupSnapshotData('2026-12-01'), null, 'F19: data key must be gone');
  assert.equal(await readAutoBackupSnapshotData('2026-12-02'), 'DATA-2', 'F19: the other snapshot must survive');
  console.log('✅ F19: happy-path delete');

  // F19-2: corrupt index refuses the delete — nothing is rewritten or removed.
  await seedTwoSnapshots();
  await fastSet(AUTO_BACKUP_HISTORY_INDEX_KEY, 'not-json{{{');
  let threw = false;
  try {
    await deleteAutoBackupSnapshot('2026-12-01');
  } catch {
    threw = true;
  }
  assert.equal(threw, true, 'F19: delete with a corrupt index must throw');
  assert.equal(
    await storage.getItem(AUTO_BACKUP_HISTORY_INDEX_KEY),
    'not-json{{{',
    'F19: corrupt index raw value must be unchanged (never rewritten as [])'
  );
  assert.equal(await readAutoBackupSnapshotData('2026-12-01'), 'DATA-1', 'F19: data must survive a refused delete');
  console.log('✅ F19: corrupt index refuses the delete');

  // F19-3: index-write failure leaves the data intact and the snapshot listed.
  await seedTwoSnapshots();
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'set' && key === AUTO_BACKUP_HISTORY_INDEX_KEY) {
      throw new Error('Simulated index write failure');
    }
  });
  threw = false;
  try {
    await deleteAutoBackupSnapshot('2026-12-01');
  } catch {
    threw = true;
  }
  __setStorageFailureHookForTests(null);
  assert.equal(threw, true, 'F19: index-write failure must surface');
  assert.deepEqual(
    (await readAutoBackupSnapshotIndex()).map((m) => m.date),
    ['2026-12-02', '2026-12-01'],
    'F19: index must be unchanged after a failed index write'
  );
  assert.equal(await readAutoBackupSnapshotData('2026-12-01'), 'DATA-1', 'F19: data must survive a failed index write');
  console.log('✅ F19: index-write failure leaves data intact');

  // F19-4: data-remove failure restores the index entry, then surfaces.
  await seedTwoSnapshots();
  __setStorageFailureHookForTests((op, key) => {
    if (op === 'remove' && key === autoBackupSnapshotKey('2026-12-01')) {
      throw new Error('Simulated data remove failure');
    }
  });
  threw = false;
  try {
    await deleteAutoBackupSnapshot('2026-12-01');
  } catch {
    threw = true;
  }
  __setStorageFailureHookForTests(null);
  assert.equal(threw, true, 'F19: data-remove failure must surface');
  assert.deepEqual(
    (await readAutoBackupSnapshotIndex()).map((m) => m.date),
    ['2026-12-02', '2026-12-01'],
    'F19: index entry must be restored after a failed data remove'
  );
  assert.equal(await readAutoBackupSnapshotData('2026-12-01'), 'DATA-1', 'F19: data must survive a failed data remove');
  console.log('✅ F19: data-remove failure restores the index');

  // --- F8: registry quota fallback ---
  // 350 records with 1 KB previews each: the full registry (~450 KB)
  // exceeds a tight quota, the preview-stripped registry (~105 KB) fits.
  const records350 = Array.from({ length: 350 }, (_, i) => makeRegistryRecord(i, 1024));
  const stripped350Len = JSON.stringify(records350.map((r) => ({ ...r, previewDataUrl: undefined }))).length;
  const stripped150Len = JSON.stringify(
    records350.slice(0, 150).map((r) => ({ ...r, previewDataUrl: undefined }))
  ).length;
  assert.ok(stripped350Len > stripped150Len, 'test setup: 350 stripped records must be larger than 150');
  const fullLen = JSON.stringify(records350).length;
  assert.ok(fullLen > stripped350Len, 'test setup: previews must add bulk');

  // Team 2 (2026-12-21): with IndexedDB working, a full localStorage
  // no longer truncates the registry at all — previews survive and no
  // localStorage mirror is written. The F8 ladder below now pins the
  // fallback for when IndexedDB itself fails.
  quotaLimitBytes = stripped350Len + 10_000;
  const idbSave = await saveDownloadedFilesRegistry(records350);
  assert.equal(idbSave.saved, true, 'Team2: registry saves to IndexedDB despite full localStorage');
  assert.equal(idbSave.quotaDroppedCount, 0, 'Team2: nothing dropped when IndexedDB works');
  assert.ok(
    getDownloadedFilesRegistry().every((r) => r.previewDataUrl !== undefined),
    'Team2: previews survive (no localStorage mirror to strip for)'
  );
  assert.equal(lsStore['gluck_downloaded_files_registry_v1'], undefined,
    'Team2: no localStorage mirror written');
  __setSimulatePrimaryDbWriteFailureForTests(true);

  // F8-1: strip previews FIRST — all 350 entries survive, nothing dropped.
  assert.ok(quotaLimitBytes < fullLen, 'test setup: quota must reject the full registry');
  capturedEvents.length = 0;
  const keepAll = await saveDownloadedFilesRegistry(records350);
  assert.equal(keepAll.saved, true, 'F8: registry must still save after stripping previews');
  assert.equal(keepAll.quotaDroppedCount, 0, 'F8: preview-strip-first must drop 0 entries');
  const keepAllEvent = capturedEvents.find((e) => e.type === 'gluck_downloaded_files_updated');
  assert.ok(keepAllEvent, 'F8: registry save must broadcast the update event');
  assert.equal(keepAllEvent.detail.quotaDroppedCount, 0, 'F8: event must report 0 quota-dropped entries');
  const keptRegistry = getDownloadedFilesRegistry();
  assert.equal(keptRegistry.length, 350, 'F8: all 350 entries must survive the quota fallback');
  assert.ok(
    keptRegistry.every((r) => r.previewDataUrl === undefined),
    'F8: surviving entries must have their previews stripped'
  );
  console.log('✅ F8: preview-strip-first keeps all 350 entries');

  // F8-2: only when stripping is not enough, evict oldest — and report the exact count.
  quotaLimitBytes = Math.floor((stripped150Len + stripped350Len) / 2);
  capturedEvents.length = 0;
  const evicted = await saveDownloadedFilesRegistry(records350);
  assert.equal(evicted.saved, true, 'F8: registry must still save after eviction');
  assert.equal(evicted.quotaDroppedCount, 200, 'F8: eviction must drop exactly 350 - 150 = 200 oldest entries');
  const evictEvent = capturedEvents.find((e) => e.type === 'gluck_downloaded_files_updated');
  assert.ok(evictEvent, 'F8: evicting save must broadcast the update event');
  assert.equal(evictEvent.detail.quotaDroppedCount, 200, 'F8: event must report the 200 dropped entries');
  const evictedRegistry = getDownloadedFilesRegistry();
  assert.equal(evictedRegistry.length, 150, 'F8: evicted registry must keep the newest 150 entries');
  assert.equal(evictedRegistry[0].id, 'file_0', 'F8: evicted registry must keep the newest entries first');
  assert.equal(evictedRegistry[149].id, 'file_149', 'F8: evicted registry must end at the 150th newest entry');
  console.log('✅ F8: eviction drops exactly 200 oldest and reports the count');

  __setSimulatePrimaryDbWriteFailureForTests(false);

  // --- F20: redownload of a gone file reports stale ---
  quotaLimitBytes = Infinity;
  const staleRecord: DownloadedFileRecord = {
    id: 'file_stale',
    title: 'Gone file',
    fileName: 'gone.pdf',
    category: 'worksheets',
    subFolder: 'Worksheets',
    fullStoragePath: 'Gluck_Lernstudio/Worksheets/gone.pdf',
    actionType: 'download_pdf',
    format: 'pdf',
    createdAt: '2026-12-07T10:00:00.000Z',
    dateStr: '2026-12-07'
  };
  const staleResult = await redownloadRegisteredFile(staleRecord);
  assert.deepEqual(
    staleResult,
    { ok: false, stale: true },
    'F20: a record with no nativeUri/preview/textContent must report stale instead of a silent false'
  );
  console.log('✅ F20: redownloadRegisteredFile reports stale');

  console.log('✅ All Fourth-Pass W2 Backup Tests Passed Successfully!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
