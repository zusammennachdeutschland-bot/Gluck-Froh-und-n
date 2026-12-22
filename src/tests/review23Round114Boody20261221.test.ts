/**
 * Review23 ROUND114 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-113. Fresh: المعسكر/المخيم التعليمي الشتوي
 * + الأنشطة التعليمية ما عدا/غير; كشاكيل/كشكول/كشكولين corrections;
 * وقف الأعمال أسبوعا وشهرا/إيقاف التنفيذ أسبوعا وشهرا;
 * هي سلمت الأنشطة التعليمية كلها;
 * هندسة التدفئة/اللغة الماراثية الحديثة/علم الجليد 9;
 * معسكر تعليمي شتوي الجاي;
 * آخر مبلغ اتسدد لي/آخر تسديدة (آخر سداد منها already worked, swapped); ستة وعشرين وخمسين compound;
 * baecker_access_gesperrt/وصول الخباز اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round114Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التعليمي الشتوي/
// المخيم التعليمي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التعليمي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التعليمي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تعليمي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التعليمي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تعليمي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التعليمي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التعليمي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التعليمي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التعليمي الشتوي ما عدا عمر إيهاب',
    // neighbors (R113)
    'شاركوا في المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الطبي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الطبي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التعليمي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التعليمي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التعليمي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تعليمي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التعليمي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التعليمي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التعليمي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التعليمي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التعليمي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التعليمي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم التعليمي الشتوي غير عمر إيهاب',
    // neighbor (R113)
    'محدش شارك في المعسكر الطبي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التعليمية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التعليمية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التعليمية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التعليمية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التعليمية غير عمر إيهاب',
    'محدش قدم الأنشطة التعليمية غير عمر إيهاب',
    'محدش سلم الأنشطة التعليمية غير عمر إيهاب',
    'محدش قدم الأنشطة التعليمية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التعليمي الشتوي/المخيم التعليمي الشتوي');

// 2) Corrections كشاكيل/كشكول/كشكولين (first wins),
// حصة تسعة كشكول عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 كشاكيل 9', 'جودي محمود جابت 8 كشكول 9',
    'جودي محمود جابت 8 كشكولين 9',
    'جودي محمود جابت ثمانية كشكول تسعة',
    'جودي محمود جابت ثمانية كشاكيل تسعة',
    'جودي محمود جابت في هندسة التدفئة 8 كشكول 9',
    'جودي محمود جابت 8 كشكول 9 في هندسة التدفئة',
    'جودي محمود جابت في اللغة الماراثية الحديثة 8 كشاكيل 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة كشكول عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة كشاكيل عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة كشكول عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كشكول عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كشكول اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كشكول عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كشكول عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 كشاكيل 9', 'جودي محمود جابت 8 كشكول 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R113)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دفاتر 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دفتر عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok كشاكيل/كشكول/حصة تسعة كشكول عشرة');

// 3) Stop وقف الأعمال أسبوعا وشهرا/إيقاف التنفيذ أسبوعا وشهرا
// + أسبوعا وشهرا before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال أسبوعا وشهرا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أسبوعا وشهرا', hF],
    ['وقف الأعمال أسبوعا وشهرا بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أسبوعا وشهرا بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أسبوعا وشهرا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال أسبوعا وشهرا', hF],
    ['من فضلك وقف الأعمال أسبوعا وشهرا قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أسبوعا وشهرا من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال أسبوعا وشهرا', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أسبوعا وشهرا', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أسبوعا وشهرا', []],
    ['قبضت منه 1200 جنيه وقف الأعمال أسبوعا وشهرا', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال أسبوعا وشهرا', []],
    ['وقف الأعمال أسبوعا وشهرا', []],
    ['إيقاف التنفيذ أسبوعا وشهرا', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أسبوعا وشهرا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أسبوعا وشهرا', hF],
    ['وقف الأعمال أسبوعا وشهرا قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أسبوعا وشهرا من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أسبوعا وشهرا', []],
    ['إيقاف التنفيذ أسبوعا وشهرا', []],
    ['امسح جودي محمود وقف الأعمال أسبوعا وشهرا', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ أسبوعا وشهرا', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال أسبوعا وشهرا', hF],
    ['وقف الأعمال أسبوعا وشهرا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أسبوعاً وشهراً', hF],
    ['إيقاف التنفيذ أسبوعاً وشهراً', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  // weak تمام never executes a dangerous action
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال أسبوعا وشهرا/إيقاف التنفيذ أسبوعا وشهرا قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التعليمية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التعليمية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التعليمية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التعليمية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التعليمية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التعليمية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التعليمية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التعليمية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التعليمية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التعليمية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التعليمية كلها النهاردة يا بودي خلاص',
    // neighbors (R113)
    'هي سلمت الأنشطة الطبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الطبية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التعليمية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التعليمية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التعليمية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التعليمية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التعليمية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التعليمية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة التدفئة', 'هندسة التدفئة الحديثة',
    'اللغة الماراثية الحديثة', 'اللغة الماراثية', 'الماراثية', 'التدفئة',
    'علم الجليد', 'علم الجليد الحديث', 'الجليد']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة التدفئة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الماراثية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الجليد تسعة')), grade('l5', 's1', 9));
  // neighbor (R113)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة التبريد 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة التدفئة/اللغة الماراثية الحديثة/علم الجليد');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تعليمي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تعليمي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تعليمي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تعليمي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التعليمي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التعليمي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تعليمي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تعليمي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تعليمي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تعليمي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R113)
    ['هي عندها معسكر طبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم طبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر طبي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تعليمي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تعليمي شتوي/مخيم تعليمي شتوي الجاي');

// 7) Facts آخر مبلغ اتسدد لي منها بالظبط كان إمتى /
// آخر تسديدة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتسدد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسديدة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسدد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تسديدة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسدد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسديدة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسدد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسدد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتسدد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتسددلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسددي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R113)
    ['آخر مبلغ اتشاللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر شيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتسدد لي منها بالظبط/تسديدة منها يا بودي');

// 8) Compound عشرين/ستة وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 02:50 (26=02),
// إلا خمسين بالليل 01:10; أربعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة ستة وعشرين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين بالليل', '02:50', []],
    ['حصة ليها بكرة ستة وعشرين وخمسين بالليل', '02:50', hF],
    ['ضيف حصة ليها بكرة ستة وعشرين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين الصبح', '02:50', []],
    ['ضيف حصة لجودي محمود بكرة ستة وعشرين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة ستة وعشرين وخمسين الصبح', '02:50', hF],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين العشا', '02:50', []],
    ['حصة ليها بكرة ستة وعشرين وخمسين المغرب', '02:50', hF],
    ['حصة لجودي محمود بكرة ستة وعشرين إلا خمسين بالليل', '01:10', []],
    ['حصة ليها بكرة ستة وعشرين إلا خمسين بالليل', '01:10', hF],
    ['حصة لجودي محمود بكرة الساعة ستة وعشرين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين بالليل', '02:50', []],
    ['ضيف حصة لجودي محمود بكرة ستة وعشرين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة ستة وعشرين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة ستة وعشرين إلا خمسين بالليل', '01:10', []],
    ['حصة لجودي محمود بكرة ستة وعشرين وخمسين ظهراً', '02:50', []],
    ['حصة ليها بكرة ستة وعشرين وخمسين ظهراً', '02:50', hF],
    // neighbors (خمسة/أربعة وعشرين R113 compound)
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين الصبح', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين ظهراً', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين بالليل', '00:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة ستة وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal baecker_access_gesperrt kin / وصول الخباز
// اتقفل نهائيا / baeckerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// baecker_access_gesperrt/baeckerzugang_gesperrt/
// وصول الخباز اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { baecker_access_gesperrt: true },
    { baecker_access_gesperrt_at: '2026-12-01' },
    { baeckerAccessGesperrt: true },
    { baeckerAccessGesperrtAt: '2026-12-01' },
    { baeckerzugang_gesperrt: true },
    { baeckerzugang_gesperrt_at: '2026-12-01' },
    { status: 'baecker_access_gesperrt' },
    { status: 'baecker_portalzugang_gesperrt' },
    { status: 'baecker_portal_access_gesperrt' },
    { status: 'baeckerzugang_gesperrt' },
    { status: 'baeckerzugang_blockiert' },
    { status: 'وصول الخباز اتقفل' },
    { status: 'وصول الخباز اتقفل نهائيا' },
    { status: 'وصول_الخباز_اتقفل' },
    { status: 'وصول_الخباز_اتقفل_نهائيا' },
    { status: 'وصول خباز اتقفل نهائيا' },
    { status: 'وصول_جنايني_اتقفل_نهائيا' },
    { status: 'وصول فران اتقفل نهائيا' },
    { status: 'وصول_فران_اتقفل_نهائيا' },
    // neighbors (R113 gaertner)
    { gaertner_access_gesperrt: true },
    { gaertner_access_gesperrt_at: '2026-12-01' },
    { gaertnerzugang_gesperrt: true },
    { gaertnerzugang_gesperrt_at: '2026-12-01' },
    { gaertnerAccessGesperrt: true },
    { gaertnerAccessGesperrtAt: '2026-12-01' },
    { status: 'gaertner_access_gesperrt' },
    { status: 'gaertnerzugang_gesperrt' },
    { status: 'وصول الجنايني اتقفل نهائيا' },
    { koch_access_gesperrt: true },
    { kochzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الطباخ اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ baecker_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ baecker_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخباز اتقفل نهائيا');
console.log('review23Round114Boody20261221: all passed');
