/**
 * Review23 ROUND91 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-90. Fresh probing: «شاركوا في
 * الدوري المدرسي/الكأس المدرسية ما عدا X» NULL,
 * «حضروا الدوري/الكأس المدرسية ما عدا X» present
 * (wrong), «محدش شارك في الدوري/الكأس غير X» NULL,
 * «ما شاركوش/ما حضروش ... ما عدا X» refusal (محدش
 * حضر الدوري/الكأس already present); «8 علامات/
 * علامة/علامتين 9» PAYMENT, «حصة تسعة علامة عشرة»
 * NULL, with هندسة البيئة subject PAYMENT; وقف
 * الأعمال كلها/إيقاف التنفيذ كله before/after قبضت
 * منها 550 جنيه + من فضلك medial already refusal
 * neighbors; هي سلمت/قدمت الأنشطة الثقافية كلها
 * النهاردة يا بودي NULL, triple suffix NULL, ما
 * سلمتش refusal, سلموا/محدش سلم الأنشطة الثقافية
 * ما عدا NULL; جابت في هندسة البيئة/اللغة الخمرية/
 * علم المناخ 9 PAYMENT; عندها دوري مدرسي/كأس
 * مدرسية الجاي NULL (bare دوري/كأس الجاي NULL too);
 * آخر مبلغ وصلني منها بالظبط كان إمتى / آخر وصول
 * منها يا بودي كان إمتى NULL; ضيف حصة واحدة
 * وتلاتة وأربعين ظهراً/بالليل/بعد العصر/المغرب/
 * العشا compound named+pronoun already correct
 * neighbors (وثلاث وأربعين was NULL); portal
 * parentsAccessBlocked/elternAccessBlocked fields +
 * elternzugang_gesperrt status already gone, but kin
 * parents_access_blocked(+_at) fields and
 * parents_access_blocked/parents_portal_access_
 * blocked/وصول الوالدين/الوالد اتقفل (نهائيا)/
 * elternzugang_blockiert statuses resurrected in all
 * four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round91Boody20261221.test.ts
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


// 1) Exception شاركوا/حضروا الدوري/الكأس المدرسية
// = absent; محدش شارك/ما شاركوش/ما حضروش = present.
{
  for (const q of ['شاركوا في الدوري المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في الدوري المدرسي ما عدا عمر إيهاب',
    'شاركوا في دوري مدرسي ما عدا عمر إيهاب',
    'شاركوا في الكأس المدرسية ما عدا عمر إيهاب',
    'شاركوا في كأس مدرسية ما عدا عمر إيهاب',
    'حضروا الدوري المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا الدوري المدرسي ما عدا عمر إيهاب',
    'حضروا الكأس المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا الكأس المدرسية ما عدا عمر إيهاب',
    // neighbors (R90)
    'شاركوا في الأولمبياد المدرسي ما عدا عمر إيهاب',
    'حضروا المنافسة المدرسية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في الدوري المدرسي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في الكأس المدرسية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في الدوري المدرسي غير عمر إيهاب',
    'ما حدش شارك في دوري مدرسي غير عمر إيهاب',
    'محدش شارك في الكأس المدرسية غير عمر إيهاب',
    'كلهم ما شاركوش في الدوري المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش الدوري المدرسي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في الكأس المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش الكأس المدرسية ما عدا عمر إيهاب',
    // neighbors (already present before R91)
    'محدش حضر الدوري المدرسي غير عمر إيهاب',
    'محدش حضر الكأس المدرسية غير عمر إيهاب',
    'محدش شارك في الأولمبياد المدرسي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الثقافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الثقافية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الثقافية غير عمر إيهاب',
    'محدش قدم الأنشطة الثقافية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في الدوري/الكأس المدرسية');

// 2) Corrections علامات/علامة/علامتين (first wins),
// حصة تسعة علامة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 علامات 9', 'جودي محمود جابت 8 علامة 9',
    'جودي محمود جابت 8 علامتين 9',
    'جودي محمود جابت ثمانية علامة تسعة',
    'جودي محمود جابت ثمانية علامات تسعة',
    'جودي محمود جابت في هندسة البيئة 8 علامة 9',
    'جودي محمود جابت 8 علامة 9 في هندسة البيئة',
    'جودي محمود جابت في اللغة الخمرية 8 علامات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة علامة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة علامات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة علامة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة علامة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة علامة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 علامات 9', 'جودي محمود جابت 8 علامة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R90)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 درجات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة درجة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok علامات/علامة/حصة تسعة علامة عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// before/after قبضت منها 550 جنيه + من فضلك medial
// (refusal, no card) — already-correct neighbors.
{
  for (const [q, h] of [
    ['قبضت منها 550 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 550 جنيه إيقاف التنفيذ كله', hF],
    ['وقف الأعمال كلها بعد قبضت منها 550 جنيه', hF],
    ['إيقاف التنفيذ كله بعد قبضت منها 550 جنيه', hF],
    ['وقف الأعمال كلها قبضت منها 550 جنيه', hF],
    ['قبضت منها 550 جنيه من فضلك وقف الأعمال كلها', hF],
    ['من فضلك وقف الأعمال كلها قبضت منها 550 جنيه', hF],
    ['وقف الأعمال كلها من فضلك قبضت منها 550 جنيه', hF],
    ['جودي محمود قبضت منها 550 جنيه من فضلك وقف الأعمال كلها', []],
    ['دفعت جودي محمود 550 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت من جودي محمود 550 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منه 550 جنيه وقف الأعمال كلها', hM],
    ['دفع عمر إيهاب 550 جنيه وقف الأعمال كلها', []],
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
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها 550');

// 4) Pronouns سلمت/قدمت الأنشطة الثقافية كلها
// النهاردة يا بودي (triple suffix; plain was NULL).
{
  for (const q of ['هي سلمت الأنشطة الثقافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الثقافية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الثقافية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الثقافية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الثقافية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الثقافية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الثقافية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الثقافية كلها النهاردة خلاص يا بودي',
    // neighbors (R90)
    'هي سلمت الأنشطة الإضافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المنزلية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الثقافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الثقافية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الثقافية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة البيئة', 'هندسة البيئة الحديثة',
    'اللغة الخمرية', 'اللغة الخمرية الحديثة', 'الخمرية', 'البيئة',
    'علم المناخ', 'علم المناخ الحديث', 'المناخ']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة البيئة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الخمرية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم المناخ تسعة')), grade('l5', 's1', 9));
  // neighbor (R90)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الطاقة 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة البيئة/اللغة الخمرية/علم المناخ');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها دوري مدرسي الجاي', hF, 'lf1'],
    ['هي عندها كأس مدرسية الجاي', hF, 'lf1'],
    ['هي عندها دوري مدرسي الجاية', hF, 'lf1'],
    ['هي عندها كأس مدرسية الجاية', hF, 'lf1'],
    ['هي عندها الدوري المدرسي الجاي', hF, 'lf1'],
    ['هي عندها الكأس المدرسية الجاي', hF, 'lf1'],
    ['هي عندها دوري مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها كأس مدرسية الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها كأس مدرسية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده دوري مدرسي الجاي', [], 'lof'],
    ['هي عندها دوري الجاي', hF, 'lf1'],
    ['هي عندها كأس الجاي', hF, 'lf1'],
    // neighbors (R90)
    ['هي عندها أولمبياد مدرسي الجاي', hF, 'lf1'],
    ['هي عندها منافسة مدرسية الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها كأس مدرسية بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي دوري/كأس مدرسية الجاي');

// 7) Facts آخر مبلغ وصلني منها بالظبط كان إمتى /
// آخر وصول منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ وصلني منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر وصول منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصلني منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر وصول منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ وصل منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر وصول منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ وصلني منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ وصلني جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ وصل جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R90)
    ['آخر مبلغ تسلمته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسلم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ وصلني منها بالظبط/وصول منها يا بودي');

// 8) Compound minutes واحدة وتلاتة وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun
// (already correct neighbors, kept; وثلاث kin fixed).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وتلاتة وأربعين ظهراً', '13:43', []],
    ['حصة لجودي محمود بكرة واحدة وتلاتة وأربعين ظهراً', '13:43', []],
    ['حصة ليها بكرة واحدة وتلاتة وأربعين ظهراً', '13:43', hF],
    ['ضيف حصة ليها بكرة واحدة وتلاتة وأربعين ظهراً', '13:43', hF],
    ['حصة لجودي محمود بكرة سبعة وتلاتة وأربعين بالليل', '19:43', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وتلاتة وأربعين بالليل', '19:43', []],
    ['حصة ليها بكرة سبعة وتلاتة وأربعين بالليل', '19:43', hF],
    ['حصة لجودي محمود بكرة أربعة وتلاتة وأربعين بعد العصر', '16:43', []],
    ['حصة ليها بكرة أربعة وتلاتة وأربعين بعد العصر', '16:43', hF],
    ['حصة لجودي محمود بكرة سبعة وتلاتة وأربعين المغرب', '19:43', []],
    ['حصة لجودي محمود بكرة سبعة وتلاتة وأربعين العشا', '19:43', []],
    ['حصة لجودي محمود بكرة سبعة إلا تلاتة وأربعين بالليل', '18:17', []],
    ['حصة ليها بكرة أربعة إلا تلاتة وأربعين بعد العصر', '15:17', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة وثلاثة وأربعين ظهراً', '13:43', []],
    ['حصة لجودي محمود بكرة واحدة وثلاث وأربعين ظهراً', '13:43', []],
    ['حصة ليها بكرة سبعة وثلاث وأربعين بالليل', '19:43', hF],
    // neighbor (R90 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة واتنين وأربعين ظهراً', '13:42', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة وتلاتة وأربعين ظهراً/بالليل المركبة');

// 9) Portal parents_access_blocked / وصول الوالدين
// اتقفل نهائيا / elternzugang_gesperrt (all four
// guards; kin parents_access_blocked(+_at) fields +
// parents_/parents_portal_/وصول الوالدين/الوالد/
// elternzugang_blockiert statuses were resurrected,
// parentsAccessBlocked/elternAccessBlocked/
// elternzugang_gesperrt neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { parents_access_blocked: true },
    { parents_access_blocked_at: '2026-12-01' },
    { status: 'parents_access_blocked' },
    { status: 'parents_portal_access_blocked' },
    { status: 'وصول الوالدين اتقفل' },
    { status: 'وصول الوالدين اتقفل نهائيا' },
    { status: 'وصول_الوالدين_اتقفل' },
    { status: 'وصول_الوالدين_اتقفل_نهائيا' },
    { status: 'وصول الوالد اتقفل' },
    { status: 'وصول الوالد اتقفل نهائيا' },
    { status: 'وصول_الوالد_اتقفل_نهائيا' },
    { status: 'elternzugang_blockiert' },
    // neighbors (already gone before R91)
    { parentsAccessBlocked: true },
    { parentsAccessBlockedAt: '2026-12-01' },
    { elternAccessBlocked: true },
    { elternAccessBlockedAt: '2026-12-01' },
    { status: 'elternzugang_gesperrt' },
    { status: 'parent_access_blocked' },
    { status: 'guardians_access_blocked' },
    { status: 'وصول ولي الأمر اتقفل نهائيا' },
    { status: 'vormundzugang_gesperrt' },
    { familyAccessBlocked: true },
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
  assert.equal(isPortalStudentGoneRecord({ parents_access_blocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ parents_access_blocked_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ parentsAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ parentsAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ elternAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ elternAccessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الوالدين اتقفل نهائيا');
console.log('review23Round91Boody20261221: all passed');
