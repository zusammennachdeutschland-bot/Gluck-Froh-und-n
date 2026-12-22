/**
 * Review23 ROUND83 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-82. Fresh probing: «شاركوا في
 * الحفلة المدرسية/المسرحية المدرسية ما عدا X» NULL,
 * «حضروا الحفلة/المسرحية المدرسية ما عدا X» present
 * (wrong polarity), «محدش شارك في المسرحية/الحفلة
 * المدرسية غير X» NULL, «ما شاركوش/ما حضروش الحفلة/
 * المسرحية المدرسية ما عدا X» refusal (كانت حاضرة
 * already correct); «8 تحسينات/تحسين/تحسيناً 9»
 * PAYMENT, «ثمانية تحسين تسعة» NULL, «حصة تسعة
 * تحسين/تحسينات عشرة» NULL; وقف الأعمال كلها/إيقاف
 * التنفيذ كله دلوقتي حالا trailing after «دفعت 150
 * جنيه» carded payment, standalone stop NULL (plain
 * trailing/leading delete+payment already refusal);
 * هي سلمت/قدمت الأبحاث كلها + النهاردة/خلاص/يا
 * بودي/في الحصة NULL, هي سلمت/قدمت التقارير/
 * الملخصات/الترجمات كلها NULL (plain الأبحاث كلها
 * already hw); جابت في هندسة التعدين/اللغة
 * الفارسية/علم الآثار 9 PAYMENT; عندها حفلة
 * مدرسية/مسرحية مدرسية/عرض مدرسي الجاي NULL;
 * آخر مبلغ سددته/سداد سددته كان إمتى NULL (آخر
 * سداد دفعته already answered); compound قبل
 * المغرب with وأربعة وثلاثين/وثلاثين/دقيقة/الساعة
 * NULL (بعد الظهر compound and واحدة وأربعة
 * وثلاثين ظهراً=13:34 already correct, never
 * 01:34); portal وصول الأسرة اتقفل/
 * familienzugang_blockiert resurrected in all four
 * guards (parent_link_blocked/family_access_blocked
 * + bool/stamp already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round83Boody20261221.test.ts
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


// 1) Exception شاركوا/حضروا الحفلة/المسرحية
// المدرسية/العرض المدرسي = absent; محدش شارك/
// ما شاركوش/ما حضروش = present; كانت حاضرة neighbor.
{
  for (const q of ['شاركوا في الحفلة المدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في الحفلة المدرسية ما عدا عمر إيهاب',
    'شاركوا في المسرحية المدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في المسرحية المدرسية ما عدا عمر إيهاب',
    'شاركوا في الحفلة ما عدا عمر إيهاب',
    'شاركوا في المسرحية ما عدا عمر إيهاب',
    'كلهم شاركوا في حفلة مدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في مسرحية مدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في العرض المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا الحفلة المدرسية ما عدا عمر إيهاب',
    'حضروا الحفلة المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا المسرحية المدرسية ما عدا عمر إيهاب',
    'حضروا المسرحية المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا حفلة مدرسية ما عدا عمر إيهاب',
    'كلهم حضروا مسرحية مدرسية ما عدا عمر إيهاب',
    'كلهم حضروا العرض المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في الحفلة المدرسية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المسرحية المدرسية غير عمر إيهاب',
    'محدش شارك في الحفلة المدرسية غير عمر إيهاب',
    'ما حدش شارك في مسرحية مدرسية غير عمر إيهاب',
    'محدش شارك في العرض المدرسي غير عمر إيهاب',
    'كلهم ما شاركوش في الحفلة المدرسية ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المسرحية المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش الحفلة المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش المسرحية المدرسية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا التقارير ما عدا عمر إيهاب',
    'كلهم قدموا الترجمات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم التقارير غير عمر إيهاب',
    'محدش قدم الترجمات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R83)
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت حاضرة')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في الرحلة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
}
console.log('ok استثناء شاركوا في الحفلة/المسرحية المدرسية');

// 2) Corrections تحسينات/تحسين (first wins),
// حصة تسعة تحسين عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تحسينات 9', 'جودي محمود جابت 8 تحسين 9',
    'جودي محمود جابت 8 تحسيناً 9',
    'جودي محمود جابت ثمانية تحسين تسعة',
    'جودي محمود جابت ثمانية تحسينات تسعة',
    'جودي محمود جابت في هندسة التعدين 8 تحسين 9',
    'جودي محمود جابت 8 تحسين 9 في هندسة التعدين'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تحسين عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تحسينات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تحسين عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تحسيناً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تحسين عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تحسين اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تحسينات 9', 'جودي محمود جابت 8 تحسين 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R82)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تنقيح 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تنقيح عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تحسين تحسينات/تحسين/حصة تسعة تحسين عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// دلوقتي حالا: جنيه payment + standalone refusal;
// plain trailing/leading already refusal neighbors.
{
  for (const q of ['جودي محمود دفعت 150 جنيه وقف الأعمال كلها دلوقتي حالا',
    'جودي محمود دفعت 150 جنيه إيقاف التنفيذ كله دلوقتي حالا',
    'جودي محمود دفعت 150 جنيه إيقاف الأعمال كلها دلوقتي حالا',
    'جودي محمود دفعت 150 جنيه وقف التنفيذ كله دلوقتي حالا',
    'جودي محمود دفعت 150 جنيه يا بودي وقف الأعمال كلها دلوقتي حالا',
    'جودي محمود دفعت 150 جنيه لو سمحت إيقاف التنفيذ كله دلوقتي حالا',
    'وقف الأعمال كلها دلوقتي حالا جودي محمود دفعت 150 جنيه',
    'إيقاف التنفيذ كله دلوقتي حالا جودي محمود دفعت 150 جنيه',
    'وقف الأعمال كلها دلوقتي حالا',
    'إيقاف التنفيذ كله دلوقتي حالا',
    'يا بودي وقف الأعمال كلها دلوقتي حالا',
    // neighbors (already refusal before R83)
    'امسح جودي محمود وقف الأعمال كلها دلوقتي حالا',
    'امسح جودي محمود إيقاف التنفيذ كله دلوقتي حالا',
    'وقف الأعمال كلها دلوقتي حالا امسح جودي محمود',
    'إيقاف التنفيذ كله دلوقتي حالا امسح جودي محمود',
    'جودي محمود دفعت 150 وقف الأعمال كلها دلوقتي حالا',
    'جودي محمود دفعت 150 إيقاف التنفيذ كله دلوقتي حالا']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله دلوقتي حالا');

// 4) Pronouns سلمت/قدمت الأبحاث كلها (+suffixes,
// التقارير/الملخصات/الترجمات); plain neighbor.
{
  for (const q of ['هي سلمت الأبحاث كلها النهاردة', 'هي قدمت الأبحاث كلها النهاردة',
    'هي سلمت الأبحاث كلها خلاص', 'هي قدمت الأبحاث كلها خلاص',
    'هي سلمت الأبحاث كلها في الحصة', 'هي قدمت الأبحاث كلها في الحصة',
    'يا بودي هي سلمت الأبحاث كلها', 'هي سلمت الأبحاث كلها يا بودي',
    'هي سلمت التقارير كلها', 'هي قدمت التقارير كلها',
    'هي سلمت كل التقارير', 'هي قدمت كل التقارير',
    'هي سلمت الملخصات كلها', 'هي قدمت الملخصات كلها',
    'هي سلمت الترجمات كلها', 'هي قدمت الترجمات كلها',
    'هي سلمت التقرير كله', 'هي قدمت الملخص كله', 'هي سلمت الترجمة كلها'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو سلم الأبحاث كلها النهاردة', 'هو قدم التقارير كلها'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما سلمتش الأبحاث كلها النهاردة', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش التقارير كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('جودي محمود سلمت الأبحاث كلها النهاردة')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود قدمت التقارير كلها')), hw('l5', 's1', true));
  for (const q of ['هي سلمت الأبحاث كلها النهاردة', 'هي قدمت التقارير كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (already hw before R83)
  assert.deepEqual(acts(cmd('هي سلمت الأبحاث كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي قدمت الأبحاث كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير سلمت/قدمت الأبحاث كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة التعدين', 'هندسة التعدين الحديثة',
    'اللغة الفارسية', 'اللغة الفارسية الحديثة', 'الفارسية', 'التعدين',
    'علم الآثار', 'علم الآثار الحديث', 'الآثار']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة التعدين 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الفارسية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R83)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البترول 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة التعدين/اللغة الفارسية/علم الآثار');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها حفلة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها مسرحية مدرسية الجاي', hF, 'lf1'],
    ['هي عندها عرض مدرسي الجاي', hF, 'lf1'],
    ['هي عندها حفلة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها مسرحية مدرسية الجاية', hF, 'lf1'],
    ['هي عندها عرض مدرسي الجاية', hF, 'lf1'],
    ['هي عندها حفلة الجاي', hF, 'lf1'],
    ['هي عندها مسرحية الجاي', hF, 'lf1'],
    ['هي عندها عرض الجاي', hF, 'lf1'],
    ['هي عندها عرض مسرحي الجاي', hF, 'lf1'],
    ['هي عندها حفلة مدرسية الحصة الجاية', hF, 'lf1'],
    ['هي عندها مسرحية مدرسية الحصة الجاية', hF, 'lf1'],
    ['هي عندها عرض مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها حفلة مدرسية الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها حفلة مدرسية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده عرض مدرسي الجاي', [], 'lof'],
    // neighbors (already exempt before R83)
    ['هي عندها رحلة الجاي', hF, 'lf1'],
    ['هي عندها نزهة مدرسية الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها حفلة مدرسية بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي حفلة/مسرحية مدرسية/عرض مدرسي الجاي');

// 7) Facts آخر مبلغ سددته/سداد سددته, إمتى-first;
// آخر سداد دفعته neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ سددته كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد سددته كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد سددته منها كان إمتى؟', hF, /2026-12-15/],
    ['كانت إمتى آخر مبلغ سددته؟', hF, /2026-12-15/],
    ['إمتى كان آخر مبلغ سددته؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر سداد سددته جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ سدده كان إمتى؟', hM, /2026-12-17/],
    ['آخر سداد سدده كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R83)
    ['آخر سداد دفعته كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ دفعته كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ سددته/سداد سددته');

// 8) Compound minutes, قبل المغرب/بعد الظهر periods
// (وأربعة وثلاثين/وثلاثين/دقيقة/الساعة forms; واحدة
// وأربعة وثلاثين ظهراً = 13:34 neighbor, never 01:34).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة خمسة وأربعة وثلاثين قبل المغرب', '17:34'],
    ['حصة لجودي محمود بكرة خمسة واربعة وثلاثين قبل المغرب', '17:34'],
    ['حصة لجودي محمود بكرة الساعة خمسة وأربعة وثلاثين قبل المغرب', '17:34'],
    ['حصة لجودي محمود بكرة خمسة وأربعة وثلاثين دقيقة قبل المغرب', '17:34'],
    ['حصة لجودي محمود بكرة خمسة وثلاثين قبل المغرب', '17:30'],
    ['حصة لجودي محمود بكرة خمسة وخمسة وثلاثين قبل المغرب', '17:35'],
    ['حصة لجودي محمود بكرة خمسة واتنين وثلاثين قبل المغرب', '17:32'],
    ['حصة لجودي محمود بكرة ستة وأربعة وثلاثين قبل المغرب', '18:34'],
    ['حصة لجودي محمود بكرة تلاتة وأربعة وثلاثين بعد الظهر', '15:34'],
    ['حصة لجودي محمود بكرة الساعة تلاتة وأربعة وثلاثين بعد الظهر', '15:34'],
    ['حصة لجودي محمود بكرة تلاتة وأربعة وثلاثين دقيقة بعد الظهر', '15:34'],
    ['حصة لجودي محمود بكرة واحدة وأربعة وثلاثين ظهراً', '13:34'],
    ['حصة لجودي محمود بكرة واحدة وأربعة وثلاثين بعد الظهر', '13:34'],
    // neighbors (already correct before R83)
    ['حصة لجودي محمود بكرة خمسة وتسعة وعشرين قبل المغرب', '17:29'],
    ['حصة لجودي محمود بكرة خمسة و34 قبل المغرب', '17:34'],
    ['حصة لجودي محمود بكرة تلاتة وخمسة وثلاثين بعد الظهر', '15:35'],
    ['حصة لجودي محمود بكرة واحدة وثلاثة وثلاثين ظهراً', '13:33'],
    ['حصة لجودي محمود بكرة خمسة إلا خمسة وعشرين قبل المغرب', '16:35'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة قبل المغرب/بعد الظهر المركبة');

// 9) Portal وصول الأسرة اتقفل/familienzugang_blockiert
// (all four guards; parent_link_blocked/
// family_access_blocked + bool/stamp already covered).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'وصول الأسرة اتقفل' },
    { status: 'وصول الأسرة اتقفل نهائيا' },
    { status: 'وصول_الأسرة_اتقفل' },
    { status: 'وصول_الأسرة_اتقفل_نهائيا' },
    { status: 'familienzugang_blockiert' },
    // neighbors (already gone before R83)
    { status: 'parent_link_blocked' },
    { status: 'family_access_blocked' },
    { familyAccessBlocked: true },
    { familyAccessBlockedAt: '2026-12-01' },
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
  assert.equal(isPortalStudentGoneRecord({ familyAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الأسرة اتقفل');
console.log('review23Round83Boody20261221: all passed');
