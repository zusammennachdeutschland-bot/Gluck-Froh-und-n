/**
 * Review23 ROUND123 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-122 (checklist R121+R122). Probe-verified
 * FAILING before fix (all 9); swaps: هندسة الصوتيات/اللغة
 * السنهالية الحديثة/علم الفطريات/الطحالب/الزلازل already
 * worked -> هندسة النانو/اللغة المالطية الحديثة/علم التشفير الكمي.
 * Fresh: المعسكر/المخيم الإرشادي الشتوي + الأنشطة الإرشادية
 * ما عدا/غير; مقاطع/مقطع/مقطعين corrections;
 * وقف الأعمال ست سنين/إيقاف التنفيذ ست سنين;
 * هي سلمت الأنشطة الإرشادية كلها;
 * هندسة النانو/اللغة المالطية الحديثة/علم التشفير الكمي 9;
 * معسكر إرشادي شتوي الجاي;
 * آخر مبلغ اتعتمد لي/آخر اعتمادة منها; خمسة وتلاتين وخمسين compound;
 * schmidt_access_gesperrt/وصول الحداد اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round123Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الإرشادي الشتوي/
// المخيم الإرشادي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر إرشادي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإرشادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم إرشادي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الإرشادي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الإرشادي الشتوي ما عدا عمر إيهاب',
    // neighbors (R122)
    'شاركوا في المعسكر القيادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم القيادي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر القيادي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الإرشادي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الإرشادي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الإرشادي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر إرشادي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الإرشادي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الإرشادي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الإرشادي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الإرشادي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم الإرشادي الشتوي غير عمر إيهاب',
    // neighbor (R122)
    'محدش شارك في المعسكر القيادي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الإرشادية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإرشادية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الإرشادية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإرشادية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الإرشادية غير عمر إيهاب',
    'محدش قدم الأنشطة الإرشادية غير عمر إيهاب',
    'محدش سلم الأنشطة الإرشادية غير عمر إيهاب',
    'محدش قدم الأنشطة الإرشادية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الإرشادي الشتوي/المخيم الإرشادي الشتوي');

// 2) Corrections مقاطع/مقطع/مقطعين (first wins),
// حصة تسعة مقطع عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 مقاطع 9', 'جودي محمود جابت 8 مقطع 9',
    'جودي محمود جابت 8 مقطعين 9',
    'جودي محمود جابت ثمانية مقطع تسعة',
    'جودي محمود جابت ثمانية مقاطع تسعة',
    'جودي محمود جابت في هندسة النانو 8 مقطع 9',
    'جودي محمود جابت 8 مقطع 9 في هندسة النانو',
    'جودي محمود جابت في اللغة المالطية الحديثة 8 مقاطع 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة مقطع عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة مقاطع عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة مقطع عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مقطع عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مقطع اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مقطع عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مقطع عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 مقاطع 9', 'جودي محمود جابت 8 مقطع 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R122)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أسطر 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سطر عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok مقاطع/مقطع/حصة تسعة مقطع عشرة');

// 3) Stop وقف الأعمال ست سنين/إيقاف التنفيذ ست سنين
// + ست سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ست سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ست سنين', hF],
    ['وقف الأعمال ست سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ست سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ست سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ست سنين', hF],
    ['من فضلك وقف الأعمال ست سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ست سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ست سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ست سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ست سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ست سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ست سنين', []],
    ['وقف الأعمال ست سنين', []],
    ['إيقاف التنفيذ ست سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ست سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ست سنين', hF],
    ['وقف الأعمال ست سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ست سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ست سنين', []],
    ['إيقاف التنفيذ ست سنين', []],
    ['امسح جودي محمود وقف الأعمال ست سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ست سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ست سنين', hF],
    ['وقف الأعمال ست سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة سنين', hF],
    ['إيقاف التنفيذ ستة سنين', []],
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
console.log('ok وقف الأعمال ست سنين/إيقاف التنفيذ ست سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الإرشادية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الإرشادية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإرشادية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الإرشادية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الإرشادية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإرشادية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الإرشادية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الإرشادية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الإرشادية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الإرشادية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإرشادية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإرشادية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الإرشادية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الإرشادية كلها النهاردة يا بودي خلاص',
    // neighbors (R122)
    'هي سلمت الأنشطة القيادية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة القيادية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإرشادية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإرشادية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الإرشادية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإرشادية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإرشادية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الإرشادية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة النانو', 'هندسة النانو الحديثة',
    'اللغة المالطية الحديثة', 'المالطية الحديثة', 'النانو القديم',
    'علم التشفير الكمي', 'التشفير الكمي', 'هندسة النانو القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة النانو 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة المالطية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم التشفير الكمي تسعة')), grade('l5', 's1', 9));
  // neighbor (R122)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الليزر 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأمازيغية الحديثة 9')), grade('l5', 's1', 9)); // R122 neighbor
}
console.log('ok هندسة النانو/اللغة المالطية الحديثة/علم التشفير الكمي');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر إرشادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إرشادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إرشادي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم إرشادي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الإرشادي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الإرشادي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إرشادي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم إرشادي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم إرشادي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر إرشادي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R122)
    ['هي عندها معسكر قيادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم قيادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر قيادي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم إرشادي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر إرشادي شتوي/مخيم إرشادي شتوي الجاي');

// 7) Facts آخر مبلغ اتعتمد لي منها بالظبط كان إمتى /
// آخر اعتمادة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر اعتمادة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعتمد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر اعتمادة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعتمد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر اعتمادة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتعتمد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتعتمد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتعتمد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتعتمدات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعتمدي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R122)
    ['آخر مبلغ اتسجل لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسجيلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسجيلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R121 neighbor
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتعتمد لي منها بالظبط/اعتمادة منها يا بودي');

// 8) Compound عشرين/خمسة وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 10:50 (35=11),
// إلا خمسين بالليل 10:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []],
    ['حصة ليها بكرة خمسة وتلاتين وخمسين بالليل', '11:50', hF],
    ['ضيف حصة ليها بكرة خمسة وتلاتين وخمسين بالليل', '11:50', hF],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين الصبح', '11:50', []],
    ['ضيف حصة لجودي محمود بكرة خمسة وتلاتين وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة خمسة وتلاتين وخمسين الصبح', '11:50', hF],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين المغرب', '11:50', []],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين العشا', '11:50', []],
    ['حصة ليها بكرة خمسة وتلاتين وخمسين المغرب', '11:50', hF],
    ['حصة لجودي محمود بكرة خمسة وتلاتين إلا خمسين بالليل', '10:10', []],
    ['حصة ليها بكرة خمسة وتلاتين إلا خمسين بالليل', '10:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمسة وتلاتين وخمسين بالليل', '11:50', []],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []],
    ['ضيف حصة لجودي محمود بكرة خمسة وتلاتين وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة خمسة وتلاتين وخمسين بالليل', '11:50', hF],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين المغرب', '11:50', []],
    ['حصة لجودي محمود بكرة خمسة وتلاتين إلا خمسين بالليل', '10:10', []],
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين ظهراً', '11:50', []],
    ['حصة ليها بكرة خمسة وتلاتين وخمسين ظهراً', '11:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R121)
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', []], // R122 neighbor
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []], // R121 neighbor
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمسة وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal schmidt_access_gesperrt kin / وصول الحداد
// اتقفل نهائيا / schmidtAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// schmidt_access_gesperrt/schmidtzugang_gesperrt/
// وصول الحداد اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { schmidt_access_gesperrt: true },
    { schmidt_access_gesperrt_at: '2026-12-01' },
    { schmidtAccessGesperrt: true },
    { schmidtAccessGesperrtAt: '2026-12-01' },
    { schmidtzugang_gesperrt: true },
    { schmidtzugang_gesperrt_at: '2026-12-01' },
    { status: 'schmidt_access_gesperrt' },
    { status: 'schmidt_portalzugang_gesperrt' },
    { status: 'schmidt_portal_access_gesperrt' },
    { status: 'schmidtzugang_gesperrt' },
    { status: 'schmidtzugang_blockiert' },
    { status: 'وصول الحداد اتقفل' },
    { status: 'وصول الحداد اتقفل نهائيا' },
    { status: 'وصول_الحداد_اتقفل' },
    { status: 'وصول_الحداد_اتقفل_نهائيا' },
    { status: 'وصول حداد اتقفل نهائيا' },
    { status: 'وصول_صاحب_الورشة_اتقفل_نهائيا' },
    { status: 'وصول حدادة اتقفل نهائيا' },
    { status: 'وصول_حدادة_اتقفل_نهائيا' },
    { status: 'وصول الحدادة اتقفل نهائيا' },
    { status: 'وصول صاحب الورشة اتقفل نهائيا' },
    // neighbors (R122 mueller)
    { mueller_access_gesperrt: true },
    { mueller_access_gesperrt_at: '2026-12-01' },
    { muellerzugang_gesperrt: true },
    { muellerzugang_gesperrt_at: '2026-12-01' },
    { muellerAccessGesperrt: true },
    { muellerAccessGesperrtAt: '2026-12-01' },
    { status: 'mueller_access_gesperrt' },
    { status: 'muellerzugang_gesperrt' },
    { status: 'وصول الطحان اتقفل نهائيا' },
    { mueller_access_gesperrt: true },
    { muellerzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الطحان اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ schmidt_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schmidt_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schmidtAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schmidtAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schmidtzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schmidtzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الحداد اتقفل نهائيا');
console.log('review23Round123Boody20261221: all passed');
