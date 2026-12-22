/**
 * Review23 ROUND138 — Boody/students/portal. NEW only,
 * deduped vs R136+R137 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (التأهيلي/التدريبي already
 * worked neighbours, التأسيسي exception wrong-present/
 * NULL + pronoun/future NULL; بلاط/بلاطات + أرضيات/أرضية
 * PAYMENT, lesson NULL; واحد وعشرين سنة NULL both
 * branches; أنشطة المعسكر/المخيم/الأنشطة كلها NULL;
 * اللغة النرويجية الحديثة/علم الأعشاب البحرية/هندسة
 * الأعشاب البحرية PAYMENT, هندسة المناجم/علم الطحالب
 * الحمراء neighbours; المعسكر الشتوي الجاي definite NULL,
 * bare معسكر شتوي الجاي worked neighbour; اتكشف لي/كشفة
 * NULL; خمسين وخمسين NULL/clarify; knecht base + الخادم/
 * العامل already worked neighbours, الأجير/عامل المنزل/
 * مدبر المنزل/الصبي resurrected in guards).
 * Fresh: المعسكر/المخيم التأسيسي الشتوي + الأنشطة
 * التأسيسية ما عدا/غير; بلاط/أرضيات corrections;
 * وقف الأعمال واحد وعشرين سنة/إيقاف التنفيذ واحد وعشرين
 * سنة; هي سلمت/قدمت أنشطة المعسكر كلها;
 * هندسة الأعشاب البحرية/اللغة النرويجية الحديثة/علم
 * الأعشاب البحرية 9; المعسكر الشتوي الجاي definite;
 * آخر مبلغ اتكشف لي/آخر كشفة منها; خمسين وخمسين
 * compound (ليها+ظهراً+إلا خمسين);
 * knecht_access_gesperrt/وصول الأجير اتقفل four guards
 * (الأجير/عامل المنزل/مدبر المنزل/الصبي subforms,
 * bare + نهائيا).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round138Boody20261221.test.ts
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


// 1) Exception المعسكر/المخيم التأسيسي الشتوي + الأنشطة التأسيسية
{
  for (const q of ['شاركوا في المعسكر التأسيسي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التأسيسي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تأسيسي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التأسيسي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تأسيسي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التأسيسي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التأسيسي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التأسيسي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التأسيسي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الإعدادي الشتوي ما عدا عمر إيهاب', // R137 neighbour
    'حضروا المخيم الإعدادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التأهيلي الشتوي ما عدا عمر إيهاب', // probed already-working neighbour
    'شاركوا في المعسكر التدريبي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التأسيسي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التأسيسي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التأسيسي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تأسيسي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التأسيسي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التأسيسي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التأسيسي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التأسيسي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التأسيسي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التأسيسي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم التأسيسي الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الإعدادي الشتوي غير عمر إيهاب', // R137 neighbour
    'محدش شارك في المعسكر التأهيلي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التأسيسية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التأسيسية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الإعدادية ما عدا عمر إيهاب']) // R137 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التأسيسية غير عمر إيهاب',
    'محدش قدم الأنشطة التأسيسية غير عمر إيهاب',
    'محدش سلم الأنشطة الإعدادية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء المعسكر التأسيسي الشتوي/المخيم التأسيسي الشتوي');

// 2) Corrections بلاط/بلاطات/بلاطتين + أرضيات/أرضية/أرضيتين
{
  for (const q of ['جودي محمود جابت 8 بلاط 9', 'جودي محمود جابت 8 بلاطات 9',
    'جودي محمود جابت 8 بلاطتين 9', 'جودي محمود جابت ثمانية بلاط تسعة',
    'جودي محمود جابت ثمانية بلاطات تسعة',
    'جودي محمود جابت في هندسة الأعشاب البحرية 8 بلاط 9',
    'جودي محمود جابت 8 بلاط 9 في هندسة الأعشاب البحرية',
    'جودي محمود جابت في اللغة النرويجية الحديثة 8 بلاطات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة بلاط عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة بلاطات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة بلاط عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  for (const q of ['جودي محمود جابت 8 أرضيات 9', 'جودي محمود جابت 8 أرضية 9',
    'جودي محمود جابت 8 أرضيتين 9', 'جودي محمود جابت ثمانية أرضية تسعة'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة أرضيات عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أرضية عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة بلاط عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة بلاط اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة بلاط عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة بلاط عشرين ظهراً')), add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 بلاط 9', 'جودي محمود جابت 8 أرضية 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أسوار 9')), grade('l5', 's1', 8)); // R137 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أقبية 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 درابزين 9')), grade('l5', 's1', 8)); // R136 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أسوار عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok بلاط/بلاطات/أرضيات/حصة تسعة بلاط عشرة');

// 3) Stop وقف الأعمال واحد وعشرين سنة/إيقاف التنفيذ واحد وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وعشرين سنة', hF],
    ['وقف الأعمال واحد وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ واحد وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال واحد وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال واحد وعشرين سنة', hF],
    ['من فضلك وقف الأعمال واحد وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال واحد وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال واحد وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ واحد وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ واحد وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال واحد وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال واحد وعشرين سنة', []],
    ['وقف الأعمال واحد وعشرين سنة', []],
    ['إيقاف التنفيذ واحد وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال واحد وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ واحد وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال واحد وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وعشرين سنين', hF],
    ['إيقاف التنفيذ واحد وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال واحد وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحد وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال إحدى وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ واحدة وعشرين سنة', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال عشرين سنة', 'وقف الأعمال عشرين سنة']) { // R137 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال واحد وعشرين سنة/إيقاف التنفيذ واحد وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر كلها (+ الأنشطة التأسيسية)
{
  for (const q of ['هي سلمت أنشطة المعسكر كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر كلها النهاردة يا بودي خلاص',
    'هي قدمت أنشطة المعسكر كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر كلها في الحصة النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر كلها النهاردة في الحصة خلاص',
    'هي سلمت كل أنشطة المعسكر النهاردة يا بودي خلاص',
    'هي سلمت أنشطة المخيم كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة كلها النهاردة يا بودي',
    'هي سلمت كل الأنشطة النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت أنشطة المعسكر كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التأسيسية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التأسيسية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإعدادية كلها النهاردة يا بودي', // R137 neighbour
    'هي سلمت الأنشطة التأهيلية كلها النهاردة يا بودي']) // probed neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش أنشطة المعسكر كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر كلها');

// 5) Subjects هندسة الأعشاب البحرية/اللغة النرويجية الحديثة/علم الأعشاب البحرية
{
  for (const kind of ['هندسة الأعشاب البحرية', 'هندسة الأعشاب البحرية الحديثة',
    'اللغة النرويجية الحديثة', 'النرويجية الحديثة', 'الأعشاب البحرية القديمة',
    'علم الأعشاب البحرية', 'الأعشاب البحرية', 'هندسة الأعشاب البحرية القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الأعشاب البحرية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة النرويجية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأعشاب البحرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المحاجر 9')), grade('l5', 's1', 9)); // R137 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الاسكتلندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب الذهبية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المناجم 9')), grade('l5', 's1', 9)); // probed neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب الحمراء 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأعشاب 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الأعشاب البحرية/اللغة النرويجية الحديثة/علم الأعشاب البحرية');

// 6) Future عندها المعسكر الشتوي الجاي definite (+ معسكر تأسيسي شتوي الجاي)
{
  for (const [q, h, lesson] of [
    ['هي عندها المعسكر الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المخيم الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها المخيم الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['هي عندها معسكر تأسيسي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تأسيسي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التأسيسي الشتوي الجاي', hF, 'lf1'],
    ['جودي محمود عندها المخيم الشتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده المعسكر الشتوي الجاي', [], 'lof'],
    ['هي عندها معسكر شتوي الجاي', hF, 'lf1'], // probed already-working neighbour
    ['هي عندها مخيم شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إعدادي شتوي الجاي', hF, 'lf1'], // R137 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها المخيم الشتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي المعسكر الشتوي/المخيم الشتوي الجاي');

// 7) Last money آخر مبلغ اتكشف لي منها / آخر كشفة منها
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتكشف لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر كشفة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتكشف لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر كشفة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتكشف لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر كشفة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتكشف لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتكشف لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتكشف لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتكشفت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتكشفي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر كشفات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعاين لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R137 neighbour
    ['آخر معاينة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفحص لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R136 neighbour
    ['آخر فحصة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتكشف لي منها بالظبط/كشفة منها يا بودي');

// 8) Compound خمسين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمسين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة خمسين وخمسين بالليل', '02:50', []],
    ['حصة ليها بكرة خمسين وخمسين بالليل', '02:50', hF],
    ['ضيف حصة ليها بكرة خمسين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة خمسين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة خمسين وخمسين الصبح', '02:50', hF],
    ['حصة لجودي محمود بكرة خمسين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة خمسين وخمسين العشا', '02:50', []],
    ['حصة ليها بكرة خمسين وخمسين المغرب', '02:50', hF],
    ['حصة لجودي محمود بكرة خمسين إلا خمسين بالليل', '01:10', []],
    ['حصة ليها بكرة خمسين إلا خمسين بالليل', '01:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمسين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة خمسين وخمسين ظهراً', '02:50', []],
    ['حصة ليها بكرة خمسين وخمسين ظهراً', '02:50', hF],
    ['حصة لجودي محمود بكرة خمسين إلا خمسين ظهراً', '01:10', []],
    ['حصة ليها بكرة خمسين إلا خمسين ظهراً', '01:10', hF],
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين بالليل', '01:50', []], // R137 neighbour
    ['حصة ليها بكرة تسعة وأربعين وخمسين ظهراً', '01:50', hF],
    ['حصة لجودي محمود بكرة تسعة وأربعين إلا خمسين بالليل', '00:10', []],
    ['حصة لجودي محمود بكرة تمانية وأربعين وخمسين بالليل', '00:50', []], // R136 neighbour
    ['حصة ليها بكرة تمانية وأربعين وخمسين ظهراً', '00:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمسين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم/العامل base worked neighbours;
 // الأجير/عامل المنزل/مدبر المنزل/الصبي fresh)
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
    { status: 'وصول الخادم اتقفل نهائيا' }, // neighbour
    { status: 'وصول الخادم اتقفل' },
    { status: 'وصول خادم اتقفل نهائيا' },
    { status: 'وصول خادم اتقفل' },
    { status: 'وصول_خادم_اتقفل' },
    { status: 'وصول الأجير اتقفل نهائيا' },
    { status: 'وصول الأجير اتقفل' },
    { status: 'وصول_الأجير_اتقفل_نهائيا' },
    { status: 'وصول_الأجير_اتقفل' },
    { status: 'وصول أجير اتقفل نهائيا' },
    { status: 'وصول_أجير_اتقفل' },
    { status: 'وصول عامل المنزل اتقفل نهائيا' },
    { status: 'وصول عامل المنزل اتقفل' },
    { status: 'وصول_عامل_المنزل_اتقفل_نهائيا' },
    { status: 'وصول_عامل_المنزل_اتقفل' },
    { status: 'وصول عامل منزل اتقفل نهائيا' },
    { status: 'وصول_عامل_منزل_اتقفل_نهائيا' },
    { status: 'وصول مدبر المنزل اتقفل نهائيا' },
    { status: 'وصول مدبر المنزل اتقفل' },
    { status: 'وصول_مدبر_المنزل_اتقفل_نهائيا' },
    { status: 'وصول_مدبر_المنزل_اتقفل' },
    { status: 'وصول مدبر منزل اتقفل نهائيا' },
    { status: 'وصول_مدبر_منزل_اتقفل_نهائيا' },
    { status: 'وصول الصبي اتقفل نهائيا' },
    { status: 'وصول الصبي اتقفل' },
    { status: 'وصول_الصبي_اتقفل_نهائيا' },
    { status: 'وصول_الصبي_اتقفل' },
    { status: 'وصول صبي اتقفل نهائيا' },
    { status: 'وصول_صبي_اتقفل' },
    { magd_access_gesperrt: true }, // R137 neighbour
    { status: 'وصول الخدامة اتقفل نهائيا' },
    { status: 'وصول_عاملة_المنزل_اتقفل_نهائيا' },
    { putzfrau_access_gesperrt: true }, // R136 neighbour
    { status: 'وصول المنظفة اتقفل نهائيا' },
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
console.log('ok portal وصول الأجير/عامل المنزل اتقفل نهائيا');
console.log('review23Round138Boody20261221: all passed');
