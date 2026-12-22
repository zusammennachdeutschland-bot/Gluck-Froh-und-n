/**
 * Review23 ROUND76 — Boody/portal. NEW only, deduped
 * vs rounds 1-75. Fresh probing: «شاركوا في العرض
 * المسرحي/الحفلة/الورشة ما عدا X» NULL, «حضروا العرض
 * المسرحي/الحفلة ما عدا X» present (wrong polarity),
 * «ما حدش شارك في الحفلة غير X» refusal, «أتموا الواجبات
 * ما عدا X» NULL; «8 تراجعات/تراجع 9» PAYMENT, «حصة
 * تسعة تراجع/سهوا عشرة الصبح» NULL; trailing أوقف جميع
 * المهام الآن/إيقاف كل العمليات فورا carded
 * delete+payment; هي أتمت/أنهت الواجبات كلها NULL, ما
 * أتمتش refusal; جابت في علوم الحاسوب/الإيطالية/
 * الكيمياء التحليلية 9 PAYMENT (اللغة الإيطالية/
 * الكيمياء العضوية already grade); عندها رحلة/معسكر/
 * تدريب الجاية/الجاي NULL; آخر تحويل وصلني منها كان
 * امتى/آخر دفعة قبضتها منها كانت امتى NULL; compound
 * قبل الشروق/بعد الغروب/ضهراً NULL or cancel-misparse
 * (قبل الفجر/واحدة وستة وعشرين ظهراً already 05:26/
 * 13:26); portal guardian/family/student_access_
 * suspended/blocked + Arabic حساب ولي الأمر اتوقف/
 * بوابة الأسرة اتوقفت/رابط الطالب اتوقف + German
 * schülerportal_gesperrt resurrected in all four guards
 * (parent_access_suspended/رابط ولي الأمر اتوقف/
 * elternportal_gesperrt already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round76Boody20261221.test.ts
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

// 1) Exception شاركوا في العرض المسرحي/الحفلة/الورشة,
// حضروا العرض المسرحي/الحفلة = absent; ما حضروش/ما
// شاركوش, ما حدش شارك في الحفلة/الورشة = present;
// أتموا/أنهوا الواجبات ما عدا = hw false, محدش أتم = true.
{
  for (const q of ['كلهم شاركوا في العرض المسرحي ما عدا عمر إيهاب',
    'كلهم شاركوا في الحفلة ما عدا عمر إيهاب',
    'كلهم شاركوا في الورشة ما عدا عمر إيهاب',
    'كلهم شاركوا في ورشة العمل ما عدا عمر إيهاب',
    'كلهم شاركوا في المسرحية ما عدا عمر إيهاب',
    'كلهم حضروا العرض المسرحي ما عدا عمر إيهاب',
    'كلهم حضروا الحفلة ما عدا عمر إيهاب',
    'كلهم حضروا ورشة العمل ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في الورشة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حضرن العرض المسرحي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['كلهم ما حضروش الحفلة ما عدا عمر إيهاب',
    'كلهم ما شاركوش في الحفلة ما عدا عمر إيهاب',
    'كلهم ما شاركوش في العرض المسرحي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في الورشة ما عدا عمر إيهاب',
    'ما حدش شارك في الحفلة غير عمر إيهاب',
    'محدش شارك في الحفلة غير عمر إيهاب',
    'ما حدش شارك في الورشة غير عمر إيهاب',
    'محدش شارك في الورشة غير عمر إيهاب',
    'ما حدش شارك في العرض المسرحي غير عمر إيهاب',
    'ما حدش حضر العرض المسرحي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم أتموا الواجبات ما عدا عمر إيهاب',
    'كلهم أنهوا الواجبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش أتم الواجبات غير عمر إيهاب',
    'ما حدش أنهى الواجبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (R75)
  assert.deepEqual(acts(cmd('كلهم شاركوا في المنافسة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الكرنفال ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم أنجزوا التكليفات ما عدا عمر إيهاب')), hw('lo0', 's2', false));
}
console.log('ok استثناء شاركوا في العرض المسرحي/الحفلة/الورشة');

// 2) Corrections تراجعات/تراجع (first wins), حصة
// تسعة تراجع/سهوا عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تراجعات 9', 'جودي محمود جابت 8 تراجع 9',
    'جودي محمود جابت 8 تراجعا 9', 'جودي محمود جابت ثمانية تراجع تسعة',
    'جودي محمود جابت في علوم الحاسوب 8 تراجع 9',
    'جودي محمود جابت 8 تراجع 9 في علوم الحاسوب'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تراجع عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تراجعات عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تراجعا عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة سهوا عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهوا عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تراجع عشرة الصبح')),
    add('2026-12-19', '10:00'));
  for (const q of ['جودي محمود جابت 8 تراجعات 9', 'جودي محمود جابت 8 تراجع 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R75)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تعديلا 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهوا عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تراجعات/تراجع/حصة تسعة سهوا عشرة');

// 3) Trailing أوقف جميع المهام الآن, إيقاف كل
// العمليات فورا.
{
  for (const q of ['امسح جودي محمود أوقف جميع المهام الآن',
    'امسح جودي محمود إيقاف كل العمليات فورا',
    'امسح جودي محمود أوقف كل المهام الآن',
    'امسح جودي محمود إيقاف جميع العمليات فورا',
    'امسح جودي محمود إلغاء كل العمليات فورا',
    'امسح جودي محمود أوقف جميع العمليات الآن',
    'جودي محمود دفعت 150 أوقف جميع المهام الآن',
    'جودي محمود دفعت 150 إيقاف كل العمليات فورا']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجة فورا الآن');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok أوقف جميع المهام الآن/إيقاف كل العمليات فورا');

// 4) Pronouns أتمت/أنهت الواجبات كلها (never
// payment/refusal).
{
  for (const q of ['هي أتمت الواجبات كلها', 'هي أنهت الواجبات كلها',
    'هي أتمت كل الواجبات', 'هي أنهت كل الواجبات',
    'هي أتمت الواجبات', 'هي أنهت الواجبات'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أتم الواجبات كلها', 'هو أنهى الواجبات كلها',
    'هو أتم كل الواجبات'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أتمتش الواجبات كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أنهتش الواجبات كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أتمش الواجبات كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما أنهاش الواجبات كلها', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي أتمت الواجبات كلها', 'هي أنهت الواجبات كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R75)
  assert.deepEqual(acts(cmd('هي أتمت التمارين', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنهت الأنشطة', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أتمت/أنهت الواجبات كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['علوم الحاسوب', 'علم الحاسوب', 'علوم البيانات',
    'أمن المعلومات', 'الكيمياء التحليلية', 'الفرنسية',
    'الألمانية', 'الإيطالية', 'الإسبانية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في علوم الحاسوب 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في علوم الحاسوب 9')), grade('l5', 's1', 9));
  // neighbors (already grade before R76)
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الإيطالية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الكيمياء العضوية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البرمجيات 9')), grade('l5', 's1', 9));
}
console.log('ok علوم الحاسوب/الإيطالية/الكيمياء التحليلية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها رحلة الجاية', hF, 'lf1'],
    ['هي عندها معسكر الجاية', hF, 'lf1'],
    ['هي عندها تدريب الجاي', hF, 'lf1'],
    ['هي عندها رحلة الحصة الجاي', hF, 'lf1'],
    ['هي عندها تدريب الحصة الجاي', hF, 'lf1'],
    ['جودي محمود عندها رحلة الجاية', [], 'lf1'],
    ['جودي محمود عندها معسكر الجاي', [], 'lf1'],
    ['عمر إيهاب عنده تدريب الجاي', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها رحلة بكرة', snap, hF)?.actions?.length);
  // neighbors (already exempt before R76)
  for (const [q, h, lesson] of [
    ['هي عندها رحلة الحصة الجاية', hF, 'lf1'],
    ['هي عندها معسكر الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده تدريب بكرة', [], 'lof'],
    ['هي عندها وليمة الحصة الجاية', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي رحلة/معسكر/تدريب الجاي');

// 7) Facts آخر تحويل وصلني منها كان امتى, آخر دفعة
// قبضتها منها كانت امتى.
{
  for (const [q, h, re] of [
    ['آخر تحويل وصلني منها كان امتى؟', hF, /2026-12-15/],
    ['آخر دفعة قبضتها منها كانت امتى؟', hF, /2026-12-15/],
    ['آخر فلوس قبضتها منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل قبضته منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة وصلني منها امتى؟', hF, /2026-12-15/],
    ['آخر فلوس وصلتلي منها كان امتى؟', hF, /2026-12-15/],
    // neighbors (already answered before R76)
    ['آخر تحويل وصلني منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة قبضتها منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل وصلني منه امتى؟', hM, /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر تحويل وصلني منها كان/دفعة قبضتها منها كانت');

// 8) Compound minutes, قبل الشروق/بعد الغروب/ضهراً
// periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة خمسة وستة وعشرين قبل الشروق', '05:26'],
    ['حصة لجودي محمود بكرة ستة وستة وعشرين قبل الشروق', '06:26'],
    ['حصة لجودي محمود بكرة خمسة وستة وعشرين بعد الشروق', '05:26'],
    ['حصة لجودي محمود بكرة سبعة وستة وعشرين بعد الغروب', '19:26'],
    ['حصة لجودي محمود بكرة تمانية وستة وعشرين بعد الغروب', '20:26'],
    ['حصة لجودي محمود بكرة ستة وستة وعشرين قبل الغروب', '18:26'],
    ['حصة لجودي محمود بكرة واحدة وستة وعشرين ضهراً', '13:26'],
    ['حصة لجودي محمود بكرة واحدة وخمسة وعشرين ضهراً', '13:25'],
    // neighbors (already correct before R76)
    ['حصة لجودي محمود بكرة خمسة وستة وعشرين قبل الفجر', '05:26'],
    ['حصة لجودي محمود بكرة واحدة وستة وعشرين ظهراً', '13:26'],
    ['حصة لجودي محمود بكرة ستة وخمسة وعشرين قبل المغرب', '18:25'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة قبل الشروق/بعد الغروب/ضهراً المركبة');

// 9) Portal guardian/family/student-access-suspended
// (all four guards; parent_access_suspended/رابط ولي
// الأمر اتوقف/elternportal_gesperrt already covered).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'guardian_access_suspended' },
    { status: 'family_access_suspended' },
    { status: 'student_access_suspended' },
    { status: 'guardian_access_blocked' },
    { status: 'family_access_blocked' },
    { status: 'student_access_blocked' },
    { status: 'guardian_portal_suspended' },
    { status: 'حساب ولي الأمر اتوقف' }, { status: 'حساب ولي الأمر اتعطل' },
    { status: 'بوابة الأسرة اتوقفت' }, { status: 'رابط الطالب اتوقف' },
    { status: 'schülerportal_gesperrt' },
    { status: 'schuelerportal_gesperrt' },
    // neighbors (already gone before R76)
    { status: 'parent_access_suspended' },
    { status: 'رابط ولي الأمر اتوقف' },
    { status: 'elternportal_gesperrt' },
    { guardianAccessSuspended: true }, { familyAccessSuspended: true },
    { studentAccessSuspended: true }, { guardianAccessBlocked: true },
    { familyAccessBlocked: true }, { studentAccessBlocked: true },
    { guardianPortalSuspended: true },
    { guardianAccessSuspendedAt: '2026-12-01' },
    { familyAccessSuspendedAt: '2026-12-01' },
    { studentAccessSuspendedAt: '2026-12-01' },
    { guardianAccessBlockedAt: '2026-12-01' },
    { familyAccessBlockedAt: '2026-12-01' },
    { studentAccessBlockedAt: '2026-12-01' },
    { guardianPortalSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'guardian_access_suspended' },
    { status: 'حساب ولي الأمر اتوقف' }, { guardianAccessSuspended: true },
    { status: 'schülerportal_gesperrt' },
    { guardianAccessSuspendedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessSuspended: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessSuspendedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal guardian/family/student-access-suspended');
console.log('review23Round76Boody20261221: all passed');
