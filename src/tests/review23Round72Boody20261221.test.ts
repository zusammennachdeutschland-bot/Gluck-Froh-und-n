/**
 * Review23 ROUND72 — Boody/portal. NEW only, deduped
 * vs rounds 1-71 (R71=46). Fresh probing: «حضروا
 * المحاضرة/التدريب/التمرين/الورشة التدريبية ما عدا X»
 * present (wrong polarity), «شاركوا في المسابقة/اللعبة
 * ما عدا X» NULL, «ما حضروش المحاضرة/ما شاركوش في
 * النشاط ما عدا X» refusal, «محدش شارك في النشاط غير
 * X» NULL, «أنجزوا التمارين ما عدا X»/«محدش أنجز
 * التمارين غير X» NULL; «8 تحويل/تبديل/استعاضة/تغيير
 * 9» PAYMENT, «حصة تسعة خطأي عشرة» NULL; trailing وقف
 * كل حاجة بسرعة/من فضلك, الغي كل حاجة دلوقت, بطل كلشي,
 * وقف/الغي جميع العمليات/الأوامر, وقف كل المهام, الغي
 * كل الطلبات, إلغاء كل حاجة carded delete+payment; هي
 * أنجزت/جهزت التمارين NULL, ما أنجزتش/جهزتش التمارين
 * refusal, هو أنجز/جهز التمارين, واجبها/واجبه منتهي
 * NULL; جابت في علم الاجتماع/الإدارة/التسويق/القانون/
 * الصيدلة/الزراعة/التجارة/العروض/التمريض/السياحة 9
 * PAYMENT, درجتها في علم الاجتماع/علامتها في القانون
 * NULL; عندها جراحة/مؤتمر/ندوة/ورشة الحصة الجاية NULL,
 * عنده جراحة/مؤتمر بكرة NULL; آخر مبلغ/تحويل جالي منها,
 * آخر تحويل بعتته/استلمته منها, آخر حوالة وصلتني/جاتلي
 * منها, آخر مبلغ حولته لي wrong-student; تسعة وواحد
 * وعشرين/وواحد وتلاتين, عشرة إلا واحد وعشرين, compound
 * المسا/المساء/صباحاً/مساءً/ليلاً NULL; portal
 * parent_portal_terminated/family_account_blocked/
 * student_portal_disabled/parent_link_disabled + Arabic
 * بوابة الأسرة اتقفلت/اتقفلت بوابة ولي الأمر/اتعطل حساب
 * ولي الأمر/بوابة الطالب اتقفلت + German
 * elternzugang_deaktiviert/schülerlink_gesperrt/
 * familienlink_deaktiviert/schülerzugang_gesperrt
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round72Boody20261221.test.ts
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

// 1) Exception حضروا المحاضرة/التدريب/التمرين/الورشة
// التدريبية, شاركوا في المسابقة/اللعبة = absent; ما
// حضروش المحاضرة/ما شاركوش في النشاط, محدش شارك في
// النشاط = present; أنجزوا التمارين ما عدا = hw false,
// محدش أنجز التمارين = true.
{
  assert.deepEqual(acts(cmd('كلهم حضروا المحاضرة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا التدريب ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا التمرين ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا الورشة التدريبية ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات حضرن المحاضرة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في المسابقة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في اللعبة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش المحاضرة ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما شاركوش في النشاط ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك في النشاط غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم أنجزوا التمارين ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('محدش أنجز التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم حضروا الندوة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في النشاط ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش كتب التمارين غير عمر إيهاب')), hw('lo0', 's2', true));
}
console.log('ok استثناء حضروا المحاضرة/شاركوا في المسابقة/أنجزوا التمارين');

// 2) Corrections تحويل/تبديل/استعاضة/تغيير (first
// wins), حصة خطأي (second wins).
{
  for (const q of ['جودي محمود جابت 8 تحويل 9', 'جودي محمود جابت 8 تبديل 9',
    'جودي محمود جابت 8 استعاضة 9', 'جودي محمود جابت 8 تغيير 9',
    'جودي محمود جابت في القانون 8 تحويل 9',
    'جودي محمود جابت 8 تحويل 9 في القانون'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خطأي عشرة بالليل')),
    add('2026-12-19', '22:00'));
  for (const q of ['جودي محمود جابت 8 تحويل 9', 'جودي محمود جابت 8 تبديل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 تبادل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة غلطتي عشرة بالليل')),
    add('2026-12-19', '22:00'));
}
console.log('ok تصحيح تحويل/تبديل/استعاضة/تغيير/حصة خطأي');

// 3) Trailing بسرعة/من فضلك/دلوقت, بطل كلشي, جميع
// العمليات/الأوامر, كل المهام/الطلبات, إلغاء كل حاجة.
{
  for (const q of ['امسح جودي محمود وقف كل حاجة بسرعة',
    'امسح جودي محمود وقف كل حاجة من فضلك',
    'امسح جودي محمود الغي كل حاجة دلوقت',
    'امسح جودي محمود بطل كلشي',
    'امسح جودي محمود وقف جميع العمليات',
    'امسح جودي محمود الغي جميع الأوامر',
    'امسح جودي محمود وقف كل المهام',
    'امسح جودي محمود الغي كل الطلبات',
    'امسح جودي محمود إلغاء كل حاجة',
    'جودي محمود دفعت 150 وقف كل المهام',
    'جودي محمود دفعت 150 بطل كلشي']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كل حاجة حالا');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجة بسرعة/من فضلك/بطل كلشي/جميع العمليات/كل المهام');

// 4) Pronouns أنجزت/جهزت التمارين, واجبها منتهي
// (never payment/refusal).
{
  for (const q of ['هي أنجزت التمارين', 'هي جهزت التمارين', 'واجبها منتهي'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أنجز التمارين', 'هو جهز التمارين', 'واجبه منتهي'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما أنجزتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما جهزتش التمارين', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما أنجزش التمارين', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما جهزش التمارين', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي أنجزت التمارين', 'واجبها منتهي'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي أتمت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي كتبت التمارين', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أنجزت/جهزت التمارين/واجبها منتهي');

// 5) Grades-not-money علم الاجتماع/الإدارة/التسويق/
// القانون/الصيدلة/الزراعة/التجارة/العروض/التمريض/السياحة.
{
  for (const kind of ['علم الاجتماع', 'الإدارة', 'التسويق', 'القانون',
    'الصيدلة', 'الزراعة', 'التجارة', 'العروض', 'التمريض', 'السياحة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في علم الاجتماع 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في القانون 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في الجيولوجيا 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في البرمجة 9')), grade('l5', 's1', 9));
}
console.log('ok علم الاجتماع/الإدارة/التسويق/القانون/الصيدلة/الزراعة');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها جراحة الحصة الجاية', hF, 'lf1'],
    ['هي عندها مؤتمر الحصة الجاية', hF, 'lf1'],
    ['هي عندها ندوة الحصة الجاية', hF, 'lf1'],
    ['هي عندها ورشة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده جراحة بكرة', [], 'lof'],
    ['عمر إيهاب عنده مؤتمر بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  assert.ok(!cmd('هي عندها جراحة بكرة', snap, hF)?.actions?.length);
  // neighbors: اختبار/زيارة still exempt
  for (const [q, h, lesson] of [
    ['هي عندها اختبار الحصة الجاية', hF, 'lf1'],
    ['هي عندها زيارة الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده اختبار بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي جراحة/مؤتمر/ندوة/ورشة');

// 7) Facts آخر مبلغ/تحويل جالي منها, تحويل بعتته/
// استلمته منها, حوالة وصلتني/جاتلي منها, مبلغ حولته لي.
{
  for (const [q, h, re] of [
    ['آخر مبلغ جالي منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل جالي منها امتى؟', hF, /2026-12-15/],
    ['آخر تحويل بعتته لي امتى؟', hF, /2026-12-15/],
    ['آخر تحويل استلمته منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة وصلتني منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة جاتلي منها امتى؟', hF, /2026-12-15/],
    ['آخر مبلغ حولته لي امتى؟', hF, /2026-12-15/],
    // neighbors
    ['آخر تحويل وصلني منها امتى؟', hF, /2026-12-15/],
    ['آخر حوالة منه امتى؟', hM, /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مبلغ جالي منها/تحويل بعتته/حوالة وصلتني منها');

// 8) واحد compound minutes, المسا/المساء/صباحاً/مساءً/
// ليلاً periods.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وواحد وعشرين بالليل', '21:21'],
    ['حصة لجودي محمود بكرة تسعة وواحد وتلاتين الصبح', '09:31'],
    ['حصة لجودي محمود بكرة عشرة إلا واحد وعشرين بالليل', '21:39'],
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين المسا', '17:25'],
    ['حصة لجودي محمود بكرة خمسة وخمسة وعشرين المساء', '17:25'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وعشرين صباحاً', '09:25'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وعشرين مساءً', '21:25'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وعشرين ليلاً', '21:25'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وثمانية وعشرين بالليل', '21:28'],
    ['حصة لجودي محمود بكرة أربعة وخمسة وعشرين العصر', '16:25'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة واحد وعشرين/المسا/صباحاً/مساءً/ليلاً المركبة');

// 9) Portal parent-portal-terminated/family-account/
// student-portal-disabled/parent-link-disabled
// (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'parent_portal_terminated' },
    { status: 'family_account_blocked' },
    { status: 'student_portal_disabled' },
    { status: 'parent_link_disabled' },
    { status: 'بوابة الأسرة اتقفلت' }, { status: 'اتقفلت بوابة ولي الأمر' },
    { status: 'اتعطل حساب ولي الأمر' }, { status: 'بوابة الطالب اتقفلت' },
    { status: 'elternzugang_deaktiviert' },
    { status: 'schülerlink_gesperrt' },
    { status: 'familienlink_deaktiviert' },
    { status: 'schülerzugang_gesperrt' },
    { parentPortalTerminated: true }, { familyAccountBlocked: true },
    { studentPortalDisabled: true }, { parentLinkDisabled: true },
    { parentPortalTerminatedAt: '2026-12-01' },
    { familyAccountBlockedAt: '2026-12-01' },
    { studentPortalDisabledAt: '2026-12-01' },
    { parentLinkDisabledAt: '2026-12-01' },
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
  for (const extra of [{ status: 'parent_portal_terminated' },
    { status: 'بوابة الأسرة اتقفلت' }, { parentPortalTerminated: true },
    { status: 'elternzugang_deaktiviert' },
    { parentPortalTerminatedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ parentPortalTerminated: false }), false);
  assert.equal(isPortalStudentGoneRecord({ parentPortalTerminatedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal parent-portal-terminated/family-account/student-portal-disabled');
console.log('review23Round72Boody20261221: all passed');
