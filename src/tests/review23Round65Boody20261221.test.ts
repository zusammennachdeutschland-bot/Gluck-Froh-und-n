/**
 * Review23 ROUND65 — Boody/portal. NEW only, deduped
 * vs rounds 1-64 (R64=46). Fresh probing: «دخلوا الزوم/
 * كان موجود/جاوبوا ما عدا X»/«خلصوا الهومورك/بعتوا/
 * رفعوا الواجب ما عدا X» NULL, «ما شاركوش ما عدا X»
 * refusal, «محدش فتح الكاميرا غير X» NULL; «جابت 9 لا
 * لأ 8»/«يعني قصدي 8»/«9 مش كده 8»/«9 لأ استنى 8»/«9
 * تعديل 8» PAYMENT, «تسعة الصح تمانية»/«درجتها 9 الصح
 * 8»/«تسعة لأ تمانية بس»/«حصة تسعة الصح/قصدي عشرة»
 * NULL, «دفعت 150 الصح 200» carded 150, «9 في الامتحان
 * و8 في الإملاء» PAYMENT 9 only; trailing وقف كده/انس
 * الموضوع/كفاية كده/خلينا نوقف/نوقف هنا/سيبها كده
 * carded delete+payment; واجبها مخلص/لسه مخلصش NULL,
 * هي بعتت/رفعت الواجب NULL, ما بعتتش/ما رفعتش refusal,
 * واجبها/واجبه اتبعت NULL, عملت/عمل الهومورك NULL, ما
 * عملتش الهومورك refusal, هو اتأخر النهاردة NULL;
 * جابت في التحدث/القواعد/المفردات/الكومبرهنشن/
 * البرجراف/الإيساي/الريتنج/الجراماتيك/امتحان الوحدة/
 * اختبار الكلمات/الشفهي/العملي/النشاط الصفي 9 PAYMENT,
 * درجتها في التحدث/علامتها في المفردات/نتيجتها في
 * القواعد NULL; عندها مسابقة/امتحان مدرسة/عيد ميلاد/
 * زيارة عائلية/مشوار مهم/دكتور أسنان/علاج طبيعي/
 * جنازة/عزومة عائلية الحصة الجاية NULL, عنده مسابقة/
 * دكتور أسنان/علاج طبيعي بكرة NULL, مش هتعرف تحضر
 * الحصة الجاية marked TODAY present; قبضت منها آخر
 * مرة/آخر فلوس استلمتها من X NULL; حصة تسعة وتمنية/
 * إلا تمنية/وحداشر/إلا حداشر/واتناشر/إلا اتناشر NULL,
 * واحدة إلا ربع بالليل = 12:45 (wrong); portal
 * class_suspended/group_suspended/lesson_suspended/
 * session_suspended/attendance_suspended/zoom_banned/
 * meeting_banned/zoom_blocked/class_expired/
 * group_expired/removed_from_lesson/lesson_removed/
 * session_removed/group_dropped + Arabic اتسحب منها
 * الرابط/اتلغت عضويتها/اتوقف حسابها/اتوقفت حصصها/
 * اتلغت حصصها/اتمنعت من الزوم/اتحظرت من الزوم/
 * اتسحبت من الحصة/اتشالت من الحصة + German abmeldung/
 * zugang_abgelaufen/anmeldung_abgelaufen/
 * teilnahme_abgelaufen/kurs_abgelaufen resurrected in
 * all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round65Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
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

// 1) Exception: دخلوا الزوم/كان موجود/جاوبوا ما عدا =
// absent; ما شاركوش/محدش فتح الكاميرا غير = present;
// خلصوا الهومورك/بعتوا/رفعوا الواجب ما عدا = hw false.
{
  assert.deepEqual(acts(cmd('كل الطلبة دخلوا الزوم ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('الكل كان موجود ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم جاوبوا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات جاوبن ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كل البنات ما جاوبنش ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('محدش فتح الكاميرا غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم خلصوا الهومورك ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات خلصن الهومورك ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('الكل عمل الهومورك ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم بعتوا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات بعتن الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم رفعوا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كل الطلبة دخلوا الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات كتبن الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('الكل غايب إلا جودي محمود')), att('l5', 's1', 'present'));
}
console.log('ok استثناء دخلوا الزوم/جاوبوا/خلصوا الهومورك ما عدا');

// 2) Corrections: لا لأ/يعني قصدي/الصح/مش كده/لأ استنى/
// لأ بس/تعديل (second wins); دفعت الصح; two grades.
{
  for (const q of ['جودي محمود جابت 9 في الامتحان لا لأ 8',
    'جودي محمود جابت 9 يعني قصدي 8', 'جودي محمود جابت تسعة الصح تمانية',
    'جودي محمود جابت 9 الصح 8', 'جودي محمود درجتها 9 الصح 8',
    'جودي محمود جابت 9 مش كده 8', 'جودي محمود جابت 9 لأ استنى 8',
    'جودي محمود جابت تسعة لأ تمانية بس', 'جودي محمود جابت 9 تعديل 8'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9 الصح 8')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة الصح عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة قصدي عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.ok((cmd('جودي محمود دفعت 150 الصح 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان و8 في الإملاء')),
    [...grade('l5', 's1', 9), ...grade('l5', 's1', null, 8)]);
  for (const q of ['جودي محمود جابت 9 لا لأ 8',
    'جودي محمود جابت تسعة الصح تمانية'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان لا 8 بس')), grade('l5', 's1', 8));
  assert.ok((cmd('جودي محمود دفعت 200 مش 150')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
}
console.log('ok تصحيح لا لأ/الصح/مش كده/تعديل/درجتين');

// 3) Trailing وقف كده/انس الموضوع/كفاية كده/خلينا نوقف/
// نوقف هنا/سيبها كده cancels delete + payment.
{
  for (const q of ['امسح جودي محمود وقف كده', 'امسح جودي محمود انس الموضوع',
    'امسح جودي محمود كفاية كده', 'امسح جودي محمود خلينا نوقف',
    'امسح جودي محمود نوقف هنا', 'امسح جودي محمود سيبها كده',
    'جودي محمود دفعت 150 وقف كده', 'جودي محمود دفعت 150 كفاية كده']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود مش دلوقتي خالص');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كده/انس الموضوع/كفاية كده/خلينا نوقف');

// 4) Pronouns بعتت/رفعت الواجب/واجبها مخلص/عملت
// الهومورك/هو اتأخر (never payment/refusal).
{
  for (const q of ['هي بعتت الواجب', 'هي رفعت الواجب', 'هي عملت الهومورك',
    'هي واجبها مخلص', 'واجبها اتبعت'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو بعت الواجب', 'هو رفع الواجب', 'هو عمل الهومورك',
    'واجبه اتبعت'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  for (const q of ['هي ما بعتتش الواجب', 'هي ما رفعتش الواجب',
    'هي ما عملتش الهومورك', 'هي لسه واجبها مخلصش'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', false), q);
  assert.deepEqual(acts(cmd('هو ما بعتش الواجب', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو اتأخر النهاردة', snap, hM)), att('lo0', 's2', 'late'));
  for (const q of ['هي بعتت الواجب', 'هي عملت الهومورك'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي أدت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها جاهز', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها ناقص', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير بعتت/رفعت الواجب/واجبها مخلص/الهومورك');

// 5) Grades-not-money: التحدث/القواعد/المفردات/
// الكومبرهنشن/البرجراف/الإيساي/الريتنج/الجراماتيك/
// امتحان الوحدة/اختبار الكلمات/الشفهي/العملي/النشاط
// الصفي + درجتها في التحدث/علامتها في المفردات.
{
  for (const kind of ['التحدث', 'القواعد', 'المفردات', 'الكومبرهنشن',
    'البرجراف', 'الإيساي', 'الريتنج', 'الجراماتيك', 'امتحان الوحدة',
    'اختبار الكلمات', 'الشفهي', 'العملي', 'النشاط الصفي']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في التحدث 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في المفردات 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود نتيجتها في القواعد 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في المحادثة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في السبلينج 9')),
    grade('l5', 's1', null, 9));
}
console.log('ok التحدث/القواعد/المفردات/الكومبرهنشن/الشفهي');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها مسابقة الحصة الجاية', hF, 'lf1'],
    ['هي عندها امتحان مدرسة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عيد ميلاد الحصة الجاية', hF, 'lf1'],
    ['هي عندها زيارة عائلية الحصة الجاية', hF, 'lf1'],
    ['هي عندها مشوار مهم الحصة الجاية', hF, 'lf1'],
    ['هي عندها دكتور أسنان الحصة الجاية', hF, 'lf1'],
    ['هي عندها علاج طبيعي الحصة الجاية', hF, 'lf1'],
    ['هي عندها جنازة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عزومة عائلية الحصة الجاية', hF, 'lf1'],
    ['هي عندها بطولة سباحة الحصة الجاية', hF, 'lf1'],
    ['هي مش هتعرف تحضر الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده مسابقة بكرة', [], 'lof'],
    ['عمر إيهاب عنده دكتور أسنان بكرة', [], 'lof'],
    ['عمر إيهاب عنده علاج طبيعي بكرة', [], 'lof'],
    ['هو عنده مسابقة بكرة', hM, 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: سفرية الجاية/تدريب بكرة still exempt
  for (const [q, h, lesson] of [
    ['هي عندها سفرية الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده تدريب بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي مسابقة/عيد ميلاد/دكتور أسنان/مش هتعرف تحضر');

// 7) Facts: قبضت منها آخر مرة/آخر فلوس استلمتها من X.
{
  for (const [q, h, re] of [
    ['آخر فلوس استلمتها من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر فلوس استلمتها من جودي محمود امتى؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['قبضت منها آخر مرة امتى؟', hF, /2026-12-15/],
    ['آخر مرة قبضت منها امتى؟', hF, /2026-12-15/],
    ['قبضت منه آخر مرة امتى؟', hM, /2026-12-17/],
    // neighbors
    ['آخر مرة استلمت كاش من عمر إيهاب امتى؟', [], /2026-12-17/],
    ['آخر دفعة من عمر إيهاب كانت امتى؟', [], /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok قبضت منها آخر مرة/آخر فلوس استلمتها من');

// 8) Add-lesson وتمنية/وحداشر/واتناشر/واحدة إلا ربع.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وتمنية بالليل', '21:08'],
    ['حصة لجودي محمود بكرة تسعة إلا تمنية بالليل', '20:52'],
    ['حصة لجودي محمود بكرة تسعة وحداشر بالليل', '21:11'],
    ['حصة لجودي محمود بكرة تسعة إلا حداشر بالليل', '20:49'],
    ['حصة لجودي محمود بكرة تسعة واتناشر بالليل', '21:12'],
    ['حصة لجودي محمود بكرة تسعة إلا اتناشر بالليل', '20:48'],
    ['حصة لجودي محمود بكرة واحدة إلا ربع بالليل', '00:45'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وتسعة بالليل', '21:09'],
    ['حصة لجودي محمود بكرة اتناشر وربع بالليل', '00:15'],
    ['حصة لجودي محمود بكرة واحدة إلا خمسة بالليل', '00:55'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وتمنية/وحداشر/واتناشر/واحدة إلا ربع بالليل');

// 9) Portal class-suspended/lesson-suspended/zoom-banned/
// class-expired/removed-from-lesson family (all four).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'class_suspended' }, { status: 'group_suspended' },
    { status: 'lesson_suspended' }, { status: 'session_suspended' },
    { status: 'attendance_suspended' }, { status: 'zoom_banned' },
    { status: 'meeting_banned' }, { status: 'zoom_blocked' },
    { status: 'class_expired' }, { status: 'group_expired' },
    { status: 'removed_from_lesson' }, { status: 'lesson_removed' },
    { status: 'session_removed' }, { status: 'group_dropped' },
    { status: 'اتسحب منها الرابط' }, { status: 'اتلغت عضويتها' },
    { status: 'اتوقف حسابها' }, { status: 'اتوقفت حصصها' },
    { status: 'اتلغت حصصها' }, { status: 'اتمنعت من الزوم' },
    { status: 'اتحظرت من الزوم' }, { status: 'اتسحبت من الحصة' },
    { status: 'اتشالت من الحصة' },
    { status: 'abmeldung' }, { status: 'zugang_abgelaufen' },
    { status: 'anmeldung_abgelaufen' }, { status: 'teilnahme_abgelaufen' },
    { status: 'kurs_abgelaufen' },
    { classSuspended: true }, { groupSuspended: true },
    { lessonSuspended: true }, { sessionSuspended: true },
    { attendanceSuspended: true }, { zoomBanned: true },
    { meetingBanned: true }, { zoomBlocked: true },
    { classExpired: true }, { groupExpired: true },
    { lessonRemoved: true }, { sessionRemoved: true },
    { groupDropped: true },
    { classSuspendedAt: '2026-12-01' },
    { groupSuspendedAt: '2026-12-01' },
    { lessonSuspendedAt: '2026-12-01' },
    { zoomBannedAt: '2026-12-01' },
    { classExpiredAt: '2026-12-01' },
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
  for (const extra of [{ status: 'class_suspended' },
    { status: 'اتسحب منها الرابط' }, { classSuspended: true },
    { status: 'abmeldung' }, { zoomBannedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ classSuspended: false }), false);
  assert.equal(isPortalStudentGoneRecord({ classSuspendedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal class-suspended/lesson-suspended/zoom-banned');
console.log('review23Round65Boody20261221: all passed');
