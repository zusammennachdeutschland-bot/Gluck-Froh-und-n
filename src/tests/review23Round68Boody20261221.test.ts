/**
 * Review23 ROUND68 — Boody/portal. NEW only, deduped
 * vs rounds 1-67 (R67=46). Fresh probing: «ظهروا في
 * الكاميرا/شغلوا الميكروفون/حضروا اللايف/تابعوا الشرح/
 * جاوبوا على الأسئلة/شاركوا في الحصة/فتحوا الكاميرات
 * ما عدا X» NULL/present, «ما شغلوش الكاميرا/ما فتحوش
 * المايك/ما حضروش اللايف ما عدا X» refusal, «محدش ظهر/
 * تابع الشرح غير X» NULL, «حفظوا/ذاكروا/قرأوا الدرس/
 * حلوا التدريبات ما عدا X» NULL, «محدش حفظ الدرس غير
 * X» NULL; «جابت 9 آسف/خطأ/بالغلط/قصدت/التعديل 8»
 * PAYMENT, «درجتها 9 آسف 8» NULL, «8 بدلاً من/مكان 9»
 * PAYMENT, «دفعت 150 آسف 200» carded 150, «حصة تسعة
 * آسف عشرة» NULL; trailing وقف كل حاجة/ألغي التنفيذ/
 * وقف التنفيذ خالص carded delete+payment, دفعت خلاص
 * وقف carded payment; هي حفظت الدرس/الكلمات/راجعت
 * الواجب/واجبها متعمل/منجز/مجهز NULL, ما حفظتش refusal;
 * جابت في الخط/الرياضة/الفنية/الموسيقى/الكمبيوتر/
 * الحاسب/الدراسات/العلوم/الرياضيات/الفيزياء/الكيمياء/
 * الأحياء/التاريخ/الجغرافيا/الفلسفة/المحاسبة/الهندسة/
 * الجبر 9 PAYMENT; عندها طبيب أسنان/مباراة/كشف نظر/
 * مقابلة/تمرين كورة/درس بيانو/اختبار قبول الحصة
 * الجاية NULL, عنده مباراة/كشف نظر بكرة NULL; آخر
 * فلوس جاتني من X/منها/منه attendance/NULL; أربعة
 * وخمسة بالليل = 16:05 (wrong, partial from R67),
 * أربعة وربع/إلا ربع/تلاتة وربع/اتنين ونص بالليل
 * wrong, تسعة وتلاتة وتلاتين/إلا تلاتين دقيقة NULL;
 * portal portal_account_disabled/parent_portal_disabled/
 * family_link_revoked/student_portal_suspended/
 * portal_link_blocked/parent_link_expired + Arabic
 * اتعطل رابط البوابة/رابط ولي الأمر اتعطل/اتقفل حساب
 * ولي الأمر/بوابة الطالب اتلغت/رابط الأسرة اتوقف +
 * German portal_link_gelöscht/familienlink_entfernt/
 * portal_konto_deaktiviert/familienportal_entfernt
 * resurrected in all four guards.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round68Boody20261221.test.ts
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


// 1) Exception: ظهروا في الكاميرا/شغلوا الميكروفون/
// حضروا اللايف/تابعوا الشرح/جاوبوا على الأسئلة/شاركوا
// في الحصة/فتحوا الكاميرات ما عدا = absent; ما شغلوش
// الكاميرا/ما فتحوش المايك/ما حضروش اللايف ما عدا,
// محدش ظهر/تابع الشرح غير = present; حفظوا/ذاكروا/
// قرأوا الدرس/حلوا التدريبات ما عدا = hw false,
// محدش حفظ الدرس غير = hw true.
{
  assert.deepEqual(acts(cmd('كلهم ظهروا في الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات ظهرن في الكاميرا ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شغلوا الميكروفون ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم حضروا اللايف ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم تابعوا الشرح ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات تابعن الشرح ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم جاوبوا على الأسئلة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كل البنات جاوبن على الأسئلة ما عدا جودي محمود')), att('l5', 's1', 'absent'));
  assert.deepEqual(acts(cmd('كلهم شاركوا في الحصة ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم فتحوا الكاميرات ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('كلهم ما شغلوش الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما فتحوش المايك ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم ما حضروش اللايف ما عدا عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش ظهر غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('محدش تابع الشرح غير عمر إيهاب')), att('lo0', 's2', 'present'));
  assert.deepEqual(acts(cmd('كلهم حفظوا الدرس ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كل البنات حفظن الدرس ما عدا جودي محمود')), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('كلهم ذاكروا الدرس ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كلهم قرأوا الدرس ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('كلهم حلوا التدريبات ما عدا عمر إيهاب')), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('محدش حفظ الدرس غير عمر إيهاب')), hw('lo0', 's2', true));
  // neighbors still correct
  assert.deepEqual(acts(cmd('كلهم شغلوا الكاميرا ما عدا عمر إيهاب')), att('lo0', 's2', 'absent'));
  assert.deepEqual(acts(cmd('محدش حضر غير جودي محمود')), att('l5', 's1', 'present'));
  assert.deepEqual(acts(cmd('كلهم كتبوا الواجب ما عدا عمر إيهاب')), hw('lo0', 's2', false));
}
console.log('ok استثناء ظهروا في الكاميرا/حضروا اللايف/حفظوا الدرس ما عدا');

// 2) Corrections: آسف/خطأ/بالغلط/قصدت/التعديل (second
// wins), بدلاً من/مكان (first wins), دفعت آسف, حصة.
{
  for (const q of ['جودي محمود جابت 9 آسف 8', 'جودي محمود جابت 9 اسف 8',
    'جودي محمود جابت 9 خطأ 8', 'جودي محمود جابت 9 بالغلط 8',
    'جودي محمود جابت 9 قصدت 8', 'جودي محمود جابت 9 التعديل 8',
    'جودي محمود جابت تسعة آسف تمانية',
    'جودي محمود درجتها 9 آسف 8'])
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 8), q);
  assert.deepEqual(acts(cmd('جودي محمود جابت في الإملاء 9 آسف 8')),
    grade('l5', 's1', null, 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بدلاً من 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 بدلا من 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 مكان 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 في مكان 9')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة آسف عشرة بالليل')),
    add('2026-12-19', '22:00'));
  assert.deepEqual(acts(cmd('حصة لجودي محمود بكرة تسعة خطأ عشرة بالليل')),
    add('2026-12-19', '22:00'));
  for (const q of ['جودي محمود دفعت 150 آسف 200', 'جودي محمود دفعت 150 خطأ 200'])
    assert.ok((cmd(q)?.actions || [])
      .some((a: any) => a.type === 'record_payment' && a.amount === 200), q);
  for (const q of ['جودي محمود جابت 9 آسف 8', 'جودي محمود جابت 8 مكان 9'])
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت 9 عفوا 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود جابت 8 عوضا عن 9')), grade('l5', 's1', 8));
}
console.log('ok تصحيح آسف/خطأ/بالغلط/قصدت/بدلاً من/مكان');

// 3) Trailing وقف كل حاجة/ألغي التنفيذ/الغي التنفيذ/
// وقف التنفيذ خالص/خلاص وقف cancels.
{
  for (const q of ['امسح جودي محمود وقف كل حاجة',
    'امسح جودي محمود ألغي التنفيذ',
    'امسح جودي محمود الغي التنفيذ',
    'امسح جودي محمود وقف التنفيذ خالص',
    'جودي محمود دفعت 150 وقف كل حاجة',
    'جودي محمود دفعت 150 ألغي التنفيذ',
    'جودي محمود دفعت 150 خلاص وقف']) {
    const r = cmd(q);
    assert.ok(r && !r.actions?.length && /مش هنفذ/.test(r.reply || ''),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.ok((cmd('امسح جودي محمود')?.actions || []).length > 0);
  const nb = cmd('امسح جودي محمود وقف خالص');
  assert.ok(nb && !nb.actions?.length && /مش هنفذ/.test(nb.reply || ''));
}
console.log('ok وقف كل حاجة/ألغي التنفيذ/وقف التنفيذ خالص');

// 4) Pronouns حفظت الدرس/الكلمات/راجعت الواجب/واجبها
// متعمل/منجز/مجهز (never payment/refusal).
{
  for (const q of ['هي حفظت الدرس', 'هي حفظت الكلمات', 'هي راجعت الواجب',
    'واجبها متعمل', 'واجبها منجز', 'واجبها مجهز'])
    assert.deepEqual(acts(cmd(q, snap, hF)), hw('l5', 's1', true), q);
  for (const q of ['هو حفظ الدرس', 'هو حفظ الكلمات', 'هو راجع الواجب',
    'واجبه متعمل', 'واجبه منجز', 'واجبه مجهز'])
    assert.deepEqual(acts(cmd(q, snap, hM)), hw('lo0', 's2', true), q);
  assert.deepEqual(acts(cmd('هي ما حفظتش', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هي ما ذاكرتش الدرس', snap, hF)), hw('l5', 's1', false));
  assert.deepEqual(acts(cmd('هو ما حفظش', snap, hM)), hw('lo0', 's2', false));
  assert.deepEqual(acts(cmd('هو ما ذاكرش الدرس', snap, hM)), hw('lo0', 's2', false));
  for (const q of ['هي حفظت الدرس', 'واجبها متعمل'])
    assert.ok(!(cmd(q, snap, hF)?.actions || [])
      .some((a: any) => /payment/.test(a.type)), q);
  // neighbors
  assert.deepEqual(acts(cmd('هي راجعت الدرس', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي كتبت الواجب', snap, hF)), hw('l5', 's1', true));
  assert.deepEqual(acts(cmd('هي ما كتبتش الواجب', snap, hF)), hw('l5', 's1', false));
}
console.log('ok ضمير حفظت الدرس/راجعت الواجب/واجبها متعمل');

// 5) Grades-not-money: الخط/الرياضة/الفنية/الموسيقى/
// الكمبيوتر/الحاسب/الدراسات/العلوم/الرياضيات/الفيزياء/
// الكيمياء/الأحياء/التاريخ/الجغرافيا/الفلسفة/المحاسبة/
// الهندسة/الجبر.
{
  for (const kind of ['الخط', 'الرياضة', 'الفنية', 'الموسيقى', 'الكمبيوتر',
    'الحاسب', 'الدراسات', 'العلوم', 'الرياضيات', 'الفيزياء', 'الكيمياء',
    'الأحياء', 'التاريخ', 'الجغرافيا', 'الفلسفة', 'المحاسبة', 'الهندسة',
    'الجبر']) {
    const q = `جودي محمود جابت في ${kind} 9`;
    assert.deepEqual(acts(cmd(q)), grade('l5', 's1', 9), q);
    assert.ok(!(cmd(q)?.actions || []).some((a: any) => /payment/.test(a.type)), q);
  }
  assert.deepEqual(acts(cmd('جودي محمود درجتها في الخط 8')), grade('l5', 's1', 8));
  assert.deepEqual(acts(cmd('جودي محمود علامتها في الرياضيات 9')), grade('l5', 's1', 9));
  // neighbors
  assert.deepEqual(acts(cmd('جودي محمود جابت في القصة 9')), grade('l5', 's1', 9));
  assert.deepEqual(acts(cmd('جودي محمود جابت في التعبير 9')), grade('l5', 's1', 9));
}
console.log('ok الخط/الرياضة/العلوم/الرياضيات/التاريخ');

// 6) Future absence exempts THAT lesson (never today).
{
  for (const [q, h, lesson] of [
    ['هي عندها طبيب أسنان الحصة الجاية', hF, 'lf1'],
    ['هي عندها مباراة الحصة الجاية', hF, 'lf1'],
    ['هي عندها كشف نظر الحصة الجاية', hF, 'lf1'],
    ['هي عندها مقابلة الحصة الجاية', hF, 'lf1'],
    ['هي عندها تمرين كورة الحصة الجاية', hF, 'lf1'],
    ['هي عندها درس بيانو الحصة الجاية', hF, 'lf1'],
    ['هي عندها اختبار قبول الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده مباراة بكرة', [], 'lof'],
    ['عمر إيهاب عنده كشف نظر بكرة', [], 'lof'],
    ['عمر إيهاب عنده تمرين كورة بكرة', [], 'lof'],
    ['هو عنده مباراة بكرة', hM, 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], `${q} -> ${JSON.stringify(rr)}`);
  }
  // neighbors: كشف أسنان الجاية/مشوار بكرة still exempt
  for (const [q, h, lesson] of [
    ['هي عندها كشف أسنان الحصة الجاية', hF, 'lf1'],
    ['هي عندها دكتور الحصة الجاية', hF, 'lf1'],
    ['عمر إيهاب عنده مشوار بكرة', [], 'lof'],
  ] as const) {
    const rr = cmd(q, snap, [...h]);
    assert.deepEqual((rr?.actions || []).map((a: any) => [a.type, a.lessonId]),
      [['exempt_lesson', lesson]], q);
  }
}
console.log('ok مستقبلي طبيب أسنان/مباراة/كشف نظر/تمرين كورة');

// 7) Facts: آخر فلوس جاتني من X/منها/منه.
{
  for (const [q, h, re] of [
    ['آخر فلوس جاتني من عمر إيهاب امتى؟', [], /2026-12-17.*200|200.*2026-12-17/],
    ['آخر فلوس جاتني منها امتى؟', hF, /2026-12-15/],
    ['آخر فلوس جاتني منه امتى؟', hM, /2026-12-17/],
    // neighbors
    ['آخر مبلغ وصلني من عمر إيهاب امتى؟', [], /2026-12-17/],
    ['آخر مبلغ استلمته من عمر إيهاب امتى؟', [], /2026-12-17/],
  ] as const) {
    const ans = (cmd(q, snap, [...h])?.reply || '')
      + (localInstantAnswer(q, snap, [...h]) || '');
    assert.ok(re.test(ans), `${q} -> ${ans}`);
    assert.ok(!/حضور|غائب|متأخر/.test(ans), `${q} -> ${ans}`);
  }
}
console.log('ok آخر فلوس جاتني من/منها/منه');

// 8) Add-lesson أربعة وخمسة بالليل (04:05, was 16:05),
// وربع/ونص/إلا ربع early hours, tens minutes.
{
  const cases: [string, string][] = [
    ['حصة لجودي محمود بكرة أربعة وخمسة بالليل', '04:05'],
    ['حصة لجودي محمود بكرة 4 وخمسة بالليل', '04:05'],
    ['حصة لجودي محمود بكرة أربعة إلا خمسة بالليل', '03:55'],
    ['حصة لجودي محمود بكرة أربعة وربع بالليل', '04:15'],
    ['حصة لجودي محمود بكرة أربعة إلا ربع بالليل', '03:45'],
    ['حصة لجودي محمود بكرة تلاتة وربع بالليل', '03:15'],
    ['حصة لجودي محمود بكرة اتنين ونص بالليل', '02:30'],
    ['حصة لجودي محمود بكرة تسعة وتلاتة وتلاتين دقيقة بالليل', '21:33'],
    ['حصة لجودي محمود بكرة تسعة إلا تلاتة وتلاتين دقيقة بالليل', '20:27'],
    ['حصة لجودي محمود بكرة تسعة واتنين واربعين دقيقة بالليل', '21:42'],
    ['حصة لجودي محمود بكرة تسعة وتلاتين دقيقة بالليل', '21:30'],
    ['حصة لجودي محمود بكرة تسعة إلا تلاتين دقيقة بالليل', '20:30'],
    // neighbors
    ['حصة لجودي محمود بكرة اتنين وخمسة بالليل', '02:05'],
    ['حصة لجودي محمود بكرة واحدة وخمسة بالليل', '01:05'],
    ['حصة لجودي محمود بكرة تسعة واتنين وعشرين دقيقة بالليل', '21:22'],
  ];
  for (const [q, time] of cases)
    assert.deepEqual(acts(cmd(q)), add('2026-12-19', time), q);
}
console.log('ok حصة أربعة وخمسة بالليل/وتلاتة وتلاتين دقيقة');

// 9) Portal portal-account/parent-portal/family-link/
// student-portal/portal-link-blocked/parent-link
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
    { status: 'portal_account_disabled' },
    { status: 'parent_portal_disabled' },
    { status: 'family_link_revoked' },
    { status: 'student_portal_suspended' },
    { status: 'portal_link_blocked' },
    { status: 'parent_link_expired' },
    { status: 'اتعطل رابط البوابة' }, { status: 'رابط ولي الأمر اتعطل' },
    { status: 'اتقفل حساب ولي الأمر' }, { status: 'بوابة الطالب اتلغت' },
    { status: 'رابط الأسرة اتوقف' }, { status: 'اتعطلت بوابة ولي الأمر' },
    { status: 'portal_link_gelöscht' },
    { status: 'familienlink_entfernt' },
    { status: 'portal_konto_deaktiviert' },
    { status: 'familienportal_entfernt' },
    { portalAccountDisabled: true }, { parentPortalDisabled: true },
    { familyLinkRevoked: true }, { studentPortalSuspended: true },
    { portalLinkBlocked: true }, { parentLinkExpired: true },
    { portalAccountDisabledAt: '2026-12-01' },
    { parentPortalDisabledAt: '2026-12-01' },
    { familyLinkRevokedAt: '2026-12-01' },
    { studentPortalSuspendedAt: '2026-12-01' },
    { portalLinkBlockedAt: '2026-12-01' },
    { parentLinkExpiredAt: '2026-12-01' },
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
  for (const extra of [{ status: 'portal_account_disabled' },
    { status: 'اتعطل رابط البوابة' }, { portalAccountDisabled: true },
    { status: 'portal_link_gelöscht' }, { portalAccountDisabledAt: '2026-12-01' }]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
  }
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ portalAccountDisabled: false }), false);
  assert.equal(isPortalStudentGoneRecord({ portalAccountDisabledAt: '' }), false);
  assert.equal(isLiveActiveRecord({ status: 'active' }), true);
}
console.log('ok portal portal-account/parent-portal/family-link/student-portal');
console.log('review23Round68Boody20261221: all passed');
