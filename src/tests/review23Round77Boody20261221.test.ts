/**
 * Review23 ROUND77 — Boody/portal. NEW only, deduped
 * vs rounds 1-76. Fresh probing: «شاركوا في المسابقة
 * الرياضية/البطولة الرياضية ما عدا X» NULL, «حضروا
 * البطولة/المسابقة ما عدا X» present (wrong polarity),
 * «ما حدش شارك في البطولة/المسابقة الرياضية غير X»
 * refusal/NULL, «خلصوا/أكملوا الواجبات ما عدا X» NULL
 * (شاركوا في البطولة/محدش شارك في البطولة already
 * correct); «8 استدراكات/استدراك 9» PAYMENT, «حصة
 * تسعة استدراك عشرة» NULL; trailing أوقف كل المهام
 * حالا carded delete+payment (إيقاف جميع العمليات
 * الآن already refusal); هي خلصت/أكملت الواجبات كلها
 * NULL, ما خلصتش refusal; جابت في هندسة الاتصالات/
 * اللغة الروسية 9 PAYMENT (الفيزياء النووية already
 * grade); عندها بطولة/مسابقة/مخيم الجاي/الجاية NULL;
 * آخر حوالة وصلتني منها كان امتى/آخر مبلغ استلمته
 * منها كان امتى/امتى آخر حوالة وصلتني منها NULL
 * (bare امتى forms already answered); compound بعد
 * العصر NULL, واحدة و27/وسبعة وعشرين دقيقة/الساعة
 * واحدة وسبعة وعشرين ظهراً NULL, اتناشر قبل الظهر
 * 00:26 (حداشر قبل الظهر/ستة قبل المغرب/واحدة
 * وسبعة وعشرين ظهراً already 11:27/18:27/13:27);
 * portal family_portal_blocked + familyPortalBlocked
 * bool/stamp resurrected in all four guards (بوابة
 * الأسرة اتقفلت/familienportal_gesperrt status
 * already covered, نهائيا variant not).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round77Boody20261221.test.ts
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


// 1) Exception شاركوا في المسابقة الرياضية/البطولة,
// حضروا البطولة/المسابقة = absent; ما شاركوش/ما
// حضروش, ما حدش شارك/حضر = present; خلصوا/أكملوا
// الواجبات ما عدا = hw false, محدش خلص = true.
{
  for (const q of ['كلهم شاركوا في المسابقة الرياضية ما عدا عمر إيهاب',
    'كلهم شاركوا في البطولة الرياضية ما عدا عمر إيهاب',
    'كلهم حضروا البطولة ما عدا عمر إيهاب',
    'كلهم حضروا المسابقة ما عدا عمر إيهاب',
    'كلهم حضروا المسابقة الرياضية ما عدا عمر إيهاب',
    'كلهم حضروا البطولة الرياضية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المسابقة الرياضية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حضرن البطولة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['كلهم ما شاركوش في البطولة ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المسابقة الرياضية ما عدا عمر إيهاب',
    'كلهم ما حضروش البطولة ما عدا عمر إيهاب',
    'كلهم ما حضروش المسابقة الرياضية ما عدا عمر إيهاب',
    'ما حدش شارك في البطولة غير عمر إيهاب',
    'ما حدش شارك في المسابقة الرياضية غير عمر إيهاب',
    'محدش شارك في المسابقة الرياضية غير عمر إيهاب',
    'ما حدش حضر البطولة غير عمر إيهاب',
    'محدش حضر المسابقة الرياضية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم خلصوا الواجبات ما عدا عمر إيهاب',
    'كلهم أكملوا الواجبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش خلص الواجبات غير عمر إيهاب',
    'ما حدش أكمل الواجبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R77)
  assert.deepEqual(acts(cmd('كلهم شاركوا في البطولة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش شارك في البطولة غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في الحفلة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
}
console.log('ok استثناء شاركوا في المسابقة الرياضية/حضروا البطولة');

// 2) Corrections استدراكات/استدراك (first wins),
// حصة تسعة استدراك عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 استدراكات 9', 'جودي محمود جابت 8 استدراك 9',
    'جودي محمود جابت 8 استدراكا 9', 'جودي محمود جابت ثمانية استدراك تسعة',
    'جودي محمود جابت في هندسة الاتصالات 8 استدراك 9',
    'جودي محمود جابت 8 استدراك 9 في هندسة الاتصالات'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة استدراك عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة استدراكات عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة استدراكا عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة استدراك عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة استدراك عشرة الصبح')),
    add('2026-12-19', '10:00'));
  for (const q of ['جودي محمود جابت 8 استدراكات 9', 'جودي محمود جابت 8 استدراك 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R76)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تراجعات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تراجع عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح استدراكات/استدراك/حصة تسعة استدراك عشرة');

// 3) Trailing أوقف كل المهام حالا/حالاً, إيقاف جميع
// العمليات الآن.
{
  for (const q of ['امسح جودي محمود أوقف كل المهام حالا',
    'امسح جودي محمود أوقف كل المهام حالاً',
    'امسح جودي محمود أوقف جميع المهام حالا',
    'امسح جودي محمود إيقاف جميع العمليات الآن',
    'امسح جودي محمود إيقاف كل العمليات حالا',
    'جودي محمود دفعت 150 أوقف كل المهام حالا',
    'جودي محمود دفعت 150 أوقف كل المهام حالاً',
    'جودي محمود دفعت 150 إيقاف جميع العمليات الآن']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود أوقف جميع المهام الآن');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok أوقف كل المهام حالا/إيقاف جميع العمليات الآن');

// 4) Pronouns خلصت/أكملت الواجبات كلها (never
// payment/refusal).
{
  for (const q of ['هي خلصت الواجبات كلها', 'هي أكملت الواجبات كلها',
    'هي اكملت الواجبات كلها', 'هي خلصت كل الواجبات',
    'هي أكملت كل الواجبات', 'هي خلصت الواجبات', 'هي أكملت الواجبات'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو خلص الواجبات كلها', 'هو أكمل الواجبات كلها',
    'هو خلص كل الواجبات'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما خلصتش الواجبات كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أكملتش الواجبات كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما خلصش الواجبات كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما أكملش الواجبات كلها', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي خلصت الواجبات كلها', 'هي أكملت الواجبات كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R76)
  assert.deepEqual(acts(cmd('هي أتمت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنهت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير خلصت/أكملت الواجبات كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الاتصالات', 'هندسة الاتصالات والإلكترونيات',
    'اللغة الروسية', 'الروسية', 'الفيزياء النووية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الاتصالات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الروسية 9')), grade('l5', 's1', 9));
  // neighbors (already grade before R77)
  assert.deepEqual(acts(cmd('جودي محمود جابت في الفيزياء النووية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علوم الحاسوب 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الاتصالات/اللغة الروسية/الفيزياء النووية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها بطولة الجاية', hF, 'lf1'],
    ['هي عندها بطولة الجاي', hF, 'lf1'],
    ['هي عندها مسابقة الجاية', hF, 'lf1'],
    ['هي عندها مسابقة الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاية', hF, 'lf1'],
    ['جودي محمود عندها بطولة الجاية', [], 'lf1'],
    ['جودي محمود عندها مسابقة الجاي', [], 'lf1'],
    ['عمر إيهاب عنده مخيم الجاي', [], 'lof'],
    ['عمر إيهاب عنده بطولة الجاية', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها بطولة بكرة', snap, hF)?.actions?.length);
  // neighbors (already exempt before R77)
  for (const [q, h, lesson] of [
    ['هي عندها بطولة الحصة الجاية', hF, 'lf1'],
    ['هي عندها رحلة الجاية', hF, 'lf1'],
    ['هي عندها معسكر الجاية', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي بطولة/مسابقة/مخيم الجاي');

// 7) Facts آخر حوالة وصلتني منها, آخر مبلغ استلمته
// منها (كان/امتى-first/named forms).
{
  for (const [q, h, re] of [
    ['آخر حوالة وصلتني منها كان امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ استلمته منها كان امتى؟', hF, /2026-12-15/],
    ['آخر حوالة وصلتني منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ استلمته منها امتى؟', hF, /2026-12-15/],
    ['امتى آخر حوالة وصلتني منها؟', hF, /2026-12-15/],
    ['امتى آخر مبلغ استلمته منها؟', hF, /2026-12-15/],
    ['آخر حوالة وصلتني من جودي محمود امتى؟', [], /2026-12-15/],
    ['آخر مبلغ استلمته من جودي محمود امتى؟', [], /2026-12-15/],
    ['آخر مبلغ استلمته منه كان امتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R77)
    ['آخر تحويل وصلني منها كان امتى؟', hF, /2026-12-15/],
    ['آخر حوالة وصلني منها امتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر حوالة وصلتني منها/مبلغ استلمته منها');

// 8) Compound minutes, قبل الظهر/بعد العصر/قبل
// المغرب/ظهراً periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة أربعة وستة وعشرين بعد العصر', '16:26'],
    ['حصة لجودي محمود بكرة خمسة وسبعة وعشرين بعد العصر', '17:27'],
    ['حصة لجودي محمود بكرة تلاتة وستة وعشرين بعد العصر', '15:26'],
    ['حصة لجودي محمود بكرة حداشر وسبعة وعشرين قبل الظهر', '11:27'],
    ['حصة لجودي محمود بكرة عشرة وستة وعشرين قبل الظهر', '10:26'],
    ['حصة لجودي محمود بكرة اتناشر وستة وعشرين قبل الظهر', '12:26'],
    ['حصة لجودي محمود بكرة ستة وسبعة وعشرين قبل المغرب', '18:27'],
    ['حصة لجودي محمود بكرة خمسة وستة وعشرين قبل المغرب', '17:26'],
    ['حصة لجودي محمود بكرة واحدة وسبعة وعشرين ظهراً', '13:27'],
    ['حصة لجودي محمود بكرة واحدة و27 ظهراً', '13:27'],
    ['حصة لجودي محمود بكرة واحدة وسبعة وعشرين دقيقة ظهراً', '13:27'],
    ['حصة لجودي محمود بكرة الساعة واحدة وسبعة وعشرين ظهراً', '13:27'],
    // neighbors (already correct before R77)
    ['حصة لجودي محمود بكرة حداشر وخمسة وعشرين قبل الظهر', '11:25'],
    ['حصة لجودي محمود بكرة ستة وخمسة وعشرين قبل المغرب', '18:25'],
    ['حصة لجودي محمود بكرة واحدة وستة وعشرين ظهراً', '13:26'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة قبل الظهر/بعد العصر/قبل المغرب المركبة');

// 9) Portal family_portal_blocked (all four guards;
// بوابة الأسرة اتقفلت/familienportal_gesperrt status
// already covered).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'family_portal_blocked' },
    { status: 'بوابة الأسرة اتقفلت نهائيا' },
    { familyPortalBlocked: true },
    { familyPortalBlockedAt: '2026-12-01' },
    // neighbors (already gone before R77)
    { status: 'بوابة الأسرة اتقفلت' },
    { status: 'familienportal_gesperrt' },
    { status: 'family_portal_suspended' },
    { status: 'guardian_access_suspended' },
    { familyPortalSuspended: true },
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
  for (const extra of [{ status: 'family_portal_blocked' },
    { status: 'بوابة الأسرة اتقفلت نهائيا' }, { familyPortalBlocked: true },
    { status: 'بوابة الأسرة اتقفلت' },
    { status: 'familienportal_gesperrt' },
    { familyPortalBlockedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ familyPortalBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyPortalBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal family_portal_blocked');
console.log('review23Round77Boody20261221: all passed');
