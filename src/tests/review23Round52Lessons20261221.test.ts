/** Review23 round52 LESSONS/MONEY.
 * Fresh beyond R51: payment cleared/تم استلام الدفع/Überweisung
 * erhalten/cash handed over re-billed, Betrag fällig/المبلغ مستحق/
 * لسه عليهم فلوس owing unknown, دفعت تلت/معظم المبلغ partial,
 * هي موجودة/she showed up/حاضرة معانا + هي غايبة/she was away/
 * fehlte heute attendance, حصة جوجل ميت/Teams-Unterricht platform,
 * الدرس اتعمل/اتلغى status, kostenlose Stunde/no charge lesson
 * exempt, equals/hash numeric dates unparseable, كل سبع/تمن أيام
 * وكل سبع/تمن شهور frequencies advancing monthly, finance
 * categories (bonus payment/كورسات/Weiterbildung/أكل وشرب) signing
 * 0, foo/bar/username/placeholder handles + الرقم هنا placeholders
 * reaching parents, الواجب اتعمل كله/ناقصها سؤالين/homework undone
 * homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round52Lessons20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { resolveReportGroupPayTargets } from '../components/ReportsView';
import { searchPaymentIsPaid, searchGroupIsOnline } from '../components/GlobalSearchModal';
import { resolveStudentReportAttendance, resolvePreviousHomeworkStatusText, isEffectivelyOnlineLesson } from '../utils/lessonUtils';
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
for (const s of ['payment cleared', 'تم استلام الدفع', 'Überweisung erhalten', 'cash handed over']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['Betrag fällig', 'المبلغ مستحق', 'لسه عليهم فلوس']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت تلت المبلغ', 'a third paid', 'ein Drittel bezahlt', 'دفعت معظم المبلغ'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['هي موجودة', 'she showed up', 'حاضرة معانا']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['هي غايبة', 'she was away', 'fehlte heute']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة جوجل ميت', 'Teams-Unterricht']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
eq(normalizeRecordedToken('الدرس اتعمل'), 'completed', 'token الدرس اتعمل completed');
eq(resolveReportGroupPayTargets(lesson({ status: 'الدرس اتعمل' }), [stu('s1')], 400, null, '2026-12-21').length, 1, 'الدرس اتعمل bills');
eq(normalizeRecordedToken('الدرس اتلغى'), 'cancelled', 'token الدرس اتلغى cancelled');
deep(resolveReportGroupPayTargets(lesson({ status: 'الدرس اتلغى' }), [stu('s1')], 400, null, '2026-12-21'), [], 'الدرس اتلغى bills nobody');
for (const s of ['kostenlose Stunde', 'no charge lesson']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Equals/hash numeric dates.
for (const d of ['21=12=2026', '21#12#2026', '2026=12=21', '2026#12#21', '21=12=26', '21#12#26']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21=13=2026'), '', 'date equals invalid month stays invalid');
eq(normalizeDateToISO('31#02#2026'), '', 'date hash invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبع أيام', '2026-12-28', 428.57],
  ['every seven days', '2026-12-28', 428.57],
  ['alle sieben Tage', '2026-12-28', 428.57],
  ['كل تمن أيام', '2026-12-29', 375],
  ['every eight days', '2026-12-29', 375],
  ['alle acht Tage', '2026-12-29', 375],
  ['كل سبع شهور', '2027-07-21', 14.29],
  ['every seven months', '2027-07-21', 14.29],
  ['alle sieben Monate', '2027-07-21', 14.29],
  ['كل تمن شهور', '2027-08-21', 12.5],
  ['every eight months', '2027-08-21', 12.5],
  ['alle acht Monate', '2027-08-21', 12.5],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['bonus payment', 'مكافأة شهرية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['كورسات', 'Weiterbildung', 'أكل وشرب'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder handles never reach parents.
for (const ph of ['foo@instapay', 'bar@instapay', 'username@instapay',
  'placeholder@instapay', 'الرقم هنا', 'حط الرقم هنا']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');
eq(buildPaymentMethodLines({ instaPayId: '0', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'zero destination suppressed');

// --- 8. Homework done / partial / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['الواجب اتعمل كله', 'حلته كله']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ناقصها سؤالين', 'two questions left', 'حلت معظمه']) {
  eq(cardHw(hw).homeworkPctLabel, '50%', `card hw ${hw} 50%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('جزئي'), true, `prev hw ${hw} partial`);
}
for (const hw of ['homework undone']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round52Lessons: ${n} assertions passed`);
