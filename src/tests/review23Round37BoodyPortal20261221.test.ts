/**
 * Review23 ROUND37 — Boody. NEW only, deduped vs rounds 1-36
 * (checklist R20-36 + grep review23 tests). Fresh probing:
 * verb/attendance/payment correction «قصدي أجلها/غابت/عمر دفع»
 * executed the REJECTED half or claimed no next lesson;
 * exclusion «غير/من غير عمر» carded the excluded student;
 * «هي وهو اعفيهم» dropped her, «اعفيهن» hit the male / asked
 * who, «الغي بتاعته» NULL, «دفعت ليها…وليه» dropped him,
 * «اعفيها…والغيه» order-dropped the exempt; question+command
 * «مين غاب…/دفع ولا لسه…/مين ما دفعش…» NULL or negation
 * gate, tail «وقولي عليها كام» + two questions unanswered;
 * declarative اتعملت/اتحذفت/اتأرشفت/مدفوعة/لسه عليها كله
 * NULL, «ما دفعتش حاجة خالص» refusal instead of truth;
 * ordinal «التالتة الجاية» hit the NEXT lesson; dangerous
 * «امسح كل حصص جودي» carded delete_student (!), bulk
 * أرشف/امسح كل الطلاب NULL; 3-student payments mispaired
 * (Omar got Judy's 100, third dropped).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round37BoodyPortal20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, paymentStatus: 'exempted' },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-21', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l7', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lc', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '10:00', status: 'cancelled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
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
const histBoth = [
  { role: 'user', text: 'جودي محمود وعمر إيهاب عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وعمر إيهاب حصته الجاية بكرة.' },
];
const histFem = [
  { role: 'user', text: 'جودي محمود وجودي حسام عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وجودي حسام حصتها الجاية بعد بكرة.' },
];

// 1) Verb correction: قصدي + pronoun verb executes ONLY the
// corrected verb on the next lesson (9 الصبح never flips).
{
  const rs = cmd('الغي حصة جودي محمود الجاية قصدي أجلها لبعد بكرة 9 الصبح');
  assert.deepEqual(ids(rs), ['l4'], JSON.stringify(rs));
  assert.equal(rs.actions[0].type, 'reschedule_lesson');
  assert.equal(rs.actions[0].date, '2026-12-20');
  assert.equal(rs.actions[0].time, '09:00');
  const cancel = cmd('أجل حصة جودي محمود الجاية لبعد بكرة 9 الصبح قصدي الغيها');
  assert.deepEqual(ids(cancel), ['l4'], JSON.stringify(cancel));
  assert.equal(cancel.actions[0].type, 'cancel_lesson');
  const rs2 = cmd('اعفي جودي محمود من حصتها الجاية قصدي أجلها لبعد بكرة 9 الصبح');
  assert.equal(rs2.actions[0].type, 'reschedule_lesson', JSON.stringify(rs2));
  assert.deepEqual(ids(rs2), ['l4']);
  const ex = cmd('أجل حصة جودي محمود الجاية لبعد بكرة قصدي اعفيها منها');
  assert.equal(ex.actions[0].type, 'exempt_lesson', JSON.stringify(ex));
  assert.deepEqual(ids(ex), ['l4']);
  // Attendance correction: غابت wins over حضرت.
  const att = cmd('جودي محمود حضرت قصدي غابت');
  assert.equal(att.actions.length, 1, JSON.stringify(att));
  assert.equal(att.actions[0].attendance?.s1, 'absent', JSON.stringify(att.actions));
  const att2 = cmd('جودي محمود غابت قصدي حضرت');
  assert.equal(att2.actions[0].attendance?.s1, 'present', JSON.stringify(att2.actions));
  // Payment correction to another student: only Omar records.
  const pay = cmd('جودي محمود دفعت 200 قصدي عمر إيهاب دفع 300');
  assert.equal(pay.actions.length, 1, JSON.stringify(pay));
  assert.equal(pay.actions[0].paymentId, 'p2');
  assert.equal(pay.actions[0].amount, 300);
  // Model may not card the rejected verb.
  assert.deepEqual(model('الغي حصة جودي محمود الجاية قصدي أجلها لبعد بكرة 9 الصبح',
    [{ type: 'cancel_lesson', lessonId: 'l4', label: 'x' },
     { type: 'reschedule_lesson', lessonId: 'l4', date: '2026-12-20', time: '09:00', label: 'x' }])
    .map((a: any) => a.type), ['reschedule_lesson']);
}
console.log('ok verb/attendance/payment correction');

// 2) Exclusion غير / من غير / بس من غير (+ pronoun) removes
// that student; model guard strips the excluded lesson.
{
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية غير عمر إيهاب')), ['l4']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية من غير عمر إيهاب')), ['l4']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية بس من غير عمر إيهاب')), ['l4']);
  assert.deepEqual(ids(cmd('الغي حصتهم الجاية غير هي', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('الغي حصتهم الجاية من غير هو', histBoth)), ['l4']);
  assert.deepEqual(model('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية غير عمر إيهاب',
    [{ type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
     { type: 'exempt_lesson', lessonId: 'l2', label: 'x' }]).map((a: any) => a.lessonId), ['l4']);
  // «غير ميعاد» is a change verb, never an exclusion tail.
  const ch = cmd('غير ميعاد حصة جودي محمود الجاية لبعد بكرة 9 الصبح');
  assert.ok(ch?.actions?.length, JSON.stringify(ch));
}
console.log('ok exclusion غير/من غير');

// 3) Pronoun plural/pair/possessive: هي وهو binds BOTH,
// اعفيهن binds both females, بتاعته/بتاعتها standalone,
// ليها/ليه payment halves, اعفيها+الغيه either order.
{
  assert.deepEqual(ids(cmd('هي وهو اعفيهم من حصتهم الجاية', histBoth)), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('هو وهي اعفيهم من حصتهم الجاية', histBoth)), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('هي وهو الغي حصتهم الجاية', histBoth)), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('اعفيهن من حصتهن الجاية', histFem)), ['l4', 'lh']);
  assert.deepEqual(ids(cmd('الغي بتاعته', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('الغي بتاعتها', histBoth)), ['l4']);
  assert.deepEqual(ids(cmd('اعفي بتاعته الجاية', histBoth)), ['l2']);
  const rs = cmd('أجل بتاعتها الجاية لبعد بكرة 9 الصبح', histBoth);
  assert.deepEqual(ids(rs), ['l4'], JSON.stringify(rs));
  assert.equal(rs.actions[0].time, '09:00');
  const pay = cmd('دفعت ليها 200 وليه 300', histBoth);
  assert.equal(pay.actions.length, 2, JSON.stringify(pay));
  assert.deepEqual(pay.actions.map((a: any) => `${a.paymentId}/${a.amount}`).sort(), ['p1/200', 'p2/300']);
  const both = cmd('اعفيها من حصتها الجاية والغيه من حصته الجاية', histBoth);
  assert.deepEqual(ids(both), ['l2', 'l4'], JSON.stringify(both));
  assert.deepEqual(both.actions.map((a: any) => a.type).sort(), ['cancel_lesson', 'exempt_lesson']);
  const both2 = cmd('الغيه من حصته الجاية واعفيها من حصتها الجاية', histBoth);
  assert.deepEqual(ids(both2), ['l2', 'l4'], JSON.stringify(both2));
}
console.log('ok pronoun plural/possessive/pair');

// 4) Question+command fresh: مين غاب/حضر, دفع ولا لسه,
// مين ما دفعش (never the negation gate), tail وقولي عليها
// كام, two questions — command executes AND every question
// is answered from recorded state.
{
  const absent = cmd('مين غاب النهاردة واعفي جودي محمود من حصتها الجاية');
  assert.deepEqual(ids(absent), ['l4'], JSON.stringify(absent));
  assert.ok(/غاب|حضر|مفيش/.test(absent.reply), absent.reply);
  const present = cmd('مين حضر النهاردة والغي حصة عمر إيهاب الجاية');
  assert.deepEqual(ids(present), ['l2'], JSON.stringify(present));
  assert.ok(/حضر|غاب|مفيش/.test(present.reply), present.reply);
  const paidQ = cmd('عمر إيهاب دفع ولا لسه والغي حصته الجاية');
  assert.deepEqual(ids(paidQ), ['l2'], JSON.stringify(paidQ));
  assert.ok(/600|لسه/.test(paidQ.reply), paidQ.reply);
  const paidQ2 = cmd('جودي محمود دفعت ولا لسه واعفيها من حصتها الجاية');
  assert.deepEqual(ids(paidQ2), ['l4'], JSON.stringify(paidQ2));
  assert.ok(/600|لسه/.test(paidQ2.reply), paidQ2.reply);
  const whoDue = cmd('مين اللي لسه ما دفعش واعفي جودي محمود من حصتها الجاية');
  assert.deepEqual(ids(whoDue), ['l4'], JSON.stringify(whoDue));
  assert.ok(/600/.test(whoDue.reply) && !/مش هنفذ/.test(whoDue.reply), whoDue.reply);
  const whoDue2 = cmd('مين ما دفعش لسه والغي حصة عمر إيهاب الجاية');
  assert.deepEqual(ids(whoDue2), ['l2'], JSON.stringify(whoDue2));
  assert.ok(/600/.test(whoDue2.reply), whoDue2.reply);
  const tail = cmd('اعفي جودي محمود من حصتها الجاية وقولي عليها كام');
  assert.deepEqual(ids(tail), ['l4'], JSON.stringify(tail));
  assert.ok(/600/.test(tail.reply), tail.reply);
  const tail2 = cmd('الغي حصة عمر إيهاب الجاية وقولي عليه كام');
  assert.deepEqual(ids(tail2), ['l2'], JSON.stringify(tail2));
  assert.ok(/600/.test(tail2.reply), tail2.reply);
  const twoQ = cmd('جودي محمود عندها حصة الجاية امتى وعليها كام واعفيها منها');
  assert.deepEqual(ids(twoQ), ['l4'], JSON.stringify(twoQ));
  assert.ok(/2026-12-19/.test(twoQ.reply) && /600/.test(twoQ.reply), twoQ.reply);
}
console.log('ok question+command fresh');

// 5) Declarative reads: اتعملت/اتحذفت/اتأرشفت/مدفوعة/لسه
// عليها كله/ما دفعتش حاجة خالص — truthful state, no card,
// never «مش هنفذ»; model may not card them either.
{
  const done = cmd('حصة جودي محمود النهاردة اتعملت');
  assert.equal(done?.actions?.length, 0, JSON.stringify(done));
  assert.ok(/مش متسجلة|لسه|مكتملة/.test(done.reply), done.reply);
  const del = cmd('حصة جودي محمود الجاية اتحذفت');
  assert.equal(del?.actions?.length, 0, JSON.stringify(del));
  assert.ok(/مش محذوفة|موجودة|2026-12-19/.test(del.reply), del.reply);
  const arch = cmd('جودي محمود اتأرشفت');
  assert.equal(arch?.actions?.length, 0, JSON.stringify(arch));
  assert.ok(/مش مؤرشفة/.test(arch.reply), arch.reply);
  const paidLes = cmd('حصة عمر إيهاب الجاية مدفوعة');
  assert.equal(paidLes?.actions?.length, 0, JSON.stringify(paidLes));
  assert.ok(/مش مدفوعة|600|مستحق/.test(paidLes.reply), paidLes.reply);
  const all = cmd('جودي محمود لسه عليها كله');
  assert.equal(all?.actions?.length, 0, JSON.stringify(all));
  assert.ok(/600/.test(all.reply), all.reply);
  const none = cmd('جودي محمود ما دفعتش حاجة خالص');
  assert.equal(none?.actions?.length, 0, JSON.stringify(none));
  assert.ok(/600/.test(none.reply) && !/مش هنفذ/.test(none.reply), none.reply);
  const none2 = cmd('عمر إيهاب ما دفعش حاجة');
  assert.equal(none2?.actions?.length, 0, JSON.stringify(none2));
  assert.ok(/600/.test(none2.reply), none2.reply);
  assert.equal(model('حصة جودي محمود النهاردة اتعملت',
    [{ type: 'complete_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
  assert.equal(model('جودي محمود اتأرشفت',
    [{ type: 'archive_student', studentId: 's1', label: 'x' }]).length, 0);
  assert.equal(model('جودي محمود ما دفعتش حاجة خالص',
    [{ type: 'record_payment', paymentId: 'p1', amount: 600, label: 'x' }]).length, 0);
}
console.log('ok declarative reads fresh');

// 6) Ordinal feminine الجاية binds the nth future lesson,
// never the next; model guard strips the next lesson.
{
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود التانية الجاية')), ['l6']);
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود التالتة الجاية')), ['l7']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود من حصتها التالتة الجاية')), ['l7']);
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود الأولى الجاية')), ['l4']);
  assert.deepEqual(model('الغي حصة جودي محمود التالتة الجاية',
    [{ type: 'cancel_lesson', lessonId: 'l4', label: 'x' },
     { type: 'cancel_lesson', lessonId: 'l7', label: 'x' }]).map((a: any) => a.lessonId), ['l7']);
}
console.log('ok ordinal الجاية');

// 7) Dangerous scope: «امسح كل حصص X» deletes her FUTURE
// lessons on cards, NEVER the student; bulk كل الطلاب
// cards every student (dangerous card, not navigation).
{
  for (const q of ['امسح كل حصص جودي محمود', 'احذف حصص جودي محمود كلها', 'امسح حصص عمر إيهاب']) {
    const r = cmd(q);
    assert.ok(r?.actions?.length, `${q} => ${JSON.stringify(r)}`);
    assert.ok(r.actions.every((a: any) => a.type === 'delete_lesson'), `${q} => ${JSON.stringify(r.actions)}`);
  }
  assert.deepEqual(ids(cmd('امسح كل حصص جودي محمود')), ['l4', 'l6', 'l7']);
  assert.deepEqual(ids(cmd('امسح حصص عمر إيهاب')), ['l2']);
  assert.equal(model('امسح كل حصص جودي محمود',
    [{ type: 'delete_student', studentId: 's1', label: 'x' }]).length, 0);
  const archAll = cmd('أرشف كل الطلاب');
  assert.deepEqual((archAll?.actions || []).map((a: any) => `${a.type}:${a.studentId}`).sort(),
    ['archive_student:s1', 'archive_student:s2', 'archive_student:s3'], JSON.stringify(archAll));
  const delAll = cmd('امسح كل الطلاب');
  assert.deepEqual((delAll?.actions || []).map((a: any) => `${a.type}:${a.studentId}`).sort(),
    ['delete_student:s1', 'delete_student:s2', 'delete_student:s3'], JSON.stringify(delAll));
}
console.log('ok dangerous scope/bulk');

// 8) Three-student payment pairing: each amount stays with
// its own student, none dropped or overwritten.
{
  const r = cmd('جودي محمود دفعت 200 وعمر إيهاب دفع 300 وجودي حسام دفعت 100');
  assert.deepEqual((r?.actions || []).map((a: any) => `${a.paymentId}/${a.amount}`).sort(),
    ['p1/200', 'p2/300', 'p3/100'], JSON.stringify(r));
  const r2 = cmd('عمر إيهاب دفع 300 وجودي محمود دفعت 200 وجودي حسام دفعت 100');
  assert.deepEqual((r2?.actions || []).map((a: any) => `${a.paymentId}/${a.amount}`).sort(),
    ['p1/200', 'p2/300', 'p3/100'], JSON.stringify(r2));
}
console.log('ok three-student payment pairing');

// 9) Adversarial companions: declarative+command cards ONLY
// the command; bulk+exclusion never inverts; كل حصص X وY
// both; amount correction beside a second payment keeps
// both; اعفيهن with one female antecedent asks, never male;
// standalone مين غاب / دفع ولا لسه answer locally.
{
  const mix = cmd('حصة جودي محمود الجاية مدفوعة واعفي عمر إيهاب من حصته الجاية');
  assert.deepEqual(ids(mix), ['l2'], JSON.stringify(mix));
  assert.ok(/مدفوعة|600|مستحق/.test(mix.reply), mix.reply);
  const bulkEx = cmd('أرشف كل الطلاب ما عدا عمر إيهاب');
  assert.deepEqual((bulkEx?.actions || []).map((a: any) => a.studentId).sort(), ['s1', 's3'],
    JSON.stringify(bulkEx));
  const bulkEx2 = cmd('امسح كل الطلاب غير جودي حسام');
  assert.deepEqual((bulkEx2?.actions || []).map((a: any) => a.studentId).sort(), ['s1', 's2'],
    JSON.stringify(bulkEx2));
  assert.deepEqual(ids(cmd('امسح كل حصص جودي محمود وعمر إيهاب')), ['l2', 'l4', 'l6', 'l7']);
  const corrMulti = cmd('جودي محمود دفعت 200 قصدي 300 وعمر إيهاب دفع 100');
  assert.deepEqual((corrMulti?.actions || []).map((a: any) => `${a.paymentId}/${a.amount}`).sort(),
    ['p1/300', 'p2/100'], JSON.stringify(corrMulti));
  const hen = cmd('اعفيهن من حصتهن الجاية', histBoth);
  assert.equal(hen?.actions?.length, 0, JSON.stringify(hen));
  assert.ok(/مين|الاسم الكامل/.test(hen.reply), hen.reply);
  const absentQ = cmd('مين غاب النهاردة');
  assert.equal(absentQ?.actions?.length, 0, JSON.stringify(absentQ));
  assert.ok(/غاب|حضر|مفيش/.test(absentQ.reply), absentQ.reply);
  const paidQ = cmd('عمر إيهاب دفع ولا لسه');
  assert.equal(paidQ?.actions?.length, 0, JSON.stringify(paidQ));
  assert.ok(/600|لسه/.test(paidQ.reply), paidQ.reply);
}
console.log('ok adversarial companions');
console.log('review23Round37BoodyPortal20261221: all assertions passed');
