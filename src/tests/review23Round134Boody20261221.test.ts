/**
 * Review23 ROUND134 — Boody/students/portal. NEW only,
 * deduped vs R132+R133 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (التمهيدي exception/
 * pronoun/future NULL, رفوف PAYMENT, سبعتاشر سنة NULL
 * both branches, اللغة الغاليسية الحديثة/علم الطحالب
 * الحمراء PAYMENT (هندسة التعدين/الحديثة + علم الطحالب
 * already worked, neighbours; التعدين القديمة PAYMENT),
 * اتجرد لي/جردة NULL, ستة وأربعين NULL/clarify,
 * baecker الفرانة + صاحبة المخبز bare (no نهائيا)
 * resurrected in all four guards — baecker/الخباز/الفران
 * نهائيا + صاحب/صاحبة المخبز نهائيا + صاحب المخبز bare
 * already worked, neighbours; التحضيري alt probed
 * also NULL, kept التمهيدي fresh);
 * التشجيعي (R133) + التحفيزي (R132) neighbours.
 * Fresh: المعسكر/المخيم التمهيدي الشتوي + الأنشطة
 * التمهيدية ما عدا/غير; رفوف/رف/رفين corrections;
 * وقف الأعمال سبعتاشر سنة/إيقاف التنفيذ سبعتاشر سنة;
 * هي سلمت/قدمت الأنشطة التمهيدية كلها;
 * هندسة التعدين/اللغة الغاليسية الحديثة/علم الطحالب
 * الحمراء 9; معسكر تمهيدي شتوي الجاي;
 * آخر مبلغ اتجرد لي/آخر جردة منها; ستة وأربعين وخمسين
 * compound (pronoun ليها+ظهراً+إلا خمسين);
 * baecker_access_gesperrt/وصول الفران اتقفل four
 * guards (صاحب المخبز/صاحبة المخبز/الفرانة
 * subforms).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round134Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التمهيدي الشتوي/
// المخيم التمهيدي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التمهيدي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التمهيدي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تمهيدي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التمهيدي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تمهيدي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التمهيدي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التمهيدي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التمهيدي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التمهيدي الشتوي ما عدا عمر إيهاب',
    // neighbors (R129 الاستكشافي + R131 التشاركي + R117 الإبداعي)
    'شاركوا في المعسكر التفاعلي الشتوي ما عدا عمر إيهاب', // R132 neighbour
    'حضروا المخيم التفاعلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر التشاركي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب', // R129 neighbour
    'حضروا المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التشاركي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التشاركي الشتوي ما عدا عمر إيهاب',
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
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التمهيدي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التمهيدي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التمهيدي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تمهيدي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التمهيدي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التمهيدي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التمهيدي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التمهيدي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التمهيدي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التمهيدي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التمهيدي الشتوي غير عمر إيهاب',
    // neighbors (R128 + R117)
    'محدش شارك في المعسكر التفاعلي الشتوي غير عمر إيهاب', // R132 neighbour
    'محدش شارك في المعسكر التشاركي الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الاستكشافي الشتوي غير عمر إيهاب', // R129 neighbour
    'محدش شارك في المعسكر الإبداعي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التمهيدية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التمهيدية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التمهيدية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التمهيدية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التمهيدية غير عمر إيهاب',
    'محدش قدم الأنشطة التمهيدية غير عمر إيهاب',
    'محدش سلم الأنشطة التمهيدية غير عمر إيهاب',
    'محدش قدم الأنشطة التمهيدية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التشجيعي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent')); // R133 neighbour
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التحفيزي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent')); // R132 neighbour
  assert.deepEqual(acts(cmd('كلهم سلموا الأنشطة التحفيزية ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التمهيدي الشتوي/المخيم التمهيدي الشتوي');

// 2) Corrections رفوف/رف/رفين (first wins),
// حصة تسعة رف عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 رفوف 9', 'جودي محمود جابت 8 رف 9',
    'جودي محمود جابت 8 رفين 9',
    'جودي محمود جابت ثمانية رف تسعة',
    'جودي محمود جابت ثمانية رفوف تسعة',
    'جودي محمود جابت في هندسة التعدين 8 رف 9',
    'جودي محمود جابت 8 رف 9 في هندسة التعدين',
    'جودي محمود جابت في اللغة الغاليسية الحديثة 8 رفوف 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة رف عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة رفوف عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة رف عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رف عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة رف اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رف عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رف عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 رفوف 9', 'جودي محمود جابت 8 رف 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أدراج 9')), grade('l5', 's1', 8)); // R133 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شرفة 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شرفة عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فصول 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سقف 9')), grade('l5', 's1', 8)); // R128 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 نوافذ 9')), grade('l5', 's1', 8)); // R132 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 جدار 9')), grade('l5', 's1', 8)); // R129 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جدار عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سقف عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سلم 9')), grade('l5', 's1', 8)); // R127 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شباك 9')), grade('l5', 's1', 8)); // R126 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أبواب 9')), grade('l5', 's1', 8)); // R125 neighbour
}
console.log('ok رفوف/رف/حصة تسعة رف عشرة');

// 3) Stop وقف الأعمال سبعتاشر سنة/إيقاف التنفيذ سبعتاشر سنة
// + سبعتاشر سنة before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سبعتاشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعتاشر سنة', hF],
    ['وقف الأعمال سبعتاشر سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبعتاشر سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعتاشر سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعتاشر سنة', hF],
    ['من فضلك وقف الأعمال سبعتاشر سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعتاشر سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سبعتاشر سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعتاشر سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبعتاشر سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سبعتاشر سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سبعتاشر سنة', []],
    ['وقف الأعمال سبعتاشر سنة', []],
    ['إيقاف التنفيذ سبعتاشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعتاشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعتاشر سنة', hF],
    ['وقف الأعمال سبعتاشر سنة قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبعتاشر سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبعتاشر سنة', []],
    ['إيقاف التنفيذ سبعتاشر سنة', []],
    ['امسح جودي محمود وقف الأعمال سبعتاشر سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سبعتاشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سبعتاشر سنة', hF],
    ['وقف الأعمال سبعتاشر سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعطاشر سنة', hF],
    ['إيقاف التنفيذ سبعطاشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعتاش سنة', hF],
    ['إيقاف التنفيذ سبعتاش سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعطاشر سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعتاشر سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبعتاشر سنين', hF],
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
console.log('ok وقف الأعمال سبعتاشر سنة/إيقاف التنفيذ سبعتاشر سنة قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التمهيدية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التمهيدية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التمهيدية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التمهيدية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التمهيدية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التمهيدية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التمهيدية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التمهيدية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التمهيدية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التمهيدية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التمهيدية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التمهيدية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التمهيدية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التمهيدية كلها النهاردة يا بودي خلاص',
    // neighbors (R129 الاستكشافية + R131 التشاركية + R117 الإبداعية)
    'هي سلمت الأنشطة التفاعلية كلها النهاردة يا بودي', // R132 neighbour
    'هي سلمت الأنشطة التشاركية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي', // R129 neighbour
    'هي قدمت الأنشطة التشاركية كلها النهاردة يا بودي خلاص',
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي', snap, hF)), hw('l5', 's1', true)); // R114 neighbour
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التمهيدية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التمهيدية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التمهيدية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التمهيدية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التمهيدية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التمهيدية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة التعدين', 'هندسة التعدين الحديثة',
    'اللغة الغاليسية الحديثة', 'الغاليسية الحديثة', 'التعدين القديمة',
    'علم الطحالب الحمراء', 'الطحالب الحمراء', 'هندسة التعدين القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة التعدين 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الغاليسية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب الحمراء تسعة')), grade('l5', 's1', 9));
  // neighbor (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة النفط 9')), grade('l5', 's1', 9)); // R132 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأستورية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم السراخس 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الطحالب 9')), grade('l5', 's1', 9)); // neighbour (no الحمراء)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الغاز 9')), grade('l5', 's1', 9)); // R131 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الجاليكية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الحزازيات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الرياح 9')), grade('l5', 's1', 9)); // R128 neighbor
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة المرور 9')), grade('l5', 's1', 9)); // R132 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الباسكية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأشنات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الخرسانة 9')), grade('l5', 's1', 9)); // R129 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الكتالانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم النحل 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الجسور 9')), grade('l5', 's1', 9)); // R106 neighbour (task probe)
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الفطريات 9')), grade('l5', 's1', 9)); // R108 neighbour (task probe)
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المجرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم القشريات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة القنوات 9')), grade('l5', 's1', 9)); // R127 neighbor
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الألبانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البلازما 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الويلزية الحديثة 9')), grade('l5', 's1', 9)); // R124 neighbor
}
console.log('ok هندسة التعدين/اللغة الغاليسية الحديثة/علم الطحالب الحمراء');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تمهيدي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تمهيدي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تمهيدي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تمهيدي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التمهيدي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التمهيدي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تمهيدي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تمهيدي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تمهيدي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تمهيدي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R129 استكشافي + R131 تشاركي + R117 إبداعي)
    ['هي عندها معسكر تفاعلي شتوي الجاي', hF, 'lf1'], // R132 neighbour
    ['هي عندها معسكر تشاركي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر استكشافي شتوي الجاي', hF, 'lf1'], // R129 neighbour
    ['هي عندها مخيم تشاركي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تمهيدي شتوي بكرة', snap, hF)?.actions?.length);
  assert.deepEqual((cmd('هي عندها معسكر تعليمي شتوي الجاي', snap, hF)?.actions || []).map((a: any) => [a.type, a.lessonId]), [['exempt_lesson', 'lf1']]); // R114 neighbour
}
console.log('ok مستقبلي معسكر تمهيدي شتوي/مخيم تمهيدي شتوي الجاي');

// 7) Facts آخر مبلغ اتجرد لي منها بالظبط كان إمتى /
// آخر جردة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتجرد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر جردة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتجرد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر جردة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتجرد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر جردة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتجرد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتجرد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتجرد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتجردت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتجردي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قيد منها يا بودي كان إمتى؟', hF, /2026-12-15/], // already worked pre-fix, neighbour
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R124)
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتقفل لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R132 neighbour
    ['آخر قفلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتربط لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R132 neighbour
    ['آخر ربطة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتمضى لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R128 neighbor
    ['آخر مبلغ اتسوى لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R129 neighbour
    ['آخر تسوية منها يا بودي كان إمتى؟', hF, /2026-12-15/],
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
console.log('ok آخر مبلغ اتجرد لي منها بالظبط/جردة منها يا بودي');

// 8) Compound ستة وأربعين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// 10:50 (46%12=10, ظهراً 22:50), إلا خمسين بالليل 09:10;
// تمانية وتلاتين/تسعة وعشرين kin neighbors).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة ستة وأربعين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين بالليل', '10:50', []],
    ['حصة ليها بكرة ستة وأربعين وخمسين بالليل', '10:50', hF],
    ['ضيف حصة ليها بكرة ستة وأربعين وخمسين بالليل', '10:50', hF],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين الصبح', '10:50', []],
    ['ضيف حصة لجودي محمود بكرة ستة وأربعين وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة ستة وأربعين وخمسين الصبح', '10:50', hF],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين المغرب', '10:50', []],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين العشا', '10:50', []],
    ['حصة ليها بكرة ستة وأربعين وخمسين المغرب', '10:50', hF],
    ['حصة لجودي محمود بكرة ستة وأربعين إلا خمسين بالليل', '09:10', []],
    ['حصة ليها بكرة ستة وأربعين إلا خمسين بالليل', '09:10', hF],
    ['حصة لجودي محمود بكرة الساعة ستة وأربعين وخمسين بالليل', '10:50', []],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين بالليل', '10:50', []],
    ['ضيف حصة لجودي محمود بكرة ستة وأربعين وخمسين الصبح', '10:50', []],
    ['حصة ليها بكرة ستة وأربعين وخمسين بالليل', '10:50', hF],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين المغرب', '10:50', []],
    ['حصة لجودي محمود بكرة ستة وأربعين إلا خمسين بالليل', '09:10', []],
    ['حصة لجودي محمود بكرة ستة وأربعين وخمسين ظهراً', '22:50', []],
    ['حصة ليها بكرة ستة وأربعين وخمسين ظهراً', '22:50', hF],
    // neighbors (واحد وأربعين R129 + أربعين R128 + تسعة وتلاتين R127 compound)
    ['حصة لجودي محمود بكرة خمسة وأربعين وخمسين بالليل', '09:50', []], // R133 neighbour
    ['حصة لجودي محمود بكرة تلاتة وأربعين وخمسين بالليل', '07:50', []],
    ['حصة ليها بكرة تلاتة وأربعين وخمسين ظهراً', '19:50', hF],
    ['حصة لجودي محمود بكرة أربعين وخمسين بالليل', '04:50', []], // R128 neighbor
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين بالليل', '06:50', []], // R132 neighbour
    ['حصة ليها بكرة اتنين وأربعين وخمسين ظهراً', '18:50', hF],
    ['حصة لجودي محمود بكرة واحد وأربعين وخمسين بالليل', '05:50', []], // R129 neighbour
    ['حصة ليها بكرة واحد وأربعين وخمسين ظهراً', '17:50', hF],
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
console.log('ok حصة ستة وأربعين وخمسين بالليل/الصبح المركبة');

// 9) Portal baecker_access_gesperrt kin / وصول الفران
// اتقفل نهائيا (all four guards; صاحب المخبز/
// صاحبة المخبز/الفرانة bare fresh, base neighbours).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { baecker_access_gesperrt: true },
    { baecker_access_gesperrt_at: '2026-12-01' },
    { baeckerAccessGesperrt: true },
    { baeckerAccessGesperrtAt: '2026-12-01' },
    { baeckerzugang_gesperrt: true },
    { baeckerzugang_gesperrt_at: '2026-12-01' },
    { status: 'baecker_access_gesperrt' },
    { status: 'baecker_portalzugang_gesperrt' },
    { status: 'baecker_portal_access_gesperrt' },
    { status: 'baeckerzugang_gesperrt' },
    { status: 'baeckerzugang_blockiert' },
    { status: 'وصول الفران اتقفل' },
    { status: 'وصول الفران اتقفل نهائيا' },
    { status: 'وصول_الفران_اتقفل' },
    { status: 'وصول_الفران_اتقفل_نهائيا' },
    { status: 'وصول فران اتقفل نهائيا' },
    { status: 'وصول_صاحب_المخبز_اتقفل_نهائيا' },
    { status: 'وصول فرانة اتقفل نهائيا' },
    { status: 'وصول_فرانة_اتقفل_نهائيا' },
    { status: 'وصول الفرانة اتقفل نهائيا' },
    { status: 'وصول الفرانة اتقفل' },
    { status: 'وصول_الفرانة_اتقفل' },
    { status: 'وصول فرانة اتقفل' },
    { status: 'وصول_فرانة_اتقفل' },
    { status: 'وصول صاحب المخبز اتقفل نهائيا' },
    { status: 'وصول صاحبة المخبز اتقفل نهائيا' },
    { status: 'وصول_صاحبة_المخبز_اتقفل_نهائيا' },
    { status: 'وصول صاحب المخبز اتقفل' },
    { status: 'وصول_صاحب_المخبز_اتقفل' },
    { status: 'وصول صاحبة المخبز اتقفل' },
    { status: 'وصول_صاحبة_المخبز_اتقفل' },
    // neighbours (R131 schuster + R130 konditor)
    { schneider_access_gesperrt: true }, // R132 neighbour
    { status: 'وصول الخياطة اتقفل نهائيا' },
    { status: 'وصول_صاحبة_محل_الملابس_اتقفل_نهائيا' },
    { schuster_access_gesperrt: true },
    { status: 'وصول الإسكافي اتقفل نهائيا' },
    { status: 'وصول_صاحبة_محل_الأحذية_اتقفل_نهائيا' },
    { konditor_access_gesperrt: true },
    { status: 'وصول الحلوانية اتقفل نهائيا' },
    { status: 'وصول_صاحبة_محل_الحلويات_اتقفل_نهائيا' },
    // neighbors (R125 fischer + R124 weber)
    { koch_access_gesperrt: true }, // R128 neighbor
    { kellner_access_gesperrt: true }, // R129 neighbour
    { status: 'وصول الجرسونة اتقفل نهائيا' },
    { status: 'وصول_صاحبة_المطعم_اتقفل_نهائيا' },
    { status: 'وصول الطباخ اتقفل نهائيا' },
    { status: 'وصول_صاحب_المطبخ_اتقفل_نهائيا' },
    { metzger_access_gesperrt: true }, // R127 neighbor
    { status: 'وصول الجزار اتقفل نهائيا' },
    { status: 'وصول_صاحب_الملحمة_اتقفل_نهائيا' },
    { fleischer_access_gesperrt: true }, // R133 neighbour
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
  assert.equal(isPortalStudentGoneRecord({ baecker_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ baecker_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ baeckerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الفران اتقفل نهائيا');
console.log('review23Round134Boody20261221: all passed');
