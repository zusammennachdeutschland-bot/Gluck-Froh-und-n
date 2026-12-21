/**
 * Review23 ROUND25 — Boody + students/portal. NEW only, deduped
 * against rounds 1-24. Own file, NOT wired into package.json.
 * Dangerous object-of-delete: «امسح/شيل رقم ولي أمر عمر» and
 * «احذف رقم مامتها» carded delete_student (local AND model);
 * «امسح اسم جودي» too; «شيل رابط بوابة»/«شارك رابط» dead.
 * Negation alternatives dead: «بلاش تحذف جودي أرشفها بس» and
 * «مش عايز أجل حصة عمر عايز ألغيها» executed NOTHING (local +
 * model stripped); «لا متعملش حصة لعمر اعمل لجودي بكرة 8 بليل»
 * asked to repeat name+time already given. Group ops model-only:
 * احذف/أرشف/كرر/انسخ مجموعة, رجع مجموعة من الأرشيف (answered
 * about the STUDENT), اعمل مجموعة جديدة باسم/يوم/ساعة/سعر.
 * Payments: سددت/خلصت اللي عليها/حسابها dead; بالمحفظة/أورانج
 * كاش recorded cash. Verbs dead: سكيب/عدي/فوت حصة, وخر/زود يوم/
 * نقص يوم, خلي/انقل/بدل حصة ليوم الاتنين, مجتش/مجاش, أرشفها
 * (pronoun), طلع X من مجموعة وحطه في Y, خلي/حول/طلع/نزل X لسنة.
 * Instant dead/wrong: قرب يخلص باقته, إجمالي اللي ليا/ليا كام
 * بره, كام بنت/ولد, مين في خامسة, نسبة غياب, امبارح, أكبر/أصغر
 * مجموعة, مين عليه أكتر/أقل, كام طالب/مجموعة نشطة, معاه مين.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

// Friday 2026-12-18 10:00 (same fixture family as round 24).
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 7', archived: true },
    { id: 's4', name: 'Karim Adel', nameAr: 'كريم عادل', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 100, archived: true },
  ],
  lessons: [
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'lp', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'present' } } },
    { id: 'la', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-04', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 1, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'absent' } } },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p4', studentId: 's4', groupId: 'g2', amountDue: 800, amountPaid: 800, status: 'paid', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];
const hist = [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }];

// 1) Delete verb + a FIELD object never deletes the student.
for (const q of ['امسح رقم ولي أمر عمر إيهاب', 'شيل رقم ولي أمر عمر إيهاب', 'فضي رقم ولي أمر عمر إيهاب']) {
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.studentId, a.parentPhone]),
    [['update_student', 's2', '']], q);
}
assert.deepEqual(cmd('احذف رقم مامتها', hist).actions.map((a: any) => [a.type, a.studentId, a.parentPhone]),
  [['update_student', 's1', '']]);
{
  const r = cmd('امسح اسم جودي محمود');
  assert.ok(r && !r.actions.some((a: any) => a.type === 'delete_student'), JSON.stringify(r));
  assert.ok(/اسم/.test(r.reply), r.reply);
}
assert.equal(model('امسح رقم ولي أمر عمر إيهاب', [{ type: 'delete_student', studentId: 's2' }]).length, 0,
  'model delete for a phone field stripped');
assert.equal(model('احذف رابط متابعة عمر إيهاب', [{ type: 'delete_student', studentId: 's2' }]).length, 0,
  'model delete for a portal link stripped');
assert.deepEqual(cmd('شيل رابط بوابة عمر إيهاب').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'revoke', 's2']]);
assert.deepEqual(cmd('شارك رابط متابعة عمر إيهاب').actions.map((a: any) => [a.type, a.op]),
  [['portal_link', 'copy']], 'share = copy/share sheet, link never in chat');
console.log('ok delete-object guard + portal share/revoke');

// 2) Negation-with-alternative executes the alternative.
assert.deepEqual(cmd('بلاش تحذف جودي محمود أرشفها بس').actions.map((a: any) => [a.type, a.studentId]),
  [['archive_student', 's1']]);
assert.deepEqual(cmd('مش عايز أجل حصة عمر إيهاب عايز ألغيها').actions.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l2']]);
assert.deepEqual(cmd('لا متعملش حصة لعمر إيهاب اعمل لجودي محمود بكرة 8 بليل').actions
  .map((a: any) => [a.type, a.groupId, a.date, a.time]),
  [['add_lesson', 'g1', '2026-12-19', '20:00']]);
assert.equal(model('بلاش تحذف جودي محمود أرشفها بس', [{ type: 'archive_student', studentId: 's1' }]).length, 1,
  'model archive alternative survives');
assert.equal(model('مش عايز أجل حصة عمر إيهاب عايز ألغيها', [{ type: 'cancel_lesson', lessonId: 'l2' }]).length, 1,
  'model cancel alternative survives');
assert.equal(model('مش عايز أجل حصة عمر إيهاب عايز ألغيها',
  [{ type: 'reschedule_lesson', lessonId: 'l2', date: '2026-12-20', time: '18:00' }]).length, 0,
  'negated reschedule still stripped');
console.log('ok negation alternatives');

// 3) Group ops card locally; new group from said name/day/time/price.
assert.deepEqual(cmd('احذف مجموعة عمر إيهاب').actions.map((a: any) => [a.type, a.groupId]),
  [['delete_group', 'g2']]);
assert.deepEqual(cmd('أرشف مجموعة جودي محمود').actions.map((a: any) => [a.type, a.groupId]),
  [['archive_group', 'g1']]);
assert.deepEqual(cmd('كرر مجموعة عمر إيهاب').actions.map((a: any) => [a.type, a.groupId]),
  [['duplicate_group', 'g2']]);
assert.deepEqual(cmd('انسخ مجموعة جودي محمود').actions.map((a: any) => [a.type, a.groupId]),
  [['duplicate_group', 'g1']]);
assert.deepEqual(cmd('رجع مجموعة جودي حسام من الأرشيف').actions.map((a: any) => [a.type, a.groupId]),
  [['unarchive_group', 'g3']], 'group unarchive, not the student');
assert.deepEqual(cmd('اعمل مجموعة جديدة اسمها النور يوم السبت الساعة 6 بليل سعر الحصة 200').actions
  .map((a: any) => [a.type, a.name, a.days, a.time, a.price]),
  [['add_group', 'النور', [6], '18:00', 200]]);
assert.deepEqual(cmd('ضيف مجموعة الأمل يوم الحد 5 بليل ب150').actions
  .map((a: any) => [a.type, a.name, a.days, a.time, a.price]),
  [['add_group', 'الأمل', [0], '17:00', 150]]);
{
  const r = cmd('اعمل مجموعة جديدة اسمها النور');
  assert.ok(r && r.actions.length === 0 && /يوم|ميعاد|الساعة/.test(r.reply),
    'missing day/time asked, never invented: ' + JSON.stringify(r));
}
console.log('ok group ops');

// 4) Settled-in-full statements record the real remaining; wallet
//    methods are never recorded as cash.
assert.deepEqual(cmd('جودي محمود سددت اللي عليها').actions.map((a: any) => [a.type, a.paymentId, a.amount]),
  [['record_payment', 'p1', 2000]]);
assert.deepEqual(cmd('جودي محمود خلصت حسابها').actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 2000]]);
assert.deepEqual(cmd('هي سددت اللي عليها', hist).actions.map((a: any) => [a.paymentId, a.amount]), [['p1', 2000]]);
assert.deepEqual(cmd('عمر إيهاب خلص اللي عليه').actions.map((a: any) => [a.paymentId, a.amount]), [['p2', 600]]);
assert.equal(cmd('عمر إيهاب دفع 200 بالمحفظة').actions[0].method, undefined, 'wallet is not cash');
assert.equal(cmd('عمر إيهاب دفع 200 أورانج كاش').actions[0].method, undefined, 'orange cash is not cash/vodafone');
assert.equal(model('عمر إيهاب دفع 200 بالمحفظة',
  [{ type: 'record_payment', paymentId: 'p2', amount: 200, method: 'cash' }])[0]?.method, undefined,
  'model cash for a wallet payment stripped');
console.log('ok settled-full + wallet method');

// 5) Fresh verbs: skip lesson, day shifts, weekday move, absence,
//    pronoun archive, move-from-to, grade moves.
for (const q of ['سكيب حصة جودي محمود', 'عدي حصة جودي محمود', 'فوت حصة جودي محمود']) {
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.lessonId]), [['cancel_lesson', 'l0']], q);
}
assert.deepEqual(cmd('وخر حصة عمر إيهاب يوم').actions.map((a: any) => [a.type, a.date]),
  [['reschedule_lesson', '2026-12-20']]);
assert.deepEqual(cmd('وخر حصة عمر إيهاب يومين').actions.map((a: any) => a.date), ['2026-12-21']);
assert.deepEqual(cmd('زود يوم على حصة عمر إيهاب').actions.map((a: any) => a.date), ['2026-12-20']);
assert.deepEqual(cmd('نقص يوم من حصة عمر إيهاب').actions.map((a: any) => a.date), ['2026-12-18']);
assert.deepEqual(cmd('خلي حصة عمر إيهاب يوم الاتنين الجاي').actions.map((a: any) => [a.type, a.date]),
  [['reschedule_lesson', '2026-12-21']]);
assert.deepEqual(cmd('انقل حصة عمر إيهاب ليوم الاتنين').actions.map((a: any) => a.date), ['2026-12-21']);
assert.deepEqual(cmd('بدل حصة عمر إيهاب ليوم الأحد').actions.map((a: any) => a.date), ['2026-12-20']);
assert.deepEqual(cmd('جودي محمود مجتش النهاردة').actions
  .map((a: any) => [a.type, a.lessonId, a.attendance?.s1]), [['save_lesson_report', 'l0', 'absent']]);
{
  const r = cmd('عمر إيهاب مجاش النهاردة');
  assert.ok(r && r.actions.length === 0 && /مفيش/.test(r.reply), 'no Omar lesson today: refuse ' + JSON.stringify(r));
}
assert.deepEqual(cmd('أرشفها', hist).actions.map((a: any) => [a.type, a.studentId]), [['archive_student', 's1']]);
assert.deepEqual(cmd('طلع كريم عادل من مجموعة عمر إيهاب وحطه في مجموعة جودي محمود').actions
  .map((a: any) => [a.type, a.studentId, a.groupId]), [['move_student', 's4', 'g1']]);
assert.deepEqual(cmd('خلي جودي محمود في سنة ستة').actions.map((a: any) => [a.type, a.studentId, a.grade]),
  [['update_student', 's1', 'Grade 6']]);
assert.deepEqual(cmd('حول جودي محمود لسنة ستة').actions.map((a: any) => a.grade), ['Grade 6']);
assert.deepEqual(cmd('طلع جودي محمود لسنة ستة').actions.map((a: any) => a.grade), ['Grade 6']);
assert.deepEqual(cmd('نزل جودي محمود لسنة رابعة').actions.map((a: any) => a.grade), ['Grade 4']);
console.log('ok fresh verbs');

// 6) Instant gaps answer from data.
{
  const soon = localInstantAnswer('مين قرب يخلص باقته؟', snap) || '';
  assert.ok(/عمر إيهاب/.test(soon), soon); // 2/4, 3 left incl. next; Judy 3/8, 6 left
  assert.ok(/عمر إيهاب/.test(localInstantAnswer('مين فاضله أقل حصص؟', snap) || ''));
  assert.ok(/2600/.test(localInstantAnswer('إجمالي اللي ليا كام؟', snap) || ''));
  assert.ok(/2600/.test(localInstantAnswer('ليا كام بره؟', snap) || ''));
  assert.ok(/2600/.test(localInstantAnswer('مجموع اللي على الطلاب كام؟', snap) || ''));
  assert.ok(/1/.test(localInstantAnswer('كام بنت عندي؟', snap) || ''), 'archived girl excluded');
  assert.ok(/2/.test(localInstantAnswer('كام ولد عندي؟', snap) || ''));
  assert.ok(/جودي محمود/.test(localInstantAnswer('البنات مين؟', snap) || ''));
  const boys = localInstantAnswer('الولاد مين؟', snap) || '';
  assert.ok(/عمر إيهاب/.test(boys) && /كريم عادل/.test(boys), boys);
  assert.ok(/جودي محمود/.test(localInstantAnswer('مين في خامسة؟', snap) || ''));
  assert.ok(/جودي محمود/.test(localInstantAnswer('طلبة خامسة مين؟', snap) || ''));
  assert.ok(/50/.test(localInstantAnswer('نسبة غياب جودي محمود كام؟', snap) || ''));
  assert.ok(/مفيش/.test(localInstantAnswer('امبارح كان عندي حصة مين؟', snap) || ''));
  assert.ok(/مفيش/.test(localInstantAnswer('كان عندي ايه امبارح؟', snap) || ''));
  const big = localInstantAnswer('مين أكبر مجموعة عندي؟', snap) || '';
  assert.ok(/Omar Ehab/.test(big) && /2/.test(big), big);
  const small = localInstantAnswer('مين أصغر مجموعة؟', snap) || '';
  assert.ok(/Judy Mahmoud/.test(small) && /1/.test(small), small);
  const most = localInstantAnswer('مين عليه أكتر فلوس؟', snap) || '';
  assert.ok(/جودي محمود/.test(most) && /2000/.test(most), most);
  const least = localInstantAnswer('مين عليه أقل فلوس؟', snap) || '';
  assert.ok(/عمر إيهاب/.test(least) && /600/.test(least), least);
  assert.ok(/3/.test(localInstantAnswer('كام طالب نشط عندي؟', snap) || ''));
  assert.ok(/2/.test(localInstantAnswer('كام مجموعة نشطة؟', snap) || ''));
  assert.ok(/كريم عادل/.test(localInstantAnswer('عمر إيهاب معاه مين؟', snap) || ''));
  assert.ok(/كريم عادل/.test(localInstantAnswer('عمر إيهاب بييجي مع مين؟', snap) || ''));
}
console.log('ok instant gaps');

console.log('review23Round25BoodyPortal: all ok');
