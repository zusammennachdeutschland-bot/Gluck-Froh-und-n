/**
 * Review23 ROUND82 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-81. Fresh probing: bare
 * «شاركوا في الرحلة ما عدا X» NULL, «شاركوا/حضروا
 * النزهة/الفسحة ما عدا X» NULL/present (wrong
 * polarity), «حضروا الرحلة ما عدا X» present,
 * «محدش شارك في الرحلة/النزهة/الفسحة غير X» NULL,
 * «ما شاركوش/ما حضروش الرحلة/النزهة ما عدا X»
 * refusal (كلهم شاركوا في الرحلة, كانت حاضرة
 * already correct); «8 تنقيحات/تنقيح/تنقيحاً 9»
 * PAYMENT, «ثمانية تنقيح تسعة» NULL, «حصة تسعة
 * تنقيح/تنقيحات عشرة» NULL; وقف/إيقاف الشغل كله/
 * كل الأعمال/الأعمال كلها/كل التنفيذ/التنفيذ كله
 * دلوقتي حالا trailing carded delete+payment,
 * leading NULL (وقف كل العمليات/إيقاف كل الشغل
 * دلوقتي حالا already refusal); هي سلمت/قدمت
 * الأنشطة/المشاريع/المشروعات/الأبحاث/الأسئلة/
 * المسائل كلها NULL, ما سلمتش refusal (هي سلمت/
 * قدمت التكليفات كلها already hw); جابت في هندسة
 * البترول/اللغة التركية/علم الفلك 9 PAYMENT;
 * عندها نزهة/فسحة/نزهة مدرسية/فسحة مدرسية الجاي
 * NULL (رحلة/رحلة مدرسية الجاي already exempt);
 * آخر سداد منها/مبلغ دفعته كان إمتى NULL;
 * compound بعد الشروق/قبل الظهر with و29/وثلاثين/
 * دقيقة/الساعة/ثلاثة وثلاثين NULL (plain ستة
 * وتسعة وعشرين بعد الشروق, حداشر وتسعة وعشرين
 * قبل الظهر, واحدة وتلاتة وثلاثين ظهراً=13:33
 * already correct; واحدة وثلاثة وثلاثين ظهراً
 * NULL); portal رابط ولي الأمر اتقفل/
 * vormundlink_blockiert resurrected in all four
 * guards (guardian_link_blocked + bool/stamp
 * already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round82Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseLocalCommand,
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

// 1) Exception شاركوا/حضروا الرحلة/النزهة/الفسحة
// = absent; محدش شارك/ما شاركوش/ما حضروش = present.
{
  for (const q of ['شاركوا في الرحلة ما عدا عمر إيهاب',
    'كلهم شاركوا في النزهة ما عدا عمر إيهاب',
    'شاركوا في النزهة ما عدا عمر إيهاب',
    'كلهم شاركوا في الفسحة ما عدا عمر إيهاب',
    'شاركوا في الفسحة ما عدا عمر إيهاب',
    'كلهم شاركوا في رحلة مدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في نزهة مدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في فسحة مدرسية ما عدا عمر إيهاب',
    'كلهم حضروا الرحلة ما عدا عمر إيهاب',
    'كلهم حضروا النزهة ما عدا عمر إيهاب',
    'كلهم حضروا الفسحة ما عدا عمر إيهاب',
    'كلهم حضروا رحلة مدرسية ما عدا عمر إيهاب',
    'كلهم حضروا نزهة مدرسية ما عدا عمر إيهاب',
    // neighbor (already absent before R82)
    'كلهم شاركوا في الرحلة ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في النزهة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في الرحلة غير عمر إيهاب',
    'محدش شارك في النزهة غير عمر إيهاب',
    'محدش شارك في الفسحة غير عمر إيهاب',
    'ما حدش شارك في نزهة مدرسية غير عمر إيهاب',
    'كلهم ما شاركوش في الرحلة ما عدا عمر إيهاب',
    'كلهم ما شاركوش في النزهة ما عدا عمر إيهاب',
    'كلهم ما حضروش الرحلة ما عدا عمر إيهاب',
    'كلهم ما حضروش النزهة ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة ما عدا عمر إيهاب',
    'كلهم قدموا المشاريع ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة غير عمر إيهاب',
    'محدش قدم المشاريع غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R82)
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت حاضرة')), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في الرحلة/النزهة/حضروا الرحلة');

// 2) Corrections تنقيحات/تنقيح (first wins),
// حصة تسعة تنقيح عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تنقيحات 9', 'جودي محمود جابت 8 تنقيح 9',
    'جودي محمود جابت 8 تنقيحاً 9',
    'جودي محمود جابت ثمانية تنقيح تسعة',
    'جودي محمود جابت ثمانية تنقيحات تسعة',
    'جودي محمود جابت في هندسة البترول 8 تنقيح 9',
    'جودي محمود جابت 8 تنقيح 9 في هندسة البترول'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تنقيح عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تنقيحات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تنقيح عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تنقيحاً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تنقيح عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تنقيح اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تنقيحات 9', 'جودي محمود جابت 8 تنقيح 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R81)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تصحيح 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تصحيح عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تنقيح تنقيحات/تنقيح/حصة تسعة تنقيح عشرة');

// 3) Trailing/leading الشغل كله/كل الأعمال/كل
// التنفيذ; وقف كل العمليات/إيقاف كل الشغل دلوقتي
// حالا already refusal neighbors.
{
  for (const q of ['امسح جودي محمود وقف الشغل كله دلوقتي حالا',
    'امسح جودي محمود إيقاف الشغل كله دلوقتي حالا',
    'امسح جودي محمود وقف كل الأعمال دلوقتي حالا',
    'امسح جودي محمود إيقاف كل الأعمال دلوقتي حالا',
    'امسح جودي محمود وقف الأعمال كلها دلوقتي حالا',
    'امسح جودي محمود وقف كل التنفيذ دلوقتي حالا',
    'امسح جودي محمود إيقاف كل التنفيذ دلوقتي حالا',
    'امسح جودي محمود وقف التنفيذ كله دلوقتي حالا',
    'امسح جودي محمود وقف الشغل كله دلوقتي حالا يا بودي',
    'وقف الشغل كله دلوقتي حالا امسح جودي محمود',
    'وقف كل الأعمال دلوقتي حالا امسح جودي محمود',
    'إيقاف كل التنفيذ دلوقتي حالا امسح جودي محمود',
    'جودي محمود دفعت 150 وقف الشغل كله دلوقتي حالا',
    'جودي محمود دفعت 150 إيقاف الشغل كله دلوقتي حالا',
    'جودي محمود دفعت 150 وقف كل الأعمال دلوقتي حالا',
    'جودي محمود دفعت 150 وقف كل التنفيذ دلوقتي حالا',
    'جودي محمود دفعت 150 يا بودي وقف الشغل كله دلوقتي حالا',
    'جودي محمود دفعت 150 لو سمحت وقف الشغل كله دلوقتي حالا',
    // neighbors (already refusal before R82)
    'امسح جودي محمود وقف كل العمليات دلوقتي حالا',
    'امسح جودي محمود إيقاف كل الشغل دلوقتي حالا',
    'وقف كل العمليات دلوقتي حالا امسح جودي محمود',
    'إيقاف كل الشغل دلوقتي حالا امسح جودي محمود',
    'جودي محمود دفعت 150 وقف كل العمليات دلوقتي حالا',
    'جودي محمود دفعت 150 إيقاف كل الشغل دلوقتي حالا']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الشغل كله/كل الأعمال دلوقتي حالا');

// 4) Pronouns سلمت/قدمت الأنشطة/المشاريع كلها
// (never payment/refusal); التكليفات كلها neighbor.
{
  for (const q of ['هي سلمت الأنشطة كلها', 'هي قدمت الأنشطة كلها',
    'هي سلمت كل الأنشطة', 'هي قدمت كل الأنشطة',
    'هي سلمت المشاريع كلها', 'هي قدمت المشاريع كلها',
    'هي سلمت المشروعات كلها', 'هي قدمت المشروعات كلها',
    'هي سلمت الأبحاث كلها', 'هي قدمت الأبحاث كلها',
    'هي سلمت الأسئلة كلها', 'هي قدمت الأسئلة كلها',
    'هي سلمت المسائل كلها', 'هي قدمت المسائل كلها',
    'هي سلمت الشغل كله', 'هي سلمت كل الشغل',
    'هي أنجزت الأنشطة كلها', 'هي خلصت المشاريع كلها',
    'هي أكملت الأبحاث كلها', 'هي سلمت التكليف كله',
    'هي سلمت النشاط كله', 'هي قدمت المشروع كله'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو سلم الأنشطة كلها', 'هو قدم المشاريع كلها'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما سلمتش المشاريع كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('جودي محمود سلمت الأنشطة كلها')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود قدمت المشاريع كلها')), hw('l5', 's1', true));
  for (const q of ['هي سلمت الأنشطة كلها', 'هي قدمت المشاريع كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (already hw before R82)
  assert.deepEqual(acts(cmd('هي سلمت التكليفات كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي قدمت التكليفات كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير سلمت الأنشطة/قدمت المشاريع كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة البترول', 'هندسة البترول الحديثة',
    'اللغة التركية', 'اللغة التركية الحديثة', 'التركية', 'البترول',
    'علم الفلك', 'علم الفلك الحديث', 'الفلك']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة البترول 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التركية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R82)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة العمارة 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة البترول/اللغة التركية/علم الفلك');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها نزهة الجاي', hF, 'lf1'],
    ['هي عندها فسحة الجاي', hF, 'lf1'],
    ['هي عندها نزهة الجاية', hF, 'lf1'],
    ['هي عندها فسحة الجاية', hF, 'lf1'],
    ['هي عندها نزهة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها فسحة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها نزهة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها نزهة مدرسية الحصة الجاية', hF, 'lf1'],
    ['هي عندها فسحة مدرسية الحصة الجاية', hF, 'lf1'],
    ['جودي محمود عندها نزهة الجاي', [], 'lf1'],
    ['عمر إيهاب عنده فسحة الجاي', [], 'lof'],
    // neighbors (already exempt before R82)
    ['هي عندها رحلة الجاي', hF, 'lf1'],
    ['هي عندها رحلة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها نزهة الحصة الجاية', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها نزهة بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي نزهة/فسحة الجاي');

// 7) Facts آخر سداد منها/مبلغ دفعته, كانت إمتى-first.
{
  for (const [q, h, re] of [
    ['آخر سداد منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ دفعته كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ دفعته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد دفعته كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ كان إمتى؟', hF, /2026-12-15/],
    ['كانت إمتى آخر سداد منها؟', hF, /2026-12-15/],
    ['إمتى كان آخر مبلغ دفعته؟', hF, /2026-12-15/],
    ['آخر سداد من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ دفعته جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر سداد منه كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ دفعه كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R82)
    ['آخر قسط دفعته كان إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع منها كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر سداد منها/مبلغ دفعته');

// 8) Compound minutes, بعد الشروق/قبل الظهر periods
// (و29/وثلاثين/دقيقة/الساعة/ثلاثة forms; واحدة
// وتلاتة وثلاثين ظهراً = 13:33 neighbor, never 01:33).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة ستة و29 بعد الشروق', '06:29'],
    ['حصة لجودي محمود بكرة ستة وثلاثين بعد الشروق', '06:30'],
    ['حصة لجودي محمود بكرة الساعة ستة وتسعة وعشرين بعد الشروق', '06:29'],
    ['حصة لجودي محمود بكرة ستة وتسعة وعشرين دقيقة بعد الشروق', '06:29'],
    ['حصة لجودي محمود بكرة ستة واتنين وثلاثين بعد الشروق', '06:32'],
    ['حصة لجودي محمود بكرة ستة وثلاثة وثلاثين بعد الشروق', '06:33'],
    ['حصة لجودي محمود بكرة حداشر وثلاثين قبل الظهر', '11:30'],
    ['حصة لجودي محمود بكرة الساعة حداشر وثلاثين قبل الظهر', '11:30'],
    ['حصة لجودي محمود بكرة حداشر وثلاثين دقيقة قبل الظهر', '11:30'],
    ['حصة لجودي محمود بكرة حداشر وثلاثة وثلاثين قبل الظهر', '11:33'],
    ['حصة لجودي محمود بكرة حداشر وتلاتة وثلاثين قبل الظهر', '11:33'],
    ['حصة لجودي محمود بكرة حداشر واتنين وثلاثين قبل الظهر', '11:32'],
    ['حصة لجودي محمود بكرة واحدة وثلاثة وثلاثين ظهراً', '13:33'],
    ['حصة لجودي محمود بكرة واحدة وثلاثة وثلاثين بعد الظهر', '13:33'],
    ['حصة لجودي محمود بكرة الساعة واحدة وثلاثة وثلاثين ظهراً', '13:33'],
    // neighbors (already correct before R82)
    ['حصة لجودي محمود بكرة ستة وتسعة وعشرين بعد الشروق', '06:29'],
    ['حصة لجودي محمود بكرة حداشر وتسعة وعشرين قبل الظهر', '11:29'],
    ['حصة لجودي محمود بكرة حداشر و29 قبل الظهر', '11:29'],
    ['حصة لجودي محمود بكرة ستة إلا خمسة وعشرين بعد الشروق', '05:35'],
    ['حصة لجودي محمود بكرة حداشر إلا خمسة وعشرين قبل الظهر', '10:35'],
    ['حصة لجودي محمود بكرة واحدة وتلاتة وثلاثين ظهراً', '13:33'],
    ['حصة لجودي محمود بكرة واحدة واتنين وثلاثين ظهراً', '13:32'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة بعد الشروق/قبل الظهر المركبة');

// 9) Portal رابط ولي الأمر اتقفل/vormundlink_blockiert
// (all four guards; guardian_link_blocked + bool/
// stamp already covered).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'رابط ولي الأمر اتقفل' },
    { status: 'رابط ولي الأمر اتقفل نهائيا' },
    { status: 'رابط_ولي_الأمر_اتقفل' },
    { status: 'رابط_ولي_الأمر_اتقفل_نهائيا' },
    { status: 'vormundlink_blockiert' },
    // neighbors (already gone before R82)
    { status: 'guardian_link_blocked' },
    { status: 'parent_link_blocked' },
    { guardianLinkBlocked: true },
    { guardianLinkBlockedAt: '2026-12-01' },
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
  for (const extra of spellings) {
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
console.log('ok portal رابط ولي الأمر اتقفل');
console.log('review23Round82Boody20261221: all passed');
