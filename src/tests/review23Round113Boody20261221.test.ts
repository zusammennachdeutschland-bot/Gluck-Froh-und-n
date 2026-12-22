/**
 * Review23 ROUND113 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-112. Fresh: المعسكر/المخيم الطبي الشتوي
 * + الأنشطة الطبية ما عدا/غير; دفاتر/دفتر/دفترين corrections;
 * وقف الأعمال صباحا ومساء/إيقاف التنفيذ صباحا ومساء;
 * هي سلمت الأنشطة الطبية كلها;
 * هندسة التبريد/اللغة الغوجاراتية الحديثة/علم الصخور 9;
 * معسكر طبي شتوي الجاي;
 * آخر مبلغ اتعوض لي/آخر تعويض; خمسة وعشرين وخمسين compound;
 * koch_access_gesperrt/وصول الطباخ اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round113Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الطبي الشتوي/
// المخيم الطبي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر طبي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الطبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم طبي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الطبي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الطبي الشتوي ما عدا عمر إيهاب',
    // neighbors (R112)
    'شاركوا في المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم القانوني الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر القانوني الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الطبي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الطبي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الطبي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر طبي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الطبي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الطبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الطبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الطبي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الطبي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الطبي الشتوي غير عمر إيهاب',
    // neighbor (R112)
    'محدش شارك في المعسكر القانوني الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الطبية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الطبية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الطبية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الطبية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الطبية غير عمر إيهاب',
    'محدش قدم الأنشطة الطبية غير عمر إيهاب',
    'محدش سلم الأنشطة الطبية غير عمر إيهاب',
    'محدش قدم الأنشطة الطبية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الطبي الشتوي/المخيم الطبي الشتوي');

// 2) Corrections دفاتر/دفتر/دفترين (first wins),
// حصة تسعة دفتر عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 دفاتر 9', 'جودي محمود جابت 8 دفتر 9',
    'جودي محمود جابت 8 دفترين 9',
    'جودي محمود جابت ثمانية دفتر تسعة',
    'جودي محمود جابت ثمانية دفاتر تسعة',
    'جودي محمود جابت في هندسة التبريد 8 دفتر 9',
    'جودي محمود جابت 8 دفتر 9 في هندسة التبريد',
    'جودي محمود جابت في اللغة الغوجاراتية الحديثة 8 دفاتر 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة دفتر عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة دفاتر عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة دفتر عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دفتر عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة دفتر اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دفتر عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دفتر عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 دفاتر 9', 'جودي محمود جابت 8 دفتر 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R112)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كراسات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كراسة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok دفاتر/دفتر/حصة تسعة دفتر عشرة');

// 3) Stop وقف الأعمال صباحا ومساء/إيقاف التنفيذ صباحا ومساء
// + صباحا ومساء before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال صباحا ومساء', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ صباحا ومساء', hF],
    ['وقف الأعمال صباحا ومساء بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ صباحا ومساء بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال صباحا ومساء قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال صباحا ومساء', hF],
    ['من فضلك وقف الأعمال صباحا ومساء قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال صباحا ومساء من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال صباحا ومساء', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ صباحا ومساء', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ صباحا ومساء', []],
    ['قبضت منه 1200 جنيه وقف الأعمال صباحا ومساء', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال صباحا ومساء', []],
    ['وقف الأعمال صباحا ومساء', []],
    ['إيقاف التنفيذ صباحا ومساء', []],
    ['قبضت منها 1200 جنيه وقف الأعمال صباحا ومساء', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ صباحا ومساء', hF],
    ['وقف الأعمال صباحا ومساء قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ صباحا ومساء من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال صباحا ومساء', []],
    ['إيقاف التنفيذ صباحا ومساء', []],
    ['امسح جودي محمود وقف الأعمال صباحا ومساء', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ صباحا ومساء', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال صباحا ومساء', hF],
    ['وقف الأعمال صباحا ومساء قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال صباحاً ومساءً', hF],
    ['إيقاف التنفيذ صباحاً ومساءً', []],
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
console.log('ok وقف الأعمال صباحا ومساء/إيقاف التنفيذ صباحا ومساء قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الطبية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الطبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الطبية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الطبية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الطبية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الطبية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الطبية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الطبية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الطبية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الطبية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الطبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الطبية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الطبية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الطبية كلها النهاردة يا بودي خلاص',
    // neighbors (R112)
    'هي سلمت الأنشطة القانونية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة القانونية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الطبية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الطبية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الطبية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الطبية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الطبية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الطبية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة التبريد', 'هندسة التبريد الحديثة',
    'اللغة الغوجاراتية الحديثة', 'اللغة الغوجاراتية', 'الغوجاراتية', 'التبريد',
    'علم الصخور', 'علم الصخور الحديث', 'الصخور']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة التبريد 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الغوجاراتية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الصخور تسعة')), grade('l5', 's1', 9));
  // neighbor (R112)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة النقل 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة التبريد/اللغة الغوجاراتية الحديثة/علم الصخور');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر طبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم طبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر طبي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم طبي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الطبي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الطبي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر طبي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم طبي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم طبي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر طبي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R112)
    ['هي عندها معسكر قانوني شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم قانوني شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر قانوني شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم طبي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر طبي شتوي/مخيم طبي شتوي الجاي');

// 7) Facts آخر مبلغ اتعوض لي منها بالظبط كان إمتى /
// آخر تعويض منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتعوض لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تعويض منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعوض لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تعويض منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعوض لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تعويض منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتعوض لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتعوض لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتعوض لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتعوضلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعوضي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R112)
    ['آخر مبلغ اتشاللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر شيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتعوض لي منها بالظبط/تعويض منها يا بودي');

// 8) Compound عشرين/خمسة وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 01:50 (25=01),
// إلا خمسين بالليل 00:10; أربعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمسة وعشرين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة خمسة وعشرين وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة خمسة وعشرين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين الصبح', '01:50', []],
    ['ضيف حصة لجودي محمود بكرة خمسة وعشرين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة خمسة وعشرين وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة خمسة وعشرين وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وعشرين إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة خمسة وعشرين إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمسة وعشرين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين بالليل', '01:50', []],
    ['ضيف حصة لجودي محمود بكرة خمسة وعشرين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة خمسة وعشرين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة خمسة وعشرين إلا خمسين بالليل', '00:10', []],
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين ظهراً', '01:50', []],
    ['حصة ليها بكرة خمسة وعشرين وخمسين ظهراً', '01:50', hF],
    // neighbors (أربعة وعشرين R112 compound)
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين الصبح', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين ظهراً', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين بالليل', '00:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمسة وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal koch_access_gesperrt kin / وصول الطباخ
// اتقفل نهائيا / kochAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// koch_access_gesperrt/kochzugang_gesperrt/
// وصول الطباخ اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { koch_access_gesperrt: true },
    { koch_access_gesperrt_at: '2026-12-01' },
    { kochAccessGesperrt: true },
    { kochAccessGesperrtAt: '2026-12-01' },
    { kochzugang_gesperrt: true },
    { kochzugang_gesperrt_at: '2026-12-01' },
    { status: 'koch_access_gesperrt' },
    { status: 'koch_portalzugang_gesperrt' },
    { status: 'koch_portal_access_gesperrt' },
    { status: 'kochzugang_gesperrt' },
    { status: 'kochzugang_blockiert' },
    { status: 'وصول الطباخ اتقفل' },
    { status: 'وصول الطباخ اتقفل نهائيا' },
    { status: 'وصول_الطباخ_اتقفل' },
    { status: 'وصول_الطباخ_اتقفل_نهائيا' },
    { status: 'وصول طباخ اتقفل نهائيا' },
    { status: 'وصول_جنايني_اتقفل_نهائيا' },
    { status: 'وصول شيف اتقفل نهائيا' },
    { status: 'وصول_شيف_اتقفل_نهائيا' },
    // neighbors (R112 gaertner)
    { gaertner_access_gesperrt: true },
    { gaertner_access_gesperrt_at: '2026-12-01' },
    { gaertnerzugang_gesperrt: true },
    { gaertnerzugang_gesperrt_at: '2026-12-01' },
    { gaertnerAccessGesperrt: true },
    { gaertnerAccessGesperrtAt: '2026-12-01' },
    { status: 'gaertner_access_gesperrt' },
    { status: 'gaertnerzugang_gesperrt' },
    { status: 'وصول الجنايني اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ koch_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ koch_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ kochAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kochAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ kochzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kochzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الطباخ اتقفل نهائيا');
console.log('review23Round113Boody20261221: all passed');
