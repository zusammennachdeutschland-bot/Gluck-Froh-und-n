/**
 * Review23 ROUND107 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-106. Fresh: المعسكر/المخيم الزراعي الشتوي
 * + الأنشطة الزراعية ما عدا/غير; رايات/راية/رايتين corrections;
 * وقف الأعمال من ساسها لراسها/إيقاف التنفيذ من ساسه لراسه;
 * هي سلمت الأنشطة الزراعية كلها;
 * هندسة الري/اللغة الطاجيكية الحديثة/علم الزواحف 9;
 * معسكر زراعي شتوي الجاي;
 * آخر مبلغ اتجمدلي/آخر تجميد; تسعتاشر/تسعتاش وخمسين compound;
 * portier_access_gesperrt/وصول الحاجب اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round107Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الزراعي الشتوي/
// المخيم الزراعي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر زراعي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الزراعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم زراعي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الزراعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الزراعي الشتوي ما عدا عمر إيهاب',
    // neighbors (R106/R105)
    'شاركوا في المعسكر الصحي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الصحي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الصحي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الزراعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الزراعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الزراعي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر زراعي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الزراعي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الزراعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الزراعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الزراعي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الزراعي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الزراعي الشتوي غير عمر إيهاب',
    // neighbor (R106/R105)
    'محدش شارك في المعسكر الصحي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الزراعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الزراعية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الزراعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الزراعية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الزراعية غير عمر إيهاب',
    'محدش قدم الأنشطة الزراعية غير عمر إيهاب',
    'محدش سلم الأنشطة الزراعية غير عمر إيهاب',
    'محدش قدم الأنشطة الزراعية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الزراعي الشتوي/المخيم الزراعي الشتوي');

// 2) Corrections رايات/علم/رايتين (first wins),
// حصة تسعة راية عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 رايات 9', 'جودي محمود جابت 8 راية 9',
    'جودي محمود جابت 8 رايتين 9',
    'جودي محمود جابت ثمانية راية تسعة',
    'جودي محمود جابت ثمانية رايات تسعة',
    'جودي محمود جابت في هندسة الري 8 راية 9',
    'جودي محمود جابت 8 راية 9 في هندسة الري',
    'جودي محمود جابت في اللغة الطاجيكية الحديثة 8 رايات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة راية عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة رايات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة راية عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة راية عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة راية اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة راية تسعتاشر بالليل')),
    add('2026-12-19', '07:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة راية تسعتاشر ظهراً')),
    add('2026-12-19', '19:00'));
  for (const q of ['جودي محمود جابت 8 رايات 9', 'جودي محمود جابت 8 راية 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R106/R105)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أنواط 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة نوط عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok رايات/راية/حصة تسعة راية عشرة');

// 3) Stop وقف الأعمال من ساسها لراسها/إيقاف التنفيذ من ساسه لراسه
// + من ساسها لراسها before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال من ساسها لراسها', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ من ساسه لراسه', hF],
    ['وقف الأعمال من ساسها لراسها بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ من ساسه لراسه بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من ساسها لراسها قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال من ساسها لراسها', hF],
    ['من فضلك وقف الأعمال من ساسها لراسها قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من ساسها لراسها من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال من ساسها لراسها', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ من ساسه لراسه', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ من ساسه لراسه', []],
    ['قبضت منه 1200 جنيه وقف الأعمال من ساسها لراسها', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال من ساسها لراسها', []],
    ['وقف الأعمال من ساسها لراسها', []],
    ['إيقاف التنفيذ من ساسه لراسه', []],
    ['قبضت منها 1200 جنيه وقف الأعمال من ساسها لراسها', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ من ساسه لراسه', hF],
    ['وقف الأعمال من ساسها لراسها قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ من ساسه لراسه من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من ساسها لراسها', []],
    ['إيقاف التنفيذ من ساسه لراسه', []],
    ['امسح جودي محمود وقف الأعمال من ساسها لراسها', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ من ساسه لراسه', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال من ساسها لراسها', hF],
    ['وقف الأعمال من ساسها لراسها قبضت منها 1200 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال من ساسها لراسها/إيقاف التنفيذ من ساسه لراسه قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الزراعية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الزراعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الزراعية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الزراعية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الزراعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الزراعية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الزراعية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الزراعية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الزراعية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الزراعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الزراعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الزراعية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الزراعية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الزراعية كلها النهاردة يا بودي خلاص',
    // neighbors (R106/R105)
    'هي سلمت الأنشطة الصحية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الصحية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الزراعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الزراعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الزراعية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الزراعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الزراعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الزراعية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الري', 'هندسة الري الحديثة',
    'اللغة الطاجيكية الحديثة', 'اللغة الطاجيكية', 'الطاجيكية', 'الري',
    'علم الزواحف', 'علم الزواحف الحديث', 'الزواحف']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الري 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الطاجيكية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الزواحف تسعة')), grade('l5', 's1', 9));
  // neighbor (R106/R105)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الجسور 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الري/اللغة الطاجيكية الحديثة/علم الزواحف');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر زراعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم زراعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر زراعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم زراعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الزراعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الزراعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر زراعي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم زراعي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم زراعي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر زراعي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R106/R105)
    ['هي عندها معسكر صحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم صحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صحي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم زراعي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر زراعي شتوي/مخيم زراعي شتوي الجاي');

// 7) Facts آخر مبلغ اتجمدلي منها بالظبط كان إمتى /
// آخر تجميد منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتجمدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تجميد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتجمدلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تجميد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتجمدلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تجميد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتجمدلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتجمدلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتجمدلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحجزلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر حجز منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R106/R105)
    ['آخر مبلغ اتقيدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قيد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتجمدلي منها بالظبط/حجز منها يا بودي');

// 8) Compound تسعتاشر/تسعتاش/تسعتاشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 05:50, إلا خمسين
// بالليل 04:10; ظهراً 17:50; سبعتاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تسعتاشر وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين بالليل', '07:50', []],
    ['حصة ليها بكرة تسعتاشر وخمسين بالليل', '07:50', hF],
    ['ضيف حصة ليها بكرة تسعتاشر وخمسين بالليل', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين الصبح', '07:50', []],
    ['ضيف حصة لجودي محمود بكرة تسعتاشر وخمسين الصبح', '07:50', []],
    ['حصة ليها بكرة تسعتاشر وخمسين الصبح', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين المغرب', '07:50', []],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين العشا', '07:50', []],
    ['حصة ليها بكرة تسعتاشر وخمسين المغرب', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعتاشر إلا خمسين بالليل', '06:10', []],
    ['حصة ليها بكرة تسعتاشر إلا خمسين بالليل', '06:10', hF],
    ['حصة لجودي محمود بكرة الساعة تسعتاشر وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة تسعتاش وخمسين بالليل', '07:50', []],
    ['ضيف حصة لجودي محمود بكرة تسعتاش وخمسين الصبح', '07:50', []],
    ['حصة ليها بكرة تسعتاشر وخمسين بالليل', '07:50', hF],
    ['حصة لجودي محمود بكرة تسعتاش وخمسين المغرب', '07:50', []],
    ['حصة لجودي محمود بكرة تسعتاش إلا خمسين بالليل', '06:10', []],
    ['حصة لجودي محمود بكرة تسعتاشر وخمسين ظهراً', '19:50', []],
    ['حصة ليها بكرة تسعتاشر وخمسين ظهراً', '19:50', hF],
    // neighbors (تمنتاشر R102 compound)
    ['حصة لجودي محمود بكرة تمنتاشر وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تمنتاشر وخمسين الصبح', '06:50', []],
    ['حصة لجودي محمود بكرة تمنتاشر وخمسين ظهراً', '18:50', []],
    ['حصة ليها بكرة تمنتاشر وخمسين بالليل', '06:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تسعتاشر/تسعتاش/تسعتاشر وخمسين بالليل/الصبح المركبة');

// 9) Portal portier_access_gesperrt kin / وصول الحاجب
// اتقفل نهائيا / portierAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// portier_access_gesperrt/portierzugang_gesperrt/
// وصول الحاجب اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { portier_access_gesperrt: true },
    { portier_access_gesperrt_at: '2026-12-01' },
    { portierAccessGesperrt: true },
    { portierAccessGesperrtAt: '2026-12-01' },
    { portierzugang_gesperrt: true },
    { portierzugang_gesperrt_at: '2026-12-01' },
    { status: 'portier_access_gesperrt' },
    { status: 'portier_portalzugang_gesperrt' },
    { status: 'portier_portal_access_gesperrt' },
    { status: 'portierzugang_gesperrt' },
    { status: 'portierzugang_blockiert' },
    { status: 'وصول الحاجب اتقفل' },
    { status: 'وصول الحاجب اتقفل نهائيا' },
    { status: 'وصول_الحاجب_اتقفل' },
    { status: 'وصول_الحاجب_اتقفل_نهائيا' },
    { status: 'وصول حاجب اتقفل نهائيا' },
    { status: 'وصول_حاجب_اتقفل_نهائيا' },
    // neighbors (already gone before R103)
    { waechter_access_gesperrt: true },
    { waechter_access_gesperrt_at: '2026-12-01' },
    { waechterzugang_gesperrt: true },
    { waechterzugang_gesperrt_at: '2026-12-01' },
    { waechterAccessGesperrt: true },
    { waechterAccessGesperrtAt: '2026-12-01' },
    { status: 'waechter_access_gesperrt' },
    { status: 'waechterzugang_gesperrt' },
    { status: 'وصول الحارس اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ portier_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ portier_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ portierAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ portierAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ portierzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ portierzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الحاجب اتقفل نهائيا');
console.log('review23Round107Boody20261221: all passed');
