/**
 * Boody golden set (small-safe-batch 2026-12-20).
 * Deterministic Egyptian-Arabic command cases that must never
 * regress when the model (Gemini/Groq) or prompt changes:
 * negation/question never execute, ٩ الصبح = 09:00, invented
 * ids/prices/grades are dropped, delete-lesson != delete-group.
 * The same cases seed promptfooconfig.yaml for live model evals
 * (dev-only via npx promptfoo; zero APK size).
 */
import assert from 'node:assert';
import {
  ALL_ACTION_TYPES, buildAssistantSnapshot, isNavigateRequest, isNegatedRequest,
  isQuestionOnlyRequest, localInstantAnswer,
  parseAssistantReply, parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';
import { isDangerousBoodyAction } from '../utils/boodyParity';

const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'جودي', groupId: 'g1' }],
  groups: [{ id: 'g1', name: 'Judy', pricePerSession: 150 }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy', date: '2099-01-01', time: '22:00', status: 'scheduled' }],
  payments: [{ id: 'p1', studentId: 's1', studentName: 'جودي', amountDue: 200, amountPaid: 0, status: 'pending' }],
  todos: [],
}, new Date(2026, 11, 19, 12, 0));

// Clock golden cases.
assert.deepEqual(parseWeekdayClock('الجمعة ٩ الصبح'), { weekday: 5, fromWeekday: undefined, time: '09:00' });
assert.equal(parseWeekdayClock('الجمعة 9 مساء').time, '21:00');
assert.equal(parseWeekdayClock('السبت 12 بليل').time, '00:00');

// Negation / question never execute.
assert.ok(isNegatedRequest('لا تضيف طالب'));
assert.ok(isNegatedRequest('مش هغير السعر'));
const neg: any = parseLocalCommand('لا تضيف طالب لجروب Judy', snap);
assert.equal(neg?.actions?.length ?? 0, 0, 'negation executes nothing');
const question: any = parseLocalCommand('أضيف طالب لجروب Judy؟', snap);
assert.notEqual(question?.kind, 'actions', 'question does not execute');

// Invented id / price dropped; valid sibling survives.
const invented = parseAssistantReply(JSON.stringify({
  reply: 'x',
  actions: [
    { type: 'cancel_lesson', lessonId: 'fake', label: 'x' },
    { type: 'record_payment', paymentId: 'p1', amount: 9999, label: 'x' },
    { type: 'add_todo', text: 'تابع جودي', label: 'x' },
  ],
}), snap, 'الغي الحصة وسجل الدفع');
assert.deepEqual(invented.actions?.map((a: any) => a.type), ['add_todo']);

// Delete lesson is not delete group (distinct golden actions).
const delLesson = parseAssistantReply(JSON.stringify({
  reply: 'x', actions: [{ type: 'delete_lesson', lessonId: 'l1', label: 'x' }],
}), snap, 'امسح حصة جودي');
assert.equal(delLesson.actions?.[0]?.type, 'delete_lesson');
assert.ok(!(delLesson.actions?.[0] as any)?.groupId, 'lesson delete carries no group delete');

// Every action type is in the golden registry (new actions must
// add a case above or extend this list deliberately).
assert.ok(ALL_ACTION_TYPES.length >= 76, `actions=${ALL_ACTION_TYPES.length}`);
assert.equal(new Set(ALL_ACTION_TYPES).size, ALL_ACTION_TYPES.length, 'no duplicate action types');

// ---- 2026-12-20 screenshot: navigation instead of answering ----
// Sunday 2026-12-20 21:09, Judy Mahmoud single Fri 22:00, plus the
// other Judys who must never be merged with her.
const snap2 = buildAssistantSnapshot({
  students: [
    { id: 'jm', name: 'جودي محمود', nameEn: 'Judy Mahmoud', groupId: 'gjm', parentPhone: '01012345678' },
    { id: 'jh', name: 'جودي حسام الدين', nameEn: 'Judy Hossam El-Din', groupId: 'gjh' },
    { id: 'jms', name: 'جودي محمد سيد', nameEn: 'Judy Mohamed Sayed', groupId: 'gjms' },
  ],
  groups: [
    { id: 'gjm', name: 'Judy Mahmoud', scheduleDays: ['Friday'], scheduleTime: '22:00', pricePerSession: 150 },
    { id: 'gjh', name: 'Lara und Julia', scheduleDays: ['Saturday'], scheduleTime: '16:00' },
    { id: 'gjms', name: 'Kinda and Judy', scheduleDays: ['Saturday'], scheduleTime: '14:00' },
  ],
  lessons: [
    { id: 'lfri', groupId: 'gjm', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '22:00', status: 'scheduled' },
  ],
  payments: [], todos: [],
}, new Date(2026, 11, 20, 21, 9));
const hist = [{ role: 'user', text: 'عايز أبدأ حصة لجودي محمود الساعة 9 وربع' }];

// Start lesson = one add_lesson card for TONIGHT 21:15, not a claim.
const start: any = parseLocalCommand('عايز أبدأ حصة لجودي محمود الساعة 9 وربع', snap2);
assert.equal(start?.kind, 'actions');
assert.deepEqual(start.actions.map((a: any) => [a.type, a.groupId, a.date, a.time]),
  [['add_lesson', 'gjm', '2026-12-20', '21:15']], 'start lesson tonight 21:15 Judy Mahmoud only');
const startParsed = parseAssistantReply(JSON.stringify({
  reply: 'تمام، سجلت حصة لجودي محمود النهاردة الساعة 21:15.',
  actions: start.actions, followUps: ['تأكيد الحصة', 'إضافة واجب'],
}), snap2, 'عايز أبدأ حصة لجودي محمود الساعة 9 وربع', { local: true });
assert.equal(startParsed.actions?.length, 1, 'card survives validation');
assert.ok(!/سجلت/.test(startParsed.reply), 'no false recorded claim before confirmation');
assert.ok(!(startParsed.followUps || []).includes('تأكيد الحصة'), 'no duplicate confirm follow-up');

// Confirm phrase alone re-records nothing.
const confirm: any = parseLocalCommand('تأكيد الحصة', snap2);
assert.equal(confirm?.actions?.length ?? 0, 0, 'confirm phrase creates nothing');

// Questions without «؟» are questions, never navigation.
for (const q of ['مظهرتش ليه في الكالندر بتاع البرنامج', 'ها مظهرتش ليه', 'في جودي محمود عارفها', 'ميعادها إمتى']) {
  assert.ok(isQuestionOnlyRequest(q), `question: ${q}`);
  assert.ok(!isNavigateRequest(q), `not navigation: ${q}`);
  const nav = parseAssistantReply(JSON.stringify({
    reply: 'تمام، نفذت: فتح صفحة الجدول',
    actions: [{ type: 'navigate', tab: 'schedule', label: 'فتح صفحة الجدول' }],
  }), snap2, q);
  assert.equal(nav.actions?.length ?? 0, 0, `navigate stripped: ${q}`);
  assert.ok(!/نفذت:|فتح صفحة/.test(nav.reply), `no false executed claim: ${q}`);
}
assert.ok(isNavigateRequest('افتح الجدول'), 'explicit open still navigates');

// Answers from data with pronoun/history resolution.
const why = localInstantAnswer('مظهرتش ليه في الكالندر بتاع البرنامج', snap2, hist,
  [{ type: 'add_lesson', groupId: 'gjm', date: '2026-12-20', time: '21:15' }]) || '';
assert.ok(/كارت التأكيد لسه مستني/.test(why), `why-not-appearing explains pending card: ${why}`);
const why2 = localInstantAnswer('ها مظهرتش ليه', snap2, hist, []) || '';
assert.ok(/جودي محمود/.test(why2) && /ما اتسجلتش|مفيش حصة/.test(why2), `pronoun why: ${why2}`);
const know = localInstantAnswer('في جودي محمود عارفها', snap2, hist, []) || '';
assert.ok(/عارف جودي محمود/.test(know) && /22:00/.test(know), `know her: ${know}`);
const when = localInstantAnswer('ميعادها إمتى', snap2, hist, []) || '';
assert.ok(/جودي محمود/.test(when) && /2026-12-25/.test(when) && /22:00/.test(when), `when: ${when}`);

// Duplicate lesson at the same slot is refused, said out loud.
const snap3 = buildAssistantSnapshot({
  students: [{ id: 'jm', name: 'جودي محمود', groupId: 'gjm' }],
  groups: [{ id: 'gjm', name: 'Judy Mahmoud', scheduleDays: ['Friday'], scheduleTime: '22:00' }],
  lessons: [{ id: 'lt', groupId: 'gjm', groupName: 'Judy Mahmoud', date: '2026-12-20', time: '21:15', status: 'scheduled' }],
  payments: [], todos: [],
}, new Date(2026, 11, 20, 21, 9));
const dup: any = parseLocalCommand('عايز أبدأ حصة لجودي محمود الساعة 9 وربع', snap3);
assert.equal(dup?.actions?.length ?? 0, 0, 'duplicate lesson not re-created');
assert.ok(/موجودة أصلًا/.test(dup?.reply || ''), 'duplicate said out loud');

// «ولا لا / ولا لسه» and hypotheticals are questions, not cards.
for (const q of ['جودي محمود دفعت الـ200 ولا لا', 'حصة جودي محمود خلصت ولا لسه', 'لو لغيت حصة جودي محمود بكرة']) {
  assert.ok(isQuestionOnlyRequest(q), `question: ${q}`);
  const r: any = parseLocalCommand(q, snap2);
  assert.equal(r?.actions?.length ?? 0, 0, `no execution card: ${q}`);
}

// ---- 2026-12-20 21:15 screenshot: pronoun + quick lesson + لا ----
const hist2 = [
  { role: 'user', text: 'في طالبة إسمها جودي محمود ؟' },
  { role: 'assistant', text: 'أيوه، جودي محمود موجودة في الصف Grade 11 مع مجموعة Judy Mahmoud. تحب أفتح لك صفحتها؟' },
];
const quickPhrase = 'لا عايزين نبدأ حصة سريعة ليها الساعة 9 ونص و تتحط في الكالندر و الهومسكرين';
assert.ok(!isNegatedRequest(quickPhrase), 'لا + alternative is not a refusal');
assert.ok(!isQuestionOnlyRequest(quickPhrase), 'quick lesson is a command');
const quick: any = parseLocalCommand(quickPhrase, snap2, null, hist2);
assert.equal(quick?.kind, 'actions', `quick lesson parsed: ${JSON.stringify(quick)}`);
assert.deepEqual(quick.actions.map((a: any) => [a.type, a.groupId, a.date, a.time]),
  [['add_lesson', 'gjm', '2026-12-20', '21:30']], 'ليها = Judy Mahmoud, 9 ونص at night = 21:30 today');
const quickParsed = parseAssistantReply(JSON.stringify({
  reply: 'تمام، سجلت الحصة.', actions: quick.actions,
}), snap2, quickPhrase, { local: true, history: hist2 });
assert.equal(quickParsed.actions?.length, 1, 'quick lesson card survives validation (date grounded)');
assert.ok(/Judy Mahmoud/.test(quickParsed.actions[0].label) && /21:30/.test(quickParsed.actions[0].label),
  `card names group+time: ${quickParsed.actions[0].label}`);
assert.ok(!/سجلت/.test(quickParsed.reply), 'no false recorded claim before confirmation');
// Pronoun with NO history asks who — never guesses a Judy.
const noHist: any = parseLocalCommand('عايزين نبدأ حصة سريعة ليها الساعة 9 ونص', snap2, null, []);
assert.equal(noHist?.actions?.length ?? 0, 0, 'pronoun without history creates nothing');
assert.ok(/حصة مين/.test(noHist?.reply || ''), 'asks who honestly');
// Negation + alternative: only the alternative runs, name from clause 1.
const alt: any = parseLocalCommand('مش عايز أفتح صفحة جودي محمود بس ابدأ حصة ليها الساعة 10 إلا ربع', snap2, null, []);
assert.deepEqual(alt?.actions?.map((a: any) => [a.type, a.groupId, a.time]),
  [['add_lesson', 'gjm', '21:45']], 'بس alternative + إلا ربع evening flip');
// Correction in history: last named student wins.
const corrHist = [{ role: 'user', text: 'مش جودي محمود، جودي حسام الدين' }];
const corr: any = parseLocalCommand('ابدأ حصة ليها الساعة 9 ونص', snap2, null, corrHist);
assert.equal(corr?.actions?.[0]?.groupId, 'gjh', 'correction resolves to Judy Hossam group');
// Tomorrow / بعد بكرة / وربع: no evening flip for future days.
const tom: any = parseLocalCommand('ابدأ حصة لجودي محمود بكرة الساعة 9 ونص', snap2);
assert.deepEqual(tom?.actions?.map((a: any) => [a.date, a.time]), [['2026-12-21', '09:30']], 'بكرة 9 ونص stays morning');
const afterTom: any = parseLocalCommand('ابدأ حصة لجودي محمود بعد بكرة الساعة 9 وربع', snap2);
assert.deepEqual(afterTom?.actions?.map((a: any) => [a.date, a.time]), [['2026-12-22', '09:15']], 'بعد بكرة is +2 days');
// Confirm/cancel phrases alone create nothing locally.
for (const q of ['نفذ الكارت', 'اكدها', 'تمام نفذها']) {
  const r: any = parseLocalCommand(q, snap2);
  assert.equal(r?.actions?.length ?? 0, 0, `confirm phrase alone: ${q}`);
}
// ---- Delete-group safety: dangerous card, exact name, no bare Judy ----
const snapDel = buildAssistantSnapshot({
  students: [
    { id: 'jm', name: 'جودي محمود', nameEn: 'Judy Mahmoud', groupId: 'gjm' },
    { id: 'jh', name: 'جودي حسام الدين', nameEn: 'Judy Hossam El-Din', groupId: 'gjh' },
    { id: 'jms', name: 'جودي محمد سيد', nameEn: 'Judy Mohamed Sayed', groupId: 'gjms' },
  ],
  groups: [
    { id: 'gjm', name: 'Judy Mahmoud' },
    { id: 'gjh', name: 'Judy Hossam El-Din' },
    { id: 'gjms', name: 'Kinda and Judy' },
  ],
  lessons: [], payments: [], todos: [],
}, new Date(2026, 11, 20, 21, 15));
const delReply = (action: any, q: string) => parseAssistantReply(
  JSON.stringify({ reply: 'x', actions: [action] }), snapDel, q);
assert.equal(delReply({ type: 'delete_group', groupId: 'gjh', label: 'x' }, 'امسح جروب جودي').actions?.length, 0,
  'bare Judy never deletes a group');
assert.equal(delReply({ type: 'delete_group', groupId: 'gjh', label: 'x' }, 'امسح جودي حسام الدين').actions?.length, 0,
  'student-scope delete is not group delete');
const delGroup = delReply({ type: 'delete_group', groupId: 'gjh', label: 'x' }, 'امسح جروب جودي حسام الدين');
assert.equal(delGroup.actions?.length, 1, 'explicit full-name group delete reaches card');
assert.ok(/حذف المجموعة Judy Hossam El-Din/.test(delGroup.actions[0].label),
  `card names exact group: ${delGroup.actions[0].label}`);
assert.ok(isDangerousBoodyAction(delGroup.actions[0]), 'delete_group always needs confirmation card');
assert.equal(delReply({ type: 'app_command', op: 'cascade_delete_group', groupId: 'gjh', label: 'x' }, 'امسح جودي').actions?.length, 0,
  'cascade bare Judy dropped');
const cascade = delReply({ type: 'app_command', op: 'cascade_delete_group', groupId: 'gjh', label: 'x' }, 'امسح جروب جودي حسام الدين بكل حصصه');
assert.equal(cascade.actions?.length, 1, 'cascade explicit group reaches card');
assert.ok(isDangerousBoodyAction(cascade.actions[0]) && /Judy Hossam El-Din/.test(cascade.actions[0].label),
  'cascade dangerous + exact name');


// Multi-turn: pronoun questions + negation scope + duplicate quick lesson.
const herWhen = localInstantAnswer('هي ميعادها إمتى', snap2, hist2, []) || '';
assert.ok(/جودي محمود/.test(herWhen) && /22:00/.test(herWhen), `هي ميعادها: ${herWhen}`);
const altQ = localInstantAnswer('مش عايز أفتح صفحتها بس قولي ميعادها إمتى', snap2, hist2, []) || '';
assert.ok(/جودي محمود/.test(altQ), `negation+question alternative answered: ${altQ}`);
assert.ok(isNegatedRequest('مش عايز ألغي حصة جودي محمود'), 'pure negation stays refusal');
const pureNeg: any = parseLocalCommand('مش عايز ألغي حصة جودي محمود', snap2, null, hist2);
assert.equal(pureNeg?.actions?.length ?? 0, 0, 'pure negation executes nothing');
const snapDupQuick = buildAssistantSnapshot({
  students: [{ id: 'jm', name: 'جودي محمود', nameEn: 'Judy Mahmoud', groupId: 'gjm' }],
  groups: [{ id: 'gjm', name: 'Judy Mahmoud', scheduleDays: ['Friday'], scheduleTime: '22:00' }],
  lessons: [{ id: 'lq', groupId: 'gjm', groupName: 'Judy Mahmoud', date: '2026-12-20', time: '21:30', status: 'scheduled' }],
  payments: [], todos: [],
}, new Date(2026, 11, 20, 21, 15));
const dupQuick: any = parseLocalCommand(quickPhrase, snapDupQuick, null, hist2);
assert.equal(dupQuick?.actions?.length ?? 0, 0, 'duplicate quick lesson not re-created');
assert.ok(/موجودة أصلًا/.test(dupQuick?.reply || ''), 'duplicate quick lesson said out loud');
assert.equal(parseWeekdayClock('بكرة 9 الصبح').time, '09:00', '9 الصبح never flips');
assert.equal(parseWeekdayClock('الساعة 10 إلا ربع بليل').time, '21:45', 'إلا ربع بليل');


// Audit P1: delete scope / middle-name / adjacency / بعد بكرة model path.
assert.equal(delReply({ type: 'delete_group', groupId: 'gjh', label: 'x' }, 'شيل جودي حسام الدين من الجروب').actions?.length, 0, 'remove-from-group is not delete group');
assert.equal(delReply({ type: 'delete_group', groupId: 'gjh', label: 'x' }, 'امسح حصة جروب جودي حسام الدين').actions?.length, 0, 'lesson delete is not group delete');
assert.equal(delReply({ type: 'delete_student', studentId: 'jms', label: 'x' }, 'امسح محمد').actions?.length, 0, 'middle name never targets student');
assert.equal(delReply({ type: 'delete_group', groupId: 'gjh', label: 'x' }, 'امسح جروب جودي، وحسام هييجي بكرة').actions?.length, 0, 'distinguishing part must follow name');
assert.ok(/فيه 1 طالب/.test(delGroup.actions[0].label) && /سلة المحذوفات/.test(delGroup.actions[0].label), `delete card consequences: ${delGroup.actions[0].label}`);
const afterTomModel = parseAssistantReply(JSON.stringify({ reply: 'x', actions: [{ type: 'add_lesson', groupId: 'gjm', date: '2026-12-22', time: '21:00', label: 'x' }] }), snap2, 'ضيف حصة لجودي محمود بعد بكرة الساعة 9 بليل');
assert.equal(afterTomModel.actions?.length, 1, 'بعد بكرة +2 grounded in model path');
assert.equal(parseWeekdayClock('الساعة 9 وتلت بليل').time, '21:20', 'وتلت');
assert.equal(parseWeekdayClock('ساعة 9 إلا خمسة بليل').time, '20:55', 'إلا خمسة + ساعة');
assert.equal(parseWeekdayClock('9 و نص بليل').time, '21:30', 'و نص with space');
const bareWhen = localInstantAnswer('إمتى حصة جودي؟', snap2, hist2, []) || '';
assert.ok(/أكتر من طالب|تقصد مين/.test(bareWhen), `explicit bare Judy asks: ${bareWhen}`);


// Audit P0: same-message correction, pronoun everywhere, negation+alternative.
const corrWhen = localInstantAnswer('مش جودي محمود، جودي حسام الدين، ميعادها إمتى', snap2, hist2, []) || '';
assert.ok(/جودي حسام الدين/.test(corrWhen) && !/ميعاد جودي محمود/.test(corrWhen), `correction when: ${corrWhen}`);
const corrStart: any = parseLocalCommand('مش جودي محمود، جودي حسام الدين، ابدا حصة ليها 9 ونص', snap2, null, hist2);
assert.equal(corrStart?.actions?.[0]?.groupId, 'gjh', 'correction start lesson target');
const cancelPron: any = parseLocalCommand('الغي حصتها الجاية', snap2, null, hist2);
assert.deepEqual(cancelPron?.actions?.map((a: any) => [a.type, a.lessonId]), [['cancel_lesson', 'lfri']], 'الغي حصتها pronoun');
const changePron: any = parseLocalCommand('غير ميعادها للسبت 8 بليل', snap2, null, hist2);
assert.deepEqual(changePron?.actions?.map((a: any) => [a.type, a.groupId, a.weekday, a.time]),
  [['change_group_time', 'gjm', 6, '20:00']], 'غير ميعادها pronoun executes, not answers');
const portalPron: any = parseLocalCommand('ابعت رابطها واتساب', snap2, null, hist2);
assert.deepEqual(portalPron?.actions?.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'whatsapp', 'jm']], 'رابطها pronoun, no name question');
const openPron: any = parseLocalCommand('افتح ملفها', snap2, null, hist2);
assert.deepEqual(openPron?.actions?.map((a: any) => [a.type, a.studentId]), [['open_student', 'jm']], 'ملفها pronoun');
assert.ok(!isNegatedRequest('مش عايز ألغيها، أجلها لبكرة'), 'negation+comma alternative');
assert.ok(!isNegatedRequest('لا متلغيش الحصة، أجلها لبكرة'), 'مت…ش + alternative');
const haStatus = localInstantAnswer('ها ظهرت؟', snap2, hist2,
  [{ type: 'add_lesson', groupId: 'gjm', date: '2026-12-20', time: '21:30', label: 'إضافة حصة Judy Mahmoud 21:30' }]) || '';
assert.ok(/مستني تأكيدك/.test(haStatus), `ها status: ${haStatus}`);
const falseClaim = parseAssistantReply(JSON.stringify({ reply: 'تمام سجلتها وظهرت في الكالندر', actions: [] }), snap2, 'ابدأ حصة لجودي محمود 9 ونص');
assert.ok(!/سجلتها|ظهرت في الكالندر/.test(falseClaim.reply), `false success stripped: ${falseClaim.reply}`);

console.log('boody golden ok');
