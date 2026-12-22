/**
 * Review23 ROUND110 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-109. Fresh: المعسكر/المخيم المالي الشتوي
 * + الأنشطة المالية ما عدا/غير; أقلام/قلم/قلمين corrections;
 * وقف الأعمال ظاهرا وباطنا/إيقاف التنفيذ ظاهرا وباطنا;
 * هي سلمت الأنشطة المالية كلها;
 * هندسة المساحة/اللغة الدارية الحديثة/علم الأعشاب 9;
 * معسكر مالي شتوي الجاي;
 * آخر مبلغ اتلغى لي/آخر إلغاء; اتنين وعشرين وخمسين compound;
 * magd_access_gesperrt/وصول الخادمة اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round110Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر المالي الشتوي/
// المخيم المالي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر مالي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم المالي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم مالي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم المالي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم المالي الشتوي ما عدا عمر إيهاب',
    // neighbors (R109)
    'شاركوا في المعسكر التجاري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التجاري الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التجاري الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر المالي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم المالي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر المالي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر مالي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم المالي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم المالي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم المالي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر المالي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم المالي الشتوي غير عمر إيهاب',
    // neighbor (R109)
    'محدش شارك في المعسكر التجاري الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة المالية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المالية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المالية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المالية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة المالية غير عمر إيهاب',
    'محدش قدم الأنشطة المالية غير عمر إيهاب',
    'محدش سلم الأنشطة المالية غير عمر إيهاب',
    'محدش قدم الأنشطة المالية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر المالي الشتوي/المخيم المالي الشتوي');

// 2) Corrections أقلام/قلم/قلمين (first wins),
// حصة تسعة قلم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أقلام 9', 'جودي محمود جابت 8 قلم 9',
    'جودي محمود جابت 8 قلمين 9',
    'جودي محمود جابت ثمانية قلم تسعة',
    'جودي محمود جابت ثمانية أقلام تسعة',
    'جودي محمود جابت في هندسة المساحة 8 قلم 9',
    'جودي محمود جابت 8 قلم 9 في هندسة المساحة',
    'جودي محمود جابت في اللغة الدارية الحديثة 8 أقلام 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة قلم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أقلام عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة قلم عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قلم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة قلم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قلم عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قلم عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 أقلام 9', 'جودي محمود جابت 8 قلم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R109)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كرات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كرة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أقلام/قلم/حصة تسعة قلم عشرة');

// 3) Stop وقف الأعمال ظاهرا وباطنا/إيقاف التنفيذ ظاهرا وباطنا
// + ظاهرا وباطنا before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ظاهرا وباطنا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ظاهرا وباطنا', hF],
    ['وقف الأعمال ظاهرا وباطنا بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ظاهرا وباطنا بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ظاهرا وباطنا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ظاهرا وباطنا', hF],
    ['من فضلك وقف الأعمال ظاهرا وباطنا قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ظاهرا وباطنا من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ظاهرا وباطنا', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ظاهرا وباطنا', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ظاهرا وباطنا', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ظاهرا وباطنا', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ظاهرا وباطنا', []],
    ['وقف الأعمال ظاهرا وباطنا', []],
    ['إيقاف التنفيذ ظاهرا وباطنا', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ظاهرا وباطنا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ظاهرا وباطنا', hF],
    ['وقف الأعمال ظاهرا وباطنا قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ظاهرا وباطنا من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ظاهرا وباطنا', []],
    ['إيقاف التنفيذ ظاهرا وباطنا', []],
    ['امسح جودي محمود وقف الأعمال ظاهرا وباطنا', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ظاهرا وباطنا', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ظاهرا وباطنا', hF],
    ['وقف الأعمال ظاهرا وباطنا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ظاهراً وباطناً', hF],
    ['إيقاف التنفيذ ظاهراً وباطناً', []],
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
console.log('ok وقف الأعمال ظاهرا وباطنا/إيقاف التنفيذ ظاهرا وباطنا قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة المالية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة المالية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المالية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة المالية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة المالية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المالية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة المالية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة المالية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة المالية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة المالية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المالية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المالية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة المالية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة المالية كلها النهاردة يا بودي خلاص',
    // neighbors (R109)
    'هي سلمت الأنشطة التجارية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التجارية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة المالية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة المالية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة المالية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة المالية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة المالية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة المالية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة المساحة', 'هندسة المساحة الحديثة',
    'اللغة الدارية الحديثة', 'اللغة الدارية', 'الدارية', 'المساحة',
    'علم الأعشاب', 'علم الأعشاب الحديث', 'الأعشاب']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة المساحة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الدارية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأعشاب تسعة')), grade('l5', 's1', 9));
  // neighbor (R109)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الحفر 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة المساحة/اللغة الدارية الحديثة/علم الأعشاب');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر مالي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم مالي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر مالي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم مالي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر المالي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المالي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر مالي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم مالي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم مالي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر مالي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R109)
    ['هي عندها معسكر تجاري شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تجاري شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تجاري شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم مالي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر مالي شتوي/مخيم مالي شتوي الجاي');

// 7) Facts آخر مبلغ اتلغى لي منها بالظبط كان إمتى /
// آخر إلغاء منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتلغى لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغى لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر إلغاء منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغى لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلغى لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلغى لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلغى لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغيلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأجللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأجيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R109)
    ['آخر مبلغ اتقيدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قيد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتلغى لي منها بالظبط/إلغاء منها يا بودي');

// 8) Compound عشرين/اتنين وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 10:50, إلا خمسين
// بالليل 09:10; ظهراً 22:50; تسعتاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتنين وعشرين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين بالليل', '10:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين بالليل', '10:50', hF],
    ['ضيف حصة ليها بكرة اتنين وعشرين وخمسين بالليل', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين الصبح', '10:50', []],
    ['ضيف حصة لجودي محمود بكرة اتنين وعشرين وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين الصبح', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين المغرب', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين العشا', '10:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين المغرب', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وعشرين إلا خمسين بالليل', '09:10', []],
    ['حصة ليها بكرة اتنين وعشرين إلا خمسين بالليل', '09:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتنين وعشرين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين بالليل', '10:50', []],
    ['ضيف حصة لجودي محمود بكرة اتنين وعشرين وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين بالليل', '10:50', hF],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين المغرب', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين إلا خمسين بالليل', '09:10', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين ظهراً', '22:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين ظهراً', '22:50', hF],
    // neighbors (واحد وعشرين R109 compound)
    ['حصة لجودي محمود بكرة واحد وعشرين وخمسين بالليل', '09:50', []],
    ['حصة لجودي محمود بكرة واحد وعشرين وخمسين الصبح', '09:50', []],
    ['حصة لجودي محمود بكرة واحد وعشرين وخمسين ظهراً', '21:50', []],
    ['حصة ليها بكرة واحد وعشرين وخمسين بالليل', '09:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة اتنين وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal magd_access_gesperrt kin / وصول الخادمة
// اتقفل نهائيا / magdAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// magd_access_gesperrt/magdzugang_gesperrt/
// وصول الخادمة اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { magd_access_gesperrt: true },
    { magd_access_gesperrt_at: '2026-12-01' },
    { magdAccessGesperrt: true },
    { magdAccessGesperrtAt: '2026-12-01' },
    { magdzugang_gesperrt: true },
    { magdzugang_gesperrt_at: '2026-12-01' },
    { status: 'magd_access_gesperrt' },
    { status: 'magd_portalzugang_gesperrt' },
    { status: 'magd_portal_access_gesperrt' },
    { status: 'magdzugang_gesperrt' },
    { status: 'magdzugang_blockiert' },
    { status: 'وصول الخادمة اتقفل' },
    { status: 'وصول الخادمة اتقفل نهائيا' },
    { status: 'وصول_الخادمة_اتقفل' },
    { status: 'وصول_الخادمة_اتقفل_نهائيا' },
    { status: 'وصول عامل اتقفل نهائيا' },
    { status: 'وصول_عامل_اتقفل_نهائيا' },
    // neighbors (already gone before R103)
    { knecht_access_gesperrt: true },
    { knecht_access_gesperrt_at: '2026-12-01' },
    { knechtzugang_gesperrt: true },
    { knechtzugang_gesperrt_at: '2026-12-01' },
    { knechtAccessGesperrt: true },
    { knechtAccessGesperrtAt: '2026-12-01' },
    { status: 'knecht_access_gesperrt' },
    { status: 'knechtzugang_gesperrt' },
    { status: 'وصول العامل اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ magd_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ magd_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ magdAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ magdAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ magdzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ magdzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخادمة اتقفل نهائيا');
console.log('review23Round110Boody20261221: all passed');
