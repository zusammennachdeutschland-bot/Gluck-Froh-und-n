/**
 * Review23 ROUND112 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-111. Fresh: المعسكر/المخيم القانوني الشتوي
 * + الأنشطة القانونية ما عدا/غير; كراسات/كراسة/كراستين corrections;
 * وقف الأعمال ليلا ونهارا/إيقاف التنفيذ ليلا ونهارا;
 * هي سلمت الأنشطة القانونية كلها;
 * هندسة النقل/اللغة السندية الحديثة/علم المعادن 9;
 * معسكر قانوني شتوي الجاي;
 * آخر مبلغ اترد لي/آخر رد; أربعة وعشرين وخمسين compound;
 * gaertner_access_gesperrt/وصول الجنايني اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round112Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر القانوني الشتوي/
// المخيم القانوني الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر قانوني شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم القانوني الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم قانوني شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم القانوني الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم القانوني الشتوي ما عدا عمر إيهاب',
    // neighbors (R111)
    'شاركوا في المعسكر الإداري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإداري الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإداري الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر القانوني الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم القانوني الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر القانوني الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر قانوني شتوي غير عمر إيهاب',
    'محدش شارك في المخيم القانوني الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر القانوني الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم القانوني الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم القانوني الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر القانوني الشتوي غير عمر إيهاب',
    'محدش حضر المخيم القانوني الشتوي غير عمر إيهاب',
    // neighbor (R111)
    'محدش شارك في المعسكر الإداري الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة القانونية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة القانونية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة القانونية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة القانونية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة القانونية غير عمر إيهاب',
    'محدش قدم الأنشطة القانونية غير عمر إيهاب',
    'محدش سلم الأنشطة القانونية غير عمر إيهاب',
    'محدش قدم الأنشطة القانونية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر القانوني الشتوي/المخيم القانوني الشتوي');

// 2) Corrections كراسات/كراسة/كراستين (first wins),
// حصة تسعة كراسة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 كراسات 9', 'جودي محمود جابت 8 كراسة 9',
    'جودي محمود جابت 8 كراستين 9',
    'جودي محمود جابت ثمانية كراسة تسعة',
    'جودي محمود جابت ثمانية كراسات تسعة',
    'جودي محمود جابت في هندسة النقل 8 كراسة 9',
    'جودي محمود جابت 8 كراسة 9 في هندسة النقل',
    'جودي محمود جابت في اللغة السندية الحديثة 8 كراسات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة كراسة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة كراسات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة كراسة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كراسة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كراسة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كراسة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كراسة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 كراسات 9', 'جودي محمود جابت 8 كراسة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R111)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مساطر 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مسطرة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok كراسات/كراسة/حصة تسعة كراسة عشرة');

// 3) Stop وقف الأعمال ليلا ونهارا/إيقاف التنفيذ ليلا ونهارا
// + ليلا ونهارا before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ليلا ونهارا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ليلا ونهارا', hF],
    ['وقف الأعمال ليلا ونهارا بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ليلا ونهارا بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ليلا ونهارا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ليلا ونهارا', hF],
    ['من فضلك وقف الأعمال ليلا ونهارا قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ليلا ونهارا من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ليلا ونهارا', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ليلا ونهارا', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ليلا ونهارا', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ليلا ونهارا', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ليلا ونهارا', []],
    ['وقف الأعمال ليلا ونهارا', []],
    ['إيقاف التنفيذ ليلا ونهارا', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ليلا ونهارا', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ليلا ونهارا', hF],
    ['وقف الأعمال ليلا ونهارا قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ليلا ونهارا من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ليلا ونهارا', []],
    ['إيقاف التنفيذ ليلا ونهارا', []],
    ['امسح جودي محمود وقف الأعمال ليلا ونهارا', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ليلا ونهارا', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ليلا ونهارا', hF],
    ['وقف الأعمال ليلا ونهارا قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ليلاً ونهاراً', hF],
    ['إيقاف التنفيذ ليلاً ونهاراً', []],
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
console.log('ok وقف الأعمال ليلا ونهارا/إيقاف التنفيذ ليلا ونهارا قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة القانونية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة القانونية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة القانونية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة القانونية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة القانونية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة القانونية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة القانونية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة القانونية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة القانونية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة القانونية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة القانونية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة القانونية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة القانونية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة القانونية كلها النهاردة يا بودي خلاص',
    // neighbors (R111)
    'هي سلمت الأنشطة الإدارية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإدارية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة القانونية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة القانونية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة القانونية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة القانونية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة القانونية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة القانونية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة النقل', 'هندسة النقل الحديثة',
    'اللغة السندية الحديثة', 'اللغة السندية', 'السندية', 'النقل',
    'علم المعادن', 'علم المعادن الحديث', 'المعادن']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة النقل 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة السندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم المعادن تسعة')), grade('l5', 's1', 9));
  // neighbor (R111)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنشاءات 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة النقل/اللغة السندية الحديثة/علم المعادن');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر قانوني شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم قانوني شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر قانوني شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم قانوني شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر القانوني الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم القانوني الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر قانوني شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم قانوني شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم قانوني شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر قانوني شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R111)
    ['هي عندها معسكر إداري شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إداري شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إداري شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم قانوني شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر قانوني شتوي/مخيم قانوني شتوي الجاي');

// 7) Facts آخر مبلغ اترد لي منها بالظبط كان إمتى /
// آخر رد منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اترد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر رد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اترد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر رد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اترد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر رد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اترد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اترد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اترد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتردلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتردي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R111)
    ['آخر مبلغ اتشاللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر شيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اترد لي منها بالظبط/رد منها يا بودي');

// 8) Compound عشرين/أربعة وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 00:50 (24=midnight),
// إلا خمسين بالليل 23:10; اتنين وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة أربعة وعشرين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين بالليل', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين بالليل', '00:50', hF],
    ['ضيف حصة ليها بكرة أربعة وعشرين وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين الصبح', '00:50', []],
    ['ضيف حصة لجودي محمود بكرة أربعة وعشرين وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين الصبح', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين العشا', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين المغرب', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وعشرين إلا خمسين بالليل', '23:10', []],
    ['حصة ليها بكرة أربعة وعشرين إلا خمسين بالليل', '23:10', hF],
    ['حصة لجودي محمود بكرة الساعة أربعة وعشرين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين بالليل', '00:50', []],
    ['ضيف حصة لجودي محمود بكرة أربعة وعشرين وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين إلا خمسين بالليل', '23:10', []],
    ['حصة لجودي محمود بكرة أربعة وعشرين وخمسين ظهراً', '00:50', []],
    ['حصة ليها بكرة أربعة وعشرين وخمسين ظهراً', '00:50', hF],
    // neighbors (اتنين وعشرين R110 compound)
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين الصبح', '10:50', []],
    ['حصة لجودي محمود بكرة اتنين وعشرين وخمسين ظهراً', '22:50', []],
    ['حصة ليها بكرة اتنين وعشرين وخمسين بالليل', '10:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة أربعة وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal gaertner_access_gesperrt kin / وصول الجنايني
// اتقفل نهائيا / gaertnerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// gaertner_access_gesperrt/gaertnerzugang_gesperrt/
// وصول الجنايني اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { gaertner_access_gesperrt: true },
    { gaertner_access_gesperrt_at: '2026-12-01' },
    { gaertnerAccessGesperrt: true },
    { gaertnerAccessGesperrtAt: '2026-12-01' },
    { gaertnerzugang_gesperrt: true },
    { gaertnerzugang_gesperrt_at: '2026-12-01' },
    { status: 'gaertner_access_gesperrt' },
    { status: 'gaertner_portalzugang_gesperrt' },
    { status: 'gaertner_portal_access_gesperrt' },
    { status: 'gaertnerzugang_gesperrt' },
    { status: 'gaertnerzugang_blockiert' },
    { status: 'وصول الجنايني اتقفل' },
    { status: 'وصول الجنايني اتقفل نهائيا' },
    { status: 'وصول_الجنايني_اتقفل' },
    { status: 'وصول_الجنايني_اتقفل_نهائيا' },
    { status: 'وصول جنايني اتقفل نهائيا' },
    { status: 'وصول_عاملة_نظافة_اتقفل_نهائيا' },
    { status: 'وصول بستاني اتقفل نهائيا' },
    { status: 'وصول_بستاني_اتقفل_نهائيا' },
    // neighbors (R111 putzfrau)
    { putzfrau_access_gesperrt: true },
    { putzfrau_access_gesperrt_at: '2026-12-01' },
    { putzfrauzugang_gesperrt: true },
    { putzfrauzugang_gesperrt_at: '2026-12-01' },
    { putzfrauAccessGesperrt: true },
    { putzfrauAccessGesperrtAt: '2026-12-01' },
    { status: 'putzfrau_access_gesperrt' },
    { status: 'putzfrauzugang_gesperrt' },
    { status: 'وصول عاملة النظافة اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ gaertner_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ gaertner_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ gaertnerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ gaertnerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ gaertnerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ gaertnerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الجنايني اتقفل نهائيا');
console.log('review23Round112Boody20261221: all passed');
