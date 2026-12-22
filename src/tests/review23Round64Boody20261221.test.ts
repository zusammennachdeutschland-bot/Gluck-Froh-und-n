/**
 * Review23 ROUND64 — Boody/portal. NEW only, deduped
 * vs rounds 1-63 (R63=46). Fresh probing: «كل الطلبة
 * دخلوا الحصة ما عدا X»/«الكل قعد ما عدا X»/«كل البنات
 * كتبن الواجب ما عدا X» NULL; «جابت 9 في الامتحان لا 8
 * بس» PAYMENT 9, «جابت في الإملاء تمانية مش تسعة»/
 * «درجتها تمانية مش تسعة»/«حصة بكرة عشرة مش تسعة» NULL,
 * «جابت 9 أقصد 8»/«في الامتحان 9 أعني 8»/«9 في الامتحان
 * استنى 8» PAYMENT, «تسعة في الامتحان يعني تمانية» NULL;
 * trailing مش دلوقتي خالص/سيب الموضوع ده/انسى خالص/رجع
 * كلامي carded delete; هي أدت الواجب NULL, كملت/سلمت
 * اللي عليها money answer, لسه ما كملتش اللي عليها/ما
 * أدتش الواجب refusal, ناقصها الواجب/لسه ناقصها حاجة
 * NULL, هو كمل اللي عليه money, لسه ناقصه الواجب/واجبه
 * ناقص NULL; جابت في المحادثة/السبلينج/الفوكاب/الليسننج/
 * الريدنج/الاختبار الشهري/الأداء 9 PAYMENT, درجتها في
 * الكتابة/علامتها في القراءة NULL; عندها سفرية/رحلة/
 * ماتش/تدريب/تحاليل/أشعة/عملية جراحية/فرح أختها الحصة
 * الجاية NULL (رحلة asked reschedule), عنده تدريب بكرة/
 * هيكون عنده امتحان بكرة NULL; آخر مرة استلمت كاش من X/
 * X بعتتلي فلوس/X حولي/آخر قبض من X NULL; حصة تسعة
 * وتسعة/إلا تسعة/واتنين/إلا اتنين/إلا تلاتة/وأربعة/إلا
 * أربعة NULL, اتناشر وربع بالليل = 12:15 (wrong);
 * portal course_banned/class_banned/group_banned/
 * login_suspended/course_blocked/class_blocked/
 * group_blocked + Arabic اتشالت من القايمة/اتحذفت من
 * الكورس/اتمنعت من الحضور/اتوقف اشتراكها/اتحظرت من
 * الحضور + German teilnahme_storniert/zugang_entfernt/
 * teilnahme_gekündigt/kurszugang_gesperrt resurrected in
 * all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round64Boody20261221.test.ts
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

// 1) Exception: دخلوا الحصة/قعد ما عدا = absent;
// كتبن الواجب ما عدا = homework not done.
{
  assert.deepEqual(acts(cmd('كل الطلبة دخلوا الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات دخلن الحصة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('الكل قعد ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم قعدوا إلا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات كتبن الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل الطالبات حلن الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل البنات سلمن الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  // neighbors still correct
  assert.deepEqual(acts(cmd('محدش غاب النهارده غير عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم اتأخروا ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما عملوش الواجب ما عدا جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('الكل غايب إلا جودي محمود')), att('l5', 's1', 'present'));
}
console.log('ok استثناء دخلوا الحصة/قعد/كتبن الواجب ما عدا');

// 2) Corrections: لا 8 بس / تمانية مش تسعة (first wins)
// / أقصد / أعني / استنى / يعني / عشرة مش تسعة.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان لا 8 بس')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء تمانية مش تسعة')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 8 مش 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها تمانية مش تسعة')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الإملاء تمانية مش تسعة')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 أقصد 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9 أعني 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان استنى 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت تسعة في الامتحان يعني تمانية')),
    grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة عشرة مش تسعة بالليل')),
    add('2026-12-19', '22:00'));
  for (const q of ['جودي محمود جابت 9 في الامتحان لا 8 بس',
    'جودي محمود جابت 9 أقصد 8', 'جودي محمود جابت في الإملاء تمانية مش تسعة'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbor: دفعت 200 مش 150 already cards 200
  assert.ok((cmd('جودي محمود دفعت 200 مش 150')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
}
console.log('ok تصحيح لا بس/مش/أقصد/أعني/استنى/يعني');

// 3) Trailing مش دلوقتي خالص/سيب الموضوع ده/انسى خالص/
// رجع كلامي cancels delete + payment.
{
  for (const q of ['امسح جودي محمود مش دلوقتي خالص',
    'امسح جودي محمود سيب الموضوع ده', 'امسح جودي محمود سيب الموضوع دا',
    'امسح جودي محمود انسى خالص', 'امسح جودي محمود رجع كلامي',
    'امسح جودي محمود رجعت في كلامي',
    'جودي محمود دفعت 150 مش دلوقتي خالص',
    'جودي محمود دفعت 150 انسى خالص']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  // neighbors: plain delete cards, earlier stop still cancels
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود بلاش خالص');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok مش دلوقتي خالص/سيب الموضوع ده/انسى خالص/رجع كلامي');

// 4) Pronouns أدت/كملت اللي عليها/ناقصها الواجب
// (never payment).
{
  for (const q of ['هي أدت الواجب', 'هي كملت اللي عليها', 'هي سلمت اللي عليها'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو أدى الواجب', 'هو كمل اللي عليه', 'هو سلم اللي عليه'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  for (const q of ['هي لسه ما كملتش اللي عليها', 'هي ما أدتش الواجب',
    'هي ناقصها الواجب', 'هي لسه ناقصها حاجة في الواجب',
    'هي لسه ناقصها الواجب'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', false), q);
  for (const q of ['هو لسه ناقصه الواجب', 'هو ما أداش الواجب',
    'هو لسه ما كملش اللي عليه', 'هو ناقصه الواجب', 'واجبه ناقص'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', false), q);
  for (const q of ['هي كملت اللي عليها', 'هي سلمت اللي عليها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('واجبها جاهز', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها ناقص', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('واجبه جاهز', snap, hM)), hw('lo0', 's2', true));
}
console.log('ok ضمير أدت/كملت اللي عليها/ناقصها الواجب');

// 5) Grades-not-money: المحادثة/السبلينج/الفوكاب/
// الليسننج/الريدنج/الاختبار الشهري/الأداء + درجتها في
// الكتابة/علامتها في القراءة.
{
  for (const kind of ['المحادثة', 'الفوكاب', 'الليسننج', 'الريدنج',
    'الاختبار الشهري', 'الأداء']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  // spelling is dictation, like الإملاء
  assert.deepEqual(acts(cmd('جودي محمود جابت في السبلينج 9')),
    grade('l5', 's1', null, 9));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الكتابة 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في القراءة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود نتيجتها في الاستماع 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في الكتابة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في امتحان الشهر 9')), grade('l5', 's1', 9));
}
console.log('ok المحادثة/السبلينج/الفوكاب/الاختبار الشهري/الأداء');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها سفرية الحصة الجاية', hF, 'lf1'],
    ['هي عندها رحلة الحصة الجاية', hF, 'lf1'],
    ['هي عندها ماتش الحصة الجاية', hF, 'lf1'],
    ['هي عندها تدريب الحصة الجاية', hF, 'lf1'],
    ['هي عندها تحاليل الحصة الجاية', hF, 'lf1'],
    ['هي عندها أشعة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عملية جراحية الحصة الجاية', hF, 'lf1'],
    ['هي عندها فرح أختها الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده تدريب بكرة', [], 'lof'],
    ['عمر إيهاب هيكون عنده امتحان بكرة', [], 'lof'],
    ['هو عنده تدريب بكرة', hM, 'lof'],
    ['هو عنده امتحان بكرة', hM, 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: كشف الجاية/ماتش بكرة still exempt
  for (const [q, h, lesson] of [
    ['هي عندها كشف الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده ماتش بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي سفرية/رحلة/ماتش/تدريب/تحاليل/أشعة');

// 7) Facts: استلمت كاش/بعتتلي فلوس/حولي/آخر قبض.
{
  for (const [q, re] of [
    ['آخر مرة استلمت كاش من عمر إيهاب امتى؟', /2026-12-17.*200|200.*2026-12-17/],
    ['آخر مرة جودي محمود بعتتلي فلوس امتى؟', /2026-12-15.*300|300.*2026-12-15/],
    ['آخر مرة عمر إيهاب بعتلي فلوس امتى؟', /2026-12-17/],
    ['آخر مرة عمر إيهاب حولي امتى؟', /2026-12-17/],
    ['آخر مرة جودي محمود حولتلي امتى؟', /2026-12-15/],
    ['آخر قبض من عمر إيهاب كان امتى؟', /2026-12-17.*200|200.*2026-12-17/],
    // neighbors
    ['آخر مرة قبضت من جودي محمود امتى؟', /2026-12-15/],
    ['آخر تحويل من جودي محمود كان بكام؟', /300/],
  ] as const) {
    const ans = (cmd(q)?.reply || '') + (localInstantAnswer(q, snap, []) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مرة استلمت كاش/بعتتلي فلوس/حولي/آخر قبض');

// 8) Add-lesson وتسعة/واتنين/وأربعة/ودقيقة/اتناشر وربع.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وتسعة بالليل', '21:09'],
    ['حصة لجودي محمود بكرة تسعة إلا تسعة بالليل', '20:51'],
    ['حصة لجودي محمود بكرة تسعة واتنين بالليل', '21:02'],
    ['حصة لجودي محمود بكرة تسعة إلا اتنين بالليل', '20:58'],
    ['حصة لجودي محمود بكرة تسعة إلا تلاتة بالليل', '20:57'],
    ['حصة لجودي محمود بكرة تسعة وأربعة بالليل', '21:04'],
    ['حصة لجودي محمود بكرة تسعة إلا أربعة بالليل', '20:56'],
    ['حصة لجودي محمود بكرة تسعة ودقيقة بالليل', '21:01'],
    ['حصة لجودي محمود بكرة اتناشر وربع بالليل', '00:15'],
    ['حصة لجودي محمود بكرة اتناشر ونص بالليل', '00:30'],
    ['حصة لجودي محمود بكرة واحدة وربع بالليل', '01:15'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وتلاتة بالليل', '21:03'],
    ['حصة لجودي محمود بكرة اتناشر إلا ربع بالليل', '23:45'],
    ['حصة لجودي محمود بكرة تسعة وعشرة دقايق بالليل', '21:10'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وتسعة/واتنين/وأربعة/اتناشر وربع بالليل');

// 9) Portal course-banned/class-banned/login-suspended/
// course-blocked family (all four places).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'course_banned' }, { status: 'class_banned' },
    { status: 'group_banned' }, { status: 'login_suspended' },
    { status: 'course_blocked' }, { status: 'class_blocked' },
    { status: 'group_blocked' },
    { status: 'اتشالت من القايمة' }, { status: 'اتشالت من القائمة' },
    { status: 'اتحذفت من الكورس' }, { status: 'اتمنعت من الحضور' },
    { status: 'اتوقف اشتراكها' }, { status: 'اتحظرت من الحضور' },
    { status: 'teilnahme_storniert' }, { status: 'zugang_entfernt' },
    { status: 'teilnahme_gekündigt' }, { status: 'kurszugang_gesperrt' },
    { courseBanned: true }, { classBanned: true },
    { groupBanned: true }, { loginSuspended: true },
    { courseBlocked: true }, { classBlocked: true },
    { groupBlocked: true },
    { courseBannedAt: '2026-12-01' },
    { classBannedAt: '2026-12-01' },
    { loginSuspendedAt: '2026-12-01' },
    { courseBlockedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'course_banned' },
    { status: 'اتشالت من القايمة' }, { courseBanned: true },
    { status: 'teilnahme_storniert' }, { loginSuspendedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ courseBanned: false }), false);
  assert.equal(isPortalStudentGoneRecord({ courseBannedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal course-banned/class-banned/login-suspended');
console.log('review23Round64Boody20261221: all passed');
