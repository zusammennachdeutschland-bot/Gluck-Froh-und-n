/**
 * Boody team 4/12 real-use review 2026-12-22 + live Team A
 * failures on pushed 903f255f (collect-only, unwired).
 * Live exact phrases:
 *  - «حصص النهاردة إيه؟» with a student in history answered her
 *    NEXT lesson (29/12), not today's list.
 *  - «مين دفع؟» kept the history student («مفيش مستحق» on her)
 *    while Finance showed 100 due on someone else.
 *  - «ضيف له حصة سريعة بكره 9:30 بسعر 100» returned null; the
 *    model misread it as adding a student. «بسعر N» killed the
 *    add-lesson parse; «بـ100 جنيه» dropped the price silently.
 * Also: قصدي verb correction executed the NEGATED verb
 * («قصدي أجلها مش الغيها» cancelled; «قصدي امسحها» carded
 * delete_STUDENT), قصدي day correction fell to the model,
 * «أخر حصة X نص ساعة» moved LAST week's lesson, «غير معاد حصة X
 * ليوم الاتنين» moved the standing weekly time, «دفع باقي
 * الفلوس» completed nothing, negation payment alternative
 * refused, «خلصت حصة X» before it starts fell to the model,
 * «فاضل كام حصة النهاردة؟» answered the day total, «مين حصته
 * النهاردة؟» fell to the model, confirm replies with voice
 * punctuation («نفذ.») missed the card, Whisper outro variants.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseLocalCommand, localInstantAnswer,
  parseAssistantReply, classifyBoodyConfirm,
} from '../utils/aiAssistant';
import { isBoodySilenceHallucination } from '../services/boodyVoice';

let n = 0;
const eq = (a: any, b: any, m?: string) => { n++; assert.equal(a, b, m); };
const ok = (a: any, m?: string) => { n++; assert.ok(a, m); };
const deep = (a: any, b: any, m?: string) => { n++; assert.deepEqual(a, b, m); };
const acts = (r: any) => (r?.actions || []).map((a: any) =>
  [a.type, a.groupId || a.lessonId || a.studentId || a.paymentId, a.date, a.time, a.price ?? a.amount]);

// --- Live Team A scenario: Tuesday 2026-12-22 17:00, projected
// today lessons, Judy paid up, Malek owes 100 (Finance). ---
const live = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's3', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g3', gender: 'male' },
    { id: 's4', name: 'Malek Fawzan', nameAr: 'مالك فوزان', groupId: 'g4', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Tuesday', time: '18:00' }] },
    { id: 'g3', name: 'Omar Ehab', schedules: [{ day: 'Tuesday', time: '20:00' }] },
    { id: 'g4', name: 'Malek Fawzan', schedules: [{ day: 'Monday', time: '17:00' }] },
  ],
  lessons: [
    { id: 'l-next', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-29', time: '18:00', status: 'scheduled' },
  ],
  projectedLessons: [
    { id: 'l_auto_g1_2026-12-22', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-22', time: '18:00', status: 'scheduled' },
    { id: 'l_auto_g3_2026-12-22', groupId: 'g3', groupName: 'Omar Ehab', date: '2026-12-22', time: '20:00', status: 'scheduled' },
  ],
  payments: [
    { id: 'p1', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 200, status: 'paid', paidDate: '2026-12-20' },
    { id: 'p4', studentId: 's4', studentName: 'مالك فوزان', amountDue: 100, amountPaid: 0, status: 'pending' },
  ],
  todos: [],
}, new Date(2026, 11, 22, 17, 0));
const histJ = [
  { role: 'user', text: 'جودي محمود حصتها إمتى؟' },
  { role: 'assistant', text: 'حصتها الثلاثاء 18:00.' },
];
const histO = [
  { role: 'user', text: 'عمر إيهاب حصته إمتى؟' },
  { role: 'assistant', text: 'حصته الثلاثاء 20:00.' },
];

// General questions never inherit the history student.
const todayAns = localInstantAnswer('حصص النهاردة إيه؟', live, histJ) || '';
ok(/عندك 2 حصة/.test(todayAns) && /Judy Mahmoud 18:00/.test(todayAns)
  && /Omar Ehab 20:00/.test(todayAns) && !/2026-12-29/.test(todayAns),
  `today list, not next lesson: ${todayAns}`);
const whoPaid = localInstantAnswer('مين دفع؟', live, histJ) || '';
ok(/جودي محمود 200/.test(whoPaid) && /مالك فوزان 100/.test(whoPaid),
  `who paid whole ledger incl 100 due: ${whoPaid}`);
ok(/مفيش مستحق/.test(localInstantAnswer('جودي محمود دفعت؟', live, []) || ''),
  'named student question still scoped');
ok(/فاضل 2 حصة/.test(localInstantAnswer('فاضل كام حصة النهاردة؟', live, histJ) || ''),
  'remaining today before both lessons');
ok(/Judy Mahmoud 18:00/.test(localInstantAnswer('مين حصته النهاردة؟', live, []) || ''),
  'مين حصته النهاردة lists today');

// Quick lesson with said price, pronoun + named.
deep(acts(parseLocalCommand('ضيف له حصة سريعة بكره 9:30 بسعر 100', live, null, histO)),
  [['add_lesson', 'g3', '2026-12-23', '09:30', 100]], 'live exact phrase cards with price');
deep(acts(parseLocalCommand('ضيف لها حصة سريعة بكره 9:30 بسعر 100', live, null, histJ)),
  [['add_lesson', 'g1', '2026-12-23', '09:30', 100]], 'female pronoun + price');
deep(acts(parseLocalCommand('اعمل حصة سريعة لعمر إيهاب بكره 9:30 بسعر 100 جنيه', live)),
  [['add_lesson', 'g3', '2026-12-23', '09:30', 100]], 'named + بسعر جنيه');
deep(acts(parseLocalCommand('حصة سريعة لعمر إيهاب بكره 9:30 بـ100 جنيه', live)),
  [['add_lesson', 'g3', '2026-12-23', '09:30', 100]], 'بـ100 price kept, not dropped');
// Model path: said price validates + labels; invented price stripped.
const modelPrice = parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: [
  { type: 'add_lesson', groupId: 'g3', date: '2026-12-23', time: '09:30', price: 100, label: 'x' }] }),
  live, 'اعمل حصة سريعة لعمر إيهاب بكره 9:30 بسعر 100');
eq(modelPrice.actions?.[0]?.price, 100, 'model said price kept');
ok(/بسعر 100/.test(modelPrice.actions?.[0]?.label || ''), 'card label shows price');
const modelInvented = parseAssistantReply(JSON.stringify({ reply: 'تمام', actions: [
  { type: 'add_lesson', groupId: 'g3', date: '2026-12-23', time: '09:30', price: 999, label: 'x' }] }),
  live, 'اعمل حصة سريعة لعمر إيهاب بكره 9:30');
eq(modelInvented.actions?.[0]?.price, undefined, 'invented price stripped');
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
ok(view.includes('a.price!==undefined?a.price'), 'executor amountDue = said price');

// --- Friday 2026-12-18 20:00 scenario for the rest ---
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's3', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g3', gender: 'male' },
    { id: 's4', name: 'Malek Fawzan', nameAr: 'مالك فوزان', groupId: 'g4', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }] },
    { id: 'g3', name: 'Omar Ehab', schedules: [{ day: 'Sunday', time: '18:00' }] },
    { id: 'g4', name: 'Malek Fawzan', schedules: [{ day: 'Monday', time: '17:00' }] },
  ],
  lessons: [
    { id: 'l0', groupId: 'g3', groupName: 'Omar Ehab', date: '2026-12-18', time: '18:00', status: 'scheduled' },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '21:15', status: 'scheduled' },
    { id: 'l1b', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled' },
    { id: 'l3', groupId: 'g3', groupName: 'Omar Ehab', date: '2026-12-20', time: '18:00', status: 'scheduled' },
  ],
  payments: [
    { id: 'p2', studentId: 's3', studentName: 'عمر إيهاب', amountDue: 200, amountPaid: 0, status: 'pending' },
    { id: 'p3', studentId: 's4', studentName: 'مالك فوزان', amountDue: 300, amountPaid: 100, status: 'partial' },
  ],
  todos: [],
}, new Date(2026, 11, 18, 20, 0));

// قصدي verb correction: corrected verb only, pronoun = lesson.
const vc1: any = parseLocalCommand('قصدي أجلها مش الغيها', snap, null,
  [{ role: 'user', text: 'الغي حصة جودي محمود' }]);
eq(vc1.actions.length, 0, 'قصدي أجلها never cancels');
ok(/لامتى/.test(vc1.reply), 'قصدي أجلها asks destination');
deep(acts(parseLocalCommand('قصدي امسحها مش الغيها', snap, null,
  [{ role: 'user', text: 'الغي حصة جودي محمود' }])),
  [['delete_lesson', 'l1', undefined, undefined, undefined]], 'قصدي امسحها deletes LESSON not student');
deep(acts(parseLocalCommand('قصدي الغيها مش أجلها', snap, null,
  [{ role: 'user', text: 'أجل حصة جودي محمود لبكرة' }])),
  [['cancel_lesson', 'l1', undefined, undefined, undefined]], 'قصدي الغيها cancels');
// قصدي day correction completes the last command.
deep(acts(parseLocalCommand('قصدي بكرة مش النهاردة', snap, null,
  [{ role: 'user', text: 'اعمل حصة لجودي محمود النهاردة الساعة 10 بليل' }])),
  [['add_lesson', 'g1', '2026-12-19', '22:00', undefined]], 'قصدي بكرة retargets day');
deep(acts(parseLocalCommand('مش النهاردة، بكرة الساعة 10 بليل', snap, null,
  [{ role: 'user', text: 'اعمل حصة لجودي محمود النهاردة الساعة 10 بليل' }])),
  [['add_lesson', 'g1', '2026-12-19', '22:00', undefined]], 'مش النهاردة، بكرة retargets');
// أخر = delay nearest lesson, not آخر = last.
deep(acts(parseLocalCommand('أخر حصة جودي محمود نص ساعة', snap)),
  [['reschedule_lesson', 'l1', '2026-12-18', '21:45', undefined]], 'أخر moves today lesson');
deep(acts(parseLocalCommand('أخرها نص ساعة', snap, null,
  [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }])),
  [['reschedule_lesson', 'l1', '2026-12-18', '21:45', undefined]], 'أخرها pronoun delay');
// غير معاد حصة singular = one lesson; مجموعة = standing.
const gm: any = parseLocalCommand('غير معاد حصة عمر إيهاب ليوم الاتنين الساعة 9 ونص بليل', snap);
ok(!gm.actions.some((a: any) => a.type === 'change_group_time'),
  'غير معاد حصة never moves standing time');
eq(parseLocalCommand('غير معاد مجموعة عمر إيهاب ليوم الاتنين الساعة 9 ونص بليل', snap)
  ?.actions?.[0]?.type, 'change_group_time', 'غير معاد مجموعة stays standing');
// دفع باقي الفلوس + negation payment alternative.
deep(acts(parseLocalCommand('مالك فوزان دفع باقي الفلوس', snap)),
  [['record_payment', 'p3', undefined, undefined, 200]], 'دفع باقي الفلوس cards remaining');
deep(acts(parseLocalCommand('متسجلش دفعة لعمر إيهاب، سجلها لمالك فوزان 100 جنيه', snap)),
  [['record_payment', 'p3', undefined, undefined, 100]], 'negated payment alternative only');
// Complete before start refuses locally; started cards.
const compFuture: any = parseLocalCommand('خلصت حصة جودي محمود', snap);
eq(compFuture.actions.length, 0); ok(/لسه ما بدأتش/.test(compFuture.reply), 'future complete refused');
eq(parseLocalCommand('خلصت حصة عمر إيهاب', snap)?.actions?.[0]?.type,
  'complete_lesson', 'started lesson completes');
// فاضل = remaining, started named separately.
const left = localInstantAnswer('فاضل كام حصة النهاردة؟', snap, []) || '';
ok(/فاضل 1 حصة/.test(left) && /Omar Ehab 18:00 بدأت/.test(left), `remaining honest: ${left}`);

// Confirm classifier: voice punctuation + weak never explicit.
eq(classifyBoodyConfirm('نفذ.'), 'explicit');
eq(classifyBoodyConfirm('يلا نفذها'), 'explicit');
eq(classifyBoodyConfirm('نفذ خلاص'), 'explicit');
eq(classifyBoodyConfirm('أوكي نفذ'), 'explicit');
eq(classifyBoodyConfirm('تمام!'), 'weak');
eq(classifyBoodyConfirm('ايوه.'), 'weak');
eq(classifyBoodyConfirm('ماشي'), 'weak');
eq(classifyBoodyConfirm('الغي الكارت.'), 'cancel');
eq(classifyBoodyConfirm('تمام بس استنى'), null, 'تمام بس… never confirms');
ok(view.includes("destructive&&classifyBoodyConfirm(text)==='weak'"),
  'view weak guard wired');

// Voice outro variants, real commands pass.
for (const t of ['شكرا على حسن استماعكم', 'إلى اللقاء في فيديو جديد',
  'شكرا للمشاهدة', 'نراكم في الحلقة القادمة', 'ترجمة نانسي قنقر',
  'أعوذ بالله من الشيطان الرجيم بسم الله الرحمن الرحيم'])
  eq(isBoodySilenceHallucination(t), true, `outro: ${t}`);
eq(isBoodySilenceHallucination('شكرا يا بودي، ضيف له حصة سريعة بكره 9:30 بسعر 100'), false,
  'real command with شكرا passes');

console.log(`boodyTeam4Real20261222: ${n} assertions passed`);
