/**
 * Review23 ROUND124 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-123 (checklist R122+R123). Probe-verified
 * FAILING before fix (all 9, probe-verified incl. fresh
 * subjects هندسة البلازما/اللغة الويلزية الحديثة/علم المناعة
 * الجزيئية — none already worked, no swaps needed).
 * Fresh: المعسكر/المخيم التوجيهي الشتوي + الأنشطة التوجيهية
 * ما عدا/غير; فصول/فصل/فصلين corrections;
 * وقف الأعمال سبع سنين/إيقاف التنفيذ سبع سنين;
 * هي سلمت الأنشطة التوجيهية كلها;
 * هندسة البلازما/اللغة الويلزية الحديثة/علم المناعة الجزيئية 9;
 * معسكر توجيهي شتوي الجاي;
 * آخر مبلغ اتصدق لي/آخر تصديقة منها; ستة وتلاتين وخمسين compound;
 * weber_access_gesperrt/وصول النساج اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round124Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التوجيهي الشتوي/
// المخيم التوجيهي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر توجيهي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم توجيهي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    // neighbors (R123)
    'شاركوا في المعسكر الإرشادي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإرشادي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإرشادي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التوجيهي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التوجيهي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التوجيهي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر توجيهي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التوجيهي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التوجيهي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التوجيهي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التوجيهي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التوجيهي الشتوي غير عمر إيهاب',
    // neighbor (R123)
    'محدش شارك في المعسكر الإرشادي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التوجيهية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التوجيهية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التوجيهية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التوجيهية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التوجيهية غير عمر إيهاب',
    'محدش قدم الأنشطة التوجيهية غير عمر إيهاب',
    'محدش سلم الأنشطة التوجيهية غير عمر إيهاب',
    'محدش قدم الأنشطة التوجيهية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التوجيهي الشتوي/المخيم التوجيهي الشتوي');

// 2) Corrections فصول/فصل/فصلين (first wins),
// حصة تسعة فصل عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 فصول 9', 'جودي محمود جابت 8 فصل 9',
    'جودي محمود جابت 8 فصلين 9',
    'جودي محمود جابت ثمانية فصل تسعة',
    'جودي محمود جابت ثمانية فصول تسعة',
    'جودي محمود جابت في هندسة البلازما 8 فصل 9',
    'جودي محمود جابت 8 فصل 9 في هندسة البلازما',
    'جودي محمود جابت في اللغة الويلزية الحديثة 8 فصول 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة فصل عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة فصول عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة فصل عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة فصل اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فصل عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 فصول 9', 'جودي محمود جابت 8 فصل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R123)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مقاطع 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مقطع عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok فصول/فصل/حصة تسعة فصل عشرة');

// 3) Stop وقف الأعمال سبع سنين/إيقاف التنفيذ سبع سنين
// + سبع سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال سبع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبع سنين', hF],
    ['وقف الأعمال سبع سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبع سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبع سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال سبع سنين', hF],
    ['من فضلك وقف الأعمال سبع سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبع سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال سبع سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبع سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ سبع سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال سبع سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال سبع سنين', []],
    ['وقف الأعمال سبع سنين', []],
    ['إيقاف التنفيذ سبع سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال سبع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ سبع سنين', hF],
    ['وقف الأعمال سبع سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ سبع سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال سبع سنين', []],
    ['إيقاف التنفيذ سبع سنين', []],
    ['امسح جودي محمود وقف الأعمال سبع سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ سبع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال سبع سنين', hF],
    ['وقف الأعمال سبع سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال سبعة سنين', hF],
    ['إيقاف التنفيذ سبعة سنين', []],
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
console.log('ok وقف الأعمال سبع سنين/إيقاف التنفيذ سبع سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التوجيهية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التوجيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التوجيهية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التوجيهية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التوجيهية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التوجيهية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التوجيهية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التوجيهية كلها النهاردة يا بودي خلاص',
    // neighbors (R123)
    'هي سلمت الأنشطة الإرشادية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإرشادية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التوجيهية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التوجيهية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التوجيهية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التوجيهية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التوجيهية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التوجيهية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة البلازما', 'هندسة البلازما الحديثة',
    'اللغة الويلزية الحديثة', 'الويلزية الحديثة', 'البلازما القديم',
    'علم المناعة الجزيئية', 'المناعة الجزيئية', 'هندسة البلازما القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة البلازما 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الويلزية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم المناعة الجزيئية تسعة')), grade('l5', 's1', 9));
  // neighbor (R123)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة النانو 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المالطية الحديثة 9')), grade('l5', 's1', 9)); // R123 neighbor
}
console.log('ok هندسة البلازما/اللغة الويلزية الحديثة/علم المناعة الجزيئية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر توجيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم توجيهي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر توجيهي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم توجيهي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التوجيهي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التوجيهي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر توجيهي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم توجيهي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم توجيهي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر توجيهي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R123)
    ['هي عندها معسكر إرشادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إرشادي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إرشادي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم توجيهي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر توجيهي شتوي/مخيم توجيهي شتوي الجاي');

// 7) Facts آخر مبلغ اتصدق لي منها بالظبط كان إمتى /
// آخر تصديقة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تصديقة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تصديقة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتصدق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتصدق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتصدق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتصدقات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتصدقي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R123)
    ['آخر مبلغ اتعتمد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر اعتمادة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر اعتمادة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R122 neighbor
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتصدق لي منها بالظبط/تصديقة منها يا بودي');

// 8) Compound عشرين/ستة وتلاتين وخمسين
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا 00:50, ظهراً 12:50 (36=12),
// إلا خمسين بالليل 23:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة ستة وتلاتين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين بالليل', '00:50', []],
    ['حصة ليها بكرة ستة وتلاتين وخمسين بالليل', '00:50', hF],
    ['ضيف حصة ليها بكرة ستة وتلاتين وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين الصبح', '00:50', []],
    ['ضيف حصة لجودي محمود بكرة ستة وتلاتين وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة ستة وتلاتين وخمسين الصبح', '00:50', hF],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين العشا', '00:50', []],
    ['حصة ليها بكرة ستة وتلاتين وخمسين المغرب', '00:50', hF],
    ['حصة لجودي محمود بكرة ستة وتلاتين إلا خمسين بالليل', '23:10', []],
    ['حصة ليها بكرة ستة وتلاتين إلا خمسين بالليل', '23:10', hF],
    ['حصة لجودي محمود بكرة الساعة ستة وتلاتين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين بالليل', '00:50', []],
    ['ضيف حصة لجودي محمود بكرة ستة وتلاتين وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة ستة وتلاتين وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة ستة وتلاتين إلا خمسين بالليل', '23:10', []],
    ['حصة لجودي محمود بكرة ستة وتلاتين وخمسين ظهراً', '12:50', []],
    ['حصة ليها بكرة ستة وتلاتين وخمسين ظهراً', '12:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R121)
    ['حصة لجودي محمود بكرة خمسة وتلاتين وخمسين بالليل', '11:50', []], // R123 neighbor
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []], // R122 neighbor
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة ستة وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal weber_access_gesperrt kin / وصول النساج
// اتقفل نهائيا / weberAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// weber_access_gesperrt/weberzugang_gesperrt/
// وصول النساج اتقفل نهائيا neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { weber_access_gesperrt: true },
    { weber_access_gesperrt_at: '2026-12-01' },
    { weberAccessGesperrt: true },
    { weberAccessGesperrtAt: '2026-12-01' },
    { weberzugang_gesperrt: true },
    { weberzugang_gesperrt_at: '2026-12-01' },
    { status: 'weber_access_gesperrt' },
    { status: 'weber_portalzugang_gesperrt' },
    { status: 'weber_portal_access_gesperrt' },
    { status: 'weberzugang_gesperrt' },
    { status: 'weberzugang_blockiert' },
    { status: 'وصول النساج اتقفل' },
    { status: 'وصول النساج اتقفل نهائيا' },
    { status: 'وصول_النساج_اتقفل' },
    { status: 'وصول_النساج_اتقفل_نهائيا' },
    { status: 'وصول نساج اتقفل نهائيا' },
    { status: 'وصول_صاحب_النول_اتقفل_نهائيا' },
    { status: 'وصول نساجة اتقفل نهائيا' },
    { status: 'وصول_نساجة_اتقفل_نهائيا' },
    { status: 'وصول النساجة اتقفل نهائيا' },
    { status: 'وصول صاحب النول اتقفل نهائيا' },
    // neighbors (R123 schmidt)
    { schmidt_access_gesperrt: true },
    { schmidt_access_gesperrt_at: '2026-12-01' },
    { schmidtzugang_gesperrt: true },
    { schmidtzugang_gesperrt_at: '2026-12-01' },
    { schmidtAccessGesperrt: true },
    { schmidtAccessGesperrtAt: '2026-12-01' },
    { status: 'schmidt_access_gesperrt' },
    { status: 'schmidtzugang_gesperrt' },
    { status: 'وصول الحداد اتقفل نهائيا' },
    { schmidt_access_gesperrt: true },
    { schmidtzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الحداد اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ weber_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ weber_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ weberAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ weberAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ weberzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ weberzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول النساج اتقفل نهائيا');
console.log('review23Round124Boody20261221: all passed');
