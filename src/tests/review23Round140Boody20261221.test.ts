/**
 * Review23 ROUND140 — Boody/students/portal. NEW only,
 * deduped vs R138+R139 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (التعريفي camp NULL /
 * حضروا present-wrong, الاستعدادي neighbour worked;
 * جرانيت/موكيت/سجاد/ستائر PAYMENT, lesson NULL; تلاتة
 * وعشرين سنة NULL both branches; أنشطة المعسكر التعريفي
 * كلها + الأنشطة التعريفية NULL; هندسة النباتات/اللغة
 * السويدية الحديثة/علم الأحياء البحرية PAYMENT, هندسة
 * النباتات البحرية/علم النباتات neighbours; معسكر
 * تعريفي شتوي الجاي NULL, استعدادي neighbour; اتلمح/
 * لمحة + اتراقب/رقابة NULL, اتشاف neighbour; واحد
 * وستين وخمسين NULL/clarify, ستين وخمسين neighbour;
 * knecht الوصيف/العبد/السايس absent in four guards,
 * الغلام neighbour).
 * Fresh: المعسكر/المخيم التعريفي الشتوي + الأنشطة
 * التعريفية ما عدا/غير; جرانيت/موكيت/سجاد/ستائر
 * corrections; وقف الأعمال تلاتة وعشرين سنة/إيقاف
 * التنفيذ تلاتة وعشرين سنة; هي سلمت/قدمت أنشطة
 * المعسكر التعريفي كلها; هندسة النباتات/اللغة
 * السويدية/الفنلندية/الأيسلندية الحديثة/علم الأحياء
 * البحرية/علم الكيمياء العضوية 9; معسكر تعريفي شتوي
 * الجاي; آخر مبلغ اتلمح لي/آخر لمحة + اتراقب/رقابة
 * منها; واحد وستين وخمسين compound (ليها+ظهراً+إلا
 * خمسين); knecht وصول الوصيف/العبد/السايس اتقفل
 * four guards (bare + نهائيا).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round140Boody20261221.test.ts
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


// 1) Exception المعسكر/المخيم التعريفي/التعريفي الشتوي + الأنشطة التعريفية
{
  for (const q of ['شاركوا في المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تعريفي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التعريفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تعريفي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التعريفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تعريفي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التعريفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تعريفي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التعريفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التأسيسي الشتوي ما عدا عمر إيهاب', // R138 neighbour
    'حضروا المخيم الإعدادي الشتوي ما عدا عمر إيهاب']) // R137 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التعريفي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التعريفي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التعريفي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تعريفي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التعريفي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التعريفي الشتوي ما عدا عمر إيهاب',
    'محدش شارك في المعسكر التعريفي الشتوي غير عمر إيهاب',
    'محدش شارك في مخيم تعريفي شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التعريفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التعريفي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التعريفي الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التأسيسي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التعريفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التعريفية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التعريفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التعريفية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التأسيسية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التعريفية غير عمر إيهاب',
    'محدش قدم الأنشطة التعريفية غير عمر إيهاب',
    'محدش سلم الأنشطة التعريفية غير عمر إيهاب',
    'محدش قدم الأنشطة التعريفية غير عمر إيهاب',
    'محدش سلم الأنشطة التأسيسية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء المعسكر التعريفي الشتوي');

// 2) Corrections جرانيت/موكيت/سجاد/ستائر
{
  for (const w of ['جرانيت', 'جرانيتات', 'جرانيتتين', 'موكيت', 'موكيتات', 'موكيتين',
    'سجاد', 'سجادات', 'سجادتين', 'ستائر', 'ستارة', 'ستارتين', 'ستايرتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية جرانيت تسعة',
    'جودي محمود جابت في هندسة النباتات 8 جرانيت 9',
    'جودي محمود جابت 8 موكيت 9 في هندسة النباتات',
    'جودي محمود جابت في اللغة السويدية الحديثة 8 سجاد 9',
    'جودي محمود جابت في علم الأحياء البحرية 8 ستائر 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['جرانيت', 'جرانيتات', 'موكيت', 'موكيتات', 'سجاد', 'ستائر', 'ستارة'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة جرانيت عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جرانيت عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة موكيت اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سجاد عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة ستائر عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 رخام 9')), grade('l5', 's1', 8)); // R139 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بلاط 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أرضية 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أسوار 9')), grade('l5', 's1', 8)); // R137 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة بلاط عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok جرانيت/موكيت/سجاد/ستائر/حصة تسعة جرانيت عشرة');

// 3) Stop وقف الأعمال تلاتة وعشرين سنة/إيقاف التنفيذ تلاتة وعشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلاتة وعشرين سنة', hF],
    ['وقف الأعمال تلاتة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تلاتة وعشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلاتة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تلاتة وعشرين سنة', hF],
    ['من فضلك وقف الأعمال تلاتة وعشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلاتة وعشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تلاتة وعشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلاتة وعشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلاتة وعشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تلاتة وعشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تلاتة وعشرين سنة', []],
    ['وقف الأعمال تلاتة وعشرين سنة', []],
    ['إيقاف التنفيذ تلاتة وعشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال تلاتة وعشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تلاتة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تلاتة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وعشرين سنين', hF],
    ['إيقاف التنفيذ تلاتة وعشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلاتة وعشرين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثة وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلات وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ثلاث وعشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتة وعشرون سنة', hF],
    ['وقف الأعمال ثلاث وعشرين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال اتنين وعشرين سنة', 'وقف الأعمال اتنين وعشرين سنة']) { // R138 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال تلاتة وعشرين سنة/إيقاف التنفيذ تلاتة وعشرين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الشتوي/التعريفي كلها (+ الأنشطة التعريفية)
{
  for (const q of ['هي سلمت أنشطة المعسكر الشتوي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الشتوي كلها النهاردة يا بودي',
    'هي سلمت أنشطة المخيم الشتوي كلها النهاردة يا بودي خلاص',
    'هي سلمت أنشطة المعسكر التعريفي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر التعريفي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم التعريفي كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر التعريفي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم التعريفي كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التعريفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التعريفية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التعريفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التعريفية كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الشتوي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الشتوي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التعريفية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر كلها النهاردة يا بودي', // R138 neighbour
    'هي سلمت الأنشطة الاستعدادية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الشتوي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الشتوي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التعريفية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الشتوي كلها');

// 5) Subjects هندسة النباتات/اللغة السويدية الحديثة/علم الأعشاب البرية/علم النباتات البحرية
{
  for (const kind of ['هندسة النباتات', 'هندسة النباتات الحديثة',
    'هندسة النباتات البرية', 'اللغة السويدية الحديثة', 'السويدية الحديثة',
    'اللغة الفنلندية الحديثة', 'الفنلندية الحديثة', 'اللغة الأيسلندية الحديثة',
    'الأيسلندية الحديثة', 'علم الأحياء البحرية', 'الأحياء البحرية',
    'هندسة الأحياء', 'علم الكيمياء العضوية', 'الكيمياء العضوية',
    'اللغة السويدية', 'اللغة الفنلندية']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة النباتات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة السويدية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأحياء البحرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الأعشاب البرية 9')), grade('l5', 's1', 9)); // R138 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الدنماركية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النباتات البحرية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النباتات 9')), grade('l5', 's1', 9)); // probed neighbour
}
console.log('ok هندسة النباتات/اللغة السويدية الحديثة/علم الأحياء البحرية');

// 6) Future عندها معسكر تعريفي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تعريفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التعريفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تعريفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التعريفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تعريفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر التعريفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تعريفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التعريفي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التعريفي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها المخيم التعريفي الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تعريفي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تعريفي شتوي الجاي', [], 'lof'],
    ['هي عندها المعسكر الشتوي الجاي', hF, 'lf1'], // R138 neighbour
    ['هي عندها معسكر استعدادي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تعريفي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تعريفي شتوي الجاي');

// 7) Last money آخر مبلغ اتلمح لي منها / آخر لمحة منها
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتلمح لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر لمحة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلمح لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر لمحة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلمح لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر لمحة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلمح لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلمح لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلمح لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلمحت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلمحي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر لمحات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراقب لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر رقابة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراقبت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراقبي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر رقابات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر رقابة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتكشف لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R138 neighbour
    ['آخر كشفة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتشاف لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R137 neighbour
    ['آخر شوفة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتلمح لي منها بالظبط/لمحة منها يا بودي');

// 8) Compound واحد وستين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحد وستين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة واحد وستين وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة واحد وستين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة واحد وستين وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة واحد وستين وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة واحد وستين إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة واحد وستين إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة واحد وستين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة واحد وستين وخمسين ظهراً', '13:50', []],
    ['حصة ليها بكرة واحد وستين وخمسين ظهراً', '13:50', hF],
    ['حصة لجودي محمود بكرة واحد وستين إلا خمسين ظهراً', '12:10', []],
    ['حصة ليها بكرة واحد وستين إلا خمسين ظهراً', '12:10', hF],
    ['حصة لجودي محمود بكرة خمسين وخمسين بالليل', '02:50', []], // R138 neighbour
    ['حصة ليها بكرة خمسين وخمسين ظهراً', '02:50', hF],
    ['حصة لجودي محمود بكرة خمسين إلا خمسين بالليل', '01:10', []],
    ['حصة لجودي محمود بكرة ستين وخمسين بالليل', '00:50', []], // R139 neighbour
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين بالليل', '01:50', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحد وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الوصيف/العبد/السايس fresh;
// الأجير/الصبي neighbours)
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { knecht_access_gesperrt: true }, // base neighbour
    { knecht_access_gesperrt_at: '2026-12-01' },
    { knechtAccessGesperrt: true },
    { knechtAccessGesperrtAt: '2026-12-01' },
    { knechtzugang_gesperrt: true },
    { knechtzugang_gesperrt_at: '2026-12-01' },
    { status: 'knecht_access_gesperrt' },
    { status: 'knecht_portalzugang_gesperrt' },
    { status: 'knecht_portal_access_gesperrt' },
    { status: 'knechtzugang_gesperrt' },
    { status: 'knechtzugang_blockiert' },
    { status: 'وصول الوصيف اتقفل نهائيا' },
    { status: 'وصول الوصيف اتقفل' },
    { status: 'وصول_الوصيف_اتقفل_نهائيا' },
    { status: 'وصول_الوصيف_اتقفل' },
    { status: 'وصول وصيف اتقفل نهائيا' },
    { status: 'وصول_وصيف_اتقفل' },
    { status: 'وصول العبد اتقفل نهائيا' },
    { status: 'وصول العبد اتقفل' },
    { status: 'وصول_العبد_اتقفل_نهائيا' },
    { status: 'وصول_العبد_اتقفل' },
    { status: 'وصول عبد اتقفل نهائيا' },
    { status: 'وصول_عبد_اتقفل' },
    { status: 'وصول السايس اتقفل نهائيا' },
    { status: 'وصول السايس اتقفل' },
    { status: 'وصول_السايس_اتقفل_نهائيا' },
    { status: 'وصول_السايس_اتقفل' },
    { status: 'وصول سايس اتقفل نهائيا' },
    { status: 'وصول_سايس_اتقفل' },
    { status: 'وصول الأجير اتقفل نهائيا' }, // R138 neighbour
    { status: 'وصول_عامل_المنزل_اتقفل_نهائيا' },
    { status: 'وصول الغلام اتقفل نهائيا' },
    { magd_access_gesperrt: true }, // R137 neighbour
    { status: 'وصول الخدامة اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ knecht_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knecht_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الوصيف/العبد/السايس اتقفل نهائيا');
console.log('review23Round140Boody20261221: all passed');
