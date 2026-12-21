/**
 * Review23 ROUND24 — Boody + students/portal. NEW only, deduped
 * against rounds 1-23. Own file, NOT wired into package.json.
 * Student ops were model-only (شيل/احذف/أرشف/رجع من الأرشيف/غير
 * اسم/عدل رقم ولي أمر local-null) and «افتح بوابة X» opened the
 * profile (بوابة متابعة dead). Fresh verbs dead: زق/رحل/ثبت/نزل/
 * لغ/طير حصة, حول لمجموعة, علم حاضرة, غلي/رخص لN. Wrong targets:
 * «بتاعة يوم الجمعة الجاية» cancelled TODAY, «بتاعة بكرة» (no such
 * lesson) fell to the model, «أطول ربع ساعة» set duration 15,
 * «أجل ساعة بدري» asked لامتى, «نص ساعة متأخر» hit attendance,
 * «بلاش تلغي عمر، أجلها للأحد» asked مين (لها inside أجلها read
 * as a female pronoun), «الغي… واعملها بكرة» half-dropped.
 * Payments: «هي دفعت الباقي كله / هو دفع نص اللي عليه» answered
 * the due, «X وY دفعوا 300 و200» dead, باي بال recorded cash.
 * Instant: غابت امتى آخر مرة answered the PRESENT lesson, نسبة
 * حضور/حضرت قد ايه/بتيجي امتى/مواعيد/حصصها امتى/هي في مجموعة
 * مين/مين في سنة تسعة/المؤرشفين/مين خلص دفع/الأسبوع الجاي/
 * رقم ولي أمر/مين معندوش رابط all dead or clarified wrongly.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

// Friday 2026-12-18 10:00. Judy today 09:00 + Fri 25th; Omar Sat
// 19th; Judy Hossam archived; Karim in Omar's group, fully paid.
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

// 1) Student ops card locally (dangerous = card, never auto-claim).
assert.deepEqual(cmd('شيل جودي محمود').actions.map((a: any) => [a.type, a.studentId]), [['delete_student', 's1']]);
assert.deepEqual(cmd('احذف طالب عمر إيهاب').actions.map((a: any) => [a.type, a.studentId]), [['delete_student', 's2']]);
assert.deepEqual(cmd('امسح جودي محمود من البرنامج').actions.map((a: any) => a.type), ['delete_student']);
assert.deepEqual(cmd('أرشف جودي محمود').actions.map((a: any) => [a.type, a.studentId]), [['archive_student', 's1']]);
assert.deepEqual(cmd('رجع جودي حسام من الأرشيف').actions.map((a: any) => [a.type, a.studentId]), [['unarchive_student', 's3']]);
assert.deepEqual(cmd('فك أرشفة جودي حسام').actions.map((a: any) => [a.type, a.studentId]), [['unarchive_student', 's3']]);
assert.equal(cmd('شيل كريم عادل من مجموعة عمر إيهاب'), null, 'remove-from-group is not delete');
assert.equal(cmd('احذف حصة جودي محمود').actions[0].type, 'delete_lesson', 'lesson delete unchanged');
assert.equal(cmd('احذف طالبة جودي محمود وابعت رابط بوابتها واتساب'), null,
  'delete+send-link half never dropped locally (round-22 routing)');
console.log('ok student ops');

// 2) Rename + parent phone are local cards; phone only from his words.
assert.deepEqual(cmd('غير اسم جودي محمود لجودي محمود علي').actions
  .map((a: any) => [a.type, a.studentId, a.name]), [['update_student', 's1', 'جودي محمود علي']]);
assert.deepEqual(cmd('عدل اسم عمر إيهاب لعمر إيهاب محمد').actions
  .map((a: any) => [a.type, a.name]), [['update_student', 'عمر إيهاب محمد']]);
assert.deepEqual(cmd('عدل رقم ولي أمر عمر إيهاب ل01098765432').actions
  .map((a: any) => [a.type, a.studentId, a.parentPhone]), [['update_student', 's2', '01098765432']]);
assert.deepEqual(cmd('خلي رقم ولي أمر جودي محمود 01011112222').actions
  .map((a: any) => [a.type, a.parentPhone]), [['update_student', '01011112222']]);
assert.deepEqual(cmd('غير رقم مامتها ل01098765432', hist).actions
  .map((a: any) => [a.type, a.studentId, a.parentPhone]), [['update_student', 's1', '01098765432']]);
assert.equal(model('عدل رقم ولي أمر عمر إيهاب',
  [{ type: 'update_student', studentId: 's2', parentPhone: '01099998888' }]).length, 0,
  'model-invented phone stripped');
assert.equal(model('عدل رقم ولي أمر عمر إيهاب ل01098765432',
  [{ type: 'update_student', studentId: 's2', parentPhone: '01098765432' }]).length, 1);
console.log('ok rename + phone');

// 3) افتح بوابة X opens HER portal link, not her profile.
for (const q of ['افتح بوابة جودي محمود', 'افتح بوابة متابعة عمر إيهاب', 'وريني بوابة جودي محمود']) {
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.op]),
    [['portal_link', 'open']], q);
}
assert.deepEqual(cmd('افتح بوابة أولياء الأمور').actions.map((a: any) => [a.type, a.tab]),
  [['navigate', 'parentPortal']], 'page open unchanged');
console.log('ok portal open');

// 4) Fresh lesson/student verbs execute, never navigate/answer.
// Round-33 supersedes: bare زق with today's lesson started +
// a future one asks which, never silently moves the started.
assert.deepEqual(cmd('زق حصة جودي محمود لبكرة').actions, []);
assert.ok(/بدأت/.test(cmd('زق حصة جودي محمود لبكرة').reply));
assert.deepEqual(cmd('زق حصة جودي محمود الجاية لبكرة').actions.map((a: any) => [a.type, a.lessonId, a.date]),
  [['reschedule_lesson', 'l1', '2026-12-19']]);
assert.deepEqual(cmd('رحل حصة عمر إيهاب للأحد').actions.map((a: any) => [a.type, a.lessonId, a.date]),
  [['reschedule_lesson', 'l2', '2026-12-20']]);
assert.deepEqual(cmd('ثبت حصة لجودي محمود بكرة 8 بليل').actions.map((a: any) => [a.type, a.date, a.time]),
  [['add_lesson', '2026-12-19', '20:00']]);
assert.deepEqual(cmd('نزل حصة لجودي محمود بكرة 7 بليل').actions.map((a: any) => [a.type, a.time]),
  [['add_lesson', '19:00']]);
assert.deepEqual(cmd('لغ حصة جودي محمود').actions.map((a: any) => [a.type, a.lessonId]), [['cancel_lesson', 'l0']]);
assert.deepEqual(cmd('طير حصة عمر إيهاب').actions.map((a: any) => [a.type, a.lessonId]), [['cancel_lesson', 'l2']]);
assert.deepEqual(cmd('حول عمر إيهاب لمجموعة جودي محمود').actions.map((a: any) => [a.type, a.studentId, a.groupId]),
  [['move_student', 's2', 'g1']]);
assert.deepEqual(cmd('علم على جودي محمود حاضرة').actions
  .map((a: any) => [a.type, a.lessonId, a.attendance?.s1]), [['save_lesson_report', 'l0', 'present']]);
assert.deepEqual(cmd('غلي حصة جودي محمود ل200').actions.map((a: any) => [a.type, a.pricePerSession]),
  [['update_group', 200]]);
assert.deepEqual(cmd('رخص حصة عمر إيهاب ل150').actions.map((a: any) => [a.type, a.pricePerSession]),
  [['update_group', 150]]);
{
  const r = cmd('ضيف طالبة جديدة اسمها سارة علي في سنة ستة لجروب عمر إيهاب');
  assert.deepEqual(r.actions.map((a: any) => [a.type, a.name, a.grade]),
    [['add_student', 'سارة علي', 'Grade 6']]);
  const r2 = cmd('سجل طالب جديد اسمه يوسف حسن في جروب عمر إيهاب');
  assert.deepEqual(r2.actions.map((a: any) => [a.type, a.name]), [['add_student', 'يوسف حسن']]);
}
console.log('ok fresh verbs');

// 5) Wrong-target fixes: weekday-next, explicit-day refusal, shifts.
assert.deepEqual(cmd('الغي حصة جودي محمود بتاعة يوم الجمعة الجاية').actions.map((a: any) => a.lessonId),
  ['l1'], 'next Friday is the 25th, never today');
assert.deepEqual(cmd('امسح حصة جودي محمود بتاعة الجمعة الجاية').actions.map((a: any) => a.lessonId), ['l1']);
{
  const r = cmd('الغي حصة جودي محمود بتاعة بكرة');
  assert.equal(r.actions.length, 0, 'no tomorrow lesson: refuse, never model-guess');
  assert.ok(/مفيش/.test(r.reply), r.reply);
}
assert.deepEqual(cmd('أجل حصة عمر إيهاب ساعة بدري').actions.map((a: any) => [a.type, a.date, a.time]),
  [['reschedule_lesson', '2026-12-19', '17:00']]);
assert.deepEqual(cmd('أجل حصة عمر إيهاب نص ساعة متأخر').actions.map((a: any) => [a.type, a.time]),
  [['reschedule_lesson', '18:30']]);
assert.deepEqual(cmd('خلي حصة عمر إيهاب أطول ربع ساعة').actions.map((a: any) => a.durationMinutes), [75]);
assert.deepEqual(cmd('خلي حصة عمر إيهاب أقصر ربع ساعة').actions.map((a: any) => a.durationMinutes), [45]);
assert.deepEqual(cmd('قدم حصة عمر إيهاب للنهاردة').actions.map((a: any) => [a.type, a.date]),
  [['reschedule_lesson', '2026-12-18']]);
assert.deepEqual(cmd('بلاش تلغي حصة عمر إيهاب، أجلها للأحد').actions.map((a: any) => [a.type, a.lessonId, a.date]),
  [['reschedule_lesson', 'l2', '2026-12-20']], 'negation alternative executes for Omar');
assert.deepEqual(cmd('الغي حصة جودي محمود واعملها بكرة 8 بليل').actions.map((a: any) => a.type),
  ['cancel_lesson', 'add_lesson'], 'both halves card');
console.log('ok wrong targets');

// 6) Relative/pronoun/plural payments record the real amounts.
assert.deepEqual(cmd('هي دفعت الباقي كله', hist).actions.map((a: any) => [a.type, a.paymentId, a.amount]),
  [['record_payment', 'p1', 2000]]);
assert.deepEqual(cmd('هو دفع نص اللي عليه', [{ role: 'user', text: 'عمر إيهاب عليه كام؟' }])
  .actions.map((a: any) => [a.type, a.paymentId, a.amount]), [['record_payment', 'p2', 300]]);
assert.deepEqual(cmd('جودي محمود وعمر إيهاب دفعوا 300 و200').actions
  .map((a: any) => [a.paymentId, a.amount]), [['p1', 300], ['p2', 200]]);
assert.deepEqual(cmd('عمر إيهاب دفع 200 باي بال').actions.map((a: any) => a.method), ['paypal']);
assert.equal(localInstantAnswer('هي دفعت الباقي كله', snap, hist), null, 'statement not due answer');
console.log('ok payments');

// 7) Instant gaps answer from data; absent means absent.
{
  const ans = localInstantAnswer('جودي محمود غابت امتى آخر مرة؟', snap) || '';
  assert.ok(/2026-12-04/.test(ans) && !/2026-12-11/.test(ans), ans);
  const pct = localInstantAnswer('نسبة حضور جودي محمود كام؟', snap) || '';
  assert.ok(/50/.test(pct), pct); // 1 present, 1 absent
  assert.ok(/1/.test(localInstantAnswer('جودي محمود حضرت قد ايه؟', snap) || ''));
}
assert.ok(/21:15|الجمعة/.test(localInstantAnswer('جودي محمود بتيجي امتى؟', snap) || ''));
assert.ok(/18:00|السبت/.test(localInstantAnswer('مواعيد عمر إيهاب ايه؟', snap) || ''));
assert.ok(/2026-12-25/.test(localInstantAnswer('حصصها امتى؟', snap, hist) || ''), 'pronoun schedule');
assert.ok(/Judy Mahmoud/.test(localInstantAnswer('هي في مجموعة مين؟', snap, hist) || ''));
{
  const ans = localInstantAnswer('مين في سنة تسعة؟', snap) || '';
  assert.ok(/عمر إيهاب/.test(ans) && /كريم عادل/.test(ans), ans);
  assert.ok(/2/.test(localInstantAnswer('كام طالب في سنة تسعة؟', snap) || ''));
  assert.ok(/جودي حسام/.test(localInstantAnswer('الطلاب المؤرشفين مين؟', snap) || ''));
  assert.ok(/كريم عادل/.test(localInstantAnswer('مين خلص دفع؟', snap) || ''));
  assert.ok(/1/.test(localInstantAnswer('حصص الأسبوع الجاي كام؟', snap) || ''), 'only Fri 25th in next 7-13d');
  const ph = localInstantAnswer('رقم ولي أمر عمر إيهاب ايه؟', snap) || '';
  assert.ok(/مسجل/.test(ph) && !/01012345678/.test(ph), ph); // presence only, never digits in chat
  assert.ok(/مفيش|مش مسجل/.test(localInstantAnswer('جودي محمود عندها رقم ولي أمر؟', snap) || ''));
  const noLink = localInstantAnswer('مين معندوش رابط متابعة؟', snap) || '';
  assert.ok(noLink && !/رابط ولي أمر مين/.test(noLink), noLink);
}
console.log('ok instant gaps');

console.log('review23Round24BoodyPortal: all ok');
