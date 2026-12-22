/** Review23 round79 LESSONS/MONEY.
 * Fresh beyond R78: استلمت تمن الحصة كله/مبلغ الدرس وصل بالكامل/
 * received the whole lesson price/the lesson amount arrived in
 * full/gesamten Stundenpreis erhalten/Stundenbetrag ist
 * vollständig angekommen re-billed, لسه مبلغ الدرس ما وصلش/
 * lesson amount still has not arrived/Stundenbetrag noch nicht
 * angekommen owing (the lesson amount has not arrived yet already
 * read), دفع عشر تمن الحصة بس/paid a tenth of the lesson price/
 * nur ein Zehntel des Stundenpreises bezahlt partial, حضر من
 * بداية الحصة/attended from the beginning of the lesson/war von
 * Stundenbeginn an dabei attendance, غاب عن درس النهاردة تماما/
 * was completely absent from todays lesson/fehlte heute im
 * Unterricht komplett absent, درس لايف عبر جوجل كلاس روم/live
 * lesson via google classroom/Live-Stunde über Google Classroom
 * platform, حضوري في مقر المركز التعليمي/in person at the
 * learning center premises/Präsenz im Lernzentrum offline,
 * اتحذف من الجدول/was deleted from the schedule/wurde aus dem
 * Plan gelöscht status, منحة كاملة مجانا/full free scholarship/
 * volles kostenloses Stipendium exempt, Arabic-end-of-text/
 * Syriac-abbreviation/Arabic-extended/presentation-form/
 * interlinear-annotation separators + Kaktovik digits dates
 * unparseable (U+061D/U+070F/U+0897/U+08E1/U+FE19/U+FFF9/U+FFFA/
 * U+1D2C0-1D2D3; U+0859-085B/U+180A/U+2057/U+2E2F/U+FE56/
 * U+FE5F-62/U+FFFB already parsed), كل سبعين شهر/تسعة وستين
 * يوم/خمس سنين وست شهور frequencies advancing monthly, finance
 * categories (دخل إعلانات القناة/channel advertising income
 * income, مصاريف اشتراكات البرامج/software subscription expenses
 * expense) signing 0, orange-cash-number placeholders reaching
 * parents (enter your orange cash number here/اكتب رقم أورانج
 * كاش هنا already suppressed by the generic instruction rule),
 * homework أكملت تمارين الواجب كلها/finished the homework
 * exercises completely/alle Hausaufgabenübungen abgeschlossen +
 * ما أكملتش تمارين الواجب/did not complete the homework
 * exercises/die Hausaufgabenübungen nicht abgeschlossen.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round79LessonsMoney20261221.test.ts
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
for (const s of ['استلمت تمن الحصة كله', 'مبلغ الدرس وصل بالكامل', 'received the whole lesson price', 'the lesson amount arrived in full', 'gesamten Stundenpreis erhalten', 'Stundenbetrag ist vollständig angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الدرس ما وصلش', 'lesson amount still has not arrived', 'Stundenbetrag noch nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع عشر تمن الحصة بس', 'paid a tenth of the lesson price', 'nur ein Zehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر من بداية الحصة', 'attended from the beginning of the lesson', 'war von Stundenbeginn an dabei']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غاب عن درس النهاردة تماما', 'was completely absent from todays lesson', 'fehlte heute im Unterricht komplett']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر جوجل كلاس روم', 'live lesson via google classroom', 'Live-Stunde über Google Classroom']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حضوري في مقر المركز التعليمي', 'in person at the learning center premises', 'Präsenz im Lernzentrum']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحذف من الجدول', 'was deleted from the schedule', 'wurde aus dem Plan gelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['منحة كاملة مجانا', 'full free scholarship', 'volles kostenloses Stipendium']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Arabic/Syriac/extended/presentation/interlinear separators
// + Kaktovik digits.
for (const c of [0x061D, 0x070F, 0x0897, 0x08E1, 0xFE19, 0xFFF9, 0xFFFA]) {
  const sep = String.fromCodePoint(c);
  const d = `21${sep}12${sep}2026`;
  eq(normalizeDateToISO(d), '2026-12-21', `date U+${c.toString(16)}`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label U+${c.toString(16)}`);
}
const kak = (s: string) => [...s].map((ch) => String.fromCodePoint(0x1D2C0 + Number(ch))).join('');
eq(normalizeDateToISO(`${kak('21')}/${kak('12')}/${kak('2026')}`), '2026-12-21', 'date Kaktovik digits');
eq(extractLessonLabelIsoDate(`حصة ${kak('21')}/${kak('12')}/${kak('2026')}`), '2026-12-21', 'label Kaktovik digits');
eq(normalizeDateToISO(`21\u061D13\u061D2026`), '', 'date Arabic-end invalid month stays invalid');
eq(normalizeDateToISO(`${kak('31')}/${kak('02')}/${kak('2026')}`), '', 'date Kaktovik invalid day stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل سبعين شهر', '2032-10-21', 1.43],
  ['every seventy months', '2032-10-21', 1.43],
  ['alle siebzig Monate', '2032-10-21', 1.43],
  ['كل تسعة وستين يوم', '2027-02-28', 43.48],
  ['every sixty-nine days', '2027-02-28', 43.48],
  ['alle neunundsechzig Tage', '2027-02-28', 43.48],
  ['كل خمس سنين وست شهور', '2032-06-21', 1.52],
  ['every five years and six months', '2032-06-21', 1.52],
  ['alle fünf Jahre und sechs Monate', '2032-06-21', 1.52],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل إعلانات القناة', 'channel advertising income', 'Einnahmen aus Kanalwerbung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف اشتراكات البرامج', 'software subscription expenses', 'Ausgaben für Softwareabos'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your orange cash number here', 'write your orange cash number here', 'add your orange cash number please', 'orange cash nummer hier eintragen', 'سجل رقم أورانج كاش هنا', 'ضيف رقم أورانج كاش لو سمحت', 'orange cash number goes here']) {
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
for (const hw of ['أكملت تمارين الواجب كلها', 'finished the homework exercises completely', 'alle Hausaufgabenübungen abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أكملتش تمارين الواجب', 'did not complete the homework exercises', 'die Hausaufgabenübungen nicht abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R78/R77 phrases + already-parsed separators.
eq(normalizeRecordedToken('قبضت مبلغ الحصة كاملا'), 'paid', 'neighbor R78 paid');
eq(normalizeRecordedToken('درس مباشر عبر ويبيكس'), 'online', 'neighbor R78 online');
eq(normalizeRecordedToken('استلمت مبلغ الحصة بالكامل'), 'paid', 'neighbor R77 paid');
eq(normalizeRecordedToken('the lesson amount has not arrived yet'), 'not_paid', 'neighbor already-owing');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تسعة وستين شهر'), '2032-09-21', 'neighbor R78 frequency');
for (const c of [0x0859, 0x085A, 0x085B, 0x180A, 0x2057, 0x2E2F, 0xFE56, 0xFE5F, 0xFE60, 0xFE61, 0xFE62, 0xFFFB]) {
  const sep = String.fromCodePoint(c);
  eq(normalizeDateToISO(`21${sep}12${sep}2026`), '2026-12-21', `neighbor date U+${c.toString(16)}`);
}
eq(buildPaymentMethodLines({ instaPayId: 'enter your orange cash number here', phone: '01001234567' } as any).length, 1, 'neighbor orange placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم أورانج كاش هنا', phone: '01001234567' } as any).length, 1, 'neighbor Arabic orange placeholder suppressed');

console.log(`review23Round79LessonsMoney: ${n} assertions passed`);
