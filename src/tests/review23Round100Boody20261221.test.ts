/**
 * Review23 ROUND100 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-99. Fresh probing: شاركوا/حضروا
 * في المعسكر الرياضي الشتوي/المخيم الرياضي الشتوي ما عدا X +
 * محدش شارك غير + negations + الأنشطة البدنية ما عدا;
 * جابت 8 تيجان/تاج/تاجين 9 kin
 * + حصة تسعة تاج عشرة + subject forms; وقف الأعمال بكاملها/
 * إيقاف التنفيذ بكامله before/after قبضت منها 1000
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * البدنية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الموانئ/اللغة الخميرية الحديثة kin/
 * علم البراكين 9 not payment; عندها معسكر رياضي شتوي/
 * مخيم رياضي شتوي الجاي exempt; آخر مبلغ اتبعتلي منها
 * بالظبط كان إمتى/آخر بعثة منها يا بودي كان إمتى;
 * ضيف حصة اتناشر/اتناش/اثناشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (اتناشر وخمسين بالليل was
 * 12:50, اتناش NULL; حداشر 23:50 kin neighbor);
 * portal lehrer_access_gesperrt kin/وصول المدرس
 * اتقفل نهائيا variants/lehrerAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round100Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الرياضي الشتوي/
// المخيم الرياضي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر رياضي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الرياضي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم رياضي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الرياضي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الرياضي الشتوي ما عدا عمر إيهاب',
    // neighbors (R99)
    'شاركوا في المعسكر الموسيقي الصيفي ما عدا عمر إيهاب',
    'شاركوا في المخيم الموسيقي الصيفي ما عدا عمر إيهاب',
    'حضروا المعسكر الموسيقي الصيفي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الرياضي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الرياضي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الرياضي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر رياضي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الرياضي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الرياضي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الرياضي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الرياضي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الرياضي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الرياضي الشتوي غير عمر إيهاب',
    // neighbor (R99)
    'محدش شارك في المعسكر الموسيقي الصيفي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة البدنية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة البدنية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة البدنية غير عمر إيهاب',
    'محدش قدم الأنشطة البدنية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الرياضي الشتوي/المخيم الرياضي الشتوي');

// 2) Corrections تيجان/تاج/تاجين (first wins),
// حصة تسعة تاج عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تيجان 9', 'جودي محمود جابت 8 تاج 9',
    'جودي محمود جابت 8 تاجين 9',
    'جودي محمود جابت ثمانية تاج تسعة',
    'جودي محمود جابت ثمانية تيجان تسعة',
    'جودي محمود جابت في هندسة الموانئ 8 تاج 9',
    'جودي محمود جابت 8 تاج 9 في هندسة الموانئ',
    'جودي محمود جابت في اللغة الخميرية الحديثة 8 تيجان 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تاج عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تيجان عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تاج عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تاج عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تاج اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تيجان 9', 'جودي محمود جابت 8 تاج 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R99)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دروع 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة درع عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تيجان/تاج/حصة تسعة تاج عشرة');

// 3) Stop وقف الأعمال بكاملها/إيقاف التنفيذ بكامله
// before/after قبضت منها 1000 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1000 جنيه وقف الأعمال بكاملها', hF],
    ['قبضت منها 1000 جنيه إيقاف التنفيذ بكامله', hF],
    ['وقف الأعمال بكاملها بعد قبضت منها 1000 جنيه', hF],
    ['إيقاف التنفيذ بكامله بعد قبضت منها 1000 جنيه', hF],
    ['وقف الأعمال بكاملها قبضت منها 1000 جنيه', hF],
    ['قبضت منها 1000 جنيه من فضلك وقف الأعمال بكاملها', hF],
    ['من فضلك وقف الأعمال بكاملها قبضت منها 1000 جنيه', hF],
    ['وقف الأعمال بكاملها من فضلك قبضت منها 1000 جنيه', hF],
    ['جودي محمود قبضت منها 1000 جنيه من فضلك وقف الأعمال بكاملها', []],
    ['دفعت جودي محمود 1000 جنيه من فضلك إيقاف التنفيذ بكامله', []],
    ['قبضت من جودي محمود 1000 جنيه من فضلك إيقاف التنفيذ بكامله', []],
    ['قبضت منه 1000 جنيه وقف الأعمال بكاملها', hM],
    ['دفع عمر إيهاب 1000 جنيه وقف الأعمال بكاملها', []],
    ['وقف الأعمال بكاملها', []],
    ['إيقاف التنفيذ بكامله', []],
    ['قبضت منها 1000 جنيه وقف الأعمال جمعاء', hF],
    ['قبضت منها 1000 جنيه إيقاف التنفيذ أجمع', hF],
    ['وقف الأعمال جمعاء قبضت منها 1000 جنيه', hF],
    ['إيقاف التنفيذ أجمع من فضلك قبضت منها 1000 جنيه', hF],
    ['وقف الأعمال جمعاء', []],
    ['إيقاف التنفيذ أجمع', []],
    ['امسح جودي محمود وقف الأعمال بكاملها', []],
    ['قبضت منها 1000 جنيه وقف التنفيذ بكامله', hF],
    ['قبضت منها 1000 جنيه إيقاف الأعمال بكاملها', hF],
    ['وقف الأعمال بكاملها قبضت منها 1000 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال بكاملها/إيقاف التنفيذ بكامله قبضت منها 1000');

// 4) Pronouns سلمت/قدمت الأنشطة البدنية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة البدنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة البدنية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة البدنية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة البدنية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة البدنية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة البدنية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة البدنية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة البدنية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة البدنية كلها النهاردة خلاص يا بودي',
    // neighbors (R99)
    'هي سلمت الأنشطة البدنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة البدنية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة البدنية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة البدنية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة البدنية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة البدنية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الموانئ', 'هندسة الموانئ الحديثة',
    'اللغة الخميرية الحديثة', 'اللغة الخميرية', 'الخميرية', 'الموانئ',
    'علم البراكين', 'علم البراكين الحديث', 'البراكين']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الموانئ 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الخميرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم البراكين تسعة')), grade('l5', 's1', 9));
  // neighbor (R99)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الطرق 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الموانئ/اللغة الخميرية الحديثة/علم البراكين');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر رياضي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم رياضي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر رياضي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم رياضي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الرياضي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الرياضي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر رياضي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم رياضي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم رياضي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر رياضي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R99)
    ['هي عندها معسكر موسيقي صيفي الجاي', hF, 'lf1'],
    ['هي عندها مخيم موسيقي صيفي الجاي', hF, 'lf1'],
    ['هي عندها معسكر صيفي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم رياضي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر رياضي شتوي/مخيم رياضي شتوي الجاي');

// 7) Facts آخر مبلغ اتبعتلي منها بالظبط كان إمتى /
// آخر بعثة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتبعتلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتبعتلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر بعثة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتبعتلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتبعتلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتبعتلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتبعتلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اترسللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إرسال منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R99)
    ['آخر مبلغ اتنقللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتبعتلي منها بالظبط/بعثة منها يا بودي');

// 8) Compound اتناشر/اتناش/اثناشر/اتنعشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (اتناش/
// اثناشر were NULL/clarify; اتناشر وخمسين بالليل was
// 12:50 and إلا خمسين بالليل 11:10; حداشر 23:50 kin
// neighbor already correct).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتناش وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اتناش وخمسين بالليل', '00:50', []],
    ['حصة ليها بكرة اتناش وخمسين بالليل', '00:50', hF],
    ['ضيف حصة ليها بكرة اتناش وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة اتناش وخمسين الصبح', '00:50', []],
    ['ضيف حصة لجودي محمود بكرة اتناش وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة اتناش وخمسين الصبح', '00:50', hF],
    ['حصة لجودي محمود بكرة اتناش وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة اتناش وخمسين العشا', '00:50', []],
    ['حصة ليها بكرة اتناش وخمسين المغرب', '00:50', hF],
    ['حصة لجودي محمود بكرة اتناش إلا خمسين بالليل', '23:10', []],
    ['حصة ليها بكرة اتناش إلا خمسين بالليل', '23:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتناش وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اثناشر وخمسين بالليل', '00:50', []],
    ['ضيف حصة لجودي محمود بكرة اثناشر وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة اتنعشر وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة اتنعشر وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة اثناشر إلا خمسين بالليل', '23:10', []],
    ['حصة لجودي محمود بكرة اتناشر وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اتناشر وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة اتناشر وخمسين العشا', '00:50', []],
    ['حصة لجودي محمود بكرة اتناشر إلا خمسين بالليل', '23:10', []],
    ['حصة ليها بكرة اتناشر وخمسين بالليل', '00:50', hF],
    // neighbors (اتناشر الصبح/ظهراً + حداشر R99 compound)
    ['حصة لجودي محمود بكرة اتناشر وخمسين الصبح', '00:50', []],
    ['حصة لجودي محمود بكرة اتناشر وخمسين ظهراً', '12:50', []],
    ['حصة لجودي محمود بكرة حداشر وخمسين بالليل', '23:50', []],
    ['حصة لجودي محمود بكرة حداشر وخمسين الصبح', '11:50', []],
    ['حصة ليها بكرة حداشر وخمسين الصبح', '11:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة اتناشر/اتناش/اثناشر وخمسين بالليل/الصبح المركبة');

// 9) Portal lehrer_access_gesperrt kin / وصول المدرس
// اتقفل نهائيا / lehrerAccessGesperrt (all four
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
    { lehrer_access_gesperrt: true },
    { lehrer_access_gesperrt_at: '2026-12-01' },
    { lehrerAccessGesperrt: true },
    { lehrerAccessGesperrtAt: '2026-12-01' },
    { lehrerzugang_gesperrt: true },
    { lehrerzugang_gesperrt_at: '2026-12-01' },
    { status: 'lehrer_access_gesperrt' },
    { status: 'lehrer_portalzugang_gesperrt' },
    { status: 'lehrer_portal_access_gesperrt' },
    { status: 'lehrerzugang_gesperrt' },
    { status: 'lehrerzugang_blockiert' },
    { status: 'وصول المدرس اتقفل' },
    { status: 'وصول المدرس اتقفل نهائيا' },
    { status: 'وصول_المدرس_اتقفل' },
    { status: 'وصول_المدرس_اتقفل_نهائيا' },
    { status: 'وصول مدرس اتقفل نهائيا' },
    { status: 'وصول_مدرس_اتقفل_نهائيا' },
    // neighbors (already gone before R99)
    { schueler_access_gesperrt: true },
    { schueler_access_gesperrt_at: '2026-12-01' },
    { schuelerzugang_gesperrt: true },
    { schuelerzugang_gesperrt_at: '2026-12-01' },
    { schuelerAccessGesperrt: true },
    { schuelerAccessGesperrtAt: '2026-12-01' },
    { status: 'schueler_access_gesperrt' },
    { status: 'schuelerzugang_gesperrt' },
    { status: 'وصول الطالب اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ lehrer_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ lehrer_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ lehrerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ lehrerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ lehrerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ lehrerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول المدرس اتقفل نهائيا');
console.log('review23Round100Boody20261221: all passed');
