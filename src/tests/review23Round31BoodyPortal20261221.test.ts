/**
 * Review23 ROUND31 — Boody + students/portal. NEW only, deduped
 * against rounds 1-30. Own file, NOT wired into package.json.
 * Leads from R30 partials: (1) pronoun two-clause attendance
 * «هي غابت امبارح وحضرت النهاردة» kept only the absent half;
 * (2) group no-anchor parity answer «أسبوع ب» parsed locally but
 * the validator dropped the card (group never named in the
 * answer); (3) unconfirmed move card then «اعمله حصة» asked
 * «حصة مين» / booked the OLD group and the new card replaced
 * (lost) the move; (4) 3+ clause attendance dropped «أول
 * امبارح» (read as امبارح).
 * Fresh: payment/cancel clause dropped beside attendance,
 * «لا قصدي حضرت» contradiction-asked, «مش جودي اللي غابت دي
 * عمر حضر» marked Omar absent yesterday, plural two-clause
 * missing halves, هي/هو in one breath, ما غابتش+حضرت refused
 * as a negation, من يومين contradiction, validator date-swap.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';
import { validateParityAction, parityLabel, isDangerousBoodyAction } from '../utils/boodyParity';

// Friday 2026-12-18 10:00 (same fixture family as rounds 27-30).
const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's4', name: 'Karim Adel', nameAr: 'كريم عادل', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
  ],
  lessons: [
    { id: 'l3', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 1, totalSessionsInPackage: 4 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-17', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-16', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 8 },
    { id: 'l7', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-17', time: '18:00', status: 'completed', durationMinutes: 60, sessionNumber: 0, totalSessionsInPackage: 4 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p4', studentId: 's4', groupId: 'g2', amountDue: 800, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
};
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[], h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q, { history: h } as any).actions as any[];
const localCard = (q: string, h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: cmd(q, h)?.actions || [] }),
    snap, q, { local: true, history: h } as any).actions as any[];
const att = (r: any) => (r?.actions || []).map((a: any) => [a.type, a.lessonId, a.attendance]).sort();
const histJudy = [
  { role: 'user', text: 'جودي محمود عندها حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة.' },
];
const histOmar = [
  { role: 'user', text: 'عمر إيهاب دفع كام؟' },
  { role: 'assistant', text: 'عمر إيهاب عليه 600.' },
];
const histBoth = [...histJudy, ...histOmar];

// 1) Lead 1: pronoun two-clause attendance — BOTH halves, and
// the card survives the validator (pronoun grounding).
{
  assert.deepEqual(att(cmd('هي غابت امبارح وحضرت النهاردة', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }]]);
  assert.equal(localCard('هي غابت امبارح وحضرت النهاردة', histJudy).length, 2,
    'pronoun attendance survives validator');
  assert.deepEqual(att(cmd('هي حضرت النهاردة وغابت امبارح', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }]]);
  assert.deepEqual(att(cmd('هو حضر النهاردة وغاب امبارح', histOmar)),
    [['save_lesson_report', 'l3', { s2: 'present' }],
     ['save_lesson_report', 'l7', { s2: 'absent' }]]);
  assert.deepEqual(att(cmd('هي غابت امبارح بس حضرت النهاردة', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }]]);
  // Bare verb-gender clause, no pronoun word at all.
  assert.deepEqual(att(cmd('غابت امبارح وحضرت النهاردة', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }]]);
  // هي + هو in one breath: each clause its own student.
  assert.deepEqual(att(cmd('هي غابت امبارح وهو حضر النهاردة', histBoth)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l3', { s2: 'present' }]]);
  assert.deepEqual(att(cmd('جودي محمود غابت امبارح وهو حضر النهاردة', histBoth)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l3', { s2: 'present' }]]);
  assert.deepEqual(att(cmd('هي غابت امبارح وعمر إيهاب حضر النهاردة', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l3', { s2: 'present' }]]);
  // No history, no name: ask, never guess a student.
  const noHist = cmd('هي غابت امبارح وحضرت النهاردة');
  assert.ok(!noHist || !(noHist.actions || []).length, JSON.stringify(noHist));
  // Model date-swap stripped: absent belongs to yesterday.
  assert.equal(model('هي غابت امبارح وحضرت النهاردة',
    [{ type: 'save_lesson_report', lessonId: 'l5', attendance: { s1: 'absent' } }], histJudy).length, 0,
    'model swapped attendance date stripped');
  assert.equal(model('هي غابت امبارح وحضرت النهاردة',
    [{ type: 'save_lesson_report', lessonId: 'l0', attendance: { s1: 'absent' } },
     { type: 'save_lesson_report', lessonId: 'l5', attendance: { s1: 'present' } }], histJudy).length, 2);
}
console.log('ok pronoun attendance');

// 2) Lead 4: 3+ clauses — أول امبارح is its own day (-2).
{
  assert.deepEqual(att(cmd('جودي محمود غابت أول امبارح وغابت امبارح وحضرت النهاردة')),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }],
     ['save_lesson_report', 'l6', { s1: 'absent' }]]);
  assert.deepEqual(att(cmd('جودي محمود حضرت أول امبارح وغابت امبارح واتأخرت النهاردة')),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'late' }],
     ['save_lesson_report', 'l6', { s1: 'present' }]]);
  assert.deepEqual(att(cmd('هي غابت أول امبارح وغابت امبارح وحضرت النهاردة', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l5', { s1: 'present' }],
     ['save_lesson_report', 'l6', { s1: 'absent' }]]);
  assert.equal(localCard('جودي محمود غابت أول امبارح وغابت امبارح وحضرت النهاردة').length, 3);
  // Single أول امبارح / من يومين never land on yesterday.
  assert.deepEqual(att(cmd('جودي محمود غابت أول امبارح')),
    [['save_lesson_report', 'l6', { s1: 'absent' }]]);
  assert.deepEqual(att(cmd('جودي محمود غابت من يومين وحضرت النهاردة')),
    [['save_lesson_report', 'l5', { s1: 'present' }],
     ['save_lesson_report', 'l6', { s1: 'absent' }]]);
  // Three students, three clauses, own dates.
  assert.deepEqual(att(cmd('جودي محمود غابت امبارح وعمر إيهاب حضر النهاردة وكريم عادل غاب النهاردة')),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l3', { s2: 'present', s4: 'absent' }]]);
  // Plural two-clause: every named student gets BOTH halves.
  assert.deepEqual(att(cmd('جودي محمود وعمر إيهاب غابوا امبارح وحضروا النهاردة')),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l3', { s2: 'present' }],
     ['save_lesson_report', 'l5', { s1: 'present' }],
     ['save_lesson_report', 'l7', { s2: 'absent' }]]);
  assert.deepEqual(att(cmd('جودي محمود وعمر إيهاب وكريم عادل غابوا امبارح وحضروا النهاردة')),
    [['save_lesson_report', 'l0', { s1: 'absent' }],
     ['save_lesson_report', 'l3', { s2: 'present', s4: 'present' }],
     ['save_lesson_report', 'l5', { s1: 'present' }],
     ['save_lesson_report', 'l7', { s2: 'absent', s4: 'absent' }]]);
}
console.log('ok 3+ clause attendance');

// 3) Fresh: correction / negation / wrong-target attendance.
{
  // «لا قصدي حضرت» — the correction wins, no contradiction ask.
  assert.deepEqual(att(cmd('جودي محمود غابت امبارح لا قصدي حضرت امبارح')),
    [['save_lesson_report', 'l0', { s1: 'present' }]]);
  assert.deepEqual(att(cmd('هي غابت امبارح لا قصدي حضرت امبارح', histJudy)),
    [['save_lesson_report', 'l0', { s1: 'present' }]]);
  // Correction switches the student, Judy is NOT marked.
  assert.deepEqual(att(cmd('جودي محمود غابت امبارح لا قصدي عمر إيهاب غاب امبارح')),
    [['save_lesson_report', 'l7', { s2: 'absent' }]]);
  // «مش جودي اللي غابت دي عمر حضر» — Omar present today only.
  assert.deepEqual(att(cmd('مش جودي محمود اللي غابت امبارح دي عمر إيهاب حضر النهاردة')),
    [['save_lesson_report', 'l3', { s2: 'present' }]]);
  // ما غابتش is a statement, not a refusal; حضرت still marks.
  assert.deepEqual(att(cmd('جودي محمود ما غابتش امبارح حضرت النهاردة')),
    [['save_lesson_report', 'l5', { s1: 'present' }]]);
  const negOnly = cmd('جودي محمود ما غابتش امبارح');
  assert.equal(negOnly.actions.length, 0);
  assert.ok(/مش هسجل غياب/.test(negOnly.reply), negOnly.reply);
  // ما حضرتش = absent, honestly.
  assert.deepEqual(att(cmd('جودي محمود ما حضرتش النهاردة')),
    [['save_lesson_report', 'l5', { s1: 'absent' }]]);
}
console.log('ok correction/negation attendance');

// 4) Fresh: payment / cancel clause beside attendance never drops.
{
  const r1 = cmd('جودي محمود غابت امبارح وحضرت النهاردة ودفعت 200');
  assert.deepEqual(r1.actions.map((a: any) => a.type).sort(),
    ['record_payment', 'save_lesson_report', 'save_lesson_report'], JSON.stringify(r1));
  assert.deepEqual(r1.actions.filter((a: any) => a.type === 'record_payment')
    .map((a: any) => [a.paymentId, a.amount]), [['p1', 200]]);
  assert.equal(localCard('جودي محمود غابت امبارح وحضرت النهاردة ودفعت 200').length, 3,
    'attendance+payment survives validator');
  const r2 = cmd('هي دفعت 200 وغابت امبارح', histJudy);
  assert.deepEqual(r2.actions.map((a: any) => a.type).sort(),
    ['record_payment', 'save_lesson_report'], JSON.stringify(r2));
  const r3 = cmd('جودي محمود حضرت النهاردة ودفعت اللي عليها');
  assert.ok(r3.actions.some((a: any) => a.type === 'record_payment' && a.amount === 2000),
    JSON.stringify(r3)); // 2100 due - 100 paid, never invented
  const r4 = cmd('الغي حصة جودي محمود بكرة وغابت امبارح');
  assert.deepEqual(r4.actions.map((a: any) => [a.type, a.lessonId]).sort(),
    [['cancel_lesson', 'l4'], ['save_lesson_report', 'l0']], JSON.stringify(r4));
  assert.equal(localCard('الغي حصة جودي محمود بكرة وغابت امبارح').length, 2);
}
console.log('ok attendance multi-intent');

// 5) Lead 2: group no-anchor parity answer wiring — local card,
/// validator, model flip strip, parity op, bare «ب».
{
  const snap2 = buildAssistantSnapshot(
    { ...base, lessons: base.lessons.filter((l: any) => l.groupId !== 'g2') },
    new Date(2026, 11, 18, 10, 0));
  const cmd2 = (q: string, h: any[] = []): any => parseLocalCommand(q, snap2, null, h);
  const ask: any = cmd2('خلي مجموعة عمر إيهاب كل أسبوعين');
  assert.equal(ask.actions.length, 0);
  assert.ok(/أسبوع أ ولا أسبوع ب/.test(ask.reply), ask.reply);
  const hist = [
    { role: 'user', text: 'خلي مجموعة عمر إيهاب كل أسبوعين' },
    { role: 'assistant', text: ask.reply },
  ];
  const card2 = (q: string, h: any[] = hist): any[] =>
    parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: cmd2(q, h)?.actions || [] }),
      snap2, q, { local: true, history: h } as any).actions as any[];
  for (const [ans, want] of [['أسبوع ب', 'biweekly_b'], ['أسبوع أ', 'biweekly_a'], ['ب', 'biweekly_b']] as const) {
    assert.deepEqual(cmd2(ans, hist).actions
      .map((a: any) => [a.type, a.groupId, a.scheduleRecurrence]),
      [['update_group', 'g2', want]], ans);
    const card = card2(ans);
    assert.equal(card.length, 1, `validator keeps group parity answer: ${ans}`);
    assert.ok(new RegExp(want === 'biweekly_b' ? 'أسبوع ب' : 'أسبوع أ').test(card[0].label), card[0].label);
    assert.equal(isDangerousBoodyAction(card[0]), true);
  }
  // Model: flipped parity stripped, said parity kept, wrong group stripped.
  const model2 = (actions: any[]): any[] =>
    parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap2, 'أسبوع ب', { history: hist } as any).actions as any[];
  assert.equal(model2([{ type: 'update_group', groupId: 'g2', scheduleRecurrence: 'biweekly_a' }]).length, 0,
    'model flipped group parity stripped');
  assert.equal(model2([{ type: 'update_group', groupId: 'g2', scheduleRecurrence: 'biweekly_b' }]).length, 1);
  assert.equal(model2([{ type: 'update_group', groupId: 'g1', scheduleRecurrence: 'biweekly_b' }]).length, 0,
    'parity answer never lands on another group');
  // Parity op grounding + label.
  const par = validateParityAction(
    { type: 'app_command', op: 'update_group_full', groupId: 'g2', scheduleRecurrence: 'biweekly_b' },
    snap2, 'أسبوع ب');
  assert.ok(!par || par.scheduleRecurrence === 'biweekly_b', JSON.stringify(par));
  if (par) assert.ok(/أسبوع ب/.test(parityLabel(par, snap2)));
}
console.log('ok group parity answer');

// 6) Lead 3: unconfirmed move card, then «اعمله حصة» — one card
// with move + lesson in the NEW group, warning said out loud.
{
  const moveHist = [
    { role: 'user', text: 'انقل عمر إيهاب لمجموعة جودي محمود' },
    { role: 'assistant', text: 'تمام، راجع كارت التأكيد:' },
  ];
  for (const q of ['اعمله حصة بكرة 9 بليل', 'واعمله حصة بكرة 9 بليل',
                   'اعمل حصة لعمر إيهاب بكرة 9 بليل']) {
    const r = cmd(q, moveHist);
    assert.deepEqual(r.actions.map((a: any) => [a.type, a.studentId, a.groupId, a.date, a.time]),
      [['move_student', 's2', 'g1', undefined, undefined],
       ['add_lesson', undefined, 'g1', '2026-12-19', '21:00']], q + ' ' + JSON.stringify(r));
    assert.ok(/لسه ما اتأكدش|ما اتأكدش/.test(r.reply), r.reply);
    assert.equal(localCard(q, moveHist).length, 2, `validator keeps move+lesson: ${q}`);
  }
  // 9 الصبح stays 09:00 in the retargeted lesson too.
  assert.deepEqual(cmd('اعمله حصة بعد بكرة 9 الصبح', moveHist).actions
    .map((a: any) => [a.type, a.groupId, a.time]),
    [['move_student', 'g1', undefined], ['add_lesson', 'g1', '09:00']]);
  // A lesson for a DIFFERENT student is untouched by the pending move.
  assert.deepEqual(cmd('اعمل حصة لكريم عادل بكرة 9 بليل', moveHist).actions
    .map((a: any) => [a.type, a.groupId]), [['add_lesson', 'g2']]);
  // No pending move in history: plain lesson in his own group.
  assert.deepEqual(cmd('اعمله حصة بكرة 9 بليل', histOmar).actions
    .map((a: any) => [a.type, a.groupId]), [['add_lesson', 'g2']]);
  // Model may not invent the move without the pending exchange.
  assert.equal(model('اعمله حصة بكرة 9 بليل',
    [{ type: 'move_student', studentId: 's2', groupId: 'g1' },
     { type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00' }], histOmar).length, 0,
    'model invented move+retarget stripped');
}
console.log('ok unconfirmed move + lesson');

console.log('review23Round31BoodyPortal: all ok');
