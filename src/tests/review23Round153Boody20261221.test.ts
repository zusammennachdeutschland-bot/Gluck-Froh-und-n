/**
 * Review23 ROUND153 — Boody/students/portal. NEW only,
 * deduped vs R151+R152 (checklist). Probe-verified before
 * fix: camp الحكاية/الحكائي NULL, أنشطة الحكاية/الأنشطة
 * الحكائية NULL; سجاجيد/سجادة + موكيتة PAYMENT
 * (سجاد/سجادتين/موكيتات/موكيت/موكيتين already worked);
 * ستة وثلاثين سنة NULL both branches; أنشطة المعسكر
 * الحكائي كلها NULL; هندسة الإنتاج المعدني/علم
 * العقارب البرية PAYMENT + الأوزبكية الحديثة bare
 * PAYMENT (اللغة الأوزبكية الحديثة already grade);
 * معسكر حكائي شتوي الجاي NULL; آخر مبلغ اتثقب/آخر ثقب
 * منها NULL fresh (نقش R152 neighbour);
 * أربعة وسبعين وخمسين NULL/clarify; knecht المعاون
 * الوفي already worked all four places (R148, neighbour)
 * + fresh الخادم/المرافق/المعاون الكريم gone=false.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round153Boody20261221.test.ts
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

// 1) Exception معسكر الحكاية الشتوي/المعسكر الحكائي الشتوي + أنشطة الحكاية/الأنشطة الحكائية
{
  for (const q of ['شاركوا في معسكر الحكاية الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر الحكاية الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الحكائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر حكائي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم الحكاية الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الحكائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم حكائي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر الحكاية الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الحكائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر القصصي الشتوي ما عدا عمر إيهاب', // R152 neighbour
    'حضروا المخيم القصصي الشتوي ما عدا عمر إيهاب']) // R152 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر الحكاية الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الحكائي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر الحكاية الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر حكائي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم الحكاية الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الحكائي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الحكائي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر الحكاية الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر القصصي الشتوي غير عمر إيهاب']) // R152 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة الحكاية ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة الحكاية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحكائية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الحكائية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة القصصية ما عدا عمر إيهاب']) // R152 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة الحكاية غير عمر إيهاب',
    'محدش قدم أنشطة الحكاية غير عمر إيهاب',
    'محدش سلم الأنشطة الحكائية غير عمر إيهاب',
    'محدش قدم الأنشطة الحكائية غير عمر إيهاب',
    'محدش سلم الأنشطة القصصية غير عمر إيهاب']) // R152 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر الحكاية الشتوي');

// 2) Corrections سجاجيد/سجادة + موكيتة (probed PAYMENT fresh; سجاد/سجادتين/موكيتات/موكيت/موكيتين already worked); شراشف/مفارش/بطاطين/لحفة R152 neighbours
{
  for (const w of ['سجاجيد', 'سجادة', 'سجادتين', 'سجاد',
    'موكيتة', 'موكيتتين', 'موكيتات', 'موكيت', 'موكيتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية سجاجيد تسعة',
    'جودي محمود جابت في هندسة الإنتاج المعدني 8 سجاجيد 9',
    'جودي محمود جابت 8 سجادة 9 في هندسة الإنتاج المعدني',
    'جودي محمود جابت في اللغة الأوزبكية الحديثة 8 موكيتة 9',
    'جودي محمود جابت في علم العقارب البرية 8 موكيتات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['سجاجيد', 'سجادة', 'سجاد', 'موكيتة', 'موكيتات', 'موكيت', 'موكيتين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة سجاجيد عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سجاجيد عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سجادة اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة موكيتة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة موكيتات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شراشف 9')), grade('l5', 's1', 8)); // R152 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفارش 9')), grade('l5', 's1', 8)); // R152 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بطاطين 9')), grade('l5', 's1', 8)); // R152 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لحفة 9')), grade('l5', 's1', 8)); // R152 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شراشف عشرة بالليل')), add('2026-12-19', '22:00')); // R152 neighbour
}
console.log('ok سجاجيد/سجادة/موكيتة/موكيتات/حصة تسعة سجاجيد عشرة');

// 3) Stop وقف الأعمال ستة وثلاثين سنة/إيقاف التنفيذ ستة وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وثلاثين سنة', hF],
    ['وقف الأعمال ستة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ستة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ستة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ستة وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال ستة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ستة وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ستة وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ستة وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ستة وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ستة وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ستة وثلاثين سنة', []],
    ['وقف الأعمال ستة وثلاثين سنة', []],
    ['إيقاف التنفيذ ستة وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال ستة وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ستة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ستة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وثلاثين سنين', hF],
    ['إيقاف التنفيذ ستة وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ست وثلاثين سنة', hF],
    ['وقف الأعمال ستة وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال خمسة وثلاثين سنة', 'وقف الأعمال خمسة وثلاثين سنة']) { // R152 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال ستة وثلاثين سنة/إيقاف التنفيذ ستة وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الحكائي كلها (+ أنشطة الحكاية)
{
  for (const q of ['هي سلمت أنشطة المعسكر الحكائي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الحكائي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الحكائي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر الحكاية كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم الحكاية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الحكائية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الحكائية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة الحكاية كلها النهاردة يا بودي',
    'هي قدمت أنشطة الحكاية كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الحكائي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الحكائي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الحكائية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر القصصي كلها النهاردة يا بودي', // R152 neighbour
    'هي سلمت الأنشطة القصصية كلها النهاردة يا بودي']) // R152 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الحكائي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الحكائي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الحكائية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الحكائي كلها');

// 5) Subjects هندسة الإنتاج المعدني/اللغة الأوزبكية الحديثة/علم العقارب البرية
// (الكيميائي/الطاجيكية/العناكب البرية R152 neighbours; الأوزبكية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج المعدني', 'هندسة الإنتاج المعدني الحديثة',
    'الإنتاج المعدني', 'اللغة الأوزبكية الحديثة', 'الأوزبكية الحديثة',
    'اللغة الأوزبكية', 'هندسة الإنتاج الكيميائي', 'اللغة الطاجيكية الحديثة',
    'الطاجيكية الحديثة', 'علم العقارب البرية', 'العقارب البرية',
    'علم العناكب البرية', 'اللغة الطاجيكية الحديثة', 'علم العقارب']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج المعدني 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأوزبكية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم العقارب البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الكيميائي 9')), grade('l5', 's1', 9)); // R152 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الطاجيكية الحديثة 9')), grade('l5', 's1', 9)); // R152 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم العقارب 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم العناكب البرية 9')), grade('l5', 's1', 9)); // R152 neighbour
}
console.log('ok هندسة الإنتاج المعدني/اللغة الأوزبكية الحديثة/علم العقارب البرية');

// 6) Future عندها معسكر حكائي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر حكائي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الحكائي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر الحكاية الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم حكائي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحكائي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم الحكاية الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحكائي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الحكائي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم الحكاية الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم حكائي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر حكائي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر قصصي شتوي الجاي', hF, 'lf1'], // R152 neighbour
    ['هي عندها المعسكر القصصي الشتوي الجاي', hF, 'lf1'], // R152 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم حكائي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر حكائي شتوي الجاي');

// 7) Last money آخر مبلغ اتثقب لي منها / آخر ثقب منها NULL fresh
// (نقش R152 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتثقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر ثقب منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثقب لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر ثقب منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثقب لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر ثقب منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتثقب لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتثقب لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتثقب لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتثقبت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثقبي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R152 neighbour
    ['آخر نقش منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R152 neighbour
    ['آخر ثقبات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر ثقب اتثقب لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر ثقبة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقش منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R152 neighbour
    ['آخر نقش منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقش منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر نقشات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R152 neighbour
    ['آخر مبلغ اتنقش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتثقب لي منها بالظبط/ثقب منها يا بودي');

// 8) Compound أربعة وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة أربعة وسبعين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة أربعة وسبعين وخمسين بالليل', '02:50', []],
    ['حصة ليها بكرة أربعة وسبعين وخمسين بالليل', '02:50', hF],
    ['ضيف حصة ليها بكرة أربعة وسبعين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة أربعة وسبعين وخمسين الصبح', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة أربعة وسبعين وخمسين العشا', '02:50', []],
    ['حصة ليها بكرة أربعة وسبعين وخمسين المغرب', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعين إلا خمسين بالليل', '01:10', []],
    ['حصة ليها بكرة أربعة وسبعين إلا خمسين بالليل', '01:10', hF],
    ['حصة لجودي محمود بكرة الساعة أربعة وسبعين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة أربعة وسبعين وخمسين ظهراً', '02:50', []],
    ['حصة ليها بكرة أربعة وسبعين وخمسين ظهراً', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعين إلا خمسين ظهراً', '01:10', []],
    ['حصة ليها بكرة أربعة وسبعين إلا خمسين ظهراً', '01:10', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعون وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة تلاتة وسبعين وخمسين بالليل', '01:50', []], // R152 neighbour
    ['حصة ليها بكرة تلاتة وسبعين وخمسين ظهراً', '01:50', hF], // R152 neighbour
    ['حصة لجودي محمود بكرة تلاتة وسبعين إلا خمسين بالليل', '00:10', []], // R152 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة أربعة وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الوفي already worked all four
// places R148 neighbour; fresh الخادم/المرافق/المعاون الكريم gone=false)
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
    { status: 'وصول المعاون الوفي اتقفل نهائيا' }, // probed already-working neighbour
    { status: 'وصول المعاون الوفي اتقفل' },
    { status: 'وصول_المعاون_الوفي_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الوفي_اتقفل' },
    { status: 'وصول معاون وفي اتقفل نهائيا' },
    { status: 'وصول_معاون_وفي_اتقفل' },
    { status: 'وصول الخادم الكريم اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم الكريم اتقفل' },
    { status: 'وصول_الخادم_الكريم_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الكريم_اتقفل' },
    { status: 'وصول خادم كريم اتقفل نهائيا' },
    { status: 'وصول_خادم_كريم_اتقفل' },
    { status: 'وصول المرافق الكريم اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق الكريم اتقفل' },
    { status: 'وصول_المرافق_الكريم_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الكريم_اتقفل' },
    { status: 'وصول مرافق كريم اتقفل نهائيا' },
    { status: 'وصول_مرافق_كريم_اتقفل' },
    { status: 'وصول المعاون الكريم اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الكريم اتقفل' },
    { status: 'وصول_المعاون_الكريم_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الكريم_اتقفل' },
    { status: 'وصول معاون كريم اتقفل نهائيا' },
    { status: 'وصول_معاون_كريم_اتقفل' },
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R152 neighbour
    { status: 'وصول_الخادم_الوفي_اتقفل_نهائيا' }, // R152 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R152 neighbour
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
console.log('ok portal وصول المعاون الوفي/الخادم الكريم/المرافق الكريم/المعاون الكريم اتقفل نهائيا');
console.log('review23Round153Boody20261221: all passed');
