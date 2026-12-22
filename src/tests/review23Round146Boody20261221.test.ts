/**
 * Review23 ROUND146 — Boody/students/portal. NEW only,
 * deduped vs R144+R145 (checklist). Probe-verified before
 * fix: camp النقاش/النقاشي NULL, أنشطة النقاش/الأنشطة
 * النقاشية NULL; أطباق/صحون/أكواب/ملاعق PAYMENT;
 * تسعة وعشرين سنة NULL both branches; أنشطة المعسكر
 * النقاشي كلها NULL; هندسة الإنتاج السمكي/اللغة
 * السلوفينية/البوسنية الحديثة/علم الثدييات البرية PAYMENT
 * (اللغة المقدونية الحديثة already grade, neighbour);
 * معسكر نقاشي شتوي الجاي NULL; اتأكد/تأكيد already
 * worked (neighbours), آخر اتحقق/تحقق منها NULL fresh;
 * سبعة وستين وخمسين NULL/clarify; knecht الخادم الوفي/
 * المرافق الأمين/المعاون المقيم gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round146Boody20261221.test.ts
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


// 1) Exception معسكر النقاش الشتوي/المعسكر النقاشي الشتوي + أنشطة النقاش/الأنشطة النقاشية
{
  for (const q of ['شاركوا في معسكر النقاش الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر النقاش الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر النقاشي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر نقاشي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم النقاش الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم النقاشي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم نقاشي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر النقاش الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم النقاشي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الحواري الشتوي ما عدا عمر إيهاب', // R145 neighbour
    'حضروا المخيم الحواري الشتوي ما عدا عمر إيهاب']) // R145 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر النقاش الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم النقاشي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر النقاش الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر نقاشي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم النقاش الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر النقاشي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم النقاشي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر النقاش الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الحواري الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة النقاش ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة النقاش ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة النقاشية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة النقاشية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحوارية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة النقاش غير عمر إيهاب',
    'محدش قدم أنشطة النقاش غير عمر إيهاب',
    'محدش سلم الأنشطة النقاشية غير عمر إيهاب',
    'محدش قدم الأنشطة النقاشية غير عمر إيهاب',
    'محدش سلم الأنشطة الحوارية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر النقاش الشتوي');

// 2) Corrections أطباق/صحون/أكواب/ملاعق
{
  for (const w of ['أطباق', 'طبق', 'طبقين', 'صحون', 'صحن', 'صحنين',
    'أكواب', 'كوب', 'كوبين', 'ملاعق', 'ملعقة', 'ملعقتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية أطباق تسعة',
    'جودي محمود جابت في هندسة الإنتاج السمكي 8 أطباق 9',
    'جودي محمود جابت 8 صحون 9 في هندسة الإنتاج السمكي',
    'جودي محمود جابت في اللغة السلوفينية الحديثة 8 أكواب 9',
    'جودي محمود جابت في علم الثدييات البرية 8 ملاعق 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['أطباق', 'طبق', 'صحون', 'صحن', 'أكواب', 'ملاعق', 'ملعقة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة أطباق عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أطباق عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة صحون اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أكواب عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ملاعق عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 صواني 9')), grade('l5', 's1', 8)); // R145 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مباخر 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شموع 9')), grade('l5', 's1', 8)); // R145 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فوانيس 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فازات 9')), grade('l5', 's1', 8)); // R145 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة صواني عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok أطباق/صحون/أكواب/ملاعق/حصة تسعة أطباق عشرة');

// 3) Stop وقف الأعمال تسعة وعشرين سنة/إيقاف التنفيذ تسعة وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسعة وعشرين سنة', hF],
    ['وقف الأعمال تسعة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تسعة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسعة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تسعة وعشرين سنة', hF],
    ['من فضلك وقف الأعمال تسعة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسعة وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تسعة وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تسعة وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تسعة وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تسعة وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تسعة وعشرين سنة', []],
    ['وقف الأعمال تسعة وعشرين سنة', []],
    ['إيقاف التنفيذ تسعة وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال تسعة وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تسعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تسعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وعشرين سنين', hF],
    ['إيقاف التنفيذ تسعة وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسعة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسع وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسع وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وعشرون سنة', hF],
    ['وقف الأعمال تسع وعشرين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تمانية وعشرين سنة', 'وقف الأعمال تمانية وعشرين سنة']) { // R145 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال تسعة وعشرين سنة/إيقاف التنفيذ تسعة وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر النقاشي كلها (+ أنشطة النقاش)
{
  for (const q of ['هي سلمت أنشطة المعسكر النقاشي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر النقاشي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم النقاشي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر النقاش كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم النقاش كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة النقاشية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة النقاشية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة النقاش كلها النهاردة يا بودي',
    'هي قدمت أنشطة النقاش كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر النقاشي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر النقاشي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة النقاشية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الحواري كلها النهاردة يا بودي', // R145 neighbour
    'هي سلمت الأنشطة الحوارية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر النقاشي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر النقاشي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة النقاشية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر النقاشي كلها');

// 5) Subjects هندسة الإنتاج السمكي/اللغة السلوفينية/البوسنية الحديثة/علم الثدييات البرية (المقدونية/الصربية neighbours worked)
{
  for (const kind of ['هندسة الإنتاج السمكي', 'هندسة الإنتاج السمكي الحديثة',
    'الإنتاج السمكي', 'اللغة السلوفينية الحديثة', 'البوسنية الحديثة',
    'اللغة البوسنية الحديثة', 'الصربية الحديثة', 'اللغة المقدونية الحديثة',
    'المقدونية الحديثة', 'علم الثدييات البرية', 'الثدييات البرية',
    'اللغة البوسنية', 'اللغة الصربية', 'اللغة المقدونية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج السمكي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة السلوفينية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثدييات البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الداجن 9')), grade('l5', 's1', 9)); // R145 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المقدونية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة البوسنية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الزواحف البرية 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الإنتاج السمكي/اللغة السلوفينية الحديثة/علم الثدييات البرية');

// 6) Future عندها معسكر نقاشي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر نقاشي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر النقاشي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر النقاش الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم نقاشي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم النقاشي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم النقاش الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم النقاشي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر النقاشي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم النقاش الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم نقاشي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر نقاشي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر حواري شتوي الجاي', hF, 'lf1'], // R145 neighbour
    ['هي عندها معسكر حواري شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم نقاشي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر نقاشي شتوي الجاي');

// 7) Last money آخر مبلغ اتحقق لي منها / آخر تحقق منها
// (اتأكد/اعتماد neighbours already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتحقق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحقق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحقق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تحقق منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحقق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحقق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحقق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحقق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحقق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحققت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحققي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأكد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر تأكيد منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R145 neighbour
    ['آخر مبلغ اتأكد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R145 neighbour
    ['آخر تأكيدات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأكد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحققات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتحقق لي منها بالظبط/تحقق منها يا بودي');

// 8) Compound سبعة وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة سبعة وستين وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين بالليل', '07:50', []],
    ['حصة ليها بكرة سبعة وستين وخمسين بالليل', '07:50', hF],
    ['ضيف حصة ليها بكرة سبعة وستين وخمسين بالليل', '07:50', hF],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين الصبح', '07:50', []],
    ['حصة ليها بكرة سبعة وستين وخمسين الصبح', '07:50', hF],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين المغرب', '07:50', []],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين العشا', '07:50', []],
    ['حصة ليها بكرة سبعة وستين وخمسين المغرب', '07:50', hF],
    ['حصة لجودي محمود بكرة سبعة وستين إلا خمسين بالليل', '06:10', []],
    ['حصة ليها بكرة سبعة وستين إلا خمسين بالليل', '06:10', hF],
    ['حصة لجودي محمود بكرة الساعة سبعة وستين وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين ظهراً', '19:50', []],
    ['حصة ليها بكرة سبعة وستين وخمسين ظهراً', '19:50', hF],
    ['حصة لجودي محمود بكرة سبعة وستين إلا خمسين ظهراً', '18:10', []],
    ['حصة ليها بكرة سبعة وستين إلا خمسين ظهراً', '18:10', hF],
    ['حصة لجودي محمود بكرة سبعة وستون وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين بالليل', '06:50', []], // R145 neighbour
    ['حصة ليها بكرة ستة وستين وخمسين ظهراً', '18:50', hF],
    ['حصة لجودي محمود بكرة ستة وستين وخمسين بالليل', '06:50', []], // R145 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة سبعة وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم الوفي/المرافق الأمين/المعاون المقيم fresh;
// الخادم الأمين/المرافق المقيم/المعاون الخاص R145 neighbours)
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
    { status: 'وصول الخادم الوفي اتقفل نهائيا' },
    { status: 'وصول الخادم الوفي اتقفل' },
    { status: 'وصول_الخادم_الوفي_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الوفي_اتقفل' },
    { status: 'وصول خادم وفي اتقفل نهائيا' },
    { status: 'وصول_خادم_وفي_اتقفل' },
    { status: 'وصول المرافق الأمين اتقفل نهائيا' },
    { status: 'وصول المرافق الأمين اتقفل' },
    { status: 'وصول_المرافق_الأمين_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الأمين_اتقفل' },
    { status: 'وصول مرافق أمين اتقفل نهائيا' },
    { status: 'وصول_مرافق_أمين_اتقفل' },
    { status: 'وصول المعاون المقيم اتقفل نهائيا' },
    { status: 'وصول المعاون المقيم اتقفل' },
    { status: 'وصول_المعاون_المقيم_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_المقيم_اتقفل' },
    { status: 'وصول معاون مقيم اتقفل نهائيا' },
    { status: 'وصول_معاون_مقيم_اتقفل' },
    { status: 'وصول الخادم الأمين اتقفل نهائيا' }, // R145 neighbour
    { status: 'وصول_المرافق_الشخصي_اتقفل_نهائيا' },
    { status: 'وصول المعاون الخاص اتقفل نهائيا' }, // R145 neighbour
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
console.log('ok portal وصول الخادم الوفي/المرافق الأمين/المعاون المقيم اتقفل نهائيا');
console.log('review23Round146Boody20261221: all passed');
