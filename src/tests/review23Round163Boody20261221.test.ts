/**
 * Review23 ROUND163 — Boody/students/portal. NEW only,
 * deduped vs R160-R162 (checklist thru R162). Probe-verified before
 * fix: camp حرفي/يدوي + أنشطة حرفية/يدوية/المعسكر الحرفي NULL
 * (فني/موسيقي probed already-working, not taken); صواني/صينية/
 * صينيتين probed already-grade (held, swapped) -> أطباق تقديم/
 * طبق تقديم/طبقين تقديم/أطباق التقديم + سلطانيات/سلطانية/
 * سلطانيتين PAYMENT fresh; ستة/ست وأربعين سنة NULL both branches;
 * أنشطة المعسكر الحرفي/اليدوي كلها NULL; هندسة الإنتاج الخشبي/
 * اللغة الإنغوشية الحديثة/الدارغينية الحديثة bare/علم الفهود
 * البرية PAYMENT; معسكر حرفي/يدوي شتوي الجاي NULL; آخر مبلغ
 * اتنتش/آخر نتش منها NULL fresh; أربعة وثمانين وخمسين NULL;
 * knecht الخادم/المرافق/المعاون الوقور gone=false all four places
 * (المرافق المتواضع R162 neighbour held; المحترم/الرزين probed
 * gone=false, not taken).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round163Boody20261221.test.ts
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


// 1) Exception معسكر حرفي/يدوي شتوي + أنشطة حرفية/يدوية
{
  for (const q of ['شاركوا في معسكر حرفي شتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر حرفي شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الحرفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم حرفي شتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الحرفي الشتوي ما عدا عمر إيهاب',
    'حضروا معسكر حرفي شتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الحرفي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر يدوي شتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر اليدوي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم يدوي شتوي ما عدا عمر إيهاب',
    'حضروا المخيم اليدوي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الطبيعي الشتوي ما عدا عمر إيهاب', // R162 neighbour
    'شاركوا في المعسكر التقليدي الشتوي ما عدا عمر إيهاب', // R161 neighbour
    'شاركوا في معسكر فني شتوي ما عدا عمر إيهاب']) // probed already-working neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر حرفي شتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم اليدوي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر حرفي شتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر حرفي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم يدوي شتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الحرفي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم اليدوي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر يدوي شتوي غير عمر إيهاب',
    'محدش شارك في المعسكر الطبيعي الشتوي غير عمر إيهاب']) // R162 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة حرفية ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة حرفية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الحرفية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الحرفية ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر الحرفي ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم الحرفي ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة يدوية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة اليدوية ما عدا عمر إيهاب',
    'كلهم سلموا أنشطة المعسكر اليدوي ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة المخيم اليدوي ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الطبيعية ما عدا عمر إيهاب', // R162 neighbour
    'كلهم سلموا الأنشطة التقليدية ما عدا عمر إيهاب']) // R161 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة حرفية غير عمر إيهاب',
    'محدش قدم أنشطة حرفية غير عمر إيهاب',
    'محدش سلم الأنشطة الحرفية غير عمر إيهاب',
    'محدش سلم أنشطة المعسكر الحرفي غير عمر إيهاب',
    'محدش قدم أنشطة المخيم اليدوي غير عمر إيهاب',
    'محدش سلم الأنشطة اليدوية غير عمر إيهاب',
    'محدش سلم الأنشطة الطبيعية غير عمر إيهاب']) // R162 neighbour
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر حرفي/يدوي شتوي');

// 2) Corrections أطباق تقديم/طبق تقديم + سلطانيات (صواني probed held, swapped)
{
  for (const w of ['أطباق تقديم', 'طبق تقديم', 'طبقين تقديم', 'أطباق التقديم',
    'طبق التقديم', 'سلطانيات', 'سلطانية', 'سلطانيتين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية أطباق تقديم تسعة',
    'جودي محمود جابت في هندسة الإنتاج الخشبي 8 أطباق تقديم 9',
    'جودي محمود جابت 8 سلطانية 9 في هندسة الإنتاج الخشبي',
    'جودي محمود جابت في اللغة الإنغوشية الحديثة 8 طبق تقديم 9',
    'جودي محمود جابت في علم الفهود البرية 8 سلطانيات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['أطباق تقديم', 'طبق تقديم', 'سلطانيات', 'سلطانية', 'سلطانيتين'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة أطباق تقديم عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سلطانيات عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة طبق تقديم اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة سلطانية عشرين بالليل')), add('2026-12-19', '08:00'));
  for (const w of ['صواني', 'صينية', 'صينيتين', 'أطباق', 'طبق', 'مصافي', 'مغرفة', 'طناجر', 'قدور'])
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w); // held/R161/R162 neighbours
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة مصافي عشرة بالليل')), add('2026-12-19', '22:00')); // R162 neighbour
}
console.log('ok أطباق تقديم/سلطانيات/حصة تسعة أطباق تقديم عشرة');

// 3) Stop وقف الأعمال ستة وأربعين سنة/إيقاف التنفيذ ستة وأربعين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وأربعين سنة', hF],
    ['وقف الأعمال ستة وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ستة وأربعين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ستة وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ستة وأربعين سنة', hF],
    ['من فضلك وقف الأعمال ستة وأربعين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ستة وأربعين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ستة وأربعين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ستة وأربعين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ستة وأربعين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ستة وأربعين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ستة وأربعين سنة', []],
    ['وقف الأعمال ستة وأربعين سنة', []],
    ['إيقاف التنفيذ ستة وأربعين سنة', []],
    ['امسح جودي محمود وقف الأعمال ستة وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ستة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ستة وأربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وأربعين سنين', hF],
    ['إيقاف التنفيذ ستة وأربعين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة وأربعين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة واربعين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ستة واربعين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة وأربعون سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ستة واربعون سنة', hF],
    ['وقف الأعمال ستة واربعين سنة', []],
    ['وقف الأعمال ست وأربعين سنة', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ست وأربعين سنة', hF],
    ['إيقاف التنفيذ ست وأربعين سنين', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال خمسة وأربعين سنة', 'وقف الأعمال خمسة وأربعين سنة', // R162 neighbour
    'قبضت منها 1200 جنيه وقف الأعمال أربعة وأربعين سنة', 'وقف الأعمال أربعة وأربعين سنة']) { // R161 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('ايوه', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال ستة وأربعين سنة/إيقاف التنفيذ ستة وأربعين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الحرفي/اليدوي كلها
{
  for (const q of ['هي سلمت أنشطة المعسكر الحرفي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الحرفي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الحرفي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المخيم الحرفي كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الحرفية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الحرفية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة حرفية كلها النهاردة يا بودي',
    'هي قدمت أنشطة حرفية كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الحرفي النهاردة يا بودي خلاص',
    'هي سلمت أنشطة المعسكر اليدوي كلها النهاردة يا بودي',
    'هي قدمت الأنشطة اليدوية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة يدوية كلها النهاردة يا بودي',
    'جودي محمود سلمت أنشطة المعسكر الحرفي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة اليدوية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر الطبيعي كلها النهاردة يا بودي', // R162 neighbour
    'هي سلمت أنشطة المعسكر التقليدي كلها النهاردة يا بودي']) // R161 neighbour
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الحرفي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الحرفي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة اليدوية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الحرفي كلها');

// 5) Subjects هندسة الإنتاج الخشبي/اللغة الإنغوشية الحديثة/الدارغينية/علم الفهود البرية
{
  for (const kind of ['هندسة الإنتاج الخشبي', 'هندسة الإنتاج الخشبي الحديثة',
    'الإنتاج الخشبي', 'اللغة الإنغوشية الحديثة', 'الإنغوشية الحديثة',
    'اللغة الإنغوشية', 'اللغة الدارغينية الحديثة', 'الدارغينية الحديثة',
    'اللغة الدارغينية', 'علم الفهود البرية', 'الفهود البرية', 'علم الفهود']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الخشبي 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة الإنغوشية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الفهود البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج الجلدي 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الشركسية الحديثة 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة الأبخازية الحديثة 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الضباع البرية 9')), grade('l5', 's1', 9)); // R162 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج النسيجي 9')), grade('l5', 's1', 9)); // R161 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثعالب البرية 9')), grade('l5', 's1', 9)); // R161 neighbour
}
console.log('ok هندسة الإنتاج الخشبي/اللغة الإنغوشية الحديثة/علم الفهود البرية');

// 6) Future عندها معسكر حرفي/يدوي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر حرفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الحرفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم حرفي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحرفي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الحرفي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الحرفي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم حرفي شتوي الحصة اللي جاية', hF, 'lf1'],
    ['هي عندها معسكر يدوي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم اليدوي الشتوي الجاي', hF, 'lf1'],
    ['جودي محمود عندها مخيم حرفي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر حرفي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر طبيعي شتوي الجاي', hF, 'lf1'], // R162 neighbour
    ['هي عندها معسكر تقليدي شتوي الجاي', hF, 'lf1'], // R161 neighbour
    ['هي عندها معسكر فني شتوي الجاي', hF, 'lf1'], // probed already-working neighbour
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم حرفي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر حرفي شتوي الجاي');

// 7) Last money آخر مبلغ اتنتش لي منها / آخر نتش منها NULL fresh
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتنتش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نتش منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنتش لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر نتش منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنتش لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر نتش منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنتش لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتنتش لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنتش لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتنتشت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتنتشي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر نتشات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نتشة منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر نتش اتنتش لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتهبش لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R162 neighbour
    ['آخر هبش منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R162 neighbour
    ['آخر مبلغ اتهبد لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R161 neighbour
    ['آخر هبد منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R161 neighbour
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتنتش لي منها بالظبط/نتش منها يا بودي');

// 8) Compound أربعة وثمانين وخمسين (ليها+ظهراً+إلا خمسين)
// Wrapped-hour-12 pins updated 2026-12-22: 36/48/60/72/84
// now parse like real اتناشر (R100) — بالليل/الصبح/المغرب/
// العشا 00:50, إلا خمسين بالليل 23:10; ظهراً unchanged.
// Old 12:50 بالليل was noon-at-night; 12 بالليل = midnight.
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة أربعة وثمانين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وثمانين وخمسين بالليل', '00:50', []],
    ['حصة ليها بكرة أربعة وثمانين وخمسين بالليل', '00:50', hF],
    ['ضيف حصة ليها بكرة أربعة وثمانين وخمسين بالليل', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وثمانين وخمسين الصبح', '00:50', []],
    ['حصة ليها بكرة أربعة وثمانين وخمسين الصبح', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وثمانين وخمسين المغرب', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وثمانين وخمسين العشا', '00:50', []],
    ['حصة ليها بكرة أربعة وثمانين وخمسين المغرب', '00:50', hF],
    ['حصة لجودي محمود بكرة أربعة وثمانين إلا خمسين بالليل', '23:10', []],
    ['حصة ليها بكرة أربعة وثمانين إلا خمسين بالليل', '23:10', hF],
    ['حصة لجودي محمود بكرة الساعة أربعة وثمانين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة أربعة وثمانين وخمسين ظهراً', '12:50', []],
    ['حصة ليها بكرة أربعة وثمانين وخمسين ظهراً', '12:50', hF],
    ['حصة لجودي محمود بكرة أربعة وثمانين إلا خمسين ظهراً', '11:10', []],
    ['حصة ليها بكرة أربعة وثمانين إلا خمسين ظهراً', '11:10', hF],
    ['حصة لجودي محمود بكرة أربعة وثمانون وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة اربعة وثمانين وخمسين بالليل', '00:50', []],
    ['حصة لجودي محمود بكرة تلاتة وثمانين وخمسين بالليل', '11:50', []], // R162 neighbour
    ['حصة لجودي محمود بكرة اتنين وثمانين وخمسين بالليل', '10:50', []], // R161 neighbour
    ['حصة ليها بكرة تلاتة وثمانين وخمسين ظهراً', '11:50', hF], // R162 neighbour
    ['حصة لجودي محمود بكرة تلاتة وثمانين إلا خمسين بالليل', '10:10', []], // R162 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة أربعة وثمانين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht الوقور combos in all four places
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
    { status: 'وصول الخادم الوقور اتقفل نهائيا' }, // fresh
    { status: 'وصول الخادم الوقور اتقفل' },
    { status: 'وصول_الخادم_الوقور_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_الوقور_اتقفل' },
    { status: 'وصول خادم وقور اتقفل نهائيا' },
    { status: 'وصول_خادم_وقور_اتقفل' },
    { status: 'وصول المرافق الوقور اتقفل نهائيا' }, // fresh
    { status: 'وصول المرافق الوقور اتقفل' },
    { status: 'وصول_المرافق_الوقور_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الوقور_اتقفل' },
    { status: 'وصول مرافق وقور اتقفل نهائيا' },
    { status: 'وصول_مرافق_وقور_اتقفل' },
    { status: 'وصول المعاون الوقور اتقفل نهائيا' }, // fresh
    { status: 'وصول المعاون الوقور اتقفل' },
    { status: 'وصول_المعاون_الوقور_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الوقور_اتقفل' },
    { status: 'وصول معاون وقور اتقفل نهائيا' },
    { status: 'وصول_معاون_وقور_اتقفل' },
    { status: 'وصول الخادم المتواضع اتقفل نهائيا' }, // R162 neighbour
    { status: 'وصول المرافق المتواضع اتقفل نهائيا' }, // R162 neighbour
    { status: 'وصول المعاون المتواضع اتقفل نهائيا' }, // R162 neighbour
    { status: 'وصول_الخادم_المهذب_اتقفل_نهائيا' }, // R161 neighbour
    { status: 'وصول المرافق المهذب اتقفل نهائيا' }, // R161 neighbour
    { status: 'وصول المعاون الوديع اتقفل نهائيا' }, // R160 neighbour
    { magd_access_gesperrt: true }, // neighbour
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
      assert.ok(!/https?:|portal|token/i.test(r?.reply || ''), `no link leak ${JSON.stringify(extra)}`);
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
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول الخادم/المرافق/المعاون الوقور اتقفل نهائيا');
console.log('review23Round163Boody20261221: all passed');
