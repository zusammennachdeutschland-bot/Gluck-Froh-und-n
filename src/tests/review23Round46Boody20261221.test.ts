/**
 * Review23 ROUND46 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-45. Leads: طالبة جديدة / عملت الواجب / بتاخد
 * أيام ايه. Fresh probing: declarative «(في/عندي) طالبة جديدة
 * اسمها سارة» + «سارة طالبة جديدة» NULL, «ضيفلي طالبة جديدة
 * سارة في مجموعة X» lost the name, «هضيف…بكرة» clarified with
 * name «سارة أحمد بكرة», «ضيف…؟» lost the name, «اعمل مجموعة
 * لطالبة جديدة اسمها سارة» NULL; عملت/خلصت/حلت/سلمت الواجب,
 * ما عملتش (negation refusal), نص الواجب, نسيت الواجب,
 * الطالبات عملوا الواجب, مين عمل/ما عملش الواجب؟ all NULL or
 * refused, snapshot carried no homeworkDone at all, and the
 * parity executor wrote top-level boolean studentHomeworkDone
 * while report/portal read report.studentHomeworkDone yes/no;
 * بتاخد/بياخد أيام ايه, أيامها ايه, بتدرس أيام ايه NULL,
 * «بتاخد كام حصة في الأسبوع؟» answered the WHOLE week's
 * lessons; portal vacation/break/أجازة/استراحة/excluded/
 * unenrolled/former/alumni/sabbatical/منقطعة + flags/stamps
 * resurrected in Boody, publish, sweep and mint alike, and
 * sweep/mint still lagged terminated/removed/trashed/
 * مستبعدة/سابت/ملغية (publisher/guards already gone).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round46Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', parentPhone: '01001234567' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6', parentPhone: '01001112222' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }, { day: 'Wednesday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'lp1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '20:00', status: 'completed', durationMinutes: 60, report: { homework: 'صفحة 10', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'lpo', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-17', time: '18:00', status: 'completed', durationMinutes: 60, studentHomeworkDone: { s2: false } },
    { id: 'lph', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-17', time: '17:00', status: 'completed', durationMinutes: 60, report: { studentHomeworkDone: { s3: 'partial' } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap, h: any[] = []): any => parseLocalCommand(q, s, null, h);
const hw = (r: any) => (r?.actions || [])
  .filter((a: any) => a.type === 'app_command' && a.op === 'update_lesson_grades')
  .map((a: any) => [a.lessonId, a.studentId, a.homeworkDone]);

// 1) طالبة جديدة: declarative = add-student clarify/card with
// the real name; future/question never create garbage names.
{
  for (const q of ['طالبة جديدة اسمها سارة أحمد', 'في طالبة جديدة اسمها سارة أحمد',
    'عندي طالبة جديدة اسمها سارة أحمد', 'سارة أحمد طالبة جديدة',
    'طالب جديد اسمه كريم سامي', 'ضيف طالبة جديدة اسمها سارة أحمد؟']) {
    const r = cmd(q);
    assert.equal(r?.kind, 'clarify', `${q} -> ${JSON.stringify(r)}`);
    assert.equal(r.pending?.kind, 'add_student', q);
    assert.ok(['سارة أحمد', 'كريم سامي'].includes(r.pending.slots.name),
      `${q} -> ${JSON.stringify(r.pending.slots)}`);
    assert.deepEqual(r.pending.missing, ['group'], q);
  }
  // Name + group in one breath = one card, name never dropped.
  for (const q of ['ضيفلي طالبة جديدة سارة أحمد في مجموعة جودي محمود',
    'في طالبة جديدة اسمها سارة أحمد في مجموعة جودي محمود',
    'سارة أحمد طالبة جديدة في مجموعة جودي محمود']) {
    const r = cmd(q);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.name, a.groupId]),
      [['add_student', 'سارة أحمد', 'g1']], `${q} -> ${JSON.stringify(r)}`);
  }
  // Grade/phone ride the declarative clarify.
  const gp = cmd('عندي طالبة جديدة اسمها سارة أحمد سنة خامسة رقمها 01009998888');
  assert.equal(gp?.pending?.slots?.name, 'سارة أحمد', JSON.stringify(gp));
  assert.equal(gp?.pending?.slots?.grade, 'Grade 5', JSON.stringify(gp));
  assert.equal(gp?.pending?.slots?.parentPhone, '01009998888', JSON.stringify(gp));
  // Future: no card/clarify now, no «بكرة» glued to the name.
  for (const q of ['هضيف طالبة جديدة اسمها سارة أحمد بكرة',
    'في طالبة جديدة هتيجي من الأسبوع الجاي اسمها سارة أحمد']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && r.kind !== 'clarify'
      && /سارة أحمد/.test(r.reply) && !/سارة أحمد بكرة/.test(r.reply),
      `${q} -> ${JSON.stringify(r)}`);
  }
  // Already-registered name is truth, never a duplicate card.
  for (const q of ['جودي محمود طالبة جديدة', 'في طالبة جديدة اسمها جودي محمود']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && r.kind !== 'clarify'
      && /جودي محمود/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  // Group for a new student asks day/time naming HER, not null.
  const g = cmd('اعمل مجموعة لطالبة جديدة اسمها سارة أحمد');
  assert.ok(g && !g.actions?.length && /سارة أحمد/.test(g.reply)
    && /يوم|الساعة/.test(g.reply), JSON.stringify(g));
  const g2 = cmd('اعمل مجموعة لطالبة جديدة اسمها سارة أحمد يوم الجمعة الساعة 5');
  assert.deepEqual(g2?.actions?.map((a: any) => [a.type, a.name]),
    [['add_group', 'سارة أحمد']], JSON.stringify(g2));
  // Negation still refuses.
  const neg = cmd('ما تضيفش طالبة جديدة اسمها سارة أحمد');
  assert.ok(neg && !neg.actions?.length && neg.kind !== 'clarify', JSON.stringify(neg));
}
console.log('ok طالبة جديدة');

// 2) عملت الواجب: card on her latest started lesson; ما عملتش
// is a recorded NO, never the negation refusal; نص = partial.
{
  for (const q of ['جودي محمود عملت الواجب', 'جودي محمود عملت الواجب النهاردة',
    'جودي محمود خلصت الواجب', 'جودي محمود حلت الواجب', 'جودي محمود سلمت الواجب',
    'جودي محمود جابت الواجب', 'جودي محمود عملت الواجب كله'])
    assert.deepEqual(hw(cmd(q)), [['l5', 's1', true]], q);
  assert.deepEqual(hw(cmd('عمر إيهاب عمل الواجب')), [['lo0', 's2', true]]);
  for (const q of ['جودي محمود ما عملتش الواجب', 'جودي محمود لسه ما عملتش الواجب',
    'جودي محمود نسيت الواجب', 'جودي محمود ما حلتش الواجب'])
    assert.deepEqual(hw(cmd(q)), [['l5', 's1', false]], q);
  assert.deepEqual(hw(cmd('جودي محمود عملت نص الواجب')), [['l5', 's1', 'partial']]);
  assert.deepEqual(hw(cmd('جودي محمود عملت جزء من الواجب')), [['l5', 's1', 'partial']]);
  // Bulk girls: both, never Omar.
  assert.deepEqual(hw(cmd('الطالبات عملوا الواجب')).sort(),
    [['l5', 's1', true], ['lph', 's3', true]].sort());
  // Attendance in the same breath rides along, homework kept.
  const both = cmd('جودي محمود عملت الواجب وكانت موجودة النهاردة');
  assert.deepEqual(hw(both), [['l5', 's1', true]], JSON.stringify(both));
  assert.ok((both.actions || []).some((a: any) => a.type === 'save_lesson_report'
    && a.attendance?.s1 === 'present'), JSON.stringify(both));
  // Question/future never card.
  for (const q of ['جودي محمود هتعمل الواجب بكرة', 'جودي محمود هتحل الواجب النهاردة بالليل']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
  // Snapshot carries homeworkDone (report yes/no/partial +
  // top-level boolean alike) so answers/model can read truth.
  const lp1 = snap.recentLessons.find((l: any) => l.id === 'lp1');
  const lpo = snap.recentLessons.find((l: any) => l.id === 'lpo');
  assert.equal(lp1?.homeworkDone?.s1, 'yes', JSON.stringify(lp1));
  assert.equal(lpo?.homeworkDone?.s2, 'no', JSON.stringify(lpo));
  // Instant truth from the latest recorded check per student.
  const q1 = localInstantAnswer('جودي محمود عملت الواجب؟', snap, []);
  assert.ok(q1 && /جودي محمود/.test(q1) && /عملت|خلصت|تم/.test(q1), String(q1));
  const q2 = localInstantAnswer('عمر إيهاب عمل الواجب؟', snap, []);
  assert.ok(q2 && /عمر إيهاب/.test(q2) && /ما عملش|لم|لسه/.test(q2), String(q2));
  const who = localInstantAnswer('مين عمل الواجب؟', snap, []);
  assert.ok(who && /جودي محمود/.test(who) && !/عمر/.test(who), String(who));
  const whoNot = localInstantAnswer('مين ما عملش الواجب؟', snap, []);
  assert.ok(whoNot && /عمر إيهاب/.test(whoNot) && !/جودي محمود/.test(whoNot), String(whoNot));
  const rWhoNot = cmd('مين ما عملش الواجب؟');
  assert.ok(!rWhoNot?.actions?.length
    && !/مش هنفذ/.test(rWhoNot?.reply || ''), JSON.stringify(rWhoNot));
  // Executor writes the report shape report/portal actually read.
  const { executeParityAction } = await import('../utils/boodyParity');
  let saved: any = null;
  const app: any = {
    lessons: [{ id: 'l5', groupId: 'g1', report: { homework: 'صفحة 12' } }],
    updateLesson: async (_id: string, patch: any) => { saved = patch; },
  };
  await executeParityAction(
    { type: 'app_command', op: 'update_lesson_grades', lessonId: 'l5', studentId: 's1', homeworkDone: true, label: 'x' },
    app, {}, [], '2026-12-18');
  assert.equal(saved?.report?.studentHomeworkDone?.s1, 'yes', JSON.stringify(saved));
  assert.equal(saved?.report?.homework, 'صفحة 12', JSON.stringify(saved));
  await executeParityAction(
    { type: 'app_command', op: 'update_lesson_grades', lessonId: 'l5', studentId: 's1', homeworkDone: 'partial', label: 'x' },
    app, {}, [], '2026-12-18');
  assert.equal(saved?.report?.studentHomeworkDone?.s1, 'partial', JSON.stringify(saved));
}
console.log('ok عملت الواجب');

// 3) بتاخد أيام ايه: her fixed days/times, named/pronoun;
// bare shared name asks; كام حصة في الأسبوع = HER slots.
{
  for (const q of ['جودي محمود بتاخد أيام ايه؟', 'جودي محمود بتاخد ايام ايه',
    'جودي محمود أيامها ايه؟', 'جودي محمود بتدرس أيام ايه؟',
    'جودي محمود بتاخد يوم ايه؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /الجمعة/.test(r) && /الأربعاء/.test(r) && /21:15/.test(r)
      && !/Judy Hossam|17:00/.test(r), `${q} -> ${r}`);
  }
  const omar = localInstantAnswer('عمر إيهاب بياخد أيام ايه؟', snap, []);
  assert.ok(omar && /السبت/.test(omar) && /18:00/.test(omar), String(omar));
  const pron = localInstantAnswer('هي بتاخد أيام ايه؟', snap, [
    { role: 'user', text: 'جودي محمود عندها حصة امتى؟' },
    { role: 'assistant', text: 'جودي محمود حصتها الجاية الأربعاء.' },
  ]);
  assert.ok(pron && /الجمعة/.test(pron) && /الأربعاء/.test(pron), String(pron));
  const bare = localInstantAnswer('جودي بتاخد أيام ايه؟', snap, []);
  assert.ok(bare && /جودي محمود/.test(bare) && /جودي حسام/.test(bare)
    && !/21:15/.test(bare), String(bare));
  for (const q of ['جودي محمود بتاخد كام حصة في الأسبوع؟',
    'جودي محمود عندها كام حصة أسبوعيا؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /2|حصتين/.test(r) && /الجمعة/.test(r) && !/Omar/.test(r),
      `${q} -> ${r}`);
  }
  const one = localInstantAnswer('عمر إيهاب بياخد كام حصة في الأسبوع؟', snap, []);
  assert.ok(one && /1|حصة واحدة/.test(one) && /السبت/.test(one), String(one));
}
console.log('ok بتاخد أيام ايه');

// 4) Portal vacation/break/excluded family gone everywhere;
// sweep/mint catch up terminated/removed/trashed/مستبعدة/سابت.
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'vacation' }, { status: 'أجازة' }, { status: 'في أجازة' },
    { status: 'on_break' }, { status: 'break' }, { status: 'استراحة' },
    { status: 'في استراحة' }, { status: 'excluded' }, { status: 'unenrolled' },
    { status: 'غير مسجلة' }, { status: 'former' }, { status: 'alumni' },
    { status: 'sabbatical' }, { status: 'gap_year' },
    { status: 'leave_of_absence' }, { status: 'medical_leave' },
    { status: 'إجازة مرضية' }, { status: 'منقطعة' }, { status: 'انقطعت' },
    { status: 'terminated' }, { status: 'removed' }, { status: 'trashed' },
    { status: 'مستبعدة' }, { status: 'سابت' }, { status: 'ملغية' },
    { vacation: true }, { onBreak: true }, { excluded: true },
    { unenrolled: true }, { vacationAt: '2026-12-01' },
    { breakAt: '2026-12-01' }, { excludedAt: '2026-12-01' },
  ];
  for (const extra of spellings) {
    assert.equal(isPortalStudentGoneRecord({ ...student, ...extra }), true,
      `gone ${JSON.stringify(extra)}`);
    if ((extra as any).status)
      assert.throws(() => assertPortalStudentNotArchived((extra as any).status),
        /مؤرشف/, JSON.stringify(extra));
    const dirty: any = JSON.parse(JSON.stringify(base));
    Object.assign(dirty.students[0], extra);
    const snapD = buildAssistantSnapshot(dirty, new Date(2026, 11, 18, 10, 0));
    for (const q of ['ابعت رابط بوابة جودي محمود',
      'جودي محمود كانت موجودة النهاردة']) {
      const r: any = parseLocalCommand(q, snapD, null, []);
      assert.ok(!r?.actions?.length, `boody ${JSON.stringify(extra)} ${q} -> ${JSON.stringify(r)}`);
    }
  }
  // Publish refuses (subset: each refusal is local, no network).
  for (const extra of [{ status: 'vacation' }, { status: 'أجازة' },
    { status: 'excluded' }, { onBreak: true }, { status: 'منقطعة' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ vacation: false }), false);
  assert.equal(isPortalStudentGoneRecord({ breakAt: '' }), false);
}
console.log('ok portal vacation/break/excluded');
console.log('review23Round46Boody20261221: all passed');
