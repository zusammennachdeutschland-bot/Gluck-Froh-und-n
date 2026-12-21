import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  validateAndSanitizeBackupPayload,
  analyzeBackupPayload,
  encryptBackupData,
  decryptBackupData,
  capInlineAvatars,
  dedupeById,
  calculateBackupStats,
  isBackupPayloadCompleteForCategories,
  listSkippedBackupSections,
  executeAtomicBackupCommit,
  ALL_BACKUP_CATEGORIES
} from '../utils/backupEngine';
import {
  captureBackupLocalStateExact,
  restoreBackupLocalStateExact,
  BACKUP_LOCAL_STATE_KEYS
} from '../services/backupLocalState';
import { buildRestorePointSnapshot } from '../utils/restorePointUtils';
import {
  dedupeAutoBackupSnapshotMetas,
  pruneAutoBackupSnapshotMetas,
  isUsableAutoBackupSnapshotData,
  saveAutoBackupSnapshot,
  listAutoBackupSnapshots,
  AUTO_BACKUP_HISTORY_INDEX_KEY,
  autoBackupSnapshotKey
} from '../services/autoBackupSnapshots';
import {
  assertUsableAutoBackupSnapshot,
  shouldRunAutomatedBackup,
  isExternalBackupExportOverdue,
  pruneAutoBackupSnapshots
} from '../hooks/useAutomatedDailyBackup';
import {
  listEmergencyBackups,
  restoreEmergencyBackup,
  saveEmergencyBackup,
  EMERGENCY_BACKUP_INDEX_KEY,
  emergencyBackupStorageKey,
  WIPE_PRESERVED_STORAGE_KEYS
} from '../services/dataSanitizer';
import { evaluateEraseDeviceBackupGate } from '../components/GoogleCloudSyncCard';
import { storage, __setSimulatePrimaryDbForTests } from '../services/storageService';

/**
 * Team 25/40 — backup import/export/integrity (2026-12-21).
 * Run: npx tsx src/tests/team25BackupIntegrity20261221.test.ts
 */
const read = (p: string) => readFileSync(p, 'utf8');
const emptyState = {
  students: [], groups: [], lessons: [], payments: [], notifications: [],
  profile: { displayName: 'T' } as any
};

async function main() {
  // --- Validator: version gate -------------------------------------------
  for (const version of ['v3.0.0', '3.0.0', { major: 3 }, 'future', 'x2']) {
    const r = validateAndSanitizeBackupPayload({ version, data: { students: [] } });
    assert.equal(r.isValid, false, `version ${JSON.stringify(version)} refused`);
  }
  assert.equal(validateAndSanitizeBackupPayload({ version: 'v2.5.0', data: { students: [] } }).isValid, true);
  assert.equal(validateAndSanitizeBackupPayload({ data: { students: [] } }).isValid, true, 'no version = legacy');

  // --- Validator: no-section payloads are not backups ---------------------
  for (const bad of [{}, { foo: 1 }, { version: '2.5.0', data: {} },
    { encrypted: true, encryptedData: 'AAAA', categories: ['students'] }]) {
    assert.equal(validateAndSanitizeBackupPayload(bad).isValid, false,
      `no-section payload refused: ${JSON.stringify(bad)}`);
  }
  assert.equal(validateAndSanitizeBackupPayload({ data: { theme: 'dark' } }).isValid, true);

  // --- Validator: null / junk-only collections ----------------------------
  for (const key of ['students', 'groups', 'lessons', 'payments', 'todos']) {
    const r = validateAndSanitizeBackupPayload({ version: '2.5.0', data: { [key]: null } });
    assert.equal(r.isValid, false, `${key}:null refused, not empty-wipe`);
  }
  for (const key of ['students', 'groups', 'lessons', 'payments']) {
    const r = validateAndSanitizeBackupPayload({ version: '2.5.0', data: { [key]: [42, null, 'junk'] } });
    assert.equal(r.isValid, false, `${key} junk-only refused`);
  }
  assert.equal(
    validateAndSanitizeBackupPayload({ version: '2.5.0', data: { students: [] } }).isValid, true,
    'intentionally empty section still valid');

  // --- Validator: link/avatar schemes -------------------------------------
  const links = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: {
      students: [
        { id: 's1', name: 'A', avatarUrl: 'javascript:alert(1)' },
        { id: 's2', name: 'B', avatarUrl: 'https://example.com/a.png' },
        { id: 's3', name: 'C', avatarUrl: 'file:///etc/passwd' }
      ],
      lessons: [{
        id: 'l1', date: '2026-12-21', groupId: 'g1',
        recordingLink: 'javascript:alert(1)',
        zoomMeetingLink: 'javascript:alert(2)',
        report: { recordingLink2: 'https://youtube.com/watch?v=x' }
      }],
      meetingLinks: { defaultZoomLink: 'javascript:alert(3)', defaultMeetLink: 'https://meet.google.com/x' },
      customAiBackgrounds: [
        { id: 'b1', dataUrl: 'javascript:alert(4)' },
        { id: 'b2', dataUrl: 'data:image/png;base64,AAAA' }
      ]
    }
  });
  assert.equal(links.isValid, true);
  assert.equal(links.data.students[0].avatarUrl, undefined);
  assert.equal(links.data.students[1].avatarUrl, 'https://example.com/a.png');
  assert.equal(links.data.students[2].avatarUrl, undefined);
  assert.equal(links.data.lessons[0].recordingLink, undefined);
  assert.equal(links.data.lessons[0].zoomMeetingLink, undefined, 'raw spread link must not survive');
  assert.equal(links.data.lessons[0].recordingLink2, 'https://youtube.com/watch?v=x');
  assert.equal(links.data.meetingLinks.defaultZoomLink, undefined);
  assert.equal(links.data.meetingLinks.defaultMeetLink, 'https://meet.google.com/x');
  assert.equal(links.data.customAiBackgrounds[0].dataUrl, '');
  assert.ok(links.data.customAiBackgrounds[1].dataUrl.startsWith('data:image/'));

  // Array entries are not records.
  const arrEntries = validateAndSanitizeBackupPayload({
    version: '2.5.0',
    data: { todos: [[1, 2], { id: 't1', text: 'x' }], financeNotifications: [[], { id: 'n1' }] }
  });
  assert.equal(arrEntries.data.todos.length, 1);
  assert.equal(arrEntries.data.financeNotifications.length, 1);

  // --- dedupe / avatar budget ---------------------------------------------
  const deduped = dedupeById([{ id: 7, v: 1 }, { id: '7', v: 2 }] as any[]);
  assert.equal(deduped.length, 1);
  assert.equal(typeof deduped[0].id, 'string');
  const withAvatar = [{ avatarUrl: 'data:image/png;base64,' + 'A'.repeat(1000) }];
  assert.equal(capInlineAvatars(withAvatar, Number.NaN)[0].avatarUrl, withAvatar[0].avatarUrl,
    'NaN budget must not drop every avatar');

  // --- Encryption password guards ------------------------------------------
  await assert.rejects(() => encryptBackupData({ students: [] }, '   '), /blank/);
  const cipher = await encryptBackupData({ students: [{ id: 's1' }] }, 'secret');
  assert.deepEqual(await decryptBackupData(cipher, 'secret'), { students: [{ id: 's1' }] });
  await assert.rejects(() => decryptBackupData(cipher, '   '), /Invalid/);
  await assert.rejects(() => decryptBackupData(undefined as any, 'secret'), /Invalid/);

  // --- Stats: duplicate categories, todo counts ----------------------------
  const stats = calculateBackupStats(
    ['students', 'students', 'settings', 'settings'] as any,
    {
      students: [{ id: 's1' }] as any, groups: [], lessons: [], payments: [],
      notifications: [], profile: {} as any, todos: [{ id: 't1' }, { id: 't2' }] as any
    }
  );
  assert.ok(stats.coveragePercentage <= 100);
  assert.equal((stats as any).todoCount, 2);
  assert.equal(stats.totalRecords, 3);

  // --- Category completeness / skipped sections include localState --------
  const allCats = ALL_BACKUP_CATEGORIES.map((c) => c.id);
  const fullish: Record<string, unknown> = {};
  // Build a payload with every settings key except localState.
  for (const key of ['profile', 'schoolSettings', 'notificationSettings', 'inspirationSettings',
    'inspirationMessages', 'todos', 'lernstudioSets', 'theme', 'accentColor', 'reportLanguage',
    'mobileBottomNavOrder', 'sidebarNavOrder', 'customAiBackgrounds', 'pickerNames',
    'dispatchedSentState']) fullish[key] = key === 'todos' ? [] : {};
  assert.equal(isBackupPayloadCompleteForCategories(fullish, ['settings']), false,
    'settings without localState is not complete');
  fullish.localState = {};
  assert.equal(isBackupPayloadCompleteForCategories(fullish, ['settings']), true);
  assert.ok(listSkippedBackupSections({ data: { localState: {}, dispatchedSentState: {} } }, [])
    .join(' ').includes('Worship'));
  assert.ok(listSkippedBackupSections({ data: { dispatchedSentState: {} } }, [])
    .join(' ').includes('Sent-message'));
  assert.ok(allCats.length > 0);

  // --- Analyze: claimed metadata sanitized ---------------------------------
  const encAnalysis = analyzeBackupPayload({
    encrypted: true, encryptedData: 'AAAA', version: { evil: true },
    timestamp: { evil: true }, backupType: { evil: true },
    categories: 'students', counts: { students: 1e999, groups: -5, lessons: 'x' }
  }, emptyState);
  assert.equal(encAnalysis.isValid, true);
  assert.equal(typeof encAnalysis.version, 'string');
  assert.equal(typeof encAnalysis.timestamp, 'string');
  assert.ok(['Full', 'Partial'].includes(encAnalysis.backupType));
  assert.ok(Array.isArray(encAnalysis.categories) && encAnalysis.categories.length > 0);
  assert.equal(encAnalysis.counts.students, 0);
  assert.equal(encAnalysis.counts.groups, 0);

  const encMissing = analyzeBackupPayload(
    { encrypted: true, categories: ['students'] }, emptyState);
  assert.equal(encMissing.isValid, false, 'encrypted wrapper without ciphertext refused');
  const encFuture = analyzeBackupPayload(
    { encrypted: true, encryptedData: 'AAAA', version: 'v3.0.0' }, emptyState);
  assert.equal(encFuture.isValid, false, 'future encrypted backup refused pre-password');

  const claimed = analyzeBackupPayload({
    version: '2.5.0', categories: ['students', 'students', 'bogus', 42],
    data: { students: [{ id: 's1', name: 'A' }] }
  }, emptyState);
  assert.deepEqual(claimed.categories, ['students']);

  const themeOnly = analyzeBackupPayload(
    { version: '2.5.0', data: { theme: 'dark' } }, emptyState);
  assert.equal(themeOnly.isValid, true);
  assert.ok(themeOnly.categories.includes('settings'), 'theme-only backup derives settings');

  // --- Atomic commit duplicate keys ----------------------------------------
  await assert.rejects(
    () => executeAtomicBackupCommit([
      { key: 'a', nextValue: 1, prevStateValue: 0 },
      { key: 'a', nextValue: 2, prevStateValue: 0 }
    ]),
    /duplicate/);

  // --- localState exact capture/restore ------------------------------------
  const mem = new Map<string, string>();
  const fakeStore = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); }
  };
  mem.set(BACKUP_LOCAL_STATE_KEYS[0], 'worship-before');
  const exact = captureBackupLocalStateExact(fakeStore as any);
  assert.equal(exact[BACKUP_LOCAL_STATE_KEYS[0]], 'worship-before');
  assert.equal(exact[BACKUP_LOCAL_STATE_KEYS[1]], null);
  mem.set(BACKUP_LOCAL_STATE_KEYS[0], 'worship-restored');
  mem.set(BACKUP_LOCAL_STATE_KEYS[1], 'added-by-restore');
  assert.deepEqual(restoreBackupLocalStateExact(exact, fakeStore as any), []);
  assert.equal(mem.get(BACKUP_LOCAL_STATE_KEYS[0]), 'worship-before');
  assert.equal(mem.has(BACKUP_LOCAL_STATE_KEYS[1]), false, 'added key removed by exact restore');
  // Legacy snapshot (undefined) leaves state untouched.
  mem.set(BACKUP_LOCAL_STATE_KEYS[0], 'keep-me');
  restoreBackupLocalStateExact(undefined, fakeStore as any);
  assert.equal(mem.get(BACKUP_LOCAL_STATE_KEYS[0]), 'keep-me');

  const rp = buildRestorePointSnapshot({
    students: [], groups: [], lessons: [], payments: [], notifications: [],
    certificates: [], profile: null, notificationSettings: {} as any,
    inspirationSettings: {} as any, inspirationMessages: [], todos: [],
    hodStudents: [], hodComplaints: [], hodActionPlans: [], hodVisits: [],
    schoolNotes: [], lernstudioSets: [], financeAccounts: [], financeCategories: [],
    financeTransactions: [], financeRecurring: [], financeInstallments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] } as any,
    localState: exact
  });
  assert.deepEqual(rp.localState, exact);

  // --- Auto-backup guards ----------------------------------------------------
  assert.throws(() => assertUsableAutoBackupSnapshot('{"foo":1}'), /no backup sections/);
  assert.throws(() => assertUsableAutoBackupSnapshot('{"students":"corrupt"}'), /corrupted/);
  assertUsableAutoBackupSnapshot('{"students":[],"lessons":[]}');
  assert.equal(shouldRunAutomatedBackup({
    todayStr: '2026-12-21', lastAutoBackupDate: '9999-01-01',
    isDailyEnabled: false, isWeeklyEnabled: true, isMonthlyEnabled: false
  }), true, 'future marker must not suppress weekly backup');
  const now = Date.parse('2026-12-21T00:00:00Z');
  assert.equal(isExternalBackupExportOverdue('9999-01-01T00:00:00Z', now), true);
  assert.equal(isExternalBackupExportOverdue('2026-12-20T00:00:00Z', now), false);

  const unsorted = [
    { date: '2026-12-01', timestamp: '', byteSize: 10 },
    { date: '2026-12-21', timestamp: '', byteSize: 10 },
    { date: '2026-12-10', timestamp: '', byteSize: 10 }
  ];
  assert.equal(dedupeAutoBackupSnapshotMetas(unsorted)[0].date, '2026-12-21');
  assert.deepEqual(
    pruneAutoBackupSnapshotMetas(unsorted, 2).map((m) => m.date),
    ['2026-12-21', '2026-12-10'], 'prune keeps newest, not first-listed');
  assert.deepEqual(
    pruneAutoBackupSnapshots(
      unsorted.map((m) => ({ ...m, data: '{"students":[]}' })), 2).map((m) => m.date),
    ['2026-12-21', '2026-12-10']);
  assert.equal(isUsableAutoBackupSnapshotData('null'), false);
  assert.equal(isUsableAutoBackupSnapshotData('{}'), false);
  assert.equal(isUsableAutoBackupSnapshotData('{"students":[]}'), true);

  // --- Storage-backed: snapshot save/list + emergency -----------------------
  const lsMem = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (lsMem.has(k) ? lsMem.get(k)! : null),
    setItem: (k: string, v: string) => { lsMem.set(k, String(v)); },
    removeItem: (k: string) => { lsMem.delete(k); },
    clear: () => lsMem.clear(),
    key: (i: number) => Array.from(lsMem.keys())[i] ?? null,
    get length() { return lsMem.size; }
  };
  (globalThis as any).window = globalThis;
  __setSimulatePrimaryDbForTests(true);
  const fastSet = async (key: string, value: unknown) => {
    const p = storage.setItem(key, value);
    await storage.flushPendingWrites();
    await p;
  };

  await assert.rejects(
    () => saveAutoBackupSnapshot({ date: '2026-12-21', timestamp: '', data: '{}', retentionCount: 5 }),
    /unusable/);
  await fastSet(AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify([
    { date: '2026-12-20', timestamp: '', byteSize: 2 },
    { date: '2026-12-19', timestamp: '', byteSize: 16 }
  ]));
  await fastSet(autoBackupSnapshotKey('2026-12-20'), '{}');
  await fastSet(autoBackupSnapshotKey('2026-12-19'), '{"students":[]}');
  const listed = await listAutoBackupSnapshots();
  assert.deepEqual(listed.map((m) => m.date), ['2026-12-19'],
    'unusable snapshot payload is not listed as restorable');

  // Emergency: corrupt index entries sanitized, duplicates dropped.
  await fastSet(EMERGENCY_BACKUP_INDEX_KEY, [
    { timestamp: '123', createdAt: 'x', keys: ['dl_students', 'dl_sync_state', 42], emptyKeys: ['dl_lessons', 'evil'] },
    { timestamp: '123', createdAt: 'y', keys: ['dl_groups'] },
    { timestamp: 'not-digits', createdAt: 'z', keys: ['dl_groups'] }
  ]);
  const emergencies = await listEmergencyBackups();
  assert.equal(emergencies.length, 1);
  assert.deepEqual(emergencies[0].keys, ['dl_students']);
  assert.deepEqual(emergencies[0].emptyKeys, ['dl_lessons']);

  // Emergency restore: corrupt shape never overwrites live data.
  await fastSet('dl_students', [{ id: 'live1' }]);
  await fastSet(emergencyBackupStorageKey('123', 'dl_students'), 'garbage-not-array');
  await fastSet('dl_lessons', [{ id: 'live-lesson' }]);
  const emergRes = await restoreEmergencyBackup('123');
  assert.equal(emergRes.complete, false);
  assert.ok(emergRes.missingKeys.includes('dl_students'));
  assert.deepEqual(await storage.getItem('dl_students'), [{ id: 'live1' }],
    'live students untouched by corrupt emergency value');
  const badTs = await restoreEmergencyBackup('../123');
  assert.equal(badTs.restored, false);

  // Emergency save: verified + listed.
  await fastSet(EMERGENCY_BACKUP_INDEX_KEY, []);
  const savedEmerg = await saveEmergencyBackup();
  assert.equal(savedEmerg.saved, true);
  assert.ok(savedEmerg.savedKeys.includes('dl_students'));

  assert.ok((WIPE_PRESERVED_STORAGE_KEYS as readonly string[]).includes('dl_last_auto_backup_date'));
  assert.ok((WIPE_PRESERVED_STORAGE_KEYS as readonly string[]).includes('dl_last_backup_time'));

  // --- Erase-device gate -----------------------------------------------------
  const gateNow = Date.parse('2026-12-21T12:00:00Z');
  const coreJson = (ts: string) => JSON.stringify({
    timestamp: ts, version: '2.0.0', students: [], groups: [], lessons: []
  });
  assert.equal(evaluateEraseDeviceBackupGate('{}', new Date(gateNow).toISOString(), gateNow).ok, false);
  assert.equal(evaluateEraseDeviceBackupGate(
    JSON.stringify({ timestamp: new Date(gateNow).toISOString(), theme: 'dark' }),
    new Date(gateNow).toISOString(), gateNow).ok, false, 'theme-only copy does not unlock erase');
  assert.equal(evaluateEraseDeviceBackupGate(
    coreJson(new Date(gateNow).toISOString()),
    new Date(gateNow + 30 * 24 * 3600 * 1000).toISOString(), gateNow).ok, false,
    'far-future copy does not unlock erase');
  assert.equal(evaluateEraseDeviceBackupGate(
    coreJson(new Date(gateNow).toISOString()),
    new Date(gateNow - 24 * 3600 * 1000).toISOString(), gateNow).ok, true);

  // --- Wiring pins -------------------------------------------------------------
  const center = read('src/components/SmartBackupCenter.tsx');
  assert.ok(center.includes('payloadData.localState = collectBackupLocalState()'),
    'partial settings export carries localState');
  assert.ok(center.includes("hasSection('localState')"), 'advanced restore applies localState');
  assert.ok(center.includes("hasSection('students')"), 'advanced restore gates on section presence');
  assert.ok(center.includes('restoreBackupLocalStateExact(currentSnapshot.localState)'),
    'advanced rollback reverts localState');
  assert.ok(center.includes('restoreBackupLocalStateExact(rp.localState)'),
    'undo reverts localState');
  assert.ok(center.includes('localState: captureBackupLocalStateExact()'),
    'restore point captures localState');
  const app = read('src/context/AppContext.tsx');
  assert.ok(app.includes('students: capInlineAvatars(students)'), 'performBackup caps avatars');
  assert.ok(app.includes('localState: collectBackupLocalState()'), 'file export carries localState');
  assert.ok(app.includes('restoreBackupLocalStateExact(preImport.localState)'),
    'import rollback reverts localState');
  assert.ok(!app.includes('Google Backup verifiziert'), 'integrity report makes no false Google claim');

  console.log('team25 backup integrity 2026-12-21 ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
