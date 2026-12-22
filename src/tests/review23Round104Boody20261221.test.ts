/**
 * Review23 ROUND104 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-103. Fresh probing: شاركوا/حضروا
 * في المعسكر الموسيقي الشتوي/المخيم الموسيقي الشتوي ما عدا X +
 * محدش شارك غير + negations + الأنشطة الفنية/العلمية ما عدا;
 * جابت 8 خناجر/خنجر/خنجرين 9 kin
 * + حصة تسعة خنجر عشرة + subject forms; وقف الأعمال من أولها لآخرها/
 * إيقاف التنفيذ من أوله لآخره + بالتمام والكمال before/after قبضت منها 1200
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * العلمية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الصوتيات/اللغة الجورجية الحديثة kin/
 * علم الحشرات 9 not payment; عندها معسكر موسيقي شتوي/
 * مخيم موسيقي شتوي الجاي exempt; آخر مبلغ اتخصملي منها
 * بالظبط كان إمتى/آخر خصم منها يا بودي كان إمتى;
 * ضيف حصة ستاشر/ستاش/سطاشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (all NULL;
 * خمستاشر 03:50 kin neighbor);
 * portal hausmeister_access_gesperrt kin/وصول المشرف
 * اتقفل نهائيا variants/hausmeisterAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round104Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الموسيقي الشتوي/
// المخيم الموسيقي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الموسيقي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الموسيقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر موسيقي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الموسيقي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم موسيقي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الموسيقي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الموسيقي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الموسيقي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الموسيقي الشتوي ما عدا عمر إيهاب',
    // neighbors (R103)
    'شاركوا في المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الفني الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الفني الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الموسيقي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الموسيقي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الموسيقي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر موسيقي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الموسيقي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الموسيقي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الموسيقي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الموسيقي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الموسيقي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الموسيقي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الموسيقي الشتوي غير عمر إيهاب',
    // neighbor (R103)
    'محدش شارك في المعسكر الفني الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الفنية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الفنية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة العلمية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة العلمية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الفنية غير عمر إيهاب',
    'محدش قدم الأنشطة الفنية غير عمر إيهاب',
    'محدش سلم الأنشطة العلمية غير عمر إيهاب',
    'محدش قدم الأنشطة العلمية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الموسيقي الشتوي/المخيم الموسيقي الشتوي');

// 2) Corrections خناجر/خنجر/خنجرين (first wins),
// حصة تسعة خنجر عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 خناجر 9', 'جودي محمود جابت 8 خنجر 9',
    'جودي محمود جابت 8 خنجرين 9',
    'جودي محمود جابت ثمانية خنجر تسعة',
    'جودي محمود جابت ثمانية خناجر تسعة',
    'جودي محمود جابت في هندسة الصوتيات 8 خنجر 9',
    'جودي محمود جابت 8 خنجر 9 في هندسة الصوتيات',
    'جودي محمود جابت في اللغة الجورجية الحديثة 8 خناجر 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة خنجر عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة خناجر عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة خنجر عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خنجر عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة خنجر اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خنجر ستاشر بالليل')),
    add('2026-12-19', '04:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خنجر ستاشر ظهراً')),
    add('2026-12-19', '16:00'));
  for (const q of ['جودي محمود جابت 8 خناجر 9', 'جودي محمود جابت 8 خنجر 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R103)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سهام 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok خناجر/خنجر/حصة تسعة خنجر عشرة');

// 3) Stop وقف الأعمال من أولها لآخرها/إيقاف التنفيذ من أوله لآخره
// + بالتمام والكمال before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال من أولها لآخرها', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ من أوله لآخره', hF],
    ['وقف الأعمال من أولها لآخرها بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ من أوله لآخره بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من أولها لآخرها قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال من أولها لآخرها', hF],
    ['من فضلك وقف الأعمال من أولها لآخرها قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من أولها لآخرها من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال من أولها لآخرها', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ من أوله لآخره', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ من أوله لآخره', []],
    ['قبضت منه 1200 جنيه وقف الأعمال من أولها لآخرها', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال من أولها لآخرها', []],
    ['وقف الأعمال من أولها لآخرها', []],
    ['إيقاف التنفيذ من أوله لآخره', []],
    ['قبضت منها 1200 جنيه وقف الأعمال بالتمام والكمال', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ بالتمام والكمال', hF],
    ['وقف الأعمال بالتمام والكمال قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ بالتمام والكمال من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال بالتمام والكمال', []],
    ['إيقاف التنفيذ بالتمام والكمال', []],
    ['امسح جودي محمود وقف الأعمال من أولها لآخرها', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ من أوله لآخره', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال من أولها لآخرها', hF],
    ['وقف الأعمال من أولها لآخرها قبضت منها 1200 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال من أولها لآخرها/إيقاف التنفيذ من أوله لآخره قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة العلمية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة العلمية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة العلمية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة العلمية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة العلمية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة العلمية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة العلمية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة العلمية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة العلمية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة العلمية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الفنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الفنية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الفنية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الفنية كلها النهاردة يا بودي خلاص',
    // neighbors (R103)
    'هي سلمت الأنشطة العلمية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة العلمية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة العلمية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة العلمية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة العلمية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الفنية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الفنية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة العلمية/الفنية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الصوتيات', 'هندسة الصوتيات الحديثة',
    'اللغة الجورجية الحديثة', 'اللغة الجورجية', 'الجورجية', 'الصوتيات',
    'علم الحشرات', 'علم الحشرات الحديث', 'الحشرات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الصوتيات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الجورجية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الحشرات تسعة')), grade('l5', 's1', 9));
  // neighbor (R103)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإضاءة 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الصوتيات/اللغة الجورجية الحديثة/علم الحشرات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر موسيقي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم موسيقي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر موسيقي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم موسيقي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الموسيقي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الموسيقي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر موسيقي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم موسيقي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم موسيقي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر موسيقي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R103)
    ['هي عندها معسكر فني شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم فني شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم موسيقي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر موسيقي شتوي/مخيم موسيقي شتوي الجاي');

// 7) Facts آخر مبلغ اتخصملي منها بالظبط كان إمتى /
// آخر خصم منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتخصملي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر خصم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخصملي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر خصم منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتخصملي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر خصم منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتخصملي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتخصملي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتخصملي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتقيدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قيد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R103)
    ['آخر مبلغ اتموللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تمويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتخصملي منها بالظبط/خصم منها يا بودي');

// 8) Compound ستاشر/ستاش/سطاشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 04:50, إلا خمسين
// بالليل 03:10; ظهراً 16:50; خمستاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة ستاشر وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة ستاشر وخمسين بالليل', '04:50', []],
    ['حصة ليها بكرة ستاشر وخمسين بالليل', '04:50', hF],
    ['ضيف حصة ليها بكرة ستاشر وخمسين بالليل', '04:50', hF],
    ['حصة لجودي محمود بكرة ستاشر وخمسين الصبح', '04:50', []],
    ['ضيف حصة لجودي محمود بكرة ستاشر وخمسين الصبح', '04:50', []],
    ['حصة ليها بكرة ستاشر وخمسين الصبح', '04:50', hF],
    ['حصة لجودي محمود بكرة ستاشر وخمسين المغرب', '04:50', []],
    ['حصة لجودي محمود بكرة ستاشر وخمسين العشا', '04:50', []],
    ['حصة ليها بكرة ستاشر وخمسين المغرب', '04:50', hF],
    ['حصة لجودي محمود بكرة ستاشر إلا خمسين بالليل', '03:10', []],
    ['حصة ليها بكرة ستاشر إلا خمسين بالليل', '03:10', hF],
    ['حصة لجودي محمود بكرة الساعة ستاشر وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة ستاش وخمسين بالليل', '04:50', []],
    ['ضيف حصة لجودي محمود بكرة ستاش وخمسين الصبح', '04:50', []],
    ['حصة ليها بكرة سطاشر وخمسين بالليل', '04:50', hF],
    ['حصة لجودي محمود بكرة سطاشر وخمسين المغرب', '04:50', []],
    ['حصة لجودي محمود بكرة ستاش إلا خمسين بالليل', '03:10', []],
    ['حصة لجودي محمود بكرة ستاشر وخمسين ظهراً', '16:50', []],
    ['حصة ليها بكرة ستاشر وخمسين ظهراً', '16:50', hF],
    // neighbors (خمستاشر R102 compound)
    ['حصة لجودي محمود بكرة خمستاشر وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين الصبح', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين ظهراً', '15:50', []],
    ['حصة ليها بكرة خمستاشر وخمسين بالليل', '03:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة ستاشر/ستاش/سطاشر وخمسين بالليل/الصبح المركبة');

// 9) Portal hausmeister_access_gesperrt kin / وصول المشرف
// اتقفل نهائيا / hausmeisterAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// sekretaer_access_gesperrt/sekretaerzugang_gesperrt/
// وصول السكرتير اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { hausmeister_access_gesperrt: true },
    { hausmeister_access_gesperrt_at: '2026-12-01' },
    { hausmeisterAccessGesperrt: true },
    { hausmeisterAccessGesperrtAt: '2026-12-01' },
    { hausmeisterzugang_gesperrt: true },
    { hausmeisterzugang_gesperrt_at: '2026-12-01' },
    { status: 'hausmeister_access_gesperrt' },
    { status: 'hausmeister_portalzugang_gesperrt' },
    { status: 'hausmeister_portal_access_gesperrt' },
    { status: 'hausmeisterzugang_gesperrt' },
    { status: 'hausmeisterzugang_blockiert' },
    { status: 'وصول المشرف اتقفل' },
    { status: 'وصول المشرف اتقفل نهائيا' },
    { status: 'وصول_المشرف_اتقفل' },
    { status: 'وصول_المشرف_اتقفل_نهائيا' },
    { status: 'وصول مشرف اتقفل نهائيا' },
    { status: 'وصول_مشرف_اتقفل_نهائيا' },
    // neighbors (already gone before R103)
    { sekretaer_access_gesperrt: true },
    { sekretaer_access_gesperrt_at: '2026-12-01' },
    { sekretaerzugang_gesperrt: true },
    { sekretaerzugang_gesperrt_at: '2026-12-01' },
    { sekretaerAccessGesperrt: true },
    { sekretaerAccessGesperrtAt: '2026-12-01' },
    { status: 'sekretaer_access_gesperrt' },
    { status: 'sekretaerzugang_gesperrt' },
    { status: 'وصول السكرتير اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ hausmeister_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ hausmeister_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ hausmeisterAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ hausmeisterAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ hausmeisterzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ hausmeisterzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول المشرف اتقفل نهائيا');
console.log('review23Round104Boody20261221: all passed');
