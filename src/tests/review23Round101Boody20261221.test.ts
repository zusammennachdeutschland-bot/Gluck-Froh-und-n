/**
 * Review23 ROUND101 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-100. Fresh probing: شاركوا/حضروا
 * في المعسكر الثقافي الشتوي/المخيم الثقافي الشتوي ما عدا X +
 * محدش شارك غير + negations + الأنشطة الذهنية ما عدا;
 * جابت 8 صولجانات/صولجان/صولجانين 9 kin
 * + حصة تسعة صولجان عشرة + subject forms; وقف الأعمال قاطبة/
 * إيقاف التنفيذ قاطبة + أجمعها/أجمعه before/after قبضت منها 1050
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الذهنية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة السكك الحديدية/اللغة الكمبودية الحديثة kin/
 * علم الأعماق 9 not payment; عندها معسكر ثقافي شتوي/
 * مخيم ثقافي شتوي الجاي exempt; آخر مبلغ اتشحنلي منها
 * بالظبط كان إمتى/آخر شحنة منها يا بودي كان إمتى;
 * ضيف حصة تلتاشر/تلتاش/تلاتاشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (all NULL; numeric 13 وخمسين
 * بالليل 01:50 kin, اتناشر 00:50 neighbor);
 * portal rektor_access_gesperrt kin/وصول المدير
 * اتقفل نهائيا variants/rektorAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round101Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الثقافي الشتوي/
// المخيم الثقافي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر ثقافي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم ثقافي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    // neighbors (R100)
    'شاركوا في المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الرياضي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الرياضي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الثقافي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الثقافي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الثقافي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر ثقافي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الثقافي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الثقافي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الثقافي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الثقافي الشتوي غير عمر إيهاب',
    // neighbor (R100)
    'محدش شارك في المعسكر الرياضي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الذهنية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الذهنية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الذهنية غير عمر إيهاب',
    'محدش قدم الأنشطة الذهنية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الثقافي الشتوي/المخيم الثقافي الشتوي');

// 2) Corrections صولجانات/صولجان/صولجانين (first wins),
// حصة تسعة صولجان عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 صولجانات 9', 'جودي محمود جابت 8 صولجان 9',
    'جودي محمود جابت 8 صولجانين 9',
    'جودي محمود جابت ثمانية صولجان تسعة',
    'جودي محمود جابت ثمانية صولجانات تسعة',
    'جودي محمود جابت في هندسة السكك الحديدية 8 صولجان 9',
    'جودي محمود جابت 8 صولجان 9 في هندسة السكك الحديدية',
    'جودي محمود جابت في اللغة الكمبودية الحديثة 8 صولجانات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة صولجان عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة صولجانات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة صولجان عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة صولجان عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة صولجان اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة صولجان تلتاشر بالليل')),
    add('2026-12-19', '01:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة صولجان تلتاشر ظهراً')),
    add('2026-12-19', '13:00'));
  for (const q of ['جودي محمود جابت 8 صولجانات 9', 'جودي محمود جابت 8 صولجان 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R100)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تيجان 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تاج عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok صولجانات/صولجان/حصة تسعة صولجان عشرة');

// 3) Stop وقف الأعمال قاطبة/إيقاف التنفيذ قاطبة
// + أجمعها/أجمعه before/after قبضت منها 1050 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1050 جنيه وقف الأعمال قاطبة', hF],
    ['قبضت منها 1050 جنيه إيقاف التنفيذ قاطبة', hF],
    ['وقف الأعمال قاطبة بعد قبضت منها 1050 جنيه', hF],
    ['إيقاف التنفيذ قاطبة بعد قبضت منها 1050 جنيه', hF],
    ['وقف الأعمال قاطبة قبضت منها 1050 جنيه', hF],
    ['قبضت منها 1050 جنيه من فضلك وقف الأعمال قاطبة', hF],
    ['من فضلك وقف الأعمال قاطبة قبضت منها 1050 جنيه', hF],
    ['وقف الأعمال قاطبة من فضلك قبضت منها 1050 جنيه', hF],
    ['جودي محمود قبضت منها 1050 جنيه من فضلك وقف الأعمال قاطبة', []],
    ['دفعت جودي محمود 1050 جنيه من فضلك إيقاف التنفيذ قاطبة', []],
    ['قبضت من جودي محمود 1050 جنيه من فضلك إيقاف التنفيذ قاطبة', []],
    ['قبضت منه 1050 جنيه وقف الأعمال قاطبة', hM],
    ['دفع عمر إيهاب 1050 جنيه وقف الأعمال قاطبة', []],
    ['وقف الأعمال قاطبة', []],
    ['إيقاف التنفيذ قاطبة', []],
    ['قبضت منها 1050 جنيه وقف الأعمال أجمعها', hF],
    ['قبضت منها 1050 جنيه إيقاف التنفيذ أجمعه', hF],
    ['وقف الأعمال أجمعها قبضت منها 1050 جنيه', hF],
    ['إيقاف التنفيذ أجمعه من فضلك قبضت منها 1050 جنيه', hF],
    ['وقف الأعمال أجمعها', []],
    ['إيقاف التنفيذ أجمعه', []],
    ['امسح جودي محمود وقف الأعمال قاطبة', []],
    ['قبضت منها 1050 جنيه وقف التنفيذ قاطبة', hF],
    ['قبضت منها 1050 جنيه إيقاف الأعمال قاطبة', hF],
    ['وقف الأعمال قاطبة قبضت منها 1050 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال قاطبة/إيقاف التنفيذ قاطبة قبضت منها 1050');

// 4) Pronouns سلمت/قدمت الأنشطة الذهنية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الذهنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الذهنية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الذهنية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الذهنية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الذهنية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الذهنية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الذهنية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الذهنية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الذهنية كلها النهاردة خلاص يا بودي',
    // neighbors (R100)
    'هي سلمت الأنشطة البدنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة البدنية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الذهنية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الذهنية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الذهنية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الذهنية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة السكك الحديدية', 'هندسة السكك الحديدية الحديثة',
    'اللغة الكمبودية الحديثة', 'اللغة الكمبودية', 'الكمبودية', 'السكك الحديدية',
    'علم الأعماق', 'علم الأعماق الحديث', 'الأعماق']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة السكك الحديدية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الكمبودية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأعماق تسعة')), grade('l5', 's1', 9));
  // neighbor (R100)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الموانئ 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة السكك الحديدية/اللغة الكمبودية الحديثة/علم الأعماق');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الثقافي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الثقافي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ثقافي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم ثقافي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم ثقافي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر ثقافي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R100)
    ['هي عندها معسكر رياضي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم رياضي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم ثقافي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر ثقافي شتوي/مخيم ثقافي شتوي الجاي');

// 7) Facts آخر مبلغ اتشحنلي منها بالظبط كان إمتى /
// آخر شحنة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتشحنلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر شحنة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتشحنلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر شحنة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتشحنلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر شحنة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتشحنلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتشحنلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتشحنلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتصرفلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر صرف منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R100)
    ['آخر مبلغ اتبعتلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتشحنلي منها بالظبط/شحنة منها يا بودي');

// 8) Compound تلتاشر/تلتاش/تلاتاشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// numeric 13 وخمسين بالليل/الصبح/المغرب/العشا was
// 01:50, إلا خمسين بالليل 00:10; ظهراً 13:50;
// اتناشر 00:50 kin neighbor already correct).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تلتاشر وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة تلتاشر وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة تلتاشر وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين الصبح', '01:50', []],
    ['ضيف حصة لجودي محمود بكرة تلتاشر وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة تلتاشر وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة تلتاشر وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة تلتاشر إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة تلتاشر إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة تلتاشر وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تلتاش وخمسين بالليل', '01:50', []],
    ['ضيف حصة لجودي محمود بكرة تلتاش وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة تلاتاشر وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة تلاتاشر وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة تلتاش إلا خمسين بالليل', '00:10', []],
    ['حصة لجودي محمود بكرة تلتاشر وخمسين ظهراً', '13:50', []],
    ['حصة ليها بكرة تلتاشر وخمسين ظهراً', '13:50', hF],
    // neighbors (اتناشر R100 compound)
    ['حصة لجودي محمود بكرة اتناشر وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اتناشر وخمسين الصبح', '00:50', []],
    ['حصة لجودي محمود بكرة اتناشر وخمسين ظهراً', '12:50', []],
    ['حصة ليها بكرة اتناشر وخمسين بالليل', '00:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تلتاشر/تلتاش/تلاتاشر وخمسين بالليل/الصبح المركبة');

// 9) Portal rektor_access_gesperrt kin / وصول المدير
// اتقفل نهائيا / rektorAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// lehrer_access_gesperrt/lehrerzugang_gesperrt/
// وصول المدرس اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { rektor_access_gesperrt: true },
    { rektor_access_gesperrt_at: '2026-12-01' },
    { rektorAccessGesperrt: true },
    { rektorAccessGesperrtAt: '2026-12-01' },
    { rektorzugang_gesperrt: true },
    { rektorzugang_gesperrt_at: '2026-12-01' },
    { status: 'rektor_access_gesperrt' },
    { status: 'rektor_portalzugang_gesperrt' },
    { status: 'rektor_portal_access_gesperrt' },
    { status: 'rektorzugang_gesperrt' },
    { status: 'rektorzugang_blockiert' },
    { status: 'وصول المدير اتقفل' },
    { status: 'وصول المدير اتقفل نهائيا' },
    { status: 'وصول_المدير_اتقفل' },
    { status: 'وصول_المدير_اتقفل_نهائيا' },
    { status: 'وصول مدير اتقفل نهائيا' },
    { status: 'وصول_مدير_اتقفل_نهائيا' },
    // neighbors (already gone before R100)
    { lehrer_access_gesperrt: true },
    { lehrer_access_gesperrt_at: '2026-12-01' },
    { lehrerzugang_gesperrt: true },
    { lehrerzugang_gesperrt_at: '2026-12-01' },
    { lehrerAccessGesperrt: true },
    { lehrerAccessGesperrtAt: '2026-12-01' },
    { status: 'lehrer_access_gesperrt' },
    { status: 'lehrerzugang_gesperrt' },
    { status: 'وصول المدرس اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ rektor_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ rektor_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ rektorAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ rektorAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ rektorzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ rektorzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول المدير اتقفل نهائيا');
console.log('review23Round101Boody20261221: all passed');
