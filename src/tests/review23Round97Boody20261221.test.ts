/**
 * Review23 ROUND97 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-96. Fresh probing: شاركوا/حضروا
 * في المعسكر العلمي الصيفي/المخيم العلمي الصيفي ما عدا X +
 * محدش شارك غير + negations + الأنشطة الراقصة ما عدا;
 * جابت 8 ميداليات/ميدالية/ميداليتين 9 kin
 * + حصة تسعة ميدالية عشرة + subject forms; وقف الأعمال كلياً/
 * بكليتها/إيقاف التنفيذ كليا/بكليته before/after قبضت منها 850
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الراقصة كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الجسور/اللغة النيبالية الحديثة kin/
 * علم الغابات 9 not payment; عندها معسكر علمي صيفي/
 * مخيم علمي صيفي الجاي exempt; آخر مبلغ اتدفعلي منها
 * بالظبط كان إمتى/آخر دفع منها يا بودي كان إمتى;
 * ضيف حصة واحدة وتسعة/تسع وأربعين ظهراً/بالليل/بعد
 * العصر/المغرب/العشا compound; portal
 * familie_access_gesperrt kin/وصول العيلة اتقفل
 * نهائيا variants/familieAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round97Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر العلمي الصيفي/
// المخيم العلمي الصيفي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'شاركوا في معسكر علمي صيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم العلمي الصيفي ما عدا عمر إيهاب',
    'شاركوا في مخيم علمي صيفي ما عدا عمر إيهاب',
    'حضروا المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'حضروا المخيم العلمي الصيفي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم العلمي الصيفي ما عدا عمر إيهاب',
    // neighbors (R96)
    'شاركوا في المعسكر الثقافي الصيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الثقافي الصيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الثقافي الصيفي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر العلمي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم العلمي الصيفي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر العلمي الصيفي غير عمر إيهاب',
    'ما حدش شارك في معسكر علمي صيفي غير عمر إيهاب',
    'محدش شارك في المخيم العلمي الصيفي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر العلمي الصيفي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم العلمي الصيفي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم العلمي الصيفي ما عدا عمر إيهاب',
    'محدش حضر المعسكر العلمي الصيفي غير عمر إيهاب',
    'محدش حضر المخيم العلمي الصيفي غير عمر إيهاب',
    // neighbor (R96)
    'محدش شارك في المعسكر الثقافي الصيفي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الراقصة ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الراقصة ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الراقصة غير عمر إيهاب',
    'محدش قدم الأنشطة الراقصة غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر العلمي الصيفي/المخيم العلمي الصيفي');

// 2) Corrections ميداليات/ميدالية/ميداليتين (first wins),
// حصة تسعة ميدالية عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 ميداليات 9', 'جودي محمود جابت 8 ميدالية 9',
    'جودي محمود جابت 8 ميداليتين 9',
    'جودي محمود جابت ثمانية ميدالية تسعة',
    'جودي محمود جابت ثمانية ميداليات تسعة',
    'جودي محمود جابت في هندسة الجسور 8 ميدالية 9',
    'جودي محمود جابت 8 ميدالية 9 في هندسة الجسور',
    'جودي محمود جابت في اللغة النيبالية الحديثة 8 ميداليات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة ميدالية عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة ميداليات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة ميدالية عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ميدالية عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة ميدالية اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 ميداليات 9', 'جودي محمود جابت 8 ميدالية 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R96)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أوسمة 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة وسام عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok ميداليات/ميدالية/حصة تسعة ميدالية عشرة');

// 3) Stop وقف الأعمال كلياً/إيقاف التنفيذ كليا
// before/after قبضت منها 850 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 850 جنيه وقف الأعمال كلياً', hF],
    ['قبضت منها 850 جنيه إيقاف التنفيذ كليا', hF],
    ['وقف الأعمال كلياً بعد قبضت منها 850 جنيه', hF],
    ['إيقاف التنفيذ كليا بعد قبضت منها 850 جنيه', hF],
    ['وقف الأعمال كلياً قبضت منها 850 جنيه', hF],
    ['قبضت منها 850 جنيه من فضلك وقف الأعمال كلياً', hF],
    ['من فضلك وقف الأعمال كلياً قبضت منها 850 جنيه', hF],
    ['وقف الأعمال كلياً من فضلك قبضت منها 850 جنيه', hF],
    ['جودي محمود قبضت منها 850 جنيه من فضلك وقف الأعمال كلياً', []],
    ['دفعت جودي محمود 850 جنيه من فضلك إيقاف التنفيذ كليا', []],
    ['قبضت من جودي محمود 850 جنيه من فضلك إيقاف التنفيذ كليا', []],
    ['قبضت منه 850 جنيه وقف الأعمال كلياً', hM],
    ['دفع عمر إيهاب 850 جنيه وقف الأعمال كلياً', []],
    ['وقف الأعمال كلياً', []],
    ['إيقاف التنفيذ كليا', []],
    ['امسح جودي محمود وقف الأعمال كلياً', []],
    ['قبضت منها 850 جنيه وقف التنفيذ بكليته', hF],
    ['قبضت منها 850 جنيه إيقاف الأعمال بكليتها', hF],
    ['وقف الأعمال بكليتها قبضت منها 850 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال كلياً/إيقاف التنفيذ كليا قبضت منها 850');

// 4) Pronouns سلمت/قدمت الأنشطة الراقصة كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الراقصة كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الراقصة كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الراقصة كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الراقصة كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الراقصة كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الراقصة كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الراقصة النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الراقصة كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الراقصة كلها النهاردة خلاص يا بودي',
    // neighbors (R96)
    'هي سلمت الأنشطة الغنائية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الغنائية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الراقصة كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الراقصة كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الراقصة كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الراقصة كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الجسور', 'هندسة الجسور الحديثة',
    'اللغة النيبالية الحديثة', 'اللغة النيبالية', 'النيبالية', 'الجسور',
    'علم الغابات', 'علم الغابات الحديث', 'الغابات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الجسور 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة النيبالية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الغابات تسعة')), grade('l5', 's1', 9));
  // neighbor (R96)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة السدود 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الجسور/اللغة النيبالية الحديثة/علم الغابات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر علمي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم علمي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر علمي صيفي الجاية', hF, 'lf1'],
    ['هي عندها مخيم علمي صيفي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر العلمي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها المخيم العلمي الصيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر علمي صيفي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم علمي صيفي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم علمي صيفي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر علمي صيفي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R96)
    ['هي عندها معسكر ثقافي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ثقافي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم علمي صيفي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر علمي صيفي/مخيم علمي صيفي الجاي');

// 7) Facts آخر مبلغ اتدفعلي منها بالظبط كان إمتى /
// آخر دفع منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتدفعلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر دفع منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدفعلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر دفع منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدفعلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر دفع منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتدفعلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتدفعلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتدفعلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R96)
    ['آخر مبلغ اتسددلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسديد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتدفعلي منها بالظبط/دفع منها يا بودي');

// 8) Compound minutes واحدة وتسعة وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وتسعة وأربعين ظهراً', '13:49', []],
    ['حصة لجودي محمود بكرة واحدة وتسعة وأربعين ظهراً', '13:49', []],
    ['حصة ليها بكرة واحدة وتسعة وأربعين ظهراً', '13:49', hF],
    ['ضيف حصة ليها بكرة واحدة وتسعة وأربعين ظهراً', '13:49', hF],
    ['حصة لجودي محمود بكرة سبعة وتسعة وأربعين بالليل', '19:49', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وتسعة وأربعين بالليل', '19:49', []],
    ['حصة ليها بكرة سبعة وتسعة وأربعين بالليل', '19:49', hF],
    ['حصة لجودي محمود بكرة أربعة وتسعة وأربعين بعد العصر', '16:49', []],
    ['حصة ليها بكرة أربعة وتسعة وأربعين بعد العصر', '16:49', hF],
    ['حصة لجودي محمود بكرة سبعة وتسعة وأربعين المغرب', '19:49', []],
    ['حصة لجودي محمود بكرة سبعة وتسعة وأربعين العشا', '19:49', []],
    ['حصة لجودي محمود بكرة سبعة إلا تسعة وأربعين بالليل', '18:11', []],
    ['حصة ليها بكرة أربعة إلا تسعة وأربعين بعد العصر', '15:11', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وتسع وأربعين ظهراً', '13:49', []],
    ['حصة ليها بكرة سبعة وتسع وأربعين بالليل', '19:49', hF],
    // neighbor (R96 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وتمانية وأربعين ظهراً', '13:48', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وتسعة وأربعين ظهراً/بالليل المركبة');

// 9) Portal familie_access_gesperrt kin / وصول العيلة
// اتقفل نهائيا / familieAccessGesperrt (all four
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
    { familie_access_gesperrt: true },
    { familie_access_gesperrt_at: '2026-12-01' },
    { familieAccessGesperrt: true },
    { familieAccessGesperrtAt: '2026-12-01' },
    { familiezugang_gesperrt: true },
    { familiezugang_gesperrt_at: '2026-12-01' },
    { status: 'familie_access_gesperrt' },
    { status: 'familie_portalzugang_gesperrt' },
    { status: 'familie_portal_access_gesperrt' },
    { status: 'familiezugang_gesperrt' },
    { status: 'familiezugang_blockiert' },
    { status: 'وصول العيلة اتقفل' },
    { status: 'وصول العيلة اتقفل نهائيا' },
    { status: 'وصول_العيلة_اتقفل' },
    { status: 'وصول_العيلة_اتقفل_نهائيا' },
    { status: 'وصول عيلة اتقفل نهائيا' },
    { status: 'وصول_عيلة_اتقفل_نهائيا' },
    // neighbors (already gone before R96)
    { eltern_access_gesperrt: true },
    { eltern_access_gesperrt_at: '2026-12-01' },
    { elternzugang_gesperrt: true },
    { elternzugang_gesperrt_at: '2026-12-01' },
    { elternAccessGesperrt: true },
    { elternAccessGesperrtAt: '2026-12-01' },
    { status: 'eltern_access_gesperrt' },
    { status: 'elternzugang_gesperrt' },
    { status: 'وصول الأهل اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ familie_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familie_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ familieAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familieAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ familiezugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familiezugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول العيلة اتقفل نهائيا');
console.log('review23Round97Boody20261221: all passed');
