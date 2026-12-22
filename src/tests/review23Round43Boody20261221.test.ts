/**
 * Review23 ROUND43 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-42. Leads: «لسه عليها»+«موجودة», «الطالبات
 * استثناء», «بطلت»+تاريخ, graduated link.
 * Fresh probing: لسه عليها (فلوس/600/؟/كام) and combined with
 * كانت موجودة either order NULL, لسه ما دفعتش+موجودة hit the
 * negation refusal, مين لسه عليها/الطالبات لسه عليهم NULL;
 * bulk الطالبات حضروا/خلصوا ما عدا X marked the EXCLUDED one
 * / dropped the payment / refused on her future lesson, إلا/
 * باستثناء same, غابوا ما عدا marked the excluded absent;
 * بطلت تيجي من يوم الجمعة/15 ديسمبر/الأسبوع اللي فات/أول
 * الشهر/ISO/النهاردة and وقفت دروس من 10 ديسمبر NULL (plain
 * بطلت تيجي was R42), آخر حصة كانت الجمعة وبطلت asked time;
 * graduatedAt/isGraduated/hasGraduated/تخرجت students still
 * got a Boody portal_link card, publish/snapshot resurrected
 * them, isPortalStudentGoneRecord (link sweep) and
 * assertPortalStudentNotArchived (mint/reuse) let graduated
 * through — the link stayed alive.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round43Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5', parentPhone: '01001234567' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9', parentPhone: '01007654321' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6', parentPhone: '01001112222' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-18', time: '08:30', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p3', studentId: 's3', groupId: 'g3', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const pays = (r: any) => (r?.actions || []).filter((a: any) => a.type === 'record_payment')
  .map((a: any) => [a.paymentId, a.amount]).sort();
const atts = (r: any) => (r?.actions || []).filter((a: any) => a.type === 'save_lesson_report')
  .map((a: any) => [a.lessonId, a.attendance]).sort((x: any, y: any) => x[0].localeCompare(y[0]));
const histBoth = [
  { role: 'user', text: 'جودي محمود وعمر إيهاب عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وعمر إيهاب حصته الجاية بكرة.' },
];

// 1) لسه عليها: truth from data, NEVER a payment card.
{
  for (const q of ['جودي محمود لسه عليها فلوس', 'جودي محمود لسه عليها 600',
    'جودي محمود لسه عليها؟', 'جودي محمود لسه عليها فلوس؟',
    'جودي محمود لسه عليها كام؟', 'جودي محمود ما دفعتش لسه']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /600/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  const pron = cmd('هي لسه عليها؟', histBoth);
  assert.ok(pron && !pron.actions.length && /جودي محمود/.test(pron.reply)
    && /600/.test(pron.reply), JSON.stringify(pron));
  for (const q of ['مين لسه عليها فلوس؟', 'مين لسه عليها؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /جودي محمود/.test(r.reply)
      && /عمر إيهاب/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['الطالبات لسه عليهم فلوس؟', 'الطالبات لسه عليهم فلوس']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /جودي محمود/.test(r.reply)
      && /جودي حسام/.test(r.reply) && !/عمر/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  // Combined with موجودة: attendance cards, لسه عليها is a
  // truth note — never dropped, never a payment.
  for (const q of ['جودي محمود لسه عليها وكانت موجودة النهاردة',
    'جودي محمود كانت موجودة النهاردة ولسه عليها فلوس',
    'جودي محمود موجودة النهاردة ولسه عليها',
    'جودي محمود لسه ما دفعتش وكانت موجودة النهاردة']) {
    const r = cmd(q);
    assert.deepEqual(atts(r), [['l5', { s1: 'present' }]], q);
    assert.deepEqual(pays(r), [], q);
    assert.match(r.reply, /600/, q);
  }
  const om = cmd('عمر إيهاب لسه عليه فلوس وكان موجود النهاردة');
  assert.deepEqual(atts(om), [['lo0', { s2: 'present' }]]);
  assert.deepEqual(pays(om), []);
  assert.match(om.reply, /600/);
}
console.log('ok لسه عليها + موجودة');

// 2) الطالبات استثناء: excluded never marked/paid.
{
  for (const q of ['الطالبات كلهم حضروا النهاردة ما عدا جودي حسام',
    'الطالبات حضروا النهاردة إلا جودي حسام',
    'كل البنات حضروا النهاردة باستثناء جودي حسام',
    'كل الطالبات حضروا ما عدا جودي حسام النهاردة',
    'الطالبات كانوا موجودين النهاردة ما عدا جودي حسام'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'present' }]], q);
  // Excluded with her own opposite state: both halves land.
  assert.deepEqual(
    atts(cmd('الطالبات حضروا النهاردة ما عدا جودي حسام كانت غايبة')),
    [['l5', { s1: 'present' }], ['lh', { s3: 'absent' }]]);
  assert.deepEqual(
    atts(cmd('البنات كلهم غابوا النهاردة ما عدا جودي محمود')),
    [['lh', { s3: 'absent' }]]);
  assert.deepEqual(
    atts(cmd('الطلاب كلهم حضروا النهاردة ما عدا عمر إيهاب')),
    [['l5', { s1: 'present' }], ['lh', { s3: 'present' }]]);
  // Payment exclusion.
  assert.deepEqual(pays(cmd('الطالبات خلصوا اللي عليهم ما عدا جودي حسام')),
    [['p1', 600]]);
  assert.deepEqual(pays(cmd('الطالبات كلهم خلصوا اللي عليهم إلا جودي محمود')),
    [['p3', 600]]);
  // Excluding everyone / ambiguous bare name: no card.
  for (const q of ['الطالبات حضروا النهاردة ما عدا جودي محمود وجودي حسام',
    'الطالبات حضروا النهاردة ما عدا جودي']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length, `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok الطالبات استثناء');

// 3) بطلت + تاريخ: archive card carrying the date; future
// quit and negation never archive now.
{
  const cases: [string, string, RegExp][] = [
    ['جودي محمود بطلت تيجي من يوم الجمعة', 's1', /الجمعة/],
    ['جودي محمود بطلت من 15 ديسمبر', 's1', /15 ديسمبر/],
    ['جودي محمود بطلت تيجي من الأسبوع اللي فات', 's1', /الأسبوع اللي فات/],
    ['جودي محمود بطلت تيجي من أول الشهر', 's1', /أول الشهر/],
    ['جودي محمود بطلت تيجي من 2026-12-15', 's1', /2026-12-15/],
    ['جودي محمود بطلت تيجي من امبارح', 's1', /امبارح/],
    ['جودي محمود بطلت تيجي النهاردة', 's1', /النهاردة/],
    ['جودي محمود وقفت دروس من يوم 10 ديسمبر', 's1', /10 ديسمبر/],
    ['جودي محمود آخر حصة ليها كانت يوم الجمعة وبطلت', 's1', /الجمعة/],
    ['عمر إيهاب بطل ييجي من يوم السبت اللي فات', 's2', /السبت/],
  ];
  for (const [q, sid, dateRe] of cases) {
    const r = cmd(q);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId]),
      [['archive_student', sid]], `${q} -> ${JSON.stringify(r)}`);
    assert.match(r.reply, dateRe, q);
    assert.deepEqual(atts(r), [], q); // never today's absent
  }
  for (const q of ['جودي محمود هتبطل تيجي من أول الشهر الجاي',
    'جودي محمود ما بطلتش تيجي', 'جودي محمود لسه بتيجي']) {
    const r = cmd(q);
    assert.ok(!r?.actions?.length, `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok بطلت + تاريخ');

// 4) Graduated link: no Boody card, no publish, link sweep
// and mint/reuse guard all treat graduated as gone.
{
  const { buildParentPortalSnapshotForStudent, publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const past = (extra: any) => ({ id: 'lp', groupId: 'g1', date: '2020-01-03', time: '20:00', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } }, ...extra });
  const spellings = [{ graduatedAt: '2026-12-01' }, { graduationAt: '2026-12-01' },
    { isGraduated: true }, { hasGraduated: true },
    { status: 'تخرجت' }, { status: 'اتخرجت' }, { status: 'خريجة' },
    { graduated: true }, { status: 'graduated' }, { status: 'متخرجة' }];
  for (const extra of spellings) {
    assert.equal(isPortalStudentGoneRecord({ ...student, ...extra }), true,
      `gone ${JSON.stringify(extra)}`);
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
    const dirty: any = JSON.parse(JSON.stringify(base));
    Object.assign(dirty.students[0], extra);
    const snapD = buildAssistantSnapshot(dirty, new Date(2026, 11, 18, 10, 0));
    for (const q of ['ابعت رابط بوابة جودي محمود', 'هات لينك بوابة جودي محمود',
      'جودي محمود كانت موجودة النهاردة']) {
      const r: any = parseLocalCommand(q, snapD, null, []);
      assert.ok(!r?.actions?.length, `boody ${JSON.stringify(extra)} ${q} -> ${JSON.stringify(r)}`);
    }
  }
  // Lesson/group graduatedAt spellings never resurrect either.
  for (const extra of [{ graduatedAt: '2026-12-01' }, { isGraduated: true }]) {
    const snapP: any = buildParentPortalSnapshotForStudent(student, group, [past(extra)] as any, [group], [], []);
    assert.equal(snapP.attendance.present, 0, `lesson ${JSON.stringify(extra)}`);
    const deadGroup: any = { ...group, ...extra };
    const deadSnap: any = buildParentPortalSnapshotForStudent(student, deadGroup, [], [deadGroup], [], []);
    assert.equal(deadSnap.nextLesson, null, `group ${JSON.stringify(extra)}`);
  }
  // Mint/reuse guard: graduated statuses refused, live passes.
  for (const st of ['graduated', 'متخرجة', 'تخرجت', 'dismissed', 'left', 'quit', 'withdrawn'])
    assert.throws(() => assertPortalStudentNotArchived(st), /مؤرشف|متخرج/, st);
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.doesNotThrow(() => assertPortalStudentNotArchived(undefined));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  const liveSnap: any = buildParentPortalSnapshotForStudent(student, group, [past({})] as any, [group], [], []);
  assert.equal(liveSnap.attendance.present, 1);
}
console.log('ok graduated link');
console.log('review23Round43Boody20261221: all passed');
