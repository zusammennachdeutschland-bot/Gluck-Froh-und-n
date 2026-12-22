/**
 * Review23 ROUND74 — Boody/portal. NEW only, deduped
 * vs rounds 1-73 (R73=46). Fresh probing: «حضروا
 * الحفل/العرض/المسرحية ما عدا X» present (wrong
 * polarity), «شاركوا في البطولة/المباراة/العرض ما عدا
 * X» NULL, «ما حضروش الحفل/ما شاركوش في البطولة ما
 * عدا X» refusal, «محدش شارك في البطولة غير X» NULL,
 * «أنجزوا الواجبات/المهام، جهزوا الأنشطة/التدريبات ما
 * عدا X»/«محدش أنجز الواجبات/جهز الأنشطة غير X» NULL;
 * «8 استبدالا/إبدالا/تعويضا 9» PAYMENT, «حصة تسعة
 * سهوي/هفوتي/غفلتي عشرة» NULL; trailing وقف كل حاجة
 * فورا دلوقتي/دلوقتي فورا, الغي جميع الإجراءات/
 * التعليمات, إيقاف/إلغاء جميع المهام/الطلبات carded
 * delete+payment; هي كملت التمارين/الأنشطة، خلصت
 * الأنشطة NULL, ما كملتش/خلصتش refusal, هو كمل/خلص
 * NULL; جابت في العلوم السياسية/التفاضل والتكامل/
 * الكيمياء الحيوية/الفيزياء النووية/الأحياء الدقيقة/
 * اللغة العربية/الدراسات الإسلامية/علوم البيئة/الذكاء
 * الاصطناعي/إدارة الأعمال/العلاقات الدولية 9 PAYMENT,
 * درجتها في العلوم السياسية، علامتها في اللغة العربية
 * NULL; عندها خروجة/فسحة الحصة الجاية NULL, عنده
 * خروجة/فسحة بكرة NULL; آخر دفعة جاتلي منها, آخر
 * فلوس جالي منها, آخر مبلغ استلمته منها, آخر تحويل
 * استلمتها منها, آخر حوالة بعتته لي, آخر دفعة حولتها
 * ليا NULL; compound مغرباً/عشاءً/قبل الضهر/قبل
 * الظهر/بعد المغرب/بعد العشا NULL; portal
 * guardian_link_suspended/family_link_suspended/
 * student_account_suspended/parent_account_suspended
 * + Arabic حساب الأسرة اتلغى/رابط ولي الأمر اتوقف/
 * بوابة الطالب اتوقفت/حساب ولي الأمر اتلغى + German
 * familienkonto_gesperrt/schülerkonto_deaktiviert/
 * elternportal_blockiert/familienportal_blockiert
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round74Boody20261221.test.ts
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


// 1) Exception حضروا الحفل/العرض/المسرحية, شاركوا في
// البطولة/المباراة/العرض = absent; ما حضروش الحفل/ما
// شاركوش في البطولة, محدش شارك في البطولة = present;
// أنجزوا الواجبات/المهام، جهزوا الأنشطة/التدريبات ما
// عدا = hw false, محدش أنجز/جهز = true.
{
  for (const q of ['كلهم حضروا الحفل ما عدا عمر إيهاب',
    'كلهم حضروا العرض ما عدا عمر إيهاب',
    'كلهم حضروا المسرحية ما عدا عمر إيهاب',
    'كلهم شاركوا في البطولة ما عدا عمر إيهاب',
    'كلهم شاركوا في المباراة ما عدا عمر إيهاب',
    'كلهم شاركوا في العرض ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات حضرن الحفل ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش الحفل ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش في البطولة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك في البطولة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  for (const q of ['كلهم أنجزوا الواجبات ما عدا عمر إيهاب',
    'كلهم أنجزوا المهام ما عدا عمر إيهاب',
    'كلهم جهزوا الأنشطة ما عدا عمر إيهاب',
    'كلهم جهزوا التدريبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش أنجز الواجبات غير عمر إيهاب',
    'محدش أنجز المهام غير عمر إيهاب',
    'محدش جهز الأنشطة غير عمر إيهاب',
    'محدش جهز التدريبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (R73)
  assert.deepEqual(acts(cmd('كلهم حضروا المؤتمر ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في الفعالية ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش أنجز الأنشطة غير عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء حضروا الحفل/شاركوا في البطولة/أنجزوا الواجبات');

// 2) Corrections استبدالا/إبدالا/تعويضا (first wins),
// حصة سهوي/هفوتي/غفلتي (second wins).
{
  for (const q of ['جودي محمود جابت 8 استبدالا 9', 'جودي محمود جابت 8 إبدالا 9',
    'جودي محمود جابت 8 تعويضا 9',
    'جودي محمود جابت في العلوم السياسية 8 استبدالا 9',
    'جودي محمود جابت 8 استبدالا 9 في اللغة العربية'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سهوي عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة هفوتي عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة غفلتي عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  for (const q of ['جودي محمود جابت 8 استبدالا 9', 'جودي محمود جابت 8 إبدالا 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R73)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 إحلال 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خطئي عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح استبدالا/إبدالا/تعويضا/حصة سهوي');

// 3) Trailing فورا دلوقتي/دلوقتي فورا, جميع الإجراءات/
// التعليمات, إيقاف/إلغاء جميع المهام/الطلبات.
{
  for (const q of ['امسح جودي محمود وقف كل حاجة فورا دلوقتي',
    'امسح جودي محمود وقف كل حاجة دلوقتي فورا',
    'امسح جودي محمود الغي جميع الإجراءات',
    'امسح جودي محمود وقف جميع التعليمات',
    'امسح جودي محمود إيقاف جميع المهام',
    'امسح جودي محمود إلغاء جميع الطلبات',
    'جودي محمود دفعت 150 وقف جميع التعليمات',
    'جودي محمود دفعت 150 إيقاف جميع المهام']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجة حالا دلوقتي');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجة فورا دلوقتي/جميع الإجراءات/إيقاف جميع المهام');

// 4) Pronouns كملت/خلصت الأنشطة (never payment/refusal).
{
  for (const q of ['هي كملت التمارين', 'هي كملت الأنشطة', 'هي خلصت الأنشطة'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو كمل التمارين', 'هو كمل الأنشطة', 'هو خلص الأنشطة'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما كملتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما خلصتش الأنشطة', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما كملش التمارين', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما خلصش الأنشطة', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي كملت التمارين', 'هي خلصت الأنشطة'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R73)
  assert.deepEqual(acts(cmd('هي أكملت التمارين', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنجزت التمارين', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير كملت/خلصت الأنشطة');

// 5) Grades-not-money multiword subjects.
{
  for (const kind of ['العلوم السياسية', 'التفاضل والتكامل',
    'الكيمياء الحيوية', 'الفيزياء النووية', 'الأحياء الدقيقة',
    'اللغة العربية', 'الدراسات الإسلامية', 'علوم البيئة',
    'الذكاء الاصطناعي', 'إدارة الأعمال', 'العلاقات الدولية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في العلوم السياسية 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة العربية 9')), grade('l5', 's1', 9));
  // neighbors (R73)
  assert.deepEqual(acts(cmd('جودي محمود جابت في الطب 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علوم الحاسب 9')), grade('l5', 's1', 9));
}
console.log('ok العلوم السياسية/التفاضل والتكامل/الكيمياء الحيوية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها خروجة الحصة الجاية', hF, 'lf1'],
    ['هي عندها فسحة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده خروجة بكرة', [], 'lof'],
    ['عمر إيهاب عنده فسحة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها خروجة بكرة', snap, hF)?.actions?.length);
  // neighbors (R73): اجتماع/حفلة still exempt
  for (const [q, h, lesson] of [
    ['هي عندها اجتماع الحصة الجاية', hF, 'lf1'],
    ['هي عندها حفلة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده اجتماع بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي خروجة/فسحة');

// 7) Facts آخر دفعة جاتلي منها, فلوس جالي منها, مبلغ
// استلمته منها, تحويل استلمتها منها, حوالة بعتته لي,
// دفعة حولتها ليا.
{
  for (const [q, h, re] of [
    ['آخر دفعة جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر فلوس جالي منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ استلمته منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل استلمتها منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة بعتته لي امتى؟', hF, /2026-12-15/],
    ['آخر دفعة حولتها ليا امتى؟', hF, /2026-12-15/],
    // neighbors (R73)
    ['آخر مبلغ جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة جالي منها امتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر دفعة جاتلي منها/فلوس جالي/مبلغ استلمته منها');

// 8) Compound minutes, مغرباً/عشاءً/قبل الضهر/قبل
// الظهر/بعد المغرب/بعد العشا periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة سبعة وخمسة وعشرين مغرباً', '19:25'],
    ['حصة لجودي محمود بكرة تمانية وخمسة وعشرين عشاءً', '20:25'],
    ['حصة لجودي محمود بكرة حداشر وخمسة وعشرين قبل الضهر', '11:25'],
    ['حصة لجودي محمود بكرة حداشر وخمسة وعشرين قبل الظهر', '11:25'],
    ['حصة لجودي محمود بكرة سبعة وخمسة وعشرين بعد المغرب', '19:25'],
    ['حصة لجودي محمود بكرة تمانية وخمسة وعشرين بعد العشا', '20:25'],
    // neighbors (R73)
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين فجراً', '05:25'],
    ['حصة لجودي محمود بكرة واحدة وخمسة وعشرين بعد الضهر', '13:25'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة مغرباً/عشاءً/قبل الضهر المركبة');

// 9) Portal guardian-link-suspended/family-link-
// suspended/student-account-suspended (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'guardian_link_suspended' },
    { status: 'family_link_suspended' },
    { status: 'student_account_suspended' },
    { status: 'parent_account_suspended' },
    { status: 'حساب الأسرة اتلغى' }, { status: 'رابط ولي الأمر اتوقف' },
    { status: 'بوابة الطالب اتوقفت' }, { status: 'حساب ولي الأمر اتلغى' },
    { status: 'familienkonto_gesperrt' },
    { status: 'schülerkonto_deaktiviert' },
    { status: 'elternportal_blockiert' },
    { status: 'familienportal_blockiert' },
    { guardianLinkSuspended: true }, { familyLinkSuspended: true },
    { studentAccountSuspended: true }, { parentAccountSuspended: true },
    { guardianLinkSuspendedAt: '2026-12-01' },
    { familyLinkSuspendedAt: '2026-12-01' },
    { studentAccountSuspendedAt: '2026-12-01' },
    { parentAccountSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'guardian_link_suspended' },
    { status: 'حساب الأسرة اتلغى' }, { guardianLinkSuspended: true },
    { status: 'familienkonto_gesperrt' },
    { guardianLinkSuspendedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianLinkSuspended: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianLinkSuspendedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal guardian-link-suspended/family-link-suspended/student-account-suspended');
console.log('review23Round74Boody20261221: all passed');
