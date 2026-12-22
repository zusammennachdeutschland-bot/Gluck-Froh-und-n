/**
 * Review23 ROUND58 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-57. Fresh probing: «الكل عمل الواجب ما عدا X»/
 * «الكل إلا X عملوا الواجب»/«ولا واحد عمل الواجب غير X»/
 * «مفيش حد اتأخر سوى X» NULL, «جميع الطلبة حضروا باستثناء
 * X» marked PRESENT (inverted), «كل الطلبة غابوا ما عدا X»
 * marked ABSENT (inverted), «الكل ما عملش الواجب غير X»/
 * «ما حدش سلم الواجب سوى X» refusal; corrections «جابت 9 في
 * الامتحان قصدي 8»/«جابت 9 قصدي في الإملاء»/«دفعت 150 قصدي
 * جابت 9» carded PAYMENT, «عملت الواجب قصدي ما عملتهوش»
 * refusal, «بكرة قصدي يوم السبت»/«السبت قصدي الأحد» NULL;
 * trailing «لا استنى شوية»/«الغي الكلام ده»/«ولا حاجة» still
 * carded delete; pronoun «واجبها عملته/خلصته/سلمته/جاهز»,
 * «حلتها/سلمتها/عملتها», «خلصت واجبها» NULL, «واجبها ما
 * عملتهوش»/«ما حلتهاش» refusal; grades «جابت في الإملاء
 * تسعة»/«هي جابت تسعة ونص»/«درجتها تسعة من عشرة»/«جابت
 * علامة كاملة» NULL; future «هتعتذر الحصة الجاية» NULL,
 * «عنده ظرف بكرة مش هيحضر» refused exempt, «هيتأخر بكرة/
 * الحصة الجاية» NULL (must never mark today); facts «آخر
 * دفع/دفعة/مبلغ» answered the DUE not the last payment;
 * add-lesson «8 وعشرة/تسعة/9 إلا عشرة/تمانية العشا» NULL;
 * portal enrollment-withdrawn/course-access-revoked/portal-
 * access-disabled/parent-access-revoked/student-unenrolled/
 * membership-lapsed/removed-from-portal + Arabic اتقفل
 * رابطها/مفصولة من الكورس + German Kurszugang widerrufen/
 * Teilnahme gekündigt resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round58Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', level: 'A1.2', parentPhone: '01001234567', parentName: 'أم جودي', age: 11, school: 'مدرسة النور', joinedDate: '2026-09-01' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321', joinedDate: '2026-10-01' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
  ],
  lessons: [
    { id: 'lp1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'present' }, studentExamGrade: { s1: 9 },
        homework: 'صفحة 10', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' } } },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s2: 'late' }, studentHomeworkDone: { s2: 'no' } } },
    { id: 'lf1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lof', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 300, status: 'partial', dueDate: '2026-12-18', paidDate: '2026-12-15' },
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
const hw = (lesson: string, stu: string, done: any) =>
  [['app_command', 'update_lesson_grades', lesson, stu, null, null, done, null, null, null, null]];
const add = (date: string, time: string) =>
  [['add_lesson', null, null, null, null, null, null, null, date, time, null]];
const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];
const hM = [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }];

// 1) Exception inversions: ما عدا/سوى/باستثناء homework,
// attendance (never inverted), late.
{
  assert.deepEqual(acts(cmd('الكل عمل الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('الكل حل الواجب إلا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('الكل سلم الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('جميعهم عملوا الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('الكل إلا جودي محمود عملوا الواجب')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('ولا واحد عمل الواجب غير جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('الكل ما عملش الواجب غير جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('ما حدش سلم الواجب سوى جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جميع الطلبة حضروا باستثناء جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل الطلبة غابوا ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('مفيش حد اتأخر سوى جودي محمود')), att('l5', 's1', 'late'));
  assert.deepEqual(acts(cmd('الكل متأخرين ما عدا جودي محمود')), att('l5', 's1', 'present'));
}
console.log('ok استثناء ما عدا/سوى/باستثناء');

// 2) Corrections: grade value/kind قصدي never payment,
// homework قصدي ما عملتهوش, date قصدي weekday.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان قصدي 8')),
    grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 قصدي في الإملاء')),
    grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود دفعت 150 قصدي جابت 9 في الامتحان')),
    grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب قصدي ما عملتهوش')),
    hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('عمر إيهاب عمل الواجب قصدي ما عملهوش')),
    hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة قصدي يوم السبت 9 بالليل')),
    add('2026-12-19', '21:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود السبت قصدي الأحد 9 بالليل')),
    add('2026-12-20', '21:00'));
  for (const q of ['جودي محمود جابت 9 في الامتحان قصدي 8',
    'جودي محمود جابت 9 قصدي في الإملاء',
    'جودي محمود دفعت 150 قصدي جابت 9 في الامتحان'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok تصحيح درجة/واجب/يوم قصدي');

// 3) Trailing لا استنى شوية/الغي الكلام ده/ولا حاجة cancels
// the dangerous card; weak تمام never executes it.
{
  for (const q of ['امسح جودي محمود لا استنى شوية',
    'امسح جودي محمود الغي الكلام ده', 'امسح جودي محمود ولا حاجة',
    'امسح عمر إيهاب لا استنى', 'الغي حصة جودي محمود ولا حاجة',
    'جودي محمود دفعت 150 الغي الكلام ده',
    'أرشف جودي محمود لا استنى شوية']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok استنى/الغي الكلام/ولا حاجة يلغي الكارت');

// 4) Pronouns واجبها/حلتها/سلمتها/عملتها/خلصت واجبها.
{
  assert.deepEqual(acts(cmd('واجبها عملته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها خلصته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها سلمته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها جاهز', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي واجبها خلص', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصت واجبها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي حلتها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('حلتها كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('سلمتها النهاردة', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('عملتها خلاص', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبه عمله', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('واجبها ما عملتهوش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('واجبها ما سلمتهوش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما حلتهاش', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير واجبها/حلتها');

// 5) Grades-not-money: جابت في الإملاء تسعة / تسعة ونص /
// درجتها تسعة من عشرة asks kind / علامة كاملة asks number.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء تسعة')),
    grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان تمانية')),
    grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('هي جابت تسعة ونص', snap, hF)),
    grade('l5', 's1', 9.5));
  assert.deepEqual(acts(cmd('هو جاب تمانية ونص', snap, hM)),
    grade('lo0', 's2', 8.5));
  const r = cmd('درجتها تسعة من عشرة', snap, hF);
  assert.ok(r && !r.actions?.length && /امتحان|إملاء/.test(r.reply || ''),
    `درجتها تسعة من عشرة -> ${JSON.stringify(r)}`);
  const full = cmd('جودي محمود جابت علامة كاملة');
  assert.ok(full && !full.actions?.length && /كام بالرقم/.test(full.reply || ''),
    `علامة كاملة -> ${JSON.stringify(full)}`);
  for (const q of ['جودي محمود جابت في الإملاء تسعة',
    'جودي محمود جابت علامة كاملة'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok جابت في الإملاء/تسعة ونص/علامة كاملة');

// 6) Future absence exempts THAT lesson; future late never
// marks today.
{
  for (const [q, h, lesson] of [
    ['هي هتعتذر الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده ظرف بكرة مش هيحضر', [], 'lof'],
    ['هي هتغيب الحصة الجاية', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  for (const [q, h] of [['هو هيتأخر بكرة', hM],
    ['هي هتتأخر الحصة الجاية', hF],
    ['جودي محمود هتتأخر بكرة', []]] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.ok(rr && !rr.actions?.length && /مش هعلم|لسه ما بدأتش|وقتها/.test(rr.reply || ''),
      `${q} -> ${JSON.stringify(rr)}`);
  }
}
console.log('ok مستقبلي هتعتذر/ظرف/هيتأخر');

// 7) Facts: آخر دفع/دفعة/مبلغ answers the last payment,
// never the remaining due.
{
  for (const [q, h, re] of [
    ['جودي محمود آخر دفع كان امتى؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['آخر دفعة لجودي محمود كانت امتى؟', [], /2026-12-15/],
    ['جودي محمود دفعت آخر مرة امتى؟', [], /2026-12-15/],
    ['هي آخر مبلغ دفعته كام؟', hF, /300/],
    ['آخر دفع لجودي محمود كام؟', [], /300/],
    ['هي دفعت كام آخر مرة؟', hF, /300/],
    ['هو آخر دفع كان امتى؟', hM, /2026-12-17.*200|200.*2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/عليها مستحق 300 جنيه لسه/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر دفع/دفعة/مبلغ');

// 8) Add-lesson العشا times (وعشرة/إلا عشرة/word hour).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة 8 وعشرة العشا', '20:10'],
    ['حصة لجودي محمود بكرة تسعة العشا', '21:00'],
    ['حصة لجودي محمود بكرة تمانية العشا', '20:00'],
    ['حصة لجودي محمود بكرة 9 إلا عشرة العشا', '20:50'],
    ['حصة لجودي محمود بكرة 8 إلا ربع العشا', '19:45'],
    ['حصة لعمر إيهاب بكرة سبعة ونص العشا', '19:30'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة العشا');

// 9) Portal enrollment-withdrawn/course-access-revoked/
// lapsed/removed-from-portal family (all four places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'enrollment_withdrawn' }, { status: 'registration_withdrawn' },
    { status: 'course_access_revoked' }, { status: 'portal_access_disabled' },
    { status: 'parent_access_revoked' }, { status: 'student_unenrolled' },
    { status: 'unenrolled_student' }, { status: 'membership_lapsed' },
    { status: 'subscription_lapsed' }, { status: 'removed_from_portal' },
    { status: 'portal_removed' }, { status: 'link_revoked_student' },
    { status: 'اتلغت عضويتها من الكورس' }, { status: 'اتسحبت من البوابة' },
    { status: 'اتقفل رابطها' }, { status: 'رابطها اتعطل' },
    { status: 'حسابها اتقفل نهائيا' }, { status: 'مفصولة من الكورس' },
    { status: 'اتشطبت من الكورس' }, { status: 'Kurszugang widerrufen' },
    { status: 'Zugang zum Kurs entzogen' }, { status: 'Teilnahme gekündigt' },
    { status: 'Anmeldung widerrufen' }, { status: 'vom Portal entfernt' },
    { status: 'Schüler abgemeldet' },
    { enrollmentWithdrawn: true }, { courseAccessRevoked: true },
    { portalAccessDisabled: true }, { parentAccessRevoked: true },
    { studentUnenrolled: true }, { membershipLapsed: true },
    { subscriptionLapsed: true }, { removedFromPortal: true },
    { portalRemoved: true }, { accountLockedOut: true },
    { signInBlocked: true }, { userSuspended: true },
    { profileSuspended: true }, { memberBanned: true },
    { memberExpelled: true },
    { enrollmentWithdrawnAt: '2026-12-01' },
    { courseAccessRevokedAt: '2026-12-01' },
    { portalAccessDisabledAt: '2026-12-01' },
    { parentAccessRevokedAt: '2026-12-01' },
    { studentUnenrolledAt: '2026-12-01' },
    { membershipLapsedAt: '2026-12-01' },
    { subscriptionLapsedAt: '2026-12-01' },
    { removedFromPortalAt: '2026-12-01' },
    { portalRemovedAt: '2026-12-01' },
    { accountLockedOutAt: '2026-12-01' },
    { signInBlockedAt: '2026-12-01' },
    { userSuspendedAt: '2026-12-01' },
    { profileSuspendedAt: '2026-12-01' },
    { memberBannedAt: '2026-12-01' },
    { memberExpelledAt: '2026-12-01' },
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
  for (const extra of [{ status: 'enrollment_withdrawn' },
    { status: 'مفصولة من الكورس' }, { courseAccessRevoked: true },
    { status: 'Kurszugang widerrufen' }, { membershipLapsedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ courseAccessRevoked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ membershipLapsedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal enrollment-withdrawn/course-access-revoked/lapsed');
console.log('review23Round58Boody20261221: all passed');
