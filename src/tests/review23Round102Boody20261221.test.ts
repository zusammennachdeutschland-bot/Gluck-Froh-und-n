/**
 * Review23 ROUND102 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-101. Fresh probing: شاركوا/حضروا
 * في المعسكر العلمي الشتوي/المخيم العلمي الشتوي ما عدا X +
 * محدش شارك غير + negations + الأنشطة الاجتماعية ما عدا;
 * جابت 8 رماح/رمح/رمحين 9 kin
 * + حصة تسعة رمح عشرة + subject forms; وقف الأعمال عن بكرة أبيها/
 * إيقاف التنفيذ عن بكرة أبيه + جملة وتفصيلا before/after قبضت منها 1100
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الاجتماعية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة المطارات/اللغة المنغولية الحديثة kin/
 * علم الجيولوجيا 9 not payment; عندها معسكر علمي شتوي/
 * مخيم علمي شتوي الجاي exempt; آخر مبلغ اتودعلي منها
 * بالظبط كان إمتى/آخر إيداع منها يا بودي كان إمتى;
 * ضيف حصة أربعتاشر/أربعتاش/اربعتاشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (all NULL;
 * تلتاشر 01:50 kin neighbor);
 * portal direktor_access_gesperrt kin/وصول الناظر
 * اتقفل نهائيا variants/direktorAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round102Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر العلمي الشتوي/
// المخيم العلمي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر علمي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم العلمي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم علمي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم العلمي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم العلمي الشتوي ما عدا عمر إيهاب',
    // neighbors (R101)
    'شاركوا في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الثقافي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر العلمي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم العلمي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر العلمي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر علمي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم العلمي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم العلمي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم العلمي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر العلمي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم العلمي الشتوي غير عمر إيهاب',
    // neighbor (R101)
    'محدش شارك في المعسكر الثقافي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الاجتماعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الاجتماعية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الاجتماعية غير عمر إيهاب',
    'محدش قدم الأنشطة الاجتماعية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر العلمي الشتوي/المخيم العلمي الشتوي');

// 2) Corrections رماح/رمح/رمحين (first wins),
// حصة تسعة رمح عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 رماح 9', 'جودي محمود جابت 8 رمح 9',
    'جودي محمود جابت 8 رمحين 9',
    'جودي محمود جابت ثمانية رمح تسعة',
    'جودي محمود جابت ثمانية رماح تسعة',
    'جودي محمود جابت في هندسة المطارات 8 رمح 9',
    'جودي محمود جابت 8 رمح 9 في هندسة المطارات',
    'جودي محمود جابت في اللغة المنغولية الحديثة 8 رماح 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة رمح عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة رماح عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة رمح عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رمح عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة رمح اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رمح أربعتاشر بالليل')),
    add('2026-12-19', '02:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رمح أربعتاشر ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 رماح 9', 'جودي محمود جابت 8 رمح 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R101)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 صولجانات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة صولجان عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok رماح/رمح/حصة تسعة رمح عشرة');

// 3) Stop وقف الأعمال عن بكرة أبيها/إيقاف التنفيذ عن بكرة أبيه
// + جملة وتفصيلا before/after قبضت منها 1100 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1100 جنيه وقف الأعمال عن بكرة أبيها', hF],
    ['قبضت منها 1100 جنيه إيقاف التنفيذ عن بكرة أبيه', hF],
    ['وقف الأعمال عن بكرة أبيها بعد قبضت منها 1100 جنيه', hF],
    ['إيقاف التنفيذ عن بكرة أبيه بعد قبضت منها 1100 جنيه', hF],
    ['وقف الأعمال عن بكرة أبيها قبضت منها 1100 جنيه', hF],
    ['قبضت منها 1100 جنيه من فضلك وقف الأعمال عن بكرة أبيها', hF],
    ['من فضلك وقف الأعمال عن بكرة أبيها قبضت منها 1100 جنيه', hF],
    ['وقف الأعمال عن بكرة أبيها من فضلك قبضت منها 1100 جنيه', hF],
    ['جودي محمود قبضت منها 1100 جنيه من فضلك وقف الأعمال عن بكرة أبيها', []],
    ['دفعت جودي محمود 1100 جنيه من فضلك إيقاف التنفيذ عن بكرة أبيه', []],
    ['قبضت من جودي محمود 1100 جنيه من فضلك إيقاف التنفيذ عن بكرة أبيه', []],
    ['قبضت منه 1100 جنيه وقف الأعمال عن بكرة أبيها', hM],
    ['دفع عمر إيهاب 1100 جنيه وقف الأعمال عن بكرة أبيها', []],
    ['وقف الأعمال عن بكرة أبيها', []],
    ['إيقاف التنفيذ عن بكرة أبيه', []],
    ['قبضت منها 1100 جنيه وقف الأعمال جملة وتفصيلا', hF],
    ['قبضت منها 1100 جنيه إيقاف التنفيذ جملة وتفصيلا', hF],
    ['وقف الأعمال جملة وتفصيلا قبضت منها 1100 جنيه', hF],
    ['إيقاف التنفيذ جملة وتفصيلا من فضلك قبضت منها 1100 جنيه', hF],
    ['وقف الأعمال جملة وتفصيلا', []],
    ['إيقاف التنفيذ جملة وتفصيلا', []],
    ['امسح جودي محمود وقف الأعمال عن بكرة أبيها', []],
    ['قبضت منها 1100 جنيه وقف التنفيذ عن بكرة أبيه', hF],
    ['قبضت منها 1100 جنيه إيقاف الأعمال عن بكرة أبيها', hF],
    ['وقف الأعمال عن بكرة أبيها قبضت منها 1100 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال عن بكرة أبيها/إيقاف التنفيذ عن بكرة أبيه قبضت منها 1100');

// 4) Pronouns سلمت/قدمت الأنشطة الاجتماعية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الاجتماعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الاجتماعية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الاجتماعية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الاجتماعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الاجتماعية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الاجتماعية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الاجتماعية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الاجتماعية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الاجتماعية كلها النهاردة خلاص يا بودي',
    // neighbors (R101)
    'هي سلمت الأنشطة الذهنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الذهنية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الاجتماعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الاجتماعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الاجتماعية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الاجتماعية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة المطارات', 'هندسة المطارات الحديثة',
    'اللغة المنغولية الحديثة', 'اللغة المنغولية', 'المنغولية', 'المطارات',
    'علم الجيولوجيا', 'علم الجيولوجيا الحديث', 'الجيولوجيا']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة المطارات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة المنغولية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الجيولوجيا تسعة')), grade('l5', 's1', 9));
  // neighbor (R101)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة السكك الحديدية 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة المطارات/اللغة المنغولية الحديثة/علم الجيولوجيا');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر علمي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم علمي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر علمي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم علمي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر العلمي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم العلمي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر علمي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم علمي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم علمي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر علمي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R101)
    ['هي عندها معسكر ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم علمي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر علمي شتوي/مخيم علمي شتوي الجاي');

// 7) Facts آخر مبلغ اتودعلي منها بالظبط كان إمتى /
// آخر إيداع منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتودعلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتودعلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر إيداع منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتودعلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتودعلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتودعلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتودعلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتقبضلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قبض منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R101)
    ['آخر مبلغ اتشحنلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر شحنة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتودعلي منها بالظبط/إيداع منها يا بودي');

// 8) Compound أربعتاشر/أربعتاش/اربعتاشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 02:50, إلا خمسين
// بالليل 01:10; ظهراً 14:50; تلتاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة أربعتاشر وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين بالليل', '02:50', []],
    ['حصة ليها بكرة أربعتاشر وخمسين بالليل', '02:50', hF],
    ['ضيف حصة ليها بكرة أربعتاشر وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين الصبح', '02:50', []],
    ['ضيف حصة لجودي محمود بكرة أربعتاشر وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة أربعتاشر وخمسين الصبح', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين العشا', '02:50', []],
    ['حصة ليها بكرة أربعتاشر وخمسين المغرب', '02:50', hF],
    ['حصة لجودي محمود بكرة أربعتاشر إلا خمسين بالليل', '01:10', []],
    ['حصة ليها بكرة أربعتاشر إلا خمسين بالليل', '01:10', hF],
    ['حصة لجودي محمود بكرة الساعة أربعتاشر وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة أربعتاش وخمسين بالليل', '02:50', []],
    ['ضيف حصة لجودي محمود بكرة أربعتاش وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة اربعتاشر وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة اربعتاشر وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة أربعتاش إلا خمسين بالليل', '01:10', []],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين ظهراً', '14:50', []],
    ['حصة ليها بكرة أربعتاشر وخمسين ظهراً', '14:50', hF],
    // neighbors (تلتاشر R101 compound)
    ['حصة لجودي محمود بكرة تلتاشر وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين الصبح', '01:50', []],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين ظهراً', '13:50', []],
    ['حصة ليها بكرة تلتاشر وخمسين بالليل', '01:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة أربعتاشر/أربعتاش/اربعتاشر وخمسين بالليل/الصبح المركبة');

// 9) Portal direktor_access_gesperrt kin / وصول الناظر
// اتقفل نهائيا / direktorAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// rektor_access_gesperrt/rektorzugang_gesperrt/
// وصول المدير اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { direktor_access_gesperrt: true },
    { direktor_access_gesperrt_at: '2026-12-01' },
    { direktorAccessGesperrt: true },
    { direktorAccessGesperrtAt: '2026-12-01' },
    { direktorzugang_gesperrt: true },
    { direktorzugang_gesperrt_at: '2026-12-01' },
    { status: 'direktor_access_gesperrt' },
    { status: 'direktor_portalzugang_gesperrt' },
    { status: 'direktor_portal_access_gesperrt' },
    { status: 'direktorzugang_gesperrt' },
    { status: 'direktorzugang_blockiert' },
    { status: 'وصول الناظر اتقفل' },
    { status: 'وصول الناظر اتقفل نهائيا' },
    { status: 'وصول_الناظر_اتقفل' },
    { status: 'وصول_الناظر_اتقفل_نهائيا' },
    { status: 'وصول ناظر اتقفل نهائيا' },
    { status: 'وصول_ناظر_اتقفل_نهائيا' },
    // neighbors (already gone before R101)
    { rektor_access_gesperrt: true },
    { rektor_access_gesperrt_at: '2026-12-01' },
    { rektorzugang_gesperrt: true },
    { rektorzugang_gesperrt_at: '2026-12-01' },
    { rektorAccessGesperrt: true },
    { rektorAccessGesperrtAt: '2026-12-01' },
    { status: 'rektor_access_gesperrt' },
    { status: 'rektorzugang_gesperrt' },
    { status: 'وصول المدير اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ direktor_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ direktor_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ direktorAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ direktorAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ direktorzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ direktorzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الناظر اتقفل نهائيا');
console.log('review23Round102Boody20261221: all passed');
