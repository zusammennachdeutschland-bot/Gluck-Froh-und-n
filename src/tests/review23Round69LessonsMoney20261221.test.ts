/** Review23 round69 LESSONS/MONEY.
 * Fresh beyond R68: قبضت فلوس الدرس خلاص/lesson fee received in
 * full/Kursgebühr erhalten re-billed, لسه مستني تحويل الحصة/payment
 * for the lesson is still pending/Zahlung für die Stunde steht noch
 * aus owing unknown, دفعت دفعة أولى بس/paid a first installment
 * only/nur eine Anzahlung bezahlt partial, حضرت والتزمت بالحصة/
 * attended the lesson on time/war pünktlich im Unterricht attendance
 * (+ غاب عن درس النهاردة/missed todays class entirely/hat die Stunde
 * heute verpasst absent), درس مباشر عبر زوم/live lesson over zoom/
 * Live-Unterricht über Zoom platform (+ حصة في قاعة الدرس/lesson in
 * the classroom/Unterricht im Klassenzimmer offline), ألغينا حصة
 * بكرة/tomorrows lesson is cancelled/die Stunde morgen ist abgesagt
 * status, حصة هدية من غير مقابل/gift lesson at no charge/
 * Geschenkstunde ohne Kosten exempt, Phags-pa/Tibetan/Khmer/
 * Ethiopic/Coptic/Kharoshthi numeric dates unparseable, كل اتنين
 * وخمسين/تلاتة وخمسين يوم وشهر frequencies advancing monthly,
 * finance categories (دخل الحصص الجماعية/group lesson revenue
 * income, stationery expenses/مصاريف الورق والحبر expense) signing
 * 0, put your instapay handle here/instapay-nummer hier eingeben/
 * اكتب رقم انستاباي هنا placeholders reaching parents, homework
 * خلصت الواجب كله بنجاح/finished every homework task/alle Aufgaben
 * zu Hause erledigt + ما عملتش الواجب النهاردة/did not do the
 * homework today/Hausaufgaben heute nicht gemacht.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round69LessonsMoney20261221.test.ts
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
for (const s of ['قبضت فلوس الدرس خلاص', 'lesson fee received in full', 'Kursgebühr erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مستني تحويل الحصة', 'payment for the lesson is still pending', 'Zahlung für die Stunde steht noch aus']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفعت دفعة أولى بس', 'paid a first installment only', 'nur eine Anzahlung bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضرت والتزمت بالحصة', 'attended the lesson on time', 'war pünktlich im Unterricht']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غاب عن درس النهاردة', 'missed todays class entirely', 'hat die Stunde heute verpasst']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس مباشر عبر زوم', 'live lesson over zoom', 'Live-Unterricht über Zoom']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة في قاعة الدرس', 'lesson in the classroom', 'Unterricht im Klassenzimmer']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['ألغينا حصة بكرة', 'tomorrows lesson is cancelled', 'die Stunde morgen ist abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة هدية من غير مقابل', 'gift lesson at no charge', 'Geschenkstunde ohne Kosten']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Phags-pa/Tibetan/Khmer/Ethiopic/Coptic/Kharoshthi dates.
for (const sep of ['\uA836', '\uA837', '\uA838', '\uA839', '\uA83A', '\uA83B', '\uA83C', '\uA83D', '\uA83E', '\uA83F', '\u0F0B', '\u0F0C', '\u17D5', '\u17D6', '\u1360', '\u2CFD', '\u2CFE', '\u2CFF', '\u{10A50}', '\u{10A51}', '\u{10A52}', '\u{10A53}', '\u{10A54}', '\u{10A55}', '\u{10A56}', '\u{10A57}', '\u{10A58}', '\u{10A59}', '\u{10A5A}', '\u{10A5B}', '\u{10A5C}', '\u{10A5D}', '\u{10A5E}', '\u{10A5F}']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\uA83613\uA8362026'), '', 'date Phags-pa invalid month stays invalid');
eq(normalizeDateToISO('31\u{10A50}02\u{10A50}2026'), '', 'date Kharoshthi invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وخمسين يوم', '2027-02-11', 57.69],
  ['every fifty-two days', '2027-02-11', 57.69],
  ['alle zweiundfünfzig Tage', '2027-02-11', 57.69],
  ['كل اتنين وخمسين شهر', '2031-04-21', 1.92],
  ['every fifty-two months', '2031-04-21', 1.92],
  ['alle zweiundfünfzig Monate', '2031-04-21', 1.92],
  ['كل تلاتة وخمسين يوم', '2027-02-12', 56.6],
  ['every fifty-three days', '2027-02-12', 56.6],
  ['alle dreiundfünfzig Tage', '2027-02-12', 56.6],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل الحصص الجماعية', 'group lesson revenue'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['stationery expenses', 'مصاريف الورق والحبر'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['put your instapay handle here', 'instapay-nummer hier eingeben', 'اكتب رقم انستاباي هنا']) {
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
for (const hw of ['خلصت الواجب كله بنجاح', 'finished every homework task', 'alle Aufgaben zu Hause erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما عملتش الواجب النهاردة', 'did not do the homework today', 'Hausaufgaben heute nicht gemacht']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

console.log(`review23Round69LessonsMoney: ${n} assertions passed`);
