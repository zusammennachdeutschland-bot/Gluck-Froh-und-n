/**
 * Review23 ROUND142 — Boody/students/portal. NEW only,
 * deduped vs R140+R141 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (التلاقي camp NULL /
 * حضروا present-wrong, التعارفي neighbour worked;
 * مرايات/تحف/أنتيكات/ديكورات PAYMENT, lesson NULL; خمسة
 * وعشرين سنة NULL both branches; أنشطة المعسكر التلاقي
 * كلها + أنشطة التلاقي/الأنشطة التلاقية NULL; هندسة
 * الثروة السمكية/اللغة الأوكرانية/البيلاروسية/
 * المولدوفية الحديثة/علم الحيوانات البرية PAYMENT;
 * معسكر تلاقي شتوي الجاي NULL; اتتبع/تتبع + اتعقب/تعقب
 * NULL; تلاتة وستين وخمسين NULL/clarify; knecht
 * المعاون/الخادم الشخصي/المرافق المنزلي gone=false in
 * four guards, المرافق neighbour already worked).
 * Fresh: معسكر التلاقي الشتوي/المعسكر التلاقي الشتوي +
 * أنشطة التلاقي/الأنشطة التلاقية ما عدا/غير;
 * مرايات/تحف/أنتيكات/ديكورات corrections; وقف الأعمال
 * خمسة وعشرين سنة/إيقاف التنفيذ خمسة وعشرين سنة; هي
 * سلمت/قدمت أنشطة المعسكر التلاقي كلها; هندسة الثروة
 * السمكية/اللغة الأوكرانية/البيلاروسية/المولدوفية
 * الحديثة/علم الحيوانات البرية 9; معسكر تلاقي شتوي
 * الجاي; آخر مبلغ اتتبع لي/آخر تتبع + اتعقب/تعقب منها;
 * تلاتة وستين وخمسين compound (ليها+ظهراً+إلا خمسين);
 * knecht وصول المعاون/الخادم الشخصي/المرافق المنزلي
 * اتقفل four guards (bare + نهائيا).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round142Boody20261221.test.ts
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


// 1) Exception معسكر التلاقي الشتوي/المعسكر التلاقي الشتوي + أنشطة التلاقي/الأنشطة التلاقية
{
  for (const q of ['شاركوا في معسكر التلاقي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر التلاقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التلاقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تلاقي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم التلاقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التلاقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تلاقي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر التلاقي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التلاقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التعارفي الشتوي ما عدا عمر إيهاب', // R141 neighbour
    'حضروا المخيم التعريفي الشتوي ما عدا عمر إيهاب']) // R141 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر التلاقي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التلاقي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر التلاقي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تلاقي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم التلاقي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التلاقي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التلاقي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر التلاقي الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التعارفي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة التلاقي ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة التلاقي ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التلاقية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التلاقية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التعارفية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة التلاقي غير عمر إيهاب',
    'محدش قدم أنشطة التلاقي غير عمر إيهاب',
    'محدش سلم الأنشطة التلاقية غير عمر إيهاب',
    'محدش قدم الأنشطة التلاقية غير عمر إيهاب',
    'محدش سلم الأنشطة التعارفية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر التلاقي الشتوي');

// 2) Corrections مرايات/تحف/أنتيكات/ديكورات
{
  for (const w of ['مرايات', 'مراية', 'مرايتين', 'تحف', 'تحفة', 'تحفتين',
    'أنتيكات', 'أنتيكة', 'أنتيكتين', 'ديكورات', 'ديكور', 'ديكورين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية مرايات تسعة',
    'جودي محمود جابت في هندسة الثروة السمكية 8 مرايات 9',
    'جودي محمود جابت 8 تحف 9 في هندسة الثروة السمكية',
    'جودي محمود جابت في اللغة الأوكرانية الحديثة 8 أنتيكات 9',
    'جودي محمود جابت في علم الحيوانات البرية 8 ديكورات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['مرايات', 'مراية', 'تحف', 'تحفة', 'أنتيكات', 'ديكورات', 'ديكور'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة مرايات عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مرايات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تحف اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أنتيكات عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ديكورات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 إضاءة 9')), grade('l5', 's1', 8)); // R141 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 نجف 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفروشات 9')), grade('l5', 's1', 8)); // R141 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة إضاءة عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok مرايات/تحف/أنتيكات/ديكورات/حصة تسعة مرايات عشرة');

// 3) Stop وقف الأعمال خمسة وعشرين سنة/إيقاف التنفيذ خمسة وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ خمسة وعشرين سنة', hF],
    ['وقف الأعمال خمسة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ خمسة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال خمسة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال خمسة وعشرين سنة', hF],
    ['من فضلك وقف الأعمال خمسة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال خمسة وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال خمسة وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ خمسة وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ خمسة وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال خمسة وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال خمسة وعشرين سنة', []],
    ['وقف الأعمال خمسة وعشرين سنة', []],
    ['إيقاف التنفيذ خمسة وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال خمسة وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ خمسة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال خمسة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وعشرين سنين', hF],
    ['إيقاف التنفيذ خمسة وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ خمسة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمس وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ خمس وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وعشرون سنة', hF],
    ['وقف الأعمال خمس وعشرين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال أربعة وعشرين سنة', 'وقف الأعمال أربعة وعشرين سنة']) { // R141 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال خمسة وعشرين سنة/إيقاف التنفيذ خمسة وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر التلاقي كلها (+ أنشطة التلاقي)
{
  for (const q of ['هي سلمت أنشطة المعسكر التلاقي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر التلاقي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم التلاقي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر التلاقي كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم التلاقي كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التلاقية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التلاقية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة التلاقي كلها النهاردة يا بودي',
    'هي قدمت أنشطة التلاقي كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر التلاقي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر التلاقي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التلاقية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر التعارفي كلها النهاردة يا بودي', // R141 neighbour
    'هي سلمت الأنشطة التعريفية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر التلاقي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر التلاقي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التلاقية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر التلاقي كلها');

// 5) Subjects هندسة الثروة السمكية/اللغة الأوكرانية/البيلاروسية/المولدوفية الحديثة/علم الحيوانات البرية
{
  for (const kind of ['هندسة الثروة السمكية', 'هندسة الثروة السمكية الحديثة',
    'الثروة السمكية', 'اللغة الأوكرانية الحديثة', 'الأوكرانية الحديثة',
    'اللغة البيلاروسية الحديثة', 'البيلاروسية الحديثة', 'اللغة المولدوفية الحديثة',
    'المولدوفية الحديثة', 'علم الحيوانات البرية', 'الحيوانات البرية',
    'اللغة الأوكرانية', 'اللغة البيلاروسية', 'اللغة المولدوفية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الثروة السمكية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأوكرانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الحيوانات البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الزراعة 9')), grade('l5', 's1', 9)); // R141 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الإستونية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النباتات البرية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المحاصيل 9')), grade('l5', 's1', 9)); // probed neighbour
}
console.log('ok هندسة الثروة السمكية/اللغة الأوكرانية الحديثة/علم الحيوانات البرية');

// 6) Future عندها معسكر تلاقي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تلاقي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التلاقي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر التلاقي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تلاقي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التلاقي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم التلاقي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التلاقي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التلاقي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم التلاقي الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تلاقي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تلاقي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر تعارفي شتوي الجاي', hF, 'lf1'], // R141 neighbour
    ['هي عندها معسكر تعريفي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تلاقي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تلاقي شتوي الجاي');

// 7) Last money آخر مبلغ اتتبع لي منها / آخر تتبع منها
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتتبع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تتبع منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتبع لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تتبع منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتبع لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تتبع منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتتبع لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتتبع لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتتبع لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتتبعت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتبعي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تتبعات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تعقب منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعقبت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعقبي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تعقبات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تعقب منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلاحظ لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R141 neighbour
    ['آخر ملاحظة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتتابع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R141 neighbour
    ['آخر متابعة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتتبع لي منها بالظبط/تتبع منها يا بودي');

// 8) Compound تلاتة وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تلاتة وستين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة تلاتة وستين وخمسين بالليل', '03:50', []],
    ['حصة ليها بكرة تلاتة وستين وخمسين بالليل', '03:50', hF],
    ['ضيف حصة ليها بكرة تلاتة وستين وخمسين بالليل', '03:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وستين وخمسين الصبح', '03:50', []],
    ['حصة ليها بكرة تلاتة وستين وخمسين الصبح', '03:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وستين وخمسين المغرب', '03:50', []],
    ['حصة لجودي محمود بكرة تلاتة وستين وخمسين العشا', '03:50', []],
    ['حصة ليها بكرة تلاتة وستين وخمسين المغرب', '03:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وستين إلا خمسين بالليل', '02:10', []],
    ['حصة ليها بكرة تلاتة وستين إلا خمسين بالليل', '02:10', hF],
    ['حصة لجودي محمود بكرة الساعة تلاتة وستين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة تلاتة وستين وخمسين ظهراً', '15:50', []],
    ['حصة ليها بكرة تلاتة وستين وخمسين ظهراً', '15:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وستين إلا خمسين ظهراً', '14:10', []],
    ['حصة ليها بكرة تلاتة وستين إلا خمسين ظهراً', '14:10', hF],
    ['حصة لجودي محمود بكرة ثلاثة وستين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين بالليل', '02:50', []], // R141 neighbour
    ['حصة ليها بكرة اتنين وستين وخمسين ظهراً', '14:50', hF],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين بالليل', '01:50', []], // R141 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تلاتة وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون/الخادم الشخصي/المرافق المنزلي fresh;
// المرافق/المساعد neighbours)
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
    { status: 'وصول المعاون اتقفل نهائيا' },
    { status: 'وصول المعاون اتقفل' },
    { status: 'وصول_المعاون_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_اتقفل' },
    { status: 'وصول معاون اتقفل نهائيا' },
    { status: 'وصول_معاون_اتقفل' },
    { status: 'وصول الخادم الشخصي اتقفل نهائيا' },
    { status: 'وصول الخادم الشخصي اتقفل' },
    { status: 'وصول_الخادم_الشخصي_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الشخصي_اتقفل' },
    { status: 'وصول خادم شخصي اتقفل نهائيا' },
    { status: 'وصول_خادم_شخصي_اتقفل' },
    { status: 'وصول المرافق المنزلي اتقفل نهائيا' },
    { status: 'وصول المرافق المنزلي اتقفل' },
    { status: 'وصول_المرافق_المنزلي_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_المنزلي_اتقفل' },
    { status: 'وصول مرافق منزلي اتقفل نهائيا' },
    { status: 'وصول_مرافق_منزلي_اتقفل' },
    { status: 'وصول المرافق اتقفل نهائيا' }, // R141 neighbour
    { status: 'وصول_المرافق_اتقفل_نهائيا' },
    { status: 'وصول المساعد اتقفل نهائيا' }, // R141 neighbour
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
console.log('ok portal وصول المعاون/الخادم الشخصي/المرافق المنزلي اتقفل نهائيا');
console.log('review23Round142Boody20261221: all passed');
