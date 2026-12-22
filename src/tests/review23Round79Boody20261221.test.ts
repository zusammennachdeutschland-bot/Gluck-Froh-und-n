/**
 * Review23 ROUND79 — Boody/portal. NEW only, deduped
 * vs rounds 1-78. Fresh probing: «شاركوا في المؤتمر/
 * الندوة ما عدا X» NULL, «محدش شارك في الندوة/المؤتمر
 * غير X» NULL, «ما شاركوش/ما حضروش المؤتمر/الندوة ما
 * عدا X» refusal, «أتموا/أنهوا التمارين ما عدا X»
 * NULL (حضروا المؤتمر/الندوة, محدش حضر المؤتمر
 * already correct); «8 تدقيقات/تدقيق 9» PAYMENT,
 * «حصة تسعة تدقيق عشرة» NULL; أوقف كل المهام دلوقتي
 * حالا/إيقاف جميع العمليات دلوقتي trailing/leading
 * carded delete+payment; هي أتمت/أنهت/خلصت/أكملت/
 * عملت التمارين كلها NULL, ما أتمتش refusal (أتمت
 * الواجبات already hw); جابت في هندسة الكهرباء/
 * اللغة اليابانية 9 PAYMENT, علم الاجتماع التربوي
 * PAYMENT (plain علم الاجتماع already grade);
 * عندها مؤتمر/ندوة/ملتقى الجاي NULL (مؤتمر الحصة
 * الجاية already exempt); آخر تحويل استلمته/دفعة
 * وصلتني منها كان إمتى NULL (plain امتى already
 * answered); compound بعد المغرب/قبل العشا with
 * و29/وثلاثين/دقيقة/الساعة NULL (plain واحدة وتسعة
 * وعشرين ظهراً already 13:29); portal
 * guardian_portal_blocked/vormundportal_blockiert +
 * بوابة ولي الأمر اتقفلت نهائيا resurrected in all
 * four guards (بوابة ولي الأمر اتقفلت/
 * guardian_portal_suspended already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round79Boody20261221.test.ts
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

// 1) Exception شاركوا في المؤتمر/الندوة = absent;
// ما شاركوش/ما حضروش, محدش شارك = present;
// أتموا/أنهوا التمارين ما عدا = hw false.
{
  for (const q of ['كلهم شاركوا في المؤتمر ما عدا عمر إيهاب',
    'كلهم شاركوا في الندوة ما عدا عمر إيهاب',
    'كلهم شاركوا في المؤتمر العلمي ما عدا عمر إيهاب',
    'كلهم شاركوا في المؤتمر الدولي ما عدا عمر إيهاب',
    'كلهم شاركوا في ندوة علمية ما عدا عمر إيهاب',
    'شاركوا في الندوة ما عدا عمر إيهاب',
    'شاركوا في المؤتمر ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المؤتمر ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في المؤتمر ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['كلهم ما شاركوش في المؤتمر ما عدا عمر إيهاب',
    'كلهم ما حضروش الندوة ما عدا عمر إيهاب',
    'كلهم ما شاركوش في الندوة ما عدا عمر إيهاب',
    'كلهم ما حضروش المؤتمر ما عدا عمر إيهاب',
    'محدش شارك في الندوة غير عمر إيهاب',
    'محدش شارك في المؤتمر غير عمر إيهاب',
    'ما حدش شارك في الندوة غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم أتموا التمارين ما عدا عمر إيهاب',
    'كلهم أنهوا التمارين ما عدا عمر إيهاب',
    'كلهم خلصوا التمارين ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش أتم التمارين غير عمر إيهاب',
    'ما حدش أنهى التمارين غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R79)
  assert.deepEqual(acts(cmd('كلهم حضروا المؤتمر ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الندوة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش حضر المؤتمر غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم أنجزوا التمارين ما عدا عمر إيهاب')), hw('lo0', 's2', false));
}
console.log('ok استثناء شاركوا في المؤتمر/الندوة');

// 2) Corrections تدقيقات/تدقيق (first wins),
// حصة تسعة تدقيق عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تدقيقات 9', 'جودي محمود جابت 8 تدقيق 9',
    'جودي محمود جابت ثمانية تدقيق تسعة',
    'جودي محمود جابت في هندسة الكهرباء 8 تدقيق 9',
    'جودي محمود جابت 8 تدقيق 9 في هندسة الكهرباء'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تدقيق عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تدقيقات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تدقيق عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تدقيق عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تدقيق اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تدقيقات 9', 'جودي محمود جابت 8 تدقيق 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R78)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مراجعة 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مراجعة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تدقيقات/تدقيق/حصة تسعة تدقيق عشرة');

// 3) Trailing/leading أوقف كل المهام دلوقتي حالا,
// إيقاف جميع العمليات دلوقتي (./،/و forms).
{
  for (const q of ['امسح جودي محمود أوقف كل المهام دلوقتي حالا',
    'امسح جودي محمود إيقاف جميع العمليات دلوقتي',
    'امسح جودي محمود أوقف كل المهام دلوقتي حالا.',
    'امسح جودي محمود إيقاف جميع العمليات دلوقتي.',
    'امسح جودي محمود، إيقاف جميع العمليات دلوقتي',
    'امسح جودي محمود وأوقف كل المهام دلوقتي حالا',
    'امسح جودي محمود وإيقاف جميع العمليات دلوقتي',
    'يا بودي امسح جودي محمود أوقف كل المهام دلوقتي حالا',
    'أوقف كل المهام دلوقتي حالا امسح جودي محمود',
    'إيقاف جميع العمليات دلوقتي امسح جودي محمود',
    'جودي محمود دفعت 150 أوقف كل المهام دلوقتي حالا',
    'جودي محمود دفعت 150 إيقاف جميع العمليات دلوقتي',
    'جودي محمود دفعت 150، إيقاف جميع العمليات دلوقتي',
    'جودي محمود دفعت 150 وأوقف كل المهام دلوقتي حالا',
    // neighbors (already refusal before R79)
    'امسح جودي محمود أوقف جميع المهام حالا',
    'امسح جودي محمود أوقف كل المهام حالا دلوقتي']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok أوقف كل المهام دلوقتي حالا/إيقاف جميع العمليات دلوقتي');

// 4) Pronouns أتمت/أنهت التمارين كلها (never
// payment/refusal).
{
  for (const q of ['هي أتمت التمارين كلها', 'هي أنهت التمارين كلها',
    'هي خلصت التمارين كلها', 'هي أكملت التمارين كلها',
    'هي عملت التمارين كلها', 'هي أتمت كل التمارين',
    'هي أنهت كل التمارين', 'هي أتمت التمارين'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أتم التمارين كلها', 'هو أنهى التمارين كلها',
    'هو خلص التمارين كلها', 'هو أتم كل التمارين'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أتمتش التمارين كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما أنهتش التمارين كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أتمش التمارين كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما أنهاش التمارين كلها', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('جودي محمود أتمت التمارين كلها')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود أنهت التمارين كلها')), hw('l5', 's1', true));
  for (const q of ['هي أتمت التمارين كلها', 'هي أنهت التمارين كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (already hw before R79)
  assert.deepEqual(acts(cmd('هي أتمت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنجزت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أتمت/أنهت التمارين كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الكهرباء', 'هندسة الكهرباء التطبيقية',
    'اللغة اليابانية', 'اللغة اليابانية الحديثة', 'اليابانية', 'الكهرباء',
    'علم الاجتماع التربوي', 'علم الاجتماع', 'الاجتماع']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الكهرباء 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة اليابانية 9')), grade('l5', 's1', 9));
  // neighbors (already grade before R79)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الميكانيكا 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الكهرباء/اللغة اليابانية/علم الاجتماع');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها مؤتمر الجاي', hF, 'lf1'],
    ['هي عندها مؤتمر الجاية', hF, 'lf1'],
    ['هي عندها مؤتمر علمي الجاي', hF, 'lf1'],
    ['هي عندها مؤتمر دولي الجاي', hF, 'lf1'],
    ['هي عندها ندوة الجاية', hF, 'lf1'],
    ['هي عندها ندوة الجاي', hF, 'lf1'],
    ['هي عندها ندوة علمية الجاية', hF, 'lf1'],
    ['هي عندها ملتقى الجاي', hF, 'lf1'],
    ['هي عندها ملتقى الجاية', hF, 'lf1'],
    ['هي عندها ملتقى علمي الجاي', hF, 'lf1'],
    ['هي عندها ملتقى علمي الجاية', hF, 'lf1'],
    ['جودي محمود عندها ندوة الجاي', [], 'lf1'],
    ['جودي محمود عندها ملتقى الجاي', [], 'lf1'],
    ['عمر إيهاب عنده ملتقى الجاي', [], 'lof'],
    ['عمر إيهاب عنده مؤتمر الجاي', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مؤتمر بكرة', snap, hF)?.actions?.length);
  // neighbors (already exempt before R79)
  for (const [q, h, lesson] of [
    ['هي عندها مؤتمر الحصة الجاية', hF, 'lf1'],
    ['هي عندها ندوة الحصة الجاية', hF, 'lf1'],
    ['هي عندها أولمبياد الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي مؤتمر/ندوة/ملتقى الجاي');

// 7) Facts آخر تحويل استلمته/دفعة وصلتني منها (كان
// إمتى/امتى كان/امتى-first/named forms).
{
  for (const [q, h, re] of [
    ['آخر تحويل استلمته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر دفعة وصلتني منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل وصلني منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر دفعة استلمتها منها كان إمتى؟', hF, /2026-12-15/],
    ['إمتى آخر تحويل استلمته منها؟', hF, /2026-12-15/],
    ['إمتى آخر دفعة وصلتني منها؟', hF, /2026-12-15/],
    ['امتى كان آخر تحويل استلمته منها؟', hF, /2026-12-15/],
    ['امتى كان آخر دفعة وصلتني منها؟', hF, /2026-12-15/],
    ['آخر تحويل استلمته من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر دفعة وصلتني من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر دفعة وصلتني منه كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R79)
    ['آخر تحويل استلمته منها امتى؟', hF, /2026-12-15/],
    ['آخر دفعة وصلتني منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني منها كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر تحويل استلمته منها/دفعة وصلتني منها');

// 8) Compound minutes, بعد المغرب/قبل العشا periods
// (و29/وثلاثين/دقيقة/الساعة forms; واحدة وتسعة
// وعشرين ظهراً = 13:29 never 01:29).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة سبعة و29 بعد المغرب', '19:29'],
    ['حصة لجودي محمود بكرة سبعة و29 قبل العشا', '19:29'],
    ['حصة لجودي محمود بكرة سبعة وثلاثين بعد المغرب', '19:30'],
    ['حصة لجودي محمود بكرة سبعة وثلاثين قبل العشا', '19:30'],
    ['حصة لجودي محمود بكرة سبعة وتسعة وعشرين دقيقة بعد المغرب', '19:29'],
    ['حصة لجودي محمود بكرة الساعة سبعة وتسعة وعشرين بعد المغرب', '19:29'],
    ['حصة لجودي محمود بكرة الساعة سبعة وتسعة وعشرين قبل العشا', '19:29'],
    ['حصة لجودي محمود بكرة تمانية و29 دقيقة قبل العشاء', '20:29'],
    ['حصة لجودي محمود بكرة واحدة وتسعة وعشرين ظهراً', '13:29'],
    ['حصة لجودي محمود بكرة واحدة وتسعة وعشرين بعد الظهر', '13:29'],
    ['حصة لجودي محمود بكرة الساعة واحدة وتسعة وعشرين ظهراً', '13:29'],
    ['حصة لجودي محمود بكرة واحدة و29 ظهراً', '13:29'],
    // neighbors (already correct before R79)
    ['حصة لجودي محمود بكرة سبعة وتسعة وعشرين بعد المغرب', '19:29'],
    ['حصة لجودي محمود بكرة سبعة وتسعة وعشرين قبل العشا', '19:29'],
    ['حصة لجودي محمود بكرة سبعة إلا خمسة وعشرين بعد المغرب', '18:35'],
    ['حصة لجودي محمود بكرة واحدة وتسعة وعشرين قبل العصر', '13:29'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة بعد المغرب/قبل العشا المركبة');

// 9) Portal guardian_portal_blocked (all four guards;
// بوابة ولي الأمر اتقفلت/guardian_portal_suspended
// already covered, vormundportal_blockiert +
// نهائيا variant + bool/stamp not).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'guardian_portal_blocked' },
    { status: 'vormundportal_blockiert' },
    { status: 'vormund_portal_blockiert' },
    { status: 'بوابة ولي الأمر اتقفلت نهائيا' },
    { guardianPortalBlocked: true },
    { guardianPortalBlockedAt: '2026-12-01' },
    // neighbors (already gone before R79)
    { status: 'بوابة ولي الأمر اتقفلت' },
    { status: 'guardian_portal_suspended' },
    { status: 'elternportal_blockiert' },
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
  assert.equal(isPortalStudentGoneRecord({ guardianPortalBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianPortalBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal guardian_portal_blocked');
console.log('review23Round79Boody20261221: all passed');
