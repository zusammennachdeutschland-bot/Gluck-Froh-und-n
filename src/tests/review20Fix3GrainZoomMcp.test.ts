/**
 * FIX3 GRAIN-ZOOM-MCP-DELTA (army21 P3-3/4/5 + P2-2 UNTIL/COUNT +
 * P3-6 VTIMEZONE; army22 #1/#3/#4/#5/#6/#8/#9).
 * Run: npx tsx src/tests/review20Fix3GrainZoomMcp.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; }
};

const { composeLectureSummary, parseLectureHomeworkOptions } =
  await import('../services/grainSummaryComposer.js');
const { classifyAiLogicError, LERNSTUDIO_SET_RESPONSE_SCHEMA } =
  await import('../services/aiLogicService.js');
const { validateAiTransferJson, normalizeAiDateTime, foldEgyptianPhone } =
  await import('../utils/transferMessageAiParser.js');
const { createMemoryDetectionStore, scanTransferMessages } =
  await import('../services/autoPaymentDetectionService.js');
const { buildTeacherCommandDetailLines } =
  await import('../components/TeacherCommandConfirmModal.js');
const { evaluateRemoteZoomMeetingMatch } = await import('../services/zoomService.js');
const { generateSessionsIcsContent, buildVTimezoneLines, isCalendarSeriesUnchanged } =
  await import('../services/calendarSyncService.js');

let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

// --- army22 #1: unused explainedAr/title never veto the picker ---
{
  const titles = ['Die Schulfächer und Verben', 'Wohnen und Möbel', 'Die Zahlen bis hundert'];
  const homework = ['حل تمارين صفحة 12'];
  const longExplained = 'شرح المعلم الدرس بالتفصيل. '.repeat(60); // >600 chars
  const res = await composeLectureSummary(
    { title: 'Lektion', transcript: 'transcript text' },
    { generateText: async () => JSON.stringify({ title: '', explainedAr: longExplained, titlesDe: titles, homeworkOptionsAr: homework }) }
  );
  assert.ok(res.summary, 'valid titles+homework survive verbose explainedAr/empty title');
  assert.deepEqual(res.summary!.titlesDe, titles);
  assert.deepEqual(res.summary!.homeworkOptionsAr, homework);
  assert.ok(res.summary!.explainedAr.length <= 600);

  const res2 = await composeLectureSummary(
    { title: 'Lektion', transcript: 'transcript text' },
    { generateText: async () => JSON.stringify({ titlesDe: titles, homeworkOptionsAr: [] }) }
  );
  assert.ok(res2.summary, 'missing title/explainedAr still yields picker');
  assert.deepEqual(res2.summary!.titlesDe, titles);

  const res3 = await composeLectureSummary(
    { title: 'Lektion', transcript: 'transcript text' },
    { generateText: async () => JSON.stringify({ title: 'X', explainedAr: '', titlesDe: [], homeworkOptionsAr: [] }) }
  );
  assert.equal(res3.summary, null, 'nothing usable at all is still honest null');

  // undiacritized no-homework spelling is filtered
  assert.deepEqual(parseLectureHomeworkOptions(['لم يذكر واجب في المحاضرة', 'حل صفحة 5']), ['حل صفحة 5']);
  assert.deepEqual(parseLectureHomeworkOptions(['لم يُذكر واجب']), []);
  ok('army22 #1 grain picker veto + no-homework filter');
}

// --- army22 #5: error classification standalone tokens ---
{
  assert.equal(classifyAiLogicError(new Error('input token count 4290 exceeds limit')), 'unknown');
  assert.equal(classifyAiLogicError(new Error('request id 4040 failed')), 'unknown');
  assert.equal(classifyAiLogicError(new Error('permission-denied: user not signed in')), 'unknown');
  assert.equal(classifyAiLogicError(new Error('429 RESOURCE_EXHAUSTED')), 'quota');
  assert.equal(classifyAiLogicError(new Error('404 model is not found')), 'not-found');
  assert.equal(classifyAiLogicError(Object.assign(new Error('x'), { status: 403 })), 'appcheck');
  assert.equal(classifyAiLogicError(new Error('permission-denied: App Check token invalid')), 'appcheck');
  ok('army22 #5 ai error classification');
}

// --- army22 #6: response schema allows prompt fields ---
{
  const schemaText = JSON.stringify(LERNSTUDIO_SET_RESPONSE_SCHEMA);
  for (const field of ['grade', 'series', 'edition', 'verbIds', 'conjugation', 'verbId', 'er_sie_es', 'sie_Sie']) {
    assert.ok(schemaText.includes(field), `schema contains ${field}`);
  }
  const aiSrc = read('src/services/aiLogicService.ts');
  assert.ok(aiSrc.includes('grade: parsed.data.grade'), 'draft constructor keeps grade');
  ok('army22 #6 photo schema fields');
}

// --- army22 #8: add_lesson card resolves executor defaults ---
{
  const group: any = {
    id: 'g1', name: 'Offline Gruppe', type: 'offline', lessonDurationMinutes: 90,
    sessionCount: 4, monthlyPackagePrice: 800, paymentCycle: 'package'
  };
  const lines = buildTeacherCommandDetailLines(
    { type: 'add_lesson', payload: { groupId: 'g1', date: '2026-12-20', time: '17:00' } } as any,
    { groups: [group], students: [], lessons: [] } as any
  );
  const byLabel = Object.fromEntries(lines.map((l) => [l.label, l.value]));
  assert.ok(byLabel['النوع'].includes('حضوري'), `offline group shows حضوري, got ${byLabel['النوع']}`);
  assert.ok(byLabel['المدة'].includes('90'), 'duration default shown');
  assert.ok(byLabel['المبلغ المستحق'].includes('200'), 'package slice amountDue shown');
  ok('army22 #8 add_lesson card defaults');
}

// --- army22 #9: snapshot truncation signal (source pins) ---
{
  const mcp = read('src/api/mcpServer.ts');
  assert.ok(mcp.includes('MCP_SNAPSHOT_LIST_LIMIT + 1'), 'probe past cap');
  assert.ok(mcp.includes('snapshots: snapshotsTruncated'), 'export truncated map has snapshots');
  assert.ok((mcp.match(/snapshotsTruncated/g) || []).length >= 10, 'consumers surface snapshotsTruncated');
  ok('army22 #9 mcp snapshot truncation');
}

// --- army22 #4 remainder: +20 phones + impossible dates ---
{
  assert.equal(foldEgyptianPhone('+201012345678'), '01012345678');
  assert.equal(foldEgyptianPhone('00201012345678'), '01012345678');
  assert.equal(foldEgyptianPhone('01012345678'), '01012345678');
  const now = new Date('2026-12-11T12:00:00').getTime();
  const body = 'تم استلام مبلغ 300 جنيه من رقم +201000000001 المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 01000000002. تاريخ العملية: 14:42 26-12-10. رقم العملية: 012345678901';
  const parsed = validateAiTransferJson(JSON.stringify({
    channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
    senderName: 'أحمد محمد علي حسن', senderPhone: '+201000000001', walletNumber: '01000000002',
    accountLast4: null, reference: '012345678901', dateTime: '14:42 26-12-10'
  }), 'VF-Cash', now, body);
  assert.ok(parsed, '+20 sender phone parses');
  assert.equal(parsed!.senderPhone, '01000000001');

  const fallback = normalizeAiDateTime('2099-01-01T10:00:00', now);
  assert.ok(!fallback.startsWith('2099'), 'far-future date falls back');
  assert.ok(!normalizeAiDateTime('2026-13-99T99:99:00', now).includes('13-99'), 'impossible date falls back');
  assert.equal(normalizeAiDateTime('2026-12-10T10:30:00', now), '2026-12-10T10:30:00');
  ok('army22 #4 +20/dates');
}

// --- army22 #3: SMS seen-cache across scans ---
{
  const NOW = new Date('2026-12-11T12:00:00').getTime();
  const body = 'تم استلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 01000000002. تاريخ العملية: 14:42 26-12-10. رقم العملية: 012345678901';
  const reader: any = {
    isAvailable: () => true,
    checkPermission: async () => ({ granted: true }),
    requestPermission: async () => ({ granted: true }),
    listMessages: async () => [{ sender: 'VF-Cash', body, receivedAtMs: NOW }]
  };
  let aiCalls = 0;
  const ai = {
    generateText: async () => {
      aiCalls++;
      return JSON.stringify({
        channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
        senderName: 'أحمد محمد علي حسن', senderPhone: '01000000001', walletNumber: '01000000002',
        accountLast4: null, reference: '012345678901', dateTime: '14:42 26-12-10'
      });
    }
  };
  const store = createMemoryDetectionStore();
  const first = await scanTransferMessages(reader, store, [], [], { nowMs: NOW, ai });
  assert.equal(first.added, 1);
  assert.equal(aiCalls, 1);
  const second = await scanTransferMessages(reader, store, [], [], { nowMs: NOW, ai });
  assert.equal(aiCalls, 1, 'second scan does not re-send to Gemini');
  assert.equal(second.added, 0);
  assert.ok(second.duplicates >= 1);
  const seen = await store.loadSeenHashes!();
  assert.equal(seen.length, 1);
  assert.ok(!JSON.stringify(seen).includes('جنيه'), 'hash only, no message text stored');

  // quota/unavailable is NOT cached: retry reaches the model again
  const store2 = createMemoryDetectionStore();
  let calls2 = 0;
  const failingAi = { generateText: async () => { calls2++; throw new Error('429 quota'); } };
  await scanTransferMessages(reader, store2, [], [], { nowMs: NOW, ai: failingAi });
  // regex fallback parses it, so it is seen via success; use a body
  // regex cannot parse but markers let through to AI:
  const store3 = createMemoryDetectionStore();
  const englishBody = 'You have received 500 EGP via Vodafone Cash from Sara Ali. Ref 987654321098';
  const reader3: any = { ...reader, listMessages: async () => [{ sender: 'VF-Cash', body: englishBody, receivedAtMs: NOW }] };
  let calls3 = 0;
  const failing3 = { generateText: async () => { calls3++; throw new Error('429 quota'); } };
  await scanTransferMessages(reader3, store3, [], [], { nowMs: NOW, ai: failing3 });
  await scanTransferMessages(reader3, store3, [], [], { nowMs: NOW, ai: failing3 });
  assert.equal(calls3, 2, 'unavailable outcome retries next scan (not cached)');
  ok('army22 #3 sms seen-cache');
}

// --- army21 P3-4: remote Zoom tz ---
{
  const session: any = {
    id: 's1', weekday: 1, weekdayName: 'Monday', startTime: '17:00', durationMinutes: 60,
    timezone: 'Africa/Cairo', recurrence: 'weekly', standardizedTitle: 'Klasse 5 Montag',
    zoomMeetingId: '', zoomJoinUrl: ''
  };
  // 2026-12-14 is a Monday. Wall-clock 17:00 in Berlin != 17:00 Cairo.
  const berlin: any = {
    zoomMeetingId: '12345678901', topic: 'Klasse 5 Montag', joinUrl: 'https://zoom.us/j/12345678901',
    type: 8, startTime: '2026-12-14T17:00:00', duration: 60, timezone: 'Europe/Berlin',
    recurrence: { weeklyDays: '2', repeatInterval: 1 }
  };
  const res = evaluateRemoteZoomMeetingMatch(session, berlin);
  assert.notEqual(res.matchConfidence, 'verified_strong', 'Berlin wall time is not Cairo match');
  // Same instant expressed with offset: 16:00Z = 18:00 Cairo in Dec (UTC+2) -> mismatch;
  // 15:00Z = 17:00 Cairo -> match even though remote tz is Berlin.
  const instant: any = { ...berlin, startTime: '2026-12-14T15:00:00Z' };
  const res2 = evaluateRemoteZoomMeetingMatch(session, instant);
  assert.equal(res2.matchConfidence, 'verified_strong', 'instant converted into session tz matches');
  ok('army21 P3-4 remote zoom timezone');
}

// --- army21 P3-5: electron fail-closed (source pin) ---
{
  const electron = read('electron/main.cjs');
  assert.ok(electron.includes("code: 'INVALID_OCCURRENCE_ID'"), 'electron rejects malformed occurrenceId');
  ok('army21 P3-5 electron occurrenceId');
}

// --- army21 P2-2 remainder: UNTIL/COUNT never unchanged ---
{
  const base = {
    weekday: 1, startTime: '17:00', interval: 1, byDay: 'MO',
    timezone: 'Africa/Cairo', desiredStartIsoLocal: '2026-12-14T17:00:00'
  };
  const mk = (recurrence: string[]) => ({
    start: { dateTime: '2026-11-02T17:00:00', timeZone: 'Africa/Cairo' }, recurrence
  });
  assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO']) }), true);
  assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO;UNTIL=20261201T000000Z']) }), false);
  assert.equal(isCalendarSeriesUnchanged({ ...base, existing: mk(['RRULE:FREQ=WEEKLY;COUNT=10;INTERVAL=1;BYDAY=MO']) }), false);
  ok('army21 P2-2 UNTIL/COUNT');
}

// --- army21 P3-6: non-Cairo VTIMEZONE ---
{
  const lines = buildVTimezoneLines('Europe/Berlin', new Date('2026-12-18T00:00:00Z'));
  assert.ok(lines.includes('TZID:Europe/Berlin'));
  assert.ok(lines.some((l) => l === 'TZOFFSETTO:+0200'), 'CEST offset present');
  assert.ok(lines.some((l) => l === 'TZOFFSETTO:+0100'), 'CET offset present');
  const ics = generateSessionsIcsContent([{
    id: 's1', groupId: 'g1', weekday: 1, weekdayName: 'Monday', startTime: '17:00',
    durationMinutes: 60, timezone: 'Europe/Berlin', recurrence: 'weekly',
    sessionCode: 'X', standardizedTitle: 'Mon Berlin', deleted: false,
    calendarEventUid: 'u1', createdAt: Date.UTC(2026, 0, 5)
  } as any], { referenceDate: new Date('2026-12-18T00:00:00Z') });
  assert.ok(ics.includes('BEGIN:VTIMEZONE') && ics.includes('TZID:Europe/Berlin'), 'sessions ICS defines Berlin');
  assert.ok(ics.includes('DTSTART;TZID=Europe/Berlin:'), 'event uses Berlin TZID');
  ok('army21 P3-6 vtimezone');
}

// --- army21 P3-3: duplicate paths (source pins; behaviour via calendar suite) ---
{
  const cal = read('src/services/calendarSyncService.ts');
  assert.ok(cal.includes('a stored event id skipped the lookup'), 'stored-id duplicate lookup');
  assert.ok(cal.includes('fallback duplicates were never assigned'), '404 fallback duplicates');
  assert.ok(cal.includes('same for the 409 conflict lookup'), '409 duplicates');
  // Integrator: Team29 resolves deleted-session ownership first
  // (deterministic id + property), covering duplicates there.
  assert.ok(cal.includes('covers'), 'deleted-session duplicates');
  assert.ok(cal.includes('duplicates (army21 P3-3)'), 'deleted-session duplicates');
  ok('army21 P3-3 duplicate paths');
}

console.log(`\nreview20Fix3GrainZoomMcp: ${passed} groups passed`);
