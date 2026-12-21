/**
 * Review23 ROUND28 — Boody + students/portal. NEW only, deduped
 * against rounds 1-27. Own file, NOT wired into package.json.
 * Lead (Grain report): recurrence compared exactly in
 * teacherCommandExecutors/aiAssistant/teacherCommands — a dirty
 * ' Biweekly_A ' group lost its biweekly note/parity guard on a
 * weekday move, a dirty add_student recurrence was refused, and
 * aiAssistant's isMatchingWeek read dirty biweekly as weekly.
 * Fresh: غير اسم مجموعة X لY renamed the STUDENT X; ضيف طالبة
 * اسمها مريم…رقم ولي أمرها overwrote the group student's parent
 * phone; مد/طول حصة نص ساعة targeted today's already-started
 * lesson and refused as past; سعر الحصة/الباقة بقى N dead;
 * عمر حضر وكريم غاب asked «تقصد مين» instead of one attendance
 * map; الغي حصص بكرة كلها dead; مين دفع النهاردة/امبارح and
 * age questions dead (no DOB anywhere — honest, grade named).
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';
import { validateTeacherCommand, TEACHER_COMMAND_CREATED_BY } from '../shared/teacherCommands';

// Friday 2026-12-18 10:00 (same fixture family as round 27).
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
    { id: 'l3', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 1, totalSessionsInPackage: 4 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 5, totalSessionsInPackage: 8 },
    { id: 'lp', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'present' } } },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18', paidDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p4', studentId: 's4', groupId: 'g2', amountDue: 800, amountPaid: 800, status: 'paid', dueDate: '2026-12-10', paidDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Lead: dirty recurrence in executors / teacherCommands / aiAssistant.
{
  // Weekday move of a dirty-biweekly group keeps the parity note.
  const now = new Date();
  const fri = new Date(now.getFullYear(), now.getMonth(), now.getDate()
    + ((5 - now.getDay() + 7) % 7) + 14);
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sun = new Date(fri); sun.setDate(sun.getDate() + 2);
  const updated: any[] = [];
  const ctx: any = {
    students: [], payments: [],
    groups: [{ id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], scheduleDays: ['Friday'], scheduleTime: '21:15', pricePerSession: 150, sessionCount: 8, scheduleRecurrence: ' Biweekly_A ' }],
    lessons: [{ id: 'lx', groupId: 'g1', groupName: 'Judy Mahmoud', date: iso(fri), time: '21:15', status: 'scheduled', durationMinutes: 60 }],
    updateGroup: async () => {}, deleteLesson: async () => {},
    updateLesson: async (id: string, patch: any) => {
      updated.push([id, patch]);
      const l = ctx.lessons.find((x: any) => x.id === id);
      if (l && patch) Object.assign(l, patch);
    },
    generateGroupScheduleLessons: async () => {},
  };
  const res: any = await executeTeacherCommand(
    { id: 'c1', type: 'change_group_time', payload: { groupId: 'g1', weekday: 0, time: '21:15', moveFromWeekday: 5 } } as any, ctx);
  assert.equal(res.ok, true, res.message);
  assert.ok(/أسبوع أ/.test(res.message), 'dirty Biweekly_A keeps its أ note: ' + res.message);
  assert.ok(updated.some(([, p]) => p?.date === iso(sun)),
    'parity delta lands Sunday same week: ' + JSON.stringify(updated));
  // add_student dirty recurrence normalizes instead of refusing.
  const created: any[] = [];
  const ctx2: any = {
    students: [], payments: [], lessons: [],
    groups: [{ id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 }],
    addStudent: (s: any) => { created.push(s); return { id: 's9', ...s }; },
  };
  const res2: any = await executeTeacherCommand(
    { id: 'c2', type: 'add_student', payload: { name: 'مريم خالد', certificateName: 'Mariam Khaled', grade: 'Grade 5', groupId: 'g2', parentPhone: '01099998888', scheduleRecurrence: ' Biweekly_B ' } } as any, ctx2);
  assert.equal(res2.ok, true, res2.message);
  assert.equal(created[0]?.scheduleRecurrence, 'biweekly_b');
  // Garbage recurrence still refused.
  const res3: any = await executeTeacherCommand(
    { id: 'c3', type: 'add_student', payload: { name: 'مريم خالد', certificateName: 'Mariam Khaled', grade: 'Grade 5', groupId: 'g2', parentPhone: '01099998888', scheduleRecurrence: 'monthly' } } as any, ctx2);
  assert.equal(res3.ok, false, 'garbage recurrence refused');
  // teacherCommands validator accepts the dirty-but-real value.
  const doc = {
    id: 'd1', type: 'add_student', ownerUid: 'u1',
    createdBy: (TEACHER_COMMAND_CREATED_BY as readonly string[])[0],
    status: 'pending',
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    payload: { name: 'مريم خالد', certificateName: 'Mariam Khaled', grade: 'Grade 5', groupId: 'g2', parentPhone: '01099998888', scheduleRecurrence: ' Biweekly_B ' },
  };
  assert.equal(validateTeacherCommand(doc).ok, true,
    'dirty recurrence validates: ' + JSON.stringify(validateTeacherCommand(doc)));
  // aiAssistant roster: dirty biweekly student is NOT on the wrong week.
  const snap2 = buildAssistantSnapshot({
    students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', scheduleRecurrence: ' Biweekly_A ' }],
    groups: [{ id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 }],
    // 2026-12-18 is a week-B Friday (ref Monday 2026-01-05 parity):
    // a biweekly_a student must not be on that lesson's roster.
    lessons: [{ id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 }],
    payments: [], todos: [],
  } as any, new Date(2026, 11, 18, 10, 0));
  const roster = [...(snap2.upcomingLessons || []), ...(snap2.recentLessons || [])]
    .find((l: any) => l.id === 'l0')?.roster || [];
  assert.equal(roster.length, 0, 'dirty Biweekly_A off week-B roster: ' + JSON.stringify(roster));
}
console.log('ok dirty recurrence');

// 2) Group rename never renames the student (local + model).
{
  const r = cmd('غير اسم مجموعة عمر إيهاب لشباب تاسعة');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.groupId]), [['update_group', 'g2']],
    JSON.stringify(r));
  assert.ok(r.actions[0].name && !/عمر/.test(r.actions[0].name), 'new group name carried');
  const r2 = cmd('غير اسم جروب جودي محمود لجودي محمود علي');
  assert.deepEqual(r2.actions.map((a: any) => [a.type, a.groupId]), [['update_group', 'g1']],
    JSON.stringify(r2));
  // Student rename still renames the student.
  assert.deepEqual(cmd('غير اسم عمر إيهاب لعمر إيهاب علي').actions
    .map((a: any) => [a.type, a.studentId, a.name]),
    [['update_student', 's2', 'عمر إيهاب علي']]);
  assert.equal(model('غير اسم مجموعة عمر إيهاب لشباب تاسعة',
    [{ type: 'update_student', studentId: 's2', name: 'شباب تاسعة' }]).length, 0,
    'model student-rename stripped for group rename');
  assert.equal(model('غير اسم مجموعة عمر إيهاب لشباب تاسعة',
    [{ type: 'update_group', groupId: 'g2', name: 'شباب تاسعة' }]).length, 1,
    'model group-rename survives');
}
console.log('ok group rename target');

// 3) Add-student phone never overwrites the group student's parent.
{
  const r = cmd('ضيف طالبة اسمها مريم خالد في مجموعة جودي محمود رقم ولي أمرها 01099998888 في خامسة ابتدائي');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.name, a.groupId, a.parentPhone]),
    [['add_student', 'مريم خالد', 'g1', '01099998888']], JSON.stringify(r));
  assert.equal(model('ضيف طالبة اسمها مريم خالد في مجموعة جودي محمود رقم ولي أمرها 01099998888',
    [{ type: 'update_student', studentId: 's1', parentPhone: '01099998888' }]).length, 0,
    'model phone overwrite stripped on add-student');
  // Plain phone update still works.
  assert.deepEqual(cmd('ضيف رقم مامة جودي محمود 01099998888').actions
    .map((a: any) => [a.type, a.studentId, a.parentPhone]),
    [['update_student', 's1', '01099998888']]);
}
console.log('ok add-student phone target');

// 4) Duration-only change targets the NEXT lesson, not today's past one.
assert.deepEqual(cmd('مد حصة جودي محمود نص ساعة').actions
  .map((a: any) => [a.type, a.lessonId, a.durationMinutes]),
  [['reschedule_lesson', 'l4', 90]]);
assert.deepEqual(cmd('طول حصة جودي محمود الجاية نص ساعة').actions
  .map((a: any) => [a.type, a.lessonId, a.durationMinutes]),
  [['reschedule_lesson', 'l4', 90]]);
console.log('ok duration next lesson');

// 5) Price بقى statement sets the price.
assert.deepEqual(cmd('سعر حصة مجموعة عمر إيهاب بقى 250').actions
  .map((a: any) => [a.type, a.groupId, a.pricePerSession]),
  [['update_group', 'g2', 250]]);
assert.deepEqual(cmd('سعر باقة مجموعة عمر إيهاب بقى 900').actions
  .map((a: any) => [a.type, a.groupId, a.price]),
  [['update_group', 'g2', 900]]);
console.log('ok price بقى');

// 6) Multi-attendance one map; bulk cancel tomorrow = card of cancels.
{
  const r = cmd('عمر إيهاب حضر وكريم عادل غاب النهاردة');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.lessonId, a.attendance]),
    [['save_lesson_report', 'l3', { s2: 'present', s4: 'absent' }]], JSON.stringify(r));
  const bulk = cmd('الغي حصص بكرة كلها');
  assert.deepEqual((bulk?.actions || []).map((a: any) => [a.type, a.lessonId]).sort(),
    [['cancel_lesson', 'l2'], ['cancel_lesson', 'l4']], JSON.stringify(bulk));
}
console.log('ok multi-attendance / bulk cancel');

// 7) Instant: who paid today/yesterday; age honest (no DOB recorded).
{
  const today = localInstantAnswer('مين دفع النهاردة؟', snap) || '';
  assert.ok(/جودي محمود/.test(today) && /100/.test(today) && /كريم عادل/.test(today)
    && /800/.test(today) && !/عمر إيهاب/.test(today), today);
  const yday = localInstantAnswer('مين دفع امبارح؟', snap) || '';
  assert.ok(/محدش|مفيش/.test(yday), yday);
  const age = localInstantAnswer('جودي محمود عندها كام سنة؟', snap) || '';
  assert.ok(/مش مسجل/.test(age) && /Grade 5/.test(age), age);
  const oldest = localInstantAnswer('مين أكبر طالب عندي؟', snap) || '';
  assert.ok(/مش مسجل/.test(oldest) && /Grade 9/.test(oldest), oldest);
}
console.log('ok instant paid-today / age');

console.log('review23Round28BoodyPortal: all ok');
