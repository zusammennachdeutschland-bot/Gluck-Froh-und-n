/**
 * Boody golden Egyptian cases — named partials from the 2026-12-20
 * smart fix, fixed 2026-12-21 (team 3/10). Own file, NOT wired into
 * package.json test chain yet (integrator wires it).
 * Covers: explicit conversation state (+pronoun gender), «قصدي X»
 * entity correction not memory, «طب وهي؟» local answer, duplicate
 * pending card guard, «الجمعة الجاية» on Friday = +7, «1 إلا ربع»
 * = 12:45, danger-card visual + undo honesty.
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, deriveConversationState, learnFromUserText,
  isSameBoodyRequest, localInstantAnswer, nextWeekdayOffset, parseLocalCommand, parseWeekdayClock,
  addGroupMissingPricing, addGroupPricingPending, parseAssistantReply,
} from '../utils/aiAssistant';
import { isDangerousBoodyAction } from '../utils/boodyParity';

// Friday 2026-12-18, 10:00 local.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Judy Hossam El-Din', nameAr: 'جودي حسام الدين', groupId: 'g2', gender: 'female' },
    { id: 's3', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g3', gender: 'male' },
    { id: 's4', name: 'Malek Fawzan', nameAr: 'مالك فوزان', groupId: 'g4', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }] },
    { id: 'g2', name: 'Judy Hossam El-Din', schedules: [{ day: 'Saturday', time: '16:00' }] },
    { id: 'g3', name: 'Omar Ehab', schedules: [{ day: 'Sunday', time: '18:00' }] },
    { id: 'g4', name: 'Malek Fawzan', schedules: [{ day: 'Monday', time: '17:00' }] },
  ],
  lessons: [
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' },
    { id: 'l2', groupId: 'g2', groupName: 'Judy Hossam El-Din', date: '2026-12-19', time: '16:00', status: 'scheduled' },
    { id: 'l4', groupId: 'g4', groupName: 'Malek Fawzan', date: '2026-12-21', time: '17:00', status: 'scheduled' },
  ],
  payments: [{ id: 'p1', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 0, status: 'pending' }], todos: [],
}, new Date(2026, 11, 18, 10, 0));
assert.equal(snap.today, '2026-12-18');

// «1 إلا ربع» with no daypart is 12:45, never 00:45; بليل stays 00:45.
assert.equal(parseWeekdayClock('الساعة 1 إلا ربع').time, '12:45');
assert.equal(parseWeekdayClock('واحدة إلا ربع').time, '12:45');
assert.equal(parseWeekdayClock('الساعة 1 إلا ربع بليل').time, '00:45');
assert.equal(parseWeekdayClock('الساعة 10 إلا ربع بليل').time, '21:45');
assert.equal(parseWeekdayClock('9 الصبح').time, '09:00', '9 الصبح never flips');

// «الجمعة الجاية» said ON Friday = next week; bare الجمعة = today.
assert.equal(nextWeekdayOffset('الجمعة الجاية', 5, 5), 7);
assert.equal(nextWeekdayOffset('الجمعة', 5, 5), 0);
assert.equal(nextWeekdayOffset('السبت الجاي', 6, 5), 1);
const nextFri: any = parseLocalCommand('اعمل حصة لجودي محمود الجمعة الجاية الساعة 9 الصبح', snap);
assert.equal(nextFri?.actions?.[0]?.type, 'add_lesson');
assert.equal(nextFri.actions[0].date, '2026-12-25', 'الجمعة الجاية on Friday is +7');
assert.equal(nextFri.actions[0].time, '09:00');

// «قصدي X» corrects who we mean — never saved as memory.
assert.equal(learnFromUserText('قصدي جودي محمود'), null);
assert.equal(learnFromUserText('قصدي جودي حسام مش جودي محمود'), null);
assert.equal(learnFromUserText('قصدي إن الحصة يوم الجمعة')?.kind, 'remember');
assert.equal(learnFromUserText('الصح إن سعر الحصة 150')?.kind, 'remember');
assert.equal(learnFromUserText('افتكر إن جودي بتحب الواجب القصير')?.kind, 'remember');

// «طب وهي؟» + «قصدي جودي محمود» answer locally from state, no model.
const hist = [
  { role: 'user', text: 'جودي محمود حصتها إمتى؟' },
  { role: 'assistant', text: 'حصتها الجمعة 21:15.' },
];
const tabWeya = localInstantAnswer('طب وهي؟', snap, hist);
assert.ok(tabWeya && tabWeya.includes('جودي محمود'), `طب وهي local: ${tabWeya}`);
const qasdi = localInstantAnswer('قصدي جودي محمود', snap, hist);
assert.ok(qasdi && qasdi.includes('جودي محمود'), `قصدي local: ${qasdi}`);
const noHist = localInstantAnswer('طب وهي؟', snap, []);
assert.ok(noHist && /مين/.test(noHist), 'no state -> asks who, never invents');

// Explicit conversation state: pronoun gender skips wrong-gender mention.
const hist2 = [
  { role: 'user', text: 'جودي محمود حصتها إمتى؟' },
  { role: 'user', text: 'وعمر إيهاب دفع؟' },
];
assert.equal(deriveConversationState(hist2, snap, 'طب وهي؟', 'f').student?.id, 's1');
assert.equal(deriveConversationState(hist2, snap, 'طب وهو؟', 'm').student?.id, 's3');
assert.equal(deriveConversationState(hist2, snap).groupName, 'Omar Ehab');

// Danger card: dangerous actions need the card, safe ones do not.
assert.equal(isDangerousBoodyAction({ type: 'delete_group', groupId: 'g1' }), true);
assert.equal(isDangerousBoodyAction({ type: 'record_payment', paymentId: 'p1', amount: 100 }), true);
assert.equal(isDangerousBoodyAction({ type: 'navigate', tab: 'home' }), false);

// View guards (source-level, same style as other Boody view tests):
// duplicate pending repeat, red danger card, undo only when it exists.
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
assert.ok(view.includes('prevQuestion') && view.includes('كارت التأكيد مستني تحت'),
  'repeating the same request points at the waiting card');
assert.ok(view.includes('border-red-500') && view.includes('خطوات خطرة'),
  'danger card is visually distinct');
assert.ok(view.includes('log[0]?.undo&&'), 'undo button only when undo exists');


// «قصدي X» switches target AND re-executes the last command/question.
const qasdiCmd: any = parseLocalCommand('قصدي جودي حسام الدين', snap, null,
  [{ role: 'user', text: 'الغي حصة جودي محمود' }]);
assert.deepEqual(qasdiCmd?.actions?.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l2']], `قصدي re-executes cancel for Judy Hossam: ${JSON.stringify(qasdiCmd)}`);
const qasdiQ: any = parseLocalCommand('قصدي جودي حسام الدين', snap, null,
  [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }]);
assert.ok(/جودي حسام الدين/.test(qasdiQ?.reply || '') && /2026-12-19/.test(qasdiQ?.reply || ''),
  `قصدي re-answers when for new target: ${qasdiQ?.reply}`);
const qasdiAmb: any = parseLocalCommand('قصدي جودي', snap, null,
  [{ role: 'user', text: 'الغي حصة جودي محمود' }]);
assert.equal(qasdiAmb?.actions?.length ?? 0, 0, 'قصدي bare Judy never executes');
assert.ok(/تقصد مين/.test(qasdiAmb?.reply || ''), 'قصدي bare Judy asks');
const qasdiVerb: any = parseLocalCommand('قصدي الغي حصتها', snap, null, hist);
assert.deepEqual(qasdiVerb?.actions?.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l1']], 'قصدي + pronoun command executes');

// «طب ومالك؟» named follow-up, topic-aware; «طب وهي؟» payment topic.
const tabMalek = localInstantAnswer('طب ومالك؟', snap,
  [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }]);
assert.ok(tabMalek && tabMalek.includes('مالك فوزان') && /2026-12-21/.test(tabMalek),
  `طب ومالك when: ${tabMalek}`);
const tabWeyaPay = localInstantAnswer('طب وهي؟', snap,
  [{ role: 'user', text: 'جودي محمود دفعت ولا عليها فلوس؟' }]);
assert.ok(tabWeyaPay && /مستحق 200/.test(tabWeyaPay), `طب وهي payment topic: ${tabWeyaPay}`);
const tabMalekPay = localInstantAnswer('طب ومالك؟', snap,
  [{ role: 'user', text: 'جودي محمود دفعت ولا عليها فلوس؟' }]);
assert.ok(tabMalekPay && /مفيش مستحق/.test(tabMalekPay) && tabMalekPay.includes('مالك فوزان'),
  `طب ومالك payment topic: ${tabMalekPay}`);
// Gender mismatch with no same-gender student: ask, never misgender.
const wrongGender = localInstantAnswer('طب وهي؟', snap,
  [{ role: 'user', text: 'عمر إيهاب حصته إمتى؟' }]);
assert.ok(wrongGender && /تقصد مين/.test(wrongGender), `وهي after Omar asks: ${wrongGender}`);

// Duplicate request rephrased while card waits = same request.
assert.ok(isSameBoodyRequest(
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }],
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'y' }]), 'same lesson cancel is duplicate');
assert.ok(!isSameBoodyRequest(
  [{ type: 'cancel_lesson', lessonId: 'l2', label: 'x' }],
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'y' }]), 'different lesson is not duplicate');
assert.ok(view.includes('isSameBoodyRequest'), 'view guards rephrased duplicates');


// --- Integration 2026-12-21: dictation + spoken briefing actions ---
const snapSets = buildAssistantSnapshot({
  students: [], groups: [], lessons: [], payments: [], todos: [],
  lernstudioSets: [
    { id: 'set1', title: 'Wohnen A1', items: [{ id: 'w1', german: 'das Haus', arabic: 'البيت' }] },
    { id: 'set2', title: 'Berufe A1', items: [{ id: 'w2', german: 'der Arzt', arabic: 'الدكتور' }] },
  ],
}, new Date(2026, 11, 21, 10, 0));
const dict: any = parseLocalCommand('افتح تدريب النطق والإملاء لمجموعة Wohnen A1', snapSets);
assert.deepEqual(dict?.actions?.map((a: any) => [a.type, a.setId]),
  [['open_dictation_practice', 'set1']], `dictation named set: ${JSON.stringify(dict)}`);
const dictAsk: any = parseLocalCommand('افتح تدريب النطق والإملاء', snapSets);
assert.equal(dictAsk?.kind, 'clarify', 'dictation unnamed asks, never guesses');
const dictResume: any = parseLocalCommand('Berufe A1', snapSets, dictAsk.pending);
assert.deepEqual(dictResume?.actions?.map((a: any) => [a.type, a.setId]),
  [['open_dictation_practice', 'set2']], 'dictation resume opens answered set');
const briefCmd: any = parseLocalCommand('اسمعني ملخص النهاردة', snapSets);
assert.equal(briefCmd?.actions?.[0]?.type, 'speak_briefing', 'spoken briefing local command');
assert.equal((parseLocalCommand('ممكن تسمعني ملخص النهاردة؟', snapSets) as any)?.actions?.[0]?.type, 'speak_briefing', 'polite briefing command');
assert.equal(isDangerousBoodyAction({ type: 'speak_briefing' }), false, 'briefing is safe');
assert.equal(isDangerousBoodyAction({ type: 'open_dictation_practice', setId: 'set1' }), false, 'dictation is safe');
// Model path: both actions validate; invented set id drops.
const modelDict = parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: [
  { type: 'open_dictation_practice', setId: 'set1', label: 'x' },
  { type: 'speak_briefing', label: 'y' }] }), snapSets, 'افتح تدريب النطق والإملاء واسمعني ملخص النهاردة');
assert.deepEqual((modelDict.actions || []).map((a: any) => a.type),
  ['open_dictation_practice', 'speak_briefing'], 'model dictation+briefing validate');
const modelBadSet = parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: [
  { type: 'open_dictation_practice', setId: 'nope', label: 'x' }] }), snapSets, 'افتح تدريب النطق والإملاء');
assert.equal((modelBadSet.actions || []).length, 0, 'invented set id dropped');
// View wiring pins: opt-in wake (never persisted/default), warning, executors.
assert.ok(view.includes('toggleWake') && view.includes('matchWakePhrase') && view.includes('EnergyVad'),
  'wake listen loop wired');
assert.ok(!/localStorage\.setItem\([^)]*wake/i.test(view), 'wake opt-in never persisted');
assert.ok(view.includes('الكوتا المجانية') && view.includes('يتبعت للسحابة'),
  'wake quota/privacy warning shown');
assert.ok(view.includes("a.type==='open_dictation_practice'") && view.includes('gluck-open-dictation'),
  'dictation executor bridge');
assert.ok(view.includes("a.type==='speak_briefing'") && view.includes('speakMorningBriefing'),
  'speak_briefing executor');

// --- Integration 2026-12-21: add_group pricing follow-up, ask once ---
const grpAction: any = { type: 'add_group', name: 'New Group', days: [5], time: '18:00', label: 'x' };
assert.deepEqual(addGroupMissingPricing(grpAction, 'ضيف مجموعة New Group الجمعة 6'), ['price', 'sessionCount'],
  'missing price+sessionCount asks');
assert.deepEqual(addGroupMissingPricing({ ...grpAction, price: 800, sessionCount: 8 },
  'ضيف مجموعة New Group الجمعة 6 بـ800 و8 حصص'), [], 'stated price+count does not ask');
assert.deepEqual(addGroupMissingPricing(grpAction, 'ضيف مجموعة بسعر 800 وباقة 8 حصص'), ['price', 'sessionCount'],
  'action fields missing even if mentioned -> still asks (model omitted)');
const pend = addGroupPricingPending(grpAction, 'ضيف مجموعة New Group الجمعة 6');
const resumed: any = parseLocalCommand('800 و8 حصص', snap, pend);
assert.equal(resumed?.actions?.[0]?.type, 'add_group');
assert.equal(resumed.actions[0].price, 800, 'answer price resumes');
assert.equal(resumed.actions[0].sessionCount, 8, 'answer sessionCount resumes');
assert.equal(resumed.actions[0].name, 'New Group', 'same group name preserved');
assert.deepEqual(resumed.actions[0].days, [5], 'same days preserved');
assert.equal(resumed.actions[0].time, '18:00', 'same time preserved');
const resumed2: any = parseLocalCommand('باقة 4 بـ600 جنيه', snap, pend);
assert.equal(resumed2.actions[0].price, 600); assert.equal(resumed2.actions[0].sessionCount, 4);
const deferred: any = parseLocalCommand('مش عارف، بعدين', snap, pend);
assert.equal(deferred?.actions?.[0]?.type, 'add_group', 'defer still resumes to card');
assert.equal(deferred.actions[0].price, undefined, 'defer never invents price');
const resumedValidated = parseAssistantReply(JSON.stringify({ reply: 'x', actions: resumed.actions }),
  snap, 'ضيف مجموعة New Group الجمعة الساعة 6 مساء سعر الباقة 800 و8 حصص', { local: true });
assert.equal(resumedValidated.actions?.[0]?.type, 'add_group', 'resumed action survives revalidation');
assert.equal((resumedValidated.actions?.[0] as any)?.price, 800);
assert.ok(view.includes('ADD_GROUP_PRICING_QUESTION') && view.includes('addGroupMissingPricing'),
  'view asks once before card');

console.log('boodyGoldenEgyptian20261221: all assertions passed');
