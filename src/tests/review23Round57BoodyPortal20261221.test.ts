/**
 * Review23 ROUND57 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-56. Fresh probing: «ما فيش حد غاب إلا X» refusal,
 * «الكل متأخر إلا X»/«محدش اتأخر غير X»/«محدش عمل الواجب إلا
 * X» NULL; corrections «بكرة قصدي بعد بكرة»/«السبت 9 بالليل
 * قصدي 9 الصبح» NULL, «جابت 9 في الإملاء قصدي الامتحان» carded
 * a 9-EGP PAYMENT, «هي عملت الواجب لا ما عملتهوش» refusal;
 * trailing «لأ خلاص»/«سيبها»/«انسى الموضوع»/«رجعت في كلامي»
 * after delete still carded it; pronoun «هي حلت/سلمت الواجب»
 * NULL, «درجتها 9» NULL, «تسعة من عشرة في الإملاء» NULL,
 * grade «9 وربع/9 إلا ربع في الامتحان» carded PAYMENT;
 * future «هي هتعتذر عن بكرة» NULL (no lesson tomorrow — never
 * exempt a later one), «هو مش هيحضر بكرة» refused to exempt;
 * facts «في أي صف/صفها ايه/صفها الكام/مرحلتها ايه» NULL,
 * «مولودة سنة كام» answered AGE, compound age+grade answered
 * grade only; add-lesson «9 وعشرة/تسعة إلا عشرة/عشرة وربع/
 * تسعة ونص بالليل», «11 إلا ربع بالليل», «واحدة ونص بعد
 * الضهر/اتنين الضهر/12 إلا ربع الضهر», «7 إلا ربع المغرب»,
 * «5/4 ونص العصر» NULL; portal member-suspended/student-
 * dropped/login-disabled/account-locked/access-denied family
 * + Arabic عضوية/اتمنعت من الكورس + German Anmeldung
 * storniert/Abmeldung erfolgt/Zugang verweigert resurrected
 * in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round57BoodyPortal20261221.test.ts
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
const hw = (lesson: string, stu: string, done: any) =>
  [['app_command', 'update_lesson_grades', lesson, stu, null, null, done, null, null, null, null]];
const add = (date: string, time: string) =>
  [['add_lesson', null, null, null, null, null, null, null, date, time, null]];
const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];
const hM = [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }];

// 1) Exclusion: ما فيش حد غاب إلا / الكل متأخر إلا /
// محدش اتأخر غير / محدش عمل الواجب إلا.
{
  assert.deepEqual(acts(cmd('ما فيش حد غاب إلا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('ما فيش حد حضر إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الكل متأخر إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم متأخرين إلا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش اتأخر غير جودي محمود')), att('l5', 's1', 'late'));
  assert.deepEqual(acts(cmd('محدش اتأخر غير عمر إيهاب')), att('lo0', 's2', 'late'));
  assert.deepEqual(acts(cmd('محدش عمل الواجب إلا جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('ما حدش عمل الواجب إلا عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء ما فيش/متأخر/محدش عمل');

// 2) Corrections: قصدي بعد بكرة / قصدي 9 الصبح / grade kind
// قصدي (never payment) / هي عملت لا ما عملتهوش.
{
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة 9 بالليل قصدي بعد بكرة')),
    add('2026-12-20', '21:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود السبت 9 بالليل قصدي 9 الصبح')),
    add('2026-12-19', '09:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الإملاء قصدي الامتحان')),
    grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 في الامتحان قصدي الإملاء')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('هي عملت الواجب لا ما عملتهوش', snap, hF)),
    hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو عمل الواجب لا ما عملهوش', snap, hM)),
    hw('lo0', 's2', false));
  for (const q of ['جودي محمود جابت 9 في الإملاء قصدي الامتحان',
    'جودي محمود جابت 8 في الامتحان قصدي الإملاء'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok تصحيح بعد بكرة/صبح/نوع درجة/ما عملتهوش');

// 3) Trailing لأ خلاص/سيبها/انسى الموضوع/رجعت في كلامي
// cancels the dangerous card (delete/cancel/payment/archive).
{
  for (const q of ['امسح جودي محمود لأ خلاص', 'امسح جودي محمود لا خلاص',
    'امسح جودي محمود سيبها', 'امسح عمر إيهاب سيبه',
    'امسح جودي محمود انسى الموضوع', 'امسح جودي محمود رجعت في كلامي',
    'الغي حصة جودي محمود سيبها', 'الغي حصة جودي محمود انسى الموضوع',
    'جودي محمود دفعت 150 سيبها', 'جودي محمود دفعت 150 رجعت في كلامي',
    'أرشف جودي محمود انسى الموضوع']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok لأ خلاص/سيبها/انسى يلغي الكارت');

// 4) Pronoun homework حلت/سلمت + درجتها 9 asks kind +
// تسعة من عشرة في الإملاء + grade وربع/إلا ربع never payment.
{
  assert.deepEqual(acts(cmd('هي حلت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو حل الواجب', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي سلمت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو سلم الواجب', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي جابت تسعة من عشرة في الإملاء', snap, hF)),
    grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('هو جاب تمانية من عشرة في الامتحان', snap, hM)),
    grade('lo0', 's2', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 وربع في الامتحان')),
    grade('l5', 's1', 9.25));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 إلا ربع في الامتحان')),
    grade('l5', 's1', 8.75));
  assert.deepEqual(acts(cmd('هي جابت 9 وربع في الإملاء', snap, hF)),
    grade('l5', 's1', null, 9.25));
  const r = cmd('درجتها 9', snap, hF);
  assert.ok(r && !r.actions?.length && /امتحان|إملاء/.test(r.reply || ''),
    `درجتها 9 -> ${JSON.stringify(r)}`);
  for (const q of ['جودي محمود جابت 9 وربع في الامتحان',
    'جودي محمود جابت 9 إلا ربع في الامتحان'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok واجب حلت/سلمت ودرجة وربع');

// 5) Future: هتعتذر عن بكرة with NO lesson tomorrow never
// exempts a later one; مش هيحضر بكرة exempts THAT lesson.
{
  const r = cmd('هي هتعتذر عن بكرة', snap, hF);
  assert.ok(r && !r.actions?.length && /مفيش حصة/.test(r.reply || ''),
    `هتعتذر عن بكرة -> ${JSON.stringify(r)}`);
  for (const [q, h, lesson] of [
    ['هو مش هيحضر بكرة', hM, 'lof'],
    ['هو هتعتذر عن بكرة', hM, 'lof'],
    ['هي مش هتحضر الحصة الجاية', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
}
console.log('ok مستقبلي هتعتذر/مش هيحضر');

// 6) Facts: في أي صف/صفها/مرحلتها = grade; مولودة سنة كام
// never invents a birth year; compound age+grade answers both.
{
  for (const [q, h, re] of [
    ['هي في أي صف؟', hF, /Grade 5/],
    ['هي صفها ايه؟', hF, /Grade 5/],
    ['صفها الكام؟', hF, /Grade 5/],
    ['هي مرحلتها ايه؟', hF, /Grade 5/],
    ['هو في أي صف؟', hM, /Grade 9/],
    ['جودي محمود في أي صف؟', [], /Grade 5/],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    const ans = (r?.reply || '') + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans) && !/11 سنة/.test(ans), `${q} -> ${ans}`);
    assert.ok(!r?.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
  const birth = (cmd('هي مولودة سنة كام؟', snap, hF)?.reply || '')
    + (localInstantAnswer('هي مولودة سنة كام؟', snap, hF) || '');
  assert.ok(/مش مسجل|مش هخمن/.test(birth) && !/201[45]/.test(birth),
    `مولودة -> ${birth}`);
  const both = (cmd('جودي محمود عمرها كام وفي سنة كام؟')?.reply || '')
    + (localInstantAnswer('جودي محمود عمرها كام وفي سنة كام؟', snap, []) || '');
  assert.ok(/11/.test(both) && /Grade 5/.test(both), `compound -> ${both}`);
}
console.log('ok أي صف/مولودة/عمر+صف');

// 7) Add-lesson word-hour / وعشرة / بعد الضهر / العصر times.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة 9 وعشرة بالليل', '21:10'],
    ['حصة لجودي محمود بكرة تسعة إلا عشرة بالليل', '20:50'],
    ['حصة لجودي محمود بكرة عشرة وربع بالليل', '22:15'],
    ['حصة لجودي محمود بكرة تسعة ونص بالليل', '21:30'],
    ['حصة لجودي محمود بكرة 11 إلا ربع بالليل', '22:45'],
    ['حصة لعمر إيهاب بكرة واحدة ونص بعد الضهر', '13:30'],
    ['حصة لعمر إيهاب بكرة اتنين الضهر', '14:00'],
    ['حصة لعمر إيهاب بكرة 12 إلا ربع الضهر', '11:45'],
    ['حصة لجودي محمود بكرة 7 إلا ربع المغرب', '18:45'],
    ['حصة لجودي محمود بكرة 5 العصر', '17:00'],
    ['حصة لجودي محمود بكرة 4 ونص العصر', '16:30'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة ساعة بالكلام/ضهر/عصر');

// 8) Portal member-suspended/login-disabled/account-locked
// family (all four places: guards/publisher/sweep/mint).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'member_suspended' }, { status: 'student_dropped' },
    { status: 'dropped_out_student' }, { status: 'login_disabled' },
    { status: 'login_blocked' }, { status: 'signin_disabled' },
    { status: 'account_locked' }, { status: 'account_removed' },
    { status: 'access_denied' }, { status: 'student_barred' },
    { status: 'اتشطبت عضويتها' }, { status: 'اتقفلت عضويتها' },
    { status: 'اتمنعت من الكورس' }, { status: 'ممنوعة من الكورس' },
    { status: 'Anmeldung storniert' }, { status: 'Abmeldung erfolgt' },
    { status: 'Zugang verweigert' },
    { membershipExpired: true }, { memberSuspended: true },
    { studentDropped: true }, { loginDisabled: true },
    { loginBlocked: true }, { signinDisabled: true },
    { accountLocked: true }, { accountRemoved: true },
    { accessDenied: true }, { studentBarred: true },
    { membershipExpiredAt: '2026-12-01' },
    { memberSuspendedAt: '2026-12-01' },
    { studentDroppedAt: '2026-12-01' },
    { loginDisabledAt: '2026-12-01' },
    { loginBlockedAt: '2026-12-01' },
    { accountLockedAt: '2026-12-01' },
    { accountRemovedAt: '2026-12-01' },
    { accessDeniedAt: '2026-12-01' },
    { studentBarredAt: '2026-12-01' },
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
  for (const extra of [{ status: 'member_suspended' },
    { status: 'اتمنعت من الكورس' }, { loginDisabled: true },
    { status: 'Zugang verweigert' }, { accountLockedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ loginDisabled: false }), false);
  assert.equal(isPortalStudentGoneRecord({ accountLockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal member-suspended/login-disabled/account-locked');
console.log('review23Round57BoodyPortal20261221: all passed');
