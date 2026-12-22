/**
 * Review23 ROUND99 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-98. Fresh probing: شاركوا/حضروا
 * في المعسكر الموسيقي الصيفي/المخيم الموسيقي الصيفي ما عدا X +
 * محدش شارك غير + negations + الأنشطة الحركية ما عدا;
 * جابت 8 دروع/درع/درعين 9 kin
 * + حصة تسعة درع عشرة + subject forms; وقف الأعمال بأجمعها/
 * إيقاف التنفيذ بأجمعه before/after قبضت منها 950
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الحركية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الطرق/اللغة البورمية الحديثة kin/
 * علم الزلازل 9 not payment; عندها معسكر موسيقي صيفي/
 * مخيم موسيقي صيفي الجاي exempt; آخر مبلغ اتنقللي منها
 * بالظبط كان إمتى/آخر نقل منها يا بودي كان إمتى;
 * ضيف حصة حداشر/حداش/احداشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (حداشر 23:50 kin neighbor);
 * portal schueler_access_gesperrt kin/وصول الطالب
 * اتقفل نهائيا variants/schuelerAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round99Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الموسيقي الصيفي/
// المخيم الموسيقي الصيفي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'شاركوا في معسكر موسيقي صيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الموسيقي الصيفي ما عدا عمر إيهاب',
    'شاركوا في مخيم موسيقي صيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'حضروا المخيم الموسيقي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الموسيقي الصيفي ما عدا عمر إيهاب',
    // neighbors (R98)
    'شاركوا في المعسكر الفني الصيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الفني الصيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الفني الصيفي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الموسيقي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الموسيقي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الموسيقي الصيفي غير عمر إيهاب',
    'ما حدش شارك في معسكر موسيقي صيفي غير عمر إيهاب',
    'محدش شارك في المخيم الموسيقي الصيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الموسيقي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الموسيقي الصيفي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الموسيقي الصيفي غير عمر إيهاب',
    'محدش حضر المخيم الموسيقي الصيفي غير عمر إيهاب',
    // neighbor (R98)
    'محدش شارك في المعسكر الفني الصيفي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الحركية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الحركية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الحركية غير عمر إيهاب',
    'محدش قدم الأنشطة الحركية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الموسيقي الصيفي/المخيم الموسيقي الصيفي');

// 2) Corrections دروع/درع/درعين (first wins),
// حصة تسعة درع عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 دروع 9', 'جودي محمود جابت 8 درع 9',
    'جودي محمود جابت 8 درعين 9',
    'جودي محمود جابت ثمانية درع تسعة',
    'جودي محمود جابت ثمانية دروع تسعة',
    'جودي محمود جابت في هندسة الطرق 8 درع 9',
    'جودي محمود جابت 8 درع 9 في هندسة الطرق',
    'جودي محمود جابت في اللغة البورمية الحديثة 8 دروع 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة درع عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة دروع عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة درع عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة درع عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة درع اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 دروع 9', 'جودي محمود جابت 8 درع 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R98)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كؤوس 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كأس عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok دروع/درع/حصة تسعة درع عشرة');

// 3) Stop وقف الأعمال بأجمعها/إيقاف التنفيذ بأجمعه
// before/after قبضت منها 950 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 950 جنيه وقف الأعمال بأجمعها', hF],
    ['قبضت منها 950 جنيه إيقاف التنفيذ بأجمعه', hF],
    ['وقف الأعمال بأجمعها بعد قبضت منها 950 جنيه', hF],
    ['إيقاف التنفيذ بأجمعه بعد قبضت منها 950 جنيه', hF],
    ['وقف الأعمال بأجمعها قبضت منها 950 جنيه', hF],
    ['قبضت منها 950 جنيه من فضلك وقف الأعمال بأجمعها', hF],
    ['من فضلك وقف الأعمال بأجمعها قبضت منها 950 جنيه', hF],
    ['وقف الأعمال بأجمعها من فضلك قبضت منها 950 جنيه', hF],
    ['جودي محمود قبضت منها 950 جنيه من فضلك وقف الأعمال بأجمعها', []],
    ['دفعت جودي محمود 950 جنيه من فضلك إيقاف التنفيذ بأجمعه', []],
    ['قبضت من جودي محمود 950 جنيه من فضلك إيقاف التنفيذ بأجمعه', []],
    ['قبضت منه 950 جنيه وقف الأعمال بأجمعها', hM],
    ['دفع عمر إيهاب 950 جنيه وقف الأعمال بأجمعها', []],
    ['وقف الأعمال بأجمعها', []],
    ['إيقاف التنفيذ بأجمعه', []],
    ['قبضت منها 950 جنيه وقف الأعمال جمعاء', hF],
    ['قبضت منها 950 جنيه إيقاف التنفيذ أجمع', hF],
    ['وقف الأعمال جمعاء قبضت منها 950 جنيه', hF],
    ['إيقاف التنفيذ أجمع من فضلك قبضت منها 950 جنيه', hF],
    ['وقف الأعمال جمعاء', []],
    ['إيقاف التنفيذ أجمع', []],
    ['امسح جودي محمود وقف الأعمال بأجمعها', []],
    ['قبضت منها 950 جنيه وقف التنفيذ بأجمعه', hF],
    ['قبضت منها 950 جنيه إيقاف الأعمال بأجمعها', hF],
    ['وقف الأعمال بأجمعها قبضت منها 950 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال بأجمعها/إيقاف التنفيذ بأجمعه قبضت منها 950');

// 4) Pronouns سلمت/قدمت الأنشطة الحركية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الحركية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الحركية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الحركية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الحركية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الحركية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الحركية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الحركية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الحركية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الحركية كلها النهاردة خلاص يا بودي',
    // neighbors (R98)
    'هي سلمت الأنشطة التمثيلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التمثيلية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الحركية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الحركية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الحركية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الحركية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الطرق', 'هندسة الطرق الحديثة',
    'اللغة البورمية الحديثة', 'اللغة البورمية', 'البورمية', 'الطرق',
    'علم الزلازل', 'علم الزلازل الحديث', 'الزلازل']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الطرق 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البورمية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الزلازل تسعة')), grade('l5', 's1', 9));
  // neighbor (R98)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الأنفاق 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الطرق/اللغة البورمية الحديثة/علم الزلازل');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر موسيقي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم موسيقي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر موسيقي صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم موسيقي صيفي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الموسيقي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الموسيقي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر موسيقي صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم موسيقي صيفي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم موسيقي صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر موسيقي صيفي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R98)
    ['هي عندها معسكر فني صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم فني صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم موسيقي صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر موسيقي صيفي/مخيم موسيقي صيفي الجاي');

// 7) Facts آخر مبلغ اتنقللي منها بالظبط كان إمتى /
// آخر نقل منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتنقللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقللي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر نقل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقللي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقل منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنقللي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنقللي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنقللي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R98)
    ['آخر مبلغ اتسلملي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسليم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتنقللي منها بالظبط/نقل منها يا بودي');

// 8) Compound حداش/احداشر/إحداشر وخمسين بالليل/
// الصبح/المغرب/العشا named+pronoun (حداش/احداشر were
// NULL/clarify; حداشر 23:50 kin neighbor already correct).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة حداش وخمسين بالليل', '23:50', []],
    ['حصة لجودي محمود بكرة حداش وخمسين بالليل', '23:50', []],
    ['حصة ليها بكرة حداش وخمسين بالليل', '23:50', hF],
    ['ضيف حصة ليها بكرة حداش وخمسين بالليل', '23:50', hF],
    ['حصة لجودي محمود بكرة حداش وخمسين الصبح', '11:50', []],
    ['ضيف حصة لجودي محمود بكرة حداش وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة حداش وخمسين الصبح', '11:50', hF],
    ['حصة لجودي محمود بكرة حداش وخمسين المغرب', '23:50', []],
    ['حصة لجودي محمود بكرة حداش وخمسين العشا', '23:50', []],
    ['حصة ليها بكرة حداش وخمسين المغرب', '23:50', hF],
    ['حصة لجودي محمود بكرة حداش إلا خمسين بالليل', '22:10', []],
    ['حصة ليها بكرة حداش إلا خمسين بالليل', '22:10', hF],
    ['حصة لجودي محمود بكرة الساعة حداش وخمسين بالليل', '23:50', []],
    ['حصة لجودي محمود بكرة احداشر وخمسين بالليل', '23:50', []],
    ['ضيف حصة لجودي محمود بكرة احداشر وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة إحداشر وخمسين بالليل', '23:50', hF],
    ['حصة لجودي محمود بكرة إحداشر وخمسين المغرب', '23:50', []],
    ['حصة لجودي محمود بكرة احداشر إلا خمسين بالليل', '22:10', []],
    // neighbors (حداشر form + عشر R98 compound)
    ['حصة لجودي محمود بكرة حداشر وخمسين بالليل', '23:50', []],
    ['حصة لجودي محمود بكرة حداشر وخمسين الصبح', '11:50', []],
    ['حصة لجودي محمود بكرة عشر وخمسين بالليل', '22:50', []],
    ['حصة ليها بكرة حداشر وخمسين الصبح', '11:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة حداشر/حداش/احداشر وخمسين بالليل/الصبح المركبة');

// 9) Portal schueler_access_gesperrt kin / وصول الطالب
// اتقفل نهائيا / schuelerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// schueler_access_gesperrt/schuelerzugang_gesperrt/
// وصول الطالب اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { schueler_access_gesperrt: true },
    { schueler_access_gesperrt_at: '2026-12-01' },
    { schuelerAccessGesperrt: true },
    { schuelerAccessGesperrtAt: '2026-12-01' },
    { schuelerzugang_gesperrt: true },
    { schuelerzugang_gesperrt_at: '2026-12-01' },
    { status: 'schueler_access_gesperrt' },
    { status: 'schueler_portalzugang_gesperrt' },
    { status: 'schueler_portal_access_gesperrt' },
    { status: 'schuelerzugang_gesperrt' },
    { status: 'schuelerzugang_blockiert' },
    { status: 'وصول الطالب اتقفل' },
    { status: 'وصول الطالب اتقفل نهائيا' },
    { status: 'وصول_الطالب_اتقفل' },
    { status: 'وصول_الطالب_اتقفل_نهائيا' },
    { status: 'وصول طالب اتقفل نهائيا' },
    { status: 'وصول_طالب_اتقفل_نهائيا' },
    // neighbors (already gone before R98)
    { kinder_access_gesperrt: true },
    { kinder_access_gesperrt_at: '2026-12-01' },
    { kinderzugang_gesperrt: true },
    { kinderzugang_gesperrt_at: '2026-12-01' },
    { kinderAccessGesperrt: true },
    { kinderAccessGesperrtAt: '2026-12-01' },
    { status: 'kinder_access_gesperrt' },
    { status: 'kinderzugang_gesperrt' },
    { status: 'وصول الأولاد اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ schueler_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schueler_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schuelerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schuelerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schuelerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schuelerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الطالب اتقفل نهائيا');
console.log('review23Round99Boody20261221: all passed');
