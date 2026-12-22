/**
 * Review23 ROUND143 — Boody/students/portal. NEW only,
 * deduped vs R141+R142 (checklist). Probe-verified before
 * fix: camp التواصل/التواصلي NULL, أنشطة التواصل/الأنشطة
 * التواصلية NULL; لوحات/لوحة already grade (neighbour,
 * swapped شمعدانات kin), براويز/تماثيل/مزهريات PAYMENT;
 * ستة وعشرين سنة NULL both branches; أنشطة المعسكر
 * التواصلي كلها NULL; هندسة الثروة الحيوانية/اللغة
 * البولندية/التشيكية/السلوفاكية الحديثة/علم الطيور
 * البرية PAYMENT; معسكر تواصلي شتوي الجاي NULL;
 * اتوثق/اتصدق verbs already worked (neighbours),
 * آخر توثيق/تصديق منها NULL fresh; أربعة وستين وخمسين
 * NULL/clarify; knecht الخادم الخاص/المرافق الشخصي/
 * المعاون المنزلي gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round143Boody20261221.test.ts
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


// 1) Exception معسكر التواصل الشتوي/المعسكر التواصلي الشتوي + أنشطة التواصل/الأنشطة التواصلية
{
  for (const q of ['شاركوا في معسكر التواصل الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر التواصل الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التواصلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تواصلي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم التواصل الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التواصلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تواصلي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر التواصل الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التواصلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التعارفي الشتوي ما عدا عمر إيهاب', // R141 neighbour
    'حضروا المخيم التعريفي الشتوي ما عدا عمر إيهاب']) // R141 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر التواصل الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التواصلي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر التواصل الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تواصلي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم التواصل الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التواصلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التواصلي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر التواصل الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التعارفي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة التواصل ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة التواصل ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التواصلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التواصلية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التعارفية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة التواصل غير عمر إيهاب',
    'محدش قدم أنشطة التواصل غير عمر إيهاب',
    'محدش سلم الأنشطة التواصلية غير عمر إيهاب',
    'محدش قدم الأنشطة التواصلية غير عمر إيهاب',
    'محدش سلم الأنشطة التعارفية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر التواصل الشتوي');

// 2) Corrections براويز/تماثيل/مزهريات/شمعدانات
{
  for (const w of ['براويز', 'برواز', 'بروازين', 'تماثيل', 'تمثال', 'تمثالين',
    'مزهريات', 'مزهرية', 'مزهريتين', 'شمعدانات', 'شمعدان', 'شمعدانين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية براويز تسعة',
    'جودي محمود جابت في هندسة الثروة الحيوانية 8 براويز 9',
    'جودي محمود جابت 8 تماثيل 9 في هندسة الثروة الحيوانية',
    'جودي محمود جابت في اللغة البولندية الحديثة 8 مزهريات 9',
    'جودي محمود جابت في علم الطيور البرية 8 شمعدانات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['براويز', 'برواز', 'تماثيل', 'تمثال', 'مزهريات', 'شمعدانات', 'شمعدان'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة براويز عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة براويز عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تماثيل اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مزهريات عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شمعدانات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 إضاءة 9')), grade('l5', 's1', 8)); // R141 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 نجف 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفروشات 9')), grade('l5', 's1', 8)); // R141 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لوحات 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مرايات 9')), grade('l5', 's1', 8)); // R142 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة إضاءة عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok براويز/تماثيل/مزهريات/شمعدانات/حصة تسعة براويز عشرة');

// 3) Stop وقف الأعمال ستة وعشرين سنة/إيقاف التنفيذ ستة وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وعشرين سنة', hF],
    ['وقف الأعمال ستة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ستة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ستة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ستة وعشرين سنة', hF],
    ['من فضلك وقف الأعمال ستة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ستة وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ستة وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ستة وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ستة وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ستة وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ستة وعشرين سنة', []],
    ['وقف الأعمال ستة وعشرين سنة', []],
    ['إيقاف التنفيذ ستة وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال ستة وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ستة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ستة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وعشرين سنين', hF],
    ['إيقاف التنفيذ ستة وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ست وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ست وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وعشرون سنة', hF],
    ['وقف الأعمال ست وعشرين سنة', []],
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
console.log('ok وقف الأعمال ستة وعشرين سنة/إيقاف التنفيذ ستة وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر التواصلي كلها (+ أنشطة التواصل)
{
  for (const q of ['هي سلمت أنشطة المعسكر التواصلي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر التواصلي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم التواصلي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر التواصل كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم التواصل كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التواصلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التواصلية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة التواصل كلها النهاردة يا بودي',
    'هي قدمت أنشطة التواصل كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر التواصلي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر التواصلي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التواصلية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر التعارفي كلها النهاردة يا بودي', // R141 neighbour
    'هي سلمت الأنشطة التعريفية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر التواصلي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر التواصلي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التواصلية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر التواصلي كلها');

// 5) Subjects هندسة الثروة الحيوانية/اللغة البولندية/التشيكية/السلوفاكية الحديثة/علم الطيور البرية
{
  for (const kind of ['هندسة الثروة الحيوانية', 'هندسة الثروة الحيوانية الحديثة',
    'الثروة الحيوانية', 'اللغة البولندية الحديثة', 'البولندية الحديثة',
    'اللغة التشيكية الحديثة', 'التشيكية الحديثة', 'اللغة السلوفاكية الحديثة',
    'السلوفاكية الحديثة', 'علم الطيور البرية', 'الطيور البرية',
    'اللغة البولندية', 'اللغة التشيكية', 'اللغة السلوفاكية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الثروة الحيوانية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البولندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطيور البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الزراعة 9')), grade('l5', 's1', 9)); // R141 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الإستونية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النباتات البرية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المحاصيل 9')), grade('l5', 's1', 9)); // probed neighbour
}
console.log('ok هندسة الثروة الحيوانية/اللغة البولندية الحديثة/علم الطيور البرية');

// 6) Future عندها معسكر تواصلي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تواصلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التواصلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر التواصل الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تواصلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التواصلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم التواصل الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التواصلي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التواصلي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم التواصل الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تواصلي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تواصلي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر تعارفي شتوي الجاي', hF, 'lf1'], // R141 neighbour
    ['هي عندها معسكر تعريفي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تواصلي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تواصلي شتوي الجاي');

// 7) Last money آخر مبلغ اتوثق لي منها / آخر توثيق منها
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توثيق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر توثيق منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر توثيق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوثق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوثق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوثق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوثقت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثقي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توثيقات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدقت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدقي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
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
console.log('ok آخر مبلغ اتوثق لي منها بالظبط/توثيق منها يا بودي');

// 8) Compound أربعة وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة أربعة وستين وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين بالليل', '04:50', []],
    ['حصة ليها بكرة أربعة وستين وخمسين بالليل', '04:50', hF],
    ['ضيف حصة ليها بكرة أربعة وستين وخمسين بالليل', '04:50', hF],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين الصبح', '04:50', []],
    ['حصة ليها بكرة أربعة وستين وخمسين الصبح', '04:50', hF],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين المغرب', '04:50', []],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين العشا', '04:50', []],
    ['حصة ليها بكرة أربعة وستين وخمسين المغرب', '04:50', hF],
    ['حصة لجودي محمود بكرة أربعة وستين إلا خمسين بالليل', '03:10', []],
    ['حصة ليها بكرة أربعة وستين إلا خمسين بالليل', '03:10', hF],
    ['حصة لجودي محمود بكرة الساعة أربعة وستين وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين ظهراً', '16:50', []],
    ['حصة ليها بكرة أربعة وستين وخمسين ظهراً', '16:50', hF],
    ['حصة لجودي محمود بكرة أربعة وستين إلا خمسين ظهراً', '15:10', []],
    ['حصة ليها بكرة أربعة وستين إلا خمسين ظهراً', '15:10', hF],
    ['حصة لجودي محمود بكرة أربعة وستون وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة اتنين وستين وخمسين بالليل', '02:50', []], // R141 neighbour
    ['حصة ليها بكرة اتنين وستين وخمسين ظهراً', '14:50', hF],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين بالليل', '01:50', []], // R141 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة أربعة وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون/المرافق الشخصي/المعاون المنزلي fresh;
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
    { status: 'وصول الخادم الخاص اتقفل نهائيا' },
    { status: 'وصول الخادم الخاص اتقفل' },
    { status: 'وصول_الخادم_الخاص_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الخاص_اتقفل' },
    { status: 'وصول خادم خاص اتقفل نهائيا' },
    { status: 'وصول_خادم_خاص_اتقفل' },
    { status: 'وصول المرافق الشخصي اتقفل نهائيا' },
    { status: 'وصول المرافق الشخصي اتقفل' },
    { status: 'وصول_المرافق_الشخصي_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الشخصي_اتقفل' },
    { status: 'وصول مرافق شخصي اتقفل نهائيا' },
    { status: 'وصول_مرافق_شخصي_اتقفل' },
    { status: 'وصول المعاون المنزلي اتقفل نهائيا' },
    { status: 'وصول المعاون المنزلي اتقفل' },
    { status: 'وصول_المعاون_المنزلي_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_المنزلي_اتقفل' },
    { status: 'وصول معاون منزلي اتقفل نهائيا' },
    { status: 'وصول_معاون_منزلي_اتقفل' },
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
console.log('ok portal وصول الخادم الخاص/المرافق الشخصي/المعاون المنزلي اتقفل نهائيا');
console.log('review23Round143Boody20261221: all passed');
