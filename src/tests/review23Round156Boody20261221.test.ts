/**
 * Review23 ROUND156 — Boody/students/portal. NEW only,
 * deduped vs R154+R155 (checklist thru R155). Probe-verified before
 * fix: camp المغامرة/المغامراتي NULL, أنشطة المغامرة/الأنشطة
 * المغامراتية NULL; مفاتيح/مفتاح/مفتاحين + معالق/معلقة/معلقتين
 * PAYMENT fresh (دواليب/لمبات R155 neighbours);
 * تسعة وثلاثين سنة NULL both branches; أنشطة المعسكر
 * المغامراتي كلها NULL; هندسة الإنتاج النفطي/علم
 * السحالي البرية PAYMENT + الأذرية الحديثة bare
 * PAYMENT (الزراعي/الحيواني + اللغة الأذرية الحديثة
 * already grade, held neighbours);
 * معسكر مغامراتي شتوي الجاي NULL; آخر مبلغ اتدق/آخر دق
 * منها NULL fresh (نقر R155 neighbour);
 * سبعة وسبعين وخمسين NULL/clarify; knecht المعاون
 * البشوش already worked all four places (R155, neighbour)
 * + fresh الخادم/المرافق/المعاون الودود gone=false.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round156Boody20261221.test.ts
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

// 1) Exception معسكر المغامرة الشتوي/المعسكر المغامراتي الشتوي + أنشطة المغامرة/الأنشطة المغامراتية
{
  for (const q of ['شاركوا في معسكر المغامرة الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر المغامرة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المغامراتي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر مغامراتي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم المغامرة الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم المغامراتي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم مغامراتي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر المغامرة الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم المغامراتي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الخيالي الشتوي ما عدا عمر إيهاب', // R155 neighbour
    'حضروا المخيم الخيالي الشتوي ما عدا عمر إيهاب']) // R155 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر المغامرة الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم المغامراتي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر المغامرة الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر مغامراتي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم المغامرة الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر المغامراتي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم المغامراتي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر المغامرة الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الخيالي الشتوي غير عمر إيهاب']) // R155 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة المغامرة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المغامرة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المغامراتية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة المغامراتية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الخيالية ما عدا عمر إيهاب']) // R155 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة المغامرة غير عمر إيهاب',
    'محدش قدم أنشطة المغامرة غير عمر إيهاب',
    'محدش سلم الأنشطة المغامراتية غير عمر إيهاب',
    'محدش قدم الأنشطة المغامراتية غير عمر إيهاب',
    'محدش سلم الأنشطة الخيالية غير عمر إيهاب']) // R155 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر المغامرة الشتوي');

// 2) Corrections مفاتيح/مفتاح/مفتاحين + معالق/معلقة/معلقتين (probed PAYMENT fresh; already worked); دواليب/دولاب/لمبات/لمبة R155 neighbours
{
  for (const w of ['مفاتيح', 'مفتاح', 'مفتاحين', 'مفتاح',
    'معلقة', 'معلقتين', 'معالق', 'معلقة', 'معلقتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية مفاتيح تسعة',
    'جودي محمود جابت في هندسة الإنتاج النفطي 8 مفاتيح 9',
    'جودي محمود جابت 8 مفتاح 9 في هندسة الإنتاج النفطي',
    'جودي محمود جابت في اللغة الأذرية الحديثة 8 معلقة 9',
    'جودي محمود جابت في علم السحالي البرية 8 معالق 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['مفاتيح', 'مفتاح', 'مفتاح', 'معلقة', 'معالق', 'معلقة', 'معلقتين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة مفاتيح عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مفاتيح عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة مفتاح اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة معلقة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة معالق عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دواليب 9')), grade('l5', 's1', 8)); // R155 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دولاب 9')), grade('l5', 's1', 8)); // R155 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبات 9')), grade('l5', 's1', 8)); // R155 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبة 9')), grade('l5', 's1', 8)); // R155 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ستائر 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دواليب عشرة بالليل')), add('2026-12-19', '22:00')); // R155 neighbour
}
console.log('ok مفاتيح/مفتاح/معلقة/معالق/حصة تسعة مفاتيح عشرة');

// 3) Stop وقف الأعمال تسعة وثلاثين سنة/إيقاف التنفيذ تسعة وثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسعة وثلاثين سنة', hF],
    ['وقف الأعمال تسعة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ تسعة وثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسعة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال تسعة وثلاثين سنة', hF],
    ['من فضلك وقف الأعمال تسعة وثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال تسعة وثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال تسعة وثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تسعة وثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ تسعة وثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال تسعة وثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال تسعة وثلاثين سنة', []],
    ['وقف الأعمال تسعة وثلاثين سنة', []],
    ['إيقاف التنفيذ تسعة وثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال تسعة وثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ تسعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال تسعة وثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وثلاثين سنين', hF],
    ['إيقاف التنفيذ تسعة وثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسعة وثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تسعة وتلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسعة وثلاثون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تسع وثلاثين سنة', hF],
    ['وقف الأعمال تسعة وتلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال ثمانية وثلاثين سنة', 'وقف الأعمال ثمانية وثلاثين سنة']) { // R155 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال تسعة وثلاثين سنة/إيقاف التنفيذ تسعة وثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر المغامراتي كلها (+ أنشطة المغامرة)
{
  for (const q of ['هي سلمت أنشطة المعسكر المغامراتي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر المغامراتي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم المغامراتي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر المغامرة كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم المغامرة كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة المغامراتية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة المغامراتية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المغامرة كلها النهاردة يا بودي',
    'هي قدمت أنشطة المغامرة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر المغامراتي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر المغامراتي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة المغامراتية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الخيالي كلها النهاردة يا بودي', // R155 neighbour
    'هي سلمت الأنشطة الخيالية كلها النهاردة يا بودي']) // R155 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر المغامراتي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر المغامراتي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة المغامراتية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر المغامراتي كلها');

// 5) Subjects هندسة الإنتاج النفطي/اللغة الأذرية الحديثة/علم السحالي البرية
// (الغازي/القرغيزية/الضفادع البرية R155 neighbours; الأذرية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج النفطي', 'هندسة الإنتاج النفطي الحديثة',
    'الإنتاج النفطي', 'اللغة الأذرية الحديثة', 'الأذرية الحديثة',
    'اللغة الأذرية', 'اللغة الطاجيكية الحديثة', 'الطاجيكية الحديثة',
    'اللغة الطاجيكية', 'هندسة الإنتاج الغازي', 'اللغة القرغيزية الحديثة',
    'القرغيزية الحديثة', 'علم السحالي البرية', 'السحالي البرية',
    'علم الضفادع البرية', 'اللغة القرغيزية الحديثة', 'علم السحالي',
    'هندسة الإنتاج الزراعي', 'هندسة الإنتاج الحيواني', 'الإنتاج الزراعي']) { // last 3 held neighbours
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج النفطي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الأذرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم السحالي البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الغازي 9')), grade('l5', 's1', 9)); // R155 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة القرغيزية الحديثة 9')), grade('l5', 's1', 9)); // R155 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم السحالي 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الطاجيكية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في الطاجيكية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الضفادع البرية 9')), grade('l5', 's1', 9)); // R155 neighbour
}
console.log('ok هندسة الإنتاج النفطي/اللغة الأذرية الحديثة/علم السحالي البرية');

// 6) Future عندها معسكر مغامراتي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر مغامراتي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر المغامراتي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر المغامرة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم مغامراتي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المغامراتي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم المغامرة الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم المغامراتي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر المغامراتي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم المغامرة الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم مغامراتي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر مغامراتي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر خيالي شتوي الجاي', hF, 'lf1'], // R155 neighbour
    ['هي عندها المعسكر الخيالي الشتوي الجاي', hF, 'lf1'], // R155 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم مغامراتي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر مغامراتي شتوي الجاي');

// 7) Last money آخر مبلغ اتدق لي منها / آخر دق منها NULL fresh
// (نقر R155 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر دق منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتدق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتدق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتدق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتدقت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدقي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنقر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R155 neighbour
    ['آخر نقر منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R155 neighbour
    ['آخر دقات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق اتدق لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر دقة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقر منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R155 neighbour
    ['آخر نقر منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نقر منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر نقرات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R155 neighbour
    ['آخر مبلغ اتنقر لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتدق لي منها بالظبط/دق منها يا بودي');

// 8) Compound سبعة وسبعين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة سبعة وسبعين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة سبعة وسبعين وخمسين بالليل', '05:50', []],
    ['حصة ليها بكرة سبعة وسبعين وخمسين بالليل', '05:50', hF],
    ['ضيف حصة ليها بكرة سبعة وسبعين وخمسين بالليل', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعين وخمسين الصبح', '05:50', []],
    ['حصة ليها بكرة سبعة وسبعين وخمسين الصبح', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعين وخمسين المغرب', '05:50', []],
    ['حصة لجودي محمود بكرة سبعة وسبعين وخمسين العشا', '05:50', []],
    ['حصة ليها بكرة سبعة وسبعين وخمسين المغرب', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعين إلا خمسين بالليل', '04:10', []],
    ['حصة ليها بكرة سبعة وسبعين إلا خمسين بالليل', '04:10', hF],
    ['حصة لجودي محمود بكرة الساعة سبعة وسبعين وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة سبعة وسبعين وخمسين ظهراً', '05:50', []],
    ['حصة ليها بكرة سبعة وسبعين وخمسين ظهراً', '05:50', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعين إلا خمسين ظهراً', '04:10', []],
    ['حصة ليها بكرة سبعة وسبعين إلا خمسين ظهراً', '04:10', hF],
    ['حصة لجودي محمود بكرة سبعة وسبعون وخمسين بالليل', '05:50', []],
    ['حصة لجودي محمود بكرة ستة وسبعين وخمسين بالليل', '04:50', []], // R155 neighbour
    ['حصة ليها بكرة ستة وسبعين وخمسين ظهراً', '04:50', hF], // R155 neighbour
    ['حصة لجودي محمود بكرة ستة وسبعين إلا خمسين بالليل', '03:10', []], // R155 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة سبعة وسبعين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون البشوش already worked all four
// places R155 neighbour; fresh الخادم/المرافق/المعاون الودود gone=false)
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { knecht_access_gesperrt: true }, // base neighbour
    { knecht_access_gesperrt_at: '2026-12-01' },
    { knechtAccessGesperrt: true },
    { knechtAccessGesperrtAt: '2026-12-01' },
    { knechtzugang_gesperrt: true },
    { knechtzugang_gesperrt_at: '2026-12-01' },
    { status: 'knecht_access_gesperrt' },
    { status: 'knecht_portalzugang_gesperrt' },
    { status: 'knecht_portal_access_gesperrt' },
    { status: 'knechtzugang_gesperrt' },
    { status: 'knechtzugang_blockiert' },
    { status: 'وصول المعاون الطيب اتقفل نهائيا' }, // probed already-working neighbour
    { status: 'وصول المعاون الطيب اتقفل' },
    { status: 'وصول_المعاون_الطيب_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الطيب_اتقفل' },
    { status: 'وصول معاون طيب اتقفل نهائيا' },
    { status: 'وصول_معاون_طيب_اتقفل' },
    { status: 'وصول الخادم الودود اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم الودود اتقفل' },
    { status: 'وصول_الخادم_الودود_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الودود_اتقفل' },
    { status: 'وصول خادم ودود اتقفل نهائيا' },
    { status: 'وصول_خادم_ودود_اتقفل' },
    { status: 'وصول المرافق الودود اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق الودود اتقفل' },
    { status: 'وصول_المرافق_الودود_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الودود_اتقفل' },
    { status: 'وصول مرافق ودود اتقفل نهائيا' },
    { status: 'وصول_مرافق_ودود_اتقفل' },
    { status: 'وصول المعاون الودود اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الودود اتقفل' },
    { status: 'وصول_المعاون_الودود_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الودود_اتقفل' },
    { status: 'وصول معاون ودود اتقفل نهائيا' },
    { status: 'وصول_معاون_ودود_اتقفل' },
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R155 neighbour
    { status: 'وصول_الخادم_الطيب_اتقفل_نهائيا' }, // R155 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R155 neighbour
    { magd_access_gesperrt: true }, // R137 neighbour
    { status: 'وصول الخدامة اتقفل نهائيا' },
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
  assert.equal(isPortalStudentGoneRecord({ knecht_access_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knecht_access_gesperrt_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtAccessGesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtAccessGesperrtAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtzugang_gesperrt: false }), false);
  assert.equal(isPortalStudentGoneRecord({ knechtzugang_gesperrt_at: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول المعاون البشوش/الخادم الودود/المرافق الودود/المعاون الودود اتقفل نهائيا');
console.log('review23Round156Boody20261221: all passed');
