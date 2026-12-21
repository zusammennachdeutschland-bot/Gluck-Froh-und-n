import assert from 'node:assert/strict';

/**
 * Review23 ROUND25 — Grain/Zoom/Sync/OTA/Storage.
 * Lead from round24: exact-'offline' consumers outside calendar.
 * isOfflineWeeklySession trims/lowercases, but the standardizer's own
 * reconcile/approved checks, zoomService expiry warnings, Grain
 * matching, the AI meetings export and the Zoom/Grain components
 * compared sessionMode/lesson.type/group.type exactly — a synced
 * ' Offline ' session was archived as an online Zoom session,
 * approved as a synced Zoom link, warned as an expiring series and
 * matched to Grain recordings; a ' Online ' group read as offline.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round25GrainSync20261221.test.ts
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

async function main(): Promise<void> {
  const std = await import('../services/zoomSessionStandardizer');
  const zoom = await import('../services/zoomService');

  await check('approved synced Zoom session: " Offline " never approved', () => {
    const session: any = {
      id: 's1', groupId: 'g1', weekday: 6, startTime: '21:00',
      sessionMode: ' Offline ', meetingSource: 'zoom_api', syncState: 'synced',
      zoomJoinUrl: 'https://zoom.us/j/12345678901', zoomMeetingId: '12345678901',
    };
    assert.equal(std.isApprovedSyncedZoomSession(session), false);
    assert.equal(std.isApprovedSyncedZoomSession({ ...session, sessionMode: 'online' }), true,
      'genuine online session still approved');
  });

  await check('expiring Zoom series: " Offline " session never warned', () => {
    const now = Date.parse('2026-12-21T00:00:00Z');
    const rows = zoom.findExpiringZoomSeries([{
      id: 's1', groupId: 'g1', sessionMode: ' Offline ',
      zoomMeetingId: '12345678901', zoomSeriesExpiresAt: '2026-12-25T00:00:00Z',
    } as any], now);
    assert.equal(rows.length, 0);
  });

  await check('reconcile: offline group keeps its " Offline " calendar session', () => {
    const group: any = {
      id: 'g1', name: 'G', type: 'offline', status: 'active',
      scheduleDays: ['Saturday'], scheduleTime: '21:00', address: 'Room 1',
    };
    const session: any = {
      id: 'sess1', groupId: 'g1', weekday: 6, startTime: '21:00',
      sessionMode: ' Offline ', version: 1, updatedAt: 1,
    };
    const rec = std.reconcileGroupWeeklySessions({
      group, existingSessions: [session], timezone: 'Africa/Cairo', nowMs: 1000,
    } as any);
    assert.equal(rec.archivedSessions.length, 0,
      'in-person calendar session must not be archived as a stray Zoom session');
  });

  await check('canonical Zoom link status: " Online " group is online', () => {
    const status = std.resolveCanonicalZoomLinkStatus({
      group: { id: 'g1', name: 'G', type: ' Online ' } as any,
      lesson: { id: 'l1', groupId: 'g1', type: ' Online ' } as any,
      groupWeeklySessions: [],
    });
    assert.notEqual(status.status, 'offline');
  });

  await check('AI meetings export: " Offline " lesson excluded when offline off', async () => {
    const exp = await import('../services/aiMeetingExportService');
    const payload = exp.buildAllMeetingsExportForAi({
      groups: [{ id: 'g1', name: 'G', type: 'offline', status: 'active', scheduleDays: [], scheduleTime: '' } as any],
      students: [],
      lessons: [{
        id: 'l1', groupId: 'g1', date: '2026-12-26', time: '21:00',
        type: ' Offline ', status: 'scheduled', durationMinutes: 60,
      } as any],
      groupWeeklySessions: [],
      zoomMeetingRecords: [],
      referenceDate: new Date('2026-12-21T00:00:00'),
      horizonDays: 14,
      includeOffline: false,
    } as any);
    assert.equal(payload.meetings.length, 0,
      `in-person lesson leaked into online-only export: ${JSON.stringify(payload.meetings.map((m: any) => m.type))}`);
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
