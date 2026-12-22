/**
 * Review23 ROUND63 — Boody/portal. NEW only, deduped
 * vs rounds 1-62 (R62=46). Fresh probing: «كل الشباب
 * حضروا ما عدا X» inverted present, «وصلوا/وصلن/جه ما
 * عدا X»/«كانوا موجودين ما عدا X» NULL, «ما كانوش
 * موجودين ما عدا X» refusal, «غابوا النهارده ما عدا X»
 * inverted absent, «وصل في معاده ما عدا X»/«محدش وصل
 * متأخر غير X» NULL, «عملوا/سلموا الواجب ما عدا X»
 * NULL; «جابت 9 في الامتحان لا لا 8»/«9 غلط/غلطتي/أنا
 * غلطان/تصحيح 8» carded PAYMENT, «تسعة في الامتحان لأ
 * تمانية»/«درجتها 9 قصدي لأ 8»/«حصة بكرة تسعة لأ
 * عشرة» NULL, «دفعت 150 غلط 200» carded 150; trailing
 * استنى ثانية/لا ثانية/استوب/مش لازم/سيبها عليا/هبقى
 * أقولك/بعدين نتكلم/أجل الكلام/نأجلها/خلي الموضوع
 * لبعدين/انسى اللي قلته carded delete; هي أنجزت اللي
 * عليها/قامت بالواجب/واجبها خلصان/تمام/حلته كله/عملت
 * كل اللي عليها/خلصت كل حاجة/ما بقاش عليها واجب/جاهزة
 * بالواجب NULL (money answer), لسه ما أنجزتهوش/ما
 * أنجزتش اللي عليها/لسه عليها واجب/ما سلمتهاش refusal;
 * جابت في امتحان نص السنة/الفاينل/اختبار المفردات/
 * الجرامر/الترجمة/الحوار/التعبير/النشاط/المشروع/
 * البرزنتيشن/امتحان الألماني/الإنشاء 9 carded PAYMENT,
 * نتيجتها في الميدتيرم/درجتها في اختبار المفردات/
 * علامتها في النطق/درجتها في البحث NULL; عندها عملية/
 * بطولة/تمرين/موعد/عزومة/خطوبة/عزا الحصة الجاية NULL,
 * عنده عملية/تمرين/بطولة بكرة/هيكون مسافر بكرة NULL,
 * عنده موعد بكرة مش هيحضر refused exempt; facts آخر
 * مرة X دفعتلي/حولي فلوس/دخل حسابي فلوس من X/اتحولت
 * فلوس من X/وصلتني فلوس من X NULL; add-lesson تسعة
 * وتمانية/إلا تمانية/وستة/إلا ستة/سبعة وعشر دقايق/إلا
 * عشر دقايق NULL, اتناشر وخمسة بالليل = 12:05 (wrong);
 * portal admission-revoked/seat-withdrawn/spot-revoked/
 * class-access-suspended/kicked-from-course/barred-
 * from-class/excluded-from-group/disenrolled-from-
 * course/dropped-from-class/parent-access-disabled/
 * booking-cancelled/enrollment-suspended/guardian-
 * suspended + Arabic اتلغى قيدها/اتسحب تسجيلها/اتطردت
 * من الكلاس/مكانها اتسحب/حجزها اتشال + German
 * anmeldung_gekündigt/kurszugang_entfernt/
 * gruppenplatz_storniert/teilnehmer_entfernt
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round63Boody20261221.test.ts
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

// 1) Exception: الشباب حضروا/وصلوا/كانوا موجودين ما عدا
// = absent; ما كانوش موجودين/غابوا النهارده = present;
// وصل في معاده/محدش وصل متأخر غير = late; واجب ما عدا.
{
  assert.deepEqual(acts(cmd('كل الشباب حضروا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات وصلوا ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('جميع الطلبة وصلوا إلا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل الطالبات وصلن ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('الكل جه ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم كانوا موجودين ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما كانوش موجودين ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم غابوا النهارده ما عدا جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('الكل وصل في معاده ما عدا عمر إيهاب')), att('lo0', 's2', 'late'));
  assert.deepEqual(acts(cmd('محدش وصل متأخر غير عمر إيهاب')), att('lo0', 's2', 'late'));
  assert.deepEqual(acts(cmd('كل الولاد عملوا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات سلموا الواجب ما عدا جودي محمود')), hw('l5', 's1', false));
  // neighbors still correct
  assert.deepEqual(acts(cmd('ولا طالب غاب غير عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('ما حدش كتب الواجب غير جودي محمود')), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('كل الولاد حضروا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
}
console.log('ok استثناء الشباب حضروا/وصلوا/كانوا موجودين/وصل في معاده');

// 2) Corrections: لا لا/لأ/غلط/غلطتي/أنا غلطان/تصحيح,
// درجتها قصدي لأ, حصة تسعة لأ عشرة, دفعت غلط.
{
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 في الامتحان لا لا 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت تسعة في الامتحان لأ تمانية')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود درجتها 9 قصدي لأ 8')), grade('l5', 's1', 8));
  for (const w of ['غلط', 'غلطتي', 'أنا غلطان', 'تصحيح'])
    assert.deepEqual(acts(cmd(`جودي محمود جابت في الإملاء 9 ${w} 8`)),
      grade('l5', 's1', null, 8), w);
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة لأ عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.ok((cmd('جودي محمود دفعت 150 غلط 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  for (const q of ['جودي محمود جابت 9 في الامتحان لا لا 8',
    'جودي محمود جابت في الإملاء 9 غلط 8'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors: قصدي attendance/student correction still win
  assert.deepEqual(acts(cmd('جودي محمود غابت قصدي حضرت')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('عمر إيهاب جاب 9 قصدي جودي محمود جابت 8 في الامتحان')),
    grade('l5', 's1', 8));
}
console.log('ok تصحيح لا لا/غلط/غلطتي/تصحيح/تسعة لأ عشرة');

// 3) Trailing استنى ثانية/استوب/مش لازم/سيبها عليا...
{
  for (const q of ['امسح جودي محمود استنى ثانية', 'امسح جودي محمود لا ثانية',
    'امسح جودي محمود استوب', 'امسح جودي محمود مش لازم',
    'امسح جودي محمود سيبها عليا', 'امسح جودي محمود هبقى أقولك',
    'امسح جودي محمود بعدين نتكلم', 'امسح جودي محمود أجل الكلام',
    'امسح جودي محمود نأجلها', 'امسح جودي محمود خلي الموضوع لبعدين',
    'امسح جودي محمود انسى اللي قلته',
    'جودي محمود دفعت 150 مش لازم', 'جودي محمود دفعت 150 استوب']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  // neighbors: plain delete cards, earlier stop still cancels
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود بلاش دلوقتي');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok استنى ثانية/استوب/مش لازم/سيبها عليا يلغي');

// 4) Pronouns أنجزت اللي عليها/واجبها خلصان/تمام/حلته
// كله/لسه عليها واجب/ما سلمتهاش (never payment).
{
  for (const q of ['هي أنجزت اللي عليها', 'هي قامت بالواجب', 'واجبها خلصان',
    'واجبها تمام', 'هي تمام في الواجب', 'هي حلته كله',
    'هي عملت كل اللي عليها', 'هي خلصت كل حاجة',
    'هي ما بقاش عليها واجب', 'هي جاهزة بالواجب'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  assert.deepEqual(acts(cmd('هو أنجز اللي عليه', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('واجبه خلصان', snap, hM)), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('هو خلص كل حاجة', snap, hM)), hw('lo0', 's2', true));
  for (const q of ['هي لسه ما أنجزتهوش', 'هي ما أنجزتش اللي عليها',
    'هي لسه عليها واجب', 'هي ما سلمتهاش'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', false), q);
  assert.deepEqual(acts(cmd('هو لسه عليه واجب', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي أنجزت اللي عليها', 'هي عملت كل اللي عليها'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هو ما حلهوش', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هي خلصته كله', snap, hF)), hw('l5', 's1', true));
}
console.log('ok ضمير أنجزت اللي عليها/واجبها خلصان/لسه عليها واجب');

// 5) Grades-not-money: نص السنة/الفاينل/الميدتيرم/
// المفردات/الجرامر/الترجمة/النطق/الحوار/التعبير/النشاط/
// المشروع/البرزنتيشن/امتحان الألماني/الإنشاء/البحث.
{
  for (const kind of ['امتحان نص السنة', 'الفاينل', 'اختبار المفردات',
    'اختبار الجرامر', 'الترجمة', 'الحوار', 'التعبير', 'النشاط',
    'المشروع', 'البرزنتيشن', 'امتحان الألماني', 'الإنشاء']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود نتيجتها في الميدتيرم 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في اختبار المفردات 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في النطق 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود درجتها في البحث 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود خدت في امتحان آخر السنة 8')), grade('l5', 's1', 8));
  // neighbor
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 9')), grade('l5', 's1', 9));
}
console.log('ok امتحان نص السنة/الفاينل/الميدتيرم/المفردات/البرزنتيشن');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها عملية الحصة الجاية', hF, 'lf1'],
    ['هي عندها بطولة الحصة الجاية', hF, 'lf1'],
    ['هي عندها تمرين الحصة الجاية', hF, 'lf1'],
    ['هي عندها موعد الحصة الجاية', hF, 'lf1'],
    ['هي عندها عزومة الحصة الجاية', hF, 'lf1'],
    ['هي عندها خطوبة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عزا الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده عملية بكرة', [], 'lof'],
    ['عمر إيهاب عنده تمرين بكرة', [], 'lof'],
    ['عمر إيهاب عنده بطولة بكرة', [], 'lof'],
    ['عمر إيهاب هيكون مسافر بكرة', [], 'lof'],
    ['عمر إيهاب عنده موعد بكرة مش هيحضر', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: ظرف عائلي/مش هتقدر تيجي still exempt next
  for (const q of ['هي عندها ظرف عائلي الحصة الجاية', 'هي مش هتقدر تيجي الحصة الجاية']) {
    const rr = cmd(q, snap, hF);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', 'lf1']], q);
  }
}
console.log('ok مستقبلي عندها عملية/بطولة/تمرين/عنده موعد بكرة');

// 7) Facts: دفعتلي/حولي فلوس/دخل حسابي/اتحولت/وصلتني.
{
  for (const [q, re] of [
    ['آخر مرة جودي محمود دفعتلي امتى؟', /2026-12-15.*300|300.*2026-12-15/],
    ['آخر مرة عمر إيهاب حولي فلوس امتى؟', /2026-12-17.*200|200.*2026-12-17/],
    ['آخر مرة دخل حسابي فلوس من جودي محمود امتى؟', /2026-12-15/],
    ['آخر مرة اتحولت فلوس من عمر إيهاب امتى؟', /2026-12-17/],
    ['آخر مرة وصلتني فلوس من جودي محمود امتى؟', /2026-12-15/],
    // neighbors
    ['آخر مبلغ استلمته من جودي محمود كام؟', /300/],
    ['آخر دفعة من جودي محمود كانت امتى وبكام؟', /2026-12-15/],
  ] as const) {
    const ans = (cmd(q)?.reply || '') + (localInstantAnswer(q, snap, []) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر مرة دفعتلي/حولي فلوس/دخل حسابي/وصلتني فلوس');

// 8) Add-lesson وتمانية/وستة/وعشر دقايق/اتناشر وخمسة.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وتمانية بالليل', '21:08'],
    ['حصة لجودي محمود بكرة تسعة إلا تمانية بالليل', '20:52'],
    ['حصة لجودي محمود بكرة تسعة وستة بالليل', '21:06'],
    ['حصة لجودي محمود بكرة تسعة إلا ستة بالليل', '20:54'],
    ['حصة لجودي محمود بكرة سبعة وعشر دقايق المغرب', '19:10'],
    ['حصة لجودي محمود بكرة تسعة إلا عشر دقايق بالليل', '20:50'],
    ['حصة لجودي محمود بكرة اتناشر وخمسة بالليل', '00:05'],
    ['حصة لجودي محمود بكرة اتناشر إلا خمسة بالليل', '23:55'],
    // neighbors
    ['حصة لجودي محمود بكرة حداشر إلا خمسة بالليل', '22:55'],
    ['حصة لجودي محمود بكرة تسعة وخمسة وتلاتين بالليل', '21:35'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وتمانية/وستة/وعشر دقايق/اتناشر وخمسة بالليل');

// 9) Portal admission-revoked/seat-withdrawn/spot-revoked/
// class-access-suspended/kicked-from-course family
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
    { status: 'admission_revoked' }, { status: 'admission_cancelled' },
    { status: 'seat_withdrawn' }, { status: 'place_withdrawn' },
    { status: 'spot_revoked' }, { status: 'spot_withdrawn' },
    { status: 'class_access_suspended' }, { status: 'lesson_access_suspended' },
    { status: 'group_access_suspended' }, { status: 'kicked_from_course' },
    { status: 'kicked_from_class' }, { status: 'barred_from_class' },
    { status: 'barred_from_course' }, { status: 'barred_from_group' },
    { status: 'excluded_from_class' }, { status: 'excluded_from_group' },
    { status: 'excluded_from_course' }, { status: 'disenrolled_from_course' },
    { status: 'dropped_from_class' }, { status: 'dropped_from_group' },
    { status: 'parent_access_disabled' }, { status: 'guardian_access_disabled' },
    { status: 'student_suspended_from_course' }, { status: 'class_dropped' },
    { status: 'booking_cancelled' }, { status: 'seat_terminated' },
    { status: 'enrollment_suspended' }, { status: 'registration_suspended' },
    { status: 'guardian_suspended' }, { status: 'family_suspended' },
    { status: 'اتلغى قيدها' }, { status: 'اتسحب تسجيلها' },
    { status: 'اتطردت من الكلاس' }, { status: 'اتمنعت من الكلاس' },
    { status: 'مكانها اتسحب' }, { status: 'حجزها اتشال' },
    { status: 'اتحظرت من المجموعة' },
    { status: 'anmeldung_gekündigt' }, { status: 'kurszugang_entfernt' },
    { status: 'gruppenplatz_storniert' }, { status: 'teilnehmer_entfernt' },
    { status: 'teilnehmerin_entfernt' }, { status: 'aus_der_klasse_entfernt' },
    { status: 'klassenplatz_storniert' },
    { admissionRevoked: true }, { admissionCancelled: true },
    { seatWithdrawn: true }, { placeWithdrawn: true },
    { spotRevoked: true }, { spotWithdrawn: true },
    { classAccessSuspended: true }, { lessonAccessSuspended: true },
    { groupAccessSuspended: true }, { kickedFromCourse: true },
    { kickedFromClass: true }, { barredFromClass: true },
    { barredFromCourse: true }, { barredFromGroup: true },
    { excludedFromClass: true }, { excludedFromGroup: true },
    { excludedFromCourse: true }, { disenrolledFromCourse: true },
    { droppedFromClass: true }, { droppedFromGroup: true },
    { parentAccessDisabled: true }, { guardianAccessDisabled: true },
    { studentSuspendedFromCourse: true }, { classDropped: true },
    { bookingCancelled: true }, { seatTerminated: true },
    { enrollmentSuspended: true }, { registrationSuspended: true },
    { guardianSuspended: true }, { familySuspended: true },
    { admissionRevokedAt: '2026-12-01' },
    { seatWithdrawnAt: '2026-12-01' },
    { spotRevokedAt: '2026-12-01' },
    { classAccessSuspendedAt: '2026-12-01' },
    { kickedFromCourseAt: '2026-12-01' },
    { barredFromClassAt: '2026-12-01' },
    { excludedFromGroupAt: '2026-12-01' },
    { disenrolledFromCourseAt: '2026-12-01' },
    { droppedFromClassAt: '2026-12-01' },
    { parentAccessDisabledAt: '2026-12-01' },
    { bookingCancelledAt: '2026-12-01' },
    { enrollmentSuspendedAt: '2026-12-01' },
    { guardianSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'admission_revoked' },
    { status: 'اتلغى قيدها' }, { seatWithdrawn: true },
    { status: 'anmeldung_gekündigt' }, { classAccessSuspendedAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ seatWithdrawn: false }), false);
  assert.equal(isPortalStudentGoneRecord({ seatWithdrawnAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal admission-revoked/seat-withdrawn/kicked-from-course');
console.log('review23Round63Boody20261221: all passed');
