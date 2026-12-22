/**
 * Review23 ROUND121 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-120 (checklist R119+R120). Probe-verified
 * FAILING before fix (all 9); swaps: هندسة الروبوتات/الطاقة/
 * الاتصالات/اللغة البنغالية/التاميلية/علم المناخ/النبات already
 * worked -> هندسة الميكروويف/اللغة البنجابية الحديثة/علم البكتيريا;
 * الأنشطة المسرحية already worked, تطوعي/التطوعية fresh failing;
 * وصول الصياد البحري fresh failing, وصول السماك اتقفل main guard.
 * Fresh: المعسكر/المخيم التطوعي الشتوي + الأنشطة التطوعية
 * ما عدا/غير; فقرات/فقرة/فقرتين corrections;
 * وقف الأعمال أربع سنين/إيقاف التنفيذ أربع سنين;
 * هي سلمت الأنشطة التطوعية كلها;
 * هندسة الميكروويف/اللغة البنجابية الحديثة/علم البكتيريا 9;
 * معسكر تطوعي شتوي الجاي;
 * آخر مبلغ اتثبت لي/آخر تثبيتة منها; تلاتة وتلاتين وخمسين compound;
 * fischer_access_gesperrt/وصول السماك اتقفل four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round121Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا المعسكر التطوعي الشتوي/
// المخيم التطوعي الشتوي = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في المعسكر التطوعي الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في المعسكر التطوعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر تطوعي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم التطوعي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم تطوعي شتوي ما عدا عمر إيهاب',
    'حضروا المعسكر التطوعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المعسكر التطوعي الشتوي ما عدا عمر إيهاب',
    'حضروا المخيم التطوعي الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم التطوعي الشتوي ما عدا عمر إيهاب',
    // neighbors (R120)
    'شاركوا في المعسكر السياحي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم السياحي الشتوي ما عدا عمر إيهاب',
    'حضروا المعسكر السياحي الشتوي ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في المعسكر التطوعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم التطوعي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في المعسكر التطوعي الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر تطوعي شتوي غير عمر إيهاب',
    'محدش شارك في المخيم التطوعي الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر التطوعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المعسكر التطوعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المخيم التطوعي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم التطوعي الشتوي ما عدا عمر إيهاب',
    'محدش حضر المعسكر التطوعي الشتوي غير عمر إيهاب', // already correct pre-fix (generic حضر), neighbor subform
    'محدش حضر المخيم التطوعي الشتوي غير عمر إيهاب',
    // neighbor (R120)
    'محدش شارك في المعسكر السياحي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة التطوعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التطوعية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة التطوعية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة التطوعية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة التطوعية غير عمر إيهاب',
    'محدش قدم الأنشطة التطوعية غير عمر إيهاب',
    'محدش سلم الأنشطة التطوعية غير عمر إيهاب',
    'محدش قدم الأنشطة التطوعية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في المعسكر التطوعي الشتوي/المخيم التطوعي الشتوي');

// 2) Corrections فقرات/فقرة/فقرتين (first wins),
// حصة تسعة فقرة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 فقرات 9', 'جودي محمود جابت 8 فقرة 9',
    'جودي محمود جابت 8 فقرتين 9',
    'جودي محمود جابت ثمانية فقرة تسعة',
    'جودي محمود جابت ثمانية فقرات تسعة',
    'جودي محمود جابت في هندسة الميكروويف 8 فقرة 9',
    'جودي محمود جابت 8 فقرة 9 في هندسة الميكروويف',
    'جودي محمود جابت في اللغة البنجابية الحديثة 8 فقرات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة فقرة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة فقرات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة فقرة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فقرة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة فقرة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فقرة عشرين بالليل')),
    add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فقرة عشرين ظهراً')),
    add('2026-12-19', '20:00'));
  for (const q of ['جودي محمود جابت 8 فقرات 9', 'جودي محمود جابت 8 فقرة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R120)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 جمل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة جملة عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok فقرات/فقرة/حصة تسعة فقرة عشرة');

// 3) Stop وقف الأعمال أربع سنين/إيقاف التنفيذ أربع سنين
// + أربع سنين before/after قبضت منها 1200 جنيه
// + من فضلك medial (refusal, no card).
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال أربع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربع سنين', hF],
    ['وقف الأعمال أربع سنين بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أربع سنين بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربع سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال أربع سنين', hF],
    ['من فضلك وقف الأعمال أربع سنين قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربع سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال أربع سنين', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربع سنين', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ أربع سنين', []],
    ['قبضت منه 1200 جنيه وقف الأعمال أربع سنين', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال أربع سنين', []],
    ['وقف الأعمال أربع سنين', []],
    ['إيقاف التنفيذ أربع سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال أربع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ أربع سنين', hF],
    ['وقف الأعمال أربع سنين قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ أربع سنين من فضلك قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال أربع سنين', []],
    ['إيقاف التنفيذ أربع سنين', []],
    ['امسح جودي محمود وقف الأعمال أربع سنين', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ أربع سنين', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال أربع سنين', hF],
    ['وقف الأعمال أربع سنين قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال أربعة سنين', hF],
    ['إيقاف التنفيذ أربعة سنين', []],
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
console.log('ok وقف الأعمال أربع سنين/إيقاف التنفيذ أربع سنين قبضت منها 1200');

// 4) Pronouns سلمت/قدمت الأنشطة التطوعية كلها
// النهاردة يا بودي (triple suffix).
{
  for (const q of ['هي سلمت الأنشطة التطوعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التطوعية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة التطوعية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة التطوعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التطوعية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة التطوعية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة التطوعية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة التطوعية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة التطوعية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة التطوعية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة التطوعية كلها النهاردة يا بودي خلاص',
    'هي سلمت كل الأنشطة التطوعية النهاردة خلاص يا بودي',
    'جودي محمود سلمت الأنشطة التطوعية كلها النهاردة يا بودي خلاص',
    // neighbors (R120)
    'هي سلمت الأنشطة السياحية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة السياحية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التطوعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التطوعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة التطوعية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو قدم الأنشطة التطوعية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة التطوعية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة التطوعية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الميكروويف', 'هندسة الميكروويف الحديثة',
    'اللغة البنجابية الحديثة', 'البنجابية الحديثة', 'الميكروويف القديمة',
    'علم البكتيريا', 'البكتيريا', 'هندسة الميكروويف القديمة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الميكروويف 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البنجابية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم البكتيريا تسعة')), grade('l5', 's1', 9));
  // neighbor (R120)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الميكاترونكس 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة العبرية الحديثة 9')), grade('l5', 's1', 9)); // R120 neighbor
}
console.log('ok هندسة الميكروويف/اللغة البنجابية الحديثة/علم البكتيريا');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر تطوعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم تطوعي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تطوعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها مخيم تطوعي شتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر التطوعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم التطوعي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر تطوعي شتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم تطوعي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم تطوعي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر تطوعي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجاي', hF, 'lf1'],
    // neighbors (R120)
    ['هي عندها معسكر سياحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم سياحي شتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر سياحي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم تطوعي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر تطوعي شتوي/مخيم تطوعي شتوي الجاي');

// 7) Facts آخر مبلغ اتثبت لي منها بالظبط كان إمتى /
// آخر تثبيتة منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتثبت لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تثبيتة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثبت لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تثبيتة منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثبت لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تثبيتة منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتثبت لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتثبت لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتثبت لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتثبتات منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتثبتي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلغالي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر إلغاء منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    // neighbors (R120)
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر توريدة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R119 neighbor
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتثبت لي منها بالظبط/تثبيتة منها يا بودي');

// 8) Compound عشرين/تلاتة وتلاتين وخمسين
// بالليل/الصبح/المغرب/العشا named+pronoun (all NULL;
// بالليل/الصبح/المغرب/العشا/ظهراً 09:50 (33=09),
// إلا خمسين بالليل 08:10; تسعة وعشرين kin neighbor).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', []],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', []],
    ['حصة ليها بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', hF],
    ['ضيف حصة ليها بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين الصبح', '09:50', []],
    ['ضيف حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين الصبح', '09:50', []],
    ['حصة ليها بكرة تلاتة وتلاتين وخمسين الصبح', '09:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين المغرب', '09:50', []],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين العشا', '09:50', []],
    ['حصة ليها بكرة تلاتة وتلاتين وخمسين المغرب', '09:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين إلا خمسين بالليل', '08:10', []],
    ['حصة ليها بكرة تلاتة وتلاتين إلا خمسين بالليل', '08:10', hF],
    ['حصة لجودي محمود بكرة الساعة تلاتة وتلاتين وخمسين بالليل', '09:50', []],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', []],
    ['ضيف حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين الصبح', '09:50', []],
    ['حصة ليها بكرة تلاتة وتلاتين وخمسين بالليل', '09:50', hF],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين المغرب', '09:50', []],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين إلا خمسين بالليل', '08:10', []],
    ['حصة لجودي محمود بكرة تلاتة وتلاتين وخمسين ظهراً', '09:50', []],
    ['حصة ليها بكرة تلاتة وتلاتين وخمسين ظهراً', '09:50', hF],
    // neighbors (تلاتين/تسعة وعشرين compound + واحد وتلاتين R119)
    ['حصة لجودي محمود بكرة اتنين وتلاتين وخمسين بالليل', '08:50', []], // R120 neighbor
    ['حصة لجودي محمود بكرة واحد وتلاتين وخمسين بالليل', '07:50', []], // R119 neighbor
    ['حصة لجودي محمود بكرة تلاتين وخمسين بالليل', '06:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين الصبح', '05:50', []],
    ['حصة لجودي محمود بكرة تسعة وعشرين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة تسعة وعشرين وخمسين بالليل', '05:50', hF],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تلاتة وتلاتين وخمسين بالليل/الصبح المركبة');

// 9) Portal fischer_access_gesperrt kin / وصول السماك
// اتقفل نهائيا / fischerAccessGesperrt (all four
// guards; kin fields + statuses resurrected,
// fischer_access_gesperrt/fischerzugang_gesperrt/
// وصول السماك اتقفل نهائيا neighbors).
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
    { status: 'وصول السماك اتقفل' },
    { status: 'وصول السماك اتقفل نهائيا' },
    { status: 'وصول_السماك_اتقفل' },
    { status: 'وصول_السماك_اتقفل_نهائيا' },
    { status: 'وصول سماك اتقفل نهائيا' },
    { status: 'وصول_الصياد_البحري_اتقفل_نهائيا' },
    { status: 'وصول سماكة اتقفل نهائيا' },
    { status: 'وصول_سماكة_اتقفل_نهائيا' },
    { status: 'وصول صياد السمك اتقفل نهائيا' },
    { status: 'وصول الصياد البحري اتقفل نهائيا' },
    // neighbors (R119 jaeger)
    { jaeger_access_gesperrt: true },
    { jaeger_access_gesperrt_at: '2026-12-01' },
    { jaegerzugang_gesperrt: true },
    { jaegerzugang_gesperrt_at: '2026-12-01' },
    { jaegerAccessGesperrt: true },
    { jaegerAccessGesperrtAt: '2026-12-01' },
    { status: 'jaeger_access_gesperrt' },
    { status: 'jaegerzugang_gesperrt' },
    { status: 'وصول الصياد اتقفل نهائيا' },
    { jaeger_access_gesperrt: true },
    { jaegerzugang_gesperrt_at: '2026-12-01' },
    { status: 'وصول الصياد اتقفل نهائيا' },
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
console.log('ok portal وصول السماك اتقفل نهائيا');
console.log('review23Round121Boody20261221: all passed');
