/**
 * Review23 ROUND116 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-115. Fresh: المعسكر/المخيم الثقافي الشتوي
 * + الأنشطة الثقافية ما عدا/غير; أشكال/شكل/شكلين corrections;
 * وقف الأعمال شهرا وسنة/إيقاف التنفيذ شهرا وسنة;
 * هي سلمت الأنشطة الثقافية كلها;
 * هندسة الإضاءة/اللغة التاميلية الحديثة/علم الزلازل 9;
 * معسكر ثقافي شتوي الجاي;
 * آخر مبلغ اتحول لي/آخر تحويل (آخر تحويل منها already worked, swapped); تمانية وعشرين وخمسين compound;
 * schneider_access_gesperrt/وصول الخياط اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round116Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الثقافي الشتوي/
// المخيم الثقافي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر ثقافي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم ثقافي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    // neighbors (R115)
    'شاركوا في المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التربوي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التربوي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الثقافي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الثقافي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الثقافي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر ثقافي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الثقافي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الثقافي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الثقافي الشتوي غير عمر إيهاب',
    // neighbor (R115)
    'محدش شارك في المعسكر التربوي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الثقافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الثقافية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الثقافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الثقافية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الثقافية غير عمر إيهاب',
    'محدش قدم الأنشطة الثقافية غير عمر إيهاب',
    'محدش سلم الأنشطة الثقافية غير عمر إيهاب',
    'محدش قدم الأنشطة الثقافية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الثقافي الشتوي/المخيم الثقافي الشتوي');

// 2) Corrections أشكال/شكل/شكلين (first wins),
// حصة تسعة شكل عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أشكال 9', 'جودي محمود جابت 8 شكل 9',
    'جودي محمود جابت 8 شكلين 9',
    'جودي محمود جابت ثمانية شكل تسعة',
    'جودي محمود جابت ثمانية أشكال تسعة',
    'جودي محمود جابت في هندسة الإضاءة 8 شكل 9',
    'جودي محمود جابت 8 شكل 9 في هندسة الإضاءة',
    'جودي محمود جابت في اللغة التاميلية الحديثة 8 أشكال 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة شكل عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أشكال عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة شكل عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شكل عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة شكل اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شكل عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شكل عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 أشكال 9', 'جودي محمود جابت 8 شكل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R115)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ألوان 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لون عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أشكال/شكل/حصة تسعة شكل عشرة');

// 3) Stop وقف الأعمال شهرا وسنة/إيقاف التنفيذ شهرا وسنة
// + شهرا وسنة before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال شهرا وسنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ شهرا وسنة', hF],
    ['وقف الأعمال شهرا وسنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ شهرا وسنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال شهرا وسنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال شهرا وسنة', hF],
    ['من فضلك وقف الأعمال شهرا وسنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال شهرا وسنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال شهرا وسنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ شهرا وسنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ شهرا وسنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال شهرا وسنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال شهرا وسنة', []],
    ['وقف الأعمال شهرا وسنة', []],
    ['إيقاف التنفيذ شهرا وسنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال شهرا وسنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ شهرا وسنة', hF],
    ['وقف الأعمال شهرا وسنة قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ شهرا وسنة من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال شهرا وسنة', []],
    ['إيقاف التنفيذ شهرا وسنة', []],
    ['امسح جودي محمود وقف الأعمال شهرا وسنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ شهرا وسنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال شهرا وسنة', hF],
    ['وقف الأعمال شهرا وسنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال شهراً وسنةً', hF],
    ['إيقاف التنفيذ شهراً وسنةً', []],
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
console.log('ok وقف الأعمال شهرا وسنة/إيقاف التنفيذ شهرا وسنة قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الثقافية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الثقافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الثقافية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الثقافية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الثقافية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الثقافية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الثقافية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الثقافية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الثقافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الثقافية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص',
    // neighbors (R115)
    'هي سلمت الأنشطة التربوية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التربوية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الثقافية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الثقافية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الإضاءة', 'هندسة الإضاءة الحديثة',
    'اللغة التاميلية الحديثة', 'التاميلية الحديثة', 'الإضاءة', 'الإضاءة القديمة',
    'علم الزلازل', 'الزلازل', 'هندسة الإضاءة القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإضاءة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التاميلية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الزلازل تسعة')), grade('l5', 's1', 9));
  // neighbor (R115)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة التكييف 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة البنغالية القديمة 9')), grade('l5', 's1', 9)); // R115 neighbor
}
console.log('ok هندسة الإضاءة/اللغة التاميلية الحديثة/علم الزلازل');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الثقافي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الثقافي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم ثقافي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر ثقافي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R115)
    ['هي عندها معسكر تربوي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تربوي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تربوي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم ثقافي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر ثقافي شتوي/مخيم ثقافي شتوي الجاي');

// 7) Facts آخر مبلغ اتحول لي منها بالظبط كان إمتى /
// آخر تحويل منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتحول لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحول لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تحويل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحول لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحول لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحول لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحول لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحولات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحولي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R115)
    ['آخر مبلغ اتخصم لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر خصمة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر خصم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/], // already worked
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتحول لي منها بالظبط/تحويل منها يا بودي');

// 8) Compound عشرين/تمانية وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 04:50 (28=04),
// إلا خمسين بالليل 03:10; سبعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تمانية وعشرين وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين بالليل', '04:50', []],
    ['حصة ليها بكرة تمانية وعشرين وخمسين بالليل', '04:50', hF],
    ['ضيف حصة ليها بكرة تمانية وعشرين وخمسين بالليل', '04:50', hF],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين الصبح', '04:50', []],
    ['ضيف حصة لجودي محمود بكرة تمانية وعشرين وخمسين الصبح', '04:50', []],
    ['حصة ليها بكرة تمانية وعشرين وخمسين الصبح', '04:50', hF],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين المغرب', '04:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين العشا', '04:50', []],
    ['حصة ليها بكرة تمانية وعشرين وخمسين المغرب', '04:50', hF],
    ['حصة لجودي محمود بكرة تمانية وعشرين إلا خمسين بالليل', '03:10', []],
    ['حصة ليها بكرة تمانية وعشرين إلا خمسين بالليل', '03:10', hF],
    ['حصة لجودي محمود بكرة الساعة تمانية وعشرين وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين بالليل', '04:50', []],
    ['ضيف حصة لجودي محمود بكرة تمانية وعشرين وخمسين الصبح', '04:50', []],
    ['حصة ليها بكرة تمانية وعشرين وخمسين بالليل', '04:50', hF],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين المغرب', '04:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين إلا خمسين بالليل', '03:10', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين ظهراً', '04:50', []],
    ['حصة ليها بكرة تمانية وعشرين وخمسين ظهراً', '04:50', hF],
    // neighbors (خمسة/سبعة وعشرين R115 compound)
    ['حصة لجودي محمود بكرة خمسة وعشرين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة سبعة وعشرين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة سبعة وعشرين وخمسين الصبح', '03:50', []],
    ['حصة لجودي محمود بكرة سبعة وعشرين وخمسين ظهراً', '03:50', []],
    ['حصة ليها بكرة سبعة وعشرين وخمسين بالليل', '03:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تمانية وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal schneider_access_gesperrt kin / وصول الخياط
// اتقفل نهائيا / schneiderAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// schneider_access_gesperrt/schneiderzugang_gesperrt/
// وصول الخياط اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { schneider_access_gesperrt: true },
    { schneider_access_gesperrt_at: '2026-12-01' },
    { schneiderAccessGesperrt: true },
    { schneiderAccessGesperrtAt: '2026-12-01' },
    { schneiderzugang_gesperrt: true },
    { schneiderzugang_gesperrt_at: '2026-12-01' },
    { status: 'schneider_access_gesperrt' },
    { status: 'schneider_portalzugang_gesperrt' },
    { status: 'schneider_portal_access_gesperrt' },
    { status: 'schneiderzugang_gesperrt' },
    { status: 'schneiderzugang_blockiert' },
    { status: 'وصول الخياط اتقفل' },
    { status: 'وصول الخياط اتقفل نهائيا' },
    { status: 'وصول_الخياط_اتقفل' },
    { status: 'وصول_الخياط_اتقفل_نهائيا' },
    { status: 'وصول خياط اتقفل نهائيا' },
    { status: 'وصول_ترزي_اتقفل_نهائيا' },
    { status: 'وصول خياطة اتقفل نهائيا' },
    { status: 'وصول_خياطة_اتقفل_نهائيا' },
    // neighbors (R115 fleischer)
    { fleischer_access_gesperrt: true },
    { fleischer_access_gesperrt_at: '2026-12-01' },
    { fleischerzugang_gesperrt: true },
    { fleischerzugang_gesperrt_at: '2026-12-01' },
    { fleischerAccessGesperrt: true },
    { fleischerAccessGesperrtAt: '2026-12-01' },
    { status: 'fleischer_access_gesperrt' },
    { status: 'fleischerzugang_gesperrt' },
    { status: 'وصول الجزار اتقفل نهائيا' },
    { fleischer_access_gesperrt: true },
    { fleischerzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الجزار اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ schneider_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schneider_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schneiderAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schneiderAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schneiderzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schneiderzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخياط اتقفل نهائيا');
console.log('review23Round116Boody20261221: all passed');
