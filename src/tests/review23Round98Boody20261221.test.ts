/**
 * Review23 ROUND98 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-97. Fresh probing: شاركوا/حضروا
 * في المعسكر الفني الصيفي/المخيم الفني الصيفي ما عدا X +
 * محدش شارك غير + negations + الأنشطة التمثيلية ما عدا;
 * جابت 8 كؤوس/كأس/كأسين 9 kin
 * + حصة تسعة كأس عشرة + subject forms; وقف الأعمال برمتها/
 * إيقاف التنفيذ برمته before/after قبضت منها 900
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * التمثيلية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الأنفاق/اللغة السنهالية الحديثة kin/
 * علم الأرصاد 9 not payment; عندها معسكر فني صيفي/
 * مخيم فني صيفي الجاي exempt; آخر مبلغ اتسلملي منها
 * بالظبط كان إمتى/آخر تسليم منها يا بودي كان إمتى;
 * ضيف حصة عشرة/عشر وخمسين بالليل/الصبح/المغرب/العشا
 * compound (واحدة وخمسين 1:50 kin); portal
 * kinder_access_gesperrt kin/وصول الأولاد اتقفل
 * نهائيا variants/kinderAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round98Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الفني الصيفي/
// المخيم الفني الصيفي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'شاركوا في معسكر فني صيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الفني الصيفي ما عدا عمر إيهاب',
    'شاركوا في مخيم فني صيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'حضروا المخيم الفني الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الفني الصيفي ما عدا عمر إيهاب',
    // neighbors (R97)
    'شاركوا في المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم العلمي الصيفي ما عدا عمر إيهاب',
    'حضروا المعسكر العلمي الصيفي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الفني الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الفني الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الفني الصيفي غير عمر إيهاب',
    'ما حدش شارك في معسكر فني صيفي غير عمر إيهاب',
    'محدش شارك في المخيم الفني الصيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الفني الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الفني الصيفي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الفني الصيفي غير عمر إيهاب',
    'محدش حضر المخيم الفني الصيفي غير عمر إيهاب',
    // neighbor (R97)
    'محدش شارك في المعسكر العلمي الصيفي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التمثيلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التمثيلية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التمثيلية غير عمر إيهاب',
    'محدش قدم الأنشطة التمثيلية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الفني الصيفي/المخيم الفني الصيفي');

// 2) Corrections كؤوس/كأس/كأسين (first wins),
// حصة تسعة كأس عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 كؤوس 9', 'جودي محمود جابت 8 كأس 9',
    'جودي محمود جابت 8 كأسين 9',
    'جودي محمود جابت ثمانية كأس تسعة',
    'جودي محمود جابت ثمانية كؤوس تسعة',
    'جودي محمود جابت في هندسة الأنفاق 8 كأس 9',
    'جودي محمود جابت 8 كأس 9 في هندسة الأنفاق',
    'جودي محمود جابت في اللغة السنهالية الحديثة 8 كؤوس 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة كأس عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة كؤوس عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة كأس عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كأس عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كأس اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 كؤوس 9', 'جودي محمود جابت 8 كأس 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R97)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ميداليات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ميدالية عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok كؤوس/كأس/حصة تسعة كأس عشرة');

// 3) Stop وقف الأعمال برمتها/إيقاف التنفيذ برمته
// before/after قبضت منها 900 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 900 جنيه وقف الأعمال برمتها', hF],
    ['قبضت منها 900 جنيه إيقاف التنفيذ برمته', hF],
    ['وقف الأعمال برمتها بعد قبضت منها 900 جنيه', hF],
    ['إيقاف التنفيذ برمته بعد قبضت منها 900 جنيه', hF],
    ['وقف الأعمال برمتها قبضت منها 900 جنيه', hF],
    ['قبضت منها 900 جنيه من فضلك وقف الأعمال برمتها', hF],
    ['من فضلك وقف الأعمال برمتها قبضت منها 900 جنيه', hF],
    ['وقف الأعمال برمتها من فضلك قبضت منها 900 جنيه', hF],
    ['جودي محمود قبضت منها 900 جنيه من فضلك وقف الأعمال برمتها', []],
    ['دفعت جودي محمود 900 جنيه من فضلك إيقاف التنفيذ برمته', []],
    ['قبضت من جودي محمود 900 جنيه من فضلك إيقاف التنفيذ برمته', []],
    ['قبضت منه 900 جنيه وقف الأعمال برمتها', hM],
    ['دفع عمر إيهاب 900 جنيه وقف الأعمال برمتها', []],
    ['وقف الأعمال برمتها', []],
    ['إيقاف التنفيذ برمته', []],
    ['امسح جودي محمود وقف الأعمال برمتها', []],
    ['قبضت منها 900 جنيه وقف التنفيذ برمته', hF],
    ['قبضت منها 900 جنيه إيقاف الأعمال برمتها', hF],
    ['وقف الأعمال برمتها قبضت منها 900 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال برمتها/إيقاف التنفيذ برمته قبضت منها 900');

// 4) Pronouns سلمت/قدمت الأنشطة التمثيلية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التمثيلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التمثيلية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التمثيلية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التمثيلية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التمثيلية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التمثيلية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التمثيلية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التمثيلية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التمثيلية كلها النهاردة خلاص يا بودي',
    // neighbors (R97)
    'هي سلمت الأنشطة الراقصة كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الراقصة كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التمثيلية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التمثيلية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التمثيلية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التمثيلية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الأنفاق', 'هندسة الأنفاق الحديثة',
    'اللغة السنهالية الحديثة', 'اللغة السنهالية', 'السنهالية', 'الأنفاق',
    'علم الأرصاد', 'علم الأرصاد الحديث', 'الأرصاد']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الأنفاق 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة السنهالية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأرصاد تسعة')), grade('l5', 's1', 9));
  // neighbor (R97)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الجسور 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الأنفاق/اللغة السنهالية الحديثة/علم الأرصاد');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر فني صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم فني صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر فني صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم فني صيفي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الفني الصيفي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الفني الصيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر فني صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم فني صيفي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم فني صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر فني صيفي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R97)
    ['هي عندها معسكر علمي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم علمي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم فني صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر فني صيفي/مخيم فني صيفي الجاي');

// 7) Facts آخر مبلغ اتسلملي منها بالظبط كان إمتى /
// آخر تسليم منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتسلملي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسليم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسلملي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تسليم منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسلملي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسليم منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسلملي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسلملي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتسلملي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R97)
    ['آخر مبلغ اتدفعلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر دفع منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتسلملي منها بالظبط/تسليم منها يا بودي');

// 8) Compound عشر/عشرة وخمسين بالليل/الصبح/المغرب/
// العشا named+pronoun (عشر was NULL; واحدة وخمسين
// 1:50 kin neighbor already correct).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة عشر وخمسين بالليل', '22:50', []],
    ['حصة لجودي محمود بكرة عشر وخمسين بالليل', '22:50', []],
    ['حصة ليها بكرة عشر وخمسين بالليل', '22:50', hF],
    ['ضيف حصة ليها بكرة عشر وخمسين بالليل', '22:50', hF],
    ['حصة لجودي محمود بكرة عشر وخمسين الصبح', '10:50', []],
    ['ضيف حصة لجودي محمود بكرة عشر وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة عشر وخمسين الصبح', '10:50', hF],
    ['حصة لجودي محمود بكرة عشر وخمسين المغرب', '22:50', []],
    ['حصة لجودي محمود بكرة عشر وخمسين العشا', '22:50', []],
    ['حصة ليها بكرة عشر وخمسين المغرب', '22:50', hF],
    ['حصة لجودي محمود بكرة عشر إلا خمسين بالليل', '21:10', []],
    ['حصة ليها بكرة عشر إلا خمسين بالليل', '21:10', hF],
    ['حصة لجودي محمود بكرة الساعة عشر وخمسين بالليل', '22:50', []],
    // neighbors (عشرة form + 1:50 kin + R97 compound)
    ['حصة لجودي محمود بكرة عشرة وخمسين بالليل', '22:50', []],
    ['حصة لجودي محمود بكرة عشرة وخمسين الصبح', '10:50', []],
    ['ضيف حصة لجودي محمود بكرة واحدة وخمسين ظهراً', '13:50', []],
    ['حصة ليها بكرة واحدة وخمسين ظهراً', '13:50', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وتسعة وأربعين ظهراً', '13:49', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة عشر/عشرة وخمسين بالليل/الصبح المركبة');

// 9) Portal kinder_access_gesperrt kin / وصول الأولاد
// اتقفل نهائيا / kinderAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// eltern_access_gesperrt/elternzugang_gesperrt/
// وصول الأهل اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { kinder_access_gesperrt: true },
    { kinder_access_gesperrt_at: '2026-12-01' },
    { kinderAccessGesperrt: true },
    { kinderAccessGesperrtAt: '2026-12-01' },
    { kinderzugang_gesperrt: true },
    { kinderzugang_gesperrt_at: '2026-12-01' },
    { status: 'kinder_access_gesperrt' },
    { status: 'kinder_portalzugang_gesperrt' },
    { status: 'kinder_portal_access_gesperrt' },
    { status: 'kinderzugang_gesperrt' },
    { status: 'kinderzugang_blockiert' },
    { status: 'وصول الأولاد اتقفل' },
    { status: 'وصول الأولاد اتقفل نهائيا' },
    { status: 'وصول_الأولاد_اتقفل' },
    { status: 'وصول_الأولاد_اتقفل_نهائيا' },
    { status: 'وصول أولاد اتقفل نهائيا' },
    { status: 'وصول_أولاد_اتقفل_نهائيا' },
    // neighbors (already gone before R97)
    { familie_access_gesperrt: true },
    { familie_access_gesperrt_at: '2026-12-01' },
    { familiezugang_gesperrt: true },
    { familiezugang_gesperrt_at: '2026-12-01' },
    { familieAccessGesperrt: true },
    { familieAccessGesperrtAt: '2026-12-01' },
    { status: 'familie_access_gesperrt' },
    { status: 'familiezugang_gesperrt' },
    { status: 'وصول العيلة اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ kinder_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kinder_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ kinderAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kinderAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ kinderzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kinderzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الأولاد اتقفل نهائيا');
console.log('review23Round98Boody20261221: all passed');
