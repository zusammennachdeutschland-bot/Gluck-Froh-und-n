/**
 * Review23 ROUND84 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-83. Fresh probing: «شاركوا في
 * العرض المسرحي المدرسي/الحفل المدرسي ما عدا X»
 * NULL, «حضروا العرض المسرحي المدرسي ما عدا X»
 * present, «محدش شارك في الحفل المدرسي غير X» NULL,
 * «ما شاركوش/ما حضروش الحفل/العرض المسرحي المدرسي
 * ما عدا X» refusal (كانت حاضرة already correct);
 * «8 تطويرات/تطوير 9» PAYMENT, «حصة تسعة تطوير
 * عشرة» NULL; وقف التنفيذ كله/إيقاف الأعمال كلها
 * with قبضت 200 جنيه NULL, قبضت منها/قبضت من X/
 * دفعت..بعد وقف/وقف..بعد دفعت carded (plain دفعت
 * trailing already refusal); هي سلمت/قدمت الملخصات
 * كلها النهاردة already hw, +يا بودي/خلاص/في الحصة
 * double suffix NULL/clarify, leading النهاردة NULL;
 * جابت في هندسة النسيج/اللغة الأردية/علم الإنسان 9
 * PAYMENT; عندها حفل مدرسي/عرض مسرحي مدرسي/احتفال
 * مدرسي الجاي NULL; آخر مبلغ/سداد سددته منها كان
 * إمتى already answered, +يا بودي/بالظبط/منها سددته
 * order/named+منها NULL; compound قبل العشا/بعد
 * المغرب + واحدة وخمسة وثلاثين ظهراً already
 * correct in حصة لX بكرة template, ضيف حصة/حصة
 * ليها بكرة =01:05, الظهر/الضهر/يا بودي NULL;
 * portal وصول ولي الأمر اتقفل/vormundzugang_blockiert
 * resurrected in all four guards (guardian_access_
 * blocked/student_access_blocked + bool/stamp
 * already covered).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round84Boody20261221.test.ts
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


// 1) Exception شاركوا/حضروا العرض المسرحي
// المدرسي/الحفل المدرسي = absent; محدش شارك/
// ما شاركوش/ما حضروش = present; كانت حاضرة neighbor.
{
  for (const q of ['شاركوا في العرض المسرحي المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في العرض المسرحي المدرسي ما عدا عمر إيهاب',
    'شاركوا في الحفل المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في الحفل المدرسي ما عدا عمر إيهاب',
    'شاركوا في حفل مدرسي ما عدا عمر إيهاب',
    'شاركوا في عرض مسرحي مدرسي ما عدا عمر إيهاب',
    'شاركوا في الاحتفال المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في احتفال مدرسي ما عدا عمر إيهاب',
    'حضروا العرض المسرحي المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا العرض المسرحي المدرسي ما عدا عمر إيهاب',
    'حضروا الحفل المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا حفل مدرسي ما عدا عمر إيهاب',
    'كلهم حضروا الاحتفال المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في الحفل المدرسي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في الحفل المدرسي غير عمر إيهاب',
    'محدش شارك في العرض المسرحي المدرسي غير عمر إيهاب',
    'ما حدش شارك في حفل مدرسي غير عمر إيهاب',
    'محدش شارك في الاحتفال المدرسي غير عمر إيهاب',
    'كلهم ما شاركوش في الحفل المدرسي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في العرض المسرحي المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش الحفل المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش العرض المسرحي المدرسي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الملخصات ما عدا عمر إيهاب',
    'كلهم قدموا الملخصات ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الملخصات غير عمر إيهاب',
    'محدش قدم الملخصات غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  // neighbors still correct (already before R84)
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت حاضرة')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في الحفلة المدرسية ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
}
console.log('ok استثناء شاركوا في العرض المسرحي المدرسي/الحفل المدرسي');

// 2) Corrections تطويرات/تطوير (first wins),
// حصة تسعة تطوير عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 تطويرات 9', 'جودي محمود جابت 8 تطوير 9',
    'جودي محمود جابت 8 تطويراً 9',
    'جودي محمود جابت ثمانية تطوير تسعة',
    'جودي محمود جابت ثمانية تطويرات تسعة',
    'جودي محمود جابت في هندسة النسيج 8 تطوير 9',
    'جودي محمود جابت 8 تطوير 9 في هندسة النسيج'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة تطوير عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تطويرات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة تطوير عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة تطويراً عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تطوير عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة تطوير اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 تطويرات 9', 'جودي محمود جابت 8 تطوير 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R83)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تحسين 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تحسين عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تطوير تطويرات/تطوير/حصة تسعة تطوير عشرة');

// 3) Stop وقف التنفيذ كله/إيقاف الأعمال كلها with
// قبضت 200 جنيه (trailing/leading/منها/من X/بعد
// forms); plain دفعت trailing already refusal.
{
  for (const q of ['جودي محمود قبضت 200 جنيه إيقاف الأعمال كلها',
    'جودي محمود قبضت 200 جنيه وقف التنفيذ كله',
    'جودي محمود قبضت 200 جنيه إيقاف الأعمال كلها دلوقتي حالا',
    'جودي محمود قبضت 200 جنيه وقف التنفيذ كله دلوقتي حالا',
    'جودي محمود قبضت منها 200 جنيه إيقاف الأعمال كلها',
    'قبضت من جودي محمود 200 جنيه إيقاف الأعمال كلها',
    'قبضت من جودي محمود 200 جنيه وقف التنفيذ كله',
    'جودي محمود دفعت 200 جنيه بعد وقف التنفيذ كله',
    'جودي محمود قبضت 200 جنيه بعد إيقاف الأعمال كلها',
    'وقف التنفيذ كله بعد دفعت جودي محمود 200 جنيه',
    'وقف التنفيذ كله بعد ما جودي محمود دفعت 200 جنيه',
    'إيقاف الأعمال كلها جودي محمود قبضت 200 جنيه',
    'وقف التنفيذ كله جودي محمود قبضت 200 جنيه',
    'جودي محمود قبضت 200 إيقاف الأعمال كلها',
    'عمر إيهاب قبض 200 جنيه إيقاف الأعمال كلها',
    'جودي محمود قبضت 200 جنيه يا بودي إيقاف الأعمال كلها',
    'جودي محمود قبضت 200 جنيه لو سمحت وقف التنفيذ كله',
    // neighbors (already refusal before R84)
    'جودي محمود دفعت 200 جنيه وقف التنفيذ كله',
    'جودي محمود دفعت 200 جنيه إيقاف الأعمال كلها',
    'وقف التنفيذ كله',
    'إيقاف الأعمال كلها',
    'امسح جودي محمود وقف التنفيذ كله']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف التنفيذ كله/إيقاف الأعمال كلها قبضت');

// 4) Pronouns سلمت/قدمت الملخصات كلها النهاردة
// (+double suffix/leading النهاردة); plain neighbor.
{
  for (const q of ['هي سلمت الملخصات كلها النهاردة يا بودي',
    'هي قدمت الملخصات كلها النهاردة يا بودي',
    'هي سلمت الملخصات كلها النهاردة خلاص',
    'هي قدمت الملخصات كلها النهاردة خلاص',
    'هي سلمت الملخصات كلها النهاردة في الحصة',
    'هي قدمت الملخصات كلها النهاردة في الحصة',
    'النهاردة هي سلمت الملخصات كلها',
    'النهاردة هي قدمت الملخصات كلها',
    'هي سلمت كل الملخصات النهاردة يا بودي',
    'جودي محمود سلمت الملخصات كلها النهاردة يا بودي',
    'جودي محمود قدمت الملخصات كلها النهاردة خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو سلم الملخصات كلها النهاردة يا بودي',
    'النهاردة هو قدم الملخصات كلها'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما سلمتش الملخصات كلها النهاردة يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الملخصات كلها النهاردة خلاص', snap, hF)), hw('l5', 's1', false));
  for (const q of ['هي سلمت الملخصات كلها النهاردة يا بودي'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors (already hw before R84)
  assert.deepEqual(acts(cmd('هي سلمت الملخصات كلها النهاردة', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي قدمت الملخصات كلها النهاردة', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي سلمت الملخصات كلها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير سلمت/قدمت الملخصات كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة النسيج', 'هندسة النسيج الحديثة',
    'اللغة الأردية', 'اللغة الأردية الحديثة', 'الأردية', 'النسيج',
    'علم الإنسان', 'علم الإنسان الحديث', 'الإنسان']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة النسيج 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأردية 9')), grade('l5', 's1', 9));
  // neighbor (already grade before R84)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة التعدين 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة النسيج/اللغة الأردية/علم الإنسان');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها حفل مدرسي الجاي', hF, 'lf1'],
    ['هي عندها عرض مسرحي مدرسي الجاي', hF, 'lf1'],
    ['هي عندها احتفال مدرسي الجاي', hF, 'lf1'],
    ['هي عندها حفل مدرسي الجاية', hF, 'lf1'],
    ['هي عندها عرض مسرحي مدرسي الجاية', hF, 'lf1'],
    ['هي عندها احتفال مدرسي الجاية', hF, 'lf1'],
    ['هي عندها حفل الجاي', hF, 'lf1'],
    ['هي عندها احتفال الجاي', hF, 'lf1'],
    ['هي عندها الحفل المدرسي الجاي', hF, 'lf1'],
    ['هي عندها العرض المسرحي المدرسي الجاي', hF, 'lf1'],
    ['هي عندها حفل مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها عرض مسرحي مدرسي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها حفل مدرسي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده احتفال مدرسي الجاي', [], 'lof'],
    // neighbors (already exempt before R84)
    ['هي عندها حفلة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها عرض مدرسي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها حفل مدرسي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي حفل/عرض مسرحي/احتفال مدرسي الجاي');

// 7) Facts آخر مبلغ/سداد سددته منها (+يا بودي/
// بالظبط/منها سددته/named+منها); plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ سددته منها كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['يا بودي آخر مبلغ سددته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد سددته منها كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته منها كان إمتى بالظبط؟', hF, /2026-12-15/],
    ['آخر سداد منها سددته كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ منها سددته كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته جودي محمود منها كان إمتى؟', [], /2026-12-15/],
    ['آخر سداد سددته جودي محمود منها كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ سدده منه كان إمتى يا بودي؟', hM, /2026-12-17/],
    ['آخر سداد منه سدده كان إمتى؟', hM, /2026-12-17/],
    // neighbors (already answered before R84)
    ['آخر مبلغ سددته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر سداد سددته منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ سددته كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ سددته منها/سداد سددته منها');

// 8) Compound minutes قبل العشا/بعد المغرب +
// واحدة وخمسة وثلاثين ظهراً (ضيف/ليها/الظهر/يا
// بودي forms; plain حصة لX بكرة neighbor, never
// 01:35/01:05).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة وخمسة وثلاثين ظهراً', '13:35', []],
    ['حصة ليها بكرة واحدة وخمسة وثلاثين ظهراً', '13:35', hF],
    ['ضيف حصة ليها بكرة واحدة وخمسة وثلاثين ظهراً', '13:35', hF],
    ['حصة لجودي محمود بكرة واحدة وخمسة وثلاثين الظهر', '13:35', []],
    ['حصة لجودي محمود بكرة واحدة وخمسة وثلاثين الضهر', '13:35', []],
    ['يا بودي حصة لجودي محمود بكرة واحدة وخمسة وثلاثين ظهراً', '13:35', []],
    ['حصة لجودي محمود بكرة سبعة وخمسة وثلاثين قبل العشا يا بودي', '19:35', []],
    ['يا بودي حصة لجودي محمود بكرة سبعة وخمسة وثلاثين قبل العشا', '19:35', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وخمسة وثلاثين قبل العشا', '19:35', []],
    ['حصة ليها بكرة سبعة وخمسة وثلاثين قبل العشا', '19:35', hF],
    ['ضيف حصة لجودي محمود بكرة ستة وخمسة وثلاثين بعد المغرب', '18:35', []],
    ['حصة ليها بكرة ستة وخمسة وثلاثين بعد المغرب', '18:35', hF],
    ['حصة لجودي محمود بكرة ستة وخمسة وثلاثين بعد المغرب يا بودي', '18:35', []],
    ['حصة لجودي محمود بكرة سبعة إلا خمسة وثلاثين قبل العشا', '18:25', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وثلاثين قبل العشا', '19:30', []],
    ['حصة ليها بكرة ستة وثلاثين بعد المغرب', '18:30', hF],
    // neighbors (already correct before R84)
    ['حصة لجودي محمود بكرة سبعة وخمسة وثلاثين قبل العشا', '19:35', []],
    ['حصة لجودي محمود بكرة ستة وخمسة وثلاثين بعد المغرب', '18:35', []],
    ['حصة لجودي محمود بكرة واحدة وخمسة وثلاثين ظهراً', '13:35', []],
    ['حصة لجودي محمود بكرة واحدة وأربعة وثلاثين ظهراً', '13:34', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة قبل العشا/بعد المغرب المركبة');

// 9) Portal وصول ولي الأمر اتقفل/
// vormundzugang_blockiert (all four guards;
// guardian_access_blocked/student_access_blocked +
// bool/stamp already covered).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'وصول ولي الأمر اتقفل' },
    { status: 'وصول ولي الأمر اتقفل نهائيا' },
    { status: 'وصول_ولي_الأمر_اتقفل' },
    { status: 'وصول_ولي_الأمر_اتقفل_نهائيا' },
    { status: 'vormundzugang_blockiert' },
    // neighbors (already gone before R84)
    { status: 'guardian_access_blocked' },
    { status: 'student_access_blocked' },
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
console.log('ok portal وصول ولي الأمر اتقفل');
console.log('review23Round84Boody20261221: all passed');
