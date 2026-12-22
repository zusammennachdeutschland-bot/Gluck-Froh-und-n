/**
 * Review23 ROUND147 — Boody/students/portal. NEW only,
 * deduped vs R145+R146 (checklist). Probe-verified before
 * fix: camp الجدل/الجدلي NULL, أنشطة الجدل/الأنشطة
 * الجدلية NULL; شوك/سكاكين/فناجين/أباريق PAYMENT;
 * ثلاثين سنة NULL both branches; أنشطة المعسكر
 * الجدلي كلها NULL; هندسة الإنتاج الحيواني/اللغة
 * المونتينيغرية الحديثة/علم القوارض البرية PAYMENT
 * (السمكي/السلوفينية/الثدييات R146 neighbours);
 * معسكر جدلي شتوي الجاي NULL; اتدقق/تدقيقة/تدقيقات
 * already worked (neighbours), آخر تدقيق منها NULL fresh;
 * تمانية وستين وخمسين NULL/clarify; knecht الخادم المخلص/
 * المرافق الوفي/المعاون الأمين gone=false four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round147Boody20261221.test.ts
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


// 1) Exception معسكر الجدل الشتوي/المعسكر الجدلي الشتوي + أنشطة الجدل/الأنشطة الجدلية
{
  for (const q of ['شاركوا في معسكر الجدل الشتوي ما عدا عمر إيهاب',
    'كلهم شاركوا في معسكر الجدل الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر الجدلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في معسكر جدلي شتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم الجدل الشتوي ما عدا عمر إيهاب',
    'شاركوا في المخيم الجدلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في مخيم جدلي شتوي ما عدا عمر إيهاب',
    'حضروا معسكر الجدل الشتوي ما عدا عمر إيهاب',
    'كلهم حضروا المخيم الجدلي الشتوي ما عدا عمر إيهاب',
    'شاركوا في المعسكر النقاشي الشتوي ما عدا عمر إيهاب', // R146 neighbour
    'حضروا المخيم النقاشي الشتوي ما عدا عمر إيهاب']) // R146 neighbour
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في معسكر الجدل الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المخيم الجدلي الشتوي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في معسكر الجدل الشتوي غير عمر إيهاب',
    'ما حدش شارك في معسكر جدلي شتوي غير عمر إيهاب',
    'محدش شارك في مخيم الجدل الشتوي غير عمر إيهاب',
    'كلهم ما شاركوش في المعسكر الجدلي الشتوي ما عدا عمر إيهاب',
    'كلهم ما حضروش المخيم الجدلي الشتوي ما عدا عمر إيهاب',
    'محدش حضر معسكر الجدل الشتوي غير عمر إيهاب',
    'محدش شارك في المعسكر النقاشي الشتوي غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا أنشطة الجدل ما عدا عمر إيهاب',
    'كلهم قدموا أنشطة الجدل ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة الجدلية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الجدلية ما عدا عمر إيهاب',
    'كلهم سلموا الأنشطة النقاشية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم أنشطة الجدل غير عمر إيهاب',
    'محدش قدم أنشطة الجدل غير عمر إيهاب',
    'محدش سلم الأنشطة الجدلية غير عمر إيهاب',
    'محدش قدم الأنشطة الجدلية غير عمر إيهاب',
    'محدش سلم الأنشطة النقاشية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء معسكر الجدل الشتوي');

// 2) Corrections شوك/سكاكين/فناجين/أباريق
{
  for (const w of ['شوك', 'شوكة', 'شوكتين', 'سكاكين', 'سكين', 'سكينين',
    'فناجين', 'فنجان', 'فنجانين', 'أباريق', 'إبريق', 'إبريقين']) {
    assert.deepEqual(acts(cmd(`جودي محمود جابت 8 ${w} 9`)), grade('l5', 's1', 8), w);
    assert.ok(!(cmd(`جودي محمود جابت 8 ${w} 9`)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), w);
  }
  for (const q of ['جودي محمود جابت ثمانية شوك تسعة',
    'جودي محمود جابت في هندسة الإنتاج الحيواني 8 شوك 9',
    'جودي محمود جابت 8 سكاكين 9 في هندسة الإنتاج الحيواني',
    'جودي محمود جابت في اللغة المونتينيغرية الحديثة 8 فناجين 9',
    'جودي محمود جابت في علم القوارض البرية 8 أباريق 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const w of ['شوك', 'شوكة', 'سكاكين', 'سكين', 'فناجين', 'أباريق', 'إبريق'])
    assert.deepEqual(acts(cmd(`حصة لجودي محمود بكرة تسعة ${w} عشرة بالليل`)),
      add('2026-12-19', '22:00'), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة تسعة شوك عشرة بالليل')), add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة شوك عشرة الصبح')), add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة سكاكين اتنين ظهراً')), add('2026-12-19', '14:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة فناجين عشرين بالليل')), add('2026-12-19', '08:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أباريق عشرين ظهراً')), add('2026-12-19', '20:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 أطباق 9')), grade('l5', 's1', 8)); // R146 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 ملاعق 9')), grade('l5', 's1', 8)); // R146 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 صواني 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مباخر 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 شموع 9')), grade('l5', 's1', 8)); // R146 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فوانيس 9')), grade('l5', 's1', 8)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 فازات 9')), grade('l5', 's1', 8)); // R146 neighbour
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة أطباق عشرة بالليل')), add('2026-12-19', '22:00')); // R146 neighbour
}
console.log('ok شوك/سكاكين/فناجين/أباريق/حصة تسعة شوك عشرة');

// 3) Stop وقف الأعمال ثلاثين سنة/إيقاف التنفيذ ثلاثين سنة both branches
{
  for (const [q, h] of [
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ثلاثين سنة', hF],
    ['وقف الأعمال ثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['إيقاف التنفيذ ثلاثين سنة بعد قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['قبضت منها 1200 جنيه من فضلك وقف الأعمال ثلاثين سنة', hF],
    ['من فضلك وقف الأعمال ثلاثين سنة قبضت منها 1200 جنيه', hF],
    ['وقف الأعمال ثلاثين سنة من فضلك قبضت منها 1200 جنيه', hF],
    ['جودي محمود قبضت منها 1200 جنيه من فضلك وقف الأعمال ثلاثين سنة', []],
    ['دفعت جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ثلاثين سنة', []],
    ['قبضت من جودي محمود 1200 جنيه من فضلك إيقاف التنفيذ ثلاثين سنة', []],
    ['قبضت منه 1200 جنيه وقف الأعمال ثلاثين سنة', hM],
    ['دفع عمر إيهاب 1200 جنيه وقف الأعمال ثلاثين سنة', []],
    ['وقف الأعمال ثلاثين سنة', []],
    ['إيقاف التنفيذ ثلاثين سنة', []],
    ['امسح جودي محمود وقف الأعمال ثلاثين سنة', []],
    ['قبضت منها 1200 جنيه وقف التنفيذ ثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف الأعمال ثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثين سنين', hF],
    ['إيقاف التنفيذ ثلاثين سنين', []],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ ثلاثين سنوات', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال تلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثين سنة', hF],
    ['قبضت منها 1200 جنيه إيقاف التنفيذ تلاتين سنة', hF],
    ['قبضت منها 1200 جنيه وقف الأعمال ثلاثون سنة', hF],
    ['وقف الأعمال تلاتين سنة', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['قبضت منها 1200 جنيه وقف الأعمال تسعة وعشرين سنة', 'وقف الأعمال تسعة وعشرين سنة']) { // R146 neighbour
    const r = cmd(q, snap, hF);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''), q);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  assert.ok(!cmd('تمام', snap, [{ role: 'user', text: 'امسح جودي محمود' }])?.actions?.length);
  assert.ok(!cmd('تمام يا بودي', snap, hF)?.actions?.length);
}
console.log('ok وقف الأعمال ثلاثين سنة/إيقاف التنفيذ ثلاثين سنة');

// 4) Pronouns هي سلمت/قدمت أنشطة المعسكر الجدلي كلها (+ أنشطة الجدل)
{
  for (const q of ['هي سلمت أنشطة المعسكر الجدلي كلها النهاردة يا بودي',
    'هي قدمت أنشطة المعسكر الجدلي كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المخيم الجدلي كلها النهاردة يا بودي',
    'هي سلمت أنشطة معسكر الجدل كلها النهاردة يا بودي',
    'هي قدمت أنشطة مخيم الجدل كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الجدلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الجدلية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة الجدل كلها النهاردة يا بودي',
    'هي قدمت أنشطة الجدل كلها النهاردة خلاص يا بودي',
    'هي سلمت كل أنشطة المعسكر الجدلي النهاردة يا بودي خلاص',
    'جودي محمود سلمت أنشطة المعسكر الجدلي كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الجدلية كلها النهاردة خلاص يا بودي',
    'هي سلمت أنشطة المعسكر النقاشي كلها النهاردة يا بودي', // R146 neighbour
    'هي سلمت الأنشطة النقاشية كلها النهاردة يا بودي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم أنشطة المعسكر الجدلي كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش أنشطة المعسكر الجدلي كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الجدلية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت أنشطة المعسكر الجدلي كلها');

// 5) Subjects هندسة الإنتاج الحيواني/اللغة المونتينيغرية الحديثة/علم القوارض البرية (السمكي/السلوفينية/الثدييات R146 neighbours)
{
  for (const kind of ['هندسة الإنتاج الحيواني', 'هندسة الإنتاج الحيواني الحديثة',
    'الإنتاج الحيواني', 'اللغة المونتينيغرية الحديثة', 'المونتينيغرية الحديثة',
    'اللغة المونتينيغرية', 'هندسة الإنتاج السمكي', 'اللغة السلوفينية الحديثة',
    'السلوفينية الحديثة', 'علم القوارض البرية', 'القوارض البرية',
    'علم الثدييات البرية', 'اللغة البوسنية الحديثة', 'اللغة المقدونية الحديثة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الإنتاج الحيواني 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة المونتينيغرية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم القوارض البرية تسعة')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الإنتاج السمكي 9')), grade('l5', 's1', 9)); // R146 neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة المقدونية الحديثة 9')), grade('l5', 's1', 9)); // probed already-working neighbour
  assert.deepEqual(acts(cmd('جودي محمود جابت في اللغة البوسنية الحديثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم الثدييات البرية 9')), grade('l5', 's1', 9)); // R146 neighbour
}
console.log('ok هندسة الإنتاج الحيواني/اللغة المونتينيغرية الحديثة/علم القوارض البرية');

// 6) Future عندها معسكر جدلي شتوي الجاي
{
  for (const [q, h, lesson] of [
    ['هي عندها معسكر جدلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المعسكر الجدلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها معسكر الجدل الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم جدلي شتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الجدلي الشتوي الجاي', hF, 'lf1'],
    ['هي عندها مخيم الجدل الشتوي الجاي', hF, 'lf1'],
    ['هي عندها المخيم الجدلي الشتوي الجاية', hF, 'lf1'],
    ['هي عندها المعسكر الجدلي الشتوي الحصة الجاية', hF, 'lf1'],
    ['هي عندها مخيم الجدل الشتوي الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها مخيم جدلي شتوي الجاي', [], 'lf1'],
    ['عمر إيهاب عنده معسكر جدلي شتوي الجاي', [], 'lof'],
    ['هي عندها معسكر نقاشي شتوي الجاي', hF, 'lf1'], // R146 neighbour
    ['هي عندها معسكر نقاشي شتوي الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها مخيم جدلي شتوي بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي معسكر جدلي شتوي الجاي');

// 7) Last money آخر مبلغ اتدقق لي منها / آخر تدقيق منها
// (اتحقق/اعتماد neighbours already worked)
{
  for (const [q, h, re] of [
    ['آخر مبلغ اتدقق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تدقيق منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدقق لي منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تدقيق منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدقق لي منها كان إمتى؟', hF, /2026-12-15/],
    ['آخر تدقيق منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتدقق لي منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ اتدقق لي جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتدقق لي جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر مبلغ اتدققت منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتدققي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحقق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // probed already-working neighbour
    ['آخر تحقق منها يا بودي كان إمتى؟', hF, /2026-12-15/], // R146 neighbour
    ['آخر مبلغ اتحقق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/], // R146 neighbour
    ['آخر تحققات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ اتحقق لي منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تدقيقات منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تدقيق اتدقق لي جودي محمود يا بودي كان إمتى؟', [], /2026-12-15/],
    ['آخر تدقيقة منها يا بودي كان إمتى؟', hF, /2026-12-15/], // probed already-working kin
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ اتدقق لي منها بالظبط/تدقيق منها يا بودي');

// 8) Compound تمانية وستين وخمسين (ليها+ظهراً+إلا خمسين)
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة تمانية وستين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين بالليل', '08:50', []],
    ['حصة ليها بكرة تمانية وستين وخمسين بالليل', '08:50', hF],
    ['ضيف حصة ليها بكرة تمانية وستين وخمسين بالليل', '08:50', hF],
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين الصبح', '08:50', []],
    ['حصة ليها بكرة تمانية وستين وخمسين الصبح', '08:50', hF],
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين المغرب', '08:50', []],
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين العشا', '08:50', []],
    ['حصة ليها بكرة تمانية وستين وخمسين المغرب', '08:50', hF],
    ['حصة لجودي محمود بكرة تمانية وستين إلا خمسين بالليل', '07:10', []],
    ['حصة ليها بكرة تمانية وستين إلا خمسين بالليل', '07:10', hF],
    ['حصة لجودي محمود بكرة الساعة تمانية وستين وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة تمانية وستين وخمسين ظهراً', '20:50', []],
    ['حصة ليها بكرة تمانية وستين وخمسين ظهراً', '20:50', hF],
    ['حصة لجودي محمود بكرة تمانية وستين إلا خمسين ظهراً', '19:10', []],
    ['حصة ليها بكرة تمانية وستين إلا خمسين ظهراً', '19:10', hF],
    ['حصة لجودي محمود بكرة تمانية وستون وخمسين بالليل', '08:50', []],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين بالليل', '07:50', []], // R146 neighbour
    ['حصة ليها بكرة سبعة وستين وخمسين ظهراً', '19:50', hF],
    ['حصة لجودي محمود بكرة سبعة وستين وخمسين بالليل', '07:50', []], // R146 neighbour
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة تمانية وستين وخمسين بالليل/ظهراً المركبة');

// 9) Portal knecht subforms (الخادم المخلص/المرافق الوفي/المعاون الأمين fresh;
// الخادم الوفي/المرافق المقيم/المعاون المقيم R146 neighbours)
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
    { status: 'وصول الخادم المخلص اتقفل نهائيا' },
    { status: 'وصول الخادم المخلص اتقفل' },
    { status: 'وصول_الخادم_المخلص_اتقفل_نهائيا' },
    { status: 'وصول_الخادم_المخلص_اتقفل' },
    { status: 'وصول خادم مخلص اتقفل نهائيا' },
    { status: 'وصول_خادم_مخلص_اتقفل' },
    { status: 'وصول المرافق الوفي اتقفل نهائيا' },
    { status: 'وصول المرافق الوفي اتقفل' },
    { status: 'وصول_المرافق_الوفي_اتقفل_نهائيا' },
    { status: 'وصول_المرافق_الوفي_اتقفل' },
    { status: 'وصول مرافق وفي اتقفل نهائيا' },
    { status: 'وصول_مرافق_وفي_اتقفل' },
    { status: 'وصول المعاون الأمين اتقفل نهائيا' },
    { status: 'وصول المعاون الأمين اتقفل' },
    { status: 'وصول_المعاون_الأمين_اتقفل_نهائيا' },
    { status: 'وصول_المعاون_الأمين_اتقفل' },
    { status: 'وصول معاون أمين اتقفل نهائيا' },
    { status: 'وصول_معاون_أمين_اتقفل' },
    { status: 'وصول الخادم الوفي اتقفل نهائيا' }, // R146 neighbour
    { status: 'وصول_المرافق_الأمين_اتقفل_نهائيا' },
    { status: 'وصول المعاون المقيم اتقفل نهائيا' }, // R146 neighbour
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
console.log('ok portal وصول الخادم المخلص/المرافق الوفي/المعاون الأمين اتقفل نهائيا');
console.log('review23Round147Boody20261221: all passed');
