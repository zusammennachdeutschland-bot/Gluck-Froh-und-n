/**
 * Review23 ROUND17 — Boody + students/portal. NEW only, deduped
 * against rounds 1-16. Own file, NOT wired into package.json.
 * Compound relative shift dropped its fraction tail («ساعة وربع»
 * = +60 not +75, «ساعة إلا ربع» قدم = -60, «ساعتين إلا ربع» =
 * +120) and «يوم وساعة» was dead. Changing an EXISTING lesson's
 * duration («زود مدة…نص ساعة / خليها ساعة ونص / قصرها ربع»)
 * was dead everywhere. «دفعت 3 مرات 100» recorded 3 EGP.
 * «خلي السعر ضعفها/نصه» dead. «أول جمعة في يناير / آخر جمعة
 * في الشهر» silently booked TODAY. Add-student sibling/same-
 * group tails («أخو جودي محمود», «في نفس مجموعة جودي») lost
 * the new name whole. «حصتين بكرة وبعده» / «4 حصص كل جمعة»
 * dead, bare «كل جمعة» silently booked ONE lesson today.
 * Portal strip left 👉👈👆🔗, «**رابط المتابعة**» label line,
 * leading «-», «- -», بوابة ولي الأمر / لينك المتابعة labels.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18 10:00. Judy remaining 300; next lesson
// Fri 2026-12-25 21:15 dur 60; group pricePerSession 150.
const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' }],
  groups: [{ id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 }],
  payments: [{ id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 400, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' }],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Compound relative shift: fraction tail counts.
for (const [q, date, time] of [
  ['أخر حصة جودي محمود ساعة وربع', '2026-12-25', '22:30'],
  ['قدم حصة جودي محمود ساعة إلا ربع', '2026-12-25', '20:30'],
  ['أخر حصة جودي محمود ساعتين إلا ربع', '2026-12-25', '23:00'],
  ['أخر حصة جودي محمود ساعة ونص', '2026-12-25', '22:45'],
  ['أجل حصة جودي محمود يوم وساعة', '2026-12-26', '22:15'],
  ['أجل حصة جودي محمود يومين ونص ساعة', '2026-12-27', '21:45'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'reschedule_lesson', q);
  assert.equal(r.actions[0].date, date, q);
  assert.equal(r.actions[0].time, time, q);
}
assert.equal(model('أخر حصة جودي محمود ساعة وربع',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-25', time: '22:30', label: 'x' }]).length, 1,
  'model +75 survives');
assert.equal(model('أخر حصة جودي محمود ساعة وربع',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-25', time: '22:15', label: 'x' }]).length, 0,
  'model +60 (dropped tail) stripped');
assert.equal(model('أجل حصة جودي محمود يوم وساعة',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-26', time: '22:15', label: 'x' }]).length, 1,
  'model day+hour survives');
console.log('ok compound shift');

// 2) Existing-lesson duration change (relative + absolute).
for (const [q, dur] of [
  ['زود مدة حصة جودي محمود نص ساعة', 90],
  ['طول حصة جودي محمود 15 دقيقة', 75],
  ['قصر حصة جودي محمود ربع ساعة', 45],
  ['خلي حصة جودي محمود ساعة ونص', 90],
  ['خلي مدة حصة جودي محمود 45 دقيقة', 45],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'reschedule_lesson', q);
  assert.equal(r.actions[0].durationMinutes, dur, q);
  assert.equal(r.actions[0].date, '2026-12-25', q);
  assert.equal(r.actions[0].time, '21:15', q);
}
assert.equal(model('زود مدة حصة جودي محمود نص ساعة',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-25', time: '21:15', durationMinutes: 90, label: 'x' }]).length, 1,
  'model duration survives');
assert.equal(model('زود مدة حصة جودي محمود نص ساعة',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-25', time: '21:15', durationMinutes: 120, label: 'x' }]).length, 0,
  'model invented duration stripped');
{ // executor must actually write the new duration (lesson + Zoom)
  const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
  assert.ok(/updateLesson\(a\.lessonId,\{date:a\.date,time:a\.time,\.\.\.\(a\.durationMinutes/.test(view),
    'executor writes durationMinutes');
  assert.ok(/durationMinutes:a\.durationMinutes\|\|before\.durationMinutes/.test(view),
    'Zoom patch uses new duration');
}
console.log('ok lesson duration change');

// 3) Payment multiplier + price multiple.
assert.equal(cmd('سجل إن جودي محمود دفعت 3 مرات 100').actions[0].amount, 300);
assert.equal(cmd('سجل إن جودي محمود دفعت 100 مرتين').actions[0].amount, 200);
assert.equal(model('سجل إن جودي محمود دفعت 3 مرات 100',
  [{ type: 'record_payment', paymentId: 'p1', amount: 300, method: 'cash', label: 'x' }]).length, 1,
  'model 3x100 survives');
assert.equal(model('سجل إن جودي محمود دفعت 3 مرات 100',
  [{ type: 'record_payment', paymentId: 'p1', amount: 3, method: 'cash', label: 'x' }]).length, 0,
  'model count-as-EGP stripped');
for (const [q, price] of [
  ['خلي سعر حصة مجموعة جودي محمود ضعفها', 300],
  ['خلي سعر حصة مجموعة جودي محمود نصه', 75],
  ['خلي سعر حصة مجموعة جودي محمود الضعف', 300],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'update_group', q);
  assert.equal(r.actions[0].pricePerSession, price, q);
}
assert.equal(model('خلي سعر حصة مجموعة جودي محمود ضعفها',
  [{ type: 'update_group', groupId: 'g1', pricePerSession: 300, label: 'x' }]).length, 1,
  'model double price survives');
console.log('ok multiplier money');

// 4) أول/آخر weekday في month — never today.
for (const [q, date] of [
  ['ضيف حصة لجودي محمود أول جمعة في يناير 9 بليل', '2027-01-01'],
  ['ضيف حصة لجودي محمود آخر جمعة في الشهر 9 بليل', '2026-12-25'],
  ['ضيف حصة لجودي محمود أول سبت في الشهر الجاي 9 بليل', '2027-01-02'],
  ['ضيف حصة لجودي محمود آخر خميس في ديسمبر 9 بليل', '2026-12-31'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'add_lesson', q);
  assert.equal(r.actions[0].date, date, q);
}
assert.equal(model('ضيف حصة لجودي محمود أول جمعة في يناير 9 بليل',
  [{ type: 'add_lesson', groupId: 'g1', date: '2027-01-01', time: '21:00', label: 'x' }]).length, 1,
  'model first-Friday survives');
console.log('ok nth weekday of month');

// 5) Add-student sibling / same-group tails keep the new name.
for (const [q, name] of [
  ['ضيف طالب جديد اسمه كريم سامي أخو جودي محمود', 'كريم سامي'],
  ['ضيف طالبة جديدة اسمها سارة سامي في نفس مجموعة جودي محمود', 'سارة سامي'],
  ['ضيف طالب جديد اسمه كريم سامي أخوها جودي محمود', 'كريم سامي'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.[0]?.type, 'add_student', q);
  assert.equal(r.actions[0].name, name, q);
  assert.equal(r.actions[0].groupId, 'g1', q);
}
console.log('ok sibling add-student');

// 6) Multiple lessons: explicit pair + weekly series; bare
// «كل جمعة» asks how many instead of booking one today.
{
  const r = cmd('ضيف حصتين لجودي محمود بكرة وبعده 9 بليل');
  assert.deepEqual(r?.actions?.map((a: any) => a.date), ['2026-12-19', '2026-12-20']);
  assert.ok(r.actions.every((a: any) => a.type === 'add_lesson' && a.time === '21:00'));
}
{
  const r = cmd('ضيف 4 حصص لجودي محمود كل جمعة 9 بليل');
  assert.deepEqual(r?.actions?.map((a: any) => a.date),
    ['2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08']);
}
{
  const r = cmd('ضيف حصة لجودي محمود كل جمعة 9 بليل');
  assert.equal(r?.actions?.length, 0, 'bare كل جمعة never books one today');
  assert.ok(/كام|عدد/.test(r?.reply || ''), r?.reply);
}
assert.equal(model('ضيف حصتين لجودي محمود بكرة وبعده 9 بليل', [
  { type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00', label: 'x' },
  { type: 'add_lesson', groupId: 'g1', date: '2026-12-20', time: '21:00', label: 'x' },
]).length, 2, 'model pair survives');
console.log('ok multiple lessons');

// 7) Portal strip residue.
const cur = 'https://x.example/#/parent/CurToken12345';
const old = 'https://x.example/#/parent/OldToken2345';
for (const t of [
  `رابط المتابعة 👉 ${old} والواجب 5`,
  `👈 ${old} رابط المتابعة والواجب 5`,
  `${old} 👆 رابط المتابعة والواجب 5`,
  `رابط المتابعة 🔗 ${old} والواجب 5`,
  `بوابة ولي الأمر: ${old} والواجب 5`,
  `لينك المتابعة: ${old} والواجب 5`,
  `رابط المتابعة - ${old} - الواجب 5`,
]) assert.equal(stripStalePortalLinkLines(t, cur), t.includes('- الواجب') ? 'الواجب 5' : 'والواجب 5', t);
assert.equal(stripStalePortalLinkLines(`**رابط المتابعة**\n${old}\nالواجب 5`, cur), 'الواجب 5');
assert.equal(stripStalePortalLinkLines(`- رابط المتابعة: ${old}\nالواجب 5`, cur), 'الواجب 5');
assert.equal(stripStalePortalLinkLines(`رابط المتابعة 👉 ${cur} والواجب 5`, cur),
  `رابط المتابعة 👉 ${cur} والواجب 5`, 'current link untouched');
console.log('ok portal residue');

console.log('review23Round17Boody: all ok');
