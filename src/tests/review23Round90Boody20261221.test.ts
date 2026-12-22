/**
 * Review23 ROUND90 — Boody/students/portal. NEW only,
 * deduped vs rounds 1-89. Fresh probing: «شاركوا في
 * الأولمبياد المدرسي/المنافسة المدرسية ما عدا X» NULL,
 * «حضروا الأولمبياد/المنافسة المدرسية ما عدا X» present
 * (wrong), «محدش شارك في الأولمبياد/المنافسة غير X»
 * NULL, «ما شاركوش/ما حضروش ... ما عدا X» refusal
 * (محدش حضر الأولمبياد/المنافسة already present);
 * «8 درجات/درجة/درجتين 9» PAYMENT, «حصة تسعة درجة
 * عشرة» NULL, with هندسة الطاقة subject PAYMENT; وقف
 * الأعمال كلها/إيقاف التنفيذ كله before/after قبضت
 * منها 500 جنيه + من فضلك medial already refusal
 * neighbors; هي سلمت/قدمت الأنشطة الإضافية كلها
 * النهاردة يا بودي NULL, triple suffix NULL, ما
 * سلمتش refusal, سلموا/محدش سلم الأنشطة الإضافية ما
 * عدا NULL; جابت في هندسة الطاقة/اللغة البورمية/
 * علم المحيطات 9 PAYMENT; عندها أولمبياد مدرسي/
 * منافسة مدرسية الجاي NULL (bare أولمبياد الجاي
 * already exempt, bare منافسة الجاي NULL too); آخر
 * مبلغ تسلمته منها بالظبط كان إمتى / آخر تسلم منها
 * يا بودي كان إمتى NULL; ضيف حصة واحدة واتنين
 * وأربعين ظهراً/بالليل/بعد العصر/المغرب/العشا
 * compound named+pronoun already correct neighbors
 * (واثنين/واثنتين وأربعين were clarify/NULL); portal
 * guardian_access_blocked / وصول ولي الأمر اتقفل
 * نهائيا / vormundzugang_blockiert already gone, but
 * kin guardiansAccessBlocked(+At)/vormundAccessBlocked
 * (+At)/guardian_access_blocked(+_at) fields and
 * guardians_access_blocked/وصول ولي الامر اتقفل
 * نهائيا (no hamza)/vormundzugang_gesperrt statuses
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round90Boody20261221.test.ts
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

// 1) Exception شاركوا/حضروا الأولمبياد/المنافسة
// المدرسية = absent; محدش شارك/ما شاركوش/ما حضروش
// = present.
{
  for (const q of ['شاركوا في الأولمبياد المدرسي ما عدا عمر إيهاب',
    'كلهم شاركوا في الأولمبياد المدرسي ما عدا عمر إيهاب',
    'شاركوا في أولمبياد مدرسي ما عدا عمر إيهاب',
    'شاركوا في المنافسة المدرسية ما عدا عمر إيهاب',
    'شاركوا في منافسة مدرسية ما عدا عمر إيهاب',
    'حضروا الأولمبياد المدرسي ما عدا عمر إيهاب',
    'كلهم حضروا الأولمبياد المدرسي ما عدا عمر إيهاب',
    'حضروا المنافسة المدرسية ما عدا عمر إيهاب',
    'كلهم حضروا المنافسة المدرسية ما عدا عمر إيهاب',
    // neighbors (R89)
    'شاركوا في المسابقة المدرسية ما عدا عمر إيهاب',
    'حضروا البطولة المدرسية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'absent'), q);
  assert.deepEqual(acts(cmd('كل البنات شاركن في الأولمبياد المدرسي ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات شاركن في المنافسة المدرسية ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  for (const q of ['محدش شارك في الأولمبياد المدرسي غير عمر إيهاب',
    'ما حدش شارك في أولمبياد مدرسي غير عمر إيهاب',
    'محدش شارك في المنافسة المدرسية غير عمر إيهاب',
    'كلهم ما شاركوش في الأولمبياد المدرسي ما عدا عمر إيهاب',
    'كلهم ما حضروش الأولمبياد المدرسي ما عدا عمر إيهاب',
    'كلهم ما شاركوش في المنافسة المدرسية ما عدا عمر إيهاب',
    'كلهم ما حضروش المنافسة المدرسية ما عدا عمر إيهاب',
    // neighbors (already present before R90)
    'محدش حضر الأولمبياد المدرسي غير عمر إيهاب',
    'محدش حضر المنافسة المدرسية غير عمر إيهاب',
    'محدش شارك في المسابقة المدرسية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  for (const q of ['كلهم سلموا الأنشطة الإضافية ما عدا عمر إيهاب',
    'كلهم قدموا الأنشطة الإضافية ما عدا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', false), q);
  for (const q of ['محدش سلم الأنشطة الإضافية غير عمر إيهاب',
    'محدش قدم الأنشطة الإضافية غير عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي كانت حاضرة', snap, hF)), att('l5', 's1', 'present'));
}
console.log('ok استثناء شاركوا في الأولمبياد/المنافسة المدرسية');

// 2) Corrections درجات/درجة/درجتين (first wins),
// حصة تسعة درجة عشرة (second wins).
{
  for (const q of ['جودي محمود جابت 8 درجات 9', 'جودي محمود جابت 8 درجة 9',
    'جودي محمود جابت 8 درجتين 9',
    'جودي محمود جابت ثمانية درجة تسعة',
    'جودي محمود جابت ثمانية درجات تسعة',
    'جودي محمود جابت في هندسة الطاقة 8 درجة 9',
    'جودي محمود جابت 8 درجة 9 في هندسة الطاقة',
    'جودي محمود جابت في اللغة البورمية 8 درجات 9'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  for (const q of ['حصة لجودي محمود بكرة تسعة درجة عشرة بالليل',
    'حصة لجودي محمود بكرة تسعة درجات عشرة بالليل',
    'حصة لجودي محمود بكرة الساعة تسعة درجة عشرة بالليل'])
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', '22:00'), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة درجة عشرة الصبح')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة واحدة درجة اتنين ظهراً')),
    add('2026-12-19', '14:00'));
  for (const q of ['جودي محمود جابت 8 درجات 9', 'جودي محمود جابت 8 درجة 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors (R89/R88)
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تقييمات 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة تقييم عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تدقيق 9')), grade('l5', 's1', 8));
}
console.log('ok درجات/درجة/حصة تسعة درجة عشرة');

// 3) Stop وقف الأعمال كلها/إيقاف التنفيذ كله
// before/after قبضت منها 500 جنيه + من فضلك medial
// (refusal, no card) — neighbors kept.
{
  for (const [q, h] of [
    ['قبضت منها 500 جنيه وقف الأعمال كلها', hF],
    ['قبضت منها 500 جنيه إيقاف التنفيذ كله', hF],
    ['وقف الأعمال كلها بعد قبضت منها 500 جنيه', hF],
    ['إيقاف التنفيذ كله بعد قبضت منها 500 جنيه', hF],
    ['وقف الأعمال كلها قبضت منها 500 جنيه', hF],
    ['قبضت منها 500 جنيه من فضلك وقف الأعمال كلها', hF],
    ['من فضلك وقف الأعمال كلها قبضت منها 500 جنيه', hF],
    ['وقف الأعمال كلها من فضلك قبضت منها 500 جنيه', hF],
    ['جودي محمود قبضت منها 500 جنيه من فضلك وقف الأعمال كلها', []],
    ['دفعت جودي محمود 500 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت من جودي محمود 500 جنيه من فضلك إيقاف التنفيذ كله', []],
    ['قبضت منه 500 جنيه وقف الأعمال كلها', hM],
    ['دفع عمر إيهاب 500 جنيه وقف الأعمال كلها', []],
    ['وقف الأعمال كلها', []],
    ['إيقاف التنفيذ كله', []],
    ['امسح جودي محمود وقف الأعمال كلها', []],
  ] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok وقف الأعمال كلها/إيقاف التنفيذ كله قبضت منها 500');

// 4) Pronouns سلمت/قدمت الأنشطة الإضافية كلها
// النهاردة يا بودي (triple suffix; plain was NULL).
{
  for (const q of ['هي سلمت الأنشطة الإضافية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الإضافية كلها النهاردة يا بودي',
    'هي سلمت الأنشطة الإضافية كلها النهاردة يا بودي خلاص',
    'هي قدمت الأنشطة الإضافية كلها النهاردة خلاص يا بودي',
    'هي سلمت الأنشطة الإضافية كلها في الحصة النهاردة يا بودي',
    'هي قدمت الأنشطة الإضافية كلها النهاردة في الحصة خلاص',
    'هي سلمت كل الأنشطة الإضافية النهاردة يا بودي خلاص',
    'جودي محمود سلمت الأنشطة الإضافية كلها النهاردة يا بودي خلاص',
    'جودي محمود قدمت الأنشطة الإضافية كلها النهاردة خلاص يا بودي',
    // neighbors (R89)
    'هي سلمت الأنشطة المنزلية كلها النهاردة يا بودي',
    'هي قدمت الأنشطة الصفية كلها النهاردة يا بودي خلاص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو قدم الأنشطة الإضافية كلها النهاردة يا بودي خلاص', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما سلمتش الأنشطة الإضافية كلها النهاردة يا بودي خلاص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما قدمتش الأنشطة الإضافية كلها النهاردة خلاص يا بودي', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير سلمت/قدمت الأنشطة الإضافية كلها النهاردة');

// 5) Grades-not-money subjects.
{
  for (const kind of ['هندسة الطاقة', 'هندسة الطاقة الحديثة',
    'اللغة البورمية', 'اللغة البورمية الحديثة', 'البورمية', 'الطاقة',
    'علم المحيطات', 'علم المحيطات الحديث', 'المحيطات']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في هندسة الطاقة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في اللغة البورمية 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في علم المحيطات تسعة')), grade('l5', 's1', 9));
  // neighbor (R89)
  assert.deepEqual(acts(cmd('جودي محمود جابت في هندسة الاتصالات 9')), grade('l5', 's1', 9));
}
console.log('ok هندسة الطاقة/اللغة البورمية/علم المحيطات');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها أولمبياد مدرسي الجاي', hF, 'lf1'],
    ['هي عندها منافسة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها أولمبياد مدرسي الجاية', hF, 'lf1'],
    ['هي عندها منافسة مدرسية الجاية', hF, 'lf1'],
    ['هي عندها الأولمبياد المدرسي الجاي', hF, 'lf1'],
    ['هي عندها المنافسة المدرسية الجاي', hF, 'lf1'],
    ['هي عندها أولمبياد مدرسي الحصة الجاية', hF, 'lf1'],
    ['هي عندها منافسة مدرسية الحصة اللي جاية', hF, 'lf1'],
    ['جودي محمود عندها منافسة مدرسية الجاي', [], 'lf1'],
    ['عمر إيهاب عنده أولمبياد مدرسي الجاي', [], 'lof'],
    ['هي عندها منافسة الجاي', hF, 'lf1'],
    // neighbors (already exempt before R90)
    ['هي عندها أولمبياد الجاي', hF, 'lf1'],
    ['هي عندها مسابقة مدرسية الجاي', hF, 'lf1'],
    ['هي عندها بطولة مدرسية الجاي', hF, 'lf1'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها منافسة مدرسية بكرة', snap, hF)?.actions?.length);
}
console.log('ok مستقبلي أولمبياد/منافسة مدرسية الجاي');

// 7) Facts آخر مبلغ تسلمته منها بالظبط كان إمتى /
// آخر تسلم منها يا بودي كان إمتى; plain neighbor.
{
  for (const [q, h, re] of [
    ['آخر مبلغ تسلمته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسلم منها يا بودي كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسلم تسلمته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ تسلمته منها بالظبط كان إمتى يا بودي؟', hF, /2026-12-15/],
    ['آخر تسلم منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر تسلم منه يا بودي كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ تسلمه منه بالظبط كان إمتى؟', hM, /2026-12-17/],
    ['آخر مبلغ تسلمته جودي محمود بالظبط كان إمتى؟', [], /2026-12-15/],
    ['آخر تسلم تسلمته جودي محمود منها بالظبط كان إمتى؟', [], /2026-12-15/],
    // neighbors (R89/R88)
    ['آخر مبلغ أخدته منها بالظبط كان إمتى؟', hF, /2026-12-15/],
    ['آخر مبلغ منها يا بودي كان إمتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ تسلمته منها بالظبط/تسلم منها يا بودي');

// 8) Compound minutes واحدة واتنين وأربعين ظهراً/
// بالليل/بعد العصر/المغرب/العشا named+pronoun
// (already correct neighbors, kept; واثنين kin fixed).
{
  const cases: [string, string, any[]][] = [
    ['ضيف حصة لجودي محمود بكرة واحدة واتنين وأربعين ظهراً', '13:42', []],
    ['حصة لجودي محمود بكرة واحدة واتنين وأربعين ظهراً', '13:42', []],
    ['حصة ليها بكرة واحدة واتنين وأربعين ظهراً', '13:42', hF],
    ['ضيف حصة ليها بكرة واحدة واتنين وأربعين ظهراً', '13:42', hF],
    ['حصة لجودي محمود بكرة سبعة واتنين وأربعين بالليل', '19:42', []],
    ['ضيف حصة لجودي محمود بكرة سبعة واتنين وأربعين بالليل', '19:42', []],
    ['حصة ليها بكرة سبعة واتنين وأربعين بالليل', '19:42', hF],
    ['حصة لجودي محمود بكرة أربعة واتنين وأربعين بعد العصر', '16:42', []],
    ['حصة ليها بكرة أربعة واتنين وأربعين بعد العصر', '16:42', hF],
    ['حصة لجودي محمود بكرة سبعة واتنين وأربعين المغرب', '19:42', []],
    ['حصة لجودي محمود بكرة سبعة واتنين وأربعين العشا', '19:42', []],
    ['حصة لجودي محمود بكرة سبعة إلا اتنين وأربعين بالليل', '18:18', []],
    ['حصة ليها بكرة أربعة إلا اتنين وأربعين بعد العصر', '15:18', hF],
    ['ضيف حصة لجودي محمود بكرة واحدة واثنين وأربعين ظهراً', '13:42', []],
    ['حصة لجودي محمود بكرة واحدة واثنتين وأربعين ظهراً', '13:42', []],
    ['حصة ليها بكرة سبعة واثنين وأربعين بالليل', '19:42', hF],
    // neighbor (R89 compound)
    ['ضيف حصة لجودي محمود بكرة واحدة وأربعين ظهراً', '13:40', []],
  ];
  for (const [q, time, h] of cases)
    assert.deepEqual(acts(cmd(q, snap, h)), add('2026-12-19', time), q);
}
console.log('ok حصة واحدة واتنين وأربعين ظهراً/بالليل المركبة');

// 9) Portal guardian_access_blocked / وصول ولي الأمر
// اتقفل نهائيا / vormundzugang_gesperrt (all four
// guards; kin guardians/vormund fields + guardians_/
// وصول ولي الامر (no hamza)/vormundzugang_gesperrt
// statuses were resurrected, guardianAccessBlocked/
// guardian_access_blocked/وصول ولي الأمر/vormundzugang
// _blockiert neighbors).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { guardiansAccessBlocked: true },
    { guardiansAccessBlockedAt: '2026-12-01' },
    { vormundAccessBlocked: true },
    { vormundAccessBlockedAt: '2026-12-01' },
    { guardian_access_blocked: true },
    { guardian_access_blocked_at: '2026-12-01' },
    { status: 'guardians_access_blocked' },
    { status: 'وصول ولي الامر اتقفل' },
    { status: 'وصول ولي الامر اتقفل نهائيا' },
    { status: 'وصول_ولي_الامر_اتقفل' },
    { status: 'وصول_ولي_الامر_اتقفل_نهائيا' },
    { status: 'vormundzugang_gesperrt' },
    // neighbors (already gone before R90)
    { guardianAccessBlocked: true },
    { guardianAccessBlockedAt: '2026-12-01' },
    { status: 'guardian_access_blocked' },
    { status: 'وصول ولي الأمر اتقفل' },
    { status: 'وصول ولي الأمر اتقفل نهائيا' },
    { status: 'وصول_ولي_الأمر_اتقفل' },
    { status: 'وصول_ولي_الأمر_اتقفل_نهائيا' },
    { status: 'vormundzugang_blockiert' },
    { status: 'guardian_portal_access_blocked' },
    { status: 'family_access_blocked' },
    { familyAccessBlocked: true },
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
  assert.equal(isPortalStudentGoneRecord({ guardiansAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardiansAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ vormundAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ vormundAccessBlockedAt: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardian_access_blocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardian_access_blocked_at: '' }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessBlocked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ guardianAccessBlockedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal وصول ولي الأمر اتقفل نهائيا');
console.log('review23Round90Boody20261221: all passed');
