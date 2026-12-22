/**
 * Review23 ROUND141 — Boody/students/portal. NEW only,
 * deduped vs R139+R140 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (التعارف/التعارفي camp
 * NULL / حضروا present-wrong, التعريفي neighbour worked;
 * إضاءة/نجف/أباجورة/مفروشات PAYMENT, lesson NULL; أربعة
 * وعشرين سنة NULL both branches; أنشطة المعسكر التعارفي
 * كلها + أنشطة التعارف/الأنشطة التعارفية NULL; هندسة
 * الزراعة/المحاصيل/اللغة الإستونية/اللاتفية/الليتوانية
 * الحديثة/علم النباتات البرية PAYMENT, هندسة الري
 * neighbour already worked (swapped out); معسكر تعارفي
 * شتوي الجاي NULL, تعريفي neighbour; اتلاحظ/ملاحظة +
 * اتتابع/متابعة NULL, اتلمح neighbour; اتنين وستين
 * وخمسين NULL/clarify, واحد وستين neighbour; knecht
 * المرافق/المساعد/الخادم المنزلي absent in four guards,
 * الخادم neighbour already worked).
 * Fresh: معسكر التعارف الشتوي/المعسكر التعارفي الشتوي +
 * أنشطة التعارف/الأنشطة التعارفية ما عدا/غير;
 * إضاءة/نجف/أباجورة/مفروشات corrections; وقف الأعمال
 * أربعة وعشرين سنة/إيقاف التنفيذ أربعة وعشرين سنة; هي
 * سلمت/قدمت أنشطة المعسكر التعارفي كلها; هندسة
 * الزراعة/المحاصيل/اللغة الإستونية/اللاتفية/الليتوانية
 * الحديثة/علم النباتات البرية 9; معسكر تعارفي شتوي
 * الجاي; آخر مبلغ اتلاحظ لي/آخر ملاحظة + اتتابع/متابعة
 * منها; اتنين وستين وخمسين compound (ليها+ظهراً+إلا
 * خمسين); knecht وصول المرافق/المساعد/الخادم المنزلي
 * اتقفل four guards (bare + نهائيا).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round141Boody20261221.test.ts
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


// 1) Exception معسكر التعارف الشتوي/المعسكر التعارفي الشتوي + أنشطة التعارف/الأنشطة التعارفية
{
  for (const q of ['شاركوا في معسكر التعارف الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر التعارف الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التعارفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تعارفي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم التعارف الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التعارفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تعارفي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر التعارف الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التعارفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التعريفي الشتوي ما عدا عمر إيهاب', // R140 neighbour
    'حضروا المخيم الاستعدادي الشتوي ما عدا عمر إيهاب']) // R139 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر التعارف الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التعارفي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر التعارف الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تعارفي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم التعارف الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التعارفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التعارفي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر التعارف الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التعريفي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة التعارف ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة التعارف ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التعارفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التعارفية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التعريفية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة التعارف غير عمر إيهاب',
    'محدش قدم أنشطة التعارف غير عمر إيهاب',
    'محدش سلم الأنشطة التعارفية غير عمر إيهاب',
    'محدش قدم الأنشطة التعارفية غير عمر إيهاب',
    'محدش سلم الأنشطة التعريفية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر التعارف الشتوي');

// 2) Corrections إضاءة/نجف/أباجورة/مفروشات
{
  for (const w of ['إضاءة', 'إضاءات', 'إضاءتين', 'نجف', 'نجفة', 'نجفتين',
    'أباجورة', 'أباجورات', 'أباجورتين', 'مفروشات', 'مفروشة', 'مفروشاتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية إضاءة تسعة',
    'جودي محمود جابت في هندسة الزراعة 8 إضاءة 9',
    'جودي محمود جابت 8 نجف 9 في هندسة الزراعة',
    'جودي محمود جابت في اللغة الإستونية الحديثة 8 أباجورة 9',
    'جودي محمود جابت في علم النباتات البرية 8 مفروشات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['إضاءة', 'إضاءات', 'نجف', 'نجفة', 'أباجورة', 'مفروشات', 'مفروشة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة إضاءة عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة إضاءة عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة نجف اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أباجورة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مفروشات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 جرانيت 9')), grade('l5', 's1', 8)); // R140 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 موكيت 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 رخام 9')), grade('l5', 's1', 8)); // R139 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جرانيت عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok إضاءة/نجف/أباجورة/مفروشات/حصة تسعة إضاءة عشرة');

// 3) Stop وقف الأعمال أربعة وعشرين سنة/إيقاف التنفيذ أربعة وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وعشرين سنة', hF],
    ['وقف الأعمال أربعة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أربعة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعة وعشرين سنة', hF],
    ['من فضلك وقف الأعمال أربعة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعة وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعة وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعة وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعة وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال أربعة وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال أربعة وعشرين سنة', []],
    ['وقف الأعمال أربعة وعشرين سنة', []],
    ['إيقاف التنفيذ أربعة وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال أربعة وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ أربعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال أربعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وعشرين سنين', hF],
    ['إيقاف التنفيذ أربعة وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربع وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اربعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اربع وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وعشرون سنة', hF],
    ['وقف الأعمال أربع وعشرين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وعشرين سنة', 'وقف الأعمال تلاتة وعشرين سنة']) { // R140 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال أربعة وعشرين سنة/إيقاف التنفيذ أربعة وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر التعارفي كلها (+ أنشطة التعارف)
{
  for (const q of ['هي سلمت أنشطة المعسكر التعارفي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر التعارفي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم التعارفي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر التعارف كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم التعارف كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التعارفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التعارفية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة التعارف كلها النهاردة يا بودي',
    'هي قدمت أنشطة التعارف كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر التعارفي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر التعارفي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التعارفية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر التعريفي كلها النهاردة يا بودي', // R140 neighbour
    'هي سلمت الأنشطة الاستعدادية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر التعارفي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر التعارفي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التعارفية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر التعارفي كلها');

// 5) Subjects هندسة الزراعة/المحاصيل/اللغة الإستونية/اللاتفية/الليتوانية الحديثة/علم النباتات البرية
{
  for (const kind of ['هندسة الزراعة', 'هندسة الزراعة الحديثة',
    'هندسة المحاصيل', 'اللغة الإستونية الحديثة', 'الإستونية الحديثة',
    'اللغة اللاتفية الحديثة', 'اللاتفية الحديثة', 'اللغة الليتوانية الحديثة',
    'الليتوانية الحديثة', 'علم النباتات البرية', 'النباتات البرية',
    'اللغة الإستونية', 'اللغة اللاتفية', 'اللغة الليتوانية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الزراعة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الإستونية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النباتات البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة النباتات 9')), grade('l5', 's1', 9)); // R140 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة السويدية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأحياء البحرية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الري 9')), grade('l5', 's1', 9)); // probed neighbour
}
console.log('ok هندسة الزراعة/اللغة الإستونية الحديثة/علم النباتات البرية');

// 6) Future عندها معسكر تعارفي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تعارفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التعارفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر التعارف الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تعارفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التعارفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم التعارف الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التعارفي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التعارفي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم التعارف الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تعارفي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تعارفي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر تعريفي شتوي الجاي', hF, 'lf1'], // R140 neighbour
    ['هي عندها معسكر استعدادي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تعارفي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تعارفي شتوي الجاي');

// 7) Last money آخر مبلغ اتلاحظ لي منها / آخر ملاحظة منها
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتلاحظ لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر ملاحظة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلاحظ لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر ملاحظة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلاحظ لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر ملاحظة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلاحظ لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلاحظ لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلاحظ لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلاحظت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلاحظي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر ملاحظات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتابع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر متابعة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتابعت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتابعي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر متابعات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر متابعة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلمح لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R140 neighbour
    ['آخر لمحة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتكشف لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R138 neighbour
    ['آخر كشفة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتلاحظ لي منها بالظبط/ملاحظة منها يا بودي');

// 8) Compound اتنين وستين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتنين وستين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين بالليل', '02:50', []],
    ['حصة ليها بكرة اتنين وستين وخمسين بالليل', '02:50', hF],
    ['ضيف حصة ليها بكرة اتنين وستين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة اتنين وستين وخمسين الصبح', '02:50', hF],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين العشا', '02:50', []],
    ['حصة ليها بكرة اتنين وستين وخمسين المغرب', '02:50', hF],
    ['حصة لجودي محمود بكرة اتنين وستين إلا خمسين بالليل', '01:10', []],
    ['حصة ليها بكرة اتنين وستين إلا خمسين بالليل', '01:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتنين وستين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين ظهراً', '14:50', []],
    ['حصة ليها بكرة اتنين وستين وخمسين ظهراً', '14:50', hF],
    ['حصة لجودي محمود بكرة اتنين وستين إلا خمسين ظهراً', '13:10', []],
    ['حصة ليها بكرة اتنين وستين إلا خمسين ظهراً', '13:10', hF],
    ['حصة لجودي محمود بكرة اثنين وستين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين بالليل', '01:50', []], // R140 neighbour
    ['حصة ليها بكرة واحد وستين وخمسين ظهراً', '13:50', hF],
    ['حصة لجودي محمود بكرة ستين وخمسين بالليل', '00:50', []], // R139 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة اتنين وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المرافق/المساعد/الخادم المنزلي fresh;
// الوصيف/الخادم neighbours)
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { knecht_access_gesperrt: true }, // base neighbour
    { knecht_access_gesperrt_at: '2026-12-01' },
    { knechtAccessGesperrt: true },
    { knechtAccessGesperrtAt: '2026-12-01' },
    { knechtzugang_gesperrt: true },
    { knechtzugang_gesperrt_at: '2026-12-01' },
    { status: 'knecht_access_gesperrt' },
    { status: 'knecht_portalzugang_gesperrt' },
    { status: 'knecht_portal_access_gesperrt' },
    { status: 'knechtzugang_gesperrt' },
    { status: 'knechtzugang_blockiert' },
    { status: 'وصول المرافق اتقفل نهائيا' },
    { status: 'وصول المرافق اتقفل' },
    { status: 'وصول_المرافق_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_اتقفل' },
    { status: 'وصول مرافق اتقفل نهائيا' },
    { status: 'وصول_مرافق_اتقفل' },
    { status: 'وصول المساعد اتقفل نهائيا' },
    { status: 'وصول المساعد اتقفل' },
    { status: 'وصول_المساعد_اتقفل_نهائيا' },
    { status: 'وصول_المساعد_اتقفل' },
    { status: 'وصول مساعد اتقفل نهائيا' },
    { status: 'وصول_مساعد_اتقفل' },
    { status: 'وصول الخادم المنزلي اتقفل نهائيا' },
    { status: 'وصول الخادم المنزلي اتقفل' },
    { status: 'وصول_الخادم_المنزلي_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_المنزلي_اتقفل' },
    { status: 'وصول خادم منزلي اتقفل نهائيا' },
    { status: 'وصول_خادم_منزلي_اتقفل' },
    { status: 'وصول الوصيف اتقفل نهائيا' }, // R140 neighbour
    { status: 'وصول_الوصيف_اتقفل_نهائيا' },
    { status: 'وصول الخادم اتقفل نهائيا' }, // probed neighbour
    { magd_access_gesperrt: true }, // R137 neighbour
    { status: 'وصول الخدامة اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ knecht_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knecht_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول المرافق/المساعد/الخادم المنزلي اتقفل نهائيا');
console.log('review23Round141Boody20261221: all passed');
