/**
 * Review23 ROUND150 — Boody/students/portal. NEW only,
 * deduped vs R148+R149 (checklist). Probe-verified before
 * fix: camp الإلقاء/الإلقائي NULL, أنشطة الإلقاء/الأنشطة
 * الإلقائية NULL; أغطية/بطانيات/وسائد/لحافات PAYMENT
 * (probed PAYMENT; أرائك R149 neighbour grade);
 * تلاتة وثلاثين سنة NULL both branches; أنشطة المعسكر
 * الإلقائي كلها NULL; هندسة الإنتاج الغذائي/اللغة
 * القيرغيزية الحديثة/علم النحل البري PAYMENT
 * (الجورجية already grade neighbour, swapped القيرغيزية fresh; علم النحل bare grade neighbour);
 * معسكر إلقائي شتوي الجاي NULL; آخر مبلغ اتحفر/آخر حفر منها NULL fresh
 * (فحص/تنقيب R149 neighbours, اتفحص/اتراجع already worked);
 * واحد وسبعين وخمسين NULL/clarify; knecht الخادم الشريف/
 * المرافق النبيل/المعاون الصادق gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round150Boody20261221.test.ts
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

// 1) Exception معسكر الإلقاء الشتوي/المعسكر الإلقائي الشتوي + أنشطة الإلقاء/الأنشطة الإلقائية
{
  for (const q of ['شاركوا في معسكر الإلقاء الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر الإلقاء الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الإلقائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر إلقائي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم الإلقاء الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإلقائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم إلقائي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر الإلقاء الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الإلقائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الخطابي الشتوي ما عدا عمر إيهاب', // R149 neighbour
    'حضروا المخيم الخطابي الشتوي ما عدا عمر إيهاب']) // R149 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر الإلقاء الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الإلقائي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر الإلقاء الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر إلقائي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم الإلقاء الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الإلقائي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الإلقائي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر الإلقاء الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الخطابي الشتوي غير عمر إيهاب']) // R149 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة الإلقاء ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة الإلقاء ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الإلقائية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإلقائية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الخطابية ما عدا عمر إيهاب']) // R149 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة الإلقاء غير عمر إيهاب',
    'محدش قدم أنشطة الإلقاء غير عمر إيهاب',
    'محدش سلم الأنشطة الإلقائية غير عمر إيهاب',
    'محدش قدم الأنشطة الإلقائية غير عمر إيهاب',
    'محدش سلم الأنشطة الخطابية غير عمر إيهاب']) // R149 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر الإلقاء الشتوي');

// 2) Corrections أغطية/بطانيات/وسائد/لحافات (ستائر already-working neighbour)
{
  for (const w of ['أغطية', 'غطاء', 'غطا', 'غطايين', 'بطانيات', 'بطانية', 'بطانيتين',
    'وسائد', 'وسادة', 'وسادتين', 'لحافات', 'لحاف', 'لحافين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية أغطية تسعة',
    'جودي محمود جابت في هندسة الإنتاج الغذائي 8 أغطية 9',
    'جودي محمود جابت 8 بطانيات 9 في هندسة الإنتاج الغذائي',
    'جودي محمود جابت في اللغة القيرغيزية الحديثة 8 وسائد 9',
    'جودي محمود جابت في علم النحل البري 8 لحافات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['أغطية', 'غطاء', 'بطانيات', 'بطانية', 'وسائد', 'لحافات', 'لحاف'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة أغطية عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أغطية عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة بطانيات اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة وسائد عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لحافات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أرائك 9')), grade('l5', 's1', 8)); // R149 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سراير 9')), grade('l5', 's1', 8)); // R149 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مراتب 9')), grade('l5', 's1', 8)); // R149 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مخدات 9')), grade('l5', 's1', 8)); // R149 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أرائك عشرة بالليل')), add('2026-12-19', '22:00')); // R149 neighbour
}
console.log('ok أغطية/بطانيات/وسائد/لحافات/حصة تسعة أغطية عشرة');

// 3) Stop وقف الأعمال تلاتة وثلاثين سنة/إيقاف التنفيذ تلاتة وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلاتة وثلاثين سنة', hF],
    ['وقف الأعمال تلاتة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تلاتة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلاتة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تلاتة وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال تلاتة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلاتة وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تلاتة وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلاتة وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلاتة وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تلاتة وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تلاتة وثلاثين سنة', []],
    ['وقف الأعمال تلاتة وثلاثين سنة', []],
    ['إيقاف التنفيذ تلاتة وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال تلاتة وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تلاتة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تلاتة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وثلاثين سنين', hF],
    ['إيقاف التنفيذ تلاتة وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلاتة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلاتة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثة وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاث وثلاثين سنة', hF],
    ['وقف الأعمال تلاتة وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال اتنين وثلاثين سنة', 'وقف الأعمال اتنين وثلاثين سنة']) { // R149 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال تلاتة وثلاثين سنة/إيقاف التنفيذ تلاتة وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الإلقائي كلها (+ أنشطة الإلقاء)
{
  for (const q of ['هي سلمت أنشطة المعسكر الإلقائي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الإلقائي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الإلقائي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر الإلقاء كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم الإلقاء كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإلقائية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإلقائية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة الإلقاء كلها النهاردة يا بودي',
    'هي قدمت أنشطة الإلقاء كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الإلقائي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الإلقائي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الإلقائية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الخطابي كلها النهاردة يا بودي', // R149 neighbour
    'هي سلمت الأنشطة الخطابية كلها النهاردة يا بودي']) // R149 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الإلقائي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الإلقائي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الإلقائية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الإلقائي كلها');

// 5) Subjects هندسة الإنتاج الغذائي/اللغة القيرغيزية الحديثة/علم النحل البري
// (الزراعي/الأذربيجانية/الفراشات R149 neighbours; الجورجية/علم النحل bare already worked)
{
  for (const kind of ['هندسة الإنتاج الغذائي', 'هندسة الإنتاج الغذائي الحديثة',
    'الإنتاج الغذائي', 'اللغة القيرغيزية الحديثة', 'القيرغيزية الحديثة',
    'اللغة القيرغيزية', 'هندسة الإنتاج الزراعي', 'اللغة الأذربيجانية الحديثة',
    'الأذربيجانية الحديثة', 'علم النحل البري', 'النحل البري',
    'علم الفراشات البرية', 'اللغة الجورجية الحديثة', 'علم النحل']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الغذائي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة القيرغيزية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النحل البري تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الزراعي 9')), grade('l5', 's1', 9)); // R149 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الجورجية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النحل 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الفراشات البرية 9')), grade('l5', 's1', 9)); // R149 neighbour
}
console.log('ok هندسة الإنتاج الغذائي/اللغة القيرغيزية الحديثة/علم النحل البري');

// 6) Future عندها معسكر إلقائي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر إلقائي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الإلقائي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر الإلقاء الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إلقائي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الإلقائي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم الإلقاء الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الإلقائي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الإلقائي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم الإلقاء الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم إلقائي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر إلقائي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر خطابي شتوي الجاي', hF, 'lf1'], // R149 neighbour
    ['هي عندها معسكر خطابي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم إلقائي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر إلقائي شتوي الجاي');

// 7) Last money آخر مبلغ اتحفر لي منها / آخر حفر منها NULL fresh
// (فحص/تنقيب R149 neighbours; اتفحص/اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتحفر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر حفر منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحفر لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر حفر منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحفر لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر حفر منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحفر لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحفر لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحفر لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحفرت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحفري منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R149 neighbour
    ['آخر تنقيب منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R149 neighbour
    ['آخر حفرات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر حفر اتحفر لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر حفرة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر فحص منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R149 neighbour
    ['آخر فحص منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر فحص منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر فحوص منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر فحوصات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفحص لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتحفر لي منها بالظبط/حفر منها يا بودي');

// 8) Compound واحد وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحد وسبعين وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين بالليل', '11:50', []],
    ['حصة ليها بكرة واحد وسبعين وخمسين بالليل', '11:50', hF],
    ['ضيف حصة ليها بكرة واحد وسبعين وخمسين بالليل', '11:50', hF],
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة واحد وسبعين وخمسين الصبح', '11:50', hF],
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين المغرب', '11:50', []],
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين العشا', '11:50', []],
    ['حصة ليها بكرة واحد وسبعين وخمسين المغرب', '11:50', hF],
    ['حصة لجودي محمود بكرة واحد وسبعين إلا خمسين بالليل', '10:10', []],
    ['حصة ليها بكرة واحد وسبعين إلا خمسين بالليل', '10:10', hF],
    ['حصة لجودي محمود بكرة الساعة واحد وسبعين وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين ظهراً', '23:50', []],
    ['حصة ليها بكرة واحد وسبعين وخمسين ظهراً', '23:50', hF],
    ['حصة لجودي محمود بكرة واحد وسبعين إلا خمسين ظهراً', '22:10', []],
    ['حصة ليها بكرة واحد وسبعين إلا خمسين ظهراً', '22:10', hF],
    ['حصة لجودي محمود بكرة واحد وسبعون وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة سبعين وخمسين بالليل', '10:50', []], // R149 neighbour
    ['حصة ليها بكرة سبعين وخمسين ظهراً', '22:50', hF], // R149 neighbour
    ['حصة لجودي محمود بكرة سبعين وخمسين بالليل', '10:50', []], // R149 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحد وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم الشريف/المرافق النبيل/المعاون الصادق fresh;
// الخادم النبيل/المرافق الصادق/المعاون المخلص R149 neighbours)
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
    { status: 'وصول الخادم الشريف اتقفل نهائيا' },
    { status: 'وصول الخادم الشريف اتقفل' },
    { status: 'وصول_الخادم_الشريف_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الشريف_اتقفل' },
    { status: 'وصول خادم شريف اتقفل نهائيا' },
    { status: 'وصول_خادم_شريف_اتقفل' },
    { status: 'وصول المرافق النبيل اتقفل نهائيا' },
    { status: 'وصول المرافق النبيل اتقفل' },
    { status: 'وصول_المرافق_النبيل_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_النبيل_اتقفل' },
    { status: 'وصول مرافق نبيل اتقفل نهائيا' },
    { status: 'وصول_مرافق_نبيل_اتقفل' },
    { status: 'وصول المعاون الصادق اتقفل نهائيا' },
    { status: 'وصول المعاون الصادق اتقفل' },
    { status: 'وصول_المعاون_الصادق_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الصادق_اتقفل' },
    { status: 'وصول معاون صادق اتقفل نهائيا' },
    { status: 'وصول_معاون_صادق_اتقفل' },
    { status: 'وصول الخادم النبيل اتقفل نهائيا' }, // R149 neighbour
    { status: 'وصول_المرافق_الصادق_اتقفل_نهائيا' }, // R149 neighbour
    { status: 'وصول المعاون المخلص اتقفل نهائيا' }, // R149 neighbour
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
console.log('ok portal وصول الخادم الشريف/المرافق النبيل/المعاون الصادق اتقفل نهائيا');
console.log('review23Round150Boody20261221: all passed');
