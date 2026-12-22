/**
 * Review23 ROUND42 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-41. Leads: «خلصت اللي عليها» (plural/combined/
 * question) and «كانت موجودة».
 * Fresh probing: named+pronoun خلصت اللي عليها worked, but
 * pair/البنات/الطالبات/الطلاب خلصوا اللي عليهم NULL, combined
 * خلصت اللي عليها وحضرت dropped the payment, خلصت اللي
 * عليها؟/حسابها خلص؟/خالصة ولا عليها؟/مين لسه عليه فلوس؟
 * NULL, مين ما خلصش اللي عليه؟ hit the negation refusal;
 * ما بقاش عليها حاجة refused, حسابها بقى صفر/بقت خالصة NULL;
 * كانت موجودة/موجودة/كان موجود/هي كانت موجودة NULL and
 * كانت غايبة قصدي موجودة kept the REJECTED absent; bulk
 * الطالبات/الطلاب/كل البنات/كل الولاد/العيال كلهم حضروا
 * (وكانوا موجودين) NULL; declarative اتنقلت لمجموعة/رقمها
 * الجديد/بطلت تيجي/خرجت من المجموعة/وقفت دروس NULL and
 * مش هتيجي تاني wrongly marked TODAY absent (leaving for
 * good is archive, never today's attendance); portal/Boody
 * terminatedAt/dismissedAt/bannedAt/deactivatedAt/disabledAt/
 * frozenAt/pausedAt/revokedAt stamps, dismissed/isDismissed/
 * isBanned/isDeactivated/left/graduated flags + status
 * dismissed/graduated/متخرجة/مفصولة نهائيا resurrected, and
 * portal attendance غايبة/حاضره/موجودة counted as nothing.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round42Boody20261221.test.ts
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
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-21', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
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

// 1) خلصت اللي عليها: plural/bulk/combined/settled forms.
{
  assert.deepEqual(pays(cmd('جودي محمود وعمر إيهاب خلصوا اللي عليهم')),
    [['p1', 600], ['p2', 600]]);
  assert.deepEqual(pays(cmd('هي وهو خلصوا اللي عليهم', histBoth)),
    [['p1', 600], ['p2', 600]]);
  assert.deepEqual(pays(cmd('البنات خلصوا اللي عليهم')), [['p1', 600], ['p3', 600]]);
  assert.deepEqual(pays(cmd('الطالبات خلصوا اللي عليهم')), [['p1', 600], ['p3', 600]]);
  assert.deepEqual(pays(cmd('الطلاب خلصوا اللي عليهم')), [['p1', 600], ['p2', 600], ['p3', 600]]); // generic-all
  for (const q of ['جودي محمود ما بقاش عليها حاجة', 'جودي محمود حسابها بقى صفر',
    'جودي محمود بقت خالصة', 'جودي محمود حسابها صفر'])
    assert.deepEqual(pays(cmd(q)), [['p1', 600]], q);
  assert.deepEqual(pays(cmd('عمر إيهاب ما بقاش عليه حاجة')), [['p2', 600]]);
  assert.deepEqual(pays(cmd('عمر إيهاب بقى خالص')), [['p2', 600]]);
  // Combined with attendance: payment must not drop, either order.
  for (const q of ['جودي محمود خلصت اللي عليها وحضرت النهاردة',
    'جودي محمود حضرت النهاردة وخلصت اللي عليها',
    'جودي محمود خلصت اللي عليها وكانت موجودة النهاردة']) {
    const r = cmd(q);
    assert.deepEqual(pays(r), [['p1', 600]], q);
    assert.deepEqual(atts(r), [['l5', { s1: 'present' }]], q);
  }
  const neg = cmd('جودي محمود ما خلصتش اللي عليها');
  assert.ok(!neg?.actions?.length, JSON.stringify(neg));
}
console.log('ok خلصت اللي عليها plural/combined/settled');

// 2) كانت موجودة family = present today, never NULL/rejected.
{
  for (const q of ['جودي محمود كانت موجودة النهاردة', 'جودي محمود موجودة النهاردة',
    'جودي محمود كانت موجودة في الحصة النهاردة'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'present' }]], q);
  assert.deepEqual(atts(cmd('عمر إيهاب كان موجود النهاردة')), [['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('هي كانت موجودة النهاردة', histBoth)), [['l5', { s1: 'present' }]]);
  assert.deepEqual(atts(cmd('جودي محمود كانت غايبة قصدي موجودة النهاردة')),
    [['l5', { s1: 'present' }]]);
  assert.deepEqual(atts(cmd('جودي محمود كانت موجودة قصدي غايبة النهاردة')),
    [['l5', { s1: 'absent' }]]);
}
console.log('ok كانت موجودة family');

// 3) Bulk attendance fresh nouns mark the RIGHT students.
{
  for (const q of ['الطالبات حضروا النهاردة', 'كل البنات حضروا النهاردة',
    'الطالبات كانوا موجودين النهاردة'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'present' }]], q);
  assert.deepEqual(atts(cmd('كل الولاد حضروا النهاردة')), [['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('الطلاب حضروا النهاردة')), // generic-all, not male-only
    [['l5', { s1: 'present' }], ['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('العيال كلهم حضروا النهاردة')),
    [['l5', { s1: 'present' }], ['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('الطالبات غابوا النهاردة')), [['l5', { s1: 'absent' }]]);
}
console.log('ok bulk الطالبات/الطلاب/كل البنات/العيال كلهم');

// 4) Questions answer locally, no card, no negation refusal.
{
  for (const q of ['جودي محمود خلصت اللي عليها؟', 'جودي محمود حسابها خلص؟',
    'جودي محمود هي خالصة ولا عليها؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /600/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['مين لسه عليه فلوس؟', 'مين ما خلصش اللي عليه؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /جودي محمود/.test(r.reply)
      && /عمر إيهاب/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  const r = cmd('جودي محمود كانت موجودة النهاردة؟');
  assert.ok(r && !r.actions.length && /حضور|متسجل/.test(r.reply), JSON.stringify(r));
}
console.log('ok questions اللي عليها/موجودة');

// 5) Declarative student updates / leaving for good = archive.
{
  const mv = cmd('جودي محمود اتنقلت لمجموعة عمر إيهاب');
  assert.deepEqual(mv.actions.map((a: any) => [a.type, a.studentId, a.groupId]),
    [['move_student', 's1', 'g2']]);
  const ph = cmd('رقم جودي محمود الجديد 01009998888');
  assert.deepEqual(ph.actions.map((a: any) => [a.type, a.studentId, a.parentPhone]),
    [['update_student', 's1', '01009998888']]);
  for (const q of ['جودي محمود بطلت تيجي', 'جودي محمود مش هتيجي تاني',
    'جودي محمود خرجت من المجموعة', 'جودي محمود وقفت دروس']) {
    const r = cmd(q);
    assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId]),
      [['archive_student', 's1']], q);
    assert.deepEqual(atts(r), [], q); // never today's absent
  }
  const om = cmd('عمر إيهاب بطل ييجي');
  assert.deepEqual(om.actions.map((a: any) => [a.type, a.studentId]),
    [['archive_student', 's2']]);
}
console.log('ok declarative اتنقلت/رقمها الجديد/بطلت تيجي');

// 6) Portal/Boody resurrection spellings beyond R41 + attendance.
{
  const { buildParentPortalSnapshotForStudent, publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const past = (extra: any) => ({ id: 'lp', groupId: 'g1', date: '2020-01-03', time: '20:00', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } }, ...extra });
  const spellings = [{ terminatedAt: '2026-01-01' }, { dismissedAt: '2026-01-01' },
    { bannedAt: '2026-01-01' }, { deactivatedAt: '2026-01-01' },
    { disabledAt: '2026-01-01' }, { frozenAt: '2026-01-01' },
    { pausedAt: '2026-01-01' }, { revokedAt: '2026-01-01' },
    { dismissed: true }, { isDismissed: true }, { isBanned: true },
    { isDeactivated: true }, { left: true }, { graduated: true }];
  const statusSpellings = [{ status: 'dismissed' }, { status: 'graduated' },
    { status: 'متخرجة' }, { status: 'متخرج' }];
  for (const extra of spellings) {
    const snapP: any = buildParentPortalSnapshotForStudent(student, group, [past(extra)] as any, [group], [], []);
    assert.equal(snapP.attendance.present, 0, `lesson ${JSON.stringify(extra)}`);
    const deadGroup: any = { ...group, ...extra };
    const deadSnap: any = buildParentPortalSnapshotForStudent(student, deadGroup, [], [deadGroup], [], []);
    assert.equal(deadSnap.nextLesson, null, `group ${JSON.stringify(extra)}`);
  }
  for (const extra of [...spellings, ...statusSpellings]) {
    let err = '';
    const ok = await publishParentPortalSnapshotForStudentNow(
      { ...student, ...extra }, group, [], [group], [], 'uid1', [],
      (e: any) => { err = e?.message || String(e); });
    assert.equal(ok, false, JSON.stringify(extra));
    assert.match(err, /مؤرشف/, `${JSON.stringify(extra)} -> ${err}`);
    const dirty: any = JSON.parse(JSON.stringify(base));
    Object.assign(dirty.students[0], extra);
    const snapD = buildAssistantSnapshot(dirty, new Date(2026, 11, 18, 10, 0));
    const r: any = parseLocalCommand('اعفي جودي محمود من حصتها الجاية', snapD, null, []);
    assert.ok(!r?.actions?.length, `boody ${JSON.stringify(extra)} -> ${JSON.stringify(r)}`);
  }
  // Attendance spellings parents actually see counted.
  for (const [att, key] of [['غايبة', 'absent'], ['حاضره', 'present'],
    ['موجودة', 'present'], ['موجود', 'present'], ['متأخره', 'late']] as const) {
    const s: any = buildParentPortalSnapshotForStudent(student, group,
      [{ ...past({}), report: { studentAttendance: { s1: att } } }] as any, [group], [], []);
    assert.equal(s.attendance[key], 1, `${att} -> ${JSON.stringify(s.attendance)}`);
  }
  const liveSnap: any = buildParentPortalSnapshotForStudent(student, group, [past({})] as any, [group], [], []);
  assert.equal(liveSnap.attendance.present, 1);
}
console.log('ok portal/boody resurrection + attendance spellings');
console.log('review23Round42Boody20261221: all passed');
