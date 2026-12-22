/** Review23 round54 LESSONS/MONEY.
 * Fresh beyond R53: Zahlung erledigt/دفعته خلاص/paid successfully/
 * erfolgreich bezahlt/Betrag eingezahlt/cash deposited/أودعت المبلغ
 * re-billed, balance still due/عليها مبلغ لسه/outstanding balance/
 * لسه ما خلصش الحساب/Rechnung noch offen/المديونية لسه قائمة owing
 * unknown, paid two thirds/zwei Drittel bezahlt/دفعت الربع/quarter
 * paid/ein Viertel bezahlt/دفعت معظمها/most of it paid partial,
 * entered the lesson/war im Unterricht/حضرت الدرس/attended the
 * class/am Unterricht teilgenommen + nicht teilgenommen/ما حضرتش
 * الدرس/missed the lesson/Stunde verpasst attendance, WhatsApp call
 * lesson/Discord lesson/حصة ديسكورد/Meet-Unterricht/حصة واتساب/per
 * WhatsApp platform, الحصة مش هتتعمل/lesson will not take place/
 * Stunde entfällt/الدرس مش هيتعمل/no lesson this week/مفيش درس
 * الأسبوع ده status, أول حصة مجانا/first lesson free/erste Stunde
 * gratis/حصة تعارف مجانية/intro lesson free exempt, ^/$/?/؛/؟ numeric
 * dates unparseable, كل حداشر يوم/شهر وكل اتناشر شهر وكل أربعين يوم
 * frequencies advancing monthly, finance categories (هدية مالية/
 * cash gift/Geldgeschenk/مكافأة مالية income, اشتراك جيم/gym
 * membership/مصاريف عربية/car expenses/Autokosten expense) signing
 * 0, handle/wallet-number placeholders reaching parents, الواجب
 * كامل/Hausaufgabe vollständig/الواجب اتحل كله + الواجب ما اتكتبش/
 * homework not written/Hausaufgabe nicht gemacht/لسه ما بدأتش
 * الواجب homework blank.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round54Lessons20261221.test.ts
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
for (const s of ['Zahlung erledigt', 'دفعته خلاص', 'paid successfully', 'erfolgreich bezahlt', 'Betrag eingezahlt', 'cash deposited', 'أودعت المبلغ']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['balance still due', 'عليها مبلغ لسه', 'outstanding balance', 'لسه ما خلصش الحساب', 'Rechnung noch offen', 'المديونية لسه قائمة']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['paid two thirds', 'zwei Drittel bezahlt', 'دفعت الربع', 'quarter paid', 'ein Viertel bezahlt', 'دفعت معظمها', 'most of it paid'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['entered the lesson', 'war im Unterricht', 'حضرت الدرس', 'attended the class', 'am Unterricht teilgenommen']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['nicht teilgenommen', 'ما حضرتش الدرس', 'missed the lesson', 'Stunde verpasst']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['WhatsApp call lesson', 'Discord lesson', 'حصة ديسكورد', 'Meet-Unterricht', 'حصة واتساب', 'per WhatsApp']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const s of ['الحصة مش هتتعمل', 'lesson will not take place', 'Stunde entfällt', 'الدرس مش هيتعمل', 'no lesson this week', 'مفيش درس الأسبوع ده']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['أول حصة مجانا', 'first lesson free', 'erste Stunde gratis', 'حصة تعارف مجانية', 'intro lesson free']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. ^/$/?/Arabic-semicolon/question numeric dates.
for (const d of ['21^12^2026', '21$12$2026', '21?12?2026', '٢١؛١٢؛٢٠٢٦', '21؟12؟2026', '21^12^26', '2026^12^21']) {
  eq(normalizeDateToISO(d), '2026-12-21', `date ${d}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${d}`);
}
eq(normalizeDateToISO('21^13^2026'), '', 'date ^ invalid month stays invalid');
eq(normalizeDateToISO('31$02$2026'), '', 'date $ invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل حداشر يوم', '2027-01-01', 272.73],
  ['every eleven days', '2027-01-01', 272.73],
  ['alle elf Tage', '2027-01-01', 272.73],
  ['كل حداشر شهر', '2027-11-21', 9.09],
  ['every eleven months', '2027-11-21', 9.09],
  ['alle elf Monate', '2027-11-21', 9.09],
  ['كل اتناشر شهر', '2027-12-21', 8.33],
  ['every twelve months', '2027-12-21', 8.33],
  ['alle zwölf Monate', '2027-12-21', 8.33],
  ['كل أربعين يوم', '2027-01-30', 75],
  ['every forty days', '2027-01-30', 75],
  ['alle vierzig Tage', '2027-01-30', 75],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['هدية مالية', 'cash gift', 'Geldgeschenk', 'مكافأة مالية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['اشتراك جيم', 'gym membership', 'مصاريف عربية', 'car expenses', 'Autokosten'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['اكتب الانستاباي هنا', 'handle here', 'رقم المحفظة هنا', 'wallet number here', 'اكتب معرفك هنا']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');
eq(buildPaymentMethodLines({ instaPayId: '0', phone: '01001234567' } as any)[0].includes('01001234567'), true, 'zero destination suppressed');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['الواجب كامل', 'Hausaufgabe vollständig', 'الواجب اتحل كله']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب ما اتكتبش', 'homework not written', 'Hausaufgabe nicht gemacht', 'لسه ما بدأتش الواجب']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round54Lessons: ${n} assertions passed`);
