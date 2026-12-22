/**
 * Review23 ROUND21 — Boody + students/portal. NEW only, deduped
 * against rounds 1-20. Own file, NOT wired into package.json.
 * Multi-intent beyond lesson+payment half-executed: cancel+portal
 * (no parent phone) dropped the cancel, payment+add-lesson reverse
 * dropped the payment, three intents and «وبعدين» splits were dead,
 * two cancels dead, move+payment dropped the payment. Attendance
 * statements («غابت/سجل غياب/حضرت/جت متأخرة») had no local action
 * («سجل إنها غابت عن حصة النهاردة» asked «الساعة كام؟»). Amounts:
 * «تلاتة آلاف» dead + swallowed as a due answer, «نص ألف»=1000,
 * «ربع ألف»=1000, «ست مية»=100, «ألفين إلا ربع»=1500 (unit is
 * ربع ألف). «دفعت 300 لا قصدي 400» recorded 300 local+model.
 * Portal status question («رابطها شغال؟») dead local + stripped
 * model; strip left بوابة الطالب:/صفحة ولي الأمر:/Follow-up link:
 * residues. Instant answered «غابت كام مرة؟» with last lesson and
 * «امتى آخر مرة دفعت؟» with the due; «الغي أول حصة» leaked a
 * schedule answer. complete_lesson verb gate sat inside a comment.
 */
import assert from 'node:assert/strict';
import {
  amountWordsInQuestion, buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18 10:00. Judy lesson today 09:00 (started),
// Omar tomorrow 18:00 with a parent phone; Judy has none.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200 },
  ],
  lessons: [
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lp', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } } },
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
const types = (r: any) => (r?.actions || []).map((a: any) => a.type);

// 1) Multi-intent combos: every half survives, order kept.
{
  const r = cmd('الغي حصة جودي محمود وابعت رابط متابعتها');
  assert.deepEqual(types(r), ['cancel_lesson'], 'cancel survives portal refusal');
  assert.ok(/مفيش رقم ولي أمر/.test(r.reply), r.reply);
}
assert.deepEqual(types(cmd('الغي حصة عمر إيهاب وابعت رابط متابعته')),
  ['cancel_lesson', 'portal_link']);
assert.deepEqual(types(cmd('سجل إن جودي محمود دفعت 300 واعملها حصة بكرة 9 بليل')),
  ['record_payment', 'add_lesson']);
assert.deepEqual(types(cmd('الغي حصة جودي محمود وسجل إنها دفعت 300 وانسخ رابط متابعتها')),
  ['cancel_lesson', 'record_payment', 'portal_link'], 'three intents');
assert.deepEqual(types(cmd('الغي حصة جودي محمود وبعدين سجل إنها دفعت 300')),
  ['cancel_lesson', 'record_payment'], 'وبعدين');
assert.deepEqual(types(cmd('سجل دفع جودي محمود 300 وبعدين الغي حصتها')),
  ['record_payment', 'cancel_lesson'], 'وبعدين reverse');
assert.deepEqual(cmd('الغي حصة جودي محمود والغي حصة عمر إيهاب').actions.map((a: any) => a.lessonId),
  ['l0', 'l2'], 'two cancels');
assert.deepEqual(types(cmd('ضيف عمر إيهاب لمجموعة جودي محمود وسجل إنه دفع 200')),
  ['move_student', 'record_payment'], 'move+payment');
assert.deepEqual(types(cmd('الغي حصة جودي محمود')), ['cancel_lesson'], 'single unchanged');
console.log('ok multi-intent combos');

// 2) Attendance statements: local save_lesson_report card for
// today's started lesson; future/no-lesson refused plainly.
for (const [q, status] of [
  ['جودي محمود غابت النهاردة', 'absent'],
  ['سجل غياب جودي محمود النهاردة', 'absent'],
  ['علم على جودي محمود غايبة النهاردة', 'absent'],
  ['سجل إن جودي محمود غابت عن حصة النهاردة', 'absent'],
  ['جودي محمود حضرت النهاردة', 'present'],
  ['سجل حضور جودي محمود النهاردة', 'present'],
  ['جودي محمود جت متأخرة النهاردة', 'late'],
] as const) {
  const r = cmd(q);
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.lessonId, a.attendance?.s1]),
    [['save_lesson_report', 'l0', status]], q);
}
{
  const r = cmd('عمر إيهاب غاب عن حصة بكرة');
  assert.deepEqual(types(r), [], 'future lesson never marked');
  assert.ok(/لسه|ما بدأتش|مفيش حصة/.test(r?.reply || ''), r?.reply);
  const r2 = cmd('عمر إيهاب غاب النهاردة');
  assert.deepEqual(types(r2), [], 'no lesson today');
  assert.ok(/مفيش حصة/.test(r2?.reply || ''), r2?.reply);
}
console.log('ok attendance');

// 3) Amount forms + correction amount wins.
assert.equal(amountWordsInQuestion('جودي محمود دفعت تلاتة آلاف'), 3000);
assert.equal(amountWordsInQuestion('جودي محمود دفعت خمس آلاف'), 5000);
assert.equal(amountWordsInQuestion('جودي محمود دفعت تلات آلاف وخمسمية'), 3500);
assert.equal(amountWordsInQuestion('جودي محمود دفعت نص ألف'), 500);
assert.equal(amountWordsInQuestion('جودي محمود دفعت ربع ألف'), 250);
assert.equal(amountWordsInQuestion('جودي محمود دفعت ست مية'), 600);
assert.equal(amountWordsInQuestion('جودي محمود دفعت تلات مية'), 300);
assert.equal(amountWordsInQuestion('جودي محمود دفعت أربع مية وخمسين'), 450);
assert.equal(amountWordsInQuestion('جودي محمود دفعت ألفين إلا ربع'), 1750);
assert.equal(amountWordsInQuestion('جودي محمود دفعت ألف إلا ربع'), 750, 'guard round20');
assert.equal(amountWordsInQuestion('جودي محمود دفعت خمسمية إلا ربع'), 475);
assert.equal(cmd('جودي محمود دفعت ست مية').actions[0]?.amount, 600);
assert.equal(cmd('جودي محمود دفعت 300 لا قصدي 400').actions[0]?.amount, 400);
assert.equal(model('جودي محمود دفعت 300 لا قصدي 400',
  [{ type: 'record_payment', paymentId: 'p1', amount: 300, method: 'cash' }]).length, 0);
assert.equal(model('جودي محمود دفعت 300 لا قصدي 400',
  [{ type: 'record_payment', paymentId: 'p1', amount: 400, method: 'cash' }]).length, 1);
assert.deepEqual(cmd('هي دفعت 200 سجلها', [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }])
  .actions.map((a: any) => [a.type, a.amount]), [['record_payment', 200]], 'هي دفعت + سجلها');
console.log('ok amounts');

// 4) Portal status question executes (read-only op), local+model;
// strip residues; complete_lesson needs a complete verb.
assert.deepEqual(cmd('رابط متابعة جودي محمود شغال؟')?.actions?.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'status', 's1']]);
assert.equal(model('رابط متابعة جودي محمود شغال؟',
  [{ type: 'portal_link', op: 'status', studentId: 's1' }]).length, 1);
assert.equal(model('جودي محمود حضرت النهاردة',
  [{ type: 'complete_lesson', lessonId: 'l0' }]).length, 0, 'حضرت never completes');
const cur = 'https://portal.example.com/parent/CurrentToken1234';
const old = 'https://portal.example.com/parent/OldToken9999';
assert.equal(stripStalePortalLinkLines(`بوابة الطالب: ${old}\nالواجب 5`, cur), 'الواجب 5');
assert.equal(stripStalePortalLinkLines(`صفحة ولي الأمر: ${old}\nالواجب 5`, cur), 'الواجب 5');
assert.equal(stripStalePortalLinkLines(`Follow-up link: ${old}\nHW 5`, cur), 'HW 5');
console.log('ok portal status/strip');

// 5) Instant: count question counts, last-payment date not
// invented, mutation imperative never leaks a schedule answer.
{
  const ans = localInstantAnswer('جودي محمود غابت كام مرة؟', snap) || '';
  assert.ok(/0/.test(ans) && /غياب|غابت/.test(ans), ans);
}
// R48 supersedes the null pin: answer from data, but with paid=100
// and no dated record it must not claim no payment or invent a date.
assert.ok(/دفعت 100/.test(localInstantAnswer('امتى آخر مرة جودي محمود دفعت؟', snap) || '')
  && /تاريخ آخر دفعة مش باين/.test(localInstantAnswer('امتى آخر مرة جودي محمود دفعت؟', snap) || ''),
  'last-payment: paid total, no invented date');
assert.equal(localInstantAnswer('الغي أول حصة لجودي محمود', snap), null);
assert.equal(localInstantAnswer('امسح أول حصة', snap), null);
console.log('ok instant guards');

// 6) Negation alternative with متابعتها pronoun resolves.
{
  const r = cmd('متسجلش دفع جودي محمود، انسخ رابط متابعتها بس');
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.op, a.studentId]),
    [['portal_link', 'copy', 's1']], JSON.stringify(r));
}
console.log('ok negation pronoun');

console.log('review23Round21BoodyPortal: all ok');
