/**
 * Review23 ROUND108 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-107. Fresh: المعسكر/المخيم الصناعي الشتوي
 * + الأنشطة الصناعية ما عدا/غير; لوحات/لوحة/لوحتين corrections;
 * وقف الأعمال نهائيا وباتا/إيقاف التنفيذ نهائيا وباتا;
 * هي سلمت الأنشطة الصناعية كلها;
 * هندسة التصنيع/اللغة القرغيزية الحديثة/علم الفطريات 9;
 * معسكر صناعي شتوي الجاي;
 * آخر مبلغ اتوقفلي/آخر توقيف; عشرين وخمسين compound;
 * diener_access_gesperrt/وصول الخادم اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round108Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الصناعي الشتوي/
// المخيم الصناعي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الصناعي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الصناعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر صناعي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الصناعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم صناعي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الصناعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الصناعي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الصناعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الصناعي الشتوي ما عدا عمر إيهاب',
    // neighbors (R107)
    'شاركوا في المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الزراعي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الزراعي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الصناعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الصناعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الصناعي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر صناعي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الصناعي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الصناعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الصناعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الصناعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الصناعي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الصناعي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الصناعي الشتوي غير عمر إيهاب',
    // neighbor (R107)
    'محدش شارك في المعسكر الزراعي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الصناعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الصناعية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الصناعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الصناعية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الصناعية غير عمر إيهاب',
    'محدش قدم الأنشطة الصناعية غير عمر إيهاب',
    'محدش سلم الأنشطة الصناعية غير عمر إيهاب',
    'محدش قدم الأنشطة الصناعية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الصناعي الشتوي/المخيم الصناعي الشتوي');

// 2) Corrections لوحات/علم/لوحتين (first wins),
// حصة تسعة لوحة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 لوحات 9', 'جودي محمود جابت 8 لوحة 9',
    'جودي محمود جابت 8 لوحتين 9',
    'جودي محمود جابت ثمانية لوحة تسعة',
    'جودي محمود جابت ثمانية لوحات تسعة',
    'جودي محمود جابت في هندسة التصنيع 8 لوحة 9',
    'جودي محمود جابت 8 لوحة 9 في هندسة التصنيع',
    'جودي محمود جابت في اللغة القرغيزية الحديثة 8 لوحات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة لوحة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة لوحات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة لوحة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لوحة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة لوحة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لوحة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لوحة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 لوحات 9', 'جودي محمود جابت 8 لوحة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R107)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 رايات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة راية عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok لوحات/لوحة/حصة تسعة لوحة عشرة');

// 3) Stop وقف الأعمال نهائيا وباتا/إيقاف التنفيذ نهائيا وباتا
// + نهائيا وباتا before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال نهائيا وباتا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ نهائيا وباتا', hF],
    ['وقف الأعمال نهائيا وباتا بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ نهائيا وباتا بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال نهائيا وباتا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال نهائيا وباتا', hF],
    ['من فضلك وقف الأعمال نهائيا وباتا قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال نهائيا وباتا من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال نهائيا وباتا', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ نهائيا وباتا', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ نهائيا وباتا', []],
    ['قبضت منه 1200 جنيه وقف الأعمال نهائيا وباتا', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال نهائيا وباتا', []],
    ['وقف الأعمال نهائيا وباتا', []],
    ['إيقاف التنفيذ نهائيا وباتا', []],
    ['قبضت منها 1200 جنيه وقف الأعمال نهائيا وباتا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ نهائيا وباتا', hF],
    ['وقف الأعمال نهائيا وباتا قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ نهائيا وباتا من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال نهائيا وباتا', []],
    ['إيقاف التنفيذ نهائيا وباتا', []],
    ['امسح جودي محمود وقف الأعمال نهائيا وباتا', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ نهائيا وباتا', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال نهائيا وباتا', hF],
    ['وقف الأعمال نهائيا وباتا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال نهائياً وباتاً', hF],
    ['إيقاف التنفيذ نهائياً وباتاً', []],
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
console.log('ok وقف الأعمال نهائيا وباتا/إيقاف التنفيذ نهائيا وباتا قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الصناعية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الصناعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الصناعية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الصناعية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الصناعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الصناعية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الصناعية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الصناعية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الصناعية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الصناعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الصناعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الصناعية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الصناعية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الصناعية كلها النهاردة يا بودي خلاص',
    // neighbors (R107)
    'هي سلمت الأنشطة الزراعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الزراعية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الصناعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الصناعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الصناعية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الصناعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الصناعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الصناعية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة التصنيع', 'هندسة التصنيع الحديثة',
    'اللغة القرغيزية الحديثة', 'اللغة القرغيزية', 'القرغيزية', 'التصنيع',
    'علم الفطريات', 'علم الفطريات الحديث', 'الفطريات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة التصنيع 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة القرغيزية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الفطريات تسعة')), grade('l5', 's1', 9));
  // neighbor (R107)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الري 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة التصنيع/اللغة القرغيزية الحديثة/علم الفطريات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر صناعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم صناعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صناعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم صناعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الصناعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الصناعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صناعي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم صناعي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم صناعي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر صناعي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R107)
    ['هي عندها معسكر زراعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم زراعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر زراعي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم صناعي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر صناعي شتوي/مخيم صناعي شتوي الجاي');

// 7) Facts آخر مبلغ اتوقفلي منها بالظبط كان إمتى /
// آخر توقيف منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتوقفلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توقيف منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوقفلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر توقيف منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوقفلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر توقيف منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوقفلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوقفلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوقفلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتجمدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تجميد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R107)
    ['آخر مبلغ اتقيدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قيد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتوقفلي منها بالظبط/توقيف منها يا بودي');

// 8) Compound عشرين/عشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 08:50, إلا خمسين
// بالليل 07:10; ظهراً 20:50; تسعتاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة عشرين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة عشرين وخمسين بالليل', '08:50', []],
    ['حصة ليها بكرة عشرين وخمسين بالليل', '08:50', hF],
    ['ضيف حصة ليها بكرة عشرين وخمسين بالليل', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرين وخمسين الصبح', '08:50', []],
    ['ضيف حصة لجودي محمود بكرة عشرين وخمسين الصبح', '08:50', []],
    ['حصة ليها بكرة عشرين وخمسين الصبح', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرين وخمسين المغرب', '08:50', []],
    ['حصة لجودي محمود بكرة عشرين وخمسين العشا', '08:50', []],
    ['حصة ليها بكرة عشرين وخمسين المغرب', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرين إلا خمسين بالليل', '07:10', []],
    ['حصة ليها بكرة عشرين إلا خمسين بالليل', '07:10', hF],
    ['حصة لجودي محمود بكرة الساعة عشرين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة عشرين وخمسين بالليل', '08:50', []],
    ['ضيف حصة لجودي محمود بكرة عشرين وخمسين الصبح', '08:50', []],
    ['حصة ليها بكرة عشرين وخمسين بالليل', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرين وخمسين المغرب', '08:50', []],
    ['حصة لجودي محمود بكرة عشرين إلا خمسين بالليل', '07:10', []],
    ['حصة لجودي محمود بكرة عشرين وخمسين ظهراً', '20:50', []],
    ['حصة ليها بكرة عشرين وخمسين ظهراً', '20:50', hF],
    // neighbors (تسعتاشر R107 compound)
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين الصبح', '07:50', []],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين ظهراً', '19:50', []],
    ['حصة ليها بكرة تسعتاشر وخمسين بالليل', '07:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة عشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal diener_access_gesperrt kin / وصول الخادم
// اتقفل نهائيا / dienerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// diener_access_gesperrt/dienerzugang_gesperrt/
// وصول الخادم اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { diener_access_gesperrt: true },
    { diener_access_gesperrt_at: '2026-12-01' },
    { dienerAccessGesperrt: true },
    { dienerAccessGesperrtAt: '2026-12-01' },
    { dienerzugang_gesperrt: true },
    { dienerzugang_gesperrt_at: '2026-12-01' },
    { status: 'diener_access_gesperrt' },
    { status: 'diener_portalzugang_gesperrt' },
    { status: 'diener_portal_access_gesperrt' },
    { status: 'dienerzugang_gesperrt' },
    { status: 'dienerzugang_blockiert' },
    { status: 'وصول الخادم اتقفل' },
    { status: 'وصول الخادم اتقفل نهائيا' },
    { status: 'وصول_الخادم_اتقفل' },
    { status: 'وصول_الخادم_اتقفل_نهائيا' },
    { status: 'وصول خادم اتقفل نهائيا' },
    { status: 'وصول_خادم_اتقفل_نهائيا' },
    // neighbors (already gone before R103)
    { portier_access_gesperrt: true },
    { portier_access_gesperrt_at: '2026-12-01' },
    { portierzugang_gesperrt: true },
    { portierzugang_gesperrt_at: '2026-12-01' },
    { portierAccessGesperrt: true },
    { portierAccessGesperrtAt: '2026-12-01' },
    { status: 'portier_access_gesperrt' },
    { status: 'portierzugang_gesperrt' },
    { status: 'وصول الحاجب اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ diener_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ diener_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ dienerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ dienerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ dienerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ dienerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخادم اتقفل نهائيا');
console.log('review23Round108Boody20261221: all passed');
