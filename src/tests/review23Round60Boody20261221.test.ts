/**
 * Review23 ROUND60 — Boody/portal. NEW only, deduped
 * vs rounds 1-59. Fresh probing: «الكل كتب/كتبوا الواجب
 * عدا X»/«كل الطالبات عملن الواجب عدا X» NULL, «كل
 * الطالبات حضرن باستثناء X» marked PRESENT (inverted),
 * «كلهم ما سلموش/ما كتبوش الواجب إلا X» refusal;
 * corrections «جابت في الإملاء 8 قصدي في الامتحان 9»/
 * «جابت 9 قصدي في الإملاء 8» carded PAYMENT; trailing
 * بطل/بطل كلام/خلاص وقف الكلام carded delete; pronoun
 * واجبها اتكتب/بقى جاهز/لسه ناقص, هي كتبته/أنجزته/
 * سلمت واجبها/حلت واجبها, هو سلم واجبه NULL, واجبها ما
 * اتحلش/ما اتسلمش/هي ما كتبتهوش refusal; grades سجلت/
 * حققت 9 في الامتحان, إملاءها/امتحانها تسعة, علامتها في
 * الإملاء 9 NULL never payment; future عندها امتحان/
 * مسافرة/تعبانة/فرح/دكتور/ماتش/مش هتكون موجودة الحصة
 * الجاية NULL, هتغيب الحصة اللي جاية marked TODAY
 * absent, هتوصل متأخرة الحصة الجاية marked TODAY late,
 * هيوصل متأخر بكرة NULL (never mark today); facts آخر
 * مرة حولت/سددت/امتى آخر مرة عمر دفع NULL; add-lesson
 * 9 و45/تسعة وخمسة وأربعين/وتلاتة المغرب/ستة الصبح
 * بدري NULL, 12 إلا ربع بالليل = 11:45 (wrong); portal
 * learner-withdrawn/pupil-banned/member-deactivated/
 * parent-blocked/family-removed/seat-revoked/class-
 * access-revoked/removed-from-class/expelled-from-
 * course/barred-from-portal/blacklisted-student +
 * Arabic القايمة السودا/اتمنعت من الحصص/اتلغى مكانها +
 * German vom Unterricht abgemeldet/Gruppenzugang
 * gesperrt/Kursplatz gekündigt resurrected in all four
 * guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round60Boody20261221.test.ts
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


// 1) Exception: كتب/كتبوا/عملن homework, حضرن inverted,
// ما سلموش/ما كتبوش إلا = done.
{
  assert.deepEqual(acts(cmd('الكل كتب الواجب عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل الطلبة كتبوا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('الكل كتبوا الواجب إلا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل الطالبات عملن الواجب عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل الطالبات حضرن باستثناء جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('جميع الطالبات حضرن ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما سلموش الواجب إلا جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('كلهم ما كتبوش الواجب عدا جودي محمود')), hw('l5', 's1', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('الكل حاضر عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('مفيش حد غاب عدا جودي محمود')), att('l5', 's1', 'absent'));
}
console.log('ok استثناء كتب/حضرن/ما سلموش');

// 2) Corrections: قصدي kind+value never payment.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 8 قصدي في الامتحان 9')),
    grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('عمر إيهاب جاب في الامتحان 8 قصدي في الإملاء 9')),
    grade('lo0', 's2', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 قصدي في الإملاء 8')),
    grade('l5', 's1', null, 8));
  for (const q of ['جودي محمود جابت في الإملاء 8 قصدي في الامتحان 9',
    'عمر إيهاب جاب في الامتحان 8 قصدي في الإملاء 9',
    'جودي محمود جابت 9 قصدي في الإملاء 8'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok تصحيح قصدي نوع وقيمة');

// 3) Trailing بطل/بطل كلام/خلاص وقف الكلام cancels card.
{
  for (const q of ['امسح جودي محمود بطل', 'امسح جودي محمود بطل كلام',
    'امسح جودي محمود خلاص وقف الكلام', 'أرشف جودي محمود بطل',
    'أرشف عمر إيهاب بطل كلام', 'جودي محمود دفعت 150 بطل']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok بطل/وقف الكلام يلغي الكارت');

// 4) Pronouns اتكتب/بقى جاهز/كتبته/سلمت واجبها/ما اتحلش.
{
  assert.deepEqual(acts(cmd('واجبها اتكتب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها اتكتب كله', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها بقى جاهز', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبه بقى جاهز', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('واجبه اتحل', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي كتبته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنجزته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصته كله', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي سلمت واجبها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي حلت واجبها كله', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي كتبت واجبها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو أنجزه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هو كتبه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هو سلم واجبه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هو حل واجبه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('واجبها لسه ناقص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('واجبها ما اتحلش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('واجبها ما اتسلمش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما كتبتهوش', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير اتكتب/بقى جاهز/سلمت واجبها');

// 5) Grades-not-money: سجلت/حققت, إملاءها/امتحانها,
// علامتها في الإملاء, never payment.
{
  assert.deepEqual(acts(cmd('جودي محمود سجلت 9 في الامتحان')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود حققت 9 في الامتحان')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('عمر إيهاب سجل تسعة في الإملاء')), grade('lo0', 's2', null, 9));
  assert.deepEqual(acts(cmd('هي سجلت تسعة في الإملاء', snap, hF)), grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('إملاءها تسعة', snap, hF)), grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('امتحانها تسعة', snap, hF)), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('علامتها في الإملاء 9', snap, hF)), grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في الامتحان تسعة')), grade('l5', 's1', 9));
  for (const q of ['جودي محمود سجلت 9 في الامتحان',
    'جودي محمود حققت 9 في الامتحان'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok سجلت/حققت/إملاءها/علامتها في');

// 6) Future absence exempts THAT lesson (never today);
// future late never marks today.
{
  for (const [q, h, lesson] of [
    ['عندها امتحان الحصة الجاية مش هتقدر تيجي', hF, 'lf1'],
    ['هي مسافرة الحصة الجاية', hF, 'lf1'],
    ['هي تعبانة ومش هتيجي الحصة الجاية', hF, 'lf1'],
    ['هي عندها ظرف عائلي الحصة الجاية', hF, 'lf1'],
    ['هي مش هتكون موجودة الحصة الجاية', hF, 'lf1'],
    ['جودي محمود هتكون عند الدكتور الحصة الجاية', [], 'lf1'],
    ['جودي محمود عندها فرح الحصة الجاية', [], 'lf1'],
    ['جودي محمود هتغيب الحصة اللي جاية', [], 'lf1'],
    ['عمر إيهاب هيسافر بكرة مش هيحضر', [], 'lof'],
    ['عمر إيهاب مسافر بكرة', [], 'lof'],
    ['عمر إيهاب عنده دكتور بكرة مش هييجي', [], 'lof'],
    ['عمر إيهاب عنده ماتش بكرة', [], 'lof'],
    ['عمر إيهاب هيكون مشغول بكرة مش هيحضر', [], 'lof'],
    ['عمر إيهاب هيغيب الحصة اللي جاية', [], 'lof'],
    ['هو مش هيكون موجود بكرة', hM, 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // Judy has no lesson tomorrow: say so, never exempt another.
  const noLesson = cmd('هي عندها دكتور بكرة', snap, hF);
  assert.ok(noLesson && !noLesson.actions?.length
    && /مفيش حصة/.test(noLesson.reply || ''), JSON.stringify(noLesson));
  for (const [q, h] of [['هو هيوصل متأخر بكرة', hM],
    ['عمر إيهاب هيوصل متأخر بكرة', []],
    ['هي هتوصل متأخرة الحصة الجاية', hF],
    ['هي هتيجي بعد الحصة ما تبدأ الحصة الجاية', hF],
    ['مش هيقدر ييجي في معاده الحصة الجاية هيتأخر', hM]] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.ok(rr && !rr.actions?.length && /مش هعلم|لسه ما بدأتش/.test(rr.reply || ''),
      `${q} -> ${JSON.stringify(rr)}`);
  }
}
console.log('ok مستقبلي مسافرة/فرح/دكتور/هتوصل متأخرة');

// 7) Facts: آخر مرة حولت/سددت/دفع بعد الاسم = last payment.
{
  for (const [q, h, re] of [
    ['امتى آخر مرة عمر إيهاب دفع؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['هي آخر مرة حولت كام؟', hF, /300/],
    ['آخر مرة حولت فيها جودي محمود كام؟', [], /300/],
    ['جودي محمود آخر مرة سددت امتى؟', [], /2026-12-15/],
    ['هو آخر مرة حول كام؟', hM, /200/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/عليها مستحق 300 جنيه لسه/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مرة حولت/سددت');

// 8) Add-lesson و45/خمسة وأربعين/وتلاتة/الصبح بدري/
// 12 إلا ربع بالليل.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة 9 و45 بالليل', '21:45'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وأربعين بالليل', '21:45'],
    ['حصة لجودي محمود بكرة عشرة إلا خمسة وأربعين بالليل', '21:15'],
    ['حصة لجودي محمود بكرة سبعة وتلاتة المغرب', '19:03'],
    ['حصة لجودي محمود بكرة 7 و3 المغرب', '19:03'],
    ['حصة لجودي محمود بكرة ستة الصبح بدري', '06:00'],
    ['حصة لجودي محمود بكرة 12 إلا ربع بالليل', '23:45'],
    ['حصة لجودي محمود بكرة اتناشر إلا ربع بالليل', '23:45'],
    // neighbors
    ['حصة لجودي محمود بكرة سبعة المغرب', '19:00'],
    ['حصة لجودي محمود بكرة خمسة الفجر', '05:00'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة و45/وتلاتة/الصبح بدري');

// 9) Portal learner-withdrawn/pupil-banned/member-
// deactivated/parent-blocked/seat-revoked/blacklisted-
// student family (all four places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'learner_withdrawn' }, { status: 'pupil_banned' },
    { status: 'member_deactivated' }, { status: 'member_terminated' },
    { status: 'parent_blocked' }, { status: 'guardian_blocked' },
    { status: 'family_removed' }, { status: 'family_blocked' },
    { status: 'seat_revoked' }, { status: 'place_revoked' },
    { status: 'spot_cancelled' }, { status: 'class_access_revoked' },
    { status: 'lesson_access_revoked' }, { status: 'group_access_revoked' },
    { status: 'removed_from_class' }, { status: 'expelled_from_course' },
    { status: 'banned_from_course' }, { status: 'barred_from_portal' },
    { status: 'blacklisted_student' }, { status: 'allowlist_removed' },
    { status: 'whitelist_removed' },
    { status: 'اتحطت في القايمة السودا' }, { status: 'اتمنعت من الحصص' },
    { status: 'محرومة من الدخول' }, { status: 'اتلغى مكانها' },
    { status: 'مكانها اتلغى' }, { status: 'حجزها اتلغى' },
    { status: 'اتسحب مكانها' },
    { status: 'vom Unterricht abgemeldet' },
    { status: 'Gruppenzugang gesperrt' },
    { status: 'Zugang zum Portal entzogen' },
    { status: 'Schülerin abgemeldet' },
    { status: 'Kursplatz gekündigt' }, { status: 'Platz storniert' },
    { learnerWithdrawn: true }, { pupilBanned: true },
    { memberDeactivated: true }, { memberTerminated: true },
    { parentBlocked: true }, { guardianBlocked: true },
    { familyRemoved: true }, { familyBlocked: true },
    { seatRevoked: true }, { placeRevoked: true },
    { spotCancelled: true }, { classAccessRevoked: true },
    { lessonAccessRevoked: true }, { groupAccessRevoked: true },
    { removedFromClass: true }, { expelledFromCourse: true },
    { bannedFromCourse: true }, { barredFromPortal: true },
    { blacklistedStudent: true }, { allowlistRemoved: true },
    { whitelistRemoved: true },
    { learnerWithdrawnAt: '2026-12-01' }, { pupilBannedAt: '2026-12-01' },
    { memberDeactivatedAt: '2026-12-01' },
    { memberTerminatedAt: '2026-12-01' },
    { parentBlockedAt: '2026-12-01' }, { guardianBlockedAt: '2026-12-01' },
    { familyRemovedAt: '2026-12-01' }, { familyBlockedAt: '2026-12-01' },
    { seatRevokedAt: '2026-12-01' }, { placeRevokedAt: '2026-12-01' },
    { spotCancelledAt: '2026-12-01' },
    { classAccessRevokedAt: '2026-12-01' },
    { lessonAccessRevokedAt: '2026-12-01' },
    { groupAccessRevokedAt: '2026-12-01' },
    { removedFromClassAt: '2026-12-01' },
    { expelledFromCourseAt: '2026-12-01' },
    { bannedFromCourseAt: '2026-12-01' },
    { barredFromPortalAt: '2026-12-01' },
    { blacklistedStudentAt: '2026-12-01' },
    { allowlistRemovedAt: '2026-12-01' },
    { whitelistRemovedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'learner_withdrawn' },
    { status: 'اتحطت في القايمة السودا' }, { pupilBanned: true },
    { status: 'Gruppenzugang gesperrt' }, { seatRevokedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ pupilBanned: false }), false);
  assert.equal(isPortalStudentGoneRecord({ seatRevokedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal learner-withdrawn/pupil-banned/seat-revoked');
console.log('review23Round60Boody20261221: all passed');
