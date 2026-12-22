/** Review23 round78 LESSONS/MONEY.
 * Fresh beyond R77: قبضت مبلغ الحصة كاملا/تمن الدرس وصل كله/
 * received the lesson fee in full/the lesson price arrived in
 * full/Stundenbetrag vollständig kassiert/Stundenpreis komplett
 * angekommen re-billed, لسه تمن الدرس ما وصلش/the lesson price
 * has not arrived yet/Stundenpreis noch nicht angekommen owing,
 * دفع تسع تمن الحصة بس/paid a ninth of the lesson price/nur ein
 * Neuntel des Stundenpreises bezahlt partial, حاضر من أول الحصة/
 * was present from the start of the lesson/war ab Stundenbeginn
 * anwesend attendance (+ ما حضرش حصة النهاردة خالص/hat die
 * heutige Stunde überhaupt nicht besucht absent; كان حاضر من أول
 * الحصة/did not attend todays lesson at all already read),
 * درس مباشر عبر ويبيكس/live lesson via webex/Live-Stunde über
 * Webex platform (+ وجاهي في مقر المدرسة/in person at the school
 * premises/Präsenz in der Schule offline), اتشال من الجدول/was
 * removed from the schedule/wurde aus dem Plan entfernt status,
 * منحة مجانية بالكامل/fully free scholarship/vollständig
 * kostenloses Stipendium exempt, Arabic-format/Arabic-extended/
 * Mongolian-format/presentation-form/interlinear/shorthand-format/
 * musical-format/tag-char numeric dates unparseable (incl.
 * U+0600-0605/U+0890-0891/U+08E2/U+180F/U+FE18/U+FFFB/
 * U+1BCA0-1BCA3/U+1D173-1D17A/U+E0001/U+E0020-E007F;
 * U+200D/U+206A-206F/U+FE4F already parsed), كل تسعة وستين شهر/
 * تمانية وستين يوم/أربع سنين وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع الكورسات المسجلة/recorded
 * course sales income income, مصاريف صيانة الأجهزة/device
 * maintenance expenses expense) signing 0, vodafone-cash-number
 * placeholders reaching parents (enter your vodafone cash number
 * here/اكتب رقم فودافون كاش هنا already suppressed by the generic
 * instruction rule), homework أنجزت تمارين الواجب كلها/completed
 * every homework exercise/alle Hausaufgabenübungen erledigt +
 * ما أنجزتش تمارين الواجب/did not do the homework exercises/die
 * Hausaufgabenübungen nicht erledigt.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round78LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الحصة كاملا', 'تمن الدرس وصل كله', 'received the lesson fee in full', 'the lesson price arrived in full', 'Stundenbetrag vollständig kassiert', 'Stundenpreis komplett angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الدرس ما وصلش', 'the lesson price has not arrived yet', 'Stundenpreis noch nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تسع تمن الحصة بس', 'paid a ninth of the lesson price', 'nur ein Neuntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حاضر من أول الحصة', 'was present from the start of the lesson', 'war ab Stundenbeginn anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما حضرش حصة النهاردة خالص', 'hat die heutige Stunde überhaupt nicht besucht']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس مباشر عبر ويبيكس', 'live lesson via webex', 'Live-Stunde über Webex']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهي في مقر المدرسة', 'in person at the school premises', 'Präsenz in der Schule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشال من الجدول', 'was removed from the schedule', 'wurde aus dem Plan entfernt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['منحة مجانية بالكامل', 'fully free scholarship', 'vollständig kostenloses Stipendium']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Arabic-format/extended/Mongolian/presentation/interlinear/
// shorthand/musical/tag-char dates.
const sepRanges: [number, number][] = [
  [0x0600, 0x0605], [0x0890, 0x0891], [0x08E2, 0x08E2], [0x180F, 0x180F],
  [0xFE18, 0xFE18], [0xFFFB, 0xFFFB], [0x1BCA0, 0x1BCA3],
  [0x1D173, 0x1D17A], [0xE0001, 0xE0001], [0xE0020, 0xE007F],
];
for (const [lo, hi] of sepRanges) for (let c = lo; c <= hi; c++) {
  const sep = String.fromCodePoint(c);
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${c.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${c.toString(16)}`);
}
eq(normalizeDateToISO('21\u060013\u06002026'), '', 'date Arabic-format invalid month stays invalid');
eq(normalizeDateToISO('31\u{1D173}02\u{1D173}2026'), '', 'date musical-format invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تسعة وستين شهر', '2032-09-21', 1.45],
  ['every sixty-nine months', '2032-09-21', 1.45],
  ['alle neunundsechzig Monate', '2032-09-21', 1.45],
  ['كل تمانية وستين يوم', '2027-02-27', 44.12],
  ['every sixty-eight days', '2027-02-27', 44.12],
  ['alle achtundsechzig Tage', '2027-02-27', 44.12],
  ['كل أربع سنين وست شهور', '2031-06-21', 1.85],
  ['every four years and six months', '2031-06-21', 1.85],
  ['alle vier Jahre und sechs Monate', '2031-06-21', 1.85],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الكورسات المسجلة', 'recorded course sales income'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف صيانة الأجهزة', 'device maintenance expenses'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your vodafone cash number here', 'write your vodafone cash number here', 'add your vodafone cash number please', 'vodafone cash nummer hier eintragen', 'سجل رقم فودافون كاش هنا', 'ضيف رقم فودافون كاش لو سمحت', 'vodafone cash number goes here']) {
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
for (const hw of ['أنجزت تمارين الواجب كلها', 'completed every homework exercise', 'alle Hausaufgabenübungen erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أنجزتش تمارين الواجب', 'did not do the homework exercises', 'die Hausaufgabenübungen nicht erledigt']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R77/R76 phrases + already-parsed separators.
eq(normalizeRecordedToken('استلمت مبلغ الحصة بالكامل'), 'paid', 'neighbor R77 paid');
eq(normalizeRecordedToken('حصة لايف على مايكروسوفت تيمز'), 'online', 'neighbor R77 online');
eq(normalizeRecordedToken('كان حاضر من أول الحصة'), 'present', 'neighbor already-present');
eq(normalizeRecordedToken('وصلني مبلغ الحصة كله'), 'paid', 'neighbor R76 paid');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تمانية وستين شهر'), '2032-08-21', 'neighbor R77 frequency');
eq(normalizeDateToISO('21\u200D12\u200D2026'), '2026-12-21', 'neighbor ZWJ date');
eq(normalizeDateToISO('21\u206A12\u206A2026'), '2026-12-21', 'neighbor deprecated-format date');
eq(normalizeDateToISO('21\uFE4F12\uFE4F2026'), '2026-12-21', 'neighbor wavy-low-line date');
eq(normalizeDateToISO('21\u00A012\u00A02026'), '2026-12-21', 'neighbor R77 NBSP date');

console.log(`review23Round78LessonsMoney: ${n} assertions passed`);
