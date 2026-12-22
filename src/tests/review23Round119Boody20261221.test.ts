/**
 * Review23 ROUND119 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-118. Probe-verified FAILING before fix
 * (all 9); swaps: هندسة السفن already worked -> هندسة
 * الغواصات; baecker portal guard already done -> konditor/
 * وصول الحلواني اتقفل. الرياضي/الاجتماعية أنشطة already
 * worked, ترفيهي/ترفيهية fresh failing.
 * Fresh: المعسكر/المخيم الترفيهي الشتوي + الأنشطة الترفيهية
 * ما عدا/غير; كلمات/كلمة/كلمتين corrections;
 * وقف الأعمال عامين وتلاتة/إيقاف التنفيذ عامين وتلاتة;
 * هي سلمت الأنشطة الترفيهية كلها;
 * هندسة الغواصات/اللغة المالايالامية الحديثة/علم الصحاري 9;
 * معسكر ترفيهي شتوي الجاي;
 * آخر مبلغ اتورد لي/آخر توريدة منها; واحد وتلاتين وخمسين compound;
 * konditor_access_gesperrt/وصول الحلواني اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round119Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الترفيهي الشتوي/
// المخيم الترفيهي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر ترفيهي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الترفيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم ترفيهي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الترفيهي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الترفيهي الشتوي ما عدا عمر إيهاب',
    // neighbors (R118)
    'شاركوا في المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الكشفي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الكشفي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الترفيهي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الترفيهي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الترفيهي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر ترفيهي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الترفيهي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الترفيهي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الترفيهي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الترفيهي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الترفيهي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم الترفيهي الشتوي غير عمر إيهاب',
    // neighbor (R118)
    'محدش شارك في المعسكر الكشفي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الترفيهية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الترفيهية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الترفيهية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الترفيهية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الترفيهية غير عمر إيهاب',
    'محدش قدم الأنشطة الترفيهية غير عمر إيهاب',
    'محدش سلم الأنشطة الترفيهية غير عمر إيهاب',
    'محدش قدم الأنشطة الترفيهية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الترفيهي الشتوي/المخيم الترفيهي الشتوي');

// 2) Corrections كلمات/كلمة/كلمتين (first wins),
// حصة تسعة كلمة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 كلمات 9', 'جودي محمود جابت 8 كلمة 9',
    'جودي محمود جابت 8 كلمتين 9',
    'جودي محمود جابت ثمانية كلمة تسعة',
    'جودي محمود جابت ثمانية كلمات تسعة',
    'جودي محمود جابت في هندسة الغواصات 8 كلمة 9',
    'جودي محمود جابت 8 كلمة 9 في هندسة الغواصات',
    'جودي محمود جابت في اللغة المالايالامية الحديثة 8 كلمات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة كلمة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة كلمات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة كلمة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كلمة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كلمة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كلمة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كلمة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 كلمات 9', 'جودي محمود جابت 8 كلمة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R118)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 حروف 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة حرف عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok كلمات/كلمة/حصة تسعة كلمة عشرة');

// 3) Stop وقف الأعمال عامين وتلاتة/إيقاف التنفيذ عامين وتلاتة
// + عامين وتلاتة before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال عامين وتلاتة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عامين وتلاتة', hF],
    ['وقف الأعمال عامين وتلاتة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عامين وتلاتة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عامين وتلاتة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال عامين وتلاتة', hF],
    ['من فضلك وقف الأعمال عامين وتلاتة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عامين وتلاتة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال عامين وتلاتة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عامين وتلاتة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عامين وتلاتة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال عامين وتلاتة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال عامين وتلاتة', []],
    ['وقف الأعمال عامين وتلاتة', []],
    ['إيقاف التنفيذ عامين وتلاتة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال عامين وتلاتة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عامين وتلاتة', hF],
    ['وقف الأعمال عامين وتلاتة قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عامين وتلاتة من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عامين وتلاتة', []],
    ['إيقاف التنفيذ عامين وتلاتة', []],
    ['امسح جودي محمود وقف الأعمال عامين وتلاتة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ عامين وتلاتة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال عامين وتلاتة', hF],
    ['وقف الأعمال عامين وتلاتة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال عامين وثلاثة', hF],
    ['إيقاف التنفيذ عامين وثلاثة', []],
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
console.log('ok وقف الأعمال عامين وتلاتة/إيقاف التنفيذ عامين وتلاتة قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الترفيهية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الترفيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الترفيهية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الترفيهية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الترفيهية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الترفيهية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الترفيهية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الترفيهية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الترفيهية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الترفيهية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الترفيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الترفيهية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الترفيهية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الترفيهية كلها النهاردة يا بودي خلاص',
    // neighbors (R118)
    'هي سلمت الأنشطة الكشفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الكشفية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الترفيهية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الترفيهية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الترفيهية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الترفيهية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الترفيهية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الترفيهية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الغواصات', 'هندسة الغواصات الحديثة',
    'اللغة المالايالامية الحديثة', 'المالايالامية الحديثة', 'الغواصات القديمة',
    'علم الصحاري', 'الصحاري', 'هندسة الغواصات القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الغواصات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة المالايالامية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الصحاري تسعة')), grade('l5', 's1', 9));
  // neighbor (R118)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الفضاء 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الكانادية الحديثة 9')), grade('l5', 's1', 9)); // R118 neighbor
}
console.log('ok هندسة الغواصات/اللغة المالايالامية الحديثة/علم الصحاري');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر ترفيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم ترفيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ترفيهي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم ترفيهي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الترفيهي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الترفيهي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر ترفيهي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم ترفيهي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم ترفيهي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر ترفيهي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R118)
    ['هي عندها معسكر كشفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم كشفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر كشفي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم ترفيهي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر ترفيهي شتوي/مخيم ترفيهي شتوي الجاي');

// 7) Facts آخر مبلغ اتورد لي منها بالظبط كان إمتى /
// آخر توريدة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتورد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتورد لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر توريدة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتورد لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتورد لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتورد لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتورد لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوردات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوردي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R118)
    ['آخر مبلغ اتوصل لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر وصلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر وصلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // already worked, swapped to توريدة above
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتورد لي منها بالظبط/توريدة منها يا بودي');

// 8) Compound عشرين/واحد وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 06:50 (31=07),
// إلا خمسين بالليل 05:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []],
    ['حصة ليها بكرة واحد وتلاتين وخمسين بالليل', '07:50', hF],
    ['ضيف حصة ليها بكرة واحد وتلاتين وخمسين بالليل', '07:50', hF],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين الصبح', '07:50', []],
    ['ضيف حصة لجودي محمود بكرة واحد وتلاتين وخمسين الصبح', '07:50', []],
    ['حصة ليها بكرة واحد وتلاتين وخمسين الصبح', '07:50', hF],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين المغرب', '07:50', []],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين العشا', '07:50', []],
    ['حصة ليها بكرة واحد وتلاتين وخمسين المغرب', '07:50', hF],
    ['حصة لجودي محمود بكرة واحد وتلاتين إلا خمسين بالليل', '06:10', []],
    ['حصة ليها بكرة واحد وتلاتين إلا خمسين بالليل', '06:10', hF],
    ['حصة لجودي محمود بكرة الساعة واحد وتلاتين وخمسين بالليل', '07:50', []],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []],
    ['ضيف حصة لجودي محمود بكرة واحد وتلاتين وخمسين الصبح', '07:50', []],
    ['حصة ليها بكرة واحد وتلاتين وخمسين بالليل', '07:50', hF],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين المغرب', '07:50', []],
    ['حصة لجودي محمود بكرة واحد وتلاتين إلا خمسين بالليل', '06:10', []],
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين ظهراً', '07:50', []],
    ['حصة ليها بكرة واحد وتلاتين وخمسين ظهراً', '07:50', hF],
    // neighbors (تلاتين/تسعة وعشرين R118 compound)
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحد وتلاتين وخمسين بالليل/الصبح المركبة');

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
    { status: 'وصول_صانع_الحلويات_اتقفل_نهائيا' },
    { status: 'وصول حلوانية اتقفل نهائيا' },
    { status: 'وصول_حلوانية_اتقفل_نهائيا' },
    // neighbors (R118 metzger)
    { metzger_access_gesperrt: true },
    { metzger_access_gesperrt_at: '2026-12-01' },
    { metzgerzugang_gesperrt: true },
    { metzgerzugang_gesperrt_at: '2026-12-01' },
    { metzgerAccessGesperrt: true },
    { metzgerAccessGesperrtAt: '2026-12-01' },
    { status: 'metzger_access_gesperrt' },
    { status: 'metzgerzugang_gesperrt' },
    { status: 'وصول القصاب اتقفل نهائيا' },
    { metzger_access_gesperrt: true },
    { metzgerzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول القصاب اتقفل نهائيا' },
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
console.log('review23Round119Boody20261221: all passed');
