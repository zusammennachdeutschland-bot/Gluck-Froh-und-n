/** Review23 round48 LESSONS/MONEY.
 * Fresh beyond R47: خلصت حسابها/Rechnung bezahlt/تم إرسال المبلغ/
 * وصلني التحويل re-billed, لسه ما سددش/مبلغ مستحق/الدفع لم يصل
 * read unknown, دفع نص/paid a portion not partial, الحصة فاتت not
 * completed, حاضر النهاردة/nicht anwesend attendance unknown,
 * online class/وجه لوجه platform unknown, en/em-dash dates
 * (21–12–2026) unparseable in normalize+labels, أسبوع وأسبوع لا/
 * zweimal wöchentlich/٣ مرات أسبوعيا/كل أسبوعين مرة/كل ست شهور
 * frequencies advancing monthly, German/Arabic finance categories
 * (Gehalt/Zinsen/Lebensmittel/Stromrechnung/Miete/Arzt/Steuer…)
 * signing 0, مش معايا دلوقتي/unbekannt/هبعتلك/schicke ich payment
 * placeholders reaching parents, خلصت كل حاجة/all done/
 * halb fertig/ما حلتش حاجة/not started homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round48Lessons20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from '../utils/lessonUtils';
import { normalizeRecordedToken, extractLessonLabelIsoDate } from '../utils/paymentUtils';
import { getSignedTransactionAmount, monthlyCommitmentForInstallment } from '../services/financeService';
import { advanceDueDateByFrequency, normalizeDateToISO } from '../utils/timeUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const stu = (id: string) => ({ id, groupId: 'g1' } as any);
const lesson = (o: any = {}) => ({ id: 'l1', groupId: 'g1', date: '2026-12-20', status: 'completed', ...o } as any);
const payT = (s: string, amt = 400) =>
  resolveReportGroupPayTargets(lesson({ studentPayments: { s1: { status: s, amountPaid: amt } } }), [stu('s1')], 400, null, '2026-12-21');

// --- 1. Paid phrases re-billed.
for (const s of ['خلصت حسابها', 'حسابها خلص', 'خلص حسابه', 'paid in full today',
  'Rechnung bezahlt', 'تم إرسال المبلغ', 'وصلني التحويل', 'سددت حسابها']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه ما سددش', 'لسه ما سددتش', 'مبلغ مستحق', 'الدفع لم يصل']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع نص', 'سددت نص', 'paid a portion'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Completed / attendance / platform phrases.
eq(normalizeRecordedToken('الحصة فاتت'), 'completed', 'token الحصة فاتت completed');
deep(resolveReportGroupPayTargets(lesson({ status: 'الحصة فاتت' }), [stu('s1')], 400, null, '2026-12-21').length, 1, 'الحصة فاتت bills');
for (const a of ['حاضر النهاردة', 'حاضرة النهاردة']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
eq(normalizeRecordedToken('nicht anwesend'), 'absent', 'token nicht anwesend absent');
eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: 'nicht anwesend' } } }), {}, null, true), 'absent', 'att nicht anwesend absent');
eq(normalizeRecordedToken('online class'), 'online', 'token online class online');
eq(isEffectivelyOnlineLesson({ type: 'online class' }, null), true, 'online class online');
eq(searchGroupIsOnline({ type: 'online class' }), true, 'search online class online');
eq(normalizeRecordedToken('وجه لوجه'), 'offline', 'token وجه لوجه offline');
eq(isEffectivelyOfflineLesson({ type: 'وجه لوجه' }, null), true, 'وجه لوجه offline');
eq(isEffectivelyOnlineLesson({ type: 'وجه لوجه' }, null), false, 'وجه لوجه not online');

// --- 4. En/em-dash numeric dates (+ labels).
for (const d of ['21–12–2026', '21—12—2026', '2026–12–21', '2026—12—21']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21–13–2026'), '', 'date en-dash invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['أسبوع وأسبوع لا', '2027-01-04', 200],
  ['كل أسبوعين مرة', '2027-01-04', 200],
  ['zweimal wöchentlich', '2026-12-24', 800],
  ['٣ مرات أسبوعيا', '2026-12-23', 1200],
  ['dreimal wöchentlich', '2026-12-23', 1200],
  ['كل ست شهور', '2027-06-21', 16.67],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['راتب وارد', 'Gehalt', 'Prämie', 'فوايد بنك', 'Zinsen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['Lebensmittel', 'electricity bill', 'فاتورة الكهربا', 'Stromrechnung',
  'فاتورة المية', 'Wasserrechnung', 'Miete', 'Benzin', 'doctor visit', 'Arzt',
  'Apotheke', 'Schulgeld', 'tax', 'ضرايب', 'Steuer', 'Versicherung', 'Spende',
  'repair', 'تصليح', 'Reparatur', 'Friseur'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholders never reach parents.
for (const ph of ['مش معايا دلوقتي', 'مش معايا الرقم', 'الرقم مش معايا',
  'unbekannt', 'هبعتلك', 'schicke ich']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['خلصت كل حاجة', 'كله اتعمل', 'all done', 'alles gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['halb fertig']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['ما حلتش حاجة', 'nothing done', 'nichts gemacht',
  'لسه ما بدأتش', 'not started', 'noch nicht angefangen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round48Lessons: ${n} assertions passed`);
