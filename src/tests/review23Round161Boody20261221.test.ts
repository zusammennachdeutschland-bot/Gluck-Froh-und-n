/**
 * Review23 ROUND161 — Boody/students/portal. NEW only,
 * deduped vs R159+R160 (checklist thru R160). Probe-verified before
 * fix: camp تقليدي/المعسكر التقليدي الشتوي NULL, أنشطة المعسكر
 * التقليدي/الأنشطة التقليدية NULL; طناجر/طنجرة/طنجرتين +
 * قدور/قدر/قدرين PAYMENT fresh (برادات/غلايات R160 neighbours,
 * مناشف/فوط already grade); أربعة وأربعين سنة NULL both branches;
 * أنشطة المعسكر التقليدي كلها NULL; هندسة الإنتاج النسيجي/اللغة
 * التترية الحديثة/الكردية الحديثة bare/علم الثعالب البرية PAYMENT
 * (الإلكتروني/الأفارية + النمور R160 neighbours, الكيميائي/الغذائي/
 * المعدني + الأمازيغية/السواحيلية + الذئاب already grade);
 * معسكر تقليدي شتوي الجاي NULL; آخر مبلغ اتهبد/آخر هبد منها NULL
 * fresh (رزع R160 neighbour, اتشال already worked);
 * اتنين وثمانين وخمسين NULL/clarify; knecht المعاون المهذب
 * gone=false all four places (الوديع R160 neighbour;
 * الكريم/الصادق/المخلص/النبيل/الوفي already gone).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round161Boody20261221.test.ts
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

// 1) Exception معسكر تقليدي شتوي/المعسكر التقليدي الشتوي + أنشطة تقليدية/الأنشطة التقليدية
{
  for (const q of ['شاركوا في معسكر تقليدي شتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر تقليدي شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التقليدي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تقليدي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تقليدي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التقليدي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تقليدي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر تقليدي شتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التقليدي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر العصري الشتوي ما عدا عمر إيهاب', // R160 neighbour
    'شاركوا في المعسكر الحديث الشتوي ما عدا عمر إيهاب', // R159 neighbour
    'شاركوا في المعسكر المغامراتي الشتوي ما عدا عمر إيهاب', // R158 neighbour
    'حضروا المخيم الخيالي الشتوي ما عدا عمر إيهاب']) // R158 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر تقليدي شتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التقليدي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر تقليدي شتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تقليدي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم تقليدي شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التقليدي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التقليدي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر تقليدي شتوي غير عمر إيهاب',
    'محدش شارك في المعسكر المغامراتي الشتوي غير عمر إيهاب']) // R158 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة تقليدية ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة تقليدية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التقليدية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التقليدية ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر التقليدي ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم التقليدي ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المغامراتية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحديثة ما عدا عمر إيهاب', // R159 neighbour
    'كلهم سلموا الأنشطة العصرية ما عدا عمر إيهاب', // R160 neighbour
    'كلهم سلموا الأنشطة الجديدة ما عدا عمر إيهاب']) // R158 neighbours
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة تقليدية غير عمر إيهاب',
    'محدش قدم أنشطة تقليدية غير عمر إيهاب',
    'محدش سلم الأنشطة التقليدية غير عمر إيهاب',
    'محدش قدم الأنشطة التقليدية غير عمر إيهاب',
    'محدش سلم أنشطة المعسكر التقليدي غير عمر إيهاب',
    'محدش قدم أنشطة المخيم التقليدي غير عمر إيهاب',
    'محدش سلم الأنشطة المغامراتية غير عمر إيهاب']) // R158 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر تقليدي شتوي');

// 2) Corrections طناجر/طنجرة/طنجرتين + قدور/قدر/قدرين (probed PAYMENT fresh); دواليب/دولاب/لمبات/لمبة R158 neighbours
{
  for (const w of ['طناجر', 'طنجرة', 'طنجرتين', 'طناجر',
    'قدر', 'قدرين', 'قدور', 'قدر', 'قدرين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية طناجر تسعة',
    'جودي محمود جابت في هندسة الإنتاج النسيجي 8 طناجر 9',
    'جودي محمود جابت 8 طنجرة 9 في هندسة الإنتاج النسيجي',
    'جودي محمود جابت في اللغة التترية الحديثة 8 قدر 9',
    'جودي محمود جابت في علم الثعالب البرية 8 قدور 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['طناجر', 'طنجرة', 'طنجرة', 'قدر', 'قدور', 'قدر', 'قدرين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة طناجر عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة طناجر عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة طنجرة اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قدر عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قدور عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دواليب 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دولاب 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبات 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبة 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفاتيح 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أكواب 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كوب 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كوبايات 9')), grade('l5', 's1', 8)); // R159 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كاسات 9')), grade('l5', 's1', 8)); // R159 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 برادات 9')), grade('l5', 's1', 8)); // R160 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 غلايات 9')), grade('l5', 's1', 8)); // R160 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أباريق 9')), grade('l5', 's1', 8)); // probed already-grade neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 إبريق 9')), grade('l5', 's1', 8)); // probed already-grade neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 برطمانات 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 زجاجات 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دواليب عشرة بالليل')), add('2026-12-19', '22:00')); // R158 neighbour
}
console.log('ok طناجر/طنجرة/قدر/قدور/حصة تسعة طناجر عشرة');

// 3) Stop وقف الأعمال أربعة وأربعين سنة/إيقاف التنفيذ أربعة وأربعين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وأربعين سنة', hF],
    ['وقف الأعمال أربعة وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أربعة وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعة وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعة وأربعين سنة', hF],
    ['من فضلك وقف الأعمال أربعة وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعة وأربعين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعة وأربعين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعة وأربعين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعة وأربعين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال أربعة وأربعين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال أربعة وأربعين سنة', []],
    ['وقف الأعمال أربعة وأربعين سنة', []],
    ['إيقاف التنفيذ أربعة وأربعين سنة', []],
    ['امسح جودي محمود وقف الأعمال أربعة وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ أربعة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال أربعة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعين سنين', hF],
    ['إيقاف التنفيذ أربعة وأربعين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة واربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة واربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة واربعون سنة', hF],
    ['وقف الأعمال أربعة واربعين سنة', []],
    ['وقف الأعمال أربعة وأربعين سنة', []],
    ['إيقاف التنفيذ أربعة وأربعين سنة', []],
    ['وقف الأعمال أربع وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعين سنة', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وأربعين سنة', 'وقف الأعمال تلاتة وأربعين سنة', // R160 neighbour
    'قبضت منها 1200 جنيه وقف الأعمال اتنين وأربعين سنة', 'وقف الأعمال اتنين وأربعين سنة', // R159 neighbour
    'قبضت منها 1200 جنيه وقف الأعمال واحد وأربعين سنة', 'وقف الأعمال واحد وأربعين سنة']) { // R158 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال أربعة وأربعين سنة/إيقاف التنفيذ أربعة وأربعين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر التقليدي كلها (+ أنشطة تقليدية)
{
  for (const q of ['هي سلمت أنشطة المعسكر التقليدي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر التقليدي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم التقليدي كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر التقليدي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم التقليدي كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التقليدية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التقليدية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة تقليدية كلها النهاردة يا بودي',
    'هي قدمت أنشطة تقليدية كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر التقليدي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر التقليدي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التقليدية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر العصري كلها النهاردة يا بودي', // R160 neighbour
    'هي سلمت أنشطة المعسكر الحديث كلها النهاردة يا بودي', // R159 neighbour
    'هي سلمت أنشطة المعسكر المغامراتي كلها النهاردة يا بودي', // R158 neighbour
    'هي سلمت الأنشطة المغامراتية كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر الجديد كلها النهاردة يا بودي']) // R158 neighbours
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر التقليدي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر التقليدي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التقليدية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر التقليدي كلها');

// 5) Subjects هندسة الإنتاج النسيجي/اللغة التترية الحديثة/علم الثعالب البرية
// (الإلكتروني/الأفارية/النمور R160 neighbours; التترية+الكردية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج النسيجي', 'هندسة الإنتاج النسيجي الحديثة',
    'الإنتاج النسيجي', 'اللغة التترية الحديثة', 'التترية الحديثة',
    'اللغة التترية', 'اللغة الكردية الحديثة', 'الكردية الحديثة',
    'اللغة الكردية', 'هندسة الإنتاج الميكانيكي', 'اللغة الأويغورية الحديثة',
    'الأويغورية الحديثة', 'علم الثعالب البرية', 'الثعالب البرية',
    'علم الغزلان البرية', 'اللغة الأويغورية الحديثة', 'علم الثعالب',
    'هندسة الإنتاج الزراعي', 'هندسة الإنتاج الحيواني', 'الإنتاج الزراعي']) { // last 3 held neighbours
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج النسيجي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التترية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثعالب البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الإلكتروني 9')), grade('l5', 's1', 9)); // R160 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأفارية الحديثة 9')), grade('l5', 's1', 9)); // R160 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النمور البرية 9')), grade('l5', 's1', 9)); // R160 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الميكانيكي 9')), grade('l5', 's1', 9)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأويغورية الحديثة 9')), grade('l5', 's1', 9)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثعالب 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الكردية الحديثة 9')), grade('l5', 's1', 9)); // kin, probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في الكردية الحديثة 9')), grade('l5', 's1', 9)); // kin, probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الغزلان البرية 9')), grade('l5', 's1', 9)); // R158 neighbour
}
console.log('ok هندسة الإنتاج النسيجي/اللغة التترية الحديثة/علم الثعالب البرية');

// 6) Future عندها معسكر تقليدي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تقليدي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التقليدي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تقليدي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تقليدي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التقليدي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تقليدي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التقليدي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التقليدي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تقليدي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تقليدي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تقليدي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر عصري شتوي الجاي', hF, 'lf1'], // R160 neighbour
    ['هي عندها معسكر حديث شتوي الجاي', hF, 'lf1'], // R159 neighbour
    ['هي عندها معسكر مغامراتي شتوي الجاي', hF, 'lf1'], // R158 neighbour
    ['هي عندها المعسكر المغامراتي الشتوي الجاي', hF, 'lf1'], // R158 neighbour
    ['هي عندها معسكر جديد شتوي الجاي', hF, 'lf1'], // R158 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تقليدي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تقليدي شتوي الجاي');

// 7) Last money آخر مبلغ اتهبد لي منها / آخر هبد منها NULL fresh
// (رزع R160 + لطش R159 neighbours; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتهبد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر هبد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتهبد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر هبد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتهبد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر هبد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتهبد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتهبد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتهبد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتهبدت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتهبدي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اترزع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R160 neighbour
    ['آخر رزع منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R160 neighbour
    ['آخر مبلغ اتلطش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R159 neighbour
    ['آخر لطش منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R159 neighbour
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر هبدات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر هبد اتهبد لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر هبدة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر هبد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر هبد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر دقات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتخبط لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر خبط منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتهبد لي منها بالظبط/هبد منها يا بودي');

// 8) Compound اتنين وثمانين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتنين وثمانين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين بالليل', '10:50', []],
    ['حصة ليها بكرة اتنين وثمانين وخمسين بالليل', '10:50', hF],
    ['ضيف حصة ليها بكرة اتنين وثمانين وخمسين بالليل', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة اتنين وثمانين وخمسين الصبح', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين المغرب', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين العشا', '10:50', []],
    ['حصة ليها بكرة اتنين وثمانين وخمسين المغرب', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وثمانين إلا خمسين بالليل', '09:10', []],
    ['حصة ليها بكرة اتنين وثمانين إلا خمسين بالليل', '09:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتنين وثمانين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين ظهراً', '10:50', []],
    ['حصة ليها بكرة اتنين وثمانين وخمسين ظهراً', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وثمانين إلا خمسين ظهراً', '09:10', []],
    ['حصة ليها بكرة اتنين وثمانين إلا خمسين ظهراً', '09:10', hF],
    ['حصة لجودي محمود بكرة اتنين وثمانون وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة واحد وثمانين وخمسين بالليل', '09:50', []], // R160 neighbour
    ['حصة ليها بكرة واحد وثمانين وخمسين ظهراً', '09:50', hF], // R160 neighbour
    ['حصة لجودي محمود بكرة عشرة وثمانين وخمسين بالليل', '08:50', []], // R159 neighbour
    ['حصة ليها بكرة عشرة وثمانين وخمسين ظهراً', '08:50', hF], // R159 neighbour
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين بالليل', '07:50', []], // R158 neighbour
    ['حصة ليها بكرة تسعة وسبعين وخمسين ظهراً', '07:50', hF], // R158 neighbour
    ['حصة لجودي محمود بكرة تسعة وسبعين إلا خمسين بالليل', '06:10', []], // R158 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة اتنين وثمانين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الوديع already worked all four
// places R160 neighbour; fresh الخادم/المرافق/المعاون المهذب gone=false)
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
    { status: 'وصول المعاون الودود اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول المعاون الودود اتقفل' },
    { status: 'وصول_المعاون_الودود_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الودود_اتقفل' },
    { status: 'وصول معاون مهذب اتقفل نهائيا' },
    { status: 'وصول_معاون_مهذب_اتقفل' },
    { status: 'وصول الخادم المهذب اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم المهذب اتقفل' },
    { status: 'وصول_الخادم_المهذب_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_المهذب_اتقفل' },
    { status: 'وصول خادم مهذب اتقفل نهائيا' },
    { status: 'وصول_خادم_مهذب_اتقفل' },
    { status: 'وصول المرافق المهذب اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق المهذب اتقفل' },
    { status: 'وصول_المرافق_المهذب_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_المهذب_اتقفل' },
    { status: 'وصول مرافق مهذب اتقفل نهائيا' },
    { status: 'وصول_مرافق_مهذب_اتقفل' },
    { status: 'وصول المعاون المهذب اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون المهذب اتقفل' },
    { status: 'وصول_المعاون_المهذب_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_المهذب_اتقفل' },
    { status: 'وصول معاون مهذب اتقفل نهائيا' },
    { status: 'وصول_معاون_مهذب_اتقفل' },
    { status: 'وصول المعاون الوديع اتقفل نهائيا' }, // R160 neighbour
    { status: 'وصول_الخادم_الوديع_اتقفل_نهائيا' }, // R160 neighbour
    { status: 'وصول المرافق الوديع اتقفل نهائيا' }, // R160 neighbour
    { status: 'وصول المعاون الرقيق اتقفل نهائيا' }, // R159 neighbour
    { status: 'وصول_الخادم_الرقيق_اتقفل_نهائيا' }, // R159 neighbour
    { status: 'وصول المرافق الرقيق اتقفل نهائيا' }, // R159 neighbour
    { status: 'وصول المعاون اللطيف اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول_الخادم_اللطيف_اتقفل_نهائيا' }, // R158 neighbour
    { status: 'وصول المرافق اللطيف اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول المعاون الحنون اتقفل نهائيا' }, // R157 neighbour
    { status: 'وصول_الخادم_الحنون_اتقفل_نهائيا' }, // R158 neighbour
    { status: 'وصول المرافق الحنون اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول_الخادم_الطيب_اتقفل_نهائيا' }, // R158 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R158 neighbour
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
console.log('ok portal وصول المعاون الرقيق/الخادم المهذب/المرافق المهذب/المعاون المهذب اتقفل نهائيا');
console.log('review23Round161Boody20261221: all passed');
