/**
 * Review23 ROUND59 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-58. Fresh probing: «أنجزوا/سلموا الواجب عدا
 * X»/«كل الطلبة عملت الواجب باستثناء X»/«الكل لم يعمل إلا
 * X»/«مفيش حد عمل الواجب عدا X» NULL, «الكل وصل متأخر ما
 * عدا X»/«الكل اتأخر عدا X» NULL; corrections «جابت 8 قصدي
 * 9 ونص»/«جابت في الإملاء 8 قصدي في الامتحان» carded
 * PAYMENT, «اتأخر قصدي حضر بدري»/«قصدي عمر عمل الواجب»
 * NULL; trailing خلاص سيبك/سيبك من الموضوع/كنسل الكلام/
 * إلغاء إلغاء/رجوع carded delete; pronoun واجبها اتحل/
 * اتسلم/كملته/أنهته/الواجب بتاعها جاهز/خلصت الحل NULL,
 * ما كملتهوش/لسه ما خلصش refusal, واجبها ناقص NULL;
 * grades أخدت 9 في الإملاء/حصلت على تسعة/نتيجتها 9 من
 * 10/علامتها تسعة NULL never payment; future مش هتقدر
 * تيجي بكرة/عندها مشوار الحصة الجاية NULL, عنده ظرف
 * الحصة الجاية مش هييجي marked TODAY absent, هييجي متأخر
 * الحصة الجاية/هيوصل بعد معاده بكرة/هتتأخر عن الحصة
 * الجاية NULL (never mark today); facts آخر قسط/تحويل/
 * عملية دفع/سداد answered DUE/NULL; add-lesson 7 وعشرين
 * المغرب NULL; portal expelled-from-school/banned-from-
 * portal/course-access-terminated/profile-deactivated +
 * Arabic ممنوعة من البوابة/اتحذفت من البوابة + German
 * Kurszugang gesperrt/Schüler ausgeschlossen resurrected
 * in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round59Boody20261221.test.ts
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

// 1) Exception inversions: bare عدا homework, لم يعمل إلا,
// everyone-late-except = present (never late).
{
  assert.deepEqual(acts(cmd('جميع الطلاب أنجزوا الواجب عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم سلموا الواجب عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل الطلبة عملت الواجب باستثناء جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل واحد عمل الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('الكل لم يعمل الواجب إلا جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('مفيش حد عمل الواجب عدا جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('الكل وصل متأخر ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الكل اتأخر عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  // neighbors still correct
  assert.deepEqual(acts(cmd('الكل حاضر عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا عدا جودي محمود')), att('l5', 's1', 'absent'));
}
console.log('ok استثناء عدا/أنجزوا/لم يعمل إلا');

// 2) Corrections: قصدي 9 ونص / kind swap never payment,
// اتأخر قصدي حضر بدري, name correction قصدي عمر.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 قصدي 9 ونص')), grade('l5', 's1', 9.5));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 8 قصدي في الامتحان')),
    grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('عمر إيهاب اتأخر قصدي حضر بدري')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود قصدي عمر إيهاب عمل الواجب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب قصدي عمر إيهاب عمله')),
    hw('lo0', 's2', true));
  for (const q of ['جودي محمود جابت 8 قصدي 9 ونص',
    'جودي محمود جابت في الإملاء 8 قصدي في الامتحان'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok تصحيح قصدي 9 ونص/اسم');

// 3) Trailing خلاص سيبك/سيبك من الموضوع/كنسل الكلام/
// إلغاء إلغاء/رجوع cancels the dangerous card.
{
  for (const q of ['امسح جودي محمود خلاص سيبك',
    'امسح جودي محمود سيبك من الموضوع', 'امسح جودي محمود كنسل الكلام',
    'امسح جودي محمود إلغاء إلغاء', 'امسح جودي محمود رجوع',
    'أرشف عمر إيهاب سيبك من الموضوع',
    'جودي محمود دفعت 150 خلاص سيبك']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok سيبك/كنسل/رجوع يلغي الكارت');

// 4) Pronouns اتحل/اتسلم/كملته/أنهته/بتاعها/ناقص.
{
  assert.deepEqual(acts(cmd('واجبها اتحل', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها اتسلم', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي كملته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي أنهته', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هو كمله', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هي سلمت الواجب بتاعها', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('الواجب بتاعها جاهز', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي خلصت الحل', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي عملت كل الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها ناقص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما كملتهوش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('واجبها لسه ما خلصش', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير اتحل/كملته/بتاعها');

// 5) Grades-not-money: أخدت/حصلت على, نتيجتها/علامتها
// asks kind, never payment.
{
  assert.deepEqual(acts(cmd('جودي محمود أخدت 9 في الإملاء')), grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود أخدت تمانية ونص في الإملاء')),
    grade('l5', 's1', null, 8.5));
  assert.deepEqual(acts(cmd('جودي محمود حصلت على تسعة في الامتحان')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('عمر إيهاب حصل على 8 في الامتحان')), grade('lo0', 's2', 8));
  assert.deepEqual(acts(cmd('هي أخدت تسعة', snap, hF)), grade('l5', 's1', 9));
  for (const [q, h] of [['نتيجتها 9 من 10', hF], ['علامتها تسعة', hF],
    ['جودي محمود نتيجتها تسعة من عشرة', []]] as const) {
    const r = cmd(q, snap, [...h]);
    assert.ok(r && !r.actions?.length && /امتحان|إملاء/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['جودي محمود أخدت 9 في الإملاء',
    'جودي محمود حصلت على تسعة في الامتحان'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
}
console.log('ok أخدت/حصلت على/نتيجتها');

// 6) Future absence exempts THAT lesson (never today);
// future late never marks today.
{
  for (const [q, h, lesson] of [
    ['عندها مشوار الحصة الجاية', hF, 'lf1'],
    ['هو مش هيقدر يحضر بكرة', hM, 'lof'],
    ['عمر إيهاب عنده ظرف الحصة الجاية مش هييجي', [], 'lof'],
    ['عمر إيهاب هيغيب عن حصة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // Judy has no lesson tomorrow: say so, never exempt another.
  for (const [q, h] of [['هي مش هتقدر تيجي بكرة', hF],
    ['جودي محمود هتغيب عن حصة بكرة', []]] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.ok(rr && !rr.actions?.length && /مفيش حصة/.test(rr.reply || ''),
      `${q} -> ${JSON.stringify(rr)}`);
  }
  for (const [q, h] of [['هو هييجي متأخر الحصة الجاية', hM],
    ['عمر إيهاب هيوصل بعد معاده بكرة', []],
    ['هي هتتأخر عن الحصة الجاية ربع ساعة', hF]] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.ok(rr && !rr.actions?.length && /مش هعلم|لسه ما بدأتش/.test(rr.reply || ''),
      `${q} -> ${JSON.stringify(rr)}`);
  }
}
console.log('ok مستقبلي مشوار/ظرف/هييجي متأخر');

// 7) Facts: آخر قسط/تحويل/عملية دفع/سداد = last payment.
{
  for (const [q, h, re] of [
    ['جودي محمود آخر قسط كان امتى؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['آخر تحويل من جودي محمود كان امتى؟', [], /2026-12-15/],
    ['آخر عملية دفع لجودي محمود', [], /2026-12-15/],
    ['امتى آخر سداد لجودي محمود؟', [], /2026-12-15/],
    ['هي آخر قسط دفعته كام؟', hF, /300/],
    ['هو آخر تحويل كان كام؟', hM, /200/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/عليها مستحق 300 جنيه لسه/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر قسط/تحويل/سداد');

// 8) Add-lesson وعشرين/إلا عشرين المغرب/العشا.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة 7 وعشرين المغرب', '19:20'],
    ['حصة لجودي محمود بكرة سبعة وعشرين العشا', '19:20'],
    ['حصة لجودي محمود بكرة 7 وخمسة وعشرين المغرب', '19:25'],
    ['حصة لعمر إيهاب بكرة سبعة إلا عشرين المغرب', '18:40'],
    // neighbors
    ['حصة لجودي محمود بكرة سبعة المغرب', '19:00'],
    ['حصة لجودي محمود بكرة ستة العشا', '18:00'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وعشرين المغرب');

// 9) Portal expelled-from-school/banned-from-portal/
// access-terminated/deactivated family (all four places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'expelled_from_school' }, { status: 'banned_from_portal' },
    { status: 'course_access_terminated' }, { status: 'portal_access_terminated' },
    { status: 'parent_access_terminated' }, { status: 'profile_deactivated' },
    { status: 'user_deactivated' }, { status: 'portal_deactivated' },
    { status: 'access_deactivated' },
    { status: 'ممنوعة من البوابة' }, { status: 'ممنوع من البوابة' },
    { status: 'اتحظرت من البوابة' }, { status: 'اتحظر من البوابة' },
    { status: 'قيدها اتلغى' }, { status: 'قيده اتلغى' },
    { status: 'اتحذفت من البوابة' }, { status: 'اتحذف من البوابة' },
    { status: 'Kurszugang gesperrt' }, { status: 'Schüler ausgeschlossen' },
    { status: 'Schülerin ausgeschlossen' }, { status: 'Portalzugang gesperrt' },
    { accountTerminated: true }, { droppedOut: true },
    { expelledFromSchool: true }, { bannedFromPortal: true },
    { courseAccessTerminated: true }, { portalAccessTerminated: true },
    { parentAccessTerminated: true }, { profileDeactivated: true },
    { userDeactivated: true }, { portalDeactivated: true },
    { accessDeactivated: true },
    { accountTerminatedAt: '2026-12-01' }, { droppedOutAt: '2026-12-01' },
    { expelledFromSchoolAt: '2026-12-01' }, { bannedFromPortalAt: '2026-12-01' },
    { courseAccessTerminatedAt: '2026-12-01' },
    { portalAccessTerminatedAt: '2026-12-01' },
    { parentAccessTerminatedAt: '2026-12-01' },
    { profileDeactivatedAt: '2026-12-01' }, { userDeactivatedAt: '2026-12-01' },
    { portalDeactivatedAt: '2026-12-01' }, { accessDeactivatedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'expelled_from_school' },
    { status: 'ممنوعة من البوابة' }, { bannedFromPortal: true },
    { status: 'Kurszugang gesperrt' }, { droppedOutAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ bannedFromPortal: false }), false);
  assert.equal(isPortalStudentGoneRecord({ droppedOutAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal expelled-from-school/banned-from-portal/deactivated');
console.log('review23Round59Boody20261221: all passed');
