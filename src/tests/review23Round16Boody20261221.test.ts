/**
 * Review23 ROUND16 — Boody + students/portal. NEW only, deduped
 * against rounds 1-15. Own file, NOT wired into package.json.
 * Percent/fraction money was wrong or dead: «دفعت 50% من المبلغ»
 * recorded 50 EGP (the percent number itself), «تلت/تلتين/خمس
 * المبلغ» asked «دفع كام؟», and a correct model amount was
 * stripped. Same for price: «زود السعر 10% / خصم 20%» dead,
 * while «زود حصة بكرة 9 بليل» bumped the PRICE to 159 (حصه alone
 * counted as price context, the clock hour as the delta).
 * Relative DATE shift of an existing lesson («أخرها يوم/يومين»,
 * «قدمها يوم», «أجلها أسبوع», «لليوم اللي بعده») was dead/asked
 * although round-15 did the time shift. Add-student name stops:
 * «عنده 12 سنة» / «من مدرسة الألسن» lost the name entirely,
 * «رقمه 0100…» glued رقمه onto it, grade+«رقم مامتها» lost it.
 * «تسعة بالظبط بليل» had no clock. Portal strip left «<>»,
 * a «رابط المتابعة👇» label line, and a leading «|».
 * Named partial, NOT fixed: «أول/آخر الأسبوع / الويك إند» still
 * books today — which weekday that is needs Abdo's convention.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
  parseWeekdayClock,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18, 10:00 local. Judy remaining 300 (400-100);
// next lesson Fri 2026-12-25 21:15; group pricePerSession 150.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' }],
  payments: [{ id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 400, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' }],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Percent / fraction payment against the real remaining (300).
for (const [q, amount] of [
  ['سجل إن جودي محمود دفعت 50% من المبلغ', 150],
  ['سجل إن جودي محمود دفعت ٥٠٪ من اللي عليها', 150],
  ['سجل إن جودي محمود دفعت تلت المبلغ', 100],
  ['سجل إن جودي محمود دفعت تلتين المبلغ', 200],
  ['سجل إن جودي محمود دفعت خمس المبلغ', 60],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'record_payment', q);
  assert.equal(r.actions[0].amount, amount, q);
}
assert.equal(cmd('سجل إن جودي محمود دفعت 50 جنيه').actions[0].amount, 50,
  'explicit 50 جنيه stays 50');
assert.equal(cmd('سجل إن جودي محمود دفعت 150% من المبلغ')?.actions?.length, 0,
  'percent over 100 asks, never records the percent number');
assert.equal(model('جودي محمود دفعت 50% من المبلغ',
  [{ type: 'record_payment', paymentId: 'p1', amount: 150, method: 'cash', label: 'x' }]).length, 1,
  'model 50% amount survives');
assert.equal(model('جودي محمود دفعت 50% من المبلغ',
  [{ type: 'record_payment', paymentId: 'p1', amount: 50, method: 'cash', label: 'x' }]).length, 0,
  'model percent-number-as-EGP stripped');
assert.equal(model('جودي محمود دفعت تلت المبلغ',
  [{ type: 'record_payment', paymentId: 'p1', amount: 100, method: 'cash', label: 'x' }]).length, 1,
  'model تلت amount survives');
console.log('ok percent/fraction payment');

// 2) Relative DATE shift of the existing lesson (2026-12-25).
for (const [q, date] of [
  ['أخر حصة جودي محمود يوم', '2026-12-26'],
  ['أخر حصة جودي محمود يومين', '2026-12-27'],
  ['قدم حصة جودي محمود يوم', '2026-12-24'],
  ['أجل حصة جودي محمود أسبوع', '2027-01-01'],
  ['أجل حصة جودي محمود لليوم اللي بعده', '2026-12-26'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'reschedule_lesson', q);
  assert.equal(r.actions[0].date, date, q);
  assert.equal(r.actions[0].time, '21:15', q);
}
assert.equal(cmd('أجل حصة جودي محمود لبكرة').actions[0].date, '2026-12-19',
  'absolute لبكرة still tomorrow');
assert.equal(cmd('أخر حصة جودي محمود ساعة').actions[0].time, '22:15',
  'round-15 time shift untouched');
assert.equal(model('أخر حصة جودي محمود يوم',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-26', time: '21:15', label: 'x' }]).length, 1,
  'model +1 day survives');
assert.equal(model('أخر حصة جودي محمود يوم',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2027-01-01', time: '21:15', label: 'x' }]).length, 0,
  'model wrong shift stripped');
console.log('ok relative date shift');

// 3) Percent price / discount; «زود حصة» is never a price.
for (const [q, price] of [
  ['زود سعر حصة مجموعة جودي محمود 10%', 165],
  ['زود سعر حصة مجموعة جودي محمود عشرة في المية', 165],
  ['اعمل خصم 20% على سعر حصة مجموعة جودي محمود', 120],
  ['نقص سعر حصة مجموعة جودي محمود الربع', 112.5],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'update_group', q);
  assert.equal(r.actions[0].pricePerSession, price, q);
}
assert.notEqual(cmd('زود حصة لجودي محمود بكرة 9 بليل')?.actions?.[0]?.type, 'update_group',
  'زود حصة + clock hour is not a price bump');
assert.notEqual(cmd('زود وقت حصة جودي محمود 30 دقيقة')?.actions?.[0]?.type, 'update_group',
  'زود وقت حصة is not a price bump');
assert.equal(model('زود سعر حصة مجموعة جودي محمود 10%',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 165, label: 'x' }]).length, 1,
  'model percent price survives');
assert.equal(model('زود حصة لجودي محمود بكرة 9 بليل',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 159, label: 'x' }]).length, 0,
  'model price bump from a lesson request stripped');
console.log('ok percent price + زود حصة guard');

// 4) Add-student name stops at age / phone-owner / school.
{
  const r = cmd('ضيف طالب جديد اسمه كريم سامي عنده 12 سنة');
  assert.equal(r?.pending?.slots?.name, 'كريم سامي');
}
{
  const r = cmd('ضيف طالب جديد اسمه كريم سامي رقمه 01001234567');
  assert.equal(r?.pending?.slots?.name, 'كريم سامي');
  assert.equal(r?.pending?.slots?.parentPhone, '01001234567');
}
{
  const r = cmd('ضيف طالبة جديدة اسمها نور سامي في خامسة ابتدائي رقم مامتها 01001234567');
  assert.equal(r?.pending?.slots?.name, 'نور سامي');
  assert.equal(r?.pending?.slots?.grade, 'Grade 5');
  assert.equal(r?.pending?.slots?.parentPhone, '01001234567');
}
{
  const r = cmd('ضيف طالب جديد اسمه كريم سامي من مدرسة الألسن');
  assert.equal(r?.pending?.slots?.name, 'كريم سامي');
}
console.log('ok add-student name stops');

// 5) «بالظبط» clock.
assert.equal(parseWeekdayClock('تسعة بالظبط بليل').time, '21:00');
assert.equal(parseWeekdayClock('9 بالظبط بليل').time, '21:00');
assert.equal(parseWeekdayClock('الساعة تسعة بالظبط').time, '09:00');
assert.equal(parseWeekdayClock('بالظبط').time, undefined);
{
  const r = cmd('اعمل حصة لجودي محمود بكرة تسعة بالظبط بليل');
  assert.equal(r?.actions?.[0]?.type, 'add_lesson');
  assert.equal(r.actions[0].date, '2026-12-19');
  assert.equal(r.actions[0].time, '21:00');
}
assert.equal(model('اعمل حصة لجودي محمود بكرة تسعة بالظبط بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00', label: 'x' }]).length, 1,
  'model بالظبط lesson survives');
console.log('ok بالظبط clock');

// 6) Portal strip residue: angle brackets, label line, pipe.
const cur = 'https://x.example/#/parent/CurToken2345';
assert.equal(stripStalePortalLinkLines(
  '<https://x.example/#/parent/OldToken2345> والواجب صفحة 5', cur), 'والواجب صفحة 5');
assert.equal(stripStalePortalLinkLines(
  'رابط المتابعة👇\nhttps://x.example/#/parent/OldToken2345\nوالواجب صفحة 5', cur),
  'والواجب صفحة 5');
assert.equal(stripStalePortalLinkLines(
  'رابط المتابعة https://x.example/#/parent/OldToken2345 | الواجب صفحة 5', cur),
  'الواجب صفحة 5');
assert.equal(stripStalePortalLinkLines(
  `رابط المتابعة👇\n${cur}\nوالواجب صفحة 5`, cur),
  `رابط المتابعة👇\n${cur}\nوالواجب صفحة 5`, 'current link + its label untouched');
console.log('ok portal strip residue');

console.log('review23Round16Boody: all ok');
