/** Review23 round73 LESSONS/MONEY.
 * Fresh beyond R72: خلاص قبضت حساب الحصة/lesson bill settled
 * completely/Stundenrechnung vollständig beglichen re-billed, حساب
 * الحصة لسه ما اتسددش/lesson bill still not settled/
 * Stundenrechnung noch nicht beglichen owing, دفع تلت حساب الحصة
 * بس/paid a third of the lesson bill/nur ein Drittel der
 * Stundenrechnung bezahlt partial, كان حاضر من أول الحصة/present
 * from the start of the lesson/von Anfang der Stunde anwesend
 * attendance (+ ما حضرش درس النهاردة خالص/did not attend todays
 * lesson at all/war bei der heutigen Stunde nicht dabei absent),
 * حصة مباشرة على مايكروسوفت تيمز/live lesson on microsoft teams/
 * Live-Stunde über Microsoft Teams platform (+ حصة حضورية في مقر
 * المدرسة/in person lesson at the school/Präsenzstunde in der
 * Schule offline), حصة النهاردة ملغية رسميا/todays lesson is
 * officially cancelled/die heutige Stunde ist offiziell abgesagt
 * status, حصة من غير أي رسوم/lesson without any fees at all/Stunde
 * ohne jegliche Gebühren exempt, section/double-low-line/dagger/
 * reference/swung-dash/flower/Tamil/supplemental-punctuation
 * numeric dates unparseable, كل ستين/واحد وستين يوم وشهر
 * frequencies advancing monthly, finance categories (دخل حصص
 * الامتحانات/exam lesson income income, مصاريف أدوات الشرح/
 * teaching aids expenses expense) signing 0, instapay-username
 * placeholders reaching parents, homework حليت كل أسئلة الواجب
 * النهاردة/solved every homework question today/alle
 * Hausaufgabenfragen heute gelöst + سبت أسئلة الواجب فاضية/left
 * the homework questions blank/Hausaufgabenfragen leer gelassen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round73LessonsMoney20261221.test.ts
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
for (const s of ['خلاص قبضت حساب الحصة', 'lesson bill settled completely', 'Stundenrechnung vollständig beglichen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['حساب الحصة لسه ما اتسددش', 'lesson bill still not settled', 'Stundenrechnung noch nicht beglichen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلت حساب الحصة بس', 'paid a third of the lesson bill', 'nur ein Drittel der Stundenrechnung bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان حاضر من أول الحصة', 'present from the start of the lesson', 'von Anfang der Stunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش درس النهاردة خالص', 'did not attend todays lesson at all', 'war bei der heutigen Stunde nicht dabei']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة مباشرة على مايكروسوفت تيمز', 'live lesson on microsoft teams', 'Live-Stunde über Microsoft Teams']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية في مقر المدرسة', 'in person lesson at the school', 'Präsenzstunde in der Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['حصة النهاردة ملغية رسميا', 'todays lesson is officially cancelled', 'die heutige Stunde ist offiziell abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة من غير أي رسوم', 'lesson without any fees at all', 'Stunde ohne jegliche Gebühren']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Section/dagger/reference/swung-dash/Tamil/supplemental dates.
for (const sep of ['\u00A7', '\u2017', '\u2020', '\u2021', '\u203B', '\u203C', '\u203E', '\u2053', '\u2055', '\u2056', '\u2057', '\u2219', '\u0BFA', '\u2E01', '\u2E02', '\u2E03', '\u2E04', '\u2E05', '\u2E06', '\u2E07', '\u2E08', '\u2E09', '\u2E0A', '\u2E0B', '\u2E0C', '\u2E0D', '\u2E0E', '\u2E1C', '\u2E1D', '\u2E3F', '\u2E43', '\u2E46']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u00A713\u00A72026'), '', 'date section invalid month stays invalid');
eq(normalizeDateToISO('31\u202002\u20202026'), '', 'date dagger invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل ستين يوم', '2027-02-19', 50],
  ['every sixty days', '2027-02-19', 50],
  ['alle sechzig Tage', '2027-02-19', 50],
  ['كل ستين شهر', '2031-12-21', 1.67],
  ['every sixty months', '2031-12-21', 1.67],
  ['alle sechzig Monate', '2031-12-21', 1.67],
  ['كل واحد وستين يوم', '2027-02-20', 49.18],
  ['every sixty-one days', '2027-02-20', 49.18],
  ['alle einundsechzig Tage', '2027-02-20', 49.18],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل حصص الامتحانات', 'exam lesson income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف أدوات الشرح', 'teaching aids expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your instapay username', 'instapay benutzername eintragen', 'اكتب يوزر انستاباي']) {
  const lines = buildPaymentMethodLines({ instaPayId: ph, phone: '01001234567' } as any);
  eq(lines.length, 1, `placeholder ${ph} suppressed`);
  eq(lines[0].includes('01001234567'), true, `placeholder ${ph} phone fallback`);
}
eq(buildPaymentMethodLines({ instaPayId: 'abdo@instapay', phone: '01001234567' } as any)[0].includes('abdo@instapay'), true, 'real handle kept');

// --- 8. Homework done / not-done phrases.
const cardHw = (hw: string) => buildLessonReportCardData({
  lesson: lesson({ type: 'online', report: { studentAttendance: { s1: 'present' }, studentHomeworkDone: { s1: hw } } }),
  group: { id: 'g1', name: 'G', type: 'online' } as any,
  students: [stu('s1')], student: stu('s1'), mode: 'individual',
});
for (const hw of ['حليت كل أسئلة الواجب النهاردة', 'solved every homework question today', 'alle Hausaufgabenfragen heute gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['سبت أسئلة الواجب فاضية', 'left the homework questions blank', 'Hausaufgabenfragen leer gelassen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R72 phrases still classify (no regression).
eq(normalizeRecordedToken('قبضت تمن الحصة كاملا'), 'paid', 'neighbor R72 paid');
eq(normalizeRecordedToken('حصة مباشرة عبر الإنترنت'), 'online', 'neighbor R72 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وخمسين يوم'), '2027-02-18', 'neighbor R72 frequency');
eq(normalizeDateToISO('21\u055A12\u055A2026'), '2026-12-21', 'neighbor R72 date separator');

console.log(`review23Round73LessonsMoney: ${n} assertions passed`);
