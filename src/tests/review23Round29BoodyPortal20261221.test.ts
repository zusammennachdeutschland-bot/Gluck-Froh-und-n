/**
 * Review23 ROUND29 — Boody + students/portal. NEW only, deduped
 * against rounds 1-28. Own file, NOT wired into package.json.
 * Leads (Round28 partials): update_group had no recurrence/days
 * («خلي مجموعة X كل أسبوعين» / «زود يوم الاثنين لمجموعة X» dead);
 * two-group lesson asked «تقصد مين»; «عمر وكريم دفعوا 400»
 * ambiguous each-vs-total was dead instead of clarifying.
 * Fresh: «ضيف يوم الاتنين» created a student named يوم الاتنين;
 * «8 بليل و9 بليل» booked 20:09; plural حضروا/غابوا + أرشف/امسح
 * two full names asked «تقصد مين»; phone-replace and two-student
 * add dead; instant مواعيد/هل كل أسبوعين/فاضل+يدفع gaps.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseAssistantReply,
  parseLocalCommand, parseWeekdayClock, saidClockTimes,
} from '../utils/aiAssistant';
import { validateParityAction, parityLabel, executeParityAction, isDangerousBoodyAction } from '../utils/boodyParity';

// Friday 2026-12-18 10:00 (same fixture family as rounds 27-28).
// Omar's next lesson Sat 2026-12-19 is week B (ref Mon 2026-01-05).
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's4', name: 'Karim Adel', nameAr: 'كريم عادل', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
  ],
  lessons: [
    { id: 'l3', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 1, totalSessionsInPackage: 4 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 5, totalSessionsInPackage: 8 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p4', studentId: 's4', groupId: 'g2', amountDue: 800, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];
const localCard = (q: string): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: cmd(q)?.actions || [] }),
    snap, q, { local: true } as any).actions as any[];

// 1) Lead 1a: recurrence — anchored parity, card, never a flip.
{
  const r = cmd('خلي مجموعة عمر إيهاب كل أسبوعين');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.groupId, a.scheduleRecurrence]),
    [['update_group', 'g2', 'biweekly_b']], JSON.stringify(r)); // next lesson 2026-12-19 = week B
  assert.equal(isDangerousBoodyAction(r.actions[0]), true, 'recurrence = confirmation card');
  const card = localCard('خلي مجموعة عمر إيهاب كل أسبوعين');
  assert.equal(card.length, 1, 'local recurrence survives validator');
  assert.ok(/كل أسبوعين \(أسبوع ب\)/.test(card[0].label) && /2026-12-19/.test(card[0].label), card[0].label);
  assert.deepEqual(cmd('خلي مجموعة عمر إيهاب أسبوع وأسبوع').actions
    .map((a: any) => a.scheduleRecurrence), ['biweekly_b']);
  assert.deepEqual(cmd('خلي مجموعة عمر إيهاب أسبوع أ').actions
    .map((a: any) => a.scheduleRecurrence), ['biweekly_a'], 'explicit أ wins over anchor');
  // Already weekly: honest no-op, no card.
  const noop = cmd('خلي مجموعة عمر إيهاب كل أسبوع');
  assert.equal(noop.actions.length, 0); assert.ok(/أصلًا كل أسبوع/.test(noop.reply), noop.reply);
  // Negation-with-alternative executes the alternative only.
  assert.deepEqual(cmd('متخليش مجموعة عمر إيهاب كل أسبوعين خليها كل أسبوع').actions.length, 0,
    'alternative weekly = already weekly no-op');
  // Student name + classmates: ask group-vs-student, never flip both.
  const ask = cmd('خلي عمر إيهاب كل أسبوعين');
  assert.equal(ask.actions.length, 0); assert.ok(/المجموعة كلها/.test(ask.reply), ask.reply);
  // Model: parity flip / invented recurrence stripped.
  assert.equal(model('خلي مجموعة عمر إيهاب كل أسبوعين',
    [{ type: 'update_group', groupId: 'g2', scheduleRecurrence: 'biweekly_a' }]).length, 0,
    'model flipped parity stripped');
  assert.equal(model('خلي مجموعة عمر إيهاب كل أسبوعين',
    [{ type: 'update_group', groupId: 'g2', scheduleRecurrence: 'biweekly_b' }]).length, 1);
  assert.equal(model('غير سعر حصة مجموعة عمر إيهاب ل250',
    [{ type: 'update_group', groupId: 'g2', scheduleRecurrence: 'biweekly_b' }]).length, 0,
    'unmentioned recurrence stripped');
  // Price + recurrence multi-intent: both halves card.
  const multi = cmd('غير سعر حصة مجموعة عمر إيهاب ل250 وخليها كل أسبوعين');
  assert.deepEqual(multi.actions.map((a: any) => [a.type, a.pricePerSession, a.scheduleRecurrence]),
    [['update_group', 250, undefined], ['update_group', undefined, 'biweekly_b']], JSON.stringify(multi));
  // Parity op: same grounding + executor writes recurrence.
  const par = validateParityAction(
    { type: 'app_command', op: 'update_group_full', groupId: 'g2', scheduleRecurrence: 'biweekly_b' },
    snap, 'خلي مجموعة عمر إيهاب كل أسبوعين');
  assert.ok(par && par.scheduleRecurrence === 'biweekly_b', JSON.stringify(par));
  assert.equal(validateParityAction(
    { type: 'app_command', op: 'update_group_full', groupId: 'g2', scheduleRecurrence: 'biweekly_a' },
    snap, 'خلي مجموعة عمر إيهاب كل أسبوعين'), null, 'parity flip refused');
  assert.ok(/أسبوع ب/.test(parityLabel(par, snap)));
  assert.equal(isDangerousBoodyAction(par), true);
}
console.log('ok recurrence');

// 1b) Lead 1b: add/remove/set standing days.
{
  const add = cmd('زود يوم الاثنين لمجموعة عمر إيهاب 6 بليل');
  assert.deepEqual(add.actions.map((a: any) => [a.type, a.groupId, a.weekday, a.time, a.addSlot, a.moveFromWeekday]),
    [['change_group_time', 'g2', 1, '18:00', true, undefined]], JSON.stringify(add));
  assert.equal(isDangerousBoodyAction(add.actions[0]), true);
  const addCard = localCard('زود يوم الاثنين لمجموعة عمر إيهاب 6 بليل');
  assert.equal(addCard.length, 1, 'addSlot survives validator (no MOVE conversion)');
  assert.ok(/إضافة يوم الاثنين/.test(addCard[0].label) && /القديمة زي ما هي/.test(addCard[0].label), addCard[0].label);
  // «ضيف يوم الاتنين» used to create a student named يوم الاتنين.
  assert.deepEqual(cmd('ضيف يوم الاتنين لمجموعة عمر إيهاب الساعة 6 بليل').actions
    .map((a: any) => [a.type, a.weekday, a.addSlot]), [['change_group_time', 1, true]]);
  // Existing slot same time = no-op; different time = time change.
  const dup = cmd('زود يوم السبت لمجموعة عمر إيهاب 6 بليل');
  assert.equal(dup.actions.length, 0); assert.ok(/أصلًا/.test(dup.reply), dup.reply);
  assert.deepEqual(cmd('زود يوم السبت لمجموعة عمر إيهاب 7 بليل').actions
    .map((a: any) => [a.type, a.weekday, a.time, a.moveFromWeekday]),
    [['change_group_time', 6, '19:00', 6]]);
  // Missing time asks, never invents.
  const askT = cmd('زود يوم الاثنين لمجموعة عمر إيهاب');
  assert.equal(askT.actions.length, 0); assert.ok(/الساعة كام/.test(askT.reply), askT.reply);
  // Model addSlot without زود/ضيف يوم wording stripped.
  assert.equal(model('غير ميعاد مجموعة عمر إيهاب ليوم الاثنين 6 بليل',
    [{ type: 'change_group_time', groupId: 'g2', weekday: 1, time: '18:00', addSlot: true }])[0]?.addSlot,
    undefined, 'model addSlot on a move stripped to move semantics');
  // Remove day: only slot refuses; set-days adds the missing day.
  const rm = cmd('شيل يوم السبت من مجموعة عمر إيهاب');
  assert.equal(rm.actions.length, 0); assert.ok(/اليوم الوحيد/.test(rm.reply), rm.reply);
  assert.deepEqual(cmd('خلي مواعيد مجموعة عمر إيهاب السبت والاثنين 6 بليل').actions
    .map((a: any) => [a.type, a.weekday, a.addSlot]), [['change_group_time', 1, true]]);
  assert.equal(localCard('خلي مواعيد مجموعة عمر إيهاب السبت والاثنين 6 بليل').length, 1);
  // Parity add/remove executor preserves existing slots.
  const parAdd = validateParityAction(
    { type: 'app_command', op: 'update_group_full', groupId: 'g2', weekday: 1, time: '18:00', addSlot: true },
    snap, 'زود يوم الاثنين لمجموعة عمر إيهاب 6 بليل');
  assert.ok(parAdd, 'parity addSlot validates');
  const updates: any[] = [];
  const appFake: any = {
    groups: [{ id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], scheduleDays: ['Saturday'] }],
    updateGroup: (id: string, u: any) => { updates.push([id, u]); return true; },
  };
  await executeParityAction(parAdd, appFake, async () => ({}), [], '2026-12-18');
  assert.deepEqual(updates[0][1].schedules,
    [{ day: 'Monday', time: '18:00' }, { day: 'Saturday', time: '18:00' }]);
  await executeParityAction(
    { type: 'app_command', op: 'update_group_full', groupId: 'g2', scheduleRecurrence: 'biweekly_b' },
    appFake, async () => ({}), [], '2026-12-18');
  assert.equal(updates[1][1].scheduleRecurrence, 'biweekly_b');
}
  // Lesson day-shifts are NOT standing-day adds (round-25).
  assert.deepEqual(cmd('زود يوم على حصة جودي محمود').actions.map((a: any) => [a.type, a.date]),
    [['reschedule_lesson', '2026-12-20']]);
console.log('ok add/remove/set days');

// 2) Lead 2: two-group lesson one card; same group one lesson.
{
  const r = cmd('اعمل حصة لجودي محمود وعمر إيهاب بعد بكرة 8 بليل');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.groupId, a.date, a.time]).sort(),
    [['add_lesson', 'g1', '2026-12-20', '20:00'], ['add_lesson', 'g2', '2026-12-20', '20:00']],
    JSON.stringify(r));
  assert.equal(localCard('اعمل حصة لجودي محمود وعمر إيهاب بعد بكرة 8 بليل').length, 2,
    'both lessons survive validator');
  // Tomorrow 20:00 Judy already exists: Omar cards, Judy named as note.
  const r2 = cmd('اعمل حصة لجودي محمود وعمر إيهاب بكرة 8 بليل');
  assert.deepEqual(r2.actions.map((a: any) => [a.type, a.groupId]), [['add_lesson', 'g2']]);
  assert.ok(/موجودة أصلًا/.test(r2.reply), r2.reply);
  // Same group (Omar + Karim): ONE lesson, never «تقصد مين».
  const r3 = cmd('اعمل حصة تعويضية لعمر إيهاب وكريم عادل بكرة 8 بليل');
  assert.deepEqual(r3.actions.map((a: any) => [a.type, a.groupId, a.time]),
    [['add_lesson', 'g2', '20:00']], JSON.stringify(r3));
}
console.log('ok two-group lesson');

// 3) Lead 3: دفعوا ambiguous clarifies; كل واحد cards; مع بعض asks split.
{
  const amb = cmd('عمر إيهاب وكريم عادل دفعوا 400 جنيه');
  assert.equal(amb.actions.length, 0);
  assert.ok(/لكل واحد/.test(amb.reply) && /الإجمالي/.test(amb.reply), amb.reply);
  const bare = cmd('عمر وكريم دفعوا 400 جنيه');
  assert.equal(bare.actions.length, 0); assert.ok(/عمر إيهاب/.test(bare.reply), bare.reply);
  assert.deepEqual(cmd('عمر إيهاب وكريم عادل كل واحد دفع 400 جنيه').actions
    .map((a: any) => [a.type, a.paymentId, a.amount]),
    [['record_payment', 'p2', 400], ['record_payment', 'p4', 400]]);
  const total = cmd('عمر إيهاب وكريم عادل دفعوا 400 جنيه مع بعض');
  assert.equal(total.actions.length, 0); assert.ok(/كل واحد فيهم دفع كام/.test(total.reply), total.reply);
  // Model guessing either way records nothing.
  assert.equal(model('عمر إيهاب وكريم عادل دفعوا 400 جنيه', [
    { type: 'record_payment', paymentId: 'p2', amount: 400 },
    { type: 'record_payment', paymentId: 'p4', amount: 400 }]).length, 0, 'model each-guess stripped');
  assert.equal(model('عمر إيهاب وكريم عادل دفعوا 400 جنيه', [
    { type: 'record_payment', paymentId: 'p2', amount: 200 },
    { type: 'record_payment', paymentId: 'p4', amount: 200 }]).length, 0, 'model split-guess stripped');
  assert.equal(model('عمر إيهاب وكريم عادل دفعوا 300 و200', [
    { type: 'record_payment', paymentId: 'p2', amount: 300 },
    { type: 'record_payment', paymentId: 'p4', amount: 200 }]).length, 2, 'paired amounts survive');
}
console.log('ok دفعوا clarify');

// 4) Fresh: two clocks, plural attendance, archive/delete two.
{
  assert.equal(parseWeekdayClock('بكرة 8 بليل و9 بليل').time, '21:00', 'never 20:09');
  assert.deepEqual(saidClockTimes('بكرة 8 بليل و9 بليل'), ['20:00', '21:00']);
  assert.equal(parseWeekdayClock('9 و5 بليل').time, '21:05', 'minutes fraction intact');
  const two = cmd('اعمل حصة لجودي محمود بعد بكرة 8 بليل و9 بليل');
  assert.deepEqual(two.actions.map((a: any) => [a.type, a.groupId, a.time]),
    [['add_lesson', 'g1', '20:00'], ['add_lesson', 'g1', '21:00']], JSON.stringify(two));
  assert.equal(localCard('اعمل حصة لجودي محمود بعد بكرة 8 بليل و9 بليل').length, 2);
  const att = cmd('عمر إيهاب وكريم عادل حضروا النهاردة');
  assert.deepEqual(att.actions.map((a: any) => [a.type, a.lessonId, a.attendance]),
    [['save_lesson_report', 'l3', { s2: 'present', s4: 'present' }]], JSON.stringify(att));
  const att2 = cmd('عمر إيهاب وكريم عادل غابوا النهاردة');
  assert.deepEqual(att2.actions[0]?.attendance, { s2: 'absent', s4: 'absent' });
  assert.deepEqual(cmd('أرشف عمر إيهاب وكريم عادل').actions
    .map((a: any) => [a.type, a.studentId]),
    [['archive_student', 's2'], ['archive_student', 's4']]);
  assert.deepEqual(cmd('امسح عمر إيهاب وكريم عادل').actions
    .map((a: any) => [a.type, a.studentId]),
    [['delete_student', 's2'], ['delete_student', 's4']]);
}
console.log('ok two clocks / plural / archive-delete two');

// 5) Fresh: phone replace, two-student add, instant gaps.
{
  assert.deepEqual(cmd('امسح رقم ولي أمر عمر إيهاب وحط رقم جديد 01099998888').actions
    .map((a: any) => [a.type, a.studentId, a.parentPhone]),
    [['update_student', 's2', '01099998888']]);
  assert.deepEqual(cmd('ضيف طالب اسمه مريم خالد وطالب اسمه سارة علي لمجموعة جودي محمود').actions
    .map((a: any) => [a.type, a.name, a.groupId]),
    [['add_student', 'مريم خالد', 'g1'], ['add_student', 'سارة علي', 'g1']]);
  const sched = localInstantAnswer('مجموعة عمر إيهاب مواعيدها ايه؟', snap) || '';
  assert.ok(/السبت 18:00/.test(sched) && /كل أسبوع/.test(sched), sched);
  const هل = localInstantAnswer('هل مجموعة عمر إيهاب كل أسبوعين؟', snap) || '';
  assert.ok(/^لا/.test(هل) && /كل أسبوع/.test(هل), هل);
  const both = localInstantAnswer('عمر إيهاب فاضله كام حصة ويدفع كام؟', snap) || '';
  assert.ok(/فاضل/.test(both) && /600 جنيه/.test(both), both);
  // Snapshot carries normalized recurrence.
  assert.equal((snap.groups || []).find((g: any) => g.id === 'g2')?.scheduleRecurrence, 'weekly');
}
console.log('ok phone/two-student/instant');

console.log('review23Round29BoodyPortal: all ok');
