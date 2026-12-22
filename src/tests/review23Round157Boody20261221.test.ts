/**
 * Review23 ROUND157 — Boody/students/portal. NEW only,
 * deduped vs R155+R156 (checklist thru R156). Probe-verified before
 * fix: camp جديد/المعسكر الجديد الشتوي NULL, أنشطة المعسكر
 * الجديد/الأنشطة الجديدة NULL; حلل/حلة/حللين + مقالي/مقلاة
 * PAYMENT fresh (حلل/مقالي R156 neighbours);
 * أربعين سنة NULL both branches; أنشطة المعسكر
 * الجديد كلها NULL; هندسة الإنتاج الصناعي/علم
 * الذئاب البرية PAYMENT + المنغولية الحديثة bare
 * PAYMENT (النفطي/السحالي + اللغة المنغولية الحديثة
 * already grade, held neighbours);
 * معسكر جديد شتوي الجاي NULL; آخر مبلغ اتخبط/آخر خبط
 * منها NULL fresh (دق R156 neighbour);
 * ثمانية وسبعين وخمسين NULL/clarify; knecht المعاون
 * الودود already worked all four places (R156, neighbour)
 * + fresh الخادم/المرافق/المعاون الودود gone=false.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round157Boody20261221.test.ts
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

// 1) Exception معسكر جديد شتوي/المعسكر الجديد الشتوي + أنشطة جديدة/الأنشطة الجديدة
{
  for (const q of ['شاركوا في معسكر جديد شتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر جديد شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الجديد الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر جديد شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم جديد شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الجديد الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم جديد شتوي ما عدا عمر إيهاب',
    'حضروا معسكر جديد شتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الجديد الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المغامراتي الشتوي ما عدا عمر إيهاب', // R156 neighbour
    'حضروا المخيم الخيالي الشتوي ما عدا عمر إيهاب']) // R156 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر جديد شتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الجديد الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر جديد شتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر جديد شتوي غير عمر إيهاب',
    'محدش شارك في مخيم جديد شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الجديد الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الجديد الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر جديد شتوي غير عمر إيهاب',
    'محدش شارك في المعسكر المغامراتي الشتوي غير عمر إيهاب']) // R156 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة جديدة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة جديدة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الجديدة ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الجديدة ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر الجديد ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم الجديد ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المغامراتية ما عدا عمر إيهاب']) // R156 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة جديدة غير عمر إيهاب',
    'محدش قدم أنشطة جديدة غير عمر إيهاب',
    'محدش سلم الأنشطة الجديدة غير عمر إيهاب',
    'محدش قدم الأنشطة الجديدة غير عمر إيهاب',
    'محدش سلم أنشطة المعسكر الجديد غير عمر إيهاب',
    'محدش قدم أنشطة المخيم الجديد غير عمر إيهاب',
    'محدش سلم الأنشطة المغامراتية غير عمر إيهاب']) // R156 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر جديد شتوي');

// 2) Corrections حلل/حلة/حللين + مقالي/مقلاة/مقلاتين (probed PAYMENT fresh; already worked); دواليب/دولاب/لمبات/لمبة R156 neighbours
{
  for (const w of ['حلل', 'حلة', 'حللين', 'حلة',
    'مقلاة', 'مقلاتين', 'مقالي', 'مقلاة', 'مقلاتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية حلل تسعة',
    'جودي محمود جابت في هندسة الإنتاج الصناعي 8 حلل 9',
    'جودي محمود جابت 8 حلة 9 في هندسة الإنتاج الصناعي',
    'جودي محمود جابت في اللغة المنغولية الحديثة 8 مقلاة 9',
    'جودي محمود جابت في علم الذئاب البرية 8 مقالي 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['حلل', 'حلة', 'حلة', 'مقلاة', 'مقالي', 'مقلاة', 'مقلاتين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة حلل عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة حلل عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة حلة اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مقلاة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مقالي عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دواليب 9')), grade('l5', 's1', 8)); // R156 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دولاب 9')), grade('l5', 's1', 8)); // R156 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبات 9')), grade('l5', 's1', 8)); // R156 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبة 9')), grade('l5', 's1', 8)); // R156 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفاتيح 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دواليب عشرة بالليل')), add('2026-12-19', '22:00')); // R156 neighbour
}
console.log('ok حلل/حلة/مقلاة/مقالي/حصة تسعة حلل عشرة');

// 3) Stop وقف الأعمال أربعين سنة/إيقاف التنفيذ أربعين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال أربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعين سنة', hF],
    ['وقف الأعمال أربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعين سنة', hF],
    ['من فضلك وقف الأعمال أربعين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال أربعين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال أربعين سنة', []],
    ['وقف الأعمال أربعين سنة', []],
    ['إيقاف التنفيذ أربعين سنة', []],
    ['امسح جودي محمود وقف الأعمال أربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ أربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال أربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعين سنين', hF],
    ['إيقاف التنفيذ أربعين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اربعون سنة', hF],
    ['وقف الأعمال اربعين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تسعة وثلاثين سنة', 'وقف الأعمال تسعة وثلاثين سنة']) { // R156 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال أربعين سنة/إيقاف التنفيذ أربعين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الجديد كلها (+ أنشطة جديدة)
{
  for (const q of ['هي سلمت أنشطة المعسكر الجديد كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الجديد كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الجديد كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر الجديد كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم الجديد كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الجديدة كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الجديدة كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة جديدة كلها النهاردة يا بودي',
    'هي قدمت أنشطة جديدة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الجديد النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الجديد كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الجديدة كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر المغامراتي كلها النهاردة يا بودي', // R156 neighbour
    'هي سلمت الأنشطة المغامراتية كلها النهاردة يا بودي']) // R156 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الجديد كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الجديد كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الجديدة كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الجديد كلها');

// 5) Subjects هندسة الإنتاج الصناعي/اللغة المنغولية الحديثة/علم الذئاب البرية
// (النفطي/الأذرية/السحالي البرية R156 neighbours; المنغولية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج الصناعي', 'هندسة الإنتاج الصناعي الحديثة',
    'الإنتاج الصناعي', 'اللغة المنغولية الحديثة', 'المنغولية الحديثة',
    'اللغة المنغولية', 'اللغة التركمانية الحديثة', 'التركمانية الحديثة',
    'اللغة التركمانية', 'هندسة الإنتاج النفطي', 'اللغة الأذرية الحديثة',
    'الأذرية الحديثة', 'علم الذئاب البرية', 'الذئاب البرية',
    'علم السحالي البرية', 'اللغة الأذرية الحديثة', 'علم الذئاب',
    'هندسة الإنتاج الزراعي', 'هندسة الإنتاج الحيواني', 'الإنتاج الزراعي']) { // last 3 held neighbours
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الصناعي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة المنغولية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الذئاب البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج النفطي 9')), grade('l5', 's1', 9)); // R156 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأذرية الحديثة 9')), grade('l5', 's1', 9)); // R156 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الذئاب 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة التركمانية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في التركمانية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم السحالي البرية 9')), grade('l5', 's1', 9)); // R156 neighbour
}
console.log('ok هندسة الإنتاج الصناعي/اللغة المنغولية الحديثة/علم الذئاب البرية');

// 6) Future عندها معسكر جديد شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر جديد شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الجديد الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر جديد شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم جديد شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الجديد الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم جديد شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الجديد الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الجديد الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم جديد شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم جديد شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر جديد شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر مغامراتي شتوي الجاي', hF, 'lf1'], // R156 neighbour
    ['هي عندها المعسكر المغامراتي الشتوي الجاي', hF, 'lf1'], // R156 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم جديد شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر جديد شتوي الجاي');

// 7) Last money آخر مبلغ اتخبط لي منها / آخر خبط منها NULL fresh
// (دق R156 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتخبط لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر خبط منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخبط لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر خبط منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخبط لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر خبط منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتخبط لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتخبط لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتخبط لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتخبطت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخبطي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R156 neighbour
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R156 neighbour
    ['آخر خبطات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر خبط اتخبط لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر خبطة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R156 neighbour
    ['آخر خبط منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر خبط منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر دقات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R156 neighbour
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R156 neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتخبط لي منها بالظبط/خبط منها يا بودي');

// 8) Compound ثمانية وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة ثمانية وسبعين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة ثمانية وسبعين وخمسين بالليل', '06:50', []],
    ['حصة ليها بكرة ثمانية وسبعين وخمسين بالليل', '06:50', hF],
    ['ضيف حصة ليها بكرة ثمانية وسبعين وخمسين بالليل', '06:50', hF],
    ['حصة لجودي محمود بكرة ثمانية وسبعين وخمسين الصبح', '06:50', []],
    ['حصة ليها بكرة ثمانية وسبعين وخمسين الصبح', '06:50', hF],
    ['حصة لجودي محمود بكرة ثمانية وسبعين وخمسين المغرب', '06:50', []],
    ['حصة لجودي محمود بكرة ثمانية وسبعين وخمسين العشا', '06:50', []],
    ['حصة ليها بكرة ثمانية وسبعين وخمسين المغرب', '06:50', hF],
    ['حصة لجودي محمود بكرة ثمانية وسبعين إلا خمسين بالليل', '05:10', []],
    ['حصة ليها بكرة ثمانية وسبعين إلا خمسين بالليل', '05:10', hF],
    ['حصة لجودي محمود بكرة الساعة ثمانية وسبعين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة ثمانية وسبعين وخمسين ظهراً', '06:50', []],
    ['حصة ليها بكرة ثمانية وسبعين وخمسين ظهراً', '06:50', hF],
    ['حصة لجودي محمود بكرة ثمانية وسبعين إلا خمسين ظهراً', '05:10', []],
    ['حصة ليها بكرة ثمانية وسبعين إلا خمسين ظهراً', '05:10', hF],
    ['حصة لجودي محمود بكرة ثمانية وسبعون وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة سبعة وسبعين وخمسين بالليل', '05:50', []], // R156 neighbour
    ['حصة ليها بكرة سبعة وسبعين وخمسين ظهراً', '05:50', hF], // R156 neighbour
    ['حصة لجودي محمود بكرة سبعة وسبعين إلا خمسين بالليل', '04:10', []], // R156 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة ثمانية وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الودود already worked all four
// places R156 neighbour; fresh الخادم/المرافق/المعاون الودود gone=false)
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
    { status: 'وصول المعاون الودود اتقفل نهائيا' }, // R156 neighbour
    { status: 'وصول المعاون الودود اتقفل' },
    { status: 'وصول_المعاون_الودود_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الودود_اتقفل' },
    { status: 'وصول معاون حنون اتقفل نهائيا' },
    { status: 'وصول_معاون_حنون_اتقفل' },
    { status: 'وصول الخادم الحنون اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم الحنون اتقفل' },
    { status: 'وصول_الخادم_الحنون_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الحنون_اتقفل' },
    { status: 'وصول خادم حنون اتقفل نهائيا' },
    { status: 'وصول_خادم_حنون_اتقفل' },
    { status: 'وصول المرافق الحنون اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق الحنون اتقفل' },
    { status: 'وصول_المرافق_الحنون_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الحنون_اتقفل' },
    { status: 'وصول مرافق حنون اتقفل نهائيا' },
    { status: 'وصول_مرافق_حنون_اتقفل' },
    { status: 'وصول المعاون الحنون اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الحنون اتقفل' },
    { status: 'وصول_المعاون_الحنون_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الحنون_اتقفل' },
    { status: 'وصول معاون حنون اتقفل نهائيا' },
    { status: 'وصول_معاون_حنون_اتقفل' },
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R156 neighbour
    { status: 'وصول_الخادم_الطيب_اتقفل_نهائيا' }, // R156 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R156 neighbour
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
console.log('ok portal وصول المعاون الودود/الخادم الحنون/المرافق الحنون/المعاون الحنون اتقفل نهائيا');
console.log('review23Round157Boody20261221: all passed');
