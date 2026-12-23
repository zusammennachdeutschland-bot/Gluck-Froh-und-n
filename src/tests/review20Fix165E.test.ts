import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// FIX165 team E: teams 07 (P2P sync/backup/restore) + 24 (data
// health/storage). Behavioural where importable in Node; source pins
// for React wiring that needs a device/browser.

const mem = new Map<string, string>();
let quotaFull = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => {
    if (quotaFull) { const e: any = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }
    mem.set(k, String(v));
  },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { reload: () => {} },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`  ✓ ${name}`);
}

async function run() {
  const storageMod = await import('../services/storageService');
  const { storage } = storageMod;
  storageMod.__setSimulatePrimaryDbForTests(true);

  // 24-4: migration proceeds when localStorage is quota-full.
  await check('24-4 migration reads legacy keys despite quota-full localStorage', async () => {
    mem.set('dl_groups', JSON.stringify([{ id: 'g165', name: 'G' }]));
    quotaFull = true;
    const { migrateFromLocalStorageToIndexedDB } = await import('../services/migrationService');
    let done = false;
    const p = migrateFromLocalStorageToIndexedDB().then(() => { done = true; });
    while (!done) { await storage.flushPendingWrites(); await new Promise(r => setTimeout(r, 5)); }
    await p;
    quotaFull = false;
    assert.deepEqual(await storage.getItem('dl_groups'), [{ id: 'g165', name: 'G' }]);
    assert.ok(!read('src/services/migrationService.ts').includes("setItem(testKey"),
      'no writability probe gate');
  });

  // 07-2: partial sections survive validation, sanitized.
  await check('07-2 top-level availability/templates/meetingLinks sanitized + kept', async () => {
    const { validateAndSanitizeBackupPayload } = await import('../utils/backupEngine');
    const v = validateAndSanitizeBackupPayload({
      version: '1', timestamp: new Date().toISOString(),
      data: {
        workingHours: { workingDays: [0, 1], startTime: '09:00', endTime: '17:00' },
        parentMessageTemplates: { report: 'hi', evil: 42 },
        meetingLinks: { defaultZoomLink: 'https://zoom.example/x', defaultMeetLink: 7 },
      },
    });
    assert.equal(v.isValid, true);
    assert.equal((v.data as any).workingHours.startTime, '09:00');
    assert.deepEqual((v.data as any).parentMessageTemplates, { report: 'hi' });
    assert.deepEqual((v.data as any).meetingLinks, { defaultZoomLink: 'https://zoom.example/x' });
    const bad = validateAndSanitizeBackupPayload({
      version: '1', data: { workingHours: 'x', parentMessageTemplates: [1], meetingLinks: 'y' },
    });
    assert.equal((bad.data as any).workingHours, undefined);
    assert.equal((bad.data as any).parentMessageTemplates, undefined);
    assert.equal((bad.data as any).meetingLinks, undefined);
  });

  // 07-5: busy peers re-queued by flush; manual failures don't quarantine.
  await check('07-5 flushPendingSyncs re-queues busy peers', async () => {
    const { autoSyncEngine } = await import('../services/sync/autoSyncEngine');
    autoSyncEngine.destroy();
    (autoSyncEngine as any).dataSource = { getSyncState: () => ({ pairedPeers: [] }) };
    (autoSyncEngine as any).pendingPeersToSync = new Set(['peer-busy', 'peer-ok']);
    const orig = (autoSyncEngine as any).executeSync;
    (autoSyncEngine as any).executeSync = async (peerId: string) => ({
      success: peerId !== 'peer-busy',
      report: { id: peerId === 'peer-busy' ? 'sync_busy_1' : 'sync_ok_1' },
    });
    try {
      await (autoSyncEngine as any).flushPendingSyncs('Auto Sync');
      assert.deepEqual(Array.from((autoSyncEngine as any).pendingPeersToSync), ['peer-busy']);
    } finally {
      (autoSyncEngine as any).executeSync = orig;
      autoSyncEngine.destroy();
    }
    const src = read('src/services/sync/autoSyncEngine.ts');
    // CROSS165-X3 widened the manual set (Force Full/Repair too) via
    // isManualSyncTrigger — same two failure paths, new spelling.
    assert.equal((src.match(/!isManualSyncTrigger\(trigger\)\) this\.recordFailure/g) || []).length, 2,
      'both failure paths skip manual-trigger quarantine counting');
  });

  await check('07-1/2/4 SmartBackup commit base-authoritative, partial fold, replace tombstones', () => {
    const s = read('src/components/SmartBackupCenter.tsx');
    assert.ok(s.includes('const baseIds = new Set(fullLocalLessons.map'), 'lessons base ids');
    assert.ok(s.includes('const baseIds = new Set(fullLocalPayments.map'), 'payments base ids');
    assert.ok(s.includes('.filter(l => activeMap.has(l.id) || !baseIds.has(l.id))'), 'purged lesson not re-added');
    assert.ok(s.includes('.filter(p => activeMap.has(p.id) || !baseIds.has(p.id))'), 'purged payment not re-added');
    for (const cat of ['availability', 'templates', 'meeting_links']) {
      assert.ok(s.includes(`selectedRestoreCategories.includes('${cat}')`), `${cat} folded`);
    }
    assert.ok(s.includes("restoreMode === 'replace'\n              ? mergeRecentlyDeleted("), 'replace adopts tombstone union');
    assert.ok(!s.includes("if (restoreMode === 'smart' || restoreMode === 'merge') {\n          try {\n            setRecentlyDeleted"), 'adoption not gated to smart/merge');
  });

  await check('07-2/3 AppContext simple-restore fold + clear-trash payments', () => {
    const s = read('src/context/AppContext.tsx');
    assert.ok(s.includes('hasWorkingHours') && s.includes('hasTemplates') && s.includes('hasMeetingLinks'));
    assert.ok(s.includes('paymentIdsBeingPurged'), 'trashed payments purged on clear-all');
    assert.ok(s.includes("type: 'payment' as const, purgedAt: nowStr"), 'payment tombstones created');
  });

  await check('24-1/2/3/6 DataHealth single scope, soft-deleted, busy/error, unique totals', () => {
    const s = read('src/components/DataHealthCenterModal.tsx');
    // Integrator: scope predicate rewritten as (!singleItemId || ...)
    // in every category; single-delete still honours singleItemId.
    // Stale pin updated: single scope is now the shared inScope()
    // predicate with trimmed ids (trimId33) used by attendance/hw/exam,
    // and soft-delete checks are isDeletedRecord/isLiveActiveRecord
    // (variant spellings, archived never purgeable) — stronger.
    assert.ok(s.includes('(!singleItemId || trimId33(l.id) === trimId33(singleItemId))'), 'attendance/hw/exam single scope');
    assert.ok(s.includes('!isDeletedRecord(l) && isOrphan(l.groupId)'), 'soft-deleted lessons excluded');
    // Stale pin: payment orphans also cover student-orphan payments
    // (isStudentOrphanPayment) — soft-deleted still excluded first.
    assert.ok(s.includes('!isDeletedRecord(pay) && (isOrphan(pay.groupId) || isStudentOrphanPayment(pay))'), 'soft-deleted payments excluded');
    assert.ok(s.includes('isLiveActiveRecord(st) && isOrphan(st.groupId)'), 'soft-deleted students excluded');
    assert.ok(s.includes('if (cleanupBusy) return;') && s.includes('setCleanupError('), 'busy guard + error');
    assert.ok(s.includes('disabled={cleanupBusy}'), 'confirm/cancel disabled while running');
    assert.ok(s.includes('const lessonIds = new Set<string>()'), 'unique orphan total');
    assert.ok(!s.includes('Math.max(0.01'), 'no fabricated recovered/storage floor');
    assert.ok(s.includes('navigator.storage?.estimate'), 'real storage estimate');
    assert.ok(s.includes('window.localStorage.getItem(k)'), 'real localStorage bytes');
  });

  await check('24-5 HOD corrupt guard + 24-7 setup quota guards', () => {
    const app = read('src/App.tsx');
    assert.ok(app.includes('hodVisitsCorrupt'), 'corrupt HOD visits detected');
    assert.ok(app.includes('leaving stored bytes untouched'), 'corrupt bytes preserved');
    const wiz = read('src/components/SetupWizard.tsx');
    assert.ok(!/^\s+localStorage\.setItem\('dl_setup_completed'/m.test(wiz),
      'no bare dl_setup_completed write');
    assert.equal((wiz.match(/try \{ localStorage\.setItem\('dl_setup_completed'/g) || []).length, 4);
  });

  storageMod.__setSimulatePrimaryDbForTests(false);
  console.log(`✅ review20Fix165E: ${passed} checks passed`);
}

run().catch((err) => { console.error(err); process.exit(1); });
