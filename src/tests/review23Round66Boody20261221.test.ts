/**
 * Review23 ROUND66 — Boody/portal. NEW only, deduped
 * vs rounds 1-65 (R65=46). Fresh probing: «فتحوا الكاميرا/
 * دخلوا الميتنج/ذاكروا/حفظوا الكلمات ما عدا X» NULL,
 * «ما حضروش/ما فتحوش الكاميرا ما عدا X» refusal, «محدش
 * جاوب/شارك/ذاكر غير X» NULL, «كتبوا/سلموا الهومورك ما
 * عدا X» NULL; «جابت 9 الصحيح/اوبس/سوري/معلش/خليها/
 * احسبها 8» PAYMENT, «درجتها 9 الصحيح 8»/«تمانية بدل
 * تسعة» NULL, «8 بدل 9» PAYMENT, «حصة تسعة الصحيح/بدل
 * عشرة» NULL, «دفعت 150 الصحيح 200» carded 150; trailing
 * وقف هنا/كفاية بقى/خلينا نقف/نقف هنا/انساها/اوقف/وقف
 * التنفيذ/الغي الكلام/إلغي اللي قولته carded delete+
 * payment; هي ذاكرت/واجبها مكتوب/محلول/خالص NULL, لسه ما
 * حلتهوش/ما ذاكرتش refusal, واجبه مكتوب/محلول/خالص NULL;
 * جابت في الإلقاء/الديالوج/التيكست/النص/الفهم/الاستيعاب/
 * التحليل/التطبيق/التدريبات/التمارين/الامتحان القصير/
 * المشاركة/السلوك/الواجب المنزلي 9 PAYMENT, درجتها في
 * الإلقاء/علامتها في الديالوج/نتيجتها في الفهم NULL;
 * عندها حفلة/مسرحية/رحلة مدرسية/تمرين سباحة/معسكر/
 * طيارة/عملية لوز/خلع ضرس/تقويم/عزاء الحصة الجاية NULL
 * (رحلة مدرسية asked reschedule), مش هتعرف تيجي الحصة
 * الجاية/بكرة NULL, عنده حفلة/معسكر بكرة NULL; آخر فلوس
 * وصلتني من X/آخر حوالة من X/استلمت من X آخر مرة/
 * استلمت منها آخر مرة/آخر حوالة منه NULL; حصة تسعة
 * وتلتاشر/إلا تلتاشر/واربعتاشر/إلا اربعتاشر/وخمستاشر/
 * وعشرين دقيقة NULL, واحدة وخمسة/وسبعة بالليل = 13:05/
 * 13:07 (wrong); portal portal_banned/portal_expired/
 * portal_deleted/portal_access_suspended/
 * portal_access_expired/parent_portal_suspended/
 * family_access_revoked + Arabic اتوقف رابط البوابة/
 * اتلغى رابط البوابة/اتحظر رابطها/بوابتها اتقفلت/
 * بوابتها اتلغت/رابط ولي الأمر اتلغى + German
 * portalzugang_entfernt/elternzugang_gesperrt/
 * elternportal_gesperrt/familienzugang_entfernt
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round66Boody20261221.test.ts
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

// 1) Exception: فتحوا الكاميرا/دخلوا الميتنج ما عدا =
// absent; ما حضروش/ما فتحوش الكاميرا ما عدا, محدش جاوب/
// شارك/ذاكر غير = present; ذاكروا/حفظوا الكلمات/كتبوا/
// سلموا الهومورك ما عدا = hw false.
{
  assert.deepEqual(acts(cmd('كلهم فتحوا الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات فتحن الكاميرا ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم دخلوا الميتنج ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات دخلن الميتنج ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما فتحوش الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش جاوب غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش شارك غير جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('محدش ذاكر غير عمر إيهاب')), hw('lo0', 's2', true));
  assert.deepEqual(acts(cmd('كلهم ذاكروا ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات ذاكرن ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم حفظوا الكلمات ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات حفظن الكلمات ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم كتبوا الهومورك ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات كتبن الهومورك ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم سلموا الهومورك ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات سلمن الهومورك ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كل البنات حلن الهومورك ما عدا جودي محمود')), hw('l5', 's1', false));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كل الطلبة دخلوا الزوم ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش فتح الكاميرا غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم خلصوا الهومورك ما عدا عمر إيهاب')), hw('lo0', 's2', false));
}
console.log('ok استثناء فتحوا الكاميرا/دخلوا الميتنج/ذاكروا ما عدا');

// 2) Corrections: الصحيح/اوبس/سوري/معلش/خليها/احسبها
// (second wins), بدل (first wins), دفعت الصحيح, حصة.
{
  for (const q of ['جودي محمود جابت 9 الصحيح 8', 'جودي محمود جابت 9 اوبس 8',
    'جودي محمود جابت 9 سوري 8', 'جودي محمود جابت 9 معلش 8',
    'جودي محمود جابت 9 خليها 8', 'جودي محمود جابت 9 احسبها 8',
    'جودي محمود جابت 9 في الامتحان الصحيح 8',
    'جودي محمود درجتها 9 الصحيح 8'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9 الصحيح 8')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت تمانية بدل تسعة')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بدل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بدل 9 في الامتحان')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الامتحان 8 بدل 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة الصحيح عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة عشرة بدل تسعة بالليل')),
    add('2026-12-19', '22:00'));
  assert.ok((cmd('جودي محمود دفعت 150 الصحيح 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
  for (const q of ['جودي محمود جابت 9 الصحيح 8', 'جودي محمود جابت 8 بدل 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 الصح 8')), grade('l5', 's1', 8));
  assert.ok((cmd('جودي محمود دفعت 150 الصح 200')?.actions || [])
    .some((a: any) => a.type === 'record_payment' && a.amount === 200));
}
console.log('ok تصحيح الصحيح/اوبس/سوري/خليها/احسبها/بدل');

// 3) Trailing وقف هنا/كفاية بقى/خلينا نقف/نقف هنا/انساها/
// اوقف/وقف التنفيذ/الغي الكلام/إلغي اللي قولته cancels.
{
  for (const q of ['امسح جودي محمود وقف هنا', 'امسح جودي محمود كفاية بقى',
    'امسح جودي محمود خلينا نقف', 'امسح جودي محمود نقف هنا',
    'امسح جودي محمود انساها', 'امسح جودي محمود اوقف',
    'امسح جودي محمود وقف التنفيذ', 'امسح جودي محمود الغي الكلام',
    'امسح جودي محمود إلغي اللي قولته',
    'جودي محمود دفعت 150 وقف هنا', 'جودي محمود دفعت 150 كفاية بقى',
    'جودي محمود دفعت 150 انساها']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف كده');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف هنا/كفاية بقى/خلينا نقف/انساها/اوقف');

// 4) Pronouns ذاكرت/واجبها مكتوب/محلول/خالص (never
// payment/refusal).
{
  for (const q of ['هي ذاكرت', 'هي ذاكرت الدرس', 'واجبها مكتوب',
    'واجبها محلول', 'واجبها محلول كله', 'واجبها خالص'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو ذاكر', 'هو ذاكر الدرس', 'واجبه مكتوب',
    'واجبه محلول', 'واجبه خالص'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  for (const q of ['هي لسه ما حلتهوش', 'هي ما ذاكرتش'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', false), q);
  assert.deepEqual(acts(cmd('هو ما ذاكرش', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي ذاكرت', 'واجبها مكتوب'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي بعتت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('واجبها مخلص', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي ما بعتتش الواجب', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير ذاكرت/واجبها مكتوب/محلول/خالص');

// 5) Grades-not-money: الإلقاء/الديالوج/التيكست/النص/
// الفهم/الاستيعاب/التحليل/التطبيق/التدريبات/التمارين/
// الامتحان القصير/المشاركة/السلوك/الواجب المنزلي.
{
  for (const kind of ['الإلقاء', 'الديالوج', 'التيكست', 'النص', 'الفهم',
    'الاستيعاب', 'التحليل', 'التطبيق', 'التدريبات', 'التمارين',
    'الامتحان القصير', 'المشاركة', 'السلوك', 'الواجب المنزلي']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الإلقاء 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في الديالوج 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود نتيجتها في الفهم 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في التحدث 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9')),
    grade('l5', 's1', null, 9));
}
console.log('ok الإلقاء/الديالوج/التيكست/النص/الفهم/المشاركة');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها حفلة الحصة الجاية', hF, 'lf1'],
    ['هي عندها حفلة مدرسة الحصة الجاية', hF, 'lf1'],
    ['هي عندها مسرحية الحصة الجاية', hF, 'lf1'],
    ['هي عندها رحلة مدرسية الحصة الجاية', hF, 'lf1'],
    ['هي عندها تمرين سباحة الحصة الجاية', hF, 'lf1'],
    ['هي عندها معسكر الحصة الجاية', hF, 'lf1'],
    ['هي عندها طيارة الحصة الجاية', hF, 'lf1'],
    ['هي عندها عملية لوز الحصة الجاية', hF, 'lf1'],
    ['هي عندها خلع ضرس الحصة الجاية', hF, 'lf1'],
    ['هي عندها تقويم الحصة الجاية', hF, 'lf1'],
    ['هي عندها عزاء الحصة الجاية', hF, 'lf1'],
    ['هي مش هتعرف تيجي الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده حفلة بكرة', [], 'lof'],
    ['عمر إيهاب عنده معسكر بكرة', [], 'lof'],
    ['هو عنده حفلة بكرة', hM, 'lof'],
    ['هو عنده معسكر بكرة', hM, 'lof'],
    ['عمر إيهاب مش هيعرف ييجي بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: مسابقة الجاية/مش هتعرف تحضر still exempt
  for (const [q, h, lesson] of [
    ['هي عندها مسابقة الحصة الجاية', hF, 'lf1'],
    ['هي مش هتعرف تحضر الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده مسابقة بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي حفلة/مسرحية/معسكر/طيارة/مش هتعرف تيجي');

// 7) Facts: آخر فلوس وصلتني من X/آخر حوالة/استلمت آخر مرة.
{
  for (const [q, h, re] of [
    ['آخر فلوس وصلتني من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر فلوس وصلتني من جودي محمود بكام؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['آخر حوالة من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر حوالة من جودي محمود بكام؟', [], /2026-12-15.*300|300.*2026-12-15/],
    ['استلمت من جودي محمود آخر مرة امتى؟', [], /2026-12-15/],
    ['استلمت منها آخر مرة امتى؟', hF, /2026-12-15/],
    ['آخر حوالة منه امتى؟', hM, /2026-12-17/],
    ['آخر فلوس وصلتني منها بكام؟', hF, /300/],
    // neighbors
    ['آخر فلوس استلمتها من عمر إيهاب امتى؟', [], /2026-12-17/],
    ['قبضت منها آخر مرة امتى؟', hF, /2026-12-15/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر فلوس وصلتني/آخر حوالة/استلمت آخر مرة');

// 8) Add-lesson وتلتاشر/واربعتاشر/وخمستاشر دقيقة,
// واحدة وخمسة بالليل.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة تسعة وتلتاشر دقيقة بالليل', '21:13'],
    ['حصة لجودي محمود بكرة تسعة إلا تلتاشر دقيقة بالليل', '20:47'],
    ['حصة لجودي محمود بكرة تسعة واربعتاشر دقيقة بالليل', '21:14'],
    ['حصة لجودي محمود بكرة تسعة إلا اربعتاشر دقيقة بالليل', '20:46'],
    ['حصة لجودي محمود بكرة تسعة وخمستاشر دقيقة بالليل', '21:15'],
    ['حصة لجودي محمود بكرة تسعة وعشرين دقيقة بالليل', '21:20'],
    ['حصة لجودي محمود بكرة واحدة وخمسة بالليل', '01:05'],
    ['حصة لجودي محمود بكرة واحدة وسبعة بالليل', '01:07'],
    // neighbors
    ['حصة لجودي محمود بكرة تسعة وتمنية بالليل', '21:08'],
    ['حصة لجودي محمود بكرة اتناشر وسبعة بالليل', '00:07'],
    ['حصة لجودي محمود بكرة واحدة إلا سبعة بالليل', '00:53'],
    ['حصة لجودي محمود بكرة واحدة إلا ربع بالليل', '00:45'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة وتلتاشر/واربعتاشر دقيقة/واحدة وخمسة بالليل');

// 9) Portal portal-banned/expired/deleted/access family
// (all four guards).
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const { isLiveActiveRecord } = await import('../utils/studentGroupGuards');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'portal_banned' }, { status: 'portal_expired' },
    { status: 'portal_deleted' }, { status: 'portal_access_suspended' },
    { status: 'portal_access_expired' },
    { status: 'parent_portal_suspended' },
    { status: 'family_access_revoked' },
    { status: 'اتوقف رابط البوابة' }, { status: 'اتلغى رابط البوابة' },
    { status: 'اتحظر رابطها' }, { status: 'بوابتها اتقفلت' },
    { status: 'بوابتها اتلغت' }, { status: 'رابط ولي الأمر اتلغى' },
    { status: 'portalzugang_entfernt' },
    { status: 'elternzugang_gesperrt' },
    { status: 'elternportal_gesperrt' },
    { status: 'familienzugang_entfernt' },
    { portalBanned: true }, { portalExpired: true },
    { portalDeleted: true }, { portalAccessSuspended: true },
    { portalAccessExpired: true }, { parentPortalSuspended: true },
    { familyAccessRevoked: true },
    { portalBannedAt: '2026-12-01' },
    { portalExpiredAt: '2026-12-01' },
    { portalDeletedAt: '2026-12-01' },
    { portalAccessSuspendedAt: '2026-12-01' },
    { parentPortalSuspendedAt: '2026-12-01' },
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
  for (const extra of [{ status: 'portal_banned' },
    { status: 'اتوقف رابط البوابة' }, { portalBanned: true },
    { status: 'portalzugang_entfernt' }, { portalExpiredAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ portalBanned: false }), false);
  assert.equal(isPortalStudentGoneRecord({ portalBannedAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal portal-banned/expired/deleted/access');
console.log('review23Round66Boody20261221: all passed');
