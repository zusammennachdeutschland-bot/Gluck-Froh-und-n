/** Review23 round68 LESSONS/MONEY.
 * Fresh beyond R67: استلمت فلوس الحصة كاش/the lesson payment has
 * arrived/Zahlung für die Stunde eingegangen re-billed, لسه مدفعش
 * تمن الحصة/lesson fee remains unpaid/Stundengebühr ist noch offen
 * owing unknown, دفع نص المبلغ بس/half the lesson fee was paid/die
 * Hälfte der Gebühr bezahlt partial, حضرت من أول دقيقة لآخر دقيقة/
 * present for the whole session/die ganze Zeit anwesend gewesen
 * attendance (+ غابت عن حصة النهاردة/absent from todays lesson/war
 * heute nicht da absent), حصة أونلاين على النت/lesson held online
 * via video/Online-Unterricht über Zoom platform (+ درس حضوري في
 * المدرسة/lesson at the school building/Unterricht vor Ort in der
 * Schule offline), حصة النهاردة اتلغت خلاص/lesson cancelled for
 * today/Stunde heute abgesagt status, الحصة دي من غير فلوس/free
 * trial lesson/Probestunde ohne Gebühr exempt, Sundanese/Batak/
 * Buginese/Tagalog/Hanunoo/Buhid/Tagbanwa/TaiLe/NewTaiLue/TaiTham/
 * TaiViet/Ogham/Glagolitic/Tifinagh/Mandaic/Arabic numeric dates
 * unparseable, كل خمسين شهر/واحد وخمسين يوم وشهر frequencies
 * advancing monthly, finance categories (دخل الدروس الأونلاين/
 * online lesson income/course subscription revenue income,
 * internet expenses/مصاريف الكتب المدرسية expense) signing 0,
 * wallet number goes here/your instapay address here/die
 * wallet-nummer hier eintragen placeholders reaching parents,
 * homework حل الواجب من أوله لآخره/completed all the homework
 * exercises/alle Hausaufgaben erledigt + الواجب مش معمول خالص/no
 * homework was done at all/keine Hausaufgaben gemacht.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round68LessonsMoney20261221.test.ts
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
for (const s of ['استلمت فلوس الحصة كاش', 'the lesson payment has arrived', 'Zahlung für die Stunde eingegangen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مدفعش تمن الحصة', 'lesson fee remains unpaid', 'Stundengebühr ist noch offen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع نص المبلغ بس', 'half the lesson fee was paid', 'die Hälfte der Gebühr bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت من أول دقيقة لآخر دقيقة', 'present for the whole session', 'die ganze Zeit anwesend gewesen']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غابت عن حصة النهاردة', 'absent from todays lesson', 'war heute nicht da']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة أونلاين على النت', 'lesson held online via video', 'Online-Unterricht über Zoom']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['درس حضوري في المدرسة', 'lesson at the school building', 'Unterricht vor Ort in der Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['حصة النهاردة اتلغت خلاص', 'lesson cancelled for today', 'Stunde heute abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['الحصة دي من غير فلوس', 'free trial lesson', 'Probestunde ohne Gebühr']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Sundanese/Batak/Buginese/Tagalog/Hanunoo/Buhid/Tagbanwa/
// TaiLe/NewTaiLue/TaiTham/TaiViet/Ogham/Glagolitic/Tifinagh/
// Mandaic/Arabic dates.
for (const sep of ['\u1BAA', '\u1BAB', '\u1BAC', '\u1BEB', '\u1BEC', '\u1BED', '\u1BEE', '\u1BEF', '\u1BF0', '\u1BF1', '\u1A1E', '\u1A1F', '\u170D', '\u1714', '\u1715', '\u1752', '\u1753', '\u1772', '\u1773', '\u1950', '\u1951', '\u19DE', '\u19DF', '\u1A55', '\u1A56', '\u1A57', '\u1A58', '\u1A59', '\u1A5A', '\u1A5B', '\u1A5C', '\u1A5D', '\u1A5E', '\u1AA0', '\u1AA1', '\u1AA2', '\u1AA3', '\u1AA4', '\u1AA5', '\u1AA6', '\u1AA7', '\u1AA8', '\u1AA9', '\u1AAA', '\u1AAB', '\u1AAC', '\u1AAD', '\u168C', '\u168D', '\u2C70', '\u2D7F', '\u0859', '\u085A', '\u085B', '\u060D']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u1BAA13\u1BAA2026'), '', 'date Sundanese invalid month stays invalid');
eq(normalizeDateToISO('31\u1AA002\u1AA02026'), '', 'date TaiViet invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل خمسين شهر', '2031-02-21', 2],
  ['every fifty months', '2031-02-21', 2],
  ['alle fünfzig Monate', '2031-02-21', 2],
  ['كل واحد وخمسين يوم', '2027-02-10', 58.82],
  ['every fifty-one days', '2027-02-10', 58.82],
  ['alle einundfünfzig Tage', '2027-02-10', 58.82],
  ['كل واحد وخمسين شهر', '2031-03-21', 1.96],
  ['every fifty-one months', '2031-03-21', 1.96],
  ['alle einundfünfzig Monate', '2031-03-21', 1.96],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل الدروس الأونلاين', 'online lesson income', 'course subscription revenue'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['internet expenses', 'مصاريف الكتب المدرسية'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['wallet number goes here', 'your instapay address here', 'die wallet-nummer hier eintragen']) {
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
for (const hw of ['حل الواجب من أوله لآخره', 'completed all the homework exercises', 'alle Hausaufgaben erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب مش معمول خالص', 'no homework was done at all', 'keine Hausaufgaben gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round68LessonsMoney: ${n} assertions passed`);
