/**
 * Review23 ROUND54 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-53. Fresh probing: exclusion «كل الطلبة حاضرين
 * ما عدا X» INVERTED present, «كل الطلبة غايبين ما عدا X»
 * inverted absent, «كلهم جايين إلا X» NULL; corrections
 * «جابت سبعة قصدي تمانية من عشرة»/«جابت ٧ قصدي ٨»/«جابت 8
 * قصدي 9 في الامتحان» carded PAYMENT, «درجتها 8 لا 9» NULL,
 * «دفعت 100 لا 150 جنيه» kept 100, homework «عملت الواجب لا
 * ما عملتوش» refusal no-op; future «هتغيب/غايبة الحصة
 * الجاية»/«هتغيب يوم الأربع»/«اعتذرت عن حصة الأربع» marked
 * TODAY absent, «هيغيب بكرة» refused instead of exempt;
 * grades «جابت عشرة من عشرة في الامتحان»/«جاب تمانية من عشرة
 * في الإملاء»/«درجتها تسعة»/«خدت 9/10» NULL; facts «مامتها
 * اسمها ايه؟»/«انضمت امتى؟» NULL named+pronoun; pronoun
 * homework «هي عملت الواجب خلاص» NULL; add-lesson «السبت
 * اللي جاي»/«النهاردة 8 إلا ربع بالليل» NULL; portal
 * enrollment/registration-revoked, pupil-withdrawn,
 * student-expelled/dismissed/deactivated, removed-from-
 * course, portal-access-revoked, ساب الكورس, Schule
 * verlassen/vom Unterricht ausgeschlossen + flags/stamps
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round54Boody20261221.test.ts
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
const grade = (lesson: string, stu: string, exam: any, dict: any = null) =>
  [['app_command', 'update_lesson_grades', lesson, stu, exam, dict, null, null, null, null, null]];
const hw = (done: any) =>
  [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, done, null, null, null, null]];
const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];

// 1) Exclusion plural subjects: exception OPPOSITE, never inverted.
{
  assert.deepEqual(acts(cmd('كل الطلبة حاضرين ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل الطلبة غايبين ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الطلبة كلهم حاضرين إلا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حاضرين ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم جايين إلا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم جايين ما عدا جودي محمود')), att('l5', 's1', 'absent'));
}
console.log('ok استثناء طلبة/جايين');

// 2) Corrections: grade قصدي word/Arabic-Indic/kind never payment;
//    درجتها لا, payment لا last wins, homework لا last wins.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت سبعة قصدي تمانية من عشرة')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت ٧ قصدي ٨ من عشرة')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 قصدي 9 في الامتحان')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 قصدي 9 في الإملاء')), grade('l5', 's1', null, 9));
  for (const q of ['جودي محمود جابت سبعة قصدي تمانية من عشرة',
    'جودي محمود جابت 8 قصدي 9 في الامتحان'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  assert.deepEqual(acts(cmd('جودي محمود درجتها 8 لا 9 في الامتحان')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود دفعت 100 لا 150 جنيه')),
    [['record_payment', null, null, null, null, null, null, 150, null, null, null]]);
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب لا ما عملتوش')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود ما عملتش الواجب لا عملته')), hw(true));
}
console.log('ok تصحيحات درجة/دفع/واجب');

// 3) Future absence: exempt THAT lesson, never today-absent/refusal.
{
  for (const [q, lesson] of [
    ['جودي محمود هتغيب الحصة الجاية', 'lf1'],
    ['جودي محمود غايبة الحصة الجاية', 'lf1'],
    ['جودي محمود هتغيب يوم الأربع', 'lf1'],
    ['جودي محمود مش هتيجي يوم الأربع', 'lf1'],
    ['جودي محمود اعتذرت عن حصة الأربع', 'lf1'],
    ['عمر إيهاب هيغيب بكرة', 'lof'],
  ] as const) {
    const r = cmd(q);
    assert.deepEqual((r?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok غياب مستقبلي هتغيب/اعتذرت عن');

// 4) Grade forms: word من عشرة + kind, درجتها word, fraction.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت عشرة من عشرة في الامتحان')), grade('l5', 's1', 10));
  assert.deepEqual(acts(cmd('عمر إيهاب جاب تمانية من عشرة في الإملاء')), grade('lo0', 's2', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها تسعة في الامتحان')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود خدت 9/10 في الامتحان')), grade('l5', 's1', 9));
}
console.log('ok درجات كلمات/كسر');

// 5) Facts مامتها/انضمت named+pronoun; pronoun homework command.
{
  for (const [q, h, re] of [
    ['جودي محمود مامتها اسمها ايه؟', [], /أم جودي/],
    ['مامتها اسمها ايه؟', hF, /أم جودي/],
    ['جودي محمود انضمت امتى؟', [], /2026-09-01/],
    ['هي انضمت امتى؟', hF, /2026-09-01/],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    const ans = (r?.reply || '') + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans) && /جودي محمود/.test(ans), `${q} -> ${ans}`);
    assert.ok(!r?.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
  assert.deepEqual(acts(cmd('هي عملت الواجب خلاص', snap, hF)), hw(true));
}
console.log('ok حقائق مامة/انضمام/ضمير واجب');

// 6) Add lesson: اللي جاي weekday + النهاردة إلا ربع بالليل.
{
  assert.deepEqual(acts(cmd('حصة لجودي محمود يوم السبت اللي جاي 10 الصبح')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-19', '10:00', null]]);
  assert.deepEqual(acts(cmd('حصة لجودي محمود الأحد اللي جاي 5 العصر')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-20', '17:00', null]]);
  assert.deepEqual(acts(cmd('حصة لجودي محمود النهاردة 8 إلا ربع بالليل')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-18', '19:45', null]]);
}
console.log('ok حصة اللي جاي/إلا ربع');

// 7) Portal revoked/expelled/deactivated family (4 places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'enrollment_revoked' }, { status: 'registration_revoked' },
    { status: 'pupil_withdrawn' }, { status: 'student_expelled' },
    { status: 'student_dismissed' }, { status: 'removed_from_course' },
    { status: 'deactivated_student' }, { status: 'student_deactivated' },
    { status: 'account_deactivated' }, { status: 'portal_access_revoked' },
    { status: 'ساب الكورس' }, { status: 'Schule verlassen' },
    { status: 'vom Unterricht ausgeschlossen' },
    { enrollmentRevoked: true }, { registrationRevoked: true },
    { pupilWithdrawn: true }, { studentExpelled: true },
    { studentDismissed: true }, { removedFromCourse: true },
    { deactivatedStudent: true }, { studentDeactivated: true },
    { accountDeactivated: true }, { portalAccessRevoked: true },
    { enrollmentRevokedAt: '2026-12-01' },
    { registrationRevokedAt: '2026-12-01' },
    { pupilWithdrawnAt: '2026-12-01' },
    { studentExpelledAt: '2026-12-01' },
    { studentDismissedAt: '2026-12-01' },
    { removedFromCourseAt: '2026-12-01' },
    { deactivatedStudentAt: '2026-12-01' },
    { studentDeactivatedAt: '2026-12-01' },
    { accountDeactivatedAt: '2026-12-01' },
    { portalAccessRevokedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'enrollment_revoked' },
    { status: 'ساب الكورس' }, { removedFromCourse: true },
    { status: 'Schule verlassen' }, { studentExpelledAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ enrollmentRevoked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ removedFromCourseAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal revoked/expelled/deactivated');
console.log('review23Round54Boody20261221: all passed');
