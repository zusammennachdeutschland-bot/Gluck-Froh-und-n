/**
 * Review23 ROUND73 — Boody/portal. NEW only, deduped
 * vs rounds 1-72 (R72=46). Fresh probing: «حضروا
 * المؤتمر/الملتقى/المنتدى/الاحتفال/المعرض ما عدا X»
 * present (wrong polarity), «شاركوا في الفعالية/الرحلة/
 * المعسكر ما عدا X» NULL, «ما حضروش المؤتمر/ما شاركوش
 * في الفعالية ما عدا X» refusal, «محدش شارك في الفعالية
 * غير X» NULL, «أنجزوا الأنشطة/التدريبات، جهزوا
 * التمارين ما عدا X»/«محدش أنجز الأنشطة/جهز التمارين
 * غير X» NULL; «8 إحلال/تبديلا/تحويلا/تغييرا/استعاضةً
 * 9» PAYMENT, «حصة تسعة خطئي/زلتي عشرة» NULL; trailing
 * وقف كل حاجة حالا دلوقتي/دلوقتي حالا, وقف/الغي جميع
 * المهام/الطلبات, إيقاف كل حاجة carded delete+payment;
 * هي أكملت/أعدت التمارين/الأنشطة NULL, ما أكملتش/
 * أعدتش refusal, هو أكمل/أعد التمارين/الأنشطة NULL;
 * جابت في الطب/التمويل/التربية/الإعلام/الآداب/علوم
 * الحاسب/نظم المعلومات/الخدمة الاجتماعية 9 PAYMENT,
 * درجتها في الطب/التمويل، علامتها في الإعلام NULL;
 * عندها اجتماع/لقاء/حفلة/عزومة الحصة الجاية NULL/
 * ask-who, عنده اجتماع/لقاء بكرة NULL; آخر مبلغ جاتلي/
 * وصلتني منها, آخر تحويل وصلتني/جاتلي منها, آخر حوالة
 * استلمتها/جالي منها, آخر مبلغ بعته لي/حولته ليا, آخر
 * تحويل حولته لي ask-who/NULL; compound فجراً/ظهراً/
 * عصراً/بعد الضهر/بعد الظهر NULL; portal
 * family_account_suspended/student_portal_blocked/
 * parent_link_suspended + Arabic بوابة الأسرة اتلغت/
 * اتلغت بوابة ولي الأمر/اتوقف حساب ولي الأمر/حساب
 * الأسرة اتوقف + German schülerlink_deaktiviert/
 * schülerzugang_deaktiviert/elternlink_deaktiviert/
 * familienzugang_deaktiviert resurrected in all four
 * guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round73Boody20261221.test.ts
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


// 1) Exception حضروا المؤتمر/الملتقى/المنتدى/الاحتفال/
// المعرض, شاركوا في الفعالية/الرحلة/المعسكر = absent;
// ما حضروش المؤتمر/ما شاركوش في الفعالية, محدش شارك في
// الفعالية = present; أنجزوا الأنشطة/التدريبات، جهزوا
// التمارين ما عدا = hw false, محدش أنجز/جهز = true.
{
  for (const q of ['كلهم حضروا المؤتمر ما عدا عمر إيهاب',
    'كلهم حضروا الملتقى ما عدا عمر إيهاب',
    'كلهم حضروا المنتدى ما عدا عمر إيهاب',
    'كلهم حضروا الاحتفال ما عدا عمر إيهاب',
    'كلهم حضروا المعرض ما عدا عمر إيهاب',
    'كلهم شاركوا في الفعالية ما عدا عمر إيهاب',
    'كلهم شاركوا في الرحلة ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات حضرن المؤتمر ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش المؤتمر ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش في الفعالية ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك في الفعالية غير عمر إيهاب')), att('lo0', 's2', 'present'));
  for (const q of ['كلهم أنجزوا الأنشطة ما عدا عمر إيهاب',
    'كلهم أنجزوا التدريبات ما عدا عمر إيهاب',
    'كلهم جهزوا التمارين ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش أنجز الأنشطة غير عمر إيهاب',
    'محدش أنجز التدريبات غير عمر إيهاب',
    'محدش جهز التمارين غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم حضروا المحاضرة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في المسابقة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش أنجز التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء حضروا المؤتمر/شاركوا في الفعالية/أنجزوا الأنشطة');

// 2) Corrections إحلال/تبديلا/تحويلا/تغييرا/استعاضةً
// (first wins), حصة خطئي/زلتي (second wins).
{
  for (const q of ['جودي محمود جابت 8 إحلال 9', 'جودي محمود جابت 8 تبديلا 9',
    'جودي محمود جابت 8 تحويلا 9', 'جودي محمود جابت 8 تغييرا 9',
    'جودي محمود جابت 8 استعاضةً 9',
    'جودي محمود جابت في الطب 8 إحلال 9',
    'جودي محمود جابت 8 إحلال 9 في التمويل'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة خطئي عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة زلتي عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  for (const q of ['جودي محمود جابت 8 إحلال 9', 'جودي محمود جابت 8 تبديلا 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تحويل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خطأي عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح إحلال/تبديلا/تحويلا/تغييرا/حصة خطئي');

// 3) Trailing حالا دلوقتي/دلوقتي حالا, جميع المهام/
// الطلبات, إيقاف كل حاجة.
{
  for (const q of ['امسح جودي محمود وقف كل حاجة حالا دلوقتي',
    'امسح جودي محمود وقف كل حاجة دلوقتي حالا',
    'امسح جودي محمود وقف جميع المهام',
    'امسح جودي محمود الغي جميع الطلبات',
    'امسح جودي محمود الغي جميع المهام',
    'امسح جودي محمود إيقاف كل حاجة',
    'جودي محمود دفعت 150 وقف جميع المهام',
    'جودي محمود دفعت 150 إيقاف كل حاجة']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجة بسرعة');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجة حالا دلوقتي/جميع المهام/إيقاف كل حاجة');

// 4) Pronouns أكملت/أعدت التمارين/الأنشطة (never
// payment/refusal).
{
  for (const q of ['هي أكملت التمارين', 'هي أعدت التمارين',
    'هي أكملت الأنشطة', 'هي أعدت الأنشطة'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أكمل التمارين', 'هو أعد التمارين',
    'هو أكمل الأنشطة', 'هو أعد الأنشطة'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أكملتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أعدتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أكملش التمارين', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما أعدش التمارين', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي أكملت التمارين', 'هي أعدت الأنشطة'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي أنجزت التمارين', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها منتهي', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أكملت/أعدت التمارين/الأنشطة');

// 5) Grades-not-money الطب/التمويل/التربية/الإعلام/
// الآداب/علوم الحاسب/نظم المعلومات/الخدمة الاجتماعية.
{
  for (const kind of ['الطب', 'التمويل', 'التربية', 'الإعلام',
    'الآداب', 'علوم الحاسب', 'نظم المعلومات', 'الخدمة الاجتماعية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الطب 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في التمويل 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في الإعلام 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في القانون 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الهندسة 9')), grade('l5', 's1', 9));
}
console.log('ok الطب/التمويل/التربية/الإعلام/الآداب/علوم الحاسب');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها اجتماع الحصة الجاية', hF, 'lf1'],
    ['هي عندها لقاء الحصة الجاية', hF, 'lf1'],
    ['هي عندها حفلة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عزومة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده اجتماع بكرة', [], 'lof'],
    ['عمر إيهاب عنده لقاء بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها اجتماع بكرة', snap, hF)?.actions?.length);
  // neighbors: جراحة/مؤتمر still exempt
  for (const [q, h, lesson] of [
    ['هي عندها جراحة الحصة الجاية', hF, 'lf1'],
    ['هي عندها مؤتمر الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده جراحة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي اجتماع/لقاء/حفلة/عزومة');

// 7) Facts آخر مبلغ جاتلي/وصلتني منها, تحويل وصلتني/
// جاتلي منها, حوالة استلمتها/جالي منها, مبلغ بعته لي/
// حولته ليا, تحويل حولته لي.
{
  for (const [q, h, re] of [
    ['آخر مبلغ جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلتني منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل وصلتني منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة استلمتها منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة جالي منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ بعته لي امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ حولته ليا امتى؟', hF, /2026-12-15/],
    ['آخر تحويل حولته لي امتى؟', hF, /2026-12-15/],
    // neighbors
    ['آخر مبلغ جالي منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة منه امتى؟', hM, /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ جاتلي منها/تحويل وصلتني/حوالة استلمتها منها');

// 8) Compound minutes, فجراً/ظهراً/عصراً/بعد الضهر/
// بعد الظهر periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين فجراً', '05:25'],
    ['حصة لجودي محمود بكرة تسعة واتنين وعشرين فجراً', '09:22'],
    ['حصة لجودي محمود بكرة اتناشر وخمسة وعشرين ظهراً', '12:25'],
    ['حصة لجودي محمود بكرة أربعة وخمسة وعشرين عصراً', '16:25'],
    ['حصة لجودي محمود بكرة واحدة وخمسة وعشرين بعد الضهر', '13:25'],
    ['حصة لجودي محمود بكرة واحدة وخمسة وعشرين بعد الظهر', '13:25'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وواحد وعشرين بالليل', '21:21'],
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين المسا', '17:25'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة فجراً/ظهراً/عصراً/بعد الضهر المركبة');

// 9) Portal family-account-suspended/student-portal-
// blocked/parent-link-suspended (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'family_account_suspended' },
    { status: 'student_portal_blocked' },
    { status: 'parent_link_suspended' },
    { status: 'بوابة الأسرة اتلغت' }, { status: 'اتلغت بوابة ولي الأمر' },
    { status: 'اتوقف حساب ولي الأمر' }, { status: 'حساب الأسرة اتوقف' },
    { status: 'schülerlink_deaktiviert' },
    { status: 'schülerzugang_deaktiviert' },
    { status: 'elternlink_deaktiviert' },
    { status: 'familienzugang_deaktiviert' },
    { familyAccountSuspended: true }, { studentPortalBlocked: true },
    { parentLinkSuspended: true },
    { familyAccountSuspendedAt: '2026-12-01' },
    { studentPortalBlockedAt: '2026-12-01' },
    { parentLinkSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'family_account_suspended' },
    { status: 'بوابة الأسرة اتلغت' }, { familyAccountSuspended: true },
    { status: 'schülerlink_deaktiviert' },
    { familyAccountSuspendedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccountSuspended: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccountSuspendedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal family-account-suspended/student-portal-blocked/parent-link-suspended');
console.log('review23Round73Boody20261221: all passed');
