/**
 * Review23 ROUND152 — Boody/students/portal. NEW only,
 * deduped vs R150+R151 (checklist). Probe-verified before
 * fix: camp القص/القصصي NULL, أنشطة القص/الأنشطة
 * القصصية NULL; شراشف/مفارش + بطاطين/لحفة PAYMENT
 * (بطانية/لحاف singular already worked);
 * خمسة وثلاثين سنة NULL both branches; أنشطة المعسكر
 * القصصي كلها NULL; هندسة الإنتاج الكيميائي/علم
 * العناكب البرية PAYMENT + الطاجيكية الحديثة bare
 * PAYMENT (اللغة الطاجيكية الحديثة already grade);
 * معسكر قصصي شتوي الجاي NULL; آخر مبلغ اتنقش/آخر نقش
 * منها NULL fresh (نحت R151 neighbour);
 * تلاتة وسبعين وخمسين NULL/clarify; knecht المعاون
 * الشريف gone=false four guards (الخادم الوفي/المرافق
 * الأمين already worked, neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round152Boody20261221.test.ts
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

// 1) Exception معسكر القص الشتوي/المعسكر القصصي الشتوي + أنشطة القص/الأنشطة القصصية
{
  for (const q of ['شاركوا في معسكر القص الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر القص الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر القصصي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر قصصي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم القص الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم القصصي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم قصصي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر القص الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم القصصي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر السردي الشتوي ما عدا عمر إيهاب', // R151 neighbour
    'حضروا المخيم السردي الشتوي ما عدا عمر إيهاب']) // R151 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر القص الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم القصصي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر القص الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر قصصي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم القص الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر القصصي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم القصصي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر القص الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر السردي الشتوي غير عمر إيهاب']) // R151 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة القص ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة القص ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة القصصية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة القصصية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة السردية ما عدا عمر إيهاب']) // R151 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة القص غير عمر إيهاب',
    'محدش قدم أنشطة القص غير عمر إيهاب',
    'محدش سلم الأنشطة القصصية غير عمر إيهاب',
    'محدش قدم الأنشطة القصصية غير عمر إيهاب',
    'محدش سلم الأنشطة السردية غير عمر إيهاب']) // R151 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر القص الشتوي');

// 2) Corrections شراشف/مفارش + بطاطين/لحفة (probed PAYMENT fresh; بطانية/لحاف singular already worked); ملايات/كوفرتات/مناشف/فوط R151 neighbours
{
  for (const w of ['شراشف', 'شرشف', 'شرشفين', 'مفارش', 'مفرش', 'مفرشين',
    'بطاطين', 'بطانية', 'بطانيتين', 'لحفة', 'لحاف', 'لحافين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية شراشف تسعة',
    'جودي محمود جابت في هندسة الإنتاج الكيميائي 8 شراشف 9',
    'جودي محمود جابت 8 مفارش 9 في هندسة الإنتاج الكيميائي',
    'جودي محمود جابت في اللغة الطاجيكية الحديثة 8 بطاطين 9',
    'جودي محمود جابت في علم العناكب البرية 8 لحفة 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['شراشف', 'شرشف', 'مفارش', 'مفرش', 'بطاطين', 'لحفة', 'لحاف'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة شراشف عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شراشف عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مفارش اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة بطاطين عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لحفة عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ملايات 9')), grade('l5', 's1', 8)); // R151 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كوفرتات 9')), grade('l5', 's1', 8)); // R151 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مناشف 9')), grade('l5', 's1', 8)); // R151 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فوط 9')), grade('l5', 's1', 8)); // R151 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ملايات عشرة بالليل')), add('2026-12-19', '22:00')); // R151 neighbour
}
console.log('ok شراشف/مفارش/بطاطين/لحفة/حصة تسعة شراشف عشرة');

// 3) Stop وقف الأعمال خمسة وثلاثين سنة/إيقاف التنفيذ خمسة وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ خمسة وثلاثين سنة', hF],
    ['وقف الأعمال خمسة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ خمسة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال خمسة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال خمسة وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال خمسة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال خمسة وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال خمسة وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ خمسة وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ خمسة وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال خمسة وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال خمسة وثلاثين سنة', []],
    ['وقف الأعمال خمسة وثلاثين سنة', []],
    ['إيقاف التنفيذ خمسة وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال خمسة وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ خمسة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال خمسة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وثلاثين سنين', hF],
    ['إيقاف التنفيذ خمسة وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ خمسة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ خمسة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمسة وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال خمس وثلاثين سنة', hF],
    ['وقف الأعمال خمسة وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال أربعة وثلاثين سنة', 'وقف الأعمال أربعة وثلاثين سنة']) { // R151 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال خمسة وثلاثين سنة/إيقاف التنفيذ خمسة وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر القصصي كلها (+ أنشطة القص)
{
  for (const q of ['هي سلمت أنشطة المعسكر القصصي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر القصصي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم القصصي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر القص كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم القص كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة القصصية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة القصصية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة القص كلها النهاردة يا بودي',
    'هي قدمت أنشطة القص كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر القصصي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر القصصي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة القصصية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر السردي كلها النهاردة يا بودي', // R151 neighbour
    'هي سلمت الأنشطة السردية كلها النهاردة يا بودي']) // R151 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر القصصي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر القصصي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة القصصية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر القصصي كلها');

// 5) Subjects هندسة الإنتاج الكيميائي/اللغة الطاجيكية الحديثة/علم العناكب البرية
// (الدوائي/التركمانية/النمل البري R151 neighbours; الطاجيكية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج الكيميائي', 'هندسة الإنتاج الكيميائي الحديثة',
    'الإنتاج الكيميائي', 'اللغة الطاجيكية الحديثة', 'الطاجيكية الحديثة',
    'اللغة الطاجيكية', 'هندسة الإنتاج الدوائي', 'اللغة التركمانية الحديثة',
    'التركمانية الحديثة', 'علم العناكب البرية', 'العناكب البرية',
    'علم النمل البري', 'اللغة التركمانية الحديثة', 'علم العناكب']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الكيميائي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الطاجيكية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم العناكب البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الدوائي 9')), grade('l5', 's1', 9)); // R151 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة التركمانية الحديثة 9')), grade('l5', 's1', 9)); // R151 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم العناكب 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النمل البري 9')), grade('l5', 's1', 9)); // R151 neighbour
}
console.log('ok هندسة الإنتاج الكيميائي/اللغة الطاجيكية الحديثة/علم العناكب البرية');

// 6) Future عندها معسكر قصصي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر قصصي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر القصصي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر القص الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم قصصي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم القصصي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم القص الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم القصصي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر القصصي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم القص الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم قصصي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر قصصي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر سردي شتوي الجاي', hF, 'lf1'], // R151 neighbour
    ['هي عندها المعسكر السردي الشتوي الجاي', hF, 'lf1'], // R151 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم قصصي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر قصصي شتوي الجاي');

// 7) Last money آخر مبلغ اتنقش لي منها / آخر نقش منها NULL fresh
// (نحت R151 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتنقش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقش منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقش لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر نقش منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقش لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقش منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنقش لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنقش لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنقش لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنقشت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقشي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنحت لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R151 neighbour
    ['آخر نحت منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R151 neighbour
    ['آخر نقشات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقش اتنقش لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر نقشة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نحت منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R151 neighbour
    ['آخر نحت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نحت منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر نحتات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R151 neighbour
    ['آخر مبلغ اتنحت لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتنقش لي منها بالظبط/نقش منها يا بودي');

// 8) Compound تلاتة وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تلاتة وسبعين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تلاتة وسبعين وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة تلاتة وسبعين وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة تلاتة وسبعين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وسبعين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة تلاتة وسبعين وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وسبعين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة تلاتة وسبعين وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة تلاتة وسبعين وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وسبعين إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة تلاتة وسبعين إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة تلاتة وسبعين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تلاتة وسبعين وخمسين ظهراً', '01:50', []],
    ['حصة ليها بكرة تلاتة وسبعين وخمسين ظهراً', '01:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وسبعين إلا خمسين ظهراً', '00:10', []],
    ['حصة ليها بكرة تلاتة وسبعين إلا خمسين ظهراً', '00:10', hF],
    ['حصة لجودي محمود بكرة تلاتة وسبعون وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين بالليل', '00:50', []], // R151 neighbour
    ['حصة ليها بكرة اتنين وسبعين وخمسين ظهراً', '00:50', hF], // R151 neighbour
    ['حصة لجودي محمود بكرة اتنين وسبعين وخمسين بالليل', '00:50', []], // R151 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تلاتة وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الشريف fresh gone=false;
// الخادم الوفي/المرافق الأمين already worked + الخادم الأمين/المرافق الشريف/المعاون النبيل R151 neighbours)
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
    { status: 'وصول الخادم الوفي اتقفل نهائيا' }, // probed already-working neighbour
    { status: 'وصول الخادم الوفي اتقفل' },
    { status: 'وصول_الخادم_الوفي_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الوفي_اتقفل' },
    { status: 'وصول خادم وفي اتقفل نهائيا' },
    { status: 'وصول_خادم_وفي_اتقفل' },
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // probed already-working neighbour
    { status: 'وصول المرافق الأمين اتقفل' },
    { status: 'وصول_المرافق_الأمين_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الأمين_اتقفل' },
    { status: 'وصول مرافق أمين اتقفل نهائيا' },
    { status: 'وصول_مرافق_أمين_اتقفل' },
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الشريف اتقفل' },
    { status: 'وصول_المعاون_الشريف_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الشريف_اتقفل' },
    { status: 'وصول معاون شريف اتقفل نهائيا' },
    { status: 'وصول_معاون_شريف_اتقفل' },
    { status: 'وصول الخادم الأمين اتقفل نهائيا' }, // R151 neighbour
    { status: 'وصول_المرافق_الشريف_اتقفل_نهائيا' }, // R151 neighbour
    { status: 'وصول المعاون النبيل اتقفل نهائيا' }, // R151 neighbour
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
console.log('ok portal وصول الخادم الوفي/المرافق الأمين/المعاون الشريف اتقفل نهائيا');
console.log('review23Round152Boody20261221: all passed');
