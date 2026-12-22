/**
 * Review23 ROUND50 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-49. Fresh probing: «جابت 90%»/«تسعين في المية»/
 * «90 في المية في الامتحان» carded a 540-EGP payment (90% of
 * the due!), «درجتها 9/10»/«جابت امتياز» NULL; «واجبها اتعمل»
 * (pronoun) answered about lesson completion, «خلصت الواجب
 * كله إلا سؤال»/«الواجب خلصان»/«حلت الواجب كله صح» NULL,
 * «ما عملتش غير نص الواجب» negation-refused; «جات على
 * الوقت»/«كانت معانا على الزوم»/«دخلت الزوم وخرجت» NULL,
 * «ما ظهرتش النهاردة» refused; «بعتت 300 على انستا باي»
 * (spaced) recorded method CASH, «دفعت على مرتين 150 و150»
 * recorded 150 only; corrections «سجل جودي حاضرة لا عمر»
 * marked JUDY (correction ignored), «حصة لجودي بكرة 9 لا
 * جودي حسام» NULL; facts أعلى/أقل درجة answered LAST grade,
 * «حضرت كام مرة؟» cmd-hijacked to today's attendance,
 * عمرها/ولي أمرها NULL, آخر مرة غابت said 2026-12-09 while
 * today 2026-12-18 is marked absent; portal expelled_student/
 * deactivated_account/frozen_account/membership_cancelled/
 * plan_cancelled/removed_student/account_closed/membership_
 * ended/registration_cancelled + Arabic اتفصلت/اتوقفت/حسابها
 * اتقفل/اشتراكها اتلغى + German ausgeschlossen/deaktiviert/
 * vom Kurs entfernt + flags terminated/membershipCancelled/
 * accountClosed + stamps terminatedAt/deactivatedAt/
 * membershipCancelledAt/subscriptionCancelledAt/accountClosedAt
 * resurrected (guards even disagreed: terminated flag live=false
 * but gone=false).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round50Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', level: 'A1.2', parentPhone: '01001234567', parentName: 'أم جودي', age: 11, school: 'مدرسة النور', joinedDate: '2026-09-01' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321', joinedDate: '2026-10-01' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6', parentPhone: '01001112222', joinedDate: '2026-09-15' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }, { day: 'Wednesday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'lp0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-09', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' }, studentExamGrade: { s1: 7 }, homework: 'صفحة 5', studentHomeworkDone: { s1: 'no' } } },
    { id: 'lp1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'present' }, studentExamGrade: { s1: 9 }, studentDictationGrade: { s1: 8 },
        homework: 'صفحة 10', taught: 'Wohnen', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'lph', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-17', time: '17:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s3: 'present' }, studentExamGrade: { s3: 7 } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' } } },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s2: 'late' }, studentHomeworkDone: { s2: 'no' } } },
    { id: 'lf3', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf2', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'lof', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p0', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 600, status: 'paid', paidDate: '2026-11-20' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 200, amountPaid: 200, status: 'paid', paidDate: '2026-12-17' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap, h: any[] = []): any => parseLocalCommand(q, s, null, h);
const acts = (r: any) => (r?.actions || []).map((a: any) =>
  [a.type, a.op || null, a.lessonId || null, a.studentId || null,
   a.exam ?? null, a.dictation ?? null, a.homeworkGrade ?? null,
   a.homeworkDone ?? null, a.amount ?? null, a.method || null,
   a.date || null, a.time || null,
   a.attendance ? JSON.stringify(a.attendance) : null]);
const grade = (kind: string, val: number, lesson = 'l5', stu = 's1') =>
  [['app_command', 'update_lesson_grades', lesson, stu,
    kind === 'exam' ? val : null, kind === 'dictation' ? val : null,
    kind === 'homeworkGrade' ? val : null, null, null, null, null, null, null]];
const hw = (done: any) =>
  [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, null, done, null, null, null, null, null]];
const att = (lesson: string, stu: string, v: string) =>
  [['save_lesson_report', null, lesson, null, null, null, null, null, null, null, null, null,
    JSON.stringify({ [stu]: v })]];
const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];

// 1) Percent grades: grade card as said, NEVER 90% of the due.
{
  for (const q of ['جودي محمود جابت 90%', 'جودي محمود جابت ٩٠٪',
    'جودي محمود جابت تسعين في المية', 'جودي محمود جابت 90 في المية في الامتحان',
    'جودي محمود درجتها 90%', 'جودي محمود درجتها تسعين في المية'])
    assert.deepEqual(acts(cmd(q)), grade('exam', 90), q);
  assert.deepEqual(acts(cmd('جودي محمود خدت 85% في الإملاء')), grade('dictation', 85));
  assert.deepEqual(acts(cmd('جودي محمود جابت 80% في الواجب')), grade('homeworkGrade', 80));
  assert.deepEqual(acts(cmd('هي جابت 90%', snap, hF)), grade('exam', 90));
  assert.deepEqual(acts(cmd('جودي محمود درجتها 9/10')), grade('exam', 9));
  for (const q of ['جودي محمود جابت 90%', 'جودي محمود جابت تسعين في المية'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // Qualitative grade: ask the number, never invent one.
  for (const q of ['جودي محمود جابت امتياز', 'جودي محمود جابت جيد جدا']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /كام|الرقم/.test(r.reply || ''), `${q} -> ${JSON.stringify(r)}`);
  }
  // Impossible percent asks, never cards money.
  const bad = cmd('جودي محمود جابت 120%');
  assert.ok(bad && !bad.actions?.length, JSON.stringify(bad));
}
console.log('ok درجات نسبة');

// 2) Homework fresh forms + pronoun واجبها.
{
  assert.deepEqual(acts(cmd('واجبها اتعمل', snap, hF)), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود خلصت الواجب كله إلا سؤال')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود الواجب خلصان')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود ما عملتش غير نص الواجب')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود حلت الواجب كله صح')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب كله غلط')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود سلمت الواجب')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود ما سلمتش الواجب')), hw(false));
}
console.log('ok واجب جديد');

// 3) Attendance fresh forms; brief join asks, never guesses.
{
  assert.deepEqual(acts(cmd('جودي محمود جات على الوقت')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود وصلت بدري')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت معانا على الزوم')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود ما ظهرتش النهاردة')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('عمر إيهاب ما ظهرش النهاردة')), att('lo0', 's2', 'absent'));
  const brief = cmd('جودي محمود دخلت الزوم وخرجت على طول');
  assert.ok(brief && !brief.actions?.length && /حاضر|غايب/.test(brief.reply || ''),
    JSON.stringify(brief));
}
console.log('ok حضور جديد');

// 4) Payment method as said (spaced انستا باي) + installments total.
{
  const pay = (amount: number, method: string) =>
    [['record_payment', null, null, null, null, null, null, null, amount, method, null, null, null]];
  assert.deepEqual(acts(cmd('جودي محمود بعتت 300 على انستا باي')), pay(300, 'instapay'));
  assert.deepEqual(acts(cmd('جودي محمود دفعت 300 انستاباي')), pay(300, 'instapay'));
  assert.deepEqual(acts(cmd('جودي محمود بعتت 300 فودافون كاش')), pay(300, 'vodafone_cash'));
  assert.deepEqual(acts(cmd('جودي محمود دفعت 300 على فودافون')), pay(300, 'vodafone_cash'));
  assert.deepEqual(acts(cmd('جودي محمود حولت 300 تحويل بنكي')), pay(300, 'bank_transfer'));
  assert.deepEqual(acts(cmd('جودي محمود دفعت كاش 300')), pay(300, 'cash'));
  for (const q of ['جودي محمود دفعت على مرتين 150 و150',
    'جودي محمود دفعت 150 و150']) {
    const r = cmd(q);
    assert.equal(r?.actions?.length, 1, `${q} -> ${JSON.stringify(r)}`);
    assert.equal(r.actions[0].amount, 300, q);
  }
}
console.log('ok طريقة دفع وأقساط');

// 5) Student-target corrections win over the first name.
{
  assert.deepEqual(acts(cmd('سجل جودي محمود حاضرة لا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('اعمل جودي محمود غايبة لا عمر إيهاب')), att('lo0', 's2', 'absent'));
  const add = cmd('حصة لجودي محمود بكرة الساعة 9 لا جودي حسام');
  assert.equal(add?.actions?.length, 1, JSON.stringify(add));
  assert.equal(add.actions[0].type, 'add_lesson');
  assert.equal(add.actions[0].date, '2026-12-19');
  assert.equal(add.actions[0].time, '09:00');
  assert.ok(add.actions[0].groupId === 'g3' || add.actions[0].studentId === 's3',
    JSON.stringify(add.actions[0]));
}
console.log('ok تصحيح طالب');

// 6) Facts: highest/lowest grade, counts, age, parent, last absence.
{
  const hi = localInstantAnswer('جودي محمود أعلى درجة جابتها كام؟', snap, []);
  assert.ok(hi && /9/.test(hi) && /أعلى/.test(hi), String(hi));
  const lo = localInstantAnswer('جودي محمود أقل درجة جابتها كام؟', snap, []);
  assert.ok(lo && /7/.test(lo) && /أقل/.test(lo), String(lo));
  const cnt = cmd('جودي محمود حضرت كام مرة؟');
  assert.ok(cnt && !cnt.actions?.length && /1/.test(cnt.reply || '')
    && !/حضورها متسجل النهاردة/.test(cnt.reply || ''), JSON.stringify(cnt));
  const age = localInstantAnswer('جودي محمود عمرها كام؟', snap, []);
  assert.ok(age && /11/.test(age), String(age));
  const ageO = localInstantAnswer('عمر إيهاب عمره كام؟', snap, []);
  assert.ok(ageO && /مش مسجل|مفيش/.test(ageO), String(ageO));
  const parent = localInstantAnswer('جودي محمود ولي أمرها مين؟', snap, []);
  assert.ok(parent && /أم جودي/.test(parent) && !/01001234567/.test(parent), String(parent));
  const parentO = localInstantAnswer('عمر إيهاب ولي أمره مين؟', snap, []);
  assert.ok(parentO && /مش مسجل|مفيش/.test(parentO) && !/01007654321/.test(parentO), String(parentO));
  const lastAbs = localInstantAnswer('جودي محمود آخر مرة غابت امتى؟', snap, []);
  assert.ok(lastAbs && /2026-12-18/.test(lastAbs), String(lastAbs));
}
console.log('ok حقائق جديدة');

// 7) Portal terminated/expelled-student/account-closed family gone.
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'expelled_student' }, { status: 'deactivated_account' },
    { status: 'frozen_account' }, { status: 'membership_cancelled' },
    { status: 'plan_cancelled' }, { status: 'removed_student' },
    { status: 'student_removed' }, { status: 'account_closed' },
    { status: 'closed_account' }, { status: 'membership_ended' },
    { status: 'registration_cancelled' },
    { status: 'اتفصلت' }, { status: 'اتفصل' },
    { status: 'اتوقفت' }, { status: 'اتوقف' },
    { status: 'حسابها اتقفل' }, { status: 'حسابه اتقفل' },
    { status: 'اشتراكها اتلغى' }, { status: 'اشتراكه اتلغى' },
    { status: 'عضويتها اتلغت' }, { status: 'عضويته اتلغت' },
    { status: 'اتلغى اشتراكها' }, { status: 'حسابها مقفول' },
    { status: 'ausgeschlossen' }, { status: 'deaktiviert' },
    { status: 'Mitgliedschaft gekündigt' }, { status: 'vom Kurs entfernt' },
    { status: 'aus dem Kurs entfernt' }, { status: 'Konto geschlossen' },
    { terminated: true }, { isTerminated: true },
    { membershipCancelled: true }, { accountClosed: true },
    { terminatedAt: '2026-12-01' }, { deactivatedAt: '2026-12-01' },
    { membershipCancelledAt: '2026-12-01' },
    { subscriptionCancelledAt: '2026-12-01' },
    { accountClosedAt: '2026-12-01' },
  ];
  for (const extra of spellings) {
    assert.equal(isPortalStudentGoneRecord({ ...student, ...extra }), true,
      `gone ${JSON.stringify(extra)}`);
    assert.equal(isLiveActiveRecord({ ...student, ...extra }), false,
      `live ${JSON.stringify(extra)}`);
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
  for (const extra of [{ status: 'expelled_student' },
    { status: 'membership_cancelled' }, { terminated: true },
    { status: 'حسابها اتقفل' }, { accountClosedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ terminated: false }), false);
  assert.equal(isPortalStudentGoneRecord({ terminatedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal terminated/account-closed');
console.log('review23Round50Boody20261221: all passed');
