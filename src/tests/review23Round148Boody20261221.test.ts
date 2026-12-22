/**
 * Review23 ROUND148 — Boody/students/portal. NEW only,
 * deduped vs R146+R147 (checklist). Probe-verified before
 * fix: camp المناظرة/المناظري NULL, أنشطة المناظرة/الأنشطة
 * المناظرية NULL; طاولات/مقاعد/خزائن/كنبات PAYMENT
 * (ستائر already grade, swapped fresh كنبات);
 * واحد وثلاثين سنة NULL both branches; أنشطة المعسكر
 * المناظري كلها NULL; هندسة الإنتاج النباتي/اللغة
 * الأرمنية الحديثة/علم الأسماك البرية PAYMENT
 * (المولدوفية/الطيور البرية already grade, swapped fresh);
 * معسكر مناظري شتوي الجاي NULL; اتفتش/تفتيش NULL fresh
 * (اتراجع/مراجعة neighbours already worked);
 * تسعة وستين وخمسين NULL/clarify; knecht الخادم الصادق/
 * المرافق المخلص/المعاون الوفي gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round148Boody20261221.test.ts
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

// 1) Exception معسكر المناظرة الشتوي/المعسكر المناظري الشتوي + أنشطة المناظرة/الأنشطة المناظرية
{
  for (const q of ['شاركوا في معسكر المناظرة الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر المناظرة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المناظري الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر مناظري شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم المناظرة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم المناظري الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم مناظري شتوي ما عدا عمر إيهاب',
    'حضروا معسكر المناظرة الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم المناظري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الجدلي الشتوي ما عدا عمر إيهاب', // R147 neighbour
    'حضروا المخيم الجدلي الشتوي ما عدا عمر إيهاب']) // R147 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر المناظرة الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم المناظري الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر المناظرة الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر مناظري شتوي غير عمر إيهاب',
    'محدش شارك في مخيم المناظرة الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر المناظري الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم المناظري الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر المناظرة الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الجدلي الشتوي غير عمر إيهاب']) // R147 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة المناظرة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المناظرة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المناظرية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المناظرية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الجدلية ما عدا عمر إيهاب']) // R147 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة المناظرة غير عمر إيهاب',
    'محدش قدم أنشطة المناظرة غير عمر إيهاب',
    'محدش سلم الأنشطة المناظرية غير عمر إيهاب',
    'محدش قدم الأنشطة المناظرية غير عمر إيهاب',
    'محدش سلم الأنشطة الجدلية غير عمر إيهاب']) // R147 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر المناظرة الشتوي');

// 2) Corrections طاولات/مقاعد/خزائن/كنبات (ستائر already-working neighbour)
{
  for (const w of ['طاولات', 'طاولة', 'طاولتين', 'مقاعد', 'مقعد', 'مقعدين',
    'خزائن', 'خزانة', 'خزانتين', 'كنبات', 'كنبة', 'كنبتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية طاولات تسعة',
    'جودي محمود جابت في هندسة الإنتاج النباتي 8 طاولات 9',
    'جودي محمود جابت 8 مقاعد 9 في هندسة الإنتاج النباتي',
    'جودي محمود جابت في اللغة الأرمنية الحديثة 8 خزائن 9',
    'جودي محمود جابت في علم الأسماك البرية 8 كنبات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['طاولات', 'طاولة', 'مقاعد', 'مقعد', 'خزائن', 'كنبات', 'كنبة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة طاولات عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة طاولات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مقاعد اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خزائن عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كنبات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شوك 9')), grade('l5', 's1', 8)); // R147 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سكاكين 9')), grade('l5', 's1', 8)); // R147 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فناجين 9')), grade('l5', 's1', 8)); // R147 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أباريق 9')), grade('l5', 's1', 8)); // R147 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شوك عشرة بالليل')), add('2026-12-19', '22:00')); // R147 neighbour
}
console.log('ok طاولات/مقاعد/خزائن/كنبات/حصة تسعة طاولات عشرة');

// 3) Stop وقف الأعمال واحد وثلاثين سنة/إيقاف التنفيذ واحد وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وثلاثين سنة', hF],
    ['وقف الأعمال واحد وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ واحد وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال واحد وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال واحد وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال واحد وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال واحد وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال واحد وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ واحد وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ واحد وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال واحد وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال واحد وثلاثين سنة', []],
    ['وقف الأعمال واحد وثلاثين سنة', []],
    ['إيقاف التنفيذ واحد وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال واحد وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ واحد وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال واحد وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وثلاثين سنين', hF],
    ['إيقاف التنفيذ واحد وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال إحدى وثلاثين سنة', hF],
    ['وقف الأعمال واحد وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال ثلاثين سنة', 'وقف الأعمال ثلاثين سنة']) { // R147 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال واحد وثلاثين سنة/إيقاف التنفيذ واحد وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر المناظري كلها (+ أنشطة المناظرة)
{
  for (const q of ['هي سلمت أنشطة المعسكر المناظري كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر المناظري كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم المناظري كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر المناظرة كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم المناظرة كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المناظرية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المناظرية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المناظرة كلها النهاردة يا بودي',
    'هي قدمت أنشطة المناظرة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر المناظري النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر المناظري كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة المناظرية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الجدلي كلها النهاردة يا بودي', // R147 neighbour
    'هي سلمت الأنشطة الجدلية كلها النهاردة يا بودي']) // R147 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر المناظري كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر المناظري كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة المناظرية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر المناظري كلها');

// 5) Subjects هندسة الإنتاج النباتي/اللغة الأرمنية الحديثة/علم الأسماك البرية
// (الحيواني/المونتينيغرية/القوارض R147 neighbours; المولدوفية/الطيور already worked)
{
  for (const kind of ['هندسة الإنتاج النباتي', 'هندسة الإنتاج النباتي الحديثة',
    'الإنتاج النباتي', 'اللغة الأرمنية الحديثة', 'الأرمنية الحديثة',
    'اللغة الأرمنية', 'هندسة الإنتاج الحيواني', 'اللغة المونتينيغرية الحديثة',
    'المونتينيغرية الحديثة', 'علم الأسماك البرية', 'الأسماك البرية',
    'علم القوارض البرية', 'اللغة المولدوفية الحديثة', 'علم الطيور البرية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج النباتي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأرمنية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأسماك البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الحيواني 9')), grade('l5', 's1', 9)); // R147 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المولدوفية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطيور البرية 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم القوارض البرية 9')), grade('l5', 's1', 9)); // R147 neighbour
}
console.log('ok هندسة الإنتاج النباتي/اللغة الأرمنية الحديثة/علم الأسماك البرية');

// 6) Future عندها معسكر مناظري شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر مناظري شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر المناظري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر المناظرة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم مناظري شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المناظري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم المناظرة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المناظري الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر المناظري الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم المناظرة الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم مناظري شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر مناظري شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر جدلي شتوي الجاي', hF, 'lf1'], // R147 neighbour
    ['هي عندها معسكر جدلي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم مناظري شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر مناظري شتوي الجاي');

// 7) Last money آخر مبلغ اتفتش لي منها / آخر تفتيش منها
// (تدقيق/اتراجع/مراجعة neighbours already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتفتش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تفتيش منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفتش لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تفتيش منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفتش لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تفتيش منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتفتش لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتفتش لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتفتش لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتفتشت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفتشي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدقق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R147 neighbour
    ['آخر تدقيق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R147 neighbour
    ['آخر تفتيشات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تفتيش اتفتش لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر تفتيشة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتفتش لي منها بالظبط/تفتيش منها يا بودي');

// 8) Compound تسعة وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تسعة وستين وخمسين بالليل', '09:50', []],
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين بالليل', '09:50', []],
    ['حصة ليها بكرة تسعة وستين وخمسين بالليل', '09:50', hF],
    ['ضيف حصة ليها بكرة تسعة وستين وخمسين بالليل', '09:50', hF],
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين الصبح', '09:50', []],
    ['حصة ليها بكرة تسعة وستين وخمسين الصبح', '09:50', hF],
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين المغرب', '09:50', []],
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين العشا', '09:50', []],
    ['حصة ليها بكرة تسعة وستين وخمسين المغرب', '09:50', hF],
    ['حصة لجودي محمود بكرة تسعة وستين إلا خمسين بالليل', '08:10', []],
    ['حصة ليها بكرة تسعة وستين إلا خمسين بالليل', '08:10', hF],
    ['حصة لجودي محمود بكرة الساعة تسعة وستين وخمسين بالليل', '09:50', []],
    ['حصة لجودي محمود بكرة تسعة وستين وخمسين ظهراً', '21:50', []],
    ['حصة ليها بكرة تسعة وستين وخمسين ظهراً', '21:50', hF],
    ['حصة لجودي محمود بكرة تسعة وستين إلا خمسين ظهراً', '20:10', []],
    ['حصة ليها بكرة تسعة وستين إلا خمسين ظهراً', '20:10', hF],
    ['حصة لجودي محمود بكرة تسعة وستون وخمسين بالليل', '09:50', []],
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين بالليل', '08:50', []], // R147 neighbour
    ['حصة ليها بكرة تمانية وستين وخمسين ظهراً', '20:50', hF], // R147 neighbour
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين بالليل', '08:50', []], // R147 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تسعة وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم الصادق/المرافق المخلص/المعاون الوفي fresh;
// الخادم المخلص/المرافق الوفي/المعاون الأمين R147 neighbours)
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
    { status: 'وصول الخادم الصادق اتقفل نهائيا' },
    { status: 'وصول الخادم الصادق اتقفل' },
    { status: 'وصول_الخادم_الصادق_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الصادق_اتقفل' },
    { status: 'وصول خادم صادق اتقفل نهائيا' },
    { status: 'وصول_خادم_صادق_اتقفل' },
    { status: 'وصول المرافق المخلص اتقفل نهائيا' },
    { status: 'وصول المرافق المخلص اتقفل' },
    { status: 'وصول_المرافق_المخلص_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_المخلص_اتقفل' },
    { status: 'وصول مرافق مخلص اتقفل نهائيا' },
    { status: 'وصول_مرافق_مخلص_اتقفل' },
    { status: 'وصول المعاون الوفي اتقفل نهائيا' },
    { status: 'وصول المعاون الوفي اتقفل' },
    { status: 'وصول_المعاون_الوفي_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الوفي_اتقفل' },
    { status: 'وصول معاون وفي اتقفل نهائيا' },
    { status: 'وصول_معاون_وفي_اتقفل' },
    { status: 'وصول الخادم المخلص اتقفل نهائيا' }, // R147 neighbour
    { status: 'وصول_المرافق_الوفي_اتقفل_نهائيا' }, // R147 neighbour
    { status: 'وصول المعاون الأمين اتقفل نهائيا' }, // R147 neighbour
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
console.log('ok portal وصول الخادم الصادق/المرافق المخلص/المعاون الوفي اتقفل نهائيا');
console.log('review23Round148Boody20261221: all passed');
