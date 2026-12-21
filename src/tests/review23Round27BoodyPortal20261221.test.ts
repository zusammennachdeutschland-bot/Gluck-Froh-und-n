/**
 * Review23 ROUND27 — Boody + students/portal. NEW only, deduped
 * against rounds 1-26. Own file, NOT wired into package.json.
 * Lead (Grain report): teacherCommandExecutors compared
 * calendarSyncStatus/meetingSource exactly — a dirty ' Synced '
 * session never flagged needs_update / synced its calendar on a
 * group-time change, and a dirty ' Zoom_API ' session on another
 * weekday produced no Zoom warning note.
 * Fresh: الضهر ونص read 12:00; الأسبوع اللي بعد الجاي يوم الجمعة
 * (said Friday) booked TODAY; مد حصة لساعتين = 180 not 120;
 * زود/نزل سعر…ل250/ل100 added/subtracted instead of setting the
 * target; اتأخرت عشر دقايق dead; ضيف رقم مامة X dead; في خامسة
 * ابتدائي (statement) dead; جروب لطالبة جديدة اسمها سارة named
 * the group «لطالبة جديدة اسمها سارة», جروب لجودي named it
 * «لجودي محمود» although her group exists; خلي مجموعة حضوري hit
 * attendance, حول مجموعة لأونلاين / بقت أونلاين dead; بوابة
 * مقفولة افتحها opened instead of reactivating; حدث بيانات
 * بوابة / مين لسه معملتلوش بوابة / مين بوابته مقفولة dead;
 * الغي حصة عمر واعملها الأحد dropped the re-book (ها = the
 * lesson, not a female student); متعملش رابط لعمر اعمل لجودي
 * dropped the alternative; bare «بكرة 8» asked generic time;
 * instant مين متأخر/ملتزم في الدفع, هيخلص باقته إمتى dead.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';

// Friday 2026-12-18 10:00 (same fixture family as round 26).
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 7', archived: true },
    { id: 's4', name: 'Karim Adel', nameAr: 'كريم عادل', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 100, archived: true },
  ],
  lessons: [
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'lp', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'present' } } },
    { id: 'la', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-04', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 1, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'absent' } } },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p4', studentId: 's4', groupId: 'g2', amountDue: 800, amountPaid: 800, status: 'paid', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Lead: dirty calendarSyncStatus/meetingSource in executors.
{
  const mkCtx = (sessions: any[], applied: any[], synced: any[]) => ({
    students: [], payments: [], lessons: [],
    groups: [{ id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], scheduleDays: ['Friday'], scheduleTime: '21:15', pricePerSession: 150, sessionCount: 8 }],
    updateGroup: async () => {}, updateLesson: async () => {}, deleteLesson: async () => {},
    generateGroupScheduleLessons: async () => {},
    app: { teacherCommandServices: {
      getGroupWeeklySessions: () => sessions,
      applyZoomWorkspaceSnapshot: async (s: any) => { applied.push(s); return { ok: true }; },
      patchZoomMeetingForReschedule: async () => ({ ok: true, zoomMeetingId: '123', joinUrl: 'x' }),
      syncSessionToGoogleCalendar: async (p: any) => { synced.push(p); return { ok: true, updated: true }; },
    } },
  });
  const sess = (over: any) => ({
    id: 'sess1', groupId: 'g1', weekday: 5, weekdayName: 'Friday', startTime: '21:15',
    durationMinutes: 60, timezone: 'Africa/Cairo', recurrence: 'weekly',
    sessionCode: 'X', standardizedTitle: 'Friday - 21:15 - Judy Mahmoud',
    meetingSource: ' Zoom_API ', syncState: 'synced',
    zoomMeetingId: '123456789', zoomJoinUrl: 'https://zoom.us/j/123456789',
    calendarEventUid: 'u1', calendarSyncStatus: ' Synced ', version: 1, ...over,
  });
  const applied: any[] = []; const synced: any[] = [];
  const res: any = await executeTeacherCommand(
    { id: 'c1', type: 'change_group_time', payload: { groupId: 'g1', weekday: 5, time: '20:00' } } as any,
    mkCtx([sess({})], applied, synced) as any);
  assert.equal(res.ok, true, res.message);
  assert.equal(applied[0]?.sessions?.[0]?.calendarSyncStatus, 'needs_update',
    'dirty Synced flags needs_update: ' + JSON.stringify(applied));
  assert.equal(synced.length, 1, 'dirty Synced syncs the calendar event');
  // Other-weekday dirty zoom_api session: the warning note appears.
  const applied2: any[] = []; const synced2: any[] = [];
  const res2: any = await executeTeacherCommand(
    { id: 'c2', type: 'change_group_time', payload: { groupId: 'g1', weekday: 5, time: '20:00' } } as any,
    mkCtx([sess({ weekday: 6, weekdayName: 'Saturday' })], applied2, synced2) as any);
  assert.ok(/لا يوجد اجتماع Zoom/.test(res2.message), res2.message);
}
console.log('ok dirty calendarSyncStatus/meetingSource');

// 2) Clock/date/duration targets.
assert.equal(parseWeekdayClock('بكرة الضهر ونص').time, '12:30');
assert.equal(parseWeekdayClock('بكرة الضهر إلا ربع').time, '11:45');
assert.deepEqual(cmd('اعمل حصة لجودي محمود الأسبوع اللي بعد الجاي يوم الجمعة 8 بليل').actions
  .map((a: any) => [a.type, a.date, a.time]), [['add_lesson', '2027-01-01', '20:00']]);
assert.deepEqual(cmd('مد حصة عمر إيهاب لساعتين').actions.map((a: any) => [a.type, a.durationMinutes]),
  [['reschedule_lesson', 120]]);
{
  const r = cmd('اعمل حصة لجودي محمود بكرة 8');
  assert.ok(r && r.actions.length === 0 && /8/.test(r.reply) && /صباح|بليل/.test(r.reply),
    'bare hour asks am/pm, never guesses: ' + JSON.stringify(r));
}
console.log('ok noon fraction / week-after-next / duration target / bare hour');

// 3) Price ل-target sets, never adds/subtracts; model grounded.
assert.deepEqual(cmd('زود سعر مجموعة عمر إيهاب ل250').actions.map((a: any) => [a.type, a.groupId, a.pricePerSession]),
  [['update_group', 'g2', 250]]);
assert.deepEqual(cmd('نزل سعر حصة جودي محمود ل100').actions.map((a: any) => [a.type, a.groupId, a.pricePerSession]),
  [['update_group', 'g1', 100]]);
assert.equal(model('زود سعر مجموعة عمر إيهاب ل250',
  [{ type: 'update_group', groupId: 'g2', pricePerSession: 250 }]).length, 1, 'model target price survives');
assert.equal(model('زود سعر مجموعة عمر إيهاب ل250',
  [{ type: 'update_group', groupId: 'g2', pricePerSession: 450 }]).length, 0, 'model added price stripped');
console.log('ok price target');

// 4) Attendance late verb, mama phone, grade statement.
assert.deepEqual(cmd('جودي محمود اتأخرت عشر دقايق النهاردة').actions
  .map((a: any) => [a.type, a.lessonId, a.attendance?.s1]), [['save_lesson_report', 'l0', 'late']]);
assert.deepEqual(cmd('ضيف رقم مامة جودي محمود 01099998888').actions
  .map((a: any) => [a.type, a.studentId, a.parentPhone]), [['update_student', 's1', '01099998888']]);
{
  const r = cmd('جودي محمود في خامسة ابتدائي');
  assert.ok(r && r.actions.length === 0 && /أصلًا|Grade 5/.test(r.reply),
    'already Grade 5 said plainly: ' + JSON.stringify(r));
}
assert.deepEqual(cmd('جودي محمود في ستة ابتدائي').actions.map((a: any) => [a.type, a.studentId, a.grade]),
  [['update_student', 's1', 'Grade 6']]);
console.log('ok late/mama-phone/grade statement');

// 5) جروب لطالبة naming; existing student's own group refused.
assert.deepEqual(cmd('اعمل مجموعة لطالبة جديدة اسمها سارة يوم السبت 6 بليل سعر الحصة 150').actions
  .map((a: any) => [a.type, a.name, a.days, a.time, a.price]),
  [['add_group', 'سارة', [6], '18:00', 150]]);
{
  const r = cmd('اعمل جروب لجودي محمود يوم السبت 6 بليل');
  assert.ok(r && !r.actions.some((a: any) => a.type === 'add_group') && /Judy Mahmoud|مجموعة/.test(r.reply),
    'her group already exists: ' + JSON.stringify(r));
}
console.log('ok group-for-student naming');

// 6) Group type online/offline executes, never attendance.
assert.deepEqual(cmd('خلي مجموعة عمر إيهاب حضوري').actions.map((a: any) => [a.type, a.groupId, a.groupType]),
  [['update_group', 'g2', 'offline']]);
assert.deepEqual(cmd('حول مجموعة جودي محمود لحضوري').actions.map((a: any) => [a.type, a.groupId, a.groupType]),
  [['update_group', 'g1', 'offline']]);
{
  const r = cmd('جودي محمود بقت أونلاين');
  assert.ok(r && r.actions.length === 0 && /أصلًا|أونلاين/.test(r.reply),
    'already online said plainly: ' + JSON.stringify(r));
}
assert.deepEqual(cmd('عمر إيهاب بقى حضوري').actions.map((a: any) => [a.type, a.groupId, a.groupType]),
  [['update_group', 'g2', 'offline']]);
console.log('ok group type');

// 7) Portal: مقفولة افتحها reactivates; حدث بيانات honest;
 //    who-has-no-portal variants refuse without guessing.
assert.deepEqual(cmd('بوابة عمر إيهاب مقفولة افتحها').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'regenerate', 's2']]);
assert.equal(model('بوابة عمر إيهاب مقفولة افتحها',
  [{ type: 'portal_link', op: 'regenerate', studentId: 's2' }]).length, 1, 'model reactivate survives');
{
  const r = cmd('حدث بيانات بوابة عمر إيهاب');
  assert.ok(r && r.actions.length === 0 && /تلقائي|بتتحدث/.test(r.reply), JSON.stringify(r));
  for (const q of ['مين لسه معملتلوش بوابة؟', 'مين بوابته مقفولة؟', 'مين معندوش بوابة ولي أمر؟']) {
    const rr = cmd(q) || { reply: localInstantAnswer(q, snap) || '', actions: [] };
    assert.ok(/مش باينة|مش هخمن/.test(rr.reply), q + ' -> ' + JSON.stringify(rr));
  }
}
console.log('ok portal reactivate/refresh/who-none');

// 8) Multi + negation alternatives keep both halves.
assert.deepEqual(cmd('الغي حصة عمر إيهاب واعملها الأحد 6 بليل').actions
  .map((a: any) => [a.type, a.groupId || a.lessonId, a.date]),
  [['cancel_lesson', 'l2', undefined], ['add_lesson', 'g2', '2026-12-20']]);
assert.deepEqual(cmd('متعملش رابط لعمر إيهاب اعمل لجودي محمود').actions
  .map((a: any) => [a.type, a.op, a.studentId]), [['portal_link', 'create', 's1']]);
console.log('ok multi/negation alternatives');

// 9) Instant gaps answer from data.
{
  const late = localInstantAnswer('مين متأخر في الدفع؟', snap) || '';
  assert.ok(/جودي محمود/.test(late) && /عمر إيهاب/.test(late) && !/كريم عادل/.test(late), late);
  const good = localInstantAnswer('مين ملتزم في الدفع؟', snap) || '';
  assert.ok(/كريم عادل/.test(good) && !/جودي محمود/.test(good), good);
  const end = localInstantAnswer('عمر إيهاب هيخلص باقته إمتى؟', snap) || '';
  assert.ok(/2027-01-02/.test(end) && /4/.test(end), end);
  const hist = [{ role: 'user', text: 'عمر إيهاب حصته إمتى؟' }];
  assert.ok(/2027-01-02/.test(localInstantAnswer('هو هيخلص باقته إمتى؟', snap, hist) || ''));
}
console.log('ok instant gaps');

console.log('review23Round27BoodyPortal: all ok');
