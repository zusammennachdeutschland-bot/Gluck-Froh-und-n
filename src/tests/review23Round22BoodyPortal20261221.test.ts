/**
 * Review23 ROUND22 — Boody + students/portal. NEW only, deduped
 * against rounds 1-21. Own file, NOT wired into package.json.
 * Trailing correction picked the REJECTED student: «الغي حصة عمر
 * إيهاب مش جودي محمود» cancelled JUDY's lesson (same add/reschedule;
 * payment/portal clarified); «سجل دفع عمر 200 بدل جودي» clarified;
 * head «مش جودي محمود، عمر إيهاب اللي دفع 200» was model-only.
 * Delete-head multi-intent never split («امسح حصة… وسجل دفعت»
 * asked «الساعة كام؟») and the reverse half-dropped («الغي حصة…
 * واحذف طالب…» carded only the cancel). Two portal links in one
 * message clarified unless the verb repeated («ابعت رابط… ورابط…»,
 * «انسخ رابطي/روابط متابعة X وY» dead); «عطل رابط» dead. Instant
 * gaps: فاضلها كام حصة / في سنة كام / مجموعتها اسمها ايه / مع مين /
 * عندي كام طالب ومجموعة / حصة X بكام, and «حضرت/غابت كام حصة»
 * answered with the last lesson. Amounts: «اتنين/تلاتة ألف» = 1000.
 */
import assert from 'node:assert/strict';
import {
  amountWordsInQuestion, buildAssistantSnapshot, localInstantAnswer,
  parseAssistantReply, parseLocalCommand,
} from '../utils/aiAssistant';

// Friday 2026-12-18 10:00. Judy lesson today 09:00 (3/8), next
// 2026-12-25 (4/8); Omar tomorrow 18:00 (2/4) with a parent phone.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female', grade: 'Grade 5' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male', parentPhone: '01012345678', grade: 'Grade 9' },
    { id: 's3', name: 'Judy Hossam', nameAr: 'جودي حسام', groupId: 'g3', gender: 'female', grade: 'Grade 7' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150, sessionCount: 8 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200, sessionCount: 4 },
    { id: 'g3', name: 'Judy Hossam', schedules: [{ day: 'Sunday', time: '17:00' }], pricePerSession: 100 },
  ],
  lessons: [
    { id: 'l0', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-18', time: '09:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 3, totalSessionsInPackage: 8 },
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60, sessionNumber: 4, totalSessionsInPackage: 8 },
    { id: 'l2', groupId: 'g2', groupName: 'Omar Ehab', date: '2026-12-19', time: '18:00', status: 'scheduled', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 4 },
    { id: 'lp', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-11', time: '21:15', status: 'completed', durationMinutes: 60, sessionNumber: 2, totalSessionsInPackage: 8, report: { studentAttendance: { s1: 'present' } } },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 2100, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string, h: any[] = []): any => parseLocalCommand(q, snap, null, h);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];
const types = (r: any) => (r?.actions || []).map((a: any) => a.type);

// 1) Trailing/head correction: the named-before-مش (or after a
// head مش) student is the target, never the rejected one.
assert.deepEqual(cmd('الغي حصة عمر إيهاب مش جودي محمود').actions.map((a: any) => [a.type, a.lessonId]),
  [['cancel_lesson', 'l2']]);
assert.deepEqual(cmd('الغي حصة جودي محمود مش عمر إيهاب').actions.map((a: any) => a.lessonId), ['l0']);
assert.deepEqual(cmd('اعمل حصة لعمر إيهاب بكرة 7 بليل مش جودي محمود').actions.map((a: any) => [a.type, a.groupId]),
  [['add_lesson', 'g2']]);
assert.deepEqual(cmd('أجل حصة عمر إيهاب لبعد بكرة مش جودي محمود').actions.map((a: any) => [a.type, a.lessonId]),
  [['reschedule_lesson', 'l2']]);
assert.deepEqual(cmd('سجل دفع عمر إيهاب 200 مش جودي محمود').actions.map((a: any) => [a.type, a.paymentId, a.amount]),
  [['record_payment', 'p2', 200]]);
assert.deepEqual(cmd('سجل دفع عمر إيهاب 200 بدل جودي محمود').actions.map((a: any) => [a.type, a.paymentId]),
  [['record_payment', 'p2']]);
assert.deepEqual(cmd('انسخ رابط متابعة عمر إيهاب مش جودي محمود').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'copy', 's2']]);
assert.deepEqual(cmd('مش جودي محمود، عمر إيهاب اللي دفع 200').actions.map((a: any) => [a.type, a.paymentId, a.amount]),
  [['record_payment', 'p2', 200]]);
assert.deepEqual(cmd('مش جودي محمود اللي دفعت، عمر إيهاب دفع 200').actions.map((a: any) => [a.type, a.paymentId]),
  [['record_payment', 'p2']]);
assert.equal(model('الغي حصة عمر إيهاب مش جودي محمود',
  [{ type: 'cancel_lesson', lessonId: 'l0' }]).length, 0, 'model guard stays');
assert.equal(model('الغي حصة عمر إيهاب مش جودي محمود',
  [{ type: 'cancel_lesson', lessonId: 'l2' }]).length, 1);
console.log('ok correction target');

// 2) Delete-head multi-intent splits; a model-only half is never
// silently dropped (whole thing goes to the model, both halves).
assert.deepEqual(types(cmd('امسح حصة جودي محمود وسجل إنها دفعت 300')),
  ['delete_lesson', 'record_payment']);
assert.deepEqual(cmd('احذف حصة عمر إيهاب والغي حصة جودي محمود').actions.map((a: any) => [a.type, a.lessonId]),
  [['delete_lesson', 'l2'], ['cancel_lesson', 'l0']]);
assert.deepEqual(types(cmd('امسح حصة جودي محمود وانسخ رابط متابعتها')),
  ['delete_lesson', 'portal_link']);
assert.deepEqual(types(cmd('الغي حصة جودي محمود واحذف طالب عمر إيهاب')), ['cancel_lesson','delete_student'], 'delete half cards locally (round-24, supersedes model routing)');
assert.deepEqual(types(cmd('احذف طالب عمر إيهاب وسجل دفع جودي محمود 300')), ['delete_student','record_payment'], 'delete head cards locally (round-24)');
assert.equal(model('احذف طالب عمر إيهاب وسجل دفع جودي محمود 300', [
  { type: 'delete_student', studentId: 's2' },
  { type: 'record_payment', paymentId: 'p1', amount: 300, method: 'cash' },
]).length, 2, 'model cards both halves');
console.log('ok delete-head multi');

// 3) Two portal links, one message: elliptical/plural forms card
// both; whatsapp no-phone half refuses, other survives; عطل=revoke.
assert.deepEqual(cmd('ابعت رابط متابعة عمر إيهاب ورابط متابعة جودي حسام').actions
  .map((a: any) => [a.op, a.studentId]), [['whatsapp', 's2']], 'no-phone half noted, not fatal');
assert.ok(/مفيش رقم ولي أمر/.test(cmd('ابعت رابط متابعة عمر إيهاب ورابط متابعة جودي حسام').reply));
assert.deepEqual(cmd('انسخ رابطي متابعة جودي محمود وعمر إيهاب').actions
  .map((a: any) => [a.op, a.studentId]), [['copy', 's1'], ['copy', 's2']]);
assert.deepEqual(cmd('انسخ روابط متابعة جودي محمود وعمر إيهاب').actions
  .map((a: any) => a.studentId), ['s1', 's2']);
assert.deepEqual(cmd('انسخ رابط متابعة جودي محمود وعمر إيهاب').actions
  .map((a: any) => a.studentId), ['s1', 's2']);
assert.deepEqual(cmd('جدد رابط متابعة جودي محمود ورابط متابعة عمر إيهاب').actions
  .map((a: any) => [a.op, a.studentId]), [['regenerate', 's1'], ['regenerate', 's2']]);
assert.deepEqual(cmd('عطل رابط متابعة عمر إيهاب').actions.map((a: any) => [a.type, a.op, a.studentId]),
  [['portal_link', 'revoke', 's2']]);
assert.equal(model('عطل رابط متابعة عمر إيهاب',
  [{ type: 'portal_link', op: 'revoke', studentId: 's2' }]).length, 1);
assert.deepEqual(types(cmd('انسخ رابط متابعة جودي محمود')), ['portal_link'], 'single unchanged');
console.log('ok two portal links');

// 4) Instant gaps answer from data; count question counts.
{
  const ans = localInstantAnswer('جودي محمود فاضلها كام حصة؟', snap) || '';
  assert.ok(/6/.test(ans) && /8/.test(ans), ans); // today is 3/8
  const ans2 = localInstantAnswer('عمر إيهاب فاضله كام حصة؟', snap) || '';
  assert.ok(/3/.test(ans2) && /4/.test(ans2), ans2); // next is 2/4
}
assert.ok(/Grade 5|خامسة|5/.test(localInstantAnswer('جودي محمود في سنة كام؟', snap) || ''));
assert.ok(/Grade 9|تاسعة|9/.test(localInstantAnswer('عمر إيهاب في صف كام؟', snap) || ''));
assert.ok(/Judy Mahmoud/.test(localInstantAnswer('جودي محمود مجموعتها اسمها ايه؟', snap) || ''));
assert.ok(/جودي محمود/.test(localInstantAnswer('جودي محمود مع مين في المجموعة؟', snap) || ''));
assert.ok(/3/.test(localInstantAnswer('عندي كام طالب؟', snap) || ''));
assert.ok(/3/.test(localInstantAnswer('عندي كام مجموعة؟', snap) || ''));
assert.ok(/150/.test(localInstantAnswer('حصة جودي محمود بكام؟', snap) || ''));
assert.ok(/150/.test(localInstantAnswer('سعر حصة جودي محمود كام؟', snap) || ''));
{
  const ans = localInstantAnswer('جودي محمود حضرت كام حصة؟', snap) || '';
  assert.ok(/1/.test(ans) && /حضرت/.test(ans) && !/آخر حصة/.test(ans), ans);
  const ans2 = localInstantAnswer('جودي محمود غابت كام حصة؟', snap) || '';
  assert.ok(/0/.test(ans2) && /غابت/.test(ans2), ans2);
}
{
  const h = [{ role: 'user', text: 'جودي محمود حصتها إمتى؟' }];
  assert.ok(/Grade 5|5/.test(localInstantAnswer('هي في سنة كام؟', snap, h) || ''), 'pronoun grade');
  assert.ok(/6/.test(localInstantAnswer('هي فاضلها كام حصة؟', snap, h) || ''), 'pronoun remaining');
}
console.log('ok instant gaps');

// 5) Multiplier + singular ألف amounts.
assert.equal(amountWordsInQuestion('جودي محمود دفعت اتنين ألف'), 2000);
assert.equal(amountWordsInQuestion('جودي محمود دفعت تلاتة ألف'), 3000);
assert.equal(amountWordsInQuestion('جودي محمود دفعت أربعة ألف وخمسمية'), 4500);
assert.equal(amountWordsInQuestion('جودي محمود دفعت تلاتة آلاف'), 3000, 'guard round21');
assert.equal(cmd('جودي محمود دفعت اتنين ألف').actions[0]?.amount, 2000);
console.log('ok amounts');

console.log('review23Round22BoodyPortal: all ok');
