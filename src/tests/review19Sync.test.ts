import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review-19 lane: storage/backup/sync/OTA/native-widget/notifications
// items 5, 6, 17, 18, 19, 20, 21, 22, 23, 24, 43, 44.
// (Checklist mislabels the backup-index item as a second 45; it is 43.)
// Behavioural where importable in Node; source assertions for the
// Java/device wiring that cannot run here.

const memStorage = new Map<string, string>();
let quotaFull = false;
let removeThrows = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    if (quotaFull) {
      const err: any = new Error('quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    memStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    if (removeThrows) throw new Error('remove failed');
    memStorage.delete(k);
  },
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

  // ---------- 5: quota eviction must not delete the newest mirror ----------
  await check('5: diverged mirror survives quota eviction; redundant mirror is evicted', async () => {
    // Confirm both keys in the primary DB. Heavy keys are no longer
    // mirrored redundantly while the primary holds them (R46/TEST-FIX1:
    // mirrors refilled the full localStorage); the mirror appears only
    // as the sole copy when a primary write fails (below).
    let p = storage.setItem('dl_lernstudio_sets', [{ id: 'old-set' }]);
    await storage.flushPendingWrites(); await p;
    p = storage.setItem('dl_web_scheduled_notifications', [{ id: 1 }]);
    await storage.flushPendingWrites(); await p;
    assert.ok(!memStorage.has('dl_lernstudio_sets'), 'no redundant mirror while primary holds it');
    assert.ok(!memStorage.has('dl_web_scheduled_notifications'), 'no redundant mirror while primary holds it');

    // Primary write fails, mirror takes the newest value (diverged).
    storageMod.__setSimulatePrimaryDbWriteFailureForTests(true);
    p = storage.setItem('dl_lernstudio_sets', [{ id: 'new-set' }]);
    const rejection = assert.rejects(p);
    await storage.flushPendingWrites().catch(() => {});
    await rejection;
    storageMod.__setSimulatePrimaryDbWriteFailureForTests(false);
    assert.ok(
      (memStorage.get('dl_lernstudio_sets') || '').includes('new-set'),
      'mirror holds the newest value'
    );
    assert.ok(memStorage.has('__dl_storage_diverged__dl_lernstudio_sets'), 'divergence marker set');

    // Quota-full write of another key triggers heavy-key eviction.
    // Seed a legacy redundant mirror (confirmed in primary, not
    // diverged) as the eviction control.
    memStorage.set('dl_web_scheduled_notifications', JSON.stringify([{ id: 1 }]));
    quotaFull = true;
    const saved = storageMod.safeLocalStorageSetItem('dl_some_other_key', 'x'.repeat(64), false);
    quotaFull = false;
    assert.equal(saved, false);
    assert.ok(
      (memStorage.get('dl_lernstudio_sets') || '').includes('new-set'),
      'newest (diverged) mirror was NOT evicted'
    );
    assert.ok(
      !memStorage.has('dl_web_scheduled_notifications'),
      'confirmed-redundant mirror was evicted (control)'
    );
    // And the read path still serves the newest value, not the stale primary.
    storageMod.__clearMemoryStoreOnlyForTests();
    const served: any = await storage.getItem('dl_lernstudio_sets');
    assert.equal(served?.[0]?.id, 'new-set');
  });

  // ---------- 6: corrupt backup wrapper ----------
  const backup = await import('../utils/backupEngine');
  await check('6: corrupt wrapper with valid sibling lists is refused, never empty-applied', () => {
    const siblings = {
      version: '2.0.0',
      students: [{ id: 's1', name: 'A' }],
      groups: [{ id: 'g1', name: 'G' }],
      lessons: [{ id: 'l1' }]
    };
    for (const corrupt of ['junk', [], 42, null, true]) {
      const res = backup.validateAndSanitizeBackupPayload({ ...siblings, data: corrupt });
      assert.equal(res.isValid, false, `data=${JSON.stringify(corrupt)} refused`);
      assert.equal(backup.hasBackupSection({ ...siblings, data: corrupt }, 'students'), false);
    }
    const workspace: any = {
      students: [{ id: 'keep-s' }], groups: [{ id: 'keep-g' }], lessons: [{ id: 'keep-l' }],
      payments: [], recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] }
    };
    const merged = backup.mergeBackupPayloadIntoWorkspace(workspace, { ...siblings, data: 'junk' });
    assert.equal(merged.isValid, false);
    assert.equal(merged.mergedWorkspace.students[0].id, 'keep-s', 'existing students untouched');
    // Controls: flat legacy shape and proper wrapper still validate.
    assert.equal(backup.validateAndSanitizeBackupPayload({ ...siblings }).isValid, true);
    assert.equal(
      backup.validateAndSanitizeBackupPayload({ version: '2.0.0', data: { students: [], groups: [], lessons: [] } }).isValid,
      true
    );
    assert.equal(backup.hasBackupSection({ ...siblings }, 'students'), true);
  });

  // ---------- 19: sync event queue load failure ----------
  await check('19: failed queue load retains events and never overwrites the stored queue', async () => {
    const queueMod = await import('../services/sync/syncEventQueue');
    const storedEvent = {
      id: 'evt_stored', type: 'session_cancelled',
      payload: { lessonId: 'lesson-old' }, timestamp: Date.now(), deviceId: 'dev1'
    };
    let p = storage.setItem('dl_sync_outgoing_events', [storedEvent]);
    await storage.flushPendingWrites(); await p;
    queueMod.__resetSyncEventQueueForTests();

    storageMod.__setStorageFailureHookForTests((op, key) => {
      if (op === 'get' && key === 'dl_sync_outgoing_events') throw new Error('transient load failure');
    });
    const retained = await queueMod.syncEventQueue.enqueue(
      'session_cancelled', { lessonId: 'lesson-new' }, 'dev1'
    );
    // Stored queue untouched by the enqueue during the outage.
    const storedNow: any = storageMod.__getSimulatedPrimaryDbValueForTests('dl_sync_outgoing_events');
    assert.deepEqual(storedNow.map((e: any) => e.id), ['evt_stored']);
    // A clear during the outage is remembered, not saved over.
    await queueMod.syncEventQueue.clearEvents(['evt_stored']);
    const storedAfterClear: any = storageMod.__getSimulatedPrimaryDbValueForTests('dl_sync_outgoing_events');
    assert.deepEqual(storedAfterClear.map((e: any) => e.id), ['evt_stored']);
    storageMod.__setStorageFailureHookForTests(null);

    // Load recovers: retained event present, cleared stored event gone.
    const pending = await queueMod.syncEventQueue.getPendingEvents();
    assert.deepEqual(pending.map((e) => e.id), [retained.id]);
    const storedFinal: any = storageMod.__getSimulatedPrimaryDbValueForTests('dl_sync_outgoing_events');
    assert.deepEqual(storedFinal.map((e: any) => e.id), [retained.id]);
    queueMod.__resetSyncEventQueueForTests();
  });

  // ---------- 43: duplicate date in daily-backup index ----------
  await check('43: duplicated index date dedupes; prune never drops a kept date', async () => {
    const snaps = await import('../services/autoBackupSnapshots');
    const metas = [
      { date: '2026-12-17', timestamp: 't3', byteSize: 10 },
      { date: '2026-12-17', timestamp: 't3-dup', byteSize: 10 },
      { date: '2026-12-16', timestamp: 't2', byteSize: 10 },
      { date: '2026-12-15', timestamp: 't1', byteSize: 10 }
    ];
    assert.deepEqual(
      snaps.dedupeAutoBackupSnapshotMetas(metas).map((m) => m.date),
      ['2026-12-17', '2026-12-16', '2026-12-15']
    );
    const kept = snaps.pruneAutoBackupSnapshotMetas(metas, 2);
    assert.deepEqual(kept.map((m) => m.date), ['2026-12-17', '2026-12-16'],
      'cap slots go to distinct dates, not the duplicate');
    // Read path dedupes a stored duplicated index.
    const p = storage.setItem(snaps.AUTO_BACKUP_HISTORY_INDEX_KEY, JSON.stringify(metas));
    await storage.flushPendingWrites(); await p;
    const index = await snaps.readAutoBackupSnapshotIndex();
    assert.deepEqual(index.map((m) => m.date), ['2026-12-17', '2026-12-16', '2026-12-15']);
    // Service never deletes a date the kept index still lists
    // (storage moved out of the hook, Review20 backup).
    const svc = read('src/services/autoBackupSnapshots.ts');
    assert.ok(svc.includes('!keptDates.has(m.date)'));
  });

  // ---------- 44: future presence timestamp ----------
  await check('44: far-future lastSeen is clamped; ghost cannot live forever', async () => {
    const presence = await import('../services/sync/presenceRoom');
    presence.__resetPresenceSigningForTests();
    const now = Date.now();
    assert.equal(presence.clampPresenceLastSeen(now + 10 * 365 * 24 * 3600 * 1000, now), now);
    assert.equal(presence.clampPresenceLastSeen(now - 1000, now), now - 1000);
    assert.equal(presence.clampPresenceLastSeen(0, now), now);

    // Signed proof (fresh ts) + far-future unsigned lastSeen.
    const device = {
      deviceId: 'dev-ghost', deviceName: 'Ghost Phone',
      permanentPeerId: 'glueck-dev-dev-ghost', platform: 'android'
    };
    const proof = await presence.signPresenceAnnounce(device as any);
    assert.ok(proof, 'signed proof available in Node');
    const verified = await presence.filterVerifiedPresenceMembers(
      [{ ...device, lastSeen: now + 10 * 365 * 24 * 3600 * 1000, ...proof }],
      'dev-self'
    );
    assert.equal(verified.length, 1);
    assert.ok(verified[0].lastSeen <= Date.now(), 'lastSeen clamped to receipt time');
    presence.__resetPresenceSigningForTests();
  });

  // ---------- 21: widget chronological sort ----------
  await check('21: widget cap selection sorts 12h times chronologically', async () => {
    const { selectWidgetScheduleLessons } = await import('../services/widgetService');
    const lessons: any[] = [
      { id: 'pm3', date: '2026-12-18', time: '3:00 PM', status: 'scheduled' },
      { id: 'am10', date: '2026-12-18', time: '10:00 AM', status: 'scheduled' },
      { id: 'am9', date: '2026-12-18', time: '9:00 AM', status: 'scheduled' }
    ];
    const kept = selectWidgetScheduleLessons(
      lessons, '2026-12-18', '2026-12-18', '2026-12-18', 2
    );
    assert.deepEqual(kept.map((l) => l.id), ['am9', 'am10'],
      'text sort would have kept am10+pm3');
    const java = read('android/app/src/main/java/com/glueck/app/ScheduleDayWidgetFactory.java');
    assert.ok(java.includes('parseTimeToMinutes(a.rawTime)'));
    assert.ok(!java.includes('a.rawTime.compareTo(b.rawTime)'));
    assert.ok(read('src/services/widgetService.ts').includes('rawTime: formatTime(parseTimeForSort(')); // round5: corrupt time not clamped to 23:00
  });

  // ---------- 20: excluded OTA version vs post-download timers ----------
  await check('20: excluded version is never re-parked, even when expected', async () => {
    const ota = await import('../shared/otaUpdate');
    const bundles = [{ id: 'b1', version: 'vExcluded', status: 'pending', downloaded: new Date().toISOString() }];
    assert.equal(
      ota.pickReadyBundleFromDevice(bundles, 'vRunning', 'vExcluded', ['vExcluded']),
      null,
      'timer reconcile with expectedVersion must not revive an excluded bundle'
    );
    assert.deepEqual(
      ota.pickReadyBundleFromDevice(bundles, 'vRunning', 'vExcluded', []),
      { id: 'b1', version: 'vexcluded' },
      'control: not excluded parks normally (canonical lowercase SHA key, R38)'
    );
    const src = read('src/shared/otaUpdate.ts');
    assert.ok(src.includes('excluded after parking'), 'reconcile refuses a discarded parked bundle');
    assert.ok(src.includes('excluded while downloading'), 'download completion refuses to revive');
  });

  // ---------- 17: response slices per exchange ----------
  await check('17: overlapping exchanges with one peer serve only their own slices', async () => {
    const server = await import('../services/sync/localServer');
    const { assessChunkedResponseCompleteness } = await import('../services/sync/deltaBuilder');
    server.__clearResponseSliceCacheForTests();
    const bigDelta = (prefix: string): any => ({
      senderDeviceId: 'peer1', senderDeviceName: 'Peer', peerWatermarks: {},
      records: {
        students: Array.from({ length: 300 }, (_, i) => ({ id: `${prefix}-s${i}` })),
        groups: Array.from({ length: 300 }, (_, i) => ({ id: `${prefix}-g${i}` }))
      }
    });
    const a0 = server.resolveResponseSlice({
      peerId: 'peer1', outboundDelta: bigDelta('A'), wantedIndex: 0,
      isContinuation: false, exchangeId: 'xchg-A'
    });
    const b0 = server.resolveResponseSlice({
      peerId: 'peer1', outboundDelta: bigDelta('B'), wantedIndex: 0,
      isContinuation: false, exchangeId: 'xchg-B'
    });
    assert.equal(a0?.exchangeId, 'xchg-A');
    assert.equal(b0?.exchangeId, 'xchg-B');
    // Continuations after the other exchange overwrote nothing.
    const a1 = server.resolveResponseSlice({
      peerId: 'peer1', outboundDelta: bigDelta('A2'), wantedIndex: 1,
      isContinuation: true, exchangeId: 'xchg-A'
    });
    const b1 = server.resolveResponseSlice({
      peerId: 'peer1', outboundDelta: bigDelta('B2'), wantedIndex: 1,
      isContinuation: true, exchangeId: 'xchg-B'
    });
    const idsOf = (d: any) => Object.values(d.records).flat().map((r: any) => r.id);
    assert.ok(idsOf(a1).every((id: string) => id.startsWith('A-')), 'A continuation serves A records');
    assert.ok(idsOf(b1).every((id: string) => id.startsWith('B-')), 'B continuation serves B records');
    // Mixed-exchange slice set is inconsistent, never complete.
    const mixed = assessChunkedResponseCompleteness([
      { ...a0, chunk: { index: 0, total: 2 } } as any,
      { ...b1, chunk: { index: 1, total: 2 } } as any
    ]);
    assert.equal(mixed.complete, false);
    assert.equal(mixed.inconsistent, true);
    server.__clearResponseSliceCacheForTests();
    const client = read('src/services/sync/syncClient.ts');
    assert.ok(client.includes("const exchangeId = 'xchg_'"), 'client stamps one id per exchange');
  });

  // ---------- 18: pairing must not resurrect an unpaired device ----------
  await check('18: pair writes merge into fresh state on both sides', () => {
    const server = read('src/services/sync/localServer.ts');
    assert.ok(server.includes('const freshState = getCurrentDataSourceState() || state;'));
    assert.ok(server.includes("pinShape41(freshState.pairingPin) !== pinShape41(submittedPin)"),
      'PIN regenerated during the wait refuses the stale pairing');
    const ctx = read('src/context/AppContext.tsx');
    assert.ok(ctx.includes('const addPairedPeer = useCallback'));
    assert.ok(ctx.includes('const current = syncStateRef.current;'));
    for (const f of [
      'src/components/Header.tsx',
      'src/components/desktop/DesktopSidebar.tsx',
      'src/components/desktop/DesktopTopBar.tsx'
    ]) {
      const src = read(f);
      assert.ok(src.includes('await addPairedPeer(pairedPeer);'), `${f} merges fresh`);
      assert.ok(
        !src.includes('...(syncState.pairedPeers || []).filter((p) => p.deviceId !== pairedPeer.deviceId)'),
        `${f} no stale-snapshot pair write`
      );
    }
  });

  // ---------- 22: failed cancel blocks scheduling ----------
  await check('22: failed cancel of old notifications blocks the new schedule', async () => {
    const notif = await import('../services/notificationService');
    const { DEFAULT_NOTIFICATION_SETTINGS } = await import('../data/initialData');
    const { formatLocalDate } = await import('../utils/timeUtils');
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const lesson: any = {
      id: 'les_r19', groupId: 'g1', groupName: 'Gruppe', date: formatLocalDate(tomorrow),
      time: '17:00', status: 'scheduled', durationMinutes: 60, updatedAt: 1
    };
    // Web path: cancel = removing the web store; make it fail.
    memStorage.set('dl_web_scheduled_notifications', JSON.stringify([{ id: 424242 }]));
    removeThrows = true;
    const res = await notif.rebuildAllNotificationSchedules(
      { ...DEFAULT_NOTIFICATION_SETTINGS } as any, [lesson], [], [], [], null, 'ar'
    );
    removeThrows = false;
    assert.ok(res.error, 'rebuild reports the cancel failure');
    assert.equal(res.count, 0, 'nothing new scheduled over the failed cancel');
    assert.ok(
      (memStorage.get('dl_web_scheduled_notifications') || '').includes('424242'),
      'old set left in place, not silently replaced'
    );
    // Control: cancel succeeds -> schedule applies.
    const ok = await notif.rebuildAllNotificationSchedules(
      { ...DEFAULT_NOTIFICATION_SETTINGS } as any, [lesson], [], [], [], null, 'ar'
    );
    assert.ok(!ok.error && ok.count > 0, 'control rebuild schedules');
    const src = read('src/services/notificationService.ts');
    assert.ok(src.includes('scheduling the new batch over a failed cancel'));
  });

  // ---------- 23: APK re-download preserves the ready file ----------
  await check('23: APK download goes to a temp file; install blocked mid-download', () => {
    const java = read('android/app/src/main/java/com/glueck/app/AppUpdateInstallerPlugin.java');
    assert.ok(java.includes('APK_TEMP_FILE_NAME = "app-release.apk.part"'));
    assert.ok(java.includes('new FileOutputStream(tempFile)'), 'stream writes the temp file');
    assert.ok(java.includes('tempFile.renameTo(outFile)'), 'verified temp replaces ready atomically');
    assert.ok(!java.includes('new FileOutputStream(outFile)'), 'never streams over the ready APK');
    // The only outFile.delete() left is the rename fallback.
    assert.equal((java.match(/outFile\.delete\(\)/g) || []).length, 1);
    assert.ok(java.includes('never install while a download is running'));
    const card = read('src/components/AppUpdateCard.tsx');
    assert.ok(card.includes('cancelled re-download no longer destroys'));
  });

  // ---------- 24: timer service restart ----------
  await check('24: killed timer service restores notification + ticker on sticky restart', () => {
    const java = read('android/app/src/main/java/com/glueck/app/LiveTimerService.java');
    assert.ok(java.includes('if (intent == null)'), 'null-intent restart handled');
    assert.ok(java.includes('restorePersistedState()'), 'persisted state restored');
    assert.ok(java.includes('persistState();'), 'state persisted on ticker start');
    assert.ok(java.includes('clearPersistedState();'), 'deliberate stop clears persisted state');
    // Restore path starts the ticker (which startForegrounds), or stops cleanly.
    const restartBlock = java.slice(java.indexOf('if (intent == null)'));
    assert.ok(restartBlock.indexOf('startTicker()') < restartBlock.indexOf('START_NOT_STICKY'));
  });

  storageMod.__setSimulatePrimaryDbForTests(false);
  console.log(`\nreview19Sync: ${passed} checks passed`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
