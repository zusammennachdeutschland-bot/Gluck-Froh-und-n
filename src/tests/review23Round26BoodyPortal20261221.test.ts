/**
 * Review23 ROUND26 — Boody + students/portal. NEW only, deduped
 * against rounds 1-25. Own file, NOT wired into package.json.
 * Lead (Grain report): add_lesson payload type ' Offline '/'ONLINE'
 * was rejected by teacherCommands exact match and the executor
 * compared type exactly, so a dirty-cased type never landed as
 * offline (paymentStatus/message wrong). Portal: «اقفل/فعل بوابة X»
 * and «بوابة X شغالة؟» dead local (بوابة without ولي never entered
 * the branch; فعل بوابة stripped model-side). Absence: اعتذرت/
 * مش جاية/هتغيب dead + model absent stripped (مجتش too). Payment:
 * «جابت 200» dead local+model; «خصم 50 من اللي على جودي» cut the
 * GROUP PRICE 150->100; «سامحها في 100» dead; «رجع لعمر 100» read
 * as unarchive. Verbs: طول حصة لساعة ونص dead, رحل للأسبوع الجاي
 * asked, بقت في ساتة/مين في ساتة dead (ساتة missing), pronoun
 * delete alternative «متأرشفش جودي احذفها بس» dead. Partials:
 * وقف مؤقتا / دفعت مقدم 600 / بكرة الضهر now clarify/parse.
 * Instant: مين دفع ومين لسه, مين أغلى طالب, مين حصته الجاية
 * (asked a name), بتدفع كام في الحصة (answered paid total),
 * في حصة رقم كام, مين غاب آخر مرة, كام طالب في تاسعة.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';
import { validateTeacherCommand } from '../shared/teacherCommands';
import { executeTeacherCommand } from '../services/teacherCommandExecutors';

// Friday 2026-12-18 10:00 (same fixture family as round 25).
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 7', archived: true },
    { id: 's4', name: 'Karim Adel', nameAr: 'كريم عادل', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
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

// 1) Lead: dirty-cased lesson type validates + executes as offline.
{
  const base = {
    id: 'c1', type: 'add_lesson', ownerUid: 'u1', createdBy: 'muse', status: 'pending',
    createdAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 3600e3).toISOString(),
  };
  for (const ty of [' Offline ', 'ONLINE', 'online', 'offline'])
    assert.equal(validateTeacherCommand({ ...base, payload: { groupId: 'g1', date: '2026-12-20', time: '18:00', type: ty } } as any).ok,
      true, `type ${JSON.stringify(ty)} validates`);
  assert.equal(validateTeacherCommand({ ...base, payload: { groupId: 'g1', date: '2026-12-20', time: '18:00', type: 'hybrid' } } as any).ok,
    false, 'unknown type still rejected');
  const tomorrow = new Date(Date.now() + 86400e3);
  const d = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
  const added: any[] = [];
  const ctx: any = {
    students: [], lessons: [],
    groups: [{ id: 'g1', name: 'Judy Mahmoud', type: ' Online ', pricePerSession: 150, sessionCount: 8, schedules: [] }],
    addLesson: (l: any) => { added.push(l); return [{ ...l, sessionNumber: 1 }]; },
  };
  const res: any = await executeTeacherCommand(
    { id: 'c2', type: 'add_lesson', payload: { groupId: 'g1', date: d, time: '17:00', type: ' Offline ' } } as any, ctx);
  assert.equal(res.ok, true, res.message);
  assert.equal(added[0].type, 'offline', 'stored type normalised');
  assert.equal(added[0].paymentStatus, undefined, 'offline lesson: no pending payment');
  assert.ok(/حضوري/.test(res.message), res.message);
}
console.log('ok dirty lesson type');

// 2) Portal بوابة without ولي/رابط: اقفل/فعل/شغالة.
assert.deepEqual(cmd('اقفل بوابة عمر إيهاب').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'revoke', 's2']]);
assert.deepEqual(cmd('فعل بوابة جودي محمود').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'regenerate', 's1']]);
assert.deepEqual(cmd('بوابة عمر إيهاب شغالة؟').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'status', 's2']]);
assert.equal(model('فعل بوابة جودي محمود', [{ type: 'portal_link', op: 'regenerate', studentId: 's1' }]).length, 1,
  'model فعل بوابة survives');
console.log('ok portal بوابة verbs');

// 3) Absence statements card absent; model absent grounded by them.
for (const q of ['جودي محمود اعتذرت عن حصة النهاردة', 'جودي محمود مش جاية النهاردة', 'جودي محمود هتغيب النهاردة']) {
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.lessonId, a.attendance?.s1]),
    [['save_lesson_report', 'l0', 'absent']], q);
}
assert.equal(model('جودي محمود اعتذرت عن حصة النهاردة',
  [{ type: 'save_lesson_report', lessonId: 'l0', attendance: { s1: 'absent' } }]).length, 1);
assert.equal(model('جودي محمود مجتش النهاردة',
  [{ type: 'save_lesson_report', lessonId: 'l0', attendance: { s1: 'absent' } }]).length, 1,
  'model مجتش absent survives');
console.log('ok absence statements');

// 4) جابت payment; خصم-from-owed never cuts price; سامح refused
//    plainly; رجع لX amount is never unarchive.
assert.deepEqual(cmd('جودي محمود جابت 200 النهاردة').actions.map((a: any) => [a.type, a.paymentId, a.amount]),
  [['record_payment', 'p1', 200]]);
assert.equal(model('جودي محمود جابت 200', [{ type: 'record_payment', paymentId: 'p1', amount: 200, method: 'cash' }]).length, 1);
{
  const r = cmd('خصم 50 من اللي على جودي محمود');
  assert.ok(r && !r.actions.some((a: any) => a.type === 'update_group'), JSON.stringify(r));
  assert.ok(/مستحق|اللي عليها/.test(r.reply), r.reply);
  const r2 = cmd('سامح جودي محمود في 100');
  assert.ok(r2 && r2.actions.length === 0 && /مسامحة|مستحق/.test(r2.reply), JSON.stringify(r2));
  const r3 = cmd('رجع لعمر إيهاب 100');
  assert.ok(r3 && r3.actions.length === 0 && !/مؤرشف/.test(r3.reply) && /رد|فلوس/.test(r3.reply), JSON.stringify(r3));
}
assert.equal(model('خصم 50 من اللي على جودي محمود',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 100 }]).length, 0,
  'model price cut for owed-discount stripped');
console.log('ok payment verbs + owed discount guard');

// 5) Duration-to, رحل week, ساتة, pronoun-delete alternative.
assert.deepEqual(cmd('طول حصة عمر إيهاب لساعة ونص').actions.map((a: any) => [a.type, a.durationMinutes]),
  [['reschedule_lesson', 90]]);
assert.deepEqual(cmd('رحل حصة عمر إيهاب للأسبوع الجاي').actions.map((a: any) => [a.type, a.date]),
  [['reschedule_lesson', '2026-12-26']]);
assert.deepEqual(cmd('جودي محمود بقت في ساتة').actions.map((a: any) => [a.type, a.studentId, a.grade]),
  [['update_student', 's1', 'Grade 6']]);
assert.deepEqual(cmd('متأرشفش جودي محمود احذفها بس').actions.map((a: any) => [a.type, a.studentId]),
  [['delete_student', 's1']]);
assert.deepEqual(cmd('بلاش تأرشف جودي محمود احذفها').actions.map((a: any) => [a.type, a.studentId]),
  [['delete_student', 's1']]);
console.log('ok duration/week/grade/negation-pronoun');

// 6) Partials clarify/parse instead of dying.
{
  const r = cmd('وقف جودي محمود مؤقتا');
  assert.ok(r && r.actions.length === 0 && /أرشف|ألغي/.test(r.reply), JSON.stringify(r));
  const r2 = cmd('جودي محمود دفعت مقدم 600');
  assert.ok(r2 && r2.actions.length === 0 && /كام حصة/.test(r2.reply), JSON.stringify(r2));
}
assert.equal(parseWeekdayClock('بكرة الضهر').time, '12:00');
assert.deepEqual(cmd('اعمل حصة لجودي محمود بكرة الضهر').actions.map((a: any) => [a.type, a.date, a.time]),
  [['add_lesson', '2026-12-19', '12:00']]);
console.log('ok partials');

// 7) Instant gaps answer from data.
{
  const both = localInstantAnswer('مين دفع ومين لسه؟', snap) || '';
  assert.ok(/كريم عادل/.test(both) && /جودي محمود/.test(both) && /عمر إيهاب/.test(both), both);
  const pricey = localInstantAnswer('مين أغلى طالب؟', snap) || '';
  assert.ok(/200/.test(pricey) && /عمر إيهاب|كريم عادل/.test(pricey), pricey);
  const next = localInstantAnswer('مين حصته الجاية؟', snap) || '';
  assert.ok(/Omar Ehab/.test(next) && /2026-12-19/.test(next), next);
  assert.ok(/150/.test(localInstantAnswer('جودي محمود بتدفع كام في الحصة؟', snap) || ''));
  assert.ok(/3/.test(localInstantAnswer('جودي محمود في حصة رقم كام؟', snap) || ''));
  const absent = localInstantAnswer('مين غاب آخر مرة؟', snap) || '';
  assert.ok(/جودي محمود/.test(absent) && /2026-12-04/.test(absent), absent);
  assert.ok(/2/.test(localInstantAnswer('كام طالب في تاسعة؟', snap) || ''));
  assert.ok(/مفيش/.test(localInstantAnswer('مين في ساتة؟', snap) || ''));
}
console.log('ok instant gaps');

console.log('review23Round26BoodyPortal: all ok');
