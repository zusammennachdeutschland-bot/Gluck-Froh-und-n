/**
 * Review23 ROUND80 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-79. Fresh probing: «شاركوا في
 * المنتدى ما عدا X» NULL, «محدش شارك في المنتدى غير
 * X» NULL/refusal, «حضروا منتدى/ملتقى علمي ما عدا X»
 * present (wrong polarity), شاركوا في ملتقى/مؤتمر
 * علمي NULL (شاركوا/حضروا الملتقى, كانت حاضرة already
 * correct); «8 تعديلات 9» PAYMENT, «8 تعديل 9» grade
 * 9 (second wins), «حصة تسعة تعديل عشرة» NULL;
 * وقّف/أوقِف/إيقافاً كل العمليات دلوقتي حالا trailing
 * carded delete+payment, leading NULL (plain أوقف
 * جميع المهام/إيقاف كل العمليات دلوقتي حالا already
 * refusal); هي أنجزت/سلمت/قدمت/حلت التمارين كلها
 * NULL, ما أنجزتش refusal (هي خلصت/أكملت التمارين
 * كلها already hw); جابت في هندسة الطيران/اللغة
 * الكورية/علم التاريخ 9 PAYMENT (plain التاريخ
 * already grade); عندها منتدى/ملتقى دولي الجاي NULL
 * (ملتقى علمي/مؤتمر دولي الجاي already exempt);
 * آخر حوالة بنكية/تحويلة/إيداع/قسط منها كان إمتى
 * NULL, كانت إمتى آخر حوالة NULL (plain آخر حوالة
 * استلمتها/مبلغ وصلني منها كان إمتى already
 * answered); compound بعد العشا/قبل الفجر with
 * و29/وثلاثين/دقيقة/الساعة NULL (plain تسعة وتسعة
 * وعشرين بعد العشا, واحدة وثلاثين ظهراً=13:30
 * already correct); portal رابط الأسرة اتقفل/
 * familien_link_blockiert resurrected in all four
 * guards (family_link_blocked/familienlink_blockiert
 * + bool/stamp already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round80Boody20261221.test.ts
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

// 1) Exception شاركوا في المنتدى = absent; محدش
// شارك/ما شاركوش/ما حضروش المنتدى = present;
// حضروا منتدى/ملتقى علمي = absent (never present).
{
  for (const q of ['كلهم شاركوا في المنتدى ما عدا عمر إيهاب',
    'شاركوا في المنتدى ما عدا عمر إيهاب',
    'كلهم شاركوا في المنتدى العلمي ما عدا عمر إيهاب',
    'كلهم شاركوا في المنتدى الدولي ما عدا عمر إيهاب',
    'كلهم شاركوا في منتدى علمي ما عدا عمر إيهاب',
    'كلهم شاركوا في منتدى دولي ما عدا عمر إيهاب',
    'كلهم شاركوا في ملتقى علمي ما عدا عمر إيهاب',
    'كلهم شاركوا في ملتقى دولي ما عدا عمر إيهاب',
    'كلهم شاركوا في مؤتمر علمي ما عدا عمر إيهاب',
    'كلهم حضروا منتدى علمي ما عدا عمر إيهاب',
    'كلهم حضروا ملتقى علمي ما عدا عمر إيهاب',
    'كلهم حضروا المنتدى ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المنتدى ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المنتدى غير عمر إيهاب',
    'ما حدش شارك في المنتدى غير عمر إيهاب',
    'محدش شارك في منتدى علمي غير عمر إيهاب',
    'كلهم ما شاركوش في المنتدى ما عدا عمر إيهاب',
    'كلهم ما حضروش المنتدى ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا التمارين ما عدا عمر إيهاب',
    'كلهم حلوا التمارين ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم التمارين غير عمر إيهاب',
    'محدش حل التمارين غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R80)
  assert.deepEqual(acts(cmd('كلهم شاركوا في الملتقى ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الملتقى ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش شارك في الملتقى غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت حاضرة')), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المنتدى/حضروا منتدى علمي');

// 2) Corrections تعديلات/تعديل (first wins),
// حصة تسعة تعديل عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تعديلات 9',
    'جودي محمود جابت ثمانية تعديلات تسعة'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  // Bare تعديل is a correction marker: second wins (R65).
  for (const q of ['جودي محمود جابت 8 تعديل 9',
    'جودي محمود جابت ثمانية تعديل تسعة',
    'جودي محمود جابت في هندسة الطيران 8 تعديل 9',
    'جودي محمود جابت 8 تعديل 9 في هندسة الطيران'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تعديل عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تعديلات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تعديل عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تعديل عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تعديل اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تعديلات 9', 'جودي محمود جابت 8 تعديل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R79)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تدقيق 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تدقيق عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تعديلات/تعديل/حصة تسعة تعديل عشرة');

// 3) Trailing/leading وقّف/أوقِف/إيقافاً (./،/و
// forms); plain أوقف جميع المهام دلوقتي حالا already
// refusal neighbor.
{
  for (const q of ['امسح جودي محمود وقّف كل العمليات دلوقتي حالا',
    'امسح جودي محمود وقّف جميع المهام دلوقتي حالا',
    'امسح جودي محمود وقّف كل المهام دلوقتي حالا',
    'امسح جودي محمود أوقِف جميع المهام دلوقتي حالا',
    'امسح جودي محمود إيقافاً كل العمليات دلوقتي حالا',
    'امسح جودي محمود وقّف كل العمليات حالا',
    'امسح جودي محمود وقّف كل العمليات دلوقتي',
    'امسح جودي محمود وقّف كل العمليات دلوقتي حالا.',
    'امسح جودي محمود، وقّف كل العمليات دلوقتي حالا',
    'امسح جودي محمود ووقّف كل العمليات دلوقتي حالا',
    'يا بودي امسح جودي محمود وقّف كل العمليات دلوقتي حالا',
    'وقّف كل العمليات دلوقتي حالا امسح جودي محمود',
    'جودي محمود دفعت 150 وقّف كل العمليات دلوقتي حالا',
    'جودي محمود دفعت 150، وقّف كل العمليات دلوقتي حالا',
    // neighbors (already refusal before R80)
    'امسح جودي محمود أوقف جميع المهام دلوقتي حالا',
    'امسح جودي محمود إيقاف كل العمليات دلوقتي حالا',
    'جودي محمود دفعت 150 أوقف جميع المهام دلوقتي حالا',
    'جودي محمود دفعت 150 إيقاف كل العمليات دلوقتي حالا']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقّف كل العمليات دلوقتي حالا');

// 4) Pronouns أنجزت/سلمت/قدمت/حلت التمارين كلها
// (never payment/refusal); خلصت/أكملت neighbors.
{
  for (const q of ['هي أنجزت التمارين كلها', 'هي سلمت التمارين كلها',
    'هي قدمت التمارين كلها', 'هي حلت التمارين كلها',
    'هي أنجزت كل التمارين', 'هي حلت كل التمارين',
    'هي أنجزت التمارين', 'هي سلمت الواجبات كلها',
    'هي حلت الواجبات كلها', 'هي قدمت الواجبات كلها'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أنجز التمارين كلها', 'هو سلم التمارين كلها',
    'هو قدم التمارين كلها', 'هو حل التمارين كلها'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أنجزتش التمارين كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما سلمتش التمارين كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما حلتش التمارين كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أنجزش التمارين كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('جودي محمود أنجزت التمارين كلها')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود سلمت التمارين كلها')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود حلت التمارين كلها')), hw('l5', 's1', true));
  for (const q of ['هي أنجزت التمارين كلها', 'هي سلمت التمارين كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (already hw before R80)
  assert.deepEqual(acts(cmd('هي خلصت التمارين كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أكملت التمارين كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنجزت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أنجزت/سلمت/حلت التمارين كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الطيران', 'هندسة الطيران المدني',
    'اللغة الكورية', 'اللغة الكورية الحديثة', 'الكورية', 'الطيران',
    'علم التاريخ', 'علم التاريخ الحديث', 'التاريخ']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الطيران 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الكورية 9')), grade('l5', 's1', 9));
  // neighbors (already grade before R80)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الكهرباء 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الطيران/اللغة الكورية/علم التاريخ');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها منتدى الجاي', hF, 'lf1'],
    ['هي عندها منتدى الجاية', hF, 'lf1'],
    ['هي عندها منتدى علمي الجاي', hF, 'lf1'],
    ['هي عندها منتدى دولي الجاي', hF, 'lf1'],
    ['هي عندها منتدى علمي الجاية', hF, 'lf1'],
    ['هي عندها منتدى الحصة الجاية', hF, 'lf1'],
    ['هي عندها ملتقى دولي الجاي', hF, 'lf1'],
    ['هي عندها ملتقى دولي الجاية', hF, 'lf1'],
    ['جودي محمود عندها منتدى الجاي', [], 'lf1'],
    ['عمر إيهاب عنده منتدى الجاي', [], 'lof'],
    // neighbors (already exempt before R80)
    ['هي عندها ملتقى علمي الجاي', hF, 'lf1'],
    ['هي عندها مؤتمر دولي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها منتدى بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي منتدى/ملتقى دولي الجاي');

// 7) Facts آخر حوالة بنكية/تحويلة/إيداع/قسط منها,
// كانت إمتى-first (plain حوالة/مبلغ neighbors).
{
  for (const [q, h, re] of [
    ['آخر حوالة بنكية استلمتها منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر حوالة بنكية وصلتني منها كانت إمتى؟', hF, /2026-12-15/],
    ['آخر تحويلة استلمتها منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويلة وصلتني منها كانت إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع استلمته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع وصلني منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قسط وصلني منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قسط استلمته منها كان إمتى؟', hF, /2026-12-15/],
    ['كانت إمتى آخر حوالة استلمتها منها؟', hF, /2026-12-15/],
    ['آخر حوالة بنكية استلمتها من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر حوالة بنكية وصلتني منه كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R80)
    ['آخر حوالة استلمتها منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني منها كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر حوالة بنكية/تحويلة منها');

// 8) Compound minutes, بعد العشا/قبل الفجر periods
// (و29/وثلاثين/دقيقة/الساعة forms; واحدة وثلاثين
// ظهراً = 13:30 neighbor, never 01:31).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة و29 بعد العشا', '21:29'],
    ['حصة لجودي محمود بكرة تسعة وثلاثين بعد العشا', '21:30'],
    ['حصة لجودي محمود بكرة الساعة تسعة وتسعة وعشرين بعد العشا', '21:29'],
    ['حصة لجودي محمود بكرة تسعة وتسعة وعشرين دقيقة بعد العشا', '21:29'],
    ['حصة لجودي محمود بكرة عشرة و29 بعد العشاء', '22:29'],
    ['حصة لجودي محمود بكرة أربعة و29 قبل الفجر', '04:29'],
    ['حصة لجودي محمود بكرة أربعة وثلاثين قبل الفجر', '04:30'],
    ['حصة لجودي محمود بكرة الساعة أربعة وتسعة وعشرين قبل الفجر', '04:29'],
    ['حصة لجودي محمود بكرة أربعة وتسعة وعشرين دقيقة قبل الفجر', '04:29'],
    ['حصة لجودي محمود بكرة خمسة و29 قبل الفجر', '05:29'],
    // neighbors (already correct before R80)
    ['حصة لجودي محمود بكرة تسعة وتسعة وعشرين بعد العشا', '21:29'],
    ['حصة لجودي محمود بكرة أربعة وتسعة وعشرين قبل الفجر', '04:29'],
    ['حصة لجودي محمود بكرة تسعة إلا خمسة وعشرين بعد العشا', '20:35'],
    ['حصة لجودي محمود بكرة أربعة إلا خمسة وعشرين قبل الفجر', '03:35'],
    ['حصة لجودي محمود بكرة واحدة وثلاثين ظهراً', '13:30'],
    ['حصة لجودي محمود بكرة واحدة وثلاثين بعد الظهر', '13:30'],
    ['حصة لجودي محمود بكرة الساعة واحدة وثلاثين ظهراً', '13:30'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة بعد العشا/قبل الفجر المركبة');

// 9) Portal رابط الأسرة اتقفل (all four guards;
// family_link_blocked/familienlink_blockiert + bool/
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
    { status: 'رابط الأسرة اتقفل' },
    { status: 'رابط الأسرة اتقفل نهائيا' },
    { status: 'رابط_الأسرة_اتقفل' },
    { status: 'رابط_الأسرة_اتقفل_نهائيا' },
    { status: 'familien_link_blockiert' },
    // neighbors (already gone before R80)
    { status: 'family_link_blocked' },
    { status: 'familienlink_blockiert' },
    { familyLinkBlocked: true },
    { familyLinkBlockedAt: '2026-12-01' },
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
  assert.equal(isPortalStudentGoneRecord({ familyLinkBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyLinkBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal رابط الأسرة اتقفل');
console.log('review23Round80Boody20261221: all passed');
