/**
 * Review23 ROUND19 — Boody + students/portal. NEW only, deduped
 * against rounds 1-18. Own file, NOT wired into package.json.
 * Bare payment STATEMENT («جودي محمود دفعت 150», حولت/سددت/
 * وصلني/استلمت/بعتت/ادتني/خدت من/مامة…دفعت) was dead locally
 * (only «سجل إن…» / split / two-student worked) and then
 * localInstantAnswer swallowed it as a due QUESTION («عليها
 * مستحق…») before the model ever saw it — payment never recorded.
 * Amount forms inside it: 1,500 read as 1, ثلاثمائة/ستية dead,
 * «حق حصتين» (=2×price) dead. Guards: «دفعت كام؟/ولا لسه؟/
 * مدفعتش/هتدفع بكرة/لو دفعت» never record. Instant due list
 * printed «undefined 600» when the payment row had no
 * studentName (builder never resolved it from studentId).
 * «واحدة بعد الضهر» had no clock; «وقف حصة» / «غير معاد حصة»
 * (معاد not ميعاد) dead locally AND model-stripped. Portal
 * strip left المتابعة:/Parent portal:/Portal link:/لينك ولي
 * الأمر/رابط الطالب/صفحة المتابعة labels and a 👉 label line
 * whose link sat on the next line.
 */
import assert from 'node:assert/strict';
import {
  buildAssistantSnapshot, localInstantAnswer, parseAssistantReply,
  parseLocalCommand, parseWeekdayClock,
} from '../utils/aiAssistant';
import { stripStalePortalLinkLines } from '../shared/parentPortalService';

// Friday 2026-12-18 10:00. Judy remaining 300, price 150;
// Omar remaining 600. Payment rows carry NO studentName.
const snap = buildAssistantSnapshot({
  students: [
    { id: 's1', name: 'Judy Mahmoud', nameAr: 'جودي محمود', groupId: 'g1', gender: 'female' },
    { id: 's2', name: 'Omar Ehab', nameAr: 'عمر إيهاب', groupId: 'g2', gender: 'male' },
  ],
  groups: [
    { id: 'g1', name: 'Judy Mahmoud', schedules: [{ day: 'Friday', time: '21:15' }], pricePerSession: 150 },
    { id: 'g2', name: 'Omar Ehab', schedules: [{ day: 'Saturday', time: '18:00' }], pricePerSession: 200 },
  ],
  lessons: [
    { id: 'l1', groupId: 'g1', groupName: 'Judy Mahmoud', date: '2026-12-25', time: '21:15', status: 'scheduled', durationMinutes: 60 },
  ],
  payments: [
    { id: 'p1', studentId: 's1', groupId: 'g1', amountDue: 400, amountPaid: 100, status: 'pending', dueDate: '2026-12-18' },
    { id: 'p2', studentId: 's2', groupId: 'g2', amountDue: 600, amountPaid: 0, status: 'pending', dueDate: '2026-12-18' },
  ],
  todos: [],
} as any, new Date(2026, 11, 18, 10, 0));
const cmd = (q: string): any => parseLocalCommand(q, snap);
const model = (q: string, actions: any[]): any[] =>
  parseAssistantReply(JSON.stringify({ reply: 'تمام', actions }), snap, q).actions as any[];

// 1) Bare payment statement records (confirmation card), own method.
for (const [q, amount, method] of [
  ['جودي محمود دفعت 150', 150, 'cash'],
  ['جودي محمود دفعت ٣٠٠ جنيه كاش', 300, 'cash'],
  ['جودي محمود حولت 300 على انستاباي', 300, 'instapay'],
  ['جودي محمود سددت 300', 300, 'cash'],
  ['وصلني من جودي محمود 300', 300, 'cash'],
  ['استلمت من جودي محمود 300 كاش', 300, 'cash'],
  ['جودي محمود بعتت 300 انستاباي', 300, 'instapay'],
  ['جودي محمود ادتني 300 كاش', 300, 'cash'],
  ['خدت من جودي محمود 300', 300, 'cash'],
  ['قبضت من جودي محمود 300', 300, 'cash'],
  ['مامة جودي محمود دفعت 300', 300, 'cash'],
  ['ولي أمر جودي محمود دفع 300', 300, 'cash'],
  ['النهاردة جودي محمود دفعت 300', 300, 'cash'],
  ['جودي محمود دفعت قسط 300', 300, 'cash'],
  ['جودي محمود دفعت حق حصتين', 300, 'cash'],
  ['جودي محمود دفعت تمن حصتين', 300, 'cash'],
  ['جودي محمود دفعت ثلاثمائة جنيه', 300, 'cash'],
] as const) {
  const r = cmd(q);
  assert.deepEqual(r?.actions?.map((a: any) => [a.type, a.paymentId, a.amount, a.method]),
    [['record_payment', 'p1', amount, method]], q);
  // And the instant answer must never swallow the statement as a
  // due question (it runs before the model in AiAssistantView).
  assert.equal(localInstantAnswer(q, snap), null, `instant swallows: ${q}`);
}
console.log('ok bare payment statement');

// Amount forms parse to the said number (refusal names it when it
// exceeds the real remaining — never 1 / 500 / «دفع كام؟»).
for (const [q, said] of [
  ['جودي محمود دفعت 1,500 جنيه', '1500'],
  ['جودي محمود دفعت ألف جنيه', '1000'],
  ['جودي محمود دفعت ستية جنيه', '600'],
] as const) {
  const r = cmd(q);
  assert.equal(r?.actions?.length, 0, q);
  assert.ok(String(r?.reply || '').includes(said), `${q} -> ${r?.reply}`);
}
assert.equal(model('جودي محمود دفعت حق حصتين',
  [{ type: 'record_payment', paymentId: 'p1', amount: 300, method: 'cash', label: 'x' }]).length, 1,
  'model حق حصتين survives');
assert.equal(model('وصلني من جودي محمود 300',
  [{ type: 'record_payment', paymentId: 'p1', amount: 300, method: 'cash', label: 'x' }]).length, 1,
  'model وصلني survives');
assert.equal(model('جودي محمود دفعت حق حصتين',
  [{ type: 'record_payment', paymentId: 'p1', amount: 150, method: 'cash', label: 'x' }]).length, 0,
  'model one-lesson price for حصتين stripped');
console.log('ok payment amount forms');

// Guards: questions / negation / future / hypothetical never record.
for (const q of [
  'جودي محمود دفعت كام؟', 'جودي محمود دفعت ولا لسه؟',
  'جودي محمود مدفعتش', 'جودي محمود لسه مدفعتش 300',
  'جودي محمود هتدفع 300 بكرة', 'لو جودي محمود دفعت 300 هيحصل ايه',
  'جودي محمود مش هتدفع 300',
]) {
  assert.equal(cmd(q)?.actions?.length ?? 0, 0, q);
  assert.equal(model(q,
    [{ type: 'record_payment', paymentId: 'p1', amount: 300, method: 'cash', label: 'x' }]).length, 0,
    `model stripped: ${q}`);
}
assert.ok(/دفعت 100/.test(localInstantAnswer('جودي محمود دفعت كام؟', snap) || ''),
  'دفعت كام still answers paid');
console.log('ok payment guards');

// 2) Due list names resolve from studentId, never «undefined».
for (const q of ['مين لسه مدفعش', 'مين عليه فلوس', 'إجمالي المستحق كام']) {
  const a = localInstantAnswer(q, snap) || '';
  assert.ok(!a.includes('undefined'), `${q} -> ${a}`);
  assert.ok(a.includes('جودي محمود') && a.includes('عمر إيهاب'), `${q} -> ${a}`);
}
assert.equal(snap.duePayments[0].student, 'جودي محمود');
console.log('ok due names');

// 3) «بعد الضهر» clock + وقف/غير معاد verbs.
assert.equal(parseWeekdayClock('واحدة بعد الضهر').time, '13:00');
assert.equal(parseWeekdayClock('اتنين بعد الضهر').time, '14:00');
assert.equal(parseWeekdayClock('1 بعد الضهر').time, '13:00');
assert.equal(parseWeekdayClock('واحدة بعد الظهر').time, '13:00');
assert.equal(cmd('ضيف حصة لجودي محمود بكرة واحدة بعد الضهر')?.actions?.[0]?.time, '13:00');
assert.equal(cmd('وقف حصة جودي محمود الجاية')?.actions?.[0]?.type, 'cancel_lesson');
assert.equal(model('وقف حصة جودي محمود الجاية',
  [{ type: 'cancel_lesson', lessonId: 'l1', label: 'x' }]).length, 1, 'model وقف survives');
{
  const r = cmd('غير معاد حصة جودي محمود لبكرة 9 بليل');
  assert.deepEqual([r?.actions?.[0]?.type, r?.actions?.[0]?.date, r?.actions?.[0]?.time],
    ['reschedule_lesson', '2026-12-19', '21:00']);
}
assert.equal(model('غير معاد حصة جودي محمود لبكرة 9 بليل',
  [{ type: 'reschedule_lesson', lessonId: 'l1', date: '2026-12-19', time: '21:00', label: 'x' }]).length, 1,
  'model غير معاد survives');
console.log('ok clock + verbs');

// 4) Portal strip label residue.
const cur = 'https://x.example/#/parent/CurToken12345';
const old = 'https://x.example/#/parent/OldToken2345';
for (const t of [
  `المتابعة: ${old} والواجب 5`,
  `Parent portal: ${old} والواجب 5`,
  `Portal link: ${old} والواجب 5`,
  `لينك ولي الأمر: ${old} والواجب 5`,
  `رابط الطالب: ${old} والواجب 5`,
  `صفحة المتابعة: ${old} والواجب 5`,
]) assert.equal(stripStalePortalLinkLines(t, cur), 'والواجب 5', t);
assert.equal(stripStalePortalLinkLines(`👉 رابط المتابعة\n${old}\nالواجب 5`, cur),
  'الواجب 5', 'emoji label line orphaned');
assert.equal(stripStalePortalLinkLines(`رابط المتابعة: ${cur}\nالواجب 5`, cur),
  `رابط المتابعة: ${cur}\nالواجب 5`, 'current link untouched');
console.log('ok portal residue');

console.log('review23Round19Boody: all ok');
