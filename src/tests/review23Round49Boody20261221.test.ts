/**
 * Review23 ROUND49 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-48. Fresh probing: «جابت عشرة على عشرة» carded
 * a 10-EGP payment, «تسعة على عشرة» 10, «9 على 10» 9,
 * «خدت 8 على 10 في الإملاء»/«درجتها في الإملاء تمانية»/
 * «في الإملاء جابت تمانية»/«امتحانها تسعة» NULL; «ما حلتش
 * ولا سؤال»/«هي ما عملتش الواجب» negation-refused, «عملت
 * الواجب ناقص سؤال»/«نسيت الواجب في البيت»/«الواجب اتعمل»
 * NULL/wrong; «الكل حاضر ما عدا جودي» marked JUDY PRESENT
 * and «غايبين كلهم إلا جودي» marked her ABSENT (inverted!),
 * «ما دخلتش الزوم» refused; «جابت 9 من 10 ودفعت 300» carded
 * payment 9 only, reverse lost the grade, «عملت الواجب وجابت
 * 9» payment 9; corrections «عمر دفع لا قصدي جودي» NULL,
 * «اعملها غايبة لا حاضرة» asked, «حصة بكرة لا بعد بكرة»/
 * «الساعة 9 لا 10» NULL, «حصة إضافية» NULL; «دفعت مقدم
 * حصتين» asked the count she just gave, amount+count still
 * asked; «سجلها حاضرة في حصة الأربع اللي فاتت» marked
 * TODAY; facts آخر حصة answered NEXT, أول حصة answered
 * next, بدأت معايا/متوسط درجاتها/مين غاب أكتر NULL or
 * attendance-hijacked, joinedDate never rode the snapshot;
 * «باقي عليها 100» answered 600 due, «هتدفع بكرة» answered
 * due, «دفعت امبارح ودفعت النهاردة» silently today-only;
 * portal disenrolled/kicked_out/blacklisted/graduate/
 * course_done/no_longer_enrolled/access_revoked + Arabic/
 * German verbs + flags/stamps resurrected everywhere.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round49Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', level: 'A1.2', parentPhone: '01001234567', school: 'مدرسة النور', joinedDate: '2026-09-01' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321', joinedDate: '2026-10-01' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6', parentPhone: '01001112222', joinedDate: '2026-09-15' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }, { day: 'Wednesday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'lp0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-09', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' }, studentExamGrade: { s1: 7 }, homework: 'صفحة 5', studentHomeworkDone: { s1: 'no' } } },
    { id: 'lp1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '20:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s1: 'present' }, studentExamGrade: { s1: 9 }, studentDictationGrade: { s1: 8 },
        homework: 'صفحة 10', taught: 'Wohnen', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'lph', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-17', time: '17:00', status: 'completed', durationMinutes: 60,
      report: { studentAttendance: { s3: 'present' }, studentExamGrade: { s3: 7 } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' } } },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s2: 'late' }, studentHomeworkDone: { s2: 'no' } } },
    { id: 'lf3', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lf2', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
    { id: 'lof', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p0', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 600, status: 'paid', paidDate: '2026-11-20' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 200, amountPaid: 200, status: 'paid', paidDate: '2026-12-17' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap, h: any[] = []): any => parseLocalCommand(q, s, null, h);
const acts = (r: any) => (r?.actions || []).map((a: any) =>
  [a.type, a.op || null, a.lessonId || null, a.studentId || null,
   a.exam ?? null, a.dictation ?? null, a.homeworkGrade ?? null,
   a.homeworkDone ?? null, a.amount ?? null, a.lessons ?? null,
   a.date || null, a.time || null,
   a.attendance ? JSON.stringify(a.attendance) : null]);
const grade = (kind: string, val: number, lesson = 'l5', stu = 's1') =>
  [['app_command', 'update_lesson_grades', lesson, stu,
    kind === 'exam' ? val : null, kind === 'dictation' ? val : null,
    kind === 'homeworkGrade' ? val : null, null, null, null, null, null, null]];
const hw = (done: any) =>
  [['app_command', 'update_lesson_grades', 'l5', 's1', null, null, null, done, null, null, null, null, null]];
const att = (lesson: string, stu: string, v: string) =>
  [['save_lesson_report', null, lesson, null, null, null, null, null, null, null, null, null,
    JSON.stringify({ [stu]: v })]];

// 1) على-grades + word kind grades: grade card, NEVER money.
{
  for (const q of ['جودي محمود جابت عشرة على عشرة', 'جودي محمود جابت 10 على 10'])
    assert.deepEqual(acts(cmd(q)), grade('exam', 10), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت تسعة على عشرة')), grade('exam', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 على 10')), grade('exam', 9));
  assert.deepEqual(acts(cmd('جودي محمود خدت 8 على 10 في الإملاء')), grade('dictation', 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الإملاء تمانية')), grade('dictation', 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الامتحان تسعة')), grade('exam', 9));
  assert.deepEqual(acts(cmd('جودي محمود في الإملاء جابت تمانية')), grade('dictation', 8));
  assert.deepEqual(acts(cmd('جودي محمود امتحانها تسعة')), grade('exam', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت 10 من 10 في الواجب')), grade('homeworkGrade', 10));
  for (const q of ['جودي محمود جابت عشرة على عشرة', 'جودي محمود جابت 9 على 10'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // Impossible grade asks, never cards.
  const bad = cmd('جودي محمود جابت 12 على 10');
  assert.ok(bad && !bad.actions?.length, JSON.stringify(bad));
}
console.log('ok درجات على');

// 2) Homework fresh forms + pronoun negation.
{
  assert.deepEqual(acts(cmd('جودي محمود ما حلتش ولا سؤال')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود نسيت الواجب في البيت')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب ناقص سؤال')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب بس نصه غلط')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود الواجب اتعمل')), hw(true));
  const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];
  assert.deepEqual(acts(cmd('هي ما عملتش الواجب', snap, hF)), hw(false));
  assert.deepEqual(acts(cmd('هي ما حلتش الواجب', snap, hF)), hw(false));
}
console.log('ok واجب جديد');

// 3) Exclusion attendance was INVERTED; zoom no-show = absent.
{
  for (const q of ['الكل حاضر ما عدا جودي محمود',
    'كل الطالبات حاضرين ما عدا جودي محمود',
    'حاضرين كلهم إلا جودي محمود'])
    assert.deepEqual(acts(cmd(q)), att('l5', 's1', 'absent'), q);
  for (const q of ['الكل غايب ما عدا عمر إيهاب',
    'غايبين كلهم إلا عمر إيهاب'])
    assert.deepEqual(acts(cmd(q)), att('lo0', 's2', 'present'), q);
  assert.deepEqual(acts(cmd('جودي محمود ما دخلتش الزوم')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('عمر إيهاب ما دخلش الزوم')), att('lo0', 's2', 'absent'));
}
console.log('ok استثناء حضور');

// 4) Mixed grade+payment / homework+grade: both cards, no 9 EGP.
{
  const pay = ['record_payment', null, null, null, null, null, null, null, 300, null, null, null, null];
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 من 10 ودفعت 300')),
    [...grade('exam', 9), pay]);
  assert.deepEqual(acts(cmd('جودي محمود دفعت 300 وجابت 9 من 10')),
    [pay, ...grade('exam', 9)]);
  assert.deepEqual(acts(cmd('جودي محمود عملت الواجب وجابت 9 من 10')),
    [...hw(true), ...grade('exam', 9)]);
  // Omar has no due: grade still cards, payment part named, no 7 EGP.
  const omar = cmd('عمر إيهاب جاب 7 من 10 ودفع 200');
  assert.deepEqual(acts(omar), grade('exam', 7, 'lo0', 's2'));
  assert.ok(/200|مستحق/.test(omar.reply || ''), omar.reply);
}
console.log('ok مخلوط درجة وفلوس');

// 5) Corrections: payer / attendance / add-lesson day+time.
{
  assert.equal(cmd('عمر إيهاب دفع 200 لا قصدي جودي محمود')?.actions?.[0]?.amount, 200);
  assert.deepEqual(acts(cmd('اعمل جودي محمود غايبة لا حاضرة')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('اعمل جودي محمود حاضرة لا غايبة')), att('l5', 's1', 'absent'));
  const add = (date: string, time: string) =>
    [['add_lesson', null, null, null, null, null, null, null, null, null, date, time, null]];
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة لا بعد بكرة الساعة 9')),
    add('2026-12-20', '09:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة الساعة 9 لا 10')),
    add('2026-12-19', '10:00'));
  assert.deepEqual(acts(cmd('حصة إضافية لجودي محمود بكرة الساعة 9')),
    add('2026-12-19', '09:00'));
  assert.deepEqual(acts(cmd('زود حصة لجودي محمود بكرة الساعة 9')),
    add('2026-12-19', '09:00'));
}
console.log('ok تصحيحات جديدة');

// 6) Advance payment: حصتين is a count; amount+count cards.
{
  const askAmt = cmd('جودي محمود دفعت مقدم حصتين');
  assert.ok(askAmt && !askAmt.actions?.length
    && /حصتين|2/.test(askAmt.reply || '') && /كام|مبلغ/.test(askAmt.reply || ''),
    JSON.stringify(askAmt));
  for (const q of ['جودي محمود دفعت 300 مقدم عن حصتين',
    'جودي محمود دفعت مقدم 300 عن حصتين'])
    assert.deepEqual(acts(cmd(q)),
      [['advance_payment', null, null, 's1', null, null, null, null, 300, 2, null, null, null]], q);
}
console.log('ok مقدم');

// 7) Past-weekday attendance targets that lesson, not today.
{
  assert.deepEqual(acts(cmd('سجل جودي محمود حاضرة في حصة الأربع اللي فاتت')),
    att('lp1', 's1', 'present'));
  assert.deepEqual(acts(cmd('سجل جودي محمود غايبة في حصة الأربع اللي فاتت')),
    att('lp1', 's1', 'absent'));
}
console.log('ok حصة فاتت');

// 8) Facts: last/first/joined/average/most-absent/most-paid/email.
{
  const last = localInstantAnswer('جودي محمود آخر حصة ليها امتى؟', snap, []);
  assert.ok(last && /2026-12-18/.test(last) && !/2026-12-23/.test(last), String(last));
  const first = localInstantAnswer('جودي محمود أول حصة ليها كانت امتى؟', snap, []);
  assert.ok(first && /2026-12-09/.test(first), String(first));
  for (const q of ['جودي محمود بدأت معايا امتى؟', 'جودي محمود بقالها قد ايه معايا؟']) {
    const a = localInstantAnswer(q, snap, []);
    assert.ok(a && /2026-09-01/.test(a), `${q} -> ${a}`);
  }
  const avg = localInstantAnswer('جودي محمود متوسط درجاتها كام؟', snap, []);
  assert.ok(avg && /8/.test(avg), String(avg)); // exam 7+9 avg 8
  const sum = localInstantAnswer('جودي محمود مجموع درجاتها كام؟', snap, []);
  assert.ok(sum && /16/.test(sum), String(sum));
  const how = localInstantAnswer('جودي محمود درجاتها عاملة ايه؟', snap, []);
  assert.ok(how && /9/.test(how) && !/غائب/.test(how), String(how));
  const mostAbsent = localInstantAnswer('مين غاب أكتر؟', snap, []);
  assert.ok(mostAbsent && /جودي محمود/.test(mostAbsent) && /2/.test(mostAbsent),
    String(mostAbsent));
  const mostPaid = localInstantAnswer('مين دفع أكتر؟', snap, []);
  assert.ok(mostPaid && /جودي محمود/.test(mostPaid) && /600/.test(mostPaid),
    String(mostPaid));
  const email = localInstantAnswer('جودي محمود ايميل مامتها ايه؟', snap, []);
  assert.ok(email && /مش مسجل|مفيش/.test(email), String(email));
  // Cmd path must not hijack these into today's attendance.
  for (const q of ['جودي محمود متوسط درجاتها كام؟', 'جودي محمود درجاتها عاملة ايه؟',
    'جودي محمود آخر حصة ليها امتى؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && !/حضورها متسجل النهاردة/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok حقائق جديدة');

// 9) Money statements: said-remaining / future promise / mixed dates.
{
  const rem = cmd('جودي محمود باقي عليها 100');
  assert.ok(rem && !rem.actions?.length && /100/.test(rem.reply || '')
    && /600/.test(rem.reply || ''), JSON.stringify(rem));
  const fut = cmd('جودي محمود هتدفع 300 بكرة');
  assert.ok(fut && !fut.actions?.length && /300/.test(fut.reply || '')
    && /لسه|ما سجلتش|مش هسجل/.test(fut.reply || ''), JSON.stringify(fut));
  const mixed = cmd('جودي محمود دفعت 300 امبارح ودفعت 300 النهاردة');
  assert.equal(mixed?.actions?.length, 1, JSON.stringify(mixed));
  assert.equal(mixed.actions[0].amount, 300);
  assert.ok(/امبارح/.test(mixed.reply || ''), mixed.reply);
}
console.log('ok فلوس كلام');

// 10) Portal disenrolled/kicked/graduate family gone everywhere.
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'disenrolled' }, { status: 'dis_enrolled' },
    { status: 'graduate' }, { status: 'course_done' },
    { status: 'done_with_course' }, { status: 'no_longer_enrolled' },
    { status: 'not_enrolled' }, { status: 'unenrollment' },
    { status: 'dropped_course' }, { status: 'left_course' },
    { status: 'left_group' }, { status: 'removed_from_group' },
    { status: 'kicked_out' }, { status: 'kicked' },
    { status: 'barred' }, { status: 'blacklisted' },
    { status: 'denied_access' }, { status: 'access_revoked' },
    { status: 'portal_revoked' }, { status: 'link_revoked' },
    { status: 'expulsion' }, { status: 'suspension' },
    { status: 'withdrawal' }, { status: 'اتسحبت' },
    { status: 'انسحبت' }, { status: 'انسحب' },
    { status: 'خرجت من الكورس' }, { status: 'سابت الكورس' },
    { status: 'سابت المجموعة' }, { status: 'مشيت من الكورس' },
    { status: 'اتشالت' }, { status: 'اتشالت من المجموعة' },
    { status: 'ممنوعة' }, { status: 'محظورة من البوابة' },
    { status: 'رابطها اتلغى' }, { status: 'ما جددتش' },
    { status: 'لم تجدد' }, { status: 'abgemeldet' },
    { status: 'gekündigt' }, { status: 'ausgetreten' },
    { status: 'inaktiv' }, { status: 'gesperrt' },
    { status: 'storniert' }, { status: 'ausgeschieden' },
    { status: 'abgebrochen' },
    { disenrolled: true }, { kickedOut: true },
    { blacklisted: true }, { barred: true },
    { noLongerEnrolled: true }, { notEnrolled: true },
    { graduate: true }, { courseDone: true },
    { leftCourse: true }, { removedFromGroup: true },
    { isRevoked: true },
    { disenrolledAt: '2026-12-01' }, { kickedOutAt: '2026-12-01' },
    { blacklistedAt: '2026-12-01' }, { leftCourseAt: '2026-12-01' },
    { removedFromGroupAt: '2026-12-01' },
    { accessRevokedAt: '2026-12-01' }, { portalRevokedAt: '2026-12-01' },
    { linkRevokedAt: '2026-12-01' }, { tokenRevokedAt: '2026-12-01' },
    { courseDoneAt: '2026-12-01' }, { barredAt: '2026-12-01' },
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
  for (const extra of [{ status: 'disenrolled' }, { status: 'kicked_out' },
    { status: 'graduate' }, { disenrolled: true },
    { status: 'access_revoked' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ disenrolled: false }), false);
  assert.equal(isPortalStudentGoneRecord({ disenrolledAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal disenrolled/kicked/graduate');
console.log('review23Round49Boody20261221: all passed');
