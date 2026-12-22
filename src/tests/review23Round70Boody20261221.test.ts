/**
 * Review23 ROUND70 — Boody/portal. NEW only, deduped
 * vs rounds 1-69 (R69=46). Fresh probing: «حضروا اللقاء
 * ما عدا X» present (wrong polarity), «تفاعلوا في
 * الحصة/سمعوا الدرس ما عدا X» NULL, «ما حضروش الميتنج/
 * ما شاركوش في الحصة/ما جاوبوش على الأسئلة/ما تفاعلوش/
 * ما سمعوش الدرس ما عدا X» refusal, «محدش شارك/رد على
 * الأسئلة/تفاعل/سمع الدرس غير X» NULL, «حلوا/حلن
 * التمارين ما عدا X» NULL, «محدش حل التمارين/أنجز/خلص
 * الواجب غير X» NULL; «8 نظير/مقابل/استبدال 9» PAYMENT,
 * «دفعت 150 سوري/معلش/اوبس 200» carded 150, «حصة تسعة
 * سوري/معلش/اوبس عشرة» NULL; trailing وقف/الغي كل حاجه,
 * وقفي كل حاجة/شيء, وقف/الغي كل الأشياء/كلشي, وقف/الغي
 * كل حاجة دلوقتي carded delete+payment; هي حلت التمارين/
 * أنجزت الواجب/واجبها تام NULL, ما حلتش/ما أنجزتش
 * refusal, هو حل/أنجز/واجبه تام NULL; جابت في المطالعة/
 * التربية الفنية/التربية الرياضية/الدين/العقيدة/الفقه/
 * السيرة/الحديث/الإملاء والخط 9 PAYMENT, درجتها في
 * الدين/علامتها في المطالعة NULL; عندها موعد سفر/كورس/
 * درس خصوصي الحصة الجاية NULL, عنده كورس/موعد سفر بكرة
 * NULL; آخر فلوس حولتها/بعتتها لي NULL, آخر مبلغ حولتها
 * لي wrong-student, آخر فلوس حوله/بعته لي NULL; تسعة
 * وستة وعشرين دقيقه بالليل/الصبح NULL, الساعة تسعة/
 * تسعة ونص/تسعة وستة وعشرين بالليل NULL, اتنين وسبعة
 * وتلاتين الفجر NULL, تسعة وتلاتة وعشرين/عشرة إلا سبعة
 * وعشرين الصبح NULL; portal parent_link_revoked/
 * student_portal_revoked/guardian_portal_disabled/
 * parent_access_blocked/family_access_disabled/
 * student_account_blocked/guardian_account_disabled/
 * parent_suspended/portal_terminated + Arabic حساب ولي
 * الأمر اتقفل/بوابة الطالب اتعطلت/رابط الأسرة اتلغى/
 * حساب الأسرة اتقفل/بوابة ولي الأمر اتعطلت/اتلغى رابط
 * الأسرة/اتعطل رابط الطالب + German elternlink_gesperrt/
 * familienportal_deaktiviert/schülerkonto_gesperrt/
 * guardianzugang_gesperrt/familienkonto_deaktiviert
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round70Boody20261221.test.ts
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

// 1) Exception حضروا اللقاء/تفاعلوا في الحصة/سمعوا
// الدرس ما عدا = absent; ما حضروش الميتنج/ما شاركوش/
// ما جاوبوش/ما تفاعلوش/ما سمعوش الدرس ما عدا, محدش
// شارك/رد/تفاعل/سمع الدرس غير = present; حلوا/حلن
// التمارين ما عدا = hw false, محدش حل/أنجز/خلص = true.
{
  assert.deepEqual(acts(cmd('كلهم حضروا اللقاء ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حضرن اللقاء ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم تفاعلوا في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم سمعوا الدرس ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش الميتنج ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما جاوبوش على الأسئلة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما تفاعلوش في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما سمعوش الدرس ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك في الحصة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش رد على الأسئلة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش تفاعل في الحصة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش سمع الدرس غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم حلوا التمارين ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات حلن التمارين ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('محدش حل التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('محدش أنجز الواجب غير عمر إيهاب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('محدش خلص الواجب غير عمر إيهاب')), hw('lo0', 's2', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم حضروا الميتنج ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش كتب الواجب غير عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء حضروا اللقاء/تفاعلوا/سمعوا الدرس/حلوا التمارين ما عدا');

// 2) Corrections نظير/مقابل/استبدال (first wins),
// دفعت/حصة سوري/معلش/اوبس (second wins).
{
  for (const q of ['جودي محمود جابت 8 نظير 9', 'جودي محمود جابت 8 مقابل 9',
    'جودي محمود جابت 8 استبدال 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['جودي محمود دفعت 150 سوري 200', 'جودي محمود دفعت 150 معلش 200',
    'جودي محمود دفعت 150 اوبس 200'])
    assert.ok((cmd(q)?.actions || [])
      .some((a: any) => a.type === 'record_payment' && a.amount === 200), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سوري عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة معلش عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة اوبس عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  for (const q of ['جودي محمود جابت 8 نظير 9', 'جودي محمود جابت 8 مقابل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 سوري 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بديل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 عوضا عن 9')), grade('l5', 's1', 8));
}
console.log('ok تصحيح نظير/مقابل/استبدال/دفعت سوري/حصة معلش');

// 3) Trailing وقف/الغي كل حاجه/الأشياء/كلشي, وقفي كل
// حاجة/شيء, وقف/الغي كل حاجة دلوقتي cancels.
{
  for (const q of ['امسح جودي محمود وقف كل حاجه',
    'امسح جودي محمود الغي كل حاجه',
    'امسح جودي محمود وقفي كل حاجة',
    'امسح جودي محمود وقفي كل شيء',
    'امسح جودي محمود وقف كل الأشياء',
    'امسح جودي محمود الغي كل الأشياء',
    'امسح جودي محمود وقف كلشي',
    'امسح جودي محمود الغي كلشي',
    'امسح جودي محمود وقف كل حاجة دلوقتي',
    'امسح جودي محمود الغي كل حاجة دلوقتي',
    'جودي محمود دفعت 150 وقف كل حاجه',
    'جودي محمود دفعت 150 وقف كلشي']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل شيء');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجه/الأشياء/كلشي/وقفي/دلوقتي');

// 4) Pronouns حلت التمارين/أنجزت الواجب/واجبها تام
// (never payment/refusal).
{
  for (const q of ['هي حلت التمارين', 'هي أنجزت الواجب', 'واجبها تام'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو حل التمارين', 'هو أنجز الواجب', 'واجبه تام'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما حلتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أنجزتش الواجب', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما حلش التمارين', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما أنجزش الواجب', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي حلت التمارين', 'واجبها تام'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي عملت التمارين', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها مكتمل', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصت الواجب', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير حلت التمارين/أنجزت الواجب/واجبها تام');

// 5) Grades-not-money المطالعة/التربية الفنية/التربية
// الرياضية/الدين/العقيدة/الفقه/السيرة/الحديث/الإملاء والخط.
{
  for (const kind of ['المطالعة', 'التربية الفنية', 'التربية الرياضية', 'الدين',
    'العقيدة', 'الفقه', 'السيرة', 'الحديث']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء والخط 9')),
    grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الدين 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في المطالعة 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في المنطق 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الجبر 9')), grade('l5', 's1', 9));
}
console.log('ok المطالعة/التربية الفنية/الدين/العقيدة/الفقه/الإملاء والخط');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها موعد سفر الحصة الجاية', hF, 'lf1'],
    ['هي عندها كورس الحصة الجاية', hF, 'lf1'],
    ['هي عندها درس خصوصي الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده كورس بكرة', [], 'lof'],
    ['عمر إيهاب عنده موعد سفر بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: عمرة/بطولة الجاية still exempt
  for (const [q, h, lesson] of [
    ['هي عندها عمرة الحصة الجاية', hF, 'lf1'],
    ['هي عندها بطولة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده بطولة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي موعد سفر/كورس/درس خصوصي');

// 7) Facts آخر فلوس/مبلغ حولتها/بعتتها/حوله/بعته لي.
{
  for (const [q, h, re] of [
    ['آخر فلوس حولتها لي امتى؟', hF, /2026-12-15/],
    ['آخر فلوس بعتتها لي امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ حولتها لي امتى؟', hF, /2026-12-15/],
    ['آخر فلوس حوله لي امتى؟', hM, /2026-12-17/],
    ['آخر فلوس بعته لي امتى؟', hM, /2026-12-17/],
    // neighbors
    ['آخر دفعة جاتني منها امتى؟', hF, /2026-12-15/],
    ['آخر فلوس استلمتها من عمر إيهاب امتى؟', [], /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر فلوس حولتها/بعتتها/حوله/بعته لي');

// 8) دقيقه spelling, الساعة prefix, compound الصبح/الفجر.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وستة وعشرين دقيقه بالليل', '21:26'],
    ['حصة لجودي محمود بكرة تسعة وستة وعشرين دقيقه الصبح', '09:26'],
    ['حصة لجودي محمود بكرة الساعة تسعة بالليل', '21:00'],
    ['حصة لجودي محمود بكرة الساعة تسعة ونص بالليل', '21:30'],
    ['حصة لجودي محمود بكرة الساعة تسعة وستة وعشرين بالليل', '21:26'],
    ['حصة لجودي محمود بكرة اتنين وسبعة وتلاتين الفجر', '02:37'],
    ['حصة لجودي محمود بكرة تسعة وتلاتة وعشرين الصبح', '09:23'],
    ['حصة لجودي محمود بكرة عشرة إلا سبعة وعشرين الصبح', '09:33'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وستة وعشرين دقيقة بالليل', '21:26'],
    ['حصة لجودي محمود بكرة تسعة وتلاتة وتلاتين بالليل', '21:33'],
    ['حصة لجودي محمود بكرة أربعة وتلاتين دقيقة بالليل', '04:30'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة دقيقه/الساعة تسعة/الفجر/الصبح المركبة');

// 9) Portal parent-link/student-portal/guardian-portal/
// parent-access/family-access/student-account/
// guardian-account/parent-suspended/portal-terminated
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
    { status: 'parent_link_revoked' },
    { status: 'student_portal_revoked' },
    { status: 'guardian_portal_disabled' },
    { status: 'parent_access_blocked' },
    { status: 'family_access_disabled' },
    { status: 'student_account_blocked' },
    { status: 'guardian_account_disabled' },
    { status: 'parent_suspended' },
    { status: 'portal_terminated' },
    { status: 'حساب ولي الأمر اتقفل' }, { status: 'بوابة الطالب اتعطلت' },
    { status: 'رابط الأسرة اتلغى' }, { status: 'حساب الأسرة اتقفل' },
    { status: 'بوابة ولي الأمر اتعطلت' }, { status: 'اتلغى رابط الأسرة' },
    { status: 'اتعطل رابط الطالب' },
    { status: 'elternlink_gesperrt' },
    { status: 'familienportal_deaktiviert' },
    { status: 'schülerkonto_gesperrt' },
    { status: 'guardianzugang_gesperrt' },
    { status: 'familienkonto_deaktiviert' },
    { parentLinkRevoked: true }, { studentPortalRevoked: true },
    { guardianPortalDisabled: true }, { parentAccessBlocked: true },
    { familyAccessDisabled: true }, { studentAccountBlocked: true },
    { guardianAccountDisabled: true },
    { parentLinkRevokedAt: '2026-12-01' },
    { studentPortalRevokedAt: '2026-12-01' },
    { guardianPortalDisabledAt: '2026-12-01' },
    { parentAccessBlockedAt: '2026-12-01' },
    { familyAccessDisabledAt: '2026-12-01' },
    { studentAccountBlockedAt: '2026-12-01' },
    { guardianAccountDisabledAt: '2026-12-01' },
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
  for (const extra of [{ status: 'parent_link_revoked' },
    { status: 'حساب ولي الأمر اتقفل' }, { parentLinkRevoked: true },
    { status: 'elternlink_gesperrt' }, { parentLinkRevokedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ parentLinkRevoked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ parentLinkRevokedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal parent-link/student-portal/guardian-portal/parent-access');
console.log('review23Round70Boody20261221: all passed');
