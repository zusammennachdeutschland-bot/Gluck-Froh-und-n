/**
 * Review20 fix team GRAIN/ZOOM/MCP (partitions 20+21+22).
 * Covers: army20 #1-5, calendar #1,2,5,6,7,8,10,11,12 (calendar
 * #4/#9 WhatsApp guard+capture were already in the tree from a
 * parallel team — pinned here), cleanup-exclude reversibility,
 * calendar unchanged-check phase/tz, AI-import preview honesty,
 * SMS resend dedupe, transfer validation, double-execution flip.
 * NOTE: not registered in package.json (integrator owns it).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const store: Record<string, string> = {};
let storageFails = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => {
    if (storageFails) throw new Error('QuotaExceededError');
    store[k] = v;
  },
  removeItem: (k: string) => { delete store[k]; },
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; }
};
const src = (rel: string) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', rel), 'utf8');
let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };

async function main() {
  const core = await import('../shared/recordingMirrorCore.js');
  const grain = await import('../services/grainService.js');
  const publisher = await import('../services/parentPortalSnapshotPublisher.js');
  const zoom = await import('../services/zoomService.js');
  const calendar = await import('../services/calendarSyncService.js');
  const cleanup = await import('../services/zoomCalendarCleanupRebuildService.js');
  const queue = await import('../utils/whatsappQueueUtils.js');
  const mcp = await import('../api/mcpServer.js');
  const transferAi = await import('../utils/transferMessageAiParser.js');
  const detection = await import('../services/autoPaymentDetectionService.js');
  const listener = await import('../services/teacherCommandListener.js');
  // @ts-ignore plain .mjs runner module
  const mirrorCommon = await import('../../scripts/grainMirrorCommon.mjs');

  // --- army20 #2: part-1 grainMeta fallback in collector + prefetch ---
  const grainMetaOnlyLesson: any = {
    id: 'l-gm', date: '2026-12-10', time: '17:00', status: 'completed',
    grainMeta: {
      recordingId: 'rec1', recordingUrl: 'https://grain.com/share/rec1',
      recordingIdPart2: 'rec2', recordingUrlPart2: 'https://grain.com/share/rec2'
    }
  };
  const slots = core.getLessonSnapshotRecordingGrainIds(grainMetaOnlyLesson);
  assert.deepEqual(slots.map((s: any) => s.grainRecordingId), ['rec1', 'rec2']);
  const idOnlySlots = core.getLessonSnapshotRecordingGrainIds({
    grainMeta: { recordingId: 'recX' }
  } as any);
  assert.equal(idOnlySlots.length, 1);
  assert.equal(idOnlySlots[0].grainRecordingId, 'recX');
  const student: any = { id: 'st1', name: 'Bana', groupId: 'g1' };
  const lessonForStudent: any = { ...grainMetaOnlyLesson, groupId: 'g1', studentId: 'st1' };
  assert.deepEqual(
    publisher.collectStudentSnapshotMirrorIds(student, [lessonForStudent]).sort(),
    ['rec1', 'rec2'],
    'grainMeta-only lesson is a prefetch candidate'
  );
  ok('army20 #2 part-1 prefetch / grainMeta-only collector');

  // --- army20 #3: ignored/failed/uploading status + title validation ---
  const ignoredMirror = core.parseRecordingMirrorDoc('recI', {
    providers: { youtube: { status: 'ignored', reason: 'nonstandard-title' } }
  });
  assert.ok(ignoredMirror, 'ignored-only doc parses');
  assert.equal(
    core.getRecordingYoutubeStatus('recI', new Map([['recI', ignoredMirror!]])).status,
    'ignored'
  );
  const failedMirror = core.parseRecordingMirrorDoc('recF', {
    providers: { dailymotion: { status: 'failed', reason: 'processing' } }
  });
  assert.equal(
    core.getRecordingDailymotionStatus('recF', new Map([['recF', failedMirror!]])).status,
    'failed'
  );
  assert.equal(core.isStandardizedMirrorTitle('Friday - 15:00 - G1'), true);
  assert.equal(core.isStandardizedMirrorTitle('Freitag - 07:30 - Jungen 5C'), true);
  assert.equal(core.isStandardizedMirrorTitle('Klasse10'), false);
  assert.equal(core.isStandardizedMirrorTitle('Friday - 15:00 - G1 (Part 2)'), false);
  const libSrc = src('components/GrainRecordingsLibraryView.tsx');
  // FIX165-G: failed-with-retry may re-upload; ignored/nonstandard never.
  assert.ok(libSrc.includes("(ytStatus.status === 'pending' || (ytStatus.status === 'failed' && ytStatus.willRetry)) && isStandardizedMirrorTitle(seg.title)"),
    'upload button hidden for ignored/failed/nonstandard');
  assert.ok(!src('services/grainRecordingStatus.ts').includes('(Part 2)`'),
    'no synthesised (Part 2) segment title');
  ok('army20 #3 ignored-library state');

  // --- army20 #4: sibling time-gap clustering ---
  const rec = (id: string, start: string) =>
    mirrorCommon.normalizeRecording({ id, title: 'Friday - 07:30 - G', start_datetime: start, duration_seconds: 2400 });
  const morning = rec('a', '2026-12-04T05:30:00Z');
  const afternoon = rec('b', '2026-12-04T13:00:00Z');
  assert.deepEqual(mirrorCommon.findSiblings(afternoon, [morning, afternoon]), [],
    'same-day lesson hours later is not part 2');
  // Team6 2026-12-22 (real makeup): a full-length recording starting
  // hours after the title slot is a makeup/second lesson reusing the
  // title — its own part 1, not part 2 of the morning lesson (the
  // old lone-offset expectation predates that fix).
  assert.equal(mirrorCommon.detectPart(afternoon, [morning]), 1,
    'far-later full recording is a makeup lesson part 1, not part 2');
  // Lone offset still applies inside the plausible part-2 window:
  // starts 45m after the 07:30 slot (08:15 Cairo), no siblings.
  const lonePart2 = rec('lone2', '2026-12-04T06:15:00Z');
  assert.equal(mirrorCommon.detectPart(lonePart2, []), 2,
    'lone offset rule still applies within part-2 window');
  const part1 = rec('p1', '2026-12-04T05:30:00Z');
  const part2 = rec('p2', '2026-12-04T06:15:00Z');
  assert.equal(mirrorCommon.detectPart(part2, mirrorCommon.findSiblings(part2, [part1, part2])), 2);
  const lateNight = mirrorCommon.normalizeRecording({
    id: 'n1', title: 'Friday - 23:30 - G', start_datetime: '2026-12-04T21:30:00Z', duration_seconds: 2400
  });
  const afterMidnight = mirrorCommon.normalizeRecording({
    id: 'n2', title: 'Friday - 23:30 - G', start_datetime: '2026-12-04T22:15:00Z', duration_seconds: 1200
  });
  assert.equal(
    mirrorCommon.detectPart(afterMidnight, mirrorCommon.findSiblings(afterMidnight, [lateNight, afterMidnight])),
    2,
    'cross-midnight part 2 pairs with part 1'
  );
  ok('army20 #4 sibling pairing time-gap');

  // --- army20 #5 / calendar #3: watermark guard ---
  assert.equal(grain.grainSyncMayAdvanceWatermark({ truncated: true }), false);
  assert.equal(grain.grainSyncMayAdvanceWatermark({ filtered: true }), false);
  assert.equal(grain.grainSyncMayAdvanceWatermark({}), true);
  const grainSrc = src('services/grainService.ts');
  assert.ok(grainSrc.includes("'page-cap'") && grainSrc.includes('SYNC_TRUNCATED'));
  assert.ok(!grainSrc.includes('nextCursor && pageItems.length > 0'),
    'empty page with cursor no longer breaks the sweep');
  ok('army20 #5 watermark truncation');

  // --- calendar #1: disconnect false success (source pins) ---
  assert.ok(src('services/zoomService.ts').includes('vaultCleared: false'));
  assert.ok(src('services/grainService.ts').includes('DISCONNECT_NOT_SAVED'));
  assert.ok(src('components/ZoomIntegrationsManager.tsx').includes('vaultCleared === false'));
  assert.ok(src('components/GrainSettingsCard.tsx').includes('vaultCleared === false'));
  ok('calendar #1 disconnect honesty');

  // --- calendar #2: pending dispatch persist failure ---
  storageFails = true;
  const enq = queue.enqueuePendingDispatchMessage({
    kind: 'payment_reminder', studentId: 'st1', dateStr: '2026-12-18', message: 'pay'
  } as any);
  storageFails = false;
  assert.equal(enq.status, 'dismissed');
  assert.equal((enq as any).persistFailed, true);
  const enqOk = queue.enqueuePendingDispatchMessage({
    kind: 'payment_reminder', studentId: 'st1', dateStr: '2026-12-18', message: 'pay'
  } as any);
  assert.equal(enqOk.status, 'pending');
  ok('calendar #2 pending-dispatch persist verification');

  // --- calendar #5: timezone validation ---
  assert.equal(zoom.isValidIanaTimezone('Africa/Cairo'), true);
  assert.equal(zoom.isValidIanaTimezone('Africa/Ciaro'), false);
  assert.equal(zoom.isValidIanaTimezone(''), false);
  const tzRes = await zoom.updateZoomDefaultTimezone('Africa/Ciaro');
  assert.equal(tzRes.ok, false);
  assert.ok(src('server/zoomServerProxy.ts').includes('INVALID_TIMEZONE'));
  ok('calendar #5 timezone validation');

  // --- calendar #6: prepare reports snapshot (source pin) ---
  assert.ok(src('services/teacherCommandExecutors.ts').includes('resolveDispatchQueueStudentIds(snapshotIds, currentMemberIds)'));
  ok('calendar #6 MCP prepare snapshot membership');

  // --- calendar #7: WhatsApp invite redaction ---
  const redact = (mcp as any).__redactLiveLinksFromTextForTesting as (s: string) => string;
  assert.ok(!redact('join https://chat.whatsapp.com/AbCdEfGh12345678 now').includes('chat.whatsapp.com'));
  assert.ok(!redact('join chat.whatsapp.com/AbCdEfGh12345678 now').includes('AbCdEfGh'));
  assert.ok(src('api/mcpServer.ts').includes("'whatsAppGroupLink'"));
  ok('calendar #7 invite redaction');

  // --- calendar #8: Zoom series expiry ---
  const expiry = zoom.computeZoomSeriesExpiresAt('2026-01-05T17:00:00', 1);
  assert.equal(expiry?.slice(0, 10), '2026-12-14', '50 weekly occurrences from Jan 5');
  const expiring = zoom.findExpiringZoomSeries(
    [{ id: 's1', zoomMeetingId: '123', zoomSeriesExpiresAt: '2026-01-01T00:00:00.000Z' } as any],
    Date.parse('2026-12-18T00:00:00Z')
  );
  assert.equal(expiring.length, 1);
  assert.equal(expiring[0].expired, true);
  ok('calendar #8 Zoom 50-occurrence expiry tracking');

  // --- calendar #10: ICS VTIMEZONE + SEQUENCE ---
  const schedSrc = src('components/ScheduleView.tsx');
  assert.ok(schedSrc.includes('...AFRICA_CAIRO_VTIMEZONE_LINES'));
  assert.ok(schedSrc.includes('SEQUENCE:'));
  assert.ok(src('utils/schoolScheduleIcsUtils.ts').includes('SEQUENCE:'));
  ok('calendar #10 ICS VTIMEZONE/SEQUENCE');

  // --- calendar #11: reschedule past date (source pin) ---
  assert.ok(src('services/teacherCommandExecutors.ts').includes('لا يمكن تأجيل الحصة إلى وقت ماضٍ'));
  ok('calendar #11 reschedule past refusal');

  // --- calendar #12: GCal persist result (source pin) ---
  assert.ok(src('components/ZoomIntegrationsManager.tsx').includes('calendar #12'));
  ok('calendar #12 GCal persist check');

  // --- calendar #4/#9 already in tree (parallel team) ---
  const modalSrc = src('components/WhatsAppDispatchQueueModal.tsx');
  assert.ok(modalSrc.includes('morningStudentIds') && modalSrc.includes('anySendBusy'));
  ok('calendar #4/#9 morning capture + shared send guard (in tree)');

  // --- cleanup exclude irreversible ---
  const preview: any = {
    zoomMeetings: [{
      id: 'm1', isLive: false, associationSource: 'session', associatedSessionId: 's1', willDelete: true
    }],
    activeSessionsToRebuild: [{ sessionId: 's1', previousZoomMeetingId: 'm1' }],
    calendarEventsToDelete: [{ eventId: 'e1', matchedZoomMeetingIds: ['m1'], matchedSessionId: 's1' }],
    calendarEventsUntouchedCount: 3
  };
  const excluded = cleanup.applyCleanupMeetingExclusions(preview, new Set(['m1']));
  assert.equal(excluded.activeSessionsToRebuild.length, 0);
  assert.equal(excluded.calendarEventsToDelete.length, 0);
  assert.equal(excluded.calendarEventsUntouchedCount, 4);
  const restored = cleanup.applyCleanupMeetingExclusions(excluded, new Set());
  assert.equal(restored.activeSessionsToRebuild.length, 1, 'un-exclude restores rebuild');
  assert.equal(restored.calendarEventsToDelete.length, 1, 'un-exclude restores calendar deletion');
  assert.equal(restored.calendarEventsUntouchedCount, 3);
  assert.equal(restored.zoomMeetings[0].willDelete, true);
  ok('cleanup exclude reversible');

  // --- calendar unchanged-check phase/tz ---
  const baseExisting = {
    start: { dateTime: '2026-12-04T17:00:00+02:00', timeZone: 'Africa/Cairo' },
    recurrence: ['RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=FR']
  };
  const unchangedArgs = {
    existing: baseExisting, weekday: 5, startTime: '17:00', interval: 2,
    byDay: 'FR', timezone: 'Africa/Cairo', desiredStartIsoLocal: '2026-12-18T17:00:00'
  };
  assert.equal(calendar.isCalendarSeriesUnchanged(unchangedArgs), true);
  assert.equal(
    calendar.isCalendarSeriesUnchanged({ ...unchangedArgs, desiredStartIsoLocal: '2026-12-25T17:00:00' }),
    false,
    'biweekly phase flip is a change'
  );
  assert.equal(
    calendar.isCalendarSeriesUnchanged({ ...unchangedArgs, timezone: 'Europe/Berlin' }),
    false,
    'timezone change is a change'
  );
  ok('calendar unchanged-check phase/tz');

  // --- AI import preview lie (source pins) ---
  const aiImportSrc = src('components/AiImportModal.tsx');
  assert.ok(aiImportSrc.includes('joinsExisting'));
  assert.ok(aiImportSrc.includes('joinedExistingCount'));
  ok('AI import preview existing-group honesty');

  // --- transfer validation ---
  const msg = 'تم استلام 400 جنيه من أحمد محمد رقم العملية 123456789012';
  const good = transferAi.validateAiTransferJson(JSON.stringify({
    channel: 'instapay', direction: 'inbound', amount: 400, currency: 'EGP',
    senderName: 'أحمد محمد', reference: '123456789012', dateTime: null
  }), 'CIB', Date.now(), msg);
  assert.ok(good, 'valid transfer passes');
  const shortRef = transferAi.validateAiTransferJson(JSON.stringify({
    channel: 'instapay', direction: 'inbound', amount: 400, currency: 'EGP',
    senderName: 'أحمد محمد', reference: '123', dateTime: null
  }), 'CIB', Date.now(), msg);
  assert.equal(shortRef, null, 'short reference rejected');
  const foreignMsg = 'Received USD 400 from Ahmed Mohamed ref 123456789012';
  const foreign = transferAi.validateAiTransferJson(JSON.stringify({
    channel: 'bank', direction: 'inbound', amount: 400, currency: null,
    senderName: 'Ahmed Mohamed', reference: '123456789012', dateTime: null
  }), 'Bank', Date.now(), foreignMsg);
  assert.equal(foreign, null, 'foreign currency without EGP marker rejected');
  ok('transfer validation hardening');

  // --- SMS resend dedupe + ingest validation ---
  const memStore = detection.createMemoryDetectionStore();
  const dupSummary = await detection.ingestParsedTransfers(memStore, [
    { source: 'instapay', amount: 400, senderName: 'A', senderNameNormalized: 'a', reference: 'REF123456', transferDateIso: '2026-12-18T10:00:00', senderId: 'CIB' },
    { source: 'instapay', amount: 400, senderName: 'A', senderNameNormalized: 'a', reference: 'ref-123456', transferDateIso: '2026-12-18T10:00:00', senderId: 'CIB' },
    { source: 'instapay', amount: Number.NaN, senderName: 'A', senderNameNormalized: 'a', reference: 'REF999999', transferDateIso: '2026-12-18T10:00:00', senderId: 'CIB' },
    { source: 'instapay', amount: 400, senderName: 'A', senderNameNormalized: 'a', reference: '', transferDateIso: '2026-12-18T10:00:00', senderId: 'CIB' }
  ] as any, [], []);
  assert.equal(dupSummary.added, 1);
  assert.equal(dupSummary.duplicates, 1);
  assert.equal(dupSummary.rejectedZero, 2);
  assert.ok(src('services/autoPaymentDetectionService.ts').includes('seenMessageKeys'),
    'identical resent SMS reaches AI once');
  ok('SMS resend dedupe + ingest validation');

  // --- double-execution flip ---
  const writes: Array<{ status: string }> = [];
  let executorRuns = 0;
  const inbox = new listener.TeacherCommandInbox({} as any, {
    store: {
      subscribe: () => () => {},
      updateStatus: async (_id: string, status: string) => {
        writes.push({ status });
        if (status === 'applied') throw new Error('PERMISSION_DENIED');
      },
      getCommand: async () => ({
        id: 'cmd1', type: 'promote_students', status: 'pending', ownerUid: 'u1', createdBy: 'muse',
        payload: {}, createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 3600_000).toISOString()
      }) as any
    } as any,
    executor: async () => { executorRuns++; return { ok: true, message: 'done' }; },
    decidedStore: { load: () => ({}), save: () => {} }
  });
  (inbox as any).queue = [{
    id: 'cmd1', type: 'promote_students', status: 'pending', ownerUid: 'u1', createdBy: 'muse', payload: {},
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600_000).toISOString()
  }];
  await inbox.approve();
  assert.equal(executorRuns, 1);
  assert.ok(!writes.some((w) => w.status === 'failed'),
    'applied decision never flips to failed on write-back denial');
  ok('double-execution flip');

  console.log(`\nreview20FixGrainZoomMcp: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
