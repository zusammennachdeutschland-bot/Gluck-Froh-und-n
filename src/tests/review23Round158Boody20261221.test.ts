/**
 * Review23 ROUND158 — Boody/students/portal. NEW only,
 * deduped vs R156+R157 (checklist thru R157). Probe-verified before
 * fix: camp قديم/المعسكر القديم الشتوي NULL, أنشطة المعسكر
 * القديم/الأنشطة القديمة NULL; برطمانات/برطمان/برطمانين +
 * زجاجات/زجاجة/زجاجتين PAYMENT fresh (حلل/مقالي R157 neighbours);
 * واحد وأربعين سنة NULL both branches; أنشطة المعسكر
 * القديم كلها NULL; هندسة الإنتاج الميكانيكي/اللغة
 * الأويغورية الحديثة/التتارية الحديثة bare/علم الغزلان
 * البرية PAYMENT (الصناعي/المنغولية + الذئاب held neighbours);
 * معسكر قديم شتوي الجاي NULL; آخر مبلغ اتطرق/آخر طرق
 * منها NULL fresh (خبط R157 neighbour);
 * تسعة وسبعين وخمسين NULL; knecht المعاون الحنون
 * already worked all four places (R157, neighbour)
 * + fresh الخادم/المرافق/المعاون اللطيف gone=false.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round158Boody20261221.test.ts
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

// 1) Exception معسكر قديم شتوي/المعسكر القديم الشتوي + أنشطة قديمة/الأنشطة القديمة
{
  for (const q of ['شاركوا في معسكر قديم شتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر قديم شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر القديم الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر قديم شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم قديم شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم القديم الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم قديم شتوي ما عدا عمر إيهاب',
    'حضروا معسكر قديم شتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم القديم الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المغامراتي الشتوي ما عدا عمر إيهاب', // R157 neighbour
    'حضروا المخيم الخيالي الشتوي ما عدا عمر إيهاب']) // R157 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر قديم شتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم القديم الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر قديم شتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر قديم شتوي غير عمر إيهاب',
    'محدش شارك في مخيم قديم شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر القديم الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم القديم الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر قديم شتوي غير عمر إيهاب',
    'محدش شارك في المعسكر المغامراتي الشتوي غير عمر إيهاب']) // R157 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة قديمة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة قديمة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة القديمة ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة القديمة ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر القديم ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم القديم ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المغامراتية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الجديدة ما عدا عمر إيهاب']) // R157 neighbours
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة قديمة غير عمر إيهاب',
    'محدش قدم أنشطة قديمة غير عمر إيهاب',
    'محدش سلم الأنشطة القديمة غير عمر إيهاب',
    'محدش قدم الأنشطة القديمة غير عمر إيهاب',
    'محدش سلم أنشطة المعسكر القديم غير عمر إيهاب',
    'محدش قدم أنشطة المخيم القديم غير عمر إيهاب',
    'محدش سلم الأنشطة المغامراتية غير عمر إيهاب']) // R157 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر قديم شتوي');

// 2) Corrections برطمانات/برطمان/برطمانين + زجاجات/زجاجة/زجاجتين (probed PAYMENT fresh); دواليب/دولاب/لمبات/لمبة R157 neighbours
{
  for (const w of ['برطمانات', 'برطمان', 'برطمانين', 'برطمان',
    'زجاجة', 'زجاجتين', 'زجاجات', 'زجاجة', 'زجاجتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية برطمانات تسعة',
    'جودي محمود جابت في هندسة الإنتاج الميكانيكي 8 برطمانات 9',
    'جودي محمود جابت 8 برطمان 9 في هندسة الإنتاج الميكانيكي',
    'جودي محمود جابت في اللغة الأويغورية الحديثة 8 زجاجة 9',
    'جودي محمود جابت في علم الغزلان البرية 8 زجاجات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['برطمانات', 'برطمان', 'برطمان', 'زجاجة', 'زجاجات', 'زجاجة', 'زجاجتين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة برطمانات عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة برطمانات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة برطمان اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة زجاجة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة زجاجات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دواليب 9')), grade('l5', 's1', 8)); // R157 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دولاب 9')), grade('l5', 's1', 8)); // R157 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبات 9')), grade('l5', 's1', 8)); // R157 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبة 9')), grade('l5', 's1', 8)); // R157 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفاتيح 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دواليب عشرة بالليل')), add('2026-12-19', '22:00')); // R157 neighbour
}
console.log('ok برطمانات/برطمان/زجاجة/زجاجات/حصة تسعة برطمانات عشرة');

// 3) Stop وقف الأعمال واحد وأربعين سنة/إيقاف التنفيذ واحد وأربعين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وأربعين سنة', hF],
    ['وقف الأعمال واحد وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ واحد وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال واحد وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال واحد وأربعين سنة', hF],
    ['من فضلك وقف الأعمال واحد وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال واحد وأربعين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال واحد وأربعين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ واحد وأربعين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ واحد وأربعين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال واحد وأربعين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال واحد وأربعين سنة', []],
    ['وقف الأعمال واحد وأربعين سنة', []],
    ['إيقاف التنفيذ واحد وأربعين سنة', []],
    ['امسح جودي محمود وقف الأعمال واحد وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ واحد وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال واحد وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وأربعين سنين', hF],
    ['إيقاف التنفيذ واحد وأربعين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد واربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد واربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وأربعون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد واربعون سنة', hF],
    ['وقف الأعمال واحد واربعين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال أربعين سنة', 'وقف الأعمال أربعين سنة']) { // R157 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال واحد وأربعين سنة/إيقاف التنفيذ واحد وأربعين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر القديم كلها (+ أنشطة قديمة)
{
  for (const q of ['هي سلمت أنشطة المعسكر القديم كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر القديم كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم القديم كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر القديم كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم القديم كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة القديمة كلها النهاردة يا بودي',
    'هي قدمت الأنشطة القديمة كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة قديمة كلها النهاردة يا بودي',
    'هي قدمت أنشطة قديمة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر القديم النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر القديم كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة القديمة كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر المغامراتي كلها النهاردة يا بودي', // R157 neighbour
    'هي سلمت الأنشطة المغامراتية كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر الجديد كلها النهاردة يا بودي']) // R157 neighbours
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر القديم كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر القديم كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة القديمة كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر القديم كلها');

// 5) Subjects هندسة الإنتاج الميكانيكي/اللغة الأويغورية الحديثة/علم الغزلان البرية
// (النفطي/الأذرية/السحالي البرية R157 neighbours; الأويغورية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج الميكانيكي', 'هندسة الإنتاج الميكانيكي الحديثة',
    'الإنتاج الميكانيكي', 'اللغة الأويغورية الحديثة', 'الأويغورية الحديثة',
    'اللغة الأويغورية', 'اللغة التتارية الحديثة', 'التتارية الحديثة',
    'اللغة التتارية', 'هندسة الإنتاج الصناعي', 'اللغة المنغولية الحديثة',
    'المنغولية الحديثة', 'علم الغزلان البرية', 'الغزلان البرية',
    'علم الذئاب البرية', 'اللغة المنغولية الحديثة', 'علم الغزلان',
    'هندسة الإنتاج الزراعي', 'هندسة الإنتاج الحيواني', 'الإنتاج الزراعي']) { // last 3 held neighbours
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الميكانيكي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأويغورية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الغزلان البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الصناعي 9')), grade('l5', 's1', 9)); // R157 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المنغولية الحديثة 9')), grade('l5', 's1', 9)); // R157 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الغزلان 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة التتارية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في التتارية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الذئاب البرية 9')), grade('l5', 's1', 9)); // R157 neighbour
}
console.log('ok هندسة الإنتاج الميكانيكي/اللغة الأويغورية الحديثة/علم الغزلان البرية');

// 6) Future عندها معسكر قديم شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر قديم شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر القديم الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر قديم شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم قديم شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم القديم الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم قديم شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم القديم الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر القديم الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم قديم شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم قديم شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر قديم شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر مغامراتي شتوي الجاي', hF, 'lf1'], // R157 neighbour
    ['هي عندها المعسكر المغامراتي الشتوي الجاي', hF, 'lf1'], // R157 neighbour
    ['هي عندها معسكر جديد شتوي الجاي', hF, 'lf1'], // R157 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم قديم شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر قديم شتوي الجاي');

// 7) Last money آخر مبلغ اتطرق لي منها / آخر طرق منها NULL fresh
// (دق R157 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتطرق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر طرق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتطرق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر طرق منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتطرق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر طرق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتطرق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتطرق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتطرق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتطرقت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتطرقي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
    ['آخر طرقات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر طرق اتطرق لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر طرقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
    ['آخر طرق منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر طرق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر دقات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتخبط لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
    ['آخر خبط منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R157 neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتطرق لي منها بالظبط/طرق منها يا بودي');

// 8) Compound تسعة وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تسعة وسبعين وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين بالليل', '07:50', []],
    ['حصة ليها بكرة تسعة وسبعين وخمسين بالليل', '07:50', hF],
    ['ضيف حصة ليها بكرة تسعة وسبعين وخمسين بالليل', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين الصبح', '07:50', []],
    ['حصة ليها بكرة تسعة وسبعين وخمسين الصبح', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين المغرب', '07:50', []],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين العشا', '07:50', []],
    ['حصة ليها بكرة تسعة وسبعين وخمسين المغرب', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعة وسبعين إلا خمسين بالليل', '06:10', []],
    ['حصة ليها بكرة تسعة وسبعين إلا خمسين بالليل', '06:10', hF],
    ['حصة لجودي محمود بكرة الساعة تسعة وسبعين وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين ظهراً', '07:50', []],
    ['حصة ليها بكرة تسعة وسبعين وخمسين ظهراً', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعة وسبعين إلا خمسين ظهراً', '06:10', []],
    ['حصة ليها بكرة تسعة وسبعين إلا خمسين ظهراً', '06:10', hF],
    ['حصة لجودي محمود بكرة تسعة وسبعون وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين بالليل', '07:50', []], // R157 neighbour
    ['حصة ليها بكرة تسعة وسبعين وخمسين ظهراً', '07:50', hF], // R157 neighbour
    ['حصة لجودي محمود بكرة تسعة وسبعين إلا خمسين بالليل', '06:10', []], // R157 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تسعة وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الودود already worked all four
// places R157 neighbour; fresh الخادم/المرافق/المعاون الودود gone=false)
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
    { status: 'وصول المعاون الودود اتقفل نهائيا' }, // R157 neighbour
    { status: 'وصول المعاون الودود اتقفل' },
    { status: 'وصول_المعاون_الودود_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الودود_اتقفل' },
    { status: 'وصول معاون لطيف اتقفل نهائيا' },
    { status: 'وصول_معاون_لطيف_اتقفل' },
    { status: 'وصول الخادم اللطيف اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم اللطيف اتقفل' },
    { status: 'وصول_الخادم_اللطيف_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_اللطيف_اتقفل' },
    { status: 'وصول خادم لطيف اتقفل نهائيا' },
    { status: 'وصول_خادم_لطيف_اتقفل' },
    { status: 'وصول المرافق اللطيف اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق اللطيف اتقفل' },
    { status: 'وصول_المرافق_اللطيف_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_اللطيف_اتقفل' },
    { status: 'وصول مرافق لطيف اتقفل نهائيا' },
    { status: 'وصول_مرافق_لطيف_اتقفل' },
    { status: 'وصول المعاون اللطيف اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون اللطيف اتقفل' },
    { status: 'وصول_المعاون_اللطيف_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_اللطيف_اتقفل' },
    { status: 'وصول معاون لطيف اتقفل نهائيا' },
    { status: 'وصول_معاون_لطيف_اتقفل' },
    { status: 'وصول المعاون الحنون اتقفل نهائيا' }, // R157 neighbour
    { status: 'وصول_الخادم_الحنون_اتقفل_نهائيا' }, // R157 neighbour
    { status: 'وصول المرافق الحنون اتقفل نهائيا' }, // R157 neighbour
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R157 neighbour
    { status: 'وصول_الخادم_الطيب_اتقفل_نهائيا' }, // R157 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R157 neighbour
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
console.log('ok portal وصول المعاون الودود/الخادم اللطيف/المرافق اللطيف/المعاون اللطيف اتقفل نهائيا');
console.log('review23Round158Boody20261221: all passed');
