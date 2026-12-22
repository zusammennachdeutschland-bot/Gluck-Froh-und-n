/** Review23 round80 LESSONS/MONEY.
 * Fresh beyond R79: قبضت تمن الدرس كله/مبلغ الحصة وصل كامل/
 * received the full lesson fee/the lesson fee arrived in full/
 * gesamte Unterrichtsgebühr erhalten/Unterrichtsbetrag ist
 * vollständig eingetroffen re-billed, لسه تمن الحصة ما وصلنيش/
 * lesson price still has not reached me/Stundenpreis ist noch
 * nicht bei mir angekommen owing, دفع حداشر تمن الحصة بس/paid an
 * eleventh of the lesson price/nur ein Elftel des Stundenpreises
 * bezahlt partial, كان موجود من بداية الدرس/present from the
 * lesson start/war von Unterrichtsbeginn an anwesend attendance,
 * ما بانش في درس النهاردة خالص/did not show up in todays lesson
 * at all/ist heute im Unterricht gar nicht erschienen absent,
 * حصة أونلاين عبر سلاك/online lesson via slack/Online-Stunde
 * über Slack platform, وجاهية في مقر الأكاديمية/face to face at
 * the academy premises/Präsenz in der Akademie offline, اتلغت من
 * الجدول الزمني/was cancelled from the timetable/aus dem Zeitplan
 * entfernt status, تعليم مجاني بالكامل/completely free
 * education/komplett kostenloser Unterricht exempt, fresh digit
 * systems dates unparseable (Osmanya U+104A0, Brahmi U+11066,
 * Sora Sompeng U+110F0, Chakma U+11136, Sharada U+111D0, Sinhala
 * archaic U+111E1-111E9 = 1-9, Khudawadi U+112F0, Newa U+11450,
 * Tirhuta U+114D0, Modi U+11650, Takri U+116C0, Ahom U+11730,
 * Warang Citi U+118E0, Dives Akuru U+11950, Bhaiksuki U+11C50,
 * Masaram Gondi U+11D50, Gunjala Gondi U+11DA0, Kawi U+11F50;
 * Khojki/Multani/Siddham have no decimal digits in Unicode),
 * كل واحد وسبعين شهر/ست سنين وست شهور frequencies advancing
 * monthly (كل سبعين يوم already advanced — neighbour), finance
 * categories (دخل رعاية القناة/channel sponsorship income income,
 * مصاريف تسويق الكورسات/course marketing expenses expense)
 * signing 0, etisalat-cash-number placeholders reaching parents
 * (enter your etisalat cash number here/اكتب رقم اتصالات كاش هنا
 * already suppressed by the generic instruction rule), homework
 * أنهيت تمارين الواجب كلها/wrapped up all the homework
 * exercises/alle Hausaufgabenübungen beendet + ما أنهيتش تمارين
 * الواجب/did not wrap up the homework exercises/die
 * Hausaufgabenübungen nicht beendet.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round80LessonsMoney20261221.test.ts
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
for (const s of ['قبضت تمن الدرس كله', 'مبلغ الحصة وصل كامل', 'received the full lesson fee', 'the lesson fee arrived in full', 'gesamte Unterrichtsgebühr erhalten', 'Unterrichtsbetrag ist vollständig eingetroffen']) {
  eq(normalizeRecordedToken(s), 'paid', `token ${s} paid`);
  deep(payT(s), [], `payTargets ${s} settled`);
  eq(searchPaymentIsPaid({ status: s }), true, `search ${s} paid`);
}
// --- 2. Owing / partial phrases read unknown.
for (const s of ['لسه تمن الحصة ما وصلنيش', 'lesson price still has not reached me', 'the lesson fee has not reached me yet', 'Stundenpreis ist noch nicht bei mir angekommen']) {
  eq(normalizeRecordedToken(s), 'not_paid', `token ${s} not_paid`);
  eq(searchPaymentIsPaid({ status: s }), false, `search ${s} owing`);
  eq(payT(s, 0).length, 1, `payTargets ${s} still owing`);
}
for (const s of ['دفع حداشر تمن الحصة بس', 'paid an eleventh of the lesson price', 'nur ein Elftel des Stundenpreises bezahlt'])
  eq(normalizeRecordedToken(s), 'partial', `token ${s} partial`);

// --- 3. Attendance / platform / status / exempt phrases.
for (const a of ['كان موجود من بداية الدرس', 'present from the lesson start', 'war von Unterrichtsbeginn an anwesend']) {
  eq(normalizeRecordedToken(a), 'present', `token ${a} present`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'present', `att ${a} present`);
}
for (const a of ['ما بانش في درس النهاردة خالص', 'did not show up in todays lesson at all', 'ist heute im Unterricht gar nicht erschienen']) {
  eq(normalizeRecordedToken(a), 'absent', `token ${a} absent`);
  eq(resolveStudentReportAttendance('s1', lesson({ report: { studentAttendance: { s1: a } } }), {}, null, true), 'absent', `att ${a} absent`);
}
for (const p of ['حصة أونلاين عبر سلاك', 'online lesson via slack', 'Online-Stunde über Slack']) {
  eq(normalizeRecordedToken(p), 'online', `token ${p} online`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), true, `${p} online`);
  eq(searchGroupIsOnline({ type: p }), true, `search ${p} online`);
}
for (const p of ['وجاهية في مقر الأكاديمية', 'face to face at the academy premises', 'Präsenz in der Akademie']) {
  eq(normalizeRecordedToken(p), 'offline', `token ${p} offline`);
  eq(isEffectivelyOnlineLesson({ type: p }, null), false, `${p} not online`);
  eq(searchGroupIsOnline({ type: p }), false, `search ${p} offline`);
}
for (const s of ['اتلغت من الجدول الزمني', 'was cancelled from the timetable', 'aus dem Zeitplan entfernt']) {
  eq(normalizeRecordedToken(s), 'cancelled', `token ${s} cancelled`);
  deep(resolveReportGroupPayTargets(lesson({ status: s }), [stu('s1')], 400, null, '2026-12-21'), [], `${s} bills nobody`);
}
for (const s of ['تعليم مجاني بالكامل', 'completely free education', 'komplett kostenloser Unterricht']) {
  eq(normalizeRecordedToken(s), 'exempted', `token ${s} exempted`);
  deep(payT(s, 0), [], `payTargets ${s} never billed`);
}

// --- 4. Fresh digit systems.
const DIGIT_BASES: Array<[string, number]> = [
  ['Osmanya', 0x104A0], ['Brahmi', 0x11066], ['Sora Sompeng', 0x110F0],
  ['Chakma', 0x11136], ['Sharada', 0x111D0], ['Khudawadi', 0x112F0],
  ['Newa', 0x11450], ['Tirhuta', 0x114D0], ['Modi', 0x11650],
  ['Takri', 0x116C0], ['Ahom', 0x11730], ['Warang Citi', 0x118E0],
  ['Dives Akuru', 0x11950], ['Bhaiksuki', 0x11C50],
  ['Masaram Gondi', 0x11D50], ['Gunjala Gondi', 0x11DA0], ['Kawi', 0x11F50],
];
for (const [name, base] of DIGIT_BASES) {
  const conv = (s: string) => [...s].map((ch) => String.fromCodePoint(base + Number(ch))).join('');
  const d = `${conv('21')}/${conv('12')}/${conv('2026')}`;
  eq(normalizeDateToISO(d), '2026-12-21', `date ${name} digits`);
  eq(extractLessonLabelIsoDate(`حصة ${d}`), '2026-12-21', `label ${name} digits`);
}
// Sinhala archaic digits are 1-9 only (U+111E1-111E9, no zero).
const sinhala = (s: string) => [...s].map((ch) => String.fromCodePoint(0x111E0 + Number(ch))).join('');
eq(normalizeDateToISO(`${sinhala('21')}/${sinhala('12')}/${sinhala('2116')}`), '2116-12-21', 'date Sinhala archaic digits');
eq(extractLessonLabelIsoDate(`حصة ${sinhala('21')}/${sinhala('12')}/${sinhala('2116')}`), '2116-12-21', 'label Sinhala archaic digits');
const osmanya = (s: string) => [...s].map((ch) => String.fromCodePoint(0x104A0 + Number(ch))).join('');
eq(normalizeDateToISO(`${osmanya('31')}/${osmanya('02')}/${osmanya('2026')}`), '', 'date Osmanya invalid day stays invalid');
eq(normalizeDateToISO(`${osmanya('21')}/${osmanya('13')}/${osmanya('2026')}`), '', 'date Osmanya invalid month stays invalid');

// --- 5. Frequencies advancing monthly.
for (const [f, next, commit] of [
  ['كل واحد وسبعين شهر', '2032-11-21', 1.41],
  ['every seventy-one months', '2032-11-21', 1.41],
  ['alle einundsiebzig Monate', '2032-11-21', 1.41],
  ['كل ست سنين وست شهور', '2033-06-21', 1.28],
  ['every six years and six months', '2033-06-21', 1.28],
  ['alle sechs Jahre und sechs Monate', '2033-06-21', 1.28],
] as const) {
  eq(advanceDueDateByFrequency('2026-12-21', f), next, `advance ${f}`);
  eq(monthlyCommitmentForInstallment(f, 100), commit, `commitment ${f}`);
  eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', f as any, 100).nextDueDate, next, `catchUp ${f}`);
}

// --- 6. Finance categories sign instead of vanishing to 0.
for (const t of ['دخل رعاية القناة', 'channel sponsorship income', 'Einnahmen aus Kanal-Sponsoring'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), 100, `finance ${t} income`);
for (const t of ['مصاريف تسويق الكورسات', 'course marketing expenses', 'Ausgaben für Kursmarketing'])
  eq(getSignedTransactionAmount({ type: t, amount: 100, accountId: 'a1' } as any, 'a1'), -100, `finance ${t} expense`);

// --- 7. Placeholder destinations never reach parents.
for (const ph of ['type your etisalat cash number here', 'write your etisalat cash number here', 'add your etisalat cash number please', 'etisalat cash nummer hier eintragen', 'سجل رقم اتصالات كاش هنا', 'ضيف رقم اتصالات كاش لو سمحت', 'etisalat cash number goes here']) {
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
for (const hw of ['أنهيت تمارين الواجب كلها', 'wrapped up all the homework exercises', 'alle Hausaufgabenübungen beendet']) {
  eq(cardHw(hw).homeworkPctLabel, '100%', `card hw ${hw} 100%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('تم الحل'), true, `prev hw ${hw} done`);
}
for (const hw of ['ما أنهيتش تمارين الواجب', 'did not wrap up the homework exercises', 'die Hausaufgabenübungen nicht beendet']) {
  eq(cardHw(hw).homeworkPctLabel, '0%', `card hw ${hw} 0%`);
  eq(resolvePreviousHomeworkStatusText(hw, 'ar').includes('لم يتم'), true, `prev hw ${hw} not done`);
}

// --- 9. Neighbors: R79/R78 phrases + already-working forms.
eq(normalizeRecordedToken('استلمت تمن الحصة كله'), 'paid', 'neighbor R79 paid');
eq(normalizeRecordedToken('درس لايف عبر جوجل كلاس روم'), 'online', 'neighbor R79 online');
eq(normalizeRecordedToken('قبضت مبلغ الحصة كاملا'), 'paid', 'neighbor R78 paid');
eq(normalizeRecordedToken('درس مباشر عبر ويبيكس'), 'online', 'neighbor R78 online');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعين شهر'), '2032-10-21', 'neighbor R79 frequency');
eq(advanceDueDateByFrequency('2026-12-21', 'كل سبعين يوم'), '2027-03-01', 'neighbor seventy days already advanced');
eq(monthlyCommitmentForInstallment('كل سبعين يوم', 100), 42.86, 'neighbor seventy days commitment');
eq(computeRecurringCatchUp('2026-12-21', '2026-12-22', 'كل سبعين يوم' as any, 100).nextDueDate, '2027-03-01', 'neighbor seventy days catchUp');
const kak = (s: string) => [...s].map((ch) => String.fromCodePoint(0x1D2C0 + Number(ch))).join('');
eq(normalizeDateToISO(`${kak('21')}/${kak('12')}/${kak('2026')}`), '2026-12-21', 'neighbor Kaktovik digits');
eq(buildPaymentMethodLines({ instaPayId: 'enter your etisalat cash number here', phone: '01001234567' } as any).length, 1, 'neighbor etisalat placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'اكتب رقم اتصالات كاش هنا', phone: '01001234567' } as any).length, 1, 'neighbor Arabic etisalat placeholder suppressed');
eq(buildPaymentMethodLines({ instaPayId: 'type your orange cash number here', phone: '01001234567' } as any).length, 1, 'neighbor R79 orange placeholder suppressed');
eq(cardHw('أكملت تمارين الواجب كلها').homeworkPctLabel, '100%', 'neighbor R79 homework');
eq(getSignedTransactionAmount({ type: 'دخل إعلانات القناة', amount: 100, accountId: 'a1' } as any, 'a1'), 100, 'neighbor R79 finance');

console.log(`review23Round80LessonsMoney: ${n} assertions passed`);
