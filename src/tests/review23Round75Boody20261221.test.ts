/**
 * Review23 ROUND75 — Boody/portal. NEW only, deduped
 * vs rounds 1-74 (R74=46). Fresh probing: «حضروا
 * الكرنفال/المهرجان/الافتتاح ما عدا X» present (wrong
 * polarity), «شاركوا في المنافسة/الدوري/الكأس/
 * الأولمبياد ما عدا X» NULL, «ما حضروش الكرنفال/ما
 * شاركوش في المنافسة ما عدا X» refusal, «محدش شارك في
 * المسابقة/الدوري غير X» NULL, «أنجزوا التكليفات/
 * المشاريع، جهزوا المشاريع/التكليفات، سلموا الواجبات
 * ما عدا X»/«محدش أنجز التكليفات/جهز المشاريع/سلم
 * الواجبات غير X» NULL; «8 تعديلا/تصويبا/تقويما/
 * إصلاحا 9» PAYMENT, «حصة تسعة سهوا/غلطا/زللا/هفوا
 * عشرة» NULL; trailing وقف كل حاجة فورا الآن/الآن
 * فورا, إيقاف جميع الإجراءات, إلغاء جميع التعليمات
 * carded delete+payment; هي أتمت/أنهت التمارين/
 * الأنشطة NULL, ما أتمتش/أنهتش refusal, هو أتم/أنهى
 * NULL; جابت في هندسة البرمجيات/تكنولوجيا المعلومات/
 * اللغة الفرنسية/الألمانية/الإسبانية/الإيطالية/
 * الرياضيات التطبيقية/الإحصاء والاحتمالات/الاقتصاد
 * المنزلي/هندسة الحاسوب 9 PAYMENT, درجتها في اللغة
 * الفرنسية، علامتها في هندسة البرمجيات NULL; عندها
 * وليمة/سهرة/نزهة الحصة الجاية NULL, عنده سهرة/نزهة
 * بكرة NULL; آخر فلوس وصلتلي منها, آخر مبلغ قبضته
 * منها, آخر دفعة قبضتها/بعتتها ليا, آخر حوالة قبضتها
 * منها, آخر فلوس بعتتها ليا NULL; compound قبل
 * المغرب/بعد الفجر/قبل العشا/قبل الفجر NULL, واحدة
 * ظهراً wrong hour 01:25; portal guardian_link_blocked/
 * family_link_blocked/student_link_suspended/
 * parent_link_blocked + Arabic حساب الطالب اتوقف/
 * رابط الأسرة اتعطل/بوابة ولي الأمر اتوقفت/حساب
 * الأسرة اتعطل + German schülerportal_blockiert/
 * elternkonto_blockiert/familienlink_blockiert/
 * schülerlink_blockiert resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round75Boody20261221.test.ts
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



// 1) Exception حضروا الكرنفال/المهرجان/الافتتاح,
// شاركوا في المنافسة/الدوري/الكأس/الأولمبياد = absent;
// ما حضروش الكرنفال/ما شاركوش في المنافسة, محدش شارك
// في المسابقة/الدوري = present; أنجزوا التكليفات/
// المشاريع، جهزوا المشاريع/التكليفات، سلموا الواجبات
// ما عدا = hw false, محدش أنجز/جهز/سلم = true.
{
  for (const q of ['كلهم حضروا الكرنفال ما عدا عمر إيهاب',
    'كلهم حضروا المهرجان ما عدا عمر إيهاب',
    'كلهم حضروا الافتتاح ما عدا عمر إيهاب',
    'كلهم شاركوا في المنافسة ما عدا عمر إيهاب',
    'كلهم شاركوا في الدوري ما عدا عمر إيهاب',
    'كلهم شاركوا في الكأس ما عدا عمر إيهاب',
    'كلهم شاركوا في الأولمبياد ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات حضرن الكرنفال ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش الكرنفال ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش في المنافسة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك في المسابقة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك في الدوري غير عمر إيهاب')), att('lo0', 's2', 'present'));
  for (const q of ['كلهم أنجزوا التكليفات ما عدا عمر إيهاب',
    'كلهم أنجزوا المشاريع ما عدا عمر إيهاب',
    'كلهم جهزوا المشاريع ما عدا عمر إيهاب',
    'كلهم جهزوا التكليفات ما عدا عمر إيهاب',
    'كلهم سلموا الواجبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش أنجز التكليفات غير عمر إيهاب',
    'محدش أنجز المشاريع غير عمر إيهاب',
    'محدش جهز المشاريع غير عمر إيهاب',
    'محدش سلم الواجبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (R74)
  assert.deepEqual(acts(cmd('كلهم حضروا الحفل ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في البطولة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش أنجز الواجبات غير عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء حضروا الكرنفال/شاركوا في المنافسة/أنجزوا التكليفات');

// 2) Corrections تعديلا/تصويبا/تقويما/إصلاحا (first
// wins), حصة سهوا/غلطا/زللا/هفوا (second wins).
{
  for (const q of ['جودي محمود جابت 8 تعديلا 9', 'جودي محمود جابت 8 تصويبا 9',
    'جودي محمود جابت 8 تقويما 9', 'جودي محمود جابت 8 إصلاحا 9',
    'جودي محمود جابت في هندسة البرمجيات 8 تعديلا 9',
    'جودي محمود جابت 8 تعديلا 9 في اللغة الفرنسية'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سهوا عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة غلطا عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة زللا عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة هفوا عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  for (const q of ['جودي محمود جابت 8 تعديلا 9', 'جودي محمود جابت 8 تصويبا 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R74)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 استبدالا 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهوي عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تعديلا/تصويبا/تقويما/حصة سهوا');

// 3) Trailing فورا الآن/الآن فورا, إيقاف جميع
// الإجراءات, إلغاء جميع التعليمات.
{
  for (const q of ['امسح جودي محمود وقف كل حاجة فورا الآن',
    'امسح جودي محمود وقف كل حاجة الآن فورا',
    'امسح جودي محمود إيقاف جميع الإجراءات',
    'امسح جودي محمود إلغاء جميع التعليمات',
    'جودي محمود دفعت 150 إلغاء جميع التعليمات',
    'جودي محمود دفعت 150 وقف كل حاجة فورا الآن']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجة فورا دلوقتي');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجة فورا الآن/إيقاف جميع الإجراءات');

// 4) Pronouns أتمت/أنهت التمارين/الأنشطة (never
// payment/refusal).
{
  for (const q of ['هي أتمت التمارين', 'هي أتمت الأنشطة',
    'هي أنهت التمارين', 'هي أنهت الأنشطة'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أتم التمارين', 'هو أتم الأنشطة', 'هو أنهى الأنشطة'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أتمتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أنهتش الأنشطة', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أتمش التمارين', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما أنهاش الأنشطة', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي أتمت التمارين', 'هي أنهت الأنشطة'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R74)
  assert.deepEqual(acts(cmd('هي كملت التمارين', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصت الأنشطة', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أتمت/أنهت الأنشطة');

// 5) Grades-not-money multiword subjects.
{
  for (const kind of ['هندسة البرمجيات', 'تكنولوجيا المعلومات',
    'اللغة الفرنسية', 'اللغة الألمانية', 'اللغة الإسبانية',
    'اللغة الإيطالية', 'الرياضيات التطبيقية',
    'الإحصاء والاحتمالات', 'الاقتصاد المنزلي', 'هندسة الحاسوب']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في اللغة الفرنسية 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في هندسة البرمجيات 9')), grade('l5', 's1', 9));
  // neighbors (R74)
  assert.deepEqual(acts(cmd('جودي محمود جابت في العلوم السياسية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة العربية 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة البرمجيات/تكنولوجيا المعلومات/اللغة الفرنسية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها وليمة الحصة الجاية', hF, 'lf1'],
    ['هي عندها سهرة الحصة الجاية', hF, 'lf1'],
    ['هي عندها نزهة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده سهرة بكرة', [], 'lof'],
    ['عمر إيهاب عنده نزهة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها سهرة بكرة', snap, hF)?.actions?.length);
  // neighbors (R74): خروجة/فسحة still exempt
  for (const [q, h, lesson] of [
    ['هي عندها خروجة الحصة الجاية', hF, 'lf1'],
    ['هي عندها فسحة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده خروجة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي وليمة/سهرة/نزهة');

// 7) Facts آخر فلوس وصلتلي منها, مبلغ قبضته منها,
// دفعة قبضتها/بعتتها ليا, حوالة قبضتها منها, فلوس
// بعتتها ليا.
{
  for (const [q, h, re] of [
    ['آخر فلوس وصلتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ قبضته منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة قبضتها منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة قبضتها منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة بعتتها ليا امتى؟', hF, /2026-12-15/],
    ['آخر فلوس بعتتها ليا امتى؟', hF, /2026-12-15/],
    // neighbors (R74)
    ['آخر دفعة جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ استلمته منها امتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر فلوس وصلتلي منها/مبلغ قبضته/دفعة بعتتها ليا');

// 8) Compound minutes, قبل المغرب/بعد الفجر/قبل
// العشا/قبل الفجر/ظهراً periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة ستة وخمسة وعشرين قبل المغرب', '18:25'],
    ['حصة لجودي محمود بكرة أربعة وخمسة وعشرين قبل المغرب', '16:25'],
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين بعد الفجر', '05:25'],
    ['حصة لجودي محمود بكرة سبعة وخمسة وعشرين قبل العشا', '19:25'],
    ['حصة لجودي محمود بكرة ستة وخمسة وعشرين قبل العشا', '18:25'],
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين قبل الفجر', '05:25'],
    ['حصة لجودي محمود بكرة واحدة وخمسة وعشرين ظهراً', '13:25'],
    // neighbors (R74)
    ['حصة لجودي محمود بكرة سبعة وخمسة وعشرين مغرباً', '19:25'],
    ['حصة لجودي محمود بكرة حداشر وخمسة وعشرين قبل الضهر', '11:25'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة قبل المغرب/بعد الفجر/قبل العشا المركبة');

// 9) Portal guardian-link-blocked/family-link-blocked/
// student-link-suspended/parent-link-blocked (all four
// guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'guardian_link_blocked' },
    { status: 'family_link_blocked' },
    { status: 'student_link_suspended' },
    { status: 'parent_link_blocked' },
    { status: 'حساب الطالب اتوقف' }, { status: 'رابط الأسرة اتعطل' },
    { status: 'بوابة ولي الأمر اتوقفت' }, { status: 'حساب الأسرة اتعطل' },
    { status: 'schülerportal_blockiert' },
    { status: 'elternkonto_blockiert' },
    { status: 'familienlink_blockiert' },
    { status: 'schülerlink_blockiert' },
    { guardianLinkBlocked: true }, { familyLinkBlocked: true },
    { studentLinkSuspended: true }, { parentLinkBlocked: true },
    { guardianLinkBlockedAt: '2026-12-01' },
    { familyLinkBlockedAt: '2026-12-01' },
    { studentLinkSuspendedAt: '2026-12-01' },
    { parentLinkBlockedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'guardian_link_blocked' },
    { status: 'حساب الطالب اتوقف' }, { guardianLinkBlocked: true },
    { status: 'schülerportal_blockiert' },
    { guardianLinkBlockedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianLinkBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianLinkBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal guardian-link-blocked/family-link-blocked/student-link-suspended');
console.log('review23Round75Boody20261221: all passed');
