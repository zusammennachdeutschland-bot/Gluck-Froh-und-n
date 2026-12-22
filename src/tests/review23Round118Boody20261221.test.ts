/**
 * Review23 ROUND118 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-117. Probe-verified FAILING before fix
 * (all 9); swaps: المعسكر/المخيم الرياضي الشتوي + الأنشطة
 * الرياضية already worked -> الكشفي/الكشفية; هندسة الطيران +
 * علم المحيطات already worked -> هندسة الفضاء + علم الأنهار
 * الجليدية (اللغة الكانادية الحديثة kept, was failing);
 * وصول القصاب/قصاب/لحام اتقفل نهائيا already worked
 * (neighbor subforms, fields + اتقفل alone were failing).
 * Fresh: المعسكر/المخيم الكشفي الشتوي + الأنشطة الكشفية
 * ما عدا/غير; حروف/حرف/حرفين corrections;
 * وقف الأعمال عام وعامين/إيقاف التنفيذ عام وعامين;
 * هي سلمت الأنشطة الكشفية كلها;
 * هندسة الفضاء/اللغة الكانادية الحديثة/علم الأنهار الجليدية 9;
 * معسكر كشفي شتوي الجاي;
 * آخر مبلغ اتوصل لي/آخر وصلة منها; تلاتين وخمسين compound;
 * metzger_access_gesperrt/وصول القصاب اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round118Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر الكشفي الشتوي/
// المخيم الكشفي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر كشفي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الكشفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم كشفي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم الكشفي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الكشفي الشتوي ما عدا عمر إيهاب',
    // neighbors (R117)
    'شاركوا في المعسكر الإبداعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الإبداعي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر الإبداعي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر الكشفي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الكشفي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر الكشفي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر كشفي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم الكشفي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر الكشفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم الكشفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الكشفي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر الكشفي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم الكشفي الشتوي غير عمر إيهاب',
    // neighbor (R117)
    'محدش شارك في المعسكر الإبداعي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الكشفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الكشفية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الكشفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الكشفية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الكشفية غير عمر إيهاب',
    'محدش قدم الأنشطة الكشفية غير عمر إيهاب',
    'محدش سلم الأنشطة الكشفية غير عمر إيهاب',
    'محدش قدم الأنشطة الكشفية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر الكشفي الشتوي/المخيم الكشفي الشتوي');

// 2) Corrections حروف/حرف/حرفين (first wins),
// حصة تسعة حرف عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 حروف 9', 'جودي محمود جابت 8 حرف 9',
    'جودي محمود جابت 8 حرفين 9',
    'جودي محمود جابت ثمانية حرف تسعة',
    'جودي محمود جابت ثمانية حروف تسعة',
    'جودي محمود جابت في هندسة الفضاء 8 حرف 9',
    'جودي محمود جابت 8 حرف 9 في هندسة الفضاء',
    'جودي محمود جابت في اللغة الكانادية الحديثة 8 حروف 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة حرف عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة حروف عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة حرف عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة حرف عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة حرف اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة حرف عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة حرف عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 حروف 9', 'جودي محمود جابت 8 حرف 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R117)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أرقام 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة رقم عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok حروف/حرف/حصة تسعة حرف عشرة');

// 3) Stop وقف الأعمال عام وعامين/إيقاف التنفيذ عام وعامين
// + عام وعامين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال عام وعامين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عام وعامين', hF],
    ['وقف الأعمال عام وعامين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عام وعامين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عام وعامين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال عام وعامين', hF],
    ['من فضلك وقف الأعمال عام وعامين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عام وعامين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال عام وعامين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عام وعامين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ عام وعامين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال عام وعامين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال عام وعامين', []],
    ['وقف الأعمال عام وعامين', []],
    ['إيقاف التنفيذ عام وعامين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال عام وعامين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ عام وعامين', hF],
    ['وقف الأعمال عام وعامين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ عام وعامين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال عام وعامين', []],
    ['إيقاف التنفيذ عام وعامين', []],
    ['امسح جودي محمود وقف الأعمال عام وعامين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ عام وعامين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال عام وعامين', hF],
    ['وقف الأعمال عام وعامين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال عاماً وعامين', hF],
    ['إيقاف التنفيذ عاماً وعامين', []],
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
console.log('ok وقف الأعمال عام وعامين/إيقاف التنفيذ عام وعامين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة الكشفية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة الكشفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الكشفية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الكشفية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الكشفية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الكشفية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الكشفية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الكشفية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الكشفية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الكشفية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الكشفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الكشفية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة الكشفية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة الكشفية كلها النهاردة يا بودي خلاص',
    // neighbors (R117)
    'هي سلمت الأنشطة الإبداعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإبداعية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الكشفية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الكشفية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الكشفية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الكشفية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الكشفية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الكشفية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الفضاء', 'هندسة الفضاء الحديثة',
    'اللغة الكانادية الحديثة', 'الكانادية الحديثة', 'الفضاء القديم',
    'علم الأنهار الجليدية', 'الأنهار الجليدية', 'هندسة الفضاء القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الفضاء 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الكانادية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأنهار الجليدية تسعة')), grade('l5', 's1', 9));
  // neighbor (R117)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الصوت 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة التيلوغوية الحديثة 9')), grade('l5', 's1', 9)); // R117 neighbor
}
console.log('ok هندسة الفضاء/اللغة الكانادية الحديثة/علم الأنهار الجليدية');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر كشفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم كشفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر كشفي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم كشفي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الكشفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الكشفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر كشفي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم كشفي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم كشفي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر كشفي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R117)
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم إبداعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر إبداعي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم كشفي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر كشفي شتوي/مخيم كشفي شتوي الجاي');

// 7) Facts آخر مبلغ اتوصل لي منها بالظبط كان إمتى /
// آخر وصلة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتوصل لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر وصلة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوصل لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر وصلة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوصل لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر وصلة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوصل لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتوصل لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوصل لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتوصلات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتوصلي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R117)
    ['آخر مبلغ اتبعت لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إرسالية منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر إرسالية منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر بعثة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // already worked, swapped to وصلة above
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتوصل لي منها بالظبط/وصلة منها يا بودي');

// 8) Compound عشرين/تلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 06:50 (30=06),
// إلا خمسين بالليل 05:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة ليها بكرة تلاتين وخمسين بالليل', '06:50', hF],
    ['ضيف حصة ليها بكرة تلاتين وخمسين بالليل', '06:50', hF],
    ['حصة لجودي محمود بكرة تلاتين وخمسين الصبح', '06:50', []],
    ['ضيف حصة لجودي محمود بكرة تلاتين وخمسين الصبح', '06:50', []],
    ['حصة ليها بكرة تلاتين وخمسين الصبح', '06:50', hF],
    ['حصة لجودي محمود بكرة تلاتين وخمسين المغرب', '06:50', []],
    ['حصة لجودي محمود بكرة تلاتين وخمسين العشا', '06:50', []],
    ['حصة ليها بكرة تلاتين وخمسين المغرب', '06:50', hF],
    ['حصة لجودي محمود بكرة تلاتين إلا خمسين بالليل', '05:10', []],
    ['حصة ليها بكرة تلاتين إلا خمسين بالليل', '05:10', hF],
    ['حصة لجودي محمود بكرة الساعة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['ضيف حصة لجودي محمود بكرة تلاتين وخمسين الصبح', '06:50', []],
    ['حصة ليها بكرة تلاتين وخمسين بالليل', '06:50', hF],
    ['حصة لجودي محمود بكرة تلاتين وخمسين المغرب', '06:50', []],
    ['حصة لجودي محمود بكرة تلاتين إلا خمسين بالليل', '05:10', []],
    ['حصة لجودي محمود بكرة تلاتين وخمسين ظهراً', '06:50', []],
    ['حصة ليها بكرة تلاتين وخمسين ظهراً', '06:50', hF],
    // neighbors (تسعة/تمانية وعشرين R117 compound)
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين بالليل', '04:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين الصبح', '04:50', []],
    ['حصة لجودي محمود بكرة تمانية وعشرين وخمسين ظهراً', '04:50', []],
    ['حصة ليها بكرة تمانية وعشرين وخمسين بالليل', '04:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal metzger_access_gesperrt kin / وصول القصاب
// اتقفل نهائيا / metzgerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// metzger_access_gesperrt/metzgerzugang_gesperrt/
// وصول القصاب اتقفل نهائيا neighbors).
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
    { status: 'وصول القصاب اتقفل' },
    { status: 'وصول القصاب اتقفل نهائيا' },
    { status: 'وصول_القصاب_اتقفل' },
    { status: 'وصول_القصاب_اتقفل_نهائيا' },
    { status: 'وصول قصاب اتقفل نهائيا' },
    { status: 'وصول_لحام_اتقفل_نهائيا' },
    { status: 'وصول قصابة اتقفل نهائيا' },
    { status: 'وصول_قصابة_اتقفل_نهائيا' },
    // neighbors (R117 schuster)
    { schuster_access_gesperrt: true },
    { schuster_access_gesperrt_at: '2026-12-01' },
    { schusterzugang_gesperrt: true },
    { schusterzugang_gesperrt_at: '2026-12-01' },
    { schusterAccessGesperrt: true },
    { schusterAccessGesperrtAt: '2026-12-01' },
    { status: 'schuster_access_gesperrt' },
    { status: 'schusterzugang_gesperrt' },
    { status: 'وصول الإسكافي اتقفل نهائيا' },
    { schuster_access_gesperrt: true },
    { schusterzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الإسكافي اتقفل نهائيا' },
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
console.log('ok portal وصول القصاب اتقفل نهائيا');
console.log('review23Round118Boody20261221: all passed');
