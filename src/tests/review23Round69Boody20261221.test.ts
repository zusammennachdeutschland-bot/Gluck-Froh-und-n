/**
 * Review23 ROUND69 — Boody/portal. NEW only, deduped
 * vs rounds 1-68 (R68=46). Fresh probing: «حضروا
 * الميتنج ما عدا X» present (wrong polarity), «كتبوا
 * في الشات/رفعوا إيدهم ما عدا X» NULL, «ما دخلوش
 * الزوم/ما سمعوش الشرح/ما ردوش على الأسئلة ما عدا X»
 * refusal, «محدش دخل الزوم/سمع الشرح غير X» NULL,
 * «عملوا التمارين/كملوا الواجب ما عدا X» NULL, «محدش
 * عمل التمارين/راجع الدرس غير X» NULL; «جابت 9 معذرة/
 * عذرا/عذراً/غلطت 8» PAYMENT, «درجتها 9 معذرة 8» NULL,
 * «8 بديل/عوض/بدلا 9» PAYMENT, «دفعت 150 معذرة/غلطت
 * 200» carded 150, «حصة تسعة معذرة عشرة» NULL; trailing
 * وقف كل شيء/شي/الغي كل حاجة/شي/أوقف كل حاجة/شيء
 * carded delete+payment; هي عملت التمارين/كملت
 * الواجب/واجبها مكتمل NULL, ما عملتش/ما كملتش refusal;
 * جابت في المنطق/الاقتصاد/الاجتماع/النفس/الإحصاء/
 * التفاضل/الصرف/التجويد/التعبير الشفهي/الهندسة
 * الفراغية/حساب المثلثات/التربية الوطنية 9 PAYMENT;
 * عندها عمرة/مصيف/تدريب سباحة/كاراتيه/جمباز/درس
 * رسم/زيارة دكتور/جلسة تخاطب/رحلة مدرسة الحصة الجاية
 * NULL/reschedule-ask, عندها/عنده بطولة بكرة NULL;
 * آخر دفعة جاتني من X attendance-prefixed, آخر دفعة
 * جاتني/وصلتني منها NULL; تسعة وتلاتة وتلاتين/إلا
 * تلاتة وتلاتين بالليل (no دقيقة) NULL, أربعة وتلاتين
 * دقيقة بالليل = 16:30 (wrong), اتنين واربعين = 14:40,
 * تلاتة إلا تلاتين = 14:30; portal guardian_link_revoked/
 * parent_account_disabled/family_portal_disabled/
 * student_link_blocked/portal_access_blocked/
 * parent_portal_blocked + Arabic اتقفل رابط ولي الأمر/
 * بوابة الأسرة اتعطلت/حساب الطالب اتعطل/رابط الطالب
 * اتلغى/اتعطل حساب الأسرة/بوابة ولي الأمر اتقفلت +
 * German elternkonto_deaktiviert/familienlink_gesperrt/
 * schülerportal_entfernt/portalzugang_deaktiviert
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round69Boody20261221.test.ts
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

// 1) Exception حضروا الميتنج/كتبوا في الشات/رفعوا
// إيدهم ما عدا = absent; ما دخلوش الزوم/ما سمعوش
// الشرح/ما ردوش على الأسئلة ما عدا, محدش دخل الزوم/
// سمع الشرح غير = present; عملوا التمارين/كملوا
// الواجب ما عدا = hw false, محدش عمل التمارين/راجع
// الدرس غير = hw true.
{
  assert.deepEqual(acts(cmd('كلهم حضروا الميتنج ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حضرن الميتنج ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم كتبوا في الشات ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات كتبن في الشات ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم رفعوا إيدهم ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم رفعوا ايدهم ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما دخلوش الزوم ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما سمعوش الشرح ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما ردوش على الأسئلة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش دخل الزوم غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش سمع الشرح غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم عملوا التمارين ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات عملن التمارين ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم كملوا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('محدش عمل التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('محدش راجع الدرس غير عمر إيهاب')), hw('lo0', 's2', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم دخلوا الزوم ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ظهروا في الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم سلموا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
}
console.log('ok استثناء حضروا الميتنج/كتبوا في الشات/عملوا التمارين ما عدا');

// 2) Corrections معذرة/عذرا/عذراً/غلطت (second wins),
// بديل/عوض/بدلا (first wins), دفعت معذرة, حصة معذرة.
{
  for (const q of ['جودي محمود جابت 9 معذرة 8', 'جودي محمود جابت 9 عذرا 8',
    'جودي محمود جابت 9 عذراً 8', 'جودي محمود جابت 9 غلطت 8',
    'جودي محمود جابت تسعة معذرة تمانية',
    'جودي محمود درجتها 9 معذرة 8'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9 معذرة 8')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بديل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 عوض 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بدلا 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة معذرة عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة غلطت عشرة بالليل')),
    add('2026-12-19', '22:00'));
  for (const q of ['جودي محمود دفعت 150 معذرة 200', 'جودي محمود دفعت 150 غلطت 200'])
    assert.ok((cmd(q)?.actions || [])
      .some((a: any) => a.type === 'record_payment' && a.amount === 200), q);
  for (const q of ['جودي محمود جابت 9 معذرة 8', 'جودي محمود جابت 8 بديل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 آسف 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 اقصد 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مكان 9')), grade('l5', 's1', 8));
}
console.log('ok تصحيح معذرة/عذرا/غلطت/بديل/عوض/بدلا');

// 3) Trailing وقف كل شيء/شي/الغي كل حاجة/شي/أوقف
// كل حاجة/شيء cancels.
{
  for (const q of ['امسح جودي محمود وقف كل شيء',
    'امسح جودي محمود وقف كل شي',
    'امسح جودي محمود الغي كل حاجة',
    'امسح جودي محمود الغي كل شي',
    'امسح جودي محمود أوقف كل حاجة',
    'امسح جودي محمود اوقف كل حاجة',
    'امسح جودي محمود أوقف كل شيء',
    'جودي محمود دفعت 150 وقف كل شيء',
    'جودي محمود دفعت 150 الغي كل حاجة',
    'جودي محمود دفعت 150 وقف كل شي']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجة');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل شيء/الغي كل حاجة/أوقف كل حاجة');

// 4) Pronouns عملت التمارين/كملت الواجب/واجبها مكتمل
// (never payment/refusal).
{
  for (const q of ['هي عملت التمارين', 'هي كملت الواجب', 'واجبها مكتمل'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو عمل التمارين', 'هو كمل الواجب', 'واجبه مكتمل'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما عملتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما كملتش الواجب', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما عملش التمارين', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما كملش الواجب', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي عملت التمارين', 'واجبها مكتمل'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي سلمت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها خلصان', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي حفظت الدرس', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير عملت التمارين/كملت الواجب/واجبها مكتمل');

// 5) Grades-not-money المنطق/الاقتصاد/الاجتماع/النفس/
// الإحصاء/التفاضل/الصرف/التجويد/التعبير الشفهي/
// الهندسة الفراغية/حساب المثلثات/التربية الوطنية.
{
  for (const kind of ['المنطق', 'الاقتصاد', 'الاجتماع', 'النفس', 'الإحصاء',
    'التفاضل', 'الصرف', 'التجويد', 'التعبير الشفهي', 'الهندسة الفراغية',
    'حساب المثلثات', 'التربية الوطنية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في المنطق 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في الإحصاء 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في النحو 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الخط 9')), grade('l5', 's1', 9));
}
console.log('ok المنطق/الاقتصاد/الإحصاء/التفاضل/الصرف/التجويد');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها عمرة الحصة الجاية', hF, 'lf1'],
    ['هي عندها مصيف الحصة الجاية', hF, 'lf1'],
    ['هي عندها تدريب سباحة الحصة الجاية', hF, 'lf1'],
    ['هي عندها تدريب كاراتيه الحصة الجاية', hF, 'lf1'],
    ['هي عندها تدريب جمباز الحصة الجاية', hF, 'lf1'],
    ['هي عندها درس رسم الحصة الجاية', hF, 'lf1'],
    ['هي عندها زيارة دكتور الحصة الجاية', hF, 'lf1'],
    ['هي عندها جلسة تخاطب الحصة الجاية', hF, 'lf1'],
    ['هي عندها رحلة مدرسة الحصة الجاية', hF, 'lf1'],
    ['هو عنده بطولة بكرة', hM, 'lof'],
    ['عنده بطولة بكرة', hM, 'lof'],
    ['عمر إيهاب عنده تدريب سباحة بكرة', [], 'lof'],
    ['عمر إيهاب عنده بطولة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: بطولة/عملية الجاية still exempt
  for (const [q, h, lesson] of [
    ['هي عندها بطولة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عملية الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده جنازة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي عمرة/مصيف/تدريب سباحة/رحلة مدرسة/بطولة بكرة');

// 7) Facts آخر دفعة جاتني/وصلتني من X/منها/منه.
{
  for (const [q, h, re] of [
    ['آخر دفعة جاتني من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر دفعة جاتني منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة وصلتني منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة جاتني منه امتى؟', hM, /2026-12-17/],
    // neighbors
    ['آخر فلوس جاتني من عمر إيهاب امتى؟', [], /2026-12-17/],
    ['آخر دفعة وصلتني من عمر إيهاب امتى؟', [], /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر دفعة جاتني/وصلتني من/منها/منه');

// 8) Compound tens minutes without دقيقة, early-hour
// tens minutes بالليل (04:30, was 16:30).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وتلاتة وتلاتين بالليل', '21:33'],
    ['حصة لجودي محمود بكرة تسعة إلا تلاتة وتلاتين بالليل', '20:27'],
    ['حصة لجودي محمود بكرة تسعة واتنين واربعين بالليل', '21:42'],
    ['حصة لجودي محمود بكرة أربعة وتلاتين دقيقة بالليل', '04:30'],
    ['حصة لجودي محمود بكرة اتنين واربعين دقيقة بالليل', '02:40'],
    ['حصة لجودي محمود بكرة تلاتة إلا تلاتين دقيقة بالليل', '02:30'],
    ['حصة لجودي محمود بكرة أربعة إلا اربعين دقيقة بالليل', '03:20'],
    // neighbors
    ['حصة لجودي محمود بكرة واحدة وخمسين دقيقة بالليل', '01:50'],
    ['حصة لجودي محمود بكرة تسعة وتلاتة وتلاتين دقيقة بالليل', '21:33'],
    ['حصة لجودي محمود بكرة أربعة وخمسة بالليل', '04:05'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وتلاتة وتلاتين بالليل/أربعة وتلاتين دقيقة');

// 9) Portal guardian-link/parent-account/family-portal/
// student-link/portal-access/parent-portal-blocked
// (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'guardian_link_revoked' },
    { status: 'parent_account_disabled' },
    { status: 'family_portal_disabled' },
    { status: 'student_link_blocked' },
    { status: 'portal_access_blocked' },
    { status: 'parent_portal_blocked' },
    { status: 'اتقفل رابط ولي الأمر' }, { status: 'بوابة الأسرة اتعطلت' },
    { status: 'حساب الطالب اتعطل' }, { status: 'رابط الطالب اتلغى' },
    { status: 'اتعطل حساب الأسرة' }, { status: 'بوابة ولي الأمر اتقفلت' },
    { status: 'elternkonto_deaktiviert' },
    { status: 'familienlink_gesperrt' },
    { status: 'schülerportal_entfernt' },
    { status: 'portalzugang_deaktiviert' },
    { guardianLinkRevoked: true }, { parentAccountDisabled: true },
    { familyPortalDisabled: true }, { studentLinkBlocked: true },
    { portalAccessBlocked: true }, { parentPortalBlocked: true },
    { guardianLinkRevokedAt: '2026-12-01' },
    { parentAccountDisabledAt: '2026-12-01' },
    { familyPortalDisabledAt: '2026-12-01' },
    { studentLinkBlockedAt: '2026-12-01' },
    { portalAccessBlockedAt: '2026-12-01' },
    { parentPortalBlockedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'guardian_link_revoked' },
    { status: 'اتقفل رابط ولي الأمر' }, { guardianLinkRevoked: true },
    { status: 'elternkonto_deaktiviert' }, { guardianLinkRevokedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianLinkRevoked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianLinkRevokedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal guardian-link/parent-account/family-portal/student-link');
console.log('review23Round69Boody20261221: all passed');
