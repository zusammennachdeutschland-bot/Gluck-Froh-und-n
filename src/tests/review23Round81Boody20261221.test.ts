/**
 * Review23 ROUND81 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-80. Fresh probing: «شاركوا في
 * المخيم ما عدا X» NULL, bare «شاركوا في المعسكر/
 * المخيم ما عدا X» NULL, «حضروا المعسكر/المخيم ما
 * عدا X» present (wrong polarity), «محدش شارك في
 * المخيم/المعسكر غير X» NULL, «ما شاركوش/ما حضروش
 * المخيم/المعسكر ما عدا X» refusal (كلهم شاركوا في
 * المعسكر, محدش حضر المعسكر, كانت حاضرة already
 * correct); «8 تصحيحات/تصحيحاً 9» PAYMENT, «8
 * تصحيح 9» grade 9 (second wins), «حصة تسعة
 * تصحيحات/الساعة تسعة تصحيح عشرة» NULL (plain تسعة
 * تصحيح عشرة بالليل already 22:00); توقيف كل
 * المهام/وقف المهام كلها/وقف كل الشغل دلوقتي حالا
 * trailing carded delete+payment, leading NULL,
 * trailing يا بودي/من فضلك and medial يا بودي/لو
 * سمحت carded payment (plain وقف كل المهام/إيقاف
 * جميع المهام دلوقتي حالا already refusal); هي
 * قدمت الواجب كله/سلمت/قدمت المهام/التكليفات/
 * التدريبات كلها NULL, ما سلمتش/ما قدمتش الواجب
 * كله/المهام كلها refusal (هي سلمت/قدمت الواجبات
 * كلها, سلمت الواجب كله already hw); جابت في
 * هندسة العمارة/اللغة الهندية/علم الجغرافيا 9
 * PAYMENT (plain الجغرافيا already grade); عندها
 * معسكر/مخيم صيفي/رحلة مدرسية الجاي NULL (معسكر/
 * مخيم/رحلة الجاي already exempt); آخر قسط دفعته/
 * إيداع منها/قسط منها كان إمتى NULL; compound بعد
 * الفجر/قبل الشروق with و29/وثلاثين/دقيقة/الساعة
 * NULL (plain ستة وتسعة وعشرين بعد الفجر, واحدة
 * واتنين وثلاثين ظهراً=13:32 already correct);
 * portal رابط الطالب اتقفل/schuelerlink_blockiert
 * resurrected in all four guards (student_link_
 * blocked/schülerlink_blockiert + bool/stamp
 * already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round81Boody20261221.test.ts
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

// 1) Exception شاركوا في المخيم = absent; محدش
// شارك/ما شاركوش/ما حضروش المخيم = present;
// حضروا المعسكر/المخيم = absent (never present).
{
  for (const q of ['كلهم شاركوا في المخيم ما عدا عمر إيهاب',
    'شاركوا في المعسكر ما عدا عمر إيهاب',
    'شاركوا في المخيم ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المخيم الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر صيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في مخيم صيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر ما عدا عمر إيهاب',
    'كلهم حضروا المخيم ما عدا عمر إيهاب',
    'كلهم حضروا معسكر صيفي ما عدا عمر إيهاب',
    'كلهم حضروا مخيم صيفي ما عدا عمر إيهاب',
    // neighbor (already absent before R81)
    'كلهم شاركوا في المعسكر ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المخيم غير عمر إيهاب',
    'محدش شارك في المعسكر غير عمر إيهاب',
    'ما حدش شارك في مخيم صيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المخيم ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر ما عدا عمر إيهاب',
    // neighbor (already present before R81)
    'محدش حضر المعسكر غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الواجبات ما عدا عمر إيهاب',
    'كلهم قدموا الواجبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الواجبات غير عمر إيهاب',
    'محدش قدم الواجبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R81)
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت حاضرة')), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المخيم/حضروا المعسكر');

// 2) Corrections تصحيحات/تصحيح (first wins),
// حصة تسعة تصحيحات عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تصحيحات 9',
    'جودي محمود جابت 8 تصحيحاً 9',
    'جودي محمود جابت ثمانية تصحيحات تسعة'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  // Bare تصحيح is a correction marker: second wins (R67).
  for (const q of ['جودي محمود جابت 8 تصحيح 9',
    'جودي محمود جابت ثمانية تصحيح تسعة',
    'جودي محمود جابت في هندسة العمارة 8 تصحيح 9',
    'جودي محمود جابت 8 تصحيح 9 في هندسة العمارة'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تصحيحات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تصحيح عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تصحيحات عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تصحيحاً عشرة بالليل',
    // neighbor (already 22:00 before R81)
    'حصة لجودي محمود بكرة تسعة تصحيح عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تصحيح عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تصحيح اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تصحيحات 9', 'جودي محمود جابت 8 تصحيح 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R80)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تعديل 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تعديل عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تصحيحات/تصحيح/حصة تسعة تصحيحات عشرة');

// 3) Trailing/leading توقيف/المهام كلها/كل الشغل,
// trailing يا بودي/من فضلك, medial يا بودي/لو سمحت;
// plain وقف كل المهام/إيقاف جميع المهام دلوقتي حالا
// already refusal neighbors.
{
  for (const q of ['امسح جودي محمود توقيف كل المهام دلوقتي حالا',
    'امسح جودي محمود توقيف جميع المهام دلوقتي حالا',
    'امسح جودي محمود وقف المهام كلها دلوقتي حالا',
    'امسح جودي محمود إيقاف المهام كلها دلوقتي حالا',
    'امسح جودي محمود وقف العمليات كلها دلوقتي حالا',
    'امسح جودي محمود وقف كل الشغل دلوقتي حالا',
    'امسح جودي محمود وقف كل المهام دلوقتي حالا يا بودي',
    'امسح جودي محمود وقف كل المهام دلوقتي حالا من فضلك',
    'توقيف كل المهام دلوقتي حالا امسح جودي محمود',
    'وقف المهام كلها دلوقتي حالا امسح جودي محمود',
    'وقف كل حاجة دلوقتي حالا امسح جودي محمود',
    'جودي محمود دفعت 150 توقيف كل المهام دلوقتي حالا',
    'جودي محمود دفعت 150 وقف المهام كلها دلوقتي حالا',
    'جودي محمود دفعت 150 وقف كل الشغل دلوقتي حالا',
    'جودي محمود دفعت 150 وقف كل المهام دلوقتي حالا يا بودي',
    'جودي محمود دفعت 150 وقف كل المهام دلوقتي حالا من فضلك',
    'جودي محمود دفعت 150 يا بودي وقف كل المهام دلوقتي حالا',
    'جودي محمود دفعت 150 لو سمحت وقف كل المهام دلوقتي حالا',
    // neighbors (already refusal before R81)
    'امسح جودي محمود وقف كل المهام دلوقتي حالا',
    'امسح جودي محمود إيقاف جميع المهام دلوقتي حالا',
    'وقف كل المهام دلوقتي حالا امسح جودي محمود',
    'إيقاف جميع المهام دلوقتي حالا امسح جودي محمود',
    'جودي محمود دفعت 150 وقف كل المهام دلوقتي حالا',
    'جودي محمود دفعت 150 إيقاف جميع المهام دلوقتي حالا']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok توقيف كل المهام/وقف المهام كلها دلوقتي حالا');

// 4) Pronouns قدمت الواجب كله/سلمت/قدمت المهام
// كلها (never payment/refusal); سلمت/قدمت الواجبات
// كلها neighbors.
{
  for (const q of ['هي قدمت الواجب كله', 'هي سلمت المهام كلها',
    'هي قدمت المهام كلها', 'هي سلمت كل المهام', 'هي قدمت كل المهام',
    'هي سلمت التكليفات كلها', 'هي قدمت التكليفات كلها',
    'هي سلمت التدريبات كلها', 'هي قدمت التدريبات كلها',
    'هي أنجزت الواجب كله', 'هي خلصت الواجب كله', 'هي أكملت الواجب كله'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو قدم الواجب كله', 'هو سلم المهام كلها',
    'هو قدم المهام كلها'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما سلمتش الواجب كله', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الواجب كله', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما سلمتش المهام كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش المهام كلها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('جودي محمود قدمت الواجب كله')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود سلمت المهام كلها')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('جودي محمود قدمت المهام كلها')), hw('l5', 's1', true));
  for (const q of ['هي قدمت الواجب كله', 'هي سلمت المهام كلها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (already hw before R81)
  assert.deepEqual(acts(cmd('هي سلمت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي قدمت الواجبات كلها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي سلمت الواجب كله', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير قدمت الواجب كله/سلمت المهام كلها');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة العمارة', 'هندسة العمارة الحديثة',
    'اللغة الهندية', 'اللغة الهندية الحديثة', 'الهندية', 'العمارة',
    'علم الجغرافيا', 'علم الجغرافيا الحديث', 'الجغرافيا']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة العمارة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الهندية 9')), grade('l5', 's1', 9));
  // neighbors (already grade before R81)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الطيران 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة العمارة/اللغة الهندية/علم الجغرافيا');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم صيفي الجاي', hF, 'lf1'],
    ['هي عندها رحلة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم صيفي الجاية', hF, 'lf1'],
    ['هي عندها رحلة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها مخيم صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها رحلة مدرسية الحصة الجاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده رحلة مدرسية الجاي', [], 'lof'],
    // neighbors (already exempt before R81)
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    ['هي عندها رحلة الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر/مخيم صيفي/رحلة مدرسية الجاي');

// 7) Facts آخر قسط دفعته/إيداع منها/قسط منها,
// كانت إمتى-first (plain حوالة neighbors).
{
  for (const [q, h, re] of [
    ['آخر قسط دفعته كان إمتى؟', hF, /2026-12-15/],
    ['آخر قسط دفعته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قسط دفعته كانت إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قسط منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع كان إمتى؟', hF, /2026-12-15/],
    ['كانت إمتى آخر قسط دفعته؟', hF, /2026-12-15/],
    ['إمتى كان آخر إيداع منها؟', hF, /2026-12-15/],
    ['آخر قسط دفعته جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر إيداع من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر قسط من جودي محمود كان إمتى؟', [], /2026-12-15/],
    ['آخر قسط دفعه كان إمتى؟', hM, /2026-12-17/],
    ['آخر إيداع منه كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R81)
    ['آخر حوالة استلمتها منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قسط وصلني منها كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر قسط دفعته/إيداع منها');

// 8) Compound minutes, بعد الفجر/قبل الشروق periods
// (و29/وثلاثين/دقيقة/الساعة forms; واحدة واتنين
// وثلاثين ظهراً = 13:32 neighbor, never 01:32).
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة ستة و29 بعد الفجر', '06:29'],
    ['حصة لجودي محمود بكرة ستة وثلاثين بعد الفجر', '06:30'],
    ['حصة لجودي محمود بكرة الساعة ستة وتسعة وعشرين بعد الفجر', '06:29'],
    ['حصة لجودي محمود بكرة ستة وتسعة وعشرين دقيقة بعد الفجر', '06:29'],
    ['حصة لجودي محمود بكرة ستة واتنين وثلاثين بعد الفجر', '06:32'],
    ['حصة لجودي محمود بكرة خمسة و29 قبل الشروق', '05:29'],
    ['حصة لجودي محمود بكرة خمسة وثلاثين قبل الشروق', '05:30'],
    ['حصة لجودي محمود بكرة الساعة خمسة وتسعة وعشرين قبل الشروق', '05:29'],
    ['حصة لجودي محمود بكرة خمسة وتسعة وعشرين دقيقة قبل الشروق', '05:29'],
    ['حصة لجودي محمود بكرة خمسة واتنين وثلاثين قبل الشروق', '05:32'],
    // neighbors (already correct before R81)
    ['حصة لجودي محمود بكرة ستة وتسعة وعشرين بعد الفجر', '06:29'],
    ['حصة لجودي محمود بكرة خمسة وتسعة وعشرين قبل الشروق', '05:29'],
    ['حصة لجودي محمود بكرة ستة إلا خمسة وعشرين بعد الفجر', '05:35'],
    ['حصة لجودي محمود بكرة خمسة إلا خمسة وعشرين قبل الشروق', '04:35'],
    ['حصة لجودي محمود بكرة واحدة واتنين وثلاثين ظهراً', '13:32'],
    ['حصة لجودي محمود بكرة واحدة واتنين وثلاثين بعد الظهر', '13:32'],
    ['حصة لجودي محمود بكرة الساعة واحدة واتنين وثلاثين ظهراً', '13:32'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة بعد الفجر/قبل الشروق المركبة');

// 9) Portal رابط الطالب اتقفل (all four guards;
// student_link_blocked/schülerlink_blockiert + bool/
// stamp already covered).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'رابط الطالب اتقفل' },
    { status: 'رابط الطالب اتقفل نهائيا' },
    { status: 'رابط_الطالب_اتقفل' },
    { status: 'رابط_الطالب_اتقفل_نهائيا' },
    { status: 'schuelerlink_blockiert' },
    // neighbors (already gone before R81)
    { status: 'student_link_blocked' },
    { status: 'schülerlink_blockiert' },
    { studentLinkBlocked: true },
    { studentLinkBlockedAt: '2026-12-01' },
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
  assert.equal(isPortalStudentGoneRecord({ studentLinkBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ studentLinkBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal رابط الطالب اتقفل');
console.log('review23Round81Boody20261221: all passed');
