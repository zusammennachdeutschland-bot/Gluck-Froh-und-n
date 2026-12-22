/**
 * Review23 ROUND86 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-85. Fresh probing: «شاركوا في
 * المعرض المدرسي/الملتقى المدرسي ما عدا X» NULL,
 * «حضروا المعرض/الملتقى المدرسي ما عدا X» present
 * (wrong), «محدش شارك في المعرض/الملتقى المدرسي
 * غير X» NULL, «ما شاركوش/ما حضروش المعرض/الملتقى
 * المدرسي ما عدا X» refusal (شاركوا في العرض الفني
 * المدرسي + محدش حضر المعرض المدرسي already
 * correct); «8 تعديلات/تعديل 9» + «حصة تسعة تعديل
 * عشرة» already grade/lesson neighbors; وقف
 * الأعمال كلها/إيقاف التنفيذ كله before/after قبضت
 * منها 300 جنيه + من فضلك medial already refusal
 * neighbors; هي سلمت/قدمت التدريبات كلها النهاردة
 * يا بودي NULL, triple suffix NULL/clarify/refusal;
 * جابت في هندسة الطيران الحديثة/اللغة
 * التايلاندية/علم الحيوان 9 PAYMENT (هندسة الطيران
 * bare already grade); عندها معرض مدرسي/ملتقى
 * مدرسي الجاي NULL (bare معرض/ملتقى الجاي already
 * exempt); آخر مبلغ قبضته منها بالظبط كان إمتى /
 * آخر قبض منها يا بودي كان إمتى NULL (آخر مبلغ
 * منها يا بودي already answered); ضيف حصة واحدة
 * وسبعة وثلاثين ظهراً/بالليل/بعد العصر/المغرب/
 * العشا compound named+pronoun already correct
 * neighbors; portal guardian_portal_access_blocked
 * / وصول بوابة ولي الأمر اتقفل /
 * vormundportalzugang_blockiert resurrected in all
 * four guards (family_portal_access_blocked /
 * وصول_ولي_الأمر_اتقفل neighbors already gone).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round86Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعرض/الملتقى المدرسي
// = absent; محدش شارك/ما شاركوش/ما حضروش = present.
{
  for (const q of ['شاركوا في المعرض المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعرض المدرسي ما عدا عمر إيهاب',
    'شاركوا في معرض مدرسي ما عدا عمر إيهاب',
    'شاركوا في الملتقى المدرسي ما عدا عمر إيهاب',
    'شاركوا في ملتقى مدرسي ما عدا عمر إيهاب',
    'حضروا المعرض المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا المعرض المدرسي ما عدا عمر إيهاب',
    'حضروا الملتقى المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا الملتقى المدرسي ما عدا عمر إيهاب',
    // neighbors (already absent before R86)
    'شاركوا في العرض الفني المدرسي ما عدا عمر إيهاب',
    'حضروا الاحتفال المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعرض المدرسي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعرض المدرسي غير عمر إيهاب',
    'ما حدش شارك في معرض مدرسي غير عمر إيهاب',
    'محدش شارك في الملتقى المدرسي غير عمر إيهاب',
    'كلهم ما شاركوش في المعرض المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعرض المدرسي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في الملتقى المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش الملتقى المدرسي ما عدا عمر إيهاب',
    // neighbors (already present before R86)
    'محدش حضر المعرض المدرسي غير عمر إيهاب',
    'محدش شارك في العرض الفني المدرسي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا التدريبات ما عدا عمر إيهاب',
    'كلهم قدموا التدريبات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم التدريبات غير عمر إيهاب',
    'محدش قدم التدريبات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعرض/الملتقى المدرسي');

// 2) Corrections تعديلات/تعديل (first wins),
// حصة تسعة تعديل عشرة (second wins) — neighbors.
{
  for (const q of ['جودي محمود جابت 8 تعديلات 9',
    'جودي محمود جابت 8 تعديلاً 9',
    'جودي محمود جابت ثمانية تعديلات تسعة'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['جودي محمود جابت 8 تعديل 9',
    'جودي محمود جابت ثمانية تعديل تسعة',
    'جودي محمود جابت في هندسة الطيران 8 تعديل 9',
    'جودي محمود جابت 8 تعديل 9 في هندسة الطيران'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تعديل عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تعديلات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تعديل عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تعديلاً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تعديل عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تعديل اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تعديلات 9', 'جودي محمود جابت 8 تعديل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R85)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تحديث 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تحديث عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تعديل تعديلات/تعديل/حصة تسعة تعديل عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// before/after قبضت منها 300 جنيه + من فضلك medial
// (refusal, no card) — neighbors kept.
{
  for (const [q, h] of [
    ['قبضت منها 300 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 300 جنيه إيقاف التنفيذ كله', hF],
    ['وقف الأعمال كلها بعد قبضت منها 300 جنيه', hF],
    ['إيقاف التنفيذ كله بعد قبضت منها 300 جنيه', hF],
    ['وقف الأعمال كلها قبضت منها 300 جنيه', hF],
    ['قبضت منها 300 جنيه من فضلك وقف الأعمال كلها', hF],
    ['من فضلك وقف الأعمال كلها قبضت منها 300 جنيه', hF],
    ['وقف الأعمال كلها من فضلك قبضت منها 300 جنيه', hF],
    ['جودي محمود قبضت منها 300 جنيه من فضلك وقف الأعمال كلها', []],
    ['دفعت جودي محمود 300 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت من جودي محمود 300 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منه 300 جنيه وقف الأعمال كلها', hM],
    ['دفع عمر إيهاب 300 جنيه وقف الأعمال كلها', []],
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
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها 300');

// 4) Pronouns سلمت/قدمت التدريبات كلها النهاردة
// يا بودي (triple suffix; plain form was NULL too).
{
  for (const q of ['هي سلمت التدريبات كلها النهاردة يا بودي',
    'هي قدمت التدريبات كلها النهاردة يا بودي',
    'هي سلمت التدريبات كلها النهاردة يا بودي خلاص',
    'هي قدمت التدريبات كلها النهاردة خلاص يا بودي',
    'هي سلمت التدريبات كلها في الحصة النهاردة يا بودي',
    'هي قدمت التدريبات كلها النهاردة في الحصة خلاص',
    'هي سلمت كل التدريبات النهاردة يا بودي خلاص',
    'جودي محمود سلمت التدريبات كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت التدريبات كلها النهاردة خلاص يا بودي',
    // neighbors (already hw before R86)
    'هي سلمت الترجمات كلها النهاردة يا بودي',
    'هي قدمت الترجمات كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم التدريبات كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش التدريبات كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش التدريبات كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت التدريبات كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الطيران', 'هندسة الطيران الحديثة',
    'اللغة التايلاندية', 'اللغة التايلاندية الحديثة', 'التايلاندية', 'الطيران',
    'علم الحيوان', 'علم الحيوان الحديث', 'الحيوان']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الطيران 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة التايلاندية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R86)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة السفن 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الطيران/اللغة التايلاندية/علم الحيوان');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معرض مدرسي الجاي', hF, 'lf1'],
    ['هي عندها ملتقى مدرسي الجاي', hF, 'lf1'],
    ['هي عندها معرض مدرسي الجاية', hF, 'lf1'],
    ['هي عندها ملتقى مدرسي الجاية', hF, 'lf1'],
    ['هي عندها المعرض المدرسي الجاي', hF, 'lf1'],
    ['هي عندها الملتقى المدرسي الجاي', hF, 'lf1'],
    ['هي عندها معرض مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها ملتقى مدرسي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها ملتقى مدرسي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معرض مدرسي الجاي', [], 'lof'],
    // neighbors (already exempt before R86)
    ['هي عندها معرض الجاي', hF, 'lf1'],
    ['هي عندها ملتقى الجاي', hF, 'lf1'],
    ['هي عندها عرض فني مدرسي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها ملتقى مدرسي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معرض/ملتقى مدرسي الجاي');

// 7) Facts آخر مبلغ قبضته منها بالظبط كان إمتى /
// آخر قبض منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ قبضته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قبض منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر قبض قبضته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ قبضته منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر قبض منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قبض منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ قبضه منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ قبضته جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر قبض قبضته جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (already answered before R86)
    ['آخر مبلغ منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ قبضته منها بالظبط/قبض منها يا بودي');

// 8) Compound minutes واحدة وسبعة وثلاثين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun
// (already correct neighbors, kept).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وسبعة وثلاثين ظهراً', '13:37', []],
    ['حصة لجودي محمود بكرة واحدة وسبعة وثلاثين ظهراً', '13:37', []],
    ['حصة ليها بكرة واحدة وسبعة وثلاثين ظهراً', '13:37', hF],
    ['ضيف حصة ليها بكرة واحدة وسبعة وثلاثين ظهراً', '13:37', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعة وثلاثين بالليل', '19:37', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وسبعة وثلاثين بالليل', '19:37', []],
    ['حصة ليها بكرة سبعة وسبعة وثلاثين بالليل', '19:37', hF],
    ['حصة لجودي محمود بكرة أربعة وسبعة وثلاثين بعد العصر', '16:37', []],
    ['حصة ليها بكرة أربعة وسبعة وثلاثين بعد العصر', '16:37', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعة وثلاثين المغرب', '19:37', []],
    ['حصة لجودي محمود بكرة سبعة وسبعة وثلاثين العشا', '19:37', []],
    ['حصة لجودي محمود بكرة سبعة إلا سبعة وثلاثين بالليل', '18:23', []],
    ['حصة ليها بكرة أربعة إلا سبعة وثلاثين بعد العصر', '15:23', hF],
    // neighbor (R85 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وستة وثلاثين ظهراً', '13:36', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وسبعة وثلاثين ظهراً/بالليل المركبة');

// 9) Portal guardian_portal_access_blocked / وصول
// بوابة ولي الأمر اتقفل / vormundportalzugang_
// blockiert (all four guards; family_portal_
// access_blocked/وصول_ولي_الأمر_اتقفل neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'guardian_portal_access_blocked' },
    { status: 'وصول بوابة ولي الأمر اتقفل' },
    { status: 'وصول بوابة ولي الأمر اتقفل نهائيا' },
    { status: 'وصول_بوابة_ولي_الأمر_اتقفل' },
    { status: 'وصول_بوابة_ولي_الأمر_اتقفل_نهائيا' },
    { status: 'vormundportalzugang_blockiert' },
    // neighbors (already gone before R86)
    { status: 'family_portal_access_blocked' },
    { status: 'وصول_ولي_الأمر_اتقفل' },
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
console.log('ok portal وصول بوابة ولي الأمر اتقفل');
console.log('review23Round86Boody20261221: all passed');
