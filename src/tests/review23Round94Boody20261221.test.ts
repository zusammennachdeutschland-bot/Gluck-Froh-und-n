/**
 * Review23 ROUND94 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-93. Fresh probing: شاركوا/حضروا
 * في المعسكر التدريبي الصيفي/المخيم الكشفي الصيفي ما عدا X +
 * محدش شارك غير + negations; جابت 8 شارات/شارة 9 kin
 * + حصة تسعة شارة عشرة + subject forms; وقف التنفيذ
 * بالكامل/إيقاف الأعمال بالكامل before/after قبضت منها 700
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الموسيقية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة البترول/اللغة الأذرية الحديثة kin/
 * علم الحفريات 9 not payment; عندها معسكر تدريبي صيفي/
 * مخيم كشفي صيفي الجاي exempt; آخر مبلغ اتحوللي منها
 * بالظبط كان إمتى/آخر تحويل منها يا بودي كان إمتى;
 * ضيف حصة واحدة وستة وأربعين ظهراً/بالليل/بعد
 * العصر/المغرب/العشا compound; portal
 * guardian_access_gesperrt kin/وصول الوصي اتقفل
 * نهائيا variants/vormundzugang_gesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round94Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التدريبي الصيفي/المنافسة
// الرياضية = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'شاركوا في معسكر تدريبي صيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    'شاركوا في مخيم كشفي صيفي ما عدا عمر إيهاب',
    'حضروا المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'حضروا المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    // neighbors (R93)
    'شاركوا في المعسكر الصيفي ما عدا عمر إيهاب',
    'شاركوا في التحدي المدرسي ما عدا عمر إيهاب',
    'حضروا المنافسة الرياضية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التدريبي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الكشفي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التدريبي الصيفي غير عمر إيهاب',
    'ما حدش شارك في معسكر تدريبي صيفي غير عمر إيهاب',
    'محدش شارك في المخيم الكشفي الصيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التدريبي الصيفي غير عمر إيهاب',
    'محدش حضر المخيم الكشفي الصيفي غير عمر إيهاب',
    // neighbor (R93)
    'محدش شارك في التحدي المدرسي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الموسيقية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الموسيقية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الموسيقية غير عمر إيهاب',
    'محدش قدم الأنشطة الموسيقية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التدريبي الصيفي/المخيم الكشفي الصيفي');

// 2) Corrections شارات/شارة/شارتين (first wins),
// حصة تسعة شارة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 شارات 9', 'جودي محمود جابت 8 شارة 9',
    'جودي محمود جابت 8 شارتين 9',
    'جودي محمود جابت ثمانية شارة تسعة',
    'جودي محمود جابت ثمانية شارات تسعة',
    'جودي محمود جابت في هندسة البترول 8 شارة 9',
    'جودي محمود جابت 8 شارة 9 في هندسة البترول',
    'جودي محمود جابت في اللغة الأذرية الحديثة 8 شارات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة شارة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة شارات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة شارة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شارة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة شارة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 شارات 9', 'جودي محمود جابت 8 شارة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R93)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أسهم 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok شارات/شارة/حصة تسعة شارة عشرة');

// 3) Stop وقف التنفيذ بالكامل/إيقاف الأعمال بالكامل
// before/after قبضت منها 700 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 700 جنيه وقف التنفيذ بالكامل', hF],
    ['قبضت منها 700 جنيه إيقاف الأعمال بالكامل', hF],
    ['وقف التنفيذ بالكامل بعد قبضت منها 700 جنيه', hF],
    ['إيقاف الأعمال بالكامل بعد قبضت منها 700 جنيه', hF],
    ['وقف التنفيذ بالكامل قبضت منها 700 جنيه', hF],
    ['قبضت منها 700 جنيه من فضلك وقف التنفيذ بالكامل', hF],
    ['من فضلك وقف التنفيذ بالكامل قبضت منها 700 جنيه', hF],
    ['وقف التنفيذ بالكامل من فضلك قبضت منها 700 جنيه', hF],
    ['جودي محمود قبضت منها 700 جنيه من فضلك وقف التنفيذ بالكامل', []],
    ['دفعت جودي محمود 700 جنيه من فضلك إيقاف الأعمال بالكامل', []],
    ['قبضت من جودي محمود 700 جنيه من فضلك إيقاف الأعمال بالكامل', []],
    ['قبضت منه 700 جنيه وقف التنفيذ بالكامل', hM],
    ['دفع عمر إيهاب 700 جنيه وقف التنفيذ بالكامل', []],
    ['وقف التنفيذ بالكامل', []],
    ['إيقاف الأعمال بالكامل', []],
    ['امسح جودي محمود وقف التنفيذ بالكامل', []],
    ['قبضت منها 700 جنيه وقف التنفيذ بأكمله', hF],
    ['قبضت منها 700 جنيه إيقاف الأعمال بأكملها', hF],
    ['وقف الأعمال بأكملها قبضت منها 700 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف التنفيذ بالكامل/إيقاف الأعمال بالكامل قبضت منها 700');

// 4) Pronouns سلمت/قدمت الأنشطة الموسيقية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الموسيقية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الموسيقية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الموسيقية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الموسيقية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الموسيقية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الموسيقية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الموسيقية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الموسيقية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الموسيقية كلها النهاردة خلاص يا بودي',
    // neighbors (R93)
    'هي سلمت الأنشطة الفنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الفنية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الموسيقية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الموسيقية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الموسيقية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الموسيقية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة البترول', 'هندسة البترول الحديثة',
    'اللغة الأذرية الحديثة', 'اللغة الأذرية', 'الأذرية', 'البترول',
    'علم الحفريات', 'علم الحفريات الحديث', 'الحفريات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة البترول 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأذرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الحفريات تسعة')), grade('l5', 's1', 9));
  // neighbor (R93)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة النظم 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة البترول/اللغة الأذرية الحديثة/علم الحفريات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تدريبي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم كشفي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تدريبي صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم كشفي صيفي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التدريبي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الكشفي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تدريبي صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم كشفي صيفي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم كشفي صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تدريبي صيفي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R93)
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
    ['هي عندها تحدي مدرسي الجاي', hF, 'lf1'],
    ['هي عندها منافسة رياضية الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم كشفي صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تدريبي صيفي/مخيم كشفي صيفي الجاي');

// 7) Facts آخر مبلغ اتحوللي منها بالظبط كان إمتى /
// آخر تحويل منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتحوللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحوللي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تحويل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحوللي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحوللي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتحوللي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتحوللي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R93)
    ['آخر مبلغ انبعتلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر انبعاث منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتحوللي منها بالظبط/تحويل منها يا بودي');

// 8) Compound minutes واحدة وستة وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وستة وأربعين ظهراً', '13:46', []],
    ['حصة لجودي محمود بكرة واحدة وستة وأربعين ظهراً', '13:46', []],
    ['حصة ليها بكرة واحدة وستة وأربعين ظهراً', '13:46', hF],
    ['ضيف حصة ليها بكرة واحدة وستة وأربعين ظهراً', '13:46', hF],
    ['حصة لجودي محمود بكرة سبعة وستة وأربعين بالليل', '19:46', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وستة وأربعين بالليل', '19:46', []],
    ['حصة ليها بكرة سبعة وستة وأربعين بالليل', '19:46', hF],
    ['حصة لجودي محمود بكرة أربعة وستة وأربعين بعد العصر', '16:46', []],
    ['حصة ليها بكرة أربعة وستة وأربعين بعد العصر', '16:46', hF],
    ['حصة لجودي محمود بكرة سبعة وستة وأربعين المغرب', '19:46', []],
    ['حصة لجودي محمود بكرة سبعة وستة وأربعين العشا', '19:46', []],
    ['حصة لجودي محمود بكرة سبعة إلا ستة وأربعين بالليل', '18:14', []],
    ['حصة ليها بكرة أربعة إلا ستة وأربعين بعد العصر', '15:14', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وست وأربعين ظهراً', '13:46', []],
    ['حصة ليها بكرة سبعة وست وأربعين بالليل', '19:46', hF],
    // neighbor (R92 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وخمسة وأربعين ظهراً', '13:45', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وستة وأربعين ظهراً/بالليل المركبة');

// 9) Portal guardian_access_gesperrt kin / وصول الوصي
// اتقفل نهائيا / vormundzugang_gesperrt (all four
// guards; kin fields + statuses resurrected,
// familyAccessBlocked/familienAccessBlocked/
// family_access_blocked neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { guardian_access_gesperrt: true },
    { guardian_access_gesperrt_at: '2026-12-01' },
    { vormundzugang_gesperrt: true },
    { vormundzugang_gesperrt_at: '2026-12-01' },
    { guardianAccessGesperrt: true },
    { guardianAccessGesperrtAt: '2026-12-01' },
    { status: 'guardian_access_gesperrt' },
    { status: 'guardians_access_gesperrt' },
    { status: 'guardian_portal_access_gesperrt' },
    { status: 'vormundzugang_gesperrt' },
    { status: 'vormundzugang_blockiert' },
    { status: 'وصول الوصي اتقفل' },
    { status: 'وصول الوصي اتقفل نهائيا' },
    { status: 'وصول_الوصي_اتقفل' },
    { status: 'وصول_الوصي_اتقفل_نهائيا' },
    { status: 'وصول وصي اتقفل نهائيا' },
    { status: 'وصول_وصي_اتقفل_نهائيا' },
    // neighbors (already gone before R94)
    { familyAccessBlocked: true },
    { familyAccessBlockedAt: '2026-12-01' },
    { familienAccessBlocked: true },
    { familienAccessBlockedAt: '2026-12-01' },
    { status: 'family_access_blocked' },
    { status: 'family_portal_access_blocked' },
    { status: 'family_access_gesperrt' },
    { status: 'وصول الأسرة اتقفل نهائيا' },
    { status: 'familienzugang_gesperrt' },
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
  assert.equal(isPortalStudentGoneRecord({ guardian_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardian_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ vormundzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ vormundzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الوصي اتقفل نهائيا');
console.log('review23Round94Boody20261221: all passed');
