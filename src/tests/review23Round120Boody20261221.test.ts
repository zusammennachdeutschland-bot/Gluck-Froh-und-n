/**
 * Review23 ROUND120 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-119. Probe-verified FAILING before fix
 * (all 9); swaps: هندسة الطيران/اللغة الأردية الحديثة/
 * علم الفلك already worked -> هندسة الميكاترونكس/
 * اللغة العبرية الحديثة/علم الوراثة; الأدبية أنشطة already
 * worked, سياحي/سياحية fresh failing.
 * Fresh: المعسكر/المخيم السياحي الشتوي + الأنشطة السياحية
 * ما عدا/غير; جمل/جملة/جملتين corrections;
 * وقف الأعمال تلات سنين/إيقاف التنفيذ تلات سنين;
 * هي سلمت الأنشطة السياحية كلها;
 * هندسة الميكاترونكس/اللغة العبرية الحديثة/علم الوراثة 9;
 * معسكر سياحي شتوي الجاي;
 * آخر مبلغ اتراجع لي/آخر مراجعة منها; اتنين وتلاتين وخمسين compound;
 * jaeger_access_gesperrt/وصول الصياد اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round120Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر السياحي الشتوي/
// المخيم السياحي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر سياحي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم السياحي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم سياحي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم السياحي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم السياحي الشتوي ما عدا عمر إيهاب',
    // neighbors (R119)
    'شاركوا في المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الترفيهي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الترفيهي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر السياحي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم السياحي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر السياحي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر سياحي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم السياحي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم السياحي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم السياحي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر السياحي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم السياحي الشتوي غير عمر إيهاب',
    // neighbor (R119)
    'محدش شارك في المعسكر الترفيهي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة السياحية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة السياحية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة السياحية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة السياحية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة السياحية غير عمر إيهاب',
    'محدش قدم الأنشطة السياحية غير عمر إيهاب',
    'محدش سلم الأنشطة السياحية غير عمر إيهاب',
    'محدش قدم الأنشطة السياحية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر السياحي الشتوي/المخيم السياحي الشتوي');

// 2) Corrections جمل/جملة/جملتين (first wins),
// حصة تسعة جملة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 جمل 9', 'جودي محمود جابت 8 جملة 9',
    'جودي محمود جابت 8 جملتين 9',
    'جودي محمود جابت ثمانية جملة تسعة',
    'جودي محمود جابت ثمانية جمل تسعة',
    'جودي محمود جابت في هندسة الميكاترونكس 8 جملة 9',
    'جودي محمود جابت 8 جملة 9 في هندسة الميكاترونكس',
    'جودي محمود جابت في اللغة العبرية الحديثة 8 جمل 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة جملة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة جمل عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة جملة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جملة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة جملة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جملة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جملة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 جمل 9', 'جودي محمود جابت 8 جملة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R119)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كلمات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كلمة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok جمل/جملة/حصة تسعة جملة عشرة');

// 3) Stop وقف الأعمال تلات سنين/إيقاف التنفيذ تلات سنين
// + تلات سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تلات سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلات سنين', hF],
    ['وقف الأعمال تلات سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تلات سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلات سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تلات سنين', hF],
    ['من فضلك وقف الأعمال تلات سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلات سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تلات سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلات سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلات سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تلات سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تلات سنين', []],
    ['وقف الأعمال تلات سنين', []],
    ['إيقاف التنفيذ تلات سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تلات سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلات سنين', hF],
    ['وقف الأعمال تلات سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تلات سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلات سنين', []],
    ['إيقاف التنفيذ تلات سنين', []],
    ['امسح جودي محمود وقف الأعمال تلات سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تلات سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تلات سنين', hF],
    ['وقف الأعمال تلات سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاث سنين', hF],
    ['إيقاف التنفيذ ثلاث سنين', []],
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
console.log('ok وقف الأعمال تلات سنين/إيقاف التنفيذ تلات سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة السياحية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة السياحية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة السياحية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة السياحية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة السياحية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة السياحية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة السياحية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة السياحية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة السياحية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة السياحية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة السياحية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة السياحية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة السياحية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة السياحية كلها النهاردة يا بودي خلاص',
    // neighbors (R119)
    'هي سلمت الأنشطة الترفيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الترفيهية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة السياحية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة السياحية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة السياحية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة السياحية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة السياحية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة السياحية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الميكاترونكس', 'هندسة الميكاترونكس الحديثة',
    'اللغة العبرية الحديثة', 'العبرية الحديثة', 'الميكاترونكس القديمة',
    'علم الوراثة', 'الوراثة', 'هندسة الميكاترونكس القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الميكاترونكس 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة العبرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الوراثة تسعة')), grade('l5', 's1', 9));
  // neighbor (R119)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الغواصات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المالايالامية الحديثة 9')), grade('l5', 's1', 9)); // R119 neighbor
}
console.log('ok هندسة الميكاترونكس/اللغة العبرية الحديثة/علم الوراثة');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر سياحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم سياحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر سياحي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم سياحي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر السياحي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم السياحي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر سياحي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم سياحي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم سياحي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر سياحي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R119)
    ['هي عندها معسكر ترفيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ترفيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ترفيهي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم سياحي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر سياحي شتوي/مخيم سياحي شتوي الجاي');

// 7) Facts آخر مبلغ اتراجع لي منها بالظبط كان إمتى /
// آخر مراجعة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر مراجعة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراجع لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر مراجعة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتراجع لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتراجع لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتراجع لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتراجعات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراجعي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R119)
    ['آخر مبلغ اتورد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // already worked, swapped to مراجعة above
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتراجع لي منها بالظبط/مراجعة منها يا بودي');

// 8) Compound عشرين/اتنين وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 06:50 (32=08),
// إلا خمسين بالليل 05:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتنين وتلاتين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين بالليل', '08:50', []],
    ['حصة ليها بكرة اتنين وتلاتين وخمسين بالليل', '08:50', hF],
    ['ضيف حصة ليها بكرة اتنين وتلاتين وخمسين بالليل', '08:50', hF],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين الصبح', '08:50', []],
    ['ضيف حصة لجودي محمود بكرة اتنين وتلاتين وخمسين الصبح', '08:50', []],
    ['حصة ليها بكرة اتنين وتلاتين وخمسين الصبح', '08:50', hF],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين المغرب', '08:50', []],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين العشا', '08:50', []],
    ['حصة ليها بكرة اتنين وتلاتين وخمسين المغرب', '08:50', hF],
    ['حصة لجودي محمود بكرة اتنين وتلاتين إلا خمسين بالليل', '07:10', []],
    ['حصة ليها بكرة اتنين وتلاتين إلا خمسين بالليل', '07:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتنين وتلاتين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين بالليل', '08:50', []],
    ['ضيف حصة لجودي محمود بكرة اتنين وتلاتين وخمسين الصبح', '08:50', []],
    ['حصة ليها بكرة اتنين وتلاتين وخمسين بالليل', '08:50', hF],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين المغرب', '08:50', []],
    ['حصة لجودي محمود بكرة اتنين وتلاتين إلا خمسين بالليل', '07:10', []],
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين ظهراً', '08:50', []],
    ['حصة ليها بكرة اتنين وتلاتين وخمسين ظهراً', '08:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R119)
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []], // R119 neighbor
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة اتنين وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal jaeger_access_gesperrt kin / وصول الصياد
// اتقفل نهائيا / jaegerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// jaeger_access_gesperrt/jaegerzugang_gesperrt/
// وصول الصياد اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { jaeger_access_gesperrt: true },
    { jaeger_access_gesperrt_at: '2026-12-01' },
    { jaegerAccessGesperrt: true },
    { jaegerAccessGesperrtAt: '2026-12-01' },
    { jaegerzugang_gesperrt: true },
    { jaegerzugang_gesperrt_at: '2026-12-01' },
    { status: 'jaeger_access_gesperrt' },
    { status: 'jaeger_portalzugang_gesperrt' },
    { status: 'jaeger_portal_access_gesperrt' },
    { status: 'jaegerzugang_gesperrt' },
    { status: 'jaegerzugang_blockiert' },
    { status: 'وصول الصياد اتقفل' },
    { status: 'وصول الصياد اتقفل نهائيا' },
    { status: 'وصول_الصياد_اتقفل' },
    { status: 'وصول_الصياد_اتقفل_نهائيا' },
    { status: 'وصول صياد اتقفل نهائيا' },
    { status: 'وصول_القناص_اتقفل_نهائيا' },
    { status: 'وصول صيادة اتقفل نهائيا' },
    { status: 'وصول_صيادة_اتقفل_نهائيا' },
    // neighbors (R119 konditor)
    { konditor_access_gesperrt: true },
    { konditor_access_gesperrt_at: '2026-12-01' },
    { konditorzugang_gesperrt: true },
    { konditorzugang_gesperrt_at: '2026-12-01' },
    { konditorAccessGesperrt: true },
    { konditorAccessGesperrtAt: '2026-12-01' },
    { status: 'konditor_access_gesperrt' },
    { status: 'konditorzugang_gesperrt' },
    { status: 'وصول الحلواني اتقفل نهائيا' },
    { konditor_access_gesperrt: true },
    { konditorzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الحلواني اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ jaeger_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ jaeger_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ jaegerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ jaegerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ jaegerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ jaegerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الصياد اتقفل نهائيا');
console.log('review23Round120Boody20261221: all passed');
