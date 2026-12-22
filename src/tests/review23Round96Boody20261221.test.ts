/**
 * Review23 ROUND96 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-95. Fresh probing: شاركوا/حضروا
 * في المعسكر الثقافي الصيفي/المخيم الثقافي الصيفي ما عدا X +
 * محدش شارك غير + negations; جابت 8 أوسمة/وسام 9 kin
 * + حصة تسعة وسام عشرة + subject forms; وقف الأعمال تماماً/بأسرها/
 * إيقاف التنفيذ تماما/بأسره before/after قبضت منها 800
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الغنائية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة السدود/اللغة التاميلية الحديثة kin/
 * علم الأنهار 9 not payment; عندها معسكر ثقافي صيفي/
 * مخيم ثقافي صيفي الجاي exempt; آخر مبلغ اتسددلي منها
 * بالظبط كان إمتى/آخر تسديد منها يا بودي كان إمتى;
 * ضيف حصة واحدة وتمانية وأربعين ظهراً/بالليل/بعد
 * العصر/المغرب/العشا compound; portal
 * eltern_access_gesperrt kin/وصول الأهل اتقفل
 * نهائيا variants/elternAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round96Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الثقافي الصيفي/
// المخيم الثقافي الصيفي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'شاركوا في معسكر ثقافي صيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الثقافي الصيفي ما عدا عمر إيهاب',
    'شاركوا في مخيم ثقافي صيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'حضروا المخيم الثقافي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الثقافي الصيفي ما عدا عمر إيهاب',
    // neighbors (R95)
    'شاركوا في المعسكر التدريبي الصيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الكشفي الصيفي ما عدا عمر إيهاب',
    'حضروا المعسكر التدريبي الصيفي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الثقافي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الثقافي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الثقافي الصيفي غير عمر إيهاب',
    'ما حدش شارك في معسكر ثقافي صيفي غير عمر إيهاب',
    'محدش شارك في المخيم الثقافي الصيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الثقافي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الثقافي الصيفي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الثقافي الصيفي غير عمر إيهاب',
    'محدش حضر المخيم الثقافي الصيفي غير عمر إيهاب',
    // neighbor (R95)
    'محدش شارك في المعسكر التدريبي الصيفي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الغنائية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الغنائية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الغنائية غير عمر إيهاب',
    'محدش قدم الأنشطة الغنائية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الثقافي الصيفي/المخيم الثقافي الصيفي');

// 2) Corrections أوسمة/وسام/وسامين (first wins),
// حصة تسعة وسام عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أوسمة 9', 'جودي محمود جابت 8 وسام 9',
    'جودي محمود جابت 8 وسامين 9',
    'جودي محمود جابت ثمانية وسام تسعة',
    'جودي محمود جابت ثمانية أوسمة تسعة',
    'جودي محمود جابت في هندسة السدود 8 وسام 9',
    'جودي محمود جابت 8 وسام 9 في هندسة السدود',
    'جودي محمود جابت في اللغة التاميلية الحديثة 8 أوسمة 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة وسام عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أوسمة عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة وسام عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة وسام عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة وسام اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 أوسمة 9', 'جودي محمود جابت 8 وسام 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R95)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شارات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شارة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أوسمة/وسام/حصة تسعة وسام عشرة');

// 3) Stop وقف الأعمال تماماً/إيقاف التنفيذ تماما
// before/after قبضت منها 800 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 800 جنيه وقف الأعمال تماماً', hF],
    ['قبضت منها 800 جنيه إيقاف التنفيذ تماما', hF],
    ['وقف الأعمال تماماً بعد قبضت منها 800 جنيه', hF],
    ['إيقاف التنفيذ تماما بعد قبضت منها 800 جنيه', hF],
    ['وقف الأعمال تماماً قبضت منها 800 جنيه', hF],
    ['قبضت منها 800 جنيه من فضلك وقف الأعمال تماماً', hF],
    ['من فضلك وقف الأعمال تماماً قبضت منها 800 جنيه', hF],
    ['وقف الأعمال تماماً من فضلك قبضت منها 800 جنيه', hF],
    ['جودي محمود قبضت منها 800 جنيه من فضلك وقف الأعمال تماماً', []],
    ['دفعت جودي محمود 800 جنيه من فضلك إيقاف التنفيذ تماما', []],
    ['قبضت من جودي محمود 800 جنيه من فضلك إيقاف التنفيذ تماما', []],
    ['قبضت منه 800 جنيه وقف الأعمال تماماً', hM],
    ['دفع عمر إيهاب 800 جنيه وقف الأعمال تماماً', []],
    ['وقف الأعمال تماماً', []],
    ['إيقاف التنفيذ تماما', []],
    ['امسح جودي محمود وقف الأعمال تماماً', []],
    ['قبضت منها 800 جنيه وقف التنفيذ بأسره', hF],
    ['قبضت منها 800 جنيه إيقاف الأعمال بأسرها', hF],
    ['وقف الأعمال بأسرها قبضت منها 800 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال تماماً/إيقاف التنفيذ تماما قبضت منها 800');

// 4) Pronouns سلمت/قدمت الأنشطة الغنائية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الغنائية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الغنائية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الغنائية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الغنائية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الغنائية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الغنائية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الغنائية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الغنائية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الغنائية كلها النهاردة خلاص يا بودي',
    // neighbors (R95)
    'هي سلمت الأنشطة الموسيقية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الموسيقية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الغنائية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الغنائية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الغنائية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الغنائية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة السدود', 'هندسة السدود الحديثة',
    'اللغة التاميلية الحديثة', 'اللغة التاميلية', 'التاميلية', 'السدود',
    'علم الأنهار', 'علم الأنهار الحديث', 'الأنهار']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة السدود 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التاميلية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأنهار تسعة')), grade('l5', 's1', 9));
  // neighbor (R95)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البترول 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة السدود/اللغة التاميلية الحديثة/علم الأنهار');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر ثقافي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ثقافي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم ثقافي صيفي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الثقافي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الثقافي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم ثقافي صيفي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم ثقافي صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر ثقافي صيفي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R95)
    ['هي عندها معسكر تدريبي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم كشفي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم ثقافي صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر ثقافي صيفي/مخيم ثقافي صيفي الجاي');

// 7) Facts آخر مبلغ اتسددلي منها بالظبط كان إمتى /
// آخر تسديد منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتسددلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسديد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسددلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تسديد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسددلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسديد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسددلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسددلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتسددلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R95)
    ['آخر مبلغ اتحوللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتسددلي منها بالظبط/تسديد منها يا بودي');

// 8) Compound minutes واحدة وتمانية وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وتمانية وأربعين ظهراً', '13:48', []],
    ['حصة لجودي محمود بكرة واحدة وتمانية وأربعين ظهراً', '13:48', []],
    ['حصة ليها بكرة واحدة وتمانية وأربعين ظهراً', '13:48', hF],
    ['ضيف حصة ليها بكرة واحدة وتمانية وأربعين ظهراً', '13:48', hF],
    ['حصة لجودي محمود بكرة سبعة وتمانية وأربعين بالليل', '19:48', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وتمانية وأربعين بالليل', '19:48', []],
    ['حصة ليها بكرة سبعة وتمانية وأربعين بالليل', '19:48', hF],
    ['حصة لجودي محمود بكرة أربعة وتمانية وأربعين بعد العصر', '16:48', []],
    ['حصة ليها بكرة أربعة وتمانية وأربعين بعد العصر', '16:48', hF],
    ['حصة لجودي محمود بكرة سبعة وتمانية وأربعين المغرب', '19:48', []],
    ['حصة لجودي محمود بكرة سبعة وتمانية وأربعين العشا', '19:48', []],
    ['حصة لجودي محمود بكرة سبعة إلا تمانية وأربعين بالليل', '18:12', []],
    ['حصة ليها بكرة أربعة إلا تمانية وأربعين بعد العصر', '15:12', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وتمن وأربعين ظهراً', '13:48', []],
    ['حصة ليها بكرة سبعة وتمن وأربعين بالليل', '19:48', hF],
    // neighbor (R95 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وستة وأربعين ظهراً', '13:46', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وتمانية وأربعين ظهراً/بالليل المركبة');

// 9) Portal eltern_access_gesperrt kin / وصول الأهل
// اتقفل نهائيا / elternAccessGesperrt (all four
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
    { eltern_access_gesperrt: true },
    { eltern_access_gesperrt_at: '2026-12-01' },
    { elternAccessGesperrt: true },
    { elternAccessGesperrtAt: '2026-12-01' },
    { elternzugang_gesperrt: true },
    { elternzugang_gesperrt_at: '2026-12-01' },
    { status: 'eltern_access_gesperrt' },
    { status: 'elterns_access_gesperrt' },
    { status: 'eltern_portal_access_gesperrt' },
    { status: 'elternzugang_gesperrt' },
    { status: 'elternzugang_blockiert' },
    { status: 'وصول الأهل اتقفل' },
    { status: 'وصول الأهل اتقفل نهائيا' },
    { status: 'وصول_الأهل_اتقفل' },
    { status: 'وصول_الأهل_اتقفل_نهائيا' },
    { status: 'وصول أهل اتقفل نهائيا' },
    { status: 'وصول_أهل_اتقفل_نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ eltern_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ eltern_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ elternAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ elternAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ elternzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ elternzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الأهل اتقفل نهائيا');
console.log('review23Round96Boody20261221: all passed');
