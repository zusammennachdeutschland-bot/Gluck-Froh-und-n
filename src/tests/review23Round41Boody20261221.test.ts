/**
 * Review23 ROUND41 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-40. Leads: «خلصت فلوسها» and «حضرت بدري».
 * Fresh probing: خلصت/سددت فلوسها، قفلت حسابها، فلوسها
 * خلصت، حسابها اتقفل، دفعت فلوسها كلها، خلصت فلوس
 * الباقة/الدورة، سددت كامل المبلغ، هي/هي وهو/البنات خلصوا
 * فلوسهم، خلصت نص فلوسها, correction قصدي عمر خلص فلوسه
 * and خلصت فلوسها+حضرت بدري combined (payment dropped)
 * were NULL/dropped; جات/جت/وصلت/دخلت بدري، جات على
 * المعاد/في معادها، هي جات بدري، بدري قصدي متأخر (and
 * reverse)، مشيت/خرجت بدري were NULL; البنات/الكل حضروا
 * (بدري) marked OMAR only, البنات جاتوا بدري NULL;
 * خلصت فلوسها؟/ولا لسه، جات بدري ولا متأخر؟، حضرت ولا
 * غابت؟، مين خلص فلوسه؟ NULL; فيما عدا/سائر الطلاب/باقي
 * العيال/الإناث/الذكور/portal لكل الطلبة NULL; declarative
 * نقلت/بقت في مجموعة، رقم مامة/بابا بقى، بقت صف سادس/
 * صفها بقى/انقل للصف، وقفت الحصص/سابت المجموعة NULL;
 * portal/Boody expelledAt/withdrawnAt/blockedAt/leftAt/
 * quit/droppedOut/dropped + status quit/dropped/left/
 * سابت/ترك/تاركة/مستبعدة/ملغية resurrected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round41Boody20261221.test.ts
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
const ids = (r: any) => (r?.actions || []).map((a: any) => a.lessonId).sort();
const sids = (r: any) => (r?.actions || []).map((a: any) => a.studentId).sort();
const histBoth = [
  { role: 'user', text: 'جودي محمود وعمر إيهاب عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وعمر إيهاب حصته الجاية بكرة.' },
];

// 1) خلصت فلوسها family = full remaining, never NULL.
{
  for (const q of ['جودي محمود خلصت فلوسها', 'جودي محمود خلصت فلوسها النهاردة',
    'جودي محمود سددت فلوسها', 'جودي محمود قفلت حسابها', 'جودي محمود فلوسها خلصت',
    'جودي محمود حسابها اتقفل', 'جودي محمود دفعت فلوسها كلها',
    'جودي محمود خلصت فلوس الباقة', 'جودي محمود خلصت فلوس الدورة',
    'جودي محمود سددت كامل المبلغ'])
    assert.deepEqual(pays(cmd(q)), [['p1', 600]], q);
  assert.deepEqual(pays(cmd('عمر إيهاب خلص فلوسه')), [['p2', 600]]);
  assert.deepEqual(pays(cmd('عمر إيهاب قفل حسابه')), [['p2', 600]]);
  assert.deepEqual(pays(cmd('هي خلصت فلوسها', histBoth)), [['p1', 600]]);
  assert.deepEqual(pays(cmd('جودي محمود وعمر إيهاب خلصوا فلوسهم')),
    [['p1', 600], ['p2', 600]]);
  assert.deepEqual(pays(cmd('هي وهو خلصوا فلوسهم', histBoth)),
    [['p1', 600], ['p2', 600]]);
  assert.deepEqual(pays(cmd('البنات خلصوا فلوسهم')), [['p1', 600], ['p3', 600]]);
  assert.deepEqual(pays(cmd('جودي محمود خلصت نص فلوسها')), [['p1', 300]]);
  assert.deepEqual(pays(cmd('جودي محمود خلصت فلوسها قصدي عمر إيهاب خلص فلوسه')),
    [['p2', 600]]);
  // Combined with حضرت بدري: payment must not drop, either order.
  for (const q of ['جودي محمود خلصت فلوسها وحضرت بدري النهاردة',
    'جودي محمود حضرت بدري وخلصت فلوسها النهاردة']) {
    const r = cmd(q);
    assert.deepEqual(pays(r), [['p1', 600]], q);
    assert.deepEqual(atts(r), [['l5', { s1: 'present' }]], q);
  }
  // Negation still refuses, never records.
  const neg = cmd('جودي محمود ما خلصتش فلوسها');
  assert.ok(!neg?.actions?.length, JSON.stringify(neg));
}
console.log('ok خلصت فلوسها family');

// 2) حضرت بدري family = present today, never NULL.
{
  for (const q of ['جودي محمود جات بدري النهاردة', 'جودي محمود جت بدري النهاردة',
    'جودي محمود وصلت بدري النهاردة', 'جودي محمود دخلت بدري النهاردة',
    'جودي محمود دخلت الحصة بدري النهاردة', 'جودي محمود جات على المعاد النهاردة',
    'جودي محمود جات في معادها النهاردة', 'جودي محمود مشيت بدري النهاردة',
    'جودي محمود خرجت بدري النهاردة'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'present' }]], q);
  assert.deepEqual(atts(cmd('عمر إيهاب وصل بدري النهاردة')), [['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('هي جات بدري النهاردة', histBoth)), [['l5', { s1: 'present' }]]);
  assert.deepEqual(atts(cmd('جودي محمود حضرت بدري قصدي متأخر النهاردة')),
    [['l5', { s1: 'late' }]]);
  assert.deepEqual(atts(cmd('جودي محمود حضرت متأخر قصدي بدري النهاردة')),
    [['l5', { s1: 'present' }]]);
}
console.log('ok حضرت بدري family');

// 3) Bulk attendance marks the RIGHT students (البنات was Omar!).
{
  // Judy Hossam has no lesson today: card Judy Mahmoud only + note.
  const girls = cmd('البنات حضروا بدري النهاردة');
  assert.deepEqual(atts(girls), [['l5', { s1: 'present' }]], JSON.stringify(girls));
  assert.ok(!JSON.stringify(girls.actions).includes('s2'), JSON.stringify(girls));
  assert.deepEqual(atts(cmd('البنات جاتوا بدري النهاردة')), [['l5', { s1: 'present' }]]);
  assert.deepEqual(atts(cmd('البنات حضروا النهاردة')), [['l5', { s1: 'present' }]]);
  assert.deepEqual(atts(cmd('البنات غابوا النهاردة')), [['l5', { s1: 'absent' }]]);
  assert.deepEqual(atts(cmd('الولاد حضروا بدري النهاردة')), [['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('الكل حضروا بدري النهاردة')),
    [['l5', { s1: 'present' }], ['lo0', { s2: 'present' }]]);
  assert.deepEqual(atts(cmd('الكل حضروا النهاردة')),
    [['l5', { s1: 'present' }], ['lo0', { s2: 'present' }]]);
}
console.log('ok bulk attendance right students');

// 4) Questions answer locally, no card.
{
  for (const q of ['جودي محمود خلصت فلوسها؟', 'جودي محمود خلصت فلوسها ولا لسه؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /600/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
  const who = cmd('مين خلص فلوسه؟');
  assert.ok(who && !who.actions.length && /مفيش|لسه/.test(who.reply), JSON.stringify(who));
  for (const q of ['جودي محمود جات بدري ولا متأخر النهاردة؟',
    'جودي محمود حضرت ولا غابت النهاردة؟', 'جودي محمود حضرت النهاردة؟']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /حضور|متسجل/.test(r.reply), `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok questions خلصت/حضرت');

// 5) Exclusion/bulk fresh forms.
{
  assert.deepEqual(ids(cmd('اعفي الكل فيما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي سائر الطلاب ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي باقي العيال ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الإناث ما عدا جودي محمود')), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الذكور')), ['l2']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة لكل الطلبة ما عدا جودي محمود')), ['s2', 's3']);
  assert.deepEqual(sids(cmd('أرشف سائر الطلاب ما عدا جودي محمود')), ['s2', 's3']);
}
console.log('ok exclusion فيما عدا/سائر/الإناث');

// 6) Declarative student updates.
{
  for (const q of ['جودي محمود نقلت لمجموعة عمر إيهاب',
    'جودي محمود بقت في مجموعة عمر إيهاب']) {
    const r = cmd(q);
    assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId, a.groupId]),
      [['move_student', 's1', 'g2']], q);
  }
  for (const q of ['رقم مامة جودي محمود بقى 01009998888',
    'رقم بابا جودي محمود بقى 01009998888']) {
    const r = cmd(q);
    assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId, a.parentPhone]),
      [['update_student', 's1', '01009998888']], q);
  }
  for (const q of ['جودي محمود بقت صف سادس', 'جودي محمود صفها بقى السادس',
    'انقل جودي محمود للصف السادس']) {
    const r = cmd(q);
    assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId, a.grade]),
      [['update_student', 's1', 'Grade 6']], q);
  }
  for (const q of ['جودي محمود وقفت الحصص', 'جودي محمود سابت المجموعة']) {
    const r = cmd(q);
    assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId]),
      [['archive_student', 's1']], q);
  }
}
console.log('ok declarative نقلت/رقم مامة/صف/وقفت');

// 7) Portal/Boody resurrection spellings beyond R40.
{
  const { buildParentPortalSnapshotForStudent, publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const past = (extra: any) => ({ id: 'lp', groupId: 'g1', date: '2020-01-03', time: '20:00', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } }, ...extra });
  const spellings = [{ expelledAt: '2026-01-01' }, { withdrawnAt: '2026-01-01' },
    { blockedAt: '2026-01-01' }, { leftAt: '2026-01-01' }, { quit: true },
    { droppedOut: true }, { dropped: true }, { isQuit: true }];
  const statusSpellings = [{ status: 'quit' }, { status: 'dropped' },
    { status: 'dropped_out' }, { status: 'left' }, { status: 'سابت' },
    { status: 'ترك' }, { status: 'تاركة' }, { status: 'مستبعدة' },
    { status: 'مستبعد' }, { status: 'ملغية' }, { status: 'ملغي' }];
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
  const liveSnap: any = buildParentPortalSnapshotForStudent(student, group, [past({})] as any, [group], [], []);
  assert.equal(liveSnap.attendance.present, 1);
}
console.log('ok portal/boody resurrection spellings');
console.log('review23Round41Boody20261221: all passed');
