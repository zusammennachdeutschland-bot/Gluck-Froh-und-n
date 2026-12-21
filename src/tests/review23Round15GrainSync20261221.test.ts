import assert from 'node:assert/strict';

/**
 * Review23 ROUND15 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-14 deduped): untouched modules
 * (firebaseCloudSync quota/domain/payload helpers,
 * useGoogleCloudWorkspaceSync queue/coordinator,
 * contactsSyncService junk rows, zoomReminderDiagnostics,
 * useAutomatedDailyBackup pure helpers, Grain/Zoom secure-bridge
 * input validation).
 * Unwired on purpose: run directly with
 * `TZ=Africa/Cairo tsx src/tests/review23Round15GrainSync20261221.test.ts`.
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
(globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };

let passed = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  await fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};

async function main(): Promise<void> {
  await check('firestore quota: 429 substring is not quota, prefixed code is, NaN cooldown cannot poison', async () => {
    const f = await import('../shared/firebaseCloudSync');
    assert.equal(f.isQuotaErrorLike(new Error('doc hw_4290 too large: 14290 bytes')), false,
      'a doc id / byte count containing 429 must not arm the quota cooldown');
    assert.equal(f.isQuotaErrorLike({ code: 'firestore/resource-exhausted', message: 'slow down' }), true);
    assert.equal(f.isQuotaErrorLike({ status: 429, message: 'slow down' }), true);
    const evil: any = {};
    Object.defineProperty(evil, 'code', { get() { throw new Error('boom'); } });
    assert.equal(f.isQuotaErrorLike(evil), false, 'throwing getters never crash the classifier');
    f.clearFirestoreReadQuotaFlag();
    f.markFirestoreReadQuotaExhausted(Number.NaN);
    assert.equal(f.isFirestoreReadQuotaExhausted(), true, 'NaN duration falls back to the default cooldown');
    f.clearFirestoreReadQuotaFlag();
    f.markFirestoreReadQuotaExhausted(Number.POSITIVE_INFINITY);
    assert.equal(f.isFirestoreReadQuotaExhausted(), true);
    f.clearFirestoreReadQuotaFlag();
    f.markFirestoreReadQuotaExhausted(60_000);
    assert.equal(f.isFirestoreReadQuotaExhausted(), true, 'a later real mark still works after junk marks');
    f.clearFirestoreReadQuotaFlag();
    // NaN/Infinity write timeout must not instantly fail a slow-but-fine write.
    const slow = () => new Promise<string>((r) => setTimeout(() => r('done'), 20));
    assert.equal(await f.executeSafeFirestoreWrite(slow, Number.NaN), 'done');
    assert.equal(await f.executeSafeFirestoreWrite(slow, Number.POSITIVE_INFINITY), 'done');
  });

  await check('vercel domain: origin only, no userinfo/javascript/http downgrade, api path cannot go protocol-relative', async () => {
    const f = await import('../shared/firebaseCloudSync');
    assert.equal(f.setVercelPublicDomain('https://school.example.com/portal?x=1#frag'),
      'https://school.example.com', 'path/query/fragment stripped to the origin');
    assert.equal(f.getVercelPublicDomain(), 'https://school.example.com');
    assert.equal(f.setVercelPublicDomain('https://user:pass@evil.example.com'), f.DEFAULT_VERCEL_DOMAIN,
      'embedded credentials are never stored for parent links');
    assert.equal(f.setVercelPublicDomain('javascript:alert(1)'), f.DEFAULT_VERCEL_DOMAIN);
    assert.equal(f.setVercelPublicDomain('http://school.example.com'), f.DEFAULT_VERCEL_DOMAIN,
      'plain http custom domain would downgrade parent links');
    assert.equal(f.setVercelPublicDomain(123 as any), f.DEFAULT_VERCEL_DOMAIN);
    // A saved lookalike of the real host must not win on native/localhost.
    mem.set('gluck_vercel_public_domain', 'https://gluck-froh-und-n-br5l.vercel.app.evil.example.com');
    assert.equal(f.getVercelPublicDomain(), f.DEFAULT_VERCEL_DOMAIN);
    mem.delete('gluck_vercel_public_domain');
    assert.equal(f.getHomeworkApiUrl('//evil.example.com/api/x'), '/evil.example.com/api/x',
      'protocol-relative path stays same-origin');
    assert.equal(f.getHomeworkApiUrl('/\\evil.example.com/api/x'), '/evil.example.com/api/x');
    assert.equal(f.getHomeworkApiUrl(undefined as any), '/');
    assert.equal(f.getHomeworkApiUrl('/api/teacher/assignments'), '/api/teacher/assignments');
  });

  await check('firestore payload: NaN cap cannot pass oversized, junk record/id safe', async () => {
    const f = await import('../shared/firebaseCloudSync');
    const huge = { students: 'x'.repeat(500_000) };
    assert.throws(() => f.serializeSafeFirestorePayload(huge, Number.NaN), /size limit/,
      'NaN cap falls back to the real cap instead of returning the oversized payload');
    assert.throws(() => f.serializeSafeFirestorePayload(undefined), /empty|payload/i);
    assert.throws(() => f.serializeSafeFirestorePayload([huge], 1000), /size limit/,
      'an oversized array is refused, not silently objectified');
    const verb = f.serializeSafeFirestorePayload({
      setKind: 'verb_group', verbIds: ['v1'],
      items: [null, { id: 'v1', german: 'gehen', arabic: 'يذهب', pad: 'y'.repeat(5000) }],
    }, 1000);
    assert.ok(JSON.parse(verb).items.length >= 1, 'null verb item does not crash compaction');
    assert.equal(f.sanitizeDocId(123 as any), '123');
    assert.equal(f.sanitizeDocId(null as any), 'hw_default');
    assert.equal(f.sanitizeDocId({} as any), 'hw_default');
    assert.equal(f.sanitizeDocId('hw_abc-1'), 'hw_abc-1');
  });

  await check('cloud queue: empty docTokens never dedupe distinct snapshots, byte cap, junk rows normalized', async () => {
    const q = await import('../hooks/useGoogleCloudWorkspaceSync');
    const uid = 'round15-uid-a';
    await q.clearDurablePendingRemoteQueueForTestsAsync(uid);
    const a = await q.enqueueDurablePendingRemoteItem(uid, JSON.stringify({ rev: 1 }), {});
    const b = await q.enqueueDurablePendingRemoteItem(uid, JSON.stringify({ rev: 2 }), {});
    assert.ok(a && b && a.id !== b.id);
    const loaded = await q.loadDurablePendingRemoteQueueAsync(uid);
    assert.equal(loaded.length, 2, 'two distinct snapshots with empty tokens both survive');
    // Arabic snapshot: under the cap in chars, over it in UTF-8 bytes.
    const arabic = 'ع'.repeat(3_000_000);
    assert.equal(await q.enqueueDurablePendingRemoteItem(uid, arabic), null,
      'the 5MB cap is bytes, not UTF-16 code units');
    assert.equal(await q.enqueueDurablePendingRemoteItem(uid, 123 as any), null);
    await q.clearDurablePendingRemoteQueueForTestsAsync(uid);
    // Junk persisted rows: attemptCount/docTokens/id normalized, oversize dropped.
    await q.saveDurablePendingRemoteQueue(uid, [
      { remoteJsonStr: '{"rev":9}', attemptCount: 'x', docTokens: 'junk' } as any,
      { id: 'big', remoteJsonStr: 'x'.repeat(q.MAX_PENDING_REMOTE_ITEM_BYTES + 1), attemptCount: 0, enqueuedAtMs: 1 } as any,
    ]);
    const norm = await q.loadDurablePendingRemoteQueueAsync(uid);
    assert.equal(norm.length, 2, 'oversize persisted row survives restart (RA-16 zero-loss)');
    assert.equal(norm[0].attemptCount, 0);
    assert.equal(norm[0].docTokens, undefined);
    assert.ok(typeof norm[0].id === 'string' && norm[0].id.length > 0);
    await q.clearDurablePendingRemoteQueueForTestsAsync(uid);
  });

  await check('cloud coordinator: oversize still queues (RA-16), copies out, junk retry cannot spin', async () => {
    const q = await import('../hooks/useGoogleCloudWorkspaceSync');
    let applied = 0;
    const coord = q.createSerializedSyncCoordinator({
      onApplyRemotePayload: async () => { applied += 1; return false; },
      onExecuteLocalPush: async () => true,
      initialRetryDelayMs: Number.NaN,
      maxRetryDelayMs: Number.POSITIVE_INFINITY,
      maxAutoRetries: Number.NaN,
      autoRetryEnabled: false,
    } as any);
    await coord.enqueueRemoteSnapshot('x'.repeat(q.MAX_PENDING_REMOTE_ITEM_BYTES + 1));
    assert.equal(coord.getPendingRemoteCount(), 1,
      'coordinator keeps a >5MB snapshot queued for retry (RA-16), never drops it');
    await coord.enqueueRemoteSnapshot(JSON.stringify({ rev: 1 }), {});
    await coord.enqueueRemoteSnapshot(JSON.stringify({ rev: 2 }), {});
    assert.equal(coord.getPendingRemoteCount(), 3,
      'distinct snapshots with empty tokens are not coalesced away');
    const items = coord.getPendingRemoteItems();
    if (items[0]) items[0].docTokens = { hacked: '1' };
    assert.notDeepEqual(coord.getPendingRemoteItems()[0]?.docTokens, { hacked: '1' },
      'returned items are copies, caller mutation cannot rewrite the queue');
    coord.dispose();
    assert.ok(applied >= 1);
  });

  await check('hasAnyWorkspaceData: nested data survives empty root, junk-only collections are empty', async () => {
    const q = await import('../hooks/useGoogleCloudWorkspaceSync');
    assert.equal(q.hasAnyWorkspaceData(JSON.stringify({
      students: [], data: { students: [{ id: 's1' }] },
    })), true, 'an empty root collection must not erase nested backup data');
    assert.equal(q.hasAnyWorkspaceData(JSON.stringify({ students: [null, '', 0] })), false);
    assert.equal(q.hasAnyWorkspaceData(JSON.stringify({ profile: { name: 123, phone: {} } })), false);
    assert.equal(q.hasAnyWorkspaceData(JSON.stringify({ lernstudioSets: [{ id: 42 }] })), false);
    assert.equal(q.hasAnyWorkspaceData(JSON.stringify({ students: [{ id: 's1' }] })), true);
    assert.equal(q.hasAnyWorkspaceData(JSON.stringify({ profile: { name: 'Herr Abdo' } })), true);
  });

  await check('contacts: junk rows/notes/vcf/progress never crash, legacy permission pair grants', async () => {
    const c = await import('../services/contactsSyncService');
    assert.deepEqual(c.parseContactsPermissionResult({ read: true, write: true }),
      { granted: true, read: true, write: true });
    assert.equal(c.mergeContactNote(123 as any, 'note'), '123\nnote');
    assert.equal(c.mergeContactNote({} as any, 'note'), 'note');
    const vcf = c.contactsSyncService.generateVcf([
      null, { displayName: '', phoneNumber: '' },
      { displayName: 'Mona', phoneNumber: '+201012345678' },
    ] as any);
    assert.equal((vcf.match(/BEGIN:VCARD/g) || []).length, 1, 'junk/empty rows produce no cards');
    assert.equal(c.contactsSyncService.generateVcf(null as any), '');
    c.contactsSyncService.resetWebSimulation();
    const student: any = {
      id: 's1', name: 'Ahmed', certificateName: 'Ahmed', grade: 'Grade 4',
      parentPhone: '+201012345678', parentName: 'Mona', status: 'active',
    };
    const audit = await c.contactsSyncService.runAudit([null, student, { ...student, id: 's2', parentPhone: 123 }] as any);
    assert.ok(audit.totalScanned >= 1, 'junk student rows skipped, audit still runs');
    const item = audit.items[0];
    assert.ok(item);
    const res = await c.contactsSyncService.executeUpdates(
      [null, { ...item, id: 'junk1', contactId: 'junk1', proposedName: 42 }, item] as any,
      () => { throw new Error('progress boom'); },
    );
    assert.equal(res.updatedCount, 1, 'throwing progress callback cannot abort the batch');
    assert.ok(res.failedCount >= 2);
    const created = await c.contactsSyncService.createContact(
      { displayName: 'Mona', phoneNumber: '+201099988877' },
      { existingContacts: [null, { id: 'x', phoneNumbers: 'junk' }, { id: 'y', phoneNumbers: [null] }] as any },
    );
    assert.equal(created.success, true, 'junk existing-contact rows do not crash dedup');
    const batch = await c.contactsSyncService.batchCreateContacts(
      [null, { displayName: 'Sara', phoneNumber: '+201011122233' }] as any,
      () => { throw new Error('progress boom'); },
    );
    assert.equal(batch.createdCount, 1);
    assert.equal(batch.failedCount, 1);
  });

  await check('zoom diagnostics: junk rows/ids/link never crash or fake a link', async () => {
    const z = await import('../utils/zoomReminderDiagnostics');
    assert.equal(z.shouldShowZoomSyncWarning({ isOnline: true, resolvedZoomLink: {} as any }), true,
      'a non-string link is no link');
    assert.equal(z.shouldShowZoomSyncWarning({ isOnline: 'false' as any, resolvedZoomLink: '' }), false);
    const identity = z.resolveReminderGroupIdentity({
      lessonGroupId: ' g1 ', suppliedGroup: null,
      groups: [null, { id: 'g1' }, { id: 7 }] as any,
    });
    assert.equal(identity.group?.id, 'g1');
    assert.equal(z.resolveReminderGroupIdentity({
      lessonGroupId: 5 as any, suppliedGroup: { id: ' g2 ' } as any, groups: 'junk' as any,
    }).group?.id, 'g2', 'supplied group survives a junk groups collection');
    const diag = z.diagnoseZoomReminderResolution({
      lesson: { groupId: 'g1', date: '2026-12-21', time: '17:00' } as any,
      groupWeeklySessions: [
        { id: 'r1', groupId: 'g1', deleted: false, meetingSource: 'zoom_api', syncState: 'synced', zoomJoinUrl: 123, weekday: 'x', startTime: '17:00' },
        null,
      ] as any,
    });
    assert.equal(diag.matchingGroupRows.length, 1);
    assert.equal(diag.matchingGroupRows[0].hasZoomJoinUrl, false);
    assert.equal(diag.matchingGroupRows[0].weekday, -1, 'junk weekday normalized, never NaN');
    assert.equal(diag.reasonCode, 'ACTIVE_API_ROWS_MISSING_URL');
  });

  await check('auto backup: junk snapshot/section/clock guards', async () => {
    const b = await import('../hooks/useAutomatedDailyBackup');
    assert.equal(b.autoBackupSnapshotByteSize(null as any), 0);
    assert.ok(b.autoBackupSnapshotByteSize({ date: '2026-12-21', timestamp: '', data: { x: 'y'.repeat(100) } as any }) > 100,
      'non-string data is measured by its JSON size, not "[object Object]"');
    const pruned = b.pruneAutoBackupSnapshots([
      null,
      { date: '9999-99-99', timestamp: '9999', data: '{"students":[]}' },
      { date: '2026-12-21', timestamp: '2026-12-21T10:00:00', data: '{"students":[]}' },
      { date: '2026-12-21', timestamp: '2026-12-21T09:00:00', data: '{"students":[]}' },
    ] as any, 2);
    assert.equal(pruned.length, 2);
    assert.equal(pruned[0].timestamp, '2026-12-21T10:00:00',
      'invalid date never outranks a real snapshot; same-day newest first');
    assert.throws(() => b.assertUsableAutoBackupSnapshot('{"profile":{}}'), /no backup sections|empty/i);
    assert.throws(() => b.assertUsableAutoBackupSnapshot('{"recentlyDeleted":"junk"}'), /no backup sections|corrupt/i);
    assert.throws(() => b.assertUsableAutoBackupSnapshot('{"notifications":"junk"}'), /no backup sections|corrupt/i);
    b.assertUsableAutoBackupSnapshot('{"students":[]}');
    assert.equal(b.isExternalBackupExportOverdue('2026-12-20T00:00:00Z', Number.NaN), true,
      'a junk clock still reminds instead of suppressing forever');
    assert.equal(b.shouldRunAutomatedBackup({
      todayStr: 'not-a-date', lastAutoBackupDate: '2026-12-01',
      isDailyEnabled: false, isWeeklyEnabled: true, isMonthlyEnabled: false,
    }), false, 'an invalid today never schedules');
    assert.equal(b.shouldRunAutomatedBackup({
      todayStr: '2026-12-21', lastAutoBackupDate: 'junk',
      isDailyEnabled: false, isWeeklyEnabled: false, isMonthlyEnabled: true,
    }), true, 'a corrupt last-backup marker retries');
  });

  await check('grain/zoom bridges: invalid input rejected before native, valid input trimmed/preserved', async () => {
    const g = await import('../shared/grainSecureBridgePlugin');
    const calls: any[] = [];
    g.__setGrainNativeTestAdapter({
      saveToken: async (o) => { calls.push(o); return { saved: true, hasToken: true, maskedToken: 'x', secureStorageAvailable: true }; },
      executeGrainOperation: async (o) => { calls.push(o); return { httpStatus: 200, bodyText: '{}' }; },
    });
    await assert.rejects(() => g.invokeAndroidGrainSaveToken('   '), /token/i);
    await assert.rejects(() => g.invokeAndroidGrainSaveToken(123 as any), /token/i);
    await assert.rejects(() => g.invokeAndroidGrainOperation({ operation: 'delete_everything' as any }), /operation/i);
    await assert.rejects(() => g.invokeAndroidGrainOperation({ operation: 'recording_details' }), /recording/i);
    await assert.rejects(() => g.invokeAndroidGrainOperation({ operation: 'list_recordings', payloadJson: '{junk' }), /payload/i);
    assert.equal(calls.length, 0, 'invalid Grain input never reaches native');
    await g.invokeAndroidGrainSaveToken('  grain_pat_x  ');
    assert.equal(calls[0].token, 'grain_pat_x');
    g.__setGrainNativeTestAdapter(null);

    const z = await import('../shared/zoomSecureBridgePlugin');
    const zcalls: any[] = [];
    z.__setZoomNativeTestAdapter({
      connect: async (o) => { zcalls.push(o); return { ok: true }; },
      createMeeting: async (o) => { zcalls.push(o); return { ok: true }; },
      updateMeeting: async (o) => { zcalls.push(o); return { ok: true }; },
      listMeetings: async (o) => { zcalls.push(o); return { ok: true }; },
    });
    await assert.rejects(() => z.invokeAndroidZoomConnect(
      { accountId: 'a', clientId: 'c', clientSecret: '  ' }), /secret|credential/i);
    await assert.rejects(() => z.invokeAndroidZoomCreateMeeting(
      { topic: 'Lesson', startTime: '2026-12-21T17:00:00', duration: Number.NaN, weeklyDay: 2 }), /duration/i);
    await assert.rejects(() => z.invokeAndroidZoomCreateMeeting(
      { topic: 'Lesson', startTime: '2026-12-21T17:00:00', duration: 60, weeklyDay: 99 }), /weekly|day/i);
    await assert.rejects(() => z.invokeAndroidZoomUpdateMeeting({ meetingId: '  ' }), /meeting/i);
    assert.equal(zcalls.length, 0, 'invalid Zoom input never reaches native');
    await z.invokeAndroidZoomUpdateMeeting({ meetingId: ' 123 ', occurrenceId: 'occ1' } as any);
    assert.equal(zcalls[0].meetingId, '123');
    assert.equal(zcalls[0].occurrenceId, 'occ1', 'extra native fields preserved');
    await z.invokeAndroidZoomListMeetings({ type: 'junk' as any, pageSize: 99999 });
    assert.equal(zcalls[1].pageSize, 300);
    assert.equal(zcalls[1].type, 'scheduled');
    z.__setZoomNativeTestAdapter(null);
  });

  console.log(`\n${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => { console.error(err); process.exit(1); },
);
