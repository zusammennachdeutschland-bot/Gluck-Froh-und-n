/**
 * Boody dangerous-card hardening (2026-12-24):
 * (2) weak تمام/ايوه never executes a dangerous card, only نفذ/button
 * (10) price = explicit price phrasing; grade/time/count rejected
 * (11) dangerous cards show name/amount/old→new or are not created
 * (12) effect verified before success; plain-text claims filtered;
 *      group delete success only after completion (awaited)
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import {
  buildAssistantSnapshot, parseAssistantReply, parseLocalCommand,
  isWeakBoodyAffirmation, isExplicitBoodyConfirm, boodyExecutionClaim,
  dangerousCardLabelOk,
} from '../utils/aiAssistant';
import { priceInContext, amountInQuestion, executeParityAction, isDangerousBoodyAction } from '../utils/boodyParity';

const snap = buildAssistantSnapshot({
  students: [{ id: 's1', name: 'جودي حسام الدين', nameEn: 'Judy Hossam El-Din', groupId: 'g1', grade: 'Grade 9', paymentPlan: '4_lessons' }],
  groups: [{ id: 'g1', name: 'Judy Hossam El-Din', pricePerSession: 150, monthlyPackagePrice: 600, sessionCount: 4, scheduleDays: ['Saturday'], scheduleTime: '09:00' }],
  lessons: [{ id: 'l1', groupId: 'g1', groupName: 'Judy Hossam El-Din', date: '2026-12-26', time: '09:00', status: 'scheduled', amountDue: 150 }],
  payments: [{ id: 'p1', studentId: 's1', studentName: 'جودي حسام الدين', groupName: 'Judy Hossam El-Din', amountDue: 600, amountPaid: 0, status: 'pending', paidDate: '2026-12-01' }],
  dueCycles: [{ studentId: 's1', studentName: 'جودي حسام الدين', groupName: 'Judy Hossam El-Din', amountDue: 600, status: 'due' }],
  todos: [], financeAccounts: [{ id: 'a1', name: 'كاش', currentBalance: 1000 }],
  financeTransactions: [{ id: 't1', type: 'expense', amount: 50, date: '2026-12-20', note: 'مواصلات' }],
  financeRecurring: [{ id: 'r1', name: 'نت', amount: 200, type: 'expense', frequency: 'monthly' }],
  financeInstallments: [{ id: 'i1', name: 'لابتوب', installmentAmount: 500, remainingAmount: 1500, status: 'active' }],
  certificates: [{ id: 'c1', studentName: 'جودي حسام الدين', title: 'تفوق' }],
}, new Date(2026, 11, 24, 12, 0));
const act = (a: any, q: string) => parseAssistantReply(JSON.stringify({ reply: 'x', actions: [a] }), snap, q).actions;

// ---- (2) weak affirmation never executes; only explicit نفذ ----
for (const w of ['تمام', 'ايوه', 'أيوه', 'اه', 'ماشي', 'تمام كده', 'ايوه تمام', 'تمام يا بودي', 'أكد', 'تأكيد الحصة'])
  assert.ok(isWeakBoodyAffirmation(w) && !isExplicitBoodyConfirm(w), `weak: ${w}`);
for (const w of ['نفذ', 'نفذها', 'نفذ الكارت', 'تمام نفذ', 'ايوه نفذها', 'خلاص نفذ'])
  assert.ok(isExplicitBoodyConfirm(w) && !isWeakBoodyAffirmation(w), `explicit: ${w}`);
const viewSrc = readFileSync(new URL('../components/AiAssistantView.tsx', import.meta.url), 'utf8');
assert.ok(viewSrc.includes('isWeakBoodyAffirmation(text)') && viewSrc.includes('isExplicitBoodyConfirm(text)'),
  'view gates pending card on explicit نفذ');
assert.ok(!/destructive&&/.test(viewSrc), 'weak gate covers ALL dangerous cards, not only deletes');

// ---- (10) price invention: grade/time/count never grounds a price ----
for (const [q, n] of [
  ['خلي حصة جروب جودي حسام الدين 9', 9],
  ['غير سعر حصة جروب جودي حسام الدين الساعة 9', 9],
  ['خلي سعر باقة 4 حصص جروب جودي حسام الدين', 4],
  ['غير سعر جروب جودي حسام الدين باقة 8 حصص', 8],
  ['غير جروب جودي حسام الدين بـ9 الصبح', 9],
  ['خلي سعر جروب جودي حسام الدين اللي في جريد 9', 9],
  ['غير خطة دفع جودي حسام الدين باقة 4 حصص', 4],
] as const) assert.equal(priceInContext(q, n), false, `not a price: ${q} = ${n}`);
for (const [q, n] of [
  ['خلي سعر الجروب 150', 150], ['خلي سعر حصة الجروب 150 جنيه', 150],
  ['غير سعر باقة الجروب بـ800', 800], ['السعر كان 200 خليه 150', 150],
  ['غير سعر الجروب من 200 لـ150', 150], ['خلي سعر الجروب صفر', 0],
] as const) assert.equal(priceInContext(q, n), true, `explicit price: ${q} = ${n}`);
assert.equal(act({ type: 'update_group', groupId: 'g1', price: 4, label: 'x' },
  'خلي سعر باقة 4 حصص جروب جودي حسام الدين').length, 0, 'bundle count is not bundle price');
assert.equal(act({ type: 'update_group', groupId: 'g1', pricePerSession: 9, label: 'x' },
  'خلي حصة جروب جودي حسام الدين 9').length, 0, 'clock number is not session price');
assert.equal(act({ type: 'update_payment_plan', studentId: 's1', plan: '4_lessons', price: 4, label: 'x' },
  'غير خطة دفع جودي حسام الدين باقة 4 حصص').length, 0, 'plan size is not plan price');
const localTime: any = parseLocalCommand('غير سعر جروب جودي حسام الدين الساعة 9', snap);
assert.equal(localTime?.actions?.length ?? 0, 0, 'local parser never grabs clock as price');
assert.ok(/السعر الجديد كام/.test(localTime?.reply || ''), 'local parser asks for the price');
const localCount: any = parseLocalCommand('غير سعر باقة جروب جودي حسام الدين 4 حصص', snap);
assert.equal(localCount?.actions?.length ?? 0, 0, 'local parser never grabs count as price');
const localOk: any = parseLocalCommand('خلي سعر جروب جودي حسام الدين 200', snap);
assert.equal(localOk?.actions?.[0]?.pricePerSession, 200, 'explicit local price still works');
assert.equal(amountInQuestion('جودي جريد 9 دفعت', 9), false, 'grade is not an amount');
assert.equal(amountInQuestion('دفعت 600 جنيه', 600), true, 'explicit amount grounds');

// ---- (11) dangerous cards: name / amount / old→new, or no card ----
const payRec = act({ type: 'app_command', op: 'update_payment_record', recordId: 'p1', amount: 700, label: 'x' },
  'عدل سجل دفع جودي حسام الدين 700');
assert.ok(/جودي حسام الدين/.test(payRec[0].label) && /0 ← 700/.test(payRec[0].label),
  `payment record card name+old→new: ${payRec[0].label}`);
const delPay = act({ type: 'app_command', op: 'delete_payment_record', recordId: 'p1', label: 'x' },
  'امسح سجل دفع جودي حسام الدين');
assert.ok(/جودي حسام الدين/.test(delPay[0].label) && /600/.test(delPay[0].label),
  `delete payment card name+amount: ${delPay[0].label}`);
const cycle = act({ type: 'app_command', op: 'cycle_payment', cycleOp: 'paid', studentId: 's1', label: 'x' },
  'سجل دفع دورة جودي حسام الدين');
assert.equal(cycle.length, 1, 'cycle payment card created');
assert.ok(/جودي حسام الدين/.test(cycle[0].label) && /600 جنيه/.test(cycle[0].label),
  `cycle card pins due amount: ${cycle[0].label}`);
const rec = act({ type: 'app_command', op: 'update_finance_recurring', recurringId: 'r1', amount: 250, label: 'x' },
  'غير المتكرر نت 250');
assert.ok(/نت/.test(rec[0].label) && /200 ← 250/.test(rec[0].label), `recurring old→new: ${rec[0].label}`);
const bal = act({ type: 'app_command', op: 'adjust_finance_balance', accountId: 'a1', amount: 1200, label: 'x' },
  'اضبط رصيد كاش 1200');
assert.ok(/كاش/.test(bal[0].label) && /1000 ← 1200/.test(bal[0].label), `balance old→new: ${bal[0].label}`);
const dest = act({ type: 'app_command', op: 'set_payment_destination', field: 'vodafone', value: '01012345678', label: 'x' },
  'غير رقم فودافون كاش 01012345678');
assert.ok(dest[0].label.includes('01012345678'), `destination card shows new value: ${dest[0].label}`);
const move = act({ type: 'move_student', studentId: 's1', groupId: 'g1', label: 'x' },
  'انقل جودي حسام الدين لجروب Judy Hossam El-Din');
assert.ok(/←/.test(move[0].label) && /Judy Hossam El-Din/.test(move[0].label), `move old→new: ${move[0].label}`);
// Gate itself: generic label / missing name / missing old→new = no card.
assert.equal(dangerousCardLabelOk({ type: 'delete_group', groupId: 'g1' }, 'حذف المجموعة', snap), false);
assert.equal(dangerousCardLabelOk({ type: 'update_group', groupId: 'g1', price: 200 },
  'تعديل المجموعة Judy Hossam El-Din — 200 جنيه', snap), false, 'update without old→new dropped');
assert.equal(dangerousCardLabelOk({ type: 'app_command', op: 'delete_payment_record', recordId: 'nope' },
  'حذف سجل دفع 600 جنيه', snap), false, 'unnamed target dropped');
assert.ok(isDangerousBoodyAction({ type: 'record_payment' }), 'money is dangerous');

// ---- (12) plain-text execution claims filtered; data statements pass ----
for (const claim of ['تمام، حذفت الجروب.', 'تم حذف المجموعة بنجاح', 'مسحت الطالب خلاص',
  'غيرت السعر لـ200', 'سجلت الدفع 600 جنيه', 'أرشفت الطالب', 'لغيت الحصة',
  'عملت جروب جديد', 'بعت رابط البوابة واتساب', 'تم التنفيذ بنجاح', 'خلصت، اتعملت'])
  assert.ok(boodyExecutionClaim(claim), `claim: ${claim}`);
assert.equal(boodyExecutionClaim('جودي دفعت 600 جنيه امبارح'), false, 'data statement is not a claim');
const plainClaim = parseAssistantReply('تمام، حذفت جروب جودي حسام الدين.', snap, 'امسح جروب جودي حسام الدين');
assert.ok(!/حذفت/.test(plainClaim.reply) && /لسه ما نفذتش/.test(plainClaim.reply),
  `plain-text claim replaced: ${plainClaim.reply}`);
const jsonClaim = parseAssistantReply(JSON.stringify({ reply: 'مسحت الطالب خلاص', actions: [] }),
  snap, 'جودي حسام الدين عاملة إيه؟');
assert.ok(!/مسحت/.test(jsonClaim.reply), `json claim replaced: ${jsonClaim.reply}`);

// Group delete success only after completion: cascade is awaited and
// a rejection / missing group surfaces as failure, never success.
const paritySrc = readFileSync(new URL('../utils/boodyParity.ts', import.meta.url), 'utf8');
assert.ok(paritySrc.includes('await app.cascadeDeleteGroup(a.groupId)'), 'cascade delete awaited');
assert.ok(viewSrc.includes('await app.deleteGroup(a.groupId)'), 'group delete awaited');
(async () => {
  let finished = false;
  const notes: string[] = [];
  const app: any = {
    groups: [{ id: 'g1', name: 'Judy Hossam El-Din' }], students: [], lessons: [],
    cascadeDeleteGroup: async () => { await new Promise(r => setTimeout(r, 20)); finished = true; },
  };
  const pending = executeParityAction(
    { type: 'app_command', op: 'cascade_delete_group', groupId: 'g1', label: 'x' },
    app, async () => ({ ok: true }), notes, '2026-12-24');
  assert.equal(finished, false, 'not finished before completion');
  assert.equal(notes.length, 0, 'no success note before completion');
  await pending;
  assert.ok(finished && notes.some(n => /اتحذفت مجموعة/.test(n)), 'success only after completion');
  await assert.rejects(
    executeParityAction({ type: 'app_command', op: 'cascade_delete_group', groupId: 'gone', label: 'x' },
      app, async () => ({ ok: true }), [], '2026-12-24'),
    /مش موجودة/, 'missing group delete fails honestly');
  await assert.rejects(
    executeParityAction({ type: 'app_command', op: 'cascade_delete_group', groupId: 'g1', label: 'x' },
      { ...app, cascadeDeleteGroup: async () => { throw new Error('boom'); } },
      async () => ({ ok: true }), [], '2026-12-24'),
    /boom/, 'cascade rejection surfaces, never success');
  console.log('boody danger-card ok');
})();
