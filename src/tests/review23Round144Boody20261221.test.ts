/**
 * Review23 ROUND144 — Boody/students/portal. NEW only,
 * deduped vs R142+R143 (checklist). Probe-verified before
 * fix: camp التخاطب/التخاطبي NULL, أنشطة التخاطب/الأنشطة
 * التخاطبية NULL; فازات/أواني/خزفيات/كريستالات PAYMENT;
 * سبعة وعشرين سنة NULL both branches; أنشطة المعسكر
 * التخاطبي كلها NULL; هندسة الثروة الداجنة/اللغة
 * الرومانية/البلغارية الحديثة/علم الحشرات البرية PAYMENT
 * (اللغة المجرية الحديثة already grade, neighbour);
 * معسكر تخاطبي شتوي الجاي NULL; اتعتمد/اعتمادات already
 * worked (neighbours), آخر اتاعتمد/اعتماد منها NULL fresh;
 * خمسة وستين وخمسين NULL/clarify; knecht الخادم المقيم/
 * المرافق الخاص/المعاون الشخصي gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round144Boody20261221.test.ts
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


// 1) Exception معسكر التخاطب الشتوي/المعسكر التخاطبي الشتوي + أنشطة التخاطب/الأنشطة التخاطبية
{
  for (const q of ['شاركوا في معسكر التخاطب الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر التخاطب الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التخاطبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تخاطبي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم التخاطب الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التخاطبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تخاطبي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر التخاطب الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التخاطبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التواصلي الشتوي ما عدا عمر إيهاب', // R143 neighbour
    'حضروا المخيم التواصلي الشتوي ما عدا عمر إيهاب']) // R143 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر التخاطب الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التخاطبي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر التخاطب الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تخاطبي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم التخاطب الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التخاطبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التخاطبي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر التخاطب الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التواصلي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة التخاطب ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة التخاطب ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التخاطبية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التخاطبية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التواصلية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة التخاطب غير عمر إيهاب',
    'محدش قدم أنشطة التخاطب غير عمر إيهاب',
    'محدش سلم الأنشطة التخاطبية غير عمر إيهاب',
    'محدش قدم الأنشطة التخاطبية غير عمر إيهاب',
    'محدش سلم الأنشطة التواصلية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر التخاطب الشتوي');

// 2) Corrections فازات/أواني/خزفيات/كريستالات
{
  for (const w of ['فازات', 'فازة', 'فازتين', 'أواني', 'إناء', 'إناءين',
    'خزفيات', 'خزفية', 'خزفيتين', 'كريستالات', 'كريستالة', 'كريستالتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية فازات تسعة',
    'جودي محمود جابت في هندسة الثروة الداجنة 8 فازات 9',
    'جودي محمود جابت 8 أواني 9 في هندسة الثروة الداجنة',
    'جودي محمود جابت في اللغة الرومانية الحديثة 8 خزفيات 9',
    'جودي محمود جابت في علم الحشرات البرية 8 كريستالات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['فازات', 'فازة', 'أواني', 'إناء', 'خزفيات', 'كريستالات', 'كريستالة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة فازات عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فازات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة أواني اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خزفيات عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كريستالات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 براويز 9')), grade('l5', 's1', 8)); // R143 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تماثيل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شمعدانات 9')), grade('l5', 's1', 8)); // R143 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مزهريات 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لوحات 9')), grade('l5', 's1', 8)); // R143 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة براويز عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok فازات/أواني/خزفيات/كريستالات/حصة تسعة فازات عشرة');

// 3) Stop وقف الأعمال سبعة وعشرين سنة/إيقاف التنفيذ سبعة وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وعشرين سنة', hF],
    ['وقف الأعمال سبعة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبعة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعة وعشرين سنة', hF],
    ['من فضلك وقف الأعمال سبعة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعة وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعة وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعة وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعة وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سبعة وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سبعة وعشرين سنة', []],
    ['وقف الأعمال سبعة وعشرين سنة', []],
    ['إيقاف التنفيذ سبعة وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال سبعة وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سبعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سبعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وعشرين سنين', hF],
    ['إيقاف التنفيذ سبعة وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبع وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبع وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وعشرون سنة', hF],
    ['وقف الأعمال سبع وعشرين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال ستة وعشرين سنة', 'وقف الأعمال ستة وعشرين سنة']) { // R143 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال سبعة وعشرين سنة/إيقاف التنفيذ سبعة وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر التخاطبي كلها (+ أنشطة التخاطب)
{
  for (const q of ['هي سلمت أنشطة المعسكر التخاطبي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر التخاطبي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم التخاطبي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر التخاطب كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم التخاطب كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التخاطبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التخاطبية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة التخاطب كلها النهاردة يا بودي',
    'هي قدمت أنشطة التخاطب كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر التخاطبي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر التخاطبي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التخاطبية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر التواصلي كلها النهاردة يا بودي', // R143 neighbour
    'هي سلمت الأنشطة التواصلية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر التخاطبي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر التخاطبي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التخاطبية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر التخاطبي كلها');

// 5) Subjects هندسة الثروة الداجنة/اللغة المجرية/الرومانية/البلغارية الحديثة/علم الحشرات البرية (المجرية neighbour worked)
{
  for (const kind of ['هندسة الثروة الداجنة', 'هندسة الثروة الداجنة الحديثة',
    'الثروة الحيوانية', 'اللغة الرومانية الحديثة', 'البولندية الحديثة',
    'اللغة التشيكية الحديثة', 'التشيكية الحديثة', 'اللغة السلوفاكية الحديثة',
    'السلوفاكية الحديثة', 'علم الحشرات البرية', 'الطيور البرية',
    'اللغة البولندية', 'اللغة التشيكية', 'اللغة السلوفاكية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الثروة الداجنة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الرومانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الحشرات البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الثروة الحيوانية 9')), grade('l5', 's1', 9)); // R143 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المجرية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة البولندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطيور البرية 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الثروة الداجنة/اللغة الرومانية الحديثة/علم الحشرات البرية');

// 6) Future عندها معسكر تخاطبي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تخاطبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التخاطبي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر التخاطب الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تخاطبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التخاطبي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم التخاطب الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التخاطبي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التخاطبي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم التخاطب الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تخاطبي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تخاطبي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر تواصلي شتوي الجاي', hF, 'lf1'], // R143 neighbour
    ['هي عندها معسكر تواصلي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تخاطبي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تخاطبي شتوي الجاي');

// 7) Last money آخر مبلغ اتاعتمد لي منها / آخر اعتماد منها
// (اتعتمد/اعتمادات neighbours already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتاعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر اعتماد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتاعتمد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر اعتماد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتاعتمد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر اعتماد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتاعتمد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتاعتمد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتاعتمد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتاعتمدت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتاعتمدي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر اعتمادات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R143 neighbour
    ['آخر توثيق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتاعتمد لي منها بالظبط/اعتماد منها يا بودي');

// 8) Compound خمسة وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمسة وستين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين بالليل', '05:50', []],
    ['حصة ليها بكرة خمسة وستين وخمسين بالليل', '05:50', hF],
    ['ضيف حصة ليها بكرة خمسة وستين وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة خمسة وستين وخمسين الصبح', '05:50', hF],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين العشا', '05:50', []],
    ['حصة ليها بكرة خمسة وستين وخمسين المغرب', '05:50', hF],
    ['حصة لجودي محمود بكرة خمسة وستين إلا خمسين بالليل', '04:10', []],
    ['حصة ليها بكرة خمسة وستين إلا خمسين بالليل', '04:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمسة وستين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة خمسة وستين وخمسين ظهراً', '17:50', []],
    ['حصة ليها بكرة خمسة وستين وخمسين ظهراً', '17:50', hF],
    ['حصة لجودي محمود بكرة خمسة وستين إلا خمسين ظهراً', '16:10', []],
    ['حصة ليها بكرة خمسة وستين إلا خمسين ظهراً', '16:10', hF],
    ['حصة لجودي محمود بكرة خمسة وستون وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين بالليل', '04:50', []], // R143 neighbour
    ['حصة ليها بكرة أربعة وستين وخمسين ظهراً', '16:50', hF],
    ['حصة لجودي محمود بكرة أربعة وستين وخمسين بالليل', '04:50', []], // R143 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمسة وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم المقيم/المرافق الخاص/المعاون الشخصي fresh;
// الخادم الخاص/المرافق الشخصي/المعاون المنزلي R143 neighbours)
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
    { status: 'وصول الخادم المقيم اتقفل نهائيا' },
    { status: 'وصول الخادم المقيم اتقفل' },
    { status: 'وصول_الخادم_المقيم_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_المقيم_اتقفل' },
    { status: 'وصول خادم مقيم اتقفل نهائيا' },
    { status: 'وصول_خادم_مقيم_اتقفل' },
    { status: 'وصول المرافق الخاص اتقفل نهائيا' },
    { status: 'وصول المرافق الخاص اتقفل' },
    { status: 'وصول_المرافق_الخاص_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الخاص_اتقفل' },
    { status: 'وصول مرافق خاص اتقفل نهائيا' },
    { status: 'وصول_مرافق_خاص_اتقفل' },
    { status: 'وصول المعاون الشخصي اتقفل نهائيا' },
    { status: 'وصول المعاون الشخصي اتقفل' },
    { status: 'وصول_المعاون_الشخصي_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الشخصي_اتقفل' },
    { status: 'وصول معاون شخصي اتقفل نهائيا' },
    { status: 'وصول_معاون_شخصي_اتقفل' },
    { status: 'وصول الخادم الخاص اتقفل نهائيا' }, // R143 neighbour
    { status: 'وصول_المرافق_الشخصي_اتقفل_نهائيا' },
    { status: 'وصول المعاون المنزلي اتقفل نهائيا' }, // R143 neighbour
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
console.log('ok portal وصول الخادم المقيم/المرافق الخاص/المعاون الشخصي اتقفل نهائيا');
console.log('review23Round144Boody20261221: all passed');
