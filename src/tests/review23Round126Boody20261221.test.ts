/**
 * Review23 ROUND126 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-125 (checklist R124+R125). Probe-verified
 * before fix: 9/9 fresh groups FAILING (التأهيلي exception/
 * pronoun/future NULL-or-wrong, شبابيك PAYMENT, تسع سنين
 * NULL/delete-executes, fresh subjects هندسة الطائرات/
 * اللغة الإسكتلندية الحديثة/علم الثدييات PAYMENT, اتختم NULL,
 * تمانية وتلاتين NULL, baecker الخبازة/صاحب المخبز/صاحب
 * الفرن statuses resurrected in all four guards);
 * التعليمي (R114) + baecker base/الخباز already worked,
 * kept as neighbours, fresh adjective التأهيلي instead.
 * Fresh: المعسكر/المخيم التأهيلي الشتوي + الأنشطة التأهيلية
 * ما عدا/غير; شبابيك/شباك/شباكين corrections;
 * وقف الأعمال تسع سنين/إيقاف التنفيذ تسع سنين;
 * هي سلمت الأنشطة التأهيلية كلها;
 * هندسة الطائرات/اللغة الإسكتلندية الحديثة/علم الثدييات 9;
 * معسكر تأهيلي شتوي الجاي;
 * آخر مبلغ اتختم لي/آخر ختمة منها; تمانية وتلاتين وخمسين compound;
 * baecker_access_gesperrt/وصول الخباز اتقفل four guards
 * (الخبازة/صاحب المخبز/صاحب الفرن subforms).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round126Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التأهيلي الشتوي/
// المخيم التأهيلي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التأهيلي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التأهيلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تأهيلي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التأهيلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تأهيلي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التأهيلي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التأهيلي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التأهيلي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التأهيلي الشتوي ما عدا عمر إيهاب',
    // neighbors (R124)
    'شاركوا في المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التوجيهي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  // التعليمي already worked (R114 neighbour)
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التعليمي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم سلموا الأنشطة التعليمية ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التأهيلي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التأهيلي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التأهيلي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تأهيلي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التأهيلي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التأهيلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التأهيلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التأهيلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التأهيلي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التأهيلي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التأهيلي الشتوي غير عمر إيهاب',
    // neighbor (R124)
    'محدش شارك في المعسكر التوجيهي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التأهيلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التأهيلية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التأهيلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التأهيلية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التأهيلية غير عمر إيهاب',
    'محدش قدم الأنشطة التأهيلية غير عمر إيهاب',
    'محدش سلم الأنشطة التأهيلية غير عمر إيهاب',
    'محدش قدم الأنشطة التأهيلية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التأهيلي الشتوي/المخيم التأهيلي الشتوي');

// 2) Corrections شبابيك/شباك/شباكين (first wins),
// حصة تسعة شباك عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 شبابيك 9', 'جودي محمود جابت 8 شباك 9',
    'جودي محمود جابت 8 شباكين 9',
    'جودي محمود جابت ثمانية شباك تسعة',
    'جودي محمود جابت ثمانية شبابيك تسعة',
    'جودي محمود جابت في هندسة الطائرات 8 شباك 9',
    'جودي محمود جابت 8 شباك 9 في هندسة الطائرات',
    'جودي محمود جابت في اللغة الإسكتلندية الحديثة 8 شبابيك 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة شباك عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة شبابيك عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة شباك عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شباك عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة شباك اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شباك عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شباك عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 شبابيك 9', 'جودي محمود جابت 8 شباك 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فصول 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أبواب 9')), grade('l5', 's1', 8)); // R125 neighbour
}
console.log('ok شبابيك/شباك/حصة تسعة شباك عشرة');

// 3) Stop وقف الأعمال تسع سنين/إيقاف التنفيذ تسع سنين
// + تسع سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تسع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسع سنين', hF],
    ['وقف الأعمال تسع سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تسع سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسع سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تسع سنين', hF],
    ['من فضلك وقف الأعمال تسع سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسع سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تسع سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تسع سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تسع سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تسع سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تسع سنين', []],
    ['وقف الأعمال تسع سنين', []],
    ['إيقاف التنفيذ تسع سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تسع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسع سنين', hF],
    ['وقف الأعمال تسع سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تسع سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسع سنين', []],
    ['إيقاف التنفيذ تسع سنين', []],
    ['امسح جودي محمود وقف الأعمال تسع سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تسع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تسع سنين', hF],
    ['وقف الأعمال تسع سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة سنين', hF],
    ['إيقاف التنفيذ تسعة سنين', []],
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
console.log('ok وقف الأعمال تسع سنين/إيقاف التنفيذ تسع سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التأهيلية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التأهيلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التأهيلية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التأهيلية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التأهيلية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التأهيلية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التأهيلية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التأهيلية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التأهيلية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التأهيلية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التأهيلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التأهيلية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التأهيلية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التأهيلية كلها النهاردة يا بودي خلاص',
    // neighbors (R124)
    'هي سلمت الأنشطة التوجيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي', snap, hF)), hw('l5', 's1', true)); // R114 neighbour
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التأهيلية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التأهيلية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التأهيلية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التأهيلية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التأهيلية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التأهيلية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الطائرات', 'هندسة الطائرات الحديثة',
    'اللغة الإسكتلندية الحديثة', 'الإسكتلندية الحديثة', 'الطائرات القديمة',
    'علم الثدييات', 'الثدييات', 'هندسة الطائرات القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الطائرات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الإسكتلندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثدييات تسعة')), grade('l5', 's1', 9));
  // neighbor (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البلازما 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الويلزية الحديثة 9')), grade('l5', 's1', 9)); // R124 neighbor
}
console.log('ok هندسة الطائرات/اللغة الإسكتلندية الحديثة/علم الثدييات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تأهيلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تأهيلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تأهيلي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تأهيلي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التأهيلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التأهيلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تأهيلي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تأهيلي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تأهيلي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تأهيلي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R124)
    ['هي عندها معسكر توجيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم توجيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر توجيهي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تأهيلي شتوي بكرة', snap, hF)?.actions?.length);
  assert.deepEqual((cmd('هي عندها معسكر تعليمي شتوي الجاي', snap, hF)?.actions || []).map((a: any) => [a.type, a.lessonId]), [['exempt_lesson', 'lf1']]); // R114 neighbour
}
console.log('ok مستقبلي معسكر تأهيلي شتوي/مخيم تأهيلي شتوي الجاي');

// 7) Facts آخر مبلغ اتختم لي منها بالظبط كان إمتى /
// آخر ختمة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتختم لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر ختمة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتختم لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر ختمة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتختم لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر ختمة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتختم لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتختم لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتختم لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتختمات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتختمي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R124)
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R123 neighbor
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R125 neighbor
    ['آخر توثيقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتختم لي منها بالظبط/ختمة منها يا بودي');

// 8) Compound عشرين/تمانية وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/01:50 (37=1, ظهراً 13:50),
// إلا خمسين بالليل 00:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تمانية وتلاتين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين بالليل', '02:50', []],
    ['حصة ليها بكرة تمانية وتلاتين وخمسين بالليل', '02:50', hF],
    ['ضيف حصة ليها بكرة تمانية وتلاتين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين الصبح', '02:50', []],
    ['ضيف حصة لجودي محمود بكرة تمانية وتلاتين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة تمانية وتلاتين وخمسين الصبح', '02:50', hF],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين العشا', '02:50', []],
    ['حصة ليها بكرة تمانية وتلاتين وخمسين المغرب', '02:50', hF],
    ['حصة لجودي محمود بكرة تمانية وتلاتين إلا خمسين بالليل', '01:10', []],
    ['حصة ليها بكرة تمانية وتلاتين إلا خمسين بالليل', '01:10', hF],
    ['حصة لجودي محمود بكرة الساعة تمانية وتلاتين وخمسين بالليل', '02:50', []],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين بالليل', '02:50', []],
    ['ضيف حصة لجودي محمود بكرة تمانية وتلاتين وخمسين الصبح', '02:50', []],
    ['حصة ليها بكرة تمانية وتلاتين وخمسين بالليل', '02:50', hF],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين المغرب', '02:50', []],
    ['حصة لجودي محمود بكرة تمانية وتلاتين إلا خمسين بالليل', '01:10', []],
    ['حصة لجودي محمود بكرة تمانية وتلاتين وخمسين ظهراً', '14:50', []],
    ['حصة ليها بكرة تمانية وتلاتين وخمسين ظهراً', '14:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R121)
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []], // R124 neighbor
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
console.log('ok حصة تمانية وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal baecker_access_gesperrt kin / وصول الخباز
// اتقفل نهائيا / baeckerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// baecker_access_gesperrt/baeckerzugang_gesperrt/
// وصول الخباز اتقفل نهائيا neighbors).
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
    { status: 'وصول الخباز اتقفل' },
    { status: 'وصول الخباز اتقفل نهائيا' },
    { status: 'وصول_الخباز_اتقفل' },
    { status: 'وصول_الخباز_اتقفل_نهائيا' },
    { status: 'وصول خباز اتقفل نهائيا' },
    { status: 'وصول_صاحب_الفرن_اتقفل_نهائيا' },
    { status: 'وصول خبازة اتقفل نهائيا' },
    { status: 'وصول_خبازة_اتقفل_نهائيا' },
    { status: 'وصول الخبازة اتقفل نهائيا' },
    { status: 'وصول صاحب المخبز اتقفل نهائيا' },
    // neighbors (R123 weber)    { status: 'وصول صاحبة المخبز اتقفل نهائيا' },
    { status: 'وصول_صاحبة_المخبز_اتقفل_نهائيا' },
    { status: 'وصول صاحبة الفرن اتقفل نهائيا' },
    { status: 'وصول_صاحبة_الفرن_اتقفل_نهائيا' },
    // neighbors (R125 fischer + R124 weber)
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
console.log('ok portal وصول الخباز اتقفل نهائيا');
console.log('review23Round126Boody20261221: all passed');
