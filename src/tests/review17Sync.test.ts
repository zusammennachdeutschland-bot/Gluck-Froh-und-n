import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review-17 sync/storage/notifications/widget stream: items 11-15, 30-37.
// Behavioural where importable in Node; source assertions for the
// App/AppContext/Android paths (same precedent as review13/14Sync).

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
  const withFastFlush = async <T>(fn: () => Promise<T>): Promise<T> => {
    // R20-syncfix: flush rethrows write failures; fn's result is asserted.
    const timer = setInterval(() => { void storage.flushPendingWrites().catch(() => {}); }, 5);
    try { return await fn(); } finally { clearInterval(timer); try { await storage.flushPendingWrites(); } catch { /* asserted via fn */ } }
  };
  const fastSet = async (key: string, value: unknown) => {
    const p = storage.setItem(key, value);
    await storage.flushPendingWrites();
    await p;
  };

  // ---------- 12: 12-hour / Arabic-numeral times ----------
  const { parseTimeForSort, formatLocalDate } = await import('../utils/timeUtils');
  const { getCairoDateWithTime, rebuildAllNotificationSchedules, getPendingScheduledNotifications } =
    await import('../services/notificationService');
  const { DEFAULT_NOTIFICATION_SETTINGS } = await import('../data/initialData');

  await check('12: parseTimeForSort honours PM / Arabic numerals', () => {
    assert.equal(parseTimeForSort('5:00 PM'), 17 * 60);
    assert.equal(parseTimeForSort('٥:٠٠ م'), 17 * 60);
    assert.equal(parseTimeForSort('12:00 AM'), 0);
    assert.equal(parseTimeForSort('17:00'), 17 * 60);
    assert.equal(parseTimeForSort('garbage'), 0);
  });

  await check('12: getCairoDateWithTime schedules 5:00 PM / ٥:٠٠ م at Cairo 17:00, not invalid/dawn', () => {
    const canonical = getCairoDateWithTime('2026-12-20', '17:00').getTime();
    assert.ok(Number.isFinite(canonical));
    assert.equal(getCairoDateWithTime('2026-12-20', '5:00 PM').getTime(), canonical);
    assert.equal(getCairoDateWithTime('٢٠٢٦-١٢-٢٠', '٥:٠٠ م').getTime(), canonical);
    assert.equal(getCairoDateWithTime('2026-12-20', '5:00 مساءً').getTime(), canonical);
  });

  await check('12: a 5:00 PM lesson actually gets reminders scheduled', async () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const lesson: any = {
      id: 'les_pm', groupId: 'g1', groupName: 'Abendgruppe', date: formatLocalDate(tomorrow),
      time: '5:00 PM', status: 'scheduled', durationMinutes: 60, updatedAt: 1
    };
    const res = await rebuildAllNotificationSchedules(
      { ...DEFAULT_NOTIFICATION_SETTINGS } as any, [lesson], [], [], [], null, 'ar'
    );
    assert.ok(res.count > 0, 'reminders scheduled for the PM lesson');
    const pending = await getPendingScheduledNotifications();
    assert.ok(
      pending.some(n => (n.extra as any)?.lessonId === 'les_pm'),
      'a pending reminder carries the PM lesson id'
    );
  });

  await check('12: Grain title picker trusted match accepts 5:00 PM / Arabic lesson time', async () => {
    const { findTrustedGrainRecordingForLesson } = await import('../components/GrainTitlePicker');
    const start = new Date(); start.setHours(17, 5, 0, 0);
    const rec: any = {
      id: 'rec1', matchStatus: 'automatically_matched', matchedGroupId: 'g1',
      matchedSessionId: 's1', startDatetime: start.toISOString()
    };
    const date = formatLocalDate(start);
    assert.equal(
      findTrustedGrainRecordingForLesson([rec], { id: 'l1', groupId: 'g1', date, time: '5:00 PM' })?.id,
      'rec1'
    );
    assert.equal(
      findTrustedGrainRecordingForLesson([rec], { id: 'l1', groupId: 'g1', date, time: '٥:٠٠ م' })?.id,
      'rec1'
    );
  });

  await check('12: homework follow-up stays visible until the evening lesson', async () => {
    const { getPendingHomeworkFollowUps } = await import('../utils/homeworkFollowUpUtils');
    const today = new Date();
    const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
    const lessons: any[] = [
      { id: 'done1', groupId: 'g1', date: formatLocalDate(yesterday), time: '17:00', status: 'completed' },
      { id: 'next1', groupId: 'g1', date: formatLocalDate(today), time: '11:59 PM', status: 'scheduled' }
    ];
    const pending = getPendingHomeworkFollowUps(lessons, [{ id: 'g1', name: 'G1' } as any]);
    assert.equal(pending.length, 1, 'follow-up visible before the 23:59 lesson');
  });

  await check('12: current-group detection finds the evening group at 17:10', async () => {
    const { detectCurrentScheduledGroup } = await import('../utils/groupScheduleUtils');
    // 2026-12-17 is a Thursday.
    const now = new Date(2026, 11, 17, 17, 10);
    const group: any = {
      id: 'g1', name: 'Abend', schedules: [{ day: 'thursday', time: '5:00 PM' }],
      lessonDurationMinutes: 60
    };
    assert.equal(detectCurrentScheduledGroup([group], now).group?.id, 'g1');
    const arabic: any = { ...group, schedules: [{ day: 'thursday', time: '٥:٠٠ م' }] };
    assert.equal(detectCurrentScheduledGroup([arabic], now).group?.id, 'g1');
  });

  await check('12: immediate-reminder hook parses via parseTime (source)', () => {
    const src = read('src/hooks/useLessonReminders.ts');
    assert.ok(src.includes('parseTime(l.time)'), 'useLessonReminders uses parseTime');
    assert.ok(!src.includes("l.time.split(':')"), 'no raw split parse left');
  });

  // ---------- 11: stale cancel event ----------
  const orch = await import('../services/sync/syncOrchestrator');
  await check('11: stale cancel event cannot cancel restored/completed lesson', () => {
    const evtTs = 1_000_000;
    const restored: any[] = [{ id: 'l1', status: 'scheduled', updatedAt: evtTs + 5000, _fieldUpdatedAt: { status: evtTs + 5000 } }];
    assert.equal(orch.applySessionCancelledEvent(restored, 'l1', evtTs), null, 'restored after cancel: untouched');
    const completed: any[] = [{ id: 'l1', status: 'completed', updatedAt: evtTs - 5000, report: { attendanceStatus: 'completed' } }];
    assert.equal(orch.applySessionCancelledEvent(completed, 'l1', evtTs), null, 'completed: untouched');
    const inProgress: any[] = [{ id: 'l1', status: 'in_progress', updatedAt: evtTs - 5000 }];
    assert.equal(orch.applySessionCancelledEvent(inProgress, 'l1', evtTs), null, 'in progress: untouched');
    const plain: any[] = [{ id: 'l1', status: 'scheduled', updatedAt: evtTs - 5000, version: 3 }];
    const applied = orch.applySessionCancelledEvent(plain, 'l1', evtTs);
    assert.equal(applied?.[0].status, 'cancelled', 'genuine cancel still applies');
    assert.equal(applied?.[0].updatedAt, evtTs, 'stamp is the event time, not now — newer restored record wins the merge');
    assert.equal(applied?.[0]._fieldUpdatedAt.status, evtTs);
    assert.equal(applied?.[0].version, 3, 'no version bump from applying a peer event');
    const legacy: any[] = [{ id: 'l1', status: 'scheduled', updatedAt: 10 }];
    assert.equal(orch.applySessionCancelledEvent(legacy, 'l1', 0)?.[0].status, 'cancelled', 'legacy event without timestamp still applies to a plain scheduled lesson');
  });

  await check('11: both exchange directions use the guarded apply (source)', () => {
    const src = read('src/services/sync/syncOrchestrator.ts');
    assert.equal((src.match(/applySessionCancelledEvent\(/g) || []).length, 3, 'helper + two call sites');
    assert.ok(!src.includes("status: 'cancelled',\n                updatedAt: Date.now()"), 'no unguarded Date.now() cancel stamp left');
  });

  // ---------- 13: HLC re-seed reads before writing ----------
  await check('13: durable re-seed adopts the higher stored clock instead of overwriting it', async () => {
    const hlc = await import('../services/sync/hlcClock');
    // Let the global clock's own boot re-seed settle first, or its
    // completion re-arms the flag between our reset and enable.
    await withFastFlush(async () => { await new Promise(r => setTimeout(r, 100)); });
    hlc.__resetHlcDurablePersistenceForTests();
    const highPt = Date.now() + 10 * 60 * 1000;
    await fastSet(hlc.HLC_STORAGE_KEY, { pt: highPt, c: 7 });
    memStorage.delete(hlc.HLC_STORAGE_KEY); // localStorage seed wiped
    const clock = new hlc.HybridLogicalClock('dev_test');
    assert.ok(clock.getState().pt < highPt, 'fresh clock starts below the stored seed');
    clock.enableDurablePersistence();
    await withFastFlush(async () => {
      for (let i = 0; i < 100 && clock.getState().pt < highPt; i++) {
        await new Promise(r => setTimeout(r, 20));
      }
    });
    assert.ok(clock.getState().pt >= highPt, 'clock re-seeded from the durable copy');
    assert.equal(clock.getState().c, 7, 'logical counter restored too');
    const stored: any = await storage.getItem(hlc.HLC_STORAGE_KEY);
    assert.ok(stored.pt >= highPt, 'stored seed was not erased by the re-seed');
  });

  // ---------- 14 + 35: orchestrator integration ----------
  const makeDs = (state: Record<string, any[]>): any => {
    let syncState: any = {
      localDeviceId: 'dev_A', localDeviceName: 'Device A', localRevisionCounter: 20,
      peerWatermarkTable: {},
      pairedPeers: [{ deviceId: 'dev_B', deviceName: 'Device B', pairingToken: 'tok', lastKnownIp: '127.0.0.1', port: 1, lastSyncedTimestamp: 0 }]
    };
    return {
      state,
      getLocalData() { return state; },
      getSyncState() { return syncState; },
      async saveMergedData(type: string, merged: any[]) { state[type] = merged; },
      async updateSyncState(next: any) { syncState = next; }
    };
  };
  const baseState = (): Record<string, any[]> => ({
    groups: [], students: [], lessons: [], payments: [], financeTransactions: [],
    financeAccounts: [], financeCategories: [], financeRecurring: [],
    financeInstallments: [], financeNotifications: [], schoolNotes: [], notifications: [],
    settings: [{
      id: 'singleton_teacher_settings', updatedAt: 1000, originRevision: 1,
      recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
      dismissedDashboardLessons: []
    }]
  });

  await check('14: payment/finance tombstones sweep local records even with no finance in the delta', async () => {
    orch.__resetPendingPeerExtrasForTests();
    await withFastFlush(async () => {
      await orch.__flushPendingPeerExtrasForTests();
      const state = baseState();
      state.payments = [{ id: 'pay1', amountPaid: 400, updatedAt: 1000 }, { id: 'pay2', amountPaid: 100, updatedAt: 1000 }];
      state.financeTransactions = [{ id: 'pay1', amount: 400, updatedAt: 1000 }, { id: 'tx2', amount: 50, updatedAt: 1000 }];
      state.financeAccounts = [{ id: 'acc1', balance: 999, updatedAt: 1000 }];
      state.financeInstallments = [{ id: 'inst1', updatedAt: 1000 }];
      const ds = makeDs(state);
      const res = await orch.runSyncCycle('dev_B', ds, 'Manual Sync', async () => ({
        senderDeviceId: 'dev_B',
        records: {},
        purgedRecords: [
          { id: 'pay1', type: 'payment', purgedAt: new Date().toISOString(), updatedAt: Date.now(), originRevision: 5 },
          { id: 'inst1', type: 'financeInstallment', purgedAt: new Date().toISOString(), updatedAt: Date.now(), originRevision: 5 }
        ]
      } as any));
      assert.equal(res.success, true);
      assert.deepEqual(state.payments.map((p: any) => p.id), ['pay2'], 'deleted payment swept');
      assert.deepEqual(state.financeTransactions.map((t: any) => t.id), ['tx2'], 'finance transaction swept by payment tombstone id');
      assert.deepEqual(state.financeInstallments, [], 'finance installment swept');
      assert.deepEqual(state.financeAccounts.map((a: any) => a.id), ['acc1'], 'unrelated account untouched');
    });
  });

  await check('35: a failed clear-persist does not resurrect cleared extras next cycle', async () => {
    orch.__resetPendingPeerExtrasForTests();
    await withFastFlush(async () => {
      await orch.__flushPendingPeerExtrasForTests();
      // Cycle 1: peer event applied -> ack owed + persisted.
      const ds1 = makeDs({ ...baseState(), lessons: [{ id: 'les_1', status: 'scheduled', updatedAt: 1000, originRevision: 1 }] });
      const c1 = await orch.runSyncCycle('dev_B', ds1, 'Manual Sync', async () => ({
        senderDeviceId: 'dev_B', records: {},
        syncEvents: [{ id: 'evt_35', type: 'session_cancelled', payload: { lessonId: 'les_1', timestamp: Date.now() } }]
      } as any));
      assert.equal(c1.success, true);
      await orch.__flushPendingPeerExtrasForTests();
      const persisted1: any = await storage.getItem('dl_pending_peer_extras_v1');
      assert.ok((persisted1?.['dev_B']?.appliedEventIds || []).includes('evt_35'), 'ack persisted after cycle 1');

      // Cycle 2: delivers the ack and clears — but the clear's persist fails.
      storageMod.__setStorageFailureHookForTests((op, key) => {
        if (op === 'set' && key === 'dl_pending_peer_extras_v1') throw new Error('simulated clear-persist failure');
      });
      try {
        const ds2 = makeDs(baseState());
        const c2 = await orch.runSyncCycle('dev_B', ds2, 'Manual Sync', async () => ({
          senderDeviceId: 'dev_B', records: {}
        } as any));
        assert.equal(c2.success, true);
        await orch.__flushPendingPeerExtrasForTests();
      } finally {
        storageMod.__setStorageFailureHookForTests(null);
      }
      const stale: any = await storage.getItem('dl_pending_peer_extras_v1');
      assert.ok((stale?.['dev_B']?.appliedEventIds || []).includes('evt_35'), 'stored snapshot is stale (clear-write failed)');

      // Cycle 3: restore must NOT union the cleared ack back.
      let outbound3: any = null;
      const ds3 = makeDs(baseState());
      const c3 = await orch.runSyncCycle('dev_B', ds3, 'Manual Sync', async (outbound: any) => {
        outbound3 = outbound;
        return { senderDeviceId: 'dev_B', records: {} } as any;
      });
      assert.equal(c3.success, true);
      assert.ok(!(outbound3?.appliedEventIds || []).includes('evt_35'), 'cleared ack not re-sent');
      await orch.__flushPendingPeerExtrasForTests();
      const healed: any = await storage.getItem('dl_pending_peer_extras_v1');
      assert.ok(!(healed?.['dev_B']?.appliedEventIds || []).includes('evt_35'), 'storage healed by the restore');
    });
    orch.__resetPendingPeerExtrasForTests();
    await withFastFlush(async () => { await orch.__flushPendingPeerExtrasForTests(); });
  });

  // ---------- 36: sync history concurrency ----------
  await check('36: concurrent history adds lose nothing; clear cannot be resurrected', async () => {
    const { syncHistoryService } = await import('../services/sync/syncHistoryService');
    await withFastFlush(async () => {
      await syncHistoryService.clearHistory();
      const mk = (id: string, ts: number): any => ({
        id, peerId: 'dev_B', peerName: 'B', status: 'success', timestamp: ts,
        durationMs: 1, totalRecordsTransferred: 1, conflictsResolved: 0
      });
      const now = Date.now();
      await Promise.all([
        syncHistoryService.addEntry(mk('h1', now), 'Manual Sync', 1, 0),
        syncHistoryService.addEntry(mk('h2', now + 5000), 'Manual Sync', 1, 0),
        syncHistoryService.addEntry(mk('h3', now + 10000), 'Manual Sync', 1, 0)
      ]);
      const hist = await syncHistoryService.getHistory();
      assert.deepEqual(hist.map(h => h.id).sort(), ['h1', 'h2', 'h3'], 'all concurrent entries kept');
      const addP = syncHistoryService.addEntry(mk('h4', now + 20000), 'Manual Sync', 1, 0);
      const clearP = syncHistoryService.clearHistory();
      await Promise.all([addP, clearP]);
      assert.deepEqual(await syncHistoryService.getHistory(), [], 'clear after add wins; nothing resurrects');
    });
  });

  // ---------- 15 / 30 / 33 / 34: source-pinned wiring ----------
  await check('15: notification rebuild reacts to content edits, not just list lengths (source)', () => {
    const src = read('src/context/AppContext.tsx');
    assert.ok(
      src.includes('}, [lessons, students, groups, payments, notificationSettings, profile, language]);'),
      'rebuild effect deps cover students/groups content, payments and settings'
    );
    assert.ok(!src.includes('[lessons, students.length, groups.length, profile, language]'), 'length-only deps gone');
  });

  await check('30: tapping a non-lesson notification dismisses no lesson alarm (source)', () => {
    const src = read('src/App.tsx');
    assert.ok(src.includes('if (lessonId) dismissLessonAlarm(lessonId);'), 'tap/dismiss guarded by lessonId');
    assert.ok(!src.includes('dismissLessonAlarm();'), 'no unguarded dismiss-all call left');
    assert.ok(src.includes('cb.dismissLessonAlarm(alarmActive.id);'), 'back button dismisses only the active alarm');
  });

  await check('33: school reminders derive the day from Cairo, not the phone zone (source)', () => {
    const src = read('src/services/notificationService.ts');
    assert.ok(src.includes("addDaysToDateStr(getCairoDateStr(new Date(now)), dayOffset)"), 'Cairo date drives the school day');
    assert.ok(!src.includes('futureDate.getDay()'), 'device-zone weekday gone');
  });

  await check('34: pending-past-lessons alert respects the master switch (source)', () => {
    const src = read('src/hooks/useLessonReminders.ts');
    assert.ok(
      src.includes('notificationSettings.masterEnabled === false ? [] : lessons?.filter('),
      'past-pending alert gated on masterEnabled'
    );
  });

  // ---------- 37: daily summary archived ----------
  await check('37: daily summary pending count excludes archived students', async () => {
    const students: any[] = [
      { id: 's1', name: 'Active', status: 'active', paymentStatus: 'pending' },
      { id: 's2', name: 'Archived', status: 'archived', paymentStatus: 'pending' },
      { id: 's3', name: 'Archived2', status: 'archived', paymentStatus: 'pending' }
    ];
    const settings: any = {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      lessonReminder: { ...DEFAULT_NOTIFICATION_SETTINGS.lessonReminder, enabled: false },
      lessonStart: { ...DEFAULT_NOTIFICATION_SETTINGS.lessonStart, enabled: false },
      attendanceReminder: { ...DEFAULT_NOTIFICATION_SETTINGS.attendanceReminder, enabled: false },
      paymentDue: { ...DEFAULT_NOTIFICATION_SETTINGS.paymentDue, enabled: false },
      schoolLessonReminder: { enabled: false, sound: 'beep', priority: 'high' },
      dailySummary: { ...DEFAULT_NOTIFICATION_SETTINGS.dailySummary, enabled: true },
      dailySummaryTime: '11:59 PM',
      dailySummaryIncludeLessons: false,
      dailySummaryIncludePendingPayments: true
    };
    await rebuildAllNotificationSchedules(settings, [], [], students, [], null, 'en');
    const pending = await getPendingScheduledNotifications();
    const summary = pending.find(n => (n.extra as any)?.category === 'dailySummary' || n.category === 'dailySummary');
    assert.ok(summary, 'daily summary scheduled (11:59 PM summary time honoured)');
    assert.ok(summary!.body.includes('1 pending payments'), `only the active student counted, got: ${summary!.body}`);
  });

  // ---------- 31 / 32: widget ----------
  const widget = await import('../services/widgetService');
  await check('32: widget time format keeps evening as PM', () => {
    assert.equal(widget.formatTime12h('15:00'), '3:00 PM');
    assert.equal(widget.formatTime12h('3:00 PM'), '3:00 PM');
    assert.equal(widget.formatTime12h('٣:٠٠ م'), '3:00 PM');
    assert.equal(widget.formatTime12h('00:30'), '12:30 AM');
    assert.equal(widget.formatTime12h('12:00 PM'), '12:00 PM');
  });

  await check('31: upcoming widget stores a bench, drops ended-today, carries endAt', async () => {
    const { Preferences } = await import('@capacitor/preferences');
    const now = new Date(2026, 11, 17, 18, 0); // Thursday 18:00
    const lessons: any[] = [
      { id: 'ended', date: '2026-12-17', time: '5:00 PM', status: 'scheduled', durationMinutes: 30, title: 'Ended' },
      { id: 'tonight', date: '2026-12-17', time: '8:00 PM', status: 'scheduled', durationMinutes: 60, title: 'Tonight' },
      ...Array.from({ length: 10 }, (_, i) => ({
        id: `future${i}`, date: `2026-12-${18 + i}`, time: '17:00', status: 'scheduled',
        durationMinutes: 60, title: `Future ${i}`
      }))
    ];
    await widget.syncUpcomingLessonsToWidget(lessons, [], now);
    const raw = (await Preferences.get({ key: 'widget_upcoming_lessons' })).value;
    const stored = JSON.parse(raw || '[]');
    assert.ok(!stored.some((l: any) => l.id === 'ended'), 'ended-today lesson not stored as upcoming');
    assert.equal(stored[0].id, 'tonight');
    assert.equal(stored[0].time, '8:00 PM', 'stored time is display-formatted, PM intact');
    assert.ok(stored.length > 5, `bench deeper than the 5 displayed (got ${stored.length})`);
    assert.ok(stored.every((l: any) => typeof l.endAt === 'number' && l.endAt > now.getTime()), 'every entry carries a future endAt for the native filter');
  });

  await check('31: native upcoming widget drops ended entries and caps display (source)', () => {
    const factory = read('android/app/src/main/java/com/glueck/app/UpcomingLessonsWidgetFactory.java');
    assert.ok(factory.includes('obj.optLong("endAt", 0)'), 'factory reads endAt');
    assert.ok(factory.includes('items.size() < 5'), 'factory caps at the displayed five');
    const provider = read('android/app/src/main/java/com/glueck/app/UpcomingLessonsWidget.java');
    assert.ok(provider.includes('obj.optLong("endAt", 0)'), 'badge count matches the factory filter');
  });

  storageMod.__setSimulatePrimaryDbForTests(false);
  console.log(`\n🎉 ALL REVIEW17 SYNC TESTS PASSED (${passed} checks)`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
