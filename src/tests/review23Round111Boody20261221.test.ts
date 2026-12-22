/**
 * Review23 ROUND111 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-110. Fresh: المعسكر/المخيم الإداري الشتوي
 * + الأنشطة الإدارية ما عدا/غير; مساطر/مسطرة/مسطرتين corrections;
 * وقف الأعمال سرا وعلنا/إيقاف التنفيذ سرا وعلنا;
 * هي سلمت الأنشطة الإدارية كلها;
 * هندسة الإنشاءات/اللغة البلوشية الحديثة/علم الأتربة 9;
 * معسكر إداري شتوي الجاي;
 * آخر مبلغ اتشال لي/آخر شيل; تلاتة وعشرين وخمسين compound;
 * putzfrau_access_gesperrt/وصول عاملة النظافة اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round111Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الإداري الشتوي/
// المخيم الإداري الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر إداري شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإداري الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم إداري شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الإداري الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الإداري الشتوي ما عدا عمر إيهاب',
    // neighbors (R110)
    'شاركوا في المعسكر المالي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم المالي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر المالي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الإداري الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الإداري الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الإداري الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر إداري شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الإداري الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الإداري الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الإداري الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الإداري الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الإداري الشتوي غير عمر إيهاب',
    // neighbor (R110)
    'محدش شارك في المعسكر المالي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الإدارية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإدارية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الإدارية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإدارية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الإدارية غير عمر إيهاب',
    'محدش قدم الأنشطة الإدارية غير عمر إيهاب',
    'محدش سلم الأنشطة الإدارية غير عمر إيهاب',
    'محدش قدم الأنشطة الإدارية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الإداري الشتوي/المخيم الإداري الشتوي');

// 2) Corrections مساطر/مسطرة/مسطرتين (first wins),
// حصة تسعة مسطرة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 مساطر 9', 'جودي محمود جابت 8 مسطرة 9',
    'جودي محمود جابت 8 مسطرتين 9',
    'جودي محمود جابت ثمانية مسطرة تسعة',
    'جودي محمود جابت ثمانية مساطر تسعة',
    'جودي محمود جابت في هندسة الإنشاءات 8 مسطرة 9',
    'جودي محمود جابت 8 مسطرة 9 في هندسة المساحة',
    'جودي محمود جابت في اللغة البلوشية الحديثة 8 مساطر 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة مسطرة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة مساطر عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة مسطرة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مسطرة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مسطرة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مسطرة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مسطرة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 مساطر 9', 'جودي محمود جابت 8 مسطرة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R110)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أقلام 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قلم عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok مساطر/مسطرة/حصة تسعة مسطرة عشرة');

// 3) Stop وقف الأعمال سرا وعلنا/إيقاف التنفيذ سرا وعلنا
// + سرا وعلنا before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سرا وعلنا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سرا وعلنا', hF],
    ['وقف الأعمال سرا وعلنا بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سرا وعلنا بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سرا وعلنا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سرا وعلنا', hF],
    ['من فضلك وقف الأعمال سرا وعلنا قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سرا وعلنا من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سرا وعلنا', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سرا وعلنا', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سرا وعلنا', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سرا وعلنا', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سرا وعلنا', []],
    ['وقف الأعمال سرا وعلنا', []],
    ['إيقاف التنفيذ سرا وعلنا', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سرا وعلنا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سرا وعلنا', hF],
    ['وقف الأعمال سرا وعلنا قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سرا وعلنا من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سرا وعلنا', []],
    ['إيقاف التنفيذ سرا وعلنا', []],
    ['امسح جودي محمود وقف الأعمال سرا وعلنا', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سرا وعلنا', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سرا وعلنا', hF],
    ['وقف الأعمال سرا وعلنا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سراً وعلناً', hF],
    ['إيقاف التنفيذ سراً وعلناً', []],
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
console.log('ok وقف الأعمال سرا وعلنا/إيقاف التنفيذ سرا وعلنا قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الإدارية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الإدارية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإدارية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الإدارية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الإدارية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإدارية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الإدارية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الإدارية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الإدارية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الإدارية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإدارية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإدارية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الإدارية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الإدارية كلها النهاردة يا بودي خلاص',
    // neighbors (R110)
    'هي سلمت الأنشطة المالية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المالية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإدارية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإدارية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الإدارية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإدارية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإدارية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الإدارية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الإنشاءات', 'هندسة الإنشاءات الحديثة',
    'اللغة البلوشية الحديثة', 'اللغة البلوشية', 'البلوشية', 'الإنشاءات',
    'علم الأتربة', 'علم الأتربة الحديث', 'الأتربة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنشاءات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البلوشية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأتربة تسعة')), grade('l5', 's1', 9));
  // neighbor (R110)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المساحة 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الإنشاءات/اللغة البلوشية الحديثة/علم الأتربة');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر إداري شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إداري شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إداري شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم إداري شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الإداري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الإداري الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إداري شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم إداري شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم إداري شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر إداري شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R110)
    ['هي عندها معسكر مالي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم مالي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر مالي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم إداري شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر إداري شتوي/مخيم إداري شتوي الجاي');

// 7) Facts آخر مبلغ اتشال لي منها بالظبط كان إمتى /
// آخر شيل منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتشال لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر شيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتشال لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر شيل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتشال لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر شيل منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتشال لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتشال لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتشال لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتشاللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتشالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R110)
    ['آخر مبلغ اتأجللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأجيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتشال لي منها بالظبط/شيل منها يا بودي');

// 8) Compound عشرين/تلاتة وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 10:50, إلا خمسين
// بالليل 09:10; ظهراً 22:50; تسعتاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تلاتة وعشرين وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين بالليل', '11:50', []],
    ['حصة ليها بكرة تلاتة وعشرين وخمسين بالليل', '11:50', hF],
    ['ضيف حصة ليها بكرة تلاتة وعشرين وخمسين بالليل', '11:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين الصبح', '11:50', []],
    ['ضيف حصة لجودي محمود بكرة تلاتة وعشرين وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة تلاتة وعشرين وخمسين الصبح', '11:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين المغرب', '11:50', []],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين العشا', '11:50', []],
    ['حصة ليها بكرة تلاتة وعشرين وخمسين المغرب', '11:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وعشرين إلا خمسين بالليل', '10:10', []],
    ['حصة ليها بكرة تلاتة وعشرين إلا خمسين بالليل', '10:10', hF],
    ['حصة لجودي محمود بكرة الساعة تلاتة وعشرين وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين بالليل', '11:50', []],
    ['ضيف حصة لجودي محمود بكرة تلاتة وعشرين وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة تلاتة وعشرين وخمسين بالليل', '11:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين المغرب', '11:50', []],
    ['حصة لجودي محمود بكرة تلاتة وعشرين إلا خمسين بالليل', '10:10', []],
    ['حصة لجودي محمود بكرة تلاتة وعشرين وخمسين ظهراً', '23:50', []],
    ['حصة ليها بكرة تلاتة وعشرين وخمسين ظهراً', '23:50', hF],
    // neighbors (اتنين وعشرين R110 compound)
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين الصبح', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين ظهراً', '22:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين بالليل', '10:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تلاتة وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal putzfrau_access_gesperrt kin / وصول عاملة النظافة
// اتقفل نهائيا / putzfrauAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// putzfrau_access_gesperrt/putzfrauzugang_gesperrt/
// وصول عاملة النظافة اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { putzfrau_access_gesperrt: true },
    { putzfrau_access_gesperrt_at: '2026-12-01' },
    { putzfrauAccessGesperrt: true },
    { putzfrauAccessGesperrtAt: '2026-12-01' },
    { putzfrauzugang_gesperrt: true },
    { putzfrauzugang_gesperrt_at: '2026-12-01' },
    { status: 'putzfrau_access_gesperrt' },
    { status: 'putzfrau_portalzugang_gesperrt' },
    { status: 'putzfrau_portal_access_gesperrt' },
    { status: 'putzfrauzugang_gesperrt' },
    { status: 'putzfrauzugang_blockiert' },
    { status: 'وصول عاملة النظافة اتقفل' },
    { status: 'وصول عاملة النظافة اتقفل نهائيا' },
    { status: 'وصول_عاملة النظافة_اتقفل' },
    { status: 'وصول_عاملة النظافة_اتقفل_نهائيا' },
    { status: 'وصول عاملة نظافة اتقفل نهائيا' },
    { status: 'وصول_عاملة_نظافة_اتقفل_نهائيا' },
    { status: 'وصول خادمة اتقفل نهائيا' },
    { status: 'وصول_خادمة_اتقفل_نهائيا' },
    // neighbors (already gone before R110)
    { magd_access_gesperrt: true },
    { magd_access_gesperrt_at: '2026-12-01' },
    { magdzugang_gesperrt: true },
    { magdzugang_gesperrt_at: '2026-12-01' },
    { magdAccessGesperrt: true },
    { magdAccessGesperrtAt: '2026-12-01' },
    { status: 'magd_access_gesperrt' },
    { status: 'magdzugang_gesperrt' },
    { status: 'وصول الخادمة اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ putzfrau_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ putzfrau_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ putzfrauAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ putzfrauAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ putzfrauzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ putzfrauzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول عاملة النظافة اتقفل نهائيا');
console.log('review23Round111Boody20261221: all passed');
