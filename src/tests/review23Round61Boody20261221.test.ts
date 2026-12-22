/**
 * Review23 ROUND61 — Boody/portal. NEW only, deduped
 * vs rounds 1-60 (R60=46). Fresh probing: «كل الطالبات
 * غابن/كل الطلبة غابوا عدا X» marked ABSENT (inverted),
 * «مفيش حد كتب الواجب إلا X» NULL, «كلهم ما غابوش عدا
 * X»/«كل الطالبات ما حضرنش/ما كتبنش إلا X» refusal;
 * «جابت في الامتحان 9 قصدي 8»/«جابت 9 لأ قصدي 8 في
 * الإملاء» carded PAYMENT, «تمانية قصدي تسعة»/«يعني
 * قصدي في الامتحان 8» NULL/refusal; trailing خلاص انسى/
 * سيبها دلوقتي/بس خلاص/لا مش دلوقتي/خلاص كفاية/هقولك
 * بعدين carded delete; هي عملته/سلمته NULL, هي ما
 * عملتهوش/لسه ما سلمتش واجبها/هو ما سلمش واجبه refusal;
 * جابت في الكويز/التسميع/الاختبار القصير 9 carded
 * PAYMENT, نتيجتها في الامتحان تسعة NULL never payment;
 * هي هتسافر/عندها سفر/امتحان/مناسبة الحصة الجاية NULL,
 * مش هتقدر تحضر الحصة الجاية marked TODAY present, مش
 * هتيجي الحصة الجاية عندها ظرف marked TODAY absent,
 * عنده امتحان/شغل بكرة مش هيحضر refused exempt, عنده
 * ظرف/سفر بكرة NULL (never mark today); facts آخر فلوس
 * جت من X answered attendance, آخر مرة وصلني منها فلوس/
 * وصلت فلوس X/اتسدد فيها حساب X NULL; add-lesson 9
 * و50/و40/و55/7 و35/تسعة وخمسين/وتلاتين/عشرة إلا عشرين
 * NULL; portal dropped-from-course/enrolment-terminated/
 * portal-access-denied/kicked-from-group/removed-from-
 * roster/roster-removed/withdrawn-from-school/
 * permanently-excluded + Arabic اتشطبت من المجموعة/
 * اتشالت من الكشف + German endgültig ausgeschlossen
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round61Boody20261221.test.ts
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

// 1) Exception: غابن/غابوا عدا = present, ما غابوش عدا =
// absent, ما حضرنش/ما كتبنش إلا, مفيش حد كتب إلا.
{
  assert.deepEqual(acts(cmd('كل الطالبات غابن عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كل الطلبة غابوا عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما غابوش عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل الطالبات ما حضرنش إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('مفيش حد كتب الواجب إلا جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('كل الطالبات ما كتبنش الواجب إلا جودي محمود')), hw('l5', 's1', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('الكل سلم الواجب عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('مفيش حد حضر إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('مفيش حد غاب إلا جودي محمود')), att('l5', 's1', 'absent'));
}
console.log('ok استثناء غابن/ما غابوش/مفيش حد كتب');

// 2) Corrections: قصدي value-only / لأ قصدي / يعني قصدي.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9 قصدي 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء تمانية قصدي تسعة')), grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 لأ قصدي 8 في الإملاء')), grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('عمر إيهاب جاب في الإملاء 9 يعني قصدي في الامتحان 8')), grade('lo0', 's2', 8));
  for (const q of ['جودي محمود جابت في الامتحان 9 قصدي 8',
    'جودي محمود جابت 9 لأ قصدي 8 في الإملاء'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors: money/date/time corrections still win
  assert.ok((cmd('جودي محمود دفعت 150 قصدي 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة قصدي بعد بكرة 9 بالليل')),
    add('2026-12-20', '21:00'));
}
console.log('ok تصحيح قصدي قيمة/لأ/يعني');

// 3) Trailing خلاص انسى/سيبها دلوقتي/بس خلاص/كفاية cancels.
{
  for (const q of ['امسح جودي محمود خلاص انسى', 'امسح جودي محمود سيبها دلوقتي',
    'امسح جودي محمود بس خلاص', 'أرشف جودي محمود انسى',
    'امسح جودي محمود لا مش دلوقتي', 'امسح جودي محمود خلاص كفاية',
    'امسح جودي محمود هقولك بعدين', 'جودي محمود دفعت 150 انسى']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  // neighbor: plain delete still cards
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok خلاص انسى/سيبها دلوقتي يلغي الكارت');

// 4) Pronouns عملته/سلمته, ما عملتهوش, ما سلمتش واجبها.
{
  assert.deepEqual(acts(cmd('هي عملته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي سلمته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو عمله', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما عملتهوش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي لسه ما سلمتش واجبها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما سلمش واجبه', snap, hM)), hw('lo0', 's2', false));
  // neighbors
  assert.deepEqual(acts(cmd('واجبها خلص', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي عملت واجبها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير عملته/سلمته/ما سلمتش واجبها');

// 5) Grades-not-money: كويز/تسميع/اختبار قصير, نتيجتها في.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت في الكويز 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الاختبار القصير 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في التسميع 9')), grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('نتيجتها في الامتحان تسعة', snap, hF)), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('نتيجته في الإملاء تمانية', snap, hM)), grade('lo0', 's2', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود نتيجتها في الإملاء 8')), grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('هي جابت في الكويز تسعة', snap, hF)), grade('l5', 's1', 9));
  for (const q of ['جودي محمود جابت في الكويز 9', 'جودي محمود جابت في التسميع 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbor
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الإملاء 9')), grade('l5', 's1', null, 9));
}
console.log('ok كويز/تسميع/نتيجتها في');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي هتسافر الحصة الجاية', hF, 'lf1'],
    ['هي هتكون مسافرة الحصة الجاية', hF, 'lf1'],
    ['هي عندها سفر الحصة الجاية', hF, 'lf1'],
    ['هي عندها امتحان الحصة الجاية', hF, 'lf1'],
    ['هي عندها مناسبة عائلية الحصة الجاية', hF, 'lf1'],
    ['هي مش هتقدر تحضر الحصة الجاية', hF, 'lf1'],
    ['هي مش هتيجي الحصة الجاية عندها ظرف', hF, 'lf1'],
    ['عمر إيهاب عنده امتحان بكرة مش هيحضر', [], 'lof'],
    ['عمر إيهاب هيكون في الشغل بكرة مش هيحضر', [], 'lof'],
    ['عمر إيهاب عنده ظرف بكرة', [], 'lof'],
    ['عمر إيهاب عنده سفر بكرة', [], 'lof'],
    ['عمر إيهاب مش هيحضر بكرة عنده امتحان', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbor: future late never marks today
  const late = cmd('عمر إيهاب هيتأخر بكرة');
  assert.ok(late && !late.actions?.length && /مش هعلم|لسه ما بدأتش/.test(late.reply || ''),
    JSON.stringify(late));
}
console.log('ok مستقبلي هتسافر/سفر/مناسبة/مش هتقدر تحضر');

// 7) Facts: آخر فلوس جت من/وصلني منها/اتسدد فيها حساب.
{
  for (const [q, h, re] of [
    ['آخر فلوس جت من عمر إيهاب كام؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['امتى آخر فلوس جت من جودي محمود؟', [], /2026-12-15/],
    ['آخر مرة وصلني منها فلوس امتى؟', hF, /2026-12-15.*300|300.*2026-12-15/],
    ['امتى آخر مرة وصلت فلوس جودي محمود؟', [], /2026-12-15/],
    ['آخر مرة اتسدد فيها حساب جودي محمود امتى؟', [], /2026-12-15/],
    // neighbor
    ['آخر مرة دفعت فيها جودي محمود كام؟', [], /300/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر فلوس جت من/وصلني منها');

// 8) Add-lesson و50/و40/و55/خمسين/تلاتين/إلا عشرين.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة 9 و50 بالليل', '21:50'],
    ['حصة لجودي محمود بكرة تسعة وخمسين بالليل', '21:50'],
    ['حصة لجودي محمود بكرة سبعة و35 المغرب', '19:35'],
    ['حصة لجودي محمود بكرة 9 و40 بالليل', '21:40'],
    ['حصة لجودي محمود بكرة 9 و55 بالليل', '21:55'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وخمسين بالليل', '21:55'],
    ['حصة لجودي محمود بكرة تسعة وتلاتين بالليل', '21:30'],
    ['حصة لجودي محمود بكرة 7 و20 المغرب', '19:20'],
    ['حصة لجودي محمود بكرة عشرة إلا عشرين بالليل', '21:40'],
    ['حصة لجودي محمود بكرة 10 إلا 20 بالليل', '21:40'],
    // neighbors
    ['حصة لجودي محمود بكرة سبعة وعشرين المغرب', '19:20'],
    ['حصة لجودي محمود بكرة عشرة إلا عشرة بالليل', '21:50'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة و50/و40/إلا عشرين');

// 9) Portal dropped-from-course/enrolment-terminated/
// portal-access-denied/kicked-from-group/roster family
// (all four places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'dropped_from_course' }, { status: 'enrolment_terminated' },
    { status: 'portal_access_denied' }, { status: 'kicked_from_group' },
    { status: 'removed_from_roster' }, { status: 'roster_removed' },
    { status: 'withdrawn_from_school' }, { status: 'permanently_excluded' },
    { status: 'اتشطبت من المجموعة' }, { status: 'اتشالت من الكشف' },
    { status: 'endgültig ausgeschlossen' },
    { status: 'aus dem Kurs ausgeschlossen' },
    { droppedFromCourse: true }, { enrolmentTerminated: true },
    { portalAccessDenied: true }, { kickedFromGroup: true },
    { removedFromRoster: true }, { rosterRemoved: true },
    { withdrawnFromSchool: true }, { permanentlyExcluded: true },
    { droppedFromCourseAt: '2026-12-01' },
    { enrolmentTerminatedAt: '2026-12-01' },
    { portalAccessDeniedAt: '2026-12-01' },
    { kickedFromGroupAt: '2026-12-01' },
    { removedFromRosterAt: '2026-12-01' },
    { rosterRemovedAt: '2026-12-01' },
    { withdrawnFromSchoolAt: '2026-12-01' },
    { permanentlyExcludedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'dropped_from_course' },
    { status: 'اتشطبت من المجموعة' }, { portalAccessDenied: true },
    { status: 'endgültig ausgeschlossen' }, { rosterRemovedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ portalAccessDenied: false }), false);
  assert.equal(isPortalStudentGoneRecord({ rosterRemovedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal dropped-from-course/roster/permanently-excluded');
console.log('review23Round61Boody20261221: all passed');
