/**
 * Review23 ROUND56 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-55. Fresh probing: «ما حدش غاب غير X»/«ما حدش
 * عمل الواجب غير X» refusal, «كلهم عملوا الواجب بس X لأ»
 * NULL, «كلهم متأخرين بس X في معادها» marked X LATE;
 * add-lesson correction «بكرة 9 بالليل قصدي/لا 10» NULL/
 * am-pm ask losing بالليل, «يوم السبت قصدي الأحد» NULL;
 * trailing «لا لا»/«وقف»/«ثانية واحدة» after delete/cancel/
 * payment still carded the dangerous action; pronoun
 * «هي كتبت/هو كتب الواجب» NULL, «هي ما كتبتش الواجب»
 * refusal, «درجتها في الإملاء 8»/«درجته في الامتحان 7» NULL;
 * grade «جابت 9 ونص في الامتحان»/«8 ونص في الإملاء» carded a
 * 9/8-EGP PAYMENT, «تسعة ونص»/«الدرجة النهائية» NULL;
 * future pronoun «هي هتحضر الحصة الجاية» marked TODAY
 * present, «هي مش هتيجي الحصة الجاية»/«هي اعتذرت عن الحصة
 * الجاية» marked TODAY absent, «هو مش جاي بكرة»/«هو اعتذر
 * عن حصة بكرة» refusal; fact «في سنة كام؟» answered AGE,
 * «هي في الصف الكام؟» NULL; add-lesson «9 إلا عشرة/وتلت/إلا
 * تلت/وخمسة/وربع بالليل», «12/12 ونص/واحدة الضهر», «6
 * الفجر», «7 الصبح بدري» NULL; portal learner/trainee/
 * candidate/enrollee-removed, subscription/plan-suspended,
 * billing-cancelled, access-blocked, account-banned, user/
 * profile-deleted, اتقفل حسابها/عضويتها اتوقفت/تسجيلها
 * اتجمد, Zugang blockiert/deaktiviert, Teilnahme
 * abgebrochen, aus dem Kurs geworfen + flags/stamps
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round56Boody20261221.test.ts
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

// 1) Exclusion: ما حدش غير / بس X لأ / بس في معادها.
{
  assert.deepEqual(acts(cmd('ما حدش غاب غير جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('ما حدش عمل الواجب غير جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('كلهم عملوا الواجب بس جودي محمود لأ')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم متأخرين بس جودي محمود في معادها')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم متأخرين بس عمر إيهاب في معاده')), att('lo0', 's2', 'present'));
}
console.log('ok استثناء ما حدش/بس');

// 2) Add-lesson corrections: قصدي/لا hour, قصدي weekday.
{
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة 9 بالليل قصدي 10')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة 9 بالليل لا 10')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود يوم السبت قصدي الأحد 9 بالليل')),
    add('2026-12-20', '21:00'));
}
console.log('ok تصحيح حصة قصدي/لا');

// 3) Trailing لا لا/وقف/ثانية واحدة cancels the card.
{
  for (const q of ['امسح جودي محمود لا لا', 'امسح جودي محمود لأ لأ',
    'الغي حصة جودي محمود لا لا', 'جودي محمود دفعت 150 لا لا',
    'امسح جودي محمود وقف', 'امسح جودي محمود ثانية واحدة']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok لا لا/وقف يلغي الكارت');

// 4) Pronoun homework كتبت/كتب + درجتها/درجته في kind.
{
  assert.deepEqual(acts(cmd('هي كتبت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو كتب الواجب', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما كتبتش الواجب', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('درجتها في الإملاء 8', snap, hF)), grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('درجته في الامتحان 7', snap, hM)), grade('lo0', 's2', 7));
  assert.deepEqual(acts(cmd('هي درجتها في الامتحان تسعة', snap, hF)), grade('l5', 's1', 9));
}
console.log('ok واجب/درجة ضمير كتبت');

// 5) Grade ونص / الدرجة النهائية: grade card, never payment.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 ونص في الامتحان')), grade('l5', 's1', 9.5));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ونص في الإملاء')), grade('l5', 's1', null, 8.5));
  assert.deepEqual(acts(cmd('هي جابت تسعة ونص في الامتحان', snap, hF)), grade('l5', 's1', 9.5));
  assert.deepEqual(acts(cmd('هي جابت الدرجة النهائية في الامتحان', snap, hF)), grade('l5', 's1', 10));
  assert.deepEqual(acts(cmd('هو جاب الدرجة النهائية في الإملاء', snap, hM)), grade('lo0', 's2', null, 10));
  for (const q of ['جودي محمود جابت 9 ونص في الامتحان',
    'جودي محمود جابت 8 ونص في الإملاء'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok درجة ونص/نهائية');

// 6) Future pronoun: هتحضر no today-mark; مش هتيجي/اعتذرت exempt THAT.
{
  const r = cmd('هي هتحضر الحصة الجاية', snap, hF);
  assert.ok(r && !r.actions?.length && /2026-12-23|الحصة الجاية/.test(r.reply || ''),
    `هتحضر -> ${JSON.stringify(r)}`);
  for (const [q, h, lesson] of [
    ['هي مش هتيجي الحصة الجاية', hF, 'lf1'],
    ['هي اعتذرت عن الحصة الجاية', hF, 'lf1'],
    ['هو مش جاي بكرة', hM, 'lof'],
    ['هو اعتذر عن حصة بكرة', hM, 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
}
console.log('ok مستقبلي ضمير هتحضر/مش هتيجي/اعتذرت');

// 7) Fact في سنة كام = grade, never age; في الصف الكام.
{
  for (const [q, h, re] of [
    ['جودي محمود في سنة كام؟', [], /Grade 5/],
    ['هي في سنة كام؟', hF, /Grade 5/],
    ['هي في الصف الكام؟', hF, /Grade 5/],
    ['هو في سنة كام؟', hM, /Grade 9/],
    ['عمر إيهاب في سنة كام؟', [], /Grade 9/],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    const ans = (r?.reply || '') + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans) && !/11 سنة|عمره المسجل|عمرها المسجل|مش مسجل/.test(ans), `${q} -> ${ans}`);
    assert.ok(!r?.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
  // Age question still answers age (R55 neighbour).
  const ageAns = localInstantAnswer('جودي محمود سنها كام؟', snap, []) || '';
  assert.match(ageAns, /11/);
}
console.log('ok في سنة كام = صف');

// 8) Add-lesson fraction/الضهر/الفجر/الصبح بدري times.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة 9 إلا عشرة بالليل', '20:50'],
    ['حصة لجودي محمود بكرة 9 وتلت بالليل', '21:20'],
    ['حصة لجودي محمود بكرة 9 إلا تلت بالليل', '20:40'],
    ['حصة لجودي محمود بكرة 9 وخمسة بالليل', '21:05'],
    ['حصة لجودي محمود بكرة 9 وربع بالليل', '21:15'],
    ['حصة لعمر إيهاب بكرة 12 الضهر', '12:00'],
    ['حصة لعمر إيهاب بكرة 12 ونص الضهر', '12:30'],
    ['حصة لعمر إيهاب بكرة واحدة الضهر', '13:00'],
    ['حصة لعمر إيهاب بكرة 6 الفجر', '06:00'],
    ['حصة لعمر إيهاب بكرة 7 الصبح بدري', '07:00'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة كسور/ضهر/فجر');

// 9) Portal learner/subscription-suspended/billing family (4 places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'learner_removed' }, { status: 'learner_expelled' },
    { status: 'learner_suspended' }, { status: 'trainee_removed' },
    { status: 'candidate_withdrawn' }, { status: 'enrollee_removed' },
    { status: 'subscription_suspended' }, { status: 'plan_suspended' },
    { status: 'billing_cancelled' }, { status: 'access_blocked' },
    { status: 'account_banned' }, { status: 'user_deleted' },
    { status: 'profile_deleted' },
    { status: 'اتقفل حسابها' }, { status: 'عضويتها اتوقفت' },
    { status: 'تسجيلها اتجمد' },
    { status: 'Zugang blockiert' }, { status: 'Zugang deaktiviert' },
    { status: 'Teilnahme abgebrochen' },
    { status: 'aus dem Kurs geworfen' },
    { learnerRemoved: true }, { learnerExpelled: true },
    { learnerSuspended: true }, { traineeRemoved: true },
    { candidateWithdrawn: true }, { enrolleeRemoved: true },
    { subscriptionSuspended: true }, { planSuspended: true },
    { billingCancelled: true }, { accessBlocked: true },
    { portalBlocked: true }, { accountBanned: true },
    { userDeleted: true }, { profileDeleted: true },
    { learnerRemovedAt: '2026-12-01' },
    { learnerExpelledAt: '2026-12-01' },
    { subscriptionSuspendedAt: '2026-12-01' },
    { planSuspendedAt: '2026-12-01' },
    { billingCancelledAt: '2026-12-01' },
    { accessBlockedAt: '2026-12-01' },
    { portalBlockedAt: '2026-12-01' },
    { accountBannedAt: '2026-12-01' },
    { userDeletedAt: '2026-12-01' },
    { profileDeletedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'learner_removed' },
    { status: 'اتقفل حسابها' }, { subscriptionSuspended: true },
    { status: 'Zugang blockiert' }, { accessBlockedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ learnerRemoved: false }), false);
  assert.equal(isPortalStudentGoneRecord({ accessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal learner/subscription-suspended/billing');
console.log('review23Round56Boody20261221: all passed');
