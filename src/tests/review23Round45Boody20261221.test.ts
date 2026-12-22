/**
 * Review23 ROUND45 — Boody/students/portal. NEW only, deduped
 * vs rounds 1-44. Fresh probing: excused-absence reasons
 * (عندها عذر/ظرف، تعبانة، مسافرة، في المستشفى، عندها امتحان،
 * مش هتقدر تيجي) NULL, وصلت متأخر/عمر وصل متأخر/اتأخر NULL,
 * سابت الحصة بدري/دخلت وخرجت/مشيت قبل ما نخلص NULL, رجعت
 * بعد غياب marked ABSENT, حضرت النهاردة بعد غياب asked
 * حاضر ولا غايب, رجعت الدرس/رجعت تاني/عادت/استأنفت NULL for
 * archived AND active; سددت جزء من حسابها recorded the FULL
 * 600, دفعت جزء من الفلوس NULL, عليها 200 بس/باقي 200 بس
 * NULL; رقمها الجديد/حدث رقم, طلعت سنة سادسة/دخلت سنة ستة,
 * حول/انقل على مجموعة/ودي مجموعة NULL; instant حسابها كام/
 * مطلوب منها كام/حسابها خالص/مين لسه ما دفعش/مين دفع ومين لا/
 * الكل دفع/ليها فلوس عندي/دافعة مقدم NULL, الطالبات دفعوا
 * listed Omar (male), «عندها حصة النهاردة؟» for Judy Mahmoud
 * listed Judy Hossam's lesson (any-token name match); portal
 * on_leave/إجازة/postponed/مؤجلة/deferred/beurlaubt + flags/
 * stamps resurrected in Boody, publish, sweep and mint alike
 * (paused family already gone since R40/R44).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round45Boody20261221.test.ts
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseLocalCommand,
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
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '21:15', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p3', studentId: 's3', groupId: 'g3', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, s: any = snap): any => parseLocalCommand(q, s, null, []);
const atts = (r: any) => (r?.actions || []).filter((a: any) => a.type === 'save_lesson_report')
  .map((a: any) => [a.lessonId, a.attendance]);
const pays = (r: any) => (r?.actions || []).filter((a: any) => a.type === 'record_payment')
  .map((a: any) => [a.paymentId, a.amount]);

// 1) Excused-absence reasons / late / left-early / back-after-absence.
{
  for (const q of ['جودي محمود عندها عذر النهاردة', 'جودي محمود عندها ظرف النهاردة',
    'جودي محمود حصلها ظرف النهاردة', 'جودي محمود تعبانة النهاردة',
    'جودي محمود مسافرة النهاردة', 'جودي محمود في المستشفى النهاردة',
    'جودي محمود عندها امتحان النهاردة', 'جودي محمود مش هتقدر تيجي النهاردة',
    'جودي محمود مش هتعرف تيجي النهاردة'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'absent' }]], q);
  assert.deepEqual(atts(cmd('عمر إيهاب تعبان النهاردة')), [['lo0', { s2: 'absent' }]]);
  assert.deepEqual(atts(cmd('عمر إيهاب مسافر النهاردة')), [['lo0', { s2: 'absent' }]]);
  for (const q of ['جودي محمود وصلت متأخر النهاردة', 'جودي محمود وصلت متأخرة النهاردة'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'late' }]], q);
  assert.deepEqual(atts(cmd('عمر إيهاب وصل متأخر النهاردة')), [['lo0', { s2: 'late' }]]);
  assert.deepEqual(atts(cmd('عمر إيهاب اتأخر النهاردة')), [['lo0', { s2: 'late' }]]);
  for (const q of ['جودي محمود سابت الحصة بدري النهاردة',
    'جودي محمود دخلت وخرجت النهاردة', 'جودي محمود مشيت قبل ما نخلص النهاردة',
    'جودي محمود رجعت بعد غياب', 'جودي محمود حضرت النهاردة بعد غياب',
    'جودي محمود رجعت النهاردة'])
    assert.deepEqual(atts(cmd(q)), [['l5', { s1: 'present' }]], q);
  // Future/negation/question never card today's attendance.
  for (const q of ['جودي محمود هتسافر بكرة', 'جودي محمود مش تعبانة النهاردة',
    'جودي محمود تعبانة النهاردة؟', 'جودي محمود ما عندهاش عذر النهاردة']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length, `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok excused/late/left-early/back');

// 2) Return: archived -> unarchive card; active -> truth, no
// card; future/negation never unarchive now.
{
  const arch: any = JSON.parse(JSON.stringify(base));
  arch.students[0].status = 'archived'; arch.students[0].archived = true;
  const snapA = buildAssistantSnapshot(arch, new Date(2026, 11, 18, 10, 0));
  for (const q of ['جودي محمود رجعت الدرس', 'جودي محمود رجعت تاني',
    'جودي محمود عادت للدرس', 'جودي محمود استأنفت الدروس',
    'جودي محمود كملت معايا تاني']) {
    const r = cmd(q, snapA);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId]),
      [['unarchive_student', 's1']], `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['جودي محمود رجعت الدرس', 'جودي محمود رجعت تاني']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /جودي محمود/.test(r.reply),
      `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['جودي محمود هترجع من الأسبوع الجاي', 'جودي محمود ما رجعتش']) {
    const r = cmd(q, snapA);
    assert.ok(r && !r.actions.length, `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok return/unarchive');

// 3) Partial payment without amount never records full;
// عليها 200 بس is a discrepancy note, never a payment.
{
  for (const q of ['جودي محمود سددت جزء من حسابها', 'جودي محمود دفعت جزء من الفلوس',
    'جودي محمود دفعت جزء من اللي عليها']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /كام|مبلغ/.test(r.reply),
      `${q} -> ${JSON.stringify(r)}`);
  }
  assert.deepEqual(pays(cmd('جودي محمود دفعت جزء 200')), [['p1', 200]]);
  for (const q of ['جودي محمود عليها 200 بس', 'جودي محمود باقي 200 بس',
    'جودي محمود عليها 200 بس من 600']) {
    const r = cmd(q);
    assert.ok(r && !r.actions.length && /600/.test(r.reply) && /200/.test(r.reply),
      `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok partial/discrepancy');

// 4) Phone / grade / move synonyms.
{
  for (const q of ['جودي محمود رقمها الجديد 01009998888',
    'حدث رقم جودي محمود 01009998888']) {
    const r = cmd(q);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId, a.parentPhone]),
      [['update_student', 's1', '01009998888']], `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['جودي محمود طلعت سنة سادسة', 'جودي محمود دخلت سنة ستة']) {
    const r = cmd(q);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId, a.grade]),
      [['update_student', 's1', 'Grade 6']], `${q} -> ${JSON.stringify(r)}`);
  }
  for (const q of ['حول جودي محمود على مجموعة جودي حسام',
    'انقل جودي محمود على مجموعة جودي حسام', 'ودي جودي محمود مجموعة جودي حسام']) {
    const r = cmd(q);
    assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.studentId, a.groupId]),
      [['move_student', 's1', 'g3']], `${q} -> ${JSON.stringify(r)}`);
  }
}
console.log('ok phone/grade/move');

// 5) Instant debt answers + gender bulk + named-today identity.
{
  for (const q of ['جودي محمود حسابها كام؟', 'جودي محمود مطلوب منها كام؟',
    'جودي محمود حسابها خالص؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /600/.test(r), `${q} -> ${r}`);
  }
  for (const q of ['جودي محمود ليها فلوس عندي؟', 'جودي محمود دافعة مقدم؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /جودي محمود/.test(r), `${q} -> ${r}`);
  }
  for (const q of ['مين لسه ما دفعش؟', 'مين دفع ومين لا؟', 'الكل دفع؟']) {
    const r = localInstantAnswer(q, snap, []);
    assert.ok(r && /جودي محمود/.test(r) && /عمر إيهاب/.test(r), `${q} -> ${r}`);
  }
  const girls = localInstantAnswer('الطالبات دفعوا؟', snap, []);
  assert.ok(girls && /جودي محمود/.test(girls) && /جودي حسام/.test(girls)
    && !/عمر/.test(girls), String(girls));
  const boys = localInstantAnswer('الطلاب دفعوا؟', snap, []);
  assert.ok(boys && /عمر إيهاب/.test(boys) && !/جودي/.test(boys), String(boys));
  // Judy Mahmoud has NO lesson today (hers is tomorrow); the
  // answer must never list Judy Hossam's 08:30 lesson as hers.
  const today = localInstantAnswer('جودي محمود عندها حصة النهاردة؟', snap, []);
  assert.ok(today && !/Judy Hossam|08:30/.test(today), String(today));
}
console.log('ok instant debt/gender/named-today');

// 6) Portal on-leave/postponed family gone everywhere.
{
  const { publishParentPortalSnapshotForStudentNow } =
    await import('../services/parentPortalSnapshotPublisher');
  const { isPortalStudentGoneRecord } = await import('../shared/parentPortalToken');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const student: any = { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', grade: 'Grade 5' };
  const group: any = { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '20:00' }], pricePerSession: 150, sessionCount: 8 };
  const spellings = [
    { status: 'on_leave' }, { status: 'إجازة' }, { status: 'في إجازة' },
    { status: 'postponed' }, { status: 'مؤجلة' }, { status: 'مؤجل' },
    { status: 'deferred' }, { status: 'beurlaubt' },
    { onLeave: true }, { isOnLeave: true }, { postponed: true },
    { deferred: true },
    { onLeaveAt: '2026-12-01' }, { postponedAt: '2026-12-01' },
    { deferredAt: '2026-12-01' },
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
  for (const st of ['on_leave', 'إجازة', 'postponed', 'مؤجلة', 'deferred', 'beurlaubt'])
    assert.throws(() => assertPortalStudentNotArchived(st), /مؤرشف/, st);
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.equal(isPortalStudentGoneRecord({ status: 'active' }), false);
  assert.equal(isPortalStudentGoneRecord({ onLeave: false }), false);
  assert.equal(isPortalStudentGoneRecord({ postponedAt: '' }), false);
}
console.log('ok portal on-leave/postponed');
console.log('review23Round45Boody20261221: all passed');
