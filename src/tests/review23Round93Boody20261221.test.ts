/**
 * Review23 ROUND93 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-92. Fresh probing: شاركوا/حضروا
 * في التحدي المدرسي/المنافسة الرياضية ما عدا X +
 * محدش شارك غير + negations; جابت 8 أسهم/سهم 9 kin
 * + حصة تسعة سهم عشرة + subject forms; وقف الأعمال
 * كلها/إيقاف التنفيذ كله before/after قبضت منها 650
 * جنيه + من فضلك medial; هي سلمت/قدمت الأنشطة
 * الفنية كلها النهاردة يا بودي + triple suffix;
 * جابت في هندسة النظم/اللغة البنغالية الحديثة kin/
 * علم البراكين 9 not payment; عندها تحدي مدرسي/
 * منافسة رياضية الجاي exempt; آخر مبلغ انبعتلي منها
 * بالظبط كان إمتى/آخر انبعاث منها يا بودي كان إمتى;
 * ضيف حصة واحدة وخمسة وأربعين ظهراً/بالليل/بعد
 * العصر/المغرب/العشا compound; portal
 * family_access_gesperrt kin/وصول الأسرة اتقفل
 * نهائيا variants/familienzugang_gesperrt kin, all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round93Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا التحدي المدرسي/المنافسة
// الرياضية = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في التحدي المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في التحدي المدرسي ما عدا عمر إيهاب',
    'شاركوا في تحدي مدرسي ما عدا عمر إيهاب',
    'شاركوا في المنافسة الرياضية ما عدا عمر إيهاب',
    'شاركوا في منافسة رياضية ما عدا عمر إيهاب',
    'حضروا التحدي المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا التحدي المدرسي ما عدا عمر إيهاب',
    'حضروا المنافسة الرياضية ما عدا عمر إيهاب',
    'كلهم حضروا المنافسة الرياضية ما عدا عمر إيهاب',
    // neighbors (R92)
    'شاركوا في الماراثون المدرسي ما عدا عمر إيهاب',
    'حضروا السباق المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في التحدي المدرسي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المنافسة الرياضية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في التحدي المدرسي غير عمر إيهاب',
    'ما حدش شارك في تحدي مدرسي غير عمر إيهاب',
    'محدش شارك في المنافسة الرياضية غير عمر إيهاب',
    'كلهم ما شاركوش في التحدي المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش التحدي المدرسي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المنافسة الرياضية ما عدا عمر إيهاب',
    'كلهم ما حضروش المنافسة الرياضية ما عدا عمر إيهاب',
    'محدش حضر التحدي المدرسي غير عمر إيهاب',
    'محدش حضر المنافسة الرياضية غير عمر إيهاب',
    // neighbor (R92)
    'محدش شارك في الماراثون المدرسي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الفنية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الفنية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الفنية غير عمر إيهاب',
    'محدش قدم الأنشطة الفنية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في التحدي المدرسي/المنافسة الرياضية');

// 2) Corrections أسهم/سهم/سهمين (first wins),
// حصة تسعة سهم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أسهم 9', 'جودي محمود جابت 8 سهم 9',
    'جودي محمود جابت 8 سهمين 9',
    'جودي محمود جابت ثمانية سهم تسعة',
    'جودي محمود جابت ثمانية أسهم تسعة',
    'جودي محمود جابت في هندسة النظم 8 سهم 9',
    'جودي محمود جابت 8 سهم 9 في هندسة النظم',
    'جودي محمود جابت في اللغة البنغالية الحديثة 8 أسهم 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سهم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أسهم عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة سهم عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سهم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سهم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 أسهم 9', 'جودي محمود جابت 8 سهم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R92)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 نقاط 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة نقطة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أسهم/سهم/حصة تسعة سهم عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// before/after قبضت منها 650 جنيه + من فضلك medial
// (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 650 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 650 جنيه إيقاف التنفيذ كله', hF],
    ['وقف الأعمال كلها بعد قبضت منها 650 جنيه', hF],
    ['إيقاف التنفيذ كله بعد قبضت منها 650 جنيه', hF],
    ['وقف الأعمال كلها قبضت منها 650 جنيه', hF],
    ['قبضت منها 650 جنيه من فضلك وقف الأعمال كلها', hF],
    ['من فضلك وقف الأعمال كلها قبضت منها 650 جنيه', hF],
    ['وقف الأعمال كلها من فضلك قبضت منها 650 جنيه', hF],
    ['جودي محمود قبضت منها 650 جنيه من فضلك وقف الأعمال كلها', []],
    ['دفعت جودي محمود 650 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت من جودي محمود 650 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منه 650 جنيه وقف الأعمال كلها', hM],
    ['دفع عمر إيهاب 650 جنيه وقف الأعمال كلها', []],
    ['وقف الأعمال كلها', []],
    ['إيقاف التنفيذ كله', []],
    ['امسح جودي محمود وقف الأعمال كلها', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها 650');

// 4) Pronouns سلمت/قدمت الأنشطة الفنية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الفنية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الفنية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الفنية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الفنية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الفنية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الفنية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الفنية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الفنية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الفنية كلها النهاردة خلاص يا بودي',
    // neighbors (R92)
    'هي سلمت الأنشطة الرياضية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الرياضية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الفنية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الفنية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الفنية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الفنية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة النظم', 'هندسة النظم الحديثة',
    'اللغة البنغالية الحديثة', 'اللغة البنغالية', 'البنغالية', 'النظم',
    'علم البراكين', 'علم البراكين الحديث', 'البراكين']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة النظم 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البنغالية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم البراكين تسعة')), grade('l5', 's1', 9));
  // neighbor (R92)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المواد 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة النظم/اللغة البنغالية الحديثة/علم البراكين');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها تحدي مدرسي الجاي', hF, 'lf1'],
    ['هي عندها منافسة رياضية الجاي', hF, 'lf1'],
    ['هي عندها تحدي مدرسي الجاية', hF, 'lf1'],
    ['هي عندها منافسة رياضية الجاية', hF, 'lf1'],
    ['هي عندها التحدي المدرسي الجاي', hF, 'lf1'],
    ['هي عندها المنافسة الرياضية الجاي', hF, 'lf1'],
    ['هي عندها تحدي مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها منافسة رياضية الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها منافسة رياضية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده تحدي مدرسي الجاي', [], 'lof'],
    ['هي عندها تحدي الجاي', hF, 'lf1'],
    ['هي عندها منافسة الجاي', hF, 'lf1'],
    // neighbors (R92)
    ['هي عندها ماراثون مدرسي الجاي', hF, 'lf1'],
    ['هي عندها سباق مدرسي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها منافسة رياضية بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي تحدي مدرسي/منافسة رياضية الجاي');

// 7) Facts آخر مبلغ انبعتلي منها بالظبط كان إمتى /
// آخر انبعاث منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ انبعتلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر انبعاث منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ انبعتلي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر انبعاث منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ انبعتلي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر انبعاث منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ انبعتلي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ انبعتلي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ انبعتلي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R92)
    ['آخر مبلغ جالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مجيء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ انبعتلي منها بالظبط/انبعاث منها يا بودي');

// 8) Compound minutes واحدة وخمسة وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وخمسة وأربعين ظهراً', '13:45', []],
    ['حصة لجودي محمود بكرة واحدة وخمسة وأربعين ظهراً', '13:45', []],
    ['حصة ليها بكرة واحدة وخمسة وأربعين ظهراً', '13:45', hF],
    ['ضيف حصة ليها بكرة واحدة وخمسة وأربعين ظهراً', '13:45', hF],
    ['حصة لجودي محمود بكرة سبعة وخمسة وأربعين بالليل', '19:45', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وخمسة وأربعين بالليل', '19:45', []],
    ['حصة ليها بكرة سبعة وخمسة وأربعين بالليل', '19:45', hF],
    ['حصة لجودي محمود بكرة أربعة وخمسة وأربعين بعد العصر', '16:45', []],
    ['حصة ليها بكرة أربعة وخمسة وأربعين بعد العصر', '16:45', hF],
    ['حصة لجودي محمود بكرة سبعة وخمسة وأربعين المغرب', '19:45', []],
    ['حصة لجودي محمود بكرة سبعة وخمسة وأربعين العشا', '19:45', []],
    ['حصة لجودي محمود بكرة سبعة إلا خمسة وأربعين بالليل', '18:15', []],
    ['حصة ليها بكرة أربعة إلا خمسة وأربعين بعد العصر', '15:15', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وخمس وأربعين ظهراً', '13:45', []],
    ['حصة ليها بكرة سبعة وخمس وأربعين بالليل', '19:45', hF],
    // neighbor (R92 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وأربعة وأربعين ظهراً', '13:44', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وخمسة وأربعين ظهراً/بالليل المركبة');

// 9) Portal family_access_gesperrt kin / وصول الأسرة
// اتقفل نهائيا / familienzugang_gesperrt (all four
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
    { family_access_gesperrt: true },
    { family_access_gesperrt_at: '2026-12-01' },
    { familienzugang_gesperrt: true },
    { familienzugang_gesperrt_at: '2026-12-01' },
    { familyAccessGesperrt: true },
    { familyAccessGesperrtAt: '2026-12-01' },
    { status: 'family_access_gesperrt' },
    { status: 'families_access_gesperrt' },
    { status: 'family_portal_access_gesperrt' },
    { status: 'familienzugang_gesperrt' },
    { status: 'familienzugang_blockiert' },
    { status: 'وصول الأسرة اتقفل' },
    { status: 'وصول الأسرة اتقفل نهائيا' },
    { status: 'وصول_الأسرة_اتقفل' },
    { status: 'وصول_الأسرة_اتقفل_نهائيا' },
    { status: 'وصول أسرة اتقفل نهائيا' },
    { status: 'وصول_أسرة_اتقفل_نهائيا' },
    // neighbors (already gone before R93)
    { familyAccessBlocked: true },
    { familyAccessBlockedAt: '2026-12-01' },
    { familienAccessBlocked: true },
    { familienAccessBlockedAt: '2026-12-01' },
    { status: 'family_access_blocked' },
    { status: 'family_portal_access_blocked' },
    { status: 'student_access_gesperrt' },
    { status: 'وصول الطالب اتقفل نهائيا' },
    { status: 'schuelerzugang_gesperrt' },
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
  assert.equal(isPortalStudentGoneRecord({ family_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ family_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ familienzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familienzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الأسرة اتقفل نهائيا');
console.log('review23Round93Boody20261221: all passed');
