/**
 * Review23 ROUND51 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-50. Fresh probing: «سجل الكل حاضر ما عدا جودي»/
 * «كلهم حضروا ما عدا عمر»/«كلهم غابوا إلا جودي» marked the
 * EXCEPTION with the bulk value (inverted); corrections «دفعت
 * جودي 300 لا 200» kept 300, «جابت 8 لا 9» carded an 8-EGP
 * PAYMENT, «حاضرة لا غايبة» asked instead of last-wins;
 * negated statements «ما دخلتش الحصة»/«ما جاتش الحصة»/«واجبها
 * ما اتعملش» negation-refused; «دخلت بعد ما بدأنا»/«جات بعد
 * بداية الحصة»/«جه بدري النهاردة» NULL/hijacked; homework
 * «من غير غلطة»/«حلت نص الواجب بس»/«الواجب معمول/جاهز»/«هي
 * نسيت الواجب» NULL; «درجتها سبعة/تمانية من عشرة» NULL,
 * «قفلت الامتحان»/«سقطت»/«نجحت» NULL; «أم جودي دفعت 300»
 * silent NULL (two Judys); cancel-today statement «حصة
 * النهاردة اتلغت» false-denied about the NEXT lesson, «لغت/
 * كنسلت النهاردة» NULL; phone fact «رقم ولي أمرها كام؟»
 * answered the NAME, «رقم تليفونها» NULL; portal account_
 * suspended/blocked/disabled/deleted, dropped/inactive/
 * suspended/blocked_student, enrollment_ended/expired,
 * access_expired/disabled, portal/link_disabled, plan/
 * subscription/registration_ended + Arabic اتطردت/حسابها
 * اتعطل/اتحظر/اتمسح/اشتراكها انتهى/تسجيلها اتلغى + German
 * Konto deaktiviert/gesperrt, Abonnement/Vertrag gekündigt
 * + flags/stamps resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round51Boody20261221.test.ts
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
const pay = (amount: number) =>
  [['record_payment', null, null, null, null, null, null, null, amount, 'cash', null, null, null]];

// 1) Exclusion attendance: سجل/كلهم حضروا/غابوا inverted the exception.
{
  assert.deepEqual(acts(cmd('سجل الكل حاضر ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('سجل الكل غايب ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم حضروا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم غابوا إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الكل حاضر إلا جودي محمود')), att('l5', 's1', 'absent'));
}
console.log('ok استثناء حضور');

// 2) Corrections: last value wins, never a payment for a grade.
{
  assert.deepEqual(acts(cmd('دفعت جودي محمود 300 لا 200')), pay(200));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لا 9')), grade('exam', 9));
  assert.deepEqual(acts(cmd('جودي محمود حاضرة لا غايبة')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('جودي محمود غايبة لا حاضرة')), att('l5', 's1', 'present'));
  assert.ok(!(cmd('جودي محمود جابت 8 لا 9')?.actions || [])
    .some((a: any) => /payment/.test(a.type)));
}
console.log('ok تصحيحات');

// 3) Negated statements are statements, not refusals.
{
  assert.deepEqual(acts(cmd('جودي محمود ما دخلتش الحصة')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('جودي محمود ما جاتش الحصة')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('واجبها ما اتعملش', snap, hF)), hw(false));
  assert.deepEqual(acts(cmd('واجبه ما اتعملش', snap,
    [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }])),
    [['app_command', 'update_lesson_grades', 'lo0', 's2', null, null, null, false, null, null, null, null, null]]);
}
console.log('ok نفي بياني');

// 4) Late/early attendance fresh forms.
{
  assert.deepEqual(acts(cmd('جودي محمود دخلت بعد ما بدأنا')), att('l5', 's1', 'late'));
  assert.deepEqual(acts(cmd('جودي محمود جات بعد بداية الحصة')), att('l5', 's1', 'late'));
  assert.deepEqual(acts(cmd('عمر إيهاب جه بدري النهاردة')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود جات بدري النهاردة')), att('l5', 's1', 'present'));
}
console.log('ok تأخير/بدري');

// 5) Homework fresh forms + pronoun نسيت.
{
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب كله من غير غلطة')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب من غير ما تغلط')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود حلت نص الواجب بس')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود حلت الواجب نصه')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود الواجب معمول')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود الواجب جاهز')), hw(true));
  assert.deepEqual(acts(cmd('هي نسيت الواجب', snap, hF)), hw(false));
}
console.log('ok واجب');

// 6) Word fraction grades + qualitative ask-the-number.
{
  assert.deepEqual(acts(cmd('جودي محمود درجتها سبعة من عشرة')), grade('exam', 7));
  assert.deepEqual(acts(cmd('جودي محمود درجتها تمانية من عشرة')), grade('exam', 8));
  for (const q of ['جودي محمود قفلت الامتحان', 'جودي محمود قفلت الإملاء',
    'جودي محمود سقطت في الامتحان', 'جودي محمود رسبت',
    'جودي محمود نجحت في الامتحان']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /كام|الرقم/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok درجات كلام');

// 7) Ambiguous parent payer asks, never silent NULL / wrong Judy.
{
  const r = cmd('أم جودي دفعت 300');
  assert.ok(r && !r.actions?.length && /جودي/.test(r.reply || ''),
    JSON.stringify(r));
  assert.deepEqual(acts(cmd('والدة جودي محمود دفعت 300')), pay(300));
}
console.log('ok ولي أمر دافع');

// 8) Cancel-today statement cards today's lesson, no false denial.
{
  for (const q of ['حصة جودي محمود النهاردة اتلغت',
    'جودي محمود لغت حصة النهاردة', 'جودي محمود كنسلت النهاردة']) {
    const r = cmd(q);
    assert.deepEqual((r?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['cancel_lesson', 'l5']], `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok إلغاء النهاردة');

// 9) Phone fact: recorded-or-not, number never in chat.
{
  for (const q of ['جودي محمود رقم ولي أمرها كام؟',
    'رقم تليفون جودي محمود كام؟', 'جودي محمود تليفونها كام؟']) {
    const a = localInstantAnswer(q, snap, []);
    assert.ok(a && /مسجل/.test(a) && !/01001234567/.test(a), `${q} -> ${a}`);
    const r = cmd(q);
    assert.ok(!r?.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
  const noPhone = localInstantAnswer('عمر إيهاب رقم ولي أمره كام؟', snap, []);
  assert.ok(noPhone && !/01007654321/.test(noPhone), String(noPhone));
}
console.log('ok رقم تليفون');

// 10) Portal account-suspended/enrollment-ended family gone (4 places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'account_suspended' }, { status: 'account_blocked' },
    { status: 'account_disabled' }, { status: 'account_deleted' },
    { status: 'deleted_account' }, { status: 'dropped_student' },
    { status: 'inactive_student' }, { status: 'suspended_student' },
    { status: 'blocked_student' }, { status: 'enrollment_ended' },
    { status: 'enrollment_expired' }, { status: 'access_expired' },
    { status: 'access_disabled' }, { status: 'portal_disabled' },
    { status: 'portal_blocked' }, { status: 'link_disabled' },
    { status: 'plan_expired' }, { status: 'plan_ended' },
    { status: 'subscription_ended' }, { status: 'registration_ended' },
    { status: 'اتطردت' }, { status: 'اتطرد' },
    { status: 'حسابها اتعطل' }, { status: 'حسابه اتحظر' },
    { status: 'حسابها اتمسح' }, { status: 'اشتراكها انتهى' },
    { status: 'عضويتها انتهت' }, { status: 'تسجيلها اتلغى' },
    { status: 'رابطها اتقفل' }, { status: 'اتمنعت من البوابة' },
    { status: 'Konto deaktiviert' }, { status: 'Konto gesperrt' },
    { status: 'Abonnement gekündigt' }, { status: 'Vertrag gekündigt' },
    { accountSuspended: true }, { accountBlocked: true },
    { accountDisabled: true }, { accountDeleted: true },
    { enrollmentEnded: true }, { accessDisabled: true },
    { accessExpired: true }, { portalDisabled: true },
    { linkDisabled: true }, { membershipEnded: true },
    { planCancelled: true }, { planExpired: true },
    { registrationCancelled: true },
    { accountSuspendedAt: '2026-12-01' }, { accountBlockedAt: '2026-12-01' },
    { accountDisabledAt: '2026-12-01' }, { accountDeletedAt: '2026-12-01' },
    { enrollmentEndedAt: '2026-12-01' }, { accessExpiredAt: '2026-12-01' },
    { portalDisabledAt: '2026-12-01' }, { linkDisabledAt: '2026-12-01' },
    { membershipEndedAt: '2026-12-01' }, { planCancelledAt: '2026-12-01' },
    { registrationCancelledAt: '2026-12-01' },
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
  for (const extra of [{ status: 'account_suspended' },
    { status: 'enrollment_ended' }, { accountBlocked: true },
    { status: 'حسابها اتعطل' }, { accessExpiredAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ accountSuspended: false }), false);
  assert.equal(isPortalStudentGoneRecord({ accountSuspendedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal account-suspended/enrollment-ended');
console.log('review23Round51Boody20261221: all passed');
