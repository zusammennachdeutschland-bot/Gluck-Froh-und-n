/** Review23 round72 LESSONS/MONEY.
 * Fresh beyond R71: قبضت تمن الحصة كاملا/lesson fee collected in
 * full/Unterrichtsgebühr vollständig erhalten re-billed, تمن الحصة
 * لسه ما اتدفعش/lesson fee still unpaid today/Stundengebühr noch
 * offen owing, دفع ربع تمن الحصة بس/paid a quarter of the lesson
 * fee/nur ein Viertel der Stundengebühr bezahlt partial, كان موجود
 * طول الحصة/stayed for the entire lesson/war die ganze
 * Unterrichtsstunde anwesend attendance (+ غاب عن حصة النهاردة/
 * missed todays lesson completely/war heute im Unterricht abwesend
 * absent), حصة مباشرة عبر الإنترنت/live lesson over the internet/
 * Online-Stunde über das Internet platform (+ حصة حضورية بمقر
 * السنتر/face to face lesson in the classroom/Präsenzunterricht im
 * Klassenzimmer offline), اتلغت حصة النهاردة رسميا/todays lesson
 * was officially cancelled/die heutige Stunde wurde offiziell
 * abgesagt status, حصة من غير مقابل مادي/lesson with no payment
 * required/Unterricht ohne jede Bezahlung exempt, Armenian/Ogham/
 * Georgian/Ethiopic-supplement/Khmer/Balinese/Myanmar/NKo/Syriac/
 * Hebrew/Tibetan numeric dates unparseable, كل تمانية/تسعة وخمسين
 * يوم وشهر frequencies advancing monthly, finance categories (دخل
 * حصص المراجعة/revision lesson income income, مصاريف خامات
 * التدريس/teaching supplies expenses expense) signing 0,
 * instapay-username placeholders reaching parents, homework خلصت
 * كل تمارين الواجب النهاردة/completed every homework exercise
 * today/alle Hausaufgabenübungen heute erledigt + سبت الواجب من
 * غير ما أحله/left the homework completely unsolved/Hausaufgaben
 * komplett ungelöst gelassen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round72LessonsMoney20261221.test.ts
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
for (const s of ['قبضت تمن الحصة كاملا', 'lesson fee collected in full', 'Unterrichtsgebühr vollständig erhalten']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['تمن الحصة لسه ما اتدفعش', 'lesson fee still unpaid today', 'Stundengebühr noch offen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع ربع تمن الحصة بس', 'paid a quarter of the lesson fee', 'nur ein Viertel der Stundengebühr bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان موجود طول الحصة', 'stayed for the entire lesson', 'war die ganze Unterrichtsstunde anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غاب عن حصة النهاردة', 'missed todays lesson completely', 'war heute im Unterricht abwesend']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة مباشرة عبر الإنترنت', 'live lesson over the internet', 'Online-Stunde über das Internet']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية بمقر السنتر', 'face to face lesson in the classroom', 'Präsenzunterricht im Klassenzimmer']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغت حصة النهاردة رسميا', 'todays lesson was officially cancelled', 'die heutige Stunde wurde offiziell abgesagt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة من غير مقابل مادي', 'lesson with no payment required', 'Unterricht ohne jede Bezahlung']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Armenian/Ogham/Georgian/Ethiopic/Khmer/Balinese/Myanmar/NKo/Syriac/Hebrew/Tibetan dates.
for (const sep of ['\u055A', '\u055B', '\u055F', '\u058D', '\u058E', '\u058F', '\u169B', '\u169C', '\u10FB', '\u1390', '\u1391', '\u1392', '\u1393', '\u1394', '\u1395', '\u1396', '\u1397', '\u1398', '\u1399', '\u17DB', '\u1B4E', '\u1B4F', '\u104E', '\u109F', '\u07F6', '\u07F9', '\u07FE', '\u07FF', '\u0888', '\u05BE', '\u0F13', '\u0F34']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u055A13\u055A2026'), '', 'date Armenian invalid month stays invalid');
eq(normalizeDateToISO('31\u169B02\u169B2026'), '', 'date Ogham invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تمانية وخمسين يوم', '2027-02-17', 51.72],
  ['every fifty-eight days', '2027-02-17', 51.72],
  ['alle achtundfünfzig Tage', '2027-02-17', 51.72],
  ['كل تمانية وخمسين شهر', '2031-10-21', 1.72],
  ['every fifty-eight months', '2031-10-21', 1.72],
  ['alle achtundfünfzig Monate', '2031-10-21', 1.72],
  ['كل تسعة وخمسين يوم', '2027-02-18', 50.85],
  ['every fifty-nine days', '2027-02-18', 50.85],
  ['alle neunundfünfzig Tage', '2027-02-18', 50.85],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل حصص المراجعة', 'revision lesson income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف خامات التدريس', 'teaching supplies expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['instapay username goes here', 'instapay-benutzername hier', 'يوزر انستاباي هنا']) {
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
for (const hw of ['خلصت كل تمارين الواجب النهاردة', 'completed every homework exercise today', 'alle Hausaufgabenübungen heute erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['سبت الواجب من غير ما أحله', 'left the homework completely unsolved', 'Hausaufgaben komplett ungelöst gelassen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R71 phrases still classify (no regression).
eq(normalizeRecordedToken('وصلني تمن الحصة بالكامل'), 'paid', 'neighbor R71 paid');
eq(normalizeRecordedToken('حصة عن بعد على زوم'), 'online', 'neighbor R71 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعة وخمسين يوم'), '2027-02-16', 'neighbor R71 frequency');
eq(normalizeDateToISO('21\u142A12\u142A2026'), '2026-12-21', 'neighbor R71 date separator');

console.log(`review23Round72LessonsMoney: ${n} assertions passed`);
