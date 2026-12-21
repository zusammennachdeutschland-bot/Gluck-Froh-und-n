import assert from 'node:assert/strict';
import {
  __resetZoomServiceMemoryForTesting,
  __setZoomProxyFetchForTesting,
  buildZoomMigrationPreview,
  computeZoomSeriesExpiresAt,
  createOrReplaceZoomMeetingForSession,
  disableWaitingRoomForExistingZoomMeetings,
  evaluateRemoteZoomMeetingMatch,
  executeBulkZoomMigration,
  fetchHostStartUrlForSession,
  getZoomConnectionStatus,
  linkVerifiedZoomMeetingToSession,
  loadZoomUiMeta,
  mergeAutoSyncRowsPreservingNewerLocal,
  patchZoomMeetingForLessonReschedule,
  sanitizeZoomRecordForStorage,
  saveZoomUiMeta,
  setManualZoomLinkForSession,
  syncOrRecoverZoomSession,
  updateZoomMeetingForSession,
  verifyAndRecoverZoomMeetingForSession
} from '../services/zoomService';
import {
  extractNumericZoomMeetingId,
  reconcileGroupWeeklySessions,
  resolveCanonicalZoomLinkStatus
} from '../services/zoomSessionStandardizer';
import {
  __resetCleanupRebuildMemoryForTesting,
  __setCleanupStorageAdapterForTesting,
  executeZoomCalendarCleanupRebuild,
  previewZoomCalendarCleanupRebuild
} from '../services/zoomCalendarCleanupRebuildService';
import { detectMeetingLinkPlatform, getGroupMeetingLink } from '../utils/groupPlatformUtils';

// Team 28/40 Zoom fix execution 2026-12-21 — one case per finding.

function fakeResponse(status: number, body: any) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (_k: string) => null },
    json: async () => body,
    text: async () => JSON.stringify(body)
  } as any;
}

function makeSession(overrides: Record<string, any> = {}): any {
  return {
    id: 'gws_g1_1_1700',
    groupId: 'g1',
    groupNameSnapshot: 'Grade 8',
    weekday: 1,
    weekdayName: 'Monday',
    startTime: '17:00',
    durationMinutes: 60,
    timezone: 'Africa/Cairo',
    recurrence: 'weekly',
    sessionCode: 'GR8-MON-1700',
    standardizedTitle: 'Monday - 17:00 - Grade 8',
    sessionMode: 'online',
    meetingSource: 'zoom_api',
    syncState: 'synced',
    zoomMeetingId: '12345678901',
    zoomJoinUrl: 'https://zoom.us/j/12345678901?pwd=old',
    zoomPasscode: 'old',
    calendarSyncStatus: 'not_synced',
    updatedAt: 1000,
    version: 1,
    originRevision: 1,
    deleted: false,
    ...overrides
  };
}

function makeGroup(overrides: Record<string, any> = {}): any {
  return {
    id: 'g1',
    name: 'Grade 8',
    type: 'online',
    status: 'active',
    lessonDurationMinutes: 60,
    schedules: [{ day: 'Monday', time: '17:00' }],
    ...overrides
  };
}

async function main() {
  __resetZoomServiceMemoryForTesting();

  // 5: host-blind / digit-concatenating extraction (residuals).
  assert.equal(extractNumericZoomMeetingId('https://evil.example/j/12345678901'), null);
  assert.equal(extractNumericZoomMeetingId('call me 01001234567 please'), null);
  assert.equal(extractNumericZoomMeetingId('123 4567 8901'), '12345678901');
  console.log('ok 5 extraction');

  // 6: garbage group link is missing, never approved; zoom.com aligned.
  assert.equal(detectMeetingLinkPlatform('https://zoom.com/j/12345678901'), 'zoom');
  const meetGarbage = makeGroup({ onlinePlatform: 'meet', meetLink: 'not a link' });
  assert.equal(getGroupMeetingLink(meetGarbage), '');
  const meetStatus = resolveCanonicalZoomLinkStatus({ group: meetGarbage, groupWeeklySessions: [] });
  assert.equal(meetStatus.status, 'missing');
  assert.equal(meetStatus.shouldWarn, true);
  assert.equal(meetStatus.url, '');
  assert.equal(getGroupMeetingLink(makeGroup({ zoomLink: 'garbage123456789' })), '');
  console.log('ok 6 garbage link');

  // 10: snake_case / variant secret keys stripped (names only).
  const sanitized: any = sanitizeZoomRecordForStorage({
    id: 'x',
    access_token: 'v1',
    client_secret: 'v2',
    account_id: 'v3',
    CLIENT_ID: 'v4',
    nested: [{ refresh_token: 'v5', keep: 'yes' }],
    maskedAccountId: 'ab***yz'
  });
  assert.equal('access_token' in sanitized, false);
  assert.equal('client_secret' in sanitized, false);
  assert.equal('account_id' in sanitized, false);
  assert.equal('CLIENT_ID' in sanitized, false);
  assert.equal('refresh_token' in sanitized.nested[0], false);
  assert.equal(sanitized.nested[0].keep, 'yes');
  assert.equal(sanitized.maskedAccountId, 'ab***yz');
  console.log('ok 10 sanitizer');

  // 8a: equal-updatedAt local edit survives merge.
  const merged = mergeAutoSyncRowsPreservingNewerLocal(
    [{ id: 'a', updatedAt: 100, startTime: '17:00' } as any],
    [{ id: 'a', updatedAt: 100, startTime: '18:00' } as any],
    new Set(['a'])
  );
  assert.equal((merged.rows[0] as any).startTime, '18:00');
  assert.deepEqual(merged.preservedIds, ['a']);
  console.log('ok 8 merge tie');

  // 7: manual link upserts absent session + clears series expiry.
  const manual = setManualZoomLinkForSession({
    session: makeSession({ zoomSeriesExpiresAt: '2027-01-01T00:00:00.000Z', planWarning40Min: true }),
    manualUrl: 'https://zoom.us/j/98765432109?pwd=m',
    sessions: [],
    records: [],
    history: []
  });
  assert.equal(manual.ok, true);
  assert.equal(manual.sessions.length, 1);
  assert.equal(manual.sessions[0].zoomJoinUrl, 'https://zoom.us/j/98765432109?pwd=m');
  assert.equal(manual.sessions[0].zoomSeriesExpiresAt, undefined);
  assert.equal(manual.sessions[0].planWarning40Min, undefined);
  console.log('ok 7 manual link');

  // 11: reconcile never invents Monday 17:00 / NaN; warning clears.
  const bad = reconcileGroupWeeklySessions({
    group: makeGroup({ schedules: [{ day: 'Funday', time: '25:99' }], lessonDurationMinutes: 'abc' }),
    existingSessions: [],
    timezone: 'Africa/Cairo'
  });
  assert.equal(bad.slotsMissingSchedule, true);
  assert.equal(bad.addedSessions.length, 0);
  const existing60 = makeSession({ planWarning40Min: true });
  const shortened = reconcileGroupWeeklySessions({
    group: makeGroup({ lessonDurationMinutes: 30 }),
    existingSessions: [existing60],
    timezone: 'Africa/Cairo'
  });
  assert.equal(shortened.sessions[0].durationMinutes, 30);
  assert.equal(shortened.sessions[0].planWarning40Min, undefined);
  const nanDur = reconcileGroupWeeklySessions({
    group: makeGroup({ lessonDurationMinutes: 'abc' }),
    existingSessions: [],
    timezone: 'Africa/Cairo'
  });
  assert.equal(Number.isFinite(nanDur.addedSessions[0].durationMinutes), true);
  console.log('ok 11 reconcile');

  // 18: duplicate weekly_days, deleted occurrence, tz alias, join URL gate.
  const evaluated = evaluateRemoteZoomMeetingMatch(makeSession(), {
    zoomMeetingId: '12345678901',
    topic: 'Monday - 17:00 - Grade 8',
    joinUrl: 'https://zoom.us/j/12345678901',
    type: 8,
    duration: 60,
    timezone: 'Egypt',
    recurrence: { type: 2, repeatInterval: 1, weeklyDays: '2,2' },
    occurrences: [
      { occurrenceId: 'del', startTime: '2026-12-21T15:00:00Z', duration: 60, status: 'deleted' },
      { occurrenceId: 'next', startTime: '2099-01-04T15:00:00Z', duration: 60, status: 'available' }
    ]
  } as any, 'Africa/Cairo');
  assert.equal(evaluated.matchConfidence, 'verified_strong');
  const badJoin = evaluateRemoteZoomMeetingMatch(makeSession(), {
    zoomMeetingId: '12345678901',
    topic: 'Monday - 17:00 - Grade 8',
    joinUrl: 'https://evil.example/j/12345678901',
    type: 8,
    duration: 60,
    timezone: 'Africa/Cairo',
    recurrence: { type: 2, repeatInterval: 1, weeklyDays: '2' },
    startTime: '2099-01-04T15:00:00Z'
  } as any, 'Africa/Cairo');
  assert.notEqual(badJoin.matchConfidence, 'verified_strong');
  console.log('ok 18 evaluate');

  // 16: expiry anchored in session timezone (Cairo UTC+2 in Dec).
  assert.equal(
    computeZoomSeriesExpiresAt('2026-12-21T17:00:00', 1, 1, 'Africa/Cairo'),
    '2026-12-21T15:00:00.000Z'
  );
  assert.equal(
    computeZoomSeriesExpiresAt('2026-12-21T17:00:00', 1, 2, 'Africa/Cairo'),
    '2026-12-28T15:00:00.000Z'
  );
  console.log('ok 16 expiry tz');

  // 9: meta in-memory fallback survives missing stored key.
  __resetZoomServiceMemoryForTesting();
  saveZoomUiMeta({ connected: true, hasCredentials: true });
  assert.equal(loadZoomUiMeta().connected, true);
  console.log('ok 9 meta fallback (no-window path)');

  // 1: transient inspect failure on known ID -> error, zero creates.
  let createCalls = 0;
  __setZoomProxyFetchForTesting(async (url: string, init?: any) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if (url.includes('/create')) { createCalls++; return fakeResponse(200, { zoomMeetingId: '99999999999', joinUrl: 'https://zoom.us/j/99999999999' }); }
    if (url.startsWith('/api/zoom/meetings/')) return fakeResponse(500, { error: 'boom' });
    return fakeResponse(404, { error: 'nf' });
  });
  const verify = await verifyAndRecoverZoomMeetingForSession({
    session: makeSession({ syncState: 'pending' }),
    sessions: [makeSession()],
    inventoryLoader: async () => ({ ok: true, meetings: [] })
  });
  assert.equal(verify.outcome, 'error');
  const sync = await syncOrRecoverZoomSession({
    session: makeSession({ syncState: 'pending' }),
    sessions: [makeSession()],
    records: [],
    history: [],
    inventoryLoader: async () => ({ ok: true, meetings: [] })
  });
  assert.equal(sync.ok, false);
  assert.equal(createCalls, 0);
  console.log('ok 1 inspect failure no duplicate');

  // 4: create returning host-start URL is rejected, old link kept.
  __setZoomProxyFetchForTesting(async (url: string) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if (url.includes('/create')) {
      return fakeResponse(200, { zoomMeetingId: '99999999999', joinUrl: 'https://evil.example/j/99999999999' });
    }
    return fakeResponse(404, { error: 'nf' });
  });
  const badCreate = await createOrReplaceZoomMeetingForSession({
    session: makeSession(),
    sessions: [makeSession()],
    records: [],
    history: []
  });
  assert.equal(badCreate.ok, false);
  assert.equal(badCreate.sessions[0].zoomJoinUrl, 'https://zoom.us/j/12345678901?pwd=old');
  assert.notEqual(badCreate.sessions[0].syncState, 'synced');
  // 4: link foreign URL rejected unchanged.
  const badLink = linkVerifiedZoomMeetingToSession({
    session: makeSession(),
    meeting: { zoomMeetingId: '99999999999', joinUrl: 'https://evil.example/j/99999999999' },
    sessions: [makeSession()],
    records: [],
    history: []
  });
  assert.equal(badLink.ok, false);
  assert.equal(badLink.sessions[0].zoomMeetingId, '12345678901');
  console.log('ok 4 create/link validation');

  // 4+15: update passcode rotation; recreate same meeting record IDs unique.
  __setZoomProxyFetchForTesting(async (url: string, init?: any) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if ((init?.method || 'GET') === 'PATCH') {
      return fakeResponse(200, {
        updated: true,
        joinUrl: 'https://zoom.us/j/12345678901?pwd=newpass',
        meetingPasscode: 'newpass'
      });
    }
    if (url.includes('/create')) {
      return fakeResponse(200, { zoomMeetingId: '12345678901', joinUrl: 'https://zoom.us/j/12345678901?pwd=old' });
    }
    return fakeResponse(404, { error: 'nf' });
  });
  const upd = await updateZoomMeetingForSession({
    session: makeSession({ syncState: 'needs_update' }),
    sessions: [makeSession({ syncState: 'needs_update' })],
    records: [],
    history: []
  });
  assert.equal(upd.ok, true);
  assert.equal(upd.updatedSession?.zoomPasscode, 'newpass');
  const oldRecord: any = {
    id: 'zmr_gws_g1_1_1700_12345678901', sessionId: 'gws_g1_1_1700', groupId: 'g1',
    zoomMeetingId: '12345678901', joinUrl: 'https://zoom.us/j/12345678901',
    topic: 'Monday - 17:00 - Grade 8', status: 'active', updatedAt: 1, deleted: false
  };
  const recreated = await createOrReplaceZoomMeetingForSession({
    session: makeSession(),
    sessions: [makeSession()],
    records: [oldRecord],
    history: []
  });
  assert.equal(recreated.ok, true);
  const recordIds = recreated.records.map((r: any) => r.id);
  assert.equal(new Set(recordIds).size, recordIds.length);
  assert.equal(recreated.records.filter((r: any) => r.status === 'active').length, 1);
  console.log('ok 4 update passcode, 15 record ids');

  // 14: whole-group copy marks mismatched slot error, expiry copied.
  const wed = makeSession({
    id: 'gws_g1_3_1700', weekday: 3, weekdayName: 'Wednesday',
    standardizedTitle: 'Wednesday - 17:00 - Grade 8',
    zoomMeetingId: undefined, zoomJoinUrl: undefined, syncState: 'pending'
  });
  __setZoomProxyFetchForTesting(async (url: string) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if (url.includes('/create')) {
      return fakeResponse(200, { zoomMeetingId: '55555555555', joinUrl: 'https://zoom.us/j/55555555555' });
    }
    return fakeResponse(404, { error: 'nf' });
  });
  const whole = await createOrReplaceZoomMeetingForSession({
    session: makeSession({ zoomMeetingId: undefined, zoomJoinUrl: undefined, syncState: 'pending' }),
    sessions: [makeSession({ zoomMeetingId: undefined, zoomJoinUrl: undefined, syncState: 'pending' }), wed],
    records: [],
    history: [],
    replaceWholeGroup: true
  });
  assert.equal(whole.ok, true);
  const wedAfter = whole.sessions.find((s: any) => s.id === 'gws_g1_3_1700')!;
  assert.equal(wedAfter.syncState, 'error');
  assert.ok(wedAfter.zoomSeriesExpiresAt);
  console.log('ok 14 whole-group honest status');

  // 12: series weekday from newDate; occurrence body minimal; guards.
  const patchBodies: any[] = [];
  __setZoomProxyFetchForTesting(async (url: string, init?: any) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if ((init?.method || 'GET') === 'GET') {
      return fakeResponse(200, {
        zoomMeetingId: '12345678901', topic: 'Monday - 17:00 - Grade 8',
        joinUrl: 'https://zoom.us/j/12345678901', type: 8, duration: 60,
        timezone: 'Africa/Cairo',
        recurrence: { type: 2, repeatInterval: 1, weeklyDays: '2' },
        occurrences: [{ occurrenceId: 'occ1', startTime: '2099-01-04T15:00:00Z', duration: 60, status: 'available' }]
      });
    }
    patchBodies.push(JSON.parse(String(init?.body || '{}')));
    return fakeResponse(200, { updated: true });
  });
  // 2099-01-07 is a Wednesday; session weekday is Monday.
  const seriesMove = await patchZoomMeetingForLessonReschedule({
    session: makeSession(), newDate: '2099-01-07', newTime: '18:00',
    durationMinutes: 60, scope: 'series'
  });
  assert.equal(seriesMove.ok, true);
  assert.equal(patchBodies[0].weeklyDay, 4); // Zoom: 1=Sun .. 4=Wed
  const occMove = await patchZoomMeetingForLessonReschedule({
    session: makeSession(), newDate: '2099-01-05', newTime: '18:00',
    durationMinutes: 60, scope: 'occurrence',
    originalDate: '2099-01-04', originalTime: '17:00'
  });
  assert.equal(occMove.ok, true);
  assert.equal(patchBodies[1].autoRecording, 'cloud');
  assert.equal('weeklyDay' in patchBodies[1], false);
  const badDur = await patchZoomMeetingForLessonReschedule({
    session: makeSession(), newDate: '2099-01-05', newTime: '18:00',
    durationMinutes: 0.5, scope: 'series'
  });
  assert.equal(badDur.ok, false);
  console.log('ok 12 reschedule guards');

  // 13: waiting-room toggle PATCHes only waitingRoom, keeps needs_update.
  const wrBodies: any[] = [];
  __setZoomProxyFetchForTesting(async (url: string, init?: any) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    wrBodies.push(JSON.parse(String(init?.body || '{}')));
    return fakeResponse(200, { updated: true });
  });
  const wr = await disableWaitingRoomForExistingZoomMeetings({
    sessions: [makeSession({ syncState: 'needs_update' })],
    records: [],
    history: []
  });
  assert.equal(wr.updatedCount, 1);
  assert.deepEqual(wrBodies[0], { waitingRoom: false });
  assert.equal(wr.sessions[0].syncState, 'needs_update');
  console.log('ok 13 waiting room only');

  // 17: exists unknown on 500; connected not minted from credentials.
  __setZoomProxyFetchForTesting(async (url: string) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if (url === '/api/zoom/status') return fakeResponse(200, { hasCredentials: true, defaultTimezone: 'Africa/Cairo' });
    return fakeResponse(500, { error: 'boom' });
  });
  const hostStart = await fetchHostStartUrlForSession('12345678901');
  assert.equal(hostStart.ok, false);
  assert.equal(hostStart.exists, undefined);
  __resetZoomServiceMemoryForTesting();
  const status = await getZoomConnectionStatus();
  assert.equal(status.hasCredentials, true);
  assert.equal(status.connected, false);
  console.log('ok 17 status signals');

  // 3+18: checkpoint {ok:false} aborts, not completed; counts sane.
  const preview = buildZoomMigrationPreview({
    groups: [makeGroup({ schedules: [{ day: 'Monday', time: '17:00' }, { day: 'Wednesday', time: '17:00' }] })],
    existingSessions: []
  });
  assert.equal(preview.items.length, 2);
  let bulkCreates = 0;
  __setZoomProxyFetchForTesting(async (url: string, init?: any) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    if (url.includes('/create')) {
      bulkCreates++;
      const id = String(60000000000 + bulkCreates);
      return fakeResponse(200, { zoomMeetingId: id, joinUrl: `https://zoom.us/j/${id}` });
    }
    if (url.startsWith('/api/zoom/meetings?')) {
      return fakeResponse(200, { meetings: [], nextPageToken: '' });
    }
    return fakeResponse(404, { error: 'nf' });
  });
  const bulk = await executeBulkZoomMigration({
    mode: 'standardize_all',
    preview,
    existingRecords: [],
    existingHistory: [],
    onCheckpoint: async () => ({ ok: false, error: 'quota' })
  });
  assert.equal(bulk.completed, false);
  assert.equal(bulk.checkpointError, 'quota');
  assert.equal(bulkCreates, 1, 'aborts after first checkpoint failure');
  console.log('ok 3 checkpoint failure');

  // 2: cleanup refuses to delete without durable checkpoint.
  __resetCleanupRebuildMemoryForTesting();
  const store = new Map<string, any>();
  __setCleanupStorageAdapterForTesting({
    getItem: async (k: string) => (store.has(k) ? JSON.parse(JSON.stringify(store.get(k))) : null),
    setItem: async (k: string, v: any) => { store.set(k, JSON.parse(JSON.stringify(v))); },
    removeItem: async (k: string) => { store.delete(k); }
  } as any);
  saveZoomUiMeta({ connected: true, hasCredentials: true });
  const deleted: string[] = [];
  __setZoomProxyFetchForTesting(async (url: string, init?: any) => {
    if (url === '/api/zoom/session') return fakeResponse(200, { sessionToken: 't' });
    const method = (init?.method || 'GET').toUpperCase();
    if (url.startsWith('/api/zoom/meetings?') && method === 'GET') {
      const u = new URL(url, 'http://localhost');
      if (u.searchParams.get('type') === 'live') {
        return fakeResponse(200, { meetings: [], nextPageToken: '', hostScope: 'single_connected_host' });
      }
      return fakeResponse(200, {
        meetings: [{
          id: '99112233445', topic: 'Old', type: 8,
          joinUrl: 'https://zoom.us/j/99112233445'
        }],
        nextPageToken: '', hostScope: 'single_connected_host'
      });
    }
    if (url.startsWith('/api/zoom/meetings/') && method === 'DELETE') {
      deleted.push(url);
      return fakeResponse(200, { deleted: true });
    }
    return fakeResponse(404, { error: 'nf' });
  });
  const cleanupGroup = makeGroup({ zoomLink: 'https://zoom.us/j/99112233445' });
  const cleanupPreview = await previewZoomCalendarCleanupRebuild({
    groups: [cleanupGroup],
    existingSessions: [],
    existingRecords: [],
    existingHistory: [],
    timezone: 'Africa/Cairo',
    calendarAccessToken: null,
    retryDelayMs: 0
  });
  assert.equal(cleanupPreview.ok, true);
  __setCleanupStorageAdapterForTesting({
    getItem: async () => null,
    setItem: async () => { throw new Error('quota exceeded'); },
    removeItem: async () => {}
  } as any);
  await assert.rejects(
    executeZoomCalendarCleanupRebuild({
      mode: 'start',
      preview: cleanupPreview.preview,
      groups: [cleanupGroup],
      existingSessions: [],
      existingRecords: [],
      existingHistory: [],
      includeGoogleCalendar: false,
      pacingDelayMs: 0,
      retryDelayMs: 0
    }),
    /quota/
  );
  assert.deepEqual(deleted, []);
  __setCleanupStorageAdapterForTesting(null);
  __setZoomProxyFetchForTesting(null);
  console.log('ok 2 cleanup checkpoint fail-closed');

  console.log('team28Zoom20261221 passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
