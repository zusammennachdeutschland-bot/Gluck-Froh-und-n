/**
 * Review23 ROUND164 — Boody/students/portal. NEW only,
 * deduped vs R162-R163 (checklist thru R163). Probe-verified before
 * fix: camp مسرحي/سينمائي + أنشطة مسرحية/سينمائية/المعسكر
 * المسرحي NULL (الأنشطة المسرحية definite probed already-working,
 * neighbour); أواني/إناء/أباريق/إبريق bare probed already-grade
 * (held, swapped) -> أواني تقديم/إناء تقديم/إناءين تقديم/أواني
 * التقديم + أباريق تقديم/إبريق تقديم/إبريقين تقديم PAYMENT fresh;
 * سبعة/سبع وأربعين سنة NULL both branches; أنشطة المعسكر
 * المسرحي/السينمائي كلها NULL; هندسة الإنتاج الورقي/اللغة
 * الأوسيتية الحديثة bare/علم الوشق البرية PAYMENT; معسكر
 * مسرحي/سينمائي شتوي الجاي NULL; آخر مبلغ اتنطر/آخر نطر منها
 * NULL fresh; خمسة وثمانين وخمسين NULL; knecht الخادم/المرافق/
 * المعاون المحترم gone=false all four places (المحترم R163
 * neighbour held; الرزين probed gone=false, not taken).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round164Boody20261221.test.ts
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


// 1) Exception معسكر مسرحي/سينمائي شتوي + أنشطة مسرحية/سينمائية
{
  for (const q of ['شاركوا في معسكر مسرحي شتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر مسرحي شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المسرحي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم مسرحي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم المسرحي الشتوي ما عدا عمر إيهاب',
    'حضروا معسكر مسرحي شتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم المسرحي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر سينمائي شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر السينمائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم سينمائي شتوي ما عدا عمر إيهاب',
    'حضروا المخيم السينمائي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الطبيعي الشتوي ما عدا عمر إيهاب', // R162 neighbour
    'شاركوا في المعسكر التقليدي الشتوي ما عدا عمر إيهاب', // R161 neighbour
    'شاركوا في معسكر فني شتوي ما عدا عمر إيهاب', // probed already-working neighbour
    'شاركوا في معسكر حرفي شتوي ما عدا عمر إيهاب', // R163 neighbour
    'شاركوا في معسكر يدوي شتوي ما عدا عمر إيهاب']) // R163 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر مسرحي شتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم السينمائي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر مسرحي شتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر مسرحي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم سينمائي شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر المسرحي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم السينمائي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر سينمائي شتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الطبيعي الشتوي غير عمر إيهاب']) // R162 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة مسرحية ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة مسرحية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المسرحية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المسرحية ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر المسرحي ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم المسرحي ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة سينمائية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة السينمائية ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر السينمائي ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم السينمائي ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الطبيعية ما عدا عمر إيهاب', // R162 neighbour
    'كلهم سلموا الأنشطة التقليدية ما عدا عمر إيهاب']) // R161 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة مسرحية غير عمر إيهاب',
    'محدش قدم أنشطة مسرحية غير عمر إيهاب',
    'محدش سلم الأنشطة المسرحية غير عمر إيهاب',
    'محدش سلم أنشطة المعسكر المسرحي غير عمر إيهاب',
    'محدش قدم أنشطة المخيم السينمائي غير عمر إيهاب',
    'محدش سلم الأنشطة السينمائية غير عمر إيهاب',
    'محدش سلم الأنشطة الطبيعية غير عمر إيهاب']) // R162 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر مسرحي/سينمائي شتوي');

// 2) Corrections أواني تقديم/إناء تقديم + أباريق تقديم/إبريق تقديم (bare أواني/أباريق probed held, swapped)
{
  for (const w of ['أواني تقديم', 'إناء تقديم', 'إناءين تقديم', 'أواني التقديم',
    'إناء التقديم', 'أباريق تقديم', 'إبريق تقديم', 'إبريقين تقديم',
    'أباريق التقديم', 'إبريق التقديم']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية أواني تقديم تسعة',
    'جودي محمود جابت في هندسة الإنتاج الورقي 8 أواني تقديم 9',
    'جودي محمود جابت 8 إبريق تقديم 9 في هندسة الإنتاج الورقي',
    'جودي محمود جابت في اللغة الأوسيتية الحديثة 8 إناء تقديم 9',
    'جودي محمود جابت في علم الوشق البرية 8 أباريق تقديم 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['أواني تقديم', 'إناء تقديم', 'أباريق تقديم', 'إبريق تقديم', 'إبريقين تقديم'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة أواني تقديم عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أباريق تقديم عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة إناء تقديم اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة إبريق تقديم عشرين بالليل')), add('2026-12-19', '08:00'));
  for (const w of ['أواني', 'إناء', 'أباريق', 'إبريق', 'أطباق تقديم', 'طبق تقديم', 'سلطانيات', 'سلطانية', 'صواني', 'مصافي'])
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w); // held/R163/R162 neighbours
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أطباق تقديم عشرة بالليل')), add('2026-12-19', '22:00')); // R163 neighbour
}
console.log('ok أواني تقديم/أباريق تقديم/حصة تسعة أواني تقديم عشرة');

// 3) Stop وقف الأعمال سبعة وأربعين سنة/إيقاف التنفيذ سبعة وأربعين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وأربعين سنة', hF],
    ['وقف الأعمال سبعة وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبعة وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعة وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعة وأربعين سنة', hF],
    ['من فضلك وقف الأعمال سبعة وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعة وأربعين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعة وأربعين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعة وأربعين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعة وأربعين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سبعة وأربعين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سبعة وأربعين سنة', []],
    ['وقف الأعمال سبعة وأربعين سنة', []],
    ['إيقاف التنفيذ سبعة وأربعين سنة', []],
    ['امسح جودي محمود وقف الأعمال سبعة وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سبعة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سبعة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وأربعين سنين', hF],
    ['إيقاف التنفيذ سبعة وأربعين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة واربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعة واربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة وأربعون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة واربعون سنة', hF],
    ['وقف الأعمال سبعة واربعين سنة', []],
    ['وقف الأعمال سبع وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبع وأربعين سنة', hF],
    ['إيقاف التنفيذ سبع وأربعين سنين', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال خمسة وأربعين سنة', 'وقف الأعمال خمسة وأربعين سنة', // R163 neighbour
    'قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعين سنة', 'وقف الأعمال أربعة وأربعين سنة']) { // R161 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('ايوه', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال سبعة وأربعين سنة/إيقاف التنفيذ سبعة وأربعين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر المسرحي/السينمائي كلها
{
  for (const q of ['هي سلمت أنشطة المعسكر المسرحي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر المسرحي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم المسرحي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم المسرحي كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المسرحية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المسرحية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة مسرحية كلها النهاردة يا بودي',
    'هي قدمت أنشطة مسرحية كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر المسرحي النهاردة يا بودي خلاص',
    'هي سلمت أنشطة المعسكر السينمائي كلها النهاردة يا بودي',
    'هي قدمت الأنشطة السينمائية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة سينمائية كلها النهاردة يا بودي',
    'جودي محمود سلمت أنشطة المعسكر المسرحي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة السينمائية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الطبيعي كلها النهاردة يا بودي', // R162 neighbour
    'هي سلمت أنشطة المعسكر التقليدي كلها النهاردة يا بودي']) // R161 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر المسرحي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر المسرحي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة السينمائية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر المسرحي كلها');

// 5) Subjects هندسة الإنتاج الورقي/اللغة الأوسيتية الحديثة/الدارغينية/علم الوشق البرية
{
  for (const kind of ['هندسة الإنتاج الورقي', 'هندسة الإنتاج الورقي الحديثة',
    'الإنتاج الورقي', 'اللغة الأوسيتية الحديثة', 'الأوسيتية الحديثة',
    'اللغة الأوسيتية', 'علم الوشوق البرية', 'الوشوق البرية',
    'علم الوشوق', 'علم الوشق البرية', 'الوشق البرية', 'علم الوشق']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الورقي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأوسيتية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الوشق البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الجلدي 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الشركسية الحديثة 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأبخازية الحديثة 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الضباع البرية 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج النسيجي 9')), grade('l5', 's1', 9)); // R161 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثعالب البرية 9')), grade('l5', 's1', 9)); // R161 neighbour
}
console.log('ok هندسة الإنتاج الورقي/اللغة الأوسيتية الحديثة/علم الوشق البرية');

// 6) Future عندها معسكر مسرحي/سينمائي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر مسرحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر المسرحي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم مسرحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المسرحي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المسرحي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر المسرحي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم مسرحي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['هي عندها معسكر سينمائي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم السينمائي الشتوي الجاي', hF, 'lf1'],
    ['جودي محمود عندها مخيم مسرحي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر مسرحي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر طبيعي شتوي الجاي', hF, 'lf1'], // R162 neighbour
    ['هي عندها معسكر تقليدي شتوي الجاي', hF, 'lf1'], // R161 neighbour
    ['هي عندها معسكر فني شتوي الجاي', hF, 'lf1'], // probed already-working neighbour
    ['هي عندها معسكر حرفي شتوي الجاي', hF, 'lf1'], // R163 neighbour
    ['هي عندها معسكر يدوي شتوي الجاي', hF, 'lf1'], // R163 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم مسرحي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر مسرحي شتوي الجاي');

// 7) Last money آخر مبلغ اتنطر لي منها / آخر نطر منها NULL fresh
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتنطر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نطر منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنطر لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر نطر منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنطر لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر نطر منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنطر لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنطر لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنطر لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنطرت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنطري منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نطرات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نطرة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نطر اتنطر لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتهبش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R162 neighbour
    ['آخر هبش منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R162 neighbour
    ['آخر مبلغ اتهبد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R161 neighbour
    ['آخر هبد منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R161 neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتنطر لي منها بالظبط/نطر منها يا بودي');

// 8) Compound خمسة وثمانين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمسة وثمانين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وثمانين وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة خمسة وثمانين وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة خمسة وثمانين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وثمانين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة خمسة وثمانين وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وثمانين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وثمانين وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة خمسة وثمانين وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وثمانين إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة خمسة وثمانين إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمسة وثمانين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وثمانين وخمسين ظهراً', '13:50', []],
    ['حصة ليها بكرة خمسة وثمانين وخمسين ظهراً', '13:50', hF],
    ['حصة لجودي محمود بكرة خمسة وثمانين إلا خمسين ظهراً', '12:10', []],
    ['حصة ليها بكرة خمسة وثمانين إلا خمسين ظهراً', '12:10', hF],
    ['حصة لجودي محمود بكرة خمسة وثمانون وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وثمانين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تلاتة وثمانين وخمسين بالليل', '11:50', []], // R162 neighbour
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين بالليل', '10:50', []], // R161 neighbour
    ['حصة ليها بكرة تلاتة وثمانين وخمسين ظهراً', '11:50', hF], // R162 neighbour
    ['حصة لجودي محمود بكرة تلاتة وثمانين إلا خمسين بالليل', '10:10', []], // R162 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمسة وثمانين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht المحترم combos in all four places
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
    { status: 'وصول الخادم المحترم اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم المحترم اتقفل' },
    { status: 'وصول_الخادم_المحترم_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_المحترم_اتقفل' },
    { status: 'وصول خادم محترم اتقفل نهائيا' },
    { status: 'وصول_خادم_محترم_اتقفل' },
    { status: 'وصول المرافق المحترم اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق المحترم اتقفل' },
    { status: 'وصول_المرافق_المحترم_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_المحترم_اتقفل' },
    { status: 'وصول مرافق محترم اتقفل نهائيا' },
    { status: 'وصول_مرافق_محترم_اتقفل' },
    { status: 'وصول المعاون المحترم اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون المحترم اتقفل' },
    { status: 'وصول_المعاون_المحترم_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_المحترم_اتقفل' },
    { status: 'وصول معاون محترم اتقفل نهائيا' },
    { status: 'وصول_معاون_محترم_اتقفل' },
    { status: 'وصول الخادم المحترم اتقفل نهائيا' },
    { status: 'وصول الخادم الوقور اتقفل نهائيا' }, // R163 neighbour
    { status: 'وصول المرافق الوقور اتقفل نهائيا' }, // R163 neighbour
    { status: 'وصول المعاون الوقور اتقفل نهائيا' }, // R163 neighbour
    { status: 'وصول الخادم المتواضع اتقفل نهائيا' }, // R162 neighbour
    { status: 'وصول المرافق المتواضع اتقفل نهائيا' }, // R162 neighbour
    { status: 'وصول المعاون المتواضع اتقفل نهائيا' }, // R162 neighbour
    { status: 'وصول_الخادم_المهذب_اتقفل_نهائيا' }, // R161 neighbour
    { status: 'وصول المرافق المهذب اتقفل نهائيا' }, // R161 neighbour
    { status: 'وصول المعاون الوديع اتقفل نهائيا' }, // R160 neighbour
    { magd_access_gesperrt: true }, // neighbour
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
      assert.ok(!/https?:|portal|token/i.test(r?.reply || ''), `no link leak ${JSON.stringify(extra)}`);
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
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخادم/المرافق/المعاون المحترم اتقفل نهائيا');
console.log('review23Round164Boody20261221: all passed');
