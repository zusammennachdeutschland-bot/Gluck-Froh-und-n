/**
 * Review23 ROUND125 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-124 (checklist R123+R124). Probe-verified
 * before fix: 6/9 groups FAILING (أبواب, تمان سنين, fresh
 * subjects هندسة الأقمار الصناعية/اللغة الأيرلندية الحديثة/
 * علم الأعصاب الحاسوبية, اتوثق, سبعة وتلاتين, fischer
 * صاحب المركب/الصيادة statuses); التربوي exception/pronoun/
 * future already worked (R115 kin, kept as regression).
 * Fresh: المعسكر/المخيم التربوي الشتوي + الأنشطة التربوية
 * ما عدا/غير; أبواب/باب/بابين corrections;
 * وقف الأعمال تمان سنين/إيقاف التنفيذ تمان سنين;
 * هي سلمت الأنشطة التربوية كلها;
 * هندسة الأقمار الصناعية/اللغة الأيرلندية الحديثة/علم الأعصاب الحاسوبية 9;
 * معسكر تربوي شتوي الجاي;
 * آخر مبلغ اتوثق لي/آخر توثيقة منها; سبعة وتلاتين وخمسين compound;
 * fischer_access_gesperrt/وصول الصياد اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round125Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التربوي الشتوي/
// المخيم التربوي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تربوي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التربوي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تربوي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التربوي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التربوي الشتوي ما عدا عمر إيهاب',
    // neighbors (R124)
    'شاركوا في المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التوجيهي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التربوي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التربوي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التربوي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تربوي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التربوي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التربوي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التربوي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التربوي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التربوي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التربوي الشتوي غير عمر إيهاب',
    // neighbor (R124)
    'محدش شارك في المعسكر التوجيهي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التربوية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التربوية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التربوية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التربوية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التربوية غير عمر إيهاب',
    'محدش قدم الأنشطة التربوية غير عمر إيهاب',
    'محدش سلم الأنشطة التربوية غير عمر إيهاب',
    'محدش قدم الأنشطة التربوية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التربوي الشتوي/المخيم التربوي الشتوي');

// 2) Corrections أبواب/باب/بابين (first wins),
// حصة تسعة باب عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 أبواب 9', 'جودي محمود جابت 8 باب 9',
    'جودي محمود جابت 8 بابين 9',
    'جودي محمود جابت ثمانية باب تسعة',
    'جودي محمود جابت ثمانية أبواب تسعة',
    'جودي محمود جابت في هندسة الأقمار الصناعية 8 باب 9',
    'جودي محمود جابت 8 باب 9 في هندسة الأقمار الصناعية',
    'جودي محمود جابت في اللغة الأيرلندية الحديثة 8 أبواب 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة باب عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة أبواب عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة باب عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة باب عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة باب اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة باب عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة باب عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 أبواب 9', 'جودي محمود جابت 8 باب 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فصول 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok أبواب/باب/حصة تسعة باب عشرة');

// 3) Stop وقف الأعمال تمان سنين/إيقاف التنفيذ تمان سنين
// + تمان سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تمان سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تمان سنين', hF],
    ['وقف الأعمال تمان سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تمان سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تمان سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تمان سنين', hF],
    ['من فضلك وقف الأعمال تمان سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تمان سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تمان سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تمان سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تمان سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تمان سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تمان سنين', []],
    ['وقف الأعمال تمان سنين', []],
    ['إيقاف التنفيذ تمان سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تمان سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تمان سنين', hF],
    ['وقف الأعمال تمان سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تمان سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تمان سنين', []],
    ['إيقاف التنفيذ تمان سنين', []],
    ['امسح جودي محمود وقف الأعمال تمان سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تمان سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تمان سنين', hF],
    ['وقف الأعمال تمان سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تمانية سنين', hF],
    ['إيقاف التنفيذ تمانية سنين', []],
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
console.log('ok وقف الأعمال تمان سنين/إيقاف التنفيذ تمان سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التربوية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التربوية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التربوية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التربوية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التربوية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التربوية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التربوية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التربوية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التربوية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التربوية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التربوية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التربوية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التربوية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التربوية كلها النهاردة يا بودي خلاص',
    // neighbors (R124)
    'هي سلمت الأنشطة التوجيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التربوية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التربوية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التربوية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التربوية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التربوية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التربوية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الأقمار الصناعية', 'هندسة الأقمار الصناعية الحديثة',
    'اللغة الأيرلندية الحديثة', 'الأيرلندية الحديثة', 'الأقمار الصناعية القديمة',
    'علم الأعصاب الحاسوبية', 'الأعصاب الحاسوبية', 'هندسة الأقمار الصناعية القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الأقمار الصناعية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأيرلندية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأعصاب الحاسوبية تسعة')), grade('l5', 's1', 9));
  // neighbor (R124)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة البلازما 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الويلزية الحديثة 9')), grade('l5', 's1', 9)); // R124 neighbor
}
console.log('ok هندسة الأقمار الصناعية/اللغة الأيرلندية الحديثة/علم الأعصاب الحاسوبية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تربوي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تربوي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تربوي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تربوي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التربوي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التربوي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تربوي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تربوي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تربوي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تربوي شتوي الجاي', [], 'lof'],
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
  assert.ok(!cmd('هي عندها مخيم تربوي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تربوي شتوي/مخيم تربوي شتوي الجاي');

// 7) Facts آخر مبلغ اتوثق لي منها بالظبط كان إمتى /
// آخر توثيقة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توثيقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر توثيقة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر توثيقة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوثق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوثق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوثق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوثقات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوثقي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R124)
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R123 neighbor
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتوثق لي منها بالظبط/توثيقة منها يا بودي');

// 8) Compound عشرين/سبعة وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/01:50 (37=1, ظهراً 13:50),
// إلا خمسين بالليل 00:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة سبعة وتلاتين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين بالليل', '01:50', []],
    ['حصة ليها بكرة سبعة وتلاتين وخمسين بالليل', '01:50', hF],
    ['ضيف حصة ليها بكرة سبعة وتلاتين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين الصبح', '01:50', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وتلاتين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة سبعة وتلاتين وخمسين الصبح', '01:50', hF],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين العشا', '01:50', []],
    ['حصة ليها بكرة سبعة وتلاتين وخمسين المغرب', '01:50', hF],
    ['حصة لجودي محمود بكرة سبعة وتلاتين إلا خمسين بالليل', '00:10', []],
    ['حصة ليها بكرة سبعة وتلاتين إلا خمسين بالليل', '00:10', hF],
    ['حصة لجودي محمود بكرة الساعة سبعة وتلاتين وخمسين بالليل', '01:50', []],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين بالليل', '01:50', []],
    ['ضيف حصة لجودي محمود بكرة سبعة وتلاتين وخمسين الصبح', '01:50', []],
    ['حصة ليها بكرة سبعة وتلاتين وخمسين بالليل', '01:50', hF],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين المغرب', '01:50', []],
    ['حصة لجودي محمود بكرة سبعة وتلاتين إلا خمسين بالليل', '00:10', []],
    ['حصة لجودي محمود بكرة سبعة وتلاتين وخمسين ظهراً', '13:50', []],
    ['حصة ليها بكرة سبعة وتلاتين وخمسين ظهراً', '13:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R121)
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []], // R124 neighbor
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
console.log('ok حصة سبعة وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal fischer_access_gesperrt kin / وصول الصياد
// اتقفل نهائيا / fischerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// fischer_access_gesperrt/fischerzugang_gesperrt/
// وصول الصياد اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { fischer_access_gesperrt: true },
    { fischer_access_gesperrt_at: '2026-12-01' },
    { fischerAccessGesperrt: true },
    { fischerAccessGesperrtAt: '2026-12-01' },
    { fischerzugang_gesperrt: true },
    { fischerzugang_gesperrt_at: '2026-12-01' },
    { status: 'fischer_access_gesperrt' },
    { status: 'fischer_portalzugang_gesperrt' },
    { status: 'fischer_portal_access_gesperrt' },
    { status: 'fischerzugang_gesperrt' },
    { status: 'fischerzugang_blockiert' },
    { status: 'وصول الصياد اتقفل' },
    { status: 'وصول الصياد اتقفل نهائيا' },
    { status: 'وصول_الصياد_اتقفل' },
    { status: 'وصول_الصياد_اتقفل_نهائيا' },
    { status: 'وصول صياد اتقفل نهائيا' },
    { status: 'وصول_صاحب_النول_اتقفل_نهائيا' },
    { status: 'وصول صيادة اتقفل نهائيا' },
    { status: 'وصول_صيادة_اتقفل_نهائيا' },
    { status: 'وصول الصيادة اتقفل نهائيا' },
    { status: 'وصول صاحب المركب اتقفل نهائيا' },
    // neighbors (R123 weber)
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
  assert.equal(isPortalStudentGoneRecord({ fischer_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ fischer_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ fischerAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ fischerAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ fischerzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ fischerzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الصياد اتقفل نهائيا');
console.log('review23Round125Boody20261221: all passed');
