/**
 * Review23 ROUND67 — Boody/portal. NEW only, deduped
 * vs rounds 1-66 (R66=46). Fresh probing: «شغلوا الكاميرا/
 * فتحوا المايك/اتكلموا/ردوا على الأسئلة/حضروا الشرح/
 * سمعوا الشرح ما عدا X» NULL/present, «ما دخلوش الحصة
 * ما عدا X» refusal, «محدش رد/اتكلم غير X» NULL,
 * «راجعوا الدرس/قرأوا النص/سمعوا التسجيل/كتبوا الدرس
 * ما عدا X» NULL; «جابت 9 عفوا/غلطة/تصحيح/لأ هي 8»
 * PAYMENT, «درجتها 9 عفوا 8» NULL, «8 عوضا عن 9»
 * PAYMENT, «دفعت 150 عفوا 200» carded 150, «حصة تسعة
 * عفوا عشرة» NULL; trailing وقف خالص/سيبك من الكلام
 * ده/أوقف التنفيذ/الغي كل اللي قولته carded delete;
 * هي راجعت الدرس/واجبها كامل/معمول NULL, ما راجعتش
 * refusal, واجبه كامل/معمول NULL; جابت في القصة/الأدب/
 * البلاغة/الشعر/النحو/النصوص/الإعراب 9 PAYMENT;
 * عندها كشف أسنان/تحليل/تدريب كورة/مشوار/جلسة علاج
 * الحصة الجاية NULL, مش هينفع تيجي الحصة الجاية NULL,
 * عنده مشوار/تحليل بكرة NULL; آخر مبلغ وصلني من X/
 * آخر تحويل من X/آخر دفعة من X/وصلني منها آخر مرة/
 * آخر مرة حولت لي/آخر تحويل منه/آخر مبلغ منها NULL;
 * حصة تسعة واتنين وعشرين/إلا اتنين وعشرين دقيقة NULL,
 * اتنين/تلاتة/أربعة وخمسة بالليل = 14:05/15:05/16:05
 * (wrong), اتنين إلا خمسة بالليل = 13:55 (wrong);
 * portal portal_link_suspended/expired/deleted/
 * parent_access_suspended/guardian_portal_revoked/
 * family_portal_suspended + Arabic اتوقف رابطها/رابط
 * البوابة اتقفل/بوابة ولي الأمر اتلغت/اتحظر رابط ولي
 * الأمر + German elternportal_entfernt/
 * portalzugang_gelöscht/familienportal_gesperrt/
 * elternlink_entfernt resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round67Boody20261221.test.ts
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

// 1) Exception: شغلوا الكاميرا/فتحوا المايك/اتكلموا/
// ردوا على الأسئلة/حضروا الشرح/سمعوا الشرح ما عدا =
// absent; ما دخلوش الحصة ما عدا, محدش رد/اتكلم غير =
// present; راجعوا الدرس/قرأوا النص/سمعوا التسجيل/
// كتبوا الدرس ما عدا = hw false.
{
  assert.deepEqual(acts(cmd('كلهم شغلوا الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شغلن الكاميرا ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم فتحوا المايك ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات فتحن المايك ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم اتكلموا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات اتكلمن ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ردوا على الأسئلة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات ردن على الأسئلة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الشرح ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم سمعوا الشرح ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما دخلوش الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش رد غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش اتكلم غير جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم راجعوا الدرس ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات راجعن الدرس ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم قرأوا النص ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كلهم سمعوا التسجيل ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كلهم كتبوا الدرس ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم فتحوا الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش حل الواجب غير عمر إيهاب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('كلهم ذاكروا ما عدا عمر إيهاب')), hw('lo0', 's2', false));
}
console.log('ok استثناء شغلوا الكاميرا/فتحوا المايك/راجعوا الدرس ما عدا');

// 2) Corrections: عفوا/غلطة/تصحيح/لأ هي (second wins),
// عوضا عن (first wins), دفعت عفوا, حصة.
{
  for (const q of ['جودي محمود جابت 9 عفوا 8', 'جودي محمود جابت 9 غلطة 8',
    'جودي محمود جابت 9 تصحيح 8', 'جودي محمود جابت 9 لأ هي 8',
    'جودي محمود جابت تسعة عفوا تمانية',
    'جودي محمود درجتها 9 عفوا 8'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9 عفوا 8')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 عوضا عن 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 عوضاً عن 9 في القصة')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة عفوا عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.ok((cmd('جودي محمود دفعت 150 عفوا 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  for (const q of ['جودي محمود جابت 9 عفوا 8', 'جودي محمود جابت 8 عوضا عن 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 الصحيح 8')), grade('l5', 's1', 8));
  assert.ok((cmd('جودي محمود دفعت 150 الصحيح 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
}
console.log('ok تصحيح عفوا/غلطة/تصحيح/لأ هي/عوضا عن');

// 3) Trailing وقف خالص/سيبك من الكلام ده/أوقف التنفيذ/
// الغي كل اللي قولته cancels.
{
  for (const q of ['امسح جودي محمود وقف خالص',
    'امسح جودي محمود سيبك من الكلام ده',
    'امسح جودي محمود أوقف التنفيذ',
    'امسح جودي محمود الغي كل اللي قولته',
    'امسح جودي محمود إلغي كل اللي قولته',
    'جودي محمود دفعت 150 وقف خالص',
    'جودي محمود دفعت 150 سيبك من الكلام ده']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف هنا');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف خالص/سيبك من الكلام ده/أوقف التنفيذ');

// 4) Pronouns راجعت الدرس/واجبها كامل/معمول (never
// payment/refusal).
{
  for (const q of ['هي راجعت الدرس', 'هي راجعت', 'واجبها كامل', 'واجبها معمول'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو راجع الدرس', 'هو راجع', 'واجبه كامل', 'واجبه معمول'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما راجعتش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما راجعش', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي راجعت الدرس', 'واجبها كامل'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي ذاكرت', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها جاهز', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي ما ذاكرتش', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير راجعت الدرس/واجبها كامل/معمول');

// 5) Grades-not-money: القصة/الأدب/البلاغة/الشعر/
// النحو/النصوص/الإعراب.
{
  for (const kind of ['القصة', 'الأدب', 'البلاغة', 'الشعر', 'النحو',
    'النصوص', 'الإعراب']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في القصة 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في النحو 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإلقاء 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9')),
    grade('l5', 's1', null, 9));
}
console.log('ok القصة/الأدب/البلاغة/الشعر/النحو/النصوص');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها كشف أسنان الحصة الجاية', hF, 'lf1'],
    ['هي عندها تحليل الحصة الجاية', hF, 'lf1'],
    ['هي عندها تدريب كورة الحصة الجاية', hF, 'lf1'],
    ['هي عندها مشوار الحصة الجاية', hF, 'lf1'],
    ['هي عندها جلسة علاج الحصة الجاية', hF, 'lf1'],
    ['هي مش هينفع تيجي الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده مشوار بكرة', [], 'lof'],
    ['عمر إيهاب عنده تحليل بكرة', [], 'lof'],
    ['هو عنده مشوار بكرة', hM, 'lof'],
    ['عمر إيهاب مش هينفع ييجي بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: حفلة الجاية/مش هتعرف تيجي still exempt
  for (const [q, h, lesson] of [
    ['هي عندها حفلة الحصة الجاية', hF, 'lf1'],
    ['هي مش هتعرف تيجي الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده حفلة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي كشف أسنان/تحليل/مشوار/مش هينفع تيجي');

// 7) Facts: آخر مبلغ وصلني من X/آخر تحويل/آخر دفعة.
{
  for (const [q, h, re] of [
    ['آخر مبلغ وصلني من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر تحويل من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر دفعة من جودي محمود بكام؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['وصلني منها آخر مرة امتى؟', hF, /2026-12-15/],
    ['آخر مرة حولت لي امتى؟', hF, /2026-12-15/],
    ['آخر تحويل منه امتى؟', hM, /2026-12-17/],
    ['آخر مبلغ منها بكام؟', hF, /300/],
    // neighbors
    ['آخر حوالة من عمر إيهاب امتى؟', [], /2026-12-17/],
    ['استلمت منها آخر مرة امتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ وصلني/آخر تحويل/آخر دفعة');

// 8) Add-lesson واتنين وعشرين دقيقة, اتنين وخمسة بالليل.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة واتنين وعشرين دقيقة بالليل', '21:22'],
    ['حصة لجودي محمود بكرة تسعة إلا اتنين وعشرين دقيقة بالليل', '20:38'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وعشرين دقيقة بالليل', '21:25'],
    ['حصة لجودي محمود بكرة اتنين وخمسة بالليل', '02:05'],
    ['حصة لجودي محمود بكرة تلاتة وخمسة بالليل', '03:05'],
    ['حصة لجودي محمود بكرة اتنين إلا خمسة بالليل', '01:55'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وتلتاشر دقيقة بالليل', '21:13'],
    ['حصة لجودي محمود بكرة واحدة وخمسة بالليل', '01:05'],
    ['حصة لجودي محمود بكرة اتناشر وخمسة بالليل', '00:05'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة واتنين وعشرين دقيقة/اتنين وخمسة بالليل');

// 9) Portal portal-link/parent-access/guardian/family
// family (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'portal_link_suspended' }, { status: 'portal_link_expired' },
    { status: 'portal_link_deleted' },
    { status: 'parent_access_suspended' },
    { status: 'guardian_portal_revoked' },
    { status: 'family_portal_suspended' },
    { status: 'اتوقف رابطها' }, { status: 'رابط البوابة اتقفل' },
    { status: 'بوابة ولي الأمر اتلغت' },
    { status: 'اتحظر رابط ولي الأمر' },
    { status: 'elternportal_entfernt' },
    { status: 'portalzugang_gelöscht' },
    { status: 'familienportal_gesperrt' },
    { status: 'elternlink_entfernt' },
    { portalLinkSuspended: true }, { portalLinkExpired: true },
    { portalLinkDeleted: true }, { parentAccessSuspended: true },
    { guardianPortalRevoked: true }, { familyPortalSuspended: true },
    { portalLinkSuspendedAt: '2026-12-01' },
    { portalLinkExpiredAt: '2026-12-01' },
    { parentAccessSuspendedAt: '2026-12-01' },
    { guardianPortalRevokedAt: '2026-12-01' },
    { familyPortalSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'portal_link_suspended' },
    { status: 'اتوقف رابطها' }, { portalLinkSuspended: true },
    { status: 'elternportal_entfernt' }, { portalLinkExpiredAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ portalLinkSuspended: false }), false);
  assert.equal(isPortalStudentGoneRecord({ portalLinkSuspendedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal portal-link/parent-access/guardian/family');
console.log('review23Round67Boody20261221: all passed');
