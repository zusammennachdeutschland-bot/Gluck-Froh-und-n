/** Review23 round71 LESSONS/MONEY.
 * Fresh beyond R70: وصلني تمن الحصة بالكامل/full lesson payment
 * received today/Stundengebühr vollständig eingegangen re-billed,
 * لسه مستني تمن الحصة/still waiting for the lesson payment/warte
 * noch auf die Stundengebühr owing, دفع نص تمن الحصة بس/paid half
 * of the course fee only/nur die Hälfte der Stundengebühr bezahlt
 * partial, حضر من بداية الحصة لنهايتها/attended the entire
 * session today/war während der gesamten Stunde da attendance
 * (+ ما جاش حصة النهاردة خالص/skipped todays class entirely/hat
 * die heutige Stunde verpasst absent), حصة عن بعد على زوم/remote
 * lesson via zoom/Fernstunde per Zoom platform (+ حصة حضورية
 * داخل الفصل/in person lesson at the center/Unterricht im
 * Klassenzimmer vor Ort offline), لغينا حصة النهاردة خلاص/we
 * called off todays class/die heutige Stunde ist abgesagt worden
 * status, حصة هدية من غير حساب/lesson offered at zero cost/Stunde
 * zum Nulltarif exempt, Canadian/Balinese/Sundanese/Vai/Bamum/
 * Meetei/Tibetan numeric dates unparseable, كل ستة وخمسين/سبعة
 * وخمسين يوم وشهر frequencies advancing monthly, finance
 * categories (دخل دروس المجموعات/group lesson income income,
 * مصاريف التنقل اليومي/transport expenses expense) signing 0,
 * instapay-address placeholders reaching parents, homework كملت
 * حل الواجب كله/finished all the homework/Hausaufgaben restlos
 * erledigt + الواجب لسه ناقص ما كملش/homework not done yet/
 * Hausaufgaben noch nicht erledigt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round71LessonsMoney20261221.test.ts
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
for (const s of ['وصلني تمن الحصة بالكامل', 'full lesson payment received today', 'Stundengebühr vollständig eingegangen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مستني تمن الحصة', 'still waiting for the lesson payment', 'warte noch auf die Stundengebühr']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع نص تمن الحصة بس', 'paid half of the course fee only', 'nur die Hälfte der Stundengebühr bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من بداية الحصة لنهايتها', 'attended the entire session today', 'war während der gesamten Stunde da']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما جاش حصة النهاردة خالص', 'skipped todays class entirely', 'hat die heutige Stunde verpasst']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة عن بعد على زوم', 'remote lesson via zoom', 'Fernstunde per Zoom']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حصة حضورية داخل الفصل', 'in person lesson at the center', 'Unterricht im Klassenzimmer vor Ort']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['لغينا حصة النهاردة خلاص', 'we called off todays class', 'die heutige Stunde ist abgesagt worden']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['حصة هدية من غير حساب', 'lesson offered at zero cost', 'Stunde zum Nulltarif']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Canadian/Balinese/Sundanese/Vai/Bamum/Meetei/Tibetan dates.
for (const sep of ['\u142A', '\u142B', '\u142C', '\u142D', '\u142E', '\u142F', '\u1430', '\u166D', '\u166F', '\u1670', '\u1401', '\u1B61', '\u1B62', '\u1CC8', '\u1CC9', '\uA60C', '\uA6F0', '\uA6F1', '\uABEA', '\uABEC', '\uAAD8', '\uAAD9', '\uAADA', '\uAADB', '\uAADC', '\uAADD', '\u0FD5', '\u0FD6', '\u0FD7', '\u0FD8', '\u0FDB', '\u0FDC']) {
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${sep.codePointAt(0)!.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${sep.codePointAt(0)!.toString(16)}`);
}
eq(normalizeDateToISO('21\u142A13\u142A2026'), '', 'date Canadian invalid month stays invalid');
eq(normalizeDateToISO('31\u1CC802\u1CC82026'), '', 'date Sundanese invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل ستة وخمسين يوم', '2027-02-15', 53.57],
  ['every fifty-six days', '2027-02-15', 53.57],
  ['alle sechsundfünfzig Tage', '2027-02-15', 53.57],
  ['كل ستة وخمسين شهر', '2031-08-21', 1.79],
  ['every fifty-six months', '2031-08-21', 1.79],
  ['alle sechsundfünfzig Monate', '2031-08-21', 1.79],
  ['كل سبعة وخمسين يوم', '2027-02-16', 52.63],
  ['every fifty-seven days', '2027-02-16', 52.63],
  ['alle siebenundfünfzig Tage', '2027-02-16', 52.63],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل دروس المجموعات', 'group lesson income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف التنقل اليومي', 'transport expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['enter your instapay address here', 'instapay adresse hier eintragen', 'اسم مستخدم انستاباي هنا']) {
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
for (const hw of ['كملت حل الواجب كله', 'finished all the homework', 'Hausaufgaben restlos erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['الواجب لسه ناقص ما كملش', 'homework not done yet', 'Hausaufgaben noch nicht erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R70 phrases still classify (no regression).
eq(normalizeRecordedToken('استلمت تمن الحصة كامل'), 'paid', 'neighbor R70 paid');
eq(normalizeRecordedToken('حصة لايف على جوجل ميت'), 'online', 'neighbor R70 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل خمسة وخمسين يوم'), '2027-02-14', 'neighbor R70 frequency');

console.log(`review23Round71LessonsMoney: ${n} assertions passed`);
