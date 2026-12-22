/**
 * Review23 ROUND154 — Boody/students/portal. NEW only,
 * deduped vs R152+R153 (checklist thru R153). Probe-verified before
 * fix: camp الأسطورة/الأسطوري NULL, أنشطة الأسطورة/الأنشطة
 * الأسطورية NULL; كراسي/كرسي/كرسيين + ترابيزات/ترابيزة/ترابيزتين
 * PAYMENT fresh (طاولات/كنبات/سراير already worked);
 * سبعة وثلاثين سنة NULL both branches; أنشطة المعسكر
 * الأسطوري كلها NULL; هندسة الإنتاج البترولي/علم
 * الثعابين البرية PAYMENT + الكازاخية الحديثة bare
 * PAYMENT (الزراعي/الحيواني + اللغة الكازاخية الحديثة
 * already grade, held neighbours);
 * معسكر أسطوري شتوي الجاي NULL; آخر مبلغ اتخرم/آخر خرم
 * منها NULL fresh (ثقب R153 neighbour);
 * خمسة وسبعين وخمسين NULL/clarify; knecht المعاون
 * الكريم already worked all four places (R153, neighbour)
 * + fresh الخادم/المرافق/المعاون الطيب gone=false.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round154Boody20261221.test.ts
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

// 1) Exception معسكر الأسطورة الشتوي/المعسكر الأسطوري الشتوي + أنشطة الأسطورة/الأنشطة الأسطورية
{
  for (const q of ['شاركوا في معسكر الأسطورة الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر الأسطورة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الأسطوري الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر أسطوري شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم الأسطورة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الأسطوري الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم أسطوري شتوي ما عدا عمر إيهاب',
    'حضروا معسكر الأسطورة الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الأسطوري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الحكائي الشتوي ما عدا عمر إيهاب', // R153 neighbour
    'حضروا المخيم الحكائي الشتوي ما عدا عمر إيهاب']) // R153 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر الأسطورة الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الأسطوري الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر الأسطورة الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر أسطوري شتوي غير عمر إيهاب',
    'محدش شارك في مخيم الأسطورة الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الأسطوري الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الأسطوري الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر الأسطورة الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الحكائي الشتوي غير عمر إيهاب']) // R153 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة الأسطورة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة الأسطورة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الأسطورية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الأسطورية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحكائية ما عدا عمر إيهاب']) // R153 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة الأسطورة غير عمر إيهاب',
    'محدش قدم أنشطة الأسطورة غير عمر إيهاب',
    'محدش سلم الأنشطة الأسطورية غير عمر إيهاب',
    'محدش قدم الأنشطة الأسطورية غير عمر إيهاب',
    'محدش سلم الأنشطة الحكائية غير عمر إيهاب']) // R153 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر الأسطورة الشتوي');

// 2) Corrections كراسي/كرسي/كرسيين + ترابيزات/ترابيزة/ترابيزتين (probed PAYMENT fresh; already worked); سجاجيد/سجادة/موكيتات/موكيتة R153 neighbours
{
  for (const w of ['كراسي', 'كرسي', 'كرسيين', 'كرسي',
    'ترابيزة', 'ترابيزتين', 'ترابيزات', 'ترابيزة', 'ترابيزتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية كراسي تسعة',
    'جودي محمود جابت في هندسة الإنتاج البترولي 8 كراسي 9',
    'جودي محمود جابت 8 كرسي 9 في هندسة الإنتاج البترولي',
    'جودي محمود جابت في اللغة الكازاخية الحديثة 8 ترابيزة 9',
    'جودي محمود جابت في علم الثعابين البرية 8 ترابيزات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['كراسي', 'كرسي', 'كرسي', 'ترابيزة', 'ترابيزات', 'ترابيزة', 'ترابيزتين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة كراسي عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كراسي عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كرسي اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ترابيزة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ترابيزات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سجاجيد 9')), grade('l5', 's1', 8)); // R153 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سجادة 9')), grade('l5', 's1', 8)); // R153 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 موكيتات 9')), grade('l5', 's1', 8)); // R153 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 موكيتة 9')), grade('l5', 's1', 8)); // R153 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سجاجيد عشرة بالليل')), add('2026-12-19', '22:00')); // R153 neighbour
}
console.log('ok كراسي/كرسي/ترابيزة/ترابيزات/حصة تسعة كراسي عشرة');

// 3) Stop وقف الأعمال سبعة وثلاثين سنة/إيقاف التنفيذ سبعة وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وثلاثين سنة', hF],
    ['وقف الأعمال سبعة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبعة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعة وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال سبعة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعة وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعة وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعة وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعة وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سبعة وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سبعة وثلاثين سنة', []],
    ['وقف الأعمال سبعة وثلاثين سنة', []],
    ['إيقاف التنفيذ سبعة وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال سبعة وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سبعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سبعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وثلاثين سنين', hF],
    ['إيقاف التنفيذ سبعة وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبع وثلاثين سنة', hF],
    ['وقف الأعمال سبعة وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال ستة وثلاثين سنة', 'وقف الأعمال ستة وثلاثين سنة']) { // R153 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال سبعة وثلاثين سنة/إيقاف التنفيذ سبعة وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الأسطوري كلها (+ أنشطة الأسطورة)
{
  for (const q of ['هي سلمت أنشطة المعسكر الأسطوري كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الأسطوري كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الأسطوري كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر الأسطورة كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم الأسطورة كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الأسطورية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الأسطورية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة الأسطورة كلها النهاردة يا بودي',
    'هي قدمت أنشطة الأسطورة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الأسطوري النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الأسطوري كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الأسطورية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الحكائي كلها النهاردة يا بودي', // R153 neighbour
    'هي سلمت الأنشطة الحكائية كلها النهاردة يا بودي']) // R153 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الأسطوري كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الأسطوري كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الأسطورية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الأسطوري كلها');

// 5) Subjects هندسة الإنتاج البترولي/اللغة الكازاخية الحديثة/علم الثعابين البرية
// (المعدني/الأوزبكية/العقارب البرية R153 neighbours; الكازاخية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج البترولي', 'هندسة الإنتاج البترولي الحديثة',
    'الإنتاج البترولي', 'اللغة الكازاخية الحديثة', 'الكازاخية الحديثة',
    'اللغة الكازاخية', 'هندسة الإنتاج المعدني', 'اللغة الأوزبكية الحديثة',
    'الأوزبكية الحديثة', 'علم الثعابين البرية', 'الثعابين البرية',
    'علم العقارب البرية', 'اللغة الأوزبكية الحديثة', 'علم الثعابين',
    'هندسة الإنتاج الزراعي', 'هندسة الإنتاج الحيواني', 'الإنتاج الزراعي']) { // last 3 held neighbours
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج البترولي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الكازاخية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثعابين البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج المعدني 9')), grade('l5', 's1', 9)); // R153 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأوزبكية الحديثة 9')), grade('l5', 's1', 9)); // R153 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثعابين 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم العقارب البرية 9')), grade('l5', 's1', 9)); // R153 neighbour
}
console.log('ok هندسة الإنتاج البترولي/اللغة الكازاخية الحديثة/علم الثعابين البرية');

// 6) Future عندها معسكر أسطوري شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر أسطوري شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الأسطوري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر الأسطورة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم أسطوري شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الأسطوري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم الأسطورة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الأسطوري الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الأسطوري الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم الأسطورة الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم أسطوري شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر أسطوري شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر حكائي شتوي الجاي', hF, 'lf1'], // R153 neighbour
    ['هي عندها المعسكر الحكائي الشتوي الجاي', hF, 'lf1'], // R153 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم أسطوري شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر أسطوري شتوي الجاي');

// 7) Last money آخر مبلغ اتخرم لي منها / آخر خرم منها NULL fresh
// (ثقب R153 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتخرم لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر خرم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخرم لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر خرم منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخرم لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر خرم منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتخرم لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتخرم لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتخرم لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتخرمت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخرمي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R153 neighbour
    ['آخر ثقب منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R153 neighbour
    ['آخر خرمات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر خرم اتخرم لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر خرمة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر ثقب منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R153 neighbour
    ['آخر ثقب منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر ثقب منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر ثقبات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R153 neighbour
    ['آخر مبلغ اتثقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتخرم لي منها بالظبط/خرم منها يا بودي');

// 8) Compound خمسة وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمسة وسبعين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة خمسة وسبعين وخمسين بالليل', '03:50', []],
    ['حصة ليها بكرة خمسة وسبعين وخمسين بالليل', '03:50', hF],
    ['ضيف حصة ليها بكرة خمسة وسبعين وخمسين بالليل', '03:50', hF],
    ['حصة لجودي محمود بكرة خمسة وسبعين وخمسين الصبح', '03:50', []],
    ['حصة ليها بكرة خمسة وسبعين وخمسين الصبح', '03:50', hF],
    ['حصة لجودي محمود بكرة خمسة وسبعين وخمسين المغرب', '03:50', []],
    ['حصة لجودي محمود بكرة خمسة وسبعين وخمسين العشا', '03:50', []],
    ['حصة ليها بكرة خمسة وسبعين وخمسين المغرب', '03:50', hF],
    ['حصة لجودي محمود بكرة خمسة وسبعين إلا خمسين بالليل', '02:10', []],
    ['حصة ليها بكرة خمسة وسبعين إلا خمسين بالليل', '02:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمسة وسبعين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة خمسة وسبعين وخمسين ظهراً', '03:50', []],
    ['حصة ليها بكرة خمسة وسبعين وخمسين ظهراً', '03:50', hF],
    ['حصة لجودي محمود بكرة خمسة وسبعين إلا خمسين ظهراً', '02:10', []],
    ['حصة ليها بكرة خمسة وسبعين إلا خمسين ظهراً', '02:10', hF],
    ['حصة لجودي محمود بكرة خمسة وسبعون وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة أربعة وسبعين وخمسين بالليل', '02:50', []], // R153 neighbour
    ['حصة ليها بكرة أربعة وسبعين وخمسين ظهراً', '02:50', hF], // R153 neighbour
    ['حصة لجودي محمود بكرة أربعة وسبعين إلا خمسين بالليل', '01:10', []], // R153 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمسة وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الكريم already worked all four
// places R153 neighbour; fresh الخادم/المرافق/المعاون الطيب gone=false)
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
    { status: 'وصول المعاون الكريم اتقفل نهائيا' }, // probed already-working neighbour
    { status: 'وصول المعاون الكريم اتقفل' },
    { status: 'وصول_المعاون_الكريم_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الكريم_اتقفل' },
    { status: 'وصول معاون كريم اتقفل نهائيا' },
    { status: 'وصول_معاون_كريم_اتقفل' },
    { status: 'وصول الخادم الطيب اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم الطيب اتقفل' },
    { status: 'وصول_الخادم_الطيب_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الطيب_اتقفل' },
    { status: 'وصول خادم طيب اتقفل نهائيا' },
    { status: 'وصول_خادم_طيب_اتقفل' },
    { status: 'وصول المرافق الطيب اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق الطيب اتقفل' },
    { status: 'وصول_المرافق_الطيب_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الطيب_اتقفل' },
    { status: 'وصول مرافق طيب اتقفل نهائيا' },
    { status: 'وصول_مرافق_طيب_اتقفل' },
    { status: 'وصول المعاون الطيب اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الطيب اتقفل' },
    { status: 'وصول_المعاون_الطيب_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الطيب_اتقفل' },
    { status: 'وصول معاون طيب اتقفل نهائيا' },
    { status: 'وصول_معاون_طيب_اتقفل' },
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R153 neighbour
    { status: 'وصول_الخادم_الكريم_اتقفل_نهائيا' }, // R153 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R153 neighbour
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
console.log('ok portal وصول المعاون الكريم/الخادم الطيب/المرافق الطيب/المعاون الطيب اتقفل نهائيا');
console.log('review23Round154Boody20261221: all passed');
