/**
 * Review23 ROUND78 — Boody/portal. NEW only, deduped
 * vs rounds 1-77. Fresh probing: «شاركوا في المعرض
 * العلمي ما عدا X» NULL, «حضروا الأولمبياد/المعرض
 * العلمي ما عدا X» present (wrong polarity), «محدش
 * شارك في المعرض العلمي/الأولمبياد غير X» NULL/
 * refusal, «استكملوا الواجبات ما عدا X» NULL
 * (شاركوا في الأولمبياد/أنجزوا الواجبات already
 * correct); «8 مراجعات/مراجعة 9» PAYMENT, «حصة
 * تسعة مراجعة عشرة» NULL; أوقف جميع المهام حالا/
 * إيقاف كل العمليات الآن with ./،/و/حالا دلوقتي/
 * leading carded delete+payment (plain trailing
 * already refusal); هي أنجزت/استكملت الواجبات كلها
 * NULL, ما أنجزتش refusal; جابت في هندسة
 * الميكانيكا/اللغة الصينية 9 PAYMENT (علم النفس
 * already grade); عندها أولمبياد/معرض/رحلة علمية
 * الجاي NULL; آخر مبلغ وصلني/فلوس استلمتها منها
 * كان إمتى, امتى كان آخر مبلغ وصلني منها NULL
 * (plain كان امتى already answered); compound قبل
 * العصر NULL, واحدة وثلاثين ظهراً NULL (واحدة
 * وتمانية وعشرين ظهراً/بعد الظهر already 13:28);
 * portal schuelerportal_blockiert + بوابة الطالب
 * اتقفلت نهائيا resurrected in all four guards
 * (student_portal_blocked/بوابة الطالب اتقفلت/
 * studentPortalBlocked bool+stamp already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round78Boody20261221.test.ts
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


// 1) Exception شاركوا في المعرض العلمي/الأولمبياد,
// حضروا الأولمبياد/المعرض العلمي = absent; ما
// شاركوش/ما حضروش, محدش شارك/حضر = present;
// استكملوا الواجبات ما عدا = hw false, محدش
// استكمل = true.
{
  for (const q of ['كلهم شاركوا في المعرض العلمي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعرض ما عدا عمر إيهاب',
    'كلهم شاركوا في الأولمبياد العلمي ما عدا عمر إيهاب',
    'كلهم حضروا الأولمبياد ما عدا عمر إيهاب',
    'كلهم حضروا المعرض العلمي ما عدا عمر إيهاب',
    'كلهم حضروا الأولمبياد العلمي ما عدا عمر إيهاب',
    'شاركوا في المعرض العلمي ما عدا عمر إيهاب',
    'حضروا الأولمبياد ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات حضرن المعرض العلمي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في المعرض العلمي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['كلهم ما شاركوش في المعرض العلمي ما عدا عمر إيهاب',
    'كلهم ما حضروش الأولمبياد ما عدا عمر إيهاب',
    'كلهم ما حضروش المعرض العلمي ما عدا عمر إيهاب',
    'محدش شارك في المعرض العلمي غير عمر إيهاب',
    'محدش شارك في الأولمبياد غير عمر إيهاب',
    'ما حدش شارك في المعرض العلمي غير عمر إيهاب',
    'محدش شارك في الأولمبياد العلمي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم استكملوا الواجبات ما عدا عمر إيهاب',
    'كلهم أنجزوا الواجبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش استكمل الواجبات غير عمر إيهاب',
    'ما حدش استكمل الواجبات غير عمر إيهاب',
    'محدش أنجز الواجبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R78)
  assert.deepEqual(acts(cmd('كلهم شاركوا في الأولمبياد ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا المعرض ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش حضر الأولمبياد غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش في الأولمبياد ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
}
console.log('ok استثناء شاركوا في المعرض العلمي/حضروا الأولمبياد');

// 2) Corrections مراجعات/مراجعة (first wins),
// حصة تسعة مراجعة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 مراجعات 9', 'جودي محمود جابت 8 مراجعة 9',
    'جودي محمود جابت ثمانية مراجعة تسعة',
    'جودي محمود جابت في هندسة الميكانيكا 8 مراجعة 9',
    'جودي محمود جابت 8 مراجعة 9 في هندسة الميكانيكا'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة مراجعة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة مراجعات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة مراجعة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مراجعة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مراجعة عشرة ظهراً')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مراجعة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 مراجعات 9', 'جودي محمود جابت 8 مراجعة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R77)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 استدراك 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة استدراك عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح مراجعات/مراجعة/حصة تسعة مراجعة عشرة');

// 3) Trailing/leading أوقف جميع المهام حالا, إيقاف
// كل العمليات الآن (./،/و/حالا دلوقتي forms).
{
  for (const q of ['امسح جودي محمود أوقف جميع المهام حالا.',
    'امسح جودي محمود إيقاف كل العمليات الآن.',
    'امسح جودي محمود وأوقف جميع المهام حالا',
    'امسح جودي محمود وإيقاف كل العمليات الآن',
    'امسح جودي محمود أوقف جميع المهام حالا دلوقتي',
    'امسح جودي محمود إيقاف كل العمليات الآن حالا',
    'يا بودي امسح جودي محمود أوقف جميع المهام حالا',
    'أوقف جميع المهام حالا امسح جودي محمود',
    'إيقاف كل العمليات الآن امسح جودي محمود',
    'جودي محمود دفعت 150 أوقف جميع المهام حالا.',
    'جودي محمود دفعت 150، إيقاف كل العمليات الآن',
    'جودي محمود دفعت 150، أوقف جميع المهام حالا',
    'جودي محمود دفعت 150 وإيقاف كل العمليات الآن',
    // neighbors (already refusal before R78)
    'امسح جودي محمود أوقف جميع المهام حالا',
    'امسح جودي محمود إيقاف كل العمليات الآن',
    'جودي محمود دفعت 150 أوقف جميع المهام حالا',
    'جودي محمود دفعت 150 إيقاف كل العمليات الآن']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok أوقف جميع المهام حالا/إيقاف كل العمليات الآن');

// 4) Pronouns أنجزت/استكملت الواجبات كلها (never
// payment/refusal).
{
  for (const q of ['هي أنجزت الواجبات كلها', 'هي استكملت الواجبات كلها',
    'هي أنجزت كل الواجبات', 'هي استكملت كل الواجبات',
    'هي أنجزت الواجبات', 'هي استكملت الواجبات'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أنجز الواجبات كلها', 'هو استكمل الواجبات كلها',
    'هو أنجز كل الواجبات'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أنجزتش الواجبات كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما استكملتش الواجبات كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أنجزش الواجبات كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما استكملش الواجبات كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('جودي محمود أنجزت الواجبات كلها')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود استكملت الواجبات كلها')), hw('l5', 's1', true));
  for (const q of ['هي أنجزت الواجبات كلها', 'هي استكملت الواجبات كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R77)
  assert.deepEqual(acts(cmd('هي خلصت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أكملت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أنجزت/استكملت الواجبات كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الميكانيكا', 'هندسة الميكانيكا التطبيقية',
    'اللغة الصينية', 'اللغة الصينية المبسطة', 'الصينية', 'الميكانيكا',
    'علم النفس التربوي', 'علم النفس الاجتماعي', 'علم النفس']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الميكانيكا 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الصينية 9')), grade('l5', 's1', 9));
  // neighbors (already grade before R78)
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النفس 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الاتصالات 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الميكانيكا/اللغة الصينية/علم النفس');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها أولمبياد الجاي', hF, 'lf1'],
    ['هي عندها أولمبياد الجاية', hF, 'lf1'],
    ['هي عندها أولمبياد الرياضيات الجاي', hF, 'lf1'],
    ['هي عندها أولمبياد الحصة الجاية', hF, 'lf1'],
    ['هي عندها معرض الجاي', hF, 'lf1'],
    ['هي عندها معرض الجاية', hF, 'lf1'],
    ['هي عندها معرض علمي الجاي', hF, 'lf1'],
    ['هي عندها معرض علمي الجاية', hF, 'lf1'],
    ['هي عندها معرض الحصة الجاية', hF, 'lf1'],
    ['هي عندها رحلة علمية الجاية', hF, 'lf1'],
    ['هي عندها رحلة علمية الجاي', hF, 'lf1'],
    ['هي عندها رحلة علمية الحصة الجاية', hF, 'lf1'],
    ['جودي محمود عندها أولمبياد الجاية', [], 'lf1'],
    ['جودي محمود عندها رحلة علمية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معرض الجاي', [], 'lof'],
    ['عمر إيهاب عنده أولمبياد الجاي', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها أولمبياد بكرة', snap, hF)?.actions?.length);
  // neighbors (already exempt before R78)
  for (const [q, h, lesson] of [
    ['هي عندها بطولة الجاية', hF, 'lf1'],
    ['هي عندها رحلة الجاية', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي أولمبياد/معرض/رحلة علمية الجاي');

// 7) Facts آخر مبلغ وصلني/فلوس استلمتها منها (كان
// إمتى/امتى كان/امتى-first/named forms).
{
  for (const [q, h, re] of [
    ['آخر مبلغ وصلني منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر فلوس استلمتها منها كان إمتى؟', hF, /2026-12-15/],
    ['إمتى آخر مبلغ وصلني منها؟', hF, /2026-12-15/],
    ['إمتى آخر فلوس استلمتها منها؟', hF, /2026-12-15/],
    ['امتى كان آخر مبلغ وصلني منها؟', hF, /2026-12-15/],
    ['امتى كان آخر فلوس استلمتها منها؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني منها امتى كان؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر فلوس استلمتها من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ وصلني منه كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R78)
    ['آخر مبلغ وصلني منها كان امتى؟', hF, /2026-12-15/],
    ['آخر فلوس استلمتها منها كان امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني منها امتى؟', hF, /2026-12-15/],
    ['امتى آخر فلوس استلمتها منها؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ وصلني منها/فلوس استلمتها منها');

// 8) Compound minutes, قبل العصر/بعد الظهر/ظهراً
// periods (incl. ثلاثين spelling).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة أربعة وستة وعشرين قبل العصر', '16:26'],
    ['حصة لجودي محمود بكرة خمسة وسبعة وعشرين قبل العصر', '17:27'],
    ['حصة لجودي محمود بكرة تلاتة وتمانية وعشرين قبل العصر', '15:28'],
    ['حصة لجودي محمود بكرة أربعة وتمانية وعشرين قبل العصر', '16:28'],
    ['حصة لجودي محمود بكرة أربعة و28 قبل العصر', '16:28'],
    ['حصة لجودي محمود بكرة أربعة وتمانية وعشرين دقيقة قبل العصر', '16:28'],
    ['حصة لجودي محمود بكرة الساعة أربعة وتمانية وعشرين قبل العصر', '16:28'],
    ['حصة لجودي محمود بكرة واحدة وتمانية وعشرين قبل العصر', '13:28'],
    ['حصة لجودي محمود بكرة اتنين وتمانية وعشرين قبل العصر', '14:28'],
    ['حصة لجودي محمود بكرة عشرة وستة وعشرين قبل العصر', '10:26'],
    ['حصة لجودي محمود بكرة أربعة إلا خمسة وعشرين قبل العصر', '15:35'],
    ['حصة لجودي محمود بكرة واحدة وثلاثين ظهراً', '13:30'],
    ['حصة لجودي محمود بكرة واحدة وثلاثين بعد الظهر', '13:30'],
    ['حصة لجودي محمود بكرة أربعة وثلاثين قبل العصر', '16:30'],
    // neighbors (already correct before R78)
    ['حصة لجودي محمود بكرة واحدة وتمانية وعشرين ظهراً', '13:28'],
    ['حصة لجودي محمود بكرة واحدة وتمانية وعشرين بعد الظهر', '13:28'],
    ['حصة لجودي محمود بكرة واحدة وسبعة وعشرين بعد الظهر', '13:27'],
    ['حصة لجودي محمود بكرة أربعة وستة وعشرين بعد العصر', '16:26'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة قبل العصر/بعد الظهر المركبة');

// 9) Portal student_portal_blocked (all four guards;
// بوابة الطالب اتقفلت/studentPortalBlocked bool+stamp
// already covered, schuelerportal_blockiert +
// نهائيا variant not).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'schuelerportal_blockiert' },
    { status: 'schülerportal_blockiert' },
    { status: 'بوابة الطالب اتقفلت نهائيا' },
    // neighbors (already gone before R78)
    { status: 'student_portal_blocked' },
    { status: 'بوابة الطالب اتقفلت' },
    { studentPortalBlocked: true },
    { studentPortalBlockedAt: '2026-12-01' },
    { status: 'student_portal_suspended' },
    { studentPortalSuspended: true },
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
  for (const extra of [{ status: 'schuelerportal_blockiert' },
    { status: 'schülerportal_blockiert' },
    { status: 'بوابة الطالب اتقفلت نهائيا' },
    { status: 'student_portal_blocked' },
    { status: 'بوابة الطالب اتقفلت' },
    { studentPortalBlocked: true },
    { studentPortalBlockedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ studentPortalBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ studentPortalBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal student_portal_blocked');
console.log('review23Round78Boody20261221: all passed');
