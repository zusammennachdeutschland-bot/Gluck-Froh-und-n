/**
 * Review23 ROUND130 — Boody/students/portal. NEW only,
 * deduped vs R128+R129 (checklist). Probe-verified before
 * fix: 9/9 fresh groups FAILING (التفاعلي exception/
 * pronoun/future NULL-or-wrong, نوافذ PAYMENT, تلتاشر سنة
 * NULL/delete-executes, fresh subjects هندسة المرور/
 * اللغة الباسكية الحديثة/علم الأشنات PAYMENT — task
 * هندسة الجسور R106 + علم الفطريات R108 already worked,
 * neighbours, swapped; اتقفل/قفلة NULL, اتنين وأربعين
 * NULL/clarify, konditor الحلوانية/صاحب محل الحلويات/
 * صاحبة محل الحلويات statuses resurrected in all four
 * guards — konditor/الحلواني base already worked R119,
 * neighbours); الاستكشافي (R129) + kellner (R129)
 * neighbours.
 * Fresh: المعسكر/المخيم التفاعلي الشتوي + الأنشطة
 * التفاعلية ما عدا/غير; نوافذ/نافذة/نافذتين corrections;
 * وقف الأعمال تلتاشر سنة/إيقاف التنفيذ تلتاشر سنة;
 * هي سلمت/قدمت الأنشطة التفاعلية كلها;
 * هندسة المرور/اللغة الباسكية الحديثة/علم الأشنات 9;
 * معسكر تفاعلي شتوي الجاي;
 * آخر مبلغ اتقفل لي/آخر قفلة منها; اتنين وأربعين وخمسين
 * compound; konditor_access_gesperrt/وصول الحلواني اتقفل
 * four guards (الحلوانية/صاحب محل الحلويات/صاحبة محل
 * الحلويات subforms).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round130Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التفاعلي الشتوي/
// المخيم التفاعلي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التفاعلي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التفاعلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تفاعلي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التفاعلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تفاعلي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التفاعلي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التفاعلي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التفاعلي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التفاعلي الشتوي ما عدا عمر إيهاب',
    // neighbors (R129 الاستكشافي + R128 التطويري + R117 الإبداعي)
    'شاركوا في المعسكر التطويري الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الاستكشافي الشتوي ما عدا عمر إيهاب', // R129 neighbour
    'حضروا المخيم الاستكشافي الشتوي ما عدا عمر إيهاب',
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
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التفاعلي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التفاعلي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التفاعلي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تفاعلي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التفاعلي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التفاعلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التفاعلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التفاعلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التفاعلي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التفاعلي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التفاعلي الشتوي غير عمر إيهاب',
    // neighbors (R128 + R117)
    'محدش شارك في المعسكر التطويري الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الاستكشافي الشتوي غير عمر إيهاب', // R129 neighbour
    'محدش شارك في المعسكر الإبداعي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التفاعلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التفاعلية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التفاعلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التفاعلية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التفاعلية غير عمر إيهاب',
    'محدش قدم الأنشطة التفاعلية غير عمر إيهاب',
    'محدش سلم الأنشطة التفاعلية غير عمر إيهاب',
    'محدش قدم الأنشطة التفاعلية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التفاعلي الشتوي/المخيم التفاعلي الشتوي');

// 2) Corrections نوافذ/نافذة/نافذتين (first wins),
// حصة تسعة نافذة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 نوافذ 9', 'جودي محمود جابت 8 نافذة 9',
    'جودي محمود جابت 8 نافذتين 9',
    'جودي محمود جابت ثمانية نافذة تسعة',
    'جودي محمود جابت ثمانية نوافذ تسعة',
    'جودي محمود جابت في هندسة المرور 8 نافذة 9',
    'جودي محمود جابت 8 نافذة 9 في هندسة المرور',
    'جودي محمود جابت في اللغة الباسكية الحديثة 8 نوافذ 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة نافذة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة نوافذ عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة نافذة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة نافذة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة نافذة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة نافذة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة نافذة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 نوافذ 9', 'جودي محمود جابت 8 نافذة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فصول 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سقف 9')), grade('l5', 's1', 8)); // R128 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 جدار 9')), grade('l5', 's1', 8)); // R129 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جدار عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سقف عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 سلم 9')), grade('l5', 's1', 8)); // R127 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شباك 9')), grade('l5', 's1', 8)); // R126 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أبواب 9')), grade('l5', 's1', 8)); // R125 neighbour
}
console.log('ok نوافذ/نافذة/حصة تسعة نافذة عشرة');

// 3) Stop وقف الأعمال تلتاشر سنة/إيقاف التنفيذ تلتاشر سنة
// + تلتاشر سنة before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تلتاشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلتاشر سنة', hF],
    ['وقف الأعمال تلتاشر سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تلتاشر سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلتاشر سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تلتاشر سنة', hF],
    ['من فضلك وقف الأعمال تلتاشر سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلتاشر سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تلتاشر سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلتاشر سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تلتاشر سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تلتاشر سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تلتاشر سنة', []],
    ['وقف الأعمال تلتاشر سنة', []],
    ['إيقاف التنفيذ تلتاشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تلتاشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلتاشر سنة', hF],
    ['وقف الأعمال تلتاشر سنة قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تلتاشر سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تلتاشر سنة', []],
    ['إيقاف التنفيذ تلتاشر سنة', []],
    ['امسح جودي محمود وقف الأعمال تلتاشر سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تلتاشر سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تلتاشر سنة', hF],
    ['وقف الأعمال تلتاشر سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتاشر سنة', hF],
    ['إيقاف التنفيذ تلاتاشر سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تلتاش سنة', hF],
    ['إيقاف التنفيذ تلتاش سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتاشر سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلتاشر سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلتاشر سنين', hF],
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
console.log('ok وقف الأعمال تلتاشر سنة/إيقاف التنفيذ تلتاشر سنة قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التفاعلية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التفاعلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التفاعلية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التفاعلية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التفاعلية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التفاعلية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التفاعلية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التفاعلية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التفاعلية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التفاعلية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التفاعلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التفاعلية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التفاعلية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التفاعلية كلها النهاردة يا بودي خلاص',
    // neighbors (R129 الاستكشافية + R128 التطويرية + R117 الإبداعية)
    'هي سلمت الأنشطة التطويرية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الاستكشافية كلها النهاردة يا بودي', // R129 neighbour
    'هي قدمت الأنشطة التطويرية كلها النهاردة يا بودي خلاص',
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي', snap, hF)), hw('l5', 's1', true)); // R114 neighbour
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التفاعلية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التفاعلية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التفاعلية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التفاعلية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التفاعلية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التفاعلية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة المرور', 'هندسة المرور الحديثة',
    'اللغة الباسكية الحديثة', 'الباسكية الحديثة', 'المرور القديمة',
    'علم الأشنات', 'الأشنات', 'هندسة المرور القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة المرور 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الباسكية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأشنات تسعة')), grade('l5', 's1', 9));
  // neighbor (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الرياح 9')), grade('l5', 's1', 9)); // R128 neighbor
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
console.log('ok هندسة المرور/اللغة الباسكية الحديثة/علم الأشنات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تفاعلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تفاعلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تفاعلي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تفاعلي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التفاعلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التفاعلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تفاعلي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تفاعلي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تفاعلي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تفاعلي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R129 استكشافي + R128 تطويري + R117 إبداعي)
    ['هي عندها معسكر تطويري شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر استكشافي شتوي الجاي', hF, 'lf1'], // R129 neighbour
    ['هي عندها مخيم تطويري شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تفاعلي شتوي بكرة', snap, hF)?.actions?.length);
  assert.deepEqual((cmd('هي عندها معسكر تعليمي شتوي الجاي', snap, hF)?.actions || []).map((a: any) => [a.type, a.lessonId]), [['exempt_lesson', 'lf1']]); // R114 neighbour
}
console.log('ok مستقبلي معسكر تفاعلي شتوي/مخيم تفاعلي شتوي الجاي');

// 7) Facts آخر مبلغ اتقفل لي منها بالظبط كان إمتى /
// آخر قفلة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتقفل لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر قفلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتقفل لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر قفلة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتقفل لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر قفلة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتقفل لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتقفل لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتقفل لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتقفلت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتقفلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R124)
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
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
console.log('ok آخر مبلغ اتقفل لي منها بالظبط/قفلة منها يا بودي');

// 8) Compound اتنين وأربعين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// 05:50 (41%12=5, ظهراً 17:50), إلا خمسين بالليل 04:10;
// تمانية وتلاتين/تسعة وعشرين kin neighbors).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة اتنين وأربعين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين بالليل', '06:50', []],
    ['حصة ليها بكرة اتنين وأربعين وخمسين بالليل', '06:50', hF],
    ['ضيف حصة ليها بكرة اتنين وأربعين وخمسين بالليل', '06:50', hF],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين الصبح', '06:50', []],
    ['ضيف حصة لجودي محمود بكرة اتنين وأربعين وخمسين الصبح', '06:50', []],
    ['حصة ليها بكرة اتنين وأربعين وخمسين الصبح', '06:50', hF],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين المغرب', '06:50', []],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين العشا', '06:50', []],
    ['حصة ليها بكرة اتنين وأربعين وخمسين المغرب', '06:50', hF],
    ['حصة لجودي محمود بكرة اتنين وأربعين إلا خمسين بالليل', '05:10', []],
    ['حصة ليها بكرة اتنين وأربعين إلا خمسين بالليل', '05:10', hF],
    ['حصة لجودي محمود بكرة الساعة اتنين وأربعين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين بالليل', '06:50', []],
    ['ضيف حصة لجودي محمود بكرة اتنين وأربعين وخمسين الصبح', '06:50', []],
    ['حصة ليها بكرة اتنين وأربعين وخمسين بالليل', '06:50', hF],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين المغرب', '06:50', []],
    ['حصة لجودي محمود بكرة اتنين وأربعين إلا خمسين بالليل', '05:10', []],
    ['حصة لجودي محمود بكرة اتنين وأربعين وخمسين ظهراً', '18:50', []],
    ['حصة ليها بكرة اتنين وأربعين وخمسين ظهراً', '18:50', hF],
    // neighbors (واحد وأربعين R129 + أربعين R128 + تسعة وتلاتين R127 compound)
    ['حصة لجودي محمود بكرة أربعين وخمسين بالليل', '04:50', []], // R128 neighbor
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
console.log('ok حصة اتنين وأربعين وخمسين بالليل/الصبح المركبة');

// 9) Portal konditor_access_gesperrt kin / وصول الحلواني
// اتقفل نهائيا / konditorAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// konditor_access_gesperrt/konditorzugang_gesperrt/
// وصول الحلواني اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { konditor_access_gesperrt: true },
    { konditor_access_gesperrt_at: '2026-12-01' },
    { konditorAccessGesperrt: true },
    { konditorAccessGesperrtAt: '2026-12-01' },
    { konditorzugang_gesperrt: true },
    { konditorzugang_gesperrt_at: '2026-12-01' },
    { status: 'konditor_access_gesperrt' },
    { status: 'konditor_portalzugang_gesperrt' },
    { status: 'konditor_portal_access_gesperrt' },
    { status: 'konditorzugang_gesperrt' },
    { status: 'konditorzugang_blockiert' },
    { status: 'وصول الحلواني اتقفل' },
    { status: 'وصول الحلواني اتقفل نهائيا' },
    { status: 'وصول_الحلواني_اتقفل' },
    { status: 'وصول_الحلواني_اتقفل_نهائيا' },
    { status: 'وصول حلواني اتقفل نهائيا' },
    { status: 'وصول_صاحب_محل_الحلويات_اتقفل_نهائيا' },
    { status: 'وصول حلوانية اتقفل نهائيا' },
    { status: 'وصول_حلوانية_اتقفل_نهائيا' },
    { status: 'وصول الحلوانية اتقفل نهائيا' },
    { status: 'وصول صاحب محل الحلويات اتقفل نهائيا' },
    // neighbors (R123 weber)    { status: 'وصول صاحبة محل الحلويات اتقفل نهائيا' },
    { status: 'وصول_صاحبة_محل_الحلويات_اتقفل_نهائيا' },
    { status: 'وصول صاحبة محل الحلويات اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ konditor_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ konditor_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ konditorAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ konditorAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ konditorzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ konditorzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الحلواني اتقفل نهائيا');
console.log('review23Round130Boody20261221: all passed');
