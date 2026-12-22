/**
 * Review23 ROUND62 — Boody/portal. NEW only, deduped
 * vs rounds 1-61 (R61=46). Fresh probing: «كل الولاد
 * حضروا/غابوا ما عدا X» refusal, «جميع الطالبات تغيبن
 * إلا X» NULL, «اتأخروا/اتأخرن عدا X» marked LATE
 * (inverted), «الكل كان حاضر/غايب إلا X» inverted;
 * «جابت في الامتحان 9 لا 8»/«9 آسف 8»/«9 يعني 8» carded
 * PAYMENT, «تسعة لا تمانية»/«9 معلش 8»/«لا قصدي 8» NULL/
 * refusal, «حصة بكرة لا بعد بكرة» NULL, student-correction
 * «جابت 9 قصدي عمر جاب 8» NULL; trailing استنى شوية/
 * خليها لبعدين/أجلها/سيب الموضوع/انسى الموضوع خالص/لحظة
 * واحدة carded delete; هي خلصته/هو خلصه/هي عملت اللي
 * عليها NULL, هي ما خلصتهوش/لسه ما خلصش واجبه/ما عملش
 * اللي عليه refusal, هي خلصت اللي عليها carded PAYMENT;
 * جابت في الميني تست/الشفوي/التحريري/امتحان الكلمات/
 * اختبار الوحدة/التقييم/امتحان الشهر/القواعد/المحادثة/
 * الاستماع/القراءة/الكتابة 9 carded PAYMENT, درجاتها في
 * الإملاء/نتيجتها في الشفوي NULL; هي عندها دكتور/كشف/
 * فرح الحصة الجاية + هتكون عند الدكتور NULL, عنده مشوار/
 * مناسبة/دكتور/كشف/فرح بكرة NULL, هيروح مشوار بكرة مش
 * هيحضر refused exempt (never mark today); facts آخر مرة
 * استلمت فلوس من X/حساب X اتدفع/فلوس دخلت من X/قبضت من
 * X NULL; add-lesson تسعة وخمسطاشر/إلا خمسطاشر/إلا خمسة
 * وتلاتين/إلا خمسة وخمسين/وسبعة/إلا سبعة NULL; portal
 * course-access-suspended/portal-login-disabled/student-
 * disenrolled/class-removed/group-removed/seat-cancelled/
 * booking-revoked/guardian-access-revoked/portal-link-
 * revoked+disabled/student-closed/enrollment-closed/
 * removed-from-classroom/expelled-from-group/banned-from-
 * group + Arabic اتلغى تسجيلها/اتسحب قيدها/اتشالت من
 * الفصل/اتطردت من المجموعة + German kursplatz_storniert/
 * teilnahme_ausgeschlossen/vom_portal_ausgeschlossen
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round62Boody20261221.test.ts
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

// 1) Exception: حضروا/غابوا ما عدا, تغيبن إلا, اتأخروا
// عدا = present, كان حاضر/غايب إلا inverted.
{
  assert.deepEqual(acts(cmd('كل الولاد حضروا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل الولاد غابوا ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('جميع الطالبات تغيبن إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كل الطلبة اتأخروا عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كل البنات اتأخرن عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الكل كان حاضر إلا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('الكل كان غايب إلا جودي محمود')), att('l5', 's1', 'present'));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كل البنات حضرن عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات غابن ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جميع الطلبة حضروا إلا عمر إيهاب')), att('lo0', 's2', 'absent'));
}
console.log('ok استثناء حضروا ما عدا/تغيبن/اتأخروا/كان حاضر');

// 2) Corrections: لا/معلش/آسف/يعني value, لا قصدي,
// بكرة لا بعد بكرة, student correction قصدي عمر.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9 لا 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء تسعة لا تمانية')), grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الامتحان 9 معلش 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان تسعة معلش تمانية')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9 آسف 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9 يعني 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('عمر إيهاب جاب في الإملاء 9 لا قصدي 8')), grade('lo0', 's2', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 قصدي عمر إيهاب جاب 8 في الامتحان')),
    grade('lo0', 's2', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة لا بعد بكرة 9 بالليل')),
    add('2026-12-20', '21:00'));
  for (const q of ['جودي محمود جابت في الامتحان 9 لا 8',
    'جودي محمود جابت في الامتحان 9 آسف 8'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors: money correction + قصدي value still win
  assert.ok((cmd('جودي محمود دفعت 150 لا 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9 قصدي 8')), grade('l5', 's1', 8));
}
console.log('ok تصحيح لا/معلش/آسف/يعني/قصدي عمر');

// 3) Trailing استنى شوية/خليها لبعدين/أجلها/سيب الموضوع.
{
  for (const q of ['امسح جودي محمود استنى شوية', 'امسح جودي محمود خليها لبعدين',
    'امسح جودي محمود خليه لبعدين', 'امسح جودي محمود أجلها',
    'امسح جودي محمود أجل الموضوع', 'امسح جودي محمود سيب الموضوع',
    'امسح جودي محمود انسى الموضوع خالص', 'امسح جودي محمود لحظة واحدة',
    'جودي محمود دفعت 150 خليها لبعدين']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  // neighbor: plain delete still cards
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
}
console.log('ok استنى شوية/خليها لبعدين/سيب الموضوع يلغي');

// 4) Pronouns خلصته/خلصه, ما خلصتهوش, عملت اللي عليها
// (never payment), لسه ما خلصش واجبه.
{
  assert.deepEqual(acts(cmd('هي خلصته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو خلصه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي ما خلصتهوش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي عملت اللي عليها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصت اللي عليها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو خلص اللي عليه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هو ما عملش اللي عليه', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو لسه ما خلصش واجبه', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هي لسه ما خلصتش واجبها', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي لسه ما خلصتش', snap, hF)), hw('l5', 's1', false));
  for (const q of ['هي خلصت اللي عليها', 'هي عملت اللي عليها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي كتبته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصت واجبها', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير خلصته/عملت اللي عليها/ما خلصش واجبه');

// 5) Grades-not-money: ميني تست/شفوي/تحريري/كلمات/وحدة/
// تقييم/شهر/قواعد/محادثة/استماع/قراءة/كتابة, درجاتها في.
{
  for (const kind of ['الميني تست', 'الشفوي', 'التحريري', 'امتحان الكلمات',
    'اختبار الوحدة', 'التقييم', 'امتحان الشهر', 'امتحان القواعد',
    'امتحان المحادثة', 'الاستماع', 'القراءة', 'الكتابة']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجاتها في الإملاء 8')), grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود نتيجتها في الشفوي تسعة')), grade('l5', 's1', 9));
  // neighbor
  assert.deepEqual(acts(cmd('جودي محمود علامتها في الامتحان 9')), grade('l5', 's1', 9));
}
console.log('ok ميني تست/شفوي/امتحان الكلمات/درجاتها في');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها دكتور الحصة الجاية', hF, 'lf1'],
    ['هي عندها كشف الحصة الجاية', hF, 'lf1'],
    ['هي عندها فرح الحصة الجاية', hF, 'lf1'],
    ['هي هتكون عند الدكتور الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده مشوار بكرة', [], 'lof'],
    ['عمر إيهاب عنده مناسبة بكرة', [], 'lof'],
    ['عمر إيهاب عنده دكتور بكرة', [], 'lof'],
    ['عمر إيهاب عنده كشف بكرة', [], 'lof'],
    ['عمر إيهاب عنده فرح بكرة', [], 'lof'],
    ['عمر إيهاب هيروح مشوار بكرة مش هيحضر', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbor: future late never marks today
  const late = cmd('هي هتتأخر الحصة الجاية', snap, hF);
  assert.ok(late && !late.actions?.length && /مش هعلم|لسه ما بدأتش/.test(late.reply || ''),
    JSON.stringify(late));
}
console.log('ok مستقبلي عندها دكتور/كشف/عنده مشوار بكرة');

// 7) Facts: استلمت فلوس من/حسابها اتدفع/فلوس دخلت/قبضت.
{
  for (const [q, h, re] of [
    ['آخر مرة استلمت فلوس من جودي محمود امتى؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['آخر مرة حساب جودي محمود اتدفع امتى؟', [], /2026-12-15/],
    ['آخر فلوس دخلت من عمر إيهاب كام؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر مرة قبضت من جودي محمود امتى؟', [], /2026-12-15/],
    // neighbors
    ['آخر مبلغ وصل من عمر إيهاب كام؟', [], /200/],
    ['آخر تحويل من جودي محمود امتى؟', [], /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مرة استلمت/قبضت/فلوس دخلت من');

// 8) Add-lesson وخمسطاشر/إلا خمسطاشر/إلا خمسة وتلاتين/
// إلا خمسة وخمسين/وسبعة/إلا سبعة.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وخمسطاشر بالليل', '21:15'],
    ['حصة لجودي محمود بكرة تسعة إلا خمسطاشر بالليل', '20:45'],
    ['حصة لجودي محمود بكرة سبعة وخمسطاشر المغرب', '19:15'],
    ['حصة لجودي محمود بكرة حداشر وخمسطاشر بالليل', '23:15'],
    ['حصة لجودي محمود بكرة تسعة إلا خمسة وتلاتين بالليل', '20:25'],
    ['حصة لجودي محمود بكرة عشرة إلا خمسة وتلاتين بالليل', '21:25'],
    ['حصة لجودي محمود بكرة سبعة إلا خمسة وتلاتين المغرب', '18:25'],
    ['حصة لجودي محمود بكرة تسعة إلا خمسة وخمسين بالليل', '20:05'],
    ['حصة لجودي محمود بكرة تسعة وسبعة بالليل', '21:07'],
    ['حصة لجودي محمود بكرة تسعة إلا سبعة بالليل', '20:53'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة إلا تلت بالليل', '20:40'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وأربعين بالليل', '21:45'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وخمسطاشر/إلا خمسة وتلاتين/وسبعة');

// 9) Portal course-access-suspended/student-disenrolled/
// class-removed/seat-cancelled/booking-revoked family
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
    { status: 'course_access_suspended' }, { status: 'portal_login_disabled' },
    { status: 'student_disenrolled' }, { status: 'class_removed' },
    { status: 'group_removed' }, { status: 'seat_cancelled' },
    { status: 'place_cancelled' }, { status: 'booking_revoked' },
    { status: 'guardian_access_revoked' }, { status: 'parent_portal_revoked' },
    { status: 'portal_link_revoked' }, { status: 'portal_link_disabled' },
    { status: 'student_closed' }, { status: 'enrollment_closed' },
    { status: 'removed_from_classroom' }, { status: 'expelled_from_group' },
    { status: 'banned_from_group' },
    { status: 'اتلغى تسجيلها' }, { status: 'اتسحب قيدها' },
    { status: 'اتشالت من الفصل' }, { status: 'اتطردت من المجموعة' },
    { status: 'اتقفلت من البوابة' }, { status: 'اتمنعت من المجموعة' },
    { status: 'kursplatz_storniert' },
    { status: 'teilnahme_ausgeschlossen' },
    { status: 'vom_portal_ausgeschlossen' },
    { status: 'schüler_entfernt' },
    { courseAccessSuspended: true }, { portalLoginDisabled: true },
    { studentDisenrolled: true }, { classRemoved: true },
    { groupRemoved: true }, { seatCancelled: true },
    { placeCancelled: true }, { bookingRevoked: true },
    { guardianAccessRevoked: true }, { parentPortalRevoked: true },
    { portalLinkRevoked: true }, { portalLinkDisabled: true },
    { studentClosed: true }, { enrollmentClosed: true },
    { removedFromClassroom: true }, { expelledFromGroup: true },
    { bannedFromGroup: true },
    { courseAccessSuspendedAt: '2026-12-01' },
    { portalLoginDisabledAt: '2026-12-01' },
    { studentDisenrolledAt: '2026-12-01' },
    { classRemovedAt: '2026-12-01' },
    { groupRemovedAt: '2026-12-01' },
    { seatCancelledAt: '2026-12-01' },
    { bookingRevokedAt: '2026-12-01' },
    { portalLinkRevokedAt: '2026-12-01' },
    { studentClosedAt: '2026-12-01' },
    { enrollmentClosedAt: '2026-12-01' },
    { removedFromClassroomAt: '2026-12-01' },
    { expelledFromGroupAt: '2026-12-01' },
    { bannedFromGroupAt: '2026-12-01' },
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
  for (const extra of [{ status: 'course_access_suspended' },
    { status: 'اتلغى تسجيلها' }, { portalLinkRevoked: true },
    { status: 'kursplatz_storniert' }, { seatCancelledAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ portalLinkRevoked: false }), false);
  assert.equal(isPortalStudentGoneRecord({ seatCancelledAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal course-access-suspended/student-disenrolled/seat-cancelled');
console.log('review23Round62Boody20261221: all passed');
