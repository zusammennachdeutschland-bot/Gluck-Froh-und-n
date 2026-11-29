import assert from 'node:assert/strict';
import { Group, GroupWeeklySession, ZoomMeetingRecord } from '../types';
import {
  __resetZoomServiceMemoryForTesting,
  __setZoomProxyFetchForTesting,
  buildZoomMigrationPreview,
  createOrReplaceZoomMeetingForSession,
  executeBulkZoomMigration,
  saveZoomUiMeta
} from '../services/zoomService';
import { reconcileGroupWeeklySessions } from '../services/zoomSessionStandardizer';
import {
  __resetCleanupRebuildMemoryForTesting,
  __setCleanupStorageAdapterForTesting,
  applyCleanupMeetingExclusions,
  executeZoomCalendarCleanupRebuild,
  previewZoomCalendarCleanupRebuild
} from '../services/zoomCalendarCleanupRebuildService';

function makeFakeResponse(status: number, body: any, headers: Record<string, string> = {}) {
  const lowerHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) lowerHeaders[k.toLowerCase()] = v;
  const textBody = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (k: string) => lowerHeaders[k.toLowerCase()] ?? null
    },
    json: async () => (typeof body === 'string' ? JSON.parse(body || '{}') : body),
    text: async () => textBody
  } as unknown as Response;
}

function createPersistentTestStore() {
  const map = new Map<string, any>();
  return {
    map,
    adapter: {
      getItem: async (k: string) => (map.has(k) ? JSON.parse(JSON.stringify(map.get(k))) : null),
      setItem: async (k: string, v: any) => {
        map.set(k, JSON.parse(JSON.stringify(v)));
      },
      removeItem: async (k: string) => {
        map.delete(k);
      }
    }
  };
}

function makeZoomGroup(): Group {
  return {
    id: 'grp_zoom',
    name: 'Zoom Group',
    grade: 'B1',
    type: 'online',
    status: 'active',
    monthlyPackagePrice: 1200,
    sessionCount: 4,
    color: '#2563eb',
    lessonDurationMinutes: 60,
    schedules: [{ day: 'Monday', time: '18:00' }],
    zoomLink: 'https://us05web.zoom.us/j/99112233445'
  };
}

function makeMeetGroup(): Group {
  return {
    id: 'grp_meet',
    name: 'Meet Group',
    grade: 'B1',
    type: 'online',
    onlinePlatform: 'meet',
    status: 'active',
    monthlyPackagePrice: 1200,
    sessionCount: 4,
    color: '#0ea5e9',
    lessonDurationMinutes: 60,
    schedules: [{ day: 'Tuesday', time: '18:00' }],
    meetLink: 'https://meet.google.com/abc-defg-hij'
  };
}

async function runTests() {
  let passed = 0;

  // ==========================================================================
  // TEST 1 (BUG-13): Meet groups are excluded from the bulk Zoom migration preview
  // ==========================================================================
  {
    __resetZoomServiceMemoryForTesting();
    const preview = buildZoomMigrationPreview({
      groups: [makeZoomGroup(), makeMeetGroup()],
      existingSessions: []
    });
    assert.equal(preview.totalOnlineGroups, 1, 'Only the Zoom group counts as an online group for migration');
    assert.equal(preview.items.length, 1, 'No migration item may be built for a Meet group session');
    assert.equal(preview.items[0].groupId, 'grp_zoom');
    assert.equal(preview.items[0].isMeetGroup, false);
    assert.equal(
      preview.groupsMissingSchedule.some((g) => g.groupId === 'grp_meet'),
      false,
      'Meet groups must not even be reported as missing a schedule for Zoom'
    );

    // Defense-in-depth: the executor must skip a stale preview item flagged as Meet.
    const stalePreview = {
      ...preview,
      items: [
        {
          ...preview.items[0],
          sessionId: 'stale_meet_session',
          sessionCode: 'STALE-MEET',
          groupId: 'grp_meet',
          groupName: 'Meet Group',
          isMeetGroup: true
        }
      ]
    };
    const execRes = await executeBulkZoomMigration({
      mode: 'standardize_all',
      preview: stalePreview,
      existingRecords: [],
      existingHistory: []
    });
    assert.equal(execRes.noOp, true, 'Executor must no-op when the only preview item is a Meet group');
    assert.equal(execRes.succeededCount, 0);
    assert.equal(execRes.createdCount, 0, 'No Zoom meeting may be created for a Meet group');
    passed++;
    console.log('✓ Test 1 (BUG-13): Meet groups excluded from migration preview + executor');
  }

  // ==========================================================================
  // TEST 2 (BUG-14): Cleanup preview never marks an unassociated external
  // meeting for deletion; per-meeting exclusion works; execute keeps it.
  // ==========================================================================
  {
    __resetZoomServiceMemoryForTesting();
    __resetCleanupRebuildMemoryForTesting();
    const store = createPersistentTestStore();
    __setCleanupStorageAdapterForTesting(store.adapter);
    saveZoomUiMeta({ connected: true, hasCredentials: true, hostEmail: 'host@glueck.de' });

    const groups = [makeZoomGroup()];
    const zoomState = new Map<string, any>([
      ['99112233445', { id: '99112233445', topic: 'Old Glück B1.1', type: 8, join_url: 'https://us05web.zoom.us/j/99112233445' }],
      ['88001122334', { id: '88001122334', topic: 'Parent Call (scheduled in Zoom directly)', type: 2, join_url: 'https://zoom.us/j/88001122334' }]
    ]);
    const deletedZoomIds: string[] = [];
    let nextNewMeetingNum = 70000000001;

    __setZoomProxyFetchForTesting(async (url, init) => {
      if (url === '/api/zoom/session') return makeFakeResponse(200, { sessionToken: 'sess_tok' });
      const method = (init?.method || 'GET').toUpperCase();
      if (url.startsWith('/api/zoom/meetings?') && method === 'GET') {
        const u = new URL(url, 'http://localhost');
        if (u.searchParams.get('type') === 'live') {
          return makeFakeResponse(200, { ok: true, meetings: [], nextPageToken: '', hostEmail: 'host@glueck.de', hostScope: 'single_connected_host' });
        }
        return makeFakeResponse(200, {
          ok: true,
          meetings: Array.from(zoomState.values()),
          nextPageToken: '',
          hostEmail: 'host@glueck.de',
          hostScope: 'single_connected_host'
        });
      }
      if (url.startsWith('/api/zoom/meetings/') && method === 'DELETE') {
        const id = decodeURIComponent(url.split('/').pop()!);
        deletedZoomIds.push(id);
        zoomState.delete(id);
        return makeFakeResponse(200, { ok: true, deleted: true, zoomMeetingId: id });
      }
      if (url === '/api/zoom/meetings/create' && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        const id = String(nextNewMeetingNum++);
        const joinUrl = `https://zoom.us/j/${id}?pwd=clean`;
        zoomState.set(id, { id, topic: body.topic, type: 8, join_url: joinUrl });
        return makeFakeResponse(200, { ok: true, zoomMeetingId: id, joinUrl, topic: body.topic, timezone: body.timezone });
      }
      return makeFakeResponse(404, { error: 'Not found ' + url });
    });

    const prevRes = await previewZoomCalendarCleanupRebuild({
      groups,
      existingSessions: [],
      existingRecords: [],
      existingHistory: [],
      timezone: 'Africa/Cairo',
      calendarAccessToken: null,
      retryDelayMs: 0
    });
    assert.equal(prevRes.ok, true);
    const preview = prevRes.preview!;
    const gluckMeeting = preview.zoomMeetings.find((m) => m.id === '99112233445')!;
    const externalMeeting = preview.zoomMeetings.find((m) => m.id === '88001122334')!;
    assert.equal(gluckMeeting.associationSource, 'active_session', 'Meeting linked to a reconciled Glück session');
    assert.equal(gluckMeeting.willDelete, true, 'Glück-associated meeting is deletable');
    assert.equal(externalMeeting.associationSource, 'unreferenced_external_or_manual');
    assert.equal(externalMeeting.willDelete, false, 'Unassociated external meeting must NEVER be marked for deletion');
    assert.equal(preview.zoomMeetingsToDeleteCount, 1);

    // Per-meeting exclusion: excluding the Glück meeting drops the count to 0,
    // and un-excluding restores it (helper must be idempotent).
    const excluded = applyCleanupMeetingExclusions(preview, new Set(['99112233445']));
    assert.equal(excluded.zoomMeetingsToDeleteCount, 0);
    assert.equal(excluded.zoomMeetings.find((m) => m.id === '99112233445')?.willDelete, false);
    assert.equal(excluded.zoomMeetings.find((m) => m.id === '99112233445')?.excludedByUser, true);
    assert.equal(excluded.zoomMeetings.find((m) => m.id === '88001122334')?.willDelete, false);
    const restored = applyCleanupMeetingExclusions(excluded, new Set());
    assert.equal(restored.zoomMeetingsToDeleteCount, 1);
    assert.equal(restored.zoomMeetings.find((m) => m.id === '99112233445')?.willDelete, true);
    assert.equal(restored.zoomMeetings.find((m) => m.id === '99112233445')?.excludedByUser, false);

    // Execute: only the Glück meeting is deleted; the external one survives
    // and final verification still passes.
    const execRes = await executeZoomCalendarCleanupRebuild({
      mode: 'start',
      preview,
      groups,
      existingSessions: [],
      existingRecords: [],
      existingHistory: [],
      includeGoogleCalendar: false,
      pacingDelayMs: 0,
      retryDelayMs: 0
    });
    assert.deepEqual(deletedZoomIds, ['99112233445'], 'Only the Glück-associated meeting may be deleted');
    assert.equal(execRes.operation.state, 'completed');
    assert.equal(execRes.operation.report.zoomMeetingsDeleted, 1);
    assert.equal(execRes.operation.report.verificationPassed, true);
    assert.equal(zoomState.has('88001122334'), true, 'External meeting must still exist after cleanup');
    assert.equal(
      execRes.operation.zoomDeletions.find((z) => z.meetingId === '88001122334')?.status,
      'skipped_kept',
      'External meeting must be recorded as deliberately kept, not pending/failed'
    );
    passed++;
    console.log('✓ Test 2 (BUG-14): External meetings kept, per-meeting exclusion works, execute deletes only Glück meetings');
  }

  // ==========================================================================
  // TEST 3 (BUG-15): App-created meetings request cloud auto-recording
  // ==========================================================================
  {
    __resetZoomServiceMemoryForTesting();
    saveZoomUiMeta({ connected: true, hasCredentials: true, hostEmail: 'host@glueck.de' });

    const group = makeZoomGroup();
    const rec = reconcileGroupWeeklySessions({ group, existingSessions: [], timezone: 'Africa/Cairo' });
    const session: GroupWeeklySession = rec.sessions[0];
    assert.ok(session, 'Reconciled session must exist for the test group');

    const capturedCreateBodies: any[] = [];
    __setZoomProxyFetchForTesting(async (url, init) => {
      if (url === '/api/zoom/session') return makeFakeResponse(200, { sessionToken: 'sess_tok' });
      const method = (init?.method || 'GET').toUpperCase();
      if (url === '/api/zoom/meetings/create' && method === 'POST') {
        const body = JSON.parse(String(init?.body || '{}'));
        capturedCreateBodies.push(body);
        return makeFakeResponse(200, {
          ok: true,
          zoomMeetingId: '77000000001',
          joinUrl: 'https://zoom.us/j/77000000001?pwd=clean',
          topic: body.topic,
          timezone: body.timezone,
          hostEmail: 'host@glueck.de'
        });
      }
      if (url.startsWith('/api/zoom/meetings?') && method === 'GET') {
        return makeFakeResponse(200, { ok: true, meetings: [], nextPageToken: '', hostEmail: 'host@glueck.de', hostScope: 'single_connected_host' });
      }
      return makeFakeResponse(404, { error: 'Not found ' + url });
    });

    const res = await createOrReplaceZoomMeetingForSession({
      session,
      sessions: [session],
      records: [] as ZoomMeetingRecord[],
      history: [],
      timezone: 'Africa/Cairo'
    });
    assert.equal(res.ok, true, `Meeting creation must succeed: ${res.error || ''}`);
    assert.equal(capturedCreateBodies.length, 1, 'Exactly one create call must be made');
    assert.equal(
      capturedCreateBodies[0].autoRecording,
      'cloud',
      'Meeting creation must request cloud auto-recording so Grain has a recording to fetch'
    );
    passed++;
    console.log('✓ Test 3 (BUG-15): Meeting creation requests cloud auto-recording');
  }

  console.log(`\nALL ${passed} AUDIT ZOOM FIXES TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('AUDIT ZOOM FIXES TEST FAILED:', err);
  process.exit(1);
});
