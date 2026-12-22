/**
 * Review23 ROUND88 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-87. Fresh probing: «شاركوا في
 * الورشة المدرسية/الدورة المدرسية ما عدا X» NULL,
 * «حضروا الورشة/الدورة المدرسية ما عدا X» present
 * (wrong), «محدش شارك في الورشة/الدورة المدرسية
 * غير X» NULL, «ما شاركوش/ما حضروش الورشة/الدورة
 * المدرسية ما عدا X» refusal (محدش حضر الورشة
 * المدرسية already present); «8 تدقيقات/تدقيق 9» +
 * «حصة تسعة تدقيق عشرة» already grade/lesson
 * neighbors, with هندسة البرمجيات subject PAYMENT;
 * وقف الأعمال كلها/إيقاف التنفيذ كله before/after
 * قبضت منها 400 جنيه + من فضلك medial already
 * refusal neighbors; هي سلمت/قدمت الأنشطة الصفية
 * كلها النهاردة يا بودي NULL, triple suffix NULL,
 * ما سلمتش refusal, سلموا/محدش سلم الأنشطة
 * الصفية ما عدا NULL/clarify; جابت في هندسة
 * البرمجيات الحديثة/اللغة الإندونيسية/علم الفضاء
 * 9 PAYMENT (هندسة البرمجيات bare already grade);
 * عندها ورشة مدرسية/دورة مدرسية الجاي NULL (bare
 * ورشة/دورة الجاي NULL too); آخر مبلغ حصلته منها
 * بالظبط كان إمتى / آخر تحصيل منها يا بودي كان
 * إمتى NULL; ضيف حصة واحدة وتسعة وثلاثين ظهراً/
 * بالليل/بعد العصر/المغرب/العشا compound
 * named+pronoun already correct neighbors; portal
 * student_portal_access_blocked / وصول بوابة
 * الطالب اتقفل / schuelerportalzugang_blockiert
 * resurrected in all four guards
 * (parent_portal_access_blocked /
 * وصول_بوابة_الوالدين_اتقفل neighbors already gone).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round88Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعرض/الدورة المدرسية
// = absent; محدش شارك/ما شاركوش/ما حضروش = present.
{
  for (const q of ['شاركوا في الورشة المدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في الورشة المدرسية ما عدا عمر إيهاب',
    'شاركوا في ورشة مدرسية ما عدا عمر إيهاب',
    'شاركوا في الدورة المدرسية ما عدا عمر إيهاب',
    'شاركوا في دورة مدرسية ما عدا عمر إيهاب',
    'حضروا الورشة المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا الورشة المدرسية ما عدا عمر إيهاب',
    'حضروا الدورة المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا الدورة المدرسية ما عدا عمر إيهاب',
    // neighbors (already absent before R88)
    'شاركوا في المعرض المدرسي ما عدا عمر إيهاب',
    'حضروا الملتقى المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في الورشة المدرسية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في الورشة المدرسية غير عمر إيهاب',
    'ما حدش شارك في ورشة مدرسية غير عمر إيهاب',
    'محدش شارك في الدورة المدرسية غير عمر إيهاب',
    'كلهم ما شاركوش في الورشة المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش الورشة المدرسية ما عدا عمر إيهاب',
    'كلهم ما شاركوش في الدورة المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش الدورة المدرسية ما عدا عمر إيهاب',
    // neighbors (already present before R88)
    'محدش حضر الورشة المدرسية غير عمر إيهاب',
    'محدش شارك في المعرض المدرسي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الصفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الصفية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الصفية غير عمر إيهاب',
    'محدش قدم الأنشطة الصفية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في الورشة/الدورة المدرسية');

// 2) Corrections تدقيقات/تدقيق (first wins),
// حصة تسعة تدقيق عشرة (second wins) — neighbors.
{
  for (const q of ['جودي محمود جابت 8 تدقيقات 9', 'جودي محمود جابت 8 تدقيق 9',
    'جودي محمود جابت 8 تدقيقاً 9',
    'جودي محمود جابت ثمانية تدقيق تسعة',
    'جودي محمود جابت ثمانية تدقيقات تسعة',
    'جودي محمود جابت في هندسة البرمجيات 8 تدقيق 9',
    'جودي محمود جابت 8 تدقيق 9 في هندسة البرمجيات'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تدقيق عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تدقيقات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تدقيق عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تدقيقاً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تدقيق عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تدقيق اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تدقيقات 9', 'جودي محمود جابت 8 تدقيق 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R85)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تعديل 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تعديل عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تدقيق تدقيقات/تدقيق/حصة تسعة تدقيق عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// before/after قبضت منها 400 جنيه + من فضلك medial
// (refusal, no card) — neighbors kept.
{
  for (const [q, h] of [
    ['قبضت منها 400 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 400 جنيه إيقاف التنفيذ كله', hF],
    ['وقف الأعمال كلها بعد قبضت منها 400 جنيه', hF],
    ['إيقاف التنفيذ كله بعد قبضت منها 400 جنيه', hF],
    ['وقف الأعمال كلها قبضت منها 400 جنيه', hF],
    ['قبضت منها 400 جنيه من فضلك وقف الأعمال كلها', hF],
    ['من فضلك وقف الأعمال كلها قبضت منها 400 جنيه', hF],
    ['وقف الأعمال كلها من فضلك قبضت منها 400 جنيه', hF],
    ['جودي محمود قبضت منها 400 جنيه من فضلك وقف الأعمال كلها', []],
    ['دفعت جودي محمود 400 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت من جودي محمود 400 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منه 400 جنيه وقف الأعمال كلها', hM],
    ['دفع عمر إيهاب 400 جنيه وقف الأعمال كلها', []],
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
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها 400');

// 4) Pronouns سلمت/قدمت الأنشطة الصفية كلها النهاردة
// يا بودي (triple suffix; plain form was NULL too).
{
  for (const q of ['هي سلمت الأنشطة الصفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الصفية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الصفية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الصفية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الصفية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الصفية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الصفية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الصفية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الصفية كلها النهاردة خلاص يا بودي',
    // neighbors (already hw before R88)
    'هي سلمت الترجمات كلها النهاردة يا بودي',
    'هي قدمت الترجمات كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الصفية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الصفية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الصفية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الصفية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة البرمجيات', 'هندسة البرمجيات الحديثة',
    'اللغة الإندونيسية', 'اللغة الإندونيسية الحديثة', 'الإندونيسية', 'البرمجيات',
    'علم الفضاء', 'علم الفضاء الحديث', 'الفضاء']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة البرمجيات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الإندونيسية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R88)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الحاسوب 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة البرمجيات/اللغة الإندونيسية/علم الفضاء');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها ورشة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها دورة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها ورشة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها دورة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها الورشة المدرسية الجاي', hF, 'lf1'],
    ['هي عندها الدورة المدرسية الجاي', hF, 'lf1'],
    ['هي عندها ورشة مدرسية الحصة الجاية', hF, 'lf1'],
    ['هي عندها دورة مدرسية الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها دورة مدرسية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده ورشة مدرسية الجاي', [], 'lof'],
    ['هي عندها ورشة الجاي', hF, 'lf1'],
    ['هي عندها دورة الجاي', hF, 'lf1'],
    // neighbors (already exempt before R88)
    ['هي عندها ندوة الجاي', hF, 'lf1'],
    ['هي عندها مؤتمر الجاي', hF, 'lf1'],
    ['هي عندها معرض مدرسي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها دورة مدرسية بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي ورشة/دورة مدرسية الجاي');

// 7) Facts آخر مبلغ حصلته منها بالظبط كان إمتى /
// آخر تحصيل منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ حصلته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحصيل منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحصيل حصلته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ حصلته منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تحصيل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تحصيل منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ حصله منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ حصلته جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر تحصيل حصلته جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (already answered before R88)
    ['آخر مبلغ منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ حصلته منها بالظبط/تحصيل منها يا بودي');

// 8) Compound minutes واحدة وتسعة وثلاثين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun
// (already correct neighbors, kept).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وتسعة وثلاثين ظهراً', '13:39', []],
    ['حصة لجودي محمود بكرة واحدة وتسعة وثلاثين ظهراً', '13:39', []],
    ['حصة ليها بكرة واحدة وتسعة وثلاثين ظهراً', '13:39', hF],
    ['ضيف حصة ليها بكرة واحدة وتسعة وثلاثين ظهراً', '13:39', hF],
    ['حصة لجودي محمود بكرة سبعة وتسعة وثلاثين بالليل', '19:39', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وتسعة وثلاثين بالليل', '19:39', []],
    ['حصة ليها بكرة سبعة وتسعة وثلاثين بالليل', '19:39', hF],
    ['حصة لجودي محمود بكرة أربعة وتسعة وثلاثين بعد العصر', '16:39', []],
    ['حصة ليها بكرة أربعة وتسعة وثلاثين بعد العصر', '16:39', hF],
    ['حصة لجودي محمود بكرة سبعة وتسعة وثلاثين المغرب', '19:39', []],
    ['حصة لجودي محمود بكرة سبعة وتسعة وثلاثين العشا', '19:39', []],
    ['حصة لجودي محمود بكرة سبعة إلا تسعة وثلاثين بالليل', '18:21', []],
    ['حصة ليها بكرة أربعة إلا تسعة وثلاثين بعد العصر', '15:21', hF],
    // neighbor (R87 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وتمانية وثلاثين ظهراً', '13:38', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وتسعة وثلاثين ظهراً/بالليل المركبة');

// 9) Portal student_portal_access_blocked / وصول
// بوابة الطالب اتقفل / schuelerportalzugang_
// blockiert (all four guards; parent_portal_
// access_blocked/وصول_بوابة_الوالدين_اتقفل neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'student_portal_access_blocked' },
    { status: 'وصول بوابة الطالب اتقفل' },
    { status: 'وصول بوابة الطالب اتقفل نهائيا' },
    { status: 'وصول_بوابة_الطالب_اتقفل' },
    { status: 'وصول_بوابة_الطالب_اتقفل_نهائيا' },
    { status: 'schuelerportalzugang_blockiert' },
    { studentsAccessBlocked: true },
    { studentsAccessBlockedAt: '2026-12-01' },
    { schuelerAccessBlocked: true },
    { schuelerAccessBlockedAt: '2026-12-01' },
    { studentPortalAccessBlocked: true },
    { studentPortalAccessBlockedAt: '2026-12-01' },
    // neighbors (already gone before R88)
    { status: 'parent_portal_access_blocked' },
    { status: 'وصول_بوابة_الوالدين_اتقفل' },
    { status: 'guardian_portal_access_blocked' },
    { status: 'وصول_بوابة_ولي_الأمر_اتقفل' },
    { studentAccessBlocked: true },
    { studentAccessBlockedAt: '2026-12-01' },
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
  assert.equal(isPortalStudentGoneRecord({ studentsAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ studentsAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ schuelerAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ studentPortalAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ studentPortalAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ schuelerAccessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول بوابة الطالب اتقفل');
console.log('review23Round88Boody20261221: all passed');
