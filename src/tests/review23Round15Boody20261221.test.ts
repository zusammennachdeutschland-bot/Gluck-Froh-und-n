/**
 * Review23 ROUND15 — Boody + students/portal. NEW only, deduped
 * against rounds 1-14. Own file, NOT wired into package.json.
 * Relative amounts/times/prices were all dead locally AND stripped
 * as ungrounded from the model, although the base value is in the
 * snapshot: «دفعت الباقي / كل اللي عليها / نص المبلغ», «أخر/قدم
 * الحصة ساعة/نص ساعة/ربع ساعة/30 دقيقة», «زود/نقص سعر الحصة
 * 50 جنيه». Also: scrubPhones leaked two numbers joined by / or -
 * (one 22-digit run failed the phone-shape gate whole), portal
 * strip left «*رابط المتابعة:*» / markdown «رابط المتابعة]» /
 * leading «و» residue, and «في سنة سادسة» glued «في» to the new
 * student's name (round-14 fixed «في الصف 11» only).
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
  scrubPhones,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18, 10:00 local. Judy owes 200 of 300; her next
// lesson is Fri 2026-12-25 21:15; group pricePerSession 150.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' }],
  payments: [{ id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 300, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' }],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Relative payment amounts (remaining = 200).
for (const [q, amount] of [
  ['سجل إن جودي محمود دفعت الباقي', 200],
  ['سجل إن جودي محمود دفعت كل اللي عليها', 200],
  ['سجل إن جودي محمود دفعت نص المبلغ', 100],
  ['سجل إن جودي محمود دفعت ربع المبلغ', 50],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'record_payment', q);
  assert.equal(r.actions[0].amount, amount, q);
  assert.equal(r.actions[0].paymentId, 'p1', q);
}
assert.equal(model('جودي محمود دفعت الباقي',
  [{ type: 'record_payment', paymentId: 'p1', amount: 200, method: 'cash', label: 'x' }]).length, 1,
  'model الباقي = remaining survives');
assert.equal(model('جودي محمود دفعت نص المبلغ',
  [{ type: 'record_payment', paymentId: 'p1', amount: 100, method: 'cash', label: 'x' }]).length, 1,
  'model نص المبلغ survives');
assert.equal(model('جودي محمود دفعت الباقي',
  [{ type: 'record_payment', paymentId: 'p1', amount: 150, method: 'cash', label: 'x' }]).length, 0,
  'model wrong الباقي amount still stripped');
console.log('ok relative payment amounts');

// 2) Relative lesson shift (21:15 base, same date).
for (const [q, time] of [
  ['أخر حصة جودي محمود ساعة', '22:15'],
  ['أخر حصة جودي محمود نص ساعة', '21:45'],
  ['قدم حصة جودي محمود ربع ساعة', '21:00'],
  ['قدم حصة جودي محمود 30 دقيقة', '20:45'],
  ['أخر حصة جودي محمود ساعتين', '23:15'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'reschedule_lesson', q);
  assert.equal(r.actions[0].date, '2026-12-25', q);
  assert.equal(r.actions[0].time, time, q);
}
assert.equal(model('قدم حصة جودي محمود نص ساعة',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-25', time: '20:45', label: 'x' }]).length, 1,
  'model shifted time survives');
assert.equal(model('قدم حصة جودي محمود نص ساعة',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-25', time: '19:00', label: 'x' }]).length, 0,
  'model wrong shift still stripped');
console.log('ok relative lesson shift');

// 3) Relative group price (150 base).
for (const [q, price] of [
  ['زود سعر حصة مجموعة جودي محمود 50 جنيه', 200],
  ['نقص سعر حصة مجموعة جودي محمود 50 جنيه', 100],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'update_group', q);
  assert.equal(r.actions[0].pricePerSession, price, q);
}
assert.equal(model('زود سعر حصة مجموعة جودي محمود 50 جنيه',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 200, label: 'x' }]).length, 1,
  'model relative price survives');
assert.equal(model('زود سعر حصة مجموعة جودي محمود 50 جنيه',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 250, label: 'x' }]).length, 0,
  'model wrong relative price still stripped');
console.log('ok relative group price');

// 4) Two numbers joined by a separator both scrub.
assert.equal(scrubPhones('واتساب 01001234567/01112345678'), 'واتساب [رقم محجوب]/[رقم محجوب]');
assert.equal(scrubPhones('01001234567-01112345678'), '[رقم محجوب]-[رقم محجوب]');
assert.equal(scrubPhones('0100 1234567 0111 2345678'), '[رقم محجوب] [رقم محجوب]');
assert.equal(scrubPhones('الحصة 25.12.2026 الساعة 9'), 'الحصة 25.12.2026 الساعة 9', 'date untouched');
console.log('ok scrubPhones joined numbers');

// 5) Portal strip residue: WhatsApp bold label, markdown link,
// two stale links leaving a leading conjunction.
const cur = 'https://x.example/#/parent/CurToken2345';
assert.equal(stripStalePortalLinkLines(
  '*رابط المتابعة:* https://x.example/#/parent/OldToken2345', cur), '');
assert.equal(stripStalePortalLinkLines(
  '[رابط المتابعة](https://x.example/#/parent/OldToken2345) والواجب صفحة 5', cur),
  'والواجب صفحة 5');
assert.equal(stripStalePortalLinkLines(
  'https://x.example/#/parent/OldToken2345 و https://x.example/#/parent/OldToken9999 والواجب صفحة 5', cur),
  'والواجب صفحة 5');
console.log('ok portal strip residue');

// 6) «في سنة سادسة» is a grade, not part of the name.
{
  const r = cmd('ضيف طالب جديد اسمه كريم سامي في سنة سادسة');
  assert.equal(r?.pending?.slots?.name, 'كريم سامي');
  assert.equal(r?.pending?.slots?.grade, 'Grade 6');
}
console.log('ok add-student في سنة');
console.log('review23Round15Boody: all ok');
