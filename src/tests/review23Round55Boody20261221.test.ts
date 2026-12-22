/**
 * Review23 ROUND55 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-54. Fresh probing: homework exclusion «كلهم
 * عملوا الواجب ما عدا X» NULL / «ما عملوش إلا X» refusal,
 * pronoun exclusion «ما عداها» NULL / «ما عدا هي» INVERTED
 * present, «متأخرين ما عدا X» marked X late; corrections
 * «ما دفعتش لا دفعت 150» / «عملت الواجب قصدي ما عملتوش»
 * refusal no-op; pronoun grade+kind «هي جابت 9 في الامتحان»
 * carded PAYMENT, «هو جاب 8 في الإملاء» payment-refusal,
 * «هي خدت 9 في الإملاء» NULL; future «هي هتغيب الحصة
 * الجاية» marked TODAY, «هتعتذر/هيعتذر عن» NULL, «هتغيب
 * يوم الأربع الجاي» marked today; «هو كان متأخر» NULL;
 * trailing «لا استنى/استنى» after delete/cancel/payment
 * still carded the dangerous action; grade «15 من عشرة»/
 * «12 من عشرة في الإملاء» carded out of range; fact
 * «سنها/سنه كام؟» NULL / answered grade; add-lesson
 * «6 المغرب»/«6 ونص المغرب»/«7 العشا» NULL; portal
 * pupil/student-suspended/course-terminated/participant-
 * removed/membership+portal+access-suspended, اتفصلت/
 * اتطردت من الكورس, vom Kurs ausgeschlossen + flags/stamps
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round55Boody20261221.test.ts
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


// 1) Exclusion: homework opposite, pronoun exception, late bulk.
{
  assert.deepEqual(acts(cmd('كلهم عملوا الواجب ما عدا جودي محمود')), hw(false));
  assert.deepEqual(acts(cmd('كلهم ما عملوش الواجب إلا جودي محمود')), hw(true));
  assert.deepEqual(acts(cmd('كلهم حاضرين ما عداها', snap, hF)), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حاضرين ما عدا هي', snap, hF)), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم غايبين ما عداه', snap,
    [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }])), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كل الطلبة متأخرين ما عدا جودي محمود')), att('l5', 's1', 'present'));
}
console.log('ok استثناء واجب/ضمير/متأخرين');

// 2) Corrections: negation-first payment/homework, last half wins.
{
  assert.deepEqual(acts(cmd('جودي محمود ما دفعتش لا دفعت 150 جنيه')),
    [['record_payment', null, null, null, null, null, null, 150, null, null, null]]);
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب قصدي ما عملتوش')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود ما عملتش الواجب قصدي عملته')), hw(true));
}
console.log('ok تصحيح نفي أول دفع/واجب');

// 3) Pronoun grade+kind: grade card, never payment.
{
  const hM = [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }];
  assert.deepEqual(acts(cmd('هي جابت 9 في الامتحان', snap, hF)), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('هو جاب 8 في الإملاء', snap, hM)), grade('lo0', 's2', null, 8));
  assert.deepEqual(acts(cmd('هي خدت 9 في الإملاء', snap, hF)), grade('l5', 's1', null, 9));
  for (const [q, h] of [['هي جابت 9 في الامتحان', hF], ['هو جاب 8 في الإملاء', hM]] as const)
    assert.ok(!(cmd(q, snap, [...h])?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok درجة ضمير+نوع');

// 4) Future absence pronoun/اعتذر/الأربع الجاي: exempt THAT lesson.
{
  for (const [q, h, lesson] of [
    ['هي هتغيب الحصة الجاية', hF, 'lf1'],
    ['جودي محمود هتعتذر عن الحصة الجاية', [], 'lf1'],
    ['هي هتعتذر عن الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب هيعتذر عن حصة بكرة', [], 'lof'],
    ['جودي محمود هتغيب يوم الأربع الجاي', [], 'lf1'],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.deepEqual((r?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok غياب مستقبلي ضمير/اعتذر');

// 5) Masc pronoun late.
{
  assert.deepEqual(acts(cmd('هو كان متأخر النهاردة', snap,
    [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }])), att('lo0', 's2', 'late'));
  assert.deepEqual(acts(cmd('عمر إيهاب كان متأخر النهاردة')), att('lo0', 's2', 'late'));
}
console.log('ok هو كان متأخر');

// 6) Trailing استنى cancels the card, dangerous or money.
{
  for (const q of ['امسح جودي محمود لا استنى', 'احذف عمر إيهاب استنى',
    'الغي حصة جودي محمود لا استنى', 'جودي محمود دفعت 150 لا استنى']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok استنى يلغي الكارت');

// 7) Grade above من عشرة: refuse, never card out of range.
{
  for (const q of ['جودي محمود جابت 15 من عشرة في الامتحان',
    'جودي محمود جابت 12 من عشرة في الإملاء']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /من عشرة|الرقم/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok درجة فوق عشرة مرفوضة');

// 8) Fact سنها/سنه كام: recorded age or honest not-recorded.
{
  for (const [q, h, re] of [
    ['جودي محمود سنها كام؟', [], /11/],
    ['سنها كام؟', hF, /11/],
    ['عمر إيهاب سنه كام؟', [], /مش مسجل/],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    const ans = (r?.reply || '') + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans) && !/Grade/.test(ans), `${q} -> ${ans}`);
    assert.ok(!r?.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok سنها كام');

// 9) Add lesson المغرب/العشا times.
{
  assert.deepEqual(acts(cmd('حصة لعمر إيهاب بكرة 7 المغرب')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-19', '19:00', null]]);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة 6 ونص المغرب')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-19', '18:30', null]]);
  assert.deepEqual(acts(cmd('حصة لعمر إيهاب بكرة 8 العشا')),
    [['add_lesson', null, null, null, null, null, null, null, '2026-12-19', '20:00', null]]);
}
console.log('ok حصة مغرب/عشا');

// 10) Portal pupil/suspended/course-terminated family (4 places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'pupil_expelled' }, { status: 'pupil_dismissed' },
    { status: 'pupil_deactivated' }, { status: 'pupil_suspended' },
    { status: 'student_suspended' }, { status: 'student_banned' },
    { status: 'student_frozen' }, { status: 'course_terminated' },
    { status: 'course_cancelled' }, { status: 'course_ended' },
    { status: 'withdrawn_from_course' }, { status: 'student_left' },
    { status: 'participant_removed' }, { status: 'member_removed' },
    { status: 'membership_suspended' }, { status: 'portal_suspended' },
    { status: 'access_suspended' }, { status: 'link_suspended' },
    { status: 'اتفصلت من الكورس' }, { status: 'اتطردت من الكورس' },
    { status: 'انسحبت من المجموعة' }, { status: 'حسابها اتوقف' },
    { status: 'رابطها اتجمد' }, { status: 'تسجيلها انتهى' },
    { status: 'vom Kurs ausgeschlossen' },
    { status: 'aus der Gruppe entfernt' },
    { status: 'Zugang entzogen' }, { status: 'Konto eingefroren' },
    { pupilExpelled: true }, { pupilDismissed: true },
    { pupilDeactivated: true }, { pupilSuspended: true },
    { studentSuspended: true }, { studentBanned: true },
    { studentFrozen: true }, { courseTerminated: true },
    { courseCancelled: true }, { courseEnded: true },
    { withdrawnFromCourse: true }, { studentLeft: true },
    { participantRemoved: true }, { memberRemoved: true },
    { membershipSuspended: true }, { portalSuspended: true },
    { accessSuspended: true }, { linkSuspended: true },
    { pupilExpelledAt: '2026-12-01' },
    { studentSuspendedAt: '2026-12-01' },
    { courseTerminatedAt: '2026-12-01' },
    { participantRemovedAt: '2026-12-01' },
    { membershipSuspendedAt: '2026-12-01' },
    { portalSuspendedAt: '2026-12-01' },
    { accessSuspendedAt: '2026-12-01' },
    { linkSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'pupil_expelled' },
    { status: 'اتفصلت من الكورس' }, { courseTerminated: true },
    { status: 'vom Kurs ausgeschlossen' }, { portalSuspendedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ pupilExpelled: false }), false);
  assert.equal(isPortalStudentGoneRecord({ courseTerminatedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal pupil/suspended/course-terminated');
console.log('review23Round55Boody20261221: all passed');
