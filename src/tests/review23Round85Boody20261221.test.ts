/**
 * Review23 ROUND85 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-84. Fresh probing: «شاركوا في
 * العرض الفني المدرسي ما عدا X» NULL, «حضروا العرض
 * الفني المدرسي ما عدا X» present (wrong), «محدش
 * شارك في العرض الفني المدرسي غير X» NULL, «ما
 * شاركوش/ما حضروش العرض الفني المدرسي ما عدا X»
 * refusal (شاركوا/حضروا الاحتفال المدرسي + كانت
 * حاضرة already correct); «8 تحديثات/تحديث 9»
 * PAYMENT, «حصة تسعة تحديث عشرة» NULL; وقف الأعمال
 * كلها بعد قبضت منها 250 جنيه / إيقاف التنفيذ كله
 * بعد دفعت X 250 جنيه already refusal, but قبضت
 * منها..وقف الأعمال كلها / دفعت X..إيقاف التنفيذ
 * كله carded payment, من فضلك medial carded; هي
 * سلمت/قدمت الترجمات كلها النهاردة يا بودي already
 * hw, triple suffix النهاردة يا بودي خلاص NULL;
 * جابت في هندسة السفن/اللغة البنغالية/علم النبات 9
 * PAYMENT; عندها عرض فني مدرسي/مهرجان مدرسي الجاي
 * NULL (احتفال الجاي already exempt); آخر مبلغ
 * سددته منها بالظبط كان إمتى / آخر سداد منها يا
 * بودي كان إمتى NULL; ضيف حصة واحدة وستة وثلاثين
 * ظهراً / قبل العشا compound already 13:36/19:36,
 * بالليل/بعد العصر/المغرب/العشا compound NULL/
 * clarify; portal family_portal_access_blocked /
 * وصول بوابة الأسرة اتقفل / familienportalzugang_
 * blockiert resurrected in all four guards
 * (student_access_blocked/parent_access_blocked
 * neighbors already gone).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round85Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا العرض الفني المدرسي/
// الاحتفال المدرسي = absent; محدش شارك/ما شاركوش/
// ما حضروش = present; كانت حاضرة neighbor.
{
  for (const q of ['شاركوا في العرض الفني المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في العرض الفني المدرسي ما عدا عمر إيهاب',
    'شاركوا في عرض فني مدرسي ما عدا عمر إيهاب',
    'شاركوا في المهرجان المدرسي ما عدا عمر إيهاب',
    'شاركوا في مهرجان مدرسي ما عدا عمر إيهاب',
    'حضروا العرض الفني المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا العرض الفني المدرسي ما عدا عمر إيهاب',
    'حضروا المهرجان المدرسي ما عدا عمر إيهاب',
    // neighbors (already absent before R85)
    'شاركوا في الاحتفال المدرسي ما عدا عمر إيهاب',
    'حضروا الاحتفال المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في العرض الفني المدرسي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في العرض الفني المدرسي غير عمر إيهاب',
    'ما حدش شارك في عرض فني مدرسي غير عمر إيهاب',
    'محدش شارك في المهرجان المدرسي غير عمر إيهاب',
    'كلهم ما شاركوش في العرض الفني المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش العرض الفني المدرسي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المهرجان المدرسي ما عدا عمر إيهاب',
    // neighbors (already present before R85)
    'محدش شارك في الاحتفال المدرسي غير عمر إيهاب',
    'كلهم ما حضروش الاحتفال المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الترجمات ما عدا عمر إيهاب',
    'كلهم قدموا الترجمات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الترجمات غير عمر إيهاب',
    'محدش قدم الترجمات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت حاضرة')), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في العرض الفني المدرسي/الاحتفال المدرسي');

// 2) Corrections تحديثات/تحديث (first wins),
// حصة تسعة تحديث عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تحديثات 9', 'جودي محمود جابت 8 تحديث 9',
    'جودي محمود جابت 8 تحديثاً 9',
    'جودي محمود جابت ثمانية تحديث تسعة',
    'جودي محمود جابت ثمانية تحديثات تسعة',
    'جودي محمود جابت في هندسة السفن 8 تحديث 9',
    'جودي محمود جابت 8 تحديث 9 في هندسة السفن'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تحديث عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تحديثات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تحديث عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تحديثاً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تحديث عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تحديث اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تحديثات 9', 'جودي محمود جابت 8 تحديث 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R84)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تطوير 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تطوير عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تحديث تحديثات/تحديث/حصة تسعة تحديث عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله with
// قبضت منها/دفعت X 250 جنيه (trailing pronoun/
// verb-first named/من فضلك medial; leading بعد
// forms already refusal neighbors).
{
  for (const [q, h] of [
    ['قبضت منها 250 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 250 جنيه إيقاف التنفيذ كله', hF],
    ['قبضت منه 250 جنيه وقف الأعمال كلها', hM],
    ['دفعت جودي محمود 250 جنيه وقف الأعمال كلها', []],
    ['دفعت جودي محمود 250 جنيه إيقاف التنفيذ كله', []],
    ['دفع عمر إيهاب 250 جنيه وقف الأعمال كلها', []],
    ['جودي محمود قبضت منها 250 جنيه من فضلك وقف الأعمال كلها', []],
    ['جودي محمود دفعت 250 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منها 250 جنيه من فضلك وقف الأعمال كلها', hF],
    ['قبضت من جودي محمود 250 جنيه من فضلك إيقاف التنفيذ كله', []],
    // neighbors (already refusal before R85)
    ['وقف الأعمال كلها بعد قبضت منها 250 جنيه', hF],
    ['إيقاف التنفيذ كله بعد دفعت جودي محمود 250 جنيه', []],
    ['جودي محمود قبضت منها 250 جنيه وقف الأعمال كلها', []],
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
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها');

// 4) Pronouns سلمت/قدمت الترجمات كلها النهاردة
// يا بودي (triple suffix; plain neighbor).
{
  for (const q of ['هي سلمت الترجمات كلها النهاردة يا بودي خلاص',
    'هي قدمت الترجمات كلها النهاردة خلاص يا بودي',
    'هي سلمت الترجمات كلها في الحصة النهاردة يا بودي',
    'هي قدمت الترجمات كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الترجمات النهاردة يا بودي خلاص',
    'جودي محمود سلمت الترجمات كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الترجمات كلها النهاردة خلاص يا بودي',
    // neighbors (already hw before R85)
    'هي سلمت الترجمات كلها النهاردة يا بودي',
    'هي قدمت الترجمات كلها النهاردة يا بودي',
    'هي سلمت الترجمات كلها النهاردة'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الترجمات كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الترجمات كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الترجمات كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الترجمات كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة السفن', 'هندسة السفن الحديثة',
    'اللغة البنغالية', 'اللغة البنغالية الحديثة', 'البنغالية', 'السفن',
    'علم النبات', 'علم النبات الحديث', 'النبات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة السفن 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البنغالية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R85)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة النسيج 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة السفن/اللغة البنغالية/علم النبات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها عرض فني مدرسي الجاي', hF, 'lf1'],
    ['هي عندها مهرجان مدرسي الجاي', hF, 'lf1'],
    ['هي عندها عرض فني مدرسي الجاية', hF, 'lf1'],
    ['هي عندها مهرجان مدرسي الجاية', hF, 'lf1'],
    ['هي عندها العرض الفني المدرسي الجاي', hF, 'lf1'],
    ['هي عندها المهرجان المدرسي الجاي', hF, 'lf1'],
    ['هي عندها مهرجان الجاي', hF, 'lf1'],
    ['هي عندها عرض فني مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مهرجان مدرسي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مهرجان مدرسي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده عرض فني مدرسي الجاي', [], 'lof'],
    // neighbors (already exempt before R85)
    ['هي عندها احتفال الجاي', hF, 'lf1'],
    ['هي عندها احتفال مدرسي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مهرجان مدرسي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي عرض فني/احتفال/مهرجان مدرسي الجاي');

// 7) Facts آخر مبلغ سددته منها بالظبط كان إمتى /
// آخر سداد منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ سددته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد سددته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر سداد منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ سدده منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ سددته جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر سداد سددته جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (already answered before R85)
    ['آخر مبلغ سددته منها كان إمتى بالظبط؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته منها كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ سددته منها بالظبط/سداد منها يا بودي');

// 8) Compound minutes واحدة وستة وثلاثين ظهراً /
// قبل العشا (already 13:36/19:36 neighbors) +
// بالليل/بعد العصر/المغرب/العشا compound.
{
  const cases: [string, string, any[]][] = [
    ['حصة لجودي محمود بكرة سبعة وستة وثلاثين بالليل', '19:36', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وستة وثلاثين بالليل', '19:36', []],
    ['حصة ليها بكرة سبعة وستة وثلاثين بالليل', '19:36', hF],
    ['حصة لجودي محمود بكرة أربعة وستة وثلاثين بعد العصر', '16:36', []],
    ['حصة ليها بكرة أربعة وستة وثلاثين بعد العصر', '16:36', hF],
    ['حصة لجودي محمود بكرة سبعة وستة وثلاثين المغرب', '19:36', []],
    ['حصة لجودي محمود بكرة سبعة وستة وثلاثين العشا', '19:36', []],
    ['حصة لجودي محمود بكرة سبعة إلا ستة وثلاثين بالليل', '18:24', []],
    ['حصة ليها بكرة أربعة إلا ستة وثلاثين بعد العصر', '15:24', hF],
    // neighbors (already correct before R85)
    ['ضيف حصة لجودي محمود بكرة واحدة وستة وثلاثين ظهراً', '13:36', []],
    ['حصة ليها بكرة واحدة وستة وثلاثين ظهراً', '13:36', hF],
    ['حصة لجودي محمود بكرة سبعة وستة وثلاثين قبل العشا', '19:36', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وستة وثلاثين قبل العشا', '19:36', []],
    ['حصة لجودي محمود بكرة ستة وستة وثلاثين بعد المغرب', '18:36', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وستة وثلاثين ظهراً/قبل العشا المركبة');

// 9) Portal family_portal_access_blocked / وصول
// بوابة الأسرة اتقفل / familienportalzugang_
// blockiert (all four guards; student_access_
// blocked/parent_access_blocked neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'family_portal_access_blocked' },
    { status: 'وصول بوابة الأسرة اتقفل' },
    { status: 'وصول بوابة الأسرة اتقفل نهائيا' },
    { status: 'وصول_بوابة_الأسرة_اتقفل' },
    { status: 'وصول_بوابة_الأسرة_اتقفل_نهائيا' },
    { status: 'familienportalzugang_blockiert' },
    // neighbors (already gone before R85)
    { status: 'student_access_blocked' },
    { status: 'parent_access_blocked' },
    { guardianAccessBlocked: true },
    { guardianAccessBlockedAt: '2026-12-01' },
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
  assert.equal(isPortalStudentGoneRecord({ guardianAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول بوابة الأسرة اتقفل');
console.log('review23Round85Boody20261221: all passed');
