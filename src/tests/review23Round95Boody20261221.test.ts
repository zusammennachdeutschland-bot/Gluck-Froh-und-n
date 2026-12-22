/**
 * Review23 ROUND95 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-94. Fresh probing: شاركوا/حضروا
 * في المعسكر الرياضي الصيفي/المخيم الرياضي الصيفي ما عدا X +
 * محدش شارك غير + negations; جابت 8 نياشين/نيشان 9 kin
 * + حصة تسعة نيشان عشرة + subject forms; وقف التنفيذ
 * جميعها/إيقاف التنفيذ جميعه before/after قبضت منها 750
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * المسرحية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة المناجم/اللغة السواحيلية الحديثة kin/
 * علم البحار 9 not payment; عندها معسكر رياضي صيفي/
 * مخيم رياضي صيفي الجاي exempt; آخر مبلغ اتوردلي منها
 * بالظبط كان إمتى/آخر توريد منها يا بودي كان إمتى;
 * ضيف حصة واحدة وسبعة وأربعين ظهراً/بالليل/بعد
 * العصر/المغرب/العشا compound; portal
 * vormund_access_gesperrt kin/وصول الولي اتقفل
 * نهائيا variants/vormundAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round95Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الرياضي الصيفي/
// المخيم الرياضي الصيفي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الرياضي الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الرياضي الصيفي ما عدا عمر إيهاب',
    'شاركوا في معسكر رياضي صيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الرياضي الصيفي ما عدا عمر إيهاب',
    'شاركوا في مخيم رياضي صيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الرياضي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الرياضي الصيفي ما عدا عمر إيهاب',
    'حضروا المخيم الرياضي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الرياضي الصيفي ما عدا عمر إيهاب',
    // neighbors (R94)
    'شاركوا في المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    'حضروا المعسكر التدريبي الصيفي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الرياضي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الرياضي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الرياضي الصيفي غير عمر إيهاب',
    'ما حدش شارك في معسكر رياضي صيفي غير عمر إيهاب',
    'محدش شارك في المخيم الرياضي الصيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الرياضي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الرياضي الصيفي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الرياضي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الرياضي الصيفي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الرياضي الصيفي غير عمر إيهاب',
    'محدش حضر المخيم الرياضي الصيفي غير عمر إيهاب',
    // neighbor (R94)
    'محدش شارك في المعسكر التدريبي الصيفي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة المسرحية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المسرحية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة المسرحية غير عمر إيهاب',
    'محدش قدم الأنشطة المسرحية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الرياضي الصيفي/المخيم الرياضي الصيفي');

// 2) Corrections نياشين/نيشان/نيشانين (first wins),
// حصة تسعة نيشان عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 نياشين 9', 'جودي محمود جابت 8 نيشان 9',
    'جودي محمود جابت 8 نيشانين 9',
    'جودي محمود جابت ثمانية نيشان تسعة',
    'جودي محمود جابت ثمانية نياشين تسعة',
    'جودي محمود جابت في هندسة المناجم 8 نيشان 9',
    'جودي محمود جابت 8 نيشان 9 في هندسة المناجم',
    'جودي محمود جابت في اللغة السواحيلية الحديثة 8 نياشين 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة نيشان عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة نياشين عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة نيشان عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة نيشان عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة نيشان اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 نياشين 9', 'جودي محمود جابت 8 نيشان 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R94)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شارات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شارة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok نياشين/نيشان/حصة تسعة نيشان عشرة');

// 3) Stop وقف الأعمال جميعها/إيقاف التنفيذ جميعه
// before/after قبضت منها 750 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 750 جنيه وقف الأعمال جميعها', hF],
    ['قبضت منها 750 جنيه إيقاف التنفيذ جميعه', hF],
    ['وقف الأعمال جميعها بعد قبضت منها 750 جنيه', hF],
    ['إيقاف التنفيذ جميعه بعد قبضت منها 750 جنيه', hF],
    ['وقف الأعمال جميعها قبضت منها 750 جنيه', hF],
    ['قبضت منها 750 جنيه من فضلك وقف الأعمال جميعها', hF],
    ['من فضلك وقف الأعمال جميعها قبضت منها 750 جنيه', hF],
    ['وقف الأعمال جميعها من فضلك قبضت منها 750 جنيه', hF],
    ['جودي محمود قبضت منها 750 جنيه من فضلك وقف الأعمال جميعها', []],
    ['دفعت جودي محمود 750 جنيه من فضلك إيقاف التنفيذ جميعه', []],
    ['قبضت من جودي محمود 750 جنيه من فضلك إيقاف التنفيذ جميعه', []],
    ['قبضت منه 750 جنيه وقف الأعمال جميعها', hM],
    ['دفع عمر إيهاب 750 جنيه وقف الأعمال جميعها', []],
    ['وقف الأعمال جميعها', []],
    ['إيقاف التنفيذ جميعه', []],
    ['امسح جودي محمود وقف الأعمال جميعها', []],
    ['قبضت منها 750 جنيه وقف التنفيذ بجميعه', hF],
    ['قبضت منها 750 جنيه إيقاف الأعمال بجميعها', hF],
    ['وقف الأعمال بجميعها قبضت منها 750 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال جميعها/إيقاف التنفيذ جميعه قبضت منها 750');

// 4) Pronouns سلمت/قدمت الأنشطة المسرحية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة المسرحية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المسرحية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة المسرحية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة المسرحية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المسرحية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة المسرحية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة المسرحية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة المسرحية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة المسرحية كلها النهاردة خلاص يا بودي',
    // neighbors (R94)
    'هي سلمت الأنشطة الموسيقية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الموسيقية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة المسرحية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة المسرحية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة المسرحية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة المسرحية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة المناجم', 'هندسة المناجم الحديثة',
    'اللغة السواحيلية الحديثة', 'اللغة السواحيلية', 'السواحيلية', 'المناجم',
    'علم البحار', 'علم البحار الحديث', 'البحار']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة المناجم 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة السواحيلية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم البحار تسعة')), grade('l5', 's1', 9));
  // neighbor (R94)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البترول 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة المناجم/اللغة السواحيلية الحديثة/علم البحار');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر رياضي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم رياضي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر رياضي صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم رياضي صيفي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الرياضي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الرياضي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر رياضي صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم رياضي صيفي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم رياضي صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر رياضي صيفي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R94)
    ['هي عندها معسكر تدريبي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم كشفي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم رياضي صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر رياضي صيفي/مخيم رياضي صيفي الجاي');

// 7) Facts آخر مبلغ اتوردلي منها بالظبط كان إمتى /
// آخر توريد منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتوردلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوردلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر توريد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوردلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوردلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوردلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوردلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R94)
    ['آخر مبلغ اتحوللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتوردلي منها بالظبط/توريد منها يا بودي');

// 8) Compound minutes واحدة وسبعة وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وسبعة وأربعين ظهراً', '13:47', []],
    ['حصة لجودي محمود بكرة واحدة وسبعة وأربعين ظهراً', '13:47', []],
    ['حصة ليها بكرة واحدة وسبعة وأربعين ظهراً', '13:47', hF],
    ['ضيف حصة ليها بكرة واحدة وسبعة وأربعين ظهراً', '13:47', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعة وأربعين بالليل', '19:47', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وسبعة وأربعين بالليل', '19:47', []],
    ['حصة ليها بكرة سبعة وسبعة وأربعين بالليل', '19:47', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعة وأربعين بعد العصر', '16:47', []],
    ['حصة ليها بكرة أربعة وسبعة وأربعين بعد العصر', '16:47', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعة وأربعين المغرب', '19:47', []],
    ['حصة لجودي محمود بكرة سبعة وسبعة وأربعين العشا', '19:47', []],
    ['حصة لجودي محمود بكرة سبعة إلا سبعة وأربعين بالليل', '18:13', []],
    ['حصة ليها بكرة أربعة إلا سبعة وأربعين بعد العصر', '15:13', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وسبع وأربعين ظهراً', '13:47', []],
    ['حصة ليها بكرة سبعة وسبع وأربعين بالليل', '19:47', hF],
    // neighbor (R94 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وستة وأربعين ظهراً', '13:46', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وسبعة وأربعين ظهراً/بالليل المركبة');

// 9) Portal vormund_access_gesperrt kin / وصول الولي
// اتقفل نهائيا / vormundAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// guardian_access_gesperrt/vormundzugang_gesperrt/
// وصول الوصي اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { vormund_access_gesperrt: true },
    { vormund_access_gesperrt_at: '2026-12-01' },
    { vormundAccessGesperrt: true },
    { vormundAccessGesperrtAt: '2026-12-01' },
    { status: 'vormund_access_gesperrt' },
    { status: 'vormunds_access_gesperrt' },
    { status: 'vormund_portal_access_gesperrt' },
    { status: 'وصول الولي اتقفل' },
    { status: 'وصول الولي اتقفل نهائيا' },
    { status: 'وصول_الولي_اتقفل' },
    { status: 'وصول_الولي_اتقفل_نهائيا' },
    { status: 'وصول ولي اتقفل نهائيا' },
    { status: 'وصول_ولي_اتقفل_نهائيا' },
    // neighbors (already gone before R95)
    { guardian_access_gesperrt: true },
    { guardian_access_gesperrt_at: '2026-12-01' },
    { vormundzugang_gesperrt: true },
    { vormundzugang_gesperrt_at: '2026-12-01' },
    { guardianAccessGesperrt: true },
    { guardianAccessGesperrtAt: '2026-12-01' },
    { status: 'guardian_access_gesperrt' },
    { status: 'vormundzugang_gesperrt' },
    { status: 'وصول الوصي اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ vormund_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ vormund_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ vormundAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ vormundAccessGesperrtAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الولي اتقفل نهائيا');
console.log('review23Round95Boody20261221: all passed');
