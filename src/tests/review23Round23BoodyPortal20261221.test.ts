/**
 * Review23 ROUND23 — Boody + students/portal. NEW only, deduped
 * against rounds 1-22. Own file, NOT wired into package.json.
 * «اللي جاية مش بتاعة النهاردة» cancelled TODAY's lesson (same
 * delete/reschedule; model guard too). Two-lesson elliptical
 * multi-intent: «الغي حصة X وحصة Y» model-only, «أجل حصة X وحصة
 * Y لبكرة» asked «حصة مين؟», «اعمل حصة لX وحصة لY بكرة 7» asked
 * «تقصد مين؟» despite two full names. Group sessionCount and
 * student grade changes were local-null (model sessionCount also
 * stripped: «عدد حصص مجموعة… 8» has no «8 حصص»). Portal
 * فعل/شغل/رجع رابط dead. «هي دفعت 300» (pronoun + amount) was
 * blocked as the question «هي دفعت؟» and instant answered the
 * due. Instant gaps: حصتها الجاية امتى (pronoun), حصة X الساعة
 * كام/يوم ايه, آخر حصة كانت امتى answered the NEXT lesson,
 * خلصت كام من الباقة, باقة X بكام, مين في مجموعة/فيها كام طالب,
 * كام حصة الأسبوع ده, أقرب حصة امتى.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

// Friday 2026-12-18 10:00. Judy lesson today 09:00 (3/8), next
// 2026-12-25 (4/8), last completed 2026-12-11; Omar tomorrow 18:00.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 7' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 100 },
  ],
  lessons: [
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'lp', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'present' } } },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];
const hist = [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }];

// 1) «مش بتاعة النهاردة» excludes today in cancel/delete/reschedule.
assert.deepEqual(cmd('الغي حصة جودي محمود اللي جاية مش بتاعة النهاردة').actions.map((a: any) => a.lessonId), ['l1']);
assert.deepEqual(cmd('امسح حصة جودي محمود اللي جاية مش بتاعة النهاردة').actions.map((a: any) => [a.type, a.lessonId]),
  [['delete_lesson', 'l1']]);
assert.deepEqual(cmd('أجل حصة جودي محمود اللي جاية مش بتاعة النهاردة لبكرة').actions.map((a: any) => [a.type, a.lessonId]),
  [['reschedule_lesson', 'l1']]);
assert.deepEqual(cmd('الغي حصة جودي محمود بتاعة النهاردة مش اللي جاية').actions.map((a: any) => a.lessonId), ['l0'], 'guard');
assert.equal(model('الغي حصة جودي محمود اللي جاية مش بتاعة النهاردة',
  [{ type: 'cancel_lesson', lessonId: 'l0' }]).length, 0, 'model cannot cancel today');
assert.equal(model('الغي حصة جودي محمود اللي جاية مش بتاعة النهاردة',
  [{ type: 'cancel_lesson', lessonId: 'l1' }]).length, 1);
console.log('ok not-today qualifier');

// 2) Two-lesson elliptical multi-intent cards both, no ambiguity ask.
assert.deepEqual(cmd('الغي حصة جودي محمود وحصة عمر إيهاب').actions.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l0'], ['cancel_lesson', 'l2']]);
assert.deepEqual(cmd('الغي حصص جودي محمود وعمر إيهاب').actions.map((a: any) => a.lessonId), ['l0', 'l2']);
// Round-33 supersedes Judy half: bare أجل, today's started +
// future = ask (said in reply), Omar half still cards.
assert.deepEqual(cmd('أجل حصة جودي محمود وحصة عمر إيهاب لبعد بكرة').actions
  .map((a: any) => [a.type, a.lessonId, a.date]),
  [['reschedule_lesson', 'l2', '2026-12-20']]);
assert.ok(/بدأت/.test(cmd('أجل حصة جودي محمود وحصة عمر إيهاب لبعد بكرة').reply));
assert.deepEqual(cmd('اعمل حصة لجودي محمود وحصة لعمر إيهاب بكرة 7 بليل').actions
  .map((a: any) => [a.type, a.groupId, a.date, a.time]),
  [['add_lesson', 'g1', '2026-12-19', '19:00'], ['add_lesson', 'g2', '2026-12-19', '19:00']]);
assert.deepEqual(cmd('امسح حصة جودي محمود وحصة عمر إيهاب').actions.map((a: any) => [a.type, a.lessonId]),
  [['delete_lesson', 'l0'], ['delete_lesson', 'l2']]);
console.log('ok two-lesson multi');

// 3) Group sessionCount + student grade are local cards.
assert.deepEqual(cmd('خلي عدد حصص مجموعة عمر إيهاب 8').actions
  .map((a: any) => [a.type, a.groupId, a.sessionCount]), [['update_group', 'g2', 8]]);
assert.deepEqual(cmd('خلي باقة مجموعة عمر إيهاب 12 حصة').actions
  .map((a: any) => [a.type, a.sessionCount]), [['update_group', 12]]);
assert.deepEqual(cmd('باقة مجموعة عمر إيهاب تبقى 8 حصص').actions
  .map((a: any) => [a.type, a.sessionCount]), [['update_group', 8]]);
{
  const r = cmd('خلي عدد حصص مجموعة عمر إيهاب 6');
  assert.equal(r.actions.length, 0, '6 is not a package size');
  assert.ok(/1|4|8|12/.test(r.reply), r.reply);
}
assert.equal(model('خلي عدد حصص مجموعة عمر إيهاب 8',
  [{ type: 'update_group', groupId: 'g2', sessionCount: 8 }]).length, 1, 'model sessionCount kept');
assert.deepEqual(cmd('غير سنة جودي محمود لستة').actions
  .map((a: any) => [a.type, a.studentId, a.grade]), [['update_student', 's1', 'Grade 6']]);
assert.deepEqual(cmd('جودي محمود بقت في سنة ستة').actions
  .map((a: any) => [a.type, a.grade]), [['update_student', 'Grade 6']]);
assert.deepEqual(cmd('غير صف جودي محمود للسادس').actions
  .map((a: any) => [a.type, a.grade]), [['update_student', 'Grade 6']]);
assert.equal(model('غير سنة جودي محمود لستة',
  [{ type: 'update_student', studentId: 's1', grade: 'Grade 6' }]).length, 1, 'model grade kept');
console.log('ok sessionCount + grade');

// 4) Portal reactivate verbs = regenerate (new active link).
for (const q of ['فعل رابط متابعة عمر إيهاب', 'شغل رابط متابعة عمر إيهاب', 'رجع رابط متابعة عمر إيهاب']) {
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.op, a.studentId]),
    [['portal_link', 'regenerate', 's2']], q);
  assert.equal(model(q, [{ type: 'portal_link', op: 'regenerate', studentId: 's2' }]).length, 1, q);
}
console.log('ok portal reactivate');

// 5) Pronoun + amount is a payment statement; bare question is not.
assert.deepEqual(cmd('هي دفعت 300', hist).actions.map((a: any) => [a.type, a.paymentId, a.amount]),
  [['record_payment', 'p1', 300]]);
assert.equal(localInstantAnswer('هي دفعت 300', snap, hist), null, 'statement not due answer');
assert.equal(cmd('هي دفعت؟', hist), null, 'question never records');
console.log('ok pronoun payment');

// 6) Instant gaps answer from data.
assert.ok(/2026-12-25/.test(localInstantAnswer('حصتها الجاية امتى؟', snap, hist) || ''), 'pronoun next');
assert.ok(/18:00/.test(localInstantAnswer('حصة عمر إيهاب الساعة كام؟', snap) || ''));
assert.ok(/السبت/.test(localInstantAnswer('حصة عمر إيهاب يوم ايه؟', snap) || ''));
{
  const ans = localInstantAnswer('آخر حصة لجودي محمود كانت امتى؟', snap) || '';
  assert.ok(/2026-12-11/.test(ans) && !/2026-12-25/.test(ans), ans);
}
{
  const ans = localInstantAnswer('جودي محمود خلصت كام حصة من الباقة؟', snap) || '';
  assert.ok(/2/.test(ans) && /8/.test(ans), ans); // today is 3/8
}
assert.ok(/1200/.test(localInstantAnswer('باقة جودي محمود بكام؟', snap) || ''), '150x8');
assert.ok(/800/.test(localInstantAnswer('باقة عمر إيهاب بكام؟', snap) || ''), '200x4');
assert.ok(/جودي محمود/.test(localInstantAnswer('مين في مجموعة جودي محمود؟', snap) || ''));
assert.ok(/1/.test(localInstantAnswer('مجموعة عمر إيهاب فيها كام طالب؟', snap) || ''));
assert.ok(/2/.test(localInstantAnswer('كام حصة عندي الأسبوع ده؟', snap) || ''), 'today+tomorrow in 7 days');
{
  const ans = localInstantAnswer('أقرب حصة امتى؟', snap) || '';
  assert.ok(/2026-12-19/.test(ans), ans); // today 09:00 already passed
}
console.log('ok instant gaps');

console.log('review23Round23BoodyPortal: all ok');
