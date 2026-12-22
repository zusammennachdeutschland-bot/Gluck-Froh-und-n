/**
 * Review23 ROUND129 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-128 (checklist R127+R128). Probe-verified
 * before fix: الإبداعي/الإبداعية (task probe) already worked
 * (R117) in exception/pronoun/future — kept as neighbours,
 * fresh adjective الاستكشافي instead; 9/9 fresh groups
 * FAILING (الاستكشافي exception/pronoun/future NULL-or-wrong,
 * جدران PAYMENT, اتناشر سنة NULL/delete-executes, fresh
 * subjects هندسة الخرسانة/اللغة الكتالانية الحديثة/علم النحل
 * PAYMENT, اتسوى NULL, واحد وأربعين NULL/clarify, kellner
 * الجرسونة/صاحب المطعم/صاحبة المطعم statuses resurrected
 * in all four guards); التطويري (R128) + koch base/الطباخ
 * (R128) already worked, kept as neighbours.
 * Fresh: المعسكر/المخيم الاستكشافي الشتوي + الأنشطة
 * الاستكشافية ما عدا/غير; جدران/جدار/جدارين corrections;
 * وقف الأعمال اتناشر سنة/إيقاف التنفيذ اتناشر سنة;
 * هي سلمت/قدمت الأنشطة الاستكشافية كلها;
 * هندسة الخرسانة/اللغة الكتالانية الحديثة/علم النحل 9;
 * معسكر استكشافي شتوي الجاي;
 * آخر مبلغ اتسوى لي/آخر تسوية منها; واحد وأربعين وخمسين
 * compound; kellner_access_gesperrt/وصول الجرسون اتقفل
 * four guards (الجرسونة/صاحب المطعم/صاحبة المطعم subforms).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round129Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الاستكشافي الشتوي/
// المخيم الاستكشافي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر استكشافي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم استكشافي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
    // neighbors (R128 التطويري + R117 الإبداعي, both already worked)
    'شاركوا في المعسكر التطويري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التطويري الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التطويري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإبداعي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  // التعليمي already worked (R114 neighbour)
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التدريبي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent')); // R127 neighbour
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التأهيلي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent')); // R126 neighbour
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التعليمي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم سلموا الأنشطة التعليمية ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كلهم سلموا الأنشطة الإبداعية ما عدا عمر إيهاب')), hw('lo0', 's2', false)); // R117 neighbour
  assert.deepEqual(acts(cmd('محدش سلم الأنشطة الإبداعية غير عمر إيهاب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الاستكشافي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الاستكشافي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الاستكشافي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر استكشافي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الاستكشافي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الاستكشافي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم الاستكشافي الشتوي غير عمر إيهاب',
    // neighbors (R128 + R117)
    'محدش شارك في المعسكر التطويري الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الإبداعي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الاستكشافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الاستكشافية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الاستكشافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الاستكشافية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الاستكشافية غير عمر إيهاب',
    'محدش قدم الأنشطة الاستكشافية غير عمر إيهاب',
    'محدش سلم الأنشطة الاستكشافية غير عمر إيهاب',
    'محدش قدم الأنشطة الاستكشافية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الاستكشافي الشتوي/المخيم الاستكشافي الشتوي');

// 2) Corrections جدران/جدار/جدارين (first wins),
// حصة تسعة جدار عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 جدران 9', 'جودي محمود جابت 8 جدار 9',
    'جودي محمود جابت 8 جدارين 9',
    'جودي محمود جابت ثمانية جدار تسعة',
    'جودي محمود جابت ثمانية جدران تسعة',
    'جودي محمود جابت في هندسة الخرسانة 8 جدار 9',
    'جودي محمود جابت 8 جدار 9 في هندسة الخرسانة',
    'جودي محمود جابت في اللغة الكتالانية الحديثة 8 جدران 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة جدار عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة جدران عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة جدار عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جدار عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة جدار اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جدار عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جدار عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 جدران 9', 'جودي محمود جابت 8 جدار 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فصول 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سقف 9')), grade('l5', 's1', 8)); // R128 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سقف عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سلم 9')), grade('l5', 's1', 8)); // R127 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شباك 9')), grade('l5', 's1', 8)); // R126 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أبواب 9')), grade('l5', 's1', 8)); // R125 neighbour
}
console.log('ok جدران/جدار/حصة تسعة جدار عشرة');

// 3) Stop وقف الأعمال اتناشر سنة/إيقاف التنفيذ اتناشر سنة
// + اتناشر سنة before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال اتناشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتناشر سنة', hF],
    ['وقف الأعمال اتناشر سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ اتناشر سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتناشر سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال اتناشر سنة', hF],
    ['من فضلك وقف الأعمال اتناشر سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتناشر سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال اتناشر سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ اتناشر سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ اتناشر سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال اتناشر سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال اتناشر سنة', []],
    ['وقف الأعمال اتناشر سنة', []],
    ['إيقاف التنفيذ اتناشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال اتناشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتناشر سنة', hF],
    ['وقف الأعمال اتناشر سنة قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ اتناشر سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتناشر سنة', []],
    ['إيقاف التنفيذ اتناشر سنة', []],
    ['امسح جودي محمود وقف الأعمال اتناشر سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ اتناشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال اتناشر سنة', hF],
    ['وقف الأعمال اتناشر سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال إتناشر سنة', hF],
    ['إيقاف التنفيذ إتناشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال اثناشر سنة', hF],
    ['إيقاف التنفيذ اثناشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنعشر سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتناشر سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتناشر سنين', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  // weak تمام never executes a dangerous action
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال اتناشر سنة/إيقاف التنفيذ اتناشر سنة قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الاستكشافية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الاستكشافية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الاستكشافية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الاستكشافية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الاستكشافية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الاستكشافية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الاستكشافية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الاستكشافية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص',
    // neighbors (R128 التطويرية + R117 الإبداعية)
    'هي سلمت الأنشطة التطويرية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التطويرية كلها النهاردة يا بودي خلاص',
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي', snap, hF)), hw('l5', 's1', true)); // R114 neighbour
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الاستكشافية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الاستكشافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الاستكشافية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الخرسانة', 'هندسة الخرسانة الحديثة',
    'اللغة الكتالانية الحديثة', 'الكتالانية الحديثة', 'الخرسانة القديمة',
    'علم النحل', 'النحل', 'هندسة الخرسانة القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الخرسانة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الكتالانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النحل تسعة')), grade('l5', 's1', 9));
  // neighbor (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الرياح 9')), grade('l5', 's1', 9)); // R128 neighbor
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المجرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم القشريات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة القنوات 9')), grade('l5', 's1', 9)); // R127 neighbor
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الألبانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البلازما 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الويلزية الحديثة 9')), grade('l5', 's1', 9)); // R124 neighbor
}
console.log('ok هندسة الخرسانة/اللغة الكتالانية الحديثة/علم النحل');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر استكشافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم استكشافي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر استكشافي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم استكشافي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الاستكشافي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الاستكشافي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر استكشافي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم استكشافي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم استكشافي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر استكشافي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R128 تطويري + R117 إبداعي)
    ['هي عندها معسكر تطويري شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تطويري شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم استكشافي شتوي بكرة', snap, hF)?.actions?.length);
  assert.deepEqual((cmd('هي عندها معسكر تعليمي شتوي الجاي', snap, hF)?.actions || []).map((a: any) => [a.type, a.lessonId]), [['exempt_lesson', 'lf1']]); // R114 neighbour
}
console.log('ok مستقبلي معسكر استكشافي شتوي/مخيم استكشافي شتوي الجاي');

// 7) Facts آخر مبلغ اتسوى لي منها بالظبط كان إمتى /
// آخر تسوية منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتسوى لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسوية منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسوى لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تسوية منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسوى لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسوية منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسوى لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتسوى لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتسوى لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتسوات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتسوي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R124)
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتمضى لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R128 neighbor
    ['آخر إمضاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R123 neighbor
    ['آخر مبلغ اتأشر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R127 neighbor
    ['آخر تأشيرة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتختم لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R126 neighbor
    ['آخر ختمة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R125 neighbor
    ['آخر توثيقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتسوى لي منها بالظبط/تسوية منها يا بودي');

// 8) Compound واحد وأربعين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// 05:50 (41%12=5, ظهراً 17:50), إلا خمسين بالليل 04:10;
// تمانية وتلاتين/تسعة وعشرين kin neighbors).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحد وأربعين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين بالليل', '05:50', []],
    ['حصة ليها بكرة واحد وأربعين وخمسين بالليل', '05:50', hF],
    ['ضيف حصة ليها بكرة واحد وأربعين وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين الصبح', '05:50', []],
    ['ضيف حصة لجودي محمود بكرة واحد وأربعين وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة واحد وأربعين وخمسين الصبح', '05:50', hF],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين العشا', '05:50', []],
    ['حصة ليها بكرة واحد وأربعين وخمسين المغرب', '05:50', hF],
    ['حصة لجودي محمود بكرة واحد وأربعين إلا خمسين بالليل', '04:10', []],
    ['حصة ليها بكرة واحد وأربعين إلا خمسين بالليل', '04:10', hF],
    ['حصة لجودي محمود بكرة الساعة واحد وأربعين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين بالليل', '05:50', []],
    ['ضيف حصة لجودي محمود بكرة واحد وأربعين وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة واحد وأربعين وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة واحد وأربعين إلا خمسين بالليل', '04:10', []],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين ظهراً', '17:50', []],
    ['حصة ليها بكرة واحد وأربعين وخمسين ظهراً', '17:50', hF],
    // neighbors (أربعين R128 + تسعة وتلاتين R127 + تلاتين/تسعة وعشرين compound)
    ['حصة لجودي محمود بكرة أربعين وخمسين بالليل', '04:50', []], // R128 neighbor
    ['حصة ليها بكرة أربعين وخمسين بالليل', '04:50', hF],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين بالليل', '03:50', []], // R127 neighbor
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []], // R124 neighbor
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين بالليل', '02:50', []], // R126 neighbor
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين بالليل', '01:50', []], // R125 neighbor
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []], // R123 neighbor
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحد وأربعين وخمسين بالليل/الصبح المركبة');

// 9) Portal kellner_access_gesperrt kin / وصول الجرسون
// اتقفل نهائيا / kellnerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// kellner_access_gesperrt/kellnerzugang_gesperrt/
// وصول الجرسون اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { kellner_access_gesperrt: true },
    { kellner_access_gesperrt_at: '2026-12-01' },
    { kellnerAccessGesperrt: true },
    { kellnerAccessGesperrtAt: '2026-12-01' },
    { kellnerzugang_gesperrt: true },
    { kellnerzugang_gesperrt_at: '2026-12-01' },
    { status: 'kellner_access_gesperrt' },
    { status: 'kellner_portalzugang_gesperrt' },
    { status: 'kellner_portal_access_gesperrt' },
    { status: 'kellnerzugang_gesperrt' },
    { status: 'kellnerzugang_blockiert' },
    { status: 'وصول الجرسون اتقفل' },
    { status: 'وصول الجرسون اتقفل نهائيا' },
    { status: 'وصول_الجرسون_اتقفل' },
    { status: 'وصول_الجرسون_اتقفل_نهائيا' },
    { status: 'وصول جرسون اتقفل نهائيا' },
    { status: 'وصول_صاحب_المطعم_اتقفل_نهائيا' },
    { status: 'وصول جرسونة اتقفل نهائيا' },
    { status: 'وصول_جرسونة_اتقفل_نهائيا' },
    { status: 'وصول الجرسونة اتقفل نهائيا' },
    { status: 'وصول صاحب المطعم اتقفل نهائيا' },
    // neighbors (R123 weber)    { status: 'وصول صاحبة المطعم اتقفل نهائيا' },
    { status: 'وصول_صاحبة_المطعم_اتقفل_نهائيا' },
    { status: 'وصول صاحبة المطعم اتقفل نهائيا' },
    { status: 'وصول_صاحبة_المطعم_اتقفل_نهائيا' },
    // neighbors (R125 fischer + R124 weber)
    { koch_access_gesperrt: true }, // R128 neighbor
    { status: 'وصول الطباخ اتقفل نهائيا' },
    { status: 'وصول_صاحب_المطبخ_اتقفل_نهائيا' },
    { metzger_access_gesperrt: true }, // R127 neighbor
    { status: 'وصول الجزار اتقفل نهائيا' },
    { status: 'وصول_صاحب_الملحمة_اتقفل_نهائيا' },
    { baecker_access_gesperrt: true }, // R126 neighbor
    { status: 'وصول الخباز اتقفل نهائيا' },
    { status: 'وصول_صاحب_المخبز_اتقفل_نهائيا' },
    { fischer_access_gesperrt: true },
    { status: 'وصول الصياد اتقفل نهائيا' },
    { status: 'وصول_صاحب_المركب_اتقفل_نهائيا' },
    { weber_access_gesperrt: true },
    { weber_access_gesperrt_at: '2026-12-01' },
    { weberzugang_gesperrt: true },
    { weberzugang_gesperrt_at: '2026-12-01' },
    { weberAccessGesperrt: true },
    { weberAccessGesperrtAt: '2026-12-01' },
    { status: 'weber_access_gesperrt' },
    { status: 'weberzugang_gesperrt' },
    { status: 'وصول النساج اتقفل نهائيا' },
    { weber_access_gesperrt: true },
    { weberzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول النساج اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ kellner_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kellner_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ kellnerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kellnerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ kellnerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ kellnerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الجرسون اتقفل نهائيا');
console.log('review23Round129Boody20261221: all passed');
