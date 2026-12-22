/**
 * Review23 ROUND48 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-47. Fresh probing: «جابت تسعة من عشرة» carded a
 * 10-EGP payment and «جابت 9/10» a 9-EGP payment (money!),
 * pronoun «هي جابت 9 من 10» (history) carded payment 9 too,
 * عملت 9 في الامتحان/نتيجتها 9/مجموعها 9/درجتها تسعة NULL;
 * «ما جابتش الواجب» answered "no grade", «ما عملتش نص الواجب»
 * refused as negation, ناقصها الواجب NULL; «غايبة كل الحصص
 * ما عدا الجاية» marked TODAY absent instead of the future
 * lessons after the next, «حصصها كلها ما عدا اللي جاية»
 * refused unclear, «مشيت قبل ما الحصة تخلص» COMPLETED the
 * lesson, خرجت بدري من الحصة NULL; «الغي الجاية لا قصدي اللي
 * بعدها» cancelled the NEXT lesson; «دفعت 300 امبارح مش
 * النهاردة» silently carded today (recordPayment has no date
 * — honest no-card, named partial); facts بتحضر أيام ايه
 * answered today's attendance, ساكنة فين/مدرستها/آخر مرة
 * دفعت امتى/مين اتأخر النهاردة NULL; portal opted_out/
 * unsubscribed/subscription family/lapsed/not_renewed/offboarded
 * + Arabic + flags/stamps resurrected everywhere.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round48Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', level: 'A1.2', parentPhone: '01001234567', school: 'مدرسة النور' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6', parentPhone: '01001112222' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }, { day: 'Wednesday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'lp1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'present' }, studentExamGrade: { s1: 9 },
        homework: 'صفحة 10', taught: 'Wohnen', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'lph', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-17', time: '17:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s3: 'present' }, studentExamGrade: { s3: 7 } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' } } },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s2: 'late' } } },
    { id: 'lf3', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf2', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'lof', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 200, amountPaid: 200, status: 'paid', paidDate: '2026-12-17' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap, h: any[] = []): any => parseLocalCommand(q, s, null, h);
const acts = (r: any) => (r?.actions || []).map((a: any) =>
  [a.type, a.op || null, a.lessonId || null, a.studentId || null,
   a.exam ?? null, a.dictation ?? null, a.homeworkDone ?? null,
   a.amount ?? null, a.attendance ? JSON.stringify(a.attendance) : null]);
const noMoney = (q: string, h: any[] = []) =>
  assert.ok(!(cmd(q, snap, h)?.actions || []).some((a: any) => /payment/.test(a.type)), q);

// 1) Word/slash/pronoun grades: grade card, NEVER money.
{
  for (const q of ['جودي محمود جابت تسعة من عشرة', 'جودي محمود جابت 9/10',
    'جودي محمود عملت 9 في الامتحان', 'جودي محمود نتيجتها 9',
    'جودي محمود مجموعها 9', 'جودي محمود درجتها تسعة',
    'جودي محمود جابت تسعة'])
    assert.deepEqual(acts(cmd(q)),
      [['app_command', 'update_lesson_grades', 'l5', 's1', 9, null, null, null, null]], q);
  assert.deepEqual(acts(cmd('جودي محمود جابت تمانية في الإملاء')),
    [['app_command', 'update_lesson_grades', 'l5', 's1', null, 8, null, null, null]]);
  // Pronoun antecedent from history: grade, never payment.
  const hF = [{ role: 'user', text: 'جودي محمود كانت عاملة ايه؟' }];
  const hM = [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }];
  assert.deepEqual(acts(cmd('هي جابت 9 من 10', snap, hF)),
    [['app_command', 'update_lesson_grades', 'l5', 's1', 9, null, null, null, null]]);
  assert.deepEqual(acts(cmd('هو جاب 7 من 10', snap, hM)),
    [['app_command', 'update_lesson_grades', 'lo0', 's2', 7, null, null, null, null]]);
  assert.deepEqual(acts(cmd('هي عملت الواجب', snap, hF)),
    [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, true, null, null]]);
  for (const q of ['جودي محمود جابت تسعة من عشرة', 'جودي محمود جابت 9/10']) noMoney(q);
  noMoney('هي جابت 9 من 10', hF);
  // Ambiguous grade talk asks, never invents a number.
  for (const q of ['جودي محمود نقصت درجتين', 'جودي محمود جابت الدرجة النهائية',
    'جودي محمود غلطت غلطتين في الإملاء', 'جودي محمود خدت الدرجة كاملة في الإملاء']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /درجة|رقم|كام/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok درجات بالكلام');

// 2) Homework negation/partial variants.
{
  assert.deepEqual(acts(cmd('جودي محمود ما جابتش الواجب')),
    [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, false, null, null]]);
  for (const q of ['جودي محمود ما عملتش نص الواجب', 'جودي محمود ناقصها الواجب',
    'جودي محمود الواجب ناقص'])
    assert.deepEqual(acts(cmd(q)),
      [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, 'partial', null, null]], q);
}
console.log('ok واجب ناقص');

// 3) Exclusion attendance/cancel + left-early present.
{
  for (const q of ['جودي محمود غايبة كل الحصص ما عدا الجاية',
    'جودي محمود هتغيب كل الحصص إلا الجاية',
    'جودي محمود هتغيب الحصص الجاية كلها ما عدا أول واحدة'])
    assert.deepEqual(acts(cmd(q)),
      [['save_lesson_report', null, 'lf2', null, null, null, null, null, '{"s1":"absent"}']], q);
  assert.deepEqual(acts(cmd('الغي حصص جودي محمود كلها ما عدا اللي جاية')),
    [['cancel_lesson', null, 'lf2', null, null, null, null, null, null]]);
  // Pronoun-pair exclusion with history: exempt only the rest.
  const hPair = [{ role: 'user', text: 'جودي محمود وعمر إيهاب عليهم كام؟' }];
  assert.deepEqual(acts(cmd('اعفي الكل ما عدا هي وهو', snap, hPair)),
    [['exempt_lesson', null, 'lf3', null, null, null, null, null, null]]);
  // Left early = attended, never completes the lesson.
  for (const q of ['جودي محمود خرجت بدري من الحصة',
    'جودي محمود مشيت قبل ما الحصة تخلص',
    'جودي محمود كانت موجودة أول الحصة ومشيت']) {
    const r = cmd(q);
    assert.ok(!(r?.actions || []).some((a: any) => a.type === 'complete_lesson'), q);
    assert.deepEqual(acts(r),
      [['save_lesson_report', null, 'l5', null, null, null, null, null, '{"s1":"present"}']], q);
  }
}
console.log('ok استثناء وحضور');

// 4) Corrections: اللي بعدها target; backdated payment honest.
{
  assert.deepEqual(acts(cmd('الغي حصة جودي محمود الجاية لا قصدي اللي بعدها')),
    [['cancel_lesson', null, 'lf2', null, null, null, null, null, null]]);
  for (const q of ['جودي محمود دفعت 300 امبارح مش النهاردة',
    'جودي محمود دفعت 300 بتاريخ امبارح',
    'لا جودي محمود دفعت 300 يوم الأربع مش الجمعة']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /300/.test(r.reply || '')
      && /تاريخ|امبارح|الأربع/.test(r.reply || ''), `${q} -> ${JSON.stringify(r)}`);
  }
  // Plain today payment still cards.
  assert.equal(cmd('جودي محمود دفعت 300')?.actions?.[0]?.amount, 300);
}
console.log('ok تصحيحات');

// 5) Facts: days/school/address/last-paid/late-today.
{
  const days = localInstantAnswer('جودي محمود بتحضر أيام ايه؟', snap, []);
  assert.ok(days && /الجمعة/.test(days) && /الأربعاء/.test(days)
    && !/غائب/.test(days), String(days));
  const school = localInstantAnswer('جودي محمود مدرستها ايه؟', snap, []);
  assert.ok(school && /مدرسة النور/.test(school), String(school));
  const addr = localInstantAnswer('جودي محمود ساكنة فين؟', snap, []);
  assert.ok(addr && /مش مسجل|مفيش/.test(addr), String(addr));
  const lastOmar = localInstantAnswer('عمر إيهاب آخر مرة دفع امتى؟', snap, []);
  assert.ok(lastOmar && /2026-12-17/.test(lastOmar) && /200/.test(lastOmar),
    String(lastOmar));
  const lastJudy = localInstantAnswer('جودي محمود آخر مرة دفعت امتى؟', snap, []);
  assert.ok(lastJudy && /مفيش|ما دفع/.test(lastJudy), String(lastJudy));
  const late = localInstantAnswer('مين اتأخر النهاردة؟', snap, []);
  assert.ok(late && /عمر إيهاب/.test(late) && !/جودي محمود/.test(late), String(late));
}
console.log('ok حقائق');

// 6) Portal opted-out/subscription family gone everywhere.
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'opted_out' }, { status: 'opt_out' },
    { status: 'unsubscribed' }, { status: 'subscription_cancelled' },
    { status: 'cancelled_subscription' }, { status: 'subscription_expired' },
    { status: 'membership_expired' }, { status: 'expired' },
    { status: 'lapsed' }, { status: 'not_renewed' },
    { status: 'non_renewed' }, { status: 'enrollment_cancelled' },
    { status: 'cancelled_enrollment' }, { status: 'offboarded' },
    { status: 'separated' }, { status: 'ألغت الاشتراك' },
    { status: 'اشتراكها خلص' }, { status: 'انتهى اشتراكها' },
    { status: 'مامتها سحبتها' }, { status: 'سحبت اشتراكها' },
    { optedOut: true }, { unsubscribed: true },
    { subscriptionExpired: true }, { subscriptionCancelled: true },
    { enrollmentCancelled: true }, { offboarded: true },
    { optedOutAt: '2026-12-01' }, { unsubscribedAt: '2026-12-01' },
    { subscriptionExpiredAt: '2026-12-01' },
    { enrollmentCancelledAt: '2026-12-01' },
  ];
  for (const extra of spellings) {
    assert.equal(isPortalStudentGoneRecord({ ...student, ...extra }), true,
      `gone ${JSON.stringify(extra)}`);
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
  for (const extra of [{ status: 'opted_out' }, { status: 'unsubscribed' },
    { status: 'subscription_expired' }, { optedOut: true },
    { status: 'lapsed' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ optedOut: false }), false);
  assert.equal(isPortalStudentGoneRecord({ optedOutAt: '' }), false);
}
console.log('ok portal opted-out/subscription');
console.log('review23Round48Boody20261221: all passed');
