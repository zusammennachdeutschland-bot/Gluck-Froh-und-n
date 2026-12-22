/**
 * Review23 ROUND151 — Boody/students/portal. NEW only,
 * deduped vs R149+R150 (checklist). Probe-verified before
 * fix: camp السرد/السردي NULL, أنشطة السرد/الأنشطة
 * السردية NULL; ملايات/كوفرتات PAYMENT (probed R150) +
 * مناشف/فوط PAYMENT (probed fresh);
 * أربعة وثلاثين سنة NULL both branches; أنشطة المعسكر
 * السردي كلها NULL; هندسة الإنتاج الدوائي/اللغة
 * التركمانية الحديثة/علم النمل البري PAYMENT (probed R150;
 * علم النمل bare/اللغة التركمانية bare also PAYMENT);
 * معسكر سردي شتوي الجاي NULL; آخر مبلغ اتنحت/آخر نحت منها NULL fresh
 * (نحت R150 neighbour);
 * اتنين وواحد وسبعين وخمسين NULL/clarify; knecht الخادم الأمين/
 * المرافق الشريف/المعاون النبيل gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round151Boody20261221.test.ts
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

// 1) Exception معسكر السرد الشتوي/المعسكر السردي الشتوي + أنشطة السرد/الأنشطة السردية
{
  for (const q of ['شاركوا في معسكر السرد الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر السرد الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر السردي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر سردي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم السرد الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم السردي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم سردي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر السرد الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم السردي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الإلقائي الشتوي ما عدا عمر إيهاب', // R150 neighbour
    'حضروا المخيم الإلقائي الشتوي ما عدا عمر إيهاب']) // R150 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر السرد الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم السردي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر السرد الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر سردي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم السرد الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر السردي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم السردي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر السرد الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الإلقائي الشتوي غير عمر إيهاب']) // R150 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة السرد ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة السرد ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة السردية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة السردية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الإلقائية ما عدا عمر إيهاب']) // R150 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة السرد غير عمر إيهاب',
    'محدش قدم أنشطة السرد غير عمر إيهاب',
    'محدش سلم الأنشطة السردية غير عمر إيهاب',
    'محدش قدم الأنشطة السردية غير عمر إيهاب',
    'محدش سلم الأنشطة الإلقائية غير عمر إيهاب']) // R150 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر السرد الشتوي');

// 2) Corrections ملايات/كوفرتات (probed PAYMENT R150) + مناشف/فوط (probed PAYMENT fresh); أغطية/بطانيات/وسائد/لحافات R150 neighbours
{
  for (const w of ['ملايات', 'ملاية', 'ملاية', 'ملايتين', 'كوفرتات', 'كوفرتة', 'كوفرتتين',
    'مناشف', 'منشفة', 'منشفتين', 'فوط', 'فوطة', 'فوطتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية ملايات تسعة',
    'جودي محمود جابت في هندسة الإنتاج الدوائي 8 ملايات 9',
    'جودي محمود جابت 8 كوفرتات 9 في هندسة الإنتاج الدوائي',
    'جودي محمود جابت في اللغة التركمانية الحديثة 8 مناشف 9',
    'جودي محمود جابت في علم النمل البري 8 فوط 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['ملايات', 'ملاية', 'كوفرتات', 'كوفرتة', 'مناشف', 'فوط', 'فوطة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة ملايات عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ملايات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كوفرتات اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مناشف عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فوط عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أغطية 9')), grade('l5', 's1', 8)); // R150 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بطانيات 9')), grade('l5', 's1', 8)); // R150 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 وسائد 9')), grade('l5', 's1', 8)); // R150 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لحافات 9')), grade('l5', 's1', 8)); // R150 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أغطية عشرة بالليل')), add('2026-12-19', '22:00')); // R150 neighbour
}
console.log('ok ملايات/كوفرتات/مناشف/فوط/حصة تسعة ملايات عشرة');

// 3) Stop وقف الأعمال أربعة وثلاثين سنة/إيقاف التنفيذ أربعة وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وثلاثين سنة', hF],
    ['وقف الأعمال أربعة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أربعة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعة وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال أربعة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربعة وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال أربعة وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعة وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربعة وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال أربعة وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال أربعة وثلاثين سنة', []],
    ['وقف الأعمال أربعة وثلاثين سنة', []],
    ['إيقاف التنفيذ أربعة وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال أربعة وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ أربعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال أربعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وثلاثين سنين', hF],
    ['إيقاف التنفيذ أربعة وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربعة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربع وثلاثين سنة', hF],
    ['وقف الأعمال أربعة وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وثلاثين سنة', 'وقف الأعمال تلاتة وثلاثين سنة']) { // R150 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال أربعة وثلاثين سنة/إيقاف التنفيذ أربعة وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر السردي كلها (+ أنشطة السرد)
{
  for (const q of ['هي سلمت أنشطة المعسكر السردي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر السردي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم السردي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر السرد كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم السرد كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة السردية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة السردية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة السرد كلها النهاردة يا بودي',
    'هي قدمت أنشطة السرد كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر السردي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر السردي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة السردية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الإلقائي كلها النهاردة يا بودي', // R150 neighbour
    'هي سلمت الأنشطة الإلقائية كلها النهاردة يا بودي']) // R150 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر السردي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر السردي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة السردية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر السردي كلها');

// 5) Subjects هندسة الإنتاج الدوائي/اللغة التركمانية الحديثة/علم النمل البري
// (الغذائي/القيرغيزية/النحل البري R150 neighbours; علم النمل bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج الدوائي', 'هندسة الإنتاج الدوائي الحديثة',
    'الإنتاج الدوائي', 'اللغة التركمانية الحديثة', 'التركمانية الحديثة',
    'اللغة التركمانية', 'هندسة الإنتاج الغذائي', 'اللغة القيرغيزية الحديثة',
    'القيرغيزية الحديثة', 'علم النمل البري', 'النمل البري',
    'علم النحل البري', 'اللغة القيرغيزية الحديثة', 'علم النمل']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الدوائي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التركمانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النمل البري تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الغذائي 9')), grade('l5', 's1', 9)); // R150 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة القيرغيزية الحديثة 9')), grade('l5', 's1', 9)); // R150 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النمل 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النحل البري 9')), grade('l5', 's1', 9)); // R150 neighbour
}
console.log('ok هندسة الإنتاج الدوائي/اللغة التركمانية الحديثة/علم النمل البري');

// 6) Future عندها معسكر سردي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر سردي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر السردي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر السرد الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم سردي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم السردي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم السرد الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم السردي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر السردي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم السرد الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم سردي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر سردي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر إلقائي شتوي الجاي', hF, 'lf1'], // R150 neighbour
    ['هي عندها المعسكر الإلقائي الشتوي الجاي', hF, 'lf1'], // R150 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم سردي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر سردي شتوي الجاي');

// 7) Last money آخر مبلغ اتنحت لي منها / آخر نحت منها NULL fresh
// (حفر R150 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتنحت لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نحت منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنحت لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر نحت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنحت لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر نحت منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنحت لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنحت لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنحت لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنحتت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنحتي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحفر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R150 neighbour
    ['آخر حفر منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R150 neighbour
    ['آخر نحتات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نحت اتنحت لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر نحتة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر حفر منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R150 neighbour
    ['آخر حفر منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر حفر منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر حفرات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R150 neighbour
    ['آخر مبلغ اتحفر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتنحت لي منها بالظبط/نحت منها يا بودي');

// 8) Compound اتنين وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتنين وسبعين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين بالليل', '00:50', []],
    ['حصة ليها بكرة اتنين وسبعين وخمسين بالليل', '00:50', hF],
    ['ضيف حصة ليها بكرة اتنين وسبعين وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة اتنين وسبعين وخمسين الصبح', '00:50', hF],
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين العشا', '00:50', []],
    ['حصة ليها بكرة اتنين وسبعين وخمسين المغرب', '00:50', hF],
    ['حصة لجودي محمود بكرة اتنين وسبعين إلا خمسين بالليل', '23:10', []],
    ['حصة ليها بكرة اتنين وسبعين إلا خمسين بالليل', '23:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتنين وسبعين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين ظهراً', '00:50', []],
    ['حصة ليها بكرة اتنين وسبعين وخمسين ظهراً', '00:50', hF],
    ['حصة لجودي محمود بكرة اتنين وسبعين إلا خمسين ظهراً', '23:10', []],
    ['حصة ليها بكرة اتنين وسبعين إلا خمسين ظهراً', '23:10', hF],
    ['حصة لجودي محمود بكرة اتنين وسبعون وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين بالليل', '11:50', []], // R150 neighbour
    ['حصة ليها بكرة واحد وسبعين وخمسين ظهراً', '23:50', hF], // R150 neighbour
    ['حصة لجودي محمود بكرة واحد وسبعين وخمسين بالليل', '11:50', []], // R150 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة اتنين وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم الأمين/المرافق الشريف/المعاون النبيل fresh;
// الخادم الشريف/المرافق النبيل/المعاون الصادق R150 neighbours)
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
    { status: 'وصول_الخادم_الشريف_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الشريف_اتقفل' },
    { status: 'وصول خادم أمين اتقفل نهائيا' },
    { status: 'وصول_خادم_أمين_اتقفل' },
    { status: 'وصول المرافق الشريف اتقفل نهائيا' },
    { status: 'وصول المرافق الشريف اتقفل' },
    { status: 'وصول_المرافق_النبيل_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_النبيل_اتقفل' },
    { status: 'وصول مرافق شريف اتقفل نهائيا' },
    { status: 'وصول_مرافق_شريف_اتقفل' },
    { status: 'وصول المعاون النبيل اتقفل نهائيا' },
    { status: 'وصول المعاون النبيل اتقفل' },
    { status: 'وصول_المعاون_الصادق_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الصادق_اتقفل' },
    { status: 'وصول معاون نبيل اتقفل نهائيا' },
    { status: 'وصول_معاون_نبيل_اتقفل' },
    { status: 'وصول الخادم الشريف اتقفل نهائيا' }, // R150 neighbour
    { status: 'وصول_المرافق_الصادق_اتقفل_نهائيا' }, // R150 neighbour
    { status: 'وصول المعاون الصادق اتقفل نهائيا' }, // R150 neighbour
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
console.log('ok portal وصول الخادم الأمين/المرافق الشريف/المعاون النبيل اتقفل نهائيا');
console.log('review23Round151Boody20261221: all passed');
