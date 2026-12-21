import assert from 'node:assert/strict';
import {
  __setCalendarFetchForTesting,
  buildGoogleCalendarSyncPreview,
  generateSessionsIcsContent,
  isCalendarSeriesUnchanged,
  listPrimaryGoogleCalendarEventsForCleanup,
  matchGoogleCalendarEventsToZoomCleanup,
  syncSessionsToGoogleCalendar,
  syncSingleSessionToGoogleCalendar
} from '../services/calendarSyncService';
import { deriveDeterministicGoogleEventId } from '../services/zoomSessionStandardizer';

// Team 29/40 (2026-12-21) — Google Calendar sync/matching.
// Every check below failed against the pre-fix tree (probe-verified).

const sess = (over: any = {}): any => ({
  id: 'sess-1', groupId: 'g1', groupNameSnapshot: 'Grade 8', weekday: 1, weekdayName: 'Monday',
  startTime: '19:00', durationMinutes: 60, timezone: 'Africa/Cairo', recurrence: 'weekly',
  sessionCode: 'GR8-MON-1900', standardizedTitle: 'Monday - 19:00 - Grade 8',
  zoomMeetingId: '12345678901', zoomJoinUrl: 'https://zoom.us/j/12345678901',
  meetingSource: 'api', syncState: 'synced', calendarEventUid: 'gluck-session-sess-1@glueck.app',
  calendarSyncStatus: 'not_synced', createdAt: Date.UTC(2026, 0, 1), updatedAt: 1, version: 1, ...over
});
const ref = new Date(Date.UTC(2026, 11, 21, 10, 0)); // Mon 2026-12-21 12:00 Cairo
const json = (obj: any, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const ownedEvent = (id: string, owner = 'sess-1', over: any = {}) => ({
  id, iCalUID: `${id}@google.com`, status: 'confirmed',
  start: { dateTime: '2026-01-05T19:00:00+02:00', timeZone: 'Africa/Cairo' },
  end: { dateTime: '2026-01-05T20:00:00+02:00', timeZone: 'Africa/Cairo' },
  recurrence: ['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO'],
  extendedProperties: { private: { gluckSessionId: owner } }, ...over
});
function mock(handler: (url: string, init: any) => Response | Promise<Response>) {
  const calls: any[] = [];
  __setCalendarFetchForTesting((async (input: any, init: any = {}) => {
    const url = String(input);
    const method = (init.method || 'GET').toUpperCase();
    calls.push({ method, url, body: init.body ? JSON.parse(init.body) : undefined });
    return handler(url, { ...init, method });
  }) as any);
  return calls;
}
let passed = 0;
const ok = (name: string) => { passed++; console.log(`ok - ${name}`); };

async function main() {
  // 1. Stored id pointing at another session's event: never PATCH it.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/foreign1')) return json(ownedEvent('foreign1', 'sess-OTHER'));
      if (init.method === 'GET') return json({ items: [] });
      if (init.method === 'PATCH') return json({ id: 'foreign1' });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess({ googleCalendarEventId: 'foreign1', calendarSyncStatus: 'needs_update' })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
    assert.equal(r.success, false);
    assert.equal(r.errors[0].code, 'CALENDAR_EVENT_OWNED_BY_OTHER_SESSION');
    ok('foreign stored event is never patched');
  }

  // 2. Deterministic id owned by another session: 409 recovery must not patch it either.
  {
    const det = deriveDeterministicGoogleEventId('sess-1');
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes(`/events/${det}`)) return json(ownedEvent(det, 'sess-OTHER'));
      if (init.method === 'GET') return json({ items: [] });
      if (init.method === 'POST') return json({ error: { message: 'conflict' } }, 409);
      if (init.method === 'PATCH') return json({ id: det });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess()], accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
    assert.equal(r.success, false);
    assert.equal(r.errors[0].code, 'CALENDAR_EVENT_OWNED_BY_OTHER_SESSION');
    ok('foreign deterministic event survives 409 recovery');
  }

  // 3. Stored id shared by two active sessions: patch own event, delete nothing.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/shared1')) return json(ownedEvent('shared1', 'sess-2'));
      if (init.method === 'GET' && url.includes('/events/real1')) return json(ownedEvent('real1'));
      if (init.method === 'GET' && url.includes('gluckSessionId%3Dsess-1')) {
        return json({ items: [ownedEvent('real1')] });
      }
      if (init.method === 'GET') return json({ items: [] });
      if (init.method === 'PATCH') return json({ id: url.split('/').pop(), iCalUID: 'y@google.com' });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [
        sess({ googleCalendarEventId: 'shared1', calendarSyncStatus: 'needs_update' }),
        sess({ id: 'sess-2', googleCalendarEventId: 'shared1', calendarSyncStatus: 'synced' })
      ],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.success, true);
    assert.deepEqual(calls.filter((c) => c.method === 'PATCH').map((c) => c.url.split('/').pop()), ['real1']);
    assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0);
    ok('shared stored id heals to own event without deleting it');
  }

  // 4. Deleted copy of an active session never deletes the live event.
  {
    const calls = mock(() => json({ items: [] }));
    const sessions = [
      sess({ googleCalendarEventId: 'live1', calendarSyncStatus: 'synced' }),
      sess({ deleted: true, googleCalendarEventId: 'live1', calendarSyncStatus: 'synced' })
    ];
    const r = await syncSessionsToGoogleCalendar({
      allSessions: sessions, accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(calls.filter((c) => c.method === 'DELETE').length, 0);
    assert.equal(r.deletedCount, 0);
    assert.equal(buildGoogleCalendarSyncPreview(sessions, { includeDeletedCleanup: true }).deleteCount, 0);
    ok('deleted copy sharing active id/event deletes nothing');
  }

  // 5. Deleted session whose stored id was lost: orphan found and removed.
  {
    const det = deriveDeterministicGoogleEventId('sess-1');
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes(`/events/${det}`)) return json(ownedEvent(det));
      if (init.method === 'GET') return json({ items: [ownedEvent(det)] });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return json({}, 404);
    });
    const deleted = sess({ deleted: true, calendarSyncStatus: 'synced', googleCalendarEventId: undefined });
    assert.equal(buildGoogleCalendarSyncPreview([deleted], { includeDeletedCleanup: true }).deleteCount, 1);
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [deleted], accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.deletedCount, 1);
    assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop()), [det]);
    ok('deleted orphan without stored id is cleaned up');
  }

  // 6. Deleted session with foreign stored id: foreign preserved, owned duplicate deleted.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/foreign1')) return json(ownedEvent('foreign1', 'sess-OTHER'));
      if (init.method === 'GET') return json({ items: [ownedEvent('owned1')] });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess({ deleted: true, calendarSyncStatus: 'synced', googleCalendarEventId: 'foreign1' })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.success, true);
    assert.equal(r.deletedCount, 1);
    assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop()), ['owned1']);
    assert.equal(r.sessions[0].googleCalendarEventId, undefined);
    ok('deleted cleanup preserves foreign stored event');
  }

  // 7. Corrupt session shapes: fail only the corrupt, normalize the rest.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET') return json({ items: [] });
      if (init.method === 'POST') return json({ id: JSON.parse(init.body).id, iCalUID: 'x@google.com' });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [
        sess({ id: '', standardizedTitle: 'A' }),
        sess({ id: undefined, standardizedTitle: 'B' }),
        sess({ id: 's-wed', weekday: 'Wednesday', weekdayName: 'Wednesday', standardizedTitle: 'Wednesday - 19:00 - G' }),
        sess({ id: 's-badtime', startTime: '25:99', standardizedTitle: 'Monday - 25:99 - G' }),
        sess({ id: 's-badtz', timezone: 'Cairo/Egypt', standardizedTitle: 'Monday - 19:00 - G2' }),
        sess({ id: 's-long', durationMinutes: 100000, standardizedTitle: 'Monday - 19:00 - G3' }),
        sess({ id: 's-offline', sessionMode: 'offline', locationAddress: 12345, standardizedTitle: 'Monday - 19:00 - G4' })
      ],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    const posts = calls.filter((c) => c.method === 'POST');
    assert.equal(r.failedCount, 3);
    assert.equal(posts.length, 4);
    const wed = posts.find((c) => c.body.summary.startsWith('Wednesday'));
    assert.equal(wed.body.start.dateTime, '2026-12-23T19:00:00');
    assert.deepEqual(wed.body.recurrence, ['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE']);
    assert.equal(posts.find((c) => c.body.summary.endsWith('G2')).body.start.timeZone, 'Africa/Cairo');
    assert.equal(posts.find((c) => c.body.summary.endsWith('G3')).body.end.dateTime, '2026-12-22T07:00:00');
    assert.equal(posts.find((c) => c.body.summary.endsWith('G4')).body.location, '12345');
    ok('corrupt sessions fail alone; day/zone/duration/location normalized');
  }

  // 8. Duplicate session id: second record fails instead of ping-ponging one event.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET') return json({ items: [] });
      if (init.method === 'POST') return json({ id: JSON.parse(init.body).id, iCalUID: 'x@google.com' });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess(), sess({ standardizedTitle: 'Monday - 20:00 - Other', startTime: '20:00' })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
    assert.equal(r.createdCount, 1);
    assert.equal(r.failedCount, 1);
    ok('duplicate session id syncs once');
  }

  // 9. Whitespace stored id is not "already synced".
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET') return json({ items: [] });
      if (init.method === 'POST') return json({ id: JSON.parse(init.body).id, iCalUID: 'x@google.com' });
      return json({}, 404);
    });
    const s = sess({ googleCalendarEventId: '   ', calendarSyncStatus: 'synced' });
    assert.equal(buildGoogleCalendarSyncPreview([s]).createCount, 1);
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [s], accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.createdCount, 1);
    assert.equal(r.skippedCount, 0);
    assert.ok(calls.some((c) => c.method === 'POST'));
    ok('whitespace stored id creates instead of skipping');
  }

  // 10. Missing target fails; syncing one deleted session removes its event.
  {
    mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/ev1')) return json(ownedEvent('ev1'));
      if (init.method === 'GET') return json({ items: [ownedEvent('ev1')] });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return json({}, 404);
    });
    const missing = await syncSingleSessionToGoogleCalendar({
      allSessions: [sess()], sessionId: 'nope', accessToken: 'tok', referenceDate: ref
    });
    assert.equal(missing.success, false);
    assert.equal(missing.errors[0].code, 'SESSION_NOT_FOUND');
    const deleted = await syncSingleSessionToGoogleCalendar({
      allSessions: [sess({ deleted: true, calendarSyncStatus: 'synced', googleCalendarEventId: 'ev1' })],
      sessionId: 'sess-1', accessToken: 'tok', referenceDate: ref
    });
    assert.equal(deleted.deletedCount, 1);
    ok('missing target fails; single deleted session is removed');
  }

  // 11. Series-unchanged: RFC defaults + 12h time + lowercase; seconds/extra day still changed.
  {
    const base = { weekday: 1, interval: 1, byDay: 'MO', timezone: 'Africa/Cairo', desiredStartIsoLocal: '2026-12-21T21:30:00' };
    const mk = (recurrence: string[], start = '2026-01-05T21:30:00+02:00') => ({
      start: { dateTime: start, timeZone: 'Africa/Cairo' }, recurrence
    });
    assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;BYDAY=MO']), startTime: '9:30 PM' }), true);
    assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;BYDAY=MO']), startTime: '٩:٣٠ م' }), true);
    assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;INTERVAL=1']), startTime: '21:30' }), true);
    assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['rrule:freq=weekly;interval=1;byday=mo']), startTime: '21:30' }), true);
    assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO'], '2026-01-05T21:30:45+02:00'), startTime: '21:30' }), false);
    assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,TU']), startTime: '21:30' }), false);
    ok('unchanged check honours defaults/12h/case, rejects seconds/extra day');
  }

  // 12. Unchanged series with missing remote end: PATCH sends end, omits start/recurrence.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/ev1')) {
        const e = ownedEvent('ev1'); delete e.end; return json(e);
      }
      if (init.method === 'GET') return json({ items: [ownedEvent('ev1')] });
      if (init.method === 'PATCH') return json({ id: 'ev1', iCalUID: 'e@google.com' });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess({ googleCalendarEventId: 'ev1', calendarSyncStatus: 'needs_update', durationMinutes: 90 })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.success, true);
    const patch = calls.find((c) => c.method === 'PATCH');
    assert.equal(patch.body.start, undefined);
    assert.equal(patch.body.recurrence, undefined);
    assert.deepEqual(patch.body.end, { dateTime: '2026-01-05T20:30:00', timeZone: 'Africa/Cairo' });
    ok('missing remote end is sent without re-anchoring');
  }

  // 13. 429 stops the run instead of hammering every remaining session.
  {
    const calls = mock(() => json({ error: { message: 'rate' } }, 429));
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess(), sess({ id: 'sess-2' }), sess({ id: 'sess-3' })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.failedCount, 1);
    assert.equal(r.skippedCount, 2);
    assert.equal(r.rateLimited, true);
    assert.ok(calls.length <= 12, `expected <=12 calls, got ${calls.length}`);
    ok('429 breaks with remaining sessions skipped');
  }

  // 14. Repeating page token: bounded listing, duplicate deleted exactly once.
  {
    let listCalls = 0;
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes('privateExtendedProperty')) {
        listCalls++;
        return json({ items: [ownedEvent('dup1'), ownedEvent('chosen1')], nextPageToken: 'same-token' });
      }
      if (init.method === 'GET' && url.includes('/events/dup1')) return json(ownedEvent('dup1'));
      if (init.method === 'GET') return json({}, 404);
      if (init.method === 'PATCH') return json({ id: 'dup1', iCalUID: 'd@google.com' });
      if (init.method === 'DELETE') return new Response(null, { status: 204 });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess()], accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.success, true);
    assert.equal(listCalls, 2);
    assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.url.split('/').pop()), ['chosen1']);
    ok('repeating page token bounded; duplicate deleted once');
  }

  // 15. Landing on a different event clears the stale iCalUID.
  {
    mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/old1')) return json({}, 404);
      if (init.method === 'GET' && url.includes('/events/new1')) return json(ownedEvent('new1'));
      if (init.method === 'GET') return json({ items: [ownedEvent('new1')] });
      if (init.method === 'PATCH') return json({ id: 'new1' });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess({ googleCalendarEventId: 'old1', googleCalendarIcalUid: 'old1@google.com', calendarSyncStatus: 'needs_update' })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.sessions[0].googleCalendarEventId, 'new1');
    assert.equal(r.sessions[0].googleCalendarIcalUid, undefined);
    ok('stale iCalUID cleared when event id changes');
  }

  // 16. Extraction: lookalike host ignored; zoom.com/summary/personal/web-client found.
  {
    const items = [
      { id: 'e1', summary: 'x', description: 'join https://evilzoom.us/j/12345678901' },
      { id: 'e2', summary: 'x', description: 'join https://zoom.com/j/12345678901' },
      { id: 'e3', summary: 'Lesson https://zoom.us/j/12345678901' },
      { id: 'e4', summary: 'x', description: 'join https://zoom.us/my/abdo.teacher' },
      { id: 'e5', summary: 'x', description: 'join https://us02web.zoom.us/wc/12345678901/join?pwd=abc' }
    ];
    mock(() => json({ items }));
    const list = await listPrimaryGoogleCalendarEventsForCleanup({ accessToken: 'tok', retryDelayMs: 0 });
    assert.deepEqual(list.events[0].extractedZoomMeetingIds, []);
    const m = matchGoogleCalendarEventsToZoomCleanup({
      calendarEvents: list.events,
      targetZoomMeetingIds: new Set(['12345678901']),
      targetZoomJoinUrls: new Set(['https://zoom.us/my/abdo.teacher']),
      sessions: []
    });
    assert.deepEqual(m.matchedToDelete.map((e) => e.eventId).sort(), ['e2', 'e3', 'e4', 'e5']);
    ok('zoom host/extraction matching is exact and complete');
  }

  // 17. Exception instances and duplicate records never double-delete.
  {
    const evt: any = {
      id: 'exc1', summary: 'Moved', recurringEventId: 'master1', conferenceJoinUrls: [],
      privateExtendedProperties: { gluckSessionId: 'sess-1' },
      extractedZoomMeetingIds: ['12345678901'], extractedZoomJoinUrls: []
    };
    const master: any = { ...evt, id: 'master1', recurringEventId: undefined, recurrence: ['RRULE:FREQ=WEEKLY'] };
    const m = matchGoogleCalendarEventsToZoomCleanup({
      calendarEvents: [evt, master, master],
      targetZoomMeetingIds: new Set(['12345678901']),
      targetZoomJoinUrls: new Set(),
      sessions: [sess()]
    });
    assert.deepEqual(m.matchedToDelete.map((e) => e.eventId), ['master1']);
    assert.equal(m.totalEventsScanned, 2);
    assert.equal(m.ambiguousEvents.length, 1);
    ok('exception instance flagged, duplicates deduped');
  }

  // 18. Formatted Zoom ids in live/target sets still match (live guard included).
  {
    const evt: any = {
      id: 'live1', summary: 'Live lesson', conferenceJoinUrls: [], privateExtendedProperties: {},
      extractedZoomMeetingIds: ['12345678901'], extractedZoomJoinUrls: []
    };
    const guarded = matchGoogleCalendarEventsToZoomCleanup({
      calendarEvents: [evt],
      targetZoomMeetingIds: new Set(['123 4567 8901']),
      targetZoomJoinUrls: new Set(),
      sessions: [],
      liveZoomMeetingIds: new Set(['123-4567-8901'])
    });
    assert.equal(guarded.matchedToDelete.length, 0);
    assert.equal(guarded.ambiguousEvents.length, 1);
    const unguarded = matchGoogleCalendarEventsToZoomCleanup({
      calendarEvents: [evt],
      targetZoomMeetingIds: new Set(['123 4567 8901']),
      targetZoomJoinUrls: new Set(),
      sessions: []
    });
    assert.equal(unguarded.matchedToDelete.length, 1);
    ok('formatted zoom ids normalize in target/live sets');
  }

  // 19. NaN pagination bound is not an empty complete inventory.
  {
    mock(() => json({ items: [{ id: 'e1', summary: 'x' }] }));
    const r = await listPrimaryGoogleCalendarEventsForCleanup({
      accessToken: 'tok', maxPages: NaN as any, maxRetries: NaN as any, retryDelayMs: 0
    });
    assert.equal(r.ok, true);
    assert.equal(r.events.length, 1);
    assert.equal(r.pagesFetched, 1);
    ok('NaN maxPages still lists events');
  }

  // 20. ICS: corrupt shapes normalized/skipped, never crash or merge.
  {
    const ics = generateSessionsIcsContent([
      sess({ timezone: 'Cairo/Egypt', weekday: 'Wednesday', sessionMode: 'offline', locationAddress: 123 }),
      sess({ id: '', standardizedTitle: 'No id' }),
      sess({ id: 'bad-time', startTime: '25:99', standardizedTitle: 'Bad time' })
    ] as any);
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1);
    assert.ok(ics.includes('DTSTART;TZID=Africa/Cairo:20260107T190000'));
    assert.ok(ics.includes('RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=WE'));
    assert.ok(ics.includes('LOCATION:123'));
    assert.ok(!ics.includes('NaN'));
    ok('ics export normalizes and skips unusable sessions');
  }

  // 21. Pre-PATCH read 5xx: no blind future-anchored PATCH.
  {
    const calls = mock((url, init) => {
      if (init.method === 'GET' && url.includes('/events/ev1')) return json({ error: {} }, 500);
      if (init.method === 'GET') return json({ items: [ownedEvent('ev1')] });
      if (init.method === 'PATCH') return json({ id: 'ev1' });
      return json({}, 404);
    });
    const r = await syncSessionsToGoogleCalendar({
      allSessions: [sess({ googleCalendarEventId: 'ev1', calendarSyncStatus: 'needs_update' })],
      accessToken: 'tok', referenceDate: ref, retryDelayMs: 0
    });
    assert.equal(r.success, false);
    assert.equal(calls.filter((c) => c.method === 'PATCH').length, 0);
    ok('failed pre-patch read refuses blind patch');
  }

  __setCalendarFetchForTesting(null);
  console.log(`team29GoogleCalendar20261221: ${passed} checks passed`);
}

main().catch((err) => {
  __setCalendarFetchForTesting(null);
  console.error(err);
  process.exit(1);
});
