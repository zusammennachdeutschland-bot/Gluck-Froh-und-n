/**
 * Review23 ROUND89 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-88. Fresh probing: «شاركوا في
 * المسابقة المدرسية/البطولة المدرسية ما عدا X» NULL,
 * «حضروا المسابقة/البطولة المدرسية ما عدا X» present
 * (wrong), «محدش شارك في المسابقة/البطولة المدرسية
 * غير X» NULL, «ما شاركوش/ما حضروش المسابقة/البطولة
 * المدرسية ما عدا X» refusal (محدش حضر المسابقة
 * المدرسية already present); «8 تقييمات/تقييم 9»
 * PAYMENT, «حصة تسعة تقييم عشرة» NULL, with هندسة
 * الاتصالات subject PAYMENT; وقف الأعمال كلها/إيقاف
 * التنفيذ كله before/after قبضت منها 450 جنيه + من
 * فضلك medial already refusal neighbors; هي سلمت/
 * قدمت الأنشطة المنزلية كلها النهاردة يا بودي NULL,
 * triple suffix NULL, ما سلمتش refusal, سلموا/محدش
 * سلم الأنشطة المنزلية ما عدا NULL; جابت في هندسة
 * الاتصالات الحديثة/اللغة الماليزية/علم الأرض 9
 * PAYMENT (هندسة الاتصالات bare already grade);
 * عندها مسابقة مدرسية/بطولة مدرسية الجاي NULL (bare
 * مسابقة/بطولة الجاي already exempt); آخر مبلغ
 * أخدته منها بالظبط كان إمتى / آخر أخذ منها يا بودي
 * كان إمتى NULL; ضيف حصة واحدة وأربعين ظهراً/
 * بالليل/بعد العصر/المغرب/العشا compound
 * named+pronoun already correct neighbors; portal
 * family_access_blocked / وصول الأسرة اتقفل نهائيا /
 * familienzugang_gesperrt statuses already gone, but
 * kin fields familienAccessBlocked(+At) /
 * familiesAccessBlocked(+At) resurrected in all four
 * guards (familyAccessBlocked neighbor already gone).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round89Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المسابقة/البطولة المدرسية
// = absent; محدش شارك/ما شاركوش/ما حضروش = present.
{
  for (const q of ['شاركوا في المسابقة المدرسية ما عدا عمر إيهاب',
    'كلهم شاركوا في المسابقة المدرسية ما عدا عمر إيهاب',
    'شاركوا في مسابقة مدرسية ما عدا عمر إيهاب',
    'شاركوا في البطولة المدرسية ما عدا عمر إيهاب',
    'شاركوا في بطولة مدرسية ما عدا عمر إيهاب',
    'حضروا المسابقة المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا المسابقة المدرسية ما عدا عمر إيهاب',
    'حضروا البطولة المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا البطولة المدرسية ما عدا عمر إيهاب',
    // neighbors (already absent before R89)
    'شاركوا في الورشة المدرسية ما عدا عمر إيهاب',
    'حضروا الدورة المدرسية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المسابقة المدرسية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المسابقة المدرسية غير عمر إيهاب',
    'ما حدش شارك في مسابقة مدرسية غير عمر إيهاب',
    'محدش شارك في البطولة المدرسية غير عمر إيهاب',
    'كلهم ما شاركوش في المسابقة المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش المسابقة المدرسية ما عدا عمر إيهاب',
    'كلهم ما شاركوش في البطولة المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش البطولة المدرسية ما عدا عمر إيهاب',
    // neighbors (already present before R89)
    'محدش حضر المسابقة المدرسية غير عمر إيهاب',
    'محدش شارك في الورشة المدرسية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة المنزلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المنزلية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة المنزلية غير عمر إيهاب',
    'محدش قدم الأنشطة المنزلية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المسابقة/البطولة المدرسية');

// 2) Corrections تقييمات/تقييم (first wins),
// حصة تسعة تقييم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تقييمات 9', 'جودي محمود جابت 8 تقييم 9',
    'جودي محمود جابت 8 تقييماً 9',
    'جودي محمود جابت ثمانية تقييم تسعة',
    'جودي محمود جابت ثمانية تقييمات تسعة',
    'جودي محمود جابت في هندسة الاتصالات 8 تقييم 9',
    'جودي محمود جابت 8 تقييم 9 في هندسة الاتصالات'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تقييم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تقييمات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تقييم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تقييماً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تقييم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تقييم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تقييمات 9', 'جودي محمود جابت 8 تقييم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R88)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تدقيق 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تدقيق عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تقييم تقييمات/تقييم/حصة تسعة تقييم عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// before/after قبضت منها 450 جنيه + من فضلك medial
// (refusal, no card) — neighbors kept.
{
  for (const [q, h] of [
    ['قبضت منها 450 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 450 جنيه إيقاف التنفيذ كله', hF],
    ['وقف الأعمال كلها بعد قبضت منها 450 جنيه', hF],
    ['إيقاف التنفيذ كله بعد قبضت منها 450 جنيه', hF],
    ['وقف الأعمال كلها قبضت منها 450 جنيه', hF],
    ['قبضت منها 450 جنيه من فضلك وقف الأعمال كلها', hF],
    ['من فضلك وقف الأعمال كلها قبضت منها 450 جنيه', hF],
    ['وقف الأعمال كلها من فضلك قبضت منها 450 جنيه', hF],
    ['جودي محمود قبضت منها 450 جنيه من فضلك وقف الأعمال كلها', []],
    ['دفعت جودي محمود 450 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت من جودي محمود 450 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منه 450 جنيه وقف الأعمال كلها', hM],
    ['دفع عمر إيهاب 450 جنيه وقف الأعمال كلها', []],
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
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها 450');

// 4) Pronouns سلمت/قدمت الأنشطة المنزلية كلها النهاردة
// يا بودي (triple suffix; plain form was NULL too).
{
  for (const q of ['هي سلمت الأنشطة المنزلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المنزلية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة المنزلية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة المنزلية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المنزلية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة المنزلية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة المنزلية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة المنزلية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة المنزلية كلها النهاردة خلاص يا بودي',
    // neighbors (already hw before R89)
    'هي سلمت الأنشطة الصفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الصفية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة المنزلية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة المنزلية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة المنزلية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة المنزلية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الاتصالات', 'هندسة الاتصالات الحديثة',
    'اللغة الماليزية', 'اللغة الماليزية الحديثة', 'الماليزية', 'الاتصالات',
    'علم الأرض', 'علم الأرض الحديث', 'الأرض']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الاتصالات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الماليزية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R89)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البرمجيات 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الاتصالات/اللغة الماليزية/علم الأرض');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها مسابقة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها بطولة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها مسابقة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها بطولة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها المسابقة المدرسية الجاي', hF, 'lf1'],
    ['هي عندها البطولة المدرسية الجاي', hF, 'lf1'],
    ['هي عندها مسابقة مدرسية الحصة الجاية', hF, 'lf1'],
    ['هي عندها بطولة مدرسية الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها بطولة مدرسية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده مسابقة مدرسية الجاي', [], 'lof'],
    // neighbors (already exempt before R89)
    ['هي عندها مسابقة الجاي', hF, 'lf1'],
    ['هي عندها بطولة الجاي', hF, 'lf1'],
    ['هي عندها ورشة مدرسية الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها بطولة مدرسية بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي مسابقة/بطولة مدرسية الجاي');

// 7) Facts آخر مبلغ أخدته منها بالظبط كان إمتى /
// آخر أخذ منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ أخدته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر أخذ منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر أخذ أخدته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ أخدته منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر أخذ منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر أخذ منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ أخده منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ أخدته جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر أخذ أخدته جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (already answered before R89)
    ['آخر مبلغ منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ حصلته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ أخدته منها بالظبط/أخذ منها يا بودي');

// 8) Compound minutes واحدة وأربعين ظهراً/بالليل/
// بعد العصر/المغرب/العشا named+pronoun
// (already correct neighbors, kept).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وأربعين ظهراً', '13:40', []],
    ['حصة لجودي محمود بكرة واحدة وأربعين ظهراً', '13:40', []],
    ['حصة ليها بكرة واحدة وأربعين ظهراً', '13:40', hF],
    ['ضيف حصة ليها بكرة واحدة وأربعين ظهراً', '13:40', hF],
    ['حصة لجودي محمود بكرة سبعة وأربعين بالليل', '19:40', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وأربعين بالليل', '19:40', []],
    ['حصة ليها بكرة سبعة وأربعين بالليل', '19:40', hF],
    ['حصة لجودي محمود بكرة أربعة وأربعين بعد العصر', '16:40', []],
    ['حصة ليها بكرة أربعة وأربعين بعد العصر', '16:40', hF],
    ['حصة لجودي محمود بكرة سبعة وأربعين المغرب', '19:40', []],
    ['حصة لجودي محمود بكرة سبعة وأربعين العشا', '19:40', []],
    ['حصة لجودي محمود بكرة سبعة إلا أربعين بالليل', '18:20', []],
    ['حصة ليها بكرة أربعة إلا أربعين بعد العصر', '15:20', hF],
    // neighbor (R88 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وتسعة وثلاثين ظهراً', '13:39', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وأربعين ظهراً/بالليل المركبة');

// 9) Portal family_access_blocked / وصول الأسرة
// اتقفل نهائيا / familienzugang_gesperrt (all four
// guards; kin familien/families AccessBlocked were
// resurrected, statuses/familyAccessBlocked neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { familienAccessBlocked: true },
    { familienAccessBlockedAt: '2026-12-01' },
    { familiesAccessBlocked: true },
    { familiesAccessBlockedAt: '2026-12-01' },
    // neighbors (already gone before R89)
    { status: 'family_access_blocked' },
    { status: 'وصول الأسرة اتقفل' },
    { status: 'وصول الأسرة اتقفل نهائيا' },
    { status: 'وصول_الأسرة_اتقفل' },
    { status: 'وصول_الأسرة_اتقفل_نهائيا' },
    { status: 'familienzugang_gesperrt' },
    { status: 'familienzugang_blockiert' },
    { familyAccessBlocked: true },
    { familyAccessBlockedAt: '2026-12-01' },
    { status: 'student_portal_access_blocked' },
    { status: 'وصول_بوابة_الطالب_اتقفل' },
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
  assert.equal(isPortalStudentGoneRecord({ familienAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familienAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ familiesAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familiesAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ familyAccessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الأسرة اتقفل نهائيا');
console.log('review23Round89Boody20261221: all passed');
