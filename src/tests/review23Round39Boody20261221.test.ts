/**
 * Review23 ROUND39 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-38. Fresh probing beyond R38: exclusion synonyms
 * خلا/ما خلا/حاشا/من دون/بدون/بلا + بس مش/وسيب/وخلي/fronted
 * ما عدا were NULL or INVERTED (أرشف كل الطلاب خلا جودي archived
 * ONLY her, portal للكل بدون عمر sent ONLY Omar, كل حصص خلا
 * الجاية included الجاية); day-scoped «اعفي كل اللي عندهم حصة
 * بكرة ما عدا هي» exempted HER; كل حصص ما عدا بتاعة بكرة/يوم
 * الاتنين asked; ما عدا بتاعتها وبتاعته asked; الغي حصتها لا
 * حصته hit his STARTED lesson; أرشفها/امسحها قصدي أرشفه/امسحه
 * asked who, ابعت ليها قصدي ليه sent to HER; سجل 200 لX قصدي
 * لY 300 NULL; قصدي ما تلغيش أجلها claimed no next lesson,
 * ما تعفيهاش الغيها refused; time-fraction correction قصدي 9
 * ونص NULL, double-لا date NULL, دفعت 200 لا لا 300 recorded
 * the REJECTED 200; triple multi: trailing «جودي حسام دفعت
 * 200» became a CANCEL of her lesson, حضرت+اعفيها+دفعت dropped
 * the payment, exclusion-bulk+payment clause carded nobody;
 * Egyptian عفي/جات/جت NULL, ما جاتش refused, حضرت متأخرة
 * asked; هما الاتنين حضروا marked only him, الغي بتاعتها
 * وبتاعته dropped his, أرشف الاتنين ما عدا هو archived HIM;
 * portal/Boody resurrection: gone/purged/void/bin/hidden/
 * inactive/suspended spellings still published/acted.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round39Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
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
    { id: 'l7', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-23', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l8', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-22', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh2', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-24', time: '17:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p3', studentId: 's3', groupId: 'g3', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[], h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q, { history: h } as any).actions as any[];
const ids = (r: any) => (r?.actions || []).map((a: any) => a.lessonId).sort();
const sids = (r: any) => (r?.actions || []).map((a: any) => a.studentId).sort();
const histBoth = [
  { role: 'user', text: 'جودي محمود وعمر إيهاب عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وعمر إيهاب حصته الجاية بكرة.' },
];

// 1) Exclusion synonyms/forms beyond R38: never NULL/inverted.
{
  for (const syn of ['خلا', 'ما خلا', 'حاشا', 'من دون', 'بدون', 'بلا'])
    assert.deepEqual(ids(cmd(`اعفي الكل ${syn} هي وهو`, histBoth)), ['lh'], syn);
  assert.deepEqual(ids(cmd('اعفي الكل بس مش هي', histBoth)), ['l2', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الكل بس مش هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل وسيب هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل وسيب جودي محمود')), ['l2', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الكل وخلي هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل وسيبها هي', histBoth)), ['l2', 'lh']);
  assert.deepEqual(sids(cmd('أرشف كل الطلاب خلا جودي محمود')), ['s2', 's3']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة للكل بدون عمر إيهاب')), ['s1', 's3']);
  const att = cmd('جودي محمود وعمر إيهاب حضروا خلا عمر إيهاب');
  assert.deepEqual(att.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att));
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود خلا الجاية')), ['l6', 'l7']);
  // Fronted exclusion + كلهم/كل الطلاب ... verb-last forms.
  assert.deepEqual(ids(cmd('ما عدا جودي محمود اعفي الكل')), ['l2', 'lh']);
  assert.deepEqual(sids(cmd('ما عدا عمر إيهاب ابعت لينك البوابة للكل')), ['s1', 's3']);
  assert.deepEqual(ids(cmd('كلهم ما عدا هي اعفيهم', histBoth)), ['l2']);
  assert.deepEqual(sids(cmd('كل الطلاب ما عدا هي أرشفهم', histBoth)), ['s2', 's3']);
  // Model guard mirrors the synonyms.
  assert.deepEqual(model('اعفي الكل خلا هي وهو', [
    { type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
    { type: 'exempt_lesson', lessonId: 'lh', label: 'x' }], histBoth)
    .map((a: any) => a.lessonId), ['lh']);
  assert.deepEqual(model('الغي كل حصص جودي محمود خلا الجاية', [
    { type: 'cancel_lesson', lessonId: 'l4', label: 'x' },
    { type: 'cancel_lesson', lessonId: 'l6', label: 'x' }])
    .map((a: any) => a.lessonId), ['l6']);
}
console.log('ok exclusion synonyms/fronted');

// 2) Day-scoped bulk (inverted), كل حصص ما عدا بتاعة <day>,
// possessive exclusion set بتاعتها وبتاعته.
{
  assert.deepEqual(ids(cmd('اعفي كل اللي عندهم حصة بكرة ما عدا هي', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('الغي كل اللي عندهم حصة بكرة ما عدا عمر إيهاب')), ['l4']);
  assert.deepEqual(ids(cmd('اعفي كل اللي عندهم حصة بكرة')), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود ما عدا بتاعة بكرة')), ['l6', 'l7']);
  assert.deepEqual(ids(cmd('الغي كل حصص جودي محمود ما عدا بتاعة يوم الاتنين')), ['l4', 'l7']);
  assert.deepEqual(ids(cmd('اعفي الكل ما عدا بتاعتها وبتاعته', histBoth)), ['lh']);
  assert.deepEqual(model('الغي كل حصص جودي محمود ما عدا بتاعة بكرة', [
    { type: 'cancel_lesson', lessonId: 'l4', label: 'x' },
    { type: 'cancel_lesson', lessonId: 'l6', label: 'x' }])
    .map((a: any) => a.lessonId), ['l6']);
}
console.log('ok day-scoped/بتاعة-day exclusion');

// 3) Possessive لا switch (started lesson!) + pronoun-verb
// correction on archive/delete/portal.
{
  assert.deepEqual(ids(cmd('الغي حصتها لا حصته', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('اعفي حصته لا حصتها', histBoth)), ['l4']);
  assert.deepEqual(sids(cmd('أرشفها قصدي أرشفه', histBoth)), ['s2']);
  assert.deepEqual(sids(cmd('امسحها قصدي امسحه', histBoth)), ['s2']);
  assert.equal(cmd('امسحها قصدي امسحه', histBoth).actions[0].type, 'delete_student');
  assert.deepEqual(sids(cmd('ابعت لينك البوابة ليها قصدي ليه', histBoth)), ['s2']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة ليه قصدي ليها', histBoth)), ['s1']);
}
console.log('ok possessive-لا + pronoun correction');

// 4) سجل student+amount switch; قصدي ما تلغيش/ما تعفيهاش.
{
  assert.deepEqual(cmd('سجل 200 لجودي محمود قصدي لعمر إيهاب 300').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p2', 300]]);
  assert.deepEqual(cmd('سجل لجودي محمود 200 قصدي لعمر إيهاب 300').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p2', 300]]);
  const rs = cmd('الغي حصة جودي محمود الجاية قصدي ما تلغيش أجلها لبعد بكرة 9 الصبح');
  assert.equal(rs.actions[0].type, 'reschedule_lesson', JSON.stringify(rs));
  assert.equal(rs.actions[0].date, '2026-12-20');
  const cx = cmd('اعفي جودي محمود من حصتها الجاية قصدي ما تعفيهاش الغيها');
  assert.deepEqual(cx.actions.map((a: any) => [a.type, a.lessonId]),
    [['cancel_lesson', 'l4']], JSON.stringify(cx));
}
console.log('ok سجل switch + ما تلغيش correction');

// 5) Time-fraction correction, double-لا date, لا لا amount.
{
  const a = cmd('حصة لجودي محمود بكرة 9 قصدي 9 ونص الصبح');
  assert.equal(a.actions[0].time, '09:30', JSON.stringify(a));
  assert.equal(a.actions[0].date, '2026-12-19');
  const b = cmd('حصة لجودي محمود بكرة 9 إلا ربع قصدي 9 وربع الصبح');
  assert.equal(b.actions[0].time, '09:15', JSON.stringify(b));
  const c = cmd('حصة لجودي محمود بكرة 9 لا 9 ونص الصبح');
  assert.equal(c.actions[0].time, '09:30', JSON.stringify(c));
  const d = cmd('حصة لجودي محمود بكرة 9 الصبح لا بعد بكرة لا بكرة 10 الصبح');
  assert.equal(d.actions[0].date, '2026-12-19', JSON.stringify(d));
  assert.equal(d.actions[0].time, '10:00', JSON.stringify(d));
  assert.deepEqual(cmd('جودي محمود دفعت 200 لا لا 300').actions
    .map((x: any) => [x.paymentId, x.amount]), [['p1', 300]]);
}
console.log('ok time-fraction/double-لا correction');

// 6) Triple multi-intent: trailing named payment never becomes
// a cancel, implied-subject payment never dropped, exclusion
// bulk + payment clause both card.
{
  const tri = cmd('اعفي جودي محمود من حصتها الجاية والغي حصة عمر إيهاب الجاية وجودي حسام دفعت 200');
  assert.deepEqual(tri.actions.map((a: any) => a.type).sort(),
    ['cancel_lesson', 'exempt_lesson', 'record_payment'], JSON.stringify(tri));
  assert.equal(tri.actions.find((a: any) => a.type === 'record_payment').paymentId, 'p3');
  assert.equal(tri.actions.find((a: any) => a.type === 'cancel_lesson').lessonId, 'l2');
  const drop = cmd('جودي محمود حضرت واعفيها من حصتها الجاية ودفعت 200');
  assert.deepEqual(drop.actions.map((a: any) => a.type).sort(),
    ['exempt_lesson', 'record_payment', 'save_lesson_report'], JSON.stringify(drop));
  const mix = cmd('الغي حصص الكل الجاية ما عدا هي وهو وجودي حسام دفعت 200', histBoth);
  assert.deepEqual(mix.actions.map((a: any) => a.type).sort(),
    ['cancel_lesson', 'record_payment'], JSON.stringify(mix));
  assert.equal(mix.actions.find((a: any) => a.type === 'cancel_lesson').lessonId, 'lh');
}
console.log('ok triple multi-intent');

// 7) Egyptian verbs: عفي (no ا), جات/جت/ما جاتش, حضرت متأخرة.
{
  assert.deepEqual(ids(cmd('عفي جودي محمود من حصتها الجاية')), ['l4']);
  assert.deepEqual(ids(cmd('عفيها من حصتها الجاية', histBoth)), ['l4']);
  const att = cmd('جودي محمود جات النهاردة');
  assert.deepEqual(att.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att));
  const att2 = cmd('جودي محمود جت النهاردة');
  assert.deepEqual(att2.actions.map((a: any) => a.attendance), [{ s1: 'present' }], JSON.stringify(att2));
  const att3 = cmd('جودي محمود ما جاتش النهاردة');
  assert.deepEqual(att3.actions.map((a: any) => a.attendance), [{ s1: 'absent' }], JSON.stringify(att3));
  const att4 = cmd('جودي محمود حضرت متأخرة');
  assert.deepEqual(att4.actions.map((a: any) => a.attendance), [{ s1: 'late' }], JSON.stringify(att4));
}
console.log('ok Egyptian عفي/جات/متأخرة');

// 8) Pronoun-pair drops/inversions: هما الاتنين, بتاعتها
// وبتاعته, الاتنين ما عدا.
{
  const both = cmd('هما الاتنين حضروا', histBoth);
  assert.deepEqual(both.actions.map((a: any) => a.attendance).sort((x: any, y: any) =>
    Object.keys(x)[0].localeCompare(Object.keys(y)[0])),
    [{ s1: 'present' }, { s2: 'present' }], JSON.stringify(both));
  const pay = cmd('هما الاتنين دفعوا 200', histBoth);
  assert.deepEqual(pay.actions.map((a: any) => a.paymentId).sort(), ['p1', 'p2'], JSON.stringify(pay));
  assert.deepEqual(ids(cmd('الغي بتاعتها وبتاعته الجاية', histBoth)), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('الغي بتاعته وبتاعتها الجاية', histBoth)), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('اعفي الاتنين ما عدا هي', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('اعفيهم الاتنين ما عدا هو', histBoth)), ['l4']);
  assert.deepEqual(ids(cmd('الغي الاتنين ما عدا هي', histBoth)), ['l2']);
  assert.deepEqual(sids(cmd('أرشف الاتنين ما عدا هو', histBoth)), ['s1']);
}
console.log('ok pronoun-pair');

// 9) Portal/Boody resurrection spellings beyond R38:
// gone/purged/void/bin/hidden/inactive/suspended.
{
  const { buildParentPortalSnapshotForStudent, publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const past = (extra: any) => ({ id: 'lp', groupId: 'g1', date: '2020-01-03', time: '20:00', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } }, ...extra });
  const spellings = [{ gone: true }, { isGone: true }, { purged: true }, { voided: true },
    { bin: true }, { inBin: true }, { recycled: true }, { hidden: true }, { isHidden: true },
    { inactive: true }, { suspended: true }, { hiddenAt: '2026-12-01' },
    { suspendedAt: '2026-12-01' }, { inactiveAt: '2026-12-01' }];
  for (const extra of spellings) {
    const snapP: any = buildParentPortalSnapshotForStudent(student, group, [past(extra)] as any, [group], [], []);
    assert.equal(snapP.attendance.present, 0, `lesson ${JSON.stringify(extra)}`);
    const deadGroup: any = { ...group, ...extra };
    const deadSnap: any = buildParentPortalSnapshotForStudent(student, deadGroup, [], [deadGroup], [], []);
    assert.equal(deadSnap.nextLesson, null, `group ${JSON.stringify(extra)}`);
  }
  const statusSpellings = [{ status: 'gone' }, { status: 'purged' }, { status: 'void' },
    { status: 'hidden' }, { status: 'inactive' }, { status: 'suspended' },
    { status: 'موقوفة' }, { status: 'مفصول' }, { status: 'غير نشط' },
    { status: 'archived_student' }, { status: 'deleted_student' }];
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
console.log('review23Round39Boody20261221: all passed');
