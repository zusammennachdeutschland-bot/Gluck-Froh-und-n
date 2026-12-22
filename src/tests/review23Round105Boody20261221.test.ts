/**
 * Review23 ROUND105 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-104. Fresh probing: شاركوا/حضروا
 * في المعسكر البيئي الشتوي/المخيم البيئي الشتوي ما عدا X +
 * محدش شارك غير + negations + الأنشطة البيئية ما عدا;
 * جابت 8 أعلام/علم/علمين 9 kin
 * + حصة تسعة علم عشرة + subject forms; وقف الأعمال من الباب للمحراب/
 * إيقاف التنفيذ من الباب للمحراب + جملة واحدة before/after قبضت منها 1200
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * البيئية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة الروبوتات/اللغة الكازاخية الحديثة kin/
 * علم الطيور 9 not payment; عندها معسكر بيئي شتوي/
 * مخيم بيئي شتوي الجاي exempt; آخر مبلغ اتقطعلي منها
 * بالظبط كان إمتى/آخر قطع منها يا بودي كان إمتى;
 * ضيف حصة سبعتاشر/سبعتاش/سبعطاشر وخمسين بالليل/الصبح/
 * المغرب/العشا compound (all NULL;
 * خمستاشر 03:50 kin neighbor);
 * portal pfoertner_access_gesperrt kin/وصول البواب
 * اتقفل نهائيا variants/pfoertnerAccessGesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round105Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر البيئي الشتوي/
// المخيم البيئي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر البيئي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر البيئي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر بيئي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم البيئي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم بيئي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر البيئي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر البيئي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم البيئي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم البيئي الشتوي ما عدا عمر إيهاب',
    // neighbors (R104/R103)
    'شاركوا في المعسكر الفني الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الفني الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الفني الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر البيئي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم البيئي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر البيئي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر بيئي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم البيئي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر البيئي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر البيئي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم البيئي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم البيئي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر البيئي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم البيئي الشتوي غير عمر إيهاب',
    // neighbor (R104/R103)
    'محدش شارك في المعسكر الفني الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة البيئية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة البيئية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة البيئية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة البيئية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة البيئية غير عمر إيهاب',
    'محدش قدم الأنشطة البيئية غير عمر إيهاب',
    'محدش سلم الأنشطة البيئية غير عمر إيهاب',
    'محدش قدم الأنشطة البيئية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر البيئي الشتوي/المخيم البيئي الشتوي');

// 2) Corrections أعلام/علم/علمين (first wins),
// حصة تسعة علم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أعلام 9', 'جودي محمود جابت 8 علم 9',
    'جودي محمود جابت 8 علمين 9',
    'جودي محمود جابت ثمانية علم تسعة',
    'جودي محمود جابت ثمانية أعلام تسعة',
    'جودي محمود جابت في هندسة الروبوتات 8 علم 9',
    'جودي محمود جابت 8 علم 9 في هندسة الروبوتات',
    'جودي محمود جابت في اللغة الكازاخية الحديثة 8 أعلام 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة علم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أعلام عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة علم عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة علم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة علم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة علم سبعتاشر بالليل')),
    add('2026-12-19', '05:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة علم سبعتاشر ظهراً')),
    add('2026-12-19', '17:00'));
  for (const q of ['جودي محمود جابت 8 أعلام 9', 'جودي محمود جابت 8 علم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R104/R103)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سهام 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أعلام/علم/حصة تسعة علم عشرة');

// 3) Stop وقف الأعمال من الباب للمحراب/إيقاف التنفيذ من الباب للمحراب
// + جملة واحدة before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال من الباب للمحراب', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ من الباب للمحراب', hF],
    ['وقف الأعمال من الباب للمحراب بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ من الباب للمحراب بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من الباب للمحراب قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال من الباب للمحراب', hF],
    ['من فضلك وقف الأعمال من الباب للمحراب قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال من الباب للمحراب من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال من الباب للمحراب', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ من الباب للمحراب', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ من الباب للمحراب', []],
    ['قبضت منه 1200 جنيه وقف الأعمال من الباب للمحراب', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال من الباب للمحراب', []],
    ['وقف الأعمال من الباب للمحراب', []],
    ['إيقاف التنفيذ من الباب للمحراب', []],
    ['قبضت منها 1200 جنيه وقف الأعمال جملة واحدة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ جملة واحدة', hF],
    ['وقف الأعمال جملة واحدة قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ جملة واحدة من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال جملة واحدة', []],
    ['إيقاف التنفيذ جملة واحدة', []],
    ['امسح جودي محمود وقف الأعمال من الباب للمحراب', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ من الباب للمحراب', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال من الباب للمحراب', hF],
    ['وقف الأعمال من الباب للمحراب قبضت منها 1200 جنيه', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال من الباب للمحراب/إيقاف التنفيذ من الباب للمحراب قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة البيئية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة البيئية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة البيئية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة البيئية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة البيئية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة البيئية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة البيئية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة البيئية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة البيئية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة البيئية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة البيئية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة البيئية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة البيئية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة البيئية كلها النهاردة يا بودي خلاص',
    // neighbors (R104/R103)
    'هي سلمت الأنشطة البيئية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة البيئية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة البيئية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة البيئية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة البيئية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة البيئية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة البيئية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة البيئية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الروبوتات', 'هندسة الروبوتات الحديثة',
    'اللغة الكازاخية الحديثة', 'اللغة الكازاخية', 'الكازاخية', 'الروبوتات',
    'علم الطيور', 'علم الطيور الحديث', 'الطيور']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الروبوتات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الكازاخية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطيور تسعة')), grade('l5', 's1', 9));
  // neighbor (R104/R103)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإضاءة 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الروبوتات/اللغة الكازاخية الحديثة/علم الطيور');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر بيئي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم بيئي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر بيئي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم بيئي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر البيئي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم البيئي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر بيئي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم بيئي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم بيئي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر بيئي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R104/R103)
    ['هي عندها معسكر فني شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم فني شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم بيئي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر بيئي شتوي/مخيم بيئي شتوي الجاي');

// 7) Facts آخر مبلغ اتقطعلي منها بالظبط كان إمتى /
// آخر قطع منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتقطعلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قطع منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتقطعلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر قطع منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتقطعلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قطع منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتقطعلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتقطعلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتقطعلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتقيدلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قيد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R104/R103)
    ['آخر مبلغ اتموللي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تمويل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتقطعلي منها بالظبط/قطع منها يا بودي');

// 8) Compound سبعتاشر/سبعتاش/سبعطاشر وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 05:50, إلا خمسين
// بالليل 04:10; ظهراً 17:50; خمستاشر kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة سبعتاشر وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة سبعتاشر وخمسين بالليل', '05:50', []],
    ['حصة ليها بكرة سبعتاشر وخمسين بالليل', '05:50', hF],
    ['ضيف حصة ليها بكرة سبعتاشر وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعتاشر وخمسين الصبح', '05:50', []],
    ['ضيف حصة لجودي محمود بكرة سبعتاشر وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة سبعتاشر وخمسين الصبح', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعتاشر وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة سبعتاشر وخمسين العشا', '05:50', []],
    ['حصة ليها بكرة سبعتاشر وخمسين المغرب', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعتاشر إلا خمسين بالليل', '04:10', []],
    ['حصة ليها بكرة سبعتاشر إلا خمسين بالليل', '04:10', hF],
    ['حصة لجودي محمود بكرة الساعة سبعتاشر وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة سبعتاش وخمسين بالليل', '05:50', []],
    ['ضيف حصة لجودي محمود بكرة سبعتاش وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة سبعطاشر وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعطاشر وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة سبعتاش إلا خمسين بالليل', '04:10', []],
    ['حصة لجودي محمود بكرة سبعتاشر وخمسين ظهراً', '17:50', []],
    ['حصة ليها بكرة سبعتاشر وخمسين ظهراً', '17:50', hF],
    // neighbors (خمستاشر R102 compound)
    ['حصة لجودي محمود بكرة خمستاشر وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين الصبح', '03:50', []],
    ['حصة لجودي محمود بكرة خمستاشر وخمسين ظهراً', '15:50', []],
    ['حصة ليها بكرة خمستاشر وخمسين بالليل', '03:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة سبعتاشر/سبعتاش/سبعطاشر وخمسين بالليل/الصبح المركبة');

// 9) Portal pfoertner_access_gesperrt kin / وصول البواب
// اتقفل نهائيا / pfoertnerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// hausmeister_access_gesperrt/hausmeisterzugang_gesperrt/
// وصول المشرف اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { pfoertner_access_gesperrt: true },
    { pfoertner_access_gesperrt_at: '2026-12-01' },
    { pfoertnerAccessGesperrt: true },
    { pfoertnerAccessGesperrtAt: '2026-12-01' },
    { pfoertnerzugang_gesperrt: true },
    { pfoertnerzugang_gesperrt_at: '2026-12-01' },
    { status: 'pfoertner_access_gesperrt' },
    { status: 'pfoertner_portalzugang_gesperrt' },
    { status: 'pfoertner_portal_access_gesperrt' },
    { status: 'pfoertnerzugang_gesperrt' },
    { status: 'pfoertnerzugang_blockiert' },
    { status: 'وصول البواب اتقفل' },
    { status: 'وصول البواب اتقفل نهائيا' },
    { status: 'وصول_البواب_اتقفل' },
    { status: 'وصول_البواب_اتقفل_نهائيا' },
    { status: 'وصول بواب اتقفل نهائيا' },
    { status: 'وصول_بواب_اتقفل_نهائيا' },
    // neighbors (already gone before R103)
    { hausmeister_access_gesperrt: true },
    { hausmeister_access_gesperrt_at: '2026-12-01' },
    { hausmeisterzugang_gesperrt: true },
    { hausmeisterzugang_gesperrt_at: '2026-12-01' },
    { hausmeisterAccessGesperrt: true },
    { hausmeisterAccessGesperrtAt: '2026-12-01' },
    { status: 'hausmeister_access_gesperrt' },
    { status: 'hausmeisterzugang_gesperrt' },
    { status: 'وصول المشرف اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ pfoertner_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ pfoertner_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ pfoertnerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ pfoertnerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ pfoertnerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ pfoertnerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول البواب اتقفل نهائيا');
console.log('review23Round105Boody20261221: all passed');
