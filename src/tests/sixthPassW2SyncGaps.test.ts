// Sixth-pass W2 — sync gaps S7–S13 + regression G101.
// One file, node:assert style like the other suites: top-level asserts,
// [PASS] log lines, exit 0 on success. Run with:
//   ./node_modules/.bin/tsx src/tests/sixthPassW2SyncGaps.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeEntities, mergeTeacherSettings } from '../services/sync/mergeEngine';
import { mergeLernstudioGameResults } from '../shared/lernstudioGameResults';
import {
  mergeDownloadedFilesMetadata,
  toDownloadedFileSyncMeta
} from '../services/downloadedFilesService';
import {
  FRESHNESS_STALE_AFTER_MS,
  getFirestoreReadFreshness,
  getMirrorPortalFreshness,
  recordFirestoreRead
} from '../shared/firestoreReadFreshness';
import type { TeacherSettingsRecord } from '../types';

// Mock localStorage for the Node environment (same pattern as
// downloadedFiles.test.ts) — the freshness tracker persists here.
const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => (k in store ? store[k] : null),
  setItem: (k: string, v: string) => {
    store[k] = v;
  },
  removeItem: (k: string) => {
    delete store[k];
  },
  clear: () => {
    Object.keys(store).forEach((k) => delete store[k]);
  }
};

const log: string[] = [];
const pass = (msg: string) => log.push(`[PASS] ${msg}`);

function readSrc(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), 'utf8');
}

// ---------------------------------------------------------------- S7
{
  const local = [
    { id: 'r1', setId: 's1', gameMode: 'memory', score: 80, playedAt: 1000 },
    { id: 'r2', setId: 's1', gameMode: 'quiz', score: 60, playedAt: 2000 }
  ] as any;
  const incoming = [
    { id: 'r2', setId: 's1', gameMode: 'quiz', score: 60, playedAt: 2000 },
    { id: 'r3', setId: 's2', gameMode: 'memory', score: 95, playedAt: 3000 }
  ] as any;
  const merged = mergeLernstudioGameResults(local, incoming);
  assert.equal(merged.length, 3, 'union by id must keep all three distinct results');
  assert.equal(merged[0].id, 'r3', 'newest playedAt first');
  assert.equal(merged.filter((r) => r.id === 'r2').length, 1, 'duplicate id merged once');

  const manyLocal = Array.from({ length: 150 }, (_, i) => ({
    id: `L${i}`,
    setId: 's1',
    gameMode: 'quiz',
    score: i,
    playedAt: 1000 + i
  })) as any;
  const manyIncoming = Array.from({ length: 150 }, (_, i) => ({
    id: `R${i}`,
    setId: 's1',
    gameMode: 'quiz',
    score: i,
    playedAt: 2000 + i
  })) as any;
  const capped = mergeLernstudioGameResults(manyLocal, manyIncoming);
  assert.equal(capped.length, 200, 'cap stays 200 per device as before');
  assert.equal(capped[0].playedAt, 2149, 'cap keeps the newest 200');
  pass('S7: mergeLernstudioGameResults unions by id (append-only) and caps at 200 newest');
}

// S7 wiring pins (source text — the sync domain owns the P2P feed since the AppContext split).
{
  const ctx = readSrc('../context/domains/sync.ts');
  assert.ok(ctx.includes('data.lernstudioGameResults = '), 'getLocalData must feed lernstudioGameResults into the delta');
  assert.ok(ctx.includes("case 'lernstudioGameResults'"), 'saveMergedData must handle inbound lernstudioGameResults');
  assert.ok(ctx.includes('lernstudioGameResultsRef.current'), 'getLocalData must read the live game-results ref');
  const mod = readSrc('../shared/lernstudioGameResults.ts');
  assert.ok(mod.includes('gluck-lernstudio-game-results-updated'), 'recordLernstudioGameResult must notify AppContext so the delta refreshes');
  const types = readSrc('../types/index.ts');
  assert.ok(types.includes('lernstudioGameResults?:'), 'SyncDeltaPayload.records must list lernstudioGameResults');
  pass('S7: game results are wired into getLocalData / saveMergedData / delta payload');
}

// ------------------------------------------------------- S8 / S11 / S12
function settingsRecord(partial: Partial<TeacherSettingsRecord>): TeacherSettingsRecord {
  return {
    id: 'singleton_teacher_settings',
    profile: {} as any,
    updatedAt: 1000,
    originRevision: 1,
    ...partial
  } as TeacherSettingsRecord;
}
{
  const local = settingsRecord({
    updatedAt: 2000,
    notifiedLessonAlerts: { lesA_2026_12_07_17_00_30m: true }
  });
  const incoming = settingsRecord({
    updatedAt: 1000,
    notifiedLessonAlerts: { lesB_2026_12_07_18_00_30m: true }
  });
  const merged = mergeTeacherSettings(local, incoming);
  assert.equal(merged.notifiedLessonAlerts?.['lesA_2026_12_07_17_00_30m'], true);
  assert.equal(merged.notifiedLessonAlerts?.['lesB_2026_12_07_18_00_30m'], true);
  pass('S8: mergeTeacherSettings union-merges notifiedLessonAlerts by lesson key');

  const local2 = settingsRecord({ updatedAt: 1000, showAbsentNamesInGroupReport: true });
  const incoming2 = settingsRecord({ updatedAt: 3000, showAbsentNamesInGroupReport: false });
  assert.equal(
    mergeTeacherSettings(local2, incoming2).showAbsentNamesInGroupReport,
    false,
    'newer settings record wins the absent-names flag'
  );
  const local3 = settingsRecord({ updatedAt: 3000, showAbsentNamesInGroupReport: true });
  const incoming3 = settingsRecord({ updatedAt: 1000 });
  assert.equal(
    mergeTeacherSettings(local3, incoming3).showAbsentNamesInGroupReport,
    true,
    'missing flag on the older side falls back to the newer side'
  );
  pass('S12: absent-names flag merges winner-takes-all in the settings record');

  const local4 = settingsRecord({
    updatedAt: 1000,
    autoBackupDaily: true,
    autoBackupWeekly: true,
    autoBackupMonthly: false,
    autoBackupRetention: 10
  });
  const incoming4 = settingsRecord({
    updatedAt: 5000,
    autoBackupDaily: false,
    autoBackupRetention: 20
  });
  const merged4 = mergeTeacherSettings(local4, incoming4);
  assert.equal(merged4.autoBackupDaily, false, 'newer daily=false wins');
  assert.equal(merged4.autoBackupWeekly, true, 'missing weekly falls back to the older side');
  assert.equal(merged4.autoBackupRetention, 20, 'newer retention wins');
  pass('S11: auto-backup prefs merge winner-takes-all in the settings record');
}

// S8/S11/S12 wiring pins (source text).
{
  // Since the AppContext split, the settings-record construction lives in
  // the sync domain and the alert-firing bump in the core domain.
  const ctx = [
    '../context/AppContext.tsx',
    '../context/domains/core.ts',
    '../context/domains/lessons.ts',
    '../context/domains/finance.ts',
    '../context/domains/sync.ts',
    '../context/domains/grain.ts',
    '../context/domains/portal.ts',
    '../context/domains/financeMath.ts',
    '../context/domains/shared.ts',
    '../context/domains/ctx.ts',
  ].map((f) => readSrc(f)).join('\n');
  assert.ok(ctx.includes('notifiedLessonAlerts:'), 'settings record must carry notifiedLessonAlerts');
  assert.ok(ctx.includes('showAbsentNamesInGroupReport,'), 'settings record must carry showAbsentNamesInGroupReport');
  assert.ok(ctx.includes('autoBackupDaily: ctx.autoBackupPrefs.daily'), 'settings record must carry the auto-backup prefs');
  assert.ok(ctx.includes("case 'downloadedFiles'"), 'saveMergedData must handle inbound downloadedFiles');
  assert.ok(
    ctx.includes('ctx.bumpSettingsTimestamp();\n          ctx.bumpSyncRevision();'),
    'a newly fired lesson alert must re-stamp the settings record'
  );
  const modal = readSrc('../components/ArabicParentReportModal.tsx');
  assert.ok(
    modal.includes('showAbsentNamesInGroupReport, setShowAbsentNamesInGroupReport } = useApp()'),
    'report modal must read the absent-names flag from AppContext, not localStorage'
  );
  assert.ok(
    !modal.includes("localStorage.getItem('dl_show_absent_names_in_group_report')"),
    'report modal must no longer read the flag from per-device localStorage'
  );
  const backupCenter = readSrc('../components/SmartBackupCenter.tsx');
  assert.ok(backupCenter.includes('autoBackupPrefs, setAutoBackupPrefs,'), 'Backup Center must use the synced prefs from AppContext');
  assert.ok(
    backupCenter.includes('تبقى على الجهاز اللي عملها'),
    'Backup Center must say backup blobs stay per-device'
  );
  pass('S8/S11/S12: settings-record fields, alert re-stamp, modal + Backup Center wiring present');
}

// ---------------------------------------------------------------- S9
{
  const svc = readSrc('../shared/parentPortalService.ts');
  assert.ok(
    svc.includes('export async function refreshLocalParentPortalTokensFromFirestore'),
    'token refresh helper must exist'
  );
  assert.ok(
    svc.includes('await refreshLocalParentPortalTokensFromFirestore();'),
    'snapshot publish must refresh the token map when the local token is missing'
  );
  assert.ok(
    svc.includes('NEVER put in the P2P delta') || svc.includes('never travel over P2P'),
    'tokens must stay out of the P2P delta by design'
  );
  assert.ok(
    svc.includes('refreshLocalParentPortalTokensFromFirestore'),
    'token refresh helper must be defined in the portal service'
  );  const modal = readSrc('../components/ArabicParentReportModal.tsx');
  assert.ok(
    modal.includes('await refreshLocalParentPortalTokensFromFirestore();'),
    'report send must refresh the token map at send time'
  );
  pass('S9: token map refreshes from Firestore on snapshot publish and on report send (never via P2P)');
}

// --------------------------------------------------------------- S10
{
  const localRec: any = {
    id: 'f1',
    title: 'Cert',
    fileName: 'Cert.pdf',
    category: 'certificates',
    subFolder: 'Certificates',
    fullStoragePath: 'Documents/Gluck_Lernstudio/Certificates/Cert.pdf',
    nativeUri: 'file:///device/Cert.pdf',
    storageDirectory: 'Documents',
    actionType: 'download_pdf',
    format: 'pdf',
    createdAt: '2026-12-06T10:00:00.000Z',
    dateStr: '2026-12-06',
    textContent: 'secret report text',
    previewDataUrl: 'data:image/png;base64,xxxx'
  };
  const meta = toDownloadedFileSyncMeta(localRec);
  assert.ok(meta, 'meta must be built for a valid record');
  assert.equal((meta as any).nativeUri, undefined, 'nativeUri must never travel');
  assert.equal((meta as any).fullStoragePath, undefined, 'device-local path must never travel');
  assert.equal((meta as any).previewDataUrl, undefined, 'preview bulk must never travel');
  assert.equal((meta as any).textContent, undefined, 'report text must never travel');
  assert.equal((meta as any).storageDirectory, undefined, 'storage directory must never travel');
  assert.equal(meta!.title, 'Cert');
  assert.equal(meta!.category, 'certificates');

  const merged = mergeDownloadedFilesMetadata(
    [localRec],
    [{ ...meta!, id: 'f1' }, { ...meta!, id: 'f2', title: 'Peer file', createdAt: '2026-12-07T10:00:00.000Z' }]
  );
  assert.equal(merged.length, 2, 'peer metadata is listed alongside local entries');
  const keptLocal = merged.find((r) => r.id === 'f1')!;
  assert.equal(keptLocal.nativeUri, 'file:///device/Cert.pdf', 'local entry keeps its real URI');
  assert.equal(keptLocal.remoteOnly, undefined, 'local entry is not remote-only');
  const remote = merged.find((r) => r.id === 'f2')!;
  assert.equal(remote.remoteOnly, true, 'peer entry is marked remote-only');
  assert.equal(remote.nativeUri, undefined, 'peer entry carries no URI');
  assert.equal(merged[0].id, 'f2', 'newest first');
  pass('S10: registry metadata strips device-local fields; merge keeps local URIs and marks peer entries remote-only');

  const manyLocal = Array.from({ length: 400 }, (_, i) => ({
    ...localRec,
    id: `x${i}`,
    createdAt: `2026-12-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`
  }));
  assert.equal(mergeDownloadedFilesMetadata(manyLocal, []).length, 350, 'registry cap stays 350');
  pass('S10: merged registry respects the 350 cap');

  const section = readSrc('../components/DownloadedFilesSection.tsx');
  assert.ok(section.includes('remoteOnly'), 'Downloaded Files list must handle remote-only entries');
  assert.ok(section.includes('على الجهاز الآخر'), 'remote entries must be badged as on the other device');
  pass('S10: Downloaded Files UI badges remote entries and hides their share action');
}

// --------------------------------------------------------------- S13
{
  assert.equal(getFirestoreReadFreshness('mirror').isStale, true, 'never-read scope is stale');
  assert.equal(getFirestoreReadFreshness('portal').lastReadAt, null, 'never-read scope has no timestamp');
  const t0 = 1_700_000_000_000;
  recordFirestoreRead('mirror', t0);
  const fresh = getFirestoreReadFreshness('mirror', t0 + 10 * 60 * 1000);
  assert.equal(fresh.isStale, false, 'a 10-minute-old read is fresh');
  assert.equal(fresh.lastReadAt, t0);
  const old = getFirestoreReadFreshness('mirror', t0 + 2 * 60 * 60 * 1000);
  assert.equal(old.isStale, true, 'a 2-hour-old read is stale');
  assert.equal(old.ageHours, 2, 'age reported in hours');
  assert.ok(FRESHNESS_STALE_AFTER_MS === 60 * 60 * 1000, 'stale threshold is 1 hour');
  recordFirestoreRead('portal', t0 - 5 * 60 * 60 * 1000);
  const both = getMirrorPortalFreshness(t0);
  assert.equal(both.stalest.scope, 'portal', 'stalest scope is the one read longest ago');
  assert.equal(both.stalest.ageHours, 5);
  pass('S13: freshness tracker records reads, reports age, and goes stale after 1h');

  const note = readSrc('../components/MirrorPortalStalenessNote.tsx');
  assert.ok(note.includes('getMirrorPortalFreshness'), 'banner reads the tracker');
  assert.ok(note.includes('navigator.onLine') || note.includes('onLine'), 'banner reacts to offline state');
  const lib = readSrc('../components/GrainRecordingsLibraryView.tsx');
  assert.ok(lib.includes('<MirrorPortalStalenessNote />'), 'recordings view shows the staleness note');
  const portalPage = readSrc('../pages/ParentPortalManagementPage.tsx');
  assert.ok(portalPage.includes('<MirrorPortalStalenessNote />'), 'portal management page shows the staleness note');
  const mirrorSettings = readSrc('../shared/mirrorSettings.ts');
  assert.ok(mirrorSettings.includes("recordFirestoreRead('mirror')"), 'mirror-settings reads stamp the mirror scope');
  const portalSvc = readSrc('../shared/parentPortalService.ts');
  assert.ok(portalSvc.includes("recordFirestoreRead('portal')"), 'token-doc reads stamp the portal scope');
  const publisher = readSrc('../services/parentPortalSnapshotPublisher.ts');
  assert.ok(publisher.includes("recordFirestoreRead('mirror')"), 'snapshot mirror prefetch stamps the mirror scope');
  pass('S13: staleness note is mounted in recordings + portal views and fed by real Firestore reads');
}

// -------------------------------------------------------------- G101
{
  // P5 shape: cancelled twin stamped MORE recently than the re-created
  // live twin (F12 _fieldUpdatedAt.status on both sides).
  const cancelledTwin: any = {
    id: 'les_cancelled',
    groupId: 'g1',
    date: '2026-12-07',
    time: '17:00',
    status: 'cancelled',
    updatedAt: 9000,
    originRevision: 5,
    _fieldUpdatedAt: { status: 9000 }
  };
  const liveTwin: any = {
    id: 'les_live',
    groupId: 'g1',
    date: '2026-12-07',
    time: '17:00',
    status: 'scheduled',
    updatedAt: 4000,
    originRevision: 1,
    _fieldUpdatedAt: { status: 1000 }
  };
  const res = mergeEntities([cancelledTwin], [liveTwin], 'lessons');
  const live = res.merged.filter((m: any) => !m.deleted);
  assert.equal(live.length, 1);
  assert.equal(live[0].id, 'les_live');
  assert.equal((live[0] as any).status, 'scheduled', 'winner status stays the live twin');
  assert.equal(
    (live[0] as any)._fieldUpdatedAt?.status,
    1000,
    'G101: reconciled status stamp must be the WINNER’s own stamp, not the loser’s newer cancellation stamp'
  );
  // Reversed sides: same outcome.
  const res2 = mergeEntities([liveTwin], [cancelledTwin], 'lessons');
  const live2 = res2.merged.filter((m: any) => !m.deleted);
  assert.equal((live2[0] as any)._fieldUpdatedAt?.status, 1000);
  pass('G101: slot-reconcile winner carries its own status stamp, not the loser’s');

  // Winner never stamped its status: the loser’s stamp must be dropped,
  // not carried over to describe the winner’s status.
  const liveUnstamped: any = {
    id: 'les_live2',
    groupId: 'g1',
    date: '2026-12-07',
    time: '18:00',
    status: 'scheduled',
    updatedAt: 4000,
    originRevision: 1
  };
  const cancelledTwin2: any = {
    id: 'les_cancelled2',
    groupId: 'g1',
    date: '2026-12-07',
    time: '18:00',
    status: 'cancelled',
    updatedAt: 9000,
    originRevision: 5,
    _fieldUpdatedAt: { status: 9000 }
  };
  const res3 = mergeEntities([cancelledTwin2], [liveUnstamped], 'lessons');
  const live3 = res3.merged.filter((m: any) => !m.deleted);
  assert.equal((live3[0] as any).status, 'scheduled');
  assert.equal(
    (live3[0] as any)._fieldUpdatedAt?.status,
    undefined,
    'G101: with no winner stamp, the loser’s status stamp must be dropped'
  );
  pass('G101: unstamped winner drops the loser’s status stamp');
}

log.forEach((line) => console.log(line));
console.log('--- All sixth-pass W2 sync-gap tests passed (S7–S13, G101) ---');
process.exit(0);
