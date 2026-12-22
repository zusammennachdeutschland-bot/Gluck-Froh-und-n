/**
 * Review23 ROUND145 — Boody/students/portal. NEW only,
 * deduped vs R143+R144 (checklist). Probe-verified before
 * fix: camp الحوار/الحواري NULL, أنشطة الحوار/الأنشطة
 * الحوارية NULL; صواني/مباخر/شموع/فوانيس PAYMENT;
 * تمانية وعشرين سنة NULL both branches; أنشطة المعسكر
 * الحواري كلها NULL; هندسة الإنتاج الداجن/اللغة
 * المقدونية/الصربية الحديثة/علم الزواحف البرية PAYMENT
 * (اللغة الألبانية الحديثة already grade, neighbour);
 * معسكر حواري شتوي الجاي NULL; اتاعتمد/اعتماد already
 * worked (neighbours), آخر اتأكد/تأكيد منها NULL fresh;
 * ستة وستين وخمسين NULL/clarify; knecht الخادم الأمين/
 * المرافق المقيم/المعاون الخاص gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round145Boody20261221.test.ts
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


// 1) Exception معسكر الحوار الشتوي/المعسكر الحواري الشتوي + أنشطة الحوار/الأنشطة الحوارية
{
  for (const q of ['شاركوا في معسكر الحوار الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر الحوار الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الحواري الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر حواري شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم الحوار الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الحواري الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم حواري شتوي ما عدا عمر إيهاب',
    'حضروا معسكر الحوار الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الحواري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التخاطبي الشتوي ما عدا عمر إيهاب', // R144 neighbour
    'حضروا المخيم التخاطبي الشتوي ما عدا عمر إيهاب']) // R144 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر الحوار الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الحواري الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر الحوار الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر حواري شتوي غير عمر إيهاب',
    'محدش شارك في مخيم الحوار الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الحواري الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الحواري الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر الحوار الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التخاطبي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة الحوار ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة الحوار ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحوارية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الحوارية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التخاطبية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة الحوار غير عمر إيهاب',
    'محدش قدم أنشطة الحوار غير عمر إيهاب',
    'محدش سلم الأنشطة الحوارية غير عمر إيهاب',
    'محدش قدم الأنشطة الحوارية غير عمر إيهاب',
    'محدش سلم الأنشطة التخاطبية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر الحوار الشتوي');

// 2) Corrections صواني/مباخر/شموع/فوانيس
{
  for (const w of ['صواني', 'صينية', 'صينيتين', 'مباخر', 'مبخرة', 'مبخرتين',
    'شموع', 'شمعة', 'شمعتين', 'فوانيس', 'فانوس', 'فانوسين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية صواني تسعة',
    'جودي محمود جابت في هندسة الإنتاج الداجن 8 صواني 9',
    'جودي محمود جابت 8 مباخر 9 في هندسة الإنتاج الداجن',
    'جودي محمود جابت في اللغة المقدونية الحديثة 8 شموع 9',
    'جودي محمود جابت في علم الزواحف البرية 8 فوانيس 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['صواني', 'صينية', 'مباخر', 'مبخرة', 'شموع', 'فوانيس', 'فانوس'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة صواني عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة صواني عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مباخر اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شموع عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فوانيس عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فازات 9')), grade('l5', 's1', 8)); // R144 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أواني 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 خزفيات 9')), grade('l5', 's1', 8)); // R144 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كريستالات 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لوحات 9')), grade('l5', 's1', 8)); // R144 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فازات عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok صواني/مباخر/شموع/فوانيس/حصة تسعة صواني عشرة');

// 3) Stop وقف الأعمال تمانية وعشرين سنة/إيقاف التنفيذ تمانية وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تمانية وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تمانية وعشرين سنة', hF],
    ['وقف الأعمال تمانية وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تمانية وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تمانية وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تمانية وعشرين سنة', hF],
    ['من فضلك وقف الأعمال تمانية وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تمانية وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تمانية وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تمانية وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تمانية وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تمانية وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تمانية وعشرين سنة', []],
    ['وقف الأعمال تمانية وعشرين سنة', []],
    ['إيقاف التنفيذ تمانية وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال تمانية وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تمانية وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تمانية وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تمانية وعشرين سنين', hF],
    ['إيقاف التنفيذ تمانية وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تمانية وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تمانية وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تمان وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثمانية وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تمان وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تمانية وعشرون سنة', hF],
    ['وقف الأعمال تمان وعشرين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال سبعة وعشرين سنة', 'وقف الأعمال سبعة وعشرين سنة']) { // R144 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال تمانية وعشرين سنة/إيقاف التنفيذ تمانية وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الحواري كلها (+ أنشطة الحوار)
{
  for (const q of ['هي سلمت أنشطة المعسكر الحواري كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الحواري كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الحواري كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر الحوار كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم الحوار كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الحوارية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الحوارية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة الحوار كلها النهاردة يا بودي',
    'هي قدمت أنشطة الحوار كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الحواري النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الحواري كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الحوارية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر التخاطبي كلها النهاردة يا بودي', // R144 neighbour
    'هي سلمت الأنشطة التخاطبية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الحواري كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الحواري كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الحوارية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الحواري كلها');

// 5) Subjects هندسة الإنتاج الداجن/اللغة الألبانية/المقدونية/الصربية الحديثة/علم الزواحف البرية (الألبانية neighbour worked)
{
  for (const kind of ['هندسة الإنتاج الداجن', 'هندسة الإنتاج الداجن الحديثة',
    'الإنتاج الداجن', 'اللغة المقدونية الحديثة', 'الصربية الحديثة',
    'اللغة الكرواتية الحديثة', 'الكرواتية الحديثة', 'اللغة الألبانية الحديثة',
    'الألبانية الحديثة', 'علم الزواحف البرية', 'الزواحف البرية',
    'اللغة الصربية', 'اللغة الكرواتية', 'اللغة الألبانية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الداجن 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة المقدونية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الزواحف البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الثروة الداجنة 9')), grade('l5', 's1', 9)); // R144 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الألبانية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الصربية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الحشرات البرية 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الإنتاج الداجن/اللغة المقدونية الحديثة/علم الزواحف البرية');

// 6) Future عندها معسكر حواري شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر حواري شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الحواري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر الحوار الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم حواري شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحواري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم الحوار الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحواري الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الحواري الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم الحوار الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم حواري شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر حواري شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر تخاطبي شتوي الجاي', hF, 'lf1'], // R144 neighbour
    ['هي عندها معسكر تخاطبي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم حواري شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر حواري شتوي الجاي');

// 7) Last money آخر مبلغ اتأكد لي منها / آخر تأكيد منها
// (اتاعتمد/اعتماد neighbours already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتأكد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأكيد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأكد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تأكيد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأكد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأكيد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتأكد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتأكد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتأكد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتأكدت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأكدي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر اعتماد منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R144 neighbour
    ['آخر مبلغ اتاعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R144 neighbour
    ['آخر اعتمادات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأكيدات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتأكد لي منها بالظبط/تأكيد منها يا بودي');

// 8) Compound ستة وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة ستة وستين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين بالليل', '06:50', []],
    ['حصة ليها بكرة ستة وستين وخمسين بالليل', '06:50', hF],
    ['ضيف حصة ليها بكرة ستة وستين وخمسين بالليل', '06:50', hF],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين الصبح', '06:50', []],
    ['حصة ليها بكرة ستة وستين وخمسين الصبح', '06:50', hF],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين المغرب', '06:50', []],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين العشا', '06:50', []],
    ['حصة ليها بكرة ستة وستين وخمسين المغرب', '06:50', hF],
    ['حصة لجودي محمود بكرة ستة وستين إلا خمسين بالليل', '05:10', []],
    ['حصة ليها بكرة ستة وستين إلا خمسين بالليل', '05:10', hF],
    ['حصة لجودي محمود بكرة الساعة ستة وستين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين ظهراً', '18:50', []],
    ['حصة ليها بكرة ستة وستين وخمسين ظهراً', '18:50', hF],
    ['حصة لجودي محمود بكرة ستة وستين إلا خمسين ظهراً', '17:10', []],
    ['حصة ليها بكرة ستة وستين إلا خمسين ظهراً', '17:10', hF],
    ['حصة لجودي محمود بكرة ستة وستون وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين بالليل', '05:50', []], // R144 neighbour
    ['حصة ليها بكرة خمسة وستين وخمسين ظهراً', '17:50', hF],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين بالليل', '05:50', []], // R144 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة ستة وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم الأمين/المرافق المقيم/المعاون الخاص fresh;
// الخادم المقيم/المرافق الخاص/المعاون الشخصي R144 neighbours)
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
    { status: 'وصول الخادم الأمين اتقفل نهائيا' },
    { status: 'وصول الخادم الأمين اتقفل' },
    { status: 'وصول_الخادم_الأمين_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الأمين_اتقفل' },
    { status: 'وصول خادم أمين اتقفل نهائيا' },
    { status: 'وصول_خادم_أمين_اتقفل' },
    { status: 'وصول المرافق المقيم اتقفل نهائيا' },
    { status: 'وصول المرافق المقيم اتقفل' },
    { status: 'وصول_المرافق_المقيم_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_المقيم_اتقفل' },
    { status: 'وصول مرافق مقيم اتقفل نهائيا' },
    { status: 'وصول_مرافق_مقيم_اتقفل' },
    { status: 'وصول المعاون الخاص اتقفل نهائيا' },
    { status: 'وصول المعاون الخاص اتقفل' },
    { status: 'وصول_المعاون_الخاص_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الخاص_اتقفل' },
    { status: 'وصول معاون خاص اتقفل نهائيا' },
    { status: 'وصول_معاون_خاص_اتقفل' },
    { status: 'وصول الخادم المقيم اتقفل نهائيا' }, // R144 neighbour
    { status: 'وصول_المرافق_الشخصي_اتقفل_نهائيا' },
    { status: 'وصول المعاون الشخصي اتقفل نهائيا' }, // R144 neighbour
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
console.log('ok portal وصول الخادم الأمين/المرافق المقيم/المعاون الخاص اتقفل نهائيا');
console.log('review23Round145Boody20261221: all passed');
