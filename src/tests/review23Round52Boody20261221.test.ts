/**
 * Review23 ROUND52 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-51. Fresh probing: exclusion غير/عدا/خلا/سوى +
 * «الكل غاب باستثناء X»/«حضروا كلهم غير X»/«محدش جه إلا X»
 * inverted/NULL again; correction «جابت 9 قصدي 8» carded an
 * 8-EGP PAYMENT, «جابت تسعة لا تمانية»/«عمر لا جودي دفعت»/
 * cross-turn «لا قصدي 200/8» NULL; negated homework «الواجب
 * ما خلصش»/«ما كتبتش الواجب»/«لسه ما اتبعتش» refusal-gated,
 * «ما جابتش الفلوس» grade-denied; «جات على آخر الحصة»/
 * «خرجت في نص الحصة»/«كانت موجودة من الأول» NULL; homework
 * «بعتت الواجب»/«ناقص سؤالين»/«عملت نصه وسابت الباقي»/
 * pronoun «واجبها خلص» NULL; facts: recorded age denied
 * («عندها كام سنة» said not recorded, age=11 on file), «مين
 * اللي عليه فلوس؟» NULL, «حضرت كام حصة؟» answered today;
 * «عايزة تلغي حصة الأربع/بكرة» NULL, «هتدفع بكرة 300»
 * NULL, «حصة يوم الجمعة الجاية» NULL on a Friday; portal
 * contract-terminated/withdrawn-student/left-school/banned-
 * student/suspended-account + Arabic اترفدت/سحبت ملفها/
 * عقدها اتفسخ/حسابها اتجمد + German Vertrag beendet/Zugang
 * gesperrt + flags/stamps (bannedAt inconsistent) resurrected
 * in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round52Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', level: 'A1.2', parentPhone: '01001234567', parentName: 'أم جودي', age: 11, school: 'مدرسة النور', joinedDate: '2026-09-01' },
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
   a.homeworkDone ?? null, a.amount ?? null, a.method || null,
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
const hF = [{ role: 'user', text: 'جودي محمود عاملة ايه؟' }];
const pay = (amount: number) =>
  [['record_payment', null, null, null, null, null, null, null, amount, 'cash', null, null, null]];


// 1) Exclusion fresh words/forms: exception takes OPPOSITE value.
{
  assert.deepEqual(acts(cmd('حضروا كلهم غير جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('الكل غاب باستثناء جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('سجل حضور الكل عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حاضرين خلا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('الجميع غايب سوى جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كل الطلاب حضروا باستثناء عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش جه إلا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('ما حضرش حد غير جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('محدش غاب إلا جودي محمود')), att('l5', 's1', 'absent'));
}
console.log('ok استثناء صيغ جديدة');

// 2) Corrections: قصدي grade never a payment; word grade; student
//    prefix correction; cross-turn لا قصدي amount/grade.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 قصدي 8')), grade('exam', 8));
  assert.ok(!(cmd('جودي محمود جابت 9 قصدي 8')?.actions || [])
    .some((a: any) => /payment/.test(a.type)));
  assert.deepEqual(acts(cmd('جودي محمود جابت تسعة لا تمانية')), grade('exam', 8));
  assert.deepEqual(acts(cmd('عمر إيهاب لا جودي محمود دفعت 300')), pay(300));
  assert.deepEqual(acts(cmd('لا قصدي 200', snap,
    [{ role: 'user', text: 'جودي محمود دفعت 300' }])), pay(200));
  assert.deepEqual(acts(cmd('لا قصدي 8', snap,
    [{ role: 'user', text: 'جودي محمود جابت 9' }])), grade('exam', 8));
}
console.log('ok تصحيحات قصدي');

// 3) Negated homework/money statements are statements.
{
  assert.deepEqual(acts(cmd('جودي محمود الواجب ما خلصش')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود ما كتبتش الواجب')), hw(false));
  assert.deepEqual(acts(cmd('جودي محمود الواجب لسه ما اتبعتش')), hw(false));
  const r = cmd('جودي محمود ما جابتش الفلوس');
  assert.ok(r && !r.actions?.length && /600/.test(r.reply || '')
    && !/درجة/.test(r.reply || ''), JSON.stringify(r));
}
console.log('ok نفي واجب/فلوس');

// 4) Late/early/left fresh forms.
{
  assert.deepEqual(acts(cmd('جودي محمود جات على آخر الحصة')), att('l5', 's1', 'late'));
  assert.deepEqual(acts(cmd('جودي محمود خرجت في نص الحصة')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('جودي محمود كانت موجودة من الأول')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('عمر إيهاب كان موجود من الأول')), att('lo0', 's2', 'present'));
}
console.log('ok تأخير/خروج');

// 5) Homework fresh forms + pronoun واجبها خلص.
{
  assert.deepEqual(acts(cmd('جودي محمود بعتت الواجب')), hw(true));
  assert.deepEqual(acts(cmd('جودي محمود الواجب ناقص سؤالين')), hw('partial'));
  assert.deepEqual(acts(cmd('جودي محمود عملت نصه وسابت الباقي')), hw('partial'));
  assert.deepEqual(acts(cmd('واجبها خلص', snap, hF)), hw(true));
  assert.deepEqual(acts(cmd('واجبه خلص', snap,
    [{ role: 'user', text: 'عمر إيهاب عامل ايه؟' }])),
    [['app_command', 'update_lesson_grades', 'lo0', 's2', null, null, null, true, null, null, null, null, null]]);
}
console.log('ok واجب جديد');

// 6) Facts: recorded age answered; who-owes roster; count not today.
{
  const age = localInstantAnswer('جودي محمود عندها كام سنة؟', snap, []) || '';
  assert.ok(/11/.test(age) && !/مش مسجل/.test(age), age);
  const oldest = localInstantAnswer('مين أكبر طالب عندي؟', snap, []) || '';
  assert.ok(/جودي محمود/.test(oldest) && /11/.test(oldest)
    && /مش مسجل/.test(oldest), oldest);
  for (const q of ['مين اللي عليه فلوس؟', 'مين عليه فلوس؟']) {
    const a = localInstantAnswer(q, snap, []) || '';
    assert.ok(/جودي محمود/.test(a) && /600/.test(a), `${q} -> ${a}`);
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /600/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  const cnt = cmd('جودي محمود حضرت كام حصة؟');
  assert.ok(cnt && !cnt.actions?.length && /حضرت 1/.test(cnt.reply || ''),
    JSON.stringify(cnt));
}
console.log('ok حقائق عمر/ديون/عدد');

// 7) Cancel-by-weekday/tomorrow statement; future payment honest;
//    الجمعة الجاية on a Friday is +7, never today.
{
  const wed = cmd('جودي محمود عايزة تلغي حصة الأربع');
  assert.deepEqual((wed?.actions || []).map((a: any) => [a.type, a.lessonId]),
    [['cancel_lesson', 'lf1']], JSON.stringify(wed));
  const tom = cmd('جودي محمود عايزة تلغي حصة بكرة');
  assert.ok(tom && !tom.actions?.length && /مفيش حصة/.test(tom.reply || ''),
    JSON.stringify(tom));
  const fut = cmd('جودي محمود هتدفع بكرة 300');
  assert.ok(fut && !fut.actions?.length && /لسه ما سجلتش/.test(fut.reply || ''),
    JSON.stringify(fut));
  assert.deepEqual(acts(cmd('حصة لجودي محمود يوم الجمعة الجاية 9 الصبح')),
    [['add_lesson', null, null, null, null, null, null, null, null, null,
      '2026-12-25', '09:00', null]]);
}
console.log('ok إلغاء/دفع مستقبلي/جمعة جاية');

// 8) Portal contract-terminated/withdrawn/left-school family (4 places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'termination' }, { status: 'contract_terminated' },
    { status: 'membership_terminated' }, { status: 'membership_canceled' },
    { status: 'enrollment_canceled' }, { status: 'withdrawn_student' },
    { status: 'student_withdrawn' }, { status: 'left_school' },
    { status: 'dropout' }, { status: 'permission_revoked' },
    { status: 'banned_student' }, { status: 'suspended_account' },
    { status: 'disabled_account' }, { status: 'blocked_account' },
    { status: 'archived_student' }, { status: 'student_archived' },
    { status: 'deleted_student' }, { status: 'student_deleted' },
    { status: 'inactive_account' }, { status: 'account_inactive' },
    { status: 'اترفدت' }, { status: 'اترفد' },
    { status: 'اتفصلت من المدرسة' }, { status: 'سحبت ملفها' },
    { status: 'سابت المدرسة' }, { status: 'مشيت من المدرسة' },
    { status: 'عقدها اتفسخ' }, { status: 'عقدها انتهى' },
    { status: 'حسابها اتجمد' }, { status: 'اتجمد حسابها' },
    { status: 'رابطها اتسحب' }, { status: 'صلاحيتها اتسحبت' },
    { status: 'اتحذفت' },
    { status: 'Vertrag beendet' }, { status: 'Mitgliedschaft beendet' },
    { status: 'Konto gelöscht' }, { status: 'Zugang gesperrt' },
    { status: 'Zugang widerrufen' },
    { status: 'aus der Schule ausgetreten' }, { status: 'Schulabgang' },
    { contractTerminated: true }, { accountFrozen: true },
    { membershipTerminated: true }, { permissionRevoked: true },
    { studentWithdrawn: true }, { leftSchool: true },
    { contractTerminatedAt: '2026-12-01' },
    { accountFrozenAt: '2026-12-01' },
    { membershipTerminatedAt: '2026-12-01' },
    { permissionRevokedAt: '2026-12-01' },
    { bannedAt: '2026-12-01' },
    { studentWithdrawnAt: '2026-12-01' },
    { leftSchoolAt: '2026-12-01' },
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
  for (const extra of [{ status: 'contract_terminated' },
    { status: 'left_school' }, { accountFrozen: true },
    { status: 'سحبت ملفها' }, { bannedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ contractTerminated: false }), false);
  assert.equal(isPortalStudentGoneRecord({ bannedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal contract-terminated/withdrawn/left-school');
console.log('review23Round52Boody20261221: all passed');
