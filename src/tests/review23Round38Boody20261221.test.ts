/**
 * Review23 ROUND38 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-37. Leads probed: amount+date correction together,
 * «كل حصصها ما عدا الجاية», «اعفي الكل ما عدا هي وهو»,
 * exclusion/pronoun/correction variants. Found: bulk-all exempt
 * NULL / inverted (only the excluded carded), bulk archive/delete
 * ما عدا هي وهو carded EVERYONE incl. excluded, ما عدا two named
 * excluded only the first; كل حصص X cancel asked the day, exempt
 * NULL, delete included the excluded الجاية; exclusion tail
 * ignored by attendance/payment/portal (excluded marked/paid/
 * sent the link), trio ما عدا two asked who, حصتهم ما عدا هي وهو
 * cancelled BOTH excluded; correction: أجل لبعد بكرة قصدي بكرة
 * kept بعد بكرة, ما دفعتش قصدي دفعت refused, لا أجلها claimed no
 * next lesson, سجل 200 قصدي/لا 300 NULL, الغي حصتها قصدي حصته
 * hit his STARTED today lesson. Model guards mirrored the holes.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round38Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', parentPhone: '01001234567' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6', parentPhone: '01001112222' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-21', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l7', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l8', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-22', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh2', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-24', time: '17:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p3', studentId: 's3', groupId: 'g3', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[], h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q, { history: h } as any).actions as any[];
const ids = (r: any) => (r?.actions || []).map((a: any) => a.lessonId).sort();
const sids = (r: any) => (r?.actions || []).map((a: any) => a.studentId).sort();
const histBoth = [
  { role: 'user', text: 'جودي محمود وعمر إيهاب عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وعمر إيهاب حصته الجاية بكرة.' },
];
const histOne = [
  { role: 'user', text: 'جودي محمود عندها حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة.' },
];

// 1) «اعفي الكل ما عدا هي وهو»: only the third student cards;
// plain bulk exempt/cancel execute (carded), never NULL/ask-who;
// exclusion BEFORE «من حصتهم الجاية» never inverts.
{
  assert.deepEqual(ids(cmd('اعفي الكل ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي كل الطلاب ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل ما عدا هي', histBoth)), ['l2', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الكل ما عدا هو', histBoth)), ['l4', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الكل')), ['l2', 'l4', 'lh']);
  assert.deepEqual(ids(cmd('اعفي كل الطلاب من حصتهم الجاية')), ['l2', 'l4', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الكل من حصتهم الجاية ما عدا جودي محمود')), ['l2', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الكل ما عدا جودي محمود وعمر إيهاب')), ['lh']);
  assert.deepEqual(ids(cmd('اعفي كل الطلاب ما عدا جودي حسام من حصتهم الجاية')), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('الغي حصص الكل الجاية ما عدا جودي حسام')), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('الغي حصص الكل الجاية ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل ما عدا الاتنين', histBoth)), ['lh']);
  assert.equal(cmd('اعفي الكل ما عدا هي وهو', histBoth).actions[0].type, 'exempt_lesson');
  // Unresolvable pronoun exclusion asks — never cards everyone.
  const ask = cmd('اعفي الكل ما عدا هي وهو');
  assert.equal(ask.actions.length, 0, JSON.stringify(ask));
  // Model guard: excluded هي وهو stripped, third kept.
  assert.deepEqual(model('اعفي الكل ما عدا هي وهو', [
    { type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
    { type: 'exempt_lesson', lessonId: 'l2', label: 'x' },
    { type: 'exempt_lesson', lessonId: 'lh', label: 'x' }], histBoth)
    .map((a: any) => a.lessonId), ['lh']);
}
console.log('ok bulk-all exempt/cancel + exclusion');

// 2) Bulk archive/delete exclusion: pronouns + two named — the
// excluded are NEVER carded (it archived/deleted everyone).
{
  assert.deepEqual(sids(cmd('أرشف كل الطلاب ما عدا هي وهو', histBoth)), ['s3']);
  assert.deepEqual(sids(cmd('أرشف كل الطلاب ما عدا جودي محمود وعمر إيهاب')), ['s3']);
  assert.deepEqual(sids(cmd('امسح كل الطلاب ما عدا هي', histBoth)), ['s2', 's3']);
  assert.deepEqual(sids(cmd('أرشف كل الطلاب ما عدا جودي محمود')), ['s2', 's3']);
  const ask = cmd('أرشف كل الطلاب ما عدا هي وهو');
  assert.equal(ask.actions.length, 0, JSON.stringify(ask));
  assert.deepEqual(model('أرشف كل الطلاب ما عدا هي وهو', [
    { type: 'archive_student', studentId: 's1', label: 'x' },
    { type: 'archive_student', studentId: 's2', label: 'x' },
    { type: 'archive_student', studentId: 's3', label: 'x' }], histBoth)
    .map((a: any) => a.studentId), ['s3']);
}
console.log('ok bulk archive/delete exclusion');

// 3) «كل حصصها ما عدا الجاية»: cancel/exempt/delete card her
// future lessons EXCEPT the next (delete included it; cancel
// asked the day; exempt NULL). Plain كل حصص X too.
{
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود ما عدا الجاية')), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('الغي كل حصصها ما عدا الجاية', histOne)), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود من كل حصصها ما عدا الجاية')), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('اعفيها من كل حصصها ما عدا الجاية', histOne)), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('امسح كل حصص جودي محمود ما عدا الجاية')), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('الغي حصص جودي محمود كلها ما عدا الجاية')), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود ما عدا اللي بعد الجاية')), ['l4', 'l7']);
  assert.deepEqual(ids(cmd('الغي كل حصص عمر إيهاب إلا الجاية')), ['l8']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود')), ['l4', 'l6', 'l7']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود من كل حصصها')), ['l4', 'l6', 'l7']);
  assert.equal(cmd('اعفي جودي محمود من كل حصصها ما عدا الجاية').actions[0].type, 'exempt_lesson');
  assert.equal(cmd('امسح كل حصص جودي محمود ما عدا الجاية').actions[0].type, 'delete_lesson');
  // Started today lesson is never in the كل حصص set.
  assert.ok(!ids(cmd('الغي كل حصص جودي محمود')).includes('l5'));
  // Model guard drops the excluded الجاية.
  assert.deepEqual(model('الغي كل حصص جودي محمود ما عدا الجاية', [
    { type: 'cancel_lesson', lessonId: 'l4', label: 'x' },
    { type: 'cancel_lesson', lessonId: 'l6', label: 'x' },
    { type: 'cancel_lesson', lessonId: 'l7', label: 'x' }])
    .map((a: any) => a.lessonId).sort(), ['l6', 'l7']);
}
console.log('ok كل حصص ما عدا الجاية');

// 4) Exclusion tail on attendance/payment/portal/multi-exempt:
// the excluded student is never marked, paid, or sent a link.
{
  const att = cmd('جودي محمود وعمر إيهاب حضروا ما عدا عمر إيهاب');
  assert.deepEqual(att.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att));
  const att2 = cmd('هي وهو حضروا ما عدا هو', histBoth);
  assert.deepEqual(att2.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att2));
  const att3 = cmd('جودي محمود وعمر إيهاب وجودي حسام حضروا ما عدا عمر إيهاب وجودي حسام');
  assert.deepEqual(att3.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att3));
  const pay = cmd('جودي محمود دفعت 200 وعمر إيهاب دفع 300 ما عدا عمر إيهاب');
  assert.deepEqual(pay.actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 200]], JSON.stringify(pay));
  const pay2 = cmd('جودي محمود وعمر إيهاب دفعوا 200 ما عدا عمر إيهاب');
  assert.deepEqual(pay2.actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 200]], JSON.stringify(pay2));
  const portal = cmd('ابعت لينك البوابة لجودي محمود وعمر إيهاب ما عدا عمر إيهاب');
  assert.deepEqual(sids(portal), ['s1'], JSON.stringify(portal));
  assert.equal(portal.actions[0].op, 'whatsapp');
  const portalAll = cmd('ابعت لينك البوابة للكل ما عدا هي', histBoth);
  assert.deepEqual(sids(portalAll), ['s2', 's3'], JSON.stringify(portalAll));
  // Trio exempt ما عدا two named: only the remaining one.
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب وجودي حسام من حصتهم الجاية ما عدا عمر إيهاب وجودي حسام')), ['l4']);
  // Both excluded: nothing cards (it cancelled both).
  const none = cmd('الغي حصتهم الجاية ما عدا هي وهو', histBoth);
  assert.equal(none.actions.length, 0, JSON.stringify(none));
  // Model guard: excluded attendance/payment/portal stripped.
  assert.deepEqual(model('جودي محمود وعمر إيهاب حضروا ما عدا عمر إيهاب', [
    { type: 'save_lesson_report', lessonId: 'l5', attendance: { s1: 'present' }, label: 'x' },
    { type: 'save_lesson_report', lessonId: 'lo0', attendance: { s2: 'present' }, label: 'x' }])
    .map((a: any) => a.lessonId), ['l5']);
  assert.deepEqual(model('ابعت لينك البوابة لجودي محمود وعمر إيهاب ما عدا عمر إيهاب', [
    { type: 'portal_link', op: 'whatsapp', studentId: 's1', label: 'x' },
    { type: 'portal_link', op: 'whatsapp', studentId: 's2', label: 'x' }])
    .map((a: any) => a.studentId), ['s1']);
}
console.log('ok exclusion attendance/payment/portal');

// 5) Amount+date correction together + destination correction:
// corrected amount AND corrected day win, in both directions.
{
  const pay = cmd('جودي محمود دفعت 200 امبارح قصدي 300 النهاردة');
  assert.deepEqual(pay.actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 300]], JSON.stringify(pay));
  const pay2 = cmd('جودي محمود دفعت 200 النهاردة قصدي دفعت 300 امبارح');
  assert.deepEqual(pay2.actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 300]], JSON.stringify(pay2));
  const rs = cmd('أجل حصة جودي محمود الجاية لبعد بكرة قصدي بكرة 9 الصبح');
  assert.equal(rs.actions[0].date, '2026-12-19', JSON.stringify(rs));
  assert.equal(rs.actions[0].time, '09:00');
  const rs2 = cmd('أجل حصة جودي محمود الجاية لبكرة 9 الصبح قصدي بعد بكرة 10 الصبح');
  assert.equal(rs2.actions[0].date, '2026-12-20', JSON.stringify(rs2));
  assert.equal(rs2.actions[0].time, '10:00');
  const add = cmd('حصة سريعة لجودي محمود بكرة 9 الصبح قصدي بعد بكرة 10 الصبح');
  assert.equal(add.actions[0].date, '2026-12-20', JSON.stringify(add));
  // Model carding the REJECTED destination date is stripped.
  assert.deepEqual(model('أجل حصة جودي محمود الجاية لبعد بكرة قصدي بكرة 9 الصبح', [
    { type: 'reschedule_lesson', lessonId: 'l4', date: '2026-12-20', time: '09:00', label: 'x' }]), []);
  assert.equal(model('أجل حصة جودي محمود الجاية لبعد بكرة قصدي بكرة 9 الصبح', [
    { type: 'reschedule_lesson', lessonId: 'l4', date: '2026-12-19', time: '09:00', label: 'x' }]).length, 1);
  // سجل amount correction (قصدي / لا) records the corrected amount.
  assert.deepEqual(cmd('سجل لجودي محمود 200 قصدي 300').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p1', 300]]);
  assert.deepEqual(cmd('سجل 200 لجودي محمود لا 300').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p1', 300]]);
}
console.log('ok amount+date correction');

// 6) Correction variants: negation→payment, لا/مش verb switch,
// possessive switch to his NEXT (never started), attendance لا,
// time لا.
{
  const pay = cmd('جودي محمود ما دفعتش قصدي دفعت 200');
  assert.deepEqual(pay.actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 200]], JSON.stringify(pay));
  const rs = cmd('الغي حصة جودي محمود الجاية لا أجلها لبعد بكرة 9 الصبح');
  assert.equal(rs.actions[0].type, 'reschedule_lesson', JSON.stringify(rs));
  assert.equal(rs.actions[0].date, '2026-12-20');
  const rs2 = cmd('مش الغي حصة جودي محمود الجاية أجلها لبعد بكرة 9 الصبح');
  assert.equal(rs2.actions[0].type, 'reschedule_lesson', JSON.stringify(rs2));
  assert.equal(rs2.actions[0].date, '2026-12-20');
  assert.deepEqual(ids(cmd('الغي حصتها قصدي حصته', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('اعفي حصتها قصدي حصته', histBoth)), ['l2']);
  const att = cmd('جودي محمود حضرت لا غابت');
  assert.deepEqual(att.actions.map((a: any) => a.attendance), [{ s1: 'absent' }], JSON.stringify(att));
  const add = cmd('حصة لجودي محمود بكرة 9 لا 10 الصبح');
  assert.ok(add?.actions?.length, JSON.stringify(add));
  assert.equal(add.actions[0].time, '10:00', JSON.stringify(add.actions));
  assert.equal(add.actions[0].date, '2026-12-19');
}
console.log('ok correction variants');

// 7) Exclusion synonyms سوى/عدا/باستثناء: bulk was NULL, كل حصص
// INCLUDED the excluded الجاية, archive/portal باستثناء carded
// ONLY the excluded student (inverted), attendance kept him.
{
  assert.deepEqual(ids(cmd('اعفي الكل سوى هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل باستثناء هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود سوى الجاية')), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود باستثناء الجاية')), ['l6', 'l7']);
  assert.deepEqual(sids(cmd('أرشف كل الطلاب باستثناء جودي محمود')), ['s2', 's3']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة للكل باستثناء عمر إيهاب')), ['s1', 's3']);
  const att = cmd('جودي محمود وعمر إيهاب حضروا باستثناء عمر إيهاب');
  assert.deepEqual(att.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att));
  assert.deepEqual(model('اعفي الكل باستثناء هي وهو', [
    { type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
    { type: 'exempt_lesson', lessonId: 'lh', label: 'x' }], histBoth)
    .map((a: any) => a.lessonId), ['lh']);
}
console.log('ok exclusion synonyms');

// 8) Payment+attendance same named student crashed the parser
// (Maximum call stack: «دفعت 200 وحضرت»); both halves card.
{
  const r = cmd('جودي محمود دفعت 200 وحضرت');
  assert.deepEqual(r.actions.map((a: any) => a.type).sort(),
    ['record_payment', 'save_lesson_report'], JSON.stringify(r));
  assert.equal(r.actions.find((a: any) => a.type === 'record_payment').amount, 200);
  const r2 = cmd('عمر إيهاب دفع 300 وغاب');
  assert.deepEqual(r2.actions.map((a: any) => a.type).sort(),
    ['record_payment', 'save_lesson_report'], JSON.stringify(r2));
  const r3 = cmd('جودي محمود دفعت 200 وغابت');
  assert.equal(r3.actions.find((a: any) => a.type === 'save_lesson_report')
    .attendance.s1, 'absent', JSON.stringify(r3));
}
console.log('ok payment+attendance no crash');

// 9) Pronoun/multi variants: حصصها كلها, اعفيهم/أرشفهم كلهم ما
// عدا, حصتها وحصته, trio حضروا ما عدا هي وهو keeps the third,
// exclusion + second clause, two quick lessons.
{
  assert.deepEqual(ids(cmd('الغي حصصها كلها ما عدا الجاية', histOne)), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('اعفيهم كلهم ما عدا هي', histBoth)), ['l2']);
  assert.deepEqual(sids(cmd('أرشفهم كلهم ما عدا هو', histBoth)), ['s1']);
  assert.deepEqual(ids(cmd('الغي حصتها وحصته الجاية', histBoth)), ['l2', 'l4']);
  // Trio ما عدا هي وهو: the third remains — her truthful note
  // (no lesson today in fixture), never «كلهم مستثنيين»/marking
  // the excluded two.
  const trio = cmd('جودي محمود وعمر إيهاب وجودي حسام حضروا ما عدا هي وهو', histBoth);
  assert.equal(trio.actions.length, 0, JSON.stringify(trio));
  assert.match(trio.reply, /Judy Hossam|جودي حسام/, JSON.stringify(trio));
  const mix = cmd('الغي حصص الكل الجاية ما عدا هي وهو واعفي جودي حسام من حصتها الجاية', histBoth);
  assert.deepEqual(mix.actions.map((a: any) => [a.type, a.lessonId]).sort(),
    [['cancel_lesson', 'lh'], ['exempt_lesson', 'lh']], JSON.stringify(mix));
  const two = cmd('حصة سريعة لجودي محمود بكرة 9 الصبح وحصة لعمر إيهاب بعد بكرة 10 الصبح');
  assert.deepEqual(two.actions.map((a: any) => [a.date, a.time]).sort(),
    [['2026-12-19', '09:00'], ['2026-12-20', '10:00']], JSON.stringify(two));
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود ما عدا الجاية واللي بعدها')), ['l7']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود ما عدا أول حصتين')), ['l7']);
}
console.log('ok pronoun/multi variants');

// 10) Amount+date لا correction records the CORRECTED amount
// (it recorded the rejected 200); سجل with day words; student-
// switch correction on add-lesson/exempt executes the corrected
// student only.
{
  assert.deepEqual(cmd('جودي محمود دفعت 200 امبارح لا 300 النهاردة').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p1', 300]]);
  assert.deepEqual(cmd('سجل لجودي محمود 200 امبارح قصدي 300 النهاردة').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p1', 300]]);
  const add = cmd('حصة لجودي محمود بكرة 9 قصدي عمر إيهاب بعد بكرة 10 الصبح');
  assert.equal(add.actions.length, 1, JSON.stringify(add));
  assert.equal(add.actions[0].date, '2026-12-20', JSON.stringify(add));
  assert.equal(add.actions[0].time, '10:00', JSON.stringify(add));
  assert.ok(JSON.stringify(add.actions).includes('g2'), JSON.stringify(add));
  assert.deepEqual(ids(cmd('اعفي جودي محمود قصدي عمر إيهاب من حصته الجاية')), ['l2']);
}
console.log('ok amount+date لا + student-switch');

// 11) Portal resurrection spellings: archived/trashed/deletedAt/
// removed lessons still published attendance to parents, and the
// publish guard let those student spellings through (attempted
// publish); Boody exempted such students too.
{
  const { buildParentPortalSnapshotForStudent, publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const past = (extra: any) => ({ id: 'lp', groupId: 'g1', date: '2020-01-03', time: '20:00', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } }, ...extra });
  for (const extra of [{ archived: true }, { archived: 'true' }, { archivedAt: '2026-12-01' },
    { archived: 'مؤرشف' }, { trashed: true }, { deletedAt: '2026-12-01' }, { removed: true },
    { inTrash: true }, { deleted: 'محذوف' }, { archived: 'ايوه' }]) {
    const snapP: any = buildParentPortalSnapshotForStudent(student, group, [past(extra)] as any, [group], [], []);
    assert.equal(snapP.attendance.present, 0, JSON.stringify(extra));
  }
  const liveSnap: any = buildParentPortalSnapshotForStudent(student, group, [past({})] as any, [group], [], []);
  assert.equal(liveSnap.attendance.present, 1);
  // Trashed group: no next lesson resurrected from its schedule.
  const deadGroup: any = { ...group, trashed: true };
  const deadSnap: any = buildParentPortalSnapshotForStudent(student, deadGroup, [], [deadGroup], [], []);
  assert.equal(deadSnap.nextLesson, null, JSON.stringify(deadSnap.nextLesson));
  for (const extra of [{ status: 'مؤرشفة' }, { archivedAt: '2026-12-01' }, { trashed: true },
    { status: 'soft_deleted' }, { deletedAt: '2026-12-01' }, { removed: true },
    { archived: 'مؤرشف' }, { status: 'محذوفة' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
    // Boody must not act on the same spellings.
    const dirty: any = JSON.parse(JSON.stringify(base));
    Object.assign(dirty.students[0], extra);
    const snapD = buildAssistantSnapshot(dirty, new Date(2026, 11, 18, 10, 0));
    const r: any = parseLocalCommand('اعفي جودي محمود من حصتها الجاية', snapD, null, []);
    assert.ok(!r?.actions?.length, `${JSON.stringify(extra)} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok portal/boody resurrection spellings');
console.log('review23Round38Boody20261221: all passed');
