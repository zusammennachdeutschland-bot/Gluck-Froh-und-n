/**
 * Review23 ROUND127 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-126 (checklist R125+R126). Probe-verified
 * before fix: 9/9 fresh groups FAILING (التدريبي exception/
 * pronoun/future NULL-or-wrong, سلالم PAYMENT, عشر سنين
 * NULL/delete-executes, fresh subjects هندسة القنوات/
 * اللغة الألبانية الحديثة/علم الأجنة PAYMENT, اتأشر NULL,
 * تسعة وتلاتين NULL, metzger الجزارة/صاحب الملحمة/صاحب
 * المجزر statuses resurrected in all four guards);
 * التأهيلي (R126) + metzger base/الجزار already worked,
 * kept as neighbours, fresh adjective التدريبي instead.
 * Fresh: المعسكر/المخيم التدريبي الشتوي + الأنشطة التدريبية
 * ما عدا/غير; سلالم/سلم/سلمين corrections;
 * وقف الأعمال عشر سنين/إيقاف التنفيذ عشر سنين;
 * هي سلمت الأنشطة التدريبية كلها;
 * هندسة القنوات/اللغة الألبانية الحديثة/علم الأجنة 9;
 * معسكر تدريبي شتوي الجاي;
 * آخر مبلغ اتأشر لي/آخر تأشيرة منها; تسعة وتلاتين وخمسين compound;
 * metzger_access_gesperrt/وصول الجزار اتقفل four guards
 * (الجزارة/صاحب الملحمة/صاحب المجزر subforms).
 * Flagged aiAssistant20261218.test.ts:541 checked: pre-existing,
 * not R123-126 kin — R52 handler «اللي لسه عليهم مستحق: Judy…»
 * (contains Judy, no ليك) preempts the later ليك dues handler;
 * no kin list touches مين عليه فلوس, so left unfixed per scope.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round127Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التدريبي الشتوي/
// المخيم التدريبي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التدريبي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التدريبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تدريبي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التدريبي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تدريبي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التدريبي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التدريبي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التدريبي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التدريبي الشتوي ما عدا عمر إيهاب',
    // neighbors (R124)
    'شاركوا في المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التوجيهي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  // التعليمي already worked (R114 neighbour)
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التأهيلي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent')); // R126 neighbour
  assert.deepEqual(acts(cmd('شاركوا في المعسكر التعليمي الشتوي ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم سلموا الأنشطة التعليمية ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التدريبي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التدريبي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التدريبي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تدريبي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التدريبي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التدريبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التدريبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التدريبي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التدريبي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التدريبي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التدريبي الشتوي غير عمر إيهاب',
    // neighbor (R124)
    'محدش شارك في المعسكر التوجيهي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التدريبية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التدريبية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التدريبية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التدريبية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التدريبية غير عمر إيهاب',
    'محدش قدم الأنشطة التدريبية غير عمر إيهاب',
    'محدش سلم الأنشطة التدريبية غير عمر إيهاب',
    'محدش قدم الأنشطة التدريبية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التدريبي الشتوي/المخيم التدريبي الشتوي');

// 2) Corrections سلالم/سلم/سلمين (first wins),
// حصة تسعة سلم عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 سلالم 9', 'جودي محمود جابت 8 سلم 9',
    'جودي محمود جابت 8 سلمين 9',
    'جودي محمود جابت ثمانية سلم تسعة',
    'جودي محمود جابت ثمانية سلالم تسعة',
    'جودي محمود جابت في هندسة القنوات 8 سلم 9',
    'جودي محمود جابت 8 سلم 9 في هندسة القنوات',
    'جودي محمود جابت في اللغة الألبانية الحديثة 8 سلالم 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة سلم عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة سلالم عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة سلم عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سلم عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سلم اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سلم عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سلم عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 سلالم 9', 'جودي محمود جابت 8 سلم 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فصول 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شباك 9')), grade('l5', 's1', 8)); // R126 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أبواب 9')), grade('l5', 's1', 8)); // R125 neighbour
}
console.log('ok سلالم/سلم/حصة تسعة سلم عشرة');

// 3) Stop وقف الأعمال عشر سنين/إيقاف التنفيذ عشر سنين
// + عشر سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال عشر سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عشر سنين', hF],
    ['وقف الأعمال عشر سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عشر سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عشر سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال عشر سنين', hF],
    ['من فضلك وقف الأعمال عشر سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عشر سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال عشر سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عشر سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عشر سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال عشر سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال عشر سنين', []],
    ['وقف الأعمال عشر سنين', []],
    ['إيقاف التنفيذ عشر سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال عشر سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عشر سنين', hF],
    ['وقف الأعمال عشر سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عشر سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عشر سنين', []],
    ['إيقاف التنفيذ عشر سنين', []],
    ['امسح جودي محمود وقف الأعمال عشر سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ عشر سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال عشر سنين', hF],
    ['وقف الأعمال عشر سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال عشرة سنين', hF],
    ['إيقاف التنفيذ عشرة سنين', []],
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
console.log('ok وقف الأعمال عشر سنين/إيقاف التنفيذ عشر سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التدريبية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التدريبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التدريبية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التدريبية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التدريبية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التدريبية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التدريبية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التدريبية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التدريبية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التدريبية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التدريبية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التدريبية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التدريبية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التدريبية كلها النهاردة يا بودي خلاص',
    // neighbors (R124)
    'هي سلمت الأنشطة التوجيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هي سلمت الأنشطة التعليمية كلها النهاردة يا بودي', snap, hF)), hw('l5', 's1', true)); // R114 neighbour
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التدريبية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التدريبية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التدريبية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التدريبية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التدريبية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التدريبية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة القنوات', 'هندسة القنوات الحديثة',
    'اللغة الألبانية الحديثة', 'الألبانية الحديثة', 'القنوات القديمة',
    'علم الأجنة', 'الأجنة', 'هندسة القنوات القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة القنوات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الألبانية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأجنة تسعة')), grade('l5', 's1', 9));
  // neighbor (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البلازما 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الويلزية الحديثة 9')), grade('l5', 's1', 9)); // R124 neighbor
}
console.log('ok هندسة القنوات/اللغة الألبانية الحديثة/علم الأجنة');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تدريبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تدريبي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تدريبي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تدريبي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التدريبي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التدريبي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تدريبي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تدريبي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تدريبي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تدريبي شتوي الجاي', [], 'lof'],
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
  assert.ok(!cmd('هي عندها مخيم تدريبي شتوي بكرة', snap, hF)?.actions?.length);
  assert.deepEqual((cmd('هي عندها معسكر تعليمي شتوي الجاي', snap, hF)?.actions || []).map((a: any) => [a.type, a.lessonId]), [['exempt_lesson', 'lf1']]); // R114 neighbour
}
console.log('ok مستقبلي معسكر تدريبي شتوي/مخيم تدريبي شتوي الجاي');

// 7) Facts آخر مبلغ اتأشر لي منها بالظبط كان إمتى /
// آخر تأشيرة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتأشر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأشيرة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأشر لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تأشيرة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأشر لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تأشيرة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتأشر لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتأشر لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتأشر لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتأشرات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتأشري منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R124)
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R123 neighbor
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
console.log('ok آخر مبلغ اتأشر لي منها بالظبط/تأشيرة منها يا بودي');

// 8) Compound عشرين/تسعة وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// 03:50 (39=3, ظهراً 15:50), إلا خمسين بالليل 02:10;
// تمانية وتلاتين/تسعة وعشرين kin neighbors).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تسعة وتلاتين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين بالليل', '03:50', []],
    ['حصة ليها بكرة تسعة وتلاتين وخمسين بالليل', '03:50', hF],
    ['ضيف حصة ليها بكرة تسعة وتلاتين وخمسين بالليل', '03:50', hF],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين الصبح', '03:50', []],
    ['ضيف حصة لجودي محمود بكرة تسعة وتلاتين وخمسين الصبح', '03:50', []],
    ['حصة ليها بكرة تسعة وتلاتين وخمسين الصبح', '03:50', hF],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين المغرب', '03:50', []],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين العشا', '03:50', []],
    ['حصة ليها بكرة تسعة وتلاتين وخمسين المغرب', '03:50', hF],
    ['حصة لجودي محمود بكرة تسعة وتلاتين إلا خمسين بالليل', '02:10', []],
    ['حصة ليها بكرة تسعة وتلاتين إلا خمسين بالليل', '02:10', hF],
    ['حصة لجودي محمود بكرة الساعة تسعة وتلاتين وخمسين بالليل', '03:50', []],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين بالليل', '03:50', []],
    ['ضيف حصة لجودي محمود بكرة تسعة وتلاتين وخمسين الصبح', '03:50', []],
    ['حصة ليها بكرة تسعة وتلاتين وخمسين بالليل', '03:50', hF],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين المغرب', '03:50', []],
    ['حصة لجودي محمود بكرة تسعة وتلاتين إلا خمسين بالليل', '02:10', []],
    ['حصة لجودي محمود بكرة تسعة وتلاتين وخمسين ظهراً', '15:50', []],
    ['حصة ليها بكرة تسعة وتلاتين وخمسين ظهراً', '15:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R121)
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
console.log('ok حصة تسعة وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal metzger_access_gesperrt kin / وصول الجزار
// اتقفل نهائيا / metzgerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// metzger_access_gesperrt/metzgerzugang_gesperrt/
// وصول الجزار اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { metzger_access_gesperrt: true },
    { metzger_access_gesperrt_at: '2026-12-01' },
    { metzgerAccessGesperrt: true },
    { metzgerAccessGesperrtAt: '2026-12-01' },
    { metzgerzugang_gesperrt: true },
    { metzgerzugang_gesperrt_at: '2026-12-01' },
    { status: 'metzger_access_gesperrt' },
    { status: 'metzger_portalzugang_gesperrt' },
    { status: 'metzger_portal_access_gesperrt' },
    { status: 'metzgerzugang_gesperrt' },
    { status: 'metzgerzugang_blockiert' },
    { status: 'وصول الجزار اتقفل' },
    { status: 'وصول الجزار اتقفل نهائيا' },
    { status: 'وصول_الجزار_اتقفل' },
    { status: 'وصول_الجزار_اتقفل_نهائيا' },
    { status: 'وصول جزار اتقفل نهائيا' },
    { status: 'وصول_صاحب_المجزر_اتقفل_نهائيا' },
    { status: 'وصول جزارة اتقفل نهائيا' },
    { status: 'وصول_جزارة_اتقفل_نهائيا' },
    { status: 'وصول الجزارة اتقفل نهائيا' },
    { status: 'وصول صاحب الملحمة اتقفل نهائيا' },
    // neighbors (R123 weber)    { status: 'وصول صاحبة الملحمة اتقفل نهائيا' },
    { status: 'وصول_صاحبة_الملحمة_اتقفل_نهائيا' },
    { status: 'وصول صاحبة المجزر اتقفل نهائيا' },
    { status: 'وصول_صاحبة_المجزر_اتقفل_نهائيا' },
    // neighbors (R125 fischer + R124 weber)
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
  assert.equal(isPortalStudentGoneRecord({ metzger_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ metzger_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ metzgerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ metzgerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ metzgerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ metzgerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الجزار اتقفل نهائيا');
console.log('review23Round127Boody20261221: all passed');
