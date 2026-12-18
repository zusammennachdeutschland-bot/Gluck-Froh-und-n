import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import expressApp from '../api/expressApp';
import { Group, GroupWeeklySession, ZoomMeetingRecord } from '../types';
import {
  __resetZoomServerVaultForTesting,
  __setZoomServerUpstreamFetchForTesting
} from '../server/zoomServerProxy';
import {
  __resetZoomServiceMemoryForTesting,
  __setZoomProxyFetchForTesting,
  buildZoomMigrationPreview,
  connectZoomAccount,
  createOrReplaceZoomMeetingForSession,
  executeBulkZoomMigration,
  patchZoomMeetingForLessonReschedule,
  saveZoomUiMeta,
  updateZoomMeetingForSession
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

  // ==========================================================================
  // TEST 4 (X-P2-6): Rescheduling an online lesson PATCHes the SAME Zoom
  // meeting (new start_time/duration) and keeps the SAME join link.
  // No DELETE, no POST create — ever, including when the remote meeting is
  // gone (404). A session with no API-managed meeting is skipped quietly.
  // ==========================================================================
  {
    __resetZoomServiceMemoryForTesting();
    saveZoomUiMeta({ connected: true, hasCredentials: true, hostEmail: 'host@glueck.de' });

    const group = makeZoomGroup();
    const rec = reconcileGroupWeeklySessions({ group, existingSessions: [], timezone: 'Africa/Cairo' });
    const baseSession: GroupWeeklySession = rec.sessions[0];
    assert.ok(baseSession, 'Reconciled session must exist for the test group');
    const session: GroupWeeklySession = {
      ...baseSession,
      zoomMeetingId: '77000000001',
      zoomJoinUrl: 'https://zoom.us/j/77000000001?pwd=clean',
      meetingSource: 'zoom_api',
      syncState: 'synced',
      weekday: 1,
      startTime: '18:00',
      durationMinutes: 60,
      standardizedTitle: 'Monday - 18:00 - Zoom Group',
      timezone: 'Africa/Cairo',
      recurrence: 'weekly'
    };

    const patchedBodies: any[] = [];
    const createdBodies: any[] = [];
    const deletedIds: string[] = [];
    let patchMode: 'ok' | 'not_found' = 'ok';
    let inspectRecurring = false;
    __setZoomProxyFetchForTesting(async (url, init) => {
      if (url === '/api/zoom/session') return makeFakeResponse(200, { sessionToken: 'sess_tok' });
      const method = (init?.method || 'GET').toUpperCase();
      if (inspectRecurring && url === '/api/zoom/meetings/77000000001' && method === 'GET') {
        return makeFakeResponse(200, {
          zoomMeetingId: '77000000001', topic: 'Monday - 18:00 - Zoom Group',
          joinUrl: 'https://zoom.us/j/77000000001?pwd=clean', type: 8,
          recurrence: { type: 2, repeatInterval: 1, weeklyDays: '2' },
          occurrences: [
            { occurrenceId: 'occ1', startTime: '2026-12-07T18:00:00', duration: 60, status: 'available' },
            { occurrenceId: 'occ2', startTime: '2026-12-14T18:00:00', duration: 60, status: 'available' },
          ],
        });
      }
      if (url === '/api/zoom/meetings/77000000001' && method === 'PATCH') {
        patchedBodies.push(JSON.parse(String(init?.body || '{}')));
        if (patchMode === 'not_found') return makeFakeResponse(404, { error: 'Meeting not found' });
        return makeFakeResponse(200, { ok: true, updated: true, zoomMeetingId: '77000000001' });
      }
      if (url === '/api/zoom/meetings/create' && method === 'POST') {
        createdBodies.push(JSON.parse(String(init?.body || '{}')));
        return makeFakeResponse(200, {
          ok: true,
          zoomMeetingId: '79999999999',
          joinUrl: 'https://zoom.us/j/79999999999?pwd=new'
        });
      }
      if (url.startsWith('/api/zoom/meetings/') && method === 'DELETE') {
        deletedIds.push(decodeURIComponent(url.split('/').pop()!));
        return makeFakeResponse(200, { ok: true, deleted: true });
      }
      return makeFakeResponse(404, { error: 'Not found ' + url });
    });

    // (a) Happy path: Mon 18:00 (60m) -> Wed 2026-12-09 19:30 (90m)
    const res = await patchZoomMeetingForLessonReschedule({
      session,
      newDate: '2026-12-09',
      newTime: '19:30',
      durationMinutes: 90
    });
    assert.equal(res.ok, true, `PATCH must succeed: ${res.error || ''}`);
    assert.equal(res.zoomMeetingId, '77000000001', 'Same Zoom meeting ID throughout');
    assert.equal(res.joinUrl, 'https://zoom.us/j/77000000001?pwd=clean', 'Same join link throughout — never replaced');
    assert.equal(patchedBodies.length, 1, 'Exactly one PATCH call must be made');
    assert.equal(patchedBodies[0].startTime, '2026-12-09T19:30:00', 'PATCH carries the new start time');
    assert.equal(patchedBodies[0].duration, 90, 'PATCH carries the real (rescheduled) duration');
    assert.equal(patchedBodies[0].timezone, 'Africa/Cairo', 'PATCH carries the Cairo timezone');
    assert.equal(
      patchedBodies[0].autoRecording,
      'cloud',
      'OLD-ZOOM-REC: reschedule PATCH must request cloud auto-recording so the recording arrives via Grain'
    );
    assert.equal(patchedBodies[0].weeklyDay, undefined, 'R20-calendar1: no weeklyDay — that rewrites the whole series');
    assert.equal(patchedBodies[0].repeatInterval, undefined, 'R20-calendar1: no repeatInterval series rewrite');
    assert.equal(createdBodies.length, 0, 'No new meeting may be created on reschedule');
    assert.equal(deletedIds.length, 0, 'The old meeting/link is never deleted');

    // (b) 404: remote meeting gone — report the failure, do NOT create a replacement.
    patchMode = 'not_found';
    const gone = await patchZoomMeetingForLessonReschedule({
      session,
      newDate: '2026-12-10',
      newTime: '18:00',
      durationMinutes: 60
    });
    assert.equal(gone.ok, false, 'A 404 PATCH must report failure');
    assert.equal(gone.joinUrl, 'https://zoom.us/j/77000000001?pwd=clean', 'Stored join link stays untouched on failure');
    assert.equal(createdBodies.length, 0, 'A 404 must NOT trigger creating a replacement meeting');
    assert.equal(deletedIds.length, 0, 'A 404 must NOT delete anything');

    // (c) No API-managed meeting (manual link): skip quietly, attempt nothing.
    const manualSession: GroupWeeklySession = { ...session, zoomMeetingId: undefined, meetingSource: 'manual' };
    const callsBefore = patchedBodies.length + createdBodies.length + deletedIds.length;
    const skipped = await patchZoomMeetingForLessonReschedule({
      session: manualSession,
      newDate: '2026-12-10',
      newTime: '18:00',
      durationMinutes: 60
    });
    assert.equal(skipped.ok, false, 'A non-API-managed session cannot be PATCHed');
    assert.equal(skipped.skipped, 'not_api_managed');
    assert.equal(
      patchedBodies.length + createdBodies.length + deletedIds.length,
      callsBefore,
      'No Zoom call at all for a non-API-managed session'
    );

    // (d) Pass4 learning #1: explicit SERIES move (change_group_time)
    // PATCHes the whole weekly series at the new time — recurrence
    // restated, NO occurrenceId, same meeting/link, no create/delete.
    // Inspect would report a recurring meeting; series intent must
    // not be refused by the occurrence fail-closed selector.
    patchMode = 'ok';
    inspectRecurring = true;
    const seriesSession: GroupWeeklySession = {
      ...session, startTime: '19:30', standardizedTitle: 'Monday - 19:30 - Zoom Group',
    };
    const seriesRes = await patchZoomMeetingForLessonReschedule({
      session: seriesSession,
      newDate: '2026-12-07',
      newTime: '19:30',
      durationMinutes: 60,
      scope: 'series',
    });
    assert.equal(seriesRes.ok, true, `series PATCH must succeed: ${seriesRes.error || ''}`);
    const seriesBody = patchedBodies[patchedBodies.length - 1];
    assert.equal(seriesBody.startTime, '2026-12-07T19:30:00');
    assert.equal(seriesBody.occurrenceId, undefined, 'series move carries no occurrenceId');
    assert.equal(seriesBody.weeklyDay, 2, 'series move restates Monday recurrence (Zoom day 2)');
    assert.equal(seriesBody.repeatInterval, 1, 'weekly series keeps repeatInterval 1');
    assert.equal(createdBodies.length, 0, 'series move never creates a replacement');
    assert.equal(deletedIds.length, 0, 'series move never deletes');

    // Biweekly phase is preserved on a series move.
    const biweeklyRes = await patchZoomMeetingForLessonReschedule({
      session: { ...seriesSession, recurrence: 'biweekly_b' },
      newDate: '2026-12-07', newTime: '19:30', durationMinutes: 60, scope: 'series',
    });
    assert.equal(biweeklyRes.ok, true);
    assert.equal(patchedBodies[patchedBodies.length - 1].repeatInterval, 2, 'biweekly series keeps repeatInterval 2');

    // (e) Occurrence intent (default) against the same recurring
    // meeting WITHOUT originalDate still fails closed — no PATCH.
    const patchesBefore = patchedBodies.length;
    const noOriginal = await patchZoomMeetingForLessonReschedule({
      session, newDate: '2026-12-09', newTime: '19:30', durationMinutes: 60,
    });
    assert.equal(noOriginal.ok, false, 'occurrence move without originalDate must refuse');
    assert.equal(patchedBodies.length, patchesBefore, 'fail-closed: series NOT patched by omission');

    // Exact occurrence still moves alone, with no recurrence rewrite.
    const occRes = await patchZoomMeetingForLessonReschedule({
      session, newDate: '2026-12-09', newTime: '19:30', durationMinutes: 60,
      scope: 'occurrence', originalDate: '2026-12-07', originalTime: '18:00',
    });
    assert.equal(occRes.ok, true, `occurrence PATCH must succeed: ${occRes.error || ''}`);
    const occBody = patchedBodies[patchedBodies.length - 1];
    assert.equal(occBody.occurrenceId, 'occ1', 'exact occurrence identified');
    assert.equal(occBody.weeklyDay, undefined, 'occurrence move never rewrites series recurrence');

    // Contradictory intent (series + originalDate) is refused, no PATCH.
    const patchesBeforeContra = patchedBodies.length;
    const contra = await patchZoomMeetingForLessonReschedule({
      session: seriesSession, newDate: '2026-12-07', newTime: '19:30',
      durationMinutes: 60, scope: 'series', originalDate: '2026-12-07', originalTime: '18:00',
    });
    assert.equal(contra.ok, false, 'series+originalDate is contradictory and refused');
    assert.equal(patchedBodies.length, patchesBeforeContra, 'contradictory intent: nothing patched');
    passed++;
    console.log('✓ Test 4 (X-P2-6): Reschedule PATCHes the same Zoom meeting, keeps the same join link, never creates/deletes');
  }

  // ==========================================================================
  // TEST 5 (OLD-ZOOM-REC): A pre-existing meeting updated via PATCH gets
  // cloud auto-recording like a newly created one, in every layer.
  // (a) Client: updateZoomMeetingForSession PATCH body carries
  //     autoRecording: 'cloud'; same meeting ID + join URL, no create/delete.
  // (b) Server: end-to-end through the real express app with a fake upstream
  //     Zoom fetch — the upstream PATCH body carries
  //     settings.auto_recording === 'cloud'. A PATCH without autoRecording
  //     must NOT send auto_recording at all (never 'none': PATCH must not
  //     switch off recording a meeting already had).
  // (c) Android: the native plugin's updateMeeting reads autoRecording and
  //     puts auto_recording into the PATCH settings (source guard — the
  //     plugin itself cannot run under tsx).
  // ==========================================================================
  {
    // ---- (a) Client layer, fake proxy fetch ----
    __resetZoomServiceMemoryForTesting();
    saveZoomUiMeta({ connected: true, hasCredentials: true, hostEmail: 'host@glueck.de' });

    const group = makeZoomGroup();
    const rec = reconcileGroupWeeklySessions({ group, existingSessions: [], timezone: 'Africa/Cairo' });
    const baseSession: GroupWeeklySession = rec.sessions[0];
    assert.ok(baseSession, 'Reconciled session must exist for the test group');
    const session: GroupWeeklySession = {
      ...baseSession,
      zoomMeetingId: '77000000001',
      zoomJoinUrl: 'https://zoom.us/j/77000000001?pwd=clean',
      meetingSource: 'zoom_api',
      syncState: 'synced',
      weekday: 1,
      startTime: '18:00',
      durationMinutes: 60,
      standardizedTitle: 'Monday - 18:00 - Zoom Group',
      timezone: 'Africa/Cairo',
      recurrence: 'weekly'
    };

    const updatePatchBodies: any[] = [];
    const updateCreatedBodies: any[] = [];
    const updateDeletedIds: string[] = [];
    __setZoomProxyFetchForTesting(async (url, init) => {
      if (url === '/api/zoom/session') return makeFakeResponse(200, { sessionToken: 'sess_tok' });
      const method = (init?.method || 'GET').toUpperCase();
      if (url === '/api/zoom/meetings/77000000001' && method === 'PATCH') {
        updatePatchBodies.push(JSON.parse(String(init?.body || '{}')));
        return makeFakeResponse(200, { ok: true, updated: true, zoomMeetingId: '77000000001' });
      }
      if (url === '/api/zoom/meetings/create' && method === 'POST') {
        updateCreatedBodies.push(JSON.parse(String(init?.body || '{}')));
        return makeFakeResponse(200, {
          ok: true,
          zoomMeetingId: '79999999999',
          joinUrl: 'https://zoom.us/j/79999999999?pwd=new'
        });
      }
      if (url.startsWith('/api/zoom/meetings/') && method === 'DELETE') {
        updateDeletedIds.push(decodeURIComponent(url.split('/').pop()!));
        return makeFakeResponse(200, { ok: true, deleted: true });
      }
      return makeFakeResponse(404, { error: 'Not found ' + url });
    });

    const updateRes = await updateZoomMeetingForSession({
      session,
      sessions: [session],
      records: [] as ZoomMeetingRecord[],
      history: [],
      timezone: 'Africa/Cairo'
    });
    assert.equal(updateRes.ok, true, `PATCH update must succeed: ${updateRes.error || ''}`);
    assert.equal(updatePatchBodies.length, 1, 'Exactly one PATCH call must be made');
    assert.equal(
      updatePatchBodies[0].autoRecording,
      'cloud',
      'OLD-ZOOM-REC (client): session-update PATCH must request cloud auto-recording'
    );
    assert.equal(updateCreatedBodies.length, 0, 'Updating a meeting must never create a replacement');
    assert.equal(updateDeletedIds.length, 0, 'Updating a meeting must never delete the old one');
    assert.equal(
      updateRes.updatedSession?.zoomJoinUrl,
      'https://zoom.us/j/77000000001?pwd=clean',
      'Join URL stays the same after a PATCH update'
    );
    assert.equal(updateRes.updatedSession?.syncState, 'synced');
    __setZoomProxyFetchForTesting(null);

    // ---- (b) Server layer end-to-end, real express app + fake upstream Zoom ----
    __resetZoomServerVaultForTesting();
    __resetZoomServiceMemoryForTesting();
    const upstreamPatchBodies: any[] = [];
    const upstreamCreates: any[] = [];
    const upstreamDeletes: string[] = [];
    __setZoomServerUpstreamFetchForTesting(async (url, init) => {
      const jsonResp = (status: number, obj: any) => new Response(JSON.stringify(obj), { status });
      if (url.startsWith('https://zoom.us/oauth/token')) {
        return jsonResp(200, { access_token: 'zoom_test_token_old_zoom_rec', token_type: 'bearer', expires_in: 3600 });
      }
      if (url === 'https://api.zoom.us/v2/users/me') {
        return jsonResp(200, { id: 'zoom_host_1', email: 'teacher@glueck.app', type: 2 });
      }
      if (url === 'https://api.zoom.us/v2/users/me/meetings' && init?.method === 'POST') {
        const parsed = JSON.parse(String(init?.body || '{}'));
        upstreamCreates.push(parsed);
        return jsonResp(201, {
          id: 77000000001,
          topic: parsed.topic,
          join_url: 'https://zoom.us/j/77000000001?pwd=clean',
          start_url: 'https://zoom.us/s/77000000001?zak=SECRET_ZAK',
          password: 'PASS77000000001',
          host_email: 'teacher@glueck.app',
          timezone: parsed.timezone || 'Africa/Cairo'
        });
      }
      if (url.startsWith('https://api.zoom.us/v2/meetings/') && init?.method === 'PATCH') {
        upstreamPatchBodies.push(JSON.parse(String(init?.body || '{}')));
        return new Response(null, { status: 204 });
      }
      if (url.startsWith('https://api.zoom.us/v2/meetings/') && init?.method === 'DELETE') {
        upstreamDeletes.push(url);
        return new Response(null, { status: 204 });
      }
      return jsonResp(404, { message: 'Not found' });
    });

    const server = expressApp.listen(0);
    try {
      const addr = server.address() as any;
      const baseUrl = `http://127.0.0.1:${addr.port}`;
      __setZoomProxyFetchForTesting(async (reqPath, init) => {
        const r = await fetch(`${baseUrl}${reqPath}`, init);
        return { ok: r.ok, status: r.status, json: () => r.json(), headers: r.headers };
      });

      const connectRes = await connectZoomAccount({
        accountId: 'acc_old_zoom_rec_1234',
        clientId: 'cli_old_zoom_rec_1234',
        clientSecret: 'sec_old_zoom_rec_1234',
        defaultTimezone: 'Africa/Cairo'
      });
      assert.equal(connectRes.ok, true, `Zoom connect must succeed: ${connectRes.error || ''}`);

      const createRes = await createOrReplaceZoomMeetingForSession({
        session,
        sessions: [session],
        records: [] as ZoomMeetingRecord[],
        history: [],
        timezone: 'Africa/Cairo'
      });
      assert.equal(createRes.ok, true, `Meeting creation must succeed: ${createRes.error || ''}`);
      assert.equal(String(createRes.updatedSession?.zoomMeetingId), '77000000001');
      // The create path already sent cloud auto-recording upstream (BUG-15).
      assert.equal(
        upstreamCreates[0]?.settings?.auto_recording,
        'cloud',
        'Create path still requests cloud auto-recording upstream'
      );

      const patchesBefore = upstreamPatchBodies.length;
      const serverUpdateRes = await updateZoomMeetingForSession({
        session: createRes.updatedSession!,
        sessions: createRes.sessions,
        records: createRes.records,
        history: createRes.history,
        timezone: 'Africa/Cairo'
      });
      assert.equal(serverUpdateRes.ok, true, `Server PATCH update must succeed: ${serverUpdateRes.error || ''}`);
      assert.equal(upstreamPatchBodies.length, patchesBefore + 1, 'Exactly one upstream Zoom PATCH must be made');
      const upstreamPatch = upstreamPatchBodies[upstreamPatchBodies.length - 1];
      assert.equal(
        upstreamPatch.settings?.auto_recording,
        'cloud',
        'OLD-ZOOM-REC (server): upstream Zoom PATCH must carry settings.auto_recording = cloud'
      );
      assert.equal(upstreamPatch.settings?.waiting_room, false, 'PATCH still carries waiting_room: false');
      assert.equal(upstreamCreates.length, 1, 'The update must not create a replacement meeting upstream');
      assert.equal(upstreamDeletes.length, 0, 'The update must not delete anything upstream');
      assert.equal(
        serverUpdateRes.updatedSession?.zoomJoinUrl,
        'https://zoom.us/j/77000000001?pwd=clean',
        'Join URL stays the same after the server PATCH'
      );

      // A PATCH request without autoRecording must leave the setting alone:
      // the upstream body must carry NO auto_recording key at all (never 'none').
      const sessRes = await fetch(`${baseUrl}/api/zoom/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Zoom-Local-Client': 'glueck-web' },
        body: JSON.stringify({ deviceId: 'local_teacher' })
      });
      const sessParsed: any = await sessRes.json();
      assert.ok(sessParsed.sessionToken, 'Loopback session token must be issued');
      const barePatchRes = await fetch(`${baseUrl}/api/zoom/meetings/77000000001`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Zoom-Local-Client': 'glueck-web',
          'X-Zoom-Session-Token': sessParsed.sessionToken
        },
        body: JSON.stringify({ topic: 'Monday - 18:00 - Zoom Group', duration: 60, timezone: 'Africa/Cairo' })
      });
      assert.equal(barePatchRes.status, 200, 'Bare PATCH without autoRecording must still succeed');
      const bareUpstreamPatch = upstreamPatchBodies[upstreamPatchBodies.length - 1];
      assert.equal(
        'auto_recording' in (bareUpstreamPatch.settings || {}),
        false,
        'OLD-ZOOM-REC (server): a PATCH without autoRecording must not touch the recording setting (never send none)'
      );
    } finally {
      server.close();
      __setZoomProxyFetchForTesting(null);
      __setZoomServerUpstreamFetchForTesting(null);
    }

    // ---- (c) Android plugin source guard ----
    const pluginPath = path.join(process.cwd(), 'android/app/src/main/java/com/glueck/app/ZoomSecureBridgePlugin.java');
    const pluginSrc = fs.readFileSync(pluginPath, 'utf8');
    const updateStart = pluginSrc.indexOf('public void updateMeeting');
    assert.ok(updateStart >= 0, 'ZoomSecureBridgePlugin must still have updateMeeting');
    const updateEnd = pluginSrc.indexOf('public void ', updateStart + 10);
    const updateSrc = updateEnd >= 0 ? pluginSrc.slice(updateStart, updateEnd) : pluginSrc.slice(updateStart);
    assert.ok(updateSrc.includes('autoRecording'), 'OLD-ZOOM-REC (android): updateMeeting must read autoRecording');
    assert.ok(
      updateSrc.includes('"auto_recording"'),
      'OLD-ZOOM-REC (android): updateMeeting must put auto_recording into the PATCH settings'
    );
    assert.ok(
      updateSrc.includes('OLD-ZOOM-REC'),
      'OLD-ZOOM-REC (android): updateMeeting must carry the OLD-ZOOM-REC marker'
    );

    passed++;
    console.log('✓ Test 5 (OLD-ZOOM-REC): PATCH requests cloud auto-recording in client + server, never disables it, Android plugin carries it');
  }

  // ---- Test 6 (R1-24, 2026-12-06): a Meet group never falls back to a Zoom link ----
  {
    const { getGroupMeetingLink } = await import('../utils/groupPlatformUtils');
    const meetNoLink = { id: 'g1', onlinePlatform: 'meet', zoomLink: 'https://zoom.us/j/111', meetLink: '' } as unknown as Group;
    assert.equal(
      getGroupMeetingLink(meetNoLink),
      '',
      'R1-24: Meet group without a Meet link must show NO link, never its stale Zoom link'
    );
    const meetWithLink = { id: 'g2', onlinePlatform: 'meet', zoomLink: 'https://zoom.us/j/111', meetLink: 'https://meet.google.com/abc-defg-hij' } as unknown as Group;
    assert.equal(
      getGroupMeetingLink(meetWithLink),
      'https://meet.google.com/abc-defg-hij',
      'R1-24: Meet group with a Meet link shows the Meet link'
    );
    const zoomGroup = { id: 'g3', onlinePlatform: 'zoom', zoomLink: 'https://zoom.us/j/222', meetLink: '' } as unknown as Group;
    assert.equal(
      getGroupMeetingLink(zoomGroup),
      'https://zoom.us/j/222',
      'R1-24: Zoom groups still show their Zoom link'
    );

    passed++;
    console.log('✓ Test 6 (R1-24): Meet groups never fall back to a Zoom link');
  }

  console.log(`\nALL ${passed} AUDIT ZOOM FIXES TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('AUDIT ZOOM FIXES TEST FAILED:', err);
  process.exit(1);
});
