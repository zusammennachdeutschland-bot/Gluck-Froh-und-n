/**
 * Review23 ROUND36 — Boody. NEW only, deduped vs rounds 1-35.
 * Leads: (1) question+command «عندها حصة الجاية امتى واعفيها
 * منها» fell to the model whole (NULL locally) — execute the
 * command AND answer the question; (2) declarative past
 * «حصة الجاية اتلغت/اتأجلت» was NULL / asked «أجلها لامتى؟»
 * — read the recorded state, never ask/card (cancelled future
 * lessons were not even in the snapshot); (3) «هي دفعت وهو
 * لسه ما دفعش» hit the negation gate («مش هنفذ حاجة») —
 * both halves answered truthfully, amount half still records.
 * Fresh: double correction قصدي X قصدي Y carded BOTH / first
 * won; exclusion «بس عمر لا/ما عدا/بس هي لا» carded the
 * excluded one too; group-qualified bare «جودي اللي في
 * مجموعة جودي حسام» asked who; اللي-بعد-الجاية + الجاية
 * multi NULL; هي حضرت واعفيها… وهو غاب والغي… dropped the
 * exempt; خلصت/لسه ما خلصش halves swallowed.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

const base: any = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 6' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', type: 'online', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', type: 'online', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', type: 'online', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 150, sessionCount: 8 },
  ],
  lessons: [
    { id: 'l5', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l4', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-19', time: '20:00', status: 'scheduled', durationMinutes: 60, paymentStatus: 'exempted' },
    { id: 'l6', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-21', time: '20:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lc', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '10:00', status: 'cancelled', durationMinutes: 60 },
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 200, amountPaid: 200, status: 'paid', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
// Friday 2026-12-18 10:00 — Judy 09:00 + Omar 08:00 started,
// Omar also has a CANCELLED lesson tomorrow 10:00.
const snap = buildAssistantSnapshot(base, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[], h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q, { history: h } as any).actions as any[];
const localCard = (q: string, h: any[] = []): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: cmd(q, h)?.actions || [] }),
    snap, q, { local: true, history: h } as any).actions as any[];
const ids = (r: any) => (r?.actions || []).map((a: any) => a.lessonId).sort();
const histJudy = [
  { role: 'user', text: 'جودي محمود عندها حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة.' },
];
const histBoth = [
  { role: 'user', text: 'جودي محمود وعمر إيهاب عندهم حصة امتى؟' },
  { role: 'assistant', text: 'جودي محمود حصتها الجاية بكرة وعمر إيهاب حصته الجاية بكرة.' },
];

// 1) Lead: question+command executes the command on the NEXT
// lesson AND answers the question in the same reply.
{
  for (const [q, h] of [
    ['جودي محمود عندها حصة الجاية امتى واعفيها منها', []],
    ['عندها حصة الجاية امتى واعفيها منها', histJudy],
  ] as any[]) {
    const r = cmd(q, h);
    assert.deepEqual(ids(r), ['l4'], `${q} => ${JSON.stringify(r)}`);
    assert.ok(/2026-12-19/.test(r.reply) && /20:00/.test(r.reply), r.reply);
    assert.equal(localCard(q, h).length, 1, q);
  }
  const cancel = cmd('جودي محمود حصتها الجاية امتى والغيها');
  assert.deepEqual(ids(cancel), ['l4'], JSON.stringify(cancel));
  assert.ok(/2026-12-19/.test(cancel.reply), cancel.reply);
  const rs = cmd('عمر إيهاب حصته الجاية امتى وأجلها لبعد بكرة 9 الصبح');
  assert.deepEqual(ids(rs), ['l2'], JSON.stringify(rs));
  assert.ok(rs.actions[0].date === '2026-12-20' && rs.actions[0].time === '09:00', JSON.stringify(rs.actions));
  assert.ok(/2026-12-19/.test(rs.reply) && /18:00/.test(rs.reply), rs.reply);
  const payQ = cmd('جودي محمود دفعت كام واعفيها من حصتها الجاية');
  assert.deepEqual(ids(payQ), ['l4'], JSON.stringify(payQ));
  assert.ok(/200/.test(payQ.reply), payQ.reply);
  const who = cmd('مين دفع واعفي جودي محمود من حصتها الجاية');
  assert.deepEqual(ids(who), ['l4'], JSON.stringify(who));
  assert.ok(/جودي محمود/.test(who.reply) && /200|دفعت/.test(who.reply), who.reply);
  const tail = cmd('اعفي جودي محمود من حصتها الجاية وقولي مين دفع');
  assert.deepEqual(ids(tail), ['l4'], JSON.stringify(tail));
  assert.ok(/جودي محمود/.test(tail.reply) && /200|دفعت/.test(tail.reply), tail.reply);
  // Model may not exempt today's started lesson for it.
  assert.equal(model('جودي محمود عندها حصة الجاية امتى واعفيها منها',
    [{ type: 'exempt_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
}
console.log('ok question+command');

// 2) Lead: declarative اتلغت/اتأجلت reads recorded state —
// cancelled future lessons ride the snapshot; negated forms
// read too; beside a command only the command cards.
{
  assert.ok((snap.cancelledLessons || []).some((l: any) => l.id === 'lc'),
    JSON.stringify(snap.cancelledLessons));
  const no = cmd('حصة جودي محمود الجاية اتلغت');
  assert.equal(no?.actions?.length, 0, JSON.stringify(no));
  assert.ok(/مش متسجلة ملغية|مش ملغية/.test(no.reply) && /2026-12-19/.test(no.reply), no.reply);
  const yes = cmd('حصة عمر إيهاب الجاية اتلغت');
  assert.equal(yes?.actions?.length, 0, JSON.stringify(yes));
  assert.ok(/ملغية/.test(yes.reply) && /10:00/.test(yes.reply) && /18:00/.test(yes.reply), yes.reply);
  const pron = cmd('حصتها الجاية اتلغت', histJudy);
  assert.equal(pron?.actions?.length, 0, JSON.stringify(pron));
  assert.ok(/مش متسجلة ملغية|مش ملغية/.test(pron.reply), pron.reply);
  const neg = cmd('حصة جودي محمود الجاية ما اتلغتش');
  assert.equal(neg?.actions?.length, 0, JSON.stringify(neg));
  assert.ok(/مش ملغية|مش متسجلة ملغية/.test(neg.reply) && /2026-12-19/.test(neg.reply), neg.reply);
  const moved = cmd('حصة جودي محمود الجاية اتأجلت');
  assert.equal(moved?.actions?.length, 0, JSON.stringify(moved));
  assert.ok(/2026-12-19/.test(moved.reply) && /20:00/.test(moved.reply)
    && !/لامتى/.test(moved.reply), moved.reply);
  const mixed = cmd('حصة جودي محمود الجاية اتلغت واعفي عمر إيهاب من حصته الجاية');
  assert.deepEqual(ids(mixed), ['l2'], JSON.stringify(mixed));
  assert.ok(/ملغية/.test(mixed.reply), mixed.reply);
  assert.equal(model('حصة جودي محمود الجاية اتلغت',
    [{ type: 'cancel_lesson', lessonId: 'l4', label: 'x' }]).length, 0);
  assert.equal(model('حصة جودي محمود الجاية اتأجلت',
    [{ type: 'reschedule_lesson', lessonId: 'l4', date: '2026-12-20', time: '09:00', label: 'x' }]).length, 0);
  assert.deepEqual(model('حصة جودي محمود الجاية اتلغت واعفي عمر إيهاب من حصته الجاية',
    [{ type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
     { type: 'exempt_lesson', lessonId: 'l2', label: 'x' }]).map((a: any) => a.lessonId), ['l2']);
}
console.log('ok declarative اتلغت/اتأجلت reads');

// 3) Lead: «هي دفعت وهو لسه ما دفعش» — both halves truthful
// (Judy paid 200, nothing due; Omar still owes 600), false
// halves corrected, amount half records, never «مش هنفذ».
{
  for (const [q, h] of [
    ['هي دفعت وهو لسه ما دفعش', histBoth],
    ['جودي محمود دفعت وعمر إيهاب لسه ما دفعش', []],
  ] as any[]) {
    const r = cmd(q, h);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
    assert.ok(/جودي محمود/.test(r.reply) && /200|مفيش مستحق/.test(r.reply), r.reply);
    assert.ok(/عمر إيهاب/.test(r.reply) && /600/.test(r.reply), r.reply);
    assert.ok(!/مش هنفذ/.test(r.reply), r.reply);
  }
  // False statement: records say the opposite — say so.
  const falseHalf = cmd('عمر إيهاب دفع وجودي محمود لسه ما دفعتش');
  assert.equal(falseHalf?.actions?.length, 0, JSON.stringify(falseHalf));
  assert.ok(/عمر إيهاب/.test(falseHalf.reply) && /600/.test(falseHalf.reply), falseHalf.reply);
  assert.ok(/جودي محمود/.test(falseHalf.reply) && /200|مفيش مستحق/.test(falseHalf.reply), falseHalf.reply);
  const pronFalse = cmd('هي لسه ما دفعتش وهو دفع', histBoth);
  assert.equal(pronFalse?.actions?.length, 0, JSON.stringify(pronFalse));
  assert.ok(/600/.test(pronFalse.reply) && /200|مفيش مستحق/.test(pronFalse.reply), pronFalse.reply);
  // Amount half: Judy has nothing due, so no invented record —
  // but Omar's half still answered; with a due it cards.
  const amt = cmd('هي دفعت 200 وهو لسه ما دفعش', histBoth);
  assert.equal(amt?.actions?.length, 0, JSON.stringify(amt));
  assert.ok(/600/.test(amt.reply) && /جودي محمود/.test(amt.reply), amt.reply);
  const base2 = JSON.parse(JSON.stringify(base));
  base2.payments[0] = { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' };
  const snap2 = buildAssistantSnapshot(base2, new Date(2026, 11, 18, 10, 0));
  const amt2: any = parseLocalCommand('هي دفعت 200 وهو لسه ما دفعش', snap2, null, histBoth);
  assert.equal(amt2?.actions?.length, 1, JSON.stringify(amt2));
  assert.ok(amt2.actions[0].type === 'record_payment' && amt2.actions[0].amount === 200
    && amt2.actions[0].paymentId === 'p1', JSON.stringify(amt2.actions));
  assert.ok(/600/.test(amt2.reply), amt2.reply);
  const amt3 = cmd('هي دفعت وهو دفع 200', histBoth);
  assert.equal(amt3?.actions?.length, 1, JSON.stringify(amt3));
  assert.ok(amt3.actions[0].paymentId === 'p2' && amt3.actions[0].amount === 200, JSON.stringify(amt3.actions));
  assert.ok(/جودي محمود/.test(amt3.reply), amt3.reply);
  assert.equal(model('هي دفعت وهو لسه ما دفعش',
    [{ type: 'record_payment', paymentId: 'p2', amount: 600, label: 'x' }], histBoth).length, 0);
}
console.log('ok payment halves truthful');

// 4) Double correction: LAST قصدي wins, only that student.
{
  assert.deepEqual(ids(cmd('اعفي جودي محمود من حصتها الجاية قصدي عمر إيهاب لا قصدي جودي محمود')), ['l4']);
  assert.deepEqual(ids(cmd('الغي حصة عمر إيهاب الجاية قصدي جودي محمود قصدي عمر إيهاب')), ['l2']);
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود الجاية قصدي عمر إيهاب قصدي جودي حسام')), ['lh']);
  assert.deepEqual(model('الغي حصة عمر إيهاب الجاية قصدي جودي محمود قصدي عمر إيهاب',
    [{ type: 'cancel_lesson', lessonId: 'l4', label: 'x' },
     { type: 'cancel_lesson', lessonId: 'l2', label: 'x' }]).map((a: any) => a.lessonId), ['l2']);
}
console.log('ok double correction last wins');

// 5) Exclusion: بس/ما عدا/بس هي لا removes that student.
{
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية بس عمر لا')), ['l4']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية ما عدا عمر إيهاب')), ['l4']);
  assert.deepEqual(ids(cmd('الغي حصتهم الجاية بس هي لا', histBoth)), ['l2']);
  assert.deepEqual(ids(cmd('الغي حصتهم الجاية بس هو لا', histBoth)), ['l4']);
  assert.deepEqual(model('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية بس عمر لا',
    [{ type: 'exempt_lesson', lessonId: 'l4', label: 'x' },
     { type: 'exempt_lesson', lessonId: 'l2', label: 'x' }]).map((a: any) => a.lessonId), ['l4']);
}
console.log('ok exclusion');

// 6) Group-qualified bare name disambiguates by group.
{
  assert.deepEqual(ids(cmd('اعفي جودي اللي في مجموعة جودي حسام من حصتها الجاية')), ['lh']);
  assert.deepEqual(ids(cmd('اعفي جودي بتاعة مجموعة جودي حسام من حصتها الجاية')), ['lh']);
  assert.deepEqual(ids(cmd('الغي حصة جودي اللي في مجموعة جودي محمود الجاية')), ['l4']);
}
console.log('ok group-qualified bare name');

// 7) Multi ordinal + 4-clause attendance/imperative + خلصت
// halves: every clause lands, none dropped/swallowed.
{
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود اللي بعد الجاية واعفيها من الجاية')), ['l4', 'l6']);
  assert.deepEqual(ids(cmd('اعفيها من اللي بعد الجاية والغي الجاية', histJudy)), ['l4', 'l6']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود من اللي بعد الجاية')), ['l6']);
  const four = cmd('هي حضرت واعفيها من حصتها الجاية وهو غاب والغي حصته الجاية', histBoth);
  assert.equal(four?.actions?.length, 4, JSON.stringify(four));
  assert.deepEqual(ids(four), ['l2', 'l4', 'l5', 'lo0']);
  assert.equal(localCard('هي حضرت واعفيها من حصتها الجاية وهو غاب والغي حصته الجاية', histBoth).length, 4);
  const done = cmd('جودي محمود خلصت حصتها وعمر إيهاب لسه ما خلصش');
  assert.deepEqual(ids(done), ['l5'], JSON.stringify(done));
  assert.ok(done.actions[0].type === 'complete_lesson', JSON.stringify(done.actions));
  assert.ok(/عمر إيهاب/.test(done.reply) && /لسه/.test(done.reply), done.reply);
  const done2 = cmd('حصة جودي محمود خلصت وحصة عمر إيهاب لسه');
  assert.deepEqual(ids(done2), ['l5'], JSON.stringify(done2));
  assert.ok(/عمر إيهاب/.test(done2.reply), done2.reply);
}
console.log('ok multi ordinal/4-clause/خلصت halves');
console.log('review23Round36BoodyPortal20261221: all assertions passed');
