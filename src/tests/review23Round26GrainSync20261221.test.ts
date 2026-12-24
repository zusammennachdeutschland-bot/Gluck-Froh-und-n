import assert from 'node:assert/strict';

/**
 * Review23 ROUND26 — Grain/Zoom/Sync/OTA/Storage.
 * Lead from round25 (mode tokens): the same synced/imported spelling
 * variants exist for STATUS tokens. Lessons-domain code already
 * normalizes them (normToken in dailyLessonUtils/financeService, the
 * portal payment presentation since round20, client homework-open
 * since round20), but Grain matching/library, Zoom session approval,
 * P2P merge/delta, the AI meetings export and the homework/portal
 * SERVER compared status/syncState/meetingSource exactly — a synced
 * ' Cancelled ' lesson was matched to Grain recordings and exported,
 * an ' Archived ' group kept its Zoom sessions, a ' Synced ' Zoom
 * session lost approval, merge resurrected archives/cancellations,
 * and the server reopened ' Closed ' homework / re-asked ' Paid '
 * parents while the client showed both settled.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round26GrainSync20261221.test.ts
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
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
(globalThis as any).CustomEvent = class {
  detail: any;
  constructor(public type: string, init?: any) { this.detail = init?.detail; }
};

let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};
const tok = (v: unknown) => String(v ?? '').trim().toLowerCase();

async function main(): Promise<void> {
  const std = await import('../services/zoomSessionStandardizer');

  await check('approved synced Zoom session: " Zoom_API "/" Synced " keep approval', () => {
    const session: any = {
      id: 's1', groupId: 'g1', weekday: 6, startTime: '21:00',
      sessionMode: 'online', meetingSource: ' Zoom_API ', syncState: ' Synced ',
      zoomJoinUrl: 'https://zoom.us/j/12345678901', zoomMeetingId: '12345678901',
    };
    assert.equal(std.isApprovedSyncedZoomSession(session), true);
    assert.equal(std.isApprovedSyncedZoomSession({ ...session, sessionMode: ' Offline ' }), false,
      'offline variant still never approved');
    assert.equal(std.isApprovedSyncedZoomSession({ ...session, syncState: ' Pending ' }), false,
      'pending variant still not approved');
  });

  await check('reconcile: " Archived " group archives its Zoom sessions', () => {
    const group: any = {
      id: 'g1', name: 'G', type: 'online', status: ' Archived ',
      scheduleDays: ['Saturday'], scheduleTime: '21:00',
    };
    const session: any = {
      id: 'sess1', groupId: 'g1', weekday: 6, startTime: '21:00',
      sessionMode: 'online', meetingSource: 'zoom_api', syncState: 'synced',
      zoomJoinUrl: 'https://zoom.us/j/12345678901', zoomMeetingId: '12345678901',
      version: 1, updatedAt: 1,
    };
    const rec = std.reconcileGroupWeeklySessions({
      group, existingSessions: [session], timezone: 'Africa/Cairo', nowMs: 1000,
    } as any);
    assert.equal(rec.archivedSessions.length, 1,
      `archived-variant group kept live sessions: ${JSON.stringify(rec.archivedSessions.length)}`);
  });

  await check('AI meetings export: " Cancelled "/" Archived " excluded', async () => {
    const exp = await import('../services/aiMeetingExportService');
    const base = {
      students: [], groupWeeklySessions: [], zoomMeetingRecords: [],
      referenceDate: new Date('2026-12-21T00:00:00'), horizonDays: 14,
      includeOffline: true, includeCancelled: false, includeCompleted: true,
    };
    const cancelled = exp.buildAllMeetingsExportForAi({
      ...base,
      groups: [{ id: 'g1', name: 'G', type: 'online', status: 'active', scheduleDays: [], scheduleTime: '' } as any],
      lessons: [{ id: 'l1', groupId: 'g1', date: '2026-12-26', time: '21:00', type: 'online', status: ' Cancelled ', durationMinutes: 60 } as any],
    } as any);
    assert.equal(cancelled.meetings.length, 0, 'cancelled-variant lesson exported');
    const archived = exp.buildAllMeetingsExportForAi({
      ...base,
      groups: [{ id: 'g1', name: 'G', type: 'online', status: ' Archived ', scheduleDays: [], scheduleTime: '' } as any],
      lessons: [{ id: 'l1', groupId: 'g1', date: '2026-12-26', time: '21:00', type: 'online', status: 'scheduled', durationMinutes: 60 } as any],
    } as any);
    assert.equal(archived.meetings.length, 0, 'archived-variant group exported');
  });

  await check('Grain library: recording tied to " Cancelled " lesson goes to review', async () => {
    const lib = await import('../services/grainRecordingStatus');
    const group: any = { id: 'g1', name: 'Adam Group', grade: 'Grade 4', type: 'online', lessonDurationMinutes: 60 };
    const lesson: any = {
      id: 'les1', groupId: 'g1', groupName: 'Adam Group', title: 'Adam Group',
      date: '2026-12-11', time: '09:00', durationMinutes: 60,
      status: ' Cancelled ', type: 'online',
    };
    const recording: any = {
      id: 'rec1', title: 'Rec rec1', startDatetime: '2026-12-11T07:00:00.000Z',
      durationSeconds: 3600, durationMinutes: 60,
      recordingUrl: 'https://grain.com/share/recording/rec1',
      sourcePlatform: 'zoom', matchStatus: 'already_linked',
      confirmedLessonId: 'les1', matchedGroupId: 'g1',
      candidates: [], workflowStatuses: [], lastSyncedAt: '2026-12-11T10:00:00.000Z',
    };
    const entries = lib.buildGrainLibraryEntries({
      recordings: [recording], lessons: [lesson], groups: [group],
      weeklySessions: [], zoomHistory: [],
    } as any);
    assert.equal(entries.length, 1, 'recording must surface, never vanish');
    assert.equal(entries[0].lifecycleStatus, 'review_required',
      `cancelled-variant lesson resolved as live: ${entries[0].lifecycleStatus}`);
  });

  await check('P2P merge: " Cancelled " beats stale scheduled; " Archived " stands', async () => {
    const merge = await import('../services/sync/mergeEngine');
    const local: any = { id: 'l1', groupId: 'g1', status: 'scheduled', version: 1, updatedAt: 1000 };
    const incoming: any = { id: 'l1', groupId: 'g1', status: ' Cancelled ', version: 1, updatedAt: 1000 };
    const merged = merge.mergeEntities([local], [incoming], 'lessons' as any);
    const row = (merged as any).merged?.[0] ?? (merged as any)[0];
    assert.equal(tok(row?.status), 'cancelled',
      `cancelled-variant lost merge: ${JSON.stringify(row?.status)}`);

    const localGroup: any = { id: 'g1', name: 'G', status: ' Archived ', version: 1, updatedAt: 1000 };
    const incomingGroup: any = { id: 'g1', name: 'G renamed', status: 'active', version: 2, updatedAt: 2000 };
    const mergedG = merge.mergeEntities([localGroup], [incomingGroup], 'groups' as any);
    const grow = (mergedG as any).merged?.[0] ?? (mergedG as any)[0];
    assert.equal(tok(grow?.status), 'archived',
      `archived-variant resurrected by unstamped peer edit: ${JSON.stringify(grow?.status)}`);
  });

  await check('P2P delta: recent " Cancelled " tombstone is sendable', async () => {
    const delta = await import('../services/sync/deltaBuilder');
    await delta.preloadSyncDeltaModules(); // Bundle E: grain/merge chunks on demand
    const now = Date.now();
    const sendable = delta.isRecordSendableToPeer(
      { id: 'l1', status: ' Cancelled ', updatedAt: now - 10000, originRevision: 1, originDeviceId: 'dev1' },
      { watermarkTable: { peer1: { dev1: 5 } } as any, targetPeerId: 'peer1', peerLastSynced: now },
    );
    assert.equal(sendable, true, 'cancellation never reaches the peer');
    const live = delta.isRecordSendableToPeer(
      { id: 'l2', status: 'scheduled', updatedAt: now - 10000, originRevision: 1, originDeviceId: 'dev1' },
      { watermarkTable: { peer1: { dev1: 5 } } as any, targetPeerId: 'peer1', peerLastSynced: now },
    );
    assert.equal(live, false, 'unchanged live record stays unsent');
  });

  await check('homework/portal server: " Closed " closed, " Paid " settled, " Partial " confirmable', async () => {
    const api = await import('../api/expressApp.js');
    assert.equal(api.isPortalHomeworkRowStillVisible(
      { id: 'hw1', status: ' Closed ', assignedStudents: [{ id: 's1' }] }, 's1', '', 'g1',
    ), false, 'closed-variant homework still visible in portal');
    assert.equal(api.canParentConfirmPayment({ status: ' Paid ', amountDue: 100 }), false,
      'paid-variant parent asked to confirm again');
    assert.equal(api.canParentConfirmPayment({ status: ' Partial ', amountDue: 100, cycleDue: false }), true,
      'partial-variant mid-cycle confirm lost');
  });

  await check('mirror status: " Ignored "/" Complete " variants classify canonically', async () => {
    const core = await import('../shared/recordingMirrorCore');
    const ignored = core.getRecordingProviderStatus(
      { youtubeStatus: { status: ' Ignored ', reason: 'nonstandard-title' } } as any, 'youtube',
    );
    assert.equal(ignored.status, 'ignored', 'ignored-variant mirror read as pending (re-upload risk)');
    const tg = core.getRecordingTelegramStatus('rec1', new Map([
      ['rec1', { telegramStatus: { status: ' Complete ', url: 'https://t.me/c/123/456' } } as any],
    ]));
    assert.equal(tg.status, 'uploaded', 'complete-variant Telegram mirror read as held');
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
