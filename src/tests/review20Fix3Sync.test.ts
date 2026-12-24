import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review20 FIX3 SYNC-DELTA: army16 backup (6), broad-sync #5/#6,
// army17 OTA #3, partials broad #7/#8 + army17 #1/#2.
// Behavioural where importable in Node; source assertions for
// React wiring that needs a device/browser.

const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memStorage.set(k, String(v)); },
  removeItem: (k: string) => { memStorage.delete(k); },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() { return memStorage.size; }
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { reload: () => {} }
};
(globalThis as any).document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  hidden: false,
  visibilityState: 'visible'
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

async function run() {
  const storageMod = await import('../services/storageService');
  const { storage } = storageMod;
  storageMod.__setSimulatePrimaryDbForTests(true);
  const backupEngine = await import('../utils/backupEngine');

  // ---- army16 P3-5: dedupeById newest wins, tombstone wins ties ----
  await check('dedupeById keeps newest copy; tombstone wins ties; order stable', () => {
    const out = backupEngine.dedupeById([
      { id: 'a', name: 'old', updatedAt: 1000 },
      { id: 'b', name: 'bee', updatedAt: 1000 },
      { id: 'a', name: 'new', updatedAt: 2000 },
      { id: 'c', name: 'live', updatedAt: 3000 },
      { id: 'c', name: 'gone', updatedAt: 3000, deleted: true },
      { id: 'd', name: 'newer-live', updatedAt: 5000 },
      { id: 'd', name: 'older-tomb', updatedAt: 4000, deleted: true },
      { name: 'no-id' } as any
    ]);
    assert.deepEqual(out.map((x: any) => x.name), ['new', 'bee', 'gone', 'newer-live', 'no-id']);
    // ISO / numeric-string stamps compare as real timestamps
    const iso = backupEngine.dedupeById([
      { id: 'x', v: 1, updatedAt: '2026-01-02T00:00:00.000Z' },
      { id: 'x', v: 2, updatedAt: '2026-01-01T00:00:00.000Z' }
    ] as any);
    assert.equal((iso[0] as any).v, 1);
  });

  // ---- army16 P3-6: import avatar ceiling + dropped count ----
  await check('validate: 12MB of avatars in a fitting backup survive import', () => {
    const big = 'data:image/png;base64,' + 'A'.repeat(3_000_000);
    const payload = {
      version: '2.0.0',
      data: {
        groups: [], lessons: [], payments: [], notifications: [],
        students: [1, 2, 3, 4].map((i) => ({
          id: `s${i}`, name: `Student ${i}`, avatarUrl: big, updatedAt: 1000
        }))
      }
    };
    const res = backupEngine.validateAndSanitizeBackupPayload(payload);
    assert.equal(res.isValid, true);
    assert.equal(res.droppedAvatarCount ?? 0, 0, 'no silent drop under import ceiling');
    assert.ok(res.data.students.every((s: any) => s.avatarUrl), 'all photos kept');
  });

  await check('validate: avatars over import ceiling drop largest + warn with count', () => {
    const huge = 'data:image/png;base64,' + 'B'.repeat(3_500_000);
    const payload = {
      version: '2.0.0',
      data: {
        groups: [], lessons: [], payments: [], notifications: [],
        students: [1, 2, 3, 4, 5, 6].map((i) => ({
          id: `s${i}`, name: `Student ${i}`, avatarUrl: huge, updatedAt: 1000
        }))
      }
    };
    const res = backupEngine.validateAndSanitizeBackupPayload(payload);
    assert.equal(res.isValid, true);
    assert.equal(res.droppedAvatarCount, 1);
    assert.ok(res.warnings?.[0].includes('1 student photo'));
    assert.equal(res.data.students.filter((s: any) => s.avatarUrl).length, 5);
  });

  // ---- broad-sync #5: durable read-back is value + marker aware ----
  await check('verifyDurableReadBack: stale durable copy does not verify', async () => {
    await storage.setItem('fix3_key', { v: 'new' });
    await storage.flushPendingWrites();
    assert.equal(await storage.verifyDurableReadBack(['fix3_key']), true);
    assert.equal(await storage.verifyDurableReadBackValue('fix3_key', { v: 'new' }), true);
    assert.equal(await storage.verifyDurableReadBackValue('fix3_key', { v: 'other' }), false);
    // Simulate a write that landed as the pre-restore value: durable
    // primary holds stale, session memory holds the restored value.
    // (Direct primary poke via a second key write + mirror marker
    // is covered below; here memory-vs-durable mismatch via hook:)
    storageMod.__setStorageFailureHookForTests((op: string, key: string) => {
      if (op === 'set' && key === 'fix3_key') throw new Error('disk full');
    });
    const p = storage.setItem('fix3_key', { v: 'restored' });
    p.catch(() => {});
    assert.equal(await storage.verifyDurableReadBack(['fix3_key']), false,
      'failed flush must not verify');
    storageMod.__setStorageFailureHookForTests(null);
    await storage.flushPendingWrites().catch(() => {});
  });

  await check('verifyDurableReadBackValue: diverged mirror wins over stale primary', async () => {
    await storage.setItem('fix3_div', { v: 'stale-primary' });
    await storage.flushPendingWrites();
    // Primary write fails, mirror keeps the new value + marker.
    storageMod.__setSimulatePrimaryDbWriteFailureForTests(true);
    const p = storage.setItem('fix3_div', { v: 'new-mirror' });
    await assert.rejects(p);
    storageMod.__setSimulatePrimaryDbWriteFailureForTests(false);
    assert.ok(memStorage.has('__dl_storage_diverged__fix3_div'), 'marker written');
    assert.equal(
      await storage.verifyDurableReadBackValue('fix3_div', { v: 'new-mirror' }), true,
      'mirror is the durable truth');
    assert.equal(
      await storage.verifyDurableReadBackValue('fix3_div', { v: 'stale-primary' }), false,
      'stale primary must not false-verify');
    assert.equal(await storage.verifyDurableReadBack(['fix3_div']), true,
      'presence+value verify against mirror/memory');
  });

  await check('executeAtomicBackupCommit verifies value, rolls back on mismatch', async () => {
    const store = new Map<string, any>([['k1', { v: 'old' }]]);
    let applied: any = null;
    const adapter: any = {
      getItem: async (k: string) => store.get(k) ?? null,
      // persist lands a stale copy (the broad #5 scenario)
      setItem: async (k: string, v: any) => { store.set(k, v?.v === 'new' ? { v: 'stale' } : v); },
      removeItem: async (k: string) => { store.delete(k); },
      verifyDurableReadBack: async () => true, // presence-only would pass
      verifyDurableReadBackValue: async (k: string, expected: any) =>
        JSON.stringify(store.get(k)) === JSON.stringify(expected)
    };
    await assert.rejects(
      () => backupEngine.executeAtomicBackupCommit([{
        key: 'k1', nextValue: { v: 'new' }, prevStateValue: { v: 'old' },
        applyState: (v: any) => { applied = v; }
      }], { storageAdapter: adapter }),
      /readback verification failed/
    );
    assert.deepEqual(store.get('k1'), { v: 'old' }, 'rolled back');
    assert.deepEqual(applied, { v: 'old' }, 'state rolled back');
  });

  // ---- broad-sync #6: pending outbox origin bucket ----
  await check('calculatePendingOutbox agrees with delta builder without originDeviceId', async () => {
    const delta = await import('../services/sync/deltaBuilder');
    await delta.preloadSyncDeltaModules(); // Bundle E
    const record: any = { id: 'r1', name: 'Rec', originRevision: 5, updatedAt: 1_000_000 };
    const watermarks: any = { peer1: { myphone: 5 } };
    const peers: any = [{ deviceId: 'peer1', deviceName: 'P', lastSyncedTimestamp: 2_000_000 }];
    const outbox = delta.calculatePendingOutbox(
      watermarks, { students: [record] }, peers, 'myphone');
    assert.equal(outbox.totalCount, 0, 'already-seen revision is not pending');
    const built = delta.buildOutboundDelta(
      'peer1', watermarks, { students: [record] },
      { id: 'myphone', name: 'Me' }, { peerLastSynced: 2_000_000 });
    assert.equal(built.metadata.totalEntitiesCount, 0, 'delta agrees: nothing to send');
    // Unseen revision still pending with the real device id.
    const unseen = delta.calculatePendingOutbox(
      { peer1: { myphone: 4 } }, { students: [record] }, peers, 'myphone');
    assert.equal(unseen.totalCount, 1);
  });

  // ---- broad-sync #7: auto-backup index lock ----
  // Integrator: payloads carry a known backup section — Team25 now
  // refuses unusable snapshot data ('{"a":1}' listed as restorable).
  await check('save/delete auto-backup race: index stays consistent', async () => {
    const snaps = await import('../services/autoBackupSnapshots');
    await snaps.saveAutoBackupSnapshot({
      date: '2026-12-01', timestamp: 't1', data: '{"students":[]}', retentionCount: 10
    });
    await snaps.saveAutoBackupSnapshot({
      date: '2026-12-02', timestamp: 't2', data: '{"groups":[]}', retentionCount: 10
    });
    // Fire delete + save concurrently; either order must leave a
    // listed snapshot restorable and the new one listed.
    await Promise.all([
      snaps.deleteAutoBackupSnapshot('2026-12-01'),
      snaps.saveAutoBackupSnapshot({
        date: '2026-12-03', timestamp: 't3', data: '{"lessons":[]}', retentionCount: 10
      })
    ]);
    const metas = await snaps.listAutoBackupSnapshots();
    assert.deepEqual(metas.map((m) => m.date).sort(), ['2026-12-02', '2026-12-03']);
    for (const m of metas) {
      assert.ok(await snaps.readAutoBackupSnapshotData(m.date), `${m.date} restorable`);
    }
    // Corrupt index still refuses save + delete under the lock.
    await storage.setItem(snaps.AUTO_BACKUP_HISTORY_INDEX_KEY, '{corrupt');
    await storage.flushPendingWrites();
    await assert.rejects(() => snaps.saveAutoBackupSnapshot({
      // Integrator: usable payload, so the corrupt-index refusal is
      // what rejects (Team25 unusable-data guard fires first on '{}').
      date: '2026-12-04', timestamp: 't4', data: '{"students":[]}', retentionCount: 10
    }), /corrupt/);
    await assert.rejects(() => snaps.deleteAutoBackupSnapshot('2026-12-02'), /corrupt/);
  });

  // ---- broad-sync #8: APK pagination ----
  await check('checkForAppUpdate: re-created old release cannot shadow newer build', async () => {
    const appUpdate = await import('../shared/appUpdate');
    const release = (tag: string) => ({
      tag_name: tag,
      assets: [{
        name: 'app-release.apk',
        browser_download_url:
          `https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/${tag}/app-release.apk`,
        size: 1000
      }]
    });
    const filler = Array.from({ length: 99 }, (_, i) => release(`ota-${i}`));
    const page1 = [release('apk-440'), ...filler]; // full page, old build first
    const page2 = [release('apk-447')];
    let calls = 0;
    const fetchImpl = (async (url: string) => {
      calls++;
      const page = Number(new URL(url).searchParams.get('page'));
      return { ok: true, status: 200, json: async () => (page === 1 ? page1 : page2) };
    }) as any;
    // Running 747 (=300+447): page1 best 740 <= running, must walk on.
    const res = await appUpdate.checkForAppUpdate(740, fetchImpl);
    assert.equal(res.status, 'update-available');
    if (res.status === 'update-available') assert.equal(res.latest.tag, 'apk-447');
    assert.equal(calls, 2);
    // Short first page = last page: one request, up-to-date.
    calls = 0;
    const shortFetch = (async () => {
      calls++;
      return { ok: true, status: 200, json: async () => [release('apk-447')] };
    }) as any;
    const up = await appUpdate.checkForAppUpdate(747, shortFetch);
    assert.equal(up.status, 'up-to-date');
    assert.equal(calls, 1, 'normal up-to-date check stays one request');
  });

  // ---- source wiring: army16 P2-1/P3-2/P3-3/P3-4, army17 #1/#2/#3 ----
  await check('source wiring: rollback picker/homework, erase guard, Escape, picker WTA, OTA guards', () => {
    const ctx = read('src/context/AppContext.tsx');
    assert.ok(ctx.includes('homeworkAssignments: [...getLocalAssignments()]'), 'P2-1 capture hw');
    assert.ok(ctx.includes('writeSyncedPickerNames(preImport.pickerNames ?? [], false)'), 'P2-1 picker []');
    assert.ok(ctx.includes('writeLocalAssignmentsForScope(preImport.homeworkAssignments'), 'P2-1 restore hw');
    assert.ok(ctx.includes('writeLocalSubmissionsForScope(preImport.homeworkSubmissions'), 'P2-1 restore subs');
    assert.ok(ctx.includes("syncState.localDeviceId,"), 'broad6 caller passes device id');

    const gc = read('src/components/GoogleCloudSyncCard.tsx');
    assert.ok(gc.includes('eraseBusyOwnerRef'), 'P3-2 owner ref');
    assert.ok(gc.includes('if (ownsActionLoading) setActionLoading(null)'), 'P3-2 finally ownership');
    assert.ok(!gc.includes("document.querySelector('[data-drill-in-page]')"), 'P3-3 no ancestor bail');
    assert.ok(gc.includes('page.contains(topEl)'), 'P3-3 ancestor ignored');

    const sbc = read('src/components/SmartBackupCenter.tsx');
    assert.ok(!sbc.includes('new Set([...localPicker'), 'P3-4 no picker union');
    assert.ok(sbc.includes('finalPickerNames = [...(data as any).pickerNames]'), 'P3-4 winner-takes-all');
    assert.ok(sbc.includes('validation.droppedAvatarCount'), 'P3-6 warning surfaced');

    const card = read('src/components/AppUpdateCard.tsx');
    assert.ok(card.includes('otaActionRef') && card.includes('apkActionRef'), 'army17#3 ref guards');
    assert.ok(card.includes('if (otaActionRef.current) return;'), 'army17#3 ota guard entry');
    assert.ok(card.includes('if (apkActionRef.current) return;'), 'army17#3 apk guard entry');
    assert.ok(!card.includes('void readReadyApkRecord();'), 'army17#2 dead read-back gone');
    assert.ok(card.includes('setPersistFailed(!writeWifiOnlyUpdateSetting(next))'), 'army17#1 boolean used');
    assert.ok(card.includes('setPersistFailed(!writeReadyApkRecord({'), 'army17#2 boolean used');

    const hook = read('src/hooks/useAutomatedDailyBackup.ts');
    assert.ok(hook.includes('await saveAutoBackupSnapshot({'), 'broad7 hook delegates');
  });

  console.log(`review20Fix3Sync: ${passed} checks passed`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
