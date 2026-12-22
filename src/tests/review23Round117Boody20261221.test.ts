/**
 * Review23 ROUND117 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-116. Probe-verified FAILING before fix
 * (all 9); swaps: المعسكر/المخيم الفني الشتوي + الأنشطة الفنية
 * already worked -> الإبداعي/الإبداعية; علم الأنهار already
 * worked -> علم البحيرات; آخر بعثة already worked -> آخر إرسالية.
 * Fresh: المعسكر/المخيم الإبداعي الشتوي + الأنشطة الإبداعية
 * ما عدا/غير; أرقام/رقم/رقمين corrections;
 * وقف الأعمال سنة وعام/إيقاف التنفيذ سنة وعام;
 * هي سلمت الأنشطة الإبداعية كلها;
 * هندسة الصوت/اللغة التيلوغوية الحديثة/علم البحيرات 9;
 * معسكر إبداعي شتوي الجاي;
 * آخر مبلغ اتبعت لي/آخر إرسالية منها; تسعة وعشرين وخمسين compound;
 * schuster_access_gesperrt/وصول الإسكافي اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round117Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الإبداعي الشتوي/
// المخيم الإبداعي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر إبداعي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم إبداعي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    // neighbors (R116)
    'شاركوا في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الثقافي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الإبداعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الإبداعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الإبداعي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر إبداعي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الإبداعي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الإبداعي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم الإبداعي الشتوي غير عمر إيهاب',
    // neighbor (R116)
    'محدش شارك في المعسكر الثقافي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الإبداعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإبداعية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الإبداعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإبداعية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الإبداعية غير عمر إيهاب',
    'محدش قدم الأنشطة الإبداعية غير عمر إيهاب',
    'محدش سلم الأنشطة الإبداعية غير عمر إيهاب',
    'محدش قدم الأنشطة الإبداعية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الإبداعي الشتوي/المخيم الإبداعي الشتوي');

// 2) Corrections أرقام/رقم/رقمين (first wins),
// حصة تسعة رقم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أرقام 9', 'جودي محمود جابت 8 رقم 9',
    'جودي محمود جابت 8 رقمين 9',
    'جودي محمود جابت ثمانية رقم تسعة',
    'جودي محمود جابت ثمانية أرقام تسعة',
    'جودي محمود جابت في هندسة الصوت 8 رقم 9',
    'جودي محمود جابت 8 رقم 9 في هندسة الصوت',
    'جودي محمود جابت في اللغة التيلوغوية الحديثة 8 أرقام 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة رقم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أرقام عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة رقم عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رقم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة رقم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رقم عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رقم عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 أرقام 9', 'جودي محمود جابت 8 رقم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R116)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أشكال 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شكل عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أرقام/رقم/حصة تسعة رقم عشرة');

// 3) Stop وقف الأعمال سنة وعام/إيقاف التنفيذ سنة وعام
// + سنة وعام before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سنة وعام', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سنة وعام', hF],
    ['وقف الأعمال سنة وعام بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سنة وعام بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سنة وعام قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سنة وعام', hF],
    ['من فضلك وقف الأعمال سنة وعام قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سنة وعام من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سنة وعام', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سنة وعام', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سنة وعام', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سنة وعام', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سنة وعام', []],
    ['وقف الأعمال سنة وعام', []],
    ['إيقاف التنفيذ سنة وعام', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سنة وعام', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سنة وعام', hF],
    ['وقف الأعمال سنة وعام قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سنة وعام من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سنة وعام', []],
    ['إيقاف التنفيذ سنة وعام', []],
    ['امسح جودي محمود وقف الأعمال سنة وعام', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سنة وعام', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سنة وعام', hF],
    ['وقف الأعمال سنة وعام قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سنةً وعاماً', hF],
    ['إيقاف التنفيذ سنةً وعاماً', []],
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
console.log('ok وقف الأعمال سنة وعام/إيقاف التنفيذ سنة وعام قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الإبداعية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإبداعية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الإبداعية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الإبداعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الإبداعية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص',
    // neighbors (R116)
    'هي سلمت الأنشطة الثقافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإبداعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإبداعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الإبداعية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإبداعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإبداعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الإبداعية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الصوت', 'هندسة الصوت الحديثة',
    'اللغة التيلوغوية الحديثة', 'التيلوغوية الحديثة', 'الصوت', 'الصوت القديم',
    'علم البحيرات', 'البحيرات', 'هندسة الصوت القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الصوت 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التيلوغوية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم البحيرات تسعة')), grade('l5', 's1', 9));
  // neighbor (R116)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإضاءة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة التاميلية الحديثة 9')), grade('l5', 's1', 9)); // R116 neighbor
}
console.log('ok هندسة الصوت/اللغة التيلوغوية الحديثة/علم البحيرات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إبداعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الإبداعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الإبداعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إبداعي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم إبداعي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر إبداعي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R116)
    ['هي عندها معسكر ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم إبداعي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر إبداعي شتوي/مخيم إبداعي شتوي الجاي');

// 7) Facts آخر مبلغ اتبعت لي منها بالظبط كان إمتى /
// آخر إرسالية منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتبعت لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إرسالية منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتبعت لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر إرسالية منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتبعت لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر إرسالية منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتبعت لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتبعت لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتبعت لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتبعتات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتبعتي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R116)
    ['آخر مبلغ اتحول لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // already worked, swapped to إرسالية above
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتبعت لي منها بالظبط/إرسالية منها يا بودي');

// 8) Compound عشرين/تسعة وعشرين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 05:50 (29=05),
// إلا خمسين بالليل 04:10; سبعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
    ['ضيف حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['ضيف حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين الصبح', '05:50', hF],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين العشا', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين المغرب', '05:50', hF],
    ['حصة لجودي محمود بكرة تسعة وعشرين إلا خمسين بالليل', '04:10', []],
    ['حصة ليها بكرة تسعة وعشرين إلا خمسين بالليل', '04:10', hF],
    ['حصة لجودي محمود بكرة الساعة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['ضيف حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين إلا خمسين بالليل', '04:10', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين ظهراً', '05:50', hF],
    // neighbors (تمانية/سبعة وعشرين R116 compound)
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة سبعة وعشرين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة سبعة وعشرين وخمسين الصبح', '03:50', []],
    ['حصة لجودي محمود بكرة سبعة وعشرين وخمسين ظهراً', '03:50', []],
    ['حصة ليها بكرة سبعة وعشرين وخمسين بالليل', '03:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تسعة وعشرين وخمسين بالليل/الصبح المركبة');

// 9) Portal schuster_access_gesperrt kin / وصول الإسكافي
// اتقفل نهائيا / schusterAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// schuster_access_gesperrt/schusterzugang_gesperrt/
// وصول الإسكافي اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { schuster_access_gesperrt: true },
    { schuster_access_gesperrt_at: '2026-12-01' },
    { schusterAccessGesperrt: true },
    { schusterAccessGesperrtAt: '2026-12-01' },
    { schusterzugang_gesperrt: true },
    { schusterzugang_gesperrt_at: '2026-12-01' },
    { status: 'schuster_access_gesperrt' },
    { status: 'schuster_portalzugang_gesperrt' },
    { status: 'schuster_portal_access_gesperrt' },
    { status: 'schusterzugang_gesperrt' },
    { status: 'schusterzugang_blockiert' },
    { status: 'وصول الإسكافي اتقفل' },
    { status: 'وصول الإسكافي اتقفل نهائيا' },
    { status: 'وصول_الإسكافي_اتقفل' },
    { status: 'وصول_الإسكافي_اتقفل_نهائيا' },
    { status: 'وصول إسكافي اتقفل نهائيا' },
    { status: 'وصول_صانع_الأحذية_اتقفل_نهائيا' },
    { status: 'وصول إسكافية اتقفل نهائيا' },
    { status: 'وصول_إسكافية_اتقفل_نهائيا' },
    // neighbors (R116 schneider)
    { schneider_access_gesperrt: true },
    { schneider_access_gesperrt_at: '2026-12-01' },
    { schneiderzugang_gesperrt: true },
    { schneiderzugang_gesperrt_at: '2026-12-01' },
    { schneiderAccessGesperrt: true },
    { schneiderAccessGesperrtAt: '2026-12-01' },
    { status: 'schneider_access_gesperrt' },
    { status: 'schneiderzugang_gesperrt' },
    { status: 'وصول الخياط اتقفل نهائيا' },
    { schneider_access_gesperrt: true },
    { schneiderzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الخياط اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ schuster_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schuster_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schusterAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schusterAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schusterzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schusterzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الإسكافي اتقفل نهائيا');
console.log('review23Round117Boody20261221: all passed');
