/**
 * Review23 ROUND53 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-52. Fresh probing: exclusion «الكل حاضر من غير
 * X»/«كلهم غايبين ما خلا X»/«الجميع حاضر باستثنا X»/«الكل
 * حضر و X لا» inverted, «كلهم جوا ما عدا X» NULL; correction
 * «جابت 8 قصدي 9 من عشرة» carded a 9-EGP PAYMENT, «جابت 9
 * في الإملاء لا الامتحان» payment, «كانت غايبة لا حاضرة»
 * asked, «الغي حصة X الأربع لا الجمعة» NULL; «مش هتحضر
 * الحصة الجاية» marked TODAY present, «مش جاية بكرة» exempted
 * a lesson 5 days out; homework «ما عملتش حاجة في الواجب»
 * refusal, «الواجب جاهز معاها»/«نسيت تعمل الواجب» NULL;
 * fact «هي جابت كام؟» NULL; «عايزة تأجل حصة الأربع» asked
 * today-vs-next (today is Friday); add-lesson «يوم الاتنين
 * الجاي»/«بعد بكرة» NULL; portal enrollment-terminated/
 * registration-canceled/membership-revoked/access-terminated/
 * pupil-removed/course-dropped/contract-cancelled/subscription-
 * terminated/student-blocked/account-frozen + Arabic اتشالت
 * من الكورس/انسحبت من الكورس/اتمنعت من الدخول + German Kurs
 * abgebrochen/Teilnahme beendet + flags/stamps resurrected
 * in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round53Boody20261221.test.ts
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
    { id: 'lp1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'present' }, studentExamGrade: { s1: 9 }, studentDictationGrade: { s1: 8 },
        homework: 'صفحة 10', taught: 'Wohnen', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' } } },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s2: 'late' }, studentHomeworkDone: { s2: 'no' } } },
    { id: 'lf1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf2', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'lof', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 200, amountPaid: 200, status: 'paid', paidDate: '2026-12-17' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap, h: any[] = []): any => parseLocalCommand(q, s, null, h);
const acts = (r: any) => (r?.actions || []).map((a: any) =>
  [a.type, a.op || null, a.lessonId || null, a.studentId || null,
   a.exam ?? null, a.dictation ?? null, a.homeworkDone ?? null,
   a.amount ?? null, a.date || null, a.time || null,
   a.attendance ? JSON.stringify(a.attendance) : null]);
const att = (lesson: string, stu: string, v: string) =>
  [['save_lesson_report', null, lesson, null, null, null, null, null, null, null,
    JSON.stringify({ [stu]: v })]];
const hw = (done: any) =>
  [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, done, null, null, null, null]];
const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];

// 1) Exclusion fresh words/forms: exception takes OPPOSITE value.
{
  assert.deepEqual(acts(cmd('الكل حاضر من غير جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم غايبين ما خلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الجميع حاضر باستثنا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('الكل حضر و جودي محمود لا')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم جوا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم غابوا من غير عمر إيهاب')), att('lo0', 's2', 'present'));
}
console.log('ok استثناء من غير/ما خلا/باستثنا');

// 2) Corrections: قصدي من عشرة + kind correction never payment;
//    كانت غايبة لا حاضرة; cancel weekday correction.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 قصدي 9 من عشرة')),
    [['app_command', 'update_lesson_grades', 'l5', 's1', 9, null, null, null, null, null, null]]);
  assert.ok(!(cmd('جودي محمود جابت 8 قصدي 9 من عشرة')?.actions || [])
    .some((a: any) => /payment/.test(a.type)));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الإملاء لا الامتحان')),
    [['app_command', 'update_lesson_grades', 'l5', 's1', 9, null, null, null, null, null, null]]);
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان لا الإملاء')),
    [['app_command', 'update_lesson_grades', 'l5', 's1', null, 9, null, null, null, null, null]]);
  assert.deepEqual(acts(cmd('جودي محمود كانت غايبة لا حاضرة')), att('l5', 's1', 'present'));
  assert.deepEqual((cmd('الغي حصة جودي محمود الأربع لا الجمعة')?.actions || [])
    .map((a: any) => [a.type, a.lessonId]), [['cancel_lesson', 'lf2']]);
}
console.log('ok تصحيحات درجة/حضور/إلغاء');

// 3) Future absence: next lesson exempt card, never today-present;
//    tomorrow with no lesson is honest, never another lesson.
{
  for (const q of ['جودي محمود مش هتحضر الحصة الجاية',
    'جودي محمود مش هتيجي الحصة الجاية']) {
    const r = cmd(q);
    assert.deepEqual((r?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', 'lf1']], `${q} -> ${JSON.stringify(r)}`);
  }
  const tom = cmd('جودي محمود مش جاية بكرة');
  assert.ok(tom && !tom.actions?.length && /مفيش حصة/.test(tom.reply || ''),
    JSON.stringify(tom));
}
console.log('ok غياب مستقبلي');

// 4) Homework fresh forms.
{
  assert.deepEqual(acts(cmd('جودي محمود ما عملتش حاجة في الواجب')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود الواجب جاهز معاها')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود نسيت تعمل الواجب')), hw(false));
  assert.deepEqual(acts(cmd('عمر إيهاب نسي يعمل الواجب')),
    [['app_command', 'update_lesson_grades', 'lo0', 's2', null, null, false, null, null, null, null]]);
}
console.log('ok واجب جديد');

// 5) Pronoun fact هي جابت كام؟ + تأجل حصة الأربع names that lesson.
{
  const r = cmd('هي جابت كام؟', snap, hF);
  const ans = (r?.reply || '') + (localInstantAnswer('هي جابت كام؟', snap, hF) || '');
  assert.ok(/9/.test(ans) && /جودي محمود/.test(ans), JSON.stringify(r));
  assert.ok(!r?.actions?.length, JSON.stringify(r));
  const post = cmd('جودي محمود عايزة تأجل حصة الأربع');
  assert.ok(post && !post.actions?.length && /2026-12-23/.test(post.reply || '')
    && !/النهاردة/.test(post.reply || ''), JSON.stringify(post));
}
console.log('ok حقائق ضمير/تأجيل');

// 6) Add lesson: weekday masc الجاي + بعد بكرة.
{
  assert.deepEqual(acts(cmd('حصة لجودي محمود يوم الاتنين الجاي 9 الصبح')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-21', '09:00', null]]);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بعد بكرة 9 الصبح')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-20', '09:00', null]]);
}
console.log('ok حصة الاتنين الجاي/بعد بكرة');

// 7) Portal terminated/removed/dropped family (4 places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'enrollment_terminated' }, { status: 'registration_canceled' },
    { status: 'membership_revoked' }, { status: 'access_terminated' },
    { status: 'account_terminated' }, { status: 'pupil_removed' },
    { status: 'course_dropped' }, { status: 'resigned' },
    { status: 'contract_cancelled' }, { status: 'contract_canceled' },
    { status: 'subscription_terminated' },
    { status: 'terminated_student' }, { status: 'student_terminated' },
    { status: 'student_blocked' }, { status: 'account_frozen' },
    { status: 'اتشالت من الكورس' }, { status: 'اتشال من الكورس' },
    { status: 'انسحبت من الكورس' }, { status: 'انسحب من الكورس' },
    { status: 'اتمنعت من الدخول' }, { status: 'اتمنع من الدخول' },
    { status: 'ممنوعة من الدخول' }, { status: 'ممنوع من الدخول' },
    { status: 'Kurs abgebrochen' }, { status: 'vom Kurs abgemeldet' },
    { status: 'Teilnahme beendet' },
    { enrollmentTerminated: true }, { registrationCanceled: true },
    { membershipRevoked: true }, { accessTerminated: true },
    { studentRemoved: true }, { courseDropped: true },
    { contractCancelled: true }, { subscriptionTerminated: true },
    { enrollmentTerminatedAt: '2026-12-01' },
    { studentRemovedAt: '2026-12-01' },
    { courseDroppedAt: '2026-12-01' },
    { subscriptionTerminatedAt: '2026-12-01' },
    { contractCancelledAt: '2026-12-01' },
    { accessTerminatedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'enrollment_terminated' },
    { status: 'اتشالت من الكورس' }, { courseDropped: true },
    { status: 'Kurs abgebrochen' }, { studentRemovedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ enrollmentTerminated: false }), false);
  assert.equal(isPortalStudentGoneRecord({ studentRemovedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal enrollment-terminated/removed/dropped');
console.log('review23Round53Boody20261221: all passed');
