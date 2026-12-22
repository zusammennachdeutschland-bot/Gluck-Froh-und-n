/** Review23 round81 LESSONS/MONEY.
 * Fresh beyond R80: استلمت مبلغ الدرس كله/received the entire
 * lesson amount/the lesson price reached me in full/gesamten
 * Unterrichtsbetrag erhalten/Unterrichtspreis ist vollständig
 * bei mir eingetroffen re-billed (تمن الحصة وصلني كامل already
 * read paid — neighbour), لسه مبلغ الحصة ما وصلنيش/lesson
 * amount still has not reached me/Unterrichtsbetrag noch nicht
 * bei mir eingetroffen owing, دفع اتناشر تمن الحصة بس/paid a
 * twelfth of the lesson price/nur ein Zwölftel des
 * Stundenpreises bezahlt partial, حضر الدرس من أوله/attended
 * the lesson from the start/war von Anfang des Unterrichts an
 * dabei attendance, اختفى من درس النهاردة تماما/completely
 * disappeared from todays lesson/ist heute aus dem Unterricht
 * komplett verschwunden absent, درس أونلاين عبر ديسكورد/online
 * lesson via discord/Online-Stunde über Discord platform,
 * حضوري في مقر المعهد التعليمي offline (in person at the
 * institute premises/Präsenz im Institut already read —
 * neighbours), اتشالت من الجدول الزمني cancelled already read
 * in Arabic but was removed from the timetable/aus dem
 * Zeitplan gestrichen unknown, دراسة مجانية بالكامل/
 * completely free studies/komplett kostenloses Studium exempt,
 * fresh digit systems dates unparseable (Lepcha U+1C40, Ol
 * Chiki U+1C50, Vai U+A620, Saurashtra U+A8D0, Kayah Li
 * U+A900, Javanese U+A9D0, Myanmar Tai Laing U+A9F0, Tai Tham
 * hora U+1A80 + tham U+1A90, Meetei Mayek U+ABF0, U+1E4F0 is
 * Nag Mundari not Tai Yo, Segmented U+1FBF0; Fullwidth
 * U+FF10 already parsed — neighbour), كل اتنين وسبعين شهر/
 * واحد وسبعين يوم/سبع سنين وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع الكتب الإلكترونية/
 * ebook sales income income, مصاريف استضافة الموقع/website
 * hosting expenses expense) signing 0, we-pay-number
 * placeholders reaching parents (enter your we pay number
 * here/اكتب رقم وي باي هنا already suppressed by the generic
 * instruction rule), homework أتممت تمارين الواجب كلها/
 * completed all homework exercises fully/alle
 * Hausaufgabenübungen vollendet + ما أتممتش تمارين الواجب/did
 * not complete all the homework exercises/die
 * Hausaufgabenübungen nicht vollendet (خلصت تمارين الواجب
 * كلها/completed all the homework exercises already read —
 * neighbours).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round81LessonsMoney20261221.test.ts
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
for (const s of ['استلمت مبلغ الدرس كله', 'received the entire lesson amount', 'the lesson price reached me in full', 'gesamten Unterrichtsbetrag erhalten', 'Unterrichtspreis ist vollständig bei mir eingetroffen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه مبلغ الحصة ما وصلنيش', 'lesson amount still has not reached me', 'Unterrichtsbetrag noch nicht bei mir eingetroffen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع اتناشر تمن الحصة بس', 'paid a twelfth of the lesson price', 'nur ein Zwölftel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر الدرس من أوله', 'attended the lesson from the start', 'war von Anfang des Unterrichts an dabei']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['اختفى من درس النهاردة تماما', 'completely disappeared from todays lesson', 'ist heute aus dem Unterricht komplett verschwunden']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس أونلاين عبر ديسكورد', 'online lesson via discord', 'Online-Stunde über Discord']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حضوري في مقر المعهد التعليمي', 'in person at the institute premises', 'Präsenz im Institut']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشالت من الجدول الزمني', 'was removed from the timetable', 'aus dem Zeitplan gestrichen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['دراسة مجانية بالكامل', 'completely free studies', 'komplett kostenloses Studium']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Fresh digit systems.
const DIGIT_BASES: Array<[string, number]> = [
  ['Lepcha', 0x1C40], ['Ol Chiki', 0x1C50], ['Vai', 0xA620],
  ['Saurashtra', 0xA8D0], ['Kayah Li', 0xA900], ['Javanese', 0xA9D0],
  ['Myanmar Tai Laing', 0xA9F0], ['Tai Tham hora', 0x1A80],
  ['Tai Tham tham', 0x1A90], ['Meetei Mayek', 0xABF0],
  ['Nag Mundari', 0x1E4F0], ['Segmented', 0x1FBF0],
];
for (const [name, base] of DIGIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch))).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2026')}`;
  eq(normalizeDateToISO(d), '2026-12-21', `date ${name} digits`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${name} digits`);
}
const lepcha = (s: string) => [...s].map((ch) => String.fromCodePoint(0x1C40 + Number(ch))).join('');
eq(normalizeDateToISO(`${lepcha('31')}/${lepcha('02')}/${lepcha('2026')}`), '', 'date Lepcha invalid day stays invalid');
eq(normalizeDateToISO(`${lepcha('21')}/${lepcha('13')}/${lepcha('2026')}`), '', 'date Lepcha invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل اتنين وسبعين شهر', '2032-12-21', 1.39],
  ['every seventy-two months', '2032-12-21', 1.39],
  ['alle zweiundsiebzig Monate', '2032-12-21', 1.39],
  ['كل واحد وسبعين يوم', '2027-03-02', 42.25],
  ['every seventy-one days', '2027-03-02', 42.25],
  ['alle einundsiebzig Tage', '2027-03-02', 42.25],
  ['كل سبع سنين وست شهور', '2034-06-21', 1.11],
  ['every seven years and six months', '2034-06-21', 1.11],
  ['alle sieben Jahre und sechs Monate', '2034-06-21', 1.11],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الكتب الإلكترونية', 'ebook sales income', 'Einnahmen aus E-Book-Verkäufen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف استضافة الموقع', 'website hosting expenses', 'Ausgaben für Website-Hosting'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your we pay number here', 'write your we pay number here', 'add your we pay number please', 'we pay nummer hier eintragen', 'سجل رقم وي باي هنا', 'ضيف رقم وي باي لو سمحت', 'we pay number goes here']) {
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
for (const hw of ['أتممت تمارين الواجب كلها', 'completed all homework exercises fully', 'alle Hausaufgabenübungen vollendet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتممتش تمارين الواجب', 'did not complete all the homework exercises', 'die Hausaufgabenübungen nicht vollendet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R80/R79 phrases + already-working forms.
eq(normalizeRecordedToken('تمن الحصة وصلني كامل'), 'paid', 'neighbor already-paid');
eq(normalizeRecordedToken('قبضت تمن الدرس كله'), 'paid', 'neighbor R80 paid');
eq(normalizeRecordedToken('حصة أونلاين عبر سلاك'), 'online', 'neighbor R80 online');
eq(normalizeRecordedToken('استلمت تمن الحصة كله'), 'paid', 'neighbor R79 paid');
eq(normalizeRecordedToken('درس لايف عبر جوجل كلاس روم'), 'online', 'neighbor R79 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وسبعين شهر'), '2032-11-21', 'neighbor R80 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعين شهر'), '2032-10-21', 'neighbor R79 frequency');
const fullwidth = (s: string) => [...s].map((ch) => String.fromCodePoint(0xFF10 + Number(ch))).join('');
eq(normalizeDateToISO(`${fullwidth('21')}/${fullwidth('12')}/${fullwidth('2026')}`), '2026-12-21', 'neighbor Fullwidth digits');
const osmanya = (s: string) => [...s].map((ch) => String.fromCodePoint(0x104A0 + Number(ch))).join('');
eq(normalizeDateToISO(`${osmanya('21')}/${osmanya('12')}/${osmanya('2026')}`), '2026-12-21', 'neighbor R80 Osmanya digits');
eq(buildPaymentMethodLines({ instaPayId: 'enter your we pay number here', phone: '01001234567' } as any).length, 1, 'neighbor we pay placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم وي باي هنا', phone: '01001234567' } as any).length, 1, 'neighbor Arabic we pay placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your etisalat cash number here', phone: '01001234567' } as any).length, 1, 'neighbor R80 etisalat placeholder suppressed');
eq(cardHw('خلصت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor already-homework');
eq(cardHw('أنهيت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R80 homework');
eq(cardHw('أكملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R79 homework');
eq(getSignedTransactionAmount({ type: 'دخل رعاية القناة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R80 finance');

console.log(`review23Round81LessonsMoney: ${n} assertions passed`);
