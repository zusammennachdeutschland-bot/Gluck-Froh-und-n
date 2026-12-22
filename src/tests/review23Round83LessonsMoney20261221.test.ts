/** Review23 round83 LESSONS/MONEY.
 * Fresh beyond R82: استلمت مبلغ الحصة كاملا/received the full
 * lesson amount/Unterrichtsbetrag vollständig erhalten,
 * فلوس الدرس وصلت كلها/all the lesson money has arrived/das
 * ganze Unterrichtsgeld ist angekommen re-billed (received the
 * lesson amount in full already read paid — neighbour),
 * لسه فلوس الدرس ما وصلتش/the lesson money still has not
 * arrived/Unterrichtsgeld noch nicht angekommen owing, دفع
 * أربعتاشر تمن الحصة بس/paid a fourteenth of the lesson
 * price/nur ein Vierzehntel des Stundenpreises bezahlt
 * partial, حضر الدرس من بدايته/attended the lesson from its
 * beginning/war von Beginn des Unterrichts an dabei present,
 * اختفى من درس النهاردة خالص/vanished from todays lesson
 * entirely/ist heute komplett aus dem Unterricht verschwunden
 * absent (disappeared from todays lesson completely already
 * read absent — neighbour), درس لايف عبر واتساب/live lesson
 * via whatsapp/Live-Stunde über WhatsApp platform, حضوري في
 * مقر الأكاديمية الخاصة/in person at the private academy
 * premises/Präsenz in der Privatakademie offline, اتشال من
 * الجدول الزمني/was struck off the timetable/aus dem
 * Zeitplan herausgenommen cancelled (was taken off the
 * timetable/aus dem Zeitplan entfernt already read —
 * neighbours), برنامج مجاني بالكامل/completely free
 * program/komplett kostenloses Programm exempt, remaining
 * digit systems dates unparseable (Coptic epact digits
 * U+102E1-102E9 = 1-9, Circled U+2460-2468 + zero U+24EA,
 * Parenthesized U+2474-247C, Digit full stop U+2488-2490,
 * Dingbat negative circled U+2776-277E + negative circled
 * zero U+24FF, Dingbat circled sans U+2780-2788, Dingbat
 * negative sans U+278A-2792, Double circled U+24F5-24FD,
 * Superscript U+2070/U+00B9/U+00B2/U+00B3/U+2074-2079,
 * Subscript U+2080-2089; 1-9-only sets carry no zero, so
 * their probe date is 21/12/2111; Greek acrophonic and Roman
 * numerals U+2160 are non-positional — not date digits,
 * Roman months already read), كل أربعة وسبعين شهر/تلاتة
 * وسبعين يوم/تسع سنين وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع المحاضرات المسجلة/
 * recorded lecture sales income income, مصاريف طباعة
 * الشهادات/certificate printing expenses expense) signing
 * 0, aman-number placeholders reaching parents (enter your
 * aman number here/اكتب رقم أمان هنا already suppressed by
 * the generic instruction rule), homework أتممت حل تمارين
 * الواجب كلها/completed solving all the homework exercises/
 * alle Hausaufgabenübungen vollständig gelöst + ما أتممتش
 * حل تمارين الواجب/did not complete solving the homework
 * exercises/die Hausaufgabenübungen nicht vollständig gelöst
 * (أنجزت تمارين الواجب كلها already read — neighbour).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round83LessonsMoney20261221.test.ts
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
for (const s of ['استلمت مبلغ الحصة كاملا', 'received the full lesson amount', 'Unterrichtsbetrag vollständig erhalten', 'فلوس الدرس وصلت كلها', 'all the lesson money has arrived', 'das ganze Unterrichtsgeld ist angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه فلوس الدرس ما وصلتش', 'the lesson money still has not arrived', 'Unterrichtsgeld noch nicht angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع أربعتاشر تمن الحصة بس', 'paid a fourteenth of the lesson price', 'nur ein Vierzehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['حضر الدرس من بدايته', 'attended the lesson from its beginning', 'war von Beginn des Unterrichts an dabei']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['اختفى من درس النهاردة خالص', 'vanished from todays lesson entirely', 'ist heute komplett aus dem Unterricht verschwunden']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['درس لايف عبر واتساب', 'live lesson via whatsapp', 'Live-Stunde über WhatsApp']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['حضوري في مقر الأكاديمية الخاصة', 'in person at the private academy premises', 'Präsenz in der Privatakademie']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتشال من الجدول الزمني', 'was struck off the timetable', 'aus dem Zeitplan herausgenommen']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['برنامج مجاني بالكامل', 'completely free program', 'komplett kostenloses Programm']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Remaining digit systems.
const DIGIT_SETS: Array<[string, (d: number) => number, string, string]> = [
  ['Coptic epact', (d) => 0x102E0 + d, '21/12/2111', '2111-12-21'],
  ['Circled', (d) => (d === 0 ? 0x24EA : 0x2460 + d - 1), '21/12/2026', '2026-12-21'],
  ['Parenthesized', (d) => 0x2474 + d - 1, '21/12/2111', '2111-12-21'],
  ['Digit full stop', (d) => 0x2488 + d - 1, '21/12/2111', '2111-12-21'],
  ['Dingbat negative circled', (d) => (d === 0 ? 0x24FF : 0x2776 + d - 1), '21/12/2026', '2026-12-21'],
  ['Dingbat circled sans', (d) => 0x2780 + d - 1, '21/12/2111', '2111-12-21'],
  ['Dingbat negative sans', (d) => 0x278A + d - 1, '21/12/2111', '2111-12-21'],
  ['Double circled', (d) => 0x24F5 + d - 1, '21/12/2111', '2111-12-21'],
  ['Superscript', (d) => (d === 0 ? 0x2070 : d === 1 ? 0x00B9 : d === 2 ? 0x00B2 : d === 3 ? 0x00B3 : 0x2070 + d), '21/12/2026', '2026-12-21'],
  ['Subscript', (d) => 0x2080 + d, '21/12/2026', '2026-12-21'],
];
for (const [name, cp, plain, iso] of DIGIT_SETS) {
  const d = [...plain].map((ch) => (ch === '/' ? ch : String.fromCodePoint(cp(Number(ch))))).join('');
  eq(normalizeDateToISO(d), iso, `date ${name} digits`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), iso, `label ${name} digits`);
}
const circled = (s: string) => [...s].map((ch) => String.fromCodePoint(Number(ch) === 0 ? 0x24EA : 0x2460 + Number(ch) - 1)).join('');
eq(normalizeDateToISO(`${circled('31')}/${circled('02')}/${circled('2026')}`), '', 'date Circled invalid day stays invalid');
eq(normalizeDateToISO(`${circled('21')}/${circled('13')}/${circled('2026')}`), '', 'date Circled invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل أربعة وسبعين شهر', '2033-02-21', 1.35],
  ['every seventy-four months', '2033-02-21', 1.35],
  ['alle vierundsiebzig Monate', '2033-02-21', 1.35],
  ['كل تلاتة وسبعين يوم', '2027-03-04', 41.1],
  ['every seventy-three days', '2027-03-04', 41.1],
  ['alle dreiundsiebzig Tage', '2027-03-04', 41.1],
  ['كل تسع سنين وست شهور', '2036-06-21', 0.88],
  ['every nine years and six months', '2036-06-21', 0.88],
  ['alle neun Jahre und sechs Monate', '2036-06-21', 0.88],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع المحاضرات المسجلة', 'recorded lecture sales income', 'Einnahmen aus aufgezeichneten Vorlesungen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف طباعة الشهادات', 'certificate printing expenses', 'Ausgaben für Zertifikatsdruck'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your aman number here', 'write your aman number here', 'add your aman number please', 'aman nummer hier eintragen', 'سجل رقم أمان هنا', 'ضيف رقم أمان لو سمحت', 'aman number goes here']) {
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
for (const hw of ['أتممت حل تمارين الواجب كلها', 'completed solving all the homework exercises', 'alle Hausaufgabenübungen vollständig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أتممتش حل تمارين الواجب', 'did not complete solving the homework exercises', 'die Hausaufgabenübungen nicht vollständig gelöst']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R82/R81 phrases + already-working forms.
eq(normalizeRecordedToken('received the lesson amount in full'), 'paid', 'neighbor already-paid');
eq(normalizeRecordedToken('disappeared from todays lesson completely'), 'absent', 'neighbor already-absent');
eq(normalizeRecordedToken('was taken off the timetable'), 'cancelled', 'neighbor already-cancelled');
eq(normalizeRecordedToken('قبضت مبلغ الدرس كله'), 'paid', 'neighbor R82 paid');
eq(normalizeRecordedToken('حصة لايف عبر تيليجرام'), 'online', 'neighbor R82 online');
eq(normalizeRecordedToken('استلمت مبلغ الدرس كله'), 'paid', 'neighbor R81 paid');
eq(normalizeRecordedToken('درس أونلاين عبر ديسكورد'), 'online', 'neighbor R81 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل تلاتة وسبعين شهر'), '2033-01-21', 'neighbor R82 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وسبعين شهر'), '2032-12-21', 'neighbor R81 frequency');
const hanifi = (s: string) => [...s].map((ch) => String.fromCodePoint(0x10D30 + Number(ch))).join('');
eq(normalizeDateToISO(`${hanifi('21')}/${hanifi('12')}/${hanifi('2026')}`), '2026-12-21', 'neighbor R82 Hanifi digits');
const lepcha = (s: string) => [...s].map((ch) => String.fromCodePoint(0x1C40 + Number(ch))).join('');
eq(normalizeDateToISO(`${lepcha('21')}/${lepcha('12')}/${lepcha('2026')}`), '2026-12-21', 'neighbor R81 Lepcha digits');
eq(buildPaymentMethodLines({ instaPayId: 'enter your aman number here', phone: '01001234567' } as any).length, 1, 'neighbor aman placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم أمان هنا', phone: '01001234567' } as any).length, 1, 'neighbor Arabic aman placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your fawry number here', phone: '01001234567' } as any).length, 1, 'neighbor R82 fawry placeholder suppressed');
eq(cardHw('أنجزت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor already-homework');
eq(cardHw('استكملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R82 homework');
eq(cardHw('أتممت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R81 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الدورات المسجلة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R82 finance');

console.log(`review23Round83LessonsMoney: ${n} assertions passed`);
