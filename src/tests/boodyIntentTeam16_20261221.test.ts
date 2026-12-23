/**
 * Team 16/40 (2026-12-21): Boody Egyptian intent / context /
 * pronouns / questions. Golden cases for bugs found by probing:
 * masculine pronouns targeted the female history student, أجل/قدم
 * حصتها + امسح حصتها + سجل دفعها fell to the model, «كام عليها؟»
 * unanswered, «مين دفع؟» answered who owes, «الأسبوع الجاي»/«بكرا»
 * misdated, past-lesson questions answered with the NEXT lesson,
 * plural pronouns collapsed onto one student, «قصدي X مش Y»
 * picked Y in instant answers, «ممكن تقولي ميعادها؟» not a question.
 * Own file, NOT wired into package.json (integrator wires it).
 */
import assert from 'node:assert';
import {
  buildAssistantSnapshot, classifyIntent, isQuestionOnlyRequest,
  localInstantAnswer, nextWeekdayOffset, parseAssistantReply,
  parseLocalCommand, pronounGenderOf,
} from '../utils/aiAssistant';

// Friday 2026-12-18, 10:00 local.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Judy Hossam El-Din', nameAr: 'جودي حسام الدين', groupId: 'g2', gender: 'female' },
    { id: 's3', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g3', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }] },
    { id: 'g2', name: 'Judy Hossam El-Din', schedules: [{ day: 'Saturday', time: '16:00' }] },
    { id: 'g3', name: 'Omar Ehab', schedules: [{ day: 'Sunday', time: '18:00' }] },
  ],
  lessons: [
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' },
    { id: 'l2', groupId: 'g2', groupName: 'Judy Hossam El-Din', date: '2026-12-19', time: '16:00', status: 'scheduled' },
    { id: 'l3', groupId: 'g3', groupName: 'Omar Ehab', date: '2026-12-20', time: '18:00', status: 'scheduled' },
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed',
      report: { studentAttendance: { s1: 'present' } } },
  ],
  payments: [{ id: 'p1', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 0, status: 'pending' }],
  todos: [],
}, new Date(2026, 11, 18, 10, 0));
const histF = [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }];
const histM = [{ role: 'user', text: 'عمر إيهاب حصته إمتى؟' }];
const histBoth = [
  { role: 'user', text: 'جودي محمود حصتها إمتى؟' },
  { role: 'user', text: 'وعمر إيهاب دفع؟' },
];

// --- Pronoun gender detection (ليه = why, never male) ---
assert.equal(pronounGenderOf('الغي حصتها'), 'f');
assert.equal(pronounGenderOf('الغي حصته'), 'm');
assert.equal(pronounGenderOf('ابعتله الرابط'), 'm');
assert.equal(pronounGenderOf('ابعتلها الرابط'), 'f');
assert.equal(pronounGenderOf('كام عليها؟'), 'f');
assert.equal(pronounGenderOf('كام عليه؟'), 'm');
assert.equal(pronounGenderOf('ليه حصتها اتلغت؟'), 'f');
assert.equal(pronounGenderOf('طب وهو؟'), 'm');
assert.equal(pronounGenderOf('الغيها'), undefined, 'lesson-feminine says nothing about student');

// --- Gender binds commands: never target the wrong-gender student ---
const cancelM: any = parseLocalCommand('الغي حصته', snap, null, histF);
assert.equal(cancelM?.actions?.length ?? 0, 0, 'حصته after Judy cancels nothing of hers');
const cancelMBoth: any = parseLocalCommand('الغي حصته', snap, null, histBoth);
assert.deepEqual(cancelMBoth?.actions?.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l3']], 'حصته resolves to Omar, not last-mentioned Judy');
const sendM: any = parseLocalCommand('ابعتله الرابط', snap, null, histF);
assert.ok(!/جودي محمود/.test(sendM?.reply || ''), 'ابعتله never sends Judy link');
const sendMBoth: any = parseLocalCommand('ابعتله الرابط', snap, null, histBoth);
assert.ok(/عمر إيهاب/.test(sendMBoth?.reply || ''), 'ابعتله targets Omar');
// Model path: cancel of her lesson under a masculine pronoun drops.
const modelCancel = parseAssistantReply(JSON.stringify({
  reply: 'x', actions: [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }],
}), snap, 'الغي حصته', { history: histF });
assert.equal(modelCancel.actions?.length ?? 0, 0, 'model cancel under wrong-gender pronoun dropped');
const modelCancelOk = parseAssistantReply(JSON.stringify({
  reply: 'x', actions: [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }],
}), snap, 'الغي حصتها', { history: histF });
assert.equal(modelCancelOk.actions?.length, 1, 'matching-gender pronoun cancel survives');

// --- أجل / قدم حصتها = reschedule one lesson, locally ---
const postpone: any = parseLocalCommand('أجل حصتها لبكرة الساعة 9 الصبح', snap, null, histF);
assert.deepEqual(postpone?.actions?.map((a: any) => [a.type, a.lessonId, a.date, a.time]),
  [['reschedule_lesson', 'l1', '2026-12-19', '09:00']], 'أجل حصتها لبكرة');
const postponeValidated = parseAssistantReply(JSON.stringify({ reply: 'x', actions: postpone.actions }),
  snap, 'أجل حصتها لبكرة الساعة 9 الصبح', { local: true, history: histF });
assert.equal(postponeValidated.actions?.length, 1, 'reschedule card survives revalidation');
const bring: any = parseLocalCommand('قدم حصتها لبكرة', snap, null, histF);
assert.deepEqual(bring?.actions?.map((a: any) => [a.type, a.lessonId, a.date, a.time]),
  [['reschedule_lesson', 'l1', '2026-12-19', '21:15']], 'قدم حصتها keeps original time');
const postponeAsk: any = parseLocalCommand('أجل حصتها', snap, null, histF);
assert.equal(postponeAsk?.actions?.length ?? 0, 0, 'أجل with no destination asks, never guesses');
assert.ok(/لامتى/.test(postponeAsk?.reply || ''), 'asks when');
const postponeM: any = parseLocalCommand('أجل حصته لبكرة الساعة 9 الصبح', snap, null, histF);
assert.equal(postponeM?.actions?.length ?? 0, 0, 'أجل حصته after Judy moves nothing of hers');

// --- امسح / شيل حصتها = delete_lesson, never delete_group ---
for (const q of ['امسح حصتها', 'شيل حصتها']) {
  const del: any = parseLocalCommand(q, snap, null, histF);
  assert.deepEqual(del?.actions?.map((a: any) => [a.type, a.lessonId]),
    [['delete_lesson', 'l1']], q);
  const validated = parseAssistantReply(JSON.stringify({ reply: 'x', actions: del.actions }),
    snap, q, { local: true, history: histF });
  assert.equal(validated.actions?.length, 1, `${q} survives revalidation`);
}

// --- سجل دفعها = record_payment from pronoun + said amount only ---
for (const q of ['سجل إنها دفعت 200', 'هي دفعت 200 سجلها', 'سجل دفعها 200', 'سجل دفع جودي محمود 200']) {
  const pay: any = parseLocalCommand(q, snap, null, histF);
  assert.deepEqual(pay?.actions?.map((a: any) => [a.type, a.paymentId, a.amount]),
    [['record_payment', 'p1', 200]], q);
  const validated = parseAssistantReply(JSON.stringify({ reply: 'x', actions: pay.actions }),
    snap, q, { local: true, history: histF });
  assert.equal(validated.actions?.length, 1, `${q} survives revalidation`);
}
const payTooMuch: any = parseLocalCommand('سجل دفعها 500', snap, null, histF);
assert.equal(payTooMuch?.actions?.length ?? 0, 0, 'amount above due never records');
assert.ok(/أكبر من المستحق/.test(payTooMuch?.reply || ''), 'says why');
const payNoDue: any = parseLocalCommand('سجل إنه دفع 200', snap, null, histM);
assert.equal(payNoDue?.actions?.length ?? 0, 0, 'no due = no invented payment');
const payNoAmount: any = parseLocalCommand('سجل دفعها', snap, null, histF);
assert.equal(payNoAmount?.actions?.length ?? 0, 0, 'no amount asks, never invents');

// --- Money questions by pronoun ---
for (const q of ['كام عليها؟', 'عليها كام؟', 'باقي عليها كام؟']) {
  const ans = localInstantAnswer(q, snap, histF) || '';
  assert.ok(/جودي محمود عليها مستحق 200/.test(ans), `${q}: ${ans}`);
}
assert.ok(/مفيش مستحق/.test(localInstantAnswer('كام عليه؟', snap, histM) || ''), 'كام عليه male');
// Superseded 2026-12-22 (sandbox + live Team A): bare «مين دفع؟»
// answers who paid + who still owes from records, whole ledger,
// never the history student alone and never an SMS scan.
assert.ok(/جودي محمود 200/.test(localInstantAnswer('مين دفع؟', snap, histF) || ''),
  'مين دفع whole ledger incl due, history ignored');
assert.ok(/جودي محمود 200/.test(localInstantAnswer('مين مدفعش؟', snap, histF) || ''), 'مين مدفعش lists due'); // format now «مستحق: جودي محمود 200 جنيه»

// --- Plural pronouns never collapse onto one student ---
assert.ok(/اللي لسه عليهم/.test(localInstantAnswer('هما دفعوا؟', snap, histF) || ''), 'هما دفعوا due list');
assert.ok(/أنهي جروب/.test(localInstantAnswer('حصتهم إمتى؟', snap, histF) || ''), 'حصتهم asks which group');
assert.ok(/أنهي جروب/.test(localInstantAnswer('طب ودول؟', snap, histF) || ''), 'طب ودول asks');

// --- Past lesson questions answer the past, not the next lesson ---
for (const q of ['الحصة اللي فاتت كانت إمتى؟', 'حصتها اللي فاتت إمتى؟']) {
  const ans = localInstantAnswer(q, snap, histF) || '';
  assert.ok(/2026-12-11/.test(ans) && !/2026-12-25/.test(ans), `${q}: ${ans}`);
}
assert.ok(/حضرتها/.test(localInstantAnswer('هي حضرت الحصة اللي فاتت؟', snap, histF) || ''),
  'attendance from recorded report');
assert.ok(/2026-12-11/.test(localInstantAnswer('هي غابت؟', snap, histF) || ''), 'هي غابت last lesson');

// --- أول / آخر حصة = overall schedule, no history hijack ---
assert.ok(/Judy Hossam/.test(localInstantAnswer('أول حصة إمتى؟', snap, histF) || ''),
  'first lesson overall, not Judy Mahmoud next');
assert.ok(/النهاردة/.test(localInstantAnswer('آخر حصة النهاردة إمتى؟', snap, histF) || ''),
  'last lesson today answers today');

// --- Dates: بكرا / الأسبوع الجاي / اللي فاتت ---
assert.equal(nextWeekdayOffset('الأسبوع الجاي يوم الجمعة', 5, 5), 7);
const nextWeek: any = parseLocalCommand('اعمل حصة لجودي محمود الأسبوع الجاي يوم الجمعة الساعة 9 الصبح', snap);
assert.deepEqual(nextWeek?.actions?.map((a: any) => [a.type, a.date, a.time]),
  [['add_lesson', '2026-12-25', '09:00']], 'الأسبوع الجاي الجمعة on Friday = +7');
const bukra: any = parseLocalCommand('اعمل حصة لجودي محمود بكرا الساعة 9 الصبح', snap);
assert.deepEqual(bukra?.actions?.map((a: any) => [a.type, a.date]),
  [['add_lesson', '2026-12-19']], 'بكرا spelling = tomorrow');
const bukraValidated = parseAssistantReply(JSON.stringify({ reply: 'x', actions: bukra.actions }),
  snap, 'اعمل حصة لجودي محمود بكرا الساعة 9 الصبح', { local: true });
assert.equal(bukraValidated.actions?.length, 1, 'بكرا date grounded in validator');
const pastAdd: any = parseLocalCommand('اعمل حصة لجودي محمود الجمعة اللي فاتت الساعة 9 الصبح', snap);
assert.equal(pastAdd?.actions?.length ?? 0, 0, 'اللي فاتت never schedules');
assert.ok(/فات/.test(pastAdd?.reply || ''), 'past refused out loud');

// --- قصدي X مش Y targets X everywhere ---
const qasdiInstant = localInstantAnswer('قصدي عمر إيهاب مش جودي محمود', snap, histF) || '';
assert.ok(/عمر إيهاب/.test(qasdiInstant) && !/جودي محمود في جروب/.test(qasdiInstant),
  `قصدي instant: ${qasdiInstant}`);

// --- Polite information question stays a question ---
assert.ok(isQuestionOnlyRequest('ممكن تقولي ميعادها؟'), 'ممكن تقولي ميعادها is a question');
assert.ok(!isQuestionOnlyRequest('ممكن تلغي حصتها؟'), 'ممكن تلغي is a command');
const politeModel = parseAssistantReply(JSON.stringify({
  reply: 'x', actions: [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }],
}), snap, 'ممكن تقولي ميعادها؟', { history: histF });
assert.equal(politeModel.actions?.length ?? 0, 0, 'no mutation under polite question');

// --- Intent classification for pronoun lesson commands ---
assert.equal(classifyIntent('امسح حصتها'), 'schedule');
assert.equal(classifyIntent('أجل حصته لبكرة'), 'schedule');
assert.equal(classifyIntent('كام عليها؟'), 'money');

console.log('boodyIntentTeam16_20261221: all assertions passed');
