/**
 * Review23 ROUND40 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-39. Fresh probing beyond R39: exclusion معادا/
 * دون/بغير/وسيبك من/وطلع…بره/بس هي وهو لأ were NULL and
 * «اعفي الكل وشيل هي وهو منهم» exempted ALL + DELETED Omar;
 * fronted «الكل إلا هي اعفيهم», bulk الجميع/كل واحد/كل العيال
 * and gender bulk البنات/الولاد NULL; correction أرشف قصدي
 * امسحها kept archive, امسح قصدي أرشفها kept DELETE, اعفي
 * قصدي أجل refused, الغي الجاية قصدي اللي بعدها / بتاعتها
 * قصدي بتاعته hit the REJECTED lesson, دفعت لا عمر دفع
 * recorded BOTH, حصة بكرة قصدي النهاردة / يوم الاتنين قصدي
 * التلات NULL; pronoun دول/هما كلهم marked only him, دول
 * دفعوا/اعفي هو بس/بتاعتهم NULL, ابعت ليهم asked who,
 * هي وهو حضروا وهي دفعت dropped the payment; Egyptian
 * مجاتش/اتغيبت/لغت/جات متأخر NULL, اعتذر عن حصته الجاية
 * marked TODAY's started lesson absent; عليها كام / فاضل
 * كام حصة NULL; portal disabled/expelled/withdrawn/blocked/
 * frozen/paused/revoked + active/enabled/visible:false and
 * Arabic مفصولة/محظور/منسحب resurrected.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round40Boody20261221.test.ts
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

// 1) Exclusion forms beyond R39: never NULL/inverted/deleting.
{
  for (const syn of ['معادا', 'دون', 'بغير'])
    assert.deepEqual(ids(cmd(`اعفي الكل ${syn} هي وهو`, histBoth)), ['lh'], syn);
  assert.deepEqual(ids(cmd('اعفي الكل وسيبك من هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل وطلع هي وهو بره', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي الكل بس هي وهو لأ', histBoth)), ['lh']);
  const shil = cmd('اعفي الكل وشيل هي وهو منهم', histBoth);
  assert.deepEqual(ids(shil), ['lh'], JSON.stringify(shil));
  assert.ok(!shil.actions.some((a: any) => a.type === 'delete_student'), JSON.stringify(shil));
  assert.deepEqual(ids(cmd('الكل إلا هي اعفيهم', histBoth)), ['l2', 'lh']);
  assert.deepEqual(ids(cmd('الكل ما عدا هي وهو الغيهم', histBoth)), ['lh']);
  assert.deepEqual(model('اعفي الكل معادا هي وهو', [
    { type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
    { type: 'exempt_lesson', lessonId: 'lh', label: 'x' }], histBoth)
    .map((a: any) => a.lessonId), ['lh']);
}
console.log('ok exclusion معادا/دون/شيل-منهم');

// 2) Bulk nouns + gender bulk.
{
  assert.deepEqual(ids(cmd('اعفي الجميع ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي كل واحد ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(ids(cmd('اعفي كل العيال ما عدا هي وهو', histBoth)), ['lh']);
  assert.deepEqual(sids(cmd('أرشف الجميع ما عدا جودي محمود')), ['s2', 's3']);
  assert.deepEqual(ids(cmd('اعفي البنات ما عدا جودي محمود')), ['lh']);
  assert.deepEqual(ids(cmd('اعفي البنات')), ['l4', 'lh']);
  assert.deepEqual(ids(cmd('اعفي الولاد')), ['l2']);
  assert.deepEqual(sids(cmd('أرشف البنات')), ['s1', 's3']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة للبنات')), ['s1', 's3']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة للولاد ما عدا عمر إيهاب')), []);
}
console.log('ok bulk nouns/gender');

// 3) Correction: archive↔delete verb, اعفي قصدي أجل, ordinal/
// possessive switch, لا + other payer, day correction.
{
  assert.deepEqual(cmd('أرشف جودي محمود قصدي امسحها').actions
    .map((a: any) => [a.type, a.studentId]), [['delete_student', 's1']]);
  assert.deepEqual(cmd('امسح جودي محمود قصدي أرشفها').actions
    .map((a: any) => [a.type, a.studentId]), [['archive_student', 's1']]);
  const rs = cmd('اعفي جودي محمود قصدي أجل حصتها الجاية لبعد بكرة 9 الصبح');
  assert.equal(rs.actions[0].type, 'reschedule_lesson', JSON.stringify(rs));
  assert.equal(rs.actions[0].lessonId, 'l4');
  assert.equal(rs.actions[0].date, '2026-12-20');
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود الجاية قصدي اللي بعدها')), ['l6']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود من حصتها الجاية قصدي اللي بعدها')), ['l6']);
  assert.deepEqual(ids(cmd('الغي بتاعتها قصدي بتاعته', histBoth)), ['l2']);
  assert.deepEqual(cmd('جودي محمود دفعت 200 لا عمر إيهاب دفع 300').actions
    .map((a: any) => [a.paymentId, a.amount]), [['p2', 300]]);
  const d = cmd('حصة لجودي محمود بكرة قصدي النهاردة 9 بالليل');
  assert.equal(d.actions[0].date, '2026-12-18', JSON.stringify(d));
  assert.equal(d.actions[0].time, '21:00', JSON.stringify(d));
  const w = cmd('حصة لجودي محمود يوم الاتنين 9 الصبح قصدي يوم التلات');
  assert.equal(w.actions[0].date, '2026-12-22', JSON.stringify(w));
  assert.equal(w.actions[0].time, '09:00', JSON.stringify(w));
}
console.log('ok correction verb/ordinal/day');

// 4) Pronouns: دول/هما كلهم pair, هو بس (only), بتاعتهم,
// ليهم portal, حضروا + وهي دفعت keeps payment.
{
  const att = (r: any) => r.actions.map((a: any) => a.attendance)
    .sort((x: any, y: any) => Object.keys(x)[0].localeCompare(Object.keys(y)[0]));
  assert.deepEqual(att(cmd('دول حضروا', histBoth)), [{ s1: 'present' }, { s2: 'present' }]);
  assert.deepEqual(att(cmd('هما كلهم حضروا', histBoth)), [{ s1: 'present' }, { s2: 'present' }]);
  assert.deepEqual(cmd('دول دفعوا 200', histBoth).actions
    .map((a: any) => a.paymentId).sort(), ['p1', 'p2']);
  assert.deepEqual(ids(cmd('اعفي هو بس', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('الغي بتاعتهم الجاية', histBoth)), ['l2', 'l4']);
  assert.deepEqual(sids(cmd('ابعت لينك البوابة ليهم', histBoth)), ['s1', 's2']);
  const mix = cmd('هي وهو حضروا وهي دفعت 200', histBoth);
  assert.deepEqual(mix.actions.map((a: any) => a.type).sort(),
    ['record_payment', 'save_lesson_report', 'save_lesson_report'], JSON.stringify(mix));
  assert.equal(mix.actions.find((a: any) => a.type === 'record_payment').paymentId, 'p1');
}
console.log('ok pronoun دول/بس/ليهم');

// 5) Egyptian: مجاتش/اتغيبت/لغت/جات متأخر; اعتذر/مش جاية
// about a FUTURE lesson never marks today's started absent.
{
  const att1 = (q: string) => cmd(q).actions.map((a: any) => a.attendance);
  assert.deepEqual(att1('جودي محمود مجاتش النهاردة'), [{ s1: 'absent' }]);
  assert.deepEqual(att1('جودي محمود اتغيبت النهاردة'), [{ s1: 'absent' }]);
  assert.deepEqual(att1('جودي محمود جات متأخر النهاردة'), [{ s1: 'late' }]);
  assert.deepEqual(ids(cmd('جودي محمود لغت حصة بكرة')), ['l4']);
  const ap = cmd('عمر إيهاب اعتذر عن حصته الجاية');
  assert.deepEqual(ap.actions.map((a: any) => [a.type, a.lessonId]),
    [['exempt_lesson', 'l2']], JSON.stringify(ap));
  const ap2 = cmd('جودي محمود اعتذرت عن حصة بكرة');
  assert.deepEqual(ap2.actions.map((a: any) => [a.type, a.lessonId]),
    [['exempt_lesson', 'l4']], JSON.stringify(ap2));
  const ap3 = cmd('جودي محمود مش جاية بكرة');
  assert.deepEqual(ap3.actions.map((a: any) => [a.type, a.lessonId]),
    [['exempt_lesson', 'l4']], JSON.stringify(ap3));
}
console.log('ok Egyptian مجاتش/اعتذر-future');

// 6) عليها كام / فاضل كام حصة answer locally, no card.
{
  const a = cmd('جودي محمود عليها كام؟');
  assert.ok(a && !a.actions.length && /600/.test(a.reply), JSON.stringify(a));
  const b = cmd('فاضل لجودي محمود كام حصة؟');
  assert.ok(b && !b.actions.length && /جودي|Judy/.test(b.reply) && /\d/.test(b.reply), JSON.stringify(b));
}
console.log('ok عليها كام/فاضل كام');

// 7) Portal/Boody resurrection spellings beyond R39.
{
  const { buildParentPortalSnapshotForStudent, publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const past = (extra: any) => ({ id: 'lp', groupId: 'g1', date: '2020-01-03', time: '20:00', status: 'completed', durationMinutes: 60, report: { studentAttendance: { s1: 'present' } }, ...extra });
  const spellings = [{ disabled: true }, { deactivated: true }, { erased: true },
    { wiped: true }, { terminated: true }, { expelled: true }, { withdrawn: true },
    { blocked: true }, { banned: true }, { frozen: true }, { paused: true },
    { onHold: true }, { revoked: true }, { portalRevoked: true },
    { isActive: false }, { active: false }, { enabled: false }, { visible: false }];
  for (const extra of spellings) {
    const snapP: any = buildParentPortalSnapshotForStudent(student, group, [past(extra)] as any, [group], [], []);
    assert.equal(snapP.attendance.present, 0, `lesson ${JSON.stringify(extra)}`);
    const deadGroup: any = { ...group, ...extra };
    const deadSnap: any = buildParentPortalSnapshotForStudent(student, deadGroup, [], [deadGroup], [], []);
    assert.equal(deadSnap.nextLesson, null, `group ${JSON.stringify(extra)}`);
  }
  const statusSpellings = [{ status: 'disabled' }, { status: 'expelled' },
    { status: 'withdrawn' }, { status: 'blocked' }, { status: 'frozen' },
    { status: 'paused' }, { status: 'مفصولة' }, { status: 'محظور' },
    { status: 'مجمد' }, { status: 'متوقف' }, { status: 'منسحب' },
    { status: 'منسحبة' }, { status: 'مطرود' }, { status: 'معطل' }];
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
console.log('review23Round40Boody20261221: all passed');
