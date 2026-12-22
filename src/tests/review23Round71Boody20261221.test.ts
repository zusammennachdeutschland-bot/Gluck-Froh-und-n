/**
 * Review23 ROUND71 — Boody/portal. NEW only, deduped
 * vs rounds 1-70 (R70=46). Fresh probing: «حضروا
 * الندوة/الورشة/الاجتماع ما عدا X» present (wrong
 * polarity), «شاركوا في النشاط/جاوبوا الأسئلة/اتواجدوا
 * في الحصة ما عدا X» NULL, «ما اتواجدوش ما عدا X»
 * refusal, «محدش دخل الحصة/كان موجود غير X» NULL,
 * «كتبوا التمارين ما عدا X»/«محدش كتب التمارين غير X»
 * NULL; «8 تبادل/تعويض عن 9» PAYMENT, «دفعت 150 خطأي
 * 200» carded 150, «حصة تسعة غلطتي عشرة» NULL, «جابت
 * 9 غلطتي 8» PAYMENT; trailing وقف/الغي كل حاجة
 * حالا/فورا, وقف كلشي دلوقتي, بطل كل حاجة, وقف أي
 * حاجة/الغي أي شيء, وقف/الغي/وقفي كل العمليات/الأوامر
 * carded delete+payment; هي أتمت/جهزت/أنهت الواجب/كتبت
 * التمارين NULL, ما أتمتش/جهزتش/كتبتش/أنهتش refusal,
 * هو أتم/جهز/أنهى/كتب NULL; جابت في الكيمياء العضوية/
 * الفيزياء الحديثة/الجيولوجيا/علم النفس/البرمجة/
 * الحاسب الآلي/الدراسات الاجتماعية/الخط العربي/
 * التربية الموسيقية 9 PAYMENT, درجتها في الجيولوجيا/
 * علامتها في البرمجة NULL; عندها اختبار/زيارة/موعد
 * دكتور الحصة الجاية NULL, عنده اختبار/زيارة/موعد
 * دكتور بكرة NULL; آخر تحويل/مبلغ وصلني منها, آخر
 * حوالة بعتتها لي, آخر فلوس جاتلي منها, آخر دفعة
 * حولها/بعتها لي NULL; تسعة وثمانية وعشرين بالليل/
 * وثمانية وتلاتين الصبح/عشرة إلا ثمانية وعشرين NULL,
 * compound العصر/الضهر NULL; portal
 * family_portal_revoked/student_access_revoked/
 * family_link_disabled/parent_account_blocked + Arabic
 * حساب الطالب اتقفل/اتقفل حساب الطالب/رابط الطالب
 * اتعطل + German elternportal_deaktiviert/
 * schülerportal_deaktiviert/elternkonto_gesperrt/
 * familienzugang_gesperrt resurrected in all four
 * guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round71Boody20261221.test.ts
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


// 1) Exception حضروا الندوة/الورشة/الاجتماع, شاركوا في
// النشاط, جاوبوا الأسئلة, اتواجدوا = absent; ما
// اتواجدوش, محدش دخل الحصة/كان موجود = present; كتبوا
// التمارين ما عدا = hw false, محدش كتب التمارين = true.
{
  assert.deepEqual(acts(cmd('كلهم حضروا الندوة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الورشة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الاجتماع ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حضرن الندوة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في النشاط ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم جاوبوا الأسئلة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم اتواجدوا في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات اتواجدن في الحصة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما اتواجدوش ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما اتواجدوش في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش دخل الحصة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش كان موجود غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم كتبوا التمارين ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('محدش كتب التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم حضروا اللقاء ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ردوا على الأسئلة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم دخلوا الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش حل التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء حضروا الندوة/شاركوا في النشاط/اتواجدوا/كتبوا التمارين');

// 2) Corrections تبادل/تعويض عن (first wins), دفعت
// خطأي/حصة غلطتي/جابت غلطتي (second wins).
{
  for (const q of ['جودي محمود جابت 8 تبادل 9', 'جودي محمود جابت 8 تعويض عن 9',
    'جودي محمود جابت في الجيولوجيا 8 تبادل 9',
    'جودي محمود جابت 8 تبادل 9 في الجيولوجيا'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.ok((cmd('جودي محمود دفعت 150 خطأي 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة غلطتي عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 غلطتي 8')), grade('l5', 's1', 8));
  for (const q of ['جودي محمود جابت 8 تبادل 9', 'جودي محمود جابت 9 غلطتي 8'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 نظير 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 سوري 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سوري عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تبادل/تعويض عن/دفعت خطأي/حصة غلطتي');

// 3) Trailing حالا/فورا, كلشي دلوقتي, بطل, أي حاجة/شيء,
// كل العمليات/الأوامر cancels.
{
  for (const q of ['امسح جودي محمود وقف كل حاجة حالا',
    'امسح جودي محمود الغي كل حاجة حالا',
    'امسح جودي محمود وقف كل حاجة فورا',
    'امسح جودي محمود الغي كل حاجة فوراً',
    'امسح جودي محمود وقف كلشي دلوقتي',
    'امسح جودي محمود بطل كل حاجة',
    'امسح جودي محمود وقف أي حاجة',
    'امسح جودي محمود الغي أي شيء',
    'امسح جودي محمود وقف كل العمليات',
    'امسح جودي محمود الغي كل الأوامر',
    'امسح جودي محمود وقفي كل العمليات',
    'جودي محمود دفعت 150 وقف كل العمليات',
    'جودي محمود دفعت 150 بطل كل حاجة']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجه');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجة حالا/فورا/كلشي دلوقتي/بطل/كل العمليات');

// 4) Pronouns أتمت/جهزت/أنهت الواجب, كتبت التمارين
// (never payment/refusal).
{
  for (const q of ['هي أتمت الواجب', 'هي جهزت الواجب', 'هي أنهت الواجب',
    'هي كتبت التمارين'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أتم الواجب', 'هو جهز الواجب', 'هو أنهى الواجب',
    'هو كتب التمارين'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أتمتش الواجب', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما جهزتش الواجب', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما كتبتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أنهتش الواجب', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أتمش الواجب', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما جهزش الواجب', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما كتبش التمارين', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي أتمت الواجب', 'هي كتبت التمارين'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي حلت التمارين', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها كامل', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي سلمت الواجب', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أتمت/جهزت/أنهت الواجب/كتبت التمارين');

// 5) Grades-not-money الكيمياء العضوية/الفيزياء
// الحديثة/الجيولوجيا/علم النفس/البرمجة/الحاسب الآلي/
// الدراسات الاجتماعية/الخط العربي/التربية الموسيقية.
{
  for (const kind of ['الكيمياء العضوية', 'الفيزياء الحديثة', 'الجيولوجيا',
    'علم النفس', 'البرمجة', 'الحاسب الآلي', 'الدراسات الاجتماعية',
    'الخط العربي', 'التربية الموسيقية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الجيولوجيا 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في البرمجة 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في المطالعة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في النحو 9')), grade('l5', 's1', 9));
}
console.log('ok الكيمياء العضوية/الجيولوجيا/علم النفس/البرمجة/الحاسب الآلي');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها اختبار الحصة الجاية', hF, 'lf1'],
    ['هي عندها زيارة الحصة الجاية', hF, 'lf1'],
    ['هي عندها موعد دكتور الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده اختبار بكرة', [], 'lof'],
    ['عمر إيهاب عنده زيارة بكرة', [], 'lof'],
    ['عمر إيهاب عنده موعد دكتور بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // no lesson tomorrow for Judy: never exempt another
  assert.ok(!cmd('هي عندها زيارة بكرة', snap, hF)?.actions?.length);
  // neighbors: موعد سفر/امتحان still exempt
  for (const [q, h, lesson] of [
    ['هي عندها موعد سفر الحصة الجاية', hF, 'lf1'],
    ['هي عندها امتحان الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده امتحان بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي اختبار/زيارة/موعد دكتور');

// 7) Facts آخر تحويل/مبلغ وصلني منها, حوالة بعتتها لي,
// فلوس جاتلي منها, دفعة حولها/بعتها لي.
{
  for (const [q, h, re] of [
    ['آخر تحويل وصلني منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة بعتتها لي امتى؟', hF, /2026-12-15/],
    ['آخر فلوس جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة حولها لي امتى؟', hM, /2026-12-17/],
    ['آخر دفعة بعتها لي امتى؟', hF, /2026-12-15/],
    // neighbors
    ['آخر فلوس حولتها لي امتى؟', hF, /2026-12-15/],
    ['آخر حوالة منه امتى؟', hM, /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر تحويل وصلني منها/حوالة بعتتها/دفعة حولها لي');

// 8) ثمانية compound minutes, العصر/الضهر periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وثمانية وعشرين بالليل', '21:28'],
    ['حصة لجودي محمود بكرة تسعة وثمانية وتلاتين الصبح', '09:38'],
    ['حصة لجودي محمود بكرة عشرة إلا ثمانية وعشرين بالليل', '21:32'],
    ['حصة لجودي محمود بكرة أربعة وخمسة وعشرين العصر', '16:25'],
    ['حصة لجودي محمود بكرة خمسة وتلاتة وتلاتين العصر', '17:33'],
    ['حصة لجودي محمود بكرة اتناشر وخمسة وعشرين الضهر', '12:25'],
    ['حصة لجودي محمود بكرة واحدة وخمسة وعشرين الضهر', '13:25'],
    ['حصة لجودي محمود بكرة اتناشر إلا خمسة وعشرين الضهر', '11:35'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وستة وعشرين دقيقه بالليل', '21:26'],
    ['حصة لجودي محمود بكرة عشرة إلا تمانية وعشرين بالليل', '21:32'],
    ['حصة لجودي محمود بكرة اتناشر وربع الضهر', '12:15'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة ثمانية وعشرين/العصر/الضهر المركبة');

// 9) Portal family-portal/student-access/family-link/
// parent-account (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'family_portal_revoked' },
    { status: 'student_access_revoked' },
    { status: 'family_link_disabled' },
    { status: 'parent_account_blocked' },
    { status: 'حساب الطالب اتقفل' }, { status: 'اتقفل حساب الطالب' },
    { status: 'رابط الطالب اتعطل' },
    { status: 'elternportal_deaktiviert' },
    { status: 'schülerportal_deaktiviert' },
    { status: 'elternkonto_gesperrt' },
    { status: 'familienzugang_gesperrt' },
    { familyPortalRevoked: true }, { studentAccessRevoked: true },
    { familyLinkDisabled: true }, { parentAccountBlocked: true },
    { familyPortalRevokedAt: '2026-12-01' },
    { studentAccessRevokedAt: '2026-12-01' },
    { familyLinkDisabledAt: '2026-12-01' },
    { parentAccountBlockedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'family_portal_revoked' },
    { status: 'حساب الطالب اتقفل' }, { familyPortalRevoked: true },
    { status: 'elternportal_deaktiviert' },
    { familyPortalRevokedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ familyPortalRevoked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyPortalRevokedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal family-portal/student-access/family-link/parent-account');
console.log('review23Round71Boody20261221: all passed');
