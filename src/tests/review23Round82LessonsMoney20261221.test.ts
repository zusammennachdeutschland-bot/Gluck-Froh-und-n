/** Review23 round82 LESSONS/MONEY.
 * Fresh beyond R81: قبضت مبلغ الدرس كله/received the whole
 * lesson amount/gesamten Unterrichtsbetrag einkassiert,
 * تمن الدرس وصلني كامل/lesson price came to me in full/
 * Unterrichtspreis ist vollständig angekommen re-billed,
 * لسه تمن الدرس ما وصلنيش/lesson price has still not come
 * to me/Unterrichtspreis noch nicht bei mir angekommen
 * owing, دفع تلاتاشر تمن الحصة بس/paid a thirteenth of the
 * lesson price/nur ein Dreizehntel des Stundenpreises
 * bezahlt partial, كان متابع الدرس من أوله/followed the
 * lesson from the very beginning/hat den Unterricht von
 * Anfang an verfolgt present, غاب عن درس النهاردة خالص/was
 * absent from todays lesson entirely/war heute überhaupt
 * nicht im Unterricht absent (ما حضرش درس النهاردة خالص
 * already read absent — neighbour), حصة لايف عبر تيليجرام/
 * live lesson via telegram/Live-Stunde über Telegram
 * platform, وجاهية في مقر المدرسة الخاصة/in person at the
 * private school premises/Präsenz in der Privatschule
 * offline, اتحذفت من الجدول الزمني/was deleted from the
 * timetable/aus dem Zeitplan gelöscht cancelled, كورس مجاني
 * بالكامل/completely free course/komplett kostenloser Kurs
 * exempt, fresh digit systems dates unparseable (Hanifi
 * Rohingya U+10D30, Adlam U+1E950, Mro U+16A60, Tangsa
 * U+16AC0, Pahawh Hmong U+16B50, Medefaidrin U+16E80,
 * Nyiakeng U+1E140, Wancho U+1E2F0, Cham U+AA50, Balinese
 * U+1B50, Sundanese U+1BB0, Limbu U+1946, New Tai Lue
 * U+19D0, Mathematical bold/double-struck/sans/sans-bold/
 * monospace U+1D7CE/U+1D7D8/U+1D7E2/U+1D7EC/U+1D7F6;
 * Garay U+10D40, Yezidi U+10E80 and Arabic Mathematical
 * U+1EEF0 have no digits, Indic Siyaq U+1EC70 / Ottoman
 * Siyaq U+1ECB0 and Mende Kikakui U+1E8C7 (1-9, no zero)
 * are non-positional — not date digits; Lepcha U+1C40
 * already parsed — neighbour), كل تلاتة وسبعين شهر/اتنين
 * وسبعين يوم/تمان سنين وست شهور frequencies advancing
 * monthly, finance categories (دخل بيع الدورات المسجلة/
 * recorded course sales revenue income, مصاريف إعلانات
 * ممولة/sponsored advertising expenses expense) signing 0,
 * fawry-number placeholders reaching parents (enter your
 * fawry number here/اكتب رقم فوري هنا already suppressed
 * by the generic instruction rule), homework استكملت
 * تمارين الواجب كلها/completed all the homework exercises
 * in full/alle Hausaufgabenübungen vollständig
 * abgeschlossen + ما استكملتش تمارين الواجب/did not
 * complete the homework exercises in full/die
 * Hausaufgabenübungen nicht vollständig abgeschlossen
 * (أكملت تمارين الواجب كلها already read — neighbour).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round82LessonsMoney20261221.test.ts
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
for (const s of ['قبضت مبلغ الدرس كله', 'received the whole lesson amount', 'gesamten Unterrichtsbetrag einkassiert', 'تمن الدرس وصلني كامل', 'lesson price came to me in full', 'Unterrichtspreis ist vollständig angekommen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الدرس ما وصلنيش', 'lesson price has still not come to me', 'Unterrichtspreis noch nicht bei mir angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع تلاتاشر تمن الحصة بس', 'paid a thirteenth of the lesson price', 'nur ein Dreizehntel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان متابع الدرس من أوله', 'followed the lesson from the very beginning', 'hat den Unterricht von Anfang an verfolgt']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['غاب عن درس النهاردة خالص', 'was absent from todays lesson entirely', 'war heute überhaupt nicht im Unterricht']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة لايف عبر تيليجرام', 'live lesson via telegram', 'Live-Stunde über Telegram']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر المدرسة الخاصة', 'in person at the private school premises', 'Präsenz in der Privatschule']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتحذفت من الجدول الزمني', 'was deleted from the timetable', 'aus dem Zeitplan gelöscht']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['كورس مجاني بالكامل', 'completely free course', 'komplett kostenloser Kurs']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Fresh digit systems.
const DIGIT_BASES: Array<[string, number]> = [
  ['Hanifi Rohingya', 0x10D30], ['Adlam', 0x1E950],
  ['Mro', 0x16A60], ['Tangsa', 0x16AC0], ['Pahawh Hmong', 0x16B50],
  ['Medefaidrin', 0x16E80], ['Nyiakeng', 0x1E140], ['Wancho', 0x1E2F0],
  ['Cham', 0xAA50], ['Balinese', 0x1B50], ['Sundanese', 0x1BB0],
  ['Limbu', 0x1946], ['New Tai Lue', 0x19D0],
  ['Mathematical bold', 0x1D7CE], ['Mathematical double-struck', 0x1D7D8],
  ['Mathematical sans', 0x1D7E2], ['Mathematical sans bold', 0x1D7EC],
  ['Mathematical monospace', 0x1D7F6],
];
for (const [name, base] of DIGIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch))).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2026')}`;
  eq(normalizeDateToISO(d), '2026-12-21', `date ${name} digits`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${name} digits`);
}
const hanifi = (s: string) => [...s].map((ch) => String.fromCodePoint(0x10D30 + Number(ch))).join('');
eq(normalizeDateToISO(`${hanifi('31')}/${hanifi('02')}/${hanifi('2026')}`), '', 'date Hanifi invalid day stays invalid');
eq(normalizeDateToISO(`${hanifi('21')}/${hanifi('13')}/${hanifi('2026')}`), '', 'date Hanifi invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل تلاتة وسبعين شهر', '2033-01-21', 1.37],
  ['every seventy-three months', '2033-01-21', 1.37],
  ['alle dreiundsiebzig Monate', '2033-01-21', 1.37],
  ['كل اتنين وسبعين يوم', '2027-03-03', 41.67],
  ['every seventy-two days', '2027-03-03', 41.67],
  ['alle zweiundsiebzig Tage', '2027-03-03', 41.67],
  ['كل تمان سنين وست شهور', '2035-06-21', 0.98],
  ['every eight years and six months', '2035-06-21', 0.98],
  ['alle acht Jahre und sechs Monate', '2035-06-21', 0.98],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل بيع الدورات المسجلة', 'recorded course sales revenue', 'Einnahmen aus aufgezeichneten Kursen'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف إعلانات ممولة', 'sponsored advertising expenses', 'Ausgaben für gesponserte Werbung'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your fawry number here', 'write your fawry number here', 'add your fawry number please', 'fawry nummer hier eintragen', 'سجل رقم فوري هنا', 'ضيف رقم فوري لو سمحت', 'fawry number goes here']) {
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
for (const hw of ['استكملت تمارين الواجب كلها', 'completed all the homework exercises in full', 'alle Hausaufgabenübungen vollständig abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما استكملتش تمارين الواجب', 'did not complete the homework exercises in full', 'die Hausaufgabenübungen nicht vollständig abgeschlossen']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R81/R80 phrases + already-working forms.
eq(normalizeRecordedToken('ما حضرش درس النهاردة خالص'), 'absent', 'neighbor already-absent');
eq(normalizeRecordedToken('استلمت مبلغ الدرس كله'), 'paid', 'neighbor R81 paid');
eq(normalizeRecordedToken('حضر الدرس من أوله'), 'present', 'neighbor R81 present');
eq(normalizeRecordedToken('درس أونلاين عبر ديسكورد'), 'online', 'neighbor R81 online');
eq(normalizeRecordedToken('قبضت تمن الدرس كله'), 'paid', 'neighbor R80 paid');
eq(normalizeRecordedToken('حصة أونلاين عبر سلاك'), 'online', 'neighbor R80 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل اتنين وسبعين شهر'), '2032-12-21', 'neighbor R81 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل واحد وسبعين شهر'), '2032-11-21', 'neighbor R80 frequency');
const lepcha = (s: string) => [...s].map((ch) => String.fromCodePoint(0x1C40 + Number(ch))).join('');
eq(normalizeDateToISO(`${lepcha('21')}/${lepcha('12')}/${lepcha('2026')}`), '2026-12-21', 'neighbor R81 Lepcha digits');
const osmanya = (s: string) => [...s].map((ch) => String.fromCodePoint(0x104A0 + Number(ch))).join('');
eq(normalizeDateToISO(`${osmanya('21')}/${osmanya('12')}/${osmanya('2026')}`), '2026-12-21', 'neighbor R80 Osmanya digits');
eq(buildPaymentMethodLines({ instaPayId: 'enter your fawry number here', phone: '01001234567' } as any).length, 1, 'neighbor fawry placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم فوري هنا', phone: '01001234567' } as any).length, 1, 'neighbor Arabic fawry placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your we pay number here', phone: '01001234567' } as any).length, 1, 'neighbor R81 we pay placeholder suppressed');
eq(cardHw('أكملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor already-homework');
eq(cardHw('أتممت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R81 homework');
eq(cardHw('أنهيت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R80 homework');
eq(getSignedTransactionAmount({ type: 'دخل بيع الكتب الإلكترونية', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R81 finance');

console.log(`review23Round82LessonsMoney: ${n} assertions passed`);
