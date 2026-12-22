/**
 * Review23 ROUND35 — Boody. NEW only, deduped vs rounds 1-34.
 * Leads: (1) plural bare exempt «اعفي X وY من حصتهم» carded
 * BOTH started lessons with no ask (singular asks started-vs-
 * next); (2) declarative «حصة X الجاية معفية» / negated
 * «مش معفية» carded an exempt — a statement is a read, never
 * a card (question already stripped, negation was not).
 * Fresh: plural cancel/complete/reschedule named-two asked
 * who he just named / fell to model; explicit-day wrong
 * targets (خلص بتاعة بكرة/بعد بكرة completed today, الغي/
 * اعفي/امسح بتاعة بعد بكرة hit tomorrow, الغي/اعفي بتاعة
 * امبارح hit today/asked, أجل لامبارح moved to target-date
 * morning, أجل بتاعة امبارح asked started-vs-next);
 * ambiguous bare «جودي» fell to model guess; same-turn pair
 * antecedent هي/هو attendance + اعفيها/اعفيه + اعفيهم/
 * الغي/أجل حصتهم dropped/asked/model; trailing «قصدي Y»
 * correction asked who; اللي بعد اللي بعد الجاية hit the
 * after-next; سجل دفع X وY asked who.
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
    { id: 'lo0', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-18', time: '08:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60 },
    { id: 'lh', groupId: 'g3', groupName: 'Judy Hossam', date: '2026-12-20', time: '17:00', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ], todos: [],
};
// Friday 2026-12-18 10:00 — Judy 09:00 + Omar 08:00 started.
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

// 1) Lead: plural bare exempt asks started-vs-next like the
// singular; the answer cards both, explicit qualifiers keep
// their target, حصصهم/اعفيهم bind, model bare-started strips.
{
  for (const q of [
    'اعفي جودي محمود وعمر إيهاب من حصتهم',
    'اعفي جودي محمود وعمر إيهاب من حصصهم',
    'ممكن تعفي جودي محمود وعمر إيهاب من حصتهم؟',
  ]) {
    const r = cmd(q);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
    assert.ok(/بدأت/.test(r.reply) && /الجاية/.test(r.reply), r.reply);
    const histAsk = [{ role: 'user', text: q }, { role: 'assistant', text: r.reply }];
    assert.deepEqual(ids(cmd('الجاية', histAsk)), ['l2', 'l4'], q);
    assert.deepEqual(ids(cmd('بتاعة النهاردة', histAsk)), ['l5', 'lo0'], q);
  }
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية')), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود وعمر إيهاب من حصة النهاردة')), ['l5', 'lo0']);
  assert.deepEqual(ids(cmd('اعفيهم من حصتهم الجاية', histBoth)), ['l2', 'l4']);
  const askThem = cmd('اعفيهم من حصتهم', histBoth);
  assert.equal(askThem.actions.length, 0, JSON.stringify(askThem));
  assert.ok(/بدأت/.test(askThem.reply), askThem.reply);
  // Model may not card the started lessons for a bare plural.
  assert.equal(model('اعفي جودي محمود وعمر إيهاب من حصتهم',
    [{ type: 'exempt_lesson', lessonId: 'l5', label: 'x' },
     { type: 'exempt_lesson', lessonId: 'lo0', label: 'x' }]).length, 0);
  assert.equal(localCard('اعفي جودي محمود وعمر إيهاب من حصتهم الجاية').length, 2);
}
console.log('ok plural bare exempt asks');

// 2) Lead: declarative/negated «معفية» is a read of the
// recorded state, never a card; imperative خلي/اعفي still
// cards; model exempt for a statement strips.
{
  const yes = cmd('حصة جودي محمود الجاية معفية');
  assert.equal(yes?.actions?.length, 0, JSON.stringify(yes));
  assert.ok(/معفية/.test(yes.reply) && /2026-12-19/.test(yes.reply), yes.reply);
  const pron = cmd('حصتها الجاية معفية', histJudy);
  assert.equal(pron?.actions?.length, 0, JSON.stringify(pron));
  assert.ok(/معفية/.test(pron.reply), pron.reply);
  const no = cmd('حصة عمر إيهاب الجاية معفي');
  assert.equal(no?.actions?.length, 0, JSON.stringify(no));
  assert.ok(/مش معفي|مش متسجل/.test(no.reply), no.reply);
  for (const q of [
    'حصة جودي محمود الجاية مش معفية',
    'جودي محمود مش معفية من حصتها الجاية',
    'جودي محمود معفية من حصتها الجاية',
  ]) {
    const r = cmd(q);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
  }
  assert.equal(model('حصة جودي محمود الجاية معفية',
    [{ type: 'exempt_lesson', lessonId: 'l4', label: 'x' }]).length, 0);
  assert.equal(model('حصة جودي محمود الجاية مش معفية',
    [{ type: 'exempt_lesson', lessonId: 'l4', label: 'x' }]).length, 0);
  // Imperatives keep carding, pronoun خليها included.
  assert.equal(cmd('خلي حصة جودي محمود الجاية معفية').actions[0].lessonId, 'l4');
  assert.equal(cmd('خليها معفية', histJudy).actions[0].lessonId, 'l4');
  assert.equal(cmd('اعفي جودي محمود من حصتها الجاية عشان معفية').actions[0].lessonId, 'l4');
  // Statement beside a real command: only the command cards.
  const mixed = cmd('حصة جودي محمود الجاية معفية واعفي عمر إيهاب من حصته الجاية');
  assert.deepEqual(ids(mixed), ['l2'], JSON.stringify(mixed));
}
console.log('ok declarative معفية reads');

// 3) Explicit-day wrong targets: بكرة/بعد بكرة/امبارح bind
// cancel/complete/exempt; no such lesson = honest refusal,
// never today/tomorrow instead; أجل لامبارح refuses past.
{
  for (const q of [
    'خلص حصة جودي محمود بتاعة بكرة',
    'خلص حصة جودي محمود بتاعة بعد بكرة',
    'الغي حصة جودي محمود بتاعة بعد بكرة',
    'اعفي جودي محمود من حصة بعد بكرة',
    'الغي حصة جودي محمود بتاعة امبارح',
    'اعفي جودي محمود من حصة امبارح',
    'امسح حصة جودي محمود بتاعة بعد بكرة',
  ]) {
    const r = cmd(q);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
    assert.ok(r.reply && !/تقصد حصة/.test(r.reply), `${q}: ${r.reply}`);
  }
  // The named day WITH a lesson still targets it.
  assert.equal(cmd('الغي حصة جودي محمود بتاعة بكرة').actions[0].lessonId, 'l4');
  assert.equal(cmd('اعفي جودي محمود من حصة بكرة').actions[0].lessonId, 'l4');
  const past = cmd('أجل حصة جودي محمود الجاية لامبارح 9 الصبح');
  assert.equal(past?.actions?.length, 0, JSON.stringify(past));
  assert.ok(/عدى|الماضي/.test(past.reply), past.reply);
  const srcPast = cmd('أجل حصة جودي محمود بتاعة امبارح لبكرة 9 الصبح');
  assert.equal(srcPast?.actions?.length, 0, JSON.stringify(srcPast));
  assert.ok(!/تقصد حصة/.test(srcPast.reply), srcPast.reply);
  // Model wrong-day cards strip too.
  assert.equal(model('خلص حصة جودي محمود بتاعة بكرة',
    [{ type: 'complete_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
  assert.equal(model('الغي حصة جودي محمود بتاعة امبارح',
    [{ type: 'cancel_lesson', lessonId: 'l5', label: 'x' }]).length, 0);
  assert.equal(model('الغي حصة جودي محمود بتاعة بعد بكرة',
    [{ type: 'cancel_lesson', lessonId: 'l4', label: 'x' }]).length, 0);
}
console.log('ok explicit-day binding');

// 4) Plural named-two cancel/complete/reschedule execute
// both (never ask who he named, never model); bare plural
// cancel asks like bare exempt.
{
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود وعمر إيهاب الجاية')), ['l2', 'l4']);
  assert.deepEqual(ids(cmd('خلص حصة جودي محمود وعمر إيهاب')), ['l5', 'lo0']);
  assert.deepEqual(ids(cmd('خلص حصص جودي محمود وعمر إيهاب')), ['l5', 'lo0']);
  const rs = cmd('أجل حصة جودي محمود وعمر إيهاب الجاية لبعد بكرة 9 الصبح');
  assert.deepEqual(ids(rs), ['l2', 'l4'], JSON.stringify(rs));
  assert.ok(rs.actions.every((a: any) => a.type === 'reschedule_lesson'
    && a.date === '2026-12-20' && a.time === '09:00'), JSON.stringify(rs.actions));
  assert.equal(localCard('أجل حصة جودي محمود وعمر إيهاب الجاية لبعد بكرة 9 الصبح').length, 2);
  // Bare cancel = today's started lesson (R33 singular pin),
  // plural alike — only bare exempt/أجل ask started-vs-next.
  assert.deepEqual(ids(cmd('الغي حصة جودي محمود وعمر إيهاب')), ['l5', 'lo0']);
}
console.log('ok plural cancel/complete/reschedule');

// 5) Ambiguous bare first name asks full name + group
// locally (never model guess), incl. beside a full name.
{
  for (const q of [
    'اعفي جودي من حصتها الجاية',
    'الغي حصة جودي الجاية',
    'خلص حصة جودي',
    'أجل حصة جودي الجاية لبكرة 9 الصبح',
    'اعفي جودي وعمر إيهاب من حصتهم الجاية',
  ]) {
    const r = cmd(q);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
    assert.ok(/جودي محمود/.test(r.reply) && /جودي حسام/.test(r.reply), `${q}: ${r.reply}`);
  }
}
console.log('ok ambiguous bare asks');

// 6) Pronoun pair هي/هو: attendance halves bind by gender,
// اعفيها+اعفيه cards both next lessons.
{
  const att = cmd('هي حضرت وهو غاب النهاردة', histBoth);
  assert.equal(att?.actions?.length, 2, JSON.stringify(att));
  const byLesson = Object.fromEntries(att.actions.map((a: any) => [a.lessonId, a.attendance]));
  assert.deepEqual(byLesson.l5, { s1: 'present' }, JSON.stringify(att.actions));
  assert.deepEqual(byLesson.lo0, { s2: 'absent' }, JSON.stringify(att.actions));
  const att2 = cmd('حضرت هي وغاب هو النهاردة', histBoth);
  assert.equal(att2?.actions?.length, 2, JSON.stringify(att2));
  const ex = cmd('اعفيها من حصتها الجاية واعفيه من حصته الجاية', histBoth);
  assert.deepEqual(ids(ex), ['l2', 'l4'], JSON.stringify(ex));
  assert.equal(localCard('اعفيها من حصتها الجاية واعفيه من حصته الجاية', histBoth).length, 2);
}
console.log('ok pronoun pair');

// 7) Trailing correction retargets; double after-next is
// its own ordinal (no third lesson = refusal); two-name
// payment asks each-vs-total, never who.
{
  assert.deepEqual(ids(cmd('اعفي جودي محمود من حصتها الجاية قصدي عمر إيهاب')), ['l2']);
  assert.deepEqual(ids(cmd('اعفي جودي محمود من حصتها الجاية قصدي عمر إيهاب من حصته الجاية')), ['l2']);
  for (const q of [
    'اعفي جودي محمود من حصتها اللي بعد اللي بعد الجاية',
    'الغي حصة جودي محمود اللي بعد اللي بعد الجاية',
    'أجل حصة جودي محمود اللي بعد اللي بعد الجاية لبكرة 9 الصبح',
  ]) {
    const r = cmd(q);
    assert.equal(r?.actions?.length, 0, `${q} => ${JSON.stringify(r)}`);
  }
  assert.equal(cmd('اعفي جودي محمود من حصتها اللي بعد الجاية').actions[0].lessonId, 'l6');
  const pay = cmd('سجل دفع جودي محمود وعمر إيهاب 200');
  assert.equal(pay?.actions?.length, 0, JSON.stringify(pay));
  assert.ok(/كل واحد|الإجمالي/.test(pay.reply), pay.reply);
  const payEach = cmd('سجل دفع جودي محمود وعمر إيهاب 200 كل واحد');
  assert.equal(payEach?.actions?.length, 2, JSON.stringify(payEach));
  assert.ok(payEach.actions.every((a: any) => a.type === 'record_payment' && a.amount === 200),
    JSON.stringify(payEach.actions));
}
console.log('ok correction/ordinal/payment');

// 8) Plural-pronoun حصتهم with a pair antecedent binds both
// for cancel/reschedule too, never model/ask-who.
{
  assert.deepEqual(ids(cmd('الغي حصتهم الجاية', histBoth)), ['l2', 'l4']);
  const rs = cmd('أجل حصتهم الجاية لبكرة 9 الصبح', histBoth);
  assert.deepEqual(ids(rs), ['l2', 'l4'], JSON.stringify(rs));
  assert.ok(rs.actions.every((a: any) => a.date === '2026-12-19' && a.time === '09:00'),
    JSON.stringify(rs.actions));
  assert.equal(localCard('الغي حصتهم الجاية', histBoth).length, 2);
}
console.log('ok plural pronoun حصتهم');
console.log('review23Round35BoodyPortal20261221: all assertions passed');
