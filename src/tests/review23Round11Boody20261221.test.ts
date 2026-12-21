/**
 * Review23 ROUND11 — Boody fresh Egyptian/discovery. NEW only,
 * deduped against rounds 1-10 + golden/intent. Own file, NOT
 * wired into package.json (integrator wires it).
 * 1) Daypart BEFORE the hour was ignored: «الليل الساعة 9» =
 *    09:00, «بليل تسعة ونص» = 09:30, «الليل تسعة» = no clock,
 *    «العصر الساعة 4» = 04:00 — although the suffix forms
 *    («9 بليل») were right. Guards: «مساء الخير الساعة 9» and
 *    «الليل طويل… الساعة 9» stay 09:00, last clock still wins.
 * 2) Negation + alternative with a BARE imperative (no comma/بس)
 *    was a full refusal: «مش عايز ألغي حصة جودي محمود أجل حصة
 *    عمر إيهاب لبكرة» did nothing. Same for مت…ش / بلاش / لا +
 *    pronoun tail, and «بدل ما تلغي…» in both orders (asked
 *    «أجل حصة مين؟» — two names, no clause scoping). The target
 *    must come from the alternative clause only; «ولا أجل» and
 *    «حصة غير جودي» stay refusals; a bare ambiguous name in the
 *    alternative asks, never inherits the negated clause's Judy.
 * 3) Fresh refusal forms were not gated at all (model actions
 *    not stripped): «مش لازم/مش ضروري/مش محتاج تلغي…»,
 *    «حاسب تلغي…», «مش هتلغي/مش هنلغي…».
 * 4) Polite wrapper + imperative was dead locally AND in the
 *    model validator: «لو سمحت اعمل/أجل/احجز/ابدأ…» read as a
 *    hypothetical «لو…» question; «بعد إذنك/معلش تلغي…؟» too.
 *    «لو سمحت تقولي حصتها إمتى؟» and «لو لغيت… هيحصل إيه؟»
 *    stay questions.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, isNegatedRequest, isPoliteCommand,
  isQuestionOnlyRequest, parseAssistantReply, parseBoodyTaskRequest,
  parseLocalCommand, parseWeekdayClock,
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
  ],
  payments: [], todos: [],
}, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);

// 1) Daypart before the hour.
assert.equal(parseWeekdayClock('الليل الساعة 9').time, '21:00');
assert.equal(parseWeekdayClock('بليل الساعة 9 ونص').time, '21:30');
assert.equal(parseWeekdayClock('في الليل الساعة 9').time, '21:00');
assert.equal(parseWeekdayClock('بالليل تسعة ونص').time, '21:30');
assert.equal(parseWeekdayClock('الليل تسعة').time, '21:00');
assert.equal(parseWeekdayClock('الليل 9 ونص').time, '21:30');
assert.equal(parseWeekdayClock('بليل 12 ونص').time, '00:30');
assert.equal(parseWeekdayClock('الليل 12:30').time, '00:30');
assert.equal(parseWeekdayClock('الصبح الساعة 9').time, '09:00');
assert.equal(parseWeekdayClock('الصبح تسعة إلا ربع').time, '08:45');
assert.equal(parseWeekdayClock('مساءً الساعة 9').time, '21:00');
assert.equal(parseWeekdayClock('العصر الساعة 4').time, '16:00');
assert.equal(parseWeekdayClock('المغرب الساعة 6').time, '18:00');
assert.equal(parseWeekdayClock('الضهر اتناشر ونص').time, '12:30');
assert.equal(parseWeekdayClock('الضهر واحدة').time, '13:00');
// Guards + last-clock-wins in both orders.
assert.equal(parseWeekdayClock('مساء الخير الساعة 9').time, '09:00', 'greeting is not a daypart');
assert.equal(parseWeekdayClock('الليل طويل اعملها الساعة 9').time, '09:00', 'non-adjacent الليل');
assert.equal(parseWeekdayClock('الساعة 9 الصبح لا الليل الساعة 10').time, '22:00', 'correction last wins');
assert.equal(parseWeekdayClock('الليل الساعة 9 لا الصبح الساعة 10').time, '10:00', 'correction last wins');
assert.equal(parseWeekdayClock('الساعة 9 ونص الليل').time, '21:30', 'suffix form unchanged');
assert.equal(parseWeekdayClock('المغرب 6 ونص').time, '18:30');
assert.deepEqual(parseWeekdayClock('الجمعة الليل الساعة 9'), { weekday: 5, fromWeekday: undefined, time: '21:00' });
// End to end: tonight 21:00, not a past 09:00 refusal; task due tonight.
const tonight = cmd('اعمل حصة لجودي محمود الليل الساعة 9');
assert.deepEqual(tonight.actions.map((a: any) => [a.type, a.groupId, a.date, a.time]),
  [['add_lesson', 'g1', '2026-12-18', '21:00']], `daypart-first lesson: ${JSON.stringify(tonight)}`);
const task = parseBoodyTaskRequest('فكرني الليل الساعة 9 أبعت الرابط', new Date(2026, 11, 18, 10, 0));
assert.equal(task?.dueAt, new Date(2026, 11, 18, 21, 0).getTime(), 'task due tonight 21:00');
console.log('ok daypart-before-hour');

// 2) Negation + bare-imperative alternative, clause-scoped target.
for (const q of [
  'مش عايز ألغي حصة جودي محمود أجل حصة عمر إيهاب لبكرة',
  'متتلغيش حصة جودي محمود أجل حصة عمر إيهاب لبكرة',
  'مش عايز ألغي حصة جودي محمود عشان عندها امتحان أجل حصة عمر إيهاب لبكرة',
  'بدل ما تلغي حصة جودي محمود أجل حصة عمر إيهاب لبكرة',
  'أجل حصة عمر إيهاب لبكرة بدل ما تلغي حصة جودي محمود',
  'مش لازم تلغي حصة جودي محمود أجل حصة عمر إيهاب لبكرة',
  'مش هنلغي حصة جودي محمود أجل حصة عمر إيهاب لبكرة',
]) {
  assert.equal(isNegatedRequest(q), false, `alternative is a command: ${q}`);
  const r = cmd(q);
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.lessonId, a.date]),
    [['reschedule_lesson', 'l3', '2026-12-19']], `${q} -> Omar only: ${JSON.stringify(r)}`);
}
// Same-verb alternative and other verbs keep the alternative target.
assert.deepEqual(cmd('مش عايز ألغي حصة جودي محمود الغي حصة عمر إيهاب')
  .actions.map((a: any) => [a.type, a.lessonId]), [['cancel_lesson', 'l3']]);
assert.deepEqual(cmd('مش عايز أفتح صفحة جودي محمود ابدأ حصة لعمر إيهاب 9 ونص بليل')
  .actions.map((a: any) => [a.type, a.groupId, a.time]), [['add_lesson', 'g3', '21:30']]);
assert.deepEqual(cmd('بلاش تلغي حصة جودي محمود افتح صفحة عمر إيهاب')
  .actions.map((a: any) => [a.type, a.studentId]), [['open_student', 's3']]);
assert.deepEqual(cmd('حاسب تلغي حصة جودي محمود أجل حصة عمر إيهاب لبكرة')
  .actions.map((a: any) => [a.type, a.lessonId]), [['reschedule_lesson', 'l3']]);
assert.deepEqual(cmd('مش عايز أغير ميعاد جودي محمود غير ميعاد عمر إيهاب للجمعة 9 بليل')
  .actions.map((a: any) => [a.type, a.groupId, a.weekday, a.time]),
  [['change_group_time', 'g3', 5, '21:00']], 'weak verb غير + ميعاد alternative');
// Pronoun tail: the negated clause's student is the pronoun target.
assert.deepEqual(cmd('لا تلغي حصة جودي محمود أجلها لبكرة')
  .actions.map((a: any) => [a.type, a.lessonId, a.date]), [['reschedule_lesson', 'l1', '2026-12-19']]);
// Bare ambiguous name in the alternative: ask, never inherit Judy Mahmoud.
const bare = cmd('مش عايز ألغي حصة جودي محمود أجل حصة جودي لبكرة');
assert.equal(bare?.actions?.length ?? 0, 0, `bare Judy alt never executes: ${JSON.stringify(bare)}`);
assert.match(bare?.reply || '', /الاسم الكامل|تقصد مين/, 'bare Judy alt asks');
// Refusals stay refusals.
for (const q of [
  'مش عايز ألغي ولا أجل حصة جودي محمود',
  'مش عايز ألغي حصة غير جودي محمود',
  'مش عايز ألغي حصة جودي محمود',
  'مش لازم تلغي حصة جودي محمود',
  'مش ضروري تلغي حصة جودي محمود',
  'مش محتاج تلغي حصة جودي محمود',
  'حاسب تلغي حصة جودي محمود',
  'مش هتلغي حصة جودي محمود',
  'مش هنلغي حصة جودي محمود',
]) {
  assert.equal(isNegatedRequest(q), true, `refusal gated: ${q}`);
  assert.deepEqual(cmd(q).actions, [], `refusal executes nothing: ${q}`);
}
console.log('ok negation bare-imperative alternative');

// 3) Polite wrapper + imperative / second-person.
for (const [q, want] of [
  ['لو سمحت اعمل حصة لجودي محمود بكرة 9 بليل', ['add_lesson', 'g1']],
  ['لو سمحت احجز حصة لجودي محمود بكرة 9 بليل', ['add_lesson', 'g1']],
  ['لو سمحت ابدأ حصة لجودي محمود 9 ونص بليل', ['add_lesson', 'g1']],
  ['لو سمحت أجل حصة جودي محمود لبكرة', ['reschedule_lesson', 'l1']],
  ['بعد إذنك تلغي حصة جودي محمود؟', ['cancel_lesson', 'l1']],
  ['معلش تلغي حصة جودي محمود؟', ['cancel_lesson', 'l1']],
] as const) {
  assert.equal(isPoliteCommand(q), true, `polite command: ${q}`);
  assert.equal(isQuestionOnlyRequest(q), false, `not question-only: ${q}`);
  const r = cmd(q);
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.groupId || a.lessonId]), [want],
    `${q}: ${JSON.stringify(r)}`);
}
// Model path: polite imperative actions survive validation.
const model = parseAssistantReply(JSON.stringify({
  reply: 'تمام',
  actions: [{ type: 'add_lesson', groupId: 'g1', date: '2026-12-19', time: '21:00', label: 'x' }],
}), snap, 'لو سمحت اعمل حصة لجودي محمود بكرة 9 بليل');
assert.equal(model.actions?.length, 1, 'model polite-imperative action not stripped');
// Questions stay questions.
assert.equal(isQuestionOnlyRequest('لو سمحت تقولي حصتها إمتى؟'), true);
assert.equal(cmd('لو سمحت تقولي حصتها إمتى؟'), null);
assert.equal(isQuestionOnlyRequest('لو لغيت حصة جودي محمود هيحصل إيه؟'), true);
assert.equal(cmd('لو لغيت حصة جودي محمود هيحصل إيه؟'), null);
console.log('ok polite imperative');

console.log('review23Round11Boody20261221: all passed');
