/**
 * Review23 ROUND20 — Boody + students/portal. NEW only, deduped
 * against rounds 1-19. Own file, NOT wired into package.json.
 * Multi-intent lesson+payment in one message was half-executed
 * locally (cancel asked «الساعة كام؟», payment dropped silently)
 * although the model validator accepts both actions. Amounts:
 * «ألف ونص» read 1000, «300 إلا خمسين» recorded 300 (model 250
 * stripped), «دفعت -300» recorded +300, «دفعت صفر» was swallowed
 * by the instant due answer. «ضيف/انقل عمر إيهاب لمجموعة جودي
 * محمود» asked «لجروب مين؟» / dead although both names were said.
 * «هات/جيب رابط متابعة…» dead locally AND model-stripped.
 * «سجل دفع جودي 300 وعمر 200» asked «تقصد مين فيهم؟» despite two
 * full distinct names. Instant swallowed «غابت عن حصة النهاردة»
 * as a schedule answer; «مين اللي لسه مدفعش؟» had no instant
 * answer. Add-lesson for an archived student asked «حصة مين؟»
 * instead of refusing. Portal strip left رابط بوابة أولياء
 * الأمور:/صفحة الطالب:/بوابة الأهل:/Link:/من هنا: residues and
 * an orphan «تابع من هنا 👇» label line.
 */
import assert from 'node:assert/strict';
import {
  amountWordsInQuestion, buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18 10:00. Judy remaining 2000, Omar 600.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male' },
    { id: 's3', name: 'Old Kid', nameAr: 'ولد قديم', groupId: 'g3', gender: 'male', status: 'archived' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200 },
    { id: 'g3', name: 'Old Kid', schedules: [{ day: 'Sunday', time: '10:00' }], pricePerSession: 100, status: 'archived' },
  ],
  lessons: [
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];
const types = (r: any) => (r?.actions || []).map((a: any) => a.type);

// 1) Multi-intent: both halves execute, in the order said.
assert.deepEqual(types(cmd('الغي حصة جودي محمود وسجل إنها دفعت 300')),
  ['cancel_lesson', 'record_payment']);
assert.deepEqual(types(cmd('سجل إن جودي محمود دفعت 300 والغي حصتها')),
  ['record_payment', 'cancel_lesson']);
assert.deepEqual(types(cmd('أجل حصة جودي محمود لبكرة 9 بليل وسجل إنها دفعت 300')),
  ['reschedule_lesson', 'record_payment']);
assert.deepEqual(types(cmd('الغي حصة جودي محمود')), ['cancel_lesson'], 'single intent unchanged');
console.log('ok multi-intent');

// 2) Amount forms: ألف ونص / إلا subtraction, local + model.
assert.equal(amountWordsInQuestion('جودي محمود دفعت ألف ونص'), 1500);
assert.equal(amountWordsInQuestion('جودي محمود دفعت ألف وربع'), 1250);
assert.equal(amountWordsInQuestion('جودي محمود دفعت مية ونص'), 150);
assert.equal(amountWordsInQuestion('جودي محمود دفعت 300 إلا خمسين'), 250);
assert.equal(amountWordsInQuestion('جودي محمود دفعت خمسمية إلا خمسين'), 450);
assert.equal(amountWordsInQuestion('جودي محمود دفعت ألف إلا ربع'), 750);
assert.equal(amountWordsInQuestion('جودي محمود دفعت مية وخمسين جنيه'), 150, 'guard');
assert.notEqual(amountWordsInQuestion('جودي محمود دفعت 300 الساعة عشرة إلا ربع'), 7.5, 'clock إلا is not money');
assert.equal(cmd('جودي محمود دفعت 300 الساعة عشرة إلا ربع').actions[0]?.amount, 300);
assert.equal(cmd('جودي محمود دفعت 300 إلا خمسين جنيه').actions[0]?.amount, 250);
assert.equal(cmd('جودي محمود دفعت ألف ونص').actions[0]?.amount, 1500);
assert.equal(model('جودي محمود دفعت 300 إلا خمسين',
  [{ type: 'record_payment', paymentId: 'p1', amount: 250, method: 'cash' }]).length, 1);
assert.equal(model('جودي محمود دفعت ألف ونص',
  [{ type: 'record_payment', paymentId: 'p1', amount: 1500, method: 'cash' }]).length, 1);
// Negative / zero never record a positive payment.
assert.deepEqual(types(cmd('جودي محمود دفعت -300')), []);
assert.deepEqual(types(cmd('جودي محمود دفعت صفر')), []);
assert.equal(localInstantAnswer('جودي محمود دفعت صفر', snap), null);
console.log('ok amounts');

// 3) Move an existing student to a named group.
for (const q of [
  'ضيف عمر إيهاب لمجموعة جودي محمود',
  'انقل عمر إيهاب لمجموعة جودي محمود',
  'حط عمر إيهاب في مجموعة جودي محمود',
  'ضيف عمر إيهاب لجروب جودي محمود',
]) {
  const r = cmd(q);
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId, a.groupId]),
    [['move_student', 's2', 'g1']], q);
}
assert.deepEqual(types(cmd('ضيف جودي محمود لمجموعة جودي محمود')), [], 'already in group');
// New-student add still works (name is not an existing student).
assert.deepEqual(types(cmd('ضيف طالب جديد اسمه كريم سامي لمجموعة جودي محمود')), ['add_student']);
console.log('ok move student');

// 4) هات/جيب رابط = portal copy, local + model; never in chat.
for (const q of ['هات رابط متابعة جودي محمود', 'جيب لينك بوابة جودي محمود']) {
  const r = cmd(q);
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.op, a.studentId]),
    [['portal_link', 'copy', 's1']], q);
  assert.ok(!/https?:\/\//.test(r.reply), q);
}
assert.equal(model('هات رابط متابعة جودي محمود',
  [{ type: 'portal_link', op: 'copy', studentId: 's1' }]).length, 1);
console.log('ok portal هات');

// 5) Two full names + amounts under one سجل دفع: no ambiguity ask.
{
  const r = cmd('سجل دفع جودي محمود 300 وعمر إيهاب 200');
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.paymentId, a.amount]),
    [['record_payment', 'p1', 300], ['record_payment', 'p2', 200]]);
}
console.log('ok two-student سجل دفع');

// 6) Instant: absence statement not swallowed; اللي مدفعش answers.
assert.equal(localInstantAnswer('جودي محمود غابت عن حصة النهاردة', snap), null);
assert.equal(localInstantAnswer('جودي محمود حضرت حصة النهاردة', snap), null);
{
  const ans = localInstantAnswer('مين اللي لسه مدفعش؟', snap) || '';
  assert.ok(ans.includes('جودي محمود') && ans.includes('عمر إيهاب'), ans);
}
console.log('ok instant guards');

// 7) Archived student: add-lesson refuses as archived, no card.
{
  const r = cmd('اعمل حصة لولد قديم بكرة الساعة 9 بليل');
  assert.deepEqual(types(r), []);
  assert.ok(/مؤرشف/.test(r?.reply || ''), r?.reply);
}
console.log('ok archived guard');

// 8) Portal strip residues.
const cur = 'https://portal.example.com/parent/CurrentToken1234';
const old = 'https://portal.example.com/parent/OldToken9999';
assert.equal(stripStalePortalLinkLines(`رابط بوابة أولياء الأمور: ${old}\nالواجب صفحة 5`, cur), 'الواجب صفحة 5');
assert.equal(stripStalePortalLinkLines(`صفحة الطالب: ${old}`, cur), '');
assert.equal(stripStalePortalLinkLines(`بوابة الأهل: ${old}`, cur), '');
assert.equal(stripStalePortalLinkLines(`Parent Portal Link: ${old}`, cur), '');
assert.equal(stripStalePortalLinkLines(`المتابعة من هنا: ${old}`, cur), '');
assert.equal(stripStalePortalLinkLines(`تابع من هنا 👇\n${old}\nالواجب صفحة 5`, cur), 'الواجب صفحة 5');
console.log('ok portal strip');

console.log('review23Round20BoodyPortal: all ok');
