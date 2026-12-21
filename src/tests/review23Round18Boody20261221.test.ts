/**
 * Review23 ROUND18 — Boody + students/portal. NEW only, deduped
 * against rounds 1-17. Own file, NOT wired into package.json.
 * Ordinal lesson («تاني/تالت/آخر حصة», «اللي بعد الجاية»)
 * cancelled/rescheduled the NEXT lesson instead. Time range
 * («من 9 ل10 بليل») booked the END 22:00 with no duration, and
 * the correct model 21:00+60 was stripped. Split payment
 * («100 كاش و200 انستاباي») recorded 100 as instapay; two
 * students paying in one sentence was dead locally and the
 * second model payment was stripped («وعمر» clitic). Absolute
 * price («خلي سعر الحصة لجودي 175») dead, «خصم 50 جنيه» asked
 * «سعر جروب مين؟» despite the named student. Word money
 * ميتين/ربعمية/تلاتمية dead. «٤ حصص كل جمعة» asked the count.
 * Portal strip left a lone surrogate from 📎, بوابة المتابعة /
 * متابعة ولي الأمر / Portal labels, and «---\n---».
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18 10:00. Judy remaining 300, price 150,
// lessons Fri 25 Dec / 1 Jan / 8 Jan 21:15. Omar remaining 600.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200 },
  ],
  lessons: [
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'l1b', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2027-01-01', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'l1c', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2027-01-08', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-26', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 400, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Ordinal lesson targeting (cancel / reschedule / delete).
for (const [q, id] of [
  ['الغي تاني حصة لجودي محمود', 'l1b'],
  ['الغي تالت حصة لجودي محمود', 'l1c'],
  ['الغي الحصة التانية لجودي محمود', 'l1b'],
  ['الغي حصة جودي محمود اللي بعد الجاية', 'l1b'],
  ['الغي آخر حصة لجودي محمود', 'l1c'],
  ['الغي أول حصة لجودي محمود', 'l1'],
  ['امسح تاني حصة لجودي محمود', 'l1b'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.lessonId, id, q);
}
assert.equal(cmd('أجل تاني حصة لجودي محمود لبكرة').actions[0].lessonId, 'l1b');
assert.equal(cmd('الغي رابع حصة لجودي محمود')?.actions?.length, 0,
  'no 4th lesson: never cancel the next one instead');
assert.equal(model('الغي تاني حصة لجودي محمود',
  [{ type: 'cancel_lesson', lessonId: 'l1b', label: 'x' }]).length, 1, 'model 2nd survives');
assert.equal(model('الغي تاني حصة لجودي محمود',
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }]).length, 0, 'model next-lesson stripped');
assert.equal(model('الغي آخر حصة لجودي محمود',
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }]).length, 0, 'model last!=next stripped');
console.log('ok ordinal lesson');

// 2) Time range books start + duration, never the end.
for (const [q, time, dur] of [
  ['ضيف حصة لجودي محمود بكرة من 9 ل10 بليل', '21:00', 60],
  ['ضيف حصة لجودي محمود بكرة من 9 ونص ل11 بليل', '21:30', 90],
  ['ضيف حصة لجودي محمود بكرة من 9 ل10 ونص بليل', '21:00', 90],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'add_lesson', q);
  assert.equal(r.actions[0].time, time, q);
  assert.equal(r.actions[0].durationMinutes, dur, q);
}
assert.equal(model('ضيف حصة لجودي محمود بكرة من 9 ل10 بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00', durationMinutes: 60, label: 'x' }]).length, 1,
  'model range survives');
assert.equal(model('ضيف حصة لجودي محمود بكرة من 9 ل10 بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '22:00', label: 'x' }]).length, 0,
  'model end-as-start stripped');
console.log('ok time range');

// 3) Split payment: every part, its own method.
{
  const r = cmd('سجل إن جودي محمود دفعت 100 كاش و200 انستاباي');
  assert.deepEqual(r?.actions?.map((a: any) => [a.paymentId, a.amount, a.method]),
    [['p1', 100, 'cash'], ['p1', 200, 'instapay']]);
  const m = model('سجل إن جودي محمود دفعت 100 كاش و200 انستاباي', [
    { type: 'record_payment', paymentId: 'p1', amount: 100, method: 'cash', label: 'x' },
    { type: 'record_payment', paymentId: 'p1', amount: 200, method: 'instapay', label: 'x' },
  ]);
  assert.deepEqual(m.map((a: any) => [a.amount, a.method]),
    [[100, 'cash'], [200, 'instapay']], 'model split both kept, own methods');
}
console.log('ok split payment');

// 4) Two students paying in one sentence.
{
  const r = cmd('جودي محمود دفعت 150 وعمر إيهاب دفع 200');
  assert.deepEqual(r?.actions?.map((a: any) => [a.paymentId, a.amount]),
    [['p1', 150], ['p2', 200]]);
  const m = model('جودي محمود دفعت 150 وعمر إيهاب دفع 200', [
    { type: 'record_payment', paymentId: 'p1', amount: 150, method: 'cash', label: 'x' },
    { type: 'record_payment', paymentId: 'p2', amount: 200, method: 'cash', label: 'x' },
  ]);
  assert.deepEqual(m.map((a: any) => [a.paymentId, a.amount]),
    [['p1', 150], ['p2', 200]], 'model two-student both kept');
  // Swapped amounts are still invented for that student.
  assert.equal(model('جودي محمود دفعت 150 وعمر إيهاب دفع 200', [
    { type: 'record_payment', paymentId: 'p2', amount: 150, method: 'cash', label: 'x' },
  ]).length, 0, 'model swapped amount stripped');
}
console.log('ok two-student payment');

// 5) Absolute price + absolute discount.
for (const [q, price] of [
  ['خلي سعر الحصة لجودي محمود 175', 175],
  ['غير سعر حصة جودي محمود ل175', 175],
  ['اعمل خصم 50 جنيه على سعر حصة جودي محمود', 100],
  ['اعمل خصم 50 جنيه لجودي محمود', 100],
  ['خصم خمسين جنيه لجودي محمود', 100],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'update_group', q);
  assert.equal(r.actions[0].pricePerSession, price, q);
}
assert.equal(model('اعمل خصم 50 جنيه على سعر حصة جودي محمود',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 100, label: 'x' }]).length, 1,
  'model discount survives');
assert.equal(model('اعمل خصم 50 جنيه على سعر حصة جودي محمود',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 50, label: 'x' }]).length, 0,
  'model discount-as-price stripped');
console.log('ok absolute price / discount');

// 6) Word money variants + Arabic-Indic series count.
for (const [q, amount] of [
  ['سجل إن جودي محمود دفعت ميتين جنيه', 200],
  ['سجل إن جودي محمود دفعت ميتين وخمسين جنيه', 250],
  ['سجل إن جودي محمود دفعت تلاتمية جنيه', 300],
] as const) assert.equal(cmd(q)?.actions?.[0]?.amount, amount, q);
assert.equal(model('سجل إن جودي محمود دفعت ميتين جنيه',
  [{ type: 'record_payment', paymentId: 'p1', amount: 200, method: 'cash', label: 'x' }]).length, 1,
  'model ميتين survives');
{
  const r = cmd('ضيف ٤ حصص لجودي محمود كل جمعة 9 بليل');
  assert.equal(r?.actions?.length, 4, '٤ حصص is a count, not a question');
}
console.log('ok word money / arabic-indic count');

// 7) Portal strip residue.
const cur = 'https://x.example/#/parent/CurToken12345';
const old = 'https://x.example/#/parent/OldToken2345';
for (const t of [
  `📎 رابط المتابعة: ${old}\nالواجب 5`,
  `*بوابة المتابعة:* ${old} والواجب 5`,
  `متابعة ولي الأمر: ${old} والواجب 5`,
  `Portal: ${old} والواجب 5`,
]) assert.equal(stripStalePortalLinkLines(t, cur),
  t.includes('\n') ? 'الواجب 5' : 'والواجب 5', t);
assert.equal(stripStalePortalLinkLines(`---\nرابط المتابعة: ${old}\n---\nالواجب 5`, cur),
  '---\nالواجب 5', 'no doubled separator');
assert.equal(stripStalePortalLinkLines(`📎 رابط المتابعة: ${cur}\nالواجب 5`, cur),
  `📎 رابط المتابعة: ${cur}\nالواجب 5`, 'current link untouched');
console.log('ok portal residue');

console.log('review23Round18Boody: all ok');
