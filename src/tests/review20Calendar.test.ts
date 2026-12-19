import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  formatWhatsAppPhone, buildWhatsAppGroupUrl, resolveStudentWhatsAppContact, isValidWhatsAppContact,
  resolveGroupInviteLink as resolveGroupInviteLinkPhone
} from '../utils/phoneUtils.js';
import { resolveGroupInviteLink } from '../utils/reportCardShare.js';
import { icsTimeHhMmSs, AFRICA_CAIRO_VTIMEZONE_LINES } from '../utils/schoolScheduleIcsUtils.js';
import {
  buildMorningReminderMessage, buildQueueMessageForStudent, buildPaymentReminderBody,
  buildQueueProgressKey, recordMorningReminderSent, getMorningSentForDate,
  getMorningRemainingCount, morningLessonKey, enqueuePendingDispatchMessage,
  getPendingDispatchMessages, getVisiblePendingDispatchMessages,
  recordStudentReportDispatched, isStudentReportDispatched, pruneStaleDispatchedSentState,
  resolveDispatchQueueStudentIds
} from '../utils/whatsappQueueUtils.js';
import {
  resolveCanonicalZoomLinkStatus, computeSessionSeriesStartWallTime, computeFutureSeriesStartWallTime
} from '../services/zoomSessionStandardizer.js';
import { evaluateRemoteZoomMeetingMatch, selectZoomOccurrenceForReschedule } from '../services/zoomService.js';
import { applyCleanupMeetingExclusions } from '../services/zoomCalendarCleanupRebuildService.js';
import { generateSessionsIcsContent } from '../services/calendarSyncService.js';

const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; }
};
const src = (rel: string) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', rel), 'utf8');
let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };

const profile: any = { displayName: 'Abdo', arabicName: 'عبد الرحمن' };
const student: any = { id: 'st1', name: 'Bana', parentPhone: '01012345678', studentPhone: '01112345678', groupId: 'g1' };
const lesson: any = { id: 'l1', groupId: 'g1', groupName: 'G1', date: '2026-12-18', time: '17:00', type: 'online', status: 'scheduled', report: { homeworkDescription: 'TODAY-HW' } };
const group: any = { id: 'g1', name: 'G1', type: 'online' };

// #14/#31 phone validity + German/Egyptian
assert.equal(resolveStudentWhatsAppContact({ parentPhone: '123456' } as any).hasContact, false);
assert.equal(resolveStudentWhatsAppContact({ parentPhone: '0100' } as any).hasContact, false);
assert.equal(resolveStudentWhatsAppContact({ parentUsername: '@a' } as any).hasContact, false);
assert.equal(formatWhatsAppPhone('015112345678'), '4915112345678', '12-digit German');
assert.equal(formatWhatsAppPhone('01511234567'), '201511234567', '11-digit stays Egyptian');
assert.equal(formatWhatsAppPhone('0223456789'), '', 'landline not guessed');
assert.equal(isValidWhatsAppContact('201012345678', false), true);
ok('#14/#31 phone validity');

// #24 parentOnly never falls to student
assert.equal(resolveStudentWhatsAppContact({ studentPhone: '01112345678' } as any, { parentOnly: true }).hasContact, false);
assert.equal(resolveStudentWhatsAppContact({ studentPhone: '01112345678' } as any).type, 'student');
ok('#24 parent-only contact');

// #26/#10 invite links
// Review21: ZapFast on PC is the desired opener (Abdo confirmed
// 2026-12-18) — group invites emit whatsapp://chat?code=, not WhatsApp Web.
assert.equal(buildWhatsAppGroupUrl('https://chat.whatsapp.com/invite/AbCdEfGh12345678', { externalApp: true }),
  'whatsapp://chat?code=AbCdEfGh12345678');
assert.equal(resolveGroupInviteLink('https://chat.whatsapp.com'), '');
assert.equal(resolveGroupInviteLink('https://chat.whatsapp.com/invite/AbCdEfGh12345678'),
  'https://chat.whatsapp.com/invite/AbCdEfGh12345678');
assert.equal(resolveGroupInviteLink('https://example.com/AbCdEfGh12345678'), '');
ok('#26/#10 invite links');

// #32/#27 ICS time + VTIMEZONE
assert.equal(icsTimeHhMmSs('7:30'), '073000');
assert.equal(icsTimeHhMmSs('7:30 PM'), '193000');
assert.ok(AFRICA_CAIRO_VTIMEZONE_LINES.includes('BEGIN:VTIMEZONE'));
const ics = generateSessionsIcsContent([{ id: 's1', groupId: 'g1', weekday: 1, weekdayName: 'Monday', startTime: '17:00', durationMinutes: 60, timezone: 'Africa/Cairo', recurrence: 'weekly', sessionCode: 'X', standardizedTitle: 'Mon', meetingSource: 'zoom_api', syncState: 'synced', calendarEventUid: 'u1', createdAt: Date.UTC(2026, 0, 5) } as any], { referenceDate: new Date('2026-12-18T00:00:00Z') });
assert.ok(ics.includes('BEGIN:VTIMEZONE'));
assert.ok(ics.includes('DTSTART;TZID=Africa/Cairo:20260105T170000'), 'stable anchor DTSTART');
assert.ok(/SEQUENCE:\d+/.test(ics) && !/SEQUENCE:\d{6,}/.test(ics), 'SEQUENCE from updatedAt, not wall-clock minutes');
ok('#27/#32/#11 ICS');

// #11 series anchor stable + biweekly parity
const a1 = computeSessionSeriesStartWallTime({ weekday: 1, startTime: '17:00', recurrence: 'biweekly_b', createdAt: Date.UTC(2026, 0, 5, 12) });
assert.equal(a1.dateYmd, '2026-01-12');
assert.equal(computeSessionSeriesStartWallTime({ weekday: 1, startTime: '17:00', recurrence: 'weekly', createdAt: Date.UTC(2026, 0, 7, 12) }).dateYmd, '2026-01-12');
ok('#11 series anchor');

// #13 Meet missing + #25 manual link
const meet = resolveCanonicalZoomLinkStatus({ group: { id: 'g1', type: 'online', platform: 'meet' } as any, lesson });
assert.equal(meet.shouldWarn, true); assert.equal(meet.status, 'missing');
const manualSession: any = { id: 's1', groupId: 'g1', weekday: 5, startTime: '17:00', meetingSource: 'manual', syncState: 'manual', zoomJoinUrl: 'https://zoom.us/j/12345678901', updatedAt: 1 };
const manual = resolveCanonicalZoomLinkStatus({ group, lesson, groupWeeklySessions: [manualSession] });
assert.equal(manual.url, 'https://zoom.us/j/12345678901');
ok('#13/#25 meet/manual');

// finance5 morning previous homework + format preserved
const morning = buildMorningReminderMessage([{ student, lesson, group, meetingLink: 'https://zoom.us/j/1', previousHomework: 'PREV-HW' }], profile, {});
assert.ok(morning.includes('PREV-HW') && !morning.includes('TODAY-HW'));
assert.ok(morning.includes('برجاء التأكيد على حل الواجب'));
const morningNone = buildMorningReminderMessage([{ student, lesson, group, meetingLink: 'x', previousHomework: '' }], profile, {});
assert.ok(!morningNone.includes('TODAY-HW'));
ok('finance5 morning homework');

// #6 reminder template carries link + previous hw
const reminder = buildQueueMessageForStudent(student, lesson, profile, {
  templateType: 'reminder', group, meetingLink: 'https://zoom.us/j/999', previousHomework: 'PREV-HW'
});
assert.ok(reminder.includes('https://zoom.us/j/999') && reminder.includes('PREV-HW'));
ok('#6 reminder link');

// finance9 payment wording
const partial = buildPaymentReminderBody({ studentName: 'Bana', groupName: 'G', amountDue: 800, cycleLength: 4, completedLessonDates: ['a', 'b'], lessonIds: ['1', '2'] } as any, profile, {});
assert.ok(partial.includes('عن حصتين') && !partial.includes('باقة 4'));
const full = buildPaymentReminderBody({ studentName: 'Bana', groupName: 'G', amountDue: 1600, cycleLength: 4, completedLessonDates: ['a', 'b', 'c', 'd'], lessonIds: ['1', '2', '3', '4'] } as any, profile, {});
assert.ok(full.includes('باقة 4 حصص'));
ok('finance9 payment wording');

// #5 morning coverage per lesson + union
recordMorningReminderSent('parent:x', ['st1'], '2026-12-18', '08:00', [morningLessonKey('st1', 'l1')]);
recordMorningReminderSent('parent:x', ['st2'], '2026-12-18', '08:05', [morningLessonKey('st2', 'l2')]);
const sent = getMorningSentForDate('2026-12-18');
assert.deepEqual(sent['parent:x'].studentIds.sort(), ['st1', 'st2']);
const l2: any = { ...lesson, id: 'l2', time: '19:00' };
const stParent: any = { ...student, parentPhone: '01099998888' };
// remaining: lesson added later reopens
const key = 'parent:201099998888';
const sentMap = { [key]: { time: '08:00', studentIds: ['st1'], lessonKeys: [morningLessonKey('st1', 'l1')], timestamp: 1 } };
assert.equal(getMorningRemainingCount([lesson], [stParent], sentMap), 0);
assert.equal(getMorningRemainingCount([lesson, l2], [stParent], sentMap), 1);
ok('#5 morning coverage');

// #15 progress key scope + dispatched scope
assert.notEqual(
  buildQueueProgressKey({ dateStr: '2026-12-18', studentIds: ['st1'], recipientTarget: 'parent', templateType: 'egyptian' }),
  buildQueueProgressKey({ dateStr: '2026-12-18', studentIds: ['st1'], recipientTarget: 'student', templateType: 'egyptian' }));
assert.notEqual(
  buildQueueProgressKey({ dateStr: '2026-12-18', studentIds: ['st1'], templateType: 'egyptian' }),
  buildQueueProgressKey({ dateStr: '2026-12-18', studentIds: ['st1'], templateType: 'reminder' }));
recordStudentReportDispatched('l1', 'st1', '2026-12-18', 'parent', 'queue', '10:00', 'egyptian');
assert.equal(isStudentReportDispatched('st1', { lessonId: 'l1', dateStr: '2026-12-18', target: 'parent', templateType: 'egyptian' }).isSent, true);
assert.equal(isStudentReportDispatched('st1', { lessonId: 'l1', dateStr: '2026-12-18', target: 'student', templateType: 'egyptian' }).isSent, false);
assert.equal(isStudentReportDispatched('st1', { lessonId: 'l1', dateStr: '2026-12-18', target: 'parent', templateType: 'reminder' }).isSent, false);
ok('#15 recipient/template scope');

// #8/#16 pending replace + dispatched guard + expiry
const today = new Date().toISOString().slice(0, 10);
enqueuePendingDispatchMessage({ kind: 'payment_reminder', studentId: 'st9', studentName: 'X', groupId: 'g1', dateStr: today, message: '500' });
enqueuePendingDispatchMessage({ kind: 'payment_reminder', studentId: 'st9', studentName: 'X', groupId: 'g1', dateStr: today, message: '400' });
const pend = getPendingDispatchMessages().filter((m) => m.studentId === 'st9');
assert.equal(pend.length, 1); assert.equal(pend[0].message, '400');
const dismissed = enqueuePendingDispatchMessage({ kind: 'parent_report', studentId: 'st1', studentName: 'Bana', lessonId: 'l1', dateStr: '2026-12-18', message: 'r' });
assert.equal(dismissed.status, 'dismissed');
assert.equal(getVisiblePendingDispatchMessages(
  [{ id: 'old', kind: 'payment_reminder', studentId: 's', studentName: 'x', dateStr: '2020-01-01', message: 'm', createdAt: '2020-01-01T00:00:00Z', status: 'pending' }],
  { dateStr: 'all' }).length, 0);
ok('#8/#16 pending outbox');

// #21 prune dated queue keys
store['gluck_queue_date_2020-01-01_abc_parent_egyptian'] = '{}';
store['gluck_queue_morning_date_2020-01-01'] = '{}';
store[`gluck_queue_date_${today}_abc_parent_egyptian`] = '{}';
pruneStaleDispatchedSentState(90, new Date());
assert.equal(store['gluck_queue_date_2020-01-01_abc_parent_egyptian'], undefined);
assert.ok(store[`gluck_queue_date_${today}_abc_parent_egyptian`]);
ok('#21 queue key prune');

// #18 zoom match extra days + biweekly phase
const session: any = { id: 's1', groupId: 'g1', weekday: 1, weekdayName: 'Monday', startTime: '17:00', durationMinutes: 60, recurrence: 'biweekly_a', standardizedTitle: 'Mon - 17:00 - G1', timezone: 'Africa/Cairo' };
const remoteBase: any = { zoomMeetingId: '12345678901', topic: 'Mon - 17:00 - G1', joinUrl: 'https://zoom.us/j/12345678901', type: 8, duration: 60, timezone: 'Africa/Cairo' };
const extra = evaluateRemoteZoomMeetingMatch(session, { ...remoteBase, startTime: '2026-01-05T17:00:00', recurrence: { repeatInterval: 2, weeklyDays: '2,4' } });
assert.notEqual(extra.matchConfidence, 'verified_strong');
const wrongPhase = evaluateRemoteZoomMeetingMatch(session, { ...remoteBase, startTime: '2026-01-12T17:00:00', recurrence: { repeatInterval: 2, weeklyDays: '2' } });
assert.notEqual(wrongPhase.matchConfidence, 'verified_strong');
const rightPhase = evaluateRemoteZoomMeetingMatch(session, { ...remoteBase, startTime: '2026-01-05T17:00:00', recurrence: { repeatInterval: 2, weeklyDays: '2' } });
assert.equal(rightPhase.matchConfidence, 'verified_strong');
ok('#18 zoom match phase/days');

// #3 cleanup exclusions cascade
const preview: any = {
  zoomMeetings: [{ id: 'm1', isLive: false, associationSource: 'active_session', associatedSessionId: 's1', willDelete: true },
                 { id: 'm2', isLive: false, associationSource: 'active_session', associatedSessionId: 's2', willDelete: true }],
  zoomMeetingsToDeleteCount: 2,
  activeSessionsToRebuild: [{ sessionId: 's1', previousZoomMeetingId: 'm1' }, { sessionId: 's2', previousZoomMeetingId: 'm2' }],
  activeGluckOnlineSessionsCount: 2,
  calendarEventsToDelete: [{ eventId: 'e1', matchedZoomMeetingIds: ['m1'], matchedSessionId: 's1' },
                           { eventId: 'e2', matchedZoomMeetingIds: ['m2'], matchedSessionId: 's2' }],
  calendarEventsToDeleteCount: 2, calendarEventsUntouchedCount: 5
};
const excl = applyCleanupMeetingExclusions(preview, new Set(['m1']));
assert.equal(excl.zoomMeetingsToDeleteCount, 1);
assert.deepEqual(excl.activeSessionsToRebuild.map((x: any) => x.sessionId), ['s2']);
assert.deepEqual(excl.calendarEventsToDelete.map((x: any) => x.eventId), ['e2']);
assert.equal(excl.calendarEventsUntouchedCount, 6);
ok('#3 cleanup exclusions');

// Source-level pins for component/service items
const modal = src('components/WhatsAppDispatchQueueModal.tsx');
assert.ok(modal.includes('Review20 #2') && modal.includes('snapshotIds'));
assert.ok(modal.includes('editedMessageKey = `${activeStudent?.id') && modal.includes('activeStudentLesson.id'));
assert.ok(modal.includes('studentLessonsMap[st.id]') && modal.includes('parentOnly: true'));
assert.ok(src('services/zoomService.ts').includes('occurrenceId'));
assert.ok(!src('services/zoomService.ts').includes('weeklyDay,\n      repeatInterval,\n      waitingRoom: false,\n      // OLD-ZOOM-REC: a rescheduled'));
assert.ok(src('services/calendarSyncService.ts').includes('computeSessionSeriesStartWallTime'));
assert.ok(src('components/ExportMonthlyCalendarModal.tsx').includes('const uid = `lesson_${l.id}@teacherassistant`'));
assert.ok(src('hooks/useLessonReminders.ts').includes('checkInFlightRef'));
for (const f of ['components/LessonReminderModal.tsx', 'components/HomeworkFollowUpModal.tsx', 'components/LessonControlModal.tsx', 'components/GroupProfileModal.tsx']) {
  assert.ok(src(f).includes('copyTextThenOpenWhatsApp'), f);
}
ok('source pins #1/#2/#7/#9/#20/#22/#23/#30');

// Pass2 #1 fail-closed occurrence selection
{
  const occ = (id: string, startTime: string) => ({ occurrenceId: id, startTime, duration: 60, status: 'available' });
  const detail: any = { zoomMeetingId: '1', topic: 't', joinUrl: '', type: 8, recurrence: { type: 2, repeatInterval: 1, weeklyDays: '2' },
    occurrences: [occ('w1', '2026-12-07T17:00:00'), occ('w2', '2026-12-14T17:00:00'), occ('w3', '2026-12-21T17:00:00'), occ('w4', '2026-12-28T17:00:00')] };
  const base = { detail, sessionWeekday: 1, sessionStartTime: '17:00', timezone: 'Africa/Cairo' };
  assert.deepEqual(selectZoomOccurrenceForReschedule({ ...base, originalDate: '2026-12-28', originalTime: '17:00' }),
    { ok: true, occurrenceId: 'w4' }, 'exact week-4 occurrence, not nearest within 14d');
  assert.equal(selectZoomOccurrenceForReschedule({ ...base, originalDate: '2026-11-30', originalTime: '17:00' }).ok, false, 'past lesson: no occurrence, no guess');
  assert.equal(selectZoomOccurrenceForReschedule({ ...base }).ok, false, 'no original date: fail closed');
  assert.equal(selectZoomOccurrenceForReschedule({ ...base, detail: { zoomMeetingId: '1', topic: 't', joinUrl: '' } as any, originalDate: '2026-12-07' }).ok, false,
    'unknown shape (old Electron): never series PATCH');
  assert.equal(selectZoomOccurrenceForReschedule({ ...base, detail: { ...detail, occurrences: [] }, originalDate: '2026-12-07' }).ok, false,
    'recurring with empty occurrences: fail closed');
  assert.deepEqual(selectZoomOccurrenceForReschedule({ ...base, detail: { zoomMeetingId: '1', topic: 't', joinUrl: '', type: 2 } as any }),
    { ok: true }, 'proven single meeting needs no occurrenceId');
  const electron = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'electron/main.cjs'), 'utf8');
  assert.ok(electron.includes('occurrences') && electron.includes('recurrence') && electron.includes("typeof m.type === 'number'"), 'Electron getMeeting returns occurrences');
  assert.ok(src('server/zoomServerProxy.ts').includes('m.occurrences.slice(0, 200)'), 'proxy returns all occurrences');
  ok('pass2 #1 occurrence fail-closed');
}

// Pass2 #2 partial snapshot membership
assert.deepEqual(resolveDispatchQueueStudentIds(['st1', 'single'], ['st1', 'st2', 'st3', 'st4', 'st5']),
  ['st1', 'st2', 'st3', 'st4', 'st5'], 'partial snapshot never hides group');
assert.deepEqual(resolveDispatchQueueStudentIds(['st1', 'st2', 'st3', 'st9'], ['st1', 'st2', 'st3']),
  ['st1', 'st2', 'st3', 'st9'], 'full snapshot: leaver stays, joiner excluded');
assert.deepEqual(resolveDispatchQueueStudentIds([], ['st1']), ['st1']);
ok('pass2 #2 snapshot membership');

// Pass2 #3 invite validation everywhere
assert.equal(buildWhatsAppGroupUrl('https://example.com/x'), '');
assert.equal(buildWhatsAppGroupUrl('https://chat.whatsapp.com'), '');
assert.equal(resolveGroupInviteLinkPhone('chat.whatsapp.com/AbCdEfGh12345678'), 'https://chat.whatsapp.com/AbCdEfGh12345678');
for (const f of ['components/GroupForm.tsx', 'components/AddGroupModal.tsx', 'components/AiImportModal.tsx', 'components/GroupProfileModal.tsx']) {
  assert.ok(src(f).includes('resolveGroupInviteLink'), f + ' validates invite on save/open');
}
ok('pass2 #3 invite validation');

// Pass2 #5 pending expiry from creation + counter
{
  const oldDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const enq = enqueuePendingDispatchMessage({ kind: 'parent_report', studentId: 'st-old', studentName: 'Old', groupId: 'g1', lessonId: 'l-old', dateStr: oldDate, message: 'r' });
  assert.equal(enq.status, 'pending');
  assert.ok(getPendingDispatchMessages().some(m => m.studentId === 'st-old'), 'old lesson date, fresh creation: still queued');
  assert.ok(getVisiblePendingDispatchMessages(getPendingDispatchMessages(), { dateStr: oldDate }).some(m => m.studentId === 'st-old'));
  const exec = src('services/teacherCommandExecutors.ts');
  assert.ok(exec.includes("if (enqueued?.status === 'pending') queued++"), 'counter only counts queued');
  ok('pass2 #5 pending expiry/counter');
}

// Pass2 #6 future anchor + preserve existing DTSTART + dup ordering
{
  const future = computeFutureSeriesStartWallTime(
    { weekday: 1, startTime: '17:00', timezone: 'Africa/Cairo', recurrence: 'weekly' },
    new Date('2026-12-18T10:00:00Z'));
  assert.equal(future.dateYmd, '2026-12-21', 'next future Monday, never past');
  const cal = src('services/calendarSyncService.ts');
  assert.ok(cal.includes('computeFutureSeriesStartWallTime'), 'google sync future anchor');
  assert.ok(cal.includes('deletePendingDuplicates'), 'duplicates deleted after write');
  assert.ok(cal.indexOf('await deletePendingDuplicates()') > cal.indexOf('pendingDuplicateIds ='), 'dup delete after lookup/write');
  ok('pass2 #6 DTSTART history');
}

// Pass2 #7 Arabic ICS markers
assert.equal(icsTimeHhMmSs('7:30 م'), '193000');
assert.equal(icsTimeHhMmSs('7:30م'), '193000');
assert.equal(icsTimeHhMmSs('7:30 مساءً'), '193000');
assert.equal(icsTimeHhMmSs('7:30 ص'), '073000');
assert.equal(icsTimeHhMmSs('12:30 ص'), '003000');
assert.equal(icsTimeHhMmSs('12:30 م'), '123000');
ok('pass2 #7 ICS Arabic markers');

console.log(`\nALL ${passed} REVIEW20 CALENDAR TESTS PASSED!`);
