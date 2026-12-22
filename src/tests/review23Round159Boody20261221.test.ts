/**
 * Review23 ROUND159 — Boody/students/portal. NEW only,
 * deduped vs R157+R158 (checklist thru R158). Probe-verified before
 * fix: camp حديث/المعسكر الحديث الشتوي NULL, أنشطة المعسكر
 * الحديث/الأنشطة الحديثة NULL; كوبايات/كوباية/كوبايتين +
 * كاسات/كاسة/كاستين PAYMENT fresh (أكواب/كوب already grade,
 * كوبايات/كاسات R158 neighbours);
 * اتنين وأربعين سنة NULL both branches; أنشطة المعسكر
 * الحديث كلها NULL; هندسة الإنتاج الكهربائي/اللغة
 * الباشقيرية الحديثة/الشيشانية الحديثة bare/علم الأسود
 * البرية PAYMENT (الميكانيكي/الأويغورية + الغزلان held neighbours);
 * معسكر حديث شتوي الجاي NULL; آخر مبلغ اتلطش/آخر لطش
 * منها NULL fresh (لطش R158 neighbour);
 * عشرة وثمانين وخمسين NULL; knecht المعاون الرقيق
 * already worked all four places (R158, neighbour)
 * + fresh الخادم/المرافق/المعاون الرقيق gone=false.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round159Boody20261221.test.ts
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

// 1) Exception معسكر حديث شتوي/المعسكر الحديث الشتوي + أنشطة حديثة/الأنشطة الحديثة
{
  for (const q of ['شاركوا في معسكر حديث شتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر حديث شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الحديث الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر حديث شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم حديث شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الحديث الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم حديث شتوي ما عدا عمر إيهاب',
    'حضروا معسكر حديث شتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الحديث الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر المغامراتي الشتوي ما عدا عمر إيهاب', // R158 neighbour
    'حضروا المخيم الخيالي الشتوي ما عدا عمر إيهاب']) // R158 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر حديث شتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الحديث الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر حديث شتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر حديث شتوي غير عمر إيهاب',
    'محدش شارك في مخيم حديث شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الحديث الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الحديث الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر حديث شتوي غير عمر إيهاب',
    'محدش شارك في المعسكر المغامراتي الشتوي غير عمر إيهاب']) // R158 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة حديثة ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة حديثة ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحديثة ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الحديثة ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر الحديث ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم الحديث ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة المغامراتية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الجديدة ما عدا عمر إيهاب']) // R158 neighbours
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة حديثة غير عمر إيهاب',
    'محدش قدم أنشطة حديثة غير عمر إيهاب',
    'محدش سلم الأنشطة الحديثة غير عمر إيهاب',
    'محدش قدم الأنشطة الحديثة غير عمر إيهاب',
    'محدش سلم أنشطة المعسكر الحديث غير عمر إيهاب',
    'محدش قدم أنشطة المخيم الحديث غير عمر إيهاب',
    'محدش سلم الأنشطة المغامراتية غير عمر إيهاب']) // R158 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر حديث شتوي');

// 2) Corrections كوبايات/كوباية/كوبايتين + كاسات/كاسة/كاستين (probed PAYMENT fresh); دواليب/دولاب/لمبات/لمبة R158 neighbours
{
  for (const w of ['كوبايات', 'كوباية', 'كوبايتين', 'كوباية',
    'كاسة', 'كاستين', 'كاسات', 'كاسة', 'كاستين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية كوبايات تسعة',
    'جودي محمود جابت في هندسة الإنتاج الكهربائي 8 كوبايات 9',
    'جودي محمود جابت 8 كوباية 9 في هندسة الإنتاج الكهربائي',
    'جودي محمود جابت في اللغة الباشقيرية الحديثة 8 كاسة 9',
    'جودي محمود جابت في علم الأسود البرية 8 كاسات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['كوبايات', 'كوباية', 'كوباية', 'كاسة', 'كاسات', 'كاسة', 'كاستين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة كوبايات عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كوبايات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة كوباية اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كاسة عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة كاسات عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دواليب 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 دولاب 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبات 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 لمبة 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مفاتيح 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أكواب 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 كوب 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 برطمانات 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 زجاجات 9')), grade('l5', 's1', 8)); // R158 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة دواليب عشرة بالليل')), add('2026-12-19', '22:00')); // R158 neighbour
}
console.log('ok كوبايات/كوباية/كاسة/كاسات/حصة تسعة كوبايات عشرة');

// 3) Stop وقف الأعمال اتنين وأربعين سنة/إيقاف التنفيذ اتنين وأربعين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتنين وأربعين سنة', hF],
    ['وقف الأعمال اتنين وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ اتنين وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتنين وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال اتنين وأربعين سنة', hF],
    ['من فضلك وقف الأعمال اتنين وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال اتنين وأربعين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال اتنين وأربعين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ اتنين وأربعين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ اتنين وأربعين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال اتنين وأربعين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال اتنين وأربعين سنة', []],
    ['وقف الأعمال اتنين وأربعين سنة', []],
    ['إيقاف التنفيذ اتنين وأربعين سنة', []],
    ['امسح جودي محمود وقف الأعمال اتنين وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ اتنين وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال اتنين وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وأربعين سنين', hF],
    ['إيقاف التنفيذ اتنين وأربعين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتنين وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين واربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ اتنين واربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين وأربعون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال اتنين واربعون سنة', hF],
    ['وقف الأعمال اتنين واربعين سنة', []],
    ['وقف الأعمال اثنين وأربعين سنة', []],
    ['إيقاف التنفيذ اثنين وأربعين سنة', []],
    ['وقف الأعمال اثنان وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال اثنين وأربعين سنة', hF],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال واحد وأربعين سنة', 'وقف الأعمال واحد وأربعين سنة']) { // R158 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال اتنين وأربعين سنة/إيقاف التنفيذ اتنين وأربعين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الحديث كلها (+ أنشطة حديثة)
{
  for (const q of ['هي سلمت أنشطة المعسكر الحديث كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الحديث كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الحديث كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر الحديث كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم الحديث كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الحديثة كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الحديثة كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة حديثة كلها النهاردة يا بودي',
    'هي قدمت أنشطة حديثة كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الحديث النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الحديث كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الحديثة كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر المغامراتي كلها النهاردة يا بودي', // R158 neighbour
    'هي سلمت الأنشطة المغامراتية كلها النهاردة يا بودي',
    'هي سلمت أنشطة المعسكر الجديد كلها النهاردة يا بودي']) // R158 neighbours
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الحديث كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الحديث كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الحديثة كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الحديث كلها');

// 5) Subjects هندسة الإنتاج الكهربائي/اللغة الباشقيرية الحديثة/علم الأسود البرية
// (النفطي/الأذرية/السحالي البرية R158 neighbours; الباشقيرية الحديثة bare probed PAYMENT fresh)
{
  for (const kind of ['هندسة الإنتاج الكهربائي', 'هندسة الإنتاج الكهربائي الحديثة',
    'الإنتاج الكهربائي', 'اللغة الباشقيرية الحديثة', 'الباشقيرية الحديثة',
    'اللغة الباشقيرية', 'اللغة الشيشانية الحديثة', 'الشيشانية الحديثة',
    'اللغة الشيشانية', 'هندسة الإنتاج الميكانيكي', 'اللغة الأويغورية الحديثة',
    'الأويغورية الحديثة', 'علم الأسود البرية', 'الأسود البرية',
    'علم الغزلان البرية', 'اللغة الأويغورية الحديثة', 'علم الأسود',
    'هندسة الإنتاج الزراعي', 'هندسة الإنتاج الحيواني', 'الإنتاج الزراعي']) { // last 3 held neighbours
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الكهربائي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الباشقيرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأسود البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الميكانيكي 9')), grade('l5', 's1', 9)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأويغورية الحديثة 9')), grade('l5', 's1', 9)); // R158 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الأسود 9')), grade('l5', 's1', 9)); // probed PAYMENT fresh
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الشيشانية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في الشيشانية الحديثة 9')), grade('l5', 's1', 9)); // kin, already grade
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الغزلان البرية 9')), grade('l5', 's1', 9)); // R158 neighbour
}
console.log('ok هندسة الإنتاج الكهربائي/اللغة الباشقيرية الحديثة/علم الأسود البرية');

// 6) Future عندها معسكر حديث شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر حديث شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الحديث الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر حديث شتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم حديث شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحديث الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم حديث شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحديث الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الحديث الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم حديث شتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم حديث شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر حديث شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر مغامراتي شتوي الجاي', hF, 'lf1'], // R158 neighbour
    ['هي عندها المعسكر المغامراتي الشتوي الجاي', hF, 'lf1'], // R158 neighbour
    ['هي عندها معسكر جديد شتوي الجاي', hF, 'lf1'], // R158 neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم حديث شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر حديث شتوي الجاي');

// 7) Last money آخر مبلغ اتلطش لي منها / آخر لطش منها NULL fresh
// (دق R158 neighbour; اتراجع/مراجعة already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتلطش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر لطش منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلطش لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر لطش منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلطش لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر لطش منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلطش لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتلطش لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلطش لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتلطشت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتلطشي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر لطشات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر لطش اتلطش لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر لطشة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر دق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر لطش منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر لطش منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر دقات منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر مبلغ اتدق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر مبلغ اتراجع لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مراجعة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر مبلغ اتخبط لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
    ['آخر خبط منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R158 neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتلطش لي منها بالظبط/لطش منها يا بودي');

// 8) Compound عشرة وثمانين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة عشرة وثمانين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة عشرة وثمانين وخمسين بالليل', '08:50', []],
    ['حصة ليها بكرة عشرة وثمانين وخمسين بالليل', '08:50', hF],
    ['ضيف حصة ليها بكرة عشرة وثمانين وخمسين بالليل', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرة وثمانين وخمسين الصبح', '08:50', []],
    ['حصة ليها بكرة عشرة وثمانين وخمسين الصبح', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرة وثمانين وخمسين المغرب', '08:50', []],
    ['حصة لجودي محمود بكرة عشرة وثمانين وخمسين العشا', '08:50', []],
    ['حصة ليها بكرة عشرة وثمانين وخمسين المغرب', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرة وثمانين إلا خمسين بالليل', '07:10', []],
    ['حصة ليها بكرة عشرة وثمانين إلا خمسين بالليل', '07:10', hF],
    ['حصة لجودي محمود بكرة الساعة عشرة وثمانين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة عشرة وثمانين وخمسين ظهراً', '08:50', []],
    ['حصة ليها بكرة عشرة وثمانين وخمسين ظهراً', '08:50', hF],
    ['حصة لجودي محمود بكرة عشرة وثمانين إلا خمسين ظهراً', '07:10', []],
    ['حصة ليها بكرة عشرة وثمانين إلا خمسين ظهراً', '07:10', hF],
    ['حصة لجودي محمود بكرة عشرة وثمانون وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة تسعة وسبعين وخمسين بالليل', '07:50', []], // R158 neighbour
    ['حصة ليها بكرة تسعة وسبعين وخمسين ظهراً', '07:50', hF], // R158 neighbour
    ['حصة لجودي محمود بكرة تسعة وسبعين إلا خمسين بالليل', '06:10', []], // R158 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة عشرة وثمانين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (المعاون الودود already worked all four
// places R158 neighbour; fresh الخادم/المرافق/المعاون الودود gone=false)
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
    { status: 'وصول المعاون الودود اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول المعاون الودود اتقفل' },
    { status: 'وصول_المعاون_الودود_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الودود_اتقفل' },
    { status: 'وصول معاون رقيق اتقفل نهائيا' },
    { status: 'وصول_معاون_رقيق_اتقفل' },
    { status: 'وصول الخادم الرقيق اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم الرقيق اتقفل' },
    { status: 'وصول_الخادم_الرقيق_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الرقيق_اتقفل' },
    { status: 'وصول خادم رقيق اتقفل نهائيا' },
    { status: 'وصول_خادم_رقيق_اتقفل' },
    { status: 'وصول المرافق الرقيق اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق الرقيق اتقفل' },
    { status: 'وصول_المرافق_الرقيق_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الرقيق_اتقفل' },
    { status: 'وصول مرافق رقيق اتقفل نهائيا' },
    { status: 'وصول_مرافق_رقيق_اتقفل' },
    { status: 'وصول المعاون الرقيق اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الرقيق اتقفل' },
    { status: 'وصول_المعاون_الرقيق_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الرقيق_اتقفل' },
    { status: 'وصول معاون رقيق اتقفل نهائيا' },
    { status: 'وصول_معاون_رقيق_اتقفل' },
    { status: 'وصول المعاون اللطيف اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول_الخادم_اللطيف_اتقفل_نهائيا' }, // R158 neighbour
    { status: 'وصول المرافق اللطيف اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول المعاون الحنون اتقفل نهائيا' }, // R157 neighbour
    { status: 'وصول_الخادم_الحنون_اتقفل_نهائيا' }, // R158 neighbour
    { status: 'وصول المرافق الحنون اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول المعاون الشريف اتقفل نهائيا' }, // R158 neighbour
    { status: 'وصول_الخادم_الطيب_اتقفل_نهائيا' }, // R158 neighbour
    { status: 'وصول المرافق الأمين اتقفل نهائيا' }, // R158 neighbour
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
console.log('ok portal وصول المعاون الودود/الخادم الرقيق/المرافق الرقيق/المعاون الرقيق اتقفل نهائيا');
console.log('review23Round159Boody20261221: all passed');
