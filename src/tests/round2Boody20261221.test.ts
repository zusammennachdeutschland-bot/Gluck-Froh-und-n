/**
 * Cross-review round 2, Team R2-C Boody (2026-12-21): NEW problems
 * found by re-probing intent/executor/memory/background/voice after
 * teams 16-20. Clock fractions silently wrong (إلا تلت, daypart-first,
 * 12 إلا خمسة الضهر=23:55), «حصة سريعة ليها 9 ونص» fell to the model,
 * correction+command re-answered the last question, negation+
 * alternative lost, «ولا لا؟» carded a cancel, ghost executor ops
 * claimed success, task relatives fell to tomorrow-09:00.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseLocalCommand, localInstantAnswer,
  parseWeekdayClock, pronounGenderOf, isNegatedRequest,
  isQuestionOnlyRequest, parseBoodyTaskRequest, boodyTaskFinding, learnFromUserText,
} from '../utils/aiAssistant';
import { executeParityAction } from '../utils/boodyParity';
import { blendMemoryRank } from '../services/boodySemanticMemory';
import { splitSpeechSentences } from '../services/boodyVoice';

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
  payments: [
    { id: 'p1', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 0, status: 'pending' },
    { id: 'p3', studentId: 's3', studentName: 'عمر إيهاب', amountDue: 300, amountPaid: 100, status: 'partial' },
    { id: 'p9', studentId: 's1', studentName: 'جودي محمود', amountDue: 200, amountPaid: 200, status: 'paid' },
  ],
  todos: [],
}, new Date(2026, 11, 18, 10, 0));
const histF = [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }];
const histBoth = [...histF, { role: 'user', text: 'وعمر إيهاب دفع؟' }];
const cmd = (q: string, h: any = histF): any => parseLocalCommand(q, snap, null, h);

// --- clock fractions (silently wrong card times) ---
assert.equal(parseWeekdayClock('الساعة 9 إلا تلت').time, '08:40');
assert.equal(parseWeekdayClock('تسعة إلا تلت بليل').time, '20:40');
assert.equal(parseWeekdayClock('الساعة 9 وخمسة').time, '09:05');
assert.equal(parseWeekdayClock('الساعة 9 وعشرة بليل').time, '21:10');
assert.equal(parseWeekdayClock('الساعة 9 بليل ونص').time, '21:30', 'daypart before fraction keeps fraction');
assert.equal(parseWeekdayClock('الساعة 9 الصبح إلا ربع').time, '08:45');
assert.equal(parseWeekdayClock('الساعة 12 إلا خمسة الضهر').time, '11:55', 'never 23:55');
assert.equal(parseWeekdayClock('الساعة 12 إلا ربع بليل').time, '23:45');
assert.equal(parseWeekdayClock('الساعة 9 إلا خمس دقايق').time, '08:55');
assert.equal(parseWeekdayClock('9 و45 دقيقة بليل').time, '21:45');
assert.equal(parseWeekdayClock('حصة نص الليل').time, '00:00', 'team-16 partial now fixed');
assert.equal(parseWeekdayClock('الساعة 9 ونص بليل').time, '21:30', 'نص الليل rule must not steal ونص بليل');
assert.deepEqual(cmd('اعمل حصة لجودي محمود بكرة الساعة 9 إلا تلت بليل').actions.map((a: any) => a.time), ['20:40']);

// --- pronouns: ليه=for him after verb, عنده/دفعه/احجزله ---
assert.equal(pronounGenderOf('اعمل ليه حصة'), 'm');
assert.equal(pronounGenderOf('ليه حصتها اتلغت؟'), 'f', 'bare ليه stays why');
assert.equal(pronounGenderOf('عنده حصة إمتى؟'), 'm');
assert.equal(pronounGenderOf('عندها حصة إمتى؟'), 'f');
assert.equal(pronounGenderOf('سجل دفعه 200'), 'm');
assert.equal(pronounGenderOf('احجزله حصة'), 'm');
assert.deepEqual(cmd('اعمل ليه حصة بكرة الساعة 9 بليل', histBoth).actions.map((a: any) => a.groupId), ['g3'],
  'ليه resolves Omar, never Judy');
assert.equal(cmd('اعمل ليه حصة بكرة الساعة 9 بليل').actions.length, 0,
  'ليه after Judy only: asks, never targets her');
assert.deepEqual(cmd('سجل دفعه 200', histBoth).actions.map((a: any) => [a.type, a.paymentId]),
  [['record_payment', 'p3']]);
assert.deepEqual(cmd('احجزله حصة بكرة الساعة 9 بليل', histBoth).actions.map((a: any) => a.groupId), ['g3']);

// --- حصة سريعة ليها/ليه (Abdo exact phrase, no verb) ---
assert.deepEqual(cmd('حصة سريعة ليها 9 ونص بليل').actions.map((a: any) => [a.type, a.groupId, a.time]),
  [['add_lesson', 'g1', '21:30']]);
assert.deepEqual(cmd('حصة سريعة ليه بكرة 9 ونص بليل', histBoth).actions.map((a: any) => a.groupId), ['g3']);
assert.deepEqual(cmd('حصة ليها بكرة 9 ونص بليل').actions.map((a: any) => a.groupId), ['g1']);

// --- negation + alternative ---
for (const q of ['بلاش تلغي حصتها، أجلها لبكرة', 'متتلغيش حصتها أجلها لبكرة',
  'لا متلغيش حصتها، أجلها لبكرة الساعة 9 بليل', 'مش عايز ألغي حصتها، عايز أجلها لبكرة']) {
  assert.equal(isNegatedRequest(q), false, q);
  assert.deepEqual(cmd(q).actions.map((a: any) => [a.type, a.lessonId]),
    [['reschedule_lesson', 'l1']], q);
}
assert.deepEqual(cmd('بلاش حصة بكرة، خليها بعد بكرة').actions.map((a: any) => [a.type, a.date]),
  [['reschedule_lesson', '2026-12-20']]);
assert.equal(isNegatedRequest('اوعى تلغي حصتها'), true, 'pure negation still refused');
assert.equal(cmd('اوعى تلغي حصتها').actions.length, 0);

// --- correction + command ---
assert.deepEqual(cmd('قصدي عمر إيهاب مش جودي محمود، الغي حصته').actions.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l3']], 'command after مش Y executes against X, not re-answer');
assert.deepEqual(cmd('مش جودي محمود قصدي جودي حسام الدين الغي حصتها').actions.map((a: any) => a.lessonId), ['l2']);
assert.deepEqual(cmd('الغي حصة جودي محمود لا قصدي جودي حسام الدين').actions.map((a: any) => a.lessonId), ['l2']);

// --- question vs command ---
assert.equal(isQuestionOnlyRequest('ألغي حصة جودي محمود ولا لا؟'), true);
assert.equal(cmd('ألغي حصة جودي محمود ولا لا؟'), null, 'ولا لا never cards the cancel');
assert.deepEqual(cmd('ينفع تلغي حصتها؟').actions.map((a: any) => a.type), ['cancel_lesson'],
  'ينفع polite wrapper is a command');

// --- دفعت كام answers PAID (team-16 partial) ---
assert.match(localInstantAnswer('هي دفعت كام؟', snap, histF) || '', /دفعت 200 جنيه/);
assert.match(localInstantAnswer('هو دفع كام؟', snap, histBoth) || '', /دفع 100 جنيه.*مستحق 200/);
assert.match(localInstantAnswer('كام عليها؟', snap, histF) || '', /عليها مستحق 200/);

// --- background task relatives + finding gender ---
const now = new Date(2026, 11, 18, 10, 0);
assert.equal(parseBoodyTaskRequest('فكرني كمان ساعة أتصل بعمر', now)?.dueAt, now.getTime() + 3600e3);
assert.equal(parseBoodyTaskRequest('فكرني بعد ربع ساعة أراجع', now)?.dueAt, now.getTime() + 900e3);
assert.equal(parseBoodyTaskRequest('فكرني كمان 10 دقايق أراجع', now)?.dueAt, now.getTime() + 600e3);
assert.equal(new Date(parseBoodyTaskRequest('فكرني الأسبوع الجاي أعمل امتحان', now)!.dueAt!).getDate(), 25);
assert.equal(new Date(parseBoodyTaskRequest('فكرني بالليل أبعت التقرير', now)!.dueAt!).getHours(), 21);
assert.match(boodyTaskFinding({ id: 't', text: 'تابع فلوس جودي محمود', kind: 'follow', createdAt: 1 } as any, snap) || '',
  /عليها 200/, 'finding gender matches student');

// --- semantic NaN + speech ---
const blended = blendMemoryRank(
  [{ text: 'أ', at: 1 }, { text: 'ب', at: 2 }] as any, 'أ',
  new Map([['أ', 0.9], ['ب', NaN]]), 2);
assert.equal(blended[0], 'أ', 'NaN semantic score must not poison ranking');
assert.ok(!splitSpeechSentences('تمام. الرابط https://example.com/abc123 جاهز.').join(' ').includes('example'),
  'URL never read aloud');
assert.deepEqual(splitSpeechSentences('المبلغ 200.5 جنيه.'), ['المبلغ 200٫5 جنيه.'],
  'decimal is not a sentence stop');

// --- parity executor ghost ops (batch-internal stale) ---
const teacherCmd = async () => ({ ok: true });
const rejects = async (a: any, app: any, why: string) => {
  await assert.rejects(() => executeParityAction(a, app, teacherCmd, [], '2026-12-21'), undefined, why);
};
const boom = () => { throw new Error('must not run'); };
await rejects({ op: 'update_finance_transaction', transactionId: 'x', amount: 5 },
  { financeTransactions: [], updateFinanceTransaction: boom }, 'ghost tx update');
await rejects({ op: 'delete_finance_account', accountId: 'x' },
  { financeAccounts: [], deleteFinanceAccount: boom }, 'ghost account delete');
await rejects({ op: 'update_certificate', certificateId: 'x', title: 't' },
  { certificates: [], updateCertificate: boom }, 'ghost certificate');
await rejects({ op: 'delete_inspiration', messageId: 'x' },
  { inspirationMessages: [], deleteInspirationMessage: boom }, 'ghost inspiration');
await rejects({ op: 'dismiss_lesson', lessonId: 'x' },
  { lessons: [], dismissLessonFromDashboard: boom }, 'ghost dismiss');
await rejects({ op: 'bulk_certificates', studentIds: ['ghost'], title: 't' },
  { students: [], addCertificatesBulk: boom }, 'bulk certs for ghost students');
await rejects({ op: 'bulk_move_students', studentIds: ['s1'], groupId: 'ghost' },
  { students: [{ id: 's1', status: 'active' }], groups: [], moveStudentsBulk: boom }, 'bulk move to ghost group');
await rejects({ op: 'update_group_full', groupId: 'x', color: '#fff' },
  { groups: [], updateGroup: boom }, 'ghost group full update');
{
  const notes: string[] = []; let moved: string[] = [];
  await executeParityAction({ op: 'bulk_move_students', studentIds: ['s1', 's2'], groupId: 'g1' },
    { students: [{ id: 's1', status: 'active' }, { id: 's2', status: 'archived' }],
      groups: [{ id: 'g1', status: 'active' }],
      moveStudentsBulk: (ids: string[]) => { moved = ids; } }, teacherCmd, notes, '2026-12-21');
  assert.deepEqual(moved, ['s1']);
  assert.match(notes.join(' '), /اتنقل 1 من 2/, 'partial bulk move disclosed');
}

// --- view wiring pins: ghost prechecks, batch guard, card words ---
const view = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
for (const pin of [
  'الدفعة دي مش موجودة دلوقتي', 'batchGone', 'batchPaid',
  'classifyBoodyConfirm', // team4: confirm words moved to classifier
  'المهمة دي مش موجودة دلوقتي', 'الطالب ده مش موجود دلوقتي — ما فتحتش ملفه',
]) assert.ok(view.includes(pin), `view pin: ${pin}`);
const core4 = readFileSync(new URL('../utils/aiAssistantCore.ts', import.meta.url), 'utf8');
for (const pin of ['نفذ يا بودي', 'ايوا', 'مش عايز أنفذ'])
  assert.ok(core4.includes(pin), `classifier pin: ${pin}`);

assert.deepEqual(learnFromUserText('ملحوظة: جودي محمود بتحب الألعاب'),
  { kind: 'remember', text: 'جودي محمود بتحب الألعاب' });
console.log('round2Boody20261221 PASS');
