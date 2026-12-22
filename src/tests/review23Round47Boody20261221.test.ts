/**
 * Review23 ROUND47 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-46. Leads: جابت درجة / مستواها وواجبها / كام
 * طالبة. Fresh probing: «جودي محمود جابت 9 من 10» carded a
 * 9-EGP record_payment (money!), «درجتها 9 / حط لجودي درجة 9 /
 * خدت 8 في الامتحان / جابت في الإملاء 8» NULL, snapshot
 * carried no grades at all, «درجتها ايه؟» answered attendance,
 * «جابت درجة كام؟» NULL, and the parity executor wrote only
 * top-level studentPerformance scores while portal/report read
 * report.studentExamGrade/studentDictationGrade/
 * studentHomeworkGrade; «مستواها ايه؟» NULL despite level
 * A1.2, «في مجموعة ايه؟» NULL, «رقم مامة جودي ايه؟» NULL,
 * «واجبها ايه؟» NULL and «عليها واجب ايه؟» answered the
 * 600-EGP due, «خدت ايه آخر حصة؟» NULL, «عندي كام طالبة؟»
 * answered the 3-student total not the 2 girls, «مين غايب؟»
 * NULL; portal waitlisted/trial/rejected/deregistered/
 * disappeared/unreachable/moved_abroad/course_completed +
 * Arabic + flags/stamps resurrected in Boody, publish, sweep
 * and mint alike.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round47Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', level: 'A1.2', parentPhone: '01001234567' },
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
        studentDictationGrade: { s1: 8 }, studentHomeworkGrade: { s1: 10 },
        homework: 'صفحة 10', taught: 'Wohnen', studentHomeworkDone: { s1: 'yes' } } },
    { id: 'lph', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-17', time: '17:00', status: 'completed', durationMinutes: 60,
      report: { studentExamGrade: { s3: 7 } } },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s1: 'absent' } } },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60,
      report: { studentAttendance: { s2: 'present' } } },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap, h: any[] = []): any => parseLocalCommand(q, s, null, h);
const grade = (r: any) => (r?.actions || [])
  .filter((a: any) => a.type === 'app_command' && a.op === 'update_lesson_grades')
  .map((a: any) => [a.lessonId, a.studentId, a.exam ?? null, a.dictation ?? null, a.homeworkGrade ?? null]);

// 1) جابت درجة: a grade card on her latest started lesson —
// NEVER a payment; kind words route exam/dictation/homework.
{
  for (const q of ['جودي محمود جابت 9 من 10', 'جودي محمود جابت 9',
    'جودي محمود درجتها 9', 'جودي محمود خدت 9 في الامتحان',
    'جودي محمود جابت 9 في الامتحان', 'حط لجودي محمود درجة 9',
    'سجل لجودي محمود درجة 9 في الامتحان'])
    assert.deepEqual(grade(cmd(q)), [['l5', 's1', 9, null, null]], q);
  assert.deepEqual(grade(cmd('جودي محمود جابت في الإملاء 8')), [['l5', 's1', null, 8, null]]);
  assert.deepEqual(grade(cmd('جودي محمود خدت 8 في الإملاء')), [['l5', 's1', null, 8, null]]);
  assert.deepEqual(grade(cmd('جودي محمود درجة الواجب 10')), [['l5', 's1', null, null, 10]]);
  assert.deepEqual(grade(cmd('عمر إيهاب جاب 7 من 10')), [['lo0', 's2', 7, null, null]]);
  // No money action ever rides a grade statement.
  for (const q of ['جودي محمود جابت 9 من 10', 'جودي محمود درجتها 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // Bulk girls: both, never Omar.
  assert.deepEqual(grade(cmd('الطالبات جابوا 9 من 10')).sort(),
    [['l5', 's1', 9, null, null], ['lph', 's3', 9, null, null]].sort());
  // Future/question/negation never card.
  for (const q of ['جودي محمود هتجيب 9 من 10 بكرة', 'جودي محمود ما جابتش درجة النهاردة']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
  const qGrade = cmd('جودي محمود جابت درجة كام؟');
  assert.ok(!qGrade?.actions?.length && /9/.test(qGrade?.reply || ''),
    JSON.stringify(qGrade));
  // Snapshot carries grades (report maps) as truth.
  const lp1 = snap.recentLessons.find((l: any) => l.id === 'lp1');
  assert.deepEqual(lp1?.grades?.s1, { exam: 9, dictation: 8, homework: 10 },
    JSON.stringify(lp1));
  // Instant grade truth, never attendance.
  for (const q of ['جودي محمود درجتها ايه؟', 'جودي محمود جابت درجة كام؟',
    'جودي محمود آخر درجة ليها كام؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /9/.test(r) && /امتحان/.test(r) && !/حضرتها|غابت/.test(r),
      `${q} -> ${r}`);
  }
  const dict = localInstantAnswer('جودي محمود جابت كام في الإملاء؟', snap, []);
  assert.ok(dict && /8/.test(dict) && /إملاء/.test(dict), String(dict));
  const top = localInstantAnswer('مين جاب أعلى درجة؟', snap, []);
  assert.ok(top && /جودي محمود/.test(top) && /9/.test(top), String(top));
  // Executor writes the report maps portal/report actually read.
  const { executeParityAction } = await import('../utils/boodyParity');
  let saved: any = null;
  const app: any = {
    lessons: [{ id: 'l5', groupId: 'g1', report: { homework: 'صفحة 12' } }],
    updateLesson: async (_id: string, patch: any) => { saved = patch; },
  };
  await executeParityAction(
    { type: 'app_command', op: 'update_lesson_grades', lessonId: 'l5', studentId: 's1', exam: 9, dictation: 8, homeworkGrade: 10, label: 'x' },
    app, {}, [], '2026-12-18');
  assert.equal(saved?.report?.studentExamGrade?.s1, 9, JSON.stringify(saved));
  assert.equal(saved?.report?.studentDictationGrade?.s1, 8, JSON.stringify(saved));
  assert.equal(saved?.report?.studentHomeworkGrade?.s1, 10, JSON.stringify(saved));
  assert.equal(saved?.report?.homework, 'صفحة 12', JSON.stringify(saved));
}
console.log('ok جابت درجة');

// 2) Student facts: level/group/mama-phone/homework/taught,
// gendered counts, مين غايب — from recorded truth only.
{
  const lvl = localInstantAnswer('جودي محمود مستواها ايه؟', snap, []);
  assert.ok(lvl && /A1\.2/.test(lvl), String(lvl));
  const lvlNone = localInstantAnswer('عمر إيهاب مستواه ايه؟', snap, []);
  assert.ok(lvlNone && /مش مسجل|مفيش/.test(lvlNone) && /Grade 9/.test(lvlNone),
    String(lvlNone));
  for (const q of ['جودي محمود في مجموعة ايه؟', 'جودي محمود مجموعتها ايه؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /Judy Mahmoud/.test(r), `${q} -> ${r}`);
  }
  for (const q of ['رقم مامة جودي محمود ايه؟', 'رقم ماما جودي محمود كام؟',
    'رقم بابا جودي محمود ايه؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /مسجل/.test(r) && !/01001234567/.test(r), `${q} -> ${r}`);
  }
  for (const q of ['جودي محمود واجبها ايه؟', 'ايه واجب جودي محمود؟',
    'جودي محمود عليها واجب ايه؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /صفحة 10/.test(r) && !/600/.test(r), `${q} -> ${r}`);
  }
  for (const q of ['جودي محمود خدت ايه آخر حصة؟',
    'جودي محمود اتشرح ايه آخر حصة؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /Wohnen/.test(r), `${q} -> ${r}`);
  }
  for (const [q, n] of [['عندي كام طالبة؟', '2'], ['عندي كام بنت؟', '2'],
    ['عندي كام ولد؟', '1'], ['عندي كام طالب؟', '3']] as const) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && new RegExp(`\\b${n}\\b`).test(r), `${q} -> ${r}`);
  }
  const absent = localInstantAnswer('مين غايب؟', snap, []);
  assert.ok(absent && /جودي محمود/.test(absent) && !/عمر/.test(absent), String(absent));
  const present = localInstantAnswer('مين حاضر؟', snap, []);
  assert.ok(present && /عمر إيهاب/.test(present) && !/جودي محمود/.test(present),
    String(present));
}
console.log('ok حقائق الطالبة');

// 3) Portal waitlist/trial/rejected/disappeared/course-done
// family gone everywhere (Boody, publish, sweep, mint).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'waitlisted' }, { status: 'waitlist' },
    { status: 'قائمة انتظار' }, { status: 'في قائمة الانتظار' },
    { status: 'trial' }, { status: 'تجريبية' }, { status: 'في فترة تجريبية' },
    { status: 'probation' }, { status: 'pending_approval' },
    { status: 'بانتظار الموافقة' }, { status: 'not_started' },
    { status: 'لسه ما بدأتش' }, { status: 'rejected' },
    { status: 'مرفوضة' }, { status: 'denied' },
    { status: 'deregistered' }, { status: 'unregistered' },
    { status: 'no_show' }, { status: 'never_showed' },
    { status: 'ما جاتش خالص' }, { status: 'disappeared' },
    { status: 'اختفت' }, { status: 'lost_contact' },
    { status: 'انقطع الاتصال' }, { status: 'unreachable' },
    { status: 'مش بترد' }, { status: 'moved_abroad' },
    { status: 'سافرت بره' }, { status: 'relocated' },
    { status: 'changed_school' }, { status: 'انتقلت لمدرسة تانية' },
    { status: 'course_completed' }, { status: 'completed_course' },
    { status: 'خلصت الكورس' },
    { waitlisted: true }, { trial: true }, { rejected: true },
    { deregistered: true }, { disappeared: true },
    { unreachable: true }, { courseCompleted: true },
    { movedAbroad: true }, { noShow: true },
    { waitlistedAt: '2026-12-01' }, { rejectedAt: '2026-12-01' },
    { disappearedAt: '2026-12-01' }, { courseCompletedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'waitlisted' }, { status: 'trial' },
    { status: 'rejected' }, { disappeared: true },
    { status: 'course_completed' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ trial: false }), false);
  assert.equal(isPortalStudentGoneRecord({ waitlistedAt: '' }), false);
}
console.log('ok portal waitlist/trial/rejected');
console.log('review23Round47Boody20261221: all passed');
