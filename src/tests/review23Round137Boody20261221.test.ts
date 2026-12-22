/**
 * Review23 ROUND137 — Boody/students/portal. NEW only,
 * deduped vs R135+R136 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (الإعدادي exception/
 * pronoun/future NULL, حضروا المخيم الإعدادي wrong card
 * present, ما سلمتش refusal; أسوار/سور/سورين + أقبية/قبو/
 * قبوين PAYMENT, lesson NULL, أعمدة neighbour worked;
 * عشرين سنة NULL both branches, امسح+عشرين deleted;
 * هندسة المحاجر/اللغة الاسكتلندية الحديثة/علم الطحالب
 * الذهبية PAYMENT, الأنفاق/الأيرلندية/الخضراء neighbours;
 * اتعاين لي/معاينة NULL, اتراجع/مراجعة neighbours;
 * تسعة وأربعين NULL/clarify; magd base + الخادمة
 * نهائيا/bare already worked neighbours, الخدامة/عاملة
 * المنزل/مدبرة المنزل/صاحبة+صاحب مكتب الخدمة + bare
 * خادمة resurrected in guards).
 * Fresh: المعسكر/المخيم الإعدادي الشتوي + الأنشطة
 * الإعدادية ما عدا/غير; أسوار/أقبية corrections;
 * وقف الأعمال عشرين سنة/إيقاف التنفيذ عشرين سنة;
 * هي سلمت/قدمت الأنشطة الإعدادية كلها;
 * هندسة المحاجر/اللغة الاسكتلندية الحديثة/علم الطحالب
 * الذهبية 9; معسكر إعدادي شتوي الجاي;
 * آخر مبلغ اتعاين لي/آخر معاينة منها; تسعة وأربعين وخمسين
 * compound (ليها+ظهراً+إلا خمسين);
 * magd_access_gesperrt/وصول الخدامة اتقفل four guards
 * (الخدامة/عاملة المنزل/مدبرة المنزل/صاحبة+صاحب مكتب
 * الخدمة subforms, bare + نهائيا).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round137Boody20261221.test.ts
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

// 1) Exception المعسكر/المخيم الإعدادي الشتوي + الأنشطة الإعدادية
{
  for (const q of ['شاركوا في المعسكر الإعدادي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الإعدادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر إعدادي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإعدادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم إعدادي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإعدادي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الإعدادي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الإعدادي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الإعدادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التجهيزي الشتوي ما عدا عمر إيهاب', // R136 neighbour
    'حضروا المخيم التجهيزي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التحضيري الشتوي ما عدا عمر إيهاب', // R135 neighbour
    'شاركوا في المعسكر الإبداعي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الإعدادي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الإعدادي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الإعدادي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر إعدادي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الإعدادي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الإعدادي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الإعدادي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الإعدادي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الإعدادي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الإعدادي الشتوي غير عمر إيهاب',
    'محدش حضر المخيم الإعدادي الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر التجهيزي الشتوي غير عمر إيهاب', // R136 neighbour
    'محدش شارك في المعسكر الإبداعي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الإعدادية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإعدادية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التجهيزية ما عدا عمر إيهاب']) // R136 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الإعدادية غير عمر إيهاب',
    'محدش قدم الأنشطة الإعدادية غير عمر إيهاب',
    'محدش سلم الأنشطة التجهيزية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء المعسكر الإعدادي الشتوي/المخيم الإعدادي الشتوي');

// 2) Corrections أسوار/سور/سورين + أقبية/قبو/قبوين
{
  for (const q of ['جودي محمود جابت 8 أسوار 9', 'جودي محمود جابت 8 سور 9',
    'جودي محمود جابت 8 سورين 9', 'جودي محمود جابت ثمانية سور تسعة',
    'جودي محمود جابت ثمانية أسوار تسعة',
    'جودي محمود جابت في هندسة المحاجر 8 سور 9',
    'جودي محمود جابت 8 سور 9 في هندسة المحاجر',
    'جودي محمود جابت في اللغة الاسكتلندية الحديثة 8 أسوار 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سور عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أسوار عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة سور عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  for (const q of ['جودي محمود جابت 8 أقبية 9', 'جودي محمود جابت 8 قبو 9',
    'جودي محمود جابت 8 قبوين 9', 'جودي محمود جابت ثمانية قبو تسعة'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة أقبية عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة قبو عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سور عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سور اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سور عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سور عشرين ظهراً')), add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 أسوار 9', 'جودي محمود جابت 8 قبو 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 درابزين 9')), grade('l5', 's1', 8)); // R136 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أقواس 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أعمدة 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مصاعد 9')), grade('l5', 's1', 8)); // R135 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة درابزين عشرة بالليل')), add('2026-12-19', '22:00'));
}
console.log('ok أسوار/سور/أقبية/حصة تسعة سور عشرة');

// 3) Stop وقف الأعمال عشرين سنة/إيقاف التنفيذ عشرين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال عشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عشرين سنة', hF],
    ['وقف الأعمال عشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عشرين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عشرين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال عشرين سنة', hF],
    ['من فضلك وقف الأعمال عشرين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عشرين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال عشرين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عشرين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عشرين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال عشرين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال عشرين سنة', []],
    ['وقف الأعمال عشرين سنة', []],
    ['إيقاف التنفيذ عشرين سنة', []],
    ['امسح جودي محمود وقف الأعمال عشرين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ عشرين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال عشرين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال عشرين سنين', hF],
    ['إيقاف التنفيذ عشرين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال عشرين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عشرين سنوات', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تسعتاشر سنة', 'وقف الأعمال تسعتاشر سنة']) { // R136 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال عشرين سنة/إيقاف التنفيذ عشرين سنة');

// 4) Pronouns هي سلمت/قدمت الأنشطة الإعدادية كلها
{
  for (const q of ['هي سلمت الأنشطة الإعدادية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإعدادية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الإعدادية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الإعدادية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإعدادية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الإعدادية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الإعدادية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الإعدادية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الإعدادية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التجهيزية كلها النهاردة يا بودي', // R136 neighbour
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإعدادية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإعدادية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الإعدادية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الإعدادية كلها');

// 5) Subjects هندسة المحاجر/اللغة الاسكتلندية الحديثة/علم الطحالب الذهبية
{
  for (const kind of ['هندسة المحاجر', 'هندسة المحاجر الحديثة',
    'اللغة الاسكتلندية الحديثة', 'الاسكتلندية الحديثة', 'المحاجر القديمة',
    'علم الطحالب الذهبية', 'الطحالب الذهبية', 'هندسة المحاجر القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة المحاجر 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الاسكتلندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب الذهبية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الآبار 9')), grade('l5', 's1', 9)); // R136 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الفريزية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب الصفراء 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الأنفاق 9')), grade('l5', 's1', 9)); // probed neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأيرلندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب الخضراء 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة المحاجر/اللغة الاسكتلندية الحديثة/علم الطحالب الذهبية');

// 6) Future عندها معسكر إعدادي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر إعدادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إعدادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إعدادي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم إعدادي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الإعدادي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الإعدادي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إعدادي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم إعدادي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم إعدادي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر إعدادي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر تجهيزي شتوي الجاي', hF, 'lf1'], // R136 neighbour
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم إعدادي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر إعدادي شتوي/مخيم إعدادي شتوي الجاي');

// 7) Last money آخر مبلغ اتعاين لي منها / آخر معاينة منها
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتعاين لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر معاينة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعاين لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر معاينة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعاين لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر معاينة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتعاين لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتعاين لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتعاين لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتعاينت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتعايني منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر معاينات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتفحص لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R136 neighbour
    ['آخر فحصة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتعاين لي منها بالظبط/معاينة منها يا بودي');

// 8) Compound تسعة وأربعين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تسعة وأربعين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة تسعة وأربعين وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة تسعة وأربعين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة تسعة وأربعين وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة تسعة وأربعين وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة تسعة وأربعين إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة تسعة وأربعين إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة تسعة وأربعين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة تسعة وأربعين وخمسين ظهراً', '01:50', []],
    ['حصة ليها بكرة تسعة وأربعين وخمسين ظهراً', '01:50', hF],
    ['حصة لجودي محمود بكرة تسعة وأربعين إلا خمسين ظهراً', '00:10', []],
    ['حصة ليها بكرة تسعة وأربعين إلا خمسين ظهراً', '00:10', hF],
    ['حصة لجودي محمود بكرة تمانية وأربعين وخمسين بالليل', '00:50', []], // R136 neighbour
    ['حصة ليها بكرة تمانية وأربعين وخمسين ظهراً', '00:50', hF],
    ['حصة لجودي محمود بكرة تمانية وأربعين إلا خمسين بالليل', '23:10', []],
    ['حصة لجودي محمود بكرة سبعة وأربعين وخمسين بالليل', '11:50', []], // R135 neighbour
    ['حصة ليها بكرة سبعة وأربعين وخمسين ظهراً', '23:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تسعة وأربعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal magd subforms (الخادمة base worked neighbour;
 // الخدامة/عاملة المنزل/مدبرة المنزل/صاحبة+صاحب مكتب الخدمة fresh)
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { magd_access_gesperrt: true }, // base neighbour
    { magd_access_gesperrt_at: '2026-12-01' },
    { magdAccessGesperrt: true },
    { magdAccessGesperrtAt: '2026-12-01' },
    { magdzugang_gesperrt: true },
    { magdzugang_gesperrt_at: '2026-12-01' },
    { status: 'magd_access_gesperrt' },
    { status: 'magd_portalzugang_gesperrt' },
    { status: 'magd_portal_access_gesperrt' },
    { status: 'magdzugang_gesperrt' },
    { status: 'magdzugang_blockiert' },
    { status: 'وصول الخادمة اتقفل نهائيا' }, // neighbour
    { status: 'وصول الخادمة اتقفل' },
    { status: 'وصول خادمة اتقفل نهائيا' },
    { status: 'وصول خادمة اتقفل' },
    { status: 'وصول_خادمة_اتقفل' },
    { status: 'وصول الخدامة اتقفل نهائيا' },
    { status: 'وصول الخدامة اتقفل' },
    { status: 'وصول_الخدامة_اتقفل_نهائيا' },
    { status: 'وصول_الخدامة_اتقفل' },
    { status: 'وصول خدامة اتقفل نهائيا' },
    { status: 'وصول_خدامة_اتقفل' },
    { status: 'وصول عاملة المنزل اتقفل نهائيا' },
    { status: 'وصول عاملة المنزل اتقفل' },
    { status: 'وصول_عاملة_المنزل_اتقفل_نهائيا' },
    { status: 'وصول_عاملة_المنزل_اتقفل' },
    { status: 'وصول عاملة منزل اتقفل نهائيا' },
    { status: 'وصول_عاملة_منزل_اتقفل_نهائيا' },
    { status: 'وصول مدبرة المنزل اتقفل نهائيا' },
    { status: 'وصول مدبرة المنزل اتقفل' },
    { status: 'وصول_مدبرة_المنزل_اتقفل_نهائيا' },
    { status: 'وصول_مدبرة_المنزل_اتقفل' },
    { status: 'وصول مدبرة منزل اتقفل نهائيا' },
    { status: 'وصول_مدبرة_منزل_اتقفل_نهائيا' },
    { status: 'وصول صاحبة مكتب الخدمة اتقفل نهائيا' },
    { status: 'وصول صاحبة مكتب الخدمة اتقفل' },
    { status: 'وصول_صاحبة_مكتب_الخدمة_اتقفل_نهائيا' },
    { status: 'وصول_صاحبة_مكتب_الخدمة_اتقفل' },
    { status: 'وصول صاحب مكتب الخدمة اتقفل نهائيا' },
    { status: 'وصول صاحب مكتب الخدمة اتقفل' },
    { status: 'وصول_صاحب_مكتب_الخدمة_اتقفل_نهائيا' },
    { status: 'وصول_صاحب_مكتب_الخدمة_اتقفل' },
    { putzfrau_access_gesperrt: true }, // R136 neighbour
    { status: 'وصول المنظفة اتقفل نهائيا' },
    { status: 'وصول_الشغالة_اتقفل_نهائيا' },
    { gaertner_access_gesperrt: true }, // R135 neighbour
    { status: 'وصول البستانية اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ magd_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ magd_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ magdAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ magdAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ magdzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ magdzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخدامة/عاملة المنزل اتقفل نهائيا');
console.log('review23Round137Boody20261221: all passed');
