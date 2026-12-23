/**
 * Boody REAL scenarios 2026-12-22 (Area 3) — Egyptian commands as
 * Abdo actually says them. Unwired (integrator wires). Covers the
 * 2026-12-20 Judy incident shape, ambiguity, corrections,
 * negation-with-alternative, danger cards, false-success guards,
 * Egyptian times, «مين دفع؟», ask-once missing info, memory/soul,
 * background tasks, voice silence hallucination, Groq fallback,
 * portal token never in chat/model prompt.
 * Fixes pinned here: short follow-up answers/corrections complete
 * the last lesson command locally; Whisper silence outros rejected.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseLocalCommand, parseWeekdayClock,
  localInstantAnswer, parseAssistantReply, buildAssistantPrompt,
  scrubPortalUrls, learnFromUserText, applyMemory, relevantMemory,
  normalizeBoodySoul, parseBoodyTaskRequest, addBoodyTask,
  cancelBoodyTask, formatBoodyTasks, isBoodyTaskListRequest,
  parseBoodyTaskCancel, isPaymentMessagesQuestion,
} from '../utils/aiAssistant';
import { isDangerousBoodyAction } from '../utils/boodyParity';
import { generateAssistantText } from '../services/groqService';
import { transcribeBoodyAudio, isBoodySilenceHallucination } from '../services/boodyVoice';

let n = 0;
const eq = (a: any, b: any, m?: string) => { n++; assert.equal(a, b, m); };
const ok = (a: any, m?: string) => { n++; assert.ok(a, m); };
const deep = (a: any, b: any, m?: string) => { n++; assert.deepEqual(a, b, m); };

// Friday 2026-12-18 evening — the Judy incident context.
const data = {
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', parentPhone: '01001234567' },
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
    { id: 'l1b', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2027-01-01', time: '21:15', status: 'scheduled' },
    { id: 'l2', groupId: 'g2', groupName: 'Judy Hossam El-Din', date: '2026-12-19', time: '16:00', status: 'scheduled' },
  ],
  payments: [
    { id: 'p1', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 200, status: 'paid' },
    { id: 'p2', studentId: 's3', studentName: 'عمر إيهاب', amountDue: 200, amountPaid: 0, status: 'pending' },
  ],
  todos: [],
};
const snap = buildAssistantSnapshot(data, new Date(2026, 11, 18, 20, 0));
const acts = (r: any) => (r?.actions || []).map((a: any) => [a.type, a.groupId || a.lessonId || a.studentId || a.paymentId, a.date, a.time]);

// --- Quick lesson by name + pronoun (the incident) ---
const histJudy = [
  { role: 'user', text: 'جودي محمود حصتها إمتى؟' },
  { role: 'assistant', text: 'حصتها الجمعة 21:15.' },
];
deep(acts(parseLocalCommand('حصة سريعة ليها 9 ونص', snap, null, histJudy)),
  [['add_lesson', 'g1', '2026-12-18', '21:30']], 'pronoun quick lesson 21:30 tonight');
// Morning: 9 ونص is 09:30, never flipped to night.
const morning = buildAssistantSnapshot(data, new Date(2026, 11, 18, 8, 0));
deep(acts(parseLocalCommand('حصة سريعة ليها 9 ونص', morning, null, histJudy)),
  [['add_lesson', 'g1', '2026-12-18', '09:30']], 'morning 9 ونص = 09:30');
// Past time today is refused honestly, not silently moved.
const past: any = parseLocalCommand('حصة سريعة ليها 9 ونص',
  buildAssistantSnapshot(data, new Date(2026, 11, 18, 10, 0)), null, histJudy);
eq(past.actions.length, 0); ok(/عدت النهاردة/.test(past.reply), 'past time refused');

// --- Ambiguous bare first name asks; full name never asks ---
const bare: any = parseLocalCommand('اعمل حصة لجودي بكرة الساعة 9', snap);
eq(bare.actions.length, 0); ok(/تقصد مين/.test(bare.reply), 'bare Judy asks');
deep(acts(parseLocalCommand('اعمل حصة لجودي محمود بكرة الساعة 9 ونص بليل', snap)),
  [['add_lesson', 'g1', '2026-12-19', '21:30']], 'full name executes to card');
deep(acts(parseLocalCommand('اعمل حصة لجودي حسام الدين بكرة الساعة 9 الصبح', snap)),
  [['add_lesson', 'g2', '2026-12-19', '09:00']], 'other Judy full name, 9 الصبح stays 09:00');

// --- Corrections ---
deep(acts(parseLocalCommand('قصدي جودي حسام الدين مش جودي محمود', snap, null,
  [{ role: 'user', text: 'الغي حصة جودي محمود' }])),
  [['cancel_lesson', 'l2', undefined, undefined]], 'قصدي X مش Y retargets');
// FIX: time correction completes the last command (was null -> model).
deep(acts(parseLocalCommand('لا قصدي الساعة 10 بليل', snap, null,
  [{ role: 'user', text: 'اعمل حصة لجودي محمود بكرة الساعة 9 بليل' }])),
  [['add_lesson', 'g1', '2026-12-19', '22:00']], 'لا قصدي الساعة 10 corrects time, keeps day');
deep(acts(parseLocalCommand('خليها 10 ونص بليل بدل 9', snap, null,
  [{ role: 'user', text: 'اعمل حصة لجودي محمود بكرة الساعة 9 بليل' }])),
  [['add_lesson', 'g1', '2026-12-19', '22:30']], 'خليها X بدل Y corrects time');

// --- Negation with alternative executes the alternative only ---
deep(acts(parseLocalCommand('متعملش حصة لجودي محمود، اعملها لعمر إيهاب بكرة الساعة 9 بليل', snap)),
  [['add_lesson', 'g3', '2026-12-19', '21:00']], 'negation alternative = Omar only');
deep(acts(parseLocalCommand('لا متلغيش حصة جودي محمود، الغي حصة جودي حسام الدين', snap)),
  [['cancel_lesson', 'l2', undefined, undefined]], 'negated cancel retargets');
deep(acts(parseLocalCommand('متعملش الحصة بكرة، اعملها بعد بكرة الساعة 9 بليل لجودي محمود', snap)),
  [['add_lesson', 'g1', '2026-12-20', '21:00']], 'negated day -> بعد بكرة');

// --- Egyptian times ---
eq(parseWeekdayClock('الساعة 9 وربع بليل').time, '21:15');
eq(parseWeekdayClock('9 ونص').time, '09:30');
eq(parseWeekdayClock('10 إلا ربع بليل').time, '21:45');
eq(parseWeekdayClock('9 الصبح').time, '09:00');
eq(parseWeekdayClock('12 ونص الضهر').time, '12:30');
deep(acts(parseLocalCommand('اعمل حصة لجودي محمود بعد بكرة الساعة 9 الصبح', snap)),
  [['add_lesson', 'g1', '2026-12-20', '09:00']], 'بعد بكرة = +2');
deep(acts(parseLocalCommand('اعمل حصة لجودي محمود الجمعة الجاية الساعة 9 الصبح', snap)),
  [['add_lesson', 'g1', '2026-12-25', '09:00']], 'الجمعة الجاية on Friday = +7');

// --- Danger cards: delete/money/bulk are dangerous; view pins ---
eq(isDangerousBoodyAction({ type: 'delete_group', groupId: 'g1' }), true);
eq(isDangerousBoodyAction({ type: 'delete_lesson', lessonId: 'l1' }), true);
eq(isDangerousBoodyAction({ type: 'record_payment', paymentId: 'p2', amount: 200 }), true);
eq(isDangerousBoodyAction({ type: 'add_lesson', groupId: 'g1' }), true, 'lesson add cards too');
const bulk: any = parseLocalCommand('امسح كل حصص جودي محمود', snap);
deep(bulk.actions.map((a: any) => a.lessonId), ['l1', 'l1b'], 'bulk كل = every lesson, not one');
ok(bulk.actions.every((a: any) => isDangerousBoodyAction(a)), 'bulk all dangerous');
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
ok(view.includes("destructive&&classifyBoodyConfirm(text)==='weak'"),
  'weak تمام/ايوه/ماشي never executes destructive card (team4 classifier)');
ok(view.includes('الكارت ده محتاج تأكيد صريح'), 'weak confirm asks explicit نفذ');
ok(/الغي الكارت/.test(view) && view.includes('لغيت كارت التأكيد ومش هنفذ حاجة'),
  'cancel card clears pending, executes nothing');
ok(view.includes('setPendingBoth(null)'), 'explicit confirm/cancel clears card (executes once)');
// Money: due student cards; nothing-due never invents a payment.
deep(acts(parseLocalCommand('عمر إيهاب دفع 200 جنيه', snap)),
  [['record_payment', 'p2', undefined, undefined]], 'payment cards for due student');
const noDue: any = parseLocalCommand('سجل دفعة 200 جنيه لجودي محمود', snap);
eq(noDue.actions.length, 0); ok(/مفيش مستحق/.test(noDue.reply), 'no invented payment');

// --- False-success prevention ---
const falseClaim = parseAssistantReply(JSON.stringify({
  reply: 'تمام، سجلت الحصة لجودي محمود بكرة 9 ونص', actions: [],
}), snap, 'اعمل حصة لجودي محمود بكرة 9 ونص');
eq((falseClaim.actions || []).length, 0);
ok(!/سجلت الحصة/.test(falseClaim.reply), 'model claim without action never relayed');
ok(view.includes("if(!id)throw new Error('الحصة ما اتسجلتش في الكالندر"),
  'executor verifies created lesson id before success');
ok(view.includes('بانت في الكالندر') && view.includes('وفي حصص النهاردة في الهومسكرين'),
  'success note names calendar + home visibility');
ok(view.includes('موجودة أصلًا في الكالندر، فما سجلتهاش تاني'), 'duplicate said out loud');

// --- «مين دفع؟» ---
eq(isPaymentMessagesQuestion('مين دفع؟'), false, 'bare مين دفع answers from data, not SMS scan (live sandbox)');
eq(isPaymentMessagesQuestion('اقرأ الرسائل وقولي مين دفع'), true, 'explicit messages wording still scans');
ok(/جودي محمود 200/.test(localInstantAnswer('مين دفع؟', snap, []) || ''), 'مين دفع lists who paid from records');
eq(isPaymentMessagesQuestion('مين دفع ومين مدفعش؟'), false, 'due-list question stays data');
ok(/عمر إيهاب 200/.test(localInstantAnswer('مين لسه مدفعش؟', snap, []) || ''), 'who still owes');
ok(/مستحق 200/.test(localInstantAnswer('عمر إيهاب دفع؟', snap, []) || ''), 'named unpaid');
ok(/مفيش مستحق/.test(localInstantAnswer('جودي محمود دفعت؟', snap, []) || ''), 'named paid-up');

// --- Missing info asks once, answer completes (FIX) ---
const missTime: any = parseLocalCommand('اعمل حصة لجودي محمود بكرة', snap);
eq(missTime.actions.length, 0); ok(/الساعة كام/.test(missTime.reply), 'asks time once');
deep(acts(parseLocalCommand('9 ونص بليل', snap, null, [
  { role: 'user', text: 'اعمل حصة لجودي محمود بكرة' },
  { role: 'assistant', text: missTime.reply },
])), [['add_lesson', 'g1', '2026-12-19', '21:30']], 'time answer completes, no re-ask');
const missWho: any = parseLocalCommand('اعمل حصة بكرة الساعة 9 بليل', snap);
eq(missWho.actions.length, 0); ok(/حصة مين/.test(missWho.reply), 'asks who once');
deep(acts(parseLocalCommand('جودي محمود', snap, null, [
  { role: 'user', text: 'اعمل حصة بكرة الساعة 9 بليل' },
  { role: 'assistant', text: missWho.reply },
])), [['add_lesson', 'g1', '2026-12-19', '21:00']], 'name answer completes');
const bareAnswer: any = parseLocalCommand('جودي', snap, null, [
  { role: 'user', text: 'اعمل حصة بكرة الساعة 9 بليل' },
  { role: 'assistant', text: missWho.reply },
]);
eq(bareAnswer.actions.length, 0); ok(/تقصد مين/.test(bareAnswer.reply), 'bare Judy answer still asks');

// --- Memory / soul: save, recall scoped, forget scoped ---
eq(learnFromUserText('افتكر إن جودي بتحب الواجب القصير')?.kind, 'remember');
eq(learnFromUserText('انسى إن جودي بتحب الواجب القصير')?.kind, 'forget');
eq(learnFromUserText('قصدي جودي محمود'), null, 'correction is not memory');
let mem = applyMemory([], 'remember', 'جودي بتحب الواجب القصير');
mem = applyMemory(mem, 'remember', 'عمر بيحب الألعاب');
eq(mem.length, 2);
ok(relevantMemory(mem, 'جودي عاملة ايه في الواجب').includes('جودي بتحب الواجب القصير'));
const afterForget = applyMemory(mem, 'forget', 'جودي بتحب الواجب القصير');
deep(afterForget.map((m: any) => m.text), ['عمر بيحب الألعاب'], 'forget is scoped');
eq(normalizeBoodySoul('  رد في سطرين  '), 'رد في سطرين');
eq(normalizeBoodySoul('x'.repeat(5000)).length, 2000, 'soul capped');

// --- Background tasks: create / list / cancel ---
const taskReq = parseBoodyTaskRequest('فكرني بكرة أكلم ولي أمر جودي', new Date(2026, 11, 18, 10, 0));
ok(taskReq && /أكلم ولي أمر جودي/.test(taskReq.text), 'remind task parsed');
eq(new Date(taskReq!.dueAt!).getDate(), 19, 'بكرة due tomorrow');
const followReq = parseBoodyTaskRequest('تابع موضوع دفع عمر وقولي لو دفع', new Date(2026, 11, 18, 10, 0));
eq(followReq?.kind, 'follow');
let tasks: any[] = [];
const added = addBoodyTask(tasks, { text: 'أكلم ولي أمر جودي', kind: 'remind' });
tasks = added.tasks; eq(tasks.length, 1);
eq(isBoodyTaskListRequest('إيه مهامك؟'), true);
ok(/أكلم ولي أمر جودي/.test(formatBoodyTasks(tasks)), 'list shows task');
const cancelTarget = parseBoodyTaskCancel('الغي مهمة أكلم ولي أمر جودي', tasks);
eq(cancelTarget?.id, added.task.id);
eq(cancelBoodyTask(tasks, added.task.id).length, 0, 'cancel removes only it');

// --- Voice: silence hallucination guard (FIX) ---
eq(isBoodySilenceHallucination('شكراً لكم على المشاهدة'), true);
eq(isBoodySilenceHallucination('اشتركوا في القناة وفعلوا زر الجرس'), true);
eq(isBoodySilenceHallucination('حصة سريعة لجودي محمود 9 ونص'), false);
eq(isBoodySilenceHallucination('شكرا يا بودي، اعمل حصة لجودي محمود بكرة 9'), false,
  'real command containing شكرا passes');
const blob = new Blob([new Uint8Array(2048).fill(7)], { type: 'audio/webm' });
await assert.rejects(
  transcribeBoodyAudio(blob, { idToken: 't', fetchImpl: (async () =>
    ({ ok: true, status: 200, json: async () => ({ text: 'شكراً لكم على المشاهدة' }) })) as any }),
  (e: any) => e.message === 'transcribe-silence'); n++;
eq(await transcribeBoodyAudio(blob, { idToken: 't', fetchImpl: (async () =>
  ({ ok: true, status: 200, json: async () => ({ text: 'حصة سريعة لجودي محمود 9 ونص' }) })) as any }),
  'حصة سريعة لجودي محمود 9 ونص', 'real transcript passes to ask pipeline');
ok(view.includes('transcribe-silence') && view.includes('ما نفذتش حاجة'),
  'silence shown honestly, nothing executed');

// --- Groq fallback logic ---
const gemini = async () => 'gemini-reply';
for (const [label, fetchImpl] of [
  ['empty', async () => ({ ok: true, status: 200, json: async () => ({ text: '  ' }) })],
  ['429', async () => ({ ok: false, status: 429, json: async () => ({}) })],
  ['503-no-secret', async () => ({ ok: false, status: 503, json: async () => ({}) })],
  ['network', async () => { throw new Error('net'); }],
] as any[]) {
  const r = await generateAssistantText('prompt', { idToken: 't', fetchImpl, gemini } as any);
  deep([r.text, r.via], ['gemini-reply', 'gemini'], `groq ${label} -> gemini`);
}
const groqOk = await generateAssistantText('prompt', {
  idToken: 't', gemini,
  fetchImpl: (async () => ({ ok: true, status: 200, json: async () => ({ text: 'groq-reply' }) })) as any,
} as any);
deep([groqOk.text, groqOk.via], ['groq-reply', 'groq'], 'groq ok stays groq, via honest');

// --- Portal link never in chat / model prompt ---
const prompt = buildAssistantPrompt('ابعت لينك بوابة جودي محمود', snap, [], [
  { role: 'user', text: 'اللينك القديم https://gluck.example/#/parent/SECRETTOKEN99' },
]);
ok(!prompt.includes('SECRETTOKEN99'), 'portal token scrubbed from prompt history');
ok(!prompt.includes('01001234567'), 'parent phone never in model prompt');
eq(scrubPortalUrls('https://x.example/#/parent/abc123token'), '[رابط بوابة محجوب]');
ok(!scrubPortalUrls('افتح ?guest=SECRETTOKEN99').includes('SECRETTOKEN99'), 'guest token scrubbed');
const portalCmd: any = parseLocalCommand('ابعت لينك بوابة جودي محمود', snap);
eq(portalCmd.actions[0].type, 'portal_link');
ok(!JSON.stringify(portalCmd).includes('SECRET'), 'portal action carries no token to chat');
const modelLeak = parseAssistantReply(JSON.stringify({
  reply: 'اللينك https://x.example/#/parent/SECRETTOKEN99',
  actions: [{ type: 'navigate', tab: 'home', label: 'x' }],
}), snap, 'افتح الرئيسية');
ok(!modelLeak.reply.includes('SECRETTOKEN99'), 'model portal leak never relayed');

console.log(`realScenarios20261222Boody: ${n} assertions passed`);
