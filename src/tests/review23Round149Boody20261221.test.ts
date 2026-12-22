/**
 * Review23 ROUND149 — Boody/students/portal. NEW only,
 * deduped vs R147+R148 (checklist). Probe-verified before
 * fix: camp الخطابة/الخطابي NULL, أنشطة الخطابة/الأنشطة
 * الخطابية NULL; أرائك/سراير/مراتب/مخدات PAYMENT
 * (probed PAYMENT R148; ستائر neighbour grade);
 * اتنين وثلاثين سنة NULL both branches; أنشطة المعسكر
 * الخطابي كلها NULL; هندسة الإنتاج الزراعي/اللغة
 * الأذربيجانية الحديثة/علم الفراشات البرية PAYMENT
 * (المولدوفية/الطيور البرية already grade, swapped fresh);
 * معسكر خطابي شتوي الجاي NULL; آخر فحص منها NULL + اتنقب/تنقيب NULL fresh (اتفحص works)
 * (اتراجع/مراجعة neighbours already worked);
 * سبعين وخمسين NULL/clarify; knecht الخادم النبيل/
 * المرافق الصادق/المعاون المخلص gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round149Boody20261221.test.ts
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

// 1) Exception معسكر الخطابة الشتوي/المعسكر الخطابي الشتوي + أنشطة الخطابة/الأنشطة الخطابية
{
  for (const q of ['شاركوا في معسكر الخطابة الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر الخطابة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الخطابي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر خطابي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم الخطابة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الخطابي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم خطابي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر الخطابة الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الخطابي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المناظري الشتوي ما عدا عمر إيهاب', // R148 neighbour
    'حضروا المخيم المناظري الشتوي ما عدا عمر إيهاب']) // R148 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر الخطابة الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الخطابي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر الخطابة الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر خطابي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم الخطابة الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الخطابي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الخطابي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر الخطابة الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر المناظري الشتوي غير عمر إيهاب']) // R148 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة الخطابة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة الخطابة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الخطابية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الخطابية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المناظرية ما عدا عمر إيهاب']) // R148 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة الخطابة غير عمر إيهاب',
    'محدش قدم أنشطة الخطابة غير عمر إيهاب',
    'محدش سلم الأنشطة الخطابية غير عمر إيهاب',
    'محدش قدم الأنشطة الخطابية غير عمر إيهاب',
    'محدش سلم الأنشطة المناظرية غير عمر إيهاب']) // R148 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر الخطابة الشتوي');

// 2) Corrections أرائك/سراير/مراتب/مخدات (ستائر already-working neighbour)
{
  for (const w of ['أرائك', 'أريكة', 'أريكتين', 'سراير', 'سرير', 'سريرين',
    'مراتب', 'مرتبة', 'مرتبتين', 'مخدات', 'مخدة', 'مخدتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية أرائك تسعة',
    'جودي محمود جابت في هندسة الإنتاج الزراعي 8 أرائك 9',
    'جودي محمود جابت 8 سراير 9 في هندسة الإنتاج الزراعي',
    'جودي محمود جابت في اللغة الأذربيجانية الحديثة 8 مراتب 9',
    'جودي محمود جابت في علم الفراشات البرية 8 مخدات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['أرائك', 'أريكة', 'سراير', 'سرير', 'مراتب', 'مخدات', 'مخدة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة أرائك عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أرائك عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سراير اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مراتب عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مخدات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 طاولات 9')), grade('l5', 's1', 8)); // R148 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مقاعد 9')), grade('l5', 's1', 8)); // R148 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 خزائن 9')), grade('l5', 's1', 8)); // R148 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كنبات 9')), grade('l5', 's1', 8)); // R148 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة طاولات عشرة بالليل')), add('2026-12-19', '22:00')); // R148 neighbour
}
console.log('ok أرائك/سراير/مراتب/مخدات/حصة تسعة أرائك عشرة');

// 3) Stop وقف الأعمال اتنين وثلاثين سنة/إيقاف التنفيذ اتنين وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتنين وثلاثين سنة', hF],
    ['وقف الأعمال اتنين وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ اتنين وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتنين وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال اتنين وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال اتنين وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتنين وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال اتنين وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ اتنين وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ اتنين وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال اتنين وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال اتنين وثلاثين سنة', []],
    ['وقف الأعمال اتنين وثلاثين سنة', []],
    ['إيقاف التنفيذ اتنين وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال اتنين وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ اتنين وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال اتنين وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وثلاثين سنين', hF],
    ['إيقاف التنفيذ اتنين وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتنين وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتنين وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اثنان وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اثنتين وثلاثين سنة', hF],
    ['وقف الأعمال اتنين وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال واحد وثلاثين سنة', 'وقف الأعمال واحد وثلاثين سنة']) { // R148 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال اتنين وثلاثين سنة/إيقاف التنفيذ اتنين وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الخطابي كلها (+ أنشطة الخطابة)
{
  for (const q of ['هي سلمت أنشطة المعسكر الخطابي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الخطابي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الخطابي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر الخطابة كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم الخطابة كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الخطابية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الخطابية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة الخطابة كلها النهاردة يا بودي',
    'هي قدمت أنشطة الخطابة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الخطابي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الخطابي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الخطابية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر المناظري كلها النهاردة يا بودي', // R148 neighbour
    'هي سلمت الأنشطة المناظرية كلها النهاردة يا بودي']) // R148 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الخطابي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الخطابي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الخطابية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الخطابي كلها');

// 5) Subjects هندسة الإنتاج الزراعي/اللغة الأذربيجانية الحديثة/علم الفراشات البرية
// (النباتي/الأرمنية/الأسماك R148 neighbours; المولدوفية/الطيور already worked)
{
  for (const kind of ['هندسة الإنتاج الزراعي', 'هندسة الإنتاج الزراعي الحديثة',
    'الإنتاج الزراعي', 'اللغة الأذربيجانية الحديثة', 'الأذربيجانية الحديثة',
    'اللغة الأذربيجانية', 'هندسة الإنتاج النباتي', 'اللغة الأرمنية الحديثة',
    'الأرمنية الحديثة', 'علم الفراشات البرية', 'الفراشات البرية',
    'علم الأسماك البرية', 'اللغة المولدوفية الحديثة', 'علم الطيور البرية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الزراعي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأذربيجانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الفراشات البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج النباتي 9')), grade('l5', 's1', 9)); // R148 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المولدوفية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطيور البرية 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأسماك البرية 9')), grade('l5', 's1', 9)); // R148 neighbour
}
console.log('ok هندسة الإنتاج الزراعي/اللغة الأذربيجانية الحديثة/علم الفراشات البرية');

// 6) Future عندها معسكر خطابي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر خطابي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الخطابي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر الخطابة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم خطابي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الخطابي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم الخطابة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الخطابي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الخطابي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم الخطابة الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم خطابي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر خطابي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر مناظري شتوي الجاي', hF, 'lf1'], // R148 neighbour
    ['هي عندها معسكر مناظري شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم خطابي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر خطابي شتوي الجاي');

// 7) Last money آخر فحص منها (NULL) + آخر مبلغ اتنقب لي منها / آخر تنقيب منها (اتفحص works)
// (تفتيش/اتراجع/مراجعة neighbours already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتنقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تنقيب منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقب لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تنقيب منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقب لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تنقيب منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنقب لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنقب لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنقب لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنقبت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقبي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفتش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R148 neighbour
    ['آخر تفتيش منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R148 neighbour
    ['آخر تنقيبات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تنقيب اتنقب لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر تنقيبة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر فحص منها يا بودي كان إمتى؟', hF, /2026-12-15/],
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
console.log('ok آخر فحص منها/آخر مبلغ اتنقب لي منها بالظبط/تنقيب منها يا بودي');

// 8) Compound سبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة سبعين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة سبعين وخمسين بالليل', '10:50', []],
    ['حصة ليها بكرة سبعين وخمسين بالليل', '10:50', hF],
    ['ضيف حصة ليها بكرة سبعين وخمسين بالليل', '10:50', hF],
    ['حصة لجودي محمود بكرة سبعين وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة سبعين وخمسين الصبح', '10:50', hF],
    ['حصة لجودي محمود بكرة سبعين وخمسين المغرب', '10:50', []],
    ['حصة لجودي محمود بكرة سبعين وخمسين العشا', '10:50', []],
    ['حصة ليها بكرة سبعين وخمسين المغرب', '10:50', hF],
    ['حصة لجودي محمود بكرة سبعين إلا خمسين بالليل', '09:10', []],
    ['حصة ليها بكرة سبعين إلا خمسين بالليل', '09:10', hF],
    ['حصة لجودي محمود بكرة الساعة سبعين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة سبعين وخمسين ظهراً', '22:50', []],
    ['حصة ليها بكرة سبعين وخمسين ظهراً', '22:50', hF],
    ['حصة لجودي محمود بكرة سبعين إلا خمسين ظهراً', '21:10', []],
    ['حصة ليها بكرة سبعين إلا خمسين ظهراً', '21:10', hF],
    ['حصة لجودي محمود بكرة سبعون وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين بالليل', '09:50', []], // R148 neighbour
    ['حصة ليها بكرة تسعة وستين وخمسين ظهراً', '21:50', hF], // R148 neighbour
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين بالليل', '09:50', []], // R148 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة سبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم النبيل/المرافق الصادق/المعاون المخلص fresh;
// الخادم الصادق/المرافق المخلص/المعاون الوفي R148 neighbours)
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
    { status: 'وصول الخادم النبيل اتقفل نهائيا' },
    { status: 'وصول الخادم النبيل اتقفل' },
    { status: 'وصول_الخادم_النبيل_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_النبيل_اتقفل' },
    { status: 'وصول خادم نبيل اتقفل نهائيا' },
    { status: 'وصول_خادم_نبيل_اتقفل' },
    { status: 'وصول المرافق الصادق اتقفل نهائيا' },
    { status: 'وصول المرافق الصادق اتقفل' },
    { status: 'وصول_المرافق_الصادق_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الصادق_اتقفل' },
    { status: 'وصول مرافق صادق اتقفل نهائيا' },
    { status: 'وصول_مرافق_صادق_اتقفل' },
    { status: 'وصول المعاون المخلص اتقفل نهائيا' },
    { status: 'وصول المعاون المخلص اتقفل' },
    { status: 'وصول_المعاون_المخلص_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_المخلص_اتقفل' },
    { status: 'وصول معاون مخلص اتقفل نهائيا' },
    { status: 'وصول_معاون_مخلص_اتقفل' },
    { status: 'وصول الخادم الصادق اتقفل نهائيا' }, // R148 neighbour
    { status: 'وصول_المرافق_الوفي_اتقفل_نهائيا' }, // R148 neighbour
    { status: 'وصول المعاون الوفي اتقفل نهائيا' }, // R148 neighbour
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
console.log('ok portal وصول الخادم النبيل/المرافق الصادق/المعاون المخلص اتقفل نهائيا');
console.log('review23Round149Boody20261221: all passed');
