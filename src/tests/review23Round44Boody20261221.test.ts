/**
 * Review23 ROUND44 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-43. Leads: «لسه مديونة/باقي عليها», payment
 * exclusion synonyms, quit synonyms, portal sweep/mint lag.
 * Fresh probing: لسه مديونة/باقي عليها فلوس/عليها باقي/عليها
 * ديون/مديونة بكام/عليها فلوس لسه/لسه X عليها فلوس/عليها 600
 * لسه NULL, ما خلصتش اللي عليها hit the negation refusal,
 * مين مديون/مين باقي عليه/الطالبات مديونين NULL, لسه عليها+
 * غايبة dropped the 600 note; الطالبات خلصوا اللي عليهم
 * من غير/بدون/عدا/سوى/غير X NULL (attendance exclusion with
 * the same words already worked); انقطعت عن الحضور marked her
 * PRESENT (هتنقطع too), سابت الدرس/بطلت دروس/انقطعت من
 * الجمعة NULL, مش هتكمل hit the refusal, خلاص مش جاية تاني/
 * اعتذرت عن الاستمرار only marked today absent, وصلت الحصة
 * النهاردة NULL; portal link sweep (isPortalStudentGoneRecord)
 * and mint guard (assertPortalStudentNotArchived) let expelled/
 * inactive/suspended/disabled/blocked/paused/on_hold + stamps
 * leftAt/quitAt/withdrawnAt/dismissedAt/droppedAt through while
 * publisher/guards already treat them gone, and transferred/
 * deceased (انتقلت/متوفية, flags, stamps) resurrected in
 * Boody, publish, sweep and mint alike.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round44Boody20261221.test.ts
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

// 1) لسه مديونة/باقي عليها: truth from data, NEVER payment.
{
  for (const q of ['جودي محمود لسه مديونة', 'جودي محمود باقي عليها فلوس',
    'جودي محمود عليها باقي', 'جودي محمود عليها ديون',
    'جودي محمود مديونة بكام؟', 'جودي محمود عليها فلوس لسه',
    'لسه جودي محمود عليها فلوس', 'جودي محمود عليها 600 لسه',
    'جودي محمود ما خلصتش اللي عليها',
    'جودي محمود لسه ما خلصتش اللي عليها']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /600/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  const pron = cmd('هي لسه مديونة؟', histBoth);
  assert.ok(pron && !pron.actions.length && /جودي محمود/.test(pron.reply)
    && /600/.test(pron.reply), JSON.stringify(pron));
  for (const q of ['مين مديون؟', 'مين لسه مديون؟', 'مين باقي عليه فلوس؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /جودي محمود/.test(r.reply)
      && /عمر إيهاب/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['الطالبات مديونين؟', 'الطالبات مديونات؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /جودي محمود/.test(r.reply)
      && /جودي حسام/.test(r.reply) && !/عمر/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  const boys = cmd('الطلاب مديونين؟');
  assert.ok(boys && !boys.actions.length && /عمر إيهاب/.test(boys.reply)
    && !/جودي/.test(boys.reply), JSON.stringify(boys));
  // Combined with attendance: card + 600 note, never payment.
  for (const [q, att] of [
    ['جودي محمود لسه مديونة وكانت موجودة النهاردة', 'present'],
    ['جودي محمود لسه عليها وكانت غايبة النهاردة', 'absent'],
    ['جودي محمود باقي عليها وكانت غايبة النهاردة', 'absent'],
  ] as const) {
    const r = cmd(q);
    assert.deepEqual(atts(r), [['l5', { s1: att }]], q);
    assert.deepEqual(pays(r), [], q);
    assert.match(r.reply, /600/, q);
  }
}
console.log('ok لسه مديونة/باقي عليها');

// 2) Payment exclusion synonyms: excluded never paid.
{
  for (const w of ['من غير', 'بدون', 'عدا', 'سوى', 'غير'])
    assert.deepEqual(
      pays(cmd(`الطالبات خلصوا اللي عليهم ${w} جودي حسام`)),
      [['p1', 600]], w);
  assert.deepEqual(
    pays(cmd('الطالبات كلهم سددوا اللي عليهم من غير جودي محمود')),
    [['p3', 600]]);
  for (const q of ['الطالبات خلصوا اللي عليهم من غير جودي محمود وجودي حسام',
    'الطالبات خلصوا اللي عليهم من غير جودي']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length, `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok payment exclusion synonyms');

// 3) Quit synonyms: archive card, never today's attendance;
// future/negation never archive now. وصلت = present.
{
  const cases: [string, string][] = [
    ['جودي محمود انقطعت عن الحضور', 's1'],
    ['جودي محمود انقطعت من يوم الجمعة', 's1'],
    ['جودي محمود سابت الدرس', 's1'],
    ['جودي محمود سابت الدرس من أسبوع', 's1'],
    ['عمر إيهاب ساب الدرس', 's2'],
    ['جودي محمود مش هتكمل', 's1'],
    ['عمر إيهاب مش هيكمل', 's2'],
    ['جودي محمود خلاص مش جاية تاني', 's1'],
    ['جودي محمود اعتذرت عن الاستمرار', 's1'],
    ['جودي محمود بطلت دروس', 's1'],
    ['جودي محمود بطلت حصص من أول الشهر', 's1'],
  ];
  for (const [q, sid] of cases) {
    const r = cmd(q);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId]),
      [['archive_student', sid]], `${q} -> ${JSON.stringify(r)}`);
    assert.deepEqual(atts(r), [], q);
  }
  assert.match(cmd('جودي محمود انقطعت من يوم الجمعة').reply, /الجمعة/);
  assert.match(cmd('جودي محمود سابت الدرس من أسبوع').reply, /أسبوع/);
  for (const q of ['جودي محمود هتنقطع عن الحضور',
    'جودي محمود هتسيب الدرس', 'جودي محمود ما انقطعتش',
    'جودي محمود ما سابتش الدرس']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length, `${q} -> ${JSON.stringify(r)}`);
  }
  assert.deepEqual(atts(cmd('جودي محمود وصلت الحصة النهاردة')),
    [['l5', { s1: 'present' }]]);
  assert.deepEqual(atts(cmd('جودي محمود وصلت النهاردة')),
    [['l5', { s1: 'present' }]]);
}
console.log('ok quit synonyms + وصلت');

// 4) Portal sweep/mint alignment + transferred/deceased gone
// in Boody, publish, sweep and mint alike.
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'expelled' }, { status: 'مفصولة' }, { status: 'مطرودة' },
    { status: 'inactive' }, { status: 'غير نشطة' }, { status: 'suspended' },
    { status: 'موقوفة' }, { status: 'disabled' }, { status: 'معطلة' },
    { status: 'blocked' }, { status: 'محظورة' }, { status: 'paused' },
    { status: 'متوقفة' }, { status: 'on_hold' }, { status: 'hidden' },
    { status: 'deactivated' }, { status: 'banned' }, { status: 'frozen' },
    { expelled: true }, { inactive: true }, { suspended: true },
    { disabled: true }, { blocked: true }, { paused: true },
    { leftAt: '2026-12-01' }, { quitAt: '2026-12-01' },
    { withdrawnAt: '2026-12-01' }, { dismissedAt: '2026-12-01' },
    { droppedAt: '2026-12-01' }, { expelledAt: '2026-12-01' },
    { blockedAt: '2026-12-01' }, { disabledAt: '2026-12-01' },
    { pausedAt: '2026-12-01' },
    // transferred / deceased: new everywhere.
    { status: 'transferred' }, { status: 'انتقلت' }, { status: 'منقولة' },
    { transferred: true }, { transferredAt: '2026-12-01' },
    { status: 'deceased' }, { status: 'متوفية' }, { status: 'توفيت' },
    { deceased: true }, { deceasedAt: '2026-12-01' },
  ];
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
    for (const q of ['ابعت رابط بوابة جودي محمود',
      'جودي محمود كانت موجودة النهاردة']) {
      const r: any = parseLocalCommand(q, snapD, null, []);
      assert.ok(!r?.actions?.length, `boody ${JSON.stringify(extra)} ${q} -> ${JSON.stringify(r)}`);
    }
  }
  for (const st of ['expelled', 'مفصولة', 'inactive', 'suspended',
    'disabled', 'blocked', 'paused', 'on_hold', 'hidden',
    'transferred', 'انتقلت', 'deceased', 'متوفية'])
    assert.throws(() => assertPortalStudentNotArchived(st), /مؤرشف/, st);
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ transferred: false }), false);
  assert.equal(isPortalStudentGoneRecord({ leftAt: '' }), false);
}
console.log('ok portal sweep/mint + transferred/deceased');
console.log('review23Round44Boody20261221: all passed');
