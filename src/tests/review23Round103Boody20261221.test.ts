/**
 * Review23 ROUND103 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-102. Fresh probing: شاركوا/حضروا
 * في المعسكر الفني الشتوي/المخيم الفني الشتوي ما عدا X +
 * محدش شارك غير + negations + الأنشطة الثقافية/الأدبية ما عدا;
 * جابت 8 سهام/سهم/سهمين 9 kin
 * + حصة تسعة سهم عشرة + subject forms; وقف الأعمال عن آخرها/
 * إيقاف التنفيذ عن آخره + بحذافيرها/بحذافيره before/after قبضت منها 1150
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الثقافية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الإضاءة/اللغة الأرمينية الحديثة kin/
 * علم النباتات 9 not payment; عندها معسكر فني شتوي/
 * مخيم فني شتوي الجاي exempt; آخر مبلغ اتموللي منها
 * بالظبط كان إمتى/آخر تمويل منها يا بودي كان إمتى;
 * ضيف حصة خمستاشر/خمستاش/خمسطاشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (all NULL;
 * أربعتاشر 02:50 kin neighbor);
 * portal sekretaer_access_gesperrt kin/وصول السكرتير
 * اتقفل نهائيا variants/sekretaerAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round103Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الفني الشتوي/
// المخيم الفني الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر فني شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الفني الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم فني شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الفني الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الفني الشتوي ما عدا عمر إيهاب',
    // neighbors (R102)
    'شاركوا في المعسكر العلمي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم العلمي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر العلمي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الفني الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الفني الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الفني الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر فني شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الفني الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الفني الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الفني الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الفني الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الفني الشتوي غير عمر إيهاب',
    // neighbor (R102)
    'محدش شارك في المعسكر العلمي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الثقافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الثقافية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الأدبية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الأدبية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الثقافية غير عمر إيهاب',
    'محدش قدم الأنشطة الثقافية غير عمر إيهاب',
    'محدش سلم الأنشطة الأدبية غير عمر إيهاب',
    'محدش قدم الأنشطة الأدبية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الفني الشتوي/المخيم الفني الشتوي');

// 2) Corrections سهام/سهم/سهمين (first wins),
// حصة تسعة سهم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 سهام 9', 'جودي محمود جابت 8 سهم 9',
    'جودي محمود جابت 8 سهمين 9',
    'جودي محمود جابت ثمانية سهم تسعة',
    'جودي محمود جابت ثمانية سهام تسعة',
    'جودي محمود جابت في هندسة الإضاءة 8 سهم 9',
    'جودي محمود جابت 8 سهم 9 في هندسة الإضاءة',
    'جودي محمود جابت في اللغة الأرمينية الحديثة 8 سهام 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سهم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة سهام عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة سهم عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سهم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم خمستاشر بالليل')),
    add('2026-12-19', '03:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم خمستاشر ظهراً')),
    add('2026-12-19', '15:00'));
  for (const q of ['جودي محمود جابت 8 سهام 9', 'جودي محمود جابت 8 سهم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R102)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 رماح 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رمح عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok سهام/سهم/حصة تسعة سهم عشرة');

// 3) Stop وقف الأعمال عن آخرها/إيقاف التنفيذ عن آخره
// + بحذافيرها/بحذافيره before/after قبضت منها 1150 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1150 جنيه وقف الأعمال عن آخرها', hF],
    ['قبضت منها 1150 جنيه إيقاف التنفيذ عن آخره', hF],
    ['وقف الأعمال عن آخرها بعد قبضت منها 1150 جنيه', hF],
    ['إيقاف التنفيذ عن آخره بعد قبضت منها 1150 جنيه', hF],
    ['وقف الأعمال عن آخرها قبضت منها 1150 جنيه', hF],
    ['قبضت منها 1150 جنيه من فضلك وقف الأعمال عن آخرها', hF],
    ['من فضلك وقف الأعمال عن آخرها قبضت منها 1150 جنيه', hF],
    ['وقف الأعمال عن آخرها من فضلك قبضت منها 1150 جنيه', hF],
    ['جودي محمود قبضت منها 1150 جنيه من فضلك وقف الأعمال عن آخرها', []],
    ['دفعت جودي محمود 1150 جنيه من فضلك إيقاف التنفيذ عن آخره', []],
    ['قبضت من جودي محمود 1150 جنيه من فضلك إيقاف التنفيذ عن آخره', []],
    ['قبضت منه 1150 جنيه وقف الأعمال عن آخرها', hM],
    ['دفع عمر إيهاب 1150 جنيه وقف الأعمال عن آخرها', []],
    ['وقف الأعمال عن آخرها', []],
    ['إيقاف التنفيذ عن آخره', []],
    ['قبضت منها 1150 جنيه وقف الأعمال بحذافيرها', hF],
    ['قبضت منها 1150 جنيه إيقاف التنفيذ بحذافيره', hF],
    ['وقف الأعمال بحذافيرها قبضت منها 1150 جنيه', hF],
    ['إيقاف التنفيذ بحذافيره من فضلك قبضت منها 1150 جنيه', hF],
    ['وقف الأعمال بحذافيرها', []],
    ['إيقاف التنفيذ بحذافيره', []],
    ['امسح جودي محمود وقف الأعمال عن آخرها', []],
    ['قبضت منها 1150 جنيه وقف التنفيذ عن آخره', hF],
    ['قبضت منها 1150 جنيه إيقاف الأعمال عن آخرها', hF],
    ['وقف الأعمال عن آخرها قبضت منها 1150 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال عن آخرها/إيقاف التنفيذ عن آخره قبضت منها 1150');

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
    'هي سلمت الأنشطة الأدبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الأدبية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الأدبية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الأدبية كلها النهاردة يا بودي خلاص',
    // neighbors (R102)
    'هي سلمت الأنشطة الاجتماعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الاجتماعية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الثقافية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الأدبية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الأدبية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الثقافية/الأدبية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الإضاءة', 'هندسة الإضاءة الحديثة',
    'اللغة الأرمينية الحديثة', 'اللغة الأرمينية', 'الأرمينية', 'الإضاءة',
    'علم النباتات', 'علم النباتات الحديث', 'النباتات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإضاءة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأرمينية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النباتات تسعة')), grade('l5', 's1', 9));
  // neighbor (R102)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المطارات 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الإضاءة/اللغة الأرمينية الحديثة/علم النباتات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر فني شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم فني شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر فني شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم فني شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الفني الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الفني الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر فني شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم فني شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم فني شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر فني شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R102)
    ['هي عندها معسكر علمي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم علمي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم فني شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر فني شتوي/مخيم فني شتوي الجاي');

// 7) Facts آخر مبلغ اتموللي منها بالظبط كان إمتى /
// آخر تمويل منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتموللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تمويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتموللي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تمويل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتموللي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تمويل منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتموللي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتموللي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتموللي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اترصدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر رصد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R102)
    ['آخر مبلغ اتودعلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إيداع منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتموللي منها بالظبط/تمويل منها يا بودي');

// 8) Compound خمستاشر/خمستاش/خمسطاشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 02:50, إلا خمسين
// بالليل 01:10; ظهراً 14:50; تلتاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة خمستاشر وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين بالليل', '03:50', []],
    ['حصة ليها بكرة خمستاشر وخمسين بالليل', '03:50', hF],
    ['ضيف حصة ليها بكرة خمستاشر وخمسين بالليل', '03:50', hF],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين الصبح', '03:50', []],
    ['ضيف حصة لجودي محمود بكرة خمستاشر وخمسين الصبح', '03:50', []],
    ['حصة ليها بكرة خمستاشر وخمسين الصبح', '03:50', hF],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين المغرب', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين العشا', '03:50', []],
    ['حصة ليها بكرة خمستاشر وخمسين المغرب', '03:50', hF],
    ['حصة لجودي محمود بكرة خمستاشر إلا خمسين بالليل', '02:10', []],
    ['حصة ليها بكرة خمستاشر إلا خمسين بالليل', '02:10', hF],
    ['حصة لجودي محمود بكرة الساعة خمستاشر وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاش وخمسين بالليل', '03:50', []],
    ['ضيف حصة لجودي محمود بكرة خمستاش وخمسين الصبح', '03:50', []],
    ['حصة ليها بكرة خمسطاشر وخمسين بالليل', '03:50', hF],
    ['حصة لجودي محمود بكرة خمسطاشر وخمسين المغرب', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاش إلا خمسين بالليل', '02:10', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين ظهراً', '15:50', []],
    ['حصة ليها بكرة خمستاشر وخمسين ظهراً', '15:50', hF],
    // neighbors (أربعتاشر R102 compound)
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين الصبح', '02:50', []],
    ['حصة لجودي محمود بكرة أربعتاشر وخمسين ظهراً', '14:50', []],
    ['حصة ليها بكرة أربعتاشر وخمسين بالليل', '02:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة خمستاشر/خمستاش/خمسطاشر وخمسين بالليل/الصبح المركبة');

// 9) Portal sekretaer_access_gesperrt kin / وصول السكرتير
// اتقفل نهائيا / sekretaerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// direktor_access_gesperrt/direktorzugang_gesperrt/
// وصول الناظر اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { sekretaer_access_gesperrt: true },
    { sekretaer_access_gesperrt_at: '2026-12-01' },
    { sekretaerAccessGesperrt: true },
    { sekretaerAccessGesperrtAt: '2026-12-01' },
    { sekretaerzugang_gesperrt: true },
    { sekretaerzugang_gesperrt_at: '2026-12-01' },
    { status: 'sekretaer_access_gesperrt' },
    { status: 'sekretaer_portalzugang_gesperrt' },
    { status: 'sekretaer_portal_access_gesperrt' },
    { status: 'sekretaerzugang_gesperrt' },
    { status: 'sekretaerzugang_blockiert' },
    { status: 'وصول السكرتير اتقفل' },
    { status: 'وصول السكرتير اتقفل نهائيا' },
    { status: 'وصول_السكرتير_اتقفل' },
    { status: 'وصول_السكرتير_اتقفل_نهائيا' },
    { status: 'وصول سكرتير اتقفل نهائيا' },
    { status: 'وصول_سكرتير_اتقفل_نهائيا' },
    // neighbors (already gone before R102)
    { direktor_access_gesperrt: true },
    { direktor_access_gesperrt_at: '2026-12-01' },
    { direktorzugang_gesperrt: true },
    { direktorzugang_gesperrt_at: '2026-12-01' },
    { direktorAccessGesperrt: true },
    { direktorAccessGesperrtAt: '2026-12-01' },
    { status: 'direktor_access_gesperrt' },
    { status: 'direktorzugang_gesperrt' },
    { status: 'وصول الناظر اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ sekretaer_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ sekretaer_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ sekretaerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ sekretaerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ sekretaerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ sekretaerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول السكرتير اتقفل نهائيا');
console.log('review23Round103Boody20261221: all passed');
